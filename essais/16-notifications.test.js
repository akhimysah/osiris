const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, requete, rpc, vider, sessionParent, pause, rendreMembre, envoyerMessage } = require('./outils');

let banc, page, moi, mamie, papi, peluche;
const NOTIFIER = '/functions/v1/notifier';
const adresse = (n = crypto.randomUUID()) => 'https://fcm.googleapis.com/fcm/send/essai-' + n;
const cles = { p_p256dh: 'B' + 'A'.repeat(86), p_auth: 'A'.repeat(22) };
const M = () => ({ p_jeton: mamie.jeton, p_peluche: null, p_secret: null });
const P = () => ({ p_jeton: papi.jeton, p_peluche: null, p_secret: null });
const L = () => ({ p_jeton: null, p_peluche: peluche.id, p_secret: peluche.secret });
before(async () => {
  banc = await demarrer();
  page = await pageVide(banc.navigateur);
  moi = (await sessionParent(page, 1)).access_token;
  await vider(page, moi);
  await rpc(page, 'ma_famille', { p_prenom_enfant: 'Lina' }, moi);
  mamie = (await rpc(page, 'ajouter_proche', { p_prenom: 'Mamie' }, moi)).data;
  papi = (await rpc(page, 'ajouter_proche', { p_prenom: 'Papi' }, moi)).data;
  peluche = (await rpc(page, 'designer_peluche', { p_id: crypto.randomUUID(), p_nom: 'BeyaBear’s' }, moi)).data;
});
after(async () => {
  await vider(page, moi);
  await banc.fermer();
});
const etat = async (endpoint, acces) => (await rpc(page, 'push_etat', { p_endpoint: endpoint, ...acces })).data;

test('un proche abonne son appareil, le retrouve, puis le désabonne ; une peluche aussi', async () => {
  const e = adresse();
  assert.equal(await etat(e, M()), false);
  assert.ok((await rpc(page, 'push_abonner', { p_endpoint: e, ...cles, ...M() })).status < 300);
  assert.equal(await etat(e, M()), true);
  assert.ok((await rpc(page, 'push_abonner', { p_endpoint: e, ...cles, ...M() })).status < 300, 'réabonner le même appareil ne casse rien');
  assert.ok((await rpc(page, 'push_desabonner', { p_endpoint: e, ...M() })).status < 300);
  assert.equal(await etat(e, M()), false);
  const e2 = adresse();
  assert.ok((await rpc(page, 'push_abonner', { p_endpoint: e2, ...cles, ...L() })).status < 300);
  assert.equal(await etat(e2, L()), true);
});

test('l’abonnement d’un proche n’est ni visible ni effaçable par un autre ; un inconnu est refusé ; l’organisateur abonne son propre téléphone', async () => {
  const e = adresse();
  await rpc(page, 'push_abonner', { p_endpoint: e, ...cles, ...M() });
  assert.equal(await etat(e, P()), false);
  await rpc(page, 'push_desabonner', { p_endpoint: e, ...P() });
  assert.equal(await etat(e, M()), true);
  assert.equal((await rpc(page, 'push_abonner', { p_endpoint: adresse(), ...cles, p_jeton: 'f'.repeat(64), p_peluche: null, p_secret: null })).data.code, 'P0002');
  // L'organisateur : son téléphone est prévenu quand on lui écrit. Son abonnement n'appartient qu'à sa session.
  const eO = adresse(), sans = { p_jeton: null, p_peluche: null, p_secret: null };
  assert.ok((await rpc(page, 'push_abonner', { p_endpoint: eO, ...cles, ...sans }, moi)).status < 300);
  assert.equal((await rpc(page, 'push_etat', { p_endpoint: eO, ...sans }, moi)).data, true);
  assert.equal(await etat(eO, M()), false);
  await rpc(page, 'push_desabonner', { p_endpoint: eO, ...M() });
  assert.equal((await rpc(page, 'push_etat', { p_endpoint: eO, ...sans }, moi)).data, true, 'un membre ne peut pas le retirer');
  await rpc(page, 'push_desabonner', { p_endpoint: eO, ...sans }, moi);
  assert.equal((await rpc(page, 'push_etat', { p_endpoint: eO, ...sans }, moi)).data, false);
  // Un même appareil qui change de lien suit son nouveau propriétaire.
  await rpc(page, 'push_abonner', { p_endpoint: e, ...cles, ...P() });
  assert.deepEqual([await etat(e, M()), await etat(e, P())], [false, true]);
});

test('adresse refusée si elle n’est pas celle d’un service de notification connu ; clés mal formées refusées', async () => {
  for (const e of ['http://fcm.googleapis.com/fcm/send/x', 'https://exemple.test/x', 'https://fcm.googleapis.com.exemple.test/x', 'https://bhvnhgyutxtbfydersda.supabase.co/x', '']) {
    assert.equal((await rpc(page, 'push_abonner', { p_endpoint: e, ...cles, ...M() })).data.code, '22023', e);
  }
  assert.equal((await rpc(page, 'push_abonner', { p_endpoint: adresse(), p_p256dh: 'court', p_auth: cles.p_auth, ...M() })).data.code, '22023');
  assert.equal((await rpc(page, 'push_abonner', { p_endpoint: adresse(), p_p256dh: cles.p_p256dh, p_auth: '<script>', ...M() })).data.code, '22023');
  for (const e of ['https://web.push.apple.com/QGx', 'https://updates.push.services.mozilla.com/wpush/v2/x']) assert.ok((await rpc(page, 'push_abonner', { p_endpoint: e + crypto.randomUUID(), ...cles, ...P() })).status < 300, e);
});

test('cinq appareils au plus par proche : le sixième remplace le plus ancien', async () => {
  const tous = Array.from({ length: 6 }, () => adresse());
  await rpc(page, 'retirer_proche', { p_id: mamie.id }, moi);
  mamie = (await rpc(page, 'ajouter_proche', { p_prenom: 'Mamie' }, moi)).data;
  for (const e of tous) assert.ok((await rpc(page, 'push_abonner', { p_endpoint: e, ...cles, ...M() })).status < 300);
  assert.equal(await etat(tous[0], M()), false);
  for (const e of tous.slice(1)) assert.equal(await etat(e, M()), true);
});

test('retirer un proche efface ses abonnements', async () => {
  const e = adresse();
  await rpc(page, 'push_abonner', { p_endpoint: e, ...cles, ...P() });
  const ancien = P();
  await rpc(page, 'retirer_proche', { p_id: papi.id }, moi);
  assert.equal((await rpc(page, 'push_etat', { p_endpoint: e, ...ancien })).data.code, 'P0002');
  papi = (await rpc(page, 'ajouter_proche', { p_prenom: 'Papi' }, moi)).data;
  assert.equal(await etat(e, P()), false);
});

test('la fonction notifier donne sa clé publique, toujours la même ; elle refuse tout envoi sans le secret de la base', async () => {
  const a = await requete(page, NOTIFIER, { methode: 'GET' });
  assert.equal(a.status, 200, JSON.stringify(a));
  const octets = Buffer.from(a.data.cle, 'base64url');
  assert.deepEqual([octets.length, octets[0]], [65, 4]);
  assert.equal((await requete(page, NOTIFIER, { methode: 'GET' })).data.cle, a.data.cle);
  const corps = { proche: mamie.id, charge: { type: 'appel', de: 'Pirate' } };
  assert.equal((await requete(page, NOTIFIER, { corps })).status, 403);
  assert.equal((await requete(page, NOTIFIER, { corps, jeton: moi })).status, 403);
  const faux = await page.evaluate(async ({ url, corps }) => (await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: 'sb_publishable_fQan965S462Bf8FpnAzE1A_AMsAXEfH' }, body: JSON.stringify({ ...corps, secret: 'faux' }) })).status, { url: 'https://bhvnhgyutxtbfydersda.supabase.co' + NOTIFIER, corps });
  assert.equal(faux, 403);
});

test('les fonctions réservées au serveur sont fermées aux visiteurs et aux parents', async () => {
  for (const [nom, args] of [['push_cibles', { p_proche: mamie.id, p_famille: null }], ['push_retirer', { p_ids: [] }], ['push_cles', {}], ['push_cles_garder', { p_cles: {} }], ['notifier_secret', {}]]) {
    for (const jeton of [null, moi]) {
      const r = await rpc(page, nom, args, jeton);
      assert.ok([401, 403, 404].includes(r.status) || r.data?.code === '42501', `${nom} : ${JSON.stringify(r)}`);
    }
  }
  const direct = await requete(page, '/rest/v1/abonnements_push?select=*', { methode: 'GET', jeton: moi });
  assert.ok(direct.status >= 400 || (Array.isArray(direct.data) && direct.data.length === 0), JSON.stringify(direct));
});

// ---------- Après relecture ----------

test('un nouveau lien efface les abonnements de l’ancien téléphone ; une peluche redésignée perd les siens', async () => {
  const e = adresse(), e2 = adresse();
  await rpc(page, 'push_abonner', { p_endpoint: e, ...cles, ...M() });
  await rpc(page, 'push_abonner', { p_endpoint: e2, ...cles, ...L() });
  mamie = (await rpc(page, 'nouveau_lien', { p_id: mamie.id }, moi)).data;
  assert.equal(await etat(e, M()), false, 'le nouveau lien ne retrouve pas l’abonnement de l’ancien téléphone');
  peluche = (await rpc(page, 'designer_peluche', { p_id: peluche.id, p_nom: 'BeyaBear’s' }, moi)).data;
  assert.equal(await etat(e2, L()), false);
  // Renommer un proche, en revanche, ne touche pas à ses abonnements.
  await rpc(page, 'push_abonner', { p_endpoint: e, ...cles, ...M() });
  await rpc(page, 'renommer_proche', { p_id: mamie.id, p_prenom: 'Mamie Jo' }, moi);
  assert.equal(await etat(e, M()), true);
});

// Un abonnement d'essai n'existe pas chez Google : quand le serveur lui envoie une notification, Google répond
// que l'appareil n'en veut plus et l'abonnement est effacé. Sa disparition prouve donc que la notification est
// bien partie vers ce destinataire ; sa présence, qu'aucune n'est partie.
const cle = { p_p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', p_auth: 'tBHItJI5svbpez7KI4CCXg' };
async function parti(endpoint, acces, delai = 12000) {
  for (const fin = Date.now() + delai; Date.now() < fin; await pause(700)) if ((await etat(endpoint, acces)) === false) return true;
  return false;
}
test('sonnerie vers un proche : son appareil est notifié, pas celui d’un autre proche ni celui de la peluche', async () => {
  const eM = adresse(), eP = adresse(), eL = adresse();
  await rpc(page, 'push_abonner', { p_endpoint: eM, ...cle, ...M() });
  await rpc(page, 'push_abonner', { p_endpoint: eP, ...cle, ...P() });
  await rpc(page, 'push_abonner', { p_endpoint: eL, ...cle, ...L() });
  assert.ok((await rpc(page, 'peluche_sonner', { p_id: peluche.id, p_secret: peluche.secret, p_proche: mamie.id, p_appel: crypto.randomUUID() })).status < 300, 'la sonnerie aboutit même avec des abonnements');
  assert.equal(await parti(eM, M()), true);
  assert.deepEqual([await etat(eP, P()), await etat(eL, L())], [true, true]);
});

test('sonnerie vers la famille : l’appareil de la peluche est notifié, pas celui du proche qui appelle', async () => {
  const eM = adresse(), eL = adresse();
  await rpc(page, 'push_abonner', { p_endpoint: eM, ...cle, ...M() });
  await rpc(page, 'push_abonner', { p_endpoint: eL, ...cle, ...L() });
  await rpc(page, 'proche_sonner', { p_jeton: mamie.jeton, p_appel: crypto.randomUUID() });
  assert.equal(await parti(eL, L()), true);
  assert.equal(await etat(eM, M()), true);
});

test('appel annulé : le proche reçoit « appel manqué » ; message déposé : son destinataire est notifié', async () => {
  await pause(3200);
  const appel = crypto.randomUUID(), eP = adresse();
  await rpc(page, 'peluche_sonner', { p_id: peluche.id, p_secret: peluche.secret, p_proche: papi.id, p_appel: appel });
  await pause(1500);
  await rpc(page, 'push_abonner', { p_endpoint: eP, ...cle, ...P() });
  await rpc(page, 'peluche_annuler', { p_id: peluche.id, p_secret: peluche.secret, p_proche: papi.id, p_appel: appel });
  assert.equal(await parti(eP, P()), true, 'appel manqué');
  await rendreMembre(page, moi);
  const eM = adresse(), eL = adresse();
  await rpc(page, 'push_abonner', { p_endpoint: eM, ...cle, ...M() });
  await rpc(page, 'push_abonner', { p_endpoint: eL, ...cle, ...L() });
  await envoyerMessage(page, { peluche: peluche.id, secret: peluche.secret }, { proche: mamie.id });
  assert.equal(await parti(eM, M()), true, 'message vers le proche');
  assert.equal(await etat(eL, L()), true, 'la peluche, expéditrice, n’est pas notifiée');
  await envoyerMessage(page, { jeton: mamie.jeton });
  assert.equal(await parti(eL, L()), true, 'message vers l’enfant');
});

test('rien ne part pour un changement sans rapport (renommer, répondre, fiche de famille)', async () => {
  const eM = adresse(), eL = adresse();
  await rpc(page, 'push_abonner', { p_endpoint: eM, ...cle, ...M() });
  await rpc(page, 'push_abonner', { p_endpoint: eL, ...cle, ...L() });
  await rpc(page, 'renommer_proche', { p_id: mamie.id, p_prenom: 'Mamie' }, moi);
  await rpc(page, 'ma_famille', { p_prenom_enfant: 'Lina' }, moi);
  await rpc(page, 'proche_repondre', { p_jeton: mamie.jeton, p_appel: crypto.randomUUID(), p_accepte: true });
  await pause(6000);
  assert.deepEqual([await etat(eM, M()), await etat(eL, L())], [true, true]);
});
