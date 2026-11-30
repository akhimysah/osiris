const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, ouvrirPage, rpc, vider, pause, simulerCode, sessionParent, EMAILS, LOCAL, rendreMembre, finClub, publier, lireFil, filRpc } = require('./outils');

// Le Fil à l'écran : page d'un membre, peluche, téléphone de l'organisateur.
let banc, vide, session, moi, mamie, papi, peluche, M, P, L, O;
const id = () => crypto.randomUUID();
before(async () => {
  banc = await demarrer();
  vide = await pageVide(banc.navigateur);
  session = await sessionParent(vide, 1);
  moi = session.access_token;
  O = { parent: moi };
  await rendreMembre(vide, moi);
});
beforeEach(async () => {
  await vider(vide, moi);
  await rpc(vide, 'ma_famille', { p_prenom_parent: 'Sam', p_prenom_enfant: 'Lina' }, moi);
  mamie = (await rpc(vide, 'ajouter_proche', { p_prenom: 'Mamie' }, moi)).data;
  papi = (await rpc(vide, 'ajouter_proche', { p_prenom: 'Papi' }, moi)).data;
  peluche = (await rpc(vide, 'designer_peluche', { p_id: id(), p_nom: 'BeyaBear’s' }, moi)).data;
  M = { jeton: mamie.jeton };
  P = { jeton: papi.jeton };
  L = { peluche: peluche.id, secret: peluche.secret };
});
after(async () => {
  await finClub(vide, moi);
  await vider(vide, moi);
  await banc.fermer();
});
const fermer = (...pages) => Promise.all(pages.map((p) => p.context().close()));
async function pageMembre(jeton, langue) {
  const page = await ouvrirPage(banc.navigateur, '/?proche=' + jeton + (langue ? '&lang=' + langue.slice(0, 2) : ''), langue);
  await page.locator('#panel [data-go="fil"]').waitFor();
  await page.waitForFunction(() => COMPTE.client.getChannels().some((c) => c.state === 'joined'));
  return page;
}
async function pagePeluche() {
  const page = await ouvrirPage(banc.navigateur, '/vide-inconnu');
  await page.evaluate((v) => localStorage.setItem('boozzo.peluche', JSON.stringify(v)), peluche);
  await page.goto(LOCAL + '/?app=1&go=fil');
  await page.locator('#panel .fil').waitFor();
  return page;
}
async function pageOrganisateur() {
  const page = await ouvrirPage(banc.navigateur, '/?app=1&go=call');
  await simulerCode(page, session);
  await page.fill('#callCompte input[name="email"]', EMAILS[0]);
  await page.click('#callCompte [data-compte="envoyer"]');
  await page.fill('#callCompte input[name="code"]', '123456');
  await page.click('#callCompte [data-compte="valider"]');
  await page.locator('#contactForm').waitFor();
  await page.evaluate(() => go('fil'));
  await page.locator('#panel .fil').waitFor();
  return page;
}
// Une vraie petite image, fabriquée dans la page, donnée au champ de fichier.
async function choisirPhoto(page) {
  const octets = await page.evaluate(async () => {
    const toile = document.createElement('canvas');
    toile.width = 2400; toile.height = 1200;
    const c = toile.getContext('2d');
    c.fillStyle = '#3a7'; c.fillRect(0, 0, 2400, 1200); c.fillStyle = '#fff'; c.fillRect(200, 200, 600, 600);
    const blob = await new Promise((r) => toile.toBlob(r, 'image/png'));
    return [...new Uint8Array(await blob.arrayBuffer())];
  });
  await page.locator('#panel [data-fil-nouveau="photo"]').waitFor();
  await page.setInputFiles('#filPhoto', { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(octets) });
  await page.locator('#panel [data-fil-publier]').waitFor();
}

test('un membre ouvre le Fil depuis sa page, publie une photo avec une légende : elle apparaît, réduite, signée de son prénom', async () => {
  const page = await pageMembre(mamie.jeton);
  await page.click('#panel [data-go="fil"]');
  await page.getByText('Rien pour l’instant').waitFor();
  await choisirPhoto(page);
  await page.fill('#filLegende', 'Le jardin ce matin');
  await page.click('#panel [data-fil-publier]');
  const carte = page.locator('#panel .filCarte');
  await carte.waitFor();
  assert.match(await carte.innerText(), /Mamie/);
  assert.match(await carte.innerText(), /Le jardin ce matin/);
  // L'image affichée est bien celle du serveur, réduite à 1600 points de large.
  await page.waitForFunction(() => document.querySelector('.filCarte img')?.naturalWidth > 0);
  assert.deepEqual(await page.evaluate(() => { const i = document.querySelector('.filCarte img'); return [i.naturalWidth, i.naturalHeight]; }), [1600, 800]);
  assert.equal((await lireFil(vide, P)).publications[0].legende, 'Le jardin ce matin');
  // Retour aux appels : le bouton existe sur la page d'un membre.
  await page.click('#panel .back');
  await page.locator('#callBoozzo').waitFor();
  await fermer(page);
});

test('en direct : la publication d’un autre arrive sans recharger ; cœur et commentaire s’affichent chez les deux', async () => {
  const mamiePage = await pageMembre(mamie.jeton), papiPage = await pageMembre(papi.jeton);
  await mamiePage.click('#panel [data-go="fil"]');
  await papiPage.click('#panel [data-go="fil"]');
  await mamiePage.getByText('Rien pour l’instant').waitFor();
  const e = await publier(vide, P, { legende: 'Coucou' });
  assert.ok(e.status < 300);
  await mamiePage.locator('.filCarte').waitFor();
  // La photo affichée n'est pas remplacée quand le Fil change : on la marque pour le vérifier à la fin.
  await mamiePage.evaluate(() => { document.querySelector('.filCarte .filMedia').__gardee = true; });
  await mamiePage.click('[data-fil-coeur]');
  await papiPage.getByText('♥ Mamie').waitFor();
  await papiPage.fill('.filCom input', 'Merci Mamie');
  await papiPage.press('.filCom input', 'Enter');
  await mamiePage.getByText('Merci Mamie').waitFor();
  assert.equal(await mamiePage.locator('[data-fil-coeur]').getAttribute('aria-pressed'), 'true');
  assert.equal(await mamiePage.evaluate(() => document.querySelector('.filCarte .filMedia').__gardee), true, 'la photo n’a pas été rechargée');
  // Chacun ne peut supprimer que le sien : Mamie n'a pas le bouton sur la publication de Papi, Papi l'a.
  assert.equal(await mamiePage.locator('[data-fil-del]').count(), 0);
  assert.equal(await papiPage.locator('[data-fil-del]').count(), 1);
  await fermer(mamiePage, papiPage);
});

test('un commentaire en cours d’écriture n’est pas effacé quand le Fil change', async () => {
  await publier(vide, P);
  const page = await pageMembre(mamie.jeton);
  await page.click('#panel [data-go="fil"]');
  await page.locator('.filCom input').waitFor();
  await page.fill('.filCom input', 'Je suis en train d’écri');
  await filRpc(vide, 'fil_coeur', P, { p_id: (await lireFil(vide, P)).publications[0].id, p_mets: true });
  await pause(2500);
  assert.equal(await page.inputValue('.filCom input'), 'Je suis en train d’écri');
  await fermer(page);
});

test('la peluche : pas de champ de texte ; elle met un cœur ; toucher une photo l’affiche dans l’œil ; un contenu signalé disparaît', async () => {
  const a = await publier(vide, M, { legende: 'Pour Lina' });
  const page = await pagePeluche();
  await page.locator('.filCarte').waitFor();
  assert.equal(await page.locator('.filCom').count(), 0);
  await page.click('[data-fil-coeur]');
  await page.getByText('♥ Lina').waitFor();
  await page.waitForFunction(() => document.querySelector('.filCarte img')?.complete);
  await page.click('.filCarte img');
  await page.locator('#screen img.filOeil').waitFor();
  await filRpc(vide, 'fil_signaler', P, { p_publication: a.id });
  await page.locator('.filCarte').waitFor({ state: 'detached' });
  await fermer(page);
});

test('l’organisateur : il voit le signalement et le lève, supprime une publication d’un membre, règle « je suis le seul à publier »', async () => {
  const a = await publier(vide, M, { legende: 'Première' });
  await pause(40);
  await publier(vide, P, { legende: 'Seconde' });
  await filRpc(vide, 'fil_signaler', P, { p_publication: a.id });
  const page = await pageOrganisateur();
  await page.locator('.filCarte.filSignale').waitFor();
  await page.getByText('Un contenu signalé attend votre décision.').waitFor();
  await page.click('[data-fil-garder]');
  await page.locator('.filCarte.filSignale').waitFor({ state: 'detached' });
  // Supprimer la publication de Mamie, avec confirmation.
  await page.locator('.filCarte', { hasText: 'Première' }).locator('[data-fil-del]').click();
  await page.click('[data-fil-del-oui]');
  await page.locator('.filCarte', { hasText: 'Première' }).waitFor({ state: 'detached' });
  assert.deepEqual((await lireFil(vide, M)).publications.map((p) => p.legende), ['Seconde']);
  // Le réglage.
  await page.click('.filReglage summary');
  await page.check('input[name="filPublier"][value="organisateur"]');
  await page.getByText('Réglage enregistré.').waitFor();
  assert.equal((await lireFil(vide, M)).publier, 'organisateur');
  const membre = await pageMembre(mamie.jeton);
  await membre.click('#panel [data-go="fil"]');
  await membre.getByText('seul l’organisateur publie').waitFor();
  assert.equal(await membre.locator('[data-fil-nouveau]').count(), 0);
  await fermer(page, membre);
});

test('hors Club : le Fil se regarde, mais les boutons pour publier laissent place à une invitation au Club', async () => {
  await publier(vide, M);
  await finClub(vide, moi);
  try {
    const page = await pageMembre(papi.jeton);
    await page.click('#panel [data-go="fil"]');
    await page.locator('.filCarte').waitFor();
    await page.getByText('fait partie du Club').waitFor();
    assert.equal(await page.locator('[data-fil-nouveau]').count(), 0);
    await fermer(page);
  } finally {
    await rendreMembre(vide, moi);
  }
});

test('une pastille signale une nouvelle publication tant que le Fil n’a pas été ouvert ; en anglais, l’écran est traduit', async () => {
  const page = await pageMembre(mamie.jeton, 'en-GB');
  assert.equal(await page.evaluate(() => document.body.classList.contains('aFil')), false);
  await publier(vide, P);
  await page.waitForFunction(() => document.body.classList.contains('aFil'));
  await page.click('#panel [data-go="fil"]');
  await page.locator('.filCarte').waitFor();
  assert.equal(await page.evaluate(() => document.body.classList.contains('aFil')), false);
  const texte = await page.locator('#panel').innerText();
  assert.match(texte, /Private: only the members of your circle/);
  assert.match(texte, /Report/);
  assert.doesNotMatch(texte, /Signaler|Privé/);
  await fermer(page);
});

test('une vidéo : filmée dans la page, publiée, elle se lit dans le Fil ; la caméra est rendue', async () => {
  const page = await pageMembre(mamie.jeton);
  await page.click('#panel [data-go="fil"]');
  await page.locator('#panel [data-fil-nouveau="video"]').click();
  await page.locator('#panel [data-fil-stop]').waitFor();
  await pause(2200);
  await page.click('#panel [data-fil-stop]');
  await page.locator('#panel [data-fil-publier]').waitFor();
  await page.click('#panel [data-fil-publier]');
  await page.locator('.filCarte video').waitFor();
  const p = (await lireFil(vide, P)).publications[0];
  assert.equal(p.sorte, 'video');
  assert.ok(p.duree_s >= 1 && p.duree_s <= 5);
  assert.equal(await page.evaluate(() => navigator.mediaDevices.enumerateDevices().then(() => document.querySelectorAll('#filDirect').length)), 0);
  await fermer(page);
});
