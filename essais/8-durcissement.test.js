// Défauts trouvés à la relecture finale : chacun a ici l'essai qui le reproduit.
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, ouvrirPage, rpc, vider, pause, sessionParent, ecouter, attendre, canalAppel, URL_SERVEUR, CLE, LOCAL, rendreMembre } = require('./outils');

let banc, vide, moi;
const id = () => crypto.randomUUID();
before(async () => {
  banc = await demarrer();
  vide = await pageVide(banc.navigateur);
  moi = (await sessionParent(vide, 1)).access_token;
  await rendreMembre(vide, moi); // plusieurs peluches : réservé aux membres du Club
});
beforeEach(async () => {
  await vider(vide, moi);
  await rpc(vide, 'ma_famille', { p_prenom_enfant: 'Lina' }, moi);
});
after(async () => {
  await vider(vide, moi);
  await banc.fermer();
});
const fermer = (...pages) => Promise.all(pages.map((p) => p.context().close()));
const peluche = async (nom = 'BeyaBear’s') => (await rpc(vide, 'designer_peluche', { p_id: id(), p_nom: nom }, moi)).data;
const proche = async (prenom) => (await rpc(vide, 'ajouter_proche', { p_prenom: prenom }, moi)).data;
async function pagePeluche(p) {
  const page = await ouvrirPage(banc.navigateur, '/vide-inconnu');
  await page.evaluate((v) => localStorage.setItem('boozzo.peluche', JSON.stringify(v)), p);
  await page.goto(LOCAL + '/?app=1&go=call');
  await page.waitForFunction(() => state.family !== null);
  // L'écoute des sonneries est en place quand le canal de la famille est rejoint.
  await page.waitForFunction(() => COMPTE.client.getChannels().some((c) => c.state === 'joined'));
  return page;
}
const pageProche = async (p) => {
  const page = await ouvrirPage(banc.navigateur, '/?proche=' + p.jeton);
  await page.getByRole('button', { name: 'Appeler BeyaBear’s' }).waitFor();
  return page;
};
const canalDe = async (p) => (await rpc(vide, 'peluche_etat', { p_id: p.id, p_secret: p.secret })).data.canal;
const video = (page) => page.waitForFunction(() => document.querySelector('#screen video.remote')?.readyState >= 2, null, { timeout: 25000 });

test('retirer une peluche change le canal de la famille : l’ancien canal ne reçoit plus les sonneries', async () => {
  const garde = await peluche(), partie = await peluche('Ancienne'), mamie = await proche('Mamie');
  const ancien = await canalDe(garde);
  await ecouter(vide, ancien);
  await rpc(vide, 'retirer_peluche', { p_id: partie.id }, moi);
  const nouveau = await canalDe(garde);
  assert.notEqual(nouveau, ancien);
  assert.equal((await attendre(vide, ancien, 'change', 3000))?.type, 'change');
  await ecouter(vide, nouveau);
  const appel = id();
  await rpc(vide, 'proche_sonner', { p_jeton: mamie.jeton, p_appel: appel });
  assert.equal((await attendre(vide, nouveau, 'sonne'))?.appel, appel);
  assert.equal(await attendre(vide, ancien, 'sonne', 1500), null);
});

test('redésigner une peluche (nouveau secret) change aussi le canal', async () => {
  const p = await peluche();
  const ancien = await canalDe(p);
  const p2 = (await rpc(vide, 'designer_peluche', { p_id: p.id, p_nom: 'BeyaBear’s' }, moi)).data;
  assert.notEqual(await canalDe(p2), ancien);
});

test('une peluche restante suit le nouveau canal sans recharger ; la peluche retirée redevient visiteur et ne sonne plus', async () => {
  const garde = await peluche(), partie = await peluche('Ancienne'), mamie = await proche('Mamie');
  const a = await pagePeluche(garde), x = await pagePeluche(partie);
  await rpc(vide, 'retirer_peluche', { p_id: partie.id }, moi);
  await x.waitForFunction(() => LIGNE.moi().role === 'visiteur', null, { timeout: 8000 });
  await x.getByText('Cette peluche n’est plus reliée. L’organisateur du cercle doit la reconnecter.').waitFor();
  await pause(1500);
  await rpc(vide, 'proche_sonner', { p_jeton: mamie.jeton, p_appel: id() });
  await a.getByText('Mamie vous appelle…').waitFor();
  await pause(1000);
  assert.equal(await x.locator('[data-call="accept"]').count(), 0);
  await fermer(a, x);
});

test('une fausse sonnerie publiée sur le canal de la famille n’est pas affichée', async () => {
  const p = await peluche();
  await proche('Mamie');
  const a = await pagePeluche(p), canal = await canalDe(p);
  await ecouter(vide, canal);
  await vide.evaluate(({ canal }) => window.__sb.getChannels().find((c) => c.topic.endsWith(canal)).send({ type: 'broadcast', event: 'sonne', payload: { appel: crypto.randomUUID(), nom: 'Maman' } }), { canal });
  await pause(2500);
  assert.equal(await a.locator('[data-call="accept"]').count(), 0);
  assert.equal(await a.evaluate(() => state.incoming), null);
  await fermer(a);
});

test('un proche retiré dont la page est restée ouverte apprend que son lien n’est plus valable', async () => {
  await peluche();
  const mamie = await proche('Mamie');
  const b = await pageProche(mamie);
  await rpc(vide, 'retirer_proche', { p_id: mamie.id }, moi);
  await b.evaluate(() => LIGNE.relire());
  await b.getByText('Ce lien n’est plus valable. Demandez-en un nouveau.').waitFor();
  assert.equal(await b.getByRole('button', { name: 'Appeler BeyaBear’s' }).count(), 0);
  await fermer(b);
});

test('pendant qu’un proche sonne, un autre proche est refusé (occupé) ; le premier peut resonner', async () => {
  await peluche();
  const mamie = await proche('Mamie'), papi = await proche('Papi');
  const appel = id();
  assert.ok((await rpc(vide, 'proche_sonner', { p_jeton: mamie.jeton, p_appel: appel })).status < 300);
  await pause(3100);
  assert.equal((await rpc(vide, 'proche_sonner', { p_jeton: papi.jeton, p_appel: id() })).data.code, '55006');
  assert.ok((await rpc(vide, 'proche_sonner', { p_jeton: mamie.jeton, p_appel: appel })).status < 300);
  // Côté écran : Papi lit un message clair.
  const b = await pageProche(papi);
  await b.getByRole('button', { name: 'Appeler BeyaBear’s' }).click();
  await b.getByText('BeyaBear’s est déjà en ligne. Réessayez dans un instant.').waitFor();
  assert.equal(await b.evaluate(() => call.role), '');
  await fermer(b);
});

test('appels croisés quand la sonnerie de l’autre arrive pendant l’ouverture de la caméra : l’appel s’établit', async () => {
  const p = await peluche(), mamie = await proche('Mamie');
  const a = await pagePeluche(p), b = await pageProche(mamie);
  // La peluche met 2,5 s à ouvrir sa caméra, et son appel aura le plus grand identifiant : c'est à elle de rejoindre.
  await a.evaluate(() => {
    const vraie = camera;
    camera = async (c) => { await new Promise((r) => setTimeout(r, 2500)); return vraie(c); };
    crypto.randomUUID = () => 'ffffffff-ffff-4fff-8fff-ffffffffffff';
  });
  await a.locator('#panel button[data-contact]', { hasText: 'Mamie' }).click();
  await pause(300);
  await b.getByRole('button', { name: 'Appeler BeyaBear’s' }).click();
  await Promise.all([video(a), video(b)]);
  assert.deepEqual([await a.evaluate(() => call.role), await b.evaluate(() => call.role)], ['guest', 'eye']);
  await fermer(a, b);
});

test('le proche décroche puis n’arrive jamais : la peluche ne reste pas bloquée sur « Connexion… »', async () => {
  const p = await peluche(), mamie = await proche('Mamie');
  const a = await pagePeluche(p);
  await a.locator('#panel button[data-contact]', { hasText: 'Mamie' }).click();
  await a.waitForFunction(() => call.ring && call.ringTimer);
  const appel = await a.evaluate(() => call.id);
  await rpc(vide, 'proche_repondre', { p_jeton: mamie.jeton, p_appel: appel, p_accepte: true });
  await a.waitForFunction(() => call.status === 'Connexion…' && !call.ring);
  await a.getByText('Mamie n’a pas pu se connecter.').waitFor({ timeout: 40000 });
  assert.equal(await a.evaluate(() => call.role), '');
  assert.equal(await a.evaluate(() => Boolean(call.local)), false);
  await fermer(a);
});
