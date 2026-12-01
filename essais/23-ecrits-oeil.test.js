const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { demarrer, pageVide, ouvrirPage, rpc, vider, pause, simulerCode, sessionParent, EMAILS, LOCAL, env, filRpc, envoyerPhoto } = require('./outils');

// Messages dans l'œil de la peluche (écran rond, sans panneau), autocollants et réactions.
// ESSAI_PHOTOS=<dossier> garde une image de chaque écran de l'œil.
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
const envoyer = (acces, vers, texte, proche = null, sorte = 'texte') => filRpc(vide, 'ecrit_envoyer', acces, { p_vers: vers, p_texte: texte, p_vers_proche: proche, p_sorte: sorte });
const lire = async (acces, avec, proche = null) => (await filRpc(vide, 'ecrits_lire', acces, { p_avec: avec, p_avec_proche: proche })).data;
const photo = async (page, nom) => { const dossier = process.env.ESSAI_PHOTOS || env.ESSAI_PHOTOS; if (dossier) await page.locator('#eye').screenshot({ path: path.join(dossier, nom + '.png') }); };

// La voix et le micro sont remplacés : ce que la peluche dit est noté, ce que l'enfant « dit » est fourni par l'essai.
const FAUX = () => {
  window.__dits = [];
  window.speechSynthesis.speak = (phrase) => { if (phrase.text.trim()) window.__dits.push(phrase.text); setTimeout(() => phrase.onend?.(), 40); };
  window.SpeechRecognition = class {
    start() {
      setTimeout(() => {
        const dit = window.__aDire;
        if (dit === 'REFUS') this.onerror?.({ error: 'not-allowed' });
        else if (dit) this.onresult?.({ results: [Object.assign([{ transcript: dit }], { isFinal: true })] });
        this.onend?.();
      }, 120);
    }
    abort() {}
    stop() {}
  };
};
// La peluche sur son écran rond : pas de panneau, tout dans l'œil.
async function oeil(ecran = 'ecrits', { langue, micro = true } = {}) {
  const page = await ouvrirPage(banc.navigateur, '/vide-inconnu', langue);
  await page.context().addInitScript(FAUX);
  if (!micro) await page.context().addInitScript(() => { delete window.SpeechRecognition; window.webkitSpeechRecognition = undefined; });
  await page.evaluate((v) => localStorage.setItem('boozzo.peluche', JSON.stringify(v)), peluche);
  await page.goto(LOCAL + '/?app=1&oeil=1&go=' + ecran + (langue ? '&lang=' + langue.slice(0, 2) : ''));
  if (ecran === 'ecrits') await page.locator('#screen .eoPers').first().waitFor({ timeout: 25000 });
  await page.waitForFunction(() => COMPTE.client.getChannels().some((c) => c.state === 'joined'));
  return page;
}
async function pageMembre(jeton, langue) {
  const page = await ouvrirPage(banc.navigateur, '/?proche=' + jeton + (langue ? '&lang=' + langue.slice(0, 2) : ''), langue);
  await page.locator('#panel [data-go="ecrits"]').waitFor();
  await page.waitForFunction(() => COMPTE.client.getChannels().some((c) => c.state === 'joined'));
  await page.click('#panel [data-go="ecrits"]');
  await page.locator('#panel .ecritsListe').first().waitFor();
  return page;
}
const ouvrir = async (page, prenom) => { await page.locator('#panel .ecritsLigne', { hasText: prenom }).first().click(); await page.locator('#ecritsFil').waitFor(); };
const pers = (page, prenom) => page.locator('#screen .eoPers', { hasText: prenom });
const centre = (page) => page.locator('#screen .eoCentre');
const dits = (page) => page.evaluate(() => window.__dits);
// Le serveur apprend l'écoute juste après la voix : on lui laisse le temps.
async function jusqua(vrai, delai = 8000) {
  for (const fin = Date.now() + delai; Date.now() < fin; await pause(250)) if (await vrai()) return true;
  return false;
}

test('le cercle dans l’œil : chacun en gros rond, une pastille pour qui a écrit ; le panneau n’est pas nécessaire', async () => {
  await envoyer(M, 'peluche', 'Coucou ma puce.');
  await envoyer(M, 'peluche', 'Tu me manques !');
  const pl = await oeil();
  assert.deepEqual(await pl.locator('#screen .eoPers span').allTextContents(), ['Sam', 'Mamie', 'Papi']);
  assert.equal(await pers(pl, 'Mamie').locator('em').textContent(), '2');
  assert.equal(await pers(pl, 'Papi').locator('em').count(), 0);
  assert.equal(await pl.locator('#panel').isVisible(), false, 'sur l’écran rond, il n’y a que l’œil');
  await photo(pl, '1-cercle');
  await fermer(pl);
});

test('toucher une personne : la peluche lit ses messages à voix haute, dans l’ordre, et les marque écoutés', async () => {
  await envoyer(M, 'peluche', 'Coucou ma puce.');
  await envoyer(M, 'peluche', 'Tu me manques !');
  const pl = await oeil();
  assert.equal((await lire(M, 'peluche')).messages.every((m) => !m.lu), true, 'rien n’est lu tant que l’enfant n’a pas touché');
  await pers(pl, 'Mamie').click();
  await pl.waitForFunction(() => window.__dits.length >= 4);
  assert.deepEqual(await dits(pl), ['Mamie te dit :', 'Coucou ma puce.', 'Mamie te dit :', 'Tu me manques !']);
  await centre(pl).locator('p', { hasText: 'Tu me manques !' }).waitFor();
  assert.equal(await pl.locator('#screen .eo > small').textContent(), 'Mamie');
  assert.equal(await jusqua(async () => (await lire(M, 'peluche')).messages.every((m) => m.lu)), true, 'écoutés, donc lus');
  await photo(pl, '2-personne');
  // « Écouter » relit le dernier message reçu ; le retour ramène au cercle, sans pastille.
  await pl.evaluate(() => { window.__dits = []; });
  await pl.click('#screen [data-eo-ecouter]');
  await pl.waitForFunction(() => window.__dits.length >= 2);
  assert.deepEqual(await dits(pl), ['Mamie te dit :', 'Tu me manques !']);
  await pl.click('#screen [data-eo-retour]');
  await pers(pl, 'Mamie').waitFor();
  await pl.waitForFunction(() => !document.querySelector('#screen .eoPers em'));
  await fermer(pl);
});

test('parler : la peluche écrit ce que dit l’enfant, le redit, et n’envoie qu’après le ✓', async () => {
  const pl = await oeil();
  await pers(pl, 'Mamie').click();
  await centre(pl).locator('p', { hasText: 'Dis bonjour à Mamie !' }).waitFor();
  await pl.evaluate(() => { window.__aDire = 'je t’aime très fort mamie'; });
  await pl.click('#screen [data-eo-parler]');
  await photo(pl, '3-parler');
  await centre(pl).locator('i', { hasText: 'Tu veux dire :' }).waitFor();
  assert.equal(await centre(pl).locator('p').textContent(), 'je t’aime très fort mamie');
  assert.equal((await dits(pl)).at(-1), 'Tu veux dire : je t’aime très fort mamie ?');
  assert.equal((await lire(M, 'peluche')).messages.length, 0, 'rien n’est parti avant le ✓');
  await photo(pl, '4-confirme');
  // Recommencer : une nouvelle phrase remplace la première.
  await pl.evaluate(() => { window.__aDire = 'bonne nuit mamie'; });
  await pl.click('#screen [data-eo-parler]');
  await centre(pl).locator('p', { hasText: 'bonne nuit mamie' }).waitFor();
  await pl.click('#screen [data-eo-oui]');
  await pl.locator('#screen .eoEnvoye', { hasText: 'Envoyé à Mamie !' }).waitFor();
  await photo(pl, '5-envoye');
  assert.deepEqual((await lire(M, 'peluche')).messages.map((m) => [m.texte, m.a_moi]), [['bonne nuit mamie', false]]);
  // Retour à la personne : son propre message s'affiche, signé « Toi : ».
  await centre(pl).locator('i', { hasText: 'Toi :' }).waitFor();
  assert.equal(await centre(pl).locator('p').textContent(), 'bonne nuit mamie');
  // Rien entendu : on le dit, et rien ne part.
  await pl.evaluate(() => { window.__aDire = ''; });
  await pl.click('#screen [data-eo-parler]');
  await centre(pl).locator('p', { hasText: 'Je n’ai rien entendu' }).waitFor();
  await fermer(pl);
});

test('micro refusé ou absent : les mots tout prêts, qui partent d’un toucher', async () => {
  const pl = await oeil();
  await pers(pl, 'Papi').click();
  await pl.evaluate(() => { window.__aDire = 'REFUS'; });
  await pl.click('#screen [data-eo-parler]');
  await pl.locator('#screen .eoMots button').first().waitFor();
  assert.equal(await pl.locator('#screen .eoMots button').count(), 6);
  assert.match(await pl.locator('#screen .eoNote').textContent(), /micro/);
  await photo(pl, '6-mots');
  await pl.locator('#screen .eoMots button', { hasText: 'Bisou' }).click();
  await pl.locator('#screen .eoEnvoye', { hasText: 'Envoyé à Papi !' }).waitFor();
  assert.deepEqual((await lire(P, 'peluche')).messages.map((m) => m.texte), ['Bisou 😘']);
  await fermer(pl);
  // Un navigateur sans reconnaissance vocale : le micro mène droit aux mots.
  const sans = await oeil('ecrits', { micro: false });
  await pers(sans, 'Papi').click();
  await sans.click('#screen [data-eo-parler]');
  await sans.locator('#screen .eoMots button').first().waitFor();
  await fermer(sans);
});

test('autocollants : l’enfant en envoie un d’un toucher ; le membre le voit en image, avec son mot dans sa langue, et répond de même', async () => {
  const pl = await oeil();
  const pm = await pageMembre(mamie.jeton, 'en-US');
  await pers(pl, 'Mamie').click();
  await pl.click('#screen [data-eo-autos]');
  assert.equal(await pl.locator('#screen .eoAutos button').count(), 6);
  await photo(pl, '7-autocollants');
  await pl.click('#screen [data-eo-autos-page]');
  await pl.locator('#screen [data-eo-auto="jarrive"]').waitFor();
  await pl.click('#screen [data-eo-autos-page]');
  await pl.click('#screen [data-eo-auto="amour"]');
  await pl.locator('#screen .eoEnvoye').waitFor();
  const recu = (await lire(M, 'peluche')).messages[0];
  assert.deepEqual([recu.sorte, recu.texte], ['autocollant', 'amour']);
  // Chez Mamie, en anglais : l'aperçu puis l'image, avec « I love you ».
  await pm.locator('#panel .ecritsLigne', { hasText: 'Lina' }).locator('small', { hasText: 'I love you' }).waitFor({ timeout: 20000 });
  await ouvrir(pm, 'Lina');
  const image = pm.locator('#ecritsFil .ecritsBulle:not(.moi) img.ecritsAuto');
  await image.waitFor();
  assert.match(await image.getAttribute('src'), /e-amour\.webp$/);
  assert.equal(await pm.locator('#ecritsFil .ecritsBulle:not(.moi) .ecritsMot').textContent(), 'I love you');
  // Mamie ouvre le tiroir et répond par un autocollant : la peluche le montre et dit son mot, en français.
  assert.equal(await pm.locator('#ecritsAutos').isVisible(), false);
  await pm.click('[data-ecrits-autos]');
  assert.equal(await pm.locator('#ecritsAutos button').count(), 12);
  await pm.click('#ecritsAutos [data-ecrits-auto="dodo"]');
  await pm.locator('#ecritsFil .ecritsBulle.moi img.ecritsAuto').waitFor();
  assert.equal(await pm.locator('#ecritsAutos').isVisible(), false, 'le tiroir se referme');
  await centre(pl).locator('img.eoAuto[src$="m/dream.webp"]').waitFor({ timeout: 20000 });
  await pl.waitForFunction(() => window.__dits.includes('Mamie t’envoie un autocollant : Bonne nuit'));
  await photo(pl, '8-autocollant-recu');
  // Un identifiant inconnu est refusé par le serveur.
  assert.equal((await envoyer(M, 'peluche', 'inconnu', null, 'autocollant')).data.code, '22023');
  await fermer(pl, pm);
});

test('réagir : le cœur de l’enfant se pose sur la bulle du membre ; le signe du membre s’envole dans l’œil', async () => {
  await envoyer(M, 'peluche', 'Je pense à toi.');
  const pl = await oeil();
  const pm = await pageMembre(mamie.jeton);
  await ouvrir(pm, 'Lina');
  await pers(pl, 'Mamie').click();
  await centre(pl).locator('p', { hasText: 'Je pense à toi.' }).waitFor();
  await pl.waitForFunction(() => window.__dits.length >= 2);
  await pl.click('#screen [data-eo-reagir]');
  assert.equal(await pl.locator('#screen .eoSignes button').count(), 5);
  await photo(pl, '9-reagir');
  await pl.click('#screen [data-eo-signe="coeur"]');
  await pl.locator('#screen .eoGrand', { hasText: '❤️' }).waitFor();
  // Chez Mamie : le cœur apparaît sur sa bulle, sans recharger.
  await pm.locator('#ecritsFil .ecritsBulle.moi .ecritsSigne', { hasText: '❤️' }).waitFor({ timeout: 20000 });
  assert.equal((await lire(M, 'peluche')).messages[0].reaction, 'coeur');
  // De retour sur la personne, le bouton montre le signe posé.
  await pl.locator('#screen [data-eo-reagir]', { hasText: '❤️' }).waitFor();
  // L'enfant écrit ; Mamie réagit d'un rire depuis sa bulle : il s'envole dans l'œil.
  await envoyer(L, 'proche', 'Bisou 😘', mamie.id);
  const bulle = pm.locator('#ecritsFil .ecritsBulle:not(.moi)', { hasText: 'Bisou' });
  await bulle.waitFor({ timeout: 20000 });
  await bulle.locator('[data-ecrits-reagir]').click();
  assert.equal(await bulle.locator('.ecritsSignes button').count(), 5);
  await bulle.locator('[data-ecrits-signe="rire"]').click();
  await bulle.locator('.ecritsReagir.pose', { hasText: '😂' }).waitFor();
  await pl.locator('#eye .eoVole', { hasText: '😂' }).waitFor({ timeout: 20000 });
  assert.match(await pl.locator('#eye .eoVole span').textContent(), /Mamie a réagi/);
  await photo(pl, '10-signe-recu');
  // Toucher le même signe le retire.
  await bulle.locator('[data-ecrits-reagir]').click();
  await bulle.locator('[data-ecrits-signe="rire"]').click();
  await bulle.locator('.ecritsReagir:not(.pose)', { hasText: '♡' }).waitFor();
  for (let i = 0; i < 20 && (await lire(L, 'proche', mamie.id)).messages[0].reaction; i++) await pause(250);
  assert.equal((await lire(L, 'proche', mamie.id)).messages[0].reaction, null);
  await fermer(pl, pm);
});

test('un écrit arrive, l’œil est libre : la mascotte l’annonce ; un toucher ouvre la conversation et lit. Œil occupé : rien ne bouge', async () => {
  // L'horloge occupe l'œil : l'écrit ne s'y affiche pas.
  const occupe = await oeil('clock');
  await pause(800);
  await envoyer(M, 'peluche', 'Coucou');
  await occupe.waitForFunction(() => document.body.classList.contains('aEcrits'), null, { timeout: 20000 });
  await pause(500);
  assert.equal(await occupe.locator('#screen [data-eo-annonce]').count(), 0);
  await fermer(occupe);
  // Le menu : l'œil est libre.
  const pl = await oeil('menu');
  await pause(800);
  await envoyer(P, 'peluche', 'Bonne nuit Lina');
  const annonce = pl.locator('#screen [data-eo-annonce]');
  await annonce.waitFor({ timeout: 20000 });
  assert.match(await annonce.textContent(), /Papi t’a écrit !/);
  assert.equal((await dits(pl)).includes('Papi t’a écrit !'), true);
  await photo(pl, '11-annonce');
  await annonce.click();
  await pl.waitForFunction(() => window.__dits.includes('Bonne nuit Lina'));
  await centre(pl).locator('p', { hasText: 'Bonne nuit Lina' }).waitFor();
  assert.equal(await pl.locator('#screen .eo > small').textContent(), 'Papi');
  assert.equal(await jusqua(async () => (await lire(P, 'peluche')).messages[0].lu), true);
  // La conversation est ouverte : l'écrit suivant s'affiche et se lit tout seul.
  await envoyer(P, 'peluche', 'Fais de beaux rêves.');
  await pl.waitForFunction(() => window.__dits.includes('Fais de beaux rêves.'), null, { timeout: 20000 });
  await fermer(pl);
});

test('en anglais et en espagnol : l’œil parle la langue de l’application, pas ce que les gens écrivent', async () => {
  await envoyer(M, 'peluche', 'Coucou ma puce.');
  const en = await oeil('ecrits', { langue: 'en-US' });
  assert.equal(await en.locator('#screen .eo .ecritsTete small').textContent(), 'Messages');
  await pers(en, 'Mamie').click();
  await en.waitForFunction(() => window.__dits.length >= 2);
  assert.deepEqual(await dits(en), ['Mamie says:', 'Coucou ma puce.']);
  assert.equal(await en.locator('#screen [data-eo-parler]').getAttribute('aria-label'), 'Speak');
  await fermer(en);
  const es = await oeil('ecrits', { langue: 'es-ES' });
  assert.equal(await es.locator('#screen .eo .ecritsTete small').textContent(), 'Mensajes');
  await pers(es, 'Mamie').click();
  await centre(es).locator('p', { hasText: 'Coucou ma puce.' }).waitFor();
  await es.click('#screen [data-eo-autos]');
  assert.equal(await es.locator('#screen .eo > small').textContent(), 'Pegatinas');
  await fermer(es);
});

test('l’organisateur voit, dans la conversation de l’enfant, les autocollants et les signes', async () => {
  await envoyer(M, 'peluche', 'dodo', null, 'autocollant');
  const recu = (await lire(L, 'proche', mamie.id)).messages[0];
  assert.ok((await filRpc(vide, 'ecrit_reagir', L, { p_id: recu.id, p_signe: 'bisou' })).status < 300);
  const po = await ouvrirPage(banc.navigateur, '/?app=1&go=call');
  await simulerCode(po, session);
  await po.fill('#callCompte input[name="email"]', EMAILS[0]);
  await po.click('#callCompte [data-compte="envoyer"]');
  await po.fill('#callCompte input[name="code"]', '123456');
  await po.click('#callCompte [data-compte="valider"]');
  await po.locator('#contactForm').waitFor();
  await po.click('#panel [data-go="ecrits"]');
  await po.locator('#panel .ecritsListe').first().waitFor();
  await po.locator('#panel .ecritsListe').nth(1).locator('.ecritsLigne', { hasText: 'Mamie' }).click();
  await po.locator('#ecritsFil img.ecritsAuto[src$="m/dream.webp"]').waitFor();
  assert.equal(await po.locator('#ecritsFil .ecritsSigne').textContent(), '😘');
  assert.equal(await po.locator('#ecritsFil [data-ecrits-reagir]').count(), 0, 'il relit, il ne réagit pas à leur place');
  await fermer(po);
});

// ---------- Version 2, étapes 2 et 3 ----------

test('une photo arrive : l’œil la montre et l’annonce ; un toucher l’agrandit', async () => {
  assert.ok((await envoyerPhoto(vide, M, 'peluche')).status < 300);
  const pl = await oeil();
  await pers(pl, 'Mamie').click();
  await pl.waitForFunction(() => window.__dits.includes('Mamie t’envoie une photo !'));
  await pl.locator('#screen img.eoPhoto').waitFor({ timeout: 20000 });
  await photo(pl, '12-photo-recue');
  await pl.click('#screen [data-eo-pleine]');
  await pl.locator('#screen img.eoPleineImg').waitFor();
  await pl.click('#screen [data-eo-retour]');
  await pl.locator('#screen [data-eo-parler]').waitFor();
  await fermer(pl);
});

test('l’enfant se prend en photo dans l’œil et l’envoie : « Souris ! », « On l’envoie ? », « Envoyé à Mamie ! »', async () => {
  const pl = await oeil();
  await pers(pl, 'Mamie').click();
  await pl.click('#screen [data-eo-autos]');
  await pl.click('#screen [data-eo-camera]');
  await pl.locator('#screen .eoSur', { hasText: 'Souris !' }).waitFor();
  await pl.waitForFunction(() => document.querySelector('#screen .eoVideo')?.videoWidth > 0, null, { timeout: 20000 });
  await photo(pl, '13-camera');
  await pl.click('#screen [data-eo-clic]');
  await pl.locator('#screen .eoSur', { hasText: 'On l’envoie ?' }).waitFor();
  assert.equal(await pl.evaluate(() => navigator.mediaDevices.enumerateDevices().then(() => document.querySelector('#screen .eoVideo'))), null, 'la caméra est rendue');
  assert.equal((await lire(M, 'peluche')).messages.length, 0, 'rien n’est parti avant le ✓');
  await pl.click('#screen [data-eo-photo-oui]');
  await pl.locator('#screen .eoEnvoye', { hasText: 'Envoyé à Mamie !' }).waitFor({ timeout: 20000 });
  const recue = (await lire(M, 'peluche')).messages[0];
  assert.deepEqual([recue.sorte, recue.a_moi], ['photo', false]);
  // De retour sur Mamie : sa propre photo, signée « Toi : ».
  await centre(pl).locator('i', { hasText: 'Toi :' }).waitFor();
  await centre(pl).locator('img.eoPhoto').waitFor({ timeout: 20000 });
  await fermer(pl);
});

test('« Mamie écrit… » dans l’œil pendant qu’elle tape ; et Mamie voit que l’enfant est en train de lui parler', async () => {
  const pl = await oeil();
  const pm = await pageMembre(mamie.jeton);
  await ouvrir(pm, 'Lina');
  await pers(pl, 'Mamie').click();
  await centre(pl).locator('p', { hasText: 'Dis bonjour à Mamie !' }).waitFor();
  await pm.locator('.ecritsForm input[name="texte"]').pressSequentially('Coucou ma', { delay: 30 });
  await pl.locator('#screen .eoNote', { hasText: 'Mamie écrit…' }).waitFor({ timeout: 8000 });
  await pl.evaluate(() => { window.__aDire = 'coucou mamie'; });
  await pl.click('#screen [data-eo-parler]');
  await pm.locator('#ecritsSaisie').waitFor({ timeout: 8000 });
  assert.match(await pm.locator('#ecritsSaisie').textContent(), /Lina\s+est en train d’écrire…/);
  await fermer(pl, pm);
});

test('heures calmes, conversation restée ouverte : l’écrit qui arrive ne se lit pas tout seul ; il se lit quand l’enfant touche', async () => {
  await envoyer(M, 'peluche', 'Bonne nuit.');
  const pl = await oeil();
  await pers(pl, 'Mamie').click();
  await pl.waitForFunction(() => window.__dits.includes('Bonne nuit.'));
  assert.ok((await rpc(vide, 'cercle_calme', { p_debut: '00:00', p_fin: '23:59', p_fuseau: 'Europe/Paris' }, moi)).status < 300);
  await pl.waitForFunction(() => ECRITS.oeil.liste?.calme === true, null, { timeout: 25000 });
  await pl.evaluate(() => { window.__dits = []; });
  await envoyer(M, 'peluche', 'Tu dors ?');
  await pause(6000);
  assert.deepEqual(await dits(pl), [], 'rien n’est dit pendant les heures calmes');
  await pl.click('#screen [data-eo-retour]');
  await pers(pl, 'Mamie').locator('em').waitFor({ timeout: 20000 });
  await pers(pl, 'Mamie').click();
  await pl.waitForFunction(() => window.__dits.includes('Tu dors ?'));
  await rpc(vide, 'cercle_calme', {}, moi);
  await fermer(pl);
});

// La famille d'essai doit être au Club : cet essai appelle le vrai traducteur.
test('chacun dans sa langue (Club) : un écrit en allemand est lu en français par la peluche', { skip: !env.ESSAI_CLUB_DEJA }, async () => {
  await envoyer(M, 'peluche', 'Ich denke ganz fest an dich. Schlaf gut und bis morgen!');
  const pl = await oeil();
  await pers(pl, 'Mamie').click();
  await pl.waitForFunction(() => window.__dits.length >= 2, null, { timeout: 30000 });
  const dit = (await dits(pl)).join(' ');
  assert.match(dit, /Mamie te dit :/);
  assert.match(dit, /pense|dors|demain/i);
  assert.doesNotMatch(dit, /Schlaf/);
  await fermer(pl);
});
