const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, ouvrirPage, requete, rpc, vider, pause, simulerCode, sessionParent, rendreMembre, finClub, evenementStripe, abonnement, EMAILS, LOCAL } = require('./outils');

let banc, vide, session, moi, famille;
const FONCTION = '/functions/v1/club-paiement';
before(async () => {
  banc = await demarrer();
  vide = await pageVide(banc.navigateur);
  session = await sessionParent(vide, 1);
  moi = session.access_token;
});
beforeEach(async () => {
  await vider(vide, moi);
  famille = await finClub(vide, moi);
});
after(async () => {
  await finClub(vide, moi);
  await vider(vide, moi);
  await banc.fermer();
});
const fermer = (...pages) => Promise.all(pages.map((p) => p.context().close()));
// Simule la fonction de paiement : la vente est ouverte, et chaque demande est notée.
async function simulerPaiement(page, { ouvert = true } = {}) {
  const demandes = [];
  await page.route('**' + FONCTION, (route) => {
    const r = route.request();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' } });
    const json = (corps, statut = 200) => route.fulfill({ status: statut, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(corps) });
    if (r.method() === 'GET') return json({ ouvert });
    const corps = r.postDataJSON();
    demandes.push(corps);
    if (!ouvert) return json({ erreur: 'bientot' }, 503);
    return json({ url: LOCAL + '/vide-paiement?action=' + corps.action + '&offre=' + (corps.offre || '') });
  });
  return demandes;
}
// Le téléphone du parent, connecté, sur l'écran Club.
async function pageClub(options, chemin = '/?app=1&go=esim', langue) {
  const page = await ouvrirPage(banc.navigateur, '/vide-inconnu', langue);
  const demandes = await simulerPaiement(page, options);
  await simulerCode(page, session);
  await page.goto(LOCAL + '/?app=1&go=call' + (langue ? '&lang=' + langue.slice(0, 2) : ''));
  await page.fill('#callCompte input[name="email"]', EMAILS[0]);
  await page.click('#callCompte [data-compte="envoyer"]');
  await page.fill('#callCompte input[name="code"]', '123456');
  await page.click('#callCompte [data-compte="valider"]');
  await page.locator('#contactForm').waitFor();
  await page.goto(LOCAL + chemin + (langue ? '&lang=' + langue.slice(0, 2) : ''));
  await page.getByRole('heading', { name: /Club/ }).waitFor();
  return { page, demandes };
}

test('fonction réelle sans clés Stripe : GET rend ouvert = false ; payer rend 503 bientot ; sans session 401', async () => {
  const etat = await requete(vide, FONCTION, { methode: 'GET' });
  assert.deepEqual([etat.status, etat.data.ouvert], [200, false]);
  const sans = await requete(vide, FONCTION, { corps: { action: 'payer', offre: 'mois', retour: LOCAL + '/' } });
  assert.deepEqual([sans.status, sans.data.erreur], [401, 'connexion']);
  const avec = await requete(vide, FONCTION, { corps: { action: 'payer', offre: 'mois', retour: LOCAL + '/' }, jeton: moi });
  assert.deepEqual([avec.status, avec.data.erreur], [503, 'bientot']);
});

test('Club pas encore ouvert : « Le Club ouvre bientôt. », aucun bouton de paiement', async () => {
  const { page } = await pageClub({ ouvert: false });
  await page.getByText('Le Club ouvre bientôt.').waitFor();
  assert.equal(await page.locator('#panel [data-club]').count(), 0);
  await fermer(page);
});

test('parent non membre : deux offres avec leurs prix ; « 4,99 € par mois » demande l’offre mois et ouvre l’adresse rendue', async () => {
  const { page, demandes } = await pageClub();
  await page.getByRole('button', { name: '4,99 € par mois' }).waitFor();
  await page.getByRole('button', { name: '49 € par an' }).waitFor();
  const texte = await page.locator('#panel').innerText();
  for (const mot of ['messages vidéo et vocaux', 'Traduction en direct', 'cinq peluches', 'Résiliable à tout moment', 'Stripe']) assert.ok(texte.includes(mot), mot);
  await page.getByRole('button', { name: '4,99 € par mois' }).click();
  await page.waitForURL('**/vide-paiement?action=payer&offre=mois');
  assert.deepEqual({ action: demandes[0].action, offre: demandes[0].offre, retour: demandes[0].retour }, { action: 'payer', offre: 'mois', retour: LOCAL + '/' });
  await fermer(page);
});

test('essai : annoncé quand il est disponible, absent quand il a déjà été utilisé', async () => {
  // Le parent d'essai n° 1 a déjà utilisé son essai (fichier 11) ; le n° 2 non.
  const { page } = await pageClub();
  await page.getByRole('button', { name: '49 € par an' }).waitFor();
  assert.ok(!(await page.locator('#panel').innerText()).includes('30 jours'));
  assert.equal((await rpc(vide, 'club_etat', {}, moi)).data.essai_disponible, false);
  const autre = (await sessionParent(vide, 2)).access_token;
  await rpc(vide, 'ma_famille', {}, autre);
  assert.equal((await rpc(vide, 'club_etat', {}, autre)).data.essai_disponible, true);
  await page.evaluate(() => { CLUB.etat.essai_disponible = true; go('esim'); });
  await page.getByText('30 jours d’essai gratuit, puis 4,99 € par mois ou 49 € par an. Résiliable à tout moment.').waitFor();
  await fermer(page);
});

test('retour club=merci : attente, puis « Bienvenue au Club BeyaBear’s ! » quand la confirmation de Stripe arrive', async () => {
  const { page } = await pageClub({}, '/?app=1&go=esim&club=merci');
  await page.getByText('Paiement reçu, activation en cours…').waitFor();
  assert.equal(await page.locator('#panel [data-club]').count(), 0);
  await pause(1500);
  await rendreMembre(vide, moi, 'trialing', { trial_end: Math.floor(Date.now() / 1000) + 30 * 86400 });
  await page.getByText('Bienvenue au Club BeyaBear’s !').waitFor({ timeout: 15000 });
  await page.getByText('Vous êtes membre du Club.').waitFor();
  await page.getByText('Essai gratuit jusqu’au').waitFor();
  assert.ok(!page.url().includes('club=merci'));
  await fermer(page);
});

test('retour club=annule : l’écran normal, sans message d’erreur', async () => {
  const { page } = await pageClub({}, '/?app=1&go=esim&club=annule');
  await page.getByRole('button', { name: '4,99 € par mois' }).waitFor();
  assert.equal((await page.locator('#clubEtat').innerText()).trim(), '');
  await fermer(page);
});

test('parent membre : état et « Gérer mon abonnement », qui ouvre le portail ; impayé : invitation à mettre la carte à jour', async () => {
  await rendreMembre(vide, moi);
  const { page, demandes } = await pageClub();
  await page.getByText('Vous êtes membre du Club.').waitFor();
  await page.getByText('Prochain paiement le').waitFor();
  assert.equal(await page.locator('#panel [data-club="mois"]').count(), 0);
  await evenementStripe(vide, 'customer.subscription.updated', abonnement(famille, 'past_due'));
  await page.evaluate(() => CLUB.charger());
  await page.getByText('Votre carte a été refusée : mettez-la à jour pour rester membre.').waitFor();
  await evenementStripe(vide, 'customer.subscription.updated', abonnement(famille, 'active', { cancel_at_period_end: true }));
  await page.evaluate(() => CLUB.charger());
  await page.getByText('Votre abonnement se termine le').waitFor();
  await page.getByRole('button', { name: 'Gérer mon abonnement' }).click();
  await page.waitForURL('**/vide-paiement?action=gerer*');
  assert.equal(demandes.at(-1).action, 'gerer');
  await fermer(page);
});

test('peluche : « Le Club se gère depuis le téléphone d’un parent. », aucun prix ; visiteur : invitation à se connecter', async () => {
  const peluche = (await rpc(vide, 'designer_peluche', { p_id: crypto.randomUUID(), p_nom: 'BeyaBear’s' }, moi)).data;
  const a = await ouvrirPage(banc.navigateur, '/vide-inconnu');
  await a.evaluate((v) => localStorage.setItem('boozzo.peluche', JSON.stringify(v)), peluche);
  await a.goto(LOCAL + '/?app=1&go=esim');
  await a.getByText('Le Club se gère depuis le téléphone d’un parent.').waitFor();
  await a.getByText('Le Club n’est pas actif pour cette famille.').waitFor();
  const texte = await a.locator('#panel').innerText();
  assert.ok(!texte.includes('€') && (await a.locator('#panel [data-club]').count()) === 0);
  const v = await ouvrirPage(banc.navigateur, '/?app=1&go=esim');
  await v.getByRole('button', { name: 'Me connecter' }).waitFor();
  assert.ok(!(await v.locator('#panel').innerText()).includes('€'));
  await fermer(a, v);
});

test('supprimer mon compte passe par la fonction de paiement, qui résilie d’abord', async () => {
  const { page } = await pageClub();
  let appelee = null;
  await page.unroute('**' + FONCTION);
  await page.route('**' + FONCTION, (route) => {
    if (route.request().method() === 'POST') appelee = route.request().postDataJSON();
    return route.fulfill({ status: 502, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ erreur: 'stripe' }) });
  });
  const erreur = await page.evaluate(() => COMPTE.supprimer().then(() => '', (e) => e.message));
  assert.equal(appelee?.action, 'supprimer');
  assert.equal(erreur, 'Suppression impossible pour le moment : l’abonnement n’a pas pu être résilié. Réessayez plus tard.');
  assert.deepEqual(await page.evaluate(() => COMPTE.parent()), { email: EMAILS[0] }, 'le compte est toujours là');
  await fermer(page);
});

test('?lang=en : aucun texte français sur l’écran Club', async () => {
  const FRANCAIS = /\b(vous|votre|par mois|par an|essai|gérer|résili|peluches?|laisser|jusqu|paiement|abonnement|bientôt|carte)\b/i;
  const restes = [];
  const releve = async (page, nom) => { await pause(500); for (const l of (await page.locator('#panel').innerText()).split('\n')) if (FRANCAIS.test(l)) restes.push(`${nom} : ${l.trim()}`); };
  const { page } = await pageClub({}, '/?app=1&go=esim', 'en-US');
  await page.locator('#panel [data-club="mois"]').waitFor();
  await releve(page, 'offres');
  await rendreMembre(vide, moi);
  await page.evaluate(() => CLUB.charger());
  await page.locator('#panel [data-club="gerer"]').waitFor();
  await releve(page, 'membre');
  assert.deepEqual(restes, []);
  await fermer(page);
});
