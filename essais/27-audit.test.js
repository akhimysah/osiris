// Réparations de l'audit du 30 novembre 2026 : connexion passée d'un écran à l'autre, lien refusé, canal de
// l'organisateur, relais vidéo disparu.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, ouvrirPage, requete, rpc, sessionParent, pause, EMAILS, LOCAL } = require('./outils');

let banc, vide;
before(async () => {
  banc = await demarrer();
  vide = await pageVide(banc.navigateur);
});
after(async () => { await banc.fermer(); });

// L'adresse où mène le lien de l'e-mail : la session du compte d'essai après le #, comme le fait le serveur.
const lien = (s, relai = '') =>
  `${LOCAL}/?app=1&go=call${relai ? '&relai=' + relai : ''}#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=${s.expires_in}&expires_at=${s.expires_at}&token_type=bearer&type=magiclink`;

// L'écran qui demande l'e-mail : l'envoi est simulé, et l'on retient le relai glissé dans l'adresse de retour.
async function demander(page) {
  const vu = { relai: '' };
  await page.route('**/auth/v1/otp*', (route) => {
    const retour = new URL(route.request().url()).searchParams.get('redirect_to') || '';
    vu.relai = new URL(retour).searchParams.get('relai') || '';
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  await page.evaluate((mail) => {
    const bloc = Object.assign(document.createElement('div'), { id: 'essai' });
    document.querySelector('main').append(bloc);
    COMPTE.formulaire(bloc, { email: mail, direct: true });
  }, EMAILS[0]);
  const nombre = (await page.locator('#essai .compteNombre strong').textContent()).trim();
  return { relai: vu.relai, nombre };
}

test('le lien s’ouvre dans un autre navigateur : le nombre recopié connecte aussi l’écran qui a demandé l’e-mail', async () => {
  const a = await ouvrirPage(banc.navigateur, '/?app=1');
  const { relai, nombre } = await demander(a);
  assert.match(relai, /^[0-9a-f]{64}$/);
  assert.match(nombre, /^[1-9][0-9]$/);
  assert.equal(await a.evaluate(() => COMPTE.parent()), null);

  // Le navigateur de la messagerie : un autre contexte, sans rien en mémoire.
  const b = await ouvrirPage(banc.navigateur, '/vide-pas-encore');
  await b.goto(lien(await sessionParent(vide, 1), relai));
  await b.getByRole('dialog', { name: 'Connecter votre autre écran' }).waitFor();
  assert.ok(!(await b.evaluate(() => location.href)).includes('relai='), 'le relai ne reste pas dans l’adresse');
  assert.ok(!(await b.evaluate(() => location.href)).includes('access_token'), 'la session ne reste pas dans l’adresse');

  const faux = nombre === '11' ? '12' : '11';
  await b.fill('.passage input[name="nombre"]', faux);
  await b.click('.passage [data-passage="valider"]');
  await b.getByText('Ce n’est pas le bon nombre.').waitFor();
  assert.equal(await a.evaluate(() => COMPTE.parent()), null, 'un mauvais nombre ne connecte personne');

  await b.fill('.passage input[name="nombre"]', nombre);
  await b.click('.passage [data-passage="valider"]');
  await b.getByText('C’est fait. Retournez sur l’autre écran : il est connecté.').waitFor();

  // L'écran qui attendait se connecte tout seul.
  await a.waitForFunction(() => COMPTE.parent() !== null, null, { timeout: 15000 });
  assert.deepEqual(await a.evaluate(() => COMPTE.parent()), { email: EMAILS[0] });
  // La connexion passée ne sert qu'une fois.
  const passe = await a.evaluate(() => JSON.parse(localStorage.getItem('boozzo.passage')).passe);
  assert.equal((await rpc(vide, 'connexion_prendre', { p_passe: passe })).data.etat, 'fini');
  await b.click('.passage [data-passage="fermer"]');
  assert.equal(await b.locator('.passage').count(), 0);
  await a.context().close();
  await b.context().close();
});

test('le lien s’ouvre dans le même navigateur : rien n’est demandé', async () => {
  const a = await ouvrirPage(banc.navigateur, '/?app=1');
  const { relai } = await demander(a);
  const onglet = await a.context().newPage();
  await onglet.goto(lien(await sessionParent(vide, 1), relai));
  await onglet.waitForFunction(() => COMPTE.parent() !== null);
  await pause(800);
  assert.equal(await onglet.locator('.passage').count(), 0);
  await a.context().close();
});

test('un ancien e-mail : le navigateur déjà connecté le dit, et rien n’est passé', async () => {
  const b = await ouvrirPage(banc.navigateur, '/vide-pas-encore');
  await b.goto(lien(await sessionParent(vide, 1), 'ab'.repeat(32)));
  await b.getByRole('dialog', { name: 'Connecter votre autre écran' }).waitFor();
  await b.fill('.passage input[name="nombre"]', '42');
  await b.click('.passage [data-passage="valider"]');
  await b.getByText('Cet e-mail est ancien. Ouvrez le dernier e-mail reçu.').waitFor();
  await b.context().close();
});

test('le passage : le nombre ne se devine pas (trois essais), et sans compte connecté rien ne se dépose', async () => {
  const passe = 'c0'.repeat(24) + Date.now().toString(16).padStart(16, '0');
  const nombre = (await rpc(vide, 'connexion_ouvrir', { p_passe: passe, p_email: EMAILS[0] })).data;
  assert.match(String(nombre), /^[1-9][0-9]$/);
  assert.equal((await rpc(vide, 'connexion_ouvrir', { p_passe: passe, p_email: EMAILS[0] })).data, nombre, 'le même passe garde son nombre');
  assert.equal((await rpc(vide, 'connexion_prendre', { p_passe: passe })).data.etat, 'attente');
  // Les deux fonctions réservées au serveur sont fermées au public.
  assert.ok((await rpc(vide, 'connexion_verifier', { p_relai: 'ab'.repeat(32), p_nombre: '10', p_email: 'x@y.fr', p_connecte_le: new Date().toISOString() })).status >= 400);
  assert.ok((await rpc(vide, 'connexion_deposer', { p_relai: 'ab'.repeat(32), p_jeton: 'x' })).status >= 400);
  const relai = require('node:crypto').createHash('sha256').update(passe).digest('hex');
  const fonction = (corps, jeton) => requete(vide, '/functions/v1/connexion', { corps, jeton });
  assert.equal((await fonction({ relai, nombre: String(nombre) }, null)).status, 401);
  const s = await sessionParent(vide, 1);
  const faux = String(nombre) === '11' ? '12' : '11';
  for (let i = 0; i < 3; i++) assert.equal((await fonction({ relai, nombre: faux }, s.access_token)).data.erreur, 'faux');
  assert.equal((await fonction({ relai, nombre: String(nombre) }, s.access_token)).data.erreur, 'trop', 'après trois erreurs, même le bon nombre est refusé');
  assert.equal((await rpc(vide, 'connexion_prendre', { p_passe: passe })).data.etat, 'attente');
});

test('lien refusé (expiré ou déjà utilisé) : le message dit quoi faire', async () => {
  const page = await ouvrirPage(banc.navigateur, '/?app=1&go=call#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
  await page.getByText('Ce lien a déjà servi ou a expiré. Ouvrez le dernier e-mail reçu, ou demandez-en un nouveau.').waitFor();
  assert.ok(!(await page.evaluate(() => location.href)).includes('error'));
  await page.context().close();
});

test('organisateur : son canal de messages n’est demandé qu’une fois, pas à chaque rechargement de la liste', async () => {
  const page = await ouvrirPage(banc.navigateur, '/vide-pas-encore');
  let demandes = 0;
  page.on('request', (r) => { if (r.url().includes('/rpc/ecrits_canal')) demandes++; });
  await page.goto(lien(await sessionParent(vide, 1)));
  await page.waitForFunction(() => COMPTE.parent() !== null);
  await pause(2500);
  for (let i = 0; i < 4; i++) { await page.evaluate(() => ECRITS.charger()); await pause(300); }
  assert.equal(demandes, 1);
  await page.context().close();
});

test('appels : le relais public disparu n’est plus ajouté aux serveurs de l’appel', async () => {
  const page = await ouvrirPage(banc.navigateur, '/?app=1');
  const serveurs = await page.evaluate(() => JSON.stringify(withRelay([{ urls: 'stun:stun.l.google.com:19302' }])));
  assert.ok(!serveurs.includes('peerjs'));
  assert.equal(JSON.parse(serveurs).length, 1);
  await page.context().close();
});

test('Club : l’état d’un compte sans session est refusé proprement, celui d’un compte connecté est rendu', async () => {
  assert.equal((await rpc(vide, 'club_etat', {})).data?.code, '42501');
  const s = await sessionParent(vide, 1);
  const etat = (await rpc(vide, 'club_etat', {}, s.access_token)).data;
  assert.equal(typeof etat.membre, 'boolean');
  assert.ok('essai_disponible' in etat);
});

test('un lien fabriqué envoyé à une personne déjà connectée ne passe rien ; un passage demandé pour une autre adresse non plus', async () => {
  // La « victime » est connectée AVANT que le passage soit demandé.
  const victime = await sessionParent(vide, 1);
  await pause(31000);
  const passe = 'd1'.repeat(24) + Date.now().toString(16).padStart(16, '0');
  const relai = require('node:crypto').createHash('sha256').update(passe).digest('hex');
  const nombre = String((await rpc(vide, 'connexion_ouvrir', { p_passe: passe, p_email: EMAILS[0] })).data);
  const r = await requete(vide, '/functions/v1/connexion', { corps: { relai, nombre }, jeton: victime.access_token });
  assert.equal(r.data.erreur, 'ancien');
  assert.equal((await rpc(vide, 'connexion_prendre', { p_passe: passe })).data.etat, 'attente');
  // Un passage demandé pour l'adresse n° 2, présenté par le compte n° 1 fraîchement connecté.
  const passe2 = 'd2'.repeat(24) + Date.now().toString(16).padStart(16, '0');
  const relai2 = require('node:crypto').createHash('sha256').update(passe2).digest('hex');
  const nombre2 = String((await rpc(vide, 'connexion_ouvrir', { p_passe: passe2, p_email: EMAILS[1] })).data);
  const frais = await sessionParent(vide, 1);
  assert.equal((await requete(vide, '/functions/v1/connexion', { corps: { relai: relai2, nombre: nombre2 }, jeton: frais.access_token })).data.erreur, 'ancien');
});

test('le journal des pannes n’enregistre ni adresse e-mail ni jeton, et reste fermé à la lecture', async () => {
  assert.equal((await rpc(vide, 'incident', { p_ou: 'essai', p_quoi: 'refus pour prenom.nom@exemple.fr avec eyJhbGciOiJIUzI1NiJ9.abc.def et 0123456789abcdef0123456789abcdef' })).status, 204);
  assert.ok((await requete(vide, '/rest/v1/incidents?select=*', { methode: 'GET' })).status >= 400);
});

test('organisateur : le prénom qu’il tape n’est pas effacé quand le panneau se redessine ; envoyé, le champ se vide', async () => {
  const s = await sessionParent(vide, 1);
  const page = await ouvrirPage(banc.navigateur, '/vide-pas-encore');
  await page.goto(lien(s));
  const champ = page.locator('#contactForm input[name="name"]');
  await champ.waitFor();
  await pause(1500);
  const prenom = 'Essai' + Date.now().toString().slice(-5);
  await champ.pressSequentially(prenom.slice(0, 4));
  await page.evaluate(() => renderCall());
  await page.keyboard.type(prenom.slice(4));
  assert.equal(await champ.inputValue(), prenom, 'la saisie et le curseur survivent au nouveau dessin');
  await page.evaluate(() => renderCall());
  await page.click('#contactForm button');
  await page.locator('.inviteQui strong', { hasText: prenom }).waitFor();
  assert.equal(await champ.inputValue(), '');
  const moi = (await rpc(vide, 'ma_famille', {}, s.access_token)).data.proches.find((p) => p.prenom === prenom);
  assert.ok(moi);
  await rpc(vide, 'retirer_proche', { p_id: moi.id }, s.access_token);
  await page.context().close();
});

test('relais vidéo à soi : la fonction donne son adresse à qui y a droit, et une liaison forcée par le relais passe', async () => {
  assert.equal((await requete(vide, '/functions/v1/relais-jeton', { corps: {} })).status, 403);
  const s = await sessionParent(vide, 1);
  const r = await requete(vide, '/functions/v1/relais-jeton', { corps: {}, jeton: s.access_token });
  assert.equal(r.data.relais, true);
  const adresses = r.data.iceServers.flatMap((x) => [].concat(x.urls));
  assert.ok(adresses.some((u) => /^turn:[a-z0-9.-]+:3478\?transport=udp$/.test(u)) && adresses.some((u) => /transport=tcp$/.test(u)));
  // Les deux bouts n'ont le droit de passer que par le relais : si le message arrive, le relais fait son travail.
  const issue = await vide.evaluate(async (ice) => {
    const reglage = { iceServers: ice, iceTransportPolicy: 'relay' };
    const a = new RTCPeerConnection(reglage), b = new RTCPeerConnection(reglage);
    a.onicecandidate = (e) => e.candidate && b.addIceCandidate(e.candidate);
    b.onicecandidate = (e) => e.candidate && a.addIceCandidate(e.candidate);
    const canal = a.createDataChannel('essai');
    const recu = new Promise((ok) => { b.ondatachannel = (e) => { e.channel.onmessage = (m) => ok(m.data); }; });
    canal.onopen = () => canal.send('bonjour');
    await a.setLocalDescription(await a.createOffer());
    await b.setRemoteDescription(a.localDescription);
    await b.setLocalDescription(await b.createAnswer());
    await a.setRemoteDescription(b.localDescription);
    return Promise.race([recu, new Promise((ok) => setTimeout(() => ok('rien'), 15000))]);
  }, r.data.iceServers);
  assert.equal(issue, 'bonjour');
  // La clé du relais ne se lit pas, et ne se remplace pas sans le passe posé à la main.
  assert.ok((await rpc(vide, 'relais_lire', {})).status >= 400);
  assert.equal((await rpc(vide, 'relais_enregistrer', { p_passe: 'ab'.repeat(32), p_hote: 'exemple.fr', p_secret: 'x'.repeat(40) })).data, false);
});

test('la page qui a demandé l’e-mail a été rechargée entre-temps (iPhone) : rouverte, elle prend quand même la connexion', async () => {
  const a = await ouvrirPage(banc.navigateur, '/?app=1');
  const { relai, nombre } = await demander(a);
  // La page est rechargée : plus de formulaire, plus rien en mémoire ; seul le passage gardé sur l'appareil reste.
  await a.goto(LOCAL + '/?app=1&go=call');
  await a.locator('#callCompte input[name="email"]').waitFor();
  const b = await ouvrirPage(banc.navigateur, '/vide-pas-encore');
  await b.goto(lien(await sessionParent(vide, 1), relai));
  await b.fill('.passage input[name="nombre"]', nombre);
  await b.click('.passage [data-passage="valider"]');
  await b.getByText('C’est fait. Retournez sur l’autre écran : il est connecté.').waitFor();
  await a.waitForFunction(() => COMPTE.parent() !== null, null, { timeout: 15000 });
  // L'écran suit sans recharger : le cercle de l'organisateur s'affiche.
  await a.locator('#contactForm').waitFor({ timeout: 15000 });
  // La page d'un invité ne prend jamais une connexion.
  const c = await ouvrirPage(banc.navigateur, '/?app=1');
  const autre = await demander(c);
  await c.goto(LOCAL + '/?appel=' + require('node:crypto').randomUUID());
  await b.goto(lien(await sessionParent(vide, 1), autre.relai));
  await b.fill('.passage input[name="nombre"]', autre.nombre);
  await b.click('.passage [data-passage="valider"]');
  await b.getByText('C’est fait.').waitFor();
  await pause(7000);
  assert.equal(await c.evaluate(() => COMPTE.parent()), null);
  await Promise.all([a, b, c].map((p) => p.context().close()));
});

test('lien d’un membre : l’envoi est mis en avant (WhatsApp, puis un autre moyen), le QR code est replié', async () => {
  const s = await sessionParent(vide, 1);
  const page = await ouvrirPage(banc.navigateur, '/vide-pas-encore');
  await page.goto(lien(s));
  await page.locator('#contactForm input[name="name"]').waitFor();
  await pause(1500);
  const prenom = 'Loin' + Date.now().toString().slice(-5);
  await page.fill('#contactForm input[name="name"]', prenom);
  await page.click('#contactForm button');
  const bloc = page.locator('.invite', { hasText: prenom });
  await bloc.waitFor();
  // Le premier bouton envoie par WhatsApp, avec le lien du membre dans le message ; le second par un autre moyen.
  const boutons = await bloc.locator('.row > *').allTextContents();
  assert.deepEqual(boutons.map((t) => t.trim()), ['Envoyer par WhatsApp', 'Envoyer autrement']);
  const adresse = decodeURIComponent(await bloc.locator('a.waEnvoi').getAttribute('href'));
  const direct = await bloc.locator('[data-share]').getAttribute('data-share');
  assert.match(direct, /\?proche=[0-9a-f]{64}$/);
  assert.ok(adresse.startsWith('https://wa.me/?text=Bonjour ' + prenom) && adresse.endsWith(direct), adresse);
  // Le QR code est là, mais replié : il ne sert que si la personne est à côté.
  assert.equal(await bloc.locator('details.inviteQr').evaluate((d) => d.open), false);
  assert.equal(await bloc.locator('details.inviteQr svg.qr').isVisible(), false);
  await bloc.locator('details.inviteQr summary').click();
  assert.equal(await bloc.locator('details.inviteQr svg.qr').isVisible(), true);
  const moi = (await rpc(vide, 'ma_famille', {}, s.access_token)).data.proches.find((p) => p.prenom === prenom);
  await rpc(vide, 'retirer_proche', { p_id: moi.id }, s.access_token);
  await page.context().close();
});
