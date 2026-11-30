// Messages : la messagerie du cercle. Une conversation par personne ; on s'y écrit, on s'envoie des autocollants,
// on réagit d'un signe, et l'on y retrouve les messages vidéo et vocaux échangés avec l'enfant. L'organisateur voit
// les conversations de l'enfant et peut y supprimer. Sur la peluche, tout se passe dans l'œil : voir ecrits-oeil.js.
// Chargé après messages.js ; app.js ouvre l'écran par go('ecrits') et tous les gestes passent par des attributs
// data-ecrits-…. Ce que les gens écrivent porte l'attribut data-brut : le traducteur de l'application n'y touche pas.

const ECRITS = (() => {
  const TEXTES = {
    coupe: 'L’organisateur a coupé les messages entre membres.',
    trop: 'Trop de messages aujourd’hui. Réessayez demain.',
    refuse: 'Ce lien n’est plus valable. Demandez-en un nouveau.',
    parti: 'Cette conversation n’est plus disponible.',
    reseau: 'Connexion impossible. Vérifiez Internet et réessayez.',
    long: 'Ce message est trop long.',
  };
  // Les mots tout prêts de la peluche, dans la langue de l'application : ils partent tels quels.
  const MOTS = {
    fr: ['Je t’aime ❤️', 'Bisou 😘', 'Oui 👍', 'Non', 'Merci', 'Bonne nuit 🌙'],
    en: ['I love you ❤️', 'Kiss 😘', 'Yes 👍', 'No', 'Thank you', 'Good night 🌙'],
    es: ['Te quiero ❤️', 'Beso 😘', 'Sí 👍', 'No', 'Gracias', 'Buenas noches 🌙'],
  };
  // Les autocollants : l'écrit ne porte que l'identifiant ; chaque appareil montre l'image et son mot dans sa langue.
  const AUTOS = [
    ['coucou', 'masc-coucou.webp', { fr: 'Coucou !', en: 'Hello!', es: '¡Hola!' }],
    ['rire', 'masc-rire.webp', { fr: 'Ha ha !', en: 'Ha ha!', es: '¡Ja ja!' }],
    ['amour', 'e-amour.webp', { fr: 'Je t’aime', en: 'I love you', es: 'Te quiero' }],
    ['dodo', 'm/dream.webp', { fr: 'Bonne nuit', en: 'Good night', es: 'Buenas noches' }],
    ['fort', 'e-energie.webp', { fr: 'Trop fort !', en: 'Awesome!', es: '¡Genial!' }],
    ['soleil', 'e-solaire.webp', { fr: 'Bonjour !', en: 'Good morning!', es: '¡Buenos días!' }],
    ['musique', 'm/music.webp', { fr: 'On chante ?', en: 'Shall we sing?', es: '¿Cantamos?' }],
    ['jeu', 'm/games.webp', { fr: 'On joue ?', en: 'Shall we play?', es: '¿Jugamos?' }],
    ['histoire', 'm/story.webp', { fr: 'Une histoire ?', en: 'A story?', es: '¿Un cuento?' }],
    ['appel', 'm/call.webp', { fr: 'Appelle-moi', en: 'Call me', es: 'Llámame' }],
    ['photo', 'm/photo.webp', { fr: 'Souris !', en: 'Smile!', es: '¡Sonríe!' }],
    ['jarrive', 'masc-marche.webp', { fr: 'J’arrive !', en: 'On my way!', es: '¡Ya voy!' }],
  ];
  const SIGNES = { coeur: '❤️', rire: '😂', bravo: '👏', waouh: '😮', bisou: '😘' };
  const RELECTURE_MS = 15000;

  let liste = null; // { moi, conversations, enfant } lu sur le serveur
  let ouverte = null; // conversation affichée : { avec, proche, enfant } (enfant : l'organisateur relit celle de l'enfant)
  let fil = null; // { messages (du plus récent au plus ancien), suite }
  let etat = '';
  let aSupprimer = '';
  let aReagir = ''; // l'écrit dont on choisit le signe
  let envoi = false;
  let minuteur = 0;
  let canalOrganisateur = null, canalDe = ''; // le canal en direct de l'organisateur, et le compte auquel il appartient
  let lecteur = null; // message vidéo ou vocal en cours de lecture : { id, sorte, url }
  let dessine = ''; // dernier fil dessiné : on ne retouche la page que s'il a changé

  const role = () => LIGNE.moi().role;
  const langue = () => (typeof DEMO_LANG === 'string' && MOTS[DEMO_LANG] ? DEMO_LANG : 'fr');
  const args = () => { const m = LIGNE.moi(); return { p_jeton: m.role === 'proche' ? m.jeton : null, p_peluche: m.role === 'peluche' ? m.id : null, p_secret: m.role === 'peluche' ? m.secret : null }; };
  const membre = () => ['parent', 'peluche', 'proche'].includes(role());
  const ouvert = () => typeof state !== 'undefined' && state.screen === 'ecrits';
  const occupe = () => typeof call !== 'undefined' && Boolean(call.role || call.busy || state.incoming);
  // Les deux fonctions de l'organisateur ne prennent que sa session ; les autres portent l'accès de l'appareil.
  const ORGANISATEUR = ['ecrits_enfant', 'ecrits_canal'];
  // Rend toujours une vraie promesse, même en cas de panne de réseau : { data, error }.
  const appeler = async (nom, plus = {}) => { try { return await COMPTE.client.rpc(nom, ORGANISATEUR.includes(nom) ? plus : { ...plus, ...args() }); } catch { return { error: {} }; } };
  const message = (erreur) => ({ '42501': TEXTES.coupe, '57014': TEXTES.trop, '22023': TEXTES.long, P0002: role() === 'proche' && !ouverte?.proche ? TEXTES.refuse : TEXTES.parti })[erreur?.code] || TEXTES.reseau;

  // ---------- Qui est qui ----------
  const nomDe = (c) => c.prenom || (c.avec === 'parent' ? 'L’organisateur' : 'BeyaBear’s');
  // Dans une phrase (annonce, lecture à voix haute), un prénom manquant devient « BeyaBear’s », comme dans les notifications.
  const nomDit = (c) => c.prenom || 'BeyaBear’s';
  const cle = (c) => (c.enfant ? 'enfant:' : '') + c.avec + ':' + (c.proche || '');
  const trouver = (k) => {
    const [a, b, c] = k.split(':');
    if (a === 'enfant') { const e = liste?.enfant.find((x) => x.proche === c); return e ? { avec: 'proche', proche: e.proche, prenom: e.prenom, enfant: true } : null; }
    return liste?.conversations.find((x) => x.avec === a && (x.proche || '') === b) || null;
  };
  const nomEnfant = () => (typeof state !== 'undefined' && (state.family?.prenom_enfant || state.me?.enfant)) || 'BeyaBear’s';
  const auto = (id) => AUTOS.find((a) => a[0] === id);
  const motAuto = (id) => auto(id)?.[2][langue()] || '';
  const imageAuto = (id, classe = 'ecritsAuto') => (auto(id) ? `<img class="${classe}" src="${auto(id)[1]}" alt="${esc(motAuto(id))}" title="${esc(motAuto(id))}" width="120" height="120" loading="lazy" data-brut>` : '');
  const nonLus = () => (liste?.conversations || []).reduce((n, c) => n + c.non_lus, 0);
  const marquer = () => document.body.classList.toggle('aEcrits', nonLus() > 0 && !(ouvert() && ouverte));

  // ---------- Lire ----------
  async function charger() {
    ecouterOrganisateur();
    if (!membre()) { liste = null; fil = null; ouverte = null; marquer(); return ouvert() && dessiner(); }
    const avant = liste ? new Map(liste.conversations.map((c) => [cle(c), { non_lus: c.non_lus, le: c.dernier?.cree_le || '' }])) : null;
    const signesAvant = liste ? new Map(liste.conversations.map((c) => [cle(c), c.reaction?.le || ''])) : null;
    const { data, error } = await appeler('ecrits_conversations').catch(() => ({ error: {} }));
    if (error || !data?.conversations) {
      if (ouvert() && !liste) { etat = error?.code === 'P0002' ? TEXTES.refuse : TEXTES.reseau; dessiner(); }
      return;
    }
    liste = data;
    // La conversation ouverte a disparu (membre retiré, messages entre membres coupés) : retour à la liste.
    if (ouverte && !trouver(cle(ouverte))) { ouverte = null; fil = null; etat = TEXTES.parti; }
    if (ouvert() && ouverte && !document.hidden) await lireFil();
    marquer();
    annoncer(avant);
    annoncerSigne(signesAvant);
    if (ouvert()) dessiner();
  }
  async function lireFil(avant = null) {
    const c = ouverte;
    if (!c) return;
    const r = c.enfant ? await appeler('ecrits_enfant', { p_proche: c.proche, p_avant: avant }).catch(() => ({ error: {} }))
      : await appeler('ecrits_lire', { p_avec: c.avec, p_avec_proche: c.proche || null, p_avant: avant }).catch(() => ({ error: {} }));
    if (c !== ouverte) return;
    if (r.error || !r.data?.messages) { etat = message(r.error); return; }
    if (avant) {
      const connus = new Set(fil.messages.map((m) => m.id));
      fil = { messages: [...fil.messages, ...r.data.messages.filter((m) => !connus.has(m.id))], suite: r.data.suite };
      return;
    }
    // Les pages plus anciennes déjà affichées restent en place : seule la première page est relue.
    let anciennes = [];
    if (fil && r.data.messages.length === 50) {
      const borne = r.data.messages.at(-1).cree_le, vues = new Set(r.data.messages.map((m) => m.id));
      anciennes = fil.messages.filter((m) => m.cree_le < borne && !vues.has(m.id));
    }
    fil = { messages: [...r.data.messages, ...anciennes], suite: anciennes.length ? fil.suite : r.data.suite };
    // Ouvrir le fil marque lus les écrits reçus (sauf sur la peluche, où l'enfant les écoute un par un).
    if (role() !== 'peluche' && !c.enfant) { const l = trouver(cle(c)); if (l) l.non_lus = 0; }
  }
  // Un nouvel écrit est arrivé pendant qu'on regardait ailleurs : on le dit, et la peluche l'annonce dans l'œil.
  function annoncer(avant) {
    if (!avant || !liste) return;
    // Plus de non-lus qu'avant, ou un écrit plus récent encore non lu (l'ancien a pu être lu entre deux relectures).
    const nouvelle = liste.conversations.find((c) => {
      const a = avant.get(cle(c)) || { non_lus: 0, le: '' };
      return c.non_lus > a.non_lus || (c.non_lus > 0 && c.dernier && !c.dernier.a_moi && c.dernier.cree_le > a.le);
    });
    if (!nouvelle || (ouvert() && ouverte && cle(ouverte) === cle(nouvelle))) return;
    toast(`Nouveau message de ${nomDit(nouvelle)}`);
    if (role() === 'peluche') ECRITS_OEIL.arrive(nouvelle);
  }
  // Quelqu'un vient de poser un signe sur l'un de mes écrits.
  function annoncerSigne(avant) {
    if (!avant || !liste) return;
    const c = liste.conversations.find((x) => x.reaction && x.reaction.le > (avant.get(cle(x)) ?? x.reaction.le));
    if (!c) return;
    if (!(ouvert() && ouverte && cle(ouverte) === cle(c))) toast(`${nomDit(c)} ${SIGNES[c.reaction.signe] || ''}`);
    if (role() === 'peluche') ECRITS_OEIL.signe(c);
  }
  // Un signal en direct : plusieurs signaux rapprochés ne font qu'une relecture.
  let attente = 0;
  function prevenir() {
    clearTimeout(attente);
    attente = setTimeout(charger, 400);
  }
  // L'organisateur n'a pas de ligne d'appel : il écoute son propre canal, dont le nom ne sort que pour sa session.
  async function ecouterOrganisateur() {
    const compte = role() === 'parent' ? COMPTE.parent() || '' : '';
    if (compte === canalDe) return;
    // Déconnexion ou changement de compte : l'ancien canal est quitté avant d'en prendre un autre.
    if (canalOrganisateur) { try { COMPTE.client.removeChannel(canalOrganisateur); } catch {} canalOrganisateur = null; }
    canalDe = compte;
    if (!compte) return;
    const { data } = await appeler('ecrits_canal');
    if (canalDe !== compte) return;
    if (!data) { canalDe = ''; return; }
    canalOrganisateur = COMPTE.client.channel(data).on('broadcast', { event: 'ecrit' }, prevenir).subscribe();
  }

  // ---------- Dessiner ----------
  const quand = (iso) => { try { return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
  const duree = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const retour = () => (typeof guestMode !== 'undefined' && guestMode ? '<button class="back" data-go="call" type="button">‹ Appels</button>' : backButton);
  const brut = (texte) => `<span data-brut>${esc(texte)}</span>`;
  function ligne(c, k) {
    const d = c.dernier;
    const apercu = d ? `${d.a_moi ? '<i>Vous :</i> ' : c.enfant ? `<i data-brut>${esc(d.de === 'peluche' ? nomEnfant() : c.prenom)} :</i> ` : ''}${d.sorte === 'autocollant' ? `<span>Autocollant</span> · ${brut(motAuto(d.texte))}` : brut(d.texte.length > 60 ? d.texte.slice(0, 60) + '…' : d.texte)}` : '<i>Aucun message pour l’instant.</i>';
    return `<li><button class="ecritsLigne" type="button" data-ecrits-ouvrir="${esc(k)}">
      <b class="ecritsRond" data-brut aria-hidden="true">${esc((c.enfant ? c.prenom : nomDe(c)).slice(0, 1).toUpperCase())}</b>
      <span class="ecritsQui"><b ${c.prenom ? 'data-brut' : ''}>${esc(c.enfant ? c.prenom : nomDe(c))}</b><small>${apercu}</small></span>
      ${c.non_lus ? `<em class="ecritsNon" aria-label="${c.non_lus} non lus">${c.non_lus}</em>` : ''}
      ${d ? `<time>${esc(quand(d.cree_le))}</time>` : ''}</button></li>`;
  }
  // Les messages vidéo et vocaux échangés entre l'enfant et ce membre prennent leur place dans le fil.
  function medias() {
    const c = ouverte, r = role();
    const avecEnfant = c.enfant || (r === 'proche' && c.avec === 'peluche') || (r === 'peluche' && c.avec === 'proche');
    if (!avecEnfant || typeof MSG === 'undefined') return [];
    const borne = fil.suite && fil.messages.length ? fil.messages.at(-1).cree_le : '';
    return MSG.items.filter((m) => (r === 'proche' || m.proche?.id === c.proche) && m.cree_le > borne)
      .map((m) => ({ id: m.id, media: m.sorte, duree_s: m.duree_s, cree_le: m.cree_le, de: m.sens === 'vers_enfant' ? 'proche' : 'peluche', a_moi: !c.enfant && m.a_moi }));
  }
  function bulle(m) {
    const c = ouverte, peluche = role() === 'peluche';
    const aDroite = c.enfant ? m.de === 'peluche' : m.a_moi;
    const auteur = c.enfant ? `<b data-brut>${esc(m.de === 'peluche' ? nomEnfant() : c.prenom)}</b>` : '';
    if (m.media) {
      const titre = `${m.media === 'video' ? 'Message vidéo' : 'Message vocal'}`;
      const corps = lecteur?.id === m.id
        ? (lecteur.sorte === 'video' ? `<video class="ecritsMedia" controls autoplay playsinline src="${esc(lecteur.url)}"></video>` : `<audio class="ecritsMedia" controls autoplay src="${esc(lecteur.url)}"></audio>`)
        : `<button class="btn light" type="button" ${peluche ? `data-msg-play="${m.id}"` : `data-ecrits-media="${m.id}"`}>▶ ${titre} · ${duree(m.duree_s)}</button>`;
      return `<div class="ecritsBulle${aDroite ? ' moi' : ''}">${auteur}${corps}<small>${esc(quand(m.cree_le))}</small></div>`;
    }
    const effacable = !m.supprime && (m.a_moi || c.enfant || (role() === 'parent' && c.avec === 'peluche')) && !peluche;
    // Le destinataire pose un signe ; l'expéditeur (et l'organisateur qui relit) le voit sur la bulle.
    const reagit = !m.a_moi && !c.enfant && !m.supprime;
    const signe = reagit
      ? `<button class="ecritsReagir${m.reaction ? ' pose' : ''}" type="button" data-ecrits-reagir="${m.id}" aria-label="Réagir à ce message" data-brut>${m.reaction ? SIGNES[m.reaction] : '♡'}</button>${
        aReagir === m.id ? `<span class="ecritsSignes">${Object.entries(SIGNES).map(([k, v]) => `<button type="button" data-ecrits-signe="${k}"${m.reaction === k ? ' class="choisi"' : ''} data-brut>${v}</button>`).join('')}</span>` : ''}`
      : m.reaction ? `<em class="ecritsSigne" data-brut>${SIGNES[m.reaction] || ''}</em>` : '';
    const confirmer = aSupprimer === m.id ? '<span class="ecritsOui"><button class="btn danger" type="button" data-ecrits-del-oui>Oui, supprimer</button><button class="btn light" type="button" data-ecrits-annuler>Annuler</button></span>' : '';
    return `<div class="ecritsBulle${aDroite ? ' moi' : ''}${m.supprime ? ' supprime' : ''}" data-ecrit="${m.id}">${auteur}
      ${m.sorte === 'autocollant' ? `${imageAuto(m.texte)}<p class="ecritsMot" data-brut>${esc(motAuto(m.texte))}</p>` : `<p data-brut>${esc(m.texte)}</p>`}
      <small>${esc(quand(m.cree_le))}${m.supprime ? ` · <span>Supprimé par</span> <span data-brut>${esc(m.de === 'peluche' ? nomEnfant() : c.prenom)}</span>` : m.a_moi && m.lu ? ' · <span>Lu</span>' : ''}</small>
      ${signe}
      ${effacable ? `<button class="x" type="button" data-ecrits-del="${m.id}" aria-label="Supprimer ce message">×</button>` : ''}${confirmer}</div>`;
  }
  function bulles() {
    const tout = [...fil.messages, ...medias()].sort((a, b) => (a.cree_le < b.cree_le ? -1 : a.cree_le > b.cree_le ? 1 : 0));
    return `${fil.suite ? '<div class="row"><button class="btn light" type="button" data-ecrits-plus>Messages plus anciens</button></div>' : ''}
      ${tout.length ? tout.map(bulle).join('') : '<p class="muted">Aucun message pour l’instant.</p>'}`;
  }
  function pied() {
    const c = ouverte, r = role();
    if (c.enfant) return '<p class="muted">Vous relisez cette conversation. Vous pouvez y supprimer n’importe quel message ; un message supprimé par son auteur vous reste visible 30 jours.</p>';
    const video = (r === 'proche' && c.avec === 'peluche') || (r === 'peluche' && c.avec === 'proche')
      ? `<div class="row"><button class="btn light" type="button" data-go="call">${ICON.chat}Message vidéo ou vocal</button></div>` : '';
    return `<div class="ecritsAutos" id="ecritsAutos" hidden>${AUTOS.map(([id]) => `<button type="button" data-ecrits-auto="${id}">${imageAuto(id, 'ecritsAutoChoix')}</button>`).join('')}</div>
      <form class="ecritsForm"><button class="btn light ecritsAutosBtn" type="button" data-ecrits-autos aria-label="Autocollants" aria-expanded="false" data-brut>🙂</button><input name="texte" maxlength="500" placeholder="Écrire un message" aria-label="Écrire un message" autocomplete="off" enterkeyhint="send"><button class="btn ecritsEnvoyer">Envoyer</button></form>${video}`;
  }
  function dessiner() {
    if (!ouvert()) return;
    if (!membre()) {
      panel.innerHTML = `${retour()}<h2>Messages</h2><p>Écrivez aux personnes de votre cercle : seuls les membres que vous invitez peuvent vous écrire.</p>
        <div class="row"><button class="btn" type="button" data-go="call">Me connecter</button></div>`;
      return;
    }
    if (!liste) {
      panel.innerHTML = `${retour()}<h2>Messages</h2><p class="muted" id="ecritsEtat" role="status">${esc(etat || 'Chargement…')}</p>`;
      if (role() === 'peluche') ECRITS_OEIL.dessiner();
      return;
    }
    // La peluche n'a pas de clavier : sa messagerie vit dans l'œil.
    if (role() === 'peluche') {
      panel.innerHTML = `${retour()}<h2>Messages</h2><p>Sur la peluche, tout se passe dans l’œil : touchez une personne pour écouter ses messages, lui parler, ou lui envoyer un autocollant.</p>
        <p class="muted" id="ecritsEtat" role="status">${esc(etat)}</p>`;
      ECRITS_OEIL.dessiner();
      return;
    }
    if (!ouverte) {
      const personnes = liste.conversations.map((c) => ligne(c, cle(c))).join('');
      const enfant = liste.enfant.length ? `<h3 class="sub"><span>Conversations de</span> <em data-brut>${esc(nomEnfant())}</em></h3>
        <ul class="ecritsListe">${liste.enfant.map((e) => ligne({ ...e, avec: 'proche', enfant: true, non_lus: 0 }, 'enfant:proche:' + e.proche)).join('')}</ul>` : '';
      panel.innerHTML = `${retour()}<h2>Messages</h2>
        ${personnes ? `<ul class="ecritsListe">${personnes}</ul>` : `<p class="muted">${role() === 'parent' ? 'Ajoutez un membre à votre cercle pour lui écrire.' : 'Personne à qui écrire pour l’instant.'}</p>`}
        ${enfant}<p class="muted" id="ecritsEtat" role="status">${esc(etat)}</p>`;
      return;
    }
    // La conversation : le cadre n'est posé qu'une fois, pour ne pas effacer un message en cours de saisie.
    const k = cle(ouverte);
    if (panel.querySelector('#ecritsFil')?.dataset.cle !== k) {
      panel.innerHTML = `<button class="back" type="button" data-ecrits-retour>‹ Messages</button>
        <h2 class="ecritsTitre" ${ouverte.prenom ? 'data-brut' : ''}>${esc(ouverte.enfant ? `${nomEnfant()} · ${ouverte.prenom}` : nomDe(ouverte))}</h2>
        <div class="ecritsFil" id="ecritsFil" data-cle="${esc(k)}"></div>
        <div id="ecritsPied">${pied()}</div><p class="muted" id="ecritsEtat" role="status"></p>`;
      dessine = '';
    }
    const zone = panel.querySelector('#ecritsFil');
    const enBas = zone.scrollHeight - zone.scrollTop - zone.clientHeight < 60;
    const html = fil ? bulles() : '<p class="muted">Chargement…</p>';
    const joue = zone.querySelector('.ecritsMedia');
    const enLecture = joue && !joue.paused && !joue.ended; // un message vidéo ou vocal qui se joue n'est pas interrompu
    if (dessine !== k + html && !enLecture) { zone.innerHTML = html; dessine = k + html; if (enBas) zone.scrollTop = zone.scrollHeight; }
    panel.querySelector('#ecritsEtat').textContent = etat;
    const bouton = panel.querySelector('.ecritsForm .ecritsEnvoyer');
    if (bouton) bouton.disabled = envoi;
  }

  // ---------- Gestes ----------
  async function ouvrirConversation(k) {
    const c = trouver(k);
    if (!c) return;
    ouverte = c.enfant ? c : { avec: c.avec, proche: c.proche, prenom: c.prenom };
    fil = null; etat = ''; aSupprimer = ''; aReagir = ''; lecteur = null;
    dessiner();
    await lireFil();
    marquer();
    dessiner();
    const zone = panel.querySelector('#ecritsFil');
    if (zone) zone.scrollTop = zone.scrollHeight;
  }
  function fermerConversation() {
    ouverte = null; fil = null; etat = ''; aSupprimer = ''; lecteur = null;
    dessiner();
    charger();
  }
  async function envoyer(texte, sorte = 'texte') {
    texte = String(texte || '').trim();
    if (!texte || envoi || !ouverte || ouverte.enfant) return false;
    envoi = true; etat = '';
    dessiner();
    const { error } = await appeler('ecrit_envoyer', { p_vers: ouverte.avec, p_vers_proche: ouverte.proche || null, p_texte: texte, p_sorte: sorte }).catch(() => ({ error: {} }));
    envoi = false;
    if (error) { etat = message(error); dessiner(); return false; }
    await lireFil();
    dessiner();
    const zone = panel.querySelector('#ecritsFil');
    if (zone) zone.scrollTop = zone.scrollHeight;
    return true;
  }
  async function supprimer() {
    const id = aSupprimer;
    aSupprimer = '';
    const { error } = await appeler('ecrit_supprimer', { p_id: id }).catch(() => ({ error: {} }));
    etat = error && error.code !== 'P0002' ? message(error) : '';
    if (fil && !ouverte?.enfant && (!error || error.code === 'P0002')) fil.messages = fil.messages.filter((m) => m.id !== id);
    if (fil && ouverte?.enfant && !error) fil.messages = fil.messages.filter((m) => m.id !== id);
    await lireFil();
    dessiner();
  }
  // Poser un signe sur un écrit reçu ; toucher le signe déjà posé le retire.
  async function reagir(id, signe) {
    const m = fil?.messages.find((x) => x.id === id);
    aReagir = '';
    if (!m) return dessiner();
    const voulu = m.reaction === signe ? null : signe;
    m.reaction = voulu;
    dessiner();
    const { error } = await appeler('ecrit_reagir', { p_id: id, p_signe: voulu });
    if (error) { etat = message(error); await lireFil(); dessiner(); }
  }
  async function jouer(id) {
    const m = MSG.items.find((x) => x.id === id);
    if (!m) return;
    const url = await MSG.adresse(id);
    if (!url) { etat = 'Ce message ne peut pas être lu pour l’instant.'; return dessiner(); }
    lecteur = { id, sorte: m.sorte, url };
    dessiner();
  }

  function ouvrir(options = {}) {
    etat = ''; aSupprimer = ''; aReagir = ''; lecteur = null;
    if (!options.garder) { ouverte = null; fil = null; }
    if (role() === 'peluche') ECRITS_OEIL.ouvrir(options);
    dessiner();
    marquer();
    clearInterval(minuteur);
    // Un signal en direct peut se perdre : l'écran ouvert se relit de lui-même.
    minuteur = setInterval(() => { if (ouvert() && !document.hidden) charger(); else if (!ouvert()) fermer(); }, RELECTURE_MS);
    charger();
  }
  function fermer() {
    clearInterval(minuteur);
    minuteur = 0;
    ouverte = null; fil = null; lecteur = null;
    ECRITS_OEIL.fermer();
    marquer();
  }

  document.addEventListener('click', (evenement) => {
    const d = evenement.target.closest?.('button')?.dataset;
    if (!d) return;
    if (d.ecritsOuvrir) return ouvrirConversation(d.ecritsOuvrir);
    if ('ecritsRetour' in d) return fermerConversation();
    if ('ecritsPlus' in d) return lireFil(fil?.messages.at(-1)?.cree_le).then(dessiner);
    if (d.ecritsReagir) return (aReagir = aReagir === d.ecritsReagir ? '' : d.ecritsReagir), dessiner();
    if (d.ecritsSigne) return reagir(aReagir, d.ecritsSigne);
    if ('ecritsAutos' in d) {
      const tiroir = document.getElementById('ecritsAutos'), bouton = evenement.target.closest('button');
      if (tiroir) { tiroir.hidden = !tiroir.hidden; bouton.setAttribute('aria-expanded', String(!tiroir.hidden)); }
      return;
    }
    if (d.ecritsAuto) { const tiroir = document.getElementById('ecritsAutos'); if (tiroir) tiroir.hidden = true; return envoyer(d.ecritsAuto, 'autocollant'); }
    if (d.ecritsMedia) return jouer(d.ecritsMedia);
    if (d.ecritsDel) return (aSupprimer = d.ecritsDel), dessiner();
    if ('ecritsDelOui' in d) return supprimer();
    if ('ecritsAnnuler' in d) return (aSupprimer = ''), dessiner();
  });
  document.addEventListener('submit', async (evenement) => {
    const formulaire = evenement.target.closest?.('.ecritsForm');
    if (!formulaire) return;
    evenement.preventDefault();
    const champ = formulaire.elements.texte, texte = champ.value;
    if (!texte.trim() || envoi) return;
    champ.value = '';
    const parti = await envoyer(texte);
    // Envoi refusé : le texte revient, sauf si la personne a déjà commencé à écrire autre chose.
    const actuel = document.querySelector('.ecritsForm')?.elements.texte;
    if (!parti && actuel && !actuel.value) actuel.value = texte;
    actuel?.focus();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && membre()) charger(); });

  // ecrits-oeil.js (la peluche) passe par ici pour parler au serveur et partager les mêmes listes.
  const oeil = { get liste() { return liste; }, appeler, cle, nomDit, langue, occupe, ouvert, role, marquer, MOTS, AUTOS, SIGNES, auto, motAuto };
  return { ouvrir, fermer, charger, prevenir, nonLus, oeil, get ouverte() { return ouverte; } };
})();
