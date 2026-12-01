const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, ouvrirPage, rpc, vider, pause, simulerCode, sessionParent, EMAILS, LOCAL } = require('./outils');

let banc, vide, session, moi;
const id = () => crypto.randomUUID();
before(async () => {
  banc = await demarrer();
  vide = await pageVide(banc.navigateur);
  session = await sessionParent(vide, 1);
  moi = session.access_token;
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
const panneau = (page) => page.locator('#panel');
// Le téléphone du parent : ouvre l'écran Appels et se connecte par le formulaire.
async function pageParent() {
  const page = await ouvrirPage(banc.navigateur, '/?app=1&go=call');
  await simulerCode(page, session);
  await page.fill('#callCompte input[name="email"]', EMAILS[0]);
  await page.click('#callCompte [data-compte="envoyer"]');
  await page.fill('#callCompte input[name="code"]', '123456');
  await page.click('#callCompte [data-compte="valider"]');
  await page.locator('#contactForm').waitFor();
  return page;
}
// Une peluche et un proche préparés côté serveur, chacun sur sa page.
async function famille() {
  const mamie = (await rpc(vide, 'ajouter_proche', { p_prenom: 'Mamie' }, moi)).data;
  const peluche = (await rpc(vide, 'designer_peluche', { p_id: id(), p_nom: 'BeyaBear’s' }, moi)).data;
  const a = await ouvrirPage(banc.navigateur, '/vide-inconnu');
  await a.evaluate((v) => localStorage.setItem('boozzo.peluche', JSON.stringify(v)), peluche);
  await a.goto(LOCAL + '/?app=1&go=call');
  const b = await ouvrirPage(banc.navigateur, '/?proche=' + mamie.jeton);
  await a.locator('#panel button[data-contact]', { hasText: 'Mamie' }).waitFor();
  await b.getByRole('button', { name: 'Appeler BeyaBear’s' }).waitFor();
  return { mamie, peluche, a, b };
}
const video = (page) => page.waitForFunction(() => document.querySelector('#screen video.remote')?.readyState >= 2, null, { timeout: 25000 });

test('visiteur sans compte : l’écran Appels propose la connexion, les autres applications s’ouvrent', async () => {
  const page = await ouvrirPage(banc.navigateur, '/?app=1&go=call');
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  await page.locator('#callCompte input[name="email"]').waitFor();
  assert.equal(await page.locator('#contactForm').count(), 0);
  assert.equal(await page.locator('#startCall').count(), 0);
  await page.evaluate(() => go('clock'));
  assert.equal(await page.evaluate(() => state.screen), 'clock');
  assert.deepEqual(erreurs, []);
  await fermer(page);
});

test('le cercle ne demande aucun numéro de téléphone et n’ouvre pas WhatsApp ; la musique reste celle de BeyaBear’s', async () => {
  const page = await pageParent();
  assert.equal(await page.locator('#contactForm input[name="phone"]').count(), 0);
  assert.equal(await page.locator('a[href*="wa.me"], a[href^="whatsapp"], a[href*="whatsapp.com"], [data-go="whatsapp"], [data-wa]').count(), 0);
  assert.match(await page.locator('#startCall').textContent(), /^Appeler avec un lien$/);
  await page.evaluate(() => { localStorage.setItem('boozzo.phones', '{"x":"33600000000"}'); go('menu'); });
  assert.equal(await page.locator('#screen a.app').count(), 0, 'aucune tuile du menu n’est un lien vers l’extérieur');
  assert.equal(await page.locator('#screen .app').count() > 0, true);
  // La musique : la tuile s'appelle « Musique », joue les morceaux de BeyaBear's, et n'ouvre aucun autre service.
  const tuiles = [];
  for (let i = 0; i < 6; i++) { tuiles.push(...await page.locator('#screen .app').allTextContents()); await page.evaluate(() => openMenu({ page: state.menuPage + 1 })); }
  assert.equal(tuiles.includes('Musique'), true);
  assert.equal(tuiles.some((t) => /spotify/i.test(t)), false);
  assert.equal(tuiles.includes('WhatsApp'), true, 'WhatsApp est revenu le 1er décembre 2026, à la demande du fondateur');
  await page.evaluate(() => go('music'));
  await page.locator('#panel .musList button').first().waitFor();
  assert.equal(await page.locator('#panel a[href^="http"]').count(), 0);
  assert.equal(/spotify/i.test(await page.locator('#panel').textContent()), false);
  await page.reload();
  assert.equal(await page.evaluate(() => localStorage.getItem('boozzo.phones')), null, 'les anciens numéros gardés sur l’appareil sont effacés');
  assert.equal(await page.evaluate(() => typeof openWhatsApp), 'undefined');
  await page.context().close();
});

test('parent : ajoute « Mamie » et voit son lien, la renomme, renouvelle son lien, puis la retire', async () => {
  const page = await pageParent();
  await page.fill('#contactForm input[name="name"]', 'Mamie');
  await page.click('#contactForm button');
  await page.locator('.inviteQui strong', { hasText: 'Mamie' }).waitFor();
  const lien = await page.locator('[data-share]').first().getAttribute('data-share');
  assert.match(lien, /\?proche=[0-9a-f]{64}$/);
  // Le lien fonctionne tout de suite sur un autre appareil.
  const b = await ouvrirPage(banc.navigateur, lien.replace(LOCAL, ''));
  await b.getByText('Bonjour Mamie').waitFor();
  await page.getByRole('button', { name: 'Renommer Mamie' }).click();
  await page.fill('#renameForm input[name="name"]', 'Mamie Jo');
  await page.click('#renameForm button');
  await page.getByText('Mamie Jo').first().waitFor();
  await page.getByRole('button', { name: 'Nouveau lien pour Mamie Jo' }).click();
  await page.getByRole('button', { name: 'Oui, nouveau lien' }).click();
  await page.waitForFunction((ancien) => { const b = document.querySelector('#panel [data-share]'); return b && b.dataset.share !== ancien; }, lien);
  await page.locator('.inviteQui strong').filter({ hasText: /^Mamie Jo$/ }).waitFor();
  const lien2 = await page.locator('[data-share]').first().getAttribute('data-share');
  assert.match(lien2, /\?proche=[0-9a-f]{64}$/);
  await b.evaluate(() => LIGNE.relire());
  await b.reload();
  await b.getByText('Ce lien n’est plus valable. Demandez-en un nouveau.').waitFor();
  await page.getByRole('button', { name: 'Retirer Mamie Jo' }).click();
  await page.waitForFunction(() => !document.querySelector('#panel').innerText.includes('Mamie Jo'));
  assert.deepEqual((await rpc(vide, 'ma_famille', {}, moi)).data.proches, []);
  await fermer(page, b);
});

test('parent désigne la peluche : la page devient peluche, la session parent est fermée', async () => {
  await rpc(vide, 'ajouter_proche', { p_prenom: 'Mamie' }, moi);
  const page = await pageParent();
  await page.getByRole('button', { name: 'Cet appareil est la peluche de Lina' }).click();
  await page.getByRole('button', { name: 'Oui, c’est la peluche' }).click();
  await page.waitForFunction(() => LIGNE.moi().role === 'peluche');
  assert.equal(await page.evaluate(() => COMPTE.parent()), null);
  await page.locator('#panel button[data-contact]', { hasText: 'Mamie' }).waitFor();
  assert.equal(await page.locator('#contactForm').count(), 0);
  assert.equal((await rpc(vide, 'ma_famille', {}, moi)).data.peluches.length, 1);
  // Une peluche retirée par le parent le dit clairement.
  await vider(vide, moi);
  // Elle l'apprend en direct ; si le signal s'est perdu, elle l'apprend en rouvrant la page.
  const dit = page.getByText('Cette peluche n’est plus reliée. L’organisateur du cercle doit la reconnecter.');
  await dit.waitFor({ timeout: 8000 }).catch(async () => { await page.reload(); await dit.waitFor(); });
  assert.equal(await page.evaluate(() => LIGNE.moi().role), 'visiteur');
  await fermer(page);
});

test('la peluche appelle Mamie : sa page sonne, elle répond, les deux vidéos jouent ; raccrocher termine des deux côtés', async () => {
  const { a, b } = await famille();
  const requetes = [];
  for (const p of [a, b]) p.on('request', (r) => requetes.push(r.url()));
  await a.locator('#panel button[data-contact]', { hasText: 'Mamie' }).click();
  await b.locator('#panel [data-call="accept"]').click();
  await Promise.all([video(a), video(b)]);
  assert.match(await panneau(a).innerText(), /En appel/);
  await b.locator('#hangup').click();
  await a.getByText('L’appel est terminé.').waitFor();
  await a.waitForFunction(() => !call.role);
  assert.equal(await b.evaluate(() => call.role), '');
  assert.deepEqual(requetes.filter((u) => /peerjs/i.test(u)), []);
  await fermer(a, b);
});

test('Mamie appelle la peluche : sonnerie avec son prénom, réponse, appel établi', async () => {
  const { a, b } = await famille();
  await b.getByRole('button', { name: 'Appeler BeyaBear’s' }).click();
  await a.getByText('Mamie vous appelle…').waitFor();
  await a.locator('#panel [data-call="accept"]').click();
  await Promise.all([video(a), video(b)]);
  await a.locator('#hangup').click();
  await b.waitForFunction(() => !call.role);
  await fermer(a, b);
});

test('Mamie refuse : la peluche affiche « Appel refusé. » ; sans réponse, la sonnerie s’arrête chez Mamie quand la peluche raccroche', async () => {
  const { a, b } = await famille();
  await a.locator('#panel button[data-contact]', { hasText: 'Mamie' }).click();
  await b.locator('#panel [data-call="decline"]').click();
  await a.getByText('Appel refusé.').waitFor();
  await pause(3100);
  await a.locator('#panel button[data-contact]', { hasText: 'Mamie' }).click();
  await b.locator('#panel [data-call="accept"]').waitFor();
  await a.locator('#hangup').click();
  await b.locator('#panel [data-call="accept"]').waitFor({ state: 'detached' });
  await fermer(a, b);
});

test('page de Mamie ouverte après le début de la sonnerie : l’appel entrant s’affiche', async () => {
  const { mamie, a, b } = await famille();
  await fermer(b);
  await a.locator('#panel button[data-contact]', { hasText: 'Mamie' }).click();
  await pause(4000);
  const b2 = await ouvrirPage(banc.navigateur, '/?proche=' + mamie.jeton);
  await b2.locator('#panel [data-call="accept"]').click();
  await Promise.all([video(a), video(b2)]);
  await fermer(a, b2);
});

test('appels croisés : les deux côtés appellent en même temps, un seul appel s’établit', async () => {
  const { a, b } = await famille();
  await Promise.all([a.locator('#panel button[data-contact]', { hasText: 'Mamie' }).click(), b.getByRole('button', { name: 'Appeler BeyaBear’s' }).click()]);
  await Promise.all([video(a), video(b)]);
  const roles = [await a.evaluate(() => call.role), await b.evaluate(() => call.role)].sort();
  assert.deepEqual(roles, ['eye', 'guest']);
  assert.equal(await a.evaluate(() => call.id), await b.evaluate(() => call.id));
  await fermer(a, b);
});

test('appel par lien ponctuel : un invité ouvre ?appel=<id> et l’appel s’établit', async () => {
  const { a, b } = await famille();
  await fermer(b);
  await a.locator('#startCall').click();
  await a.waitForFunction(() => call.role === 'eye' && call.id);
  const lien = await a.evaluate(() => callLink());
  assert.match(lien, /\?appel=[0-9a-f-]{36}$/);
  const invite = await ouvrirPage(banc.navigateur, lien.replace(LOCAL, ''));
  await Promise.all([video(a), video(invite)]);
  await fermer(a, invite);
});

test('proche retiré : sa page affiche « Ce lien n’est plus valable. Demandez-en un nouveau. »', async () => {
  const { mamie, a, b } = await famille();
  await rpc(vide, 'retirer_proche', { p_id: mamie.id }, moi);
  await b.reload();
  await b.getByText('Ce lien n’est plus valable. Demandez-en un nouveau.').waitFor();
  assert.equal(await b.getByRole('button', { name: 'Appeler BeyaBear’s' }).count(), 0);
  await fermer(a, b);
});

test('ancien localStorage de démonstration (contacts inconnus) : l’écran Appels s’ouvre sans erreur', async () => {
  const page = await ouvrirPage(banc.navigateur, '/vide-inconnu');
  await page.evaluate(() => {
    localStorage.setItem('boozzo.contacts', JSON.stringify([{ id: 'abc', name: 'Fantôme', phone: '33600000000' }]));
    localStorage.setItem('boozzo.account', JSON.stringify({ email: 'ancien@exemple.fr', child: 'Lina' }));
  });
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  await page.goto(LOCAL + '/?app=1&go=call');
  await page.locator('#callCompte input[name="email"]').waitFor();
  assert.equal(await page.inputValue('#callCompte input[name="email"]'), 'ancien@exemple.fr');
  assert.ok(!(await panneau(page).innerText()).includes('Fantôme'));
  assert.deepEqual(erreurs, []);
  await fermer(page);
});
