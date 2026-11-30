// Service worker de BeyaBear's : il reçoit les notifications quand la page est fermée (appel entrant, appel
// manqué, nouveau message) et rouvre la page au toucher. Il ne met rien en mémoire cache et n'intercepte aucune
// requête : le site se charge toujours depuis le réseau, jamais depuis une vieille copie.

const TEXTES = {
  fr: { appel: (de) => `${de} vous appelle`, appelCorps: 'Touchez pour répondre.', manque: (de) => `Appel manqué de ${de}`, manqueCorps: 'Touchez pour rappeler.', message: (de) => `Nouveau message de ${de}`, messageCorps: 'Touchez pour le regarder.', fil: (de) => `${de} a publié dans le Fil`, filCorps: 'Touchez pour voir.' },
  en: { appel: (de) => `${de} is calling you`, appelCorps: 'Tap to answer.', manque: (de) => `Missed call from ${de}`, manqueCorps: 'Tap to call back.', message: (de) => `New message from ${de}`, messageCorps: 'Tap to watch it.', fil: (de) => `${de} posted in the Feed`, filCorps: 'Tap to see it.' },
  es: { appel: (de) => `${de} te está llamando`, appelCorps: 'Toca para responder.', manque: (de) => `Llamada perdida de ${de}`, manqueCorps: 'Toca para devolver la llamada.', message: (de) => `Nuevo mensaje de ${de}`, messageCorps: 'Toca para verlo.', fil: (de) => `${de} publicó en el Hilo`, filCorps: 'Toca para verlo.' },
};
const textes = () => TEXTES[String(self.navigator?.language || 'fr').slice(0, 2)] || TEXTES.fr;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (evenement) => evenement.waitUntil(self.clients.claim()));

// Une notification arrive : elle est toujours affichée (les téléphones retirent le droit de notifier à un site
// qui reçoit des messages sans rien montrer).
self.addEventListener('push', (evenement) => {
  let charge = {};
  try { charge = evenement.data ? evenement.data.json() || {} : {}; } catch {}
  evenement.waitUntil(afficher(charge));
});
function afficher(charge) {
  const t = textes();
  const de = typeof charge.de === 'string' && charge.de ? charge.de : 'BeyaBear’s';
  const commun = { icon: 'icone-192.png', badge: 'icone-192.png', data: { type: charge.type || '' } };
  if (charge.type === 'appel') return self.registration.showNotification(t.appel(de), { ...commun, body: t.appelCorps, tag: 'appel', renotify: true, vibrate: [300, 200, 300, 200, 300] });
  // L'appel manqué remplace la notification d'appel, sous la même étiquette.
  if (charge.type === 'manque') return self.registration.showNotification(t.manque(de), { ...commun, body: t.manqueCorps, tag: 'appel', renotify: false });
  if (charge.type === 'message') return self.registration.showNotification(t.message(de), { ...commun, body: t.messageCorps, tag: 'message', renotify: true });
  if (charge.type === 'fil') return self.registration.showNotification(t.fil(de), { ...commun, body: t.filCorps, tag: 'fil', renotify: true });
  return self.registration.showNotification('BeyaBear’s', { ...commun, tag: 'divers' });
}

// Au toucher : la page du proche, si elle est ouverte, revient devant ; sinon on rouvre l'adresse que la page
// a gardée pour nous (celle du proche, avec son lien), et jamais une adresse hors du site.
self.addEventListener('notificationclick', (evenement) => {
  evenement.notification.close();
  evenement.waitUntil(ouvrir());
});
async function adresseGardee() {
  try {
    const reponse = await (await caches.open('beya-reglages')).match('adresse');
    const adresse = reponse ? await reponse.text() : '';
    return adresse.startsWith(self.registration.scope) ? adresse : '';
  } catch {
    return '';
  }
}
async function ouvrir() {
  const adresse = await adresseGardee();
  const fenetres = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter((fenetre) => fenetre.url.startsWith(self.registration.scope));
  // Une page annexe du site (confidentialité, Club) ne permet pas de répondre : on lui préfère la bonne page.
  const ouverte = adresse ? fenetres.find((fenetre) => fenetre.url.split('#')[0] === adresse) : fenetres[0];
  if (ouverte) return ouverte.focus();
  return self.clients.openWindow(adresse || self.registration.scope + '?app=1');
}
