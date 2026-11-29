const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, requete, rpc, vider, sessionParent } = require('./outils');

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

test('l’abonnement d’un proche n’est ni visible ni effaçable par un autre ; un inconnu et le parent sont refusés', async () => {
  const e = adresse();
  await rpc(page, 'push_abonner', { p_endpoint: e, ...cles, ...M() });
  assert.equal(await etat(e, P()), false);
  await rpc(page, 'push_desabonner', { p_endpoint: e, ...P() });
  assert.equal(await etat(e, M()), true);
  assert.equal((await rpc(page, 'push_abonner', { p_endpoint: adresse(), ...cles, p_jeton: 'f'.repeat(64), p_peluche: null, p_secret: null })).data.code, 'P0002');
  const parent = await rpc(page, 'push_abonner', { p_endpoint: adresse(), ...cles, p_jeton: null, p_peluche: null, p_secret: null }, moi);
  assert.equal(parent.data.code, '42501');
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
