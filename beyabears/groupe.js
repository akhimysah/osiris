// « Famille » : l'appel à plusieurs, jusqu'à quatre appareils du même cercle (peluche, organisateur, membres).
// Le serveur tient le salon (qui sonne, qui est dedans) et prévient chacun ; l'image et le son passent directement
// d'un appareil à l'autre, une liaison par paire. Construit à part de l'appel à deux (app.js), auquel il ne touche pas.
// Chargé avant app.js, qui ouvre l'écran par go('groupe'). Réservé au Club.

const GROUPE = (() => {
  const T = {
    fr: { titre: 'Famille', qui: 'Qui appelle-t-on ?', personne: 'Personne à appeler pour l’instant.', appelle: (n) => `${n} appelle la famille`, groupe: 'Appel de groupe',
      sonne: 'sonne…', prepare: 'Un instant…', seul: 'Ça sonne…', appeler: 'Appeler', repondre: 'Répondre', refuser: 'Refuser', raccrocher: 'Raccrocher', micro: 'Couper ou remettre mon micro' },
    en: { titre: 'Family', qui: 'Who shall we call?', personne: 'No one to call yet.', appelle: (n) => `${n} is calling the family`, groupe: 'Group call',
      sonne: 'ringing…', prepare: 'One moment…', seul: 'Ringing…', appeler: 'Call', repondre: 'Answer', refuser: 'Decline', raccrocher: 'Hang up', micro: 'Mute or unmute my microphone' },
    es: { titre: 'Familia', qui: '¿A quién llamamos?', personne: 'Nadie a quien llamar por ahora.', appelle: (n) => `${n} llama a la familia`, groupe: 'Llamada de grupo',
      sonne: 'sonando…', prepare: 'Un momento…', seul: 'Sonando…', appeler: 'Llamar', repondre: 'Responder', refuser: 'Rechazar', raccrocher: 'Colgar', micro: 'Silenciar o activar mi micrófono' },
  };
  const TEXTES = {
    club: 'L’appel à plusieurs fait partie du Club BeyaBear’s.',
    occupe: 'Un appel de groupe est déjà en cours dans votre cercle.',
    ailleurs: 'Vous êtes déjà dans cet appel sur un autre appareil.',
    coupe: 'L’organisateur a coupé les appels entre membres.',
    trop: 'Trop d’appels aujourd’hui. Réessayez demain.',
    fini: 'L’appel est terminé.',
    personne: 'Personne n’a répondu.',
    reseau: 'Connexion impossible. Vérifiez Internet et réessayez.',
  };
  const ETATS = { dedans: 'dans l’appel', sonne: 'sonne…', refuse: 'a refusé', parti: 'est parti' };

  let etape = 'repos'; // repos | choix | appel (on prépare) | sonne (on m'appelle) | dedans
  let salon = null; // la fiche du serveur : { id, moi, sonne, membres }
  let personnes = null, club = true; // qui je peux inviter
  const choisis = new Set();
  let message = '';
  let local = null, canal = null, ice = null, muet = false;
  const pairs = new Map(); // clé d'un participant → { pc, flux }
  let battement = 0, attente = 0, dernierCoucou = 0, dessine = '';
  let tourRelire = 0, changeLe = 0, echecs = 0; // pour écarter une réponse du serveur arrivée trop tard
  let sourd = ''; // l'appel dont on a quitté la sonnerie : il ne resonne pas
  let dernierBloc = ''; // le bouton tel que l'écran Appels l'affiche

  const role = () => LIGNE.moi().role;
  const langue = () => (typeof DEMO_LANG === 'string' && T[DEMO_LANG] ? DEMO_LANG : 'fr');
  const t = () => T[langue()];
  const membre = () => ['parent', 'proche', 'peluche'].includes(role());
  const acces = () => { const m = LIGNE.moi(); return { p_jeton: m.role === 'proche' ? m.jeton : null, p_peluche: m.role === 'peluche' ? m.id : null, p_secret: m.role === 'peluche' ? m.secret : null }; };
  const appeler = async (nom, plus = {}) => { try { return await COMPTE.client.rpc(nom, { ...plus, ...acces() }); } catch { return { error: {} }; } };
  const ecran = () => typeof state !== 'undefined' && state.screen === 'groupe';
  const moi = () => salon?.moi || '';
  const fiche = (cle = moi()) => salon?.membres.find((m) => m.cle === cle) || null;
  const autres = () => (salon?.membres || []).filter((m) => m.cle !== moi());
  const erreur = (e) => ({ BB001: TEXTES.club, '55P03': TEXTES.occupe, '42501': TEXTES.coupe, '57014': TEXTES.trop })[e?.code] || TEXTES.reseau;
  // Un appel à deux en cours, ou qui sonne : l'appel de groupe ne s'impose pas par-dessus.
  const prisAilleurs = () => typeof call !== 'undefined' && Boolean(call.role || call.busy || state.incoming);

  // ---------- Le salon, relu sur le serveur ----------
  async function relire() {
    if (!membre()) { if (etape !== 'repos') finir(''); salon = null; return; }
    const tour = ++tourRelire, debut = Date.now();
    const { data, error } = await appeler('salon_etat', { p_vivant: etape === 'dedans' });
    // Une réponse demandée avant que j'entre ou sorte, ou doublée par une plus récente, ne vaut plus rien.
    if (tour !== tourRelire || debut < changeLe) return;
    if (error) {
      // Lien retiré, ou serveur injoignable depuis vingt secondes : on ne reste pas en appel, caméra ouverte, pour rien.
      if (etape === 'dedans' && (error.code === 'P0002' || ++echecs >= 5)) finir(error.code === 'P0002' ? '' : TEXTES.reseau);
      return;
    }
    echecs = 0;
    salon = data || null;
    const m = fiche();
    if (etape === 'dedans') {
      if (!salon || m?.etat !== 'dedans') return finir(TEXTES.fini);
      // Plus personne avec moi, et plus personne qui sonne : l'appel s'arrête de lui-même.
      if (!autres().some((x) => x.etat === 'dedans' || (x.etat === 'sonne' && salon.sonne))) {
        return finir(autres().some((x) => x.etat === 'parti') ? TEXTES.fini : TEXTES.personne, true);
      }
      accorder();
      return dessiner();
    }
    if (etape === 'sonne') {
      // Personne n'est plus dedans, ou la sonnerie a assez duré : elle s'arrête. On pourra encore rejoindre l'appel.
      if (!salon || m?.etat !== 'sonne' || !salon.sonne) { etape = 'repos'; ringStop(); clearInterval(battement); battement = 0; if (ecran()) ouvrir(); else redessinerAppels(); }
      return;
    }
    if (etape === 'repos' || etape === 'choix') {
      if (salon && m?.etat === 'sonne' && salon.sonne && salon.id !== sourd && !prisAilleurs()) return entrant();
      if (ecran()) dessiner();
      else redessinerAppels();
    }
  }
  const prevenir = () => { clearTimeout(attente); attente = setTimeout(relire, 300); };
  // L'écran Appels n'est redessiné que si son bouton doit changer : une saisie en cours n'y est pas effacée pour rien.
  const redessinerAppels = () => { if (typeof state !== 'undefined' && state.screen === 'call' && typeof renderCall === 'function' && blocHtml() !== dernierBloc) renderCall(); };

  // ---------- Caméra et micro ----------
  async function prendre() {
    try {
      local = await cameraEtMicro({ facingMode: 'user', width: { ideal: 480 }, height: { ideal: 480 } });
      muet = false;
      return true;
    } catch (e) {
      message = cameraError(e);
      return false;
    }
  }
  function lacher() {
    local?.getTracks().forEach((piste) => piste.stop());
    local = null;
  }

  // ---------- Les liaisons, une par paire d'appareils ----------
  const envoyer = (m) => canal?.send({ type: 'broadcast', event: 'signal', payload: { ...m, de: moi() } });
  function fermerPair(cle) {
    const p = pairs.get(cle);
    if (!p) return;
    pairs.delete(cle);
    try { p.pc.close(); } catch {}
  }
  function liaison(cle) {
    fermerPair(cle);
    const pc = new RTCPeerConnection({ iceServers: ice || state.iceServers });
    const p = { pc, flux: null, ne: Date.now(), n: '' };
    pairs.set(cle, p);
    local.getTracks().forEach((piste) => pc.addTrack(piste, local));
    pc.ontrack = (e) => { if (pairs.get(cle) !== p) return; p.flux = e.streams[0]; dessiner(); };
    // Une liaison qui tombe est refaite : celui dont la clé vient en premier propose, l'autre le lui demande.
    pc.onconnectionstatechange = () => {
      if (pairs.get(cle) !== p || pc.connectionState !== 'failed') return;
      setTimeout(() => { if (pairs.get(cle) === p && etape === 'dedans') (moi() < cle ? offrir(cle) : envoyer({ type: 'pret', vers: cle })); }, 1500);
    };
    return p;
  }
  // Une liaison établie, ou en train de s'établir depuis peu : on n'y touche pas.
  const saine = (cle) => { const p = pairs.get(cle), e = p?.pc.connectionState; return e === 'connected' || ((e === 'new' || e === 'connecting') && Date.now() - p.ne < 12000); };
  // Chaque proposition porte un numéro : la réponse à une ancienne proposition ne se pose pas sur une nouvelle liaison.
  async function offrir(cle) {
    const p = liaison(cle);
    p.n = crypto.randomUUID();
    try {
      recevoirLeSon(p.pc, local);
      await p.pc.setLocalDescription(await p.pc.createOffer());
      await iceComplete(p.pc);
      if (pairs.get(cle) === p) envoyer({ type: 'offer', vers: cle, n: p.n, sdp: p.pc.localDescription.sdp });
    } catch { if (pairs.get(cle) === p) fermerPair(cle); }
  }
  async function accepter(cle, sdp, n) {
    const p = liaison(cle);
    p.n = String(n || '');
    try {
      await p.pc.setRemoteDescription({ type: 'offer', sdp });
      await p.pc.setLocalDescription(await p.pc.createAnswer());
      await iceComplete(p.pc);
      if (pairs.get(cle) === p) envoyer({ type: 'answer', vers: cle, n: p.n, sdp: p.pc.localDescription.sdp });
    } catch { if (pairs.get(cle) === p) fermerPair(cle); }
  }
  // Un message du canal du salon. Seuls ses participants connaissent ce canal ; on n'écoute que ceux de la fiche.
  // On ne se relie qu'à quelqu'un que le serveur dit « dans l'appel » : un invité qui a refusé, ou un membre retiré,
  // ne peut pas se faire envoyer l'image en douce. (Entre participants, chacun se fie à la clé annoncée par l'autre.)
  async function recu(m, relu = false) {
    if (etape !== 'dedans' || !m?.de || m.de === moi() || (m.vers && m.vers !== moi())) return;
    const f = fiche(m.de);
    if (!f) return;
    if (f.etat !== 'dedans') {
      // Il vient peut-être d'entrer : on relit la fiche une fois avant de décider.
      if (relu) return;
      await relire();
      return recu(m, true);
    }
    if (m.type === 'coucou') return saine(m.de) ? null : moi() < m.de ? offrir(m.de) : envoyer({ type: 'pret', vers: m.de });
    if (m.type === 'pret') return moi() < m.de && !saine(m.de) ? offrir(m.de) : null;
    // Seul celui dont la clé vient en premier propose : une proposition venue de l'autre sens est ignorée.
    if (m.type === 'offer' && typeof m.sdp === 'string') return m.de < moi() ? accepter(m.de, m.sdp, m.n) : null;
    if (m.type === 'answer' && typeof m.sdp === 'string') {
      const p = pairs.get(m.de);
      if (p && p.n === m.n && p.pc.signalingState === 'have-local-offer') p.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }).catch(() => {});
      return;
    }
    if (m.type === 'bye') { fermerPair(m.de); return dessiner(); }
  }
  // La fiche vient d'être relue : on lâche ceux qui sont partis, on se rappelle à ceux qu'on n'a pas encore joints.
  function accorder() {
    const la = new Set(autres().filter((m) => m.etat === 'dedans').map((m) => m.cle));
    [...pairs.keys()].forEach((cle) => { if (!la.has(cle)) fermerPair(cle); });
    if ([...la].some((cle) => !pairs.has(cle)) && Date.now() - dernierCoucou > 5000) { dernierCoucou = Date.now(); envoyer({ type: 'coucou' }); }
  }

  // ---------- Entrer, sortir ----------
  async function entrer() {
    etape = 'dedans'; message = ''; changeLe = Date.now(); echecs = 0;
    const id = salon.id;
    if (typeof stopRecognizer === 'function') stopRecognizer();
    keepAwake(true);
    dessiner();
    ice = withRelay([...(await LIGNE.serveursIce()), ...ownTurn()]);
    if (etape !== 'dedans' || salon?.id !== id) return;
    canal = COMPTE.client.channel('beya-salon-' + id, { config: { broadcast: { self: false } } });
    canal.on('broadcast', { event: 'signal' }, (x) => recu(x.payload)).subscribe((statut) => {
      if (statut === 'SUBSCRIBED' && etape === 'dedans' && salon?.id === id) { dernierCoucou = Date.now(); envoyer({ type: 'coucou' }); }
    });
    clearInterval(battement);
    battement = setInterval(relire, 4000);
  }
  function fermerTout() {
    clearInterval(battement);
    battement = 0;
    try { envoyer({ type: 'bye' }); } catch {}
    [...pairs.keys()].forEach(fermerPair);
    if (canal) { try { COMPTE.client.removeChannel(canal); } catch {} canal = null; }
    lacher();
    ringStop();
    keepAwake(false);
    dessine = '';
  }
  // L'appel s'arrête ici (raccroché, salon fermé, erreur). Le serveur est prévenu si l'on était dedans.
  function finir(texte, prevenirServeur = false) {
    const id = salon?.id, etait = etape;
    fermerTout();
    etape = 'repos'; message = texte; changeLe = Date.now();
    if (prevenirServeur && id) appeler('salon_quitter', { p_id: id });
    if (etait === 'dedans' && typeof state !== 'undefined' && state.wake && typeof startWake === 'function') setTimeout(startWake, 800);
    if (ecran()) ouvrir(); else redessinerAppels();
  }
  async function lancer() {
    if (etape !== 'choix' || !choisis.size) return;
    etape = 'appel'; message = '';
    unlockAudio();
    dessiner();
    if (!(await prendre())) { etape = 'choix'; return dessiner(); }
    const { data, error } = await appeler('salon_ouvrir', { p_id: crypto.randomUUID(), p_invites: [...choisis] });
    // Parti pendant la préparation : l'appel tout juste ouvert est refermé, pour ne faire sonner personne dans le vide.
    if (etape !== 'appel') { lacher(); if (data?.id) appeler('salon_quitter', { p_id: data.id }); return; }
    if (error || !data) { lacher(); etape = 'choix'; message = erreur(error); if (error?.code === '55P03') relire(); return dessiner(); }
    salon = data;
    entrer();
  }
  // Un appel de groupe arrive : il sonne, comme un appel à deux.
  function entrant() {
    etape = 'sonne';
    MSG.annuler(); MSG.stopLecture(); FIL.annuler(); ECRITS_OEIL.fermer();
    stopCamera(); stopSpeaking();
    if (!ecran()) go('groupe');
    else dessiner();
    if (etape !== 'sonne') return; // l'écran n'a pas pu s'ouvrir
    ringStart();
    // Pendant la sonnerie, la fiche est relue souvent : elle s'arrête vite si l'appel s'arrête.
    clearInterval(battement);
    battement = setInterval(relire, 5000);
  }
  async function repondre(oui) {
    if (!salon) return;
    const id = salon.id;
    ringStop();
    clearInterval(battement); battement = 0;
    changeLe = Date.now();
    NOTIFS.ranger();
    if (!oui) {
      etape = 'repos'; message = '';
      await appeler('salon_repondre', { p_id: id, p_accepte: false });
      return ouvrir();
    }
    etape = 'appel'; message = '';
    unlockAudio();
    dessiner();
    if (!(await prendre())) { etape = 'choix'; return dessiner(); }
    const { data, error } = await appeler('salon_repondre', { p_id: id, p_accepte: true });
    if (etape !== 'appel') { lacher(); if (data?.id) appeler('salon_quitter', { p_id: id }); return; }
    if (error || !data) { lacher(); etape = 'choix'; message = error?.code === '55P03' ? TEXTES.ailleurs : error?.code === 'P0002' ? TEXTES.fini : TEXTES.reseau; return dessiner(); }
    salon = data;
    entrer();
  }
  function couper() {
    muet = !muet;
    local?.getAudioTracks().forEach((piste) => { piste.enabled = !muet; });
    dessine = '';
    dessiner();
  }

  // ---------- Dessiner ----------
  const bouton = (attribut, signe, nom, classe = '') => `<button class="eoBtn ${classe}" type="button" ${attribut} aria-label="${esc(nom)}">${signe}</button>`;
  // L'appel en cours auquel je pourrais me joindre (je l'ai manqué, refusé, ou quitté).
  const rejoignable = () => Boolean(salon && etape !== 'dedans' && autres().some((m) => m.etat === 'dedans'));
  function dessinerOeil() {
    if (etape === 'dedans') return dessinerVisages();
    dessine = '';
    if (etape === 'sonne') {
      const hote = salon?.membres.find((m) => m.hote);
      screen.innerHTML = `<div class="say ring" data-brut><span><small>${esc(t().groupe)}</small>${esc(t().appelle(hote?.nom || 'BeyaBear’s'))}</span>
        <div class="answer"><button class="yes" data-gp="repondre" type="button" aria-label="${esc(t().repondre)}">${ICON.call}</button><button class="no" data-gp="refuser" type="button" aria-label="${esc(t().refuser)}">${ICON.call}</button></div></div>`;
      return;
    }
    if (etape === 'appel') { screen.innerHTML = `<div class="eo eoAnnonce" data-brut><p>${esc(t().prepare)}</p></div>`; return; }
    const liste = (personnes || []).slice(0, 6);
    const ronds = liste.map((p) => `<button class="eoPers gpQui${choisis.has(p.cle) ? ' choisi' : ''}" type="button" data-gp-qui="${esc(p.cle)}"><b>${esc(p.nom.slice(0, 1).toUpperCase())}</b><span>${esc(p.nom)}</span></button>`).join('');
    const centre = !membre() || !personnes ? `<p>${esc(personnes ? t().personne : t().prepare)}</p>` : ronds || `<p>${esc(t().personne)}</p>`;
    screen.innerHTML = `<div class="eo gpChoix" data-brut><small>${esc(rejoignable() ? t().groupe : t().qui)}</small><div class="eoGens">${centre}</div>
      <div class="eoBas">${rejoignable() ? bouton('data-gp="repondre"', '📞', t().repondre, 'fort oui') : bouton('data-gp="lancer"', '📞', t().appeler, `fort oui${choisis.size ? '' : ' eteint'}`)}</div></div>`;
  }
  // Les visages : un par personne présente, une attente pour qui sonne encore. Redessiné seulement si la liste change.
  function dessinerVisages() {
    const vus = autres().filter((m) => m.etat === 'dedans' || (m.etat === 'sonne' && salon.sonne));
    const signature = vus.map((m) => `${m.cle}:${m.etat}:${pairs.get(m.cle)?.flux ? 1 : 0}`).join('|') + (muet ? 'm' : '');
    if (signature !== dessine || !screen.querySelector('.gp')) {
      dessine = signature;
      screen.innerHTML = `<div class="gp gp-${Math.max(1, vus.length)}" data-brut>${vus.map((m) => (pairs.get(m.cle)?.flux
        ? `<div class="gpTuile" data-cle="${esc(m.cle)}"><video autoplay playsinline></video><span>${esc(m.nom)}</span></div>`
        : `<div class="gpTuile attend"><b>${esc(m.nom.slice(0, 1).toUpperCase())}</b><span>${esc(m.nom)}${m.etat === 'sonne' ? ` · ${esc(t().sonne)}` : ''}</span></div>`)).join('') || `<div class="gpTuile attend"><span>${esc(t().seul)}</span></div>`}
        <div class="gpBas">${bouton('data-gp="micro"', muet ? '🔇' : '🎤', t().micro)}${bouton('data-gp="raccrocher"', '📞', t().raccrocher, 'fort non')}</div></div>`;
    }
    screen.querySelectorAll('.gpTuile[data-cle]').forEach((tuile) => {
      const video = tuile.querySelector('video'), flux = pairs.get(tuile.dataset.cle)?.flux;
      if (flux && video.srcObject !== flux) { video.srcObject = flux; video.play().catch(() => {}); }
    });
  }
  function dessinerPanneau() {
    const tete = `${typeof guestMode !== 'undefined' && guestMode ? '<button class="back" data-go="call" type="button">‹ Appels</button>' : backButton}<span class="pill">Famille</span><h2>Appel à plusieurs</h2>`;
    const mot = `<p class="muted" id="gpEtat" role="status">${esc(message)}</p>`;
    if (!membre()) { panel.innerHTML = `${tete}<p>Réunissez jusqu’à quatre personnes de votre cercle dans le même appel vidéo.</p><div class="row"><button class="btn" type="button" data-go="call">Me connecter</button></div>`; return; }
    if (etape === 'dedans') {
      const lignes = autres().map((m) => `<li><b class="who" data-brut>${esc(m.nom)}</b><span class="muted">${ETATS[m.etat] || ''}</span></li>`).join('');
      // Le cadre n'est posé qu'une fois : l'image de soi ne clignote pas à chaque relecture.
      if (!panel.querySelector('#gpMoi')) {
        panel.innerHTML = `${tete}<ul class="favs" id="gpListe"></ul><div class="row"><video class="self" id="gpMoi" autoplay playsinline muted></video></div>
          <div class="row"><button class="btn light" type="button" data-gp="micro" id="gpMicro"></button><button class="btn danger" type="button" data-gp="raccrocher">Raccrocher</button></div>${mot}`;
      }
      panel.querySelector('#gpListe').innerHTML = lignes;
      panel.querySelector('#gpMicro').textContent = muet ? 'Remettre mon micro' : 'Couper mon micro';
      const video = panel.querySelector('#gpMoi');
      if (local && video.srcObject !== local) showStream(video, local);
      return;
    }
    if (etape === 'sonne') {
      const hote = salon?.membres.find((m) => m.hote);
      panel.innerHTML = `${tete}<p><strong><span data-brut>${esc(hote?.nom || 'BeyaBear’s')}</span> <span>appelle la famille.</span></strong></p>
        <div class="row"><button class="btn" type="button" data-gp="repondre">Répondre</button><button class="btn light" type="button" data-gp="refuser">Refuser</button></div>${mot}`;
      return;
    }
    if (etape === 'appel') { panel.innerHTML = `${tete}<p class="muted">Un instant…</p>`; return; }
    if (rejoignable()) {
      panel.innerHTML = `${tete}<p>Un appel de groupe est en cours : <span data-brut>${esc(autres().filter((m) => m.etat === 'dedans').map((m) => m.nom).join(', '))}</span>.</p>
        <div class="row"><button class="btn" type="button" data-gp="repondre">Rejoindre l’appel</button></div>${mot}`;
      return;
    }
    if (!personnes) { panel.innerHTML = `${tete}<p class="muted">${esc(message || 'Chargement…')}</p>`; return; }
    if (!club) { panel.innerHTML = `${tete}<p class="notice">${TEXTES.club}</p>${role() === 'parent' ? '<div class="row"><button class="btn light" type="button" data-go="esim">Voir le Club</button></div>' : ''}${mot}`; return; }
    panel.innerHTML = `${tete}<p>Choisissez jusqu’à trois personnes : elles sonnent toutes en même temps, et chacune répond quand elle veut.</p>
      ${personnes.length ? `<ul class="favs gpChoisir">${personnes.map((p) => `<li><button class="btn light${choisis.has(p.cle) ? ' choisi' : ''}" type="button" data-gp-qui="${esc(p.cle)}" aria-pressed="${choisis.has(p.cle)}">${choisis.has(p.cle) ? '✓ ' : ''}<span data-brut>${esc(p.nom)}</span></button></li>`).join('')}</ul>
        <div class="row"><button class="btn" type="button" data-gp="lancer" ${choisis.size ? '' : 'disabled'}>${ICON.call}Appeler</button></div>` : '<p class="muted">Personne à appeler pour l’instant.</p>'}${mot}`;
  }
  function dessiner() {
    if (!ecran()) return;
    dessinerOeil();
    dessinerPanneau();
  }

  // ---------- Ouvrir, quitter l'écran ----------
  async function ouvrir() {
    if (['dedans', 'sonne', 'appel'].includes(etape)) return dessiner();
    etape = 'choix';
    focusEye();
    dessiner();
    if (!membre()) return;
    const [{ data }] = await Promise.all([appeler('salon_invitables'), relire()]);
    if (data) {
      personnes = data.personnes || []; club = data.club !== false;
      [...choisis].forEach((cle) => { if (!personnes.some((p) => p.cle === cle)) choisis.delete(cle); });
    } else if (!personnes) message = TEXTES.reseau;
    if (ecran() && etape === 'choix') dessiner();
  }
  // On quitte l'écran : un appel en cours est raccroché, une sonnerie se tait (l'appel reste rejoignable).
  function quitter() {
    const etait = etape;
    if (etape === 'dedans') { const id = salon?.id; fermerTout(); if (id) appeler('salon_quitter', { p_id: id }); }
    else if (etape === 'appel') fermerTout(); // l'appel en préparation sera refermé dès que le serveur aura répondu
    else { if (etape === 'sonne') sourd = salon?.id || ''; ringStop(); clearInterval(battement); battement = 0; }
    etape = 'repos'; message = ''; changeLe = Date.now();
    if (etait === 'dedans' && typeof state !== 'undefined' && state.wake && typeof startWake === 'function') setTimeout(startWake, 800);
  }
  // Le bouton de l'écran Appels.
  const blocHtml = () => (membre() ? `<div class="row"><button class="btn light" type="button" data-go="groupe">${ICON.call}${rejoignable() ? 'Rejoindre l’appel de groupe' : 'Appel à plusieurs'}</button></div>` : '');
  function bloc() {
    dernierBloc = blocHtml();
    return dernierBloc;
  }

  document.addEventListener('click', (evenement) => {
    const d = evenement.target.closest?.('button')?.dataset;
    if (!d || !ecran()) return;
    if (d.gpQui && etape === 'choix') {
      if (choisis.has(d.gpQui)) choisis.delete(d.gpQui);
      else if (choisis.size < 3) choisis.add(d.gpQui);
      return dessiner();
    }
    if (d.gp === 'lancer') return lancer();
    if (d.gp === 'repondre') return repondre(true);
    if (d.gp === 'refuser') return repondre(false);
    if (d.gp === 'micro') return couper();
    if (d.gp === 'raccrocher') return finir('', true);
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && membre()) prevenir(); });
  addEventListener('pagehide', () => { if (etape === 'dedans' && salon) { try { envoyer({ type: 'bye' }); } catch {} appeler('salon_quitter', { p_id: salon.id }); } });
  // Un signal peut se perdre : la fiche est relue de temps en temps, même au repos.
  setInterval(() => { if (!battement && !document.hidden && membre()) relire(); }, 30000);

  return { ouvrir, quitter, prevenir, bloc, get actif() { return ['dedans', 'sonne', 'appel'].includes(etape); }, get etape() { return etape; } };
})();
