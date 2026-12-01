// WhatsApp depuis l'œil (remis le 1er décembre 2026) : un rond par personne ouvre le vrai WhatsApp sur sa conversation.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, ouvrirPage } = require('./outils');

let banc;
before(async () => { banc = await demarrer(); });
after(async () => { await banc.fermer(); });

// Ce que la page tente d'ouvrir est noté au lieu d'être ouvert.
async function page() {
  const p = await ouvrirPage(banc.navigateur, '/?app=1');
  await p.evaluate(() => { window.ouverts = []; window.open = (adresse) => { window.ouverts.push(adresse); return {}; }; });
  return p;
}
const ouverts = (p) => p.evaluate(() => window.ouverts);

test('la tuile WhatsApp est dans le menu ; on ajoute Mamie, son rond dans l’œil ouvre sa conversation WhatsApp', async () => {
  const p = await page();
  await p.evaluate(() => go('menu'));
  const tuiles = [];
  for (let i = 0; i < 6; i++) { tuiles.push(...await p.locator('#screen .app').allTextContents()); await p.evaluate(() => openMenu({ page: state.menuPage + 1 })); }
  assert.equal(tuiles.includes('WhatsApp'), true);
  await p.evaluate(() => go('whatsapp'));
  await p.getByText('Touche le rond vert pour ouvrir WhatsApp.').waitFor();
  await p.fill('#waForm input[name="name"]', 'Mamie');
  await p.fill('#waForm input[name="phone"]', '06 12 34 56 78');
  await p.click('#waForm button');
  const rond = p.locator('#screen .waPers', { hasText: 'Mamie' });
  await rond.waitFor();
  await rond.click();
  assert.deepEqual(await ouverts(p), ['https://wa.me/33612345678']);
  // Depuis le panneau aussi, et le carnet reste après rechargement (il est gardé sur l'appareil).
  await p.reload();
  await p.evaluate(() => { window.ouverts = []; window.open = (a) => { window.ouverts.push(a); return {}; }; go('whatsapp'); });
  await p.locator('#panel [data-wa-vers="0"]').click();
  assert.deepEqual(await ouverts(p), ['https://wa.me/33612345678']);
  await p.locator('#panel [data-wa-retirer="0"]').click();
  assert.equal(await p.locator('#screen .waPers').count(), 0);
  await p.context().close();
});

test('un numéro incomplet est refusé sans rien effacer ; un numéro avec indicatif est gardé tel quel', async () => {
  const p = await page();
  await p.evaluate(() => go('whatsapp'));
  await p.fill('#waForm input[name="name"]', 'Papa');
  await p.fill('#waForm input[name="phone"]', '12 34');
  await p.click('#waForm button');
  await p.getByText('Numéro incomplet.').waitFor();
  assert.equal(await p.inputValue('#waForm input[name="name"]'), 'Papa');
  await p.fill('#waForm input[name="phone"]', '+212 6 61 23 45 67');
  await p.click('#waForm button');
  await p.locator('#screen .waPers', { hasText: 'Papa' }).waitFor();
  assert.deepEqual(await p.evaluate(() => store.get('wa', [])), [{ name: 'Papa', phone: '212661234567' }]);
  assert.deepEqual(await p.evaluate(() => ['0612345678', '+33 6 12 34 56 78', '0033612345678', '123', 'abc'].map(WHATSAPP.numero)), ['33612345678', '33612345678', '33612345678', '', '']);
  await p.context().close();
});

test('à la voix : « ouvre WhatsApp » ouvre l’écran, « écris à Mamie sur WhatsApp » ouvre sa conversation', async () => {
  const p = await page();
  await p.evaluate(() => store.set('wa', [{ name: 'Mamie', phone: '33612345678' }]));
  assert.equal(await p.evaluate(() => command('beya ouvre whatsapp')), true);
  assert.equal(await p.evaluate(() => state.screen), 'whatsapp');
  assert.deepEqual(await ouverts(p), []);
  await p.evaluate(() => { go('menu'); command('beya écris à mamie sur whatsapp'); });
  assert.deepEqual(await ouverts(p), ['https://wa.me/33612345678']);
  await p.context().close();
});
