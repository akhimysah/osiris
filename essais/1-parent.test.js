const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, requete, rpc, connecterParent, vider, rendreMembre } = require('./outils');

let banc, page, moi, autre;
before(async () => {
  banc = await demarrer();
  page = await pageVide(banc.navigateur);
  moi = await connecterParent(page, 1);
  autre = await connecterParent(page, 2);
  await vider(page, moi);
  await vider(page, autre);
  await rendreMembre(page, moi); // plusieurs peluches : réservé aux membres du Club
});
after(async () => {
  await vider(page, moi);
  await banc.fermer();
});
const refuse = (r) => [401, 403].includes(r.status) || ['28000', '42501'].includes(r.data?.code);

test('ma_famille crée puis relit la même famille', async () => {
  const a = await rpc(page, 'ma_famille', { p_prenom_parent: 'Sam', p_prenom_enfant: 'Lina' }, moi);
  assert.equal(a.status, 200, JSON.stringify(a.data));
  const b = await rpc(page, 'ma_famille', {}, moi);
  assert.equal(b.data.id, a.data.id);
  assert.equal(b.data.prenom_parent, 'Sam');
  assert.equal(b.data.prenom_enfant, 'Lina');
  assert.deepEqual(b.data.proches, []);
  assert.deepEqual(b.data.peluches, []);
});

test('sans connexion, ma_famille est refusée', async () => {
  assert.ok(refuse(await rpc(page, 'ma_famille', {})));
});

test('ajouter_proche rend un jeton de 64 caractères hexadécimaux une seule fois', async () => {
  const r = await rpc(page, 'ajouter_proche', { p_prenom: ' Mamie ' }, moi);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.match(r.data.jeton, /^[0-9a-f]{64}$/);
  assert.equal(r.data.prenom, 'Mamie');
  const f = await rpc(page, 'ma_famille', {}, moi);
  assert.deepEqual(f.data.proches, [{ id: r.data.id, prenom: 'Mamie' }]);
  assert.ok(!JSON.stringify(f.data).includes(r.data.jeton));
});

test('prénom vide ou de 31 caractères refusé', async () => {
  assert.equal((await rpc(page, 'ajouter_proche', { p_prenom: '   ' }, moi)).data.code, '22023');
  assert.equal((await rpc(page, 'ajouter_proche', { p_prenom: 'x'.repeat(31) }, moi)).data.code, '22023');
});

test('renommer_proche change le prénom', async () => {
  const p = (await rpc(page, 'ajouter_proche', { p_prenom: 'Tonton' }, moi)).data;
  assert.ok((await rpc(page, 'renommer_proche', { p_id: p.id, p_prenom: 'Tonton Ali' }, moi)).status < 300);
  const f = (await rpc(page, 'ma_famille', {}, moi)).data;
  assert.equal(f.proches.find((x) => x.id === p.id).prenom, 'Tonton Ali');
});

test('un autre parent ne peut ni renommer ni retirer ce proche', async () => {
  const p = (await rpc(page, 'ma_famille', {}, moi)).data.proches[0];
  assert.equal((await rpc(page, 'renommer_proche', { p_id: p.id, p_prenom: 'Pirate' }, autre)).data.code, 'P0002');
  assert.equal((await rpc(page, 'retirer_proche', { p_id: p.id }, autre)).data.code, 'P0002');
  assert.equal((await rpc(page, 'nouveau_lien', { p_id: p.id }, autre)).data.code, 'P0002');
  const f = (await rpc(page, 'ma_famille', {}, moi)).data;
  assert.ok(f.proches.some((x) => x.id === p.id && x.prenom !== 'Pirate'));
});

test('lecture directe des tables refusée à anon, et sans empreinte pour le parent', async () => {
  for (const table of ['familles', 'proches', 'peluches', 'appels']) {
    const r = await requete(page, `/rest/v1/${table}?select=*`, { methode: 'GET' });
    assert.ok(refuse(r) || (Array.isArray(r.data) && r.data.length === 0), `${table} : ${JSON.stringify(r)}`);
  }
  const r = await requete(page, '/rest/v1/proches?select=*', { methode: 'GET', jeton: moi });
  assert.ok(!JSON.stringify(r.data).includes('empreinte') || refuse(r), JSON.stringify(r.data));
  const ecrit = await requete(page, '/rest/v1/proches', { corps: { prenom: 'Intrus' }, jeton: moi });
  assert.ok(refuse(ecrit), JSON.stringify(ecrit));
});

test('nouveau_lien change le jeton', async () => {
  const p = (await rpc(page, 'ajouter_proche', { p_prenom: 'Papi' }, moi)).data;
  const n = (await rpc(page, 'nouveau_lien', { p_id: p.id }, moi)).data;
  assert.match(n.jeton, /^[0-9a-f]{64}$/);
  assert.notEqual(n.jeton, p.jeton);
  assert.equal(n.id, p.id);
});

test('retirer_proche le fait disparaître', async () => {
  const p = (await rpc(page, 'ajouter_proche', { p_prenom: 'Voisin' }, moi)).data;
  assert.ok((await rpc(page, 'retirer_proche', { p_id: p.id }, moi)).status < 300);
  assert.ok(!(await rpc(page, 'ma_famille', {}, moi)).data.proches.some((x) => x.id === p.id));
});

test('21e proche refusé', async () => {
  await vider(page, moi);
  for (let i = 1; i <= 20; i++) assert.equal((await rpc(page, 'ajouter_proche', { p_prenom: `Proche ${i}` }, moi)).status, 200);
  assert.equal((await rpc(page, 'ajouter_proche', { p_prenom: 'De trop' }, moi)).data.code, '54000');
  await vider(page, moi);
});

test('designer_peluche rend un secret ; redésigner le renouvelle ; 6e peluche refusée', async () => {
  const ids = Array.from({ length: 6 }, () => crypto.randomUUID());
  const a = await rpc(page, 'designer_peluche', { p_id: ids[0], p_nom: 'BeyaBear’s' }, moi);
  assert.equal(a.status, 200, JSON.stringify(a.data));
  assert.match(a.data.secret, /^[0-9a-f]{64}$/);
  const b = await rpc(page, 'designer_peluche', { p_id: ids[0], p_nom: 'BeyaBear’s' }, moi);
  assert.notEqual(b.data.secret, a.data.secret);
  assert.equal((await rpc(page, 'designer_peluche', { p_id: ids[0], p_nom: 'Vol' }, autre)).data.code, 'P0002');
  for (const id of ids.slice(1, 5)) assert.equal((await rpc(page, 'designer_peluche', { p_id: id, p_nom: 'B' }, moi)).status, 200);
  assert.equal((await rpc(page, 'designer_peluche', { p_id: ids[5], p_nom: 'B' }, moi)).data.code, '54000');
  assert.equal((await rpc(page, 'ma_famille', {}, moi)).data.peluches.length, 5);
  assert.ok((await rpc(page, 'retirer_peluche', { p_id: ids[0] }, moi)).status < 300);
  assert.equal((await rpc(page, 'ma_famille', {}, moi)).data.peluches.length, 4);
});

test('supprimer_mon_compte efface famille, proches, peluches et utilisateur', async (t) => {
  let jeton;
  try { jeton = await connecterParent(page, 3); } catch { return t.skip('compte d’essai n° 3 à recréer en SQL'); }
  await rpc(page, 'ma_famille', { p_prenom_parent: 'Éphémère' }, jeton);
  await rpc(page, 'ajouter_proche', { p_prenom: 'Mamie' }, jeton);
  // La suppression passe par le serveur du Club, qui résilierait d'abord un abonnement ; l'ancienne porte directe est fermée.
  const direct = await rpc(page, 'supprimer_mon_compte', {}, jeton);
  assert.ok([401, 403, 404].includes(direct.status) || direct.data?.code === '42501', JSON.stringify(direct));
  const r = await requete(page, '/functions/v1/club-paiement', { corps: { action: 'supprimer' }, jeton });
  assert.deepEqual([r.status, r.data.fait], [200, true]);
  await assert.rejects(connecterParent(page, 3));
});
