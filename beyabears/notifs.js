// Notifications sur le téléphone, page fermée : le proche (ou la peluche) est prévenu quand on l'appelle ou
// qu'un message l'attend ; l'organisateur, quand un membre ou l'enfant lui écrit. Standard du web, sans magasin d'applications : la page s'ajoute à l'écran d'accueil.
// Le service worker (sw.js) affiche la notification ; le serveur (serveur/notifier) la chiffre et l'envoie.
// Chargé après ligne.js ; l'écran Appels (app.js) affiche NOTIFS.bloc().

const NOTIFS = (() => {
  // inconnu | non_supporte | ios_installer | bloque | inactif | actif
  let etat = 'inconnu';
  let enregistrement = null, occupe = false, message = '', rangee = false;
  const role = () => LIGNE.moi().role;
  const concerne = () => ['proche', 'peluche', 'parent'].includes(role());
  const args = () => { const m = LIGNE.moi(); return { p_jeton: m.role === 'proche' ? m.jeton : null, p_peluche: m.role === 'peluche' ? m.id : null, p_secret: m.role === 'peluche' ? m.secret : null }; };
  const redessiner = () => { if (typeof renderCall === 'function' && typeof state !== 'undefined' && state.screen === 'call') renderCall(); };
  const supporte = () => 'serviceWorker' in navigator && Boolean(window.PushManager) && Boolean(window.Notification);
  const iphone = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installee = () => navigator.standalone === true || (window.matchMedia?.('(display-mode: standalone)').matches ?? false);
  const octets = (base64url) => Uint8Array.from(atob(base64url.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  // L'adresse de cette page, gardée pour que la notification puisse la rouvrir (sur l'appareil seulement).
  const garderAdresse = async () => { try { await (await caches.open('beya-reglages')).put('adresse', new Response(location.href.split('#')[0])); } catch {} };

  async function verifier() {
    if (!concerne()) { etat = 'inconnu'; return redessiner(); }
    if (!supporte()) {
      // Sur iPhone, les notifications n'existent que pour une page ajoutée à l'écran d'accueil.
      etat = iphone() && !installee() ? 'ios_installer' : 'non_supporte';
      return redessiner();
    }
    if (iphone() && !installee()) { etat = 'ios_installer'; return redessiner(); }
    try {
      enregistrement ??= await navigator.serviceWorker.register('sw.js');
    } catch {
      etat = 'non_supporte';
      return redessiner();
    }
    // La page est ouverte : une notification d'appel restée affichée n'a plus lieu d'être.
    if (!rangee) { rangee = true; ranger(); }
    try {
      let abonnement = await enregistrement.pushManager.getSubscription();
      if (Notification.permission === 'denied') etat = 'bloque';
      else if (!abonnement) etat = 'inactif';
      else {
        abonnement = await rafraichir(abonnement);
        // Le serveur a pu oublier cet appareil (proche retiré puis rajouté, lien renouvelé) : on le lui redonne.
        const { data, error } = await COMPTE.client.rpc('push_etat', { p_endpoint: abonnement.endpoint, ...args() });
        if (error) throw error;
        if (data !== true) await enregistrer(abonnement);
        await garderAdresse();
        etat = 'actif';
      }
    } catch {
      // Une panne passagère (Internet coupé) ne change rien à ce que l'appareil sait faire : on garde l'état connu.
      if (etat === 'inconnu') etat = 'inactif';
    }
    redessiner();
  }
  const cleServeur = async () => octets((await fetch(COMPTE.URL + '/functions/v1/notifier', { headers: { apikey: COMPTE.CLE } }).then((r) => r.json())).cle);
  // Si le serveur a changé de clés, l'ancien abonnement ne recevra plus rien : on le refait avec la nouvelle clé.
  // (La permission est déjà donnée, aucun toucher n'est nécessaire.) En cas de doute, on ne touche à rien.
  async function rafraichir(abonnement) {
    const actuelle = abonnement.options?.applicationServerKey;
    if (!actuelle) return abonnement;
    let cle;
    try { cle = await cleServeur(); } catch { return abonnement; }
    const a = new Uint8Array(actuelle);
    if (cle.length !== 65 || (a.length === cle.length && a.every((octet, i) => octet === cle[i]))) return abonnement;
    await COMPTE.client.rpc('push_desabonner', { p_endpoint: abonnement.endpoint, ...args() });
    await abonnement.unsubscribe();
    const nouveau = await enregistrement.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cle });
    await enregistrer(nouveau);
    return nouveau;
  }
  // Retire les notifications d'appel (entrant ou manqué) encore affichées sur cet appareil.
  async function ranger() {
    try { (await enregistrement?.getNotifications?.({ tag: 'appel' }) || []).forEach((n) => n.close()); } catch {}
  }
  async function enregistrer(abonnement) {
    const fiche = abonnement.toJSON();
    const { error } = await COMPTE.client.rpc('push_abonner', { p_endpoint: fiche.endpoint, p_p256dh: fiche.keys?.p256dh, p_auth: fiche.keys?.auth, ...args() });
    if (error) throw error;
  }
  async function activer() {
    if (occupe || !concerne()) return;
    occupe = true;
    message = '';
    try {
      // La permission n'est demandée qu'ici, après un toucher : sinon les navigateurs la refusent d'office.
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') { etat = permission === 'denied' ? 'bloque' : 'inactif'; return; }
      enregistrement ??= await navigator.serviceWorker.register('sw.js');
      await navigator.serviceWorker.ready;
      const abonnement = (await enregistrement.pushManager.getSubscription()) || (await enregistrement.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: await cleServeur() }));
      await enregistrer(abonnement);
      await garderAdresse();
      etat = 'actif';
    } catch {
      message = 'L’activation n’a pas abouti. Vérifiez Internet et réessayez.';
    } finally {
      occupe = false;
      redessiner();
    }
  }
  async function arreter() {
    if (occupe) return;
    occupe = true;
    try {
      const abonnement = await enregistrement?.pushManager.getSubscription();
      if (abonnement) {
        await COMPTE.client.rpc('push_desabonner', { p_endpoint: abonnement.endpoint, ...args() });
        await abonnement.unsubscribe();
      }
      etat = 'inactif';
    } catch {
      message = 'La désactivation n’a pas abouti. Réessayez.';
    } finally {
      occupe = false;
      redessiner();
    }
  }

  // L'organisateur se déconnecte : cet appareil ne doit plus recevoir les notifications de son cercle.
  async function oublier() {
    if (role() !== 'parent') return;
    try {
      const abonnement = await enregistrement?.pushManager.getSubscription();
      if (abonnement) { await COMPTE.client.rpc('push_desabonner', { p_endpoint: abonnement.endpoint, ...args() }); await abonnement.unsubscribe(); }
    } catch {}
    etat = 'inconnu';
  }

  // Le bloc affiché sur la page d'un proche, sur la peluche, et chez l'organisateur.
  function bloc() {
    if (!concerne() || etat === 'inconnu') return '';
    const peluche = role() === 'peluche', parent = role() === 'parent';
    const corps = {
      actif: `<p>${parent ? 'Cet appareil vous prévient quand quelqu’un de votre cercle vous écrit.' : peluche ? 'Cet appareil vous prévient quand un proche appelle ou laisse un message.' : 'Cet appareil vous prévient quand BeyaBear’s appelle ou vous laisse un message.'}</p>
        <div class="row"><button class="btn light" type="button" data-notif="arreter" ${occupe ? 'disabled' : ''}>Ne plus être prévenu</button></div>`,
      inactif: `<p>${parent ? 'Recevez une notification quand quelqu’un de votre cercle vous écrit, même si l’application est fermée.' : peluche ? 'Recevez une notification quand un proche appelle, même si cette page est fermée.' : 'Recevez une notification quand BeyaBear’s vous appelle, même si cette page est fermée.'}</p>
        <div class="row"><button class="btn" type="button" data-notif="activer" ${occupe ? 'disabled' : ''}>${parent ? 'Me prévenir quand on m’écrit' : peluche ? 'Me prévenir quand un proche appelle' : 'Me prévenir quand BeyaBear’s appelle'}</button></div>`,
      ios_installer: `<p>Sur iPhone, ajoutez d’abord cette page à l’écran d’accueil : c’est ce qui permet d’être prévenu page fermée.</p>
        <ol class="notifPas"><li>Touchez le bouton Partager, en bas de l’écran.</li><li>Choisissez « Sur l’écran d’accueil ».</li><li>Ouvrez BeyaBear’s depuis sa nouvelle icône, puis revenez ici.</li></ol>`,
      bloque: '<p class="notice">Les notifications sont bloquées pour ce site. Autorisez-les dans les réglages du navigateur, puis revenez ici.</p>',
      non_supporte: '<p class="muted">Ce navigateur ne peut pas vous prévenir quand la page est fermée. Gardez-la ouverte pour recevoir les appels.</p>',
    }[etat];
    return `<div class="notifs"><h3 class="sub">Être <em>prévenu</em></h3>${corps}${message ? `<p class="muted" role="status">${esc(message)}</p>` : ''}</div>`;
  }

  document.addEventListener('click', (evenement) => {
    const geste = evenement.target.closest?.('button')?.dataset.notif;
    if (geste === 'activer') activer();
    if (geste === 'arreter') arreter();
  });

  return { get etat() { return etat; }, verifier, bloc, ranger, oublier };
})();
