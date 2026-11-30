// Le Fil du cercle : photos et courtes vidéos partagées entre l'organisateur, les membres et la peluche,
// avec des cœurs et des commentaires. Privé : seuls les membres invités le voient, dans l'ordre du temps,
// sans publicité. Les fichiers sont gardés trente jours au plus sur le serveur BeyaBear's (serveur/messages).
// Chargé après messages.js ; app.js ouvre l'écran par go('fil') et tous les gestes passent par des attributs data-fil-….

const FIL = (() => {
  const PHOTO_COTE = 1600; // une photo est réduite à ce côté avant l'envoi
  const PHOTO_POIDS = 3 * 1024 * 1024;
  const VIDEO_POIDS = 8 * 1024 * 1024;
  const VIDEO_S = 60;
  const TEXTES = {
    club: 'Publier dans le Fil fait partie du Club BeyaBear’s.',
    organisateur: 'Dans ce cercle, seul l’organisateur publie.',
    trop: 'Trop de publications aujourd’hui. Réessayez demain.',
    pleine: 'Le Fil est plein pour l’instant. Réessayez plus tard.',
    refuse: 'Ce lien n’est plus valable. Demandez-en un nouveau.',
    reseau: 'Connexion impossible. Vérifiez Internet et réessayez.',
    requete: 'Cette publication n’a pas pu être envoyée.',
    lourd: 'Ce fichier est trop lourd.',
    image: 'Cette image ne peut pas être lue sur cet appareil.',
  };

  let fil = null; // { role, reglage, publier, publications } lu sur le serveur
  let suite = true; // il reste des publications plus anciennes
  let mode = ''; // '' | 'rec' | 'apercu' | 'envoi' : une publication en préparation
  let sorte = 'photo', fichier = null, apercu = '', duree = 0, legende = '';
  let flux = null, enregistreur = null, morceaux = [], debut = 0, minuteur = 0, tour = 0;
  let etat = '';
  let aSupprimer = '';
  let relireApres = false; // un changement est arrivé pendant qu'une vidéo jouait ou qu'on écrivait

  const role = () => LIGNE.moi().role;
  const acces = () => { const m = LIGNE.moi(); return m.role === 'proche' ? { jeton: m.jeton } : m.role === 'peluche' ? { peluche: m.id, secret: m.secret } : {}; };
  const args = () => { const a = acces(); return { p_jeton: a.jeton ?? null, p_peluche: a.peluche ?? null, p_secret: a.secret ?? null }; };
  const membre = () => ['parent', 'peluche', 'proche'].includes(role());
  const ouvert = () => typeof state !== 'undefined' && state.screen === 'fil';

  async function fonction(corps) {
    const session = role() === 'parent' ? (await COMPTE.client.auth.getSession()).data.session : null;
    const r = await fetch(COMPTE.URL + '/functions/v1/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: COMPTE.CLE, Authorization: 'Bearer ' + (session?.access_token || COMPTE.CLE) },
      body: JSON.stringify({ ...corps, ...acces() }),
    });
    return { status: r.status, data: await r.json().catch(() => ({})) };
  }
  // Les deux réglages de l'organisateur ne prennent que sa session ; les autres gestes portent l'accès de l'appareil.
  const ORGANISATEUR = ['fil_garder', 'fil_regler'];
  const appeler = (nom, plus) => COMPTE.client.rpc(nom, ORGANISATEUR.includes(nom) ? plus : { ...plus, ...args() });

  // ---------- Lire ----------
  const lire = (cle) => { try { return localStorage.getItem('boozzo.' + cle) || ''; } catch { return ''; } };
  const ecrire = (cle, valeur) => { try { localStorage.setItem('boozzo.' + cle, valeur); } catch {} };
  // Une pastille sur l'icône du Fil tant qu'une publication d'un autre n'a pas été vue.
  function marquer() {
    const recente = fil?.publications.find((p) => !p.a_moi);
    if (ouvert() && fil?.publications[0]) ecrire('filVu', fil.publications[0].cree_le);
    document.body.classList.toggle('aFil', Boolean(recente && !ouvert() && recente.cree_le > lire('filVu')));
  }
  async function charger() {
    if (!membre()) { fil = null; return marquer(); }
    const r = await fonction({ action: 'fil' }).catch(() => ({ status: 0, data: {} }));
    if (r.status !== 200 || !Array.isArray(r.data.publications)) {
      if (ouvert() && !fil) { etat = r.status === 403 ? TEXTES.refuse : TEXTES.reseau; dessiner(); }
      return;
    }
    const avant = fil?.publications[0]?.id;
    fil = r.data;
    suite = fil.publications.length === 20;
    marquer();
    if (!ouvert()) {
      const nouvelle = fil.publications[0];
      if (avant && nouvelle && nouvelle.id !== avant && !nouvelle.a_moi) toast(`${nouvelle.auteur} a publié dans le Fil`);
      return;
    }
    redessiner();
  }
  async function plus() {
    const derniere = fil?.publications.at(-1);
    if (!derniere) return;
    const r = await fonction({ action: 'fil', avant: derniere.cree_le }).catch(() => ({ status: 0, data: {} }));
    if (r.status !== 200 || !Array.isArray(r.data.publications)) { etat = TEXTES.reseau; return dessiner(); }
    const connues = new Set(fil.publications.map((p) => p.id));
    fil.publications.push(...r.data.publications.filter((p) => !connues.has(p.id)));
    suite = r.data.publications.length === 20;
    dessiner();
  }

  // ---------- Dessiner ----------
  const quand = (iso) => { try { return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
  function carte(p) {
    const peluche = role() === 'peluche';
    const media = !p.url ? '<p class="muted">Fichier indisponible.</p>'
      : p.sorte === 'photo' ? `<img class="filMedia" loading="lazy" alt="${esc(p.legende || `Photo de ${p.auteur}`)}" src="${esc(p.url)}"${peluche ? ` data-fil-oeil="${p.id}"` : ''}>`
      : `<video class="filMedia" controls playsinline preload="metadata" src="${esc(p.url)}"></video>`;
    const commentaires = p.commentaires.map((k) => `<li${k.signale ? ' class="filSignale"' : ''}><span><b>${esc(k.auteur)}</b> ${esc(k.texte)}</span>${
      k.effacable ? `<button class="x" type="button" data-fil-com-del="${k.id}" aria-label="Supprimer ce commentaire">×</button>` : `<button class="x" type="button" data-fil-com-sig="${k.id}" aria-label="Signaler ce commentaire">!</button>`
    }${k.signale && fil.role === 'parent' ? `<button class="btn light" type="button" data-fil-com-garder="${k.id}">Garder</button>` : ''}</li>`).join('');
    return `<article class="filCarte${p.signale ? ' filSignale' : ''}" data-fil-id="${p.id}">
      <header><b>${esc(p.auteur)}</b><small>${esc(quand(p.cree_le))}</small></header>
      ${media}
      ${p.legende ? `<p class="filLegende">${esc(p.legende)}</p>` : ''}
      ${p.signale && fil.role === 'parent' ? `<p class="notice">Cette publication a été signalée. <button class="btn light" type="button" data-fil-garder="${p.id}">La garder</button></p>` : ''}
      <div class="row filGestes">
        <button class="btn light filCoeur${p.aime ? ' on' : ''}" type="button" data-fil-coeur="${p.id}" aria-pressed="${p.aime}" aria-label="${p.aime ? 'Retirer mon cœur' : 'Mettre un cœur'}">♥ ${p.coeurs.length || ''}</button>
        ${p.a_moi ? '' : `<button class="btn light" type="button" data-fil-signaler="${p.id}">Signaler</button>`}
        ${p.effacable ? `<button class="btn light" type="button" data-fil-del="${p.id}">Supprimer</button>` : ''}
      </div>
      ${p.coeurs.length ? `<p class="muted filAiment">♥ ${esc(p.coeurs.join(', '))}</p>` : ''}
      ${aSupprimer === p.id ? '<div class="row"><span><strong>Supprimer cette publication ?</strong></span><button class="btn danger" type="button" data-fil-del-oui>Oui, supprimer</button><button class="btn light" type="button" data-fil-annuler>Annuler</button></div>' : ''}
      ${commentaires ? `<ul class="filComs">${commentaires}</ul>` : ''}
      ${peluche ? '' : `<form class="filCom" data-fil-com="${p.id}"><input name="texte" maxlength="300" placeholder="Écrire un commentaire" aria-label="Écrire un commentaire" autocomplete="off"><button class="btn light">Envoyer</button></form>`}
    </article>`;
  }
  function entete() {
    if (!fil) return '';
    if (fil.publier === 'oui') {
      return `<div class="row"><button class="btn" type="button" data-fil-nouveau="photo">${ICON.photo}Photo</button><button class="btn light" type="button" data-fil-nouveau="video">${ICON.youtube}Vidéo</button></div>
        <input type="file" id="filPhoto" accept="image/*" hidden>`;
    }
    if (fil.publier === 'organisateur') return `<p class="muted">${TEXTES.organisateur}</p>`;
    return `<p class="notice">${TEXTES.club}${fil.role === 'parent' ? ' <button class="btn light" type="button" data-go="esim">Découvrir le Club</button>' : ' L’organisateur du cercle peut l’activer depuis son téléphone.'}</p>`;
  }
  function reglage() {
    if (fil?.role !== 'parent') return '';
    return `<details class="filReglage"><summary>Réglages du Fil</summary>
      <label><input type="radio" name="filPublier" value="tous" ${fil.reglage === 'tous' ? 'checked' : ''}> Tout le cercle peut publier</label>
      <label><input type="radio" name="filPublier" value="organisateur" ${fil.reglage === 'organisateur' ? 'checked' : ''}> Je suis le seul à publier</label>
      <p class="muted">Vous pouvez supprimer n’importe quelle publication ou commentaire. Tout est effacé au bout de trente jours.</p></details>`;
  }
  const retour = () => (typeof guestMode !== 'undefined' && guestMode ? '<button class="back" data-go="call" type="button">‹ Appels</button>' : backButton);
  function preparation() {
    const annuler = '<button class="btn light" type="button" data-fil-annuler>Annuler</button>';
    if (mode === 'rec') {
      return `<video class="self" id="filDirect" autoplay playsinline muted></video>
        <p><strong>Enregistrement…</strong> <span id="filTemps">1:00</span></p>
        <div class="row"><button class="btn danger" type="button" data-fil-stop>Arrêter</button>${annuler}</div>`;
    }
    const envoi = mode === 'envoi';
    return `${sorte === 'photo' ? `<img class="filMedia" alt="Aperçu" src="${apercu}">` : `<video class="filMedia" controls playsinline src="${apercu}"></video>`}
      <input id="filLegende" maxlength="200" placeholder="Une petite phrase (facultatif)" aria-label="Légende" autocomplete="off" value="${esc(legende)}" ${envoi ? 'disabled' : ''}>
      <div class="row"><button class="btn" type="button" data-fil-publier ${envoi ? 'disabled' : ''}>${envoi ? 'Envoi…' : 'Publier'}</button>${envoi ? '' : annuler}</div>`;
  }
  function dessiner() {
    if (!ouvert()) return;
    if (mode) {
      panel.innerHTML = `${retour()}<h2>Nouvelle <em>publication</em></h2>${preparation()}<p class="muted" id="filEtat" role="status">${esc(etat)}</p>`;
      const direct = document.getElementById('filDirect');
      if (direct && flux) direct.srcObject = flux;
      return;
    }
    if (!membre()) {
      panel.innerHTML = `${retour()}<h2>Le <em>Fil</em></h2><p>Le Fil réunit les photos et les vidéos de votre cercle : seuls les membres que vous invitez le voient.</p>
        <div class="row"><button class="btn" type="button" data-go="call">Me connecter</button></div>`;
      return;
    }
    const liste = !fil ? `<p class="muted">${esc(etat || 'Chargement…')}</p>`
      : fil.publications.length ? fil.publications.map(carte).join('') + (suite ? '<div class="row"><button class="btn light" type="button" data-fil-plus>Voir plus ancien</button></div>' : '')
      : '<p class="muted">Rien pour l’instant. La première photo lancera le Fil.</p>';
    panel.innerHTML = `${retour()}<h2>Le <em>Fil</em></h2><p class="muted">Privé : seuls les membres de votre cercle voient ces publications.</p>
      ${entete()}${fil ? `<p class="muted" id="filEtat" role="status">${esc(etat)}</p>` : ''}<div class="fil">${liste}</div>${reglage()}`;
  }
  // Un changement venu du serveur ne doit ni couper une vidéo en cours, ni effacer un commentaire en train d'être écrit.
  function redessiner() {
    if (!ouvert() || mode) return;
    const occupe = [...panel.querySelectorAll('video.filMedia')].some((v) => !v.paused && !v.ended) || [...panel.querySelectorAll('.filCom input')].some((i) => i.value);
    if (occupe) { relireApres = true; return; }
    relireApres = false;
    dessiner();
  }

  // ---------- Publier ----------
  function liberer() {
    clearInterval(minuteur);
    minuteur = 0;
    if (enregistreur && enregistreur.state !== 'inactive') { enregistreur.onstop = null; try { enregistreur.stop(); } catch {} }
    enregistreur = null;
    flux?.getTracks().forEach((piste) => piste.stop());
    flux = null;
  }
  function annuler(message = '') {
    const occupait = Boolean(mode);
    tour++;
    liberer();
    if (apercu) URL.revokeObjectURL(apercu);
    apercu = '';
    fichier = null;
    legende = '';
    mode = '';
    aSupprimer = '';
    etat = message;
    if (occupait || message) dessiner();
  }
  // Réduit la photo choisie : un téléphone produit des images de plusieurs mégaoctets, inutiles ici.
  async function reduire(original) {
    const image = await createImageBitmap(original);
    const echelle = Math.min(1, PHOTO_COTE / Math.max(image.width, image.height));
    const toile = document.createElement('canvas');
    toile.width = Math.max(1, Math.round(image.width * echelle));
    toile.height = Math.max(1, Math.round(image.height * echelle));
    toile.getContext('2d').drawImage(image, 0, 0, toile.width, toile.height);
    image.close?.();
    return new Promise((resolve, reject) => toile.toBlob((b) => (b ? resolve(b) : reject(new Error('image'))), 'image/jpeg', 0.82));
  }
  async function photoChoisie(original) {
    if (!original) return;
    etat = '';
    try {
      fichier = await reduire(original);
    } catch {
      etat = TEXTES.image;
      return dessiner();
    }
    if (fichier.size > PHOTO_POIDS) { fichier = null; etat = TEXTES.lourd; return dessiner(); }
    sorte = 'photo';
    duree = 0;
    apercu = URL.createObjectURL(fichier);
    mode = 'apercu';
    dessiner();
  }
  const temps = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  async function filmer() {
    etat = '';
    const monTour = ++tour;
    let ouvertFlux;
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('indisponible');
      ouvertFlux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: true });
    } catch (erreur) {
      if (monTour !== tour) return;
      etat = cameraError(erreur);
      return dessiner();
    }
    if (monTour !== tour || mode || !ouvert()) return ouvertFlux.getTracks().forEach((piste) => piste.stop());
    flux = ouvertFlux;
    const mime = ['video/mp4', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)) || '';
    try {
      enregistreur = new MediaRecorder(flux, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 600000, audioBitsPerSecond: 48000 });
    } catch (erreur) {
      liberer();
      etat = cameraError(erreur);
      return dessiner();
    }
    morceaux = [];
    const moi = enregistreur;
    moi.ondataavailable = (evenement) => { if (evenement.data?.size) morceaux.push(evenement.data); };
    moi.onstop = () => {
      if (moi !== enregistreur) return;
      duree = Math.min(VIDEO_S, Math.max(1, Math.round((Date.now() - debut) / 1000)));
      fichier = new Blob(morceaux, { type: (moi.mimeType || mime || 'video/webm').split(';')[0] });
      liberer();
      sorte = 'video';
      apercu = URL.createObjectURL(fichier);
      mode = 'apercu';
      dessiner();
    };
    debut = Date.now();
    moi.start();
    mode = 'rec';
    dessiner();
    minuteur = setInterval(() => {
      const ecoule = Math.floor((Date.now() - debut) / 1000);
      const affichage = document.getElementById('filTemps');
      if (affichage) affichage.textContent = temps(Math.max(0, VIDEO_S - ecoule));
      if (ecoule >= VIDEO_S) arreter();
    }, 250);
  }
  function arreter() {
    clearInterval(minuteur);
    minuteur = 0;
    if (enregistreur && enregistreur.state !== 'inactive') enregistreur.stop();
  }
  function nouveau(choix) {
    if (call.role || call.busy || mode) return;
    aSupprimer = '';
    if (choix === 'video') return filmer();
    document.getElementById('filPhoto')?.click();
  }
  async function publier() {
    if (mode !== 'apercu' || !fichier) return;
    legende = (document.getElementById('filLegende')?.value || '').trim().slice(0, 200);
    if (fichier.size > (sorte === 'photo' ? PHOTO_POIDS : VIDEO_POIDS)) { etat = TEXTES.lourd; return dessiner(); }
    mode = 'envoi';
    etat = '';
    dessiner();
    let prepare = '';
    const echec = (texte) => {
      if (prepare) appeler('fil_supprimer', { p_id: prepare }).then(() => {}, () => {});
      if (mode !== 'envoi') return;
      mode = 'apercu';
      etat = texte;
      dessiner();
    };
    try {
      const r = await fonction({ action: 'fil-publier', sorte, ...(sorte === 'video' ? { duree } : {}), poids: fichier.size, type: fichier.type, legende });
      if (r.status !== 200) return echec(r.status === 403 && fil?.reglage === 'organisateur' ? TEXTES.organisateur : TEXTES[r.data?.erreur] || TEXTES.reseau);
      prepare = r.data.id;
      const depot = await fetch(r.data.envoi.url, { method: 'PUT', headers: { 'Content-Type': fichier.type, 'x-upsert': 'false' }, body: fichier });
      if (!depot.ok) return echec(TEXTES.reseau);
      const { error } = await appeler('fil_confirmer', { p_id: r.data.id });
      if (error) return echec(TEXTES.reseau);
    } catch {
      return echec(TEXTES.reseau);
    }
    if (mode !== 'envoi') return;
    annuler('Publié.');
    charger();
  }

  // ---------- Aimer, commenter, signaler, supprimer ----------
  async function geste(nom, plus, succes = '') {
    const { error } = await appeler(nom, plus);
    etat = error ? (error.code === 'P0002' ? 'Ce contenu n’existe plus.' : error.code === '57014' || error.code === '54000' ? 'Trop de commentaires pour aujourd’hui.' : TEXTES.reseau) : succes;
    relireApres = false;
    await charger();
    if (ouvert() && !mode) dessinerSansPerdre();
    return !error;
  }
  function coeur(id) {
    const p = fil?.publications.find((x) => x.id === id);
    if (!p) return;
    // Le cœur réagit tout de suite ; le serveur confirme ensuite.
    p.aime = !p.aime;
    dessinerSansPerdre();
    geste('fil_coeur', { p_id: id, p_mets: p.aime });
  }
  function dessinerSansPerdre() {
    const saisies = new Map([...panel.querySelectorAll('.filCom')].map((f) => [f.dataset.filCom, f.elements.texte.value]));
    dessiner();
    panel.querySelectorAll('.filCom').forEach((f) => { if (saisies.get(f.dataset.filCom)) f.elements.texte.value = saisies.get(f.dataset.filCom); });
  }
  async function commenter(formulaire) {
    const champ = formulaire.elements.texte, texte = champ.value.trim();
    if (!texte) return;
    champ.disabled = true;
    const id = formulaire.dataset.filCom;
    champ.value = '';
    if (!(await geste('fil_commenter', { p_id: id, p_texte: texte }))) {
      const retrouve = panel.querySelector(`.filCom[data-fil-com="${id}"] input`);
      if (retrouve) retrouve.value = texte;
    }
  }
  async function supprimer() {
    const id = aSupprimer;
    aSupprimer = '';
    await geste('fil_supprimer', { p_id: id }, 'Publication supprimée.');
  }
  // Sur la peluche, toucher une photo l'affiche en grand dans l'œil.
  function dansOeil(id) {
    const p = fil?.publications.find((x) => x.id === id);
    if (!p?.url) return;
    focusEye();
    screen.innerHTML = `<img class="remote filOeil" alt="" src="${esc(p.url)}">`;
  }

  function ouvrir() {
    etat = '';
    aSupprimer = '';
    dessiner();
    marquer();
    if (role() === 'peluche') sayInEye('Voici le Fil.', 'Fil');
    charger();
  }

  // ---------- Gestes ----------
  document.addEventListener('click', (evenement) => {
    const oeil = evenement.target.closest?.('[data-fil-oeil]');
    if (oeil) return dansOeil(oeil.dataset.filOeil);
    const d = evenement.target.closest?.('button')?.dataset;
    if (!d) return;
    if (d.filNouveau) return nouveau(d.filNouveau);
    if ('filStop' in d) return arreter();
    if ('filPublier' in d) return publier();
    if ('filAnnuler' in d) return mode ? annuler() : ((aSupprimer = ''), dessinerSansPerdre());
    if ('filPlus' in d) return plus();
    if (d.filCoeur) return coeur(d.filCoeur);
    if (d.filDel) return (aSupprimer = d.filDel), dessinerSansPerdre();
    if ('filDelOui' in d) return supprimer();
    if (d.filSignaler) return geste('fil_signaler', { p_publication: d.filSignaler }, 'Signalé à l’organisateur du cercle.');
    if (d.filGarder) return geste('fil_garder', { p_publication: d.filGarder });
    if (d.filComDel) return geste('fil_commentaire_supprimer', { p_id: d.filComDel });
    if (d.filComSig) return geste('fil_signaler', { p_commentaire: d.filComSig }, 'Signalé à l’organisateur du cercle.');
    if (d.filComGarder) return geste('fil_garder', { p_commentaire: d.filComGarder });
  });
  document.addEventListener('submit', (evenement) => {
    const formulaire = evenement.target.closest?.('.filCom');
    if (!formulaire) return;
    evenement.preventDefault();
    commenter(formulaire);
  });
  document.addEventListener('change', (evenement) => {
    if (evenement.target.id === 'filPhoto') { const choisi = evenement.target.files?.[0]; evenement.target.value = ''; return photoChoisie(choisi); }
    if (evenement.target.name === 'filPublier') return geste('fil_regler', { p_publier: evenement.target.value }, 'Réglage enregistré.');
  });
  // Une vidéo se termine ou se met en pause : le changement mis de côté peut s'afficher.
  const rattraper = (evenement) => { if (relireApres && evenement.target.classList?.contains('filMedia')) setTimeout(redessiner, 0); };
  document.addEventListener('pause', rattraper, true);
  document.addEventListener('ended', rattraper, true);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && membre()) charger(); });

  return { get occupe() { return Boolean(mode); }, ouvrir, charger, annuler, marquer };
})();
