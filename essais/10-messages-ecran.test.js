const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, ouvrirPage, rpc, vider, pause, simulerCode, sessionParent, listerMessages, envoyerMessage, EMAILS, LOCAL, rendreMembre } = require('./outils');

let banc, vide, session, moi, mamie, peluche;
const id = () => crypto.randomUUID();
before(async () => {
  banc = await demarrer();
  vide = await pageVide(banc.navigateur);
  session = await sessionParent(vide, 1);
  moi = session.access_token;
  await rendreMembre(vide, moi); // laisser un message : réservé aux membres du Club
});
beforeEach(async () => {
  await vider(vide, moi);
  await rpc(vide, 'ma_famille', { p_prenom_enfant: 'Lina' }, moi);
  mamie = (await rpc(vide, 'ajouter_proche', { p_prenom: 'Mamie' }, moi)).data;
  peluche = (await rpc(vide, 'designer_peluche', { p_id: id(), p_nom: 'BeyaBear’s' }, moi)).data;
});
after(async () => {
  await vider(vide, moi);
  await banc.fermer();
});
const fermer = (...pages) => Promise.all(pages.map((p) => p.context().close()));
async function pagePeluche(langue) {
  const page = await ouvrirPage(banc.navigateur, '/vide-inconnu', langue);
  await page.evaluate((v) => localStorage.setItem('boozzo.peluche', JSON.stringify(v)), peluche);
  await page.goto(LOCAL + '/?app=1&go=call');
  await page.locator('#panel button[data-contact]').first().waitFor();
  await page.waitForFunction(() => COMPTE.client.getChannels().some((c) => c.state === 'joined'));
  return page;
}
async function pageProche(langue) {
  const page = await ouvrirPage(banc.navigateur, '/?proche=' + mamie.jeton + (langue ? '&lang=' + langue.slice(0, 2) : ''), langue);
  await page.locator('#panel [data-msg-new]').waitFor();
  await page.waitForFunction(() => COMPTE.client.getChannels().some((c) => c.state === 'joined'));
  return page;
}
async function pageParent() {
  const page = await ouvrirPage(banc.navigateur, '/?app=1&go=call');
  await simulerCode(page, session);
  await page.fill('#callCompte input[name="email"]', EMAILS[0]);
  await page.click('#callCompte [data-compte="envoyer"]');
  await page.fill('#callCompte input[name="code"]', '123456');
  await page.click('#callCompte [data-compte="valider"]');
  await page.locator('#contactForm').waitFor();
  return page;
}
// Enregistre deux secondes puis s'arrête sur l'aperçu.
async function enregistrer(page, sorte, bouton = '#panel [data-msg-new]') {
  await page.locator(bouton).first().click();
  await page.locator(`#panel [data-msg-sorte="${sorte}"]`).click();
  await page.locator('#panel [data-msg-stop]').waitFor();
  await pause(2200);
  await page.locator('#panel [data-msg-stop]').click();
  await page.locator('#panel [data-msg-send]').waitFor();
}
const camerasOuvertes = (page) => page.evaluate(() => (window.__flux || []).filter((f) => f.getTracks().some((t) => t.readyState === 'live')).length);
// Garde la trace des flux caméra ouverts par la page, pour vérifier qu'ils sont bien libérés.
const suivreCamera = (page) => page.evaluate(() => {
  window.__flux = [];
  const vraie = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (c) => { const f = await vraie(c); window.__flux.push(f); return f; };
});

test('Mamie enregistre une vidéo et l’envoie : la peluche annonce « Nouveau message de Mamie » et la joue dans l’œil', async () => {
  const a = await pagePeluche(), b = await pageProche();
  await suivreCamera(b);
  await enregistrer(b, 'video');
  await b.locator('#panel [data-msg-send]').click();
  await b.getByText('Message envoyé.').waitFor({ timeout: 20000 });
  assert.equal(await camerasOuvertes(b), 0);
  await a.locator('#screen').getByText('Nouveau message de Mamie').waitFor();
  const ligne = a.locator('#panel .msgs li').first();
  await ligne.locator('.dot').waitFor();
  await ligne.locator('[data-msg-play]').click();
  await a.waitForFunction(() => document.querySelector('#screen video.msgVideo')?.readyState >= 2, null, { timeout: 15000 });
  await a.waitForFunction(() => !document.querySelector('#panel .msgs li .dot'));
  const liste = await listerMessages(vide, { peluche: peluche.id, secret: peluche.secret });
  assert.deepEqual({ sorte: liste[0].sorte, lu: liste[0].lu, duree: liste[0].duree_s >= 1 && liste[0].duree_s <= 5 }, { sorte: 'video', lu: true, duree: true });
  await fermer(a, b);
});

test('la peluche laisse un message vocal à Mamie : sa page le liste avec une pastille et le joue', async () => {
  const a = await pagePeluche(), b = await pageProche();
  await enregistrer(a, 'voix', `#panel [data-msg-new="${mamie.id}"]`);
  await a.locator('#panel [data-msg-send]').click();
  await a.getByText('Message envoyé.').waitFor({ timeout: 20000 });
  const ligne = b.locator('#panel .msgs li').first();
  await ligne.locator('.dot').waitFor();
  await ligne.locator('[data-msg-play]').click();
  await b.waitForFunction(() => document.querySelector('#panel #msgLecteur')?.readyState >= 2, null, { timeout: 15000 });
  assert.equal(await b.evaluate(() => document.querySelector('#msgLecteur').tagName), 'AUDIO');
  await fermer(a, b);
});

test('le parent voit les deux messages et en supprime un : il disparaît chez tout le monde', async () => {
  await envoyerMessage(vide, { jeton: mamie.jeton });
  await envoyerMessage(vide, { peluche: peluche.id, secret: peluche.secret }, { sorte: 'voix', type: 'audio/webm', proche: mamie.id });
  const a = await pagePeluche(), p = await pageParent();
  await p.waitForFunction(() => document.querySelectorAll('#panel .msgs li').length === 2);
  assert.equal(await p.locator('#panel [data-msg-new]').count(), 0, 'le parent n’envoie pas depuis ce téléphone');
  await p.locator('#panel .msgs li [data-msg-del]').first().click();
  await p.locator('#panel [data-msg-del-oui]').click();
  await p.waitForFunction(() => document.querySelectorAll('#panel .msgs li').length === 1);
  await a.evaluate(() => MSG.charger());
  await a.waitForFunction(() => document.querySelectorAll('#panel .msgs li').length === 1);
  await fermer(a, p);
});

test('« Recommencer » puis « Annuler » : rien n’est envoyé, la caméra est libérée', async () => {
  const b = await pageProche();
  await suivreCamera(b);
  await enregistrer(b, 'video');
  await b.locator('#panel [data-msg-redo]').click();
  await b.locator('#panel [data-msg-stop]').waitFor();
  await b.locator('#panel [data-msg-cancel]').click();
  await b.locator('#panel [data-msg-new]').waitFor();
  assert.equal(await camerasOuvertes(b), 0);
  assert.equal(await b.evaluate(() => MSG.occupe), false);
  assert.deepEqual(await listerMessages(vide, { peluche: peluche.id, secret: peluche.secret }), []);
  await fermer(b);
});

test('caméra refusée : message clair, retour à l’écran Appels', async () => {
  const b = await pageProche();
  await b.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('non'), { name: 'NotAllowedError' })); });
  await b.locator('#panel [data-msg-new]').click();
  await b.locator('#panel [data-msg-sorte="video"]').click();
  await b.getByText('Autorisez la caméra et le micro dans le navigateur, puis réessayez.').first().waitFor();
  await b.locator('#panel [data-msg-new]').waitFor();
  assert.equal(await b.evaluate(() => MSG.occupe), false);
  await fermer(b);
});

test('appel entrant pendant un enregistrement : l’enregistrement s’arrête et l’appel sonne', async () => {
  const b = await pageProche();
  await suivreCamera(b);
  await b.locator('#panel [data-msg-new]').click();
  await b.locator('#panel [data-msg-sorte="video"]').click();
  await b.locator('#panel [data-msg-stop]').waitFor();
  await rpc(vide, 'peluche_sonner', { p_id: peluche.id, p_secret: peluche.secret, p_proche: mamie.id, p_appel: id() });
  await b.locator('#panel [data-call="accept"]').waitFor();
  assert.equal(await b.evaluate(() => MSG.occupe), false);
  assert.equal(await camerasOuvertes(b), 0);
  await fermer(b);
});

test('lecture impossible : « Ce message ne peut pas être lu sur cet appareil. »', async () => {
  // Un fichier qui n'est pas une vraie vidéo : le lecteur échoue.
  await envoyerMessage(vide, { jeton: mamie.jeton });
  const a = await pagePeluche();
  await a.locator('#panel .msgs li [data-msg-play]').first().click();
  await a.getByText('Ce message ne peut pas être lu sur cet appareil.').first().waitFor({ timeout: 15000 });
  assert.equal(await a.locator('#screen video.msgVideo').count(), 0);
  await fermer(a);
});

test('boîte pleine : le proche lit un message clair', async () => {
  for (let i = 0; i < 30; i++) await envoyerMessage(vide, i < 15 ? { jeton: mamie.jeton } : { peluche: peluche.id, secret: peluche.secret }, i < 15 ? { octets: 100 } : { octets: 100, proche: mamie.id });
  const b = await pageProche();
  await enregistrer(b, 'voix');
  await b.locator('#panel [data-msg-send]').click();
  await b.getByText('La boîte à messages est pleine. Regardez ou supprimez d’anciens messages.').waitFor({ timeout: 15000 });
  await b.locator('#panel [data-msg-send]').waitFor();
  await fermer(b);
});

test('?lang=en : aucun texte français dans les écrans de message', async () => {
  await envoyerMessage(vide, { peluche: peluche.id, secret: peluche.secret }, { proche: mamie.id });
  const b = await pageProche('en-US');
  const FRANCAIS = /\b(vous|votre|laisser|enregistr|envoyer|annuler|recommencer|vidéo|voix|message de|nouveau|regard|supprimer|arrêter)\b/i;
  const restes = [];
  const releve = async (nom) => { await pause(400); for (const l of (await b.locator('#panel').innerText()).split('\n')) if (FRANCAIS.test(l)) restes.push(`${nom} : ${l.trim()}`); };
  await releve('liste');
  await b.locator('#panel [data-msg-new]').click();
  await releve('choix');
  await b.locator('#panel [data-msg-sorte="voix"]').click();
  await b.locator('#panel [data-msg-stop]').waitFor();
  await releve('enregistrement');
  await pause(1500);
  await b.locator('#panel [data-msg-stop]').click();
  await b.locator('#panel [data-msg-send]').waitFor();
  await releve('aperçu');
  assert.deepEqual(restes, []);
  await fermer(b);
});
