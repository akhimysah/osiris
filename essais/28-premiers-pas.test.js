// Premiers pas : bandeau « navigateur d'une autre application », guide de l'organisateur, invitation à installer.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, rpc, vider, sessionParent, pause, LOCAL } = require('./outils');

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1';
const GOOGLE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_0_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GSA/448.4.1021463781 Mobile/15E148 Safari/604.1';
const INSTAGRAM_ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 8 Build/AP3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36 Instagram 350.0.0.0';

let banc, vide, session, moi;
before(async () => {
  banc = await demarrer();
  vide = await pageVide(banc.navigateur);
  session = await sessionParent(vide, 1);
  moi = session.access_token;
  await vider(vide, moi);
});
after(async () => {
  await vider(vide, moi);
  await banc.fermer();
});

async function ouvrir(chemin, agent) {
  const contexte = await banc.navigateur.newContext({ locale: 'fr-FR', viewport: { width: 390, height: 800 }, permissions: ['camera', 'microphone'], ...(agent ? { userAgent: agent } : {}) });
  const page = await contexte.newPage();
  page.setDefaultTimeout(10000);
  await page.goto(LOCAL + chemin);
  return page;
}
// L'organisateur connecté par le lien de l'e-mail, sur l'écran de son cercle.
const lien = (s) => `/?app=1&go=call#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=${s.expires_in}&expires_at=${s.expires_at}&token_type=bearer&type=magiclink`;
async function organisateur(agent) {
  const page = await ouvrir(lien(await sessionParent(vide, 1)), agent);
  await page.locator('#contactForm').waitFor();
  return page;
}
const etat = (page) => page.locator('.pasListe li').evaluateAll((lignes) => lignes.map((l) => `${l.dataset.etape}:${l.className || 'a-faire'}`).join(' '));

test('dans le navigateur d’une autre application : un bandeau le dit et propose d’ouvrir Safari ; dans Safari, rien', async () => {
  const google = await ouvrir('/?app=1&go=call', GOOGLE);
  const bande = google.getByRole('region', { name: 'Ouvrir dans le navigateur' });
  await bande.waitFor();
  await bande.getByText('Les appels vidéo n’y fonctionnent pas.').waitFor();
  const adresse = await bande.getByRole('link', { name: 'Ouvrir dans Safari' }).getAttribute('href');
  // En ligne (https), l'adresse commence par x-safari-https:// ; ici le site d'essai est en http, elle reste telle quelle.
  assert.match(adresse, /\?app=1&go=call$/);
  // « Rester ici » le retire pour la visite : il ne revient pas à la page suivante.
  await bande.getByRole('button', { name: 'Rester ici' }).click();
  assert.equal(await google.locator('.dehors').count(), 0);
  await google.reload();
  await google.locator('#panel').waitFor();
  assert.equal(await google.locator('.dehors').count(), 0);
  await google.context().close();

  // Le lien d'un membre ouvert depuis Instagram sur Android : le bouton rouvre la même adresse dans le navigateur.
  const insta = await ouvrir('/?proche=' + 'a'.repeat(64), INSTAGRAM_ANDROID);
  const vers = await insta.getByRole('link', { name: 'Ouvrir dans mon navigateur' }).getAttribute('href');
  assert.match(vers, /^intent:\/\/127\.0\.0\.1:8765\/\?proche=a{64}#Intent;scheme=https;/);
  await insta.context().close();

  const safari = await ouvrir('/?app=1&go=call', IPHONE);
  await safari.locator('#panel').waitFor();
  await pause(500);
  assert.equal(await safari.locator('.dehors').count(), 0);
  await safari.context().close();
});

test('organisateur : le guide suit le cercle. Prénoms enregistrés, premier membre ajouté, peluche reliée : il disparaît', async () => {
  const page = await organisateur();
  await page.locator('.pas').waitFor();
  // Un compte tout neuf : ni prénoms, ni membre, ni peluche (les prénoms du compte d'essai sont retirés à l'écran).
  await page.evaluate(() => { state.family.prenom_parent = ''; state.family.prenom_enfant = ''; renderCall(); });
  assert.equal(await etat(page), 'prenoms:ici membre:a-faire peluche:a-faire');
  assert.equal((await page.locator('.pasTete span').textContent()).trim(), '0 / 3');
  await page.fill('#pasForm input[name="parent"]', 'Sam');
  // Le panneau se redessine pendant la saisie : rien ne s'efface.
  await page.evaluate(() => renderCall());
  await page.fill('#pasForm input[name="enfant"]', 'Lina');
  assert.equal(await page.inputValue('#pasForm input[name="parent"]'), 'Sam');
  await page.click('#pasForm button');
  await page.waitForFunction(() => document.querySelector('.pasListe li[data-etape="prenoms"]')?.className === 'fait');
  assert.equal(await etat(page), 'prenoms:fait membre:ici peluche:a-faire');
  const fiche = (await rpc(vide, 'ma_famille', {}, moi)).data;
  assert.deepEqual([fiche.prenom_parent, fiche.prenom_enfant], ['Sam', 'Lina']);

  // « Ajouter un membre » mène au champ du prénom ; une fois le membre ajouté, l'étape se coche.
  await page.click('[data-pas="membre"]');
  await page.waitForFunction(() => document.activeElement?.name === 'name' && document.activeElement.form?.id === 'contactForm');
  await page.keyboard.type('Mamie');
  await page.click('#contactForm button');
  await page.locator('.inviteQui strong', { hasText: 'Mamie' }).waitFor();
  assert.equal(await etat(page), 'prenoms:fait membre:fait peluche:ici');
  assert.equal((await page.locator('.pasTete span').textContent()).trim(), '2 / 3');

  // Sur l'accueil, une carte rappelle l'étape suivante.
  await page.evaluate(() => go('home'));
  const carte = page.locator('.pasCarte');
  await carte.waitFor();
  assert.match(await carte.textContent(), /2 \/ 3.*Reliez la peluche/s);
  await carte.getByRole('button', { name: 'Continuer' }).click();
  await page.locator('.pas').waitFor();

  // La peluche est reliée depuis un autre appareil : au prochain chargement du cercle, le guide n'a plus lieu d'être.
  await rpc(vide, 'designer_peluche', { p_id: require('node:crypto').randomUUID(), p_nom: 'BeyaBear’s' }, moi);
  await page.evaluate(() => loadFamily());
  await page.waitForFunction(() => !document.querySelector('.pas'));
  await page.evaluate(() => go('home'));
  await pause(300);
  assert.equal(await page.locator('.pasCarte').count(), 0);
  await page.context().close();
});

test('organisateur : la croix masque le guide pour de bon ; « Je n’ai pas encore la peluche » aussi', async () => {
  await vider(vide, moi);
  const page = await organisateur();
  await page.locator('.pas').waitFor();
  await page.getByRole('button', { name: 'Masquer les premiers pas' }).click();
  await page.waitForFunction(() => !document.querySelector('.pas'));
  await page.reload();
  await page.locator('#contactForm').waitFor();
  await pause(1200);
  assert.equal(await page.locator('.pas').count(), 0);
  await page.context().close();
});

test('invitation à installer : les gestes sur iPhone, un bouton quand le navigateur le permet, « Plus tard » la retire', async () => {
  // Cercle complet côté guide : seule l'invitation reste.
  await rpc(vide, 'ajouter_proche', { p_prenom: 'Mamie' }, moi);
  await rpc(vide, 'designer_peluche', { p_id: require('node:crypto').randomUUID(), p_nom: 'BeyaBear’s' }, moi);
  const iphone = await organisateur(IPHONE);
  // Si les notifications affichent déjà ces gestes, l'invitation ne les répète pas.
  await pause(1500);
  const double = await iphone.evaluate(() => NOTIFS.etat === 'ios_installer');
  assert.equal(await iphone.locator('.pasInstaller').count(), double ? 0 : 1);
  if (!double) {
    await iphone.getByText('Choisissez « Sur l’écran d’accueil ».').first().waitFor();
    await iphone.locator('.pasInstaller [data-pas="plus-tard"]').click();
    await iphone.waitForFunction(() => !document.querySelector('.pasInstaller'));
  }
  await iphone.context().close();

  const ordi = await organisateur();
  await pause(800);
  assert.equal(await ordi.locator('.pasInstaller').count(), 0, 'sans possibilité d’installer, rien n’est proposé');
  await ordi.evaluate(() => { window.demandes = 0; const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = async () => { window.demandes++; }; dispatchEvent(e); });
  await ordi.getByRole('button', { name: 'Installer BeyaBear’s' }).click();
  assert.equal(await ordi.evaluate(() => window.demandes), 1);
  await ordi.waitForFunction(() => !document.querySelector('.pasInstaller'));
  await ordi.context().close();
});

test('en anglais : le guide et le bandeau sont traduits', async () => {
  await vider(vide, moi);
  const contexte = await banc.navigateur.newContext({ locale: 'en-US', viewport: { width: 390, height: 800 }, userAgent: GOOGLE });
  const page = await contexte.newPage();
  await page.goto(LOCAL + lien(await sessionParent(vide, 1)).replace('?app=1', '?app=1&lang=en'));
  await page.getByText('You are in another app’s built-in browser.').waitFor();
  await page.getByRole('link', { name: 'Open in Safari' }).waitFor();
  await page.locator('.pas').waitFor();
  await page.getByText('First steps').waitFor();
  await page.getByText('Invite a first member').waitFor();
  await contexte.close();
});

test('relier la peluche avec un QR code : l’organisateur le fait apparaître, l’appareil qui l’ouvre devient la peluche sans rien taper', async () => {
  await vider(vide, moi);
  await rpc(vide, 'ajouter_proche', { p_prenom: 'Mamie' }, moi);
  const page = await organisateur();
  await page.locator('.pas [data-plush-lien]').click();
  const code = page.locator('.invite', { hasText: 'QR code de la peluche' });
  await code.waitFor();
  assert.equal(await code.locator('svg.qr').count(), 1);
  const adresse = await code.locator('[data-share]').getAttribute('data-share');
  assert.match(adresse, /\?app=1#peluche=[0-9a-f-]{36}\.[^.#&\s]{20,}$/);
  // Le guide est terminé : la peluche existe.
  await page.waitForFunction(() => !document.querySelector('.pas'));

  // L'appareil de la peluche : un navigateur neuf, sans compte. Il ouvre le lien du QR code.
  const peluche = await ouvrir('/vide-pas-encore');
  await peluche.goto(adresse + '&go=call'.replace('&go=call', ''));
  await peluche.getByText('Cet appareil est maintenant la peluche.').waitFor();
  assert.ok(!(await peluche.evaluate(() => location.href)).includes('peluche='), 'le secret ne reste pas dans l’adresse');
  assert.equal(await peluche.evaluate(() => LIGNE.moi().role), 'peluche');
  await peluche.evaluate(() => go('call'));
  await peluche.locator('#panel button[data-contact]', { hasText: 'Mamie' }).waitFor();
  // Rechargée, elle reste la peluche.
  await peluche.reload();
  assert.equal(await peluche.evaluate(() => LIGNE.moi().role), 'peluche');

  // Un lien de peluche collé derrière le lien d'un membre n'en fait pas une peluche.
  const membre = await ouvrir('/?proche=' + 'a'.repeat(64) + adresse.slice(adresse.indexOf('#')));
  await pause(500);
  assert.equal(await membre.evaluate(() => localStorage.getItem('boozzo.peluche')), null);
  await Promise.all([page, peluche, membre].map((p) => p.context().close()));
});
