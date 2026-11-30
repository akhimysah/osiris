const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, ouvrirPage, rpc, vider, pause, simulerCode, sessionParent, EMAILS, LOCAL, env, filRpc, rendreMembre, finClub, envoyerMessage } = require('./outils');

// Messages à l'écran : page d'un membre, peluche, téléphone de l'organisateur.
let banc, vide, session, moi, mamie, papi, peluche, M, P, L, O;
const id = () => crypto.randomUUID();
before(async () => {
  banc = await demarrer();
  vide = await pageVide(banc.navigateur);
  session = await sessionParent(vide, 1);
  moi = session.access_token;
  O = { parent: moi };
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
  await vider(vide, moi);
  await banc.fermer();
});
const fermer = (...pages) => Promise.all(pages.map((p) => p.context().close()));
const envoyer = (acces, vers, texte, proche = null) => filRpc(vide, 'ecrit_envoyer', acces, { p_vers: vers, p_texte: texte, p_vers_proche: proche });
const lire = async (acces, avec, proche = null) => (await filRpc(vide, 'ecrits_lire', acces, { p_avec: avec, p_avec_proche: proche })).data;
async function pageMembre(jeton, langue) {
  const page = await ouvrirPage(banc.navigateur, '/?proche=' + jeton + (langue ? '&lang=' + langue.slice(0, 2) : ''), langue);
  await page.locator('#panel [data-go="ecrits"]').waitFor();
  await page.waitForFunction(() => COMPTE.client.getChannels().some((c) => c.state === 'joined'));
  return page;
}
async function pagePeluche(ecran = 'ecrits') {
  const page = await ouvrirPage(banc.navigateur, '/vide-inconnu');
  await page.evaluate((v) => localStorage.setItem('boozzo.peluche', JSON.stringify(v)), peluche);
  await page.goto(LOCAL + '/?app=1&go=' + ecran);
  if (ecran === 'ecrits') await page.locator('#screen .eoPers').first().waitFor({ timeout: 25000 });
  await page.waitForFunction(() => COMPTE.client.getChannels().some((c) => c.state === 'joined'));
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
  await page.click('#panel [data-go="ecrits"]');
  await page.locator('#panel .ecritsListe').first().waitFor();
  return page;
}
const lignes = (page) => page.locator('#panel .ecritsListe').first().locator('.ecritsLigne');
const ouvrir = async (page, prenom) => { await page.locator('#panel .ecritsLigne', { hasText: prenom }).first().click(); await page.locator('#ecritsFil').waitFor(); };
const ecrire = async (page, texte) => { await page.fill('.ecritsForm input[name="texte"]', texte); await page.click('.ecritsForm .ecritsEnvoyer'); };
const bulles = (page) => page.locator('#ecritsFil .ecritsBulle p').allTextContents();

test('un membre écrit à l’organisateur, qui le reçoit, répond, et la réponse arrive sans recharger', async () => {
  const pm = await pageMembre(mamie.jeton);
  await pm.click('#panel [data-go="ecrits"]');
  await pm.locator('#panel .ecritsListe').waitFor();
  assert.deepEqual(await lignes(pm).locator('.ecritsQui b').allTextContents(), ['Sam', 'Lina', 'Papi']);
  await ouvrir(pm, 'Sam');
  assert.equal(await pm.locator('.ecritsTitre').textContent(), 'Sam');
  await ecrire(pm, 'Bonjour Sam, tout va bien ?');
  await pm.locator('#ecritsFil .ecritsBulle.moi', { hasText: 'Bonjour Sam, tout va bien ?' }).waitFor();
  assert.equal(await pm.inputValue('.ecritsForm input[name="texte"]'), '', 'le champ se vide après l’envoi');

  const po = await pageOrganisateur();
  const ligne = po.locator('#panel .ecritsLigne', { hasText: 'Mamie' }).first();
  await ligne.locator('.ecritsNon').waitFor();
  assert.equal(await ligne.locator('.ecritsNon').textContent(), '1');
  assert.match(await ligne.locator('.ecritsQui small').textContent(), /Bonjour Sam, tout va bien \?/);
  assert.equal(await po.evaluate(() => document.body.classList.contains('aEcrits')), true, 'pastille sur la tuile');
  await ouvrir(po, 'Mamie');
  await po.locator('#ecritsFil .ecritsBulle:not(.moi)', { hasText: 'Bonjour Sam' }).waitFor();
  await ecrire(po, 'Très bien, merci Mamie');
  // Chez Mamie, la réponse arrive d'elle-même, et son premier message est marqué lu.
  await pm.locator('#ecritsFil .ecritsBulle:not(.moi)', { hasText: 'Très bien, merci Mamie' }).waitFor();
  await pm.locator('#ecritsFil .ecritsBulle.moi small', { hasText: 'Lu' }).waitFor();
  assert.deepEqual(await bulles(pm), ['Bonjour Sam, tout va bien ?', 'Très bien, merci Mamie'], 'du plus ancien au plus récent');
  // L'organisateur reçoit lui aussi en direct, par son propre canal : bien avant la relecture des 15 secondes.
  await po.waitForFunction(() => COMPTE.client.getChannels().some((c) => c.state === 'joined'));
  await ecrire(pm, 'À dimanche alors');
  await po.locator('#ecritsFil .ecritsBulle:not(.moi)', { hasText: 'À dimanche alors' }).waitFor({ timeout: 6000 });
  await fermer(pm, po);
});

test('le texte s’affiche tel quel : aucune balise n’est interprétée', async () => {
  const texte = '<b>gras</b> & "guillemets" <img src=x onerror="window.__piege=1">';
  await envoyer(O, 'proche', texte, mamie.id);
  const pm = await pageMembre(mamie.jeton);
  await pm.click('#panel [data-go="ecrits"]');
  await ouvrir(pm, 'Sam');
  await pm.locator('#ecritsFil .ecritsBulle p').first().waitFor();
  assert.deepEqual(await bulles(pm), [texte]);
  assert.equal(await pm.locator('#ecritsFil .ecritsBulle p b, #ecritsFil .ecritsBulle p img').count(), 0);
  assert.equal(await pm.evaluate(() => window.__piege), undefined);
  await pm.click('[data-ecrits-retour]');
  await pm.locator('#panel .ecritsListe').waitFor();
  assert.equal(await pm.locator('#panel .ecritsQui small b, #panel .ecritsQui small img').count(), 0, 'pas davantage dans l’aperçu de la liste');
  await fermer(pm);
});

// La messagerie de la peluche vit dans l'œil : ses essais sont dans 23-ecrits-oeil.test.js.
test('sur un téléphone désigné comme peluche : le panneau renvoie à l’œil, qui montre le cercle', async () => {
  await envoyer(M, 'peluche', 'Coucou ma puce.');
  const pl = await pagePeluche();
  assert.match(await pl.locator('#panel').textContent(), /tout se passe dans l’œil/);
  assert.equal(await pl.locator('#panel .ecritsForm, #panel .ecritsListe').count(), 0);
  assert.deepEqual(await pl.locator('#screen .eoPers span').allTextContents(), ['Sam', 'Mamie', 'Papi']);
  assert.equal(await pl.locator('#screen .eoPers', { hasText: 'Mamie' }).locator('em').textContent(), '1');
  await fermer(pl);
});

test('en anglais : l’application est traduite, pas ce que les gens écrivent', async () => {
  await envoyer(O, 'proche', 'Fil', mamie.id);
  await envoyer(O, 'proche', 'De rien', mamie.id);
  const pm = await pageMembre(mamie.jeton, 'en-GB');
  await pm.click('#panel [data-go="ecrits"]');
  await pm.locator('#panel .ecritsListe').waitFor();
  await pm.getByRole('heading', { name: 'Messages' }).waitFor();
  await ouvrir(pm, 'Sam');
  await pm.locator('#ecritsFil .ecritsBulle p').first().waitFor();
  await pause(600); // le traducteur passe après l'affichage
  assert.deepEqual(await bulles(pm), ['Fil', 'De rien']);
  assert.equal(await pm.locator('.ecritsForm .ecritsEnvoyer').textContent(), 'Send');
  assert.equal(await pm.getAttribute('.ecritsForm input[name="texte"]', 'placeholder'), 'Write a message');
  await pm.click('[data-ecrits-retour]');
  await pm.locator('#panel .ecritsListe').waitFor();
  await pause(600);
  assert.match(await pm.locator('#panel .ecritsLigne', { hasText: 'Sam' }).locator('.ecritsQui small').textContent(), /De rien/);
  await fermer(pm);
});

test('messages entre membres coupés pendant qu’une conversation est ouverte : elle se ferme avec un mot clair', async () => {
  await envoyer(P, 'proche', 'Salut Mamie', mamie.id);
  const pm = await pageMembre(mamie.jeton);
  await pm.click('#panel [data-go="ecrits"]');
  await ouvrir(pm, 'Papi');
  await pm.locator('#ecritsFil .ecritsBulle', { hasText: 'Salut Mamie' }).waitFor();
  await rpc(vide, 'cercle_reglages', { p_appels_membres: false }, moi);
  await ecrire(pm, 'Tu es là ?');
  await pm.locator('#ecritsEtat', { hasText: /plus disponible|coupé/ }).waitFor({ timeout: 20000 });
  assert.deepEqual((await lire(O, 'proche', mamie.id)).messages, []);
  await pm.locator('#panel .ecritsListe').waitFor({ timeout: 20000 });
  assert.deepEqual(await lignes(pm).locator('.ecritsQui b').allTextContents(), ['Sam', 'Lina']);
  await fermer(pm);
});

test('sans signal en direct, la conversation ouverte se met quand même à jour', async () => {
  const pm = await pageMembre(mamie.jeton);
  await pm.click('#panel [data-go="ecrits"]');
  await ouvrir(pm, 'Sam');
  await pm.evaluate(() => COMPTE.client.removeAllChannels());
  await pause(500);
  await envoyer(O, 'proche', 'Arrivé sans signal', mamie.id);
  await pm.locator('#ecritsFil .ecritsBulle', { hasText: 'Arrivé sans signal' }).waitFor({ timeout: 22000 });
  await fermer(pm);
});

test('supprimer sa bulle : elle disparaît chez soi et chez l’autre ; un message en cours de saisie n’est pas effacé', async () => {
  const pm = await pageMembre(mamie.jeton), pp = await pageMembre(papi.jeton);
  await pm.click('#panel [data-go="ecrits"]');
  await ouvrir(pm, 'Papi');
  await pp.click('#panel [data-go="ecrits"]');
  await ouvrir(pp, 'Mamie');
  await ecrire(pm, 'à garder');
  await pm.locator('#ecritsFil .ecritsBulle', { hasText: 'à garder' }).waitFor();
  await ecrire(pm, 'à effacer');
  await pp.locator('#ecritsFil .ecritsBulle', { hasText: 'à effacer' }).waitFor();
  assert.equal(await pp.locator('#ecritsFil [data-ecrits-del]').count(), 0, 'on ne supprime pas la bulle d’un autre');
  await pp.fill('.ecritsForm input[name="texte"]', 'je réponds…');
  await pm.locator('#ecritsFil .ecritsBulle', { hasText: 'à effacer' }).locator('[data-ecrits-del]').click();
  await pm.click('[data-ecrits-del-oui]');
  await pm.locator('#ecritsFil .ecritsBulle', { hasText: 'à effacer' }).waitFor({ state: 'detached' });
  await pp.locator('#ecritsFil .ecritsBulle', { hasText: 'à effacer' }).waitFor({ state: 'detached' });
  assert.deepEqual(await bulles(pp), ['à garder']);
  assert.equal(await pp.inputValue('.ecritsForm input[name="texte"]'), 'je réponds…');
  await fermer(pm, pp);
});

test('l’organisateur relit la conversation de l’enfant, voit ce qui a été supprimé, et efface', async () => {
  const a = (await envoyer(M, 'peluche', 'message retiré par Mamie')).data.id;
  await envoyer(M, 'peluche', 'Bisous de Mamie');
  await envoyer(L, 'proche', 'Merci', mamie.id);
  await filRpc(vide, 'ecrit_supprimer', M, { p_id: a });
  const po = await pageOrganisateur();
  await po.getByText('Conversations de').waitFor();
  const rubrique = po.locator('#panel .ecritsListe').nth(1);
  assert.deepEqual(await rubrique.locator('.ecritsQui b').allTextContents(), ['Mamie', 'Papi']);
  await rubrique.locator('.ecritsLigne', { hasText: 'Mamie' }).click();
  await po.locator('#ecritsFil .ecritsBulle').first().waitFor();
  assert.equal(await po.locator('.ecritsTitre').textContent(), 'Lina · Mamie');
  assert.deepEqual(await bulles(po), ['message retiré par Mamie', 'Bisous de Mamie', 'Merci']);
  assert.match(await po.locator('#ecritsFil .ecritsBulle.supprime small').textContent(), /Supprimé par\s+Mamie/);
  assert.equal(await po.locator('.ecritsForm').count(), 0, 'il relit, il n’écrit pas à la place de l’enfant');
  await po.locator('#ecritsFil .ecritsBulle', { hasText: 'Bisous de Mamie' }).locator('[data-ecrits-del]').click();
  await po.click('[data-ecrits-del-oui]');
  await po.locator('#ecritsFil .ecritsBulle', { hasText: 'Bisous de Mamie' }).waitFor({ state: 'detached' });
  assert.deepEqual((await lire(L, 'proche', mamie.id)).messages.map((m) => m.texte), ['Merci']);
  await fermer(po);
});

// Demande une famille au Club : possible seulement avec le secret d'essai du paiement (essais/.env).
test('un message vidéo laissé à l’enfant apparaît dans la conversation, à sa place', { skip: !env.ESSAI_WEBHOOK && !env.ESSAI_CLUB_DEJA }, async () => {
  if (env.ESSAI_WEBHOOK) await rendreMembre(vide, moi);
  await envoyer(M, 'peluche', 'avant la vidéo');
  await pause(50);
  assert.ok((await envoyerMessage(vide, M, { sorte: 'video', duree: 12 })).status < 300);
  await pause(50);
  await envoyer(M, 'peluche', 'après la vidéo');
  const pm = await pageMembre(mamie.jeton);
  await pm.click('#panel [data-go="ecrits"]');
  await ouvrir(pm, 'Lina');
  await pm.locator('#ecritsFil [data-ecrits-media]').waitFor();
  assert.deepEqual(await pm.locator('#ecritsFil .ecritsBulle').evaluateAll((b) => b.map((x) => (x.querySelector('p') || x.querySelector('button')).textContent.trim())), ['avant la vidéo', '▶ Message vidéo · 0:12', 'après la vidéo']);
  await pm.click('#ecritsFil [data-ecrits-media]');
  await pm.locator('#ecritsFil video.ecritsMedia').waitFor();
  await fermer(pm);
  if (env.ESSAI_WEBHOOK) await finClub(vide, moi);
});
