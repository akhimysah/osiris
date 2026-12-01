// La ligne en direct : sonnerie et mise en relation des appels, par le serveur BeyaBear's (Supabase Realtime).
// Qui est cet appareil ? Un proche (son lien porte un jeton), un invité (lien d'un appel ponctuel),
// une peluche (son secret est gardé sur l'appareil), le téléphone d'un parent connecté, ou un simple visiteur.
// Faire sonner passe toujours par le serveur, qui vérifie l'accès puis prévient lui-même le destinataire.
// Chargé après compte.js.

const LIGNE = (() => {
  const params = new URLSearchParams(location.search);
  const jeton = params.get('proche') || '';
  const appelInvite = params.get('appel') || '';
  const lire = (cle, defaut) => { try { return JSON.parse(localStorage.getItem('boozzo.' + cle)) ?? defaut; } catch { return defaut; } };
  const client = COMPTE.client;

  // Relier la peluche en ouvrant un lien, ou en scannant son QR code : après le #, il porte l'identifiant et le
  // secret que le serveur vient de délivrer à l'organisateur. Ce qui suit le # ne part jamais vers un serveur ;
  // aussitôt lu, c'est gardé sur l'appareil et retiré de l'adresse. Rien à taper, aucun compte sur la peluche.
  const liaison = !jeton && !appelInvite && /^#peluche=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([^.#&\s]{20,200})$/i.exec(location.hash);
  let reliee = false;
  if (liaison) {
    try {
      localStorage.setItem('boozzo.peluche', JSON.stringify({ id: liaison[1].toLowerCase(), secret: decodeURIComponent(liaison[2]) }));
      reliee = true;
    } catch {}
    try { history.replaceState(null, '', location.pathname + location.search); } catch {}
  }

  function moi() {
    if (jeton) return { role: 'proche', jeton };
    if (appelInvite) return { role: 'invite', appel: appelInvite };
    const peluche = lire('peluche', null);
    if (peluche?.id && peluche?.secret) return { role: 'peluche', id: peluche.id, secret: peluche.secret };
    if (COMPTE.parent()) return { role: 'parent' };
    return { role: 'visiteur' };
  }
  // Les deux secrets que le serveur vérifie, sous la forme attendue par ses fonctions.
  const accesPeluche = (m) => ({ p_id: m.id, p_secret: m.secret });

  async function appeler(nom, args = {}) {
    const { data, error } = await client.rpc(nom, args);
    if (error) throw Object.assign(new Error(error.message || 'service_indisponible'), { code: error.code || '', status: error.code === 'P0002' ? 404 : 500 });
    return data;
  }
  async function sha256hex(texte) {
    const octets = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texte));
    return [...new Uint8Array(octets)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  // La fiche de cet appareil : rejette avec status 404 si le lien ou le secret n'est plus valable.
  async function etat() {
    const m = moi();
    if (m.role === 'proche') return appeler('proche_etat', { p_jeton: m.jeton });
    if (m.role === 'peluche') return appeler('peluche_etat', accesPeluche(m));
    return null;
  }

  // ---------- Sonneries ----------
  const RELECTURE_MS = 30000;
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  let surAppel = null, canalMoi = null, nomCanal = '', annonce = '', relecture = 0;
  const dire = (message) => { try { surAppel?.(message); } catch {} };
  function recevoir(type, contenu) {
    if (type === 'sonne') {
      if (!contenu.appel || contenu.appel === annonce) return;
      annonce = contenu.appel;
    } else if (contenu.appel === annonce) annonce = '';
    dire({ type, ...contenu });
  }
  // Relit la sonnerie en attente sur le serveur : c'est le filet de sécurité quand un message en direct s'est perdu
  // (page ouverte après le début de la sonnerie, téléphone en veille, changement de réseau).
  async function relire() {
    let fiche;
    try {
      fiche = await etat();
    } catch (erreur) {
      // Le lien ou la peluche a été retiré : on cesse d'écouter et on le dit à l'application.
      if (erreur.status === 404) (arreter(), dire({ type: 'invalide' }));
      return null;
    }
    // Le canal de la famille change quand une peluche est retirée : la peluche restante suit le nouveau.
    if (fiche?.canal && nomCanal && fiche.canal !== nomCanal) abonner(fiche.canal);
    const s = fiche?.sonnerie;
    if (s) recevoir('sonne', { appel: s.appel, proche: s.proche, nom: s.nom || 'BeyaBear’s' });
    else if (annonce) recevoir('annule', { appel: annonce });
    return fiche;
  }
  function arreter() {
    if (canalMoi) client.removeChannel(canalMoi);
    canalMoi = null;
    nomCanal = '';
    annonce = '';
  }
  // Un message en direct n'est qu'un signal : n'importe qui connaissant le canal pourrait en publier un.
  // Une sonnerie n'est donc annoncée qu'une fois confirmée par le serveur (relire).
  function entendre(type, contenu) {
    if (type === 'sonne' || type === 'change') return relire();
    recevoir(type, contenu);
  }
  function abonner(nom) {
    if (canalMoi) client.removeChannel(canalMoi);
    nomCanal = nom;
    return new Promise((resolve) => {
      canalMoi = client
        .channel(nom)
        .on('broadcast', { event: '*' }, (message) => entendre(message.event, message.payload || {}))
        // À chaque (ré)abonnement, la sonnerie en attente est relue : rien ne se perd pendant une coupure.
        .subscribe((statut) => { if (statut === 'SUBSCRIBED') relire().then(resolve, resolve); });
      setTimeout(resolve, 8000);
    });
  }
  // fn({ type: 'sonne' | 'annule' | 'pris' | 'invalide', appel, proche?, nom? }). Rend quand l'écoute est en place.
  async function surSonnerie(fn) {
    surAppel = fn;
    const m = moi();
    if (m.role !== 'proche' && m.role !== 'peluche') return;
    let fiche;
    try {
      fiche = await etat();
    } catch (erreur) {
      if (erreur.status === 404) dire({ type: 'invalide' });
      return;
    }
    await abonner(m.role === 'proche' ? 'beya-' + (await sha256hex('canal:' + (await sha256hex(m.jeton)))) : fiche.canal);
    if (!relecture) {
      relecture = setInterval(relire, RELECTURE_MS);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) relire(); });
      addEventListener('online', () => setTimeout(relire, 500));
    }
  }

  function sonner(procheId, appel) {
    const m = moi();
    if (m.role === 'peluche') return appeler('peluche_sonner', { ...accesPeluche(m), p_proche: procheId, p_appel: appel });
    // Un membre appelle la peluche (par défaut) ou un autre membre du cercle, désigné par son identifiant.
    if (m.role === 'proche') return UUID.test(procheId || '') ? appeler('membre_sonner', { p_jeton: m.jeton, p_vers: procheId, p_appel: appel }) : appeler('proche_sonner', { p_jeton: m.jeton, p_appel: appel });
    return Promise.reject(Object.assign(new Error('role'), { status: 403 }));
  }
  function annuler(procheId, appel) {
    const m = moi();
    if (m.role === 'peluche') return appeler('peluche_annuler', { ...accesPeluche(m), p_proche: procheId, p_appel: appel });
    if (m.role === 'proche') return UUID.test(procheId || '') ? appeler('membre_annuler', { p_jeton: m.jeton, p_vers: procheId, p_appel: appel }) : appeler('proche_annuler', { p_jeton: m.jeton, p_appel: appel });
    return Promise.resolve();
  }
  function repondre(appel, accepte) {
    const m = moi();
    if (appel === annonce) annonce = '';
    if (m.role === 'peluche') return appeler('peluche_repondre', { ...accesPeluche(m), p_appel: appel, p_accepte: accepte });
    if (m.role === 'proche') return appeler('proche_repondre', { p_jeton: m.jeton, p_appel: appel, p_accepte: accepte });
    return Promise.resolve();
  }

  // ---------- Appel par lien ponctuel ----------
  function ouvrirAppel(appel) {
    const m = moi();
    // Sans compte : un appel libre, rattaché à aucune famille (plus proposé par aucun écran).
    if (m.role === 'visiteur') return appeler('ouvrir_appel_libre', { p_appel: appel });
    return appeler('ouvrir_appel', m.role === 'peluche' ? { p_appel: appel, p_peluche: m.id, p_secret: m.secret } : { p_appel: appel });
  }
  const fermerAppel = (appel) => appeler('fermer_appel', { p_appel: appel }).catch(() => {});

  // ---------- Mise en relation d'un appel ----------
  // Le canal porte le nom de l'appel, secret : seuls les deux appareils le connaissent.
  // surMessage({ type, sdp?, ... }) ; type parmi join, offer, answer, bye, trad, pris, refuse.
  function canalAppel(appel, surMessage) {
    return new Promise((resolve, reject) => {
      const canal = client.channel('beya-appel-' + appel, { config: { broadcast: { self: false } } });
      const poignee = {
        envoyer: (type, sdp) => canal.send({ type: 'broadcast', event: type, payload: sdp === undefined ? {} : { sdp } }),
        fermer: () => client.removeChannel(canal),
      };
      const delai = setTimeout(() => reject(Object.assign(new Error('ligne_indisponible'), { status: 503 })), 12000);
      canal
        .on('broadcast', { event: '*' }, (message) => surMessage({ type: message.event, ...(message.payload || {}) }))
        .subscribe((statut) => {
          if (statut === 'SUBSCRIBED') { clearTimeout(delai); resolve(poignee); }
        });
    });
  }

  // ---------- Relais vidéo ----------
  const SECOURS = [{ urls: 'stun:stun.l.google.com:19302' }];
  async function serveursIce(appel = '') {
    try {
      const m = moi();
      const corps = m.role === 'proche' ? { jeton: m.jeton } : m.role === 'peluche' ? { peluche: m.id, secret: m.secret } : m.role === 'invite' ? { appel: m.appel } : appel ? { appel } : {};
      const session = m.role === 'parent' ? (await client.auth.getSession()).data.session : null;
      const r = await fetch(COMPTE.FONCTIONS + '/relais-jeton', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: COMPTE.CLE, Authorization: 'Bearer ' + (session?.access_token || COMPTE.CLE) },
        body: JSON.stringify(corps),
      });
      const liste = r.ok ? (await r.json()).iceServers : null;
      return Array.isArray(liste) && liste.length ? liste : SECOURS;
    } catch {
      return SECOURS;
    }
  }

  return { moi, etat, relire, arreter, surSonnerie, sonner, annuler, repondre, ouvrirAppel, fermerAppel, canalAppel, serveursIce, reliee };
})();
