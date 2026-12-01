// Le menu de l'œil, rangé par familles (1er décembre 2026), et les abonnements de la maison : Netflix, Disney+.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, ouvrirPage, pause } = require('./outils');

let banc;
before(async () => { banc = await demarrer(); });
after(async () => { await banc.fermer(); });

async function pages(p) {
  await p.evaluate(() => go('menu'));
  const liste = [];
  for (let i = 0; i < 6; i++) {
    // Le nom de la tuile, sans la lettre dessinée dans son icône.
    liste.push(await p.locator('#screen .app').evaluateAll((tuiles) => tuiles.map((t) => t.lastChild.textContent)));
    await p.evaluate(() => openMenu({ page: state.menuPage + 1 }));
  }
  return liste;
}

test('le menu est rangé par familles, six tuiles par page, et chaque application n’y est qu’une fois', async () => {
  const p = await ouvrirPage(banc.navigateur, '/?app=1');
  const liste = await pages(p);
  assert.deepEqual(liste[0], ['Appels', 'Messages', 'WhatsApp', 'Famille', 'Fil', 'Assistant'], 'page 1 : parler');
  assert.deepEqual(liste[1], ['YouTube', 'Vidéos', 'Netflix', 'Disney+', 'Musique', 'Histoires'], 'page 2 : regarder et écouter');
  assert.deepEqual(liste[2], ['Jeux', 'Émotions', 'Éducation', 'Photo', 'Visages', 'Souvenirs'], 'page 3 : jouer, apprendre, créer');
  assert.deepEqual(liste[3], ['Heure', 'Météo', 'Torche', 'Nuit', 'Localisation', 'Téléphone'], 'page 4 : au quotidien');
  const toutes = await p.evaluate(() => APPS.map((a) => a[0]));
  assert.equal(new Set(toutes).size, toutes.length, 'aucune application en double');
  assert.equal(toutes.includes(undefined), false);
  // Chaque tuile ouvre bien un écran, sans erreur.
  const erreurs = [];
  p.on('pageerror', (e) => erreurs.push(e.message));
  for (const id of toutes) {
    await p.evaluate((x) => { store.set('secure', {}); go(x); }, id);
    assert.equal(await p.evaluate(() => state.screen), id, id);
  }
  assert.deepEqual(erreurs, []);
  await p.context().close();
});

test('Netflix et Disney+ : un gros bouton dans l’œil ouvre le service avec l’abonnement de la maison', async () => {
  const p = await ouvrirPage(banc.navigateur, '/?app=1');
  await p.evaluate(() => { window.ouverts = []; window.open = (a) => { window.ouverts.push(a); return {}; }; });
  await p.evaluate(() => go('netflix'));
  await p.getByRole('heading', { name: 'Netflix' }).waitFor();
  await p.locator('#screen [data-ailleurs]').click();
  await p.evaluate(() => go('disney'));
  await p.locator('#panel [data-ailleurs]').click();
  assert.deepEqual(await p.evaluate(() => window.ouverts), ['https://www.netflix.com/browse', 'https://www.disneyplus.com/home']);
  // À la voix.
  assert.equal(await p.evaluate(() => (go('menu'), command('beya mets netflix'), state.screen)), 'netflix');
  assert.equal(await p.evaluate(() => (go('menu'), command('beya ouvre disney'), state.screen)), 'disney');
  // Un parent a verrouillé Netflix dans Sécurité : sans son code, la tuile ne s'ouvre pas.
  await p.evaluate(() => { store.set('secure', { ...sec(), pin: '1234', blocked: ['netflix'] }); secOpenUntil = 0; go('menu'); go('netflix'); });
  assert.equal(await p.evaluate(() => state.screen), 'secure');
  await p.evaluate(() => { go('menu'); go('disney'); });
  assert.equal(await p.evaluate(() => state.screen), 'disney', 'Disney+, lui, n’est pas verrouillé');
  await p.context().close();
});

test('la peluche se voit en entier : trois photos (la bleue, la verte, le facteur), l’œil calé sur leur écran rond ; le choix est gardé', async () => {
  const p = await ouvrirPage(banc.navigateur, '/?app=1');
  await p.evaluate(() => setView(false));
  const photo = p.locator('#stage img.plush');
  assert.match(await photo.getAttribute('src'), /^peluche-bleue\.webp/);
  assert.equal(await p.evaluate(() => document.querySelector('#stage img.plush').naturalWidth), 900, 'la photo se charge');
  // L'œil tient dans la photo, et ses proportions suivent l'écran rond mesuré sur l'image.
  const mesure = () => p.evaluate(() => { const b = document.querySelector('.plushBox').getBoundingClientRect(), o = document.querySelector('#eye').getBoundingClientRect(); return [(o.x - b.x) / b.width, (o.y - b.y) / b.height, o.width / b.width, o.width / o.height].map((v) => Math.round(v * 1000) / 1000); });
  const proche = (vu, attendu) => vu.forEach((v, i) => assert.ok(Math.abs(v - attendu[i]) <= 0.004, `mesure ${i} : ${v} au lieu de ${attendu[i]}`));
  proche(await mesure(), [0.317, 0.243, 0.383, 1]);
  await p.click('#plushSwap');
  assert.match(await photo.getAttribute('src'), /^peluche-verte\.webp/);
  proche(await mesure(), [0.366, 0.237, 0.325, 1]);
  // La troisième : le facteur. Puis on revient à la bleue.
  await p.click('#plushSwap');
  assert.match(await photo.getAttribute('src'), /^peluche-facteur\.webp/);
  await p.waitForFunction(() => document.querySelector('#stage img.plush').naturalWidth === 900 && document.querySelector('#stage img.plush').complete);
  proche(await mesure(), [0.327, 0.255, 0.38, 1]);
  assert.equal(await p.locator('#plushSwap i').count(), 3);
  await p.reload();
  assert.equal(await p.evaluate(() => document.querySelector('#stage').dataset.look), 'facteur');
  await p.evaluate(() => setView(false));
  await p.click('#plushSwap');
  assert.equal(await p.evaluate(() => document.querySelector('#stage').dataset.look), 'bleue');
  // L'œil agrandi ne montre plus la photo ni le bouton.
  await p.evaluate(() => setView(true));
  assert.equal(await p.locator('#plushSwap').isVisible(), false);
  await p.context().close();
});

test('chaque tuile porte sa propre mascotte : la planche d’images n’est pas décalée, et les icônes ajoutées se chargent', async () => {
  const p = await ouvrirPage(banc.navigateur, '/?app=1');
  // La planche mascottes.jpg range ses images cinq par rangée, dans l'ordre de la liste : cet ordre ne doit pas bouger.
  assert.deepEqual(await p.evaluate(() => MASCOTS), ['call', 'chat', 'clock', 'core', 'dream', 'emo', 'esim', 'face', 'games', 'holo', 'iris', 'link', 'locate', 'memory', 'mic', 'music', 'phone', 'photo', 'story', 'videos', 'torch', 'weather', 'messages', 'youtube']);
  const place = (id) => p.evaluate((x) => /background-position:([^"]+)"/.exec(ICON[x])?.[1], id);
  assert.equal(await place('torch'), '0% 100%');
  assert.equal(await place('weather'), '25% 100%');
  assert.equal(await place('youtube'), '75% 100%');
  // Les icônes à part : WhatsApp, Netflix, Disney+, Famille, et Messages (la mascotte à l'enveloppe). Chacune se charge.
  for (const [id, fichier] of [['whatsapp', 'whatsapp'], ['netflix', 'netflix'], ['disney', 'disney'], ['groupe', 'groupe'], ['ecrits', 'messages']]) {
    const adresse = await p.evaluate((x) => /src="([^"]+)"/.exec(ICON[x])?.[1], id);
    assert.match(adresse || '', new RegExp(`^m/${fichier}\\.webp`), id);
    assert.equal(await p.evaluate(async (a) => { const i = new Image(); i.src = a; await i.decode(); return i.naturalWidth > 100; }, adresse), true, id);
  }
  await p.context().close();
});

test('les mascottes vivent : elles bougent dans le menu, l’une saute de temps en temps, et une tuile se touche toujours', async () => {
  const p = await ouvrirPage(banc.navigateur, '/?app=1');
  await p.evaluate(() => { setView(true); go('menu'); });
  const pose = () => p.evaluate(() => getComputedStyle(document.querySelector('.menu .app i')).transform);
  await pause(900);
  const avant = await pose();
  await pause(700);
  assert.notEqual(await pose(), avant, 'la mascotte respire');
  await p.waitForFunction(() => document.querySelector('.menu .app i.saute'), null, { timeout: 9000 });
  // Toucher une mascotte en plein mouvement ouvre bien son application. (En vue peluche, le premier toucher ne
  // fait qu'agrandir l'œil : c'est le second qui ouvre.)
  const tuile = p.locator('#screen .app', { hasText: 'Assistant' });
  await tuile.click();
  if (await p.evaluate(() => state.screen) === 'menu') await tuile.click();
  assert.equal(await p.evaluate(() => state.screen), 'chat');
  await p.context().close();
  // Mouvement réduit demandé sur l'appareil : plus aucune animation.
  const calme = await (await banc.navigateur.newContext({ reducedMotion: 'reduce', viewport: { width: 390, height: 800 } })).newPage();
  await calme.goto(require('./outils').LOCAL + '/?app=1');
  await calme.evaluate(() => { setView(true); go('menu'); });
  assert.equal(await calme.evaluate(() => getComputedStyle(document.querySelector('.menu .app i')).animationName), 'none');
  await calme.context().close();
});
