const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, requete, rpc, vider, sessionParent, rendreMembre, finClub } = require('./outils');

// La fonction ne répond qu'au site : les essais partent de la page locale, autorisée.
// Une fois le quota franchi, elle demande un jeton à Google : on n'observe ici que le refus de quota (429) ou son absence.
let banc, page, moi, mamie;
const F = '/functions/v1/traduction-jeton';
const appareil = () => 'essai-' + crypto.randomUUID();
const demander = (corps, jeton = null) => requete(page, F, { corps: { cible: 'en', ...corps }, jeton });
before(async () => {
  banc = await demarrer();
  page = await pageVide(banc.navigateur);
  moi = (await sessionParent(page, 1)).access_token;
  await vider(page, moi);
  await finClub(page, moi);
  mamie = (await rpc(page, 'ajouter_proche', { p_prenom: 'Mamie' }, moi)).data;
});
after(async () => {
  await finClub(page, moi);
  await vider(page, moi);
  await banc.fermer();
});
const refuseQuota = (r) => r.status === 429 && r.data.erreur === 'quota';

test('ancien appel sans champ v : comportement d’origine (pas de refus de quota pour un nouvel appareil)', async () => {
  const r = await demander({ appareil: appareil() });
  assert.ok(!refuseQuota(r) && r.status !== 400, JSON.stringify(r).slice(0, 200));
  assert.equal(r.data.membre, undefined);
});

test('non membre : 1er appel accepté, renouvellement du même appel accepté, 2e appel du jour refusé en parlant du Club', async () => {
  const a = appareil(), appel1 = crypto.randomUUID();
  const acces = { v: 2, appareil: a, jeton: mamie.jeton };
  assert.ok(!refuseQuota(await demander({ ...acces, appel: appel1 })));
  assert.ok(!refuseQuota(await demander({ ...acces, appel: appel1 })), 'renouvellement du même appel');
  const second = await demander({ ...acces, appel: crypto.randomUUID() });
  assert.ok(refuseQuota(second), JSON.stringify(second));
  assert.equal(second.data.membre, false);
  // Sans accès reconnu : même règle que pour une famille non membre.
  const inconnu = { v: 2, appareil: appareil(), jeton: 'f'.repeat(64) };
  assert.ok(!refuseQuota(await demander({ ...inconnu, appel: crypto.randomUUID() })));
  assert.ok(refuseQuota(await demander({ ...inconnu, appel: crypto.randomUUID() })));
});

test('membre : plusieurs appels le même jour sont acceptés, pour un proche comme pour le parent', async () => {
  await rendreMembre(page, moi);
  const a = appareil();
  for (let i = 0; i < 3; i++) assert.ok(!refuseQuota(await demander({ v: 2, appareil: a, jeton: mamie.jeton, appel: crypto.randomUUID() })), `appel ${i + 1}`);
  const b = appareil();
  for (let i = 0; i < 2; i++) assert.ok(!refuseQuota(await demander({ v: 2, appareil: b, appel: crypto.randomUUID() }, moi)), `parent, appel ${i + 1}`);
  await finClub(page, moi);
});

test('requête mal formée : 400 ; la fonction de quota est fermée aux visiteurs', async () => {
  assert.equal((await demander({ v: 2, appareil: 'court' })).status, 400);
  const r = await rpc(page, 'prendre_jeton_v2', { p_appareil: 'x', p_appel: crypto.randomUUID() });
  assert.ok([401, 403, 404].includes(r.status) || r.data?.code === '42501', JSON.stringify(r));
});

test('à l’écran : la demande s’identifie (v 2, appel, lien du proche) ; quota atteint pour un non-membre → le message parle du Club', async () => {
  const { ouvrirPage } = require('./outils');
  const b = await ouvrirPage(banc.navigateur, '/?proche=' + mamie.jeton);
  await b.getByRole('button', { name: 'Appeler BeyaBear’s' }).waitFor();
  let demande = null;
  await b.route('**' + F, (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    demande = route.request().postDataJSON();
    return route.fulfill({ status: 429, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ erreur: 'quota', detail: 'quota', membre: false }) });
  });
  const statut = await b.evaluate(async () => {
    call.id = '11111111-2222-4333-8444-555555555555';
    const flux = await navigator.mediaDevices.getUserMedia({ audio: true });
    TRAD.demarrer(flux, document.createElement('video'));
    for (let i = 0; i < 50 && !['quota', 'quota_club', 'erreur'].includes(TRAD.etat.statut); i++) await new Promise((r) => setTimeout(r, 100));
    return { statut: TRAD.etat.statut, texte: TRAD_STATUS[TRAD.etat.statut] };
  });
  assert.deepEqual({ v: demande?.v, appel: demande?.appel, jeton: demande?.jeton }, { v: 2, appel: '11111111-2222-4333-8444-555555555555', jeton: mamie.jeton });
  assert.deepEqual(statut, { statut: 'quota_club', texte: 'L’essai de traduction du jour est utilisé. Le Club BeyaBear’s en offre bien davantage.' });
  await b.context().close();
});
