// WhatsApp et l'œil (1er décembre 2026) : on appelle en vidéo dans l'œil, WhatsApp porte l'invitation ; pour écrire,
// la conversation s'ouvre dans WhatsApp.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, ouvrirPage, sessionParent, pause, LOCAL } = require('./outils');

let banc, vide;
before(async () => { banc = await demarrer(); vide = await pageVide(banc.navigateur); });
after(async () => { await banc.fermer(); });

// L'organisateur connecté (ses appels par lien ne sont pas comptés comme ceux d'un visiteur). Ce que la page tente
// d'ouvrir est noté au lieu d'être ouvert.
async function page() {
  const s = await sessionParent(vide, 1);
  const p = await ouvrirPage(banc.navigateur, '/vide-pas-encore');
  await p.goto(`${LOCAL}/?app=1#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=${s.expires_in}&expires_at=${s.expires_at}&token_type=bearer&type=magiclink`);
  await p.waitForFunction(() => COMPTE.parent() !== null);
  await p.evaluate(() => { window.ouverts = []; window.open = (adresse) => { window.ouverts.push(adresse); return {}; }; });
  return p;
}
const ouverts = (p) => p.evaluate(() => window.ouverts);
const invitation = /^https:\/\/wa\.me\/(\d*)\?text=Appel%20vid%C3%A9o%20BeyaBear%E2%80%99s%20%3A%20touche%20ce%20lien%20pour%20me%20rejoindre\.%20http.*%3Fappel%3D[0-9a-f-]{36}$/;

test('on ajoute Mamie ; son rond dans l’œil ouvre l’appel vidéo DANS l’œil, avec l’invitation WhatsApp prête à partir', async () => {
  const p = await page();
  await p.evaluate(() => go('whatsapp'));
  // Sans personne : la mascotte de WhatsApp accueille, et rien n'occupe le bas de l'œil (la place du clavier).
  await p.locator('#screen img.waMasc').waitFor();
  assert.equal(await p.locator('#screen .eoBas').count(), 0);
  await p.fill('#waForm input[name="name"]', 'Mamie');
  await p.fill('#waForm input[name="phone"]', '06 12 34 56 78');
  await p.click('#waForm button');
  const rond = p.locator('#screen .waPers', { hasText: 'Mamie' });
  await rond.waitFor();
  await rond.click();
  // L'appel est ouvert dans l'œil : sa propre image en attendant, et le bouton vert qui envoie l'invitation.
  const vert = p.locator('#screen a.waDansOeil');
  await vert.waitFor({ timeout: 20000 });
  assert.equal(await p.evaluate(() => state.screen), 'call');
  assert.equal(await p.locator('#screen video.mirror').count(), 1);
  const adresse = await vert.getAttribute('href');
  assert.match(adresse, invitation);
  assert.equal(invitation.exec(adresse)[1], '33612345678');
  assert.equal(await vert.textContent(), 'Mamie');
  // Le panneau propose la même chose, et l'envoi par un autre moyen.
  assert.equal(await p.locator('#panel a.waEnvoi').getAttribute('href'), adresse);
  assert.match(await p.locator('#panel a.waEnvoi').textContent(), /Envoyer à Mamie par WhatsApp/);
  await p.getByRole('button', { name: 'Autre envoi' }).waitFor();
  // Le lien de l'invitation mène bien à cet appel.
  assert.equal(decodeURIComponent(adresse).split('appel=')[1], await p.evaluate(() => call.id));
  await p.click('#hangup');
  assert.equal(await p.locator('#screen a.waDansOeil').count(), 0);
  await p.context().close();
});

test('« Écrire » ouvre la conversation dans WhatsApp ; sans numéro, l’appel laisse choisir la personne dans WhatsApp', async () => {
  const p = await page();
  await p.evaluate(() => { store.set('wa', [{ name: 'Mamie', phone: '33612345678' }]); go('whatsapp'); });
  await p.locator('#panel [data-wa-vers="0"]').click();
  assert.deepEqual(await ouverts(p), ['https://wa.me/33612345678']);
  await pause(16000); // le serveur demande quelques secondes entre deux appels par lien
  await p.getByRole('button', { name: 'Appel vidéo par lien WhatsApp' }).click();
  const vert = p.locator('#screen a.waDansOeil');
  await vert.waitFor({ timeout: 20000 });
  const adresse = await vert.getAttribute('href');
  assert.match(adresse, invitation);
  assert.equal(invitation.exec(adresse)[1], '', 'sans numéro : WhatsApp demande à qui envoyer');
  assert.match(await p.locator('#panel a.waEnvoi').textContent(), /^Envoyer par WhatsApp$/);
  await p.click('#hangup');
  // Retirer la personne.
  await p.evaluate(() => go('whatsapp'));
  await p.locator('#panel [data-wa-retirer="0"]').click();
  assert.equal(await p.locator('#screen .waPers').count(), 0);
  await p.context().close();
});

test('un numéro incomplet est refusé sans rien effacer ; un numéro avec indicatif est gardé tel quel', async () => {
  const p = await ouvrirPage(banc.navigateur, '/?app=1');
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
  // Le bouton « Ouvrir WhatsApp » garde un petit pictogramme : il ne grossit plus.
  const bouton = await p.getByRole('button', { name: 'Ouvrir WhatsApp' }).boundingBox();
  assert.ok(bouton.height < 80, `bouton haut de ${bouton.height}px`);
  await p.context().close();
});

test('à la voix : « ouvre WhatsApp » ouvre l’écran, « écris à Mamie sur WhatsApp » ouvre sa conversation', async () => {
  const p = await ouvrirPage(banc.navigateur, '/?app=1');
  await p.evaluate(() => { window.ouverts = []; window.open = (a) => { window.ouverts.push(a); return {}; }; store.set('wa', [{ name: 'Mamie', phone: '33612345678' }]); });
  assert.equal(await p.evaluate(() => command('beya ouvre whatsapp')), true);
  assert.equal(await p.evaluate(() => state.screen), 'whatsapp');
  assert.deepEqual(await ouverts(p), []);
  await p.evaluate(() => { go('menu'); command('beya écris à mamie sur whatsapp'); });
  assert.deepEqual(await ouverts(p), ['https://wa.me/33612345678']);
  await p.context().close();
});
