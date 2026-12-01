// Beya Vidéos : les vidéos de BeyaBear's, dans l'œil. Deux rayons : « Ma famille » (ajoutées par l'organisateur
// pour son cercle) et « BeyaBear's » (le catalogue). Deux façons de regarder : les longues, qu'on choisit, et les
// courtes, qu'on fait défiler. L'enfant ne voit que ce qu'un adulte a mis pour lui : aucune recherche ouverte.
// Chargé avant app.js, qui ouvre l'écran par go('videos'). Les textes de l'œil sont déjà dans la langue de
// l'application (data-brut) ; ceux du panneau passent par le traducteur.

const VIDEOS = (() => {
  const T = {
    fr: { titre: 'Vidéos', longues: 'Longues', courtes: 'Courtes', preferees: 'Préférées', instant: 'Un instant…', vide: 'Pas encore de vidéo ici.',
      fini: 'C’est fini pour aujourd’hui. À demain !', rate: 'Cette vidéo ne se lit pas ici.', retour: 'Retour', suite: 'Suite', coeur: 'J’aime', suivante: 'Suivante' },
    en: { titre: 'Videos', longues: 'Long', courtes: 'Short', preferees: 'Favourites', instant: 'One moment…', vide: 'No videos here yet.',
      fini: 'That’s all for today. See you tomorrow!', rate: 'This video can’t be played here.', retour: 'Back', suite: 'More', coeur: 'Like', suivante: 'Next' },
    es: { titre: 'Vídeos', longues: 'Largos', courtes: 'Cortos', preferees: 'Favoritos', instant: 'Un momento…', vide: 'Todavía no hay vídeos aquí.',
      fini: 'Se acabó por hoy. ¡Hasta mañana!', rate: 'Este vídeo no se puede ver aquí.', retour: 'Volver', suite: 'Más', coeur: 'Me gusta', suivante: 'Siguiente' },
  };
  const TEXTES = {
    reseau: 'Connexion impossible. Vérifiez Internet et réessayez.',
    club: 'Ajouter des vidéos de famille fait partie du Club BeyaBear’s.',
    lourde: 'Cette vidéo est trop lourde : 50 Mo au plus, soit environ trois minutes.',
    longue: 'Cette vidéo est trop longue : quinze minutes au plus.',
    format: 'Ce fichier n’est pas une vidéo que BeyaBear’s sait lire (MP4, MOV ou WebM).',
    trop: 'Votre cercle a déjà quarante vidéos. Retirez-en une pour en ajouter.',
    pleine: 'Il n’y a plus de place pour les vidéos pour l’instant.',
    refuse: 'Cette action n’est pas permise.',
  };
  const RAYONS = { comptines: 'Comptines', histoires: 'Histoires', decouvertes: 'Découvertes' };
  const POIDS_MAX = 50 * 1024 * 1024, DUREE_MAX = 900, PAR_PAGE = 6;

  let fiche = null; // { role, club, minutes, fondateur, videos } lu sur le serveur
  let vue = 'accueil'; // accueil | longues | courtes | preferees | lecture | fini
  let rayon = 'longues'; // d'où vient la vidéo en cours : longues | courtes | preferees
  let page = 0;
  let courante = ''; // la vidéo à l'écran
  let etat = '', envoi = false, aRetirer = '';
  let dernier = 0; // dernière position connue, pour compter le temps regardé
  let glisse = null;
  let ficheDe = '', luLe = 0; // à qui appartient la fiche, et quand elle a été lue (ses adresses vivent trois heures)
  let mot = ''; // un mot à dire dans l'œil (une vidéo qui ne se lit pas)
  let minuteur = 0;
  const FRAICHE_MS = 2 * 3600 * 1000, RELECTURE_MS = 30 * 60 * 1000;

  const role = () => LIGNE.moi().role;
  const langue = () => (typeof DEMO_LANG === 'string' && T[DEMO_LANG] ? DEMO_LANG : 'fr');
  const t = () => T[langue()];
  const ouvert = () => typeof state !== 'undefined' && state.screen === 'videos';
  const duree = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const toutes = () => (fiche?.videos || []).filter((v) => v.url && !v.masquee);
  const choix = (r = rayon) => toutes().filter((v) => (r === 'preferees' ? v.coeur : r === 'courtes' ? v.sorte === 'courte' : v.sorte === 'longue'));
  const trouver = (id) => (fiche?.videos || []).find((v) => v.id === id);
  // Qui regarde : la fiche d'une personne ne doit jamais s'afficher pour une autre (déconnexion, peluche retirée).
  const qui = () => { const m = LIGNE.moi(); return `${m.role}:${m.id || m.jeton || (m.role === 'parent' ? COMPTE.parent()?.email || '' : '')}`; };
  const simple = (x) => String(x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

  async function fonction(corps) {
    try {
      const m = LIGNE.moi();
      const session = m.role === 'parent' ? (await COMPTE.client.auth.getSession()).data.session : null;
      const r = await fetch(COMPTE.FONCTIONS + '/videos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: COMPTE.CLE, Authorization: 'Bearer ' + (session?.access_token || COMPTE.CLE) },
        body: JSON.stringify({ ...corps, ...(m.role === 'proche' ? { jeton: m.jeton } : m.role === 'peluche' ? { peluche: m.id, secret: m.secret } : {}) }),
      });
      return { status: r.status, data: await r.json().catch(() => ({})) };
    } catch { return { status: 0, data: {} }; }
  }
  const appeler = async (nom, plus = {}) => { try { return await COMPTE.client.rpc(nom, plus); } catch { return { error: {} }; } };
  const acces = () => { const m = LIGNE.moi(); return { p_jeton: m.role === 'proche' ? m.jeton : null, p_peluche: m.role === 'peluche' ? m.id : null, p_secret: m.role === 'peluche' ? m.secret : null }; };

  async function charger() {
    const pour = qui();
    if (ficheDe !== pour) { fiche = null; ficheDe = ''; }
    const r = await fonction({ action: 'liste' });
    if (pour !== qui()) return; // l'identité a changé pendant la lecture : cette réponse n'est plus pour nous
    if (r.status !== 200 || !Array.isArray(r.data.videos)) { if (!fiche) etat = TEXTES.reseau; return ouvert() && dessiner(); }
    fiche = r.data; ficheDe = pour; luLe = Date.now();
    // La vidéo en cours a été retirée (ou masquée, pour l'enfant) : retour à l'accueil. La limite du jour a pu être relevée.
    const visible = role() === 'parent' ? trouver(courante) : toutes().some((v) => v.id === courante);
    if (vue === 'lecture' && !visible) vue = 'accueil';
    if (vue === 'fini' && !atteinte()) vue = 'accueil';
    if (ouvert()) dessiner();
  }
  let attente = 0;
  const prevenir = () => { clearTimeout(attente); attente = setTimeout(charger, 400); };

  // ---------- Le temps de vidéo par jour (sur la peluche) ----------
  const jour = () => new Date().toLocaleDateString('fr-CA');
  const vu = () => { const n = store.get('videos.vu', null); return n?.jour === jour() ? n.s : 0; };
  const limite = () => (role() === 'peluche' && fiche?.minutes ? fiche.minutes * 60 : 0);
  const atteinte = () => Boolean(limite()) && vu() >= limite();
  function compter(video) {
    const pas = video.currentTime - dernier;
    dernier = video.currentTime;
    if (!limite() || pas <= 0 || pas > 2) return;
    store.set('videos.vu', { jour: jour(), s: vu() + pas });
    if (atteinte()) { video.pause(); vue = 'fini'; dessinerOeil(); }
  }

  // ---------- Dans l'œil ----------
  const poser = (html, classe = '') => { screen.innerHTML = `<div class="eo bv ${classe}" data-brut>${html}</div>`; };
  const bouton = (attribut, signe, nom, classe = '') => `<button class="eoBtn ${classe}" type="button" ${attribut} aria-label="${esc(nom)}">${signe}</button>`;
  function dessinerOeil() {
    if (!ouvert()) return;
    if (vue === 'lecture') return; // une vidéo qui joue n'est pas redessinée
    if (!fiche) return poser(`<small>${esc(t().titre)}</small><div class="eoCentre"><p>${esc(etat || t().instant)}</p></div><div></div>`);
    if (vue === 'fini' || (vue !== 'accueil' && atteinte())) {
      vue = 'fini';
      return poser(`<img class="bvDodo" src="m/dream.webp" alt=""><p>${esc(t().fini)}</p><div class="eoBas">${bouton('data-bv-accueil', '‹', t().retour)}</div>`, 'eoAnnonce bvFini');
    }
    if (vue === 'accueil') {
      const rond = (r, signe) => (choix(r).length ? `<button class="eoPers bvRayon" type="button" data-bv-rayon="${r}"><b>${signe}</b><span>${esc(t()[r])}</span></button>` : '');
      const ronds = rond('longues', '▶') + rond('courtes', '⚡') + rond('preferees', '♥');
      return poser(`<small>${esc(t().titre)}</small><div class="eoGens">${ronds || `<p>${esc(t().vide)}</p>`}${mot ? `<p class="eoNote">${esc(mot)}</p>` : ''}</div><div></div>`, 'eoCercle');
    }
    const liste = choix(vue), pages = Math.max(1, Math.ceil(liste.length / PAR_PAGE));
    page %= pages;
    const vignettes = liste.slice(page * PAR_PAGE, page * PAR_PAGE + PAR_PAGE).map((v) => `<button type="button" data-bv-jouer="${v.id}">
      ${v.image ? `<img src="${esc(v.image)}" alt="">` : '<i>▶</i>'}<span>${esc(v.titre)}</span></button>`).join('');
    poser(`<small>${esc(t()[vue])}</small><div class="bvGrille">${vignettes || `<p>${esc(t().vide)}</p>`}${mot ? `<p class="eoNote">${esc(mot)}</p>` : ''}</div>
      <div class="eoBas">${bouton('data-bv-accueil', '‹', t().retour)}${pages > 1 ? bouton('data-bv-page', '›', t().suite) : ''}</div>`, 'bvListe');
  }
  async function jouer(id, depuis = rayon, reprise = false) {
    // Les adresses signées vivent trois heures : passé deux heures, on les redemande avant de lancer.
    if (!reprise && Date.now() - luLe > FRAICHE_MS) await charger();
    const v = trouver(id);
    if (!v?.url || !ouvert()) return;
    mot = '';
    if (atteinte()) { vue = 'fini'; return dessinerOeil(); }
    if (typeof stopSpeaking === 'function') stopSpeaking();
    focusEye();
    rayon = depuis; courante = id; vue = 'lecture'; dernier = 0;
    const courte = rayon === 'courtes';
    poser(`<video class="bvVideo" src="${esc(v.url)}" ${v.image ? `poster="${esc(v.image)}"` : ''} autoplay playsinline ${courte ? 'loop' : ''}></video>
      <p class="eoSur bvTitre">${esc(v.titre)}</p>
      <div class="eoBas">${bouton('data-bv-retour', '‹', t().retour)}${bouton('data-bv-coeur', v.coeur ? '♥' : '♡', t().coeur, v.coeur ? 'aime' : '')}${
        choix(rayon).length > 1 ? bouton('data-bv-suivante', '›', t().suivante, courte ? 'fort' : '') : ''}</div>`, 'eoCamera bvLecture');
    const video = screen.querySelector('.bvVideo');
    video.addEventListener('timeupdate', () => compter(video));
    video.addEventListener('ended', () => { if (vue === 'lecture' && courante === id) retour(); });
    video.addEventListener('error', async () => {
      if (vue !== 'lecture' || courante !== id) return;
      // L'adresse a peut-être expiré : on la redemande une fois. Sinon, on le dit dans l'œil (la peluche n'a pas d'autre écran).
      const avant = v.url;
      if (!reprise) await charger();
      if (vue !== 'lecture' || courante !== id) return;
      if (!reprise && trouver(id)?.url && trouver(id).url !== avant) return jouer(id, rayon, true);
      COMPTE.incident('videos', `lecture impossible (erreur ${video.error?.code || '?'}) : ${String(avant || '').split('?')[0].split('/').pop()}`);
      vue = rayon !== 'courtes' && choix(rayon).length ? rayon : 'accueil';
      mot = t().rate;
      dessinerOeil();
      dessinerPanneau();
    });
    video.addEventListener('click', () => (video.paused ? video.play().catch(() => {}) : video.pause()));
    video.play().catch(() => {});
    if (ouvert()) dessinerPanneau();
  }
  function voisine(pas) {
    const liste = choix(rayon), i = liste.findIndex((v) => v.id === courante);
    if (liste.length < 2) return;
    jouer(liste[(i + pas + liste.length) % liste.length].id);
  }
  function retour() {
    vue = rayon !== 'courtes' && choix(rayon).length ? rayon : 'accueil';
    dessinerOeil();
    if (ouvert()) dessinerPanneau();
  }
  async function coeur() {
    const v = trouver(courante);
    if (!v || !['parent', 'peluche', 'proche'].includes(role())) return;
    v.coeur = !v.coeur;
    const b = screen.querySelector('[data-bv-coeur]');
    if (b) { b.textContent = v.coeur ? '♥' : '♡'; b.classList.toggle('aime', v.coeur); }
    const { error } = await appeler('video_coeur', { p_id: v.id, p_oui: v.coeur, ...acces() });
    if (error) v.coeur = !v.coeur;
  }

  // ---------- Dans le panneau ----------
  const retourPanneau = () => (typeof guestMode !== 'undefined' && guestMode ? '<button class="back" data-go="call" type="button">‹ Appels</button>' : backButton);
  function ligne(v, actions = '') {
    return `<li><button class="btn light" type="button" data-bv-jouer="${v.id}">${v.id === courante && vue === 'lecture' ? '♪' : '▶'} <span data-brut>${esc(v.titre)}</span> <small>${duree(v.duree_s)}${v.masquee ? ' · <span>masquée</span>' : ''}</small></button>${actions}</li>`;
  }
  function formulaire(catalogue) {
    return `<form class="stack bvAjout" data-bv-catalogue="${catalogue ? '1' : ''}">
      <input name="fichier" type="file" accept="video/mp4,video/webm,video/quicktime,video/*" required aria-label="Choisir une vidéo">
      <input name="titre" maxlength="60" required placeholder="Titre de la vidéo" aria-label="Titre de la vidéo" autocomplete="off">
      ${catalogue ? `<select name="rayon" aria-label="Rayon">${Object.entries(RAYONS).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select>` : ''}
      <button class="btn" ${envoi ? 'disabled' : ''}>${catalogue ? 'Ajouter au catalogue' : 'Ajouter cette vidéo'}</button></form>`;
  }
  function dessinerPanneau() {
    if (!ouvert()) return;
    // Un formulaire en cours de saisie ou un envoi en cours n'est pas effacé par une relecture.
    const formulaires = [...panel.querySelectorAll('.bvAjout')];
    if (!envoi && formulaires.some((f) => f.contains(document.activeElement) || f.elements.fichier.files?.length)) {
      const p = panel.querySelector('#bvEtat');
      if (p) p.textContent = etat;
      return;
    }
    // Un titre déjà tapé retrouve sa place après le dessin.
    const tapes = new Map(formulaires.map((f) => [f.dataset.bvCatalogue, f.elements.titre.value]));
    if (!fiche) { panel.innerHTML = `${retourPanneau()}<h2>Vidéos</h2><p class="muted" id="bvEtat" role="status">${esc(etat || 'Chargement…')}</p>`; return; }
    const parent = role() === 'parent', liste = fiche.videos || [];
    const famille = liste.filter((v) => v.famille), catalogue = liste.filter((v) => !v.famille);
    const oui = (id) => (aRetirer === id ? '<span class="bvOui"><button class="btn danger" type="button" data-bv-retirer-oui>Oui, retirer</button><button class="btn light" type="button" data-bv-annuler>Annuler</button></span>' : '');
    const retirer = (v) => `<button class="x" type="button" data-bv-retirer="${v.id}" aria-label="Retirer cette vidéo">×</button>${oui(v.id)}`;
    const masquer = (v) => `<button class="btn light bvMasquer" type="button" data-bv-masquer="${v.id}">${v.masquee ? 'Montrer' : 'Masquer'}</button>`;
    const minutes = [null, 15, 30, 45, 60, 90, 120];
    panel.innerHTML = `${retourPanneau()}<span class="pill">Beya Vidéos</span><h2>Vidéos</h2>
      <p>Les vidéos se regardent dans l’œil. Votre enfant ne voit que ce que vous avez choisi pour lui : il n’y a pas de recherche.</p>
      ${parent || famille.length ? `<h3 class="sub">Ma <em>famille</em></h3>
        ${famille.length ? `<ul class="favs bvFavs">${famille.map((v) => ligne(v, parent ? retirer(v) : '')).join('')}</ul>` : '<p class="muted">Aucune vidéo de famille pour l’instant.</p>'}` : ''}
      ${parent ? (fiche.club ? formulaire(false) : `<p class="notice">${TEXTES.club}</p><div class="row"><button class="btn light" type="button" data-go="esim">Voir le Club</button></div>`) : ''}
      <h3 class="sub">Beya<em>Bear’s</em></h3>
      ${catalogue.length ? `<ul class="favs bvFavs">${catalogue.map((v) => ligne(v, (parent ? masquer(v) : '') + (fiche.fondateur ? retirer(v) : ''))).join('')}</ul>` : '<p class="muted">Le catalogue arrive bientôt.</p>'}
      ${parent ? `<h3 class="sub">Temps de <em>vidéo</em></h3>
        <label class="bvTemps"><span>Sur la peluche, par jour :</span> <select id="bvMinutes" aria-label="Temps de vidéo par jour">${minutes.map((m) => `<option value="${m ?? ''}" ${(fiche.minutes ?? null) === m ? 'selected' : ''}>${m ? `${m} minutes` : 'Sans limite'}</option>`).join('')}</select></label>` : ''}
      ${fiche.fondateur ? `<h3 class="sub">Le <em>catalogue</em></h3><p class="muted">Réservé à votre compte : ces vidéos sont proposées à toutes les familles.</p>${formulaire(true)}` : ''}
      ${role() === 'visiteur' ? '<p class="muted">Connectez-vous pour ajouter les vidéos de votre famille.</p><div class="row"><button class="btn light" type="button" data-go="call">Me connecter</button></div>' : ''}
      <p class="muted" id="bvEtat" role="status">${esc(etat)}</p>`;
    panel.querySelectorAll('.bvAjout').forEach((f) => { if (tapes.get(f.dataset.bvCatalogue)) f.elements.titre.value = tapes.get(f.dataset.bvCatalogue); });
  }
  function dessiner() { dessinerOeil(); dessinerPanneau(); }
  const dire = (texte) => { etat = texte; const p = panel.querySelector('#bvEtat'); if (p) p.textContent = texte; else dessinerPanneau(); };

  // ---------- Ajouter une vidéo ----------
  // La durée et une vignette (une image prise au début) sont lues sur l'appareil, avant l'envoi.
  function lireFichier(fichier) {
    return new Promise((resolve) => {
      const adresse = URL.createObjectURL(fichier), video = document.createElement('video');
      let fini = false;
      const rendre = (d, image = null) => { if (fini) return; fini = true; URL.revokeObjectURL(adresse); resolve({ duree: d, image }); };
      video.muted = true; video.playsInline = true; video.preload = 'auto';
      // Certaines vidéos (enregistrées dans un navigateur) n'annoncent pas leur durée : on la fait calculer en allant à la fin.
      let duree = 0;
      const viser = () => { duree = video.duration; video.currentTime = Math.min(1, duree / 2); };
      video.onloadedmetadata = () => {
        if (Number.isFinite(video.duration)) return viser();
        video.ondurationchange = () => { if (Number.isFinite(video.duration) && !duree) viser(); };
        video.currentTime = 1e9;
      };
      video.onseeked = () => {
        if (!duree) return;
        try {
          const cote = Math.min(video.videoWidth, video.videoHeight), toile = Object.assign(document.createElement('canvas'), { width: 360, height: 360 });
          toile.getContext('2d').drawImage(video, (video.videoWidth - cote) / 2, (video.videoHeight - cote) / 2, cote, cote, 0, 0, 360, 360);
          toile.toBlob((image) => rendre(video.duration, image), 'image/jpeg', 0.8);
        } catch { rendre(video.duration); }
      };
      video.onerror = () => rendre(0);
      setTimeout(() => rendre(Number.isFinite(video.duration) ? video.duration : 0), 8000);
      video.src = adresse;
    });
  }
  // Dépose un fichier à une adresse signée, en suivant l'avancement.
  function deposer(adresse, fichier, type, suivi) {
    return new Promise((resolve) => {
      const x = new XMLHttpRequest();
      x.open('PUT', adresse);
      x.setRequestHeader('Content-Type', type);
      x.setRequestHeader('x-upsert', 'false');
      if (suivi) x.upload.onprogress = (e) => { if (e.lengthComputable) suivi(Math.round((e.loaded / e.total) * 100)); };
      x.timeout = 15 * 60 * 1000;
      x.onload = () => resolve(x.status >= 200 && x.status < 300);
      x.onerror = x.onabort = x.ontimeout = () => resolve(false);
      x.send(fichier);
    });
  }
  async function ajouter(fichier, titre, catalogue, leRayon) {
    if (envoi || !fichier) return;
    const type = fichier.type || (/\.mov$/i.test(fichier.name) ? 'video/quicktime' : /\.webm$/i.test(fichier.name) ? 'video/webm' : /\.mp4$/i.test(fichier.name) ? 'video/mp4' : '');
    if (!['video/mp4', 'video/webm', 'video/quicktime'].includes(type)) return dire(TEXTES.format);
    if (fichier.size > POIDS_MAX) return dire(TEXTES.lourde);
    envoi = true;
    dire('Préparation de la vidéo…');
    const fin = (texte, relire = false) => {
      envoi = false; etat = texte;
      if (!relire) return dire(texte);
      panel.querySelectorAll('.bvAjout').forEach((f) => f.reset());
      return charger();
    };
    const lu = await lireFichier(fichier);
    if (!lu.duree) return fin(TEXTES.format);
    if (lu.duree > DUREE_MAX) return fin(TEXTES.longue);
    const r = await fonction({ action: 'deposer', titre, duree: Math.max(1, Math.round(lu.duree)), poids: fichier.size, type, catalogue, rayon: leRayon || null });
    if (r.status !== 200) return fin({ 402: TEXTES.club, 429: TEXTES.trop, 409: TEXTES.pleine, 403: TEXTES.refuse, 400: TEXTES.format }[r.status] || TEXTES.reseau);
    if (!(await deposer(r.data.envoi, fichier, type, (p) => dire(`Envoi de la vidéo… ${p} %`)))) return fin(TEXTES.reseau);
    if (lu.image) await deposer(r.data.vignette, lu.image, 'image/jpeg');
    const { error } = await appeler('video_confirmer', { p_id: r.data.id });
    fin(error ? (error.code === '22023' ? TEXTES.format : TEXTES.reseau) : 'Vidéo ajoutée.', true);
  }
  async function retirer() {
    const id = aRetirer;
    aRetirer = '';
    const r = await fonction({ action: 'retirer', id });
    etat = r.status === 200 || r.status === 403 ? '' : TEXTES.reseau;
    await charger();
  }

  // ---------- Ouvrir, fermer ----------
  async function ouvrir({ spoken = '' } = {}) {
    vue = 'accueil'; page = 0; courante = ''; etat = ''; aRetirer = ''; mot = '';
    if (ficheDe !== qui()) { fiche = null; ficheDe = ''; }
    dessiner();
    // L'écran peut rester ouvert des heures (une peluche posée) : les adresses sont redemandées régulièrement.
    clearInterval(minuteur);
    minuteur = setInterval(() => { if (!ouvert()) return clearInterval(minuteur); if (!document.hidden) charger(); }, RELECTURE_MS);
    await charger();
    if (!ouvert() || !spoken) return;
    // « BeyaBear’s, mets une vidéo » : celle dont on dit le titre, sinon une préférée, sinon la première.
    const dit = ` ${simple(spoken)} `, liste = toutes();
    const v = liste.find((x) => simple(x.titre).length > 2 && dit.includes(` ${simple(x.titre)} `)) || liste.find((x) => x.coeur) || liste[0];
    if (v) jouer(v.id, v.sorte === 'courte' ? 'courtes' : 'longues');
  }
  function fermer() {
    clearInterval(minuteur);
    screen.querySelector('.bvVideo')?.pause();
    vue = 'accueil'; courante = ''; mot = '';
  }
  // L'identité vient de changer (connexion, déconnexion, peluche retirée) : rien de l'ancienne fiche ne doit rester.
  function oublier() {
    if (ficheDe === qui()) return;
    fiche = null; ficheDe = '';
    if (ouvert()) { vue = 'accueil'; courante = ''; dessiner(); charger(); }
  }

  document.addEventListener('click', (evenement) => {
    const d = evenement.target.closest?.('button')?.dataset;
    if (!d || !ouvert()) return;
    if (d.bvRayon) {
      rayon = d.bvRayon; page = 0;
      // Les courtes se regardent tout de suite, l'une après l'autre ; les autres se choisissent.
      if (rayon === 'courtes' && choix('courtes').length) return jouer(choix('courtes')[0].id, 'courtes');
      vue = rayon;
      return dessinerOeil();
    }
    if ('bvAccueil' in d) return (vue = 'accueil'), dessinerOeil();
    if ('bvPage' in d) return page++, dessinerOeil();
    if (d.bvJouer) { const v = trouver(d.bvJouer); return v && jouer(v.id, evenement.target.closest('.eo') ? vue : v.sorte === 'courte' ? 'courtes' : 'longues'); }
    if ('bvRetour' in d) return retour();
    if ('bvSuivante' in d) return voisine(1);
    if ('bvCoeur' in d) return coeur();
    if (d.bvRetirer) return (aRetirer = d.bvRetirer), dessinerPanneau();
    if ('bvRetirerOui' in d) return retirer();
    if ('bvAnnuler' in d) return (aRetirer = ''), dessinerPanneau();
    if (d.bvMasquer) { const v = trouver(d.bvMasquer); return v && appeler('video_masquer', { p_id: v.id, p_masquer: !v.masquee }).then(charger); }
  });
  document.addEventListener('change', (evenement) => {
    if (evenement.target.id !== 'bvMinutes') return;
    appeler('videos_regler', { p_minutes: evenement.target.value ? Number(evenement.target.value) : null }).then(({ error }) => { etat = error ? TEXTES.reseau : ''; charger(); });
  });
  document.addEventListener('submit', (evenement) => {
    const f = evenement.target.closest?.('.bvAjout');
    if (!f) return;
    evenement.preventDefault();
    const fichier = f.elements.fichier.files?.[0], titre = f.elements.titre.value.trim();
    if (!fichier || !titre) return;
    document.activeElement?.blur?.();
    ajouter(fichier, titre, Boolean(f.dataset.bvCatalogue), f.elements.rayon?.value);
  });
  // Les courtes défilent d'un glissement du doigt, vers le haut ou vers le bas.
  document.addEventListener('pointerdown', (e) => { glisse = ouvert() && vue === 'lecture' && rayon === 'courtes' && e.target.closest?.('.bvVideo') ? e.clientY : null; });
  document.addEventListener('pointerup', (e) => {
    if (glisse === null) return;
    const dy = e.clientY - glisse;
    glisse = null;
    if (Math.abs(dy) > 40 && vue === 'lecture' && rayon === 'courtes') voisine(dy < 0 ? 1 : -1);
  });
  document.addEventListener('pointercancel', () => { glisse = null; });

  return { ouvrir, fermer, charger, prevenir, oublier, get vue() { return vue; }, get fiche() { return fiche; } };
})();
