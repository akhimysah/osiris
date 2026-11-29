const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, ouvrirPage, rpc, connecterParent, vider, pause, LOCAL, rendreMembre } = require('./outils');

let banc, vide, moi, mamie, papi, peluche;
const id = () => crypto.randomUUID();
before(async () => {
  banc = await demarrer();
  vide = await pageVide(banc.navigateur);
  moi = await connecterParent(vide, 1);
  await vider(vide, moi);
  await rpc(vide, 'ma_famille', { p_prenom_enfant: 'Lina' }, moi);
  await rendreMembre(vide, moi); // une seconde peluche est reliée plus bas
  mamie = (await rpc(vide, 'ajouter_proche', { p_prenom: 'Mamie' }, moi)).data;
  papi = (await rpc(vide, 'ajouter_proche', { p_prenom: 'Papi' }, moi)).data;
  peluche = (await rpc(vide, 'designer_peluche', { p_id: id(), p_nom: 'BeyaBear’s' }, moi)).data;
});
after(async () => {
  await vider(vide, moi);
  await banc.fermer();
});

// Une page d'application qui se comporte en peluche : son secret est déjà sur l'appareil.
async function pagePeluche(p = peluche) {
  const page = await ouvrirPage(banc.navigateur, '/vide-inconnu');
  await page.evaluate((v) => localStorage.setItem('boozzo.peluche', JSON.stringify(v)), p);
  await page.goto(LOCAL + '/?app=1');
  return page;
}
const pageProche = (p) => ouvrirPage(banc.navigateur, '/?proche=' + p.jeton);
// Écoute les sonneries dans la page ; rend quand l'écoute est en place.
const ecouter = (page) => page.evaluate(async () => { window.__s = []; await LIGNE.surSonnerie((m) => window.__s.push(m)); });
async function recu(page, type, delai = 6000) {
  try {
    return await (await page.waitForFunction((t) => window.__s.find((m) => m.type === t) || null, type, { timeout: delai })).jsonValue();
  } catch { return null; }
}
const fermer = (...pages) => Promise.all(pages.map((p) => p.context().close()));

test('moi() reconnaît la peluche, le proche, l’invité et le visiteur', async () => {
  const a = await pagePeluche(), b = await pageProche(mamie), c = await ouvrirPage(banc.navigateur, '/?appel=' + id()), d = await ouvrirPage(banc.navigateur);
  assert.equal((await a.evaluate(() => LIGNE.moi())).role, 'peluche');
  assert.equal((await b.evaluate(() => LIGNE.moi())).role, 'proche');
  assert.equal((await c.evaluate(() => LIGNE.moi())).role, 'invite');
  assert.equal((await d.evaluate(() => LIGNE.moi())).role, 'visiteur');
  assert.equal((await a.evaluate(() => LIGNE.etat())).enfant, 'Lina');
  assert.equal((await b.evaluate(() => LIGNE.etat())).prenom, 'Mamie');
  await fermer(a, b, c, d);
});

test('la peluche sonne le proche en moins de 3 s ; annuler lui parvient', async () => {
  const a = await pagePeluche(), b = await pageProche(mamie), appel = id();
  await ecouter(b);
  await a.evaluate(([p, x]) => LIGNE.sonner(p, x), [mamie.id, appel]);
  const m = await recu(b, 'sonne', 3000);
  assert.deepEqual({ appel: m?.appel, nom: m?.nom }, { appel, nom: 'BeyaBear’s' });
  await a.evaluate(([p, x]) => LIGNE.annuler(p, x), [mamie.id, appel]);
  assert.equal((await recu(b, 'annule'))?.appel, appel);
  await fermer(a, b);
});

test('page du proche ouverte 5 s après la sonnerie : elle sonne quand même, une seule fois', async () => {
  const a = await pagePeluche(), appel = id();
  await a.evaluate(([p, x]) => LIGNE.sonner(p, x), [papi.id, appel]);
  await pause(5000);
  const b = await pageProche(papi);
  await ecouter(b);
  assert.equal((await recu(b, 'sonne'))?.appel, appel);
  await b.evaluate(() => LIGNE.relire());
  assert.equal(await b.evaluate(() => window.__s.filter((m) => m.type === 'sonne').length), 1);
  // La sonnerie disparaît du serveur : la page l'apprend à la relecture, même sans message en direct.
  await b.context().setOffline(true);
  await rpc(vide, 'peluche_annuler', { p_id: peluche.id, p_secret: peluche.secret, p_proche: papi.id, p_appel: appel });
  await pause(1000);
  assert.equal(await b.evaluate(() => window.__s.some((m) => m.type === 'annule')), false);
  await b.context().setOffline(false);
  assert.equal((await recu(b, 'annule', 8000))?.appel, appel);
  await fermer(a, b);
});

test('le proche sonne : deux peluches sonnent ; quand l’une répond, l’autre reçoit « pris »', async () => {
  const autre = (await rpc(vide, 'designer_peluche', { p_id: id(), p_nom: 'Seconde' }, moi)).data;
  const a = await pagePeluche(), a2 = await pagePeluche(autre), b = await pageProche(mamie), appel = id();
  await ecouter(a);
  await ecouter(a2);
  await b.evaluate((x) => LIGNE.sonner(null, x), appel);
  const [m1, m2] = [await recu(a, 'sonne'), await recu(a2, 'sonne')];
  assert.deepEqual([m1?.nom, m1?.proche, m2?.appel], ['Mamie', mamie.id, appel]);
  await a.evaluate((x) => LIGNE.repondre(x, true), appel);
  assert.equal((await recu(a2, 'pris'))?.appel, appel);
  await rpc(vide, 'retirer_peluche', { p_id: autre.id }, moi);
  await fermer(a, a2, b);
});

test('canalAppel : un message envoyé d’un côté arrive de l’autre, pas chez l’émetteur', async () => {
  const a = await pagePeluche(), b = await pageProche(mamie), appel = id();
  for (const p of [a, b]) await p.evaluate(async (x) => { window.__c = []; window.__canal = await LIGNE.canalAppel(x, (m) => window.__c.push(m)); }, appel);
  await a.evaluate(() => window.__canal.envoyer('offer', 'v=0 essai'));
  await b.waitForFunction(() => window.__c.length > 0);
  assert.deepEqual(await b.evaluate(() => window.__c[0]), { type: 'offer', sdp: 'v=0 essai' });
  await pause(500);
  assert.equal(await a.evaluate(() => window.__c.length), 0);
  await a.evaluate(() => window.__canal.fermer());
  await fermer(a, b);
});

test('hors ligne puis en ligne : une sonnerie émise pendant la coupure est reçue au retour', async () => {
  await pause(3100);
  const a = await pagePeluche(), b = await pageProche(mamie), appel = id();
  await ecouter(b);
  await b.context().setOffline(true);
  await a.evaluate(([p, x]) => LIGNE.sonner(p, x), [mamie.id, appel]);
  await pause(1500);
  assert.equal(await b.evaluate(() => window.__s.length), 0);
  await b.context().setOffline(false);
  assert.equal((await recu(b, 'sonne', 8000))?.appel, appel);
  await a.evaluate(([p, x]) => LIGNE.annuler(p, x), [mamie.id, appel]);
  await fermer(a, b);
});

test('serveursIce rend au moins un serveur pour une peluche, un proche et un invité inconnu', async () => {
  const a = await pagePeluche(), b = await pageProche(mamie), c = await ouvrirPage(banc.navigateur, '/?appel=' + id());
  for (const p of [a, b, c]) {
    const liste = await p.evaluate(() => LIGNE.serveursIce());
    assert.ok(Array.isArray(liste) && liste.length > 0 && liste[0].urls);
  }
  await fermer(a, b, c);
});

test('lien retiré : etat() rejette avec status 404', async () => {
  const b = await pageProche(papi);
  await rpc(vide, 'retirer_proche', { p_id: papi.id }, moi);
  assert.equal(await b.evaluate(() => LIGNE.etat().then(() => 0, (e) => e.status)), 404);
  await fermer(b);
});
