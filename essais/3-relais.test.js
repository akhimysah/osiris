const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, requete, rpc, connecterParent, vider } = require('./outils');

let banc, page, moi, mamie, peluche;
const RELAIS = '/functions/v1/relais-jeton';
before(async () => {
  banc = await demarrer();
  page = await pageVide(banc.navigateur);
  moi = await connecterParent(page, 1);
  await vider(page, moi);
  await rpc(page, 'ma_famille', {}, moi);
  mamie = (await rpc(page, 'ajouter_proche', { p_prenom: 'Mamie' }, moi)).data;
  peluche = (await rpc(page, 'designer_peluche', { p_id: crypto.randomUUID(), p_nom: 'BeyaBear’s' }, moi)).data;
});
after(async () => {
  await vider(page, moi);
  await banc.fermer();
});
const bon = (r) => r.status === 200 && Array.isArray(r.data.iceServers) && r.data.iceServers.length > 0 && typeof r.data.relais === 'boolean';

test('sans accès → 403', async () => {
  for (const corps of [{}, { jeton: 'f'.repeat(64) }, { appel: crypto.randomUUID() }, { peluche: peluche.id, secret: 'faux' }, { appel: 'pas-un-uuid' }]) {
    const r = await requete(page, RELAIS, { corps });
    assert.equal(r.status, 403, JSON.stringify(corps));
    assert.equal(r.data.erreur, 'refuse');
  }
});
test('avec le jeton d’un proche → 200 et iceServers non vide', async () => {
  assert.ok(bon(await requete(page, RELAIS, { corps: { jeton: mamie.jeton } })));
});
test('avec le secret d’une peluche → 200', async () => {
  assert.ok(bon(await requete(page, RELAIS, { corps: { peluche: peluche.id, secret: peluche.secret } })));
});
test('avec la session d’un parent → 200', async () => {
  assert.ok(bon(await requete(page, RELAIS, { corps: {}, jeton: moi })));
});
test('avec un appel ouvert → 200 ; une fois fermé → 403', async () => {
  const appel = crypto.randomUUID();
  await rpc(page, 'ouvrir_appel', { p_appel: appel }, moi);
  assert.ok(bon(await requete(page, RELAIS, { corps: { appel } })));
  await rpc(page, 'fermer_appel', { p_appel: appel });
  assert.equal((await requete(page, RELAIS, { corps: { appel } })).status, 403);
});
test('GET → 405', async () => {
  assert.equal((await requete(page, RELAIS, { methode: 'GET' })).status, 405);
});
