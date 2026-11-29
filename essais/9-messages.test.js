const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, rpc, vider, sessionParent, ecouter, attendre, canalProche, fonctionMessages, envoyerMessage, listerMessages, lireMessage, argsAcces, rendreMembre } = require('./outils');

let banc, page, moi, mamie, papi, peluche, M, P, L, PARENT;
const id = () => crypto.randomUUID();
before(async () => {
  banc = await demarrer();
  page = await pageVide(banc.navigateur);
  moi = (await sessionParent(page, 1)).access_token;
  PARENT = { parent: moi };
  await rendreMembre(page, moi); // laisser un message : réservé aux membres du Club
});
beforeEach(async () => {
  await vider(page, moi);
  await rpc(page, 'ma_famille', { p_prenom_enfant: 'Lina' }, moi);
  mamie = (await rpc(page, 'ajouter_proche', { p_prenom: 'Mamie' }, moi)).data;
  papi = (await rpc(page, 'ajouter_proche', { p_prenom: 'Papi' }, moi)).data;
  peluche = (await rpc(page, 'designer_peluche', { p_id: id(), p_nom: 'BeyaBear’s' }, moi)).data;
  M = { jeton: mamie.jeton };
  P = { jeton: papi.jeton };
  L = { peluche: peluche.id, secret: peluche.secret };
});
after(async () => {
  await vider(page, moi);
  await banc.fermer();
});

test('un proche envoie une vidéo : la peluche la liste, la lit (mêmes octets), elle devient lue', async () => {
  const e = await envoyerMessage(page, M, { sorte: 'video', duree: 12, octets: 3000 });
  assert.ok(e.status < 300, JSON.stringify(e));
  const liste = await listerMessages(page, L);
  assert.equal(liste.length, 1);
  const m = liste[0];
  assert.deepEqual({ id: m.id, sens: m.sens, sorte: m.sorte, duree_s: m.duree_s, lu: m.lu, a_moi: m.a_moi, proche: m.proche }, { id: e.id, sens: 'vers_enfant', sorte: 'video', duree_s: 12, lu: false, a_moi: true, proche: { id: mamie.id, prenom: 'Mamie' } });
  const lu = await lireMessage(page, L, e.id);
  assert.deepEqual({ status: lu.status, octets: lu.octets, debut: lu.debut }, { status: 200, octets: 3000, debut: [3, 10, 17, 24] });
  assert.equal((await listerMessages(page, L))[0].lu, true);
  // L'expéditrice le voit aussi, comme message envoyé.
  const cote = (await listerMessages(page, M))[0];
  assert.deepEqual({ id: cote.id, a_moi: cote.a_moi, lu: cote.lu }, { id: e.id, a_moi: false, lu: true });
});

test('la peluche envoie une voix à Mamie : Mamie la lit, Papi ne la voit pas et ne peut pas la lire', async () => {
  const e = await envoyerMessage(page, L, { sorte: 'voix', type: 'audio/webm', duree: 8, proche: mamie.id });
  assert.ok(e.status < 300, JSON.stringify(e));
  const chez = await listerMessages(page, M);
  assert.deepEqual({ sens: chez[0].sens, sorte: chez[0].sorte, a_moi: chez[0].a_moi }, { sens: 'vers_proche', sorte: 'voix', a_moi: true });
  assert.deepEqual(await listerMessages(page, P), []);
  assert.equal((await fonctionMessages(page, P, { action: 'lire', id: e.id })).status, 403);
  assert.equal((await lireMessage(page, M, e.id)).status, 200);
  // Sans proche désigné, ou vers le proche d'une autre famille, la peluche est refusée.
  assert.equal((await envoyerMessage(page, L, { sorte: 'voix', type: 'audio/webm' })).status, 400);
  assert.equal((await envoyerMessage(page, L, { sorte: 'voix', type: 'audio/webm', proche: id() })).status, 403);
});

test('le destinataire reçoit le signal « message » sur son canal', async () => {
  const canalFamille = (await rpc(page, 'peluche_etat', { p_id: peluche.id, p_secret: peluche.secret })).data.canal;
  await ecouter(page, canalFamille);
  await ecouter(page, canalProche(mamie.jeton));
  const a = await envoyerMessage(page, M);
  assert.equal((await attendre(page, canalFamille, 'message'))?.id, a.id);
  const b = await envoyerMessage(page, L, { proche: mamie.id });
  assert.equal((await attendre(page, canalProche(mamie.jeton), 'message'))?.id, b.id);
});

test('le parent liste tout, lit sans marquer lu, supprime ; le fichier disparaît du stockage', async () => {
  const a = await envoyerMessage(page, M), b = await envoyerMessage(page, L, { proche: papi.id });
  const tout = await listerMessages(page, PARENT);
  assert.deepEqual(tout.map((m) => m.id).sort(), [a.id, b.id].sort());
  const adresse = (await fonctionMessages(page, PARENT, { action: 'lire', id: a.id })).data.url;
  assert.equal((await lireMessage(page, PARENT, a.id)).status, 200);
  assert.equal((await listerMessages(page, L)).find((m) => m.id === a.id).lu, false);
  assert.ok((await rpc(page, 'message_supprimer', { p_id: a.id, ...argsAcces(PARENT) }, moi)).status < 300);
  assert.deepEqual((await listerMessages(page, L)).map((m) => m.id), [b.id]);
  assert.equal((await fonctionMessages(page, L, { action: 'lire', id: a.id })).status, 403);
  // Le passage suivant par la fonction efface réellement le fichier : l'ancienne adresse ne répond plus.
  await fonctionMessages(page, PARENT, { action: 'lire', id: b.id });
  assert.ok((await page.evaluate(async (u) => (await fetch(u)).status, adresse)) >= 400);
});

test('le parent ne peut pas envoyer ; un inconnu ne peut ni envoyer, ni lister, ni lire', async () => {
  assert.equal((await envoyerMessage(page, PARENT, { proche: mamie.id })).status, 403);
  const a = await envoyerMessage(page, M);
  const inconnu = { jeton: 'f'.repeat(64) };
  assert.equal((await envoyerMessage(page, inconnu)).status, 403);
  assert.equal((await envoyerMessage(page, {})).status, 403);
  assert.equal((await fonctionMessages(page, inconnu, { action: 'lire', id: a.id })).status, 403);
  assert.equal((await fonctionMessages(page, {}, { action: 'lire', id: a.id })).status, 403);
  assert.equal((await rpc(page, 'messages_liste', argsAcces(inconnu))).data.code, 'P0002');
  for (const nom of ['message_preparer', 'message_lire', 'fichiers_a_effacer']) {
    const r = await rpc(page, nom, {});
    assert.ok([401, 403, 404].includes(r.status) || r.data?.code === '42501', `${nom} : ${JSON.stringify(r)}`);
  }
  const direct = await page.evaluate(async () => (await fetch('https://bhvnhgyutxtbfydersda.supabase.co/rest/v1/messages?select=*', { headers: { apikey: 'sb_publishable_fQan965S462Bf8FpnAzE1A_AMsAXEfH' } })).json());
  assert.ok(!Array.isArray(direct) || direct.length === 0, JSON.stringify(direct));
});

test('61 s, 9 Mo, type text/html, sorte inconnue : refusés (400)', async () => {
  assert.equal((await envoyerMessage(page, M, { duree: 61 })).status, 400);
  assert.equal((await envoyerMessage(page, M, { duree: 0 })).status, 400);
  assert.equal((await envoyerMessage(page, M, { poids: 9 * 1024 * 1024 })).status, 400);
  assert.equal((await envoyerMessage(page, M, { type: 'text/html' })).status, 400);
  assert.equal((await envoyerMessage(page, M, { sorte: 'photo' })).status, 400);
  assert.equal((await envoyerMessage(page, M, { sorte: 'voix', type: 'video/webm' })).status, 400);
  assert.deepEqual(await listerMessages(page, L), []);
});

test('fiche non confirmée : invisible dans la liste ; confirmer sans fichier est refusé', async () => {
  const a = await envoyerMessage(page, M, { confirmer: false });
  assert.equal(a.status, 200);
  assert.deepEqual(await listerMessages(page, L), []);
  assert.equal((await fonctionMessages(page, L, { action: 'lire', id: a.id })).status, 403);
  const b = await envoyerMessage(page, M, { deposer: false });
  assert.equal(b.data?.code, 'P0002', JSON.stringify(b));
  // Seul l'expéditeur peut confirmer son message.
  assert.equal((await rpc(page, 'message_confirmer', { p_id: a.id, ...argsAcces(P) })).data.code, 'P0002');
  assert.deepEqual(await listerMessages(page, L), []);
});

test('31e message : le plus ancien déjà lu est effacé ; si aucun n’est lu, l’envoi est refusé (409)', async () => {
  const ids = [];
  for (let i = 0; i < 30; i++) ids.push((await envoyerMessage(page, i % 2 ? M : P, { octets: 200 })).id);
  assert.equal((await listerMessages(page, L)).length, 30);
  const plein = await envoyerMessage(page, M, { octets: 200 });
  assert.equal(plein.status, 409, JSON.stringify(plein));
  assert.equal(plein.data.erreur, 'pleine');
  await lireMessage(page, L, ids[3]);
  const ok = await envoyerMessage(page, M, { octets: 200 });
  assert.ok(ok.status < 300, JSON.stringify(ok));
  const liste = (await listerMessages(page, L)).map((m) => m.id);
  assert.equal(liste.length, 30);
  assert.ok(!liste.includes(ids[3]) && liste.includes(ok.id));
});

test('proche retiré : ses messages disparaissent des listes et ne sont plus lisibles', async () => {
  const a = await envoyerMessage(page, M), b = await envoyerMessage(page, L, { proche: mamie.id }), c = await envoyerMessage(page, P);
  await rpc(page, 'retirer_proche', { p_id: mamie.id }, moi);
  assert.deepEqual((await listerMessages(page, L)).map((m) => m.id), [c.id]);
  assert.equal((await fonctionMessages(page, M, { action: 'lire', id: b.id })).status, 403);
  assert.equal((await fonctionMessages(page, L, { action: 'lire', id: a.id })).status, 403);
});

test('l’expéditeur supprime son message ; un autre proche ou le destinataire ne peut pas le supprimer', async () => {
  const a = await envoyerMessage(page, M);
  assert.equal((await rpc(page, 'message_supprimer', { p_id: a.id, ...argsAcces(P) })).data.code, 'P0002');
  assert.equal((await rpc(page, 'message_supprimer', { p_id: a.id, ...argsAcces(L) })).data.code, 'P0002');
  assert.ok((await rpc(page, 'message_supprimer', { p_id: a.id, ...argsAcces(M) })).status < 300);
  assert.deepEqual(await listerMessages(page, L), []);
});
