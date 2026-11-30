const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { demarrer, pageVide, ouvrirPage, rpc, vider, pause, sessionParent, LOCAL, env, filRpc, ecouter, attendre, canalProche } = require('./outils');

// « Famille », l'appel à plusieurs. Réservé au Club : ESSAI_CLUB_DEJA=1 quand la famille d'essai n° 1 y est.
// ESSAI_PHOTOS=<dossier> garde une image de l'œil pendant l'appel.
let banc, vide, moi, autre, mamie, papi, peluche, M, P, L, O;
const id = () => crypto.randomUUID();
before(async () => {
  banc = await demarrer();
  vide = await pageVide(banc.navigateur);
  moi = (await sessionParent(vide, 1)).access_token;
  autre = (await sessionParent(vide, 2)).access_token;
  O = { parent: moi };
});
beforeEach(async () => {
  await vider(vide, moi);
  await rpc(vide, 'ma_famille', { p_prenom_parent: 'Sam', p_prenom_enfant: 'Lina' }, moi);
  mamie = (await rpc(vide, 'ajouter_proche', { p_prenom: 'Mamie' }, moi)).data;
  papi = (await rpc(vide, 'ajouter_proche', { p_prenom: 'Papi' }, moi)).data;
  peluche = (await rpc(vide, 'designer_peluche', { p_id: id(), p_nom: 'BeyaBear’s' }, moi)).data;
  M = { jeton: mamie.jeton };
  P = { jeton: papi.jeton };
  L = { peluche: peluche.id, secret: peluche.secret };
  // Un salon laissé ouvert par l'essai précédent est fermé : chacun le quitte. (Quinze secondes entre deux appels.)
  await pause(15500);
  for (const acces of [L, M, P, O]) { const s = (await filRpc(vide, 'salon_etat', acces)).data; if (s) await filRpc(vide, 'salon_quitter', acces, { p_id: s.id }); }
});
after(async () => {
  await vider(vide, moi);
  await banc.fermer();
});
const fermer = (...pages) => Promise.all(pages.map((p) => p.context().close()));
const S = (nom, acces, args = {}) => filRpc(vide, nom, acces, args);
const etat = async (acces) => (await S('salon_etat', acces)).data;
const etats = (salon) => Object.fromEntries(salon.membres.map((m) => [m.nom, m.etat]));
const cM = () => 'proche:' + mamie.id, cP = () => 'proche:' + papi.id;

test('qui peut-on inviter : chacun voit les autres du cercle ; hors Club, l’appel à plusieurs est refusé', async () => {
  const noms = async (acces) => (await S('salon_invitables', acces)).data.personnes.map((p) => p.nom);
  assert.deepEqual(await noms(L), ['Sam', 'Mamie', 'Papi']);
  assert.deepEqual(await noms(M), ['Lina', 'Sam', 'Papi']);
  assert.deepEqual(await noms(O), ['Lina', 'Mamie', 'Papi']);
  await rpc(vide, 'cercle_reglages', { p_appels_membres: false }, moi);
  assert.deepEqual(await noms(M), ['Lina', 'Sam'], 'appels entre membres coupés');
  await rpc(vide, 'cercle_reglages', { p_appels_membres: true }, moi);
  assert.equal((await S('salon_invitables', { jeton: 'f'.repeat(64) })).data.code, 'P0002');
  await rpc(vide, 'ma_famille', { p_prenom_parent: 'Alex', p_prenom_enfant: 'Noé' }, autre);
  const ailleurs = (await rpc(vide, 'ajouter_proche', { p_prenom: 'Tata' }, autre)).data;
  assert.equal((await rpc(vide, 'salon_ouvrir', { p_id: id(), p_invites: ['proche:' + ailleurs.id], p_jeton: null, p_peluche: null, p_secret: null }, autre)).data.code, 'BB001', 'hors Club');
  await rpc(vide, 'retirer_proche', { p_id: ailleurs.id }, autre);
});

test('un salon : tout le monde sonne, chacun répond, refuse ou rejoint plus tard ; le dernier parti le ferme', { skip: !env.ESSAI_CLUB_DEJA }, async () => {
  const ouvrir = (acces, invites) => S('salon_ouvrir', acces, { p_id: id(), p_invites: invites });
  // Refus : personne, trop de monde, soi-même, un inconnu, deux fois le même.
  for (const invites of [[], ['parent:', cM(), cP(), 'proche:' + id()], ['peluche:'], ['proche:' + id()], [cM(), cM()], ['chat:']]) {
    assert.equal((await ouvrir(L, invites)).data.code, '22023', JSON.stringify(invites));
  }
  await ecouter(vide, canalProche(mamie.jeton));
  await pause(1500);
  const salon = (await ouvrir(L, [cM(), cP()])).data;
  assert.deepEqual(etats(salon), { Lina: 'dedans', Mamie: 'sonne', Papi: 'sonne' });
  assert.equal(salon.membres[0].hote && salon.sonne, true);
  assert.ok(await attendre(vide, canalProche(mamie.jeton), 'groupe'), 'les invités sont prévenus en direct');
  assert.equal((await etat(M)).moi, cM());
  assert.equal(await etat(O), null, 'l’organisateur n’était pas invité : il ne voit rien');
  assert.equal((await rpc(vide, 'salon_etat', { p_jeton: null, p_peluche: null, p_secret: null }, autre)).data, null, 'un autre cercle non plus');
  assert.equal((await ouvrir(M, ['parent:'])).data.code, '55P03', 'un seul appel de groupe à la fois par cercle');
  assert.equal((await S('salon_repondre', O, { p_id: salon.id, p_accepte: true })).data.code, 'P0002', 'on n’entre pas sans invitation');
  assert.equal((await S('salon_repondre', { jeton: 'f'.repeat(64) }, { p_id: salon.id, p_accepte: true })).data.code, 'P0002');
  assert.equal(etats((await S('salon_repondre', M, { p_id: salon.id, p_accepte: true })).data).Mamie, 'dedans');
  assert.equal((await S('salon_repondre', M, { p_id: salon.id, p_accepte: true })).data.code, '55P03', 'la même personne ne répond pas sur deux appareils à la fois');
  assert.equal(etats((await S('salon_repondre', M, { p_id: salon.id, p_accepte: false })).data).Mamie, 'dedans', 'un refus venu d’un second appareil ne fait pas sortir le premier');
  assert.equal(etats((await S('salon_repondre', P, { p_id: salon.id, p_accepte: false })).data).Papi, 'refuse');
  // Papi change d'avis : il rejoint l'appel qui dure encore.
  assert.equal(etats((await S('salon_repondre', P, { p_id: salon.id, p_accepte: true })).data).Papi, 'dedans');
  await S('salon_quitter', L, { p_id: salon.id });
  assert.deepEqual(etats(await etat(M)), { Lina: 'parti', Mamie: 'dedans', Papi: 'dedans' });
  await S('salon_quitter', M, { p_id: salon.id });
  await S('salon_quitter', P, { p_id: salon.id });
  assert.equal(await etat(M), null, 'le dernier parti ferme le salon');
  // Pas de rafale : il faut quinze secondes entre deux appels de groupe d'un même cercle.
  assert.equal((await ouvrir(L, [cM()])).data.code, '57014');
  await pause(15500);
  // Entre membres coupés : un membre n'invite plus un autre membre, mais toujours l'enfant et l'organisateur.
  await rpc(vide, 'cercle_reglages', { p_appels_membres: false }, moi);
  assert.equal((await ouvrir(M, [cP()])).data.code, '42501');
  const second = (await ouvrir(M, ['peluche:', 'parent:'])).data;
  assert.deepEqual(etats(second), { Mamie: 'dedans', Lina: 'sonne', Sam: 'sonne' });
  await S('salon_quitter', M, { p_id: second.id });
  assert.equal(await etat(L), null, 'l’hôte raccroche avant toute réponse : plus rien ne sonne');
  await rpc(vide, 'cercle_reglages', { p_appels_membres: true }, moi);
});

async function pageMembre(jeton) {
  const page = await ouvrirPage(banc.navigateur, '/?proche=' + jeton);
  await page.locator('#panel [data-go="groupe"]').waitFor({ timeout: 25000 });
  await page.waitForFunction(() => COMPTE.client.getChannels().some((c) => c.state === 'joined'));
  return page;
}
const visages = (page, n) => page.waitForFunction((n) => {
  const v = [...document.querySelectorAll('#screen .gpTuile[data-cle] video')];
  return v.length === n && v.every((x) => x.videoWidth > 0 && !x.paused);
}, n, { timeout: 40000 });

test('à l’écran : la peluche appelle Mamie et Papi, les trois se voient ; Papi raccroche, puis la peluche, et tout s’arrête', { skip: !env.ESSAI_CLUB_DEJA }, async () => {
  const pm = await pageMembre(mamie.jeton), pp = await pageMembre(papi.jeton);
  const pl = await ouvrirPage(banc.navigateur, '/vide-inconnu');
  await pl.evaluate((v) => localStorage.setItem('boozzo.peluche', JSON.stringify(v)), peluche);
  await pl.goto(LOCAL + '/?app=1&oeil=1&go=groupe');
  await pl.locator('#screen .gpQui').first().waitFor({ timeout: 25000 });
  assert.deepEqual(await pl.locator('#screen .gpQui span').allTextContents(), ['Sam', 'Mamie', 'Papi']);
  const photo = async (nom) => { const d = process.env.ESSAI_PHOTOS || env.ESSAI_PHOTOS; if (d) await pl.locator('#eye').screenshot({ path: path.join(d, nom + '.png') }); };
  await pl.locator('#screen .gpQui', { hasText: 'Mamie' }).click();
  await pl.locator('#screen .gpQui', { hasText: 'Papi' }).click();
  assert.equal(await pl.locator('#screen .gpQui.choisi').count(), 2);
  await photo('g1-choix');
  await pl.click('#screen [data-gp="lancer"]');
  // Chez Mamie et Papi : ça sonne, avec le prénom de l'enfant.
  for (const page of [pm, pp]) {
    await page.locator('#screen [data-gp="repondre"]').waitFor({ timeout: 25000 });
    assert.match(await page.locator('#screen .ring').textContent(), /Lina appelle la famille/);
  }
  await pl.locator('#screen .gpTuile.attend').first().waitFor();
  await photo('g2-sonne');
  await pm.locator('#screen [data-gp="repondre"]').click({ force: true }); // le bouton de l'œil bat au rythme de la sonnerie
  await visages(pl, 1);
  const liaisonMamie = await pl.evaluate(() => document.querySelector('#screen .gpTuile[data-cle] video').srcObject.id);
  await pp.click('#panel [data-gp="repondre"]');
  await Promise.all([visages(pl, 2), visages(pm, 2), visages(pp, 2)]);
  // L'arrivée de Papi ne refait pas la liaison déjà établie avec Mamie.
  await pause(6000);
  assert.equal(await pl.evaluate((cle) => document.querySelector(`#screen .gpTuile[data-cle="${cle}"] video`).srcObject.id, cM()), liaisonMamie);
  assert.deepEqual((await pl.locator('#screen .gpTuile[data-cle] span').allTextContents()).sort(), ['Mamie', 'Papi']);
  assert.match(await pm.locator('#gpListe').textContent(), /Lina.*dans l’appel/s);
  assert.equal(await pm.locator('#gpMoi').evaluate((v) => v.videoWidth > 0), true, 'Mamie se voit elle-même');
  await photo('g3-a-trois');
  // Papi raccroche : les deux autres continuent à deux.
  await pp.click('#panel [data-gp="raccrocher"]');
  await Promise.all([visages(pl, 1), visages(pm, 1)]);
  assert.equal(await pp.evaluate(() => GROUPE.etape), 'choix');
  // La peluche est emmenée sur un autre écran sans raccrocher (contrôle parental, par exemple) : l'appel est
  // raccroché, sa caméra rendue. Mamie, restée seule, voit l'appel se terminer.
  await pl.evaluate(() => setScreen('secure'));
  assert.deepEqual(await pl.evaluate(() => [GROUPE.etape, typeof SEC_FREE !== 'undefined' && SEC_FREE.includes('groupe')]), ['repos', true]);
  await pm.locator('#gpEtat', { hasText: 'L’appel est terminé.' }).waitFor({ timeout: 25000 });
  assert.equal(await pm.evaluate(() => GROUPE.actif), false);
  assert.equal((await filRpc(vide, 'salon_etat', M)).data, null);
  await fermer(pl, pm, pp);
});

test('à l’écran, hors Club : la tuile « Famille » existe, et on explique que l’appel à plusieurs fait partie du Club', { skip: Boolean(env.ESSAI_CLUB_DEJA) }, async () => {
  const pm = await pageMembre(mamie.jeton);
  await pm.click('#panel [data-go="groupe"]');
  await pm.locator('#panel', { hasText: 'L’appel à plusieurs fait partie du Club BeyaBear’s.' }).waitFor({ timeout: 25000 });
  assert.equal(await pm.locator('#panel [data-gp="lancer"]').count(), 0);
  await fermer(pm);
});
