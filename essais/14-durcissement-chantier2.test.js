// Défauts trouvés à la relecture finale du chantier 2 : chacun a ici l'essai qui le reproduit.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, ouvrirPage, requete, rpc, vider, pause, sessionParent, evenementStripe, rendreMembre, finClub, clientDe, abonnement, instant,
  fonctionMessages, envoyerMessage, listerMessages, connecterParent, EMAILS, env } = require('./outils');

let banc, page, moi, famille, autre, familleAutre;
const etat = async (jeton = moi) => (await rpc(page, 'club_etat', {}, jeton)).data;
const PAIEMENT = '/functions/v1/club-paiement';
const TRAD = '/functions/v1/traduction-jeton';
before(async () => {
  banc = await demarrer();
  page = await pageVide(banc.navigateur);
  moi = (await sessionParent(page, 1)).access_token;
  autre = (await sessionParent(page, 2)).access_token;
  await vider(page, moi);
  await vider(page, autre);
  famille = await finClub(page, moi);
  familleAutre = (await rpc(page, 'ma_famille', {}, autre)).data.id;
});
after(async () => {
  await finClub(page, moi);
  await vider(page, moi);
  await vider(page, autre);
  await banc.fermer();
});

// ---------- Club ----------

test('Stripe annonce l’abonnement AVANT la fin du paiement : la famille (désignée dans l’abonnement) devient quand même membre', async (t) => {
  // Un compte neuf, jamais rattaché à un client Stripe : c'est le cas d'un premier achat.
  let jeton;
  try { jeton = await connecterParent(page, 5); } catch { return t.skip('compte d’essai n° 5 à recréer en SQL'); }
  const f = (await rpc(page, 'ma_famille', {}, jeton)).data.id;
  if (!(await etat(jeton)).essai_disponible) return t.skip('compte d’essai n° 5 déjà utilisé : à recréer en SQL');
  const fin = Math.floor(Date.now() / 1000) + 30 * 86400;
  const r = await evenementStripe(page, 'customer.subscription.created', { ...abonnement(f, 'trialing', { trial_end: fin, current_period_end: fin }), metadata: { famille: f } });
  assert.equal(r.status, 200);
  const e = await etat(jeton);
  assert.deepEqual({ membre: e.membre, etat: e.etat, essai: e.essai_disponible }, { membre: true, etat: 'trialing', essai: false });
  // Le « paiement terminé » qui suit ne change rien, et le client est bien rattaché à cette famille.
  await evenementStripe(page, 'checkout.session.completed', { mode: 'subscription', client_reference_id: f, customer: clientDe(f) });
  assert.equal((await etat(jeton)).membre, true);
});

test('la fin d’un ancien abonnement ne coupe pas celui qui est en cours', async () => {
  await rendreMembre(page, moi);
  const ancien = { ...abonnement(famille, 'canceled'), id: 'sub_essai_ancien' };
  assert.equal((await evenementStripe(page, 'customer.subscription.deleted', ancien)).status, 200);
  assert.equal((await etat()).membre, true);
  await finClub(page, moi);
  assert.equal((await etat()).membre, false);
});

test('sans nouvelle de Stripe, l’état de membre cesse 30 jours après la fin de la période payée', async () => {
  const jour = 86400, maintenant = Math.floor(Date.now() / 1000);
  await rendreMembre(page, moi, 'past_due', { current_period_end: maintenant - 20 * jour });
  assert.equal((await etat()).membre, true, 'en relance depuis 20 jours : encore membre');
  await rendreMembre(page, moi, 'past_due', { current_period_end: maintenant - 31 * jour });
  assert.equal((await etat()).membre, false, 'en relance depuis 31 jours : plus membre');
  await rendreMembre(page, moi, 'active', { current_period_end: maintenant - 31 * jour });
  assert.equal((await etat()).membre, false);
  await finClub(page, moi);
});

test('l’essai n’est plus proposé à une famille qui a déjà eu un abonnement, quelle que soit son adresse', async () => {
  // La famille n° 2 n'a jamais eu d'essai noté pour son adresse ; on lui donne un abonnement sans essai, puis on le résilie.
  await evenementStripe(page, 'customer.subscription.created', { ...abonnement(familleAutre, 'active'), metadata: { famille: familleAutre } });
  await evenementStripe(page, 'customer.subscription.deleted', abonnement(familleAutre, 'canceled'));
  const e = await etat(autre);
  assert.deepEqual({ membre: e.membre, essai: e.essai_disponible }, { membre: false, essai: false });
});

test('l’ancienne porte de suppression est fermée ; la fonction refuse de supprimer un compte dont l’abonnement ne peut pas être résilié', async () => {
  const direct = await rpc(page, 'supprimer_mon_compte', {}, autre);
  assert.ok([401, 403, 404].includes(direct.status) || direct.data?.code === '42501', JSON.stringify(direct));
  // La famille n° 2 a un client Stripe (essai précédent) et le serveur n'a pas de clé Stripe : suppression refusée.
  const r = await requete(page, PAIEMENT, { corps: { action: 'supprimer' }, jeton: autre });
  assert.deepEqual([r.status, r.data.erreur], [502, 'stripe']);
  assert.equal((await rpc(page, 'ma_famille', {}, autre)).status, 200, 'le compte est toujours là');
});

// ---------- Messages ----------

test('des envois jamais terminés ne remplissent pas la boîte ; pas plus de cinq en attente', async () => {
  await vider(page, moi);
  await rendreMembre(page, moi);
  const mamie = (await rpc(page, 'ajouter_proche', { p_prenom: 'Mamie' }, moi)).data;
  const papi = (await rpc(page, 'ajouter_proche', { p_prenom: 'Papi' }, moi)).data;
  const peluche = (await rpc(page, 'designer_peluche', { p_id: crypto.randomUUID(), p_nom: 'BeyaBear’s' }, moi)).data;
  for (let i = 0; i < 5; i++) assert.equal((await envoyerMessage(page, { jeton: mamie.jeton }, { deposer: false, confirmer: false })).status, 200);
  assert.equal((await envoyerMessage(page, { jeton: mamie.jeton }, { deposer: false, confirmer: false })).status, 429, 'un sixième envoi en attente est refusé');
  // L'expéditeur abandonne ses envois en attente : la place est rendue, et rien n'a compté.
  await rpc(page, 'retirer_proche', { p_id: mamie.id }, moi);
  for (let i = 0; i < 30; i++) assert.ok((await envoyerMessage(page, i % 2 ? { jeton: papi.jeton } : { peluche: peluche.id, secret: peluche.secret }, { octets: 100, proche: papi.id })).status < 300, `message ${i + 1}`);
  assert.equal((await listerMessages(page, { peluche: peluche.id, secret: peluche.secret })).length, 30);
});

test('un envoi abandonné peut être retiré par son expéditeur, ce qui libère la place', async () => {
  await vider(page, moi);
  const mamie = (await rpc(page, 'ajouter_proche', { p_prenom: 'Mamie' }, moi)).data;
  const M = { jeton: mamie.jeton };
  const ids = [];
  for (let i = 0; i < 5; i++) ids.push((await envoyerMessage(page, M, { deposer: false, confirmer: false })).id);
  assert.equal((await envoyerMessage(page, M, { deposer: false, confirmer: false })).status, 429);
  assert.ok((await rpc(page, 'message_supprimer', { p_id: ids[0], p_jeton: mamie.jeton, p_peluche: null, p_secret: null })).status < 300);
  assert.ok((await envoyerMessage(page, M)).status < 300);
});

test('le ménage peut être déclenché sans accès : le fichier d’un message supprimé disparaît', async () => {
  await vider(page, moi);
  const mamie = (await rpc(page, 'ajouter_proche', { p_prenom: 'Mamie' }, moi)).data;
  const peluche = (await rpc(page, 'designer_peluche', { p_id: crypto.randomUUID(), p_nom: 'BeyaBear’s' }, moi)).data;
  const L = { peluche: peluche.id, secret: peluche.secret };
  const m = await envoyerMessage(page, { jeton: mamie.jeton });
  const adresse = (await fonctionMessages(page, L, { action: 'lire', id: m.id })).data.url;
  // L'adresse n'est pas lue avant la suppression : le réseau de diffusion la garderait en mémoire quelques instants.
  await rpc(page, 'message_supprimer', { p_id: m.id, p_jeton: mamie.jeton, p_peluche: null, p_secret: null });
  const menage = await requete(page, '/functions/v1/messages', { corps: { action: 'menage' } });
  assert.equal(menage.status, 200, JSON.stringify(menage));
  assert.ok((await page.evaluate(async (u) => (await fetch(u, { cache: 'no-store' })).status, adresse)) >= 400);
});

test('deux touchers rapides sur « Vidéo » : une seule caméra ouverte, l’enregistrement se termine normalement', async () => {
  await vider(page, moi);
  const mamie = (await rpc(page, 'ajouter_proche', { p_prenom: 'Mamie' }, moi)).data;
  const b = await ouvrirPage(banc.navigateur, '/?proche=' + mamie.jeton);
  await b.locator('#panel [data-msg-new]').click();
  await b.evaluate(() => {
    window.__flux = [];
    const vraie = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => { await new Promise((r) => setTimeout(r, 400)); const f = await vraie(c); window.__flux.push(f); return f; };
    const bouton = document.querySelector('#panel [data-msg-sorte="video"]');
    bouton.click();
    bouton.click();
  });
  await b.locator('#panel [data-msg-stop]').waitFor();
  await pause(1500);
  const vivantes = () => b.evaluate(() => window.__flux.filter((f) => f.getTracks().some((t) => t.readyState === 'live')).length);
  assert.equal(await vivantes(), 1);
  await b.locator('#panel [data-msg-stop]').click();
  await b.locator('#panel [data-msg-send]').waitFor();
  assert.equal(await vivantes(), 0);
  await b.context().close();
});

// ---------- Traduction ----------

test('traduction : changer d’identifiant d’appareil ne donne pas un nouvel essai ; sans accès reconnu, pas de traduction', async () => {
  await vider(page, moi);
  await finClub(page, moi);
  const mamie = (await rpc(page, 'ajouter_proche', { p_prenom: 'Mamie' }, moi)).data;
  const demander = (corps) => requete(page, TRAD, { corps: { v: 2, cible: 'en', appareil: 'essai-' + crypto.randomUUID(), appel: crypto.randomUUID(), ...corps } });
  const refuse = (r) => r.status === 429 && r.data.erreur === 'quota';
  assert.ok(!refuse(await demander({ jeton: mamie.jeton })), 'premier appel du jour');
  assert.ok(refuse(await demander({ jeton: mamie.jeton })), 'second appel, autre identifiant d’appareil');
  assert.ok(refuse(await demander({ jeton: 'f'.repeat(64) })), 'lien inconnu');
  assert.ok(refuse(await demander({})), 'aucun accès');
});
