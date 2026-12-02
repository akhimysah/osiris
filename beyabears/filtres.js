// Les filtres de la caméra. Trois étages, tous calculés dans l'appareil (aucune image ne quitte le téléphone) :
//  1. le suivi du visage : MediaPipe Face Landmarker (Apache 2.0), rangé dans visage/, chargé au premier filtre « visage » ;
//  2. l'image elle-même, travaillée par la carte graphique (WebGL) : visage remodelé (grands yeux, joues, bouche…),
//     peau lissée, lumière et couleurs ;
//  3. les décors dessinés par-dessus (oreilles, lunettes, couronne, paillettes…), calés sur le visage.
// Le tout arrive dans un canevas carré (canvas.filtreVue) posé sur la vidéo : c'est lui qu'on voit, que la photo capture
// et que le film enregistre. Sans filtre, rien ne change : la vidéo seule.
const FILTRES = [['aucun', 'Normal', '◯'], ['beaute', 'Beauté', '✨'], ['glow', 'Glow', '🌅'], ['chien', 'Chien', '🐶'], ['chat', 'Chat', '🐱'], ['panda', 'Panda', '🐼'], ['licorne', 'Licorne', '🦄'], ['princesse', 'Princesse', '👑'], ['arcenciel', 'Arc-en-ciel', '🌈'], ['yeux', 'Grands yeux', '👀'], ['heros', 'Super-héros', '⚡'], ['pirate', 'Pirate', '🏴‍☠️'], ['astronaute', 'Astronaute', '🧑‍🚀'], ['clown', 'Clown', '🤡'], ['alien', 'Alien', '👽'], ['zombie', 'Zombie', '🧟'], ['vampire', 'Vampire', '🧛'], ['neon', 'Néon', '🎵'], ['bebe', 'Bébé', '🍼'], ['bouche', 'Bouche XXL', '😮']];
const FILTRES_VISAGE = FILTRES.map(([cle]) => cle).filter((cle) => cle !== 'aucun');
const FILTRE = (() => {
  const hasard = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  const teinte = (g, mode, couleur, force = 1) => { g.save(); g.globalCompositeOperation = mode; g.globalAlpha = force; g.fillStyle = couleur; g.fillRect(0, 0, 640, 640); g.restore(); };
  const ellipse = (g, x, y, rx, ry, couleur) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fillStyle = couleur; g.fill(); };
  const milieu = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const ecart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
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
    chien: () => ({ lisse: 0.5 }),
    chat: (V) => ({ gonfle: [[V.oeilG, 0.26, 0.2], [V.oeilD, 0.26, 0.2]], lisse: 0.6 }),
    licorne: (V) => ({ gonfle: [[V.oeilG, 0.24, 0.16], [V.oeilD, 0.24, 0.16]], lisse: 0.85, couleur: 1.12, halo: 0.3 }),
    princesse: (V) => ({ gonfle: [[V.oeilG, 0.24, 0.16], [V.oeilD, 0.24, 0.16]], affine: 0.03, lisse: 0.9, couleur: 1.1, chaleur: 0.04, halo: 0.28 }),
    arcenciel: () => ({ lisse: 0.5, couleur: 1.12, halo: 0.15 }),
    yeux: (V) => ({ gonfle: [[V.oeilG, 0.36, 0.56], [V.oeilD, 0.36, 0.56], [V.levres, 0.3, -0.22], [V.nez, 0.22, -0.2]], affine: 0.045, lisse: 0.75, couleur: 1.1, halo: 0.14 }),
    heros: () => ({ lisse: 0.5, contraste: 1.1, couleur: 1.15 }),
    pirate: () => ({ lisse: 0.3, contraste: 1.08, chaleur: 0.04 }),
    astronaute: () => ({ lisse: 0.5, couleur: 1.05 }),
    clown: () => ({ lisse: 0.95, blanc: 0.8 }),
    zombie: (V) => ({ gonfle: [[V.oeilG, 0.34, 0.5], [V.oeilD, 0.34, 0.5]], lisse: 0.6, contraste: 1.12, couleur: 0.6, nuance: [0.74, 1.0, 0.68], ombre: 0.45 }),
    vampire: () => ({ lisse: 0.9, blanc: 0.45, contraste: 1.08, couleur: 0.9, nuance: [0.93, 0.86, 1.04], ombre: 0.5 }),
    neon: () => ({ contraste: 1.08, couleur: 1.1, nuance: [1, 1, 1], ombre: 0.35 }),
    bebe: (V) => ({ gonfle: [[V.oeilG, 0.32, 0.42], [V.oeilD, 0.32, 0.42], [V.P(50), 0.36, 0.34], [V.P(280), 0.36, 0.34], [V.menton, 0.4, -0.42], [V.nez, 0.2, -0.28], [V.haut, 0.5, 0.2]], lisse: 0.95, couleur: 1.06, chaleur: 0.03, halo: 0.16 }),
    bouche: (V) => ({ gonfle: [[V.levres, 0.42 + 0.3 * V.bouche, 0.4 + 0.4 * V.bouche], [V.oeilG, 0.22, 0.1], [V.oeilD, 0.22, 0.1]], lisse: 0.4 }),
  };
  const GL = (() => {
    const toile = document.createElement('canvas');
    toile.width = toile.height = 640;
    let gl = null, prog = null, u = {}, mort = false;
    const SOMMET = 'attribute vec2 a; varying vec2 v; void main(){ v = vec2(a.x * .5 + .5, .5 - a.y * .5); gl_Position = vec4(a, 0., 1.); }';
    const PIXEL = `precision mediump float;
varying vec2 v; uniform sampler2D T; uniform vec4 C; uniform vec4 B[8]; uniform vec4 Q[2]; uniform vec2 QD[2];
uniform vec4 F; uniform float FA; uniform float S; uniform float R; uniform vec4 G; uniform vec3 K; uniform float O; uniform float W;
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
  c = mix(c, vec3(.97, .96, .95) * (.55 + .45 * dot(c, vec3(.299, .587, .114)) / .7), W * m);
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
        for (const nom of ['C', 'B', 'Q', 'QD', 'F', 'FA', 'S', 'R', 'G', 'K', 'O', 'W']) u[nom] = gl.getUniformLocation(prog, nom);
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
        gl.uniform1f(u.W, V ? r.blanc || 0 : 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      } catch { return null; }
      return toile;
    }
    return { rendre };
  })();

  // ----- 3. Les décors calés sur le visage
  // Les images détourées (filtres/*.webp), chargées au premier usage.
  const IMAGES = {};
  const image = (nom) => { const im = (IMAGES[nom] ||= Object.assign(new Image(), { src: `filtres/${nom}.webp` })); return im.naturalWidth ? im : null; };
  // Colle une image sur le visage : centrée sur un point, large de « l » visages, décalée de (dx, dy) visages, tournée avec la tête.
  function colle(g, V, nom, ancre, l, dx = 0, dy = 0) {
    const im = image(nom);
    if (!im) return;
    const L = l * V.large, H = (L * im.naturalHeight) / im.naturalWidth;
    g.save(); g.translate(ancre.x, ancre.y); g.rotate(V.angle); g.drawImage(im, dx * V.large - L / 2, dy * V.large - H / 2, L, H); g.restore();
  }
  const eclat = (g, x, y, r) => { g.beginPath(); for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4, d = k % 2 ? r * 0.28 : r; g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); } g.closePath(); g.fill(); };
  // Des éclats qui scintillent : autour de la tête (halo) ou sur les pommettes.
  function scintille(g, V, t, nombre, couleurs, autour) {
    const { P, large } = V, centre = milieu(V.haut, V.menton);
    g.save(); g.shadowColor = 'rgba(255, 245, 210, .9)'; g.shadowBlur = large * 0.03;
    for (let i = 0; i < nombre; i++) {
      let x, y;
      if (autour) { const a = hasard(i, 70) * Math.PI * 2, d = large * (0.62 + hasard(i, 71) * 0.75); x = centre.x + Math.cos(a) * d; y = centre.y + Math.sin(a) * d * 1.05; }
      else { const s = i % 2, joue = P(s ? 280 : 50), oeil = P(s ? 374 : 145), k = 0.25 + hasard(i, 60) * 0.6; x = joue.x + (oeil.x - joue.x) * k + (hasard(i, 61) - 0.5) * large * 0.26; y = joue.y + (oeil.y - joue.y) * k + (hasard(i, 62) - 0.5) * large * 0.1; }
      g.globalAlpha = 0.2 + 0.8 * Math.abs(Math.sin(t * (1.6 + hasard(i, 63) * 3) + i * 1.7)); g.fillStyle = couleurs[i % couleurs.length]; eclat(g, x, y, large * (autour ? 0.02 + hasard(i, 64) * 0.045 : 0.012 + hasard(i, 64) * 0.02));
    }
    g.restore();
  }
  const joues = (g, V, force) => { for (const i of [50, 280]) { const p = V.P(i), r = V.large * 0.18, rose = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r); rose.addColorStop(0, `rgba(255, 105, 140, ${force})`); rose.addColorStop(1, 'rgba(255, 105, 140, 0)'); g.fillStyle = rose; g.fillRect(p.x - r, p.y - r, r * 2, r * 2); } };
  const LEVRES = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];
  const ARC = ['#ff3b3b', '#ff9a1f', '#ffe14a', '#3ddc6f', '#34a8ff', '#9a5bff'];

  function decor(g, V, nom, t) {
    const { P, large, angle, haut, nez, levre, bouche, oeilG, oeilD } = V;
    const pose = (p, dessin) => { g.save(); g.translate(p.x, p.y); g.rotate(angle); dessin(); g.restore(); };
    const yeux = milieu(oeilG, oeilD);
    if (nom === 'beaute') joues(g, V, 0.16);
    if (nom === 'bebe') joues(g, V, 0.3);

    if (nom === 'chien') {
      // La langue se déroule sous le museau quand la bouche s'ouvre.
      langue += ((bouche > 0.2 ? Math.min(1, (bouche - 0.1) / 0.4) : 0) - langue) * 0.25;
      if (langue > 0.04) pose(levre, () => {
        const l = large * 0.22, long = large * 0.6 * langue, balance = Math.sin(t * 5) * large * 0.012 * langue;
        const chair = g.createLinearGradient(-l / 2, 0, l / 2, 0); chair.addColorStop(0, '#e8527c'); chair.addColorStop(0.5, '#ff8fab'); chair.addColorStop(1, '#e8527c');
        g.shadowColor = 'rgba(120, 20, 50, .45)'; g.shadowBlur = large * 0.04;
        g.beginPath(); g.moveTo(-l * 0.42, -large * 0.05); g.bezierCurveTo(-l * 0.56, long * 0.5, -l * 0.5 + balance, long, balance, long); g.bezierCurveTo(l * 0.5 + balance, long, l * 0.56, long * 0.5, l * 0.42, -large * 0.05); g.closePath(); g.fillStyle = chair; g.fill(); g.shadowColor = 'transparent';
        g.strokeStyle = 'rgba(190, 50, 95, .7)'; g.lineWidth = Math.max(2, large * 0.012); g.lineCap = 'round'; g.beginPath(); g.moveTo(0, large * 0.02); g.quadraticCurveTo(balance * 0.5, long * 0.4, balance, long * 0.74); g.stroke();
      });
      colle(g, V, 'museau', nez, 0.74, 0, 0.05);
      colle(g, V, 'oreilles-chien', haut, 1.62, 0, -0.3);
    } else langue = 0;

    if (nom === 'chat') {
      colle(g, V, 'oreilles-chat', haut, 1.34, 0, -0.27);
      pose(nez, () => {
        const r = large * 0.06, museau = g.createLinearGradient(0, -r, 0, r); museau.addColorStop(0, '#ffa3bd'); museau.addColorStop(1, '#ff5f8f');
        g.shadowColor = 'rgba(120, 20, 60, .45)'; g.shadowBlur = large * 0.03;
        g.beginPath(); g.moveTo(-r, -r * 0.5); g.quadraticCurveTo(0, -r * 0.9, r, -r * 0.5); g.quadraticCurveTo(r * 0.5, r * 0.6, 0, r * 0.8); g.quadraticCurveTo(-r * 0.5, r * 0.6, -r, -r * 0.5); g.closePath(); g.fillStyle = museau; g.fill();
        g.shadowColor = 'rgba(0, 0, 0, .35)'; g.shadowBlur = large * 0.012; g.strokeStyle = 'rgba(255, 255, 255, .95)'; g.lineWidth = Math.max(1.5, large * 0.008); g.lineCap = 'round';
        for (const s of [-1, 1]) for (const k of [-1, 0, 1]) { g.beginPath(); g.moveTo(s * large * 0.14, large * 0.04 + k * large * 0.022); g.quadraticCurveTo(s * large * 0.3, large * 0.03 + k * large * 0.06, s * large * 0.46, large * 0.05 + k * large * 0.11); g.stroke(); }
      });
    }

    if (nom === 'panda') colle(g, V, 'panda', nez, 1.46, 0.01, -0.12);
    if (nom === 'alien') colle(g, V, 'alien', nez, 1.22, 0.02, -0.13);

    if (nom === 'licorne') {
      // Un voile pastel, la corne, des joues roses et des étoiles tout autour.
      const voile = g.createLinearGradient(0, 0, 640, 640); ['#ff9de6', '#b79dff', '#8fd3ff', '#a8ffd9', '#fff3a8', '#ffb3d1'].forEach((c, i) => voile.addColorStop(i / 5, c));
      g.save(); g.globalCompositeOperation = 'soft-light'; g.globalAlpha = 0.7; g.fillStyle = voile; g.fillRect(0, 0, 640, 640); g.restore();
      joues(g, V, 0.26); scintille(g, V, t, 16, ['#fff', '#ffd6f5', '#d9c7ff'], false);
      colle(g, V, 'corne', haut, 0.34, 0, -0.2);
      scintille(g, V, t, 26, ['#fff', '#ffe9a8', '#ffc2ee', '#c9b8ff'], true);
    }

    if (nom === 'princesse') {
      joues(g, V, 0.2); scintille(g, V, t, 30, ['#fff', '#ffe08a'], false);
      colle(g, V, 'couronne', haut, 0.92, 0, -0.27);
      scintille(g, V, t, 22, ['#fff', '#ffe08a', '#ffd166'], true);
    }

    if (nom === 'arcenciel') {
      // Un arc-en-ciel coule de la bouche dès qu'elle s'ouvre.
      langue += ((bouche > 0.12 ? Math.min(1, (bouche - 0.05) / 0.3) : 0) - langue) * 0.2;
      if (langue > 0.03) {
        const b = milieu(P(13), P(14)), l0 = ecart(P(61), P(291)) * 0.62, fin = b.y + (700 - b.y) * langue, l1 = l0 * (1 + 2.2 * langue);
        g.save(); g.globalAlpha = 0.93; g.shadowColor = 'rgba(255, 255, 255, .5)'; g.shadowBlur = large * 0.03;
        ARC.forEach((c, i) => {
          const a = i / 6, z = (i + 1) / 6, onde = (y, k) => Math.sin(y * 0.03 - t * 6 + k) * large * 0.012;
          g.beginPath();
          for (let s = 0; s <= 12; s++) { const k = s / 12, y = b.y + (fin - b.y) * k, l = l0 + (l1 - l0) * k; g.lineTo(b.x - l / 2 + l * a + onde(y, i), y); }
          for (let s = 12; s >= 0; s--) { const k = s / 12, y = b.y + (fin - b.y) * k, l = l0 + (l1 - l0) * k; g.lineTo(b.x - l / 2 + l * z + onde(y, i + 1), y); }
          g.closePath(); g.fillStyle = c; g.fill();
        });
        g.restore();
        g.save(); g.fillStyle = '#fff'; for (let i = 0; i < 14; i++) { const k = (hasard(i, 80) + t * (0.25 + hasard(i, 81) * 0.3)) % 1, y = b.y + (fin - b.y) * k, l = l0 + (l1 - l0) * k; g.globalAlpha = (1 - k) * 0.9; eclat(g, b.x + (hasard(i, 82) - 0.5) * l * 1.5, y, large * (0.015 + hasard(i, 83) * 0.03)); } g.restore();
      }
      scintille(g, V, t, 14, ['#fff', '#ffe08a', '#ffc2ee'], true);
    }

    if (nom === 'heros') {
      // Le loup rouge du super-héros, et des éclairs qui claquent autour de la tête.
      const d = ecart(oeilG, oeilD);
      pose(yeux, () => {
        const l = large * 0.56, h = large * 0.2;
        g.beginPath();
        g.moveTo(-l, -h * 0.9); g.quadraticCurveTo(-l * 0.5, -h * 1.25, 0, -h * 0.55); g.quadraticCurveTo(l * 0.5, -h * 1.25, l, -h * 0.9);
        g.quadraticCurveTo(l * 0.98, h * 0.6, l * 0.45, h * 1.05); g.quadraticCurveTo(l * 0.12, h * 1.05, 0, h * 0.4); g.quadraticCurveTo(-l * 0.12, h * 1.05, -l * 0.45, h * 1.05); g.quadraticCurveTo(-l * 0.98, h * 0.6, -l, -h * 0.9); g.closePath();
        for (const s of [-1, 1]) { g.moveTo(s * d / 2 + large * 0.12, 0); g.ellipse(s * d / 2, 0, large * 0.12, large * 0.07, s * -0.12, 0, Math.PI * 2, true); }
        const rouge = g.createLinearGradient(0, -h, 0, h); rouge.addColorStop(0, '#ff4a4a'); rouge.addColorStop(1, '#c4141c');
        g.shadowColor = 'rgba(0, 0, 0, .4)'; g.shadowBlur = large * 0.04; g.shadowOffsetY = large * 0.012; g.fillStyle = rouge; g.fill('evenodd'); g.shadowColor = 'transparent';
        g.strokeStyle = '#5c0a10'; g.lineWidth = Math.max(2.5, large * 0.014); g.lineJoin = 'round'; g.stroke();
        g.globalAlpha = 0.3; g.fillStyle = '#fff'; g.beginPath(); g.ellipse(-l * 0.5, -h * 0.7, l * 0.3, h * 0.14, -0.2, 0, Math.PI * 2); g.fill(); g.beginPath(); g.ellipse(l * 0.5, -h * 0.7, l * 0.3, h * 0.14, 0.2, 0, Math.PI * 2); g.fill();
      });
      const centre = milieu(haut, V.menton);
      g.save(); g.lineJoin = 'round';
      for (let i = 0; i < 7; i++) {
        const cote = i % 2 ? 1 : -1, x = centre.x + cote * large * (0.72 + hasard(i, 90) * 0.35), y = centre.y + (hasard(i, 91) - 0.6) * large * 1.3, e = large * (0.1 + hasard(i, 92) * 0.1);
        const vie = Math.sin(t * (7 + hasard(i, 93) * 6) + i * 2.1); if (vie < -0.2) continue;
        g.save(); g.translate(x, y); g.rotate(cote * (0.3 + hasard(i, 94) * 0.5)); g.globalAlpha = 0.55 + 0.45 * vie;
        g.beginPath(); g.moveTo(e * 0.25, -e); g.lineTo(-e * 0.45, e * 0.1); g.lineTo(-e * 0.05, e * 0.1); g.lineTo(-e * 0.3, e); g.lineTo(e * 0.5, -e * 0.2); g.lineTo(e * 0.08, -e * 0.2); g.closePath();
        g.shadowColor = '#ffb300'; g.shadowBlur = large * 0.06; g.fillStyle = '#fff6c9'; g.fill(); g.strokeStyle = '#ffab1a'; g.lineWidth = Math.max(2, large * 0.012); g.stroke(); g.restore();
      }
      g.restore();
    }

    if (nom === 'pirate') {
      // Le bandeau sur l'œil, puis le tricorne.
      const oeil = oeilG, r = large * 0.125;
      g.save(); g.strokeStyle = '#111'; g.lineWidth = large * 0.022; g.lineCap = 'round';
      g.beginPath(); g.moveTo(V.gauche.x, V.gauche.y - large * 0.02); g.lineTo(oeil.x, oeil.y); g.lineTo(V.droite.x, V.droite.y - large * 0.36); g.stroke(); g.restore();
      pose(oeil, () => { const cuir = g.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r * 1.2); cuir.addColorStop(0, '#3a3a3f'); cuir.addColorStop(1, '#0b0b0d'); g.shadowColor = 'rgba(0, 0, 0, .5)'; g.shadowBlur = large * 0.03; g.beginPath(); g.moveTo(-r, -r * 0.5); g.quadraticCurveTo(0, -r * 0.95, r, -r * 0.5); g.quadraticCurveTo(r * 0.9, r * 0.8, 0, r * 1.05); g.quadraticCurveTo(-r * 0.9, r * 0.8, -r, -r * 0.5); g.closePath(); g.fillStyle = cuir; g.fill(); });
      colle(g, V, 'pirate', haut, 1.72, 0, -0.1);
    }

    if (nom === 'astronaute') {
      colle(g, V, 'casque', nez, 2.2, 0, -0.1);
      // Le reflet du verre.
      pose(nez, () => { g.strokeStyle = 'rgba(255, 255, 255, .55)'; g.lineWidth = large * 0.03; g.lineCap = 'round'; g.beginPath(); g.ellipse(0, -large * 0.11, large * 0.62, large * 0.72, 0, Math.PI * 1.08, Math.PI * 1.32); g.stroke(); g.strokeStyle = 'rgba(255, 255, 255, .3)'; g.lineWidth = large * 0.015; g.beginPath(); g.ellipse(0, -large * 0.11, large * 0.55, large * 0.65, 0, Math.PI * 1.12, Math.PI * 1.26); g.stroke(); });
      scintille(g, V, t, 18, ['#fff', '#ffe9a8', '#bcd7ff'], true);
    }

    if (nom === 'clown') {
      // Maquillage : bouche rouge, losanges bleus, pommettes à pois, nez rouge ; puis la perruque.
      g.save(); g.beginPath(); LEVRES.forEach((i, n) => { const p = P(i); n ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); }); g.closePath(); g.globalCompositeOperation = 'multiply'; g.fillStyle = 'rgba(225, 20, 45, .85)'; g.fill(); g.restore();
      for (const [oeil, s] of [[oeilG, -1], [oeilD, 1]]) pose(oeil, () => { g.fillStyle = '#2f7de1'; for (const sens of [-1, 1]) { const y = sens * large * 0.13; g.beginPath(); g.moveTo(0, y - sens * large * 0.035); g.lineTo(large * 0.03, y + sens * large * 0.03); g.lineTo(0, y + sens * large * 0.1); g.lineTo(-large * 0.03, y + sens * large * 0.03); g.closePath(); g.fill(); } });
      for (const [i, s] of [[50, -1], [280, 1]]) { const p = P(i); ['#ff4d6d', '#ffd23f', '#35c98a', '#4fb4ff', '#b06bff'].forEach((c, k) => { const a = k * 1.3 + s; ellipse(g, p.x + Math.cos(a) * large * 0.07, p.y + Math.sin(a) * large * 0.06, large * 0.016, large * 0.016, c); }); }
      pose(nez, () => { const r = large * 0.105, boule = g.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r); boule.addColorStop(0, '#ff8a8a'); boule.addColorStop(0.35, '#f0202e'); boule.addColorStop(1, '#9c0b16'); g.shadowColor = 'rgba(90, 0, 0, .5)'; g.shadowBlur = large * 0.04; g.shadowOffsetY = large * 0.015; g.beginPath(); g.arc(0, -r * 0.1, r, 0, Math.PI * 2); g.fillStyle = boule; g.fill(); g.shadowColor = 'transparent'; ellipse(g, -r * 0.35, -r * 0.5, r * 0.22, r * 0.13, 'rgba(255, 255, 255, .75)'); });
      colle(g, V, 'perruque', nez, 1.86, 0.02, -0.275);
    }

    if (nom === 'zombie' || nom === 'vampire') {
      // Des cernes sombres autour des yeux.
      const teinteCerne = nom === 'zombie' ? '40, 60, 30' : '70, 30, 110';
      for (const oeil of [oeilG, oeilD]) { const r = large * 0.2, c = g.createRadialGradient(oeil.x, oeil.y, r * 0.25, oeil.x, oeil.y, r); c.addColorStop(0, `rgba(${teinteCerne}, .5)`); c.addColorStop(1, `rgba(${teinteCerne}, 0)`); g.fillStyle = c; g.fillRect(oeil.x - r, oeil.y - r, r * 2, r * 2); }
    }
    if (nom === 'zombie') {
      // Des cicatrices recousues.
      g.save(); g.strokeStyle = 'rgba(40, 30, 25, .85)'; g.lineWidth = Math.max(2, large * 0.011); g.lineCap = 'round';
      const couture = (a, b, n) => { g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); const nx = -(b.y - a.y), ny = b.x - a.x, d = Math.hypot(nx, ny) || 1; for (let i = 1; i < n; i++) { const x = a.x + (b.x - a.x) * i / n, y = a.y + (b.y - a.y) * i / n, e = large * 0.028; g.beginPath(); g.moveTo(x - nx / d * e, y - ny / d * e); g.lineTo(x + nx / d * e, y + ny / d * e); g.stroke(); } };
      const j = P(280), f = P(109); couture({ x: j.x - large * 0.08, y: j.y + large * 0.02 }, { x: j.x + large * 0.1, y: j.y + large * 0.1 }, 5); couture({ x: f.x - large * 0.1, y: f.y + large * 0.08 }, { x: f.x + large * 0.06, y: f.y + large * 0.02 }, 4);
      g.restore();
    }
    if (nom === 'vampire') {
      // Deux canines, et des chauves-souris qui tournent.
      pose(P(13), () => { g.fillStyle = '#fffdf5'; g.strokeStyle = 'rgba(120, 110, 100, .6)'; g.lineWidth = 1; for (const s of [-1, 1]) { const x = s * large * 0.07; g.beginPath(); g.moveTo(x - large * 0.022, 0); g.lineTo(x + large * 0.022, 0); g.lineTo(x, large * 0.075); g.closePath(); g.fill(); g.stroke(); } });
      const centre = milieu(haut, V.menton);
      for (let i = 0; i < 5; i++) {
        const a = t * (0.5 + hasard(i, 100) * 0.4) * (i % 2 ? 1 : -1) + i * 1.3, d = large * (0.85 + hasard(i, 101) * 0.3), x = centre.x + Math.cos(a) * d, y = centre.y + Math.sin(a) * d * 0.8 - large * 0.1, e = large * (0.07 + hasard(i, 102) * 0.05), aile = 0.6 + 0.4 * Math.sin(t * 14 + i);
        g.save(); g.translate(x, y); g.fillStyle = '#2a0f45'; g.shadowColor = 'rgba(160, 90, 255, .6)'; g.shadowBlur = large * 0.03;
        g.beginPath(); g.moveTo(0, -e * 0.25); g.lineTo(-e * 0.18, -e * 0.5); g.lineTo(-e * 0.12, -e * 0.2);
        g.quadraticCurveTo(-e * 0.9, -e * 0.9 * aile, -e * 1.5, -e * 0.1 * aile); g.quadraticCurveTo(-e * 1.1, e * 0.05, -e * 0.95, e * 0.4); g.quadraticCurveTo(-e * 0.6, e * 0.1, -e * 0.4, e * 0.45); g.quadraticCurveTo(-e * 0.2, e * 0.2, 0, e * 0.5);
        g.quadraticCurveTo(e * 0.2, e * 0.2, e * 0.4, e * 0.45); g.quadraticCurveTo(e * 0.6, e * 0.1, e * 0.95, e * 0.4); g.quadraticCurveTo(e * 1.1, e * 0.05, e * 1.5, -e * 0.1 * aile); g.quadraticCurveTo(e * 0.9, -e * 0.9 * aile, e * 0.12, -e * 0.2); g.lineTo(e * 0.18, -e * 0.5); g.closePath(); g.fill(); g.restore();
      }
      scintille(g, V, t, 12, ['#e9d5ff', '#c084fc'], true);
    }

    if (nom === 'neon') {
      // Lunettes en néon et notes de musique qui dansent.
      const d = ecart(oeilG, oeilD), nuance = (t * 50) % 360;
      pose(yeux, () => {
        const l = d * 0.96, h = large * 0.27, verre = (cx) => { g.beginPath(); g.moveTo(cx - l / 2, -h * 0.5); g.lineTo(cx + l / 2, -h * 0.5); g.quadraticCurveTo(cx + l / 2, h * 0.75, cx + l * 0.12, h * 0.75); g.lineTo(cx - l * 0.12, h * 0.75); g.quadraticCurveTo(cx - l / 2, h * 0.75, cx - l / 2, -h * 0.5); g.closePath(); };
        for (const s of [-1, 1]) { verre(s * d / 2); g.fillStyle = 'rgba(40, 10, 80, .62)'; g.fill(); }
        g.lineJoin = 'round'; g.lineCap = 'round';
        for (const [epais, flou, alpha] of [[large * 0.04, large * 0.1, 0.45], [large * 0.016, large * 0.035, 1]]) {
          g.lineWidth = epais; g.shadowBlur = flou; g.globalAlpha = alpha;
          const trait = g.createLinearGradient(-d, 0, d, 0); trait.addColorStop(0, `hsl(${nuance}, 100%, 65%)`); trait.addColorStop(0.5, `hsl(${(nuance + 90) % 360}, 100%, 68%)`); trait.addColorStop(1, `hsl(${(nuance + 180) % 360}, 100%, 65%)`);
          g.strokeStyle = trait; g.shadowColor = `hsl(${(nuance + 60) % 360}, 100%, 60%)`;
          for (const s of [-1, 1]) { verre(s * d / 2); g.stroke(); }
          g.beginPath(); g.moveTo(-d / 2 + l / 2, -h * 0.4); g.lineTo(d / 2 - l / 2, -h * 0.4); g.stroke();
        }
        g.globalAlpha = 1; g.shadowBlur = large * 0.03; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${large * 0.13}px system-ui, sans-serif`;
        for (const s of [-1, 1]) { g.fillStyle = g.shadowColor = `hsl(${(nuance + (s > 0 ? 200 : 20)) % 360}, 100%, 72%)`; g.fillText('♫', s * d / 2, h * 0.14); }
      });
      const centre = milieu(haut, V.menton);
      g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let i = 0; i < 9; i++) {
        const a = -Math.PI * (0.02 + (i / 8) * 0.96), dd = large * (0.86 + hasard(i, 110) * 0.2), x = centre.x + Math.cos(a) * dd, y = centre.y + Math.sin(a) * dd * 0.95 + Math.sin(t * 2.4 + i * 1.3) * large * 0.05, c = `hsl(${(nuance + i * 45) % 360}, 100%, 68%)`;
        g.save(); g.translate(x, y); g.rotate(Math.sin(t * 1.8 + i) * 0.25); g.font = `700 ${large * (0.15 + hasard(i, 111) * 0.1)}px system-ui, sans-serif`; g.shadowColor = c; g.shadowBlur = large * 0.07; g.fillStyle = c; g.fillText(i % 3 ? '♪' : '♫', 0, 0); g.shadowBlur = large * 0.02; g.fillStyle = '#fff'; g.globalAlpha = 0.55; g.fillText(i % 3 ? '♪' : '♫', 0, 0); g.restore();
      }
      g.restore();
    }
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
