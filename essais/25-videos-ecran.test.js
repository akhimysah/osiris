const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { demarrer, pageVide, ouvrirPage, rpc, vider, pause, simulerCode, sessionParent, EMAILS, LOCAL, env, fonctionVideos, envoyerVideo } = require('./outils');

// Beya Vidéos à l'écran : l'œil de la peluche (écran rond), le téléphone de l'organisateur, un visiteur.
// ESSAI_PHOTOS=<dossier> garde une image de chaque écran de l'œil. Les essais d'ajout demandent ESSAI_CLUB_DEJA=1.
let banc, vide, session, moi, peluche, L;
const id = () => crypto.randomUUID();
before(async () => {
  banc = await demarrer();
  vide = await pageVide(banc.navigateur);
  session = await sessionParent(vide, 1);
  moi = session.access_token;
});
beforeEach(async () => {
  await vider(vide, moi);
  await rpc(vide, 'ma_famille', { p_prenom_parent: 'Sam', p_prenom_enfant: 'Lina' }, moi);
  peluche = (await rpc(vide, 'designer_peluche', { p_id: id(), p_nom: 'BeyaBear’s' }, moi)).data;
  L = { peluche: peluche.id, secret: peluche.secret };
});
after(async () => {
  await vider(vide, moi);
  await banc.fermer();
});
const fermer = (...pages) => Promise.all(pages.map((p) => p.context().close()));
const photo = async (page, nom) => { const dossier = process.env.ESSAI_PHOTOS || env.ESSAI_PHOTOS; if (dossier) await page.locator('#eye').screenshot({ path: path.join(dossier, nom + '.png') }); };
const liste = async (acces) => (await fonctionVideos(vide, acces, { action: 'liste' })).data;
async function oeil({ langue, avant } = {}) {
  const page = await ouvrirPage(banc.navigateur, '/vide-inconnu', langue);
  await page.evaluate((v) => localStorage.setItem('boozzo.peluche', JSON.stringify(v)), peluche);
  if (avant) await page.evaluate(avant);
  await page.goto(LOCAL + '/?app=1&oeil=1&go=videos' + (langue ? '&lang=' + langue.slice(0, 2) : ''));
  await page.locator('#screen .bvRayon').first().waitFor({ timeout: 25000 });
  await page.waitForFunction(() => COMPTE.client.getChannels().some((c) => c.state === 'joined'));
  return page;
}
async function organisateur() {
  const page = await ouvrirPage(banc.navigateur, '/?app=1&go=call');
  await simulerCode(page, session);
  await page.fill('#callCompte input[name="email"]', EMAILS[0]);
  await page.click('#callCompte [data-compte="envoyer"]');
  await page.fill('#callCompte input[name="code"]', '123456');
  await page.click('#callCompte [data-compte="valider"]');
  await page.locator('#contactForm').waitFor();
  await page.evaluate(() => go('videos'));
  await page.locator('#panel .bvFavs').first().waitFor({ timeout: 25000 });
  return page;
}
const enLecture = (page) => page.waitForFunction(() => { const v = document.querySelector('#screen .bvVideo'); return v && !v.paused && v.currentTime > 0.2; }, null, { timeout: 25000 });
const source = (page) => page.evaluate(() => document.querySelector('#screen .bvVideo')?.getAttribute('src') || '');

test('dans l’œil : « Courtes » joue tout de suite, on passe à la suivante d’un bouton ou d’un glissement, le cœur crée « Préférées »', async () => {
  const pl = await oeil();
  assert.deepEqual(await pl.locator('#screen .bvRayon span').allTextContents(), ['Courtes'], 'ni longues ni préférées pour l’instant');
  assert.equal(await pl.locator('#panel').isVisible(), false);
  await photo(pl, 'v1-accueil');
  await pl.click('#screen [data-bv-rayon="courtes"]');
  await enLecture(pl);
  const premiere = await source(pl);
  assert.match(premiere, /^clips\/[a-z]+\.mp4$/);
  assert.equal(await pl.locator('#screen .bvVideo').evaluate((v) => v.loop), true);
  assert.equal(await pl.locator('#screen .bvVideo').evaluate((v) => getComputedStyle(v).touchAction), 'none', 'le glissement du doigt n’est pas pris pour un défilement de page');
  await photo(pl, 'v2-courte');
  await pl.click('#screen [data-bv-suivante]');
  await enLecture(pl);
  const deuxieme = await source(pl);
  assert.notEqual(deuxieme, premiere);
  // Un glissement vers le bas revient à la précédente ; vers le haut, à la suivante.
  const boite = await pl.locator('#screen .bvVideo').boundingBox(), x = boite.x + boite.width / 2, y = boite.y + boite.height * 0.4;
  await pl.mouse.move(x, y); await pl.mouse.down(); await pl.mouse.move(x, y + 90, { steps: 4 }); await pl.mouse.up();
  await pl.waitForFunction((s) => document.querySelector('#screen .bvVideo')?.getAttribute('src') === s, premiere);
  await pl.click('#screen [data-bv-coeur]');
  await pl.locator('#screen [data-bv-coeur].aime').waitFor();
  await pl.click('#screen [data-bv-retour]');
  await pl.locator('#screen [data-bv-rayon="preferees"]').waitFor();
  // Le cœur part vers le serveur pendant que l'enfant continue : on lui laisse le temps d'arriver.
  let coeurs = 0;
  for (const fin = Date.now() + 8000; Date.now() < fin && coeurs !== 1; await pause(300)) coeurs = (await liste(L)).videos.filter((v) => v.coeur).length;
  assert.equal(coeurs, 1);
  await pl.click('#screen [data-bv-rayon="preferees"]');
  assert.equal(await pl.locator('#screen .bvGrille button').count(), 1);
  await photo(pl, 'v3-preferees');
  await fermer(pl);
});

test('l’organisateur ajoute une vidéo de famille : elle arrive dans l’œil sans recharger, en « Longues » ; il la retire', { skip: !env.ESSAI_CLUB_DEJA }, async () => {
  const pl = await oeil();
  const po = await organisateur();
  assert.match(await po.locator('#panel').textContent(), /Aucune vidéo de famille pour l’instant\./);
  await po.setInputFiles('.bvAjout:not([data-bv-catalogue="1"]) input[name="fichier"]', path.join(__dirname, '..', 'beyabears', 'clips', 'ballon.mp4'));
  await po.fill('.bvAjout:not([data-bv-catalogue="1"]) input[name="titre"]', 'Lina à la plage');
  await po.click('.bvAjout:not([data-bv-catalogue="1"]) button');
  await po.locator('#bvEtat', { hasText: 'Vidéo ajoutée.' }).waitFor({ timeout: 40000 });
  const ligne = po.locator('#panel .bvFavs').first().locator('li', { hasText: 'Lina à la plage' });
  await ligne.waitFor();
  const fiche = (await liste(L)).videos.find((v) => v.titre === 'Lina à la plage');
  assert.deepEqual([fiche.sorte, fiche.duree_s, fiche.famille, /token=/.test(fiche.image || '')], ['courte', 15, true, true], 'durée et vignette lues sur l’appareil');
  // Une longue (durée annoncée de deux minutes) : la peluche la reçoit en direct et la trouve dans « Longues ».
  assert.ok((await envoyerVideo(vide, moi, { titre: 'Le spectacle de l’école', duree: 120 })).status < 300);
  await pl.locator('#screen [data-bv-rayon="longues"]').waitFor({ timeout: 25000 });
  await pl.click('#screen [data-bv-rayon="longues"]');
  const vignette = pl.locator('#screen .bvGrille button', { hasText: 'Le spectacle' });
  await vignette.waitFor();
  assert.match(await vignette.locator('img').getAttribute('src'), /token=/);
  await photo(pl, 'v4-longues');
  await vignette.click();
  await enLecture(pl);
  assert.match(await source(pl), /\/storage\/v1\/object\/sign\/videos\//);
  assert.equal(await pl.locator('#screen .bvVideo').evaluate((v) => v.loop), false);
  await photo(pl, 'v5-longue');
  await pl.click('#screen [data-bv-retour]');
  await pl.locator('#screen .bvGrille').waitFor();
  // Retirer demande confirmation ; la vidéo disparaît aussi de l'œil.
  await ligne.locator('[data-bv-retirer]').click();
  await po.click('[data-bv-retirer-oui]');
  await po.waitForFunction(() => !document.querySelector('#panel')?.textContent.includes('Lina à la plage'));
  assert.equal((await liste(L)).videos.some((v) => v.titre === 'Lina à la plage'), false);
  await fermer(pl, po);
});

test('l’organisateur masque une vidéo du catalogue et règle le temps par jour : l’œil suit, puis s’arrête à la limite', async () => {
  const pl = await oeil();
  const po = await organisateur();
  const catalogue = po.locator('#panel .bvFavs').last();
  const avant = await catalogue.locator('li').count();
  assert.equal(avant >= 7, true);
  const clip = catalogue.locator('li', { hasText: 'Le tour du monde' });
  await clip.locator('[data-bv-masquer]').click();
  await clip.locator('[data-bv-masquer]', { hasText: 'Montrer' }).waitFor();
  assert.match(await clip.textContent(), /masquée/);
  assert.equal((await liste(L)).videos.some((v) => v.titre === 'Le tour du monde'), false);
  await po.selectOption('#bvMinutes', '15');
  await pl.waitForFunction(() => VIDEOS.fiche?.minutes === 15 && !VIDEOS.fiche.videos.some((v) => v.titre === 'Le tour du monde'), null, { timeout: 25000 });
  // La peluche a déjà regardé quinze minutes aujourd'hui : plus de vidéo, et un mot doux.
  await pl.evaluate(() => localStorage.setItem('boozzo.videos.vu', JSON.stringify({ jour: new Date().toLocaleDateString('fr-CA'), s: 15 * 60 })));
  await pl.click('#screen [data-bv-rayon="courtes"]');
  await pl.locator('#screen .bvFini', { hasText: 'C’est fini pour aujourd’hui. À demain !' }).waitFor();
  assert.equal(await pl.locator('#screen video').count(), 0);
  await photo(pl, 'v6-fini');
  // Le téléphone de l'organisateur, lui, n'a pas de limite.
  await po.evaluate(() => localStorage.setItem('boozzo.videos.vu', JSON.stringify({ jour: new Date().toLocaleDateString('fr-CA'), s: 15 * 60 })));
  await po.locator('#panel .bvFavs').last().locator('[data-bv-jouer]').first().click();
  await enLecture(po);
  await fermer(pl, po);
});

test('le temps se compte pendant la lecture : la vidéo s’arrête quand la limite du jour est atteinte', async () => {
  await rpc(vide, 'videos_regler', { p_minutes: 5 }, moi);
  const pl = await oeil({ avant: () => localStorage.setItem('boozzo.videos.vu', JSON.stringify({ jour: new Date().toLocaleDateString('fr-CA'), s: 5 * 60 - 2 })) });
  await pl.click('#screen [data-bv-rayon="courtes"]');
  await pl.locator('#screen .bvFini').waitFor({ timeout: 25000 });
  assert.equal(await pl.locator('#screen video').count(), 0);
  await fermer(pl);
});

test('sans compte : la tuile « Vidéos » est là, à côté de YouTube ; TikTok a disparu, et le catalogue se regarde ; en anglais, l’œil est traduit', async () => {
  const page = await ouvrirPage(banc.navigateur, '/?app=1&go=menu');
  await page.locator('#screen .app').first().waitFor();
  const tuiles = [];
  for (let i = 0; i < 6; i++) { tuiles.push(...await page.locator('#screen .app').allTextContents()); await page.evaluate(() => openMenu({ page: state.menuPage + 1 })); }
  assert.equal(tuiles.includes('Vidéos'), true);
  assert.equal(tuiles.some((x) => /tiktok/i.test(x)), false);
  assert.equal(tuiles.includes('YouTube'), true, 'YouTube est revenu le 1er décembre 2026, à la demande du fondateur');
  await page.evaluate(() => go('videos'));
  await page.locator('#panel .bvFavs li').first().waitFor({ timeout: 25000 });
  assert.equal(await page.locator('#panel .bvFavs li').count() >= 7, true);
  assert.equal(await page.locator('#panel .bvAjout, #panel [data-bv-masquer], #panel #bvMinutes').count(), 0, 'un visiteur regarde, il ne règle rien');
  assert.match(await page.locator('#panel').textContent(), /Connectez-vous pour ajouter les vidéos de votre famille\./);
  assert.equal(await page.locator('#panel a[href*="youtube"], #panel a[href*="tiktok"], #panel iframe, #screen iframe').count(), 0);
  await page.locator('#panel [data-bv-jouer]').first().click();
  await enLecture(page);
  // À la voix : « mets une vidéo » ouvre Vidéos et en lance une.
  await page.evaluate(() => { go('home'); heard('mets une vidéo'); });
  await enLecture(page);
  await fermer(page);
  const en = await oeil({ langue: 'en-US' });
  assert.equal(await en.locator('#screen .eo > small').textContent(), 'Videos');
  assert.deepEqual(await en.locator('#screen .bvRayon span').allTextContents(), ['Short']);
  await fermer(en);
});

test('le fondateur voit l’écran « Catalogue » ; un organisateur ordinaire ne le voit pas', async () => {
  const po = await organisateur();
  assert.equal(await po.locator('.bvAjout[data-bv-catalogue="1"]').count(), env.ESSAI_FONDATEUR ? 1 : 0);
  if (env.ESSAI_FONDATEUR) assert.deepEqual(await po.locator('.bvAjout[data-bv-catalogue="1"] select option').allTextContents(), ['Comptines', 'Histoires', 'Découvertes']);
  await fermer(po);
});

test('une adresse de vidéo expirée est redemandée toute seule ; un changement de compte efface la fiche de l’ancien', async () => {
  const pl = await oeil();
  // Comme après trois heures d'écran ouvert : les adresses gardées ne valent plus rien.
  await pl.evaluate(() => VIDEOS.fiche.videos.forEach((v) => { v.url = v.url + '-perimee'; }));
  await pl.click('#screen [data-bv-rayon="courtes"]');
  await enLecture(pl);
  assert.match(await source(pl), /^clips\/[a-z]+\.mp4$/);
  // La peluche est retirée de cet appareil : la fiche du cercle ne reste pas en mémoire, le catalogue seul revient.
  await pl.evaluate(() => VIDEOS.fiche.videos.push({ id: 'x', titre: 'Vidéo du cercle', sorte: 'longue', duree_s: 90, url: 'clips/ciel.mp4', image: null, famille: true }));
  await pl.evaluate(() => { localStorage.removeItem('boozzo.peluche'); return loadFamily(); });
  await pl.waitForFunction(() => VIDEOS.fiche?.role === 'visiteur', null, { timeout: 25000 });
  assert.equal(await pl.evaluate(() => VIDEOS.fiche.videos.some((v) => v.famille)), false);
  await fermer(pl);
});
