const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, ouvrirPage, requete, rpc, connecterParent, vider, EMAILS, env } = require('./outils');

let banc, vide, session;
before(async () => {
  banc = await demarrer();
  vide = await pageVide(banc.navigateur);
  await vider(vide, await connecterParent(vide, 1));
  // Une vraie session du parent d'essai : le serveur simulé la rend quand le « bon » code est saisi.
  session = (await requete(vide, '/auth/v1/token?grant_type=password', { corps: { email: EMAILS[0], password: env.ESSAI_MDP } })).data;
});
after(async () => {
  await vider(vide, await connecterParent(vide, 1));
  await banc.fermer();
});

// Simule l'envoi du code et sa vérification : le code 123456 est le bon, tout autre est refusé.
async function simuler(page, { envoi = 200 } = {}) {
  const etat = { envois: 0 };
  await page.route('**/auth/v1/otp*', (route) => {
    etat.envois++;
    return envoi === 200
      ? route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
      : route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ code: 429, error_code: 'over_email_send_rate_limit', msg: 'email rate limit exceeded' }) });
  });
  await page.route('**/auth/v1/verify*', (route) => {
    const corps = route.request().postDataJSON();
    return corps.token === '123456'
      ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) })
      : route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' }) });
  });
  return etat;
}
const parent = (page) => page.evaluate(async () => { await COMPTE.pret; return COMPTE.parent(); });
// Connecte la page par le formulaire de compte, posé dans un bloc à part.
async function connecter(page) {
  await page.evaluate((mail) => {
    const bloc = Object.assign(document.createElement('div'), { id: 'essai' });
    document.querySelector('main').append(bloc);
    COMPTE.formulaire(bloc, { email: mail, direct: true });
  }, session.user.email);
  await page.fill('#essai input[name="code"]', '123456');
  await page.click('#essai [data-compte="valider"]');
  await page.waitForFunction(() => COMPTE.parent() !== null);
  await page.evaluate(() => document.querySelector('#essai').remove());
}

// Ouvre les réglages parent, déverrouillés, où se trouve le formulaire de compte.
async function reglages(page) {
  await page.evaluate(() => { store.set('secure', { pin: '1234' }); secOpenUntil = Date.now() + 600000; go('secure'); });
}
const C = '#secCompte';

test('réglages parent : e-mail → code à six chiffres → connecté', async () => {
  const page = await ouvrirPage(banc.navigateur, '/?app=1');
  const etat = await simuler(page);
  await reglages(page);
  await page.fill(`${C} input[name="email"]`, EMAILS[0]);
  await page.click(`${C} [data-compte="envoyer"]`);
  const code = page.locator(`${C} input[name="code"]`);
  await code.waitFor();
  assert.equal(etat.envois, 1);
  assert.equal(await code.getAttribute('autocomplete'), 'one-time-code');
  await code.fill('123456');
  await page.click(`${C} [data-compte="valider"]`);
  await page.getByRole('button', { name: 'Se déconnecter' }).waitFor();
  assert.deepEqual(await parent(page), { email: EMAILS[0] });
  assert.ok((await rpc(vide, 'ma_famille', {}, session.access_token)).data.id);
  await page.context().close();
});

test('code faux : message clair, puis le bon code passe sans recharger', async () => {
  const page = await ouvrirPage(banc.navigateur, '/?app=1');
  await simuler(page);
  await reglages(page);
  await page.fill(`${C} input[name="email"]`, EMAILS[0]);
  await page.click(`${C} [data-compte="envoyer"]`);
  await page.fill(`${C} input[name="code"]`, '000000');
  await page.click(`${C} [data-compte="valider"]`);
  await page.getByText('Ce code n’est pas le bon, ou il a expiré.').waitFor();
  assert.equal(await parent(page), null);
  await page.fill(`${C} input[name="code"]`, '123456');
  await page.click(`${C} [data-compte="valider"]`);
  await page.getByRole('button', { name: 'Se déconnecter' }).waitFor();
  await page.context().close();
});

test('envoi refusé (429) : message « Trop d’essais… », le formulaire reste utilisable', async () => {
  const page = await ouvrirPage(banc.navigateur, '/?app=1');
  const etat = await simuler(page, { envoi: 429 });
  await reglages(page);
  await page.fill(`${C} input[name="email"]`, EMAILS[0]);
  await page.click(`${C} [data-compte="envoyer"]`);
  await page.getByText('Trop d’essais. Réessayez dans quelques minutes.').waitFor();
  assert.equal(await page.locator(`${C} input[name="code"]`).count(), 0);
  await page.click(`${C} [data-compte="envoyer"]`);
  await page.waitForFunction(() => document.querySelector('#secCompte [data-compte="message"]').textContent.startsWith('Trop'));
  assert.ok(etat.envois >= 2);
  await page.context().close();
});

test('adresse incomplète : rien n’est envoyé', async () => {
  const page = await ouvrirPage(banc.navigateur, '/?app=1');
  const etat = await simuler(page);
  await reglages(page);
  await page.fill(`${C} input[name="email"]`, 'pas-une-adresse');
  await page.click(`${C} [data-compte="envoyer"]`);
  await page.getByText('Adresse e-mail incomplète.').waitFor();
  assert.equal(etat.envois, 0);
  await page.context().close();
});

test('après rechargement la session tient ; l’ancien compte de démonstration ne connecte pas mais préremplit', async () => {
  const page = await ouvrirPage(banc.navigateur, '/vide-inconnu');
  await page.evaluate((mail) => {
    localStorage.setItem('boozzo.account', JSON.stringify({ email: mail, child: 'Lina', parent: 'Sam' }));
    localStorage.setItem('boozzo.email', JSON.stringify(mail));
  }, 'ancien@exemple.fr');
  await page.goto('http://127.0.0.1:8765/?app=1');
  assert.equal(await parent(page), null);
  await simuler(page);
  await page.evaluate(() => COMPTE.formulaire(document.querySelector('#panel'), {}));
  assert.equal(await page.inputValue('#panel input[name="email"]'), 'ancien@exemple.fr');
  await page.fill('#panel input[name="email"]', EMAILS[0]);
  await page.click('#panel [data-compte="envoyer"]');
  await page.fill('#panel input[name="code"]', '123456');
  await page.click('#panel [data-compte="valider"]');
  await page.waitForFunction(() => COMPTE.parent() !== null);
  await page.reload();
  assert.deepEqual(await parent(page), { email: EMAILS[0] });
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('boozzo.account')).email), EMAILS[0]);
  await page.context().close();
});

test('« Renvoyer l’e-mail » est inactif juste après l’envoi', async () => {
  const page = await ouvrirPage(banc.navigateur, '/?app=1');
  await simuler(page);
  await page.evaluate((mail) => COMPTE.formulaire(document.querySelector('#panel'), { email: mail, direct: true }), EMAILS[0]);
  await page.locator('#panel input[name="code"]').waitFor();
  assert.equal(await page.locator('#panel [data-compte="renvoyer"]').isDisabled(), true);
  await page.click('#panel [data-compte="retour"]');
  await page.locator('#panel input[name="email"]').waitFor();
  await page.context().close();
});

test('réglages parent : « Se déconnecter » ferme la session', async () => {
  const page = await ouvrirPage(banc.navigateur, '/?app=1');
  await simuler(page);
  await connecter(page);
  await page.evaluate(() => { store.set('secure', { pin: '1234' }); secOpenUntil = Date.now() + 60000; go('secure'); });
  await page.getByText(EMAILS[0]).waitFor();
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await page.getByRole('button', { name: 'Se déconnecter' }).waitFor({ state: 'detached' });
  assert.equal(await parent(page), null);
  await page.locator('#secCompte input[name="email"]').waitFor();
  await page.context().close();
});

test('réglages parent : « Supprimer mon compte » demande confirmation puis efface', async (t) => {
  let s3;
  try { await connecterParent(vide, 4); s3 = (await requete(vide, '/auth/v1/token?grant_type=password', { corps: { email: EMAILS[3], password: env.ESSAI_MDP } })).data; } catch { return t.skip('compte d’essai n° 4 à recréer en SQL'); }
  await rpc(vide, 'ma_famille', {}, s3.access_token);
  const page = await ouvrirPage(banc.navigateur, '/?app=1');
  await page.route('**/auth/v1/otp*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await page.route('**/auth/v1/verify*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(s3) }));
  session = s3;
  t.after(async () => { session = (await requete(vide, '/auth/v1/token?grant_type=password', { corps: { email: EMAILS[0], password: env.ESSAI_MDP } })).data; });
  await connecter(page);
  await page.evaluate(() => { store.set('secure', { pin: '1234' }); secOpenUntil = Date.now() + 60000; go('secure'); });
  await page.getByRole('button', { name: 'Supprimer mon compte' }).click();
  assert.deepEqual(await parent(page), { email: EMAILS[3] }, 'un seul toucher ne supprime rien');
  await page.getByRole('button', { name: 'Oui, tout supprimer' }).click();
  await page.waitForFunction(() => COMPTE.parent() === null);
  await assert.rejects(connecterParent(vide, 4));
  await page.context().close();
});

test('Beya Store : un parent connecté n’a pas à recréer de compte ; sans compte, la découverte reste libre', async () => {
  const page = await ouvrirPage(banc.navigateur, '/?app=1&go=store');
  await page.locator('#accountForm').waitFor();
  await simuler(page);
  await connecter(page);
  await page.evaluate(() => go('store'));
  await page.getByRole('heading', { name: 'Beya Store' }).waitFor();
  assert.equal(await page.locator('#accountForm').count(), 0);
  await page.context().close();
});

test('sans compte : Histoires, Jeux et Heure s’ouvrent comme avant', async () => {
  const page = await ouvrirPage(banc.navigateur, '/?app=1');
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  for (const app of ['story', 'games', 'clock']) {
    await page.evaluate((a) => go(a), app);
    assert.equal(await page.evaluate(() => state.screen), app);
    assert.ok((await page.locator('#panel').innerText()).trim().length > 10);
  }
  assert.deepEqual(erreurs, []);
  await page.context().close();
});
