// YouTube dans l'œil (remis le 1er décembre 2026) : la tuile, les vignettes, la lecture, la recherche, les favoris.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, ouvrirPage, requete, pause } = require('./outils');

let banc, vide;
before(async () => { banc = await demarrer(); vide = await pageVide(banc.navigateur); });
after(async () => { await banc.fermer(); });

// Le serveur de recherche est simulé : il rend deux vidéos, ou l'erreur demandée.
async function simuler(page, reponse = { videos: [{ id: 'dQw4w9WgXcQ', title: 'Comptine du matin' }, { id: 'M7lc1UVf-VE', title: 'Les animaux de la ferme' }] }, statut = 200) {
  const vu = { demandes: [] };
  await page.route('**/functions/v1/youtube', (route) => {
    vu.demandes.push(route.request().postDataJSON());
    return route.fulfill({ status: statut, contentType: 'application/json', body: JSON.stringify(reponse) });
  });
  // Les vidéos elles-mêmes ne sont pas chargées pendant l'essai.
  await page.route('**youtube-nocookie.com/**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>vidéo</title>' }));
  await page.route('**i.ytimg.com/**', (route) => route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' }));
  return vu;
}
const lecture = (page) => page.locator('#screen iframe').getAttribute('src');

test('la tuile YouTube est dans le menu ; dans l’œil, des vignettes à toucher lancent la vidéo, un bouton y ramène', async () => {
  const page = await ouvrirPage(banc.navigateur, '/?app=1');
  await simuler(page);
  await page.evaluate(() => go('menu'));
  const tuiles = [];
  for (let i = 0; i < 6; i++) { tuiles.push(...await page.locator('#screen .app').allTextContents()); await page.evaluate(() => openMenu({ page: state.menuPage + 1 })); }
  assert.equal(tuiles.includes('YouTube'), true);
  assert.equal(tuiles.includes('Vidéos'), true, 'les vidéos de la famille restent là');
  await page.evaluate(() => go('youtube'));
  await page.getByRole('heading', { name: 'YouTube dans l’œil' }).waitFor();
  const vignettes = page.locator('#screen .bvGrille button');
  assert.deepEqual(await vignettes.locator('span').allTextContents(), ['Baby Shark', 'Big Buck Bunny']);
  await vignettes.first().click();
  assert.match(await lecture(page), /^https:\/\/www\.youtube-nocookie\.com\/embed\/XqZsoesa55w\?autoplay=1&playsinline=1/);
  await page.locator('#screen [data-yt-retour]').click();
  assert.equal(await page.locator('#screen iframe').count(), 0);
  assert.equal(await vignettes.count(), 2);
  // Quitter l'application arrête la vidéo.
  await vignettes.first().click();
  await page.evaluate(() => go('menu'));
  assert.equal(await page.locator('#screen iframe').count(), 0);
  await page.context().close();
});

test('recherche : les résultats s’affichent dans le panneau et dans l’œil ; on en garde un en favori, il reste après rechargement', async () => {
  const page = await ouvrirPage(banc.navigateur, '/?app=1');
  const vu = await simuler(page);
  await page.evaluate(() => go('youtube'));
  await page.fill('#ytCherche input[name="q"]', 'comptines');
  await page.click('#ytCherche button');
  await page.locator('#ytResultats .favs li').first().waitFor();
  assert.deepEqual(vu.demandes, [{ q: 'comptines', langue: 'fr' }]);
  assert.deepEqual(await page.locator('#screen .bvGrille button span').allTextContents(), ['Comptine du matin', 'Les animaux de la ferme']);
  await page.locator('#ytResultats [data-yt-garder="M7lc1UVf-VE"]').click();
  await page.getByRole('heading', { name: 'Mes favoris' }).waitFor();
  await page.locator('#screen .bvGrille button', { hasText: 'Comptine du matin' }).click();
  assert.match(await lecture(page), /embed\/dQw4w9WgXcQ\?/);
  await page.reload();
  await page.evaluate(() => go('youtube'));
  assert.deepEqual(await page.locator('#screen .bvGrille button span').allTextContents(), ['Les animaux de la ferme', 'Baby Shark', 'Big Buck Bunny']);
  await page.locator('#panel [data-yt-retirer="0"]').click();
  assert.deepEqual(await page.locator('#screen .bvGrille button span').allTextContents(), ['Baby Shark', 'Big Buck Bunny']);
  await page.context().close();
});

test('à la voix : « mets Baby Shark sur YouTube » lance l’exemple ; « mets des comptines sur YouTube » cherche et lance la première', async () => {
  const page = await ouvrirPage(banc.navigateur, '/?app=1');
  const vu = await simuler(page);
  assert.equal(await page.evaluate(() => command('beya mets baby shark sur youtube')), true);
  await page.locator('#screen iframe').waitFor();
  assert.match(await lecture(page), /embed\/XqZsoesa55w\?/);
  await page.evaluate(() => { go('menu'); command('beya mets des comptines sur youtube'); });
  await page.waitForFunction(() => document.querySelector('#screen iframe')?.src.includes('dQw4w9WgXcQ'));
  assert.equal(vu.demandes[0].q, 'comptines');
  // « Mets une vidéo » ouvre toujours les vidéos de la famille, pas YouTube.
  await page.evaluate(() => { go('menu'); command('beya mets une vidéo'); });
  assert.equal(await page.evaluate(() => state.screen), 'videos');
  await page.context().close();
});

test('un lien collé : la vidéo part, nommée elle devient un favori ; un lien d’ailleurs est refusé', async () => {
  const page = await ouvrirPage(banc.navigateur, '/?app=1');
  await simuler(page);
  await page.evaluate(() => go('youtube'));
  await page.locator('#panel details summary').click();
  await page.fill('#ytLien input[name="link"]', 'https://exemple.fr/watch?v=dQw4w9WgXcQ');
  await page.click('#ytLien button');
  await page.getByText('Lien YouTube non reconnu.').waitFor();
  assert.equal(await page.locator('#screen iframe').count(), 0);
  await page.fill('#ytLien input[name="link"]', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s');
  await page.fill('#ytLien input[name="name"]', 'La chanson de Papa');
  await page.click('#ytLien button');
  assert.match(await lecture(page), /embed\/dQw4w9WgXcQ\?/);
  assert.deepEqual(await page.evaluate(() => store.get('videos', [])), [{ id: 'dQw4w9WgXcQ', name: 'La chanson de Papa' }]);
  await page.context().close();
});

test('recherche pas encore branchée, ou quota atteint : un mot clair et un lien vers YouTube, les exemples restent', async () => {
  const page = await ouvrirPage(banc.navigateur, '/?app=1');
  await simuler(page, { erreur: 'cle' }, 503);
  await page.evaluate(() => go('youtube'));
  await page.fill('#ytCherche input[name="q"]', 'dessins animés');
  await page.click('#ytCherche button');
  await page.getByText('La recherche YouTube n’est pas encore branchée.').first().waitFor();
  assert.equal(await page.getByRole('link', { name: 'Ouvrir la recherche sur YouTube' }).getAttribute('href'), 'https://www.youtube.com/results?search_query=dessins%20anim%C3%A9s');
  assert.deepEqual(await page.locator('#screen .bvGrille button span').allTextContents(), ['Baby Shark', 'Big Buck Bunny']);
  await page.context().close();
});

test('le serveur : une recherche trop courte est refusée ; les réserves de la recherche sont fermées au public', async () => {
  assert.equal((await requete(vide, '/functions/v1/youtube', { corps: { q: 'a' } })).status, 400);
  for (const [nom, args] of [['youtube_cache_lire', { p_q: 'x' }], ['youtube_cache_garder', { p_q: 'x', p_videos: [] }], ['youtube_compter', { p_max: 1000000 }]]) {
    assert.ok((await requete(vide, '/rest/v1/rpc/' + nom, { corps: args })).status >= 400, nom);
  }
  await pause(100);
});

test('YouTube Kids : six thèmes à toucher dans l’œil, rien à écrire ; la recherche part en mode enfants ; retour aux thèmes', async () => {
  const page = await ouvrirPage(banc.navigateur, '/?app=1');
  const vu = await simuler(page);
  await page.evaluate(() => go('menu'));
  const tuiles = [];
  for (let i = 0; i < 6; i++) { tuiles.push(...await page.locator('#screen .app').allTextContents()); await page.evaluate(() => openMenu({ page: state.menuPage + 1 })); }
  assert.equal(tuiles.includes('YouTube Kids'), false, 'YouTube Kids n’a plus sa tuile : il est rangé dans YouTube');
  // On y entre depuis YouTube : par l'ourson dans l'œil, ou par le bouton du panneau.
  await page.evaluate(() => go('youtube'));
  await page.getByRole('button', { name: 'YouTube Kids : pour les petits' }).waitFor();
  await page.locator('#screen [data-yt-kids]').click();
  await page.getByRole('heading', { name: 'YouTube Kids' }).waitFor();
  const themes = page.locator('#screen .ytTheme');
  assert.deepEqual(await themes.locator('span').allTextContents(), ['Comptines', 'Dessins animés', 'Histoires', 'Animaux', 'Camions', 'Berceuses']);
  assert.equal(await page.locator('#screen .bvGrille').count(), 0, 'ni favoris ni exemples côté enfants : seulement ce que YouTube classe pour eux');
  await themes.nth(0).click();
  await page.locator('#screen .bvGrille button').first().waitFor();
  assert.deepEqual(vu.demandes, [{ q: 'comptines pour enfants', langue: 'fr', enfants: true }]);
  await page.locator('#screen .bvGrille button').first().click();
  assert.match(await lecture(page), /embed\/dQw4w9WgXcQ\?/);
  await page.locator('#screen [data-yt-retour]').click();
  await page.locator('#screen [data-yt-themes]').click();
  assert.equal(await themes.count(), 6);
  // Et l'on en sort vers YouTube, depuis l'œil.
  await page.locator('#screen [data-yt-grands]').click();
  await page.getByRole('heading', { name: 'YouTube dans l’œil' }).waitFor();
  await page.locator('#panel [data-go="ytkids"]').click();
  await page.getByRole('heading', { name: 'YouTube Kids' }).waitFor();
  // Le YouTube des grands n'envoie pas le mode enfants, et repart sans les résultats de l'autre.
  await page.evaluate(() => go('youtube'));
  assert.deepEqual(await page.locator('#screen .bvGrille button span').allTextContents(), ['Baby Shark', 'Big Buck Bunny']);
  await page.fill('#ytCherche input[name="q"]', 'recette de crêpes');
  await page.click('#ytCherche button');
  await page.locator('#ytResultats .favs li').first().waitFor();
  assert.deepEqual(vu.demandes[1], { q: 'recette de crêpes', langue: 'fr' });
  // À la voix.
  await page.evaluate(() => { go('menu'); command('beya mets youtube kids'); });
  assert.equal(await page.evaluate(() => state.screen), 'ytkids');
  assert.equal(await page.getByRole('link', { name: 'Ouvrir la vraie application YouTube Kids' }).getAttribute('href'), 'https://www.youtubekids.com/');
  await page.context().close();
});

test('le serveur, sans clé YouTube : il le dit, en mode enfants comme en mode normal, sans entamer le quota du jour', async () => {
  for (const corps of [{ q: 'essai sans clé ' + Date.now() }, { q: 'essai sans clé ' + Date.now(), enfants: true }]) {
    const r = await requete(vide, '/functions/v1/youtube', { corps });
    if (r.status === 200) continue; // la clé est posée : rien à vérifier ici
    assert.equal(r.status, 503);
    assert.equal(r.data.erreur, 'cle');
  }
});
