const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, rpc, connecterParent, vider, canalProche, canalAppel, ecouter, attendre, pause } = require('./outils');

let banc, page, moi, mamie, papi, peluche, canalFamille;
const id = () => crypto.randomUUID();
const P = () => ({ p_id: peluche.id, p_secret: peluche.secret });
before(async () => {
  banc = await demarrer();
  page = await pageVide(banc.navigateur);
  moi = await connecterParent(page, 1);
  await vider(page, moi);
  await rpc(page, 'ma_famille', { p_prenom_parent: 'Sam', p_prenom_enfant: 'Lina' }, moi);
  mamie = (await rpc(page, 'ajouter_proche', { p_prenom: 'Mamie' }, moi)).data;
  papi = (await rpc(page, 'ajouter_proche', { p_prenom: 'Papi' }, moi)).data;
  peluche = (await rpc(page, 'designer_peluche', { p_id: id(), p_nom: 'BeyaBear’s' }, moi)).data;
});
after(async () => {
  await vider(page, moi);
  await banc.fermer();
});

test('proche_etat avec un mauvais jeton → P0002', async () => {
  assert.equal((await rpc(page, 'proche_etat', { p_jeton: 'f'.repeat(64) })).data.code, 'P0002');
  assert.equal((await rpc(page, 'peluche_etat', { p_id: peluche.id, p_secret: 'f'.repeat(64) })).data.code, 'P0002');
});

test('peluche_etat rend les prénoms des proches, sans jeton ni empreinte', async () => {
  const r = await rpc(page, 'peluche_etat', P());
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.enfant, 'Lina');
  assert.deepEqual(r.data.proches, [{ id: mamie.id, prenom: 'Mamie' }, { id: papi.id, prenom: 'Papi' }]);
  assert.match(r.data.canal, /^beya-[0-9a-f]{64}$/);
  assert.equal(r.data.sonnerie, null);
  assert.ok(!/empreinte|jeton/.test(JSON.stringify(r.data)));
  canalFamille = r.data.canal;
});

test('proche_etat rend son prénom et celui de l’enfant, sans le canal de la famille', async () => {
  const r = await rpc(page, 'proche_etat', { p_jeton: mamie.jeton });
  const { membre, membres, ...fiche } = r.data;
  assert.equal(typeof membre, 'boolean');
  // Les autres membres du cercle : leur identifiant et leur prénom, rien d'autre.
  assert.ok(Array.isArray(membres) && membres.every((m) => Object.keys(m).sort().join() === 'id,prenom' && m.id !== mamie.id));
  assert.deepEqual(fiche, { id: mamie.id, prenom: 'Mamie', enfant: 'Lina', sonnerie: null });
});

test('peluche_sonner : le proche reçoit « sonne », proche_etat rend la sonnerie, puis null après 45 s', async () => {
  const appel = id();
  await ecouter(page, canalProche(mamie.jeton));
  const r = await rpc(page, 'peluche_sonner', { ...P(), p_proche: mamie.id, p_appel: appel });
  assert.ok(r.status < 300, JSON.stringify(r.data));
  const m = await attendre(page, canalProche(mamie.jeton), 'sonne');
  assert.equal(m?.appel, appel);
  assert.equal((await rpc(page, 'proche_etat', { p_jeton: mamie.jeton })).data.sonnerie.appel, appel);
  // Deux sonneries en moins de 3 s vers la même cible.
  assert.equal((await rpc(page, 'peluche_sonner', { ...P(), p_proche: mamie.id, p_appel: id() })).data.code, '57014');
  await pause(46000);
  assert.equal((await rpc(page, 'proche_etat', { p_jeton: mamie.jeton })).data.sonnerie, null);
});

test('proche_sonner : la peluche reçoit « sonne » avec le prénom du proche, peluche_etat rend la sonnerie', async () => {
  const appel = id();
  await ecouter(page, canalFamille);
  assert.ok((await rpc(page, 'proche_sonner', { p_jeton: papi.jeton, p_appel: appel })).status < 300);
  const m = await attendre(page, canalFamille, 'sonne');
  assert.deepEqual({ appel: m?.appel, proche: m?.proche, nom: m?.nom }, { appel, proche: papi.id, nom: 'Papi' });
  const s = (await rpc(page, 'peluche_etat', P())).data.sonnerie;
  assert.deepEqual({ appel: s.appel, proche: s.proche, nom: s.nom }, { appel, proche: papi.id, nom: 'Papi' });
  // La peluche refuse : l'appelant l'apprend sur le canal de l'appel, la sonnerie s'efface.
  await ecouter(page, canalAppel(appel));
  assert.ok((await rpc(page, 'peluche_repondre', { ...P(), p_appel: appel, p_accepte: false })).status < 300);
  assert.equal((await attendre(page, canalAppel(appel), 'refuse'))?.appel, appel);
  assert.equal((await attendre(page, canalFamille, 'pris'))?.appel, appel);
  assert.equal((await rpc(page, 'peluche_etat', P())).data.sonnerie, null);
});

test('proche_annuler : la peluche reçoit « annule » et la sonnerie s’efface', async () => {
  await pause(3100);
  const appel = id();
  await ecouter(page, canalFamille);
  await rpc(page, 'proche_sonner', { p_jeton: papi.jeton, p_appel: appel });
  assert.ok((await rpc(page, 'proche_annuler', { p_jeton: papi.jeton, p_appel: appel })).status < 300);
  assert.equal((await attendre(page, canalFamille, 'annule'))?.appel, appel);
  assert.equal((await rpc(page, 'peluche_etat', P())).data.sonnerie, null);
});

test('proche_repondre(true) publie « pris » sur le canal de l’appel ; peluche_annuler publie « annule »', async () => {
  const appel = id(), c = canalProche(papi.jeton);
  await ecouter(page, canalAppel(appel));
  await ecouter(page, c);
  await rpc(page, 'peluche_sonner', { ...P(), p_proche: papi.id, p_appel: appel });
  assert.ok((await rpc(page, 'proche_repondre', { p_jeton: papi.jeton, p_appel: appel, p_accepte: true })).status < 300);
  assert.equal((await attendre(page, canalAppel(appel), 'pris'))?.appel, appel);
  assert.equal((await rpc(page, 'proche_etat', { p_jeton: papi.jeton })).data.sonnerie, null);
  await pause(3100);
  const autre = id();
  await rpc(page, 'peluche_sonner', { ...P(), p_proche: papi.id, p_appel: autre });
  assert.ok((await rpc(page, 'peluche_annuler', { ...P(), p_proche: papi.id, p_appel: autre })).status < 300);
  await page.waitForFunction(({ c, autre }) => window.__recus[c].some((m) => m.type === 'annule' && m.appel === autre), { c, autre }, { timeout: 6000 });
});

test('une peluche ne peut pas sonner le proche d’une autre famille', async () => {
  const autre = await connecterParent(page, 2);
  await vider(page, autre);
  const intrus = (await rpc(page, 'ajouter_proche', { p_prenom: 'Intrus' }, autre)).data;
  assert.equal((await rpc(page, 'peluche_sonner', { ...P(), p_proche: intrus.id, p_appel: id() })).data.code, 'P0002');
  await vider(page, autre);
});

test('une peluche ne peut appeler aucune fonction du parent ; acces_relais est fermé', async () => {
  for (const [nom, args] of [['ajouter_proche', { p_prenom: 'X' }], ['retirer_proche', { p_id: mamie.id }], ['nouveau_lien', { p_id: mamie.id }], ['supprimer_mon_compte', {}], ['acces_relais', { p_jeton: mamie.jeton }]]) {
    const r = await rpc(page, nom, args);
    assert.ok([401, 403, 404].includes(r.status) || ['28000', '42501'].includes(r.data?.code), `${nom} : ${JSON.stringify(r)}`);
  }
  assert.ok((await rpc(page, 'ma_famille', {}, moi)).data.proches.some((p) => p.id === mamie.id));
});

test('ouvrir_appel par la peluche puis fermer_appel ; un inconnu ne peut pas ouvrir d’appel', async () => {
  const appel = id();
  assert.ok((await rpc(page, 'ouvrir_appel', { p_appel: appel, p_peluche: peluche.id, p_secret: peluche.secret })).status < 300);
  assert.ok((await rpc(page, 'ouvrir_appel', { p_appel: id() }, moi)).status < 300);
  assert.ok((await rpc(page, 'fermer_appel', { p_appel: appel })).status < 300);
  const r = await rpc(page, 'ouvrir_appel', { p_appel: id() });
  assert.ok(['28000', 'P0002'].includes(r.data?.code), JSON.stringify(r));
});

test('après nouveau_lien, l’ancien jeton → P0002 et l’ancien canal ne reçoit rien', async () => {
  const ancien = mamie.jeton, c = canalProche(ancien);
  await ecouter(page, c);
  mamie = (await rpc(page, 'nouveau_lien', { p_id: mamie.id }, moi)).data;
  assert.equal((await rpc(page, 'proche_etat', { p_jeton: ancien })).data.code, 'P0002');
  assert.equal((await rpc(page, 'proche_sonner', { p_jeton: ancien, p_appel: id() })).data.code, 'P0002');
  const appel = id();
  await ecouter(page, canalProche(mamie.jeton));
  await rpc(page, 'peluche_sonner', { ...P(), p_proche: mamie.id, p_appel: appel });
  assert.equal((await attendre(page, canalProche(mamie.jeton), 'sonne'))?.appel, appel);
  assert.equal(await attendre(page, c, 'sonne', 1500), null);
});

test('un proche retiré ne peut plus sonner', async () => {
  await rpc(page, 'retirer_proche', { p_id: papi.id }, moi);
  assert.equal((await rpc(page, 'proche_sonner', { p_jeton: papi.jeton, p_appel: id() })).data.code, 'P0002');
  assert.equal((await rpc(page, 'proche_etat', { p_jeton: papi.jeton })).data.code, 'P0002');
});

test('une peluche retirée perd son accès', async () => {
  await rpc(page, 'retirer_peluche', { p_id: peluche.id }, moi);
  assert.equal((await rpc(page, 'peluche_etat', P())).data.code, 'P0002');
});
