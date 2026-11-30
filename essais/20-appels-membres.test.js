const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, ouvrirPage, rpc, vider, sessionParent, ecouter, attendre, canalProche, canalAppel, pause } = require('./outils');

// Un membre du cercle appelle un autre membre, sans passer par la peluche.
let banc, vide, moi, mamie, papi, tata;
const id = () => crypto.randomUUID();
before(async () => {
  banc = await demarrer();
  vide = await pageVide(banc.navigateur);
  moi = (await sessionParent(vide, 1)).access_token;
});
beforeEach(async () => {
  await vider(vide, moi);
  await rpc(vide, 'ma_famille', { p_prenom_enfant: 'Lina' }, moi);
  mamie = (await rpc(vide, 'ajouter_proche', { p_prenom: 'Mamie' }, moi)).data;
  papi = (await rpc(vide, 'ajouter_proche', { p_prenom: 'Papi' }, moi)).data;
  tata = (await rpc(vide, 'ajouter_proche', { p_prenom: 'Tata' }, moi)).data;
  await pause(3200); // les sonneries d'un essai ne doivent pas compter comme « trop vite » pour le suivant
});
after(async () => {
  await vider(vide, moi);
  await banc.fermer();
});
const fermer = (...pages) => Promise.all(pages.map((p) => p.context().close()));
const etat = async (p) => (await rpc(vide, 'proche_etat', { p_jeton: p.jeton })).data;

test('la fiche d’un membre donne les autres membres du cercle, pas lui-même, sans aucun secret', async () => {
  const fiche = await etat(mamie);
  assert.deepEqual(fiche.membres, [{ id: papi.id, prenom: 'Papi' }, { id: tata.id, prenom: 'Tata' }]);
  assert.doesNotMatch(JSON.stringify(fiche), new RegExp(papi.jeton));
});

test('Mamie fait sonner Papi : il reçoit la sonnerie avec son prénom ; il répond, la sonnerie s’efface et Mamie est prévenue', async () => {
  const appel = id();
  await ecouter(vide, canalProche(papi.jeton));
  await ecouter(vide, canalAppel(appel));
  assert.ok((await rpc(vide, 'membre_sonner', { p_jeton: mamie.jeton, p_vers: papi.id, p_appel: appel })).status < 300);
  const sonne = await attendre(vide, canalProche(papi.jeton), 'sonne');
  assert.deepEqual({ appel: sonne.appel, proche: sonne.proche, nom: sonne.nom }, { appel, proche: mamie.id, nom: 'Mamie' });
  const s = (await etat(papi)).sonnerie;
  assert.deepEqual({ appel: s.appel, proche: s.proche, nom: s.nom }, { appel, proche: mamie.id, nom: 'Mamie' });
  assert.equal((await etat(tata)).sonnerie, null);
  await rpc(vide, 'proche_repondre', { p_jeton: papi.jeton, p_appel: appel, p_accepte: true });
  assert.ok(await attendre(vide, canalAppel(appel), 'pris'));
  assert.equal((await etat(papi)).sonnerie, null);
});

test('refus : s’appeler soi-même, un membre d’un autre cercle, un lien inconnu ; occupé si un autre le fait déjà sonner', async () => {
  assert.ok((await rpc(vide, 'membre_sonner', { p_jeton: mamie.jeton, p_vers: mamie.id, p_appel: id() })).status >= 400);
  assert.ok((await rpc(vide, 'membre_sonner', { p_jeton: 'f'.repeat(64), p_vers: papi.id, p_appel: id() })).status >= 400);
  const autre = (await sessionParent(vide, 2)).access_token;
  await vider(vide, autre);
  const etranger = (await rpc(vide, 'ajouter_proche', { p_prenom: 'Inconnu' }, autre)).data;
  assert.ok((await rpc(vide, 'membre_sonner', { p_jeton: etranger.jeton, p_vers: papi.id, p_appel: id() })).status >= 400);
  assert.ok((await rpc(vide, 'membre_sonner', { p_jeton: mamie.jeton, p_vers: etranger.id, p_appel: id() })).status >= 400);
  await vider(vide, autre);
  assert.ok((await rpc(vide, 'membre_sonner', { p_jeton: mamie.jeton, p_vers: papi.id, p_appel: id() })).status < 300);
  const occupe = await rpc(vide, 'membre_sonner', { p_jeton: tata.jeton, p_vers: papi.id, p_appel: id() });
  assert.equal(occupe.data?.code, '55006', JSON.stringify(occupe));
});

test('annuler : seul l’appelant arrête sa sonnerie ; un membre retiré emporte la sonnerie qu’il avait lancée', async () => {
  const appel = id();
  await rpc(vide, 'membre_sonner', { p_jeton: mamie.jeton, p_vers: papi.id, p_appel: appel });
  await rpc(vide, 'membre_annuler', { p_jeton: tata.jeton, p_vers: papi.id, p_appel: appel });
  assert.equal((await etat(papi)).sonnerie?.appel, appel, 'Tata ne peut pas arrêter la sonnerie de Mamie');
  await ecouter(vide, canalProche(papi.jeton));
  await rpc(vide, 'membre_annuler', { p_jeton: mamie.jeton, p_vers: papi.id, p_appel: appel });
  assert.ok(await attendre(vide, canalProche(papi.jeton), 'annule'));
  assert.equal((await etat(papi)).sonnerie, null);
  await pause(3200);
  await rpc(vide, 'membre_sonner', { p_jeton: mamie.jeton, p_vers: papi.id, p_appel: id() });
  await rpc(vide, 'retirer_proche', { p_id: mamie.id }, moi);
  assert.equal((await etat(papi)).sonnerie, null);
});

test('l’organisateur coupe les appels entre membres : plus de liste, plus de sonnerie ; lui seul change ce réglage', async () => {
  assert.ok((await rpc(vide, 'cercle_reglages', { p_appels_membres: false })).status >= 400, 'sans session');
  assert.deepEqual((await rpc(vide, 'cercle_reglages', {}, moi)).data, { appels_membres: true });
  assert.deepEqual((await rpc(vide, 'cercle_reglages', { p_appels_membres: false }, moi)).data, { appels_membres: false });
  assert.deepEqual((await etat(mamie)).membres, []);
  assert.ok((await rpc(vide, 'membre_sonner', { p_jeton: mamie.jeton, p_vers: papi.id, p_appel: id() })).status >= 400);
  await rpc(vide, 'cercle_reglages', { p_appels_membres: true }, moi);
  assert.equal((await etat(mamie)).membres.length, 2);
});

const video = (page) => page.waitForFunction(() => document.querySelector('#screen video.remote')?.readyState >= 2, null, { timeout: 25000 });
async function pageMembre(p) {
  const page = await ouvrirPage(banc.navigateur, '/?proche=' + p.jeton);
  await page.locator('#panel [data-membre]').first().waitFor();
  await page.waitForFunction(() => COMPTE.client.getChannels().some((c) => c.state === 'joined'));
  return page;
}

test('à l’écran : Mamie appelle Papi depuis sa page, il voit « Mamie vous appelle… », répond, les deux vidéos jouent ; raccrocher termine', async () => {
  const a = await pageMembre(mamie), b = await pageMembre(papi);
  await a.locator('#panel [data-membre]', { hasText: 'Papi' }).click();
  await b.getByText('Mamie vous appelle…').waitFor();
  await b.locator('#panel [data-call="accept"]').click();
  await Promise.all([video(a), video(b)]);
  await b.locator('#hangup').click();
  await a.waitForFunction(() => !call.role);
  await fermer(a, b);
});

test('à l’écran : Papi refuse, Mamie le voit ; Mamie raccroche avant la réponse, la sonnerie s’arrête chez Papi', async () => {
  const a = await pageMembre(mamie), b = await pageMembre(papi);
  await a.locator('#panel [data-membre]', { hasText: 'Papi' }).click();
  await b.locator('#panel [data-call="decline"]').click();
  await a.getByText('Appel refusé.').waitFor();
  await pause(3300);
  await a.locator('#panel [data-membre]', { hasText: 'Papi' }).click();
  await b.getByText('Mamie vous appelle…').waitFor();
  await a.locator('#hangup').click();
  await b.getByText('Mamie vous appelle…').waitFor({ state: 'detached' });
  assert.equal((await etat(papi)).sonnerie, null);
  await fermer(a, b);
});

test('à l’écran : appeler BeyaBear’s depuis la page d’un membre marche toujours, et un appel de BeyaBear’s n’est pas pris pour un appel croisé', async () => {
  const peluche = (await rpc(vide, 'designer_peluche', { p_id: id(), p_nom: 'BeyaBear’s' }, moi)).data;
  const a = await pageMembre(mamie);
  // Mamie appelle Papi (absent) ; pendant ce temps la peluche l'appelle : elle n'abandonne pas son appel pour autant.
  await a.locator('#panel [data-membre]', { hasText: 'Papi' }).click();
  await a.waitForFunction(() => call.role === 'eye' && call.ring);
  const appelMamie = await a.evaluate(() => call.id);
  await rpc(vide, 'peluche_sonner', { p_id: peluche.id, p_secret: peluche.secret, p_proche: mamie.id, p_appel: id() });
  await pause(2500);
  assert.equal(await a.evaluate(() => call.id), appelMamie);
  await a.locator('#hangup').click();
  await fermer(a);
});
