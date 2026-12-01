// L'assistant de la peluche : une vraie IA par la fonction « assistant » du serveur ; en panne, les réponses intégrées.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, ouvrirPage, requete } = require('./outils');

let banc, vide;
before(async () => { banc = await demarrer(); vide = await pageVide(banc.navigateur); });
after(async () => { await banc.fermer(); });

const dernier = (page) => page.locator('#talk .assistant').last().textContent();

test('une question part vers le serveur avec la conversation, la réponse s’affiche ; la suivante emporte l’échange', async () => {
  const page = await ouvrirPage(banc.navigateur, '/?app=1');
  const recues = [];
  await page.route('**/functions/v1/assistant', (route) => {
    recues.push(route.request().postDataJSON());
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ reply: recues.length === 1 ? 'Le ciel est bleu à cause de la lumière du soleil.' : 'Parce que l’air disperse surtout le bleu.' }) });
  });
  await page.evaluate(() => go('chat'));
  assert.equal(await page.getByText('Mode démonstration').count(), 0);
  await page.fill('#chatForm input[name="text"]', 'Pourquoi le ciel est bleu ?');
  await page.click('#chatForm button');
  await page.locator('#talk .assistant').first().waitFor();
  assert.equal(await dernier(page), 'Le ciel est bleu à cause de la lumière du soleil.');
  assert.deepEqual(recues[0].messages, [{ role: 'user', content: 'Pourquoi le ciel est bleu ?' }]);
  assert.match(recues[0].maintenant, /\d{4}/);
  await page.fill('#chatForm input[name="text"]', 'Et pourquoi ?');
  await page.click('#chatForm button');
  await page.waitForFunction(() => document.querySelectorAll('#talk .assistant').length === 2);
  assert.deepEqual(recues[1].messages.map((m) => m.role), ['user', 'assistant', 'user']);
  await page.context().close();
});

test('serveur en panne : deux essais, puis une réponse intégrée plutôt qu’un silence', async () => {
  const page = await ouvrirPage(banc.navigateur, '/?app=1');
  let essais = 0;
  await page.route('**/functions/v1/assistant', (route) => { essais++; return route.fulfill({ status: 503, contentType: 'application/json', body: '{"erreur":"indisponible"}' }); });
  await page.evaluate(() => go('chat'));
  await page.fill('#chatForm input[name="text"]', 'Raconte-moi une blague');
  await page.click('#chatForm button');
  await page.locator('#talk .assistant').first().waitFor({ timeout: 15000 });
  assert.equal(essais, 2);
  assert.ok((await dernier(page)).length > 10);
  await page.context().close();
});

test('le vrai serveur : une question reçoit une vraie réponse ; une demande vide est refusée', async () => {
  assert.equal((await requete(vide, '/functions/v1/assistant', { corps: { messages: [] } })).status, 400);
  let r = null;
  for (let i = 0; i < 3 && r?.status !== 200; i++) r = await requete(vide, '/functions/v1/assistant', { corps: { messages: [{ role: 'user', content: 'Quelle est la capitale de l’Italie ? Réponds en une phrase.' }], maintenant: 'mardi 1 décembre 2026, 10 h 30' } });
  assert.equal(r.status, 200);
  assert.match(r.data.reply, /Rome/i);
});
