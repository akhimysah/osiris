const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, ouvrirPage, rpc, vider, simulerCode, sessionParent, EMAILS } = require('./outils');

let banc, vide, session;
before(async () => {
  banc = await demarrer();
  vide = await pageVide(banc.navigateur);
  session = await sessionParent(vide, 1);
  await vider(vide, session.access_token);
  await rpc(vide, 'ma_famille', { p_prenom_enfant: 'Lina' }, session.access_token);
  await rpc(vide, 'ajouter_proche', { p_prenom: 'Mamie' }, session.access_token);
});
after(async () => {
  await vider(vide, session.access_token);
  await banc.fermer();
});

test('le lien Confidentialité s’ouvre depuis le formulaire de compte et dit ce qui est gardé', async () => {
  const page = await ouvrirPage(banc.navigateur, '/?app=1&go=call');
  const lien = page.locator('#callCompte a', { hasText: 'Confidentialité' });
  await lien.waitFor();
  await page.goto(new URL(await lien.getAttribute('href'), page.url()).href);
  await page.getByRole('heading', { name: 'Confidentialité' }).waitFor();
  const texte = await page.locator('main').innerText();
  for (const mot of ['adresse e-mail', 'prénom de l’enfant', 'Paris', 'Supprimer mon compte', 'messages vidéo et vocaux', '30 jours', 'Stripe', 'essai gratuit', 'notifications']) assert.ok(texte.includes(mot), mot);
  await page.context().close();
});

// Mots français qui ne doivent plus apparaître une fois l'écran traduit (« peluche » se dit pareil en espagnol).
const FRANCAIS = /\b(vous|votre|vos|proches?|appareil|lien|chiffres|connectez|ajouter|recevoir|envoyé|prénom|appeler)\b/i;
for (const [langue, locale] of [['en', 'en-US'], ['es', 'es-ES']]) {
  test(`?lang=${langue} : le formulaire de compte et l’écran Appels du parent ne gardent pas de français`, async () => {
    const page = await ouvrirPage(banc.navigateur, `/?app=1&go=call&lang=${langue}`, locale);
    await simulerCode(page, session);
    await page.locator('#callCompte input[name="email"]').waitFor();
    const restes = [];
    const releve = async (nom) => {
      await page.waitForTimeout(400);
      for (const ligne of (await page.locator('#panel').innerText()).split('\n')) if (FRANCAIS.test(ligne) && !ligne.includes('@')) restes.push(`${nom} : ${ligne.trim()}`);
    };
    await releve('e-mail');
    await page.fill('#callCompte input[name="email"]', EMAILS[0]);
    await page.click('#callCompte [data-compte="envoyer"]');
    await page.locator('#callCompte input[name="code"]').waitFor();
    await releve('code');
    await page.fill('#callCompte input[name="code"]', '123456');
    await page.click('#callCompte [data-compte="valider"]');
    await page.locator('#contactForm').waitFor();
    await releve('parent');
    await page.locator('#panel [data-relink]').first().click();
    await releve('nouveau lien');
    await page.locator('#panel [data-plush="ask"]').click();
    await releve('peluche');
    assert.deepEqual(restes, []);
    await page.context().close();
  });
}
