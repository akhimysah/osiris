// Les filtres de la caméra. Trois étages, tous calculés dans l'appareil (aucune image ne quitte le téléphone) :
//  1. le suivi du visage : MediaPipe Face Landmarker (Apache 2.0), rangé dans visage/, chargé au premier filtre « visage » ;
//  2. l'image elle-même, travaillée par la carte graphique (WebGL) : visage remodelé (grands yeux, joues, bouche…),
//     peau lissée, lumière et couleurs ;
//  3. les décors dessinés par-dessus (oreilles, lunettes, couronne, paillettes…), calés sur le visage.
// Le tout arrive dans un canevas carré (canvas.filtreVue) posé sur la vidéo : c'est lui qu'on voit, que la photo capture
// et que le film enregistre. Sans filtre, rien ne change : la vidéo seule.
const FILTRES = [['aucun', 'Normal', '◯'], ['beaute', 'Beauté', '✨'], ['glow', 'Glow', '🌅'], ['yeux', 'Grands yeux', '👀'], ['bebe', 'Bébé', '🍼'], ['alien', 'Alien', '👽'], ['bouche', 'Bouche XXL', '😮'], ['chien', 'Chien', '🐶'], ['chat', 'Chat', '🐱'], ['douceur', 'Douceur', '🌸'], ['paillettes', 'Paillettes', '💎'], ['neon', 'Néon', '⚡'], ['lunettes', 'Lunettes', '🕶️'], ['couronne', 'Couronne', '👑'], ['coeurs', 'Cœurs', '❤️'], ['fete', 'Fête', '🎉'], ['mascotte', 'Mascotte', '👋'], ['nb', 'Noir & blanc', '🎞️']];
const FILTRES_VISAGE = ['beaute', 'glow', 'yeux', 'bebe', 'alien', 'bouche', 'chien', 'chat', 'douceur', 'paillettes', 'neon', 'lunettes', 'couronne'];
const FILTRE = (() => {
  const mascotte = new Image();
  const hasard = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  const teinte = (g, mode, couleur, force = 1) => { g.save(); g.globalCompositeOperation = mode; g.globalAlpha = force; g.fillStyle = couleur; g.fillRect(0, 0, 640, 640); g.restore(); };
  const ellipse = (g, x, y, rx, ry, couleur) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fillStyle = couleur; g.fill(); };
  const milieu = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const ecart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const CONFETTIS = ['#ff5fa2', '#ffd23f', '#35c98a', '#4fb4ff', '#8a6bff', '#ff9a3d'];
  const OVALE = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];

  // ----- 1. Le suivi du visage
  let suivi = null, chargement = null, horloge = 0, langue = 0;
  function charger() {
    chargement ||= (async () => {
      const lib = await import('./visage/vision_bundle.mjs');
      const fichiers = await lib.FilesetResolver.forVisionTasks('visage/wasm');
      const options = (delegate) => ({ baseOptions: { modelAssetPath: 'visage/face_landmarker.task', delegate }, runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true });
      suivi = await lib.FaceLandmarker.createFromOptions(fichiers, options('GPU')).catch(() => lib.FaceLandmarker.createFromOptions(fichiers, options('CPU')));
    })();
    return chargement;
  }
  // Lit le visage dans l'image courante : les points utiles, déjà placés dans le canevas carré, en miroir.
  function lire(video) {
    if (!suivi) return null;
    const w = video.videoWidth, h = video.videoHeight, cote = Math.min(w, h);
    let lu;
    try { lu = suivi.detectForVideo(video, (horloge = Math.max(horloge + 1, performance.now()))); } catch { return null; }
    const points = lu.faceLandmarks?.[0];
    if (!points) return null;
    const P = (i) => ({ x: 640 - ((points[i].x * w - (w - cote) / 2) / cote) * 640, y: ((points[i].y * h - (h - cote) / 2) / cote) * 640 });
    let gauche = P(234), droite = P(454);
    if (droite.x < gauche.x) [gauche, droite] = [droite, gauche];
    let oeilG = milieu(P(33), P(133)), oeilD = milieu(P(362), P(263));
    if (oeilD.x < oeilG.x) [oeilG, oeilD] = [oeilD, oeilG];
    const score = (nom) => lu.faceBlendshapes?.[0]?.categories.find((c) => c.categoryName === nom)?.score || 0;
    return { P, gauche, droite, oeilG, oeilD, large: ecart(gauche, droite), angle: Math.atan2(droite.y - gauche.y, droite.x - gauche.x), haut: P(10), menton: P(152), nez: P(4), levre: P(14), levres: milieu(P(13), P(14)), bouche: score('jawOpen'), sourire: (score('mouthSmileLeft') + score('mouthSmileRight')) / 2 };
  }

  // ----- 2. L'image travaillée par la carte graphique
  // Une recette = { gonfle: [[point, rayon, force]…] (force > 0 grossit, < 0 resserre ; rayon en largeurs de visage),
  //   pousse: [[point, rayon, dx, dy]…], lisse, contraste, couleur, chaleur, halo, nuance: [r, v, b], ombre }.
  const RECETTES = {
    beaute: (V) => ({ gonfle: [[V.oeilG, 0.24, 0.14], [V.oeilD, 0.24, 0.14]], affine: 0.035, lisse: 0.85, contraste: 1.04, couleur: 1.08, chaleur: 0.03, halo: 0.2 }),
    glow: () => ({ lisse: 0.6, contraste: 1.16, couleur: 1.22, chaleur: 0.08, halo: 0.42, ombre: 0.4 }),
    yeux: (V) => ({ gonfle: [[V.oeilG, 0.36, 0.56], [V.oeilD, 0.36, 0.56], [V.levres, 0.3, -0.22], [V.nez, 0.22, -0.2]], affine: 0.045, lisse: 0.75, couleur: 1.1, halo: 0.14 }),
    bebe: (V) => ({ gonfle: [[V.oeilG, 0.32, 0.42], [V.oeilD, 0.32, 0.42], [V.P(50), 0.36, 0.34], [V.P(280), 0.36, 0.34], [V.menton, 0.4, -0.42], [V.nez, 0.2, -0.28], [V.haut, 0.5, 0.2]], lisse: 0.95, couleur: 1.06, chaleur: 0.03, halo: 0.16 }),
    alien: (V) => ({ gonfle: [[V.oeilG, 0.4, 0.68], [V.oeilD, 0.4, 0.68], [V.haut, 0.6, 0.36], [V.menton, 0.5, -0.55], [V.levres, 0.26, -0.4], [V.nez, 0.22, -0.4]], lisse: 0.9, contraste: 1.1, couleur: 0.75, nuance: [0.7, 1.04, 0.8], ombre: 0.5 }),
    bouche: (V) => ({ gonfle: [[V.levres, 0.42 + 0.3 * V.bouche, 0.4 + 0.4 * V.bouche], [V.oeilG, 0.22, 0.1], [V.oeilD, 0.22, 0.1]], lisse: 0.4 }),
    chien: (V) => ({ gonfle: [[V.nez, 0.3, 0.2]], lisse: 0.45 }),
    chat: (V) => ({ gonfle: [[V.oeilG, 0.26, 0.2], [V.oeilD, 0.26, 0.2]], lisse: 0.6 }),
    douceur: () => ({ lisse: 0.7, chaleur: 0.05, halo: 0.18, couleur: 1.05 }),
    paillettes: () => ({ lisse: 0.75, halo: 0.22, couleur: 1.06 }),
    neon: () => ({ contraste: 1.1, couleur: 0.7 }),
    lunettes: () => ({ lisse: 0.4, contraste: 1.06 }),
    couronne: () => ({ lisse: 0.6, halo: 0.2, couleur: 1.08 }),
    nb: () => ({ contraste: 1.28, couleur: 0, ombre: 0.4 }),
  };
  const GL = (() => {
    const toile = document.createElement('canvas');
    toile.width = toile.height = 640;
    let gl = null, prog = null, u = {}, mort = false;
    const SOMMET = 'attribute vec2 a; varying vec2 v; void main(){ v = vec2(a.x * .5 + .5, .5 - a.y * .5); gl_Position = vec4(a, 0., 1.); }';
    const PIXEL = `precision mediump float;
varying vec2 v; uniform sampler2D T; uniform vec4 C; uniform vec4 B[8]; uniform vec4 Q[2]; uniform vec2 QD[2];
uniform vec4 F; uniform float FA; uniform float S; uniform float R; uniform vec4 G; uniform vec3 K; uniform float O;
vec2 tx(vec2 p){ return vec2(C.x + (1. - p.x) * C.z, C.y + p.y * C.w); }
void main(){
  vec2 p = v;
  for (int i = 0; i < 2; i++){ if (Q[i].z > 0.){ float d = distance(p, Q[i].xy) / Q[i].z; p += QD[i] * exp(-d * d * 2.5); } }
  for (int i = 0; i < 8; i++){ if (B[i].z > 0.){ vec2 d = p - B[i].xy; float f = length(d) / B[i].z; if (f < 1.){ p = B[i].xy + d * (1. - B[i].w * (1. - f) * (1. - f)); } } }
  vec2 uv = tx(p); vec3 c = texture2D(T, uv).rgb;
  vec3 somme = c; float poids = 1.; vec3 moy = c;
  for (int i = 0; i < 12; i++){
    float a = float(i) * 2.39996; float r = (.35 + .65 * float(i) / 11.) * R;
    vec3 s = texture2D(T, uv + vec2(cos(a), sin(a)) * r * C.zw).rgb;
    vec3 e = s - c; float w = exp(-dot(e, e) * 70.); somme += s * w; poids += w; moy += s;
  }
  moy /= 13.;
  float m = 0.;
  if (F.z > 0.){ vec2 d = p - F.xy; float ca = cos(FA), sa = sin(FA); d = vec2(d.x * ca + d.y * sa, -d.x * sa + d.y * ca); m = 1. - smoothstep(.72, 1., length(d / F.zw)); }
  c = mix(c, somme / poids, S * m);
  c = 1. - (1. - c) * (1. - moy * moy * G.w);
  c = (c - .5) * G.x + .5;
  float l = dot(c, vec3(.299, .587, .114)); c = mix(vec3(l), c, G.y);
  c *= vec3(1. + G.z, 1., 1. - G.z) * mix(vec3(1.), K, m);
  c *= 1. - O * smoothstep(.38, .8, distance(v, vec2(.5)));
  gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
}`;
    function ouvrir() {
      if (gl || mort) return Boolean(gl);
      try {
        gl = toile.getContext('webgl', { premultipliedAlpha: false, antialias: false });
        const morceau = (type, source) => { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
        prog = gl.createProgram(); gl.attachShader(prog, morceau(gl.VERTEX_SHADER, SOMMET)); gl.attachShader(prog, morceau(gl.FRAGMENT_SHADER, PIXEL)); gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
        gl.useProgram(prog);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const a = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        for (const [k, val] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, val);
        for (const nom of ['C', 'B', 'Q', 'QD', 'F', 'FA', 'S', 'R', 'G', 'K', 'O']) u[nom] = gl.getUniformLocation(prog, nom);
        toile.addEventListener('webglcontextlost', () => { gl = null; mort = true; });
      } catch { gl = null; mort = true; }
      return Boolean(gl);
    }
    // Dessine l'image de la caméra, recadrée en carré et en miroir, avec la recette demandée. Renvoie le canevas, ou null.
    function rendre(video, recette, V) {
      if (!ouvrir()) return null;
      const w = video.videoWidth, h = video.videoHeight, cote = Math.min(w, h), r = recette || {};
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);
        gl.uniform4f(u.C, (1 - cote / w) / 2, (1 - cote / h) / 2, cote / w, cote / h);
        const B = new Float32Array(32), Q = new Float32Array(8), QD = new Float32Array(4);
        if (V) {
          (r.gonfle || []).slice(0, 8).forEach(([p, rayon, force], i) => B.set([p.x / 640, p.y / 640, (rayon * V.large) / 640, force], i * 4));
          if (r.affine) { // les joues rentrent vers le milieu du visage
            const centre = milieu(V.gauche, V.droite);
            [V.P(172), V.P(397)].forEach((p, i) => { const d = ecart(p, centre) || 1; Q.set([p.x / 640, p.y / 640, (0.4 * V.large) / 640, 0], i * 4); QD.set([((p.x - centre.x) / d) * r.affine * V.large / 640, ((p.y - centre.y) / d) * r.affine * V.large / 640], i * 2); });
          }
          const centre = milieu(milieu(V.gauche, V.droite), milieu(V.haut, V.menton));
          gl.uniform4f(u.F, centre.x / 640, centre.y / 640, (V.large * 0.56) / 640, (ecart(V.haut, V.menton) * 0.6) / 640);
          gl.uniform1f(u.FA, V.angle);
          gl.uniform1f(u.R, (V.large * 0.05) / 640);
        } else { gl.uniform4f(u.F, 0, 0, 0, 0); gl.uniform1f(u.FA, 0); gl.uniform1f(u.R, 0.012); }
        gl.uniform4fv(u.B, B); gl.uniform4fv(u.Q, Q); gl.uniform2fv(u.QD, QD);
        gl.uniform1f(u.S, V ? r.lisse || 0 : 0);
        gl.uniform4f(u.G, r.contraste ?? 1, r.couleur ?? 1, r.chaleur || 0, r.halo || 0);
        gl.uniform3fv(u.K, r.nuance || [1, 1, 1]);
        gl.uniform1f(u.O, r.ombre || 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } catch { return null; }
      return toile;
    }
    return { rendre };
  })();

  // ----- 3. Les décors calés sur le visage
  function decor(g, V, nom, t) {
    const { P, large, angle, haut, nez, levre, bouche, oeilG, oeilD } = V;
    const pose = (p, dessin) => { g.save(); g.translate(p.x, p.y); g.rotate(angle); dessin(); g.restore(); };
    if (nom === 'beaute' || nom === 'bebe') for (const i of [50, 280]) { const p = P(i), r = large * 0.17, rose = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r); rose.addColorStop(0, `rgba(255, 105, 140, ${nom === 'bebe' ? 0.3 : 0.16})`); rose.addColorStop(1, 'rgba(255, 105, 140, 0)'); g.fillStyle = rose; g.fillRect(p.x - r, p.y - r, r * 2, r * 2); }
    if (nom === 'chien') {
      const ombre = (flou2, couleur = 'rgba(40, 20, 8, .45)') => { g.shadowColor = couleur; g.shadowBlur = flou2; g.shadowOffsetY = large * 0.015; };
      pose(haut, () => {
        for (const s of [-1, 1]) {
          g.save(); g.translate(s * large * 0.45, -large * 0.17); g.rotate(-s * 0.36); g.scale(s, 1);
          const oreille = (e) => { g.beginPath(); g.moveTo(0, -large * 0.04 * e); g.bezierCurveTo(large * 0.2 * e, -large * 0.05 * e, large * 0.24 * e, large * 0.3 * e, large * 0.08 * e, large * 0.52 * e); g.bezierCurveTo(-large * 0.06 * e, large * 0.6 * e, -large * 0.2 * e, large * 0.3 * e, -large * 0.14 * e, large * 0.06 * e); g.bezierCurveTo(-large * 0.11 * e, -large * 0.02 * e, -large * 0.05 * e, -large * 0.04 * e, 0, -large * 0.04 * e); g.closePath(); };
          const poil = g.createLinearGradient(-large * 0.15, 0, large * 0.2, large * 0.5); poil.addColorStop(0, '#a8703f'); poil.addColorStop(0.55, '#7b4a25'); poil.addColorStop(1, '#4e2c14');
          ombre(large * 0.08); oreille(1); g.fillStyle = poil; g.fill(); g.shadowColor = 'transparent';
          g.save(); g.translate(large * 0.01, large * 0.08); const creux = g.createLinearGradient(0, 0, 0, large * 0.4); creux.addColorStop(0, '#e9b48c'); creux.addColorStop(1, '#b9774d'); oreille(0.62); g.fillStyle = creux; g.globalAlpha = 0.9; g.fill(); g.restore();
          g.restore();
        }
      });
      pose(nez, () => {
        const r = large * 0.12, truffe = g.createRadialGradient(-r * 0.3, -r * 0.4, r * 0.1, 0, 0, r * 1.1); truffe.addColorStop(0, '#5a4a46'); truffe.addColorStop(0.5, '#1f1614'); truffe.addColorStop(1, '#070504');
        ombre(large * 0.05, 'rgba(0, 0, 0, .5)');
        g.beginPath(); g.moveTo(-r, -r * 0.25); g.bezierCurveTo(-r, -r * 0.85, r, -r * 0.85, r, -r * 0.25); g.bezierCurveTo(r, r * 0.45, r * 0.3, r * 0.8, 0, r * 0.8); g.bezierCurveTo(-r * 0.3, r * 0.8, -r, r * 0.45, -r, -r * 0.25); g.closePath(); g.fillStyle = truffe; g.fill(); g.shadowColor = 'transparent';
        ellipse(g, -r * 0.3, -r * 0.42, r * 0.34, r * 0.16, 'rgba(255, 255, 255, .5)');
        g.fillStyle = 'rgba(60, 35, 20, .55)'; for (const s of [-1, 1]) for (const [dx, dy] of [[1.7, 0.75], [2.15, 0.45], [2.05, 1.05]]) { g.beginPath(); g.arc(s * r * dx, r * dy, large * 0.011, 0, Math.PI * 2); g.fill(); }
      });
      // La langue se déroule quand la bouche s'ouvre.
      langue += ((bouche > 0.22 ? Math.min(1, (bouche - 0.12) / 0.4) : 0) - langue) * 0.25;
      if (langue > 0.04) pose(levre, () => {
        const l = large * 0.21, long = large * 0.62 * langue, balance = Math.sin(t * 5) * large * 0.012 * langue;
        const chair = g.createLinearGradient(-l / 2, 0, l / 2, 0); chair.addColorStop(0, '#f0527e'); chair.addColorStop(0.5, '#ff8fab'); chair.addColorStop(1, '#f0527e');
        ombre(large * 0.04, 'rgba(120, 20, 50, .45)');
        g.beginPath(); g.moveTo(-l * 0.42, -large * 0.03); g.bezierCurveTo(-l * 0.56, long * 0.5, -l * 0.5 + balance, long, balance, long); g.bezierCurveTo(l * 0.5 + balance, long, l * 0.56, long * 0.5, l * 0.42, -large * 0.03); g.closePath(); g.fillStyle = chair; g.fill(); g.shadowColor = 'transparent';
        g.strokeStyle = 'rgba(190, 50, 95, .7)'; g.lineWidth = Math.max(2, large * 0.012); g.lineCap = 'round'; g.beginPath(); g.moveTo(0, large * 0.03); g.quadraticCurveTo(balance * 0.5, long * 0.4, balance, long * 0.74); g.stroke();
        g.save(); g.globalAlpha = 0.35; ellipse(g, -l * 0.18, long * 0.3, l * 0.09, long * 0.2, '#fff'); g.restore();
      });
    } else langue = 0;
    if (nom === 'chat') {
      pose(haut, () => {
        for (const s of [-1, 1]) {
          const x = s * large * 0.32, pointe = (e, dy) => { g.beginPath(); g.moveTo(x - large * 0.17 * e, large * 0.07 + dy); g.quadraticCurveTo(x + s * large * 0.02, -large * 0.2 * e + dy, x + s * large * 0.07 * e, -large * 0.34 * e + dy); g.quadraticCurveTo(x + large * 0.1 * e * (s > 0 ? 1.4 : 0.6), -large * 0.1 * e + dy, x + large * 0.17 * e, large * 0.07 + dy); g.closePath(); };
          const robe = g.createLinearGradient(x, -large * 0.34, x, large * 0.07); robe.addColorStop(0, '#2a2a33'); robe.addColorStop(1, '#55556a');
          g.shadowColor = 'rgba(0, 0, 0, .4)'; g.shadowBlur = large * 0.06; pointe(1, 0); g.fillStyle = robe; g.fill(); g.shadowColor = 'transparent';
          const rose = g.createLinearGradient(x, -large * 0.2, x, large * 0.06); rose.addColorStop(0, '#ffb3c8'); rose.addColorStop(1, '#ff7aa2'); pointe(0.58, large * 0.015); g.fillStyle = rose; g.fill();
        }
      });
      pose(nez, () => {
        const r = large * 0.06, museau = g.createLinearGradient(0, -r, 0, r); museau.addColorStop(0, '#ffa3bd'); museau.addColorStop(1, '#ff5f8f');
        g.shadowColor = 'rgba(120, 20, 60, .45)'; g.shadowBlur = large * 0.03;
        g.beginPath(); g.moveTo(-r, -r * 0.5); g.quadraticCurveTo(0, -r * 0.9, r, -r * 0.5); g.quadraticCurveTo(r * 0.5, r * 0.6, 0, r * 0.8); g.quadraticCurveTo(-r * 0.5, r * 0.6, -r, -r * 0.5); g.closePath(); g.fillStyle = museau; g.fill();
        g.shadowColor = 'rgba(0, 0, 0, .35)'; g.shadowBlur = large * 0.012; g.strokeStyle = 'rgba(255, 255, 255, .95)'; g.lineWidth = Math.max(1.5, large * 0.008); g.lineCap = 'round';
        for (const s of [-1, 1]) for (const k of [-1, 0, 1]) { g.beginPath(); g.moveTo(s * large * 0.14, large * 0.04 + k * large * 0.022); g.quadraticCurveTo(s * large * 0.3, large * 0.03 + k * large * 0.06, s * large * 0.46, large * 0.05 + k * large * 0.11); g.stroke(); }
        g.shadowColor = 'transparent';
      });
    }
    if (nom === 'douceur') {
      // Taches de rousseur, joues roses et teint chaud.
      for (const [joue, s] of [[P(50), -1], [P(280), 1]]) {
        const r = large * 0.2, rose = g.createRadialGradient(joue.x, joue.y, 0, joue.x, joue.y, r); rose.addColorStop(0, 'rgba(255, 90, 130, .34)'); rose.addColorStop(1, 'rgba(255, 90, 130, 0)'); g.fillStyle = rose; g.fillRect(joue.x - r, joue.y - r, r * 2, r * 2);
        g.fillStyle = 'rgba(140, 80, 50, .5)';
        for (let i = 0; i < 16; i++) { const a2 = hasard(i, s + 20) * Math.PI * 2, d = Math.sqrt(hasard(i, s + 30)) * large * 0.13; g.beginPath(); g.arc(joue.x + Math.cos(a2) * d - s * large * 0.03, joue.y + Math.sin(a2) * d * 0.6 - large * 0.03, large * (0.005 + hasard(i, 40) * 0.006), 0, Math.PI * 2); g.fill(); }
      }
      g.fillStyle = 'rgba(140, 80, 50, .45)'; const arete = P(6), bout = P(4);
      for (let i = 0; i < 9; i++) { const k = 0.35 + hasard(i, 50) * 0.5; g.beginPath(); g.arc(arete.x + (bout.x - arete.x) * k + (hasard(i, 51) - 0.5) * large * 0.1, arete.y + (bout.y - arete.y) * k, large * 0.006, 0, Math.PI * 2); g.fill(); }
      teinte(g, 'soft-light', '#ffc9a8', 0.3);
    }
    if (nom === 'paillettes') {
      // Des éclats qui scintillent sur les pommettes.
      const eclat = (x, y, r) => { g.beginPath(); for (let k = 0; k < 8; k++) { const a2 = (k * Math.PI) / 4, d = k % 2 ? r * 0.28 : r; g.lineTo(x + Math.cos(a2) * d, y + Math.sin(a2) * d); } g.closePath(); g.fill(); };
      g.save(); g.shadowColor = 'rgba(255, 240, 200, .9)'; g.shadowBlur = large * 0.03;
      for (const [joue, oeil, s] of [[P(50), P(145), -1], [P(280), P(374), 1]]) for (let i = 0; i < 18; i++) {
        const k = 0.25 + hasard(i, s + 60) * 0.6, x = joue.x + (oeil.x - joue.x) * k + (hasard(i, s + 61) - 0.5) * large * 0.26, y = joue.y + (oeil.y - joue.y) * k + (hasard(i, s + 62) - 0.5) * large * 0.1;
        g.globalAlpha = 0.25 + 0.75 * Math.abs(Math.sin(t * (2 + hasard(i, 63) * 3) + i * 1.7)); g.fillStyle = i % 3 ? '#fff' : '#ffe08a'; eclat(x, y, large * (0.012 + hasard(i, 64) * 0.022));
      }
      g.restore();
    }
    if (nom === 'neon') {
      // Le visage tracé en lumière, sur une image assombrie.
      teinte(g, 'multiply', '#1a1440', 0.55);
      const trait = (liste, ferme) => { g.beginPath(); liste.forEach((i, n) => { const p = P(i); n ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); }); if (ferme) g.closePath(); g.stroke(); };
      const nuance = (t * 40) % 360;
      g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
      for (const [epais, flou2, alpha] of [[large * 0.03, large * 0.09, 0.5], [large * 0.011, large * 0.03, 1]]) {
        g.lineWidth = epais; g.shadowBlur = flou2; g.globalAlpha = alpha;
        g.strokeStyle = g.shadowColor = `hsl(${nuance}, 100%, 62%)`; trait(OVALE, true);
        g.strokeStyle = g.shadowColor = `hsl(${(nuance + 120) % 360}, 100%, 65%)`; trait([33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246], true); trait([263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466], true); trait([70, 63, 105, 66, 107], false); trait([336, 296, 334, 293, 300], false);
        g.strokeStyle = g.shadowColor = `hsl(${(nuance + 240) % 360}, 100%, 66%)`; trait([61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185], true);
      }
      g.restore();
    }
    if (nom === 'lunettes') {
      // Des lunettes aviateur : verres miroir, monture dorée, reflets qui glissent.
      const rG = ecart(P(33), P(133)) * 1.0, rD = ecart(P(362), P(263)) * 1.0, or = '#e9c46a';
      g.save(); g.lineCap = 'round'; g.shadowColor = 'rgba(0, 0, 0, .35)'; g.shadowBlur = large * 0.03; g.shadowOffsetY = large * 0.012;
      g.strokeStyle = or; g.lineWidth = large * 0.016;
      for (const [oeil, bord, r, s] of [[oeilG, V.gauche, Math.max(rG, rD * 0.6), -1], [oeilD, V.droite, Math.max(rD, rG * 0.6), 1]]) { g.beginPath(); g.moveTo(oeil.x + Math.cos(angle) * s * r, oeil.y + Math.sin(angle) * s * r - r * 0.25); g.lineTo(bord.x, bord.y - large * 0.04); g.stroke(); }
      g.beginPath(); g.moveTo(oeilG.x + Math.cos(angle) * rG * 0.9, oeilG.y + Math.sin(angle) * rG * 0.9 - rG * 0.15); g.quadraticCurveTo((oeilG.x + oeilD.x) / 2, (oeilG.y + oeilD.y) / 2 - large * 0.07, oeilD.x - Math.cos(angle) * rD * 0.9, oeilD.y - Math.sin(angle) * rD * 0.9 - rD * 0.15); g.stroke();
      g.beginPath(); g.moveTo(oeilG.x + Math.cos(angle) * rG * 0.6, oeilG.y + Math.sin(angle) * rG * 0.6 - rG * 0.75); g.lineTo(oeilD.x - Math.cos(angle) * rD * 0.6, oeilD.y - Math.sin(angle) * rD * 0.6 - rD * 0.75); g.stroke();
      g.restore();
      for (const [oeil, r0] of [[oeilG, rG], [oeilD, rD]]) pose(oeil, () => {
        g.translate(0, -r0 * 0.1); const r = Math.max(r0, large * 0.13), verre = () => { g.beginPath(); g.moveTo(-r, -r * 0.55); g.bezierCurveTo(-r, -r * 0.95, r, -r * 0.95, r, -r * 0.55); g.bezierCurveTo(r * 1.02, r * 0.5, r * 0.45, r * 0.98, 0, r * 0.98); g.bezierCurveTo(-r * 0.45, r * 0.98, -r * 1.02, r * 0.5, -r, -r * 0.55); g.closePath(); };
        const miroir = g.createLinearGradient(-r, -r, r, r); miroir.addColorStop(0, 'rgba(20, 30, 70, .93)'); miroir.addColorStop(0.45, 'rgba(60, 40, 120, .9)'); miroir.addColorStop(0.75, 'rgba(230, 110, 70, .88)'); miroir.addColorStop(1, 'rgba(255, 200, 90, .88)');
        g.save(); g.shadowColor = 'rgba(0, 0, 0, .4)'; g.shadowBlur = large * 0.04; g.shadowOffsetY = large * 0.015; verre(); g.fillStyle = miroir; g.fill(); g.restore();
        g.save(); verre(); g.clip(); const x = ((t * 0.35) % 1) * r * 4 - r * 2; g.globalAlpha = 0.28; g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x - r * 0.25, -r); g.lineTo(x + r * 0.15, -r); g.lineTo(x - r * 0.45, r); g.lineTo(x - r * 0.85, r); g.closePath(); g.fill(); g.globalAlpha = 0.2; g.beginPath(); g.ellipse(-r * 0.35, -r * 0.45, r * 0.4, r * 0.18, -0.5, 0, Math.PI * 2); g.fill(); g.restore();
        const monture = g.createLinearGradient(0, -r, 0, r); monture.addColorStop(0, '#fff1b8'); monture.addColorStop(0.5, or); monture.addColorStop(1, '#a8781f'); verre(); g.strokeStyle = monture; g.lineWidth = Math.max(2.5, large * 0.02); g.stroke();
      });
    }
    if (nom === 'couronne') pose(haut, () => {
      // Une couronne d'or sertie, avec un éclat qui la parcourt.
      const l = large * 0.66, h = large * 0.4; g.translate(0, -large * 0.1);
      const forme = () => { g.beginPath(); g.moveTo(-l / 2, 0); g.lineTo(-l / 2 - l * 0.04, -h * 0.72); g.lineTo(-l * 0.27, -h * 0.36); g.lineTo(-l * 0.16, -h * 0.9); g.lineTo(0, -h * 0.4); g.lineTo(l * 0.16, -h * 0.9); g.lineTo(l * 0.27, -h * 0.36); g.lineTo(l / 2 + l * 0.04, -h * 0.72); g.lineTo(l / 2, 0); g.quadraticCurveTo(0, h * 0.14, -l / 2, 0); g.closePath(); };
      const metal = g.createLinearGradient(0, -h, 0, h * 0.1); metal.addColorStop(0, '#fff6c2'); metal.addColorStop(0.45, '#f6c945'); metal.addColorStop(1, '#b07a12');
      g.save(); g.shadowColor = 'rgba(60, 35, 0, .5)'; g.shadowBlur = large * 0.06; g.shadowOffsetY = large * 0.02; forme(); g.fillStyle = metal; g.fill(); g.restore();
      g.lineJoin = 'round'; forme(); g.strokeStyle = '#8a5d0c'; g.lineWidth = Math.max(2, large * 0.012); g.stroke();
      g.save(); forme(); g.clip(); g.fillStyle = 'rgba(120, 75, 5, .35)'; g.fillRect(-l, -h * 0.2, l * 2, h * 0.07); const x = ((t * 0.5) % 1.6 - 0.3) * l - l / 2; const eclat = g.createLinearGradient(x - l * 0.12, 0, x + l * 0.12, 0); eclat.addColorStop(0, 'rgba(255,255,255,0)'); eclat.addColorStop(0.5, 'rgba(255,255,255,.75)'); eclat.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = eclat; g.fillRect(x - l * 0.12, -h, l * 0.24, h * 1.2); g.restore();
      const gemme = (x, y, r, a, b) => { const c = g.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r); c.addColorStop(0, '#fff'); c.addColorStop(0.3, a); c.addColorStop(1, b); g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = c; g.fill(); g.strokeStyle = 'rgba(90, 55, 5, .7)'; g.lineWidth = 1.5; g.stroke(); };
      gemme(0, -h * 0.12, l * 0.055, '#ff5d7d', '#9c0f33'); gemme(-l * 0.25, -h * 0.1, l * 0.04, '#6fb7ff', '#1546a8'); gemme(l * 0.25, -h * 0.1, l * 0.04, '#69e3a4', '#0f7a4a');
      for (const [x, y] of [[-l / 2 - l * 0.04, -h * 0.72], [-l * 0.16, -h * 0.9], [l * 0.16, -h * 0.9], [l / 2 + l * 0.04, -h * 0.72]]) gemme(x, y - l * 0.02, l * 0.032, '#fffbe6', '#e8c35a');
    });
  }

  function dessiner(g, video, nom, t) {
    const w = video.videoWidth, h = video.videoHeight;
    if (!w) return;
    const V = FILTRES_VISAGE.includes(nom) ? lire(video) : null;
    if (!V) langue = 0;
    let recette = null;
    try { recette = RECETTES[nom]?.(V || {}) || null; } catch { recette = null; } // sans visage, une recette « visage » ne s'applique pas
    const image = GL.rendre(video, recette, V);
    if (image) g.drawImage(image, 0, 0);
    else { // sans carte graphique : l'image simple, en miroir
      const cote = Math.min(w, h);
      g.save(); g.translate(640, 0); g.scale(-1, 1); g.drawImage(video, (w - cote) / 2, (h - cote) / 2, cote, cote, 0, 0, 640, 640); g.restore();
      if (nom === 'nb') teinte(g, 'saturation', '#808080');
    }
    if (V) decor(g, V, nom, t);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (nom === 'coeurs') for (let i = 0; i < 10; i++) {
      const vitesse = 60 + hasard(i, 1) * 70, taille = 34 + hasard(i, 2) * 40;
      const y = 700 - ((t * vitesse + hasard(i, 3) * 760) % 760), x = 40 + hasard(i, 4) * 560 + Math.sin(t * 1.4 + i) * 16;
      g.globalAlpha = Math.min(1, y / 140); g.font = `${taille}px serif`; g.fillText('❤️', x, y);
    }
    if (false) for (let i = 0; i < 14; i++) {
      const bord = hasard(i, 5) < 0.75; // surtout autour, pour laisser le visage libre
      const x = bord ? (hasard(i, 6) < 0.5 ? 30 + hasard(i, 7) * 130 : 480 + hasard(i, 7) * 130) : 60 + hasard(i, 7) * 520, y = 30 + hasard(i, 8) * 580;
      g.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(t * (1.2 + hasard(i, 9) * 2) + i)); g.font = `${26 + hasard(i, 10) * 34}px serif`; g.fillText(i % 3 ? '✨' : '⭐', x, y);
    }
    if (nom === 'fete') for (let i = 0; i < 46; i++) {
      const y = ((t * (90 + hasard(i, 11) * 120) + hasard(i, 12) * 700) % 700) - 30, x = hasard(i, 13) * 640 + Math.sin(t * 2 + i) * 14;
      g.save(); g.translate(x, y); g.rotate(t * (2 + hasard(i, 14) * 4) + i); g.fillStyle = CONFETTIS[i % CONFETTIS.length]; g.fillRect(-12, -7, 24, 14); g.restore();
    }
    if (nom === 'mascotte') {
      if (!mascotte.src) mascotte.src = 'masc-coucou.webp';
      if (mascotte.naturalWidth) {
        const l = 250, ht = l * mascotte.naturalHeight / mascotte.naturalWidth, saut = Math.sin(t * 2.4) * 12;
        g.drawImage(mascotte, 640 - l - 6, 640 - ht + 34 + saut, l, ht);
      }
    }
    g.globalAlpha = 1;
  }
  let tour = 0;
  function boucle() {
    const moi = ++tour, debut = performance.now();
    const pas = (maintenant) => {
      if (moi !== tour) return;
      const toile = $('canvas.filtreVue', screen), video = $('video', screen);
      if (!toile || !video || state.screen !== 'photo') return;
      dessiner(toile.getContext('2d'), video, state.filtre, (maintenant - debut) / 1000);
      requestAnimationFrame(pas);
    };
    requestAnimationFrame(pas);
  }
  // Pose (ou retire) le canevas selon le filtre choisi, tant que la caméra tourne.
  function poser() {
    const video = $('video.mirror', screen);
    let toile = $('canvas.filtreVue', screen);
    if (!video || !state.camera) return;
    if (state.filtre === 'aucun') { if (!state.film?.rec) toile?.remove(); tour++; return; }
    if (!toile) { toile = Object.assign(document.createElement('canvas'), { className: 'filtreVue', width: 640, height: 640 }); video.after(toile); }
    if (FILTRES_VISAGE.includes(state.filtre) && !suivi) charger().catch(() => { chargement = null; });
    boucle();
  }
  function choisir(nom) {
    if (!FILTRES.some(([cle]) => cle === nom) || state.film?.rec) return;
    state.filtre = nom;
    store.set('filtre', nom);
    poser();
    renderPhoto();
    if (FILTRES_VISAGE.includes(nom) && !suivi) {
      toast('Le filtre se prépare…');
      charger().catch(() => { chargement = null; if (state.filtre === nom) { toast('Ce filtre n’est pas disponible sur cet appareil.'); choisir('aucun'); } });
    }
  }
  return { poser, choisir };
})();
