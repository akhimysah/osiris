// Messages vidéo et vocaux : quand l'enfant ou le proche n'est pas disponible, on se laisse un message d'une minute au plus.
// Un proche en laisse un à l'enfant depuis son lien ; la peluche en laisse un à un proche ; le parent voit tout et peut supprimer.
// Les fichiers sont gardés sur le serveur BeyaBear's trente jours au plus (serveur/messages). Chargé après ligne.js ;
// l'écran Appels (app.js) affiche MSG.bloc() et MSG.bouton(proche), et tous les gestes passent par des attributs data-msg-….

const MSG = (() => {
  const DUREE_MAX_S = 60;
  const POIDS_MAX = 8 * 1024 * 1024;
  const TEXTES = {
    club: 'Les messages font partie du Club BeyaBear’s. L’organisateur du cercle peut l’activer depuis son téléphone.',
    pleine: 'La boîte à messages est pleine. Regardez ou supprimez d’anciens messages.',
    trop: 'Trop de messages aujourd’hui. Réessayez demain.',
    refuse: 'Ce lien n’est plus valable. Demandez-en un nouveau.',
    reseau: 'Envoi impossible. Vérifiez Internet et réessayez.',
    requete: 'Ce message n’a pas pu être envoyé. Enregistrez-le de nouveau.',
    illisible: 'Ce message ne peut pas être lu sur cet appareil.',
    long: 'Ce message est trop lourd. Enregistrez-en un plus court.',
  };

  let items = []; // dernière liste lue sur le serveur
  let connus = null; // identifiants déjà vus, pour n'annoncer que les nouveaux
  let mode = ''; // '' | 'choix' | 'rec' | 'apercu' | 'envoi' : un enregistrement occupe le panneau
  let cible = null; // côté peluche : le proche à qui le message est destiné
  let sorte = 'video';
  let flux = null, enregistreur = null, morceaux = [], debut = 0, duree = 0, fichier = null, apercu = '', minuteur = 0;
  let tour = 0; // numéro de l'enregistrement en cours : une ouverture de caméra dépassée est refermée
  let etat = ''; // ligne d'état affichée sous la liste ou sous l'aperçu
  let lecture = null; // lecteur ouvert dans le panneau (proche, parent) : { id, url, sorte }
  let aSupprimer = ''; // message dont on confirme la suppression

  const role = () => LIGNE.moi().role;
  const acces = () => { const m = LIGNE.moi(); return m.role === 'proche' ? { jeton: m.jeton } : m.role === 'peluche' ? { peluche: m.id, secret: m.secret } : {}; };
  const args = () => { const a = acces(); return { p_jeton: a.jeton ?? null, p_peluche: a.peluche ?? null, p_secret: a.secret ?? null }; };
  const redessiner = () => { if (mode) dessiner(); else if (typeof renderCall === 'function' && state.screen === 'call') renderCall(); };

  // La fonction « messages » du serveur : adresses signées pour déposer ou lire un fichier.
  async function fonction(corps) {
    const session = role() === 'parent' ? (await COMPTE.client.auth.getSession()).data.session : null;
    const r = await fetch(COMPTE.FONCTIONS + '/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: COMPTE.CLE, Authorization: 'Bearer ' + (session?.access_token || COMPTE.CLE) },
      body: JSON.stringify({ ...corps, ...acces() }),
    });
    return { status: r.status, data: await r.json().catch(() => ({})) };
  }

  // ---------- Liste ----------
  async function charger() {
    if (!['parent', 'peluche', 'proche'].includes(role())) { items = []; connus = null; return marquer(); }
    const { data, error } = await COMPTE.client.rpc('messages_liste', args());
    if (error || !Array.isArray(data)) return;
    const nouveaux = data.filter((m) => m.a_moi && !m.lu && !(connus && connus.has(m.id)));
    connus = new Set(data.map((m) => m.id));
    items = data;
    marquer();
    if (nouveaux.length) annoncer(nouveaux[0]);
    redessiner();
  }
  const nonLus = () => items.filter((m) => m.a_moi && !m.lu).length;
  // Une pastille sur l'icône Appels du menu tant qu'un message attend.
  function marquer() { document.body.classList.toggle('aMsgs', nonLus() > 0); }
  const auteur = (m) => (m.sens === 'vers_enfant' ? m.proche.prenom : state.family?.prenom_enfant || state.me?.enfant || 'BeyaBear’s');
  function annoncer(m) {
    const texte = `Nouveau message de ${auteur(m)}`;
    toast(texte);
    // L'œil ne l'annonce que s'il est libre : ni appel, ni autre application en cours.
    if (!call.role && !state.incoming && !mode && ['call', 'menu'].includes(state.screen)) sayInEye(texte, 'Appels');
  }

  // ---------- Ce que l'écran Appels affiche ----------
  function bouton(proche) {
    if (role() !== 'peluche') return '';
    return `<button class="btn light msgB" type="button" data-msg-new="${proche.id}" aria-label="Laisser un message à ${esc(proche.name)}">${ICON.chat}Message</button>`;
  }
  function titre(m) {
    const r = role(), enfant = state.family?.prenom_enfant || state.me?.enfant || 'BeyaBear’s';
    if (r === 'parent') return m.sens === 'vers_enfant' ? `${m.proche.prenom} → ${enfant}` : `${enfant} → ${m.proche.prenom}`;
    if (m.a_moi) return `De ${auteur(m)}`;
    return r === 'peluche' ? `Pour ${m.proche.prenom}` : 'Envoyé';
  }
  const jour = (iso) => { try { return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); } catch { return ''; } };
  function ligne(m) {
    const r = role();
    const effacable = r === 'parent' || (r === 'proche' && m.sens === 'vers_enfant') || (r === 'peluche' && m.sens === 'vers_proche');
    return `<li><button class="btn light" type="button" data-msg-play="${m.id}">${m.a_moi && !m.lu ? '<i class="dot" aria-hidden="true"></i>' : ''}<span><b>${esc(titre(m))}</b><small>${m.sorte === 'video' ? 'Vidéo' : 'Voix'} · ${m.duree_s} s · ${esc(jour(m.cree_le))}</small></span></button>${
      effacable ? `<button class="x" type="button" data-msg-del="${m.id}" aria-label="Supprimer ce message">×</button>` : ''
    }</li>${
      aSupprimer === m.id ? '<li class="msgOui"><span>Supprimer ce message ?</span><button class="btn danger" type="button" data-msg-del-oui>Oui, supprimer</button><button class="btn light" type="button" data-msg-cancel>Annuler</button></li>' : ''
    }`;
  }
  function bloc() {
    const r = role();
    if (!['parent', 'peluche', 'proche'].includes(r)) return '';
    const enfant = state.me?.enfant || 'BeyaBear’s';
    const nouveau = r === 'proche' ? `<div class="row"><button class="btn light" type="button" data-msg-new="">${ICON.chat}Message vidéo ou vocal pour ${esc(enfant)}</button></div>` : '';
    const lecteur = lecture
      ? `<div class="msgLecture">${lecture.sorte === 'video' ? `<video id="msgLecteur" controls autoplay playsinline src="${esc(lecture.url)}"></video>` : `<audio id="msgLecteur" controls autoplay src="${esc(lecture.url)}"></audio>`}</div>`
      : '';
    const liste = items.length ? `<ul class="favs msgs">${items.map(ligne).join('')}</ul>` : r === 'parent' ? '<p class="muted">Aucun message pour l’instant.</p>' : '';
    return `${nouveau}${items.length || r === 'parent' ? '<h3 class="sub">Les <em>messages</em></h3>' : ''}${liste}${lecteur}<p class="muted" id="msgEtat" role="status">${esc(etat)}</p>`;
  }

  // ---------- Enregistrer ----------
  const temps = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  function dessiner() {
    const pour = cible ? contacts().find((c) => c.id === cible)?.name : state.me?.enfant || 'BeyaBear’s';
    const annuler = '<button class="btn light" type="button" data-msg-cancel>Annuler</button>';
    let corps = '';
    if (mode === 'choix') {
      corps = `<p>Une minute au plus. Vous pourrez le revoir avant de l’envoyer.</p>
        <div class="row"><button class="btn" type="button" data-msg-sorte="video">${ICON.photo}Vidéo</button><button class="btn light" type="button" data-msg-sorte="voix">${ICON.mic}Voix</button></div>
        <div class="row">${annuler}</div>`;
    } else if (mode === 'rec') {
      corps = `${sorte === 'video' ? '<video class="self" id="msgDirect" autoplay playsinline muted></video>' : '<div class="msgOnde" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>'}
        <p><strong>Enregistrement…</strong> <span id="msgTemps">${temps(DUREE_MAX_S)}</span></p>
        <div class="row"><button class="btn danger" type="button" data-msg-stop>Arrêter</button>${annuler}</div>`;
    } else {
      const envoi = mode === 'envoi';
      corps = `${sorte === 'video' ? `<video id="msgApercu" controls playsinline src="${apercu}"></video>` : `<audio id="msgApercu" controls src="${apercu}"></audio>`}
        <p class="muted">${duree} s</p>
        <div class="row"><button class="btn" type="button" data-msg-send ${envoi ? 'disabled' : ''}>${envoi ? 'Envoi…' : 'Envoyer'}</button><button class="btn light" type="button" data-msg-redo ${envoi ? 'disabled' : ''}>Recommencer</button>${envoi ? '' : annuler}</div>`;
    }
    panel.innerHTML = `<h2>Message pour ${esc(pour || '')}</h2>${corps}<p class="muted" id="msgEtat" role="status">${esc(etat)}</p>`;
    const direct = document.getElementById('msgDirect');
    if (direct && flux) direct.srcObject = flux;
  }
  function liberer() {
    clearInterval(minuteur);
    minuteur = 0;
    if (enregistreur && enregistreur.state !== 'inactive') { enregistreur.onstop = null; try { enregistreur.stop(); } catch {} }
    enregistreur = null;
    flux?.getTracks().forEach((piste) => piste.stop());
    flux = null;
  }
  function oublier() {
    tour++;
    liberer();
    if (apercu) URL.revokeObjectURL(apercu);
    apercu = '';
    fichier = null;
    morceaux = [];
    duree = 0;
  }
  // Ferme l'enregistreur et rend le panneau à l'écran Appels. Appelé aussi quand un appel arrive ou démarre.
  function annuler(message = '') {
    const occupait = Boolean(mode);
    oublier();
    mode = '';
    cible = null;
    aSupprimer = '';
    if (message) etat = message;
    if (occupait || message) redessiner();
  }
  // La famille est-elle membre du Club ? Le serveur le vérifie de toute façon à l'envoi.
  const membre = () => Boolean(role() === 'proche' ? state.me?.membre : state.family?.membre);
  function ouvrir(procheId) {
    if (call.role || call.busy) return;
    stopLecture();
    if (!membre()) { etat = TEXTES.club; return redessiner(); }
    etat = '';
    cible = procheId || null;
    mode = 'choix';
    dessiner();
  }
  const type = (candidats) => candidats.find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
  async function enregistrer(choix) {
    sorte = choix === 'voix' ? 'voix' : 'video';
    oublier();
    etat = '';
    // Deux touchers rapides ouvrent deux fois la caméra : seule la dernière demande est gardée, l'autre est refermée.
    const monTour = ++tour;
    let ouvert;
    try {
      if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('indisponible');
      ouvert = await navigator.mediaDevices.getUserMedia(sorte === 'video' ? { video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: true } : { audio: true });
    } catch (erreur) {
      return monTour === tour ? annuler(cameraError(erreur)) : undefined;
    }
    // Dépassée par une autre demande, ou annulée pendant l'ouverture de la caméra.
    if (monTour !== tour || (mode !== 'choix' && mode !== 'apercu')) return ouvert.getTracks().forEach((piste) => piste.stop());
    flux = ouvert;
    const mime = type(sorte === 'video' ? ['video/mp4', 'video/webm'] : ['audio/mp4', 'audio/webm']);
    try {
      enregistreur = new MediaRecorder(flux, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 600000, audioBitsPerSecond: 48000 });
    } catch (erreur) {
      return annuler(cameraError(erreur));
    }
    morceaux = [];
    const moi = enregistreur;
    moi.ondataavailable = (evenement) => { if (evenement.data?.size) morceaux.push(evenement.data); };
    moi.onstop = () => {
      if (moi !== enregistreur) return;
      duree = Math.min(DUREE_MAX_S, Math.max(1, Math.round((Date.now() - debut) / 1000)));
      fichier = new Blob(morceaux, { type: (moi.mimeType || mime || (sorte === 'video' ? 'video/webm' : 'audio/webm')).split(';')[0] });
      liberer();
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
      const affichage = document.getElementById('msgTemps');
      if (affichage) affichage.textContent = temps(Math.max(0, DUREE_MAX_S - ecoule));
      if (ecoule >= DUREE_MAX_S) arreter();
    }, 250);
  }
  function arreter() {
    clearInterval(minuteur);
    minuteur = 0;
    if (enregistreur && enregistreur.state !== 'inactive') enregistreur.stop();
  }
  async function envoyer() {
    if (mode !== 'apercu' || !fichier) return;
    if (fichier.size > POIDS_MAX) { etat = TEXTES.long; return dessiner(); }
    mode = 'envoi';
    etat = '';
    dessiner();
    let prepare = '';
    // Un envoi qui échoue retire sa fiche en attente : elle ne doit pas occuper la boîte.
    const echec = (texte) => {
      if (prepare) COMPTE.client.rpc('message_supprimer', { p_id: prepare, ...args() }).then(() => {}, () => {});
      if (mode !== 'envoi') return;
      mode = 'apercu';
      etat = texte;
      dessiner();
    };
    try {
      const r = await fonction({ action: 'envoyer', sorte, duree, poids: fichier.size, type: fichier.type, proche: cible });
      if (r.status !== 200) return echec(TEXTES[r.data?.erreur] || TEXTES.reseau);
      prepare = r.data.id;
      const depot = await fetch(r.data.envoi.url, { method: 'PUT', headers: { 'Content-Type': fichier.type, 'x-upsert': 'false' }, body: fichier });
      if (!depot.ok) return echec(TEXTES.reseau);
      const { error } = await COMPTE.client.rpc('message_confirmer', { p_id: r.data.id, ...args() });
      if (error) return echec(TEXTES.reseau);
    } catch {
      return echec(TEXTES.reseau);
    }
    if (mode !== 'envoi') return;
    annuler('Message envoyé.');
    charger();
  }

  // ---------- Regarder ----------
  function stopLecture() {
    lecture = null;
    const dansOeil = screen.querySelector('.msgVideo, .msgAudio');
    if (dansOeil) { dansOeil.pause?.(); screen.replaceChildren(); }
  }
  function illisible() {
    stopLecture();
    etat = TEXTES.illisible;
    if (role() === 'peluche') sayInEye(TEXTES.illisible, 'Appels');
    redessiner();
  }
  async function jouer(id) {
    const m = items.find((x) => x.id === id);
    if (!m || call.role || call.busy) return;
    stopLecture();
    etat = '';
    const r = await fonction({ action: 'lire', id }).catch(() => ({ status: 0, data: {} }));
    if (r.status !== 200) { etat = r.status === 403 ? 'Ce message n’existe plus.' : TEXTES.reseau; charger(); return redessiner(); }
    if (role() === 'peluche') {
      // Sur la peluche, le message se regarde dans l'œil, en grand.
      focusEye();
      if (m.sorte === 'video') screen.innerHTML = `<video class="remote msgVideo" autoplay playsinline src="${esc(r.data.url)}"></video>`;
      else {
        sayInEye(`Message de ${auteur(m)}`, 'Appels');
        screen.insertAdjacentHTML('beforeend', `<audio class="msgAudio" autoplay src="${esc(r.data.url)}"></audio>`);
      }
      screen.querySelector('.msgVideo, .msgAudio')?.play?.().catch(() => toast('Touchez l’œil pour activer le son.'));
    } else lecture = { id, url: r.data.url, sorte: m.sorte };
    redessiner();
    charger(); // le message vient de passer à « regardé »
  }
  async function supprimer() {
    const id = aSupprimer;
    aSupprimer = '';
    if (lecture?.id === id) lecture = null;
    const { error } = await COMPTE.client.rpc('message_supprimer', { p_id: id, ...args() });
    etat = error ? 'Suppression impossible. Réessayez.' : 'Message supprimé.';
    await charger();
    redessiner();
  }

  // ---------- Gestes ----------
  document.addEventListener('click', (evenement) => {
    const d = evenement.target.closest?.('button')?.dataset;
    if (!d) return;
    if ('msgNew' in d) return ouvrir(d.msgNew);
    if (d.msgSorte) return enregistrer(d.msgSorte);
    if ('msgStop' in d) return arreter();
    if ('msgRedo' in d) return (mode = 'choix'), enregistrer(sorte);
    if ('msgSend' in d) return envoyer();
    if ('msgCancel' in d) return mode ? annuler() : ((aSupprimer = ''), redessiner());
    if (d.msgPlay) return jouer(d.msgPlay);
    if (d.msgDel) return (aSupprimer = d.msgDel), redessiner();
    if ('msgDelOui' in d) return supprimer();
  });
  // Les erreurs et fins de lecture ne remontent pas : on les capte à la descente.
  const estLecteur = (cible) => cible?.id === 'msgLecteur' || cible?.classList?.contains('msgVideo') || cible?.classList?.contains('msgAudio');
  document.addEventListener('error', (evenement) => { if (estLecteur(evenement.target)) illisible(); }, true);
  document.addEventListener('ended', (evenement) => {
    if (!estLecteur(evenement.target) || evenement.target.id === 'msgLecteur') return;
    screen.replaceChildren();
    if (state.screen === 'call' && !call.role) sayInEye(nonLus() ? 'Tu as un autre message.' : 'Qui veux-tu appeler ?', 'Appels');
  }, true);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) charger(); });

  return {
    get items() { return items; },
    get occupe() { return Boolean(mode); },
    nonLus, charger, bouton, bloc, annuler, stopLecture,
    // L'adresse (valable cinq minutes) d'un message, pour le lire ailleurs que dans l'écran Appels.
    adresse: async (id) => { const r = await fonction({ action: 'lire', id }).catch(() => ({ status: 0, data: {} })); charger(); return r.status === 200 ? r.data.url : null; },
  };
})();
