// Messages dans l'œil de la peluche. L'enfant ne sait pas écrire : il touche une personne, la peluche lui lit ses
// messages à voix haute, et il répond en parlant (la peluche écrit pour lui), par un autocollant ou par un signe.
// Tout tient dans l'écran rond, en gros boutons. Chargé après ecrits.js, qui garde le lien avec le serveur
// (ECRITS.oeil). Les textes d'ici sont déjà dans la langue de l'application : le traducteur n'y touche pas (data-brut).

const ECRITS_OEIL = (() => {
  const T = {
    fr: {
      titre: 'Messages', touche: 'Touche quelqu’un', vide: 'Personne à qui écrire pour l’instant.', instant: 'Un instant…', parents: 'Mes parents', suite: 'Suite', toi: 'Toi :',
      dit: (n) => `${n} te dit :`, ecrit: (n) => `${n} t’a écrit !`, bonjour: (n) => `Dis bonjour à ${n} !`, auto: (n, m) => `${n} t’envoie un autocollant : ${m}`,
      ecoute: 'Je t’écoute…', rien: 'Je n’ai rien entendu. Touche le micro.', veux: 'Tu veux dire :', veuxDit: (x) => `Tu veux dire : ${x} ?`,
      envoye: (n) => `Envoyé à ${n} !`, rate: 'Ça n’est pas parti. Réessaie.', trop: 'Trop de messages aujourd’hui. À demain !', coupe: 'Les messages sont coupés pour l’instant.',
      micro: 'Le micro ne marche pas ici. Choisis un mot.', autos: 'Autocollants', signes: 'Ton signe', aime: (n) => `${n} a réagi !`,
      photo: (n) => `${n} t’envoie une photo !`, enCours: (n) => `${n} écrit…`, sourire: 'Souris !', onEnvoie: 'On l’envoie ?', camera: 'La caméra ne marche pas ici.',
      b: { retour: 'Retour', ecouter: 'Écouter', parler: 'Parler', autos: 'Autocollants', reagir: 'Réagir', oui: 'Envoyer', encore: 'Recommencer', mots: 'Mots tout prêts', photo: 'Prendre une photo', clic: 'Clic !' },
    },
    en: {
      titre: 'Messages', touche: 'Tap someone', vide: 'No one to write to yet.', instant: 'One moment…', parents: 'My parents', suite: 'More', toi: 'You:',
      dit: (n) => `${n} says:`, ecrit: (n) => `${n} wrote to you!`, bonjour: (n) => `Say hello to ${n}!`, auto: (n, m) => `${n} sends you a sticker: ${m}`,
      ecoute: 'I’m listening…', rien: 'I didn’t hear anything. Tap the microphone.', veux: 'You mean:', veuxDit: (x) => `You mean: ${x}?`,
      envoye: (n) => `Sent to ${n}!`, rate: 'It didn’t go. Try again.', trop: 'Too many messages today. See you tomorrow!', coupe: 'Messages are turned off for now.',
      micro: 'The microphone doesn’t work here. Pick a word.', autos: 'Stickers', signes: 'Your reaction', aime: (n) => `${n} reacted!`,
      photo: (n) => `${n} sends you a photo!`, enCours: (n) => `${n} is writing…`, sourire: 'Smile!', onEnvoie: 'Shall we send it?', camera: 'The camera doesn’t work here.',
      b: { retour: 'Back', ecouter: 'Listen', parler: 'Speak', autos: 'Stickers', reagir: 'React', oui: 'Send', encore: 'Try again', mots: 'Ready-made words', photo: 'Take a photo', clic: 'Click!' },
    },
    es: {
      titre: 'Mensajes', touche: 'Toca a alguien', vide: 'Nadie a quien escribir por ahora.', instant: 'Un momento…', parents: 'Mis padres', suite: 'Más', toi: 'Tú:',
      dit: (n) => `${n} te dice:`, ecrit: (n) => `¡${n} te ha escrito!`, bonjour: (n) => `¡Saluda a ${n}!`, auto: (n, m) => `${n} te manda una pegatina: ${m}`,
      ecoute: 'Te escucho…', rien: 'No he oído nada. Toca el micrófono.', veux: 'Quieres decir:', veuxDit: (x) => `¿Quieres decir: ${x}?`,
      envoye: (n) => `¡Enviado a ${n}!`, rate: 'No se ha enviado. Inténtalo otra vez.', trop: 'Demasiados mensajes hoy. ¡Hasta mañana!', coupe: 'Los mensajes están apagados por ahora.',
      micro: 'El micrófono no funciona aquí. Elige una palabra.', autos: 'Pegatinas', signes: 'Tu reacción', aime: (n) => `¡${n} ha reaccionado!`,
      photo: (n) => `¡${n} te manda una foto!`, enCours: (n) => `${n} está escribiendo…`, sourire: '¡Sonríe!', onEnvoie: '¿La enviamos?', camera: 'La cámara no funciona aquí.',
      b: { retour: 'Volver', ecouter: 'Escuchar', parler: 'Hablar', autos: 'Pegatinas', reagir: 'Reaccionar', oui: 'Enviar', encore: 'Repetir', mots: 'Palabras listas', photo: 'Hacer una foto', clic: '¡Clic!' },
    },
  };
  const LANGUE_VOIX = { fr: 'fr-FR', en: 'en-US', es: 'es-ES' };
  const PAR_PAGE = 5, AUTOS_PAR_PAGE = 6, LONG = 90, COUPE = 220;

  let vue = 'cercle'; // cercle | personne | parler | confirme | mots | autos | reagir | envoye | camera | cliche | pleine
  let qui = null; // la personne ouverte : { avec, proche, prenom }
  let messages = []; // ses écrits, du plus récent au plus ancien
  let page = 0, pageAutos = 0;
  let phrase = null; // ce que la peluche est en train de dire : { texte, image }
  let note = '';
  let charge = false, envoi = false;
  let entendu = '', texte = '';
  let ecoute = null; // la reconnaissance vocale en cours
  let tourLecture = 0, minuteur = 0, noteMinuteur = 0;
  let flux = null, cliche = null, pleine = ''; // la caméra ouverte, la photo prise (à envoyer), la photo vue en grand

  const E = () => ECRITS.oeil;
  const t = () => T[E().langue()];
  const actif = () => E().role() === 'peluche' && E().ouvert();
  const nomDe = (c) => c.prenom || (c.avec === 'parent' ? t().parents : 'BeyaBear’s');
  const memeQue = (c) => Boolean(qui && c && E().cle(qui) === E().cle(c));
  const court = (x) => (x.length > COUPE ? x.slice(0, COUPE) + '…' : x);
  // L'œil peut-il montrer une annonce ? Ni appel, ni enregistrement, ni autre application, ni vidéo en cours.
  const libre = () => !E().occupe() && !MSG.occupe && !FIL.occupe && ['home', 'menu', 'call'].includes(state.screen)
    && !document.querySelector('#screen video, #screen audio, #screen canvas');

  // ---------- Dessiner ----------
  const poser = (html, classe = '') => { screen.innerHTML = `<div class="eo ${classe}" data-brut>${html}</div>`; };
  const bouton = (attribut, signe, nom, classe = '') => `<button class="eoBtn ${classe}" type="button" ${attribut} aria-label="${esc(nom)}">${signe}</button>`;
  const retourBtn = () => bouton('data-eo-retour', '‹', t().b.retour);
  const image = (id, classe = 'eoAuto') => `<img class="${classe}" src="${E().auto(id)?.[1] || ''}" alt="${esc(E().motAuto(id))}">`;

  function cercle() {
    const liste = E().liste;
    if (!liste) return poser(`<small>${esc(t().titre)}</small><div class="eoCentre"><p>${esc(t().instant)}</p></div><div></div>`);
    const gens = liste.conversations, pages = Math.max(1, Math.ceil(gens.length / PAR_PAGE));
    page %= pages;
    const ronds = gens.slice(page * PAR_PAGE, page * PAR_PAGE + PAR_PAGE).map((c) => `<button class="eoPers" type="button" data-eo-qui="${esc(E().cle(c))}">
      <b>${esc(nomDe(c).slice(0, 1).toUpperCase())}</b><span>${esc(nomDe(c))}</span>${c.non_lus ? `<em>${c.non_lus}</em>` : ''}</button>`).join('');
    const suite = pages > 1 ? `<button class="eoPers eoSuite" type="button" data-eo-page><b>›</b><span>${esc(t().suite)}</span></button>` : '';
    poser(`<div class="waTete ecritsTete"><img src="m/messages.webp" alt=""><small>${esc(t().titre)}</small></div><div class="eoGens">${ronds ? ronds + suite : `<p>${esc(note || t().vide)}</p>`}</div><div class="eoAide">${ronds ? esc(t().touche) : ''}</div>`, 'eoCercle');
  }
  const imagePhoto = (id) => (E().adresse(id) ? `<button class="eoPhotoBtn" type="button" data-eo-pleine="${id}" aria-label="📷"><img class="eoPhoto" src="${esc(E().adresse(id))}" alt=""></button>` : '<p>📷</p>');
  function contenu(m) {
    if (m.sorte === 'photo') return imagePhoto(m.id);
    return m.sorte === 'autocollant' ? `${image(m.texte)}<p>${esc(E().motAuto(m.texte))}</p>` : `<p>${esc(court(m.texte))}</p>`;
  }
  function personne() {
    const nom = nomDe(qui), recu = messages.find((m) => !m.a_moi), dernier = messages[0];
    let centre, long = false;
    if (charge) centre = `<p>${esc(t().instant)}</p>`;
    else if (phrase) { centre = `${phrase.image ? image(phrase.image) : phrase.photo ? imagePhoto(phrase.photo) : ''}<p>${esc(court(phrase.texte))}</p>`; long = phrase.texte.length > LONG; }
    else if (!dernier) centre = `<p>${esc(t().bonjour(nom))}</p>`;
    else {
      centre = `<i>${esc(dernier.a_moi ? t().toi : `${nom} :`)}</i>${contenu(dernier)}${dernier.reaction ? `<em class="eoSigne">${E().SIGNES[dernier.reaction] || ''}</em>` : ''}`;
      long = dernier.sorte === 'texte' && dernier.texte.length > LONG;
    }
    poser(`<small>${esc(nom)}</small><div class="eoCentre${long ? ' long' : ''}">${centre}${note ? `<p class="eoNote">${esc(note)}</p>` : ''}</div>
      <div class="eoBas">${retourBtn()}${recu ? bouton('data-eo-ecouter', '▶', t().b.ecouter) : ''}${bouton('data-eo-parler', ICON.mic, t().b.parler, 'fort')}${
        bouton('data-eo-autos', '🙂', t().b.autos)}${recu ? bouton('data-eo-reagir', recu.reaction ? E().SIGNES[recu.reaction] : '♡', t().b.reagir) : ''}</div>`, 'eoPersonne');
  }
  function ecranParler() {
    poser(`<small>${esc(nomDe(qui))}</small><div class="eoCentre"><span class="eoMicro">${ICON.mic}</span><p>${esc(entendu || note || t().ecoute)}</p></div>
      <div class="eoBas">${retourBtn()}${ecoute ? '' : bouton('data-eo-parler', ICON.mic, t().b.parler, 'fort')}${bouton('data-eo-mots', 'Aa', t().b.mots)}</div>`, `eoParler${ecoute ? ' ecoute' : ''}`);
  }
  function ecranConfirme() {
    poser(`<small>${esc(nomDe(qui))}</small><div class="eoCentre${texte.length > LONG ? ' long' : ''}"><i>${esc(t().veux)}</i><p>${esc(court(texte))}</p></div>
      <div class="eoBas">${retourBtn()}${bouton('data-eo-parler', '↺', t().b.encore)}${bouton('data-eo-oui', '✓', t().b.oui, 'fort')}</div>`, 'eoConfirme');
  }
  function ecranMots() {
    const mots = E().MOTS[E().langue()];
    poser(`<small>${esc(nomDe(qui))}</small><div class="eoCentre">${note ? `<p class="eoNote">${esc(note)}</p>` : ''}<div class="eoMots">${
      mots.map((mot, i) => `<button type="button" data-eo-mot="${i}">${esc(mot)}</button>`).join('')}</div></div><div class="eoBas">${retourBtn()}</div>`, 'eoMotsVue');
  }
  function ecranAutos() {
    const tous = E().AUTOS, pages = Math.ceil(tous.length / AUTOS_PAR_PAGE);
    pageAutos %= pages;
    poser(`<small>${esc(t().autos)}</small><div class="eoAutos">${tous.slice(pageAutos * AUTOS_PAR_PAGE, pageAutos * AUTOS_PAR_PAGE + AUTOS_PAR_PAGE)
      .map(([id]) => `<button type="button" data-eo-auto="${id}" aria-label="${esc(E().motAuto(id))}">${image(id, '')}</button>`).join('')}</div>
      <div class="eoBas">${retourBtn()}${bouton('data-eo-camera', '📷', t().b.photo)}${pages > 1 ? bouton('data-eo-autos-page', '›', t().suite) : ''}</div>`, 'eoAutosVue');
  }
  function ecranReagir() {
    const recu = messages.find((m) => !m.a_moi);
    poser(`<small>${esc(t().signes)}</small><div class="eoSignes">${Object.entries(E().SIGNES).map(([k, v]) => `<button type="button" data-eo-signe="${k}"${recu?.reaction === k ? ' class="choisi"' : ''}>${v}</button>`).join('')}</div>
      <div class="eoBas">${retourBtn()}</div>`, 'eoReagirVue');
  }
  // L'enfant se prend en photo dans l'œil, puis choisit de l'envoyer ou de recommencer.
  function ecranCamera() {
    poser(`<video class="eoVideo" autoplay playsinline muted></video><p class="eoSur">${esc(note || t().sourire)}</p>
      <div class="eoBas">${retourBtn()}${flux ? bouton('data-eo-clic', '●', t().b.clic, 'fort') : ''}</div>`, 'eoCamera');
    const video = screen.querySelector('.eoVideo');
    if (video && flux) video.srcObject = flux;
  }
  function ecranCliche() {
    poser(`<img class="eoPleineImg" src="${esc(cliche?.url || '')}" alt=""><p class="eoSur">${esc(t().onEnvoie)}</p>
      <div class="eoBas">${retourBtn()}${bouton('data-eo-camera', '↺', t().b.encore)}${bouton('data-eo-photo-oui', '✓', t().b.oui, 'fort')}</div>`, 'eoCamera');
  }
  function ecranPleine() {
    poser(`<img class="eoPleineImg" src="${esc(E().adresse(pleine))}" alt=""><div></div><div class="eoBas">${retourBtn()}</div>`, 'eoCamera');
  }
  const ECRANS = { cercle, personne, parler: ecranParler, confirme: ecranConfirme, mots: ecranMots, autos: ecranAutos, reagir: ecranReagir, camera: ecranCamera, cliche: ecranCliche, pleine: ecranPleine };
  const montrer = (v) => { vue = v; if (actif()) ECRANS[v](); };

  // ---------- Lire ----------
  async function recharger() {
    const c = qui;
    if (!c) return false;
    const { data, error } = await E().appeler('ecrits_lire', { p_avec: c.avec, p_avec_proche: c.proche || null });
    if (c !== qui) return false;
    if (error || !data?.messages) {
      note = error?.code === '42501' ? t().coupe : t().rate;
      // La personne n'est plus dans le cercle : retour au cercle.
      if (error?.code === 'P0002') { qui = null; note = ''; montrer('cercle'); ECRITS.charger(); }
      return false;
    }
    messages = data.messages;
    E().chercherPhotos(messages).then((neuf) => { if (neuf && c === qui && vue === 'personne' && actif()) personne(); });
    return true;
  }
  // La peluche lit à voix haute, phrase après phrase, et note chaque écrit comme écouté.
  async function lire(aLire) {
    const tour = ++tourLecture, nom = nomDe(qui);
    stopSpeaking();
    // La peluche ne doit pas s'écouter lire : un écrit pourrait contenir « BeyaBear’s, appelle… ».
    stopRecognizer();
    const voix = speechRun;
    for (const m of aLire) {
      if (!m.lu) { m.lu = true; E().appeler('ecrit_lu', { p_id: m.id }).then(() => ECRITS.charger(), () => {}); }
      // Chacun dans sa langue (Club) : un écrit qui semble venir d'une autre langue est lu traduit.
      let dit = m.texte;
      if (m.sorte === 'texte' && E().liste?.club && E().etranger(dit)) dit = (await E().traduire(m.id)) || dit;
      if (tour !== tourLecture || voix !== speechRun) return;
      const phrases = m.sorte === 'autocollant' ? [{ texte: t().auto(nom, E().motAuto(m.texte)), image: m.texte }]
        : m.sorte === 'photo' ? [{ texte: t().photo(nom), photo: m.id }]
        : [{ texte: t().dit(nom) }, ...splitSentences(dit).map((x) => ({ texte: x }))];
      for (const p of phrases) {
        if (tour !== tourLecture || voix !== speechRun || vue !== 'personne' || !actif()) return;
        phrase = p;
        personne();
        await sayWithDevice(p.texte);
      }
    }
    if (tour !== tourLecture) return;
    phrase = null;
    if (vue !== 'personne' || !actif()) return reveiller();
    // Ce qui est arrivé pendant la lecture se lit à la suite (sauf pendant les heures calmes).
    const lu = await recharger();
    if (tour !== tourLecture || vue !== 'personne' || !actif()) return;
    if (lu && nonEcoutes().length && !E().liste?.calme) return lire(nonEcoutes());
    personne();
    reveiller();
  }
  // L'écoute continue (« BeyaBear’s… ») reprend quand Messages n'occupe plus ni la voix ni le micro.
  function reveiller() {
    setTimeout(() => { if (!ecoute && !phrase && typeof state !== 'undefined' && state.wake) startWake(); }, 700);
  }
  const nonEcoutes = () => messages.filter((m) => !m.a_moi && !m.lu).reverse();
  async function ouvrirPersonne(k) {
    const c = E().liste?.conversations.find((x) => E().cle(x) === k);
    if (!c) return montrer('cercle');
    arreter();
    qui = { avec: c.avec, proche: c.proche, prenom: c.prenom };
    messages = []; note = ''; charge = true;
    montrer('personne');
    const lu = await recharger();
    charge = false;
    if (!qui || vue !== 'personne' || !actif()) return;
    personne();
    if (lu && nonEcoutes().length) lire(nonEcoutes());
    else reveiller();
  }
  // Retour à la personne après un envoi, un signe ou une écoute : ce qui est arrivé entre-temps se lit.
  async function revenir() {
    arreter();
    note = '';
    montrer('personne');
    const lu = await recharger();
    if (!qui || vue !== 'personne' || !actif()) return;
    personne();
    if (lu && nonEcoutes().length) lire(nonEcoutes());
    else reveiller();
  }

  // ---------- Parler ----------
  function arreterEcoute() {
    const r = ecoute;
    ecoute = null;
    if (!r) return;
    try { r.abort(); } catch {}
    if (recognizer === r) recognizer = null;
    eye.classList.remove('listening');
  }
  function fermerCamera() {
    tourCamera++;
    flux?.getTracks().forEach((piste) => piste.stop());
    flux = null;
    if (cliche) { URL.revokeObjectURL(cliche.url); cliche = null; }
  }
  function arreter() {
    tourLecture++;
    phrase = null;
    clearTimeout(minuteur);
    arreterEcoute();
    fermerCamera();
    stopSpeaking();
  }
  let tourCamera = 0;
  async function camera() {
    arreter();
    note = '';
    const tour = ++tourCamera;
    montrer('camera');
    try {
      const ouvert = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 960 } }, audio: false });
      // Entre-temps l'enfant est parti, ou a rouvert la caméra : ce flux-ci est rendu tout de suite.
      if (tour !== tourCamera || vue !== 'camera' || !actif()) return ouvert.getTracks().forEach((piste) => piste.stop());
      flux = ouvert;
    } catch { if (tour === tourCamera) note = t().camera; }
    if (tour === tourCamera && vue === 'camera' && actif()) ecranCamera();
  }
  // Le cliché : un carré pris au centre de l'image, comme l'œil le montre.
  function clic() {
    const video = screen.querySelector('.eoVideo');
    if (!video?.videoWidth) return;
    const cote = Math.min(video.videoWidth, video.videoHeight), toile = Object.assign(document.createElement('canvas'), { width: 960, height: 960 });
    toile.getContext('2d').drawImage(video, (video.videoWidth - cote) / 2, (video.videoHeight - cote) / 2, cote, cote, 0, 0, 960, 960);
    toile.toBlob((image) => {
      if (!image || vue !== 'camera') return;
      flux?.getTracks().forEach((piste) => piste.stop());
      flux = null;
      cliche = { image, url: URL.createObjectURL(image) };
      montrer('cliche');
    }, 'image/jpeg', 0.85);
  }
  async function envoyerCliche() {
    if (envoi || !cliche || !qui) return;
    envoi = true;
    const c = qui, image = cliche.image;
    poser(`<p>${esc(t().instant)}</p>`, 'eoAnnonce');
    const parti = await E().envoyerPhoto(image, c);
    envoi = false;
    if (c !== qui || !actif()) return;
    fermerCamera();
    if (!parti) { note = t().rate; vue = 'personne'; return personne(); }
    vue = 'envoye';
    poser(`<img class="eoCoucou" src="masc-coucou.webp" alt=""><p>${esc(t().envoye(nomDe(c)))}</p>`, 'eoAnnonce eoEnvoye');
    sayWithDevice(t().envoye(nomDe(c)));
    ECRITS.charger();
    minuteur = setTimeout(() => { if (vue === 'envoye' && c === qui) revenir(); }, 1900);
  }
  function parler() {
    arreter();
    primeSpeech();
    entendu = ''; note = '';
    if (!SpeechRecognition) { note = t().micro; return montrer('mots'); }
    stopRecognizer();
    let refuse = false;
    const r = new SpeechRecognition();
    ecoute = recognizer = r;
    r.lang = LANGUE_VOIX[E().langue()];
    r.interimResults = true;
    eye.classList.add('listening');
    r.onresult = (evenement) => {
      if (ecoute !== r) return;
      entendu = Array.from(evenement.results).map((x) => x[0].transcript).join(' ').replace(/\s+/g, ' ').trim();
      if (vue === 'parler' && actif()) ecranParler();
    };
    r.onerror = (evenement) => { if (['not-allowed', 'service-not-allowed', 'audio-capture'].includes(evenement.error)) refuse = true; };
    r.onend = () => {
      if (recognizer === r) recognizer = null;
      eye.classList.remove('listening');
      if (ecoute !== r) return;
      ecoute = null;
      if (vue !== 'parler' || !actif()) return;
      if (refuse) { note = t().micro; reveiller(); return montrer('mots'); }
      if (!entendu) { note = t().rien; reveiller(); return ecranParler(); }
      texte = entendu.slice(0, 300);
      montrer('confirme');
      sayWithDevice(t().veuxDit(texte));
    };
    montrer('parler');
    E().appeler('ecrit_saisie', { p_vers: qui.avec, p_vers_proche: qui.proche || null });
    try { r.start(); } catch { arreterEcoute(); note = t().micro; montrer('mots'); }
  }

  // ---------- Envoyer ----------
  async function envoyer(quoi, sorte = 'texte') {
    if (envoi || !qui || !quoi) return;
    envoi = true;
    arreter();
    const c = qui;
    const { error } = await E().appeler('ecrit_envoyer', { p_vers: c.avec, p_vers_proche: c.proche || null, p_texte: quoi, p_sorte: sorte });
    envoi = false;
    if (c !== qui || !actif()) return;
    if (error) {
      note = error.code === '57014' ? t().trop : error.code === '42501' ? t().coupe : t().rate;
      vue = 'personne';
      return personne();
    }
    vue = 'envoye';
    poser(`<img class="eoCoucou" src="masc-coucou.webp" alt=""><p>${esc(t().envoye(nomDe(c)))}</p>`, 'eoAnnonce eoEnvoye');
    sayWithDevice(t().envoye(nomDe(c)));
    ECRITS.charger();
    minuteur = setTimeout(() => { if (vue === 'envoye' && c === qui) revenir(); }, 1900);
  }
  async function reagir(signe) {
    const recu = messages.find((m) => !m.a_moi);
    if (!recu) return revenir();
    const voulu = recu.reaction === signe ? null : signe;
    const { error } = await E().appeler('ecrit_reagir', { p_id: recu.id, p_signe: voulu });
    if (!qui || !actif()) return;
    if (error) { note = error.code === '42501' ? t().coupe : t().rate; return revenir(); }
    recu.reaction = voulu;
    if (!voulu) return revenir();
    vue = 'envoye';
    poser(`<b class="eoGrand">${E().SIGNES[voulu]}</b>`, 'eoAnnonce');
    minuteur = setTimeout(() => { if (vue === 'envoye') revenir(); }, 1300);
  }

  // ---------- Ce qui arrive ----------
  // Un écrit vient d'arriver de cette personne.
  function arrive(c) {
    const nom = nomDe(c);
    if (actif()) {
      // Sa conversation est à l'écran : l'écrit s'affiche et se lit. Ailleurs dans Messages : une pastille au cercle.
      // Pendant les heures calmes, rien ne se lit tout seul : l'écrit attend que l'enfant touche l'écran.
      if (memeQue(c) && vue === 'personne' && !phrase && !E().liste?.calme) revenir();
      else if (vue === 'cercle') { cercle(); if (!E().liste?.calme) sayWithDevice(t().ecrit(nom)); }
      return;
    }
    // Heures calmes : la peluche n'annonce rien ; la pastille attend le réveil.
    if (!libre() || E().liste?.calme) return;
    screen.innerHTML = `<div class="eo eoAnnonce" data-brut data-eo-annonce="${esc(E().cle(c))}"><img class="eoCoucou" src="masc-coucou.webp" alt=""><p>${esc(t().ecrit(nom))}</p></div>`;
    sayWithDevice(t().ecrit(nom));
  }
  // Cette personne vient de poser un signe sur un écrit de l'enfant : il s'envole dans l'œil.
  function signe(c) {
    const s = E().SIGNES[c.reaction?.signe];
    if (!s || !(actif() || (libre() && !E().liste?.calme))) return;
    const voile = document.createElement('div');
    voile.className = 'eoVole';
    voile.setAttribute('data-brut', '');
    voile.innerHTML = `<b>${s}</b><span>${esc(t().aime(nomDe(c)))}</span>`;
    // Posé sur l'œil lui-même, au-dessus de l'écran : un écran qui se redessine ne l'efface pas.
    eye.querySelector('.eoVole')?.remove();
    eye.append(voile);
    setTimeout(() => voile.remove(), 2600);
    if (actif() && memeQue(c) && vue === 'personne' && !phrase) recharger().then((lu) => { if (lu && vue === 'personne' && !phrase && actif()) personne(); });
  }

  // « (prénom) écrit… » : affiché quelques secondes sous son dernier message.
  function saisie(signal) {
    if (!actif() || vue !== 'personne' || phrase || !qui || qui.avec !== signal?.de || (qui.proche || null) !== (signal?.proche || null)) return;
    note = t().enCours(nomDe(qui));
    personne();
    clearTimeout(noteMinuteur);
    noteMinuteur = setTimeout(() => { if (note === t().enCours(nomDe(qui || {}))) { note = ''; if (vue === 'personne' && !phrase && actif()) personne(); } }, 5000);
  }

  // ---------- Ouvrir, fermer ----------
  function ouvrir(options = {}) {
    arreter();
    focusEye();
    qui = null; messages = []; note = ''; page = 0; pageAutos = 0; charge = false;
    vue = 'cercle';
    if (options.qui && E().liste) return ouvrirPersonne(options.qui);
    cercle();
  }
  function fermer() {
    tourLecture++;
    phrase = null;
    clearTimeout(minuteur);
    arreterEcoute();
    fermerCamera();
    qui = null; messages = [];
    vue = 'cercle';
    reveiller();
  }
  // Les listes viennent d'être relues : seul le cercle se redessine, pour ne rien interrompre.
  function dessiner() {
    if (!actif()) return;
    if (qui && E().liste && !E().liste.conversations.some((c) => memeQue(c))) { arreter(); qui = null; vue = 'cercle'; }
    if (vue === 'cercle') cercle();
  }

  document.addEventListener('click', (evenement) => {
    const annonce = evenement.target.closest?.('[data-eo-annonce]');
    if (annonce) return go('ecrits', { qui: annonce.dataset.eoAnnonce });
    const d = evenement.target.closest?.('.eo button')?.dataset;
    if (!d || !actif()) return;
    if (d.eoQui) return ouvrirPersonne(d.eoQui);
    if ('eoPage' in d) return page++, cercle();
    if ('eoRetour' in d) {
      if (vue !== 'personne') return revenir();
      arreter();
      qui = null; messages = []; note = '';
      montrer('cercle');
      return ECRITS.charger();
    }
    if ('eoEcouter' in d) { const m = messages.find((x) => !x.a_moi); primeSpeech(); return m && lire([m]); }
    if ('eoParler' in d) return parler();
    if ('eoMots' in d) return arreter(), (note = ''), montrer('mots');
    if (d.eoMot) return envoyer(E().MOTS[E().langue()][Number(d.eoMot)]);
    if ('eoOui' in d) return envoyer(texte);
    if ('eoAutos' in d) return arreter(), (pageAutos = 0), montrer('autos');
    if ('eoAutosPage' in d) return pageAutos++, ecranAutos();
    if (d.eoAuto) return envoyer(d.eoAuto, 'autocollant');
    if ('eoCamera' in d) return camera();
    if ('eoClic' in d) return clic();
    if ('eoPhotoOui' in d) return envoyerCliche();
    if (d.eoPleine) return arreter(), (pleine = d.eoPleine), montrer('pleine');
    if ('eoReagir' in d) return arreter(), montrer('reagir');
    if (d.eoSigne) return reagir(d.eoSigne);
  });

  return { ouvrir, fermer, dessiner, arrive, signe, saisie, get vue() { return vue; } };
})();
