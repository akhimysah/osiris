const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { demarrer, pageVide, rpc, vider, pause, sessionParent, LOCAL } = require('./outils');

// ---------- Le service worker, dans un environnement simulé ----------

// Charge sw.js avec un faux « self » : on peut lui envoyer une notification et un toucher, et voir ce qu'il fait.
function serviceWorker({ langue = 'fr-FR', fenetres = [], adresse = null } = {}) {
  const ecoutes = {}, montrees = [], ouvertes = [], avancees = [];
  const portee = 'https://akhimysah.github.io/osiris/beyabears/';
  const self = {
    navigator: { language: langue },
    registration: { scope: portee, showNotification: async (titre, options) => { montrees.push({ titre, ...options }); } },
    clients: {
      claim: async () => {},
      matchAll: async () => fenetres.map((url) => ({ url, focus: async () => { avancees.push(url); } })),
      openWindow: async (url) => { ouvertes.push(url); },
    },
    caches: { open: async () => ({ match: async () => (adresse ? { text: async () => adresse } : undefined) }) },
    skipWaiting: async () => {},
    addEventListener: (type, fn) => { ecoutes[type] = fn; },
  };
  self.self = self;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'beyabears', 'sw.js'), 'utf8'), { self, caches: self.caches, URL, console });
  const envoyer = async (type, evenement) => { let attente = Promise.resolve(); ecoutes[type]({ ...evenement, waitUntil: (p) => { attente = p; } }); await attente; };
  return {
    montrees, ouvertes, avancees, ecoutes,
    push: (charge) => envoyer('push', { data: charge === undefined ? null : { json: () => charge } }),
    toucher: () => { let fermee = false; return envoyer('notificationclick', { notification: { close: () => { fermee = true; }, data: {} } }).then(() => fermee); },
  };
}

test('service worker : appel entrant, appel manqué et message s’annoncent en clair, dans la langue du téléphone', async () => {
  const sw = serviceWorker();
  await sw.push({ type: 'appel', de: 'Lina' });
  await sw.push({ type: 'manque', de: 'Lina' });
  await sw.push({ type: 'message', de: 'Lina' });
  assert.deepEqual(sw.montrees.map((n) => [n.titre, n.tag]), [['Lina vous appelle', 'appel'], ['Appel manqué de Lina', 'appel'], ['Nouveau message de Lina', 'message']]);
  assert.equal(sw.montrees[0].requireInteraction, undefined, 'la notification d’appel ne reste pas collée à l’écran');
  assert.ok(sw.montrees.every((n) => n.body && n.icon === 'icone-192.png'));
  const en = serviceWorker({ langue: 'en-GB' }), es = serviceWorker({ langue: 'es-ES' }), autre = serviceWorker({ langue: 'de-DE' });
  await en.push({ type: 'appel', de: 'Lina' });
  await es.push({ type: 'message', de: 'Lina' });
  await autre.push({ type: 'appel', de: 'Lina' });
  assert.deepEqual([en.montrees[0].titre, es.montrees[0].titre, autre.montrees[0].titre], ['Lina is calling you', 'Nuevo mensaje de Lina', 'Lina vous appelle']);
});

test('service worker : une notification vide ou inconnue affiche quand même quelque chose, sans planter', async () => {
  const sw = serviceWorker();
  await sw.push(undefined);
  await sw.push({ type: 'bizarre', de: '<b>x</b>' });
  await sw.push({});
  assert.equal(sw.montrees.length, 3);
  assert.ok(sw.montrees.every((n) => n.titre === 'BeyaBear’s'));
});

test('service worker : au toucher, la page ouverte revient devant ; sinon l’adresse gardée s’ouvre, jamais une adresse étrangère', async () => {
  const base = 'https://akhimysah.github.io/osiris/beyabears/';
  const ouverte = serviceWorker({ fenetres: ['https://autre.exemple/', base + '?proche=abc'] });
  assert.equal(await ouverte.toucher(), true, 'la notification se ferme');
  assert.deepEqual([ouverte.avancees, ouverte.ouvertes], [[base + '?proche=abc'], []]);
  const fermee = serviceWorker({ adresse: base + '?proche=abc' });
  await fermee.toucher();
  assert.deepEqual(fermee.ouvertes, [base + '?proche=abc']);
  const sans = serviceWorker();
  await sans.toucher();
  assert.deepEqual(sans.ouvertes, [base + '?app=1']);
  const piege = serviceWorker({ adresse: 'https://pirate.exemple/vol' });
  await piege.toucher();
  assert.deepEqual(piege.ouvertes, [base + '?app=1']);
});

test('service worker : au toucher, la page du proche est préférée à une autre page du site déjà ouverte', async () => {
  const base = 'https://akhimysah.github.io/osiris/beyabears/';
  const sw = serviceWorker({ fenetres: [base + 'confidentialite.html', base + '?proche=abc'], adresse: base + '?proche=abc' });
  await sw.toucher();
  assert.deepEqual(sw.avancees, [base + '?proche=abc']);
  // Seule une page annexe est ouverte : on ouvre la page du proche plutôt que d'amener la page annexe devant.
  const annexe = serviceWorker({ fenetres: [base + 'confidentialite.html'], adresse: base + '?proche=abc' });
  await annexe.toucher();
  assert.deepEqual([annexe.avancees, annexe.ouvertes], [[], [base + '?proche=abc']]);
});

test('service worker : il ne garde aucune page en mémoire (pas d’écoute « fetch »)', () => {
  assert.equal(serviceWorker().ecoutes.fetch, undefined);
});

// ---------- Les écrans, avec un téléphone simulé ----------

let banc, vide, moi, mamie, peluche;
before(async () => {
  banc = await demarrer();
  vide = await pageVide(banc.navigateur);
  moi = (await sessionParent(vide, 1)).access_token;
});
beforeEach(async () => {
  await vider(vide, moi);
  await rpc(vide, 'ma_famille', { p_prenom_enfant: 'Lina' }, moi);
  mamie = (await rpc(vide, 'ajouter_proche', { p_prenom: 'Mamie' }, moi)).data;
  peluche = (await rpc(vide, 'designer_peluche', { p_id: crypto.randomUUID(), p_nom: 'BeyaBear’s' }, moi)).data;
});
after(async () => {
  await vider(vide, moi);
  await banc.fermer();
});

// Un navigateur qui sait recevoir des notifications : la permission et l'abonnement sont simulés.
// (Le navigateur d'essai, lui, ne peut pas joindre le service de notification de Google.)
async function page(chemin, { permission = 'granted', iphone = false, installee = true, langue = 'fr-FR', ancienne = false, dejaPermise = false, notifs = [] } = {}) {
  const contexte = await banc.navigateur.newContext({ locale: langue, permissions: ['camera', 'microphone'], viewport: { width: 390, height: 800 },
    ...(iphone ? { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1' } : {}) });
  const p = await contexte.newPage();
  p.setDefaultTimeout(10000);
  await p.addInitScript(({ permission, installee, ancienne, dejaPermise, notifs }) => {
    const endpoint = 'https://fcm.googleapis.com/fcm/send/essai-ecran-' + crypto.randomUUID();
    let abonnement = null;
    window.__resilies = 0;
    const fabriquer = () => ({ endpoint, options: { applicationServerKey: window.__cleServeur || null }, toJSON: () => ({ endpoint, keys: { p256dh: 'B' + 'A'.repeat(86), auth: 'A'.repeat(22) } }), unsubscribe: async () => { window.__resilies++; abonnement = null; return true; } });
    if (ancienne) abonnement = { ...fabriquer(), options: { applicationServerKey: new Uint8Array(65).buffer } };
    window.__fermees = [];
    const enregistrement = { scope: location.origin + '/', getNotifications: async ({ tag } = {}) => notifs.filter((n) => !tag || n.tag === tag).map((n) => ({ ...n, close: () => window.__fermees.push(n.tag) })),
      pushManager: { getSubscription: async () => abonnement, subscribe: async (o) => { window.__cleRecue = o?.applicationServerKey?.byteLength || o?.applicationServerKey?.length; window.__cleServeur = o?.applicationServerKey?.buffer || o?.applicationServerKey; window.__abonnements = (window.__abonnements || 0) + 1; abonnement = fabriquer(); return abonnement; } } };
    Object.defineProperty(navigator, 'serviceWorker', { value: { register: async (url) => { window.__sw = url; return enregistrement; }, ready: Promise.resolve(enregistrement), addEventListener() {} }, configurable: true });
    window.PushManager = window.PushManager || function () {};
    let etat = dejaPermise ? 'granted' : permission === 'granted' ? 'default' : permission;
    window.Notification = { get permission() { return etat; }, requestPermission: async () => { window.__demandee = true; etat = permission; return etat; } };
    Object.defineProperty(navigator, 'standalone', { value: installee, configurable: true });
    window.__endpoint = endpoint;
  }, { permission, installee, ancienne, dejaPermise, notifs });
  await p.goto(LOCAL + chemin);
  return p;
}
const abonne = async (p, acces) => (await rpc(vide, 'push_etat', { p_endpoint: await p.evaluate(() => window.__endpoint), ...acces })).data;
const M = () => ({ p_jeton: mamie.jeton, p_peluche: null, p_secret: null });

test('la page d’un proche s’installe avec son lien : fiche sans adresse de départ ; l’application garde la sienne', async () => {
  const proche = await page('/?proche=' + mamie.jeton), app = await page('/?app=1');
  assert.match(await proche.locator('link[rel="manifest"]').getAttribute('href'), /^manifest-proche\.webmanifest/);
  assert.match(await app.locator('link[rel="manifest"]').getAttribute('href'), /^manifest\.webmanifest/);
  const fiche = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'beyabears', 'manifest-proche.webmanifest'), 'utf8'));
  assert.deepEqual([fiche.start_url, fiche.scope, fiche.display], [undefined, undefined, 'standalone']);
  await Promise.all([proche.context().close(), app.context().close()]);
});

test('Mamie active les notifications : la permission est demandée après son toucher, l’appareil est abonné, puis elle désactive', async () => {
  const p = await page('/?proche=' + mamie.jeton);
  const bouton = p.getByRole('button', { name: 'Me prévenir quand BeyaBear’s appelle' });
  await bouton.waitFor();
  assert.equal(await p.evaluate(() => window.__demandee), undefined, 'rien n’est demandé avant le toucher');
  assert.equal(await abonne(p, M()), false);
  await bouton.click();
  await p.getByText('Cet appareil vous prévient quand BeyaBear’s appelle ou vous laisse un message.').waitFor();
  assert.equal(await abonne(p, M()), true);
  assert.equal(await p.evaluate(() => window.__cleRecue), 65, 'la clé publique du serveur est transmise');
  assert.equal(await p.evaluate(() => window.__sw), 'sw.js');
  // L'adresse de la page est gardée pour que la notification puisse la rouvrir.
  assert.equal(await p.evaluate(async () => (await (await caches.open('beya-reglages')).match('adresse'))?.text()), LOCAL + '/?proche=' + mamie.jeton);
  await p.getByRole('button', { name: 'Ne plus être prévenu' }).click();
  await p.getByRole('button', { name: 'Me prévenir quand BeyaBear’s appelle' }).waitFor();
  assert.equal(await abonne(p, M()), false);
  await p.context().close();
});

test('la peluche peut être prévenue aussi ; le téléphone du parent et un visiteur n’ont pas ce bloc', async () => {
  const a = await page('/vide-inconnu');
  await a.evaluate((v) => localStorage.setItem('boozzo.peluche', JSON.stringify(v)), peluche);
  await a.goto(LOCAL + '/?app=1&go=call');
  await a.getByRole('button', { name: 'Me prévenir quand un proche appelle' }).click();
  await a.getByText('Cet appareil vous prévient quand un proche appelle ou laisse un message.').waitFor();
  assert.equal(await abonne(a, { p_jeton: null, p_peluche: peluche.id, p_secret: peluche.secret }), true);
  const v = await page('/?app=1&go=call');
  await v.locator('#callCompte').waitFor();
  assert.equal(await v.locator('#panel [data-notif]').count(), 0);
  await Promise.all([a.context().close(), v.context().close()]);
});

test('iPhone, page pas encore sur l’écran d’accueil : on explique comment l’ajouter, sans rien demander', async () => {
  const p = await page('/?proche=' + mamie.jeton, { iphone: true, installee: false });
  await p.getByText('Sur iPhone, ajoutez d’abord cette page à l’écran d’accueil').waitFor();
  assert.equal(await p.locator('#panel [data-notif="activer"]').count(), 0);
  assert.equal(await p.evaluate(() => window.__demandee), undefined);
  const installee = await page('/?proche=' + mamie.jeton, { iphone: true, installee: true });
  await installee.getByRole('button', { name: 'Me prévenir quand BeyaBear’s appelle' }).waitFor();
  await Promise.all([p.context().close(), installee.context().close()]);
});

test('permission refusée : message clair, aucun abonnement ; navigateur sans notifications : on le dit', async () => {
  const p = await page('/?proche=' + mamie.jeton, { permission: 'denied' });
  await p.getByText('Les notifications sont bloquées pour ce site. Autorisez-les dans les réglages du navigateur, puis revenez ici.').waitFor();
  assert.equal(await abonne(p, M()), false);
  const vieux = await page('/vide-inconnu');
  await vieux.addInitScript(() => { delete window.PushManager; Object.defineProperty(window, 'PushManager', { value: undefined, configurable: true }); });
  await vieux.goto(LOCAL + '/?proche=' + mamie.jeton);
  await vieux.getByText('Ce navigateur ne peut pas vous prévenir quand la page est fermée. Gardez-la ouverte pour recevoir les appels.').waitFor();
  await Promise.all([p.context().close(), vieux.context().close()]);
});

test('?lang=en : le bloc de notifications est traduit', async () => {
  const p = await page('/?proche=' + mamie.jeton + '&lang=en', { langue: 'en-US' });
  await p.locator('#panel [data-notif="activer"]').waitFor();
  await pause(400);
  const texte = await p.locator('#panel .notifs').innerText();
  assert.ok(!/\b(prévenir|appelle|écran|cet appareil|vous)\b/i.test(texte), texte);
  await p.locator('#panel [data-notif="activer"]').click();
  await p.locator('#panel [data-notif="arreter"]').waitFor();
  await pause(400);
  assert.ok(!/\b(prévient|appelle|laisse|vous)\b/i.test(await p.locator('#panel .notifs').innerText()));
  await p.context().close();
});

test('les clés du serveur ont changé : l’appareil déjà abonné se réabonne tout seul avec la nouvelle clé', async () => {
  const p = await page('/?proche=' + mamie.jeton, { ancienne: true, dejaPermise: true });
  await p.waitForFunction(() => (window.__abonnements || 0) >= 1, null, { timeout: 10000 });
  assert.equal(await p.evaluate(() => window.__resilies), 1, 'l’ancien abonnement est résilié');
  assert.equal(await p.evaluate(() => window.__cleRecue), 65);
  await p.waitForFunction(() => NOTIFS.etat === 'actif');
  assert.equal(await abonne(p, M()), true);
  // Au chargement suivant, la clé est la bonne : rien ne bouge.
  assert.equal(await p.evaluate(async () => { await NOTIFS.verifier(); return window.__abonnements; }), 1);
  await p.context().close();
});

test('à l’ouverture de la page, les notifications d’appel restées affichées sont retirées', async () => {
  const p = await page('/?proche=' + mamie.jeton, { notifs: [{ tag: 'appel' }, { tag: 'message' }] });
  await p.waitForFunction(() => window.__fermees.includes('appel'), null, { timeout: 10000 });
  await p.evaluate(() => NOTIFS.verifier());
  assert.deepEqual(await p.evaluate(() => window.__fermees), ['appel']);
  await p.context().close();
});
