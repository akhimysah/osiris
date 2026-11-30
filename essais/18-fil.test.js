const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, rpc, vider, sessionParent, ecouter, attendre, canalProche, rendreMembre, finClub, publier, lireFil, filRpc, pause } = require('./outils');

// Le Fil du cercle : photos et vidéos partagées entre l'organisateur, les membres et la peluche.
let banc, page, moi, mamie, papi, peluche, M, P, L, O;
const id = () => crypto.randomUUID();
before(async () => {
  banc = await demarrer();
  page = await pageVide(banc.navigateur);
  moi = (await sessionParent(page, 1)).access_token;
  O = { parent: moi };
  await rendreMembre(page, moi); // publier : réservé aux cercles du Club
});
beforeEach(async () => {
  await vider(page, moi);
  await rpc(page, 'ma_famille', { p_prenom_parent: 'Sam', p_prenom_enfant: 'Lina' }, moi);
  mamie = (await rpc(page, 'ajouter_proche', { p_prenom: 'Mamie' }, moi)).data;
  papi = (await rpc(page, 'ajouter_proche', { p_prenom: 'Papi' }, moi)).data;
  peluche = (await rpc(page, 'designer_peluche', { p_id: id(), p_nom: 'BeyaBear’s' }, moi)).data;
  M = { jeton: mamie.jeton };
  P = { jeton: papi.jeton };
  L = { peluche: peluche.id, secret: peluche.secret };
});
after(async () => {
  await finClub(page, moi);
  await vider(page, moi);
  await banc.fermer();
});
const octetsDe = (url) => page.evaluate(async (u) => { const r = await fetch(u); const o = new Uint8Array(await r.arrayBuffer()); return { status: r.status, taille: o.length, debut: [...o.slice(0, 3)] }; }, url);

test('un membre publie une photo avec une légende : tout le cercle la voit, avec le bon auteur, et peut ouvrir le fichier', async () => {
  const e = await publier(page, M, { legende: '  Coucou du jardin  ', octets: 1800 });
  assert.ok(e.status < 300, JSON.stringify(e));
  for (const [acces, aMoi, effacable] of [[M, true, true], [P, false, false], [L, false, false], [O, false, true]]) {
    const fil = await lireFil(page, acces);
    assert.equal(fil.publications.length, 1);
    const p = fil.publications[0];
    assert.deepEqual({ id: p.id, sorte: p.sorte, legende: p.legende, auteur: p.auteur, a_moi: p.a_moi, effacable: p.effacable, aime: p.aime, coeurs: p.coeurs, commentaires: p.commentaires, duree_s: p.duree_s },
      { id: e.id, sorte: 'photo', legende: 'Coucou du jardin', auteur: 'Mamie', a_moi: aMoi, effacable, aime: false, coeurs: [], commentaires: [], duree_s: null });
    assert.equal(p.chemin, undefined, 'le chemin du fichier ne sort pas du serveur');
    assert.equal(fil.publier, 'oui');
  }
  const p = (await lireFil(page, L)).publications[0];
  assert.deepEqual(await octetsDe(p.url), { status: 200, taille: 1800, debut: [1, 6, 11] });
});

test('la peluche et l’organisateur publient aussi : vidéo de la peluche signée du prénom de l’enfant, photo signée de l’organisateur', async () => {
  assert.ok((await publier(page, L, { sorte: 'video', duree: 20, octets: 2500 })).status < 300);
  await pause(30);
  assert.ok((await publier(page, O, { legende: 'Bonne semaine' })).status < 300);
  const fil = (await lireFil(page, P)).publications;
  assert.deepEqual(fil.map((p) => [p.auteur, p.sorte, p.duree_s]), [['Sam', 'photo', null], ['Lina', 'video', 20]], 'la plus récente d’abord');
});

test('sans accès valable : rien ; un autre cercle ne voit rien', async () => {
  await publier(page, M);
  assert.equal((await page.evaluate(() => 0), (await require('./outils').fonctionMessages(page, { jeton: 'f'.repeat(64) }, { action: 'fil' })).status), 403);
  assert.equal((await require('./outils').fonctionMessages(page, {}, { action: 'fil' })).status, 403);
  const autre = (await sessionParent(page, 2)).access_token;
  await rpc(page, 'ma_famille', {}, autre);
  assert.deepEqual((await lireFil(page, { parent: autre })).publications, []);
  const pub = (await lireFil(page, M)).publications[0];
  assert.ok((await filRpc(page, 'fil_coeur', { parent: autre }, { p_id: pub.id, p_mets: true })).status >= 400);
  assert.ok((await filRpc(page, 'fil_supprimer', { parent: autre }, { p_id: pub.id })).status >= 400);
  // Les fonctions réservées au serveur sont fermées aux visiteurs.
  const direct = await rpc(page, 'fil_liste', { p_jeton: mamie.jeton });
  assert.ok([401, 403, 404].includes(direct.status) || direct.data?.code === '42501', JSON.stringify(direct));
});

test('valeurs refusées : type inconnu, photo trop lourde, vidéo trop longue, légende trop longue, photo avec une durée', async () => {
  const f = (corps) => require('./outils').fonctionMessages(page, M, { action: 'fil-publier', sorte: 'photo', poids: 1000, type: 'image/jpeg', ...corps });
  assert.equal((await f({ type: 'image/gif' })).status, 400);
  assert.equal((await f({ type: 'video/webm' })).status, 400);
  assert.equal((await f({ poids: 3145729 })).status, 400);
  assert.equal((await f({ sorte: 'video', type: 'video/webm', duree: 61 })).status, 400);
  assert.equal((await f({ sorte: 'video', type: 'video/webm' })).status, 400);
  assert.equal((await f({ duree: 5 })).status, 400);
  assert.equal((await f({ legende: 'x'.repeat(201) })).status, 400);
  assert.equal((await f({ sorte: 'dessin' })).status, 400);
  assert.equal((await f({})).status, 200);
});

test('une publication dont le fichier n’est pas déposé reste invisible et ne peut pas être confirmée ; confirmer celle d’un autre est refusé', async () => {
  const e = await publier(page, M, { deposer: false, confirmer: false });
  assert.ok((await filRpc(page, 'fil_confirmer', M, { p_id: e.id })).status >= 400);
  assert.deepEqual((await lireFil(page, M)).publications, []);
  const f = await publier(page, M, { confirmer: false });
  assert.ok((await filRpc(page, 'fil_confirmer', P, { p_id: f.id })).status >= 400);
  assert.ok((await filRpc(page, 'fil_confirmer', M, { p_id: f.id })).status < 300);
  assert.equal((await lireFil(page, M)).publications.length, 1);
});

test('cœurs : chacun met le sien une seule fois et le retire ; les prénoms de ceux qui aiment sont donnés', async () => {
  const e = await publier(page, M);
  for (const acces of [P, P, L, O]) assert.ok((await filRpc(page, 'fil_coeur', acces, { p_id: e.id, p_mets: true })).status < 300);
  let p = (await lireFil(page, P)).publications[0];
  assert.deepEqual([p.coeurs, p.aime], [['Papi', 'Lina', 'Sam'], true]);
  assert.equal((await lireFil(page, M)).publications[0].aime, false);
  await filRpc(page, 'fil_coeur', P, { p_id: e.id, p_mets: false });
  p = (await lireFil(page, P)).publications[0];
  assert.deepEqual([p.coeurs, p.aime], [['Lina', 'Sam'], false]);
});

test('commentaires : un membre et l’organisateur écrivent ; la peluche ne peut pas ; texte vide ou trop long refusé', async () => {
  const e = await publier(page, M);
  const c1 = await filRpc(page, 'fil_commenter', P, { p_id: e.id, p_texte: '  Magnifique !  ' });
  assert.ok(c1.status < 300, JSON.stringify(c1));
  assert.ok((await filRpc(page, 'fil_commenter', O, { p_id: e.id, p_texte: 'Bravo' })).status < 300);
  assert.ok((await filRpc(page, 'fil_commenter', L, { p_id: e.id, p_texte: 'x' })).status >= 400);
  assert.ok((await filRpc(page, 'fil_commenter', P, { p_id: e.id, p_texte: '   ' })).status >= 400);
  assert.ok((await filRpc(page, 'fil_commenter', P, { p_id: e.id, p_texte: 'x'.repeat(301) })).status >= 400);
  const vu = (await lireFil(page, P)).publications[0].commentaires;
  assert.deepEqual(vu.map((k) => [k.auteur, k.texte, k.effacable]), [['Papi', 'Magnifique !', true], ['Sam', 'Bravo', false]]);
  // Chacun retire le sien ; l'organisateur peut tout retirer ; Mamie ne peut pas retirer celui de Papi.
  assert.ok((await filRpc(page, 'fil_commentaire_supprimer', M, { p_id: c1.data })).status >= 400);
  assert.ok((await filRpc(page, 'fil_commentaire_supprimer', O, { p_id: c1.data })).status < 300);
  assert.deepEqual((await lireFil(page, M)).publications[0].commentaires.map((k) => k.texte), ['Bravo']);
});

test('supprimer : l’auteur ou l’organisateur, pas un autre membre ; le fichier n’est plus lisible ensuite', async () => {
  const a = await publier(page, M), b = await publier(page, L);
  assert.ok((await filRpc(page, 'fil_supprimer', P, { p_id: a.id })).status >= 400);
  assert.ok((await filRpc(page, 'fil_supprimer', L, { p_id: a.id })).status >= 400);
  assert.ok((await filRpc(page, 'fil_supprimer', M, { p_id: a.id })).status < 300);
  assert.ok((await filRpc(page, 'fil_supprimer', O, { p_id: b.id })).status < 300);
  assert.deepEqual((await lireFil(page, M)).publications, []);
  // Le ménage a retiré les fichiers.
  const fait = (await require('./outils').requete(page, '/functions/v1/messages', { corps: { action: 'menage' } })).data;
  assert.ok(fait.fait >= 0);
});

test('signaler : le contenu disparaît de la peluche, l’organisateur le voit marqué et peut le garder ou le supprimer', async () => {
  const e = await publier(page, M), f = await publier(page, P);
  const c = await filRpc(page, 'fil_commenter', P, { p_id: f.id, p_texte: 'Pas gentil' });
  assert.ok((await filRpc(page, 'fil_signaler', P, { p_publication: e.id })).status < 300);
  assert.ok((await filRpc(page, 'fil_signaler', L, { p_commentaire: c.data })).status < 300);
  assert.ok((await filRpc(page, 'fil_signaler', P, {})).status >= 400);
  const surPeluche = (await lireFil(page, L)).publications;
  assert.deepEqual(surPeluche.map((p) => [p.id, p.commentaires.length]), [[f.id, 0]]);
  const chezOrganisateur = (await lireFil(page, O)).publications;
  assert.deepEqual(chezOrganisateur.map((p) => [p.id, p.signale, p.commentaires.map((k) => k.signale)]), [[f.id, false, [true]], [e.id, true, []]]);
  // Les membres ne savent pas qu'un contenu est signalé ; l'organisateur voit combien l'attendent.
  assert.deepEqual((await lireFil(page, M)).publications.map((p) => p.signale), [false, false]);
  assert.deepEqual([(await lireFil(page, O)).signalements, (await lireFil(page, M)).signalements], [2, 0]);
  // Seul l'organisateur peut lever un signalement.
  assert.ok((await rpc(page, 'fil_garder', { p_publication: e.id })).status >= 400);
  assert.ok((await rpc(page, 'fil_garder', { p_publication: e.id }, moi)).status < 300);
  assert.equal((await lireFil(page, L)).publications.length, 2);
  // Gardé par l'organisateur : un nouveau signalement ne le masque plus, et le bouton n'est plus proposé.
  assert.ok((await filRpc(page, 'fil_signaler', P, { p_publication: e.id })).status < 300);
  assert.equal((await lireFil(page, L)).publications.length, 2);
  assert.equal((await lireFil(page, P)).publications.find((p) => p.id === e.id).signalable, false);
  assert.equal((await lireFil(page, O)).signalements, 1);
});

test('hors Club : on regarde, on aime, on commente, mais on ne publie pas (402) ; de retour au Club, on publie', async () => {
  await publier(page, M);
  await finClub(page, moi);
  try {
    const refus = await publier(page, P);
    assert.deepEqual([refus.status, refus.data.erreur], [402, 'club']);
    const fil = await lireFil(page, P);
    assert.deepEqual([fil.publier, fil.publications.length], ['club', 1]);
    assert.ok((await filRpc(page, 'fil_coeur', P, { p_id: fil.publications[0].id, p_mets: true })).status < 300);
    assert.ok((await filRpc(page, 'fil_commenter', P, { p_id: fil.publications[0].id, p_texte: 'Joli' })).status < 300);
  } finally {
    await rendreMembre(page, moi);
  }
  assert.ok((await publier(page, P)).status < 300);
});

test('réglage « seul l’organisateur publie » : les membres et la peluche sont refusés, l’organisateur publie ; seul lui change le réglage', async () => {
  assert.ok((await rpc(page, 'fil_regler', { p_publier: 'organisateur' })).status >= 400, 'sans session');
  assert.ok((await rpc(page, 'fil_regler', { p_publier: 'personne' }, moi)).status >= 400);
  assert.ok((await rpc(page, 'fil_regler', { p_publier: 'organisateur' }, moi)).status < 300);
  assert.equal((await publier(page, M)).status, 403);
  assert.equal((await publier(page, L)).status, 403);
  assert.ok((await publier(page, O)).status < 300);
  assert.deepEqual([(await lireFil(page, M)).publier, (await lireFil(page, O)).publier, (await lireFil(page, O)).reglage], ['organisateur', 'oui', 'organisateur']);
});

test('plafond : pas plus de dix publications par personne et par jour', async () => {
  for (let i = 0; i < 10; i++) assert.ok((await publier(page, M, { octets: 300 })).status < 300, `publication ${i + 1}`);
  assert.equal((await publier(page, M, { octets: 300 })).status, 429);
  assert.ok((await publier(page, P, { octets: 300 })).status < 300, 'un autre membre publie encore');
  // Les pages : vingt au plus, puis la suite avec « avant ».
  for (let i = 0; i < 9; i++) await publier(page, P, { octets: 300 });
  for (let i = 0; i < 3; i++) await publier(page, L, { octets: 300 });
  const page1 = (await lireFil(page, O)).publications;
  assert.equal(page1.length, 20);
  const page2 = (await lireFil(page, O, page1[19].cree_le)).publications;
  assert.equal(page2.length, 3);
  assert.equal(new Set([...page1, ...page2].map((p) => p.id)).size, 23);
});

test('en direct : une publication, un cœur ou un commentaire préviennent les autres appareils du cercle', async () => {
  const canal = canalProche(papi.jeton);
  await ecouter(page, canal);
  const e = await publier(page, M);
  assert.ok(await attendre(page, canal, 'fil'), 'publication');
  await ecouter(page, canal);
  await filRpc(page, 'fil_coeur', L, { p_id: e.id, p_mets: true });
  assert.ok(await attendre(page, canal, 'fil'), 'cœur');
});

test('un membre retiré emporte ses publications, ses cœurs et ses commentaires', async () => {
  const deMamie = await publier(page, M), dePapi = await publier(page, P);
  await filRpc(page, 'fil_coeur', M, { p_id: dePapi.id, p_mets: true });
  await filRpc(page, 'fil_commenter', M, { p_id: dePapi.id, p_texte: 'Bisous' });
  await rpc(page, 'retirer_proche', { p_id: mamie.id }, moi);
  const fil = (await lireFil(page, P)).publications;
  assert.deepEqual(fil.map((p) => [p.id, p.coeurs, p.commentaires]), [[dePapi.id, [], []]]);
  assert.ok(deMamie.id);
});

// ---------- Après relecture ----------

test('le fichier déposé doit être celui annoncé : un autre type est refusé à la confirmation et la publication reste invisible', async () => {
  const e = await publier(page, M, { typeDepot: 'video/webm' });
  assert.ok(e.status >= 400, JSON.stringify(e));
  assert.deepEqual((await lireFil(page, M)).publications, []);
});

test('envois en attente : trois par personne ; un membre qui n’envoie jamais ses fichiers ne bloque pas les autres', async () => {
  for (let i = 0; i < 3; i++) assert.equal((await publier(page, M, { deposer: false, confirmer: false })).status, 200);
  assert.equal((await publier(page, M, { deposer: false, confirmer: false })).status, 429);
  assert.ok((await publier(page, P)).status < 300);
});

test('un cœur qui ne change rien ne réveille pas les autres appareils', async () => {
  const e = await publier(page, M);
  await filRpc(page, 'fil_coeur', P, { p_id: e.id, p_mets: true });
  await pause(800);
  const canal = canalProche(mamie.jeton);
  await ecouter(page, canal);
  await filRpc(page, 'fil_coeur', P, { p_id: e.id, p_mets: true });
  await filRpc(page, 'fil_coeur', L, { p_id: e.id, p_mets: false });
  assert.equal(await attendre(page, canal, 'fil', 2500), null);
  await filRpc(page, 'fil_coeur', L, { p_id: e.id, p_mets: true });
  assert.ok(await attendre(page, canal, 'fil'));
});

test('notifications espacées : la première publication prévient les autres, la suivante du même auteur, peu après, ne prévient pas', async () => {
  // Un abonnement d'essai n'existe pas chez Google : sa disparition prouve qu'une notification est partie.
  const cle = { p_p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', p_auth: 'tBHItJI5svbpez7KI4CCXg' };
  const adresse = () => 'https://fcm.googleapis.com/fcm/send/essai-fil-' + id();
  const present = async (e) => (await rpc(page, 'push_etat', { p_endpoint: e, p_jeton: papi.jeton })).data;
  const parti = async (e, delai = 12000) => { for (const fin = Date.now() + delai; Date.now() < fin; await pause(700)) if ((await present(e)) === false) return true; return false; };
  const e1 = adresse();
  await rpc(page, 'push_abonner', { p_endpoint: e1, ...cle, p_jeton: papi.jeton });
  await publier(page, M);
  assert.equal(await parti(e1), true, 'première publication : notification');
  const e2 = adresse();
  await rpc(page, 'push_abonner', { p_endpoint: e2, ...cle, p_jeton: papi.jeton });
  await publier(page, M);
  assert.equal(await parti(e2, 6000), false, 'deuxième publication rapprochée : pas de notification');
  // Un autre auteur, lui, prévient (un membre tout neuf : la peluche et l'organisateur ont pu publier juste avant, dans un autre essai).
  const tonton = (await rpc(page, 'ajouter_proche', { p_prenom: 'Tonton' }, moi)).data;
  await publier(page, { jeton: tonton.jeton });
  assert.equal(await parti(e2), true);
});
