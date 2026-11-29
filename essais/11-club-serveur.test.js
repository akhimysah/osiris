const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, rpc, vider, sessionParent, ecouter, attendre, evenementStripe, rendreMembre, finClub, clientDe, abonnement, instant } = require('./outils');

let banc, page, moi, famille;
const etat = async () => (await rpc(page, 'club_etat', {}, moi)).data;
before(async () => {
  banc = await demarrer();
  page = await pageVide(banc.navigateur);
  moi = (await sessionParent(page, 1)).access_token;
  await vider(page, moi);
  famille = await finClub(page, moi);
});
after(async () => {
  await finClub(page, moi);
  await vider(page, moi);
  await banc.fermer();
});
const maintenant = () => Math.floor(Date.now() / 1000);

test('signature fausse, absente ou trop ancienne : 400, rien ne change', async () => {
  const objet = abonnement(famille, 'active');
  for (const options of [{ secret: 'whsec_faux' }, { signature: null }, { signature: 't=1,v1=abc' }, { horodatage: maintenant() - 3600 }]) {
    const r = await evenementStripe(page, 'customer.subscription.updated', objet, options);
    assert.equal(r.status, 400, JSON.stringify(options));
    assert.equal(r.data.erreur, 'signature');
  }
  assert.equal((await etat()).membre, false);
});

test('paiement terminé puis abonnement à l’essai : la famille devient membre, l’essai est noté comme utilisé', async () => {
  assert.deepEqual(await etat(), { membre: false, etat: 'canceled', fin: (await etat()).fin, resiliation: false, essai_disponible: (await etat()).essai_disponible });
  const fin = maintenant() + 30 * 86400;
  await rendreMembre(page, moi, 'trialing', { trial_end: fin, current_period_end: fin });
  const e = await etat();
  assert.deepEqual({ membre: e.membre, etat: e.etat, resiliation: e.resiliation, essai: e.essai_disponible }, { membre: true, etat: 'trialing', resiliation: false, essai: false });
  assert.equal(Math.floor(new Date(e.fin).getTime() / 1000), fin);
});

test('renouvelé (active), impayé en relance (past_due) : toujours membre', async () => {
  for (const s of ['active', 'past_due']) {
    await evenementStripe(page, 'customer.subscription.updated', abonnement(famille, s));
    assert.deepEqual({ membre: (await etat()).membre, etat: (await etat()).etat }, { membre: true, etat: s });
  }
});

test('unpaid, incomplete, incomplete_expired, paused, puis résilié (deleted) : plus membre', async () => {
  for (const s of ['unpaid', 'incomplete', 'incomplete_expired', 'paused']) {
    await evenementStripe(page, 'customer.subscription.updated', abonnement(famille, s));
    assert.equal((await etat()).membre, false, s);
  }
  await evenementStripe(page, 'customer.subscription.updated', abonnement(famille, 'active'));
  assert.equal((await etat()).membre, true);
  await evenementStripe(page, 'customer.subscription.deleted', abonnement(famille, 'active'));
  assert.deepEqual({ membre: (await etat()).membre, etat: (await etat()).etat }, { membre: false, etat: 'canceled' });
});

test('résiliation programmée : membre jusqu’à la fin, resiliation = true ; fin lue aussi sur l’article d’abonnement', async () => {
  const fin = maintenant() + 12 * 86400;
  const objet = { ...abonnement(famille, 'active', { cancel_at_period_end: true }), current_period_end: undefined, items: { data: [{ current_period_end: fin }] } };
  await evenementStripe(page, 'customer.subscription.updated', objet);
  const e = await etat();
  assert.deepEqual({ membre: e.membre, resiliation: e.resiliation, fin: Math.floor(new Date(e.fin).getTime() / 1000) }, { membre: true, resiliation: true, fin });
});

test('événement en double : même état ; événement ancien après un récent : ignoré', async () => {
  const avant = instant();
  const recent = { le: instant(), id: 'evt_essai_double' };
  await evenementStripe(page, 'customer.subscription.deleted', abonnement(famille, 'canceled'), recent);
  assert.equal((await evenementStripe(page, 'customer.subscription.deleted', abonnement(famille, 'canceled'), recent)).status, 200);
  assert.equal((await etat()).membre, false);
  // Un « actif » daté d'avant la résiliation arrive en retard : il ne doit pas rouvrir l'abonnement.
  assert.equal((await evenementStripe(page, 'customer.subscription.updated', abonnement(famille, 'active'), { le: avant })).status, 200);
  assert.equal((await etat()).membre, false);
  // Un événement plus récent, lui, s'applique.
  await evenementStripe(page, 'customer.subscription.updated', abonnement(famille, 'active'));
  assert.equal((await etat()).membre, true);
  await evenementStripe(page, 'customer.subscription.deleted', abonnement(famille, 'canceled'));
});

test('client inconnu, type ignoré, corps illisible : 200 sans effet (ou 400), jamais d’erreur serveur', async () => {
  assert.equal((await evenementStripe(page, 'customer.subscription.updated', { ...abonnement(famille, 'active'), customer: 'cus_inconnu' })).status, 200);
  assert.equal((await evenementStripe(page, 'invoice.paid', { customer: clientDe(famille) })).status, 200);
  assert.equal((await evenementStripe(page, 'checkout.session.completed', { mode: 'subscription', client_reference_id: 'pas-un-uuid', customer: 'cus_x' })).status, 200);
  assert.equal((await etat()).membre, false);
});

test('un client Stripe ne peut pas être détourné vers une autre famille', async () => {
  const autre = (await sessionParent(page, 2)).access_token;
  const familleAutre = (await rpc(page, 'ma_famille', {}, autre)).data.id;
  // On tente de lier le client de la première famille à la seconde : refusé, la seconde ne devient pas membre.
  await evenementStripe(page, 'checkout.session.completed', { mode: 'subscription', client_reference_id: familleAutre, customer: clientDe(famille) });
  await evenementStripe(page, 'customer.subscription.updated', abonnement(famille, 'active'));
  assert.equal((await rpc(page, 'club_etat', {}, autre)).data.membre, false);
  assert.equal((await etat()).membre, true);
  await evenementStripe(page, 'customer.subscription.deleted', abonnement(famille, 'canceled'));
});

test('club_etat est refusé sans connexion ; les fonctions du serveur sont fermées', async () => {
  const sans = await rpc(page, 'club_etat', {});
  assert.ok([401, 403].includes(sans.status) || ['28000', '42501'].includes(sans.data?.code), JSON.stringify(sans));
  for (const [nom, args] of [['club_appliquer', { p_client: clientDe(famille), p_etat: 'active', p_fin: null, p_resiliation: false, p_le: new Date().toISOString(), p_essai: false }], ['club_lier', { p_famille: famille, p_client: 'cus_vol' }], ['club_secret_essai', {}]]) {
    for (const jeton of [null, moi]) {
      const r = await rpc(page, nom, args, jeton);
      assert.ok([401, 403, 404].includes(r.status) || r.data?.code === '42501', `${nom} : ${JSON.stringify(r)}`);
    }
  }
  assert.equal((await etat()).membre, false);
});

test('peluche_etat et proche_etat rendent membre ; la peluche reçoit le signal « club »', async () => {
  const mamie = (await rpc(page, 'ajouter_proche', { p_prenom: 'Mamie' }, moi)).data;
  const peluche = (await rpc(page, 'designer_peluche', { p_id: crypto.randomUUID(), p_nom: 'BeyaBear’s' }, moi)).data;
  const fiche = (await rpc(page, 'peluche_etat', { p_id: peluche.id, p_secret: peluche.secret })).data;
  assert.equal(fiche.membre, false);
  assert.equal((await rpc(page, 'proche_etat', { p_jeton: mamie.jeton })).data.membre, false);
  await ecouter(page, fiche.canal);
  await evenementStripe(page, 'customer.subscription.updated', abonnement(famille, 'active'));
  assert.equal((await attendre(page, fiche.canal, 'club'))?.type, 'club');
  assert.equal((await rpc(page, 'peluche_etat', { p_id: peluche.id, p_secret: peluche.secret })).data.membre, true);
  assert.equal((await rpc(page, 'proche_etat', { p_jeton: mamie.jeton })).data.membre, true);
  await evenementStripe(page, 'customer.subscription.deleted', abonnement(famille, 'canceled'));
});
