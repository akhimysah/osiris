const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, rpc, requete, vider, sessionParent, ecouter, attendre, canalProche, filRpc, argsAcces, pause } = require('./outils');

// Messages : la messagerie du cercle. Des écrits à deux, entre l'organisateur (O), la peluche (L) et les membres (M, P).
let banc, page, moi, mamie, papi, peluche, M, P, L, O;
const id = () => crypto.randomUUID();
before(async () => {
  banc = await demarrer();
  page = await pageVide(banc.navigateur);
  moi = (await sessionParent(page, 1)).access_token;
  O = { parent: moi };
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
  await vider(page, moi);
  await banc.fermer();
});

const E = (nom, acces, args = {}) => filRpc(page, nom, acces, args);
const envoyer = (acces, vers, texte, proche = null) => E('ecrit_envoyer', acces, { p_vers: vers, p_texte: texte, p_vers_proche: proche });
const lire = async (acces, avec, proche = null, avant = null) => (await E('ecrits_lire', acces, { p_avec: avec, p_avec_proche: proche, p_avant: avant })).data;
const liste = async (acces) => (await E('ecrits_conversations', acces)).data;
const conversation = async (acces, avec, proche = null) => (await liste(acces)).conversations.find((c) => c.avec === avec && c.proche === proche);
const enfant = async (proche) => (await rpc(page, 'ecrits_enfant', { p_proche: proche }, moi)).data;
const textes = (fil) => fil.messages.map((m) => m.texte);

test('un membre écrit à l’enfant : la peluche le voit non lu, et ne le marque lu qu’à l’écoute', async () => {
  const e = await envoyer(M, 'peluche', '  Coucou ma puce  ');
  assert.ok(e.status < 300, JSON.stringify(e));
  assert.ok(e.data.id && e.data.cree_le);
  const c = await conversation(L, 'proche', mamie.id);
  assert.deepEqual({ prenom: c.prenom, non_lus: c.non_lus, texte: c.dernier.texte, a_moi: c.dernier.a_moi }, { prenom: 'Mamie', non_lus: 1, texte: 'Coucou ma puce', a_moi: false });
  const fil = await lire(L, 'proche', mamie.id);
  assert.deepEqual(fil.messages.map((m) => [m.id, m.de, m.texte, m.a_moi, m.lu]), [[e.data.id, 'proche', 'Coucou ma puce', false, false]]);
  assert.equal(fil.suite, false);
  assert.equal((await conversation(L, 'proche', mamie.id)).non_lus, 1, 'ouvrir le fil ne marque rien sur la peluche');
  assert.ok((await E('ecrit_lu', L, { p_id: e.data.id })).status < 300);
  assert.equal((await conversation(L, 'proche', mamie.id)).non_lus, 0);
  const vuParMamie = await lire(M, 'peluche');
  assert.deepEqual(vuParMamie.messages.map((m) => [m.a_moi, m.lu]), [[true, true]]);
  assert.equal((await E('ecrit_lu', P, { p_id: e.data.id })).data.code, 'P0002', 'seul le destinataire marque lu');
});

test('toutes les paires permises : chacun reçoit dans la bonne conversation, avec le bon prénom', async () => {
  const paires = [
    [O, 'peluche', null, L, 'parent', null, 'Sam'], [L, 'parent', null, O, 'peluche', null, 'Lina'],
    [O, 'proche', mamie.id, M, 'parent', null, 'Sam'], [M, 'parent', null, O, 'proche', mamie.id, 'Mamie'],
    [M, 'proche', papi.id, P, 'proche', mamie.id, 'Mamie'], [P, 'proche', mamie.id, M, 'proche', papi.id, 'Papi'],
    [L, 'proche', papi.id, P, 'peluche', null, 'Lina'],
  ];
  for (const [de, vers, proche, destinataire, avec, avecProche, prenom] of paires) {
    const texte = 'mot ' + id().slice(0, 8);
    assert.ok((await envoyer(de, vers, texte, proche)).status < 300, `${vers} ${texte}`);
    const c = await conversation(destinataire, avec, avecProche);
    assert.deepEqual([c.prenom, c.dernier.texte, c.dernier.a_moi], [prenom, texte, false]);
    assert.equal((await conversation(de, vers, proche)).dernier.a_moi, true);
  }
  assert.deepEqual((await liste(M)).conversations.map((c) => [c.avec, c.prenom]), [['parent', 'Sam'], ['peluche', 'Lina'], ['proche', 'Papi']]);
  assert.deepEqual((await liste(L)).conversations.map((c) => [c.avec, c.prenom]), [['parent', 'Sam'], ['proche', 'Mamie'], ['proche', 'Papi']]);
  assert.deepEqual((await liste(O)).conversations.map((c) => [c.avec, c.prenom]), [['peluche', 'Lina'], ['proche', 'Mamie'], ['proche', 'Papi']]);
  assert.deepEqual((await liste(M)).enfant, [], 'la rubrique de l’enfant n’est donnée qu’à l’organisateur');
});

test('refus : texte vide ou trop long, soi-même, destinataire inconnu, accès inconnu', async () => {
  assert.equal((await envoyer(M, 'parent', '   ')).data.code, '22023');
  assert.equal((await envoyer(M, 'parent', 'a'.repeat(501))).data.code, '22023');
  assert.ok((await envoyer(M, 'parent', 'a'.repeat(500))).status < 300);
  assert.equal((await envoyer(L, 'parent', 'a'.repeat(301))).data.code, '22023', 'la peluche dicte : 300 caractères au plus');
  assert.ok((await envoyer(L, 'parent', 'a'.repeat(300))).status < 300);
  assert.equal((await envoyer(M, 'proche', 'moi', mamie.id)).data.code, '22023');
  assert.equal((await envoyer(O, 'parent', 'moi')).data.code, '22023');
  assert.equal((await envoyer(L, 'peluche', 'moi')).data.code, '22023');
  assert.equal((await envoyer(M, 'proche', 'sans identifiant')).data.code, '22023');
  assert.equal((await envoyer(M, 'parent', 'avec identifiant', papi.id)).data.code, '22023');
  assert.equal((await envoyer(M, 'ailleurs', 'x')).data.code, '22023');
  const autre = (await sessionParent(page, 2)).access_token;
  await vider(page, autre);
  await rpc(page, 'ma_famille', {}, autre);
  const voisin = (await rpc(page, 'ajouter_proche', { p_prenom: 'Voisin' }, autre)).data;
  assert.equal((await envoyer(M, 'proche', 'coucou', voisin.id)).data.code, 'P0002', 'un membre d’un autre cercle');
  assert.equal((await lire(M, 'proche', voisin.id)).code, 'P0002');
  assert.equal((await envoyer({ jeton: 'f'.repeat(64) }, 'parent', 'x')).data.code, 'P0002');
  assert.equal((await envoyer({}, 'peluche', 'x')).data.code, 'P0002', 'sans accès');
  await vider(page, autre);
});

test('texte gardé tel quel : balises, guillemets, émojis', async () => {
  const texte = '<b>gras</b> & "guillemets" ’ 🧸 \\ fin';
  await envoyer(M, 'parent', texte);
  assert.deepEqual(textes(await lire(O, 'proche', mamie.id)), [texte]);
});

test('membres entre eux coupés : ni écrire, ni lister, ni lire ; rallumé, l’historique revient', async () => {
  await envoyer(M, 'proche', 'Bonjour Papi', papi.id);
  await rpc(page, 'cercle_reglages', { p_appels_membres: false }, moi);
  assert.equal((await envoyer(M, 'proche', 'encore', papi.id)).data.code, '42501');
  assert.equal((await lire(P, 'proche', mamie.id)).code, '42501');
  assert.deepEqual((await liste(P)).conversations.map((c) => c.avec), ['parent', 'peluche']);
  assert.ok((await envoyer(M, 'peluche', 'toujours permis')).status < 300);
  assert.ok((await envoyer(O, 'proche', 'toujours permis', papi.id)).status < 300);
  await rpc(page, 'cercle_reglages', { p_appels_membres: true }, moi);
  assert.deepEqual(textes(await lire(P, 'proche', mamie.id)), ['Bonjour Papi']);
});

test('chacun chez soi : un membre ne lit pas la conversation de deux autres ; l’organisateur ne lit pas entre adultes', async () => {
  await envoyer(M, 'peluche', 'secret de Mamie pour Lina');
  await envoyer(M, 'proche', 'secret de Mamie pour Papi', papi.id);
  await envoyer(M, 'parent', 'pour Sam');
  assert.deepEqual(textes(await lire(P, 'peluche')), []);
  assert.deepEqual(textes(await lire(P, 'parent')), []);
  assert.deepEqual(textes(await lire(P, 'proche', mamie.id)), ['secret de Mamie pour Papi']);
  assert.deepEqual(textes(await lire(O, 'proche', mamie.id)), ['pour Sam']);
  assert.deepEqual(textes(await lire(O, 'peluche')), []);
  assert.ok(!JSON.stringify(await liste(O)).includes('pour Papi'), 'rien des adultes entre eux chez l’organisateur');
  assert.deepEqual(textes(await enfant(mamie.id)), ['secret de Mamie pour Lina']);
  assert.deepEqual((await liste(O)).enfant.map((c) => [c.prenom, c.dernier?.texte ?? null, c.total]), [['Mamie', 'secret de Mamie pour Lina', 1], ['Papi', null, 0]]);
  // La rubrique de l'enfant est réservée à l'organisateur.
  const r = await requete(page, '/rest/v1/rpc/ecrits_enfant', { corps: { p_proche: mamie.id } });
  assert.ok([401, 403, 404].includes(r.status) || ['42501', 'P0002'].includes(r.data?.code), JSON.stringify(r));
  const direct = await requete(page, '/rest/v1/ecrits?select=*', { methode: 'GET', jeton: moi });
  assert.ok(direct.status >= 400 || (Array.isArray(direct.data) && direct.data.length === 0), JSON.stringify(direct));
});

test('non-lus : comptés par conversation, remis à zéro quand on ouvre le fil', async () => {
  await envoyer(M, 'parent', 'un');
  await envoyer(M, 'parent', 'deux');
  await envoyer(P, 'parent', 'trois');
  assert.deepEqual((await liste(O)).conversations.map((c) => c.non_lus), [0, 2, 1]);
  assert.deepEqual(textes(await lire(O, 'proche', mamie.id)), ['deux', 'un'], 'le plus récent d’abord');
  assert.deepEqual((await liste(O)).conversations.map((c) => c.non_lus), [0, 0, 1]);
  assert.deepEqual((await lire(M, 'parent')).messages.map((m) => m.lu), [true, true]);
  // Relire son propre fil ne marque pas lus ses propres envois.
  await lire(P, 'parent');
  assert.equal((await conversation(O, 'proche', papi.id)).non_lus, 1);
});

test('supprimer entre adultes : l’expéditeur seul, et l’écrit disparaît pour les deux', async () => {
  const a = (await envoyer(M, 'proche', 'oups', papi.id)).data.id;
  assert.equal((await E('ecrit_supprimer', P, { p_id: a })).data.code, '42501', 'le destinataire ne supprime pas');
  assert.equal((await E('ecrit_supprimer', O, { p_id: a })).data.code, '42501', 'l’organisateur ne touche pas aux adultes entre eux');
  assert.equal((await E('ecrit_supprimer', L, { p_id: a })).data.code, '42501');
  assert.ok((await E('ecrit_supprimer', M, { p_id: a })).status < 300);
  assert.deepEqual(textes(await lire(P, 'proche', mamie.id)), []);
  assert.equal((await E('ecrit_supprimer', M, { p_id: a })).data.code, 'P0002');
  const b = (await envoyer(O, 'proche', 'de Sam', mamie.id)).data.id;
  assert.ok((await E('ecrit_supprimer', O, { p_id: b })).status < 300, 'l’organisateur supprime le sien');
  assert.deepEqual(textes(await lire(M, 'parent')), []);
});

test('supprimer avec l’enfant : caché aux deux, gardé pour l’organisateur, qui peut l’effacer', async () => {
  const a = (await envoyer(M, 'peluche', 'à effacer')).data.id;
  const b = (await envoyer(L, 'proche', 'Bisou', mamie.id)).data.id;
  assert.ok((await E('ecrit_supprimer', M, { p_id: a })).status < 300);
  assert.deepEqual(textes(await lire(L, 'proche', mamie.id)), ['Bisou']);
  assert.deepEqual(textes(await lire(M, 'peluche')), ['Bisou']);
  assert.equal((await conversation(L, 'proche', mamie.id)).non_lus, 0, 'un écrit supprimé ne compte plus');
  assert.deepEqual((await enfant(mamie.id)).messages.map((m) => [m.texte, m.de, m.supprime]), [['Bisou', 'peluche', false], ['à effacer', 'proche', true]]);
  assert.equal((await E('ecrit_supprimer', M, { p_id: a })).data.code, 'P0002', 'déjà supprimé pour son expéditeur');
  // Le plus récent, supprimé à son tour, ne reste pas dans l'aperçu de la liste.
  const c = (await envoyer(M, 'peluche', 'dernier mot retiré')).data.id;
  assert.equal((await conversation(L, 'proche', mamie.id)).dernier.texte, 'dernier mot retiré');
  await E('ecrit_supprimer', M, { p_id: c });
  assert.deepEqual([(await conversation(L, 'proche', mamie.id)).dernier.texte, (await conversation(M, 'peluche')).dernier.texte], ['Bisou', 'Bisou']);
  assert.equal((await liste(O)).enfant[0].dernier.texte, 'Bisou');
  assert.ok((await E('ecrit_supprimer', O, { p_id: c })).status < 300);
  assert.equal((await E('ecrit_lu', L, { p_id: a })).data.code, 'P0002');
  assert.ok((await E('ecrit_supprimer', O, { p_id: a })).status < 300);
  assert.ok((await E('ecrit_supprimer', O, { p_id: b })).status < 300, 'l’organisateur efface aussi ce que l’enfant a envoyé');
  assert.deepEqual((await enfant(mamie.id)).messages, []);
  // Entre l'enfant et l'organisateur, personne d'autre ne relit : supprimer efface vraiment.
  const d = (await envoyer(L, 'parent', 'Merci')).data.id;
  assert.ok((await E('ecrit_supprimer', L, { p_id: d })).status < 300);
  assert.deepEqual(textes(await lire(O, 'peluche')), []);
  assert.equal((await E('ecrit_supprimer', O, { p_id: d })).data.code, 'P0002', 'il ne reste rien à effacer');
});

test('retirer un membre : ses conversations disparaissent pour tout le monde, et son lien ne vaut plus rien', async () => {
  await envoyer(M, 'peluche', 'un');
  await envoyer(L, 'proche', 'deux', mamie.id);
  await envoyer(M, 'proche', 'trois', papi.id);
  await envoyer(O, 'proche', 'quatre', mamie.id);
  await rpc(page, 'retirer_proche', { p_id: mamie.id }, moi);
  assert.equal((await lire(P, 'proche', mamie.id)).code, 'P0002');
  assert.deepEqual((await liste(L)).conversations.map((c) => c.prenom), ['Sam', 'Papi']);
  assert.equal((await liste(M)).code, 'P0002', 'son lien ne vaut plus rien');
  assert.equal((await enfant(mamie.id)).code, 'P0002');
});

test('le destinataire reçoit le signal « ecrit » sur son canal : membre, peluche, organisateur', async () => {
  const canalFamille = (await rpc(page, 'peluche_etat', { p_id: peluche.id, p_secret: peluche.secret })).data.canal;
  const canalOrganisateur = (await rpc(page, 'ecrits_canal', {}, moi)).data;
  assert.match(canalOrganisateur, /^beya-[0-9a-f]{64}$/);
  assert.notEqual(canalOrganisateur, canalFamille);
  const sansSession = await requete(page, '/rest/v1/rpc/ecrits_canal', { corps: {} });
  assert.ok([401, 403, 404].includes(sansSession.status) || ['42501', 'P0002'].includes(sansSession.data?.code), JSON.stringify(sansSession));
  for (const canal of [canalFamille, canalOrganisateur, canalProche(mamie.jeton), canalProche(papi.jeton)]) await ecouter(page, canal);
  await envoyer(O, 'proche', 'pour Mamie', mamie.id);
  assert.ok(await attendre(page, canalProche(mamie.jeton), 'ecrit'));
  await envoyer(M, 'peluche', 'pour Lina');
  assert.ok(await attendre(page, canalFamille, 'ecrit'));
  await envoyer(M, 'parent', 'pour Sam');
  assert.ok(await attendre(page, canalOrganisateur, 'ecrit'));
  assert.equal(await attendre(page, canalProche(papi.jeton), 'ecrit', 1500), null, 'Papi n’est prévenu de rien');
});

test('200 écrits par personne et par jour ; le fil se lit par pages de 50', async () => {
  const lot = (n) => page.evaluate(async ({ n, args }) => {
    const un = (i) => fetch('https://bhvnhgyutxtbfydersda.supabase.co/rest/v1/rpc/ecrit_envoyer', {
      method: 'POST', headers: { apikey: 'sb_publishable_fQan965S462Bf8FpnAzE1A_AMsAXEfH', 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...args, p_vers: 'parent', p_texte: 'n° ' + i }) }).then((r) => r.status);
    const statuts = [];
    for (let i = 0; i < n; i += 20) statuts.push(...(await Promise.all(Array.from({ length: Math.min(20, n - i) }, (_, k) => un(i + k)))));
    return statuts.filter((s) => s < 300).length;
  }, { n, args: argsAcces(M) });
  assert.equal(await lot(200), 200);
  assert.equal((await envoyer(M, 'parent', 'un de trop')).data.code, '57014');
  // Supprimer ses écrits ne remet pas le compteur à zéro.
  for (const m of (await lire(M, 'parent')).messages.slice(0, 5)) assert.ok((await E('ecrit_supprimer', M, { p_id: m.id })).status < 300);
  assert.equal((await envoyer(M, 'parent', 'toujours trop')).data.code, '57014');
  assert.ok((await envoyer(P, 'parent', 'Papi, lui, peut écrire')).status < 300);
  const page1 = await lire(O, 'proche', mamie.id);
  assert.equal(page1.messages.length, 50);
  assert.equal(page1.suite, true);
  const page2 = await lire(O, 'proche', mamie.id, page1.messages.at(-1).cree_le);
  assert.equal(page2.messages.length, 50);
  assert.ok(page2.messages[0].cree_le < page1.messages.at(-1).cree_le);
});

// Un abonnement d'essai n'existe pas chez Google : quand le serveur lui envoie une notification, Google répond que
// l'appareil n'en veut plus et l'abonnement est effacé. Sa disparition prouve que la notification est partie.
const adresse = () => 'https://fcm.googleapis.com/fcm/send/essai-' + id();
const cle = { p_p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', p_auth: 'tBHItJI5svbpez7KI4CCXg' };
const abonner = (endpoint, acces) => rpc(page, 'push_abonner', { p_endpoint: endpoint, ...cle, ...argsAcces(acces) });
const abonne = async (endpoint, acces) => (await rpc(page, 'push_etat', { p_endpoint: endpoint, ...argsAcces(acces) })).data;
async function parti(endpoint, acces, delai = 12000) {
  for (const fin = Date.now() + delai; Date.now() < fin; await pause(700)) if ((await abonne(endpoint, acces)) === false) return true;
  return false;
}
test('notification : le destinataire d’un écrit est prévenu, une rafale ne prévient qu’une fois, les autres jamais', async () => {
  const eM = adresse(), eP = adresse(), eL = adresse();
  await abonner(eM, M);
  await abonner(eP, P);
  await abonner(eL, L);
  await envoyer(O, 'proche', 'Bonjour Mamie', mamie.id);
  assert.equal(await parti(eM, M), true, 'vers un membre');
  assert.deepEqual([await abonne(eP, P), await abonne(eL, L)], [true, true]);
  // Rafale : le deuxième écrit au même destinataire, dans les deux minutes, ne fait rien partir.
  const eM2 = adresse();
  await abonner(eM2, M);
  await envoyer(O, 'proche', 'et encore', mamie.id);
  await pause(12000);
  assert.equal(await abonne(eM2, M), true, 'rafale : rien ne part');
  // Mamie a lu : l'écrit suivant la prévient de nouveau, même dans les deux minutes.
  await lire(M, 'parent');
  await envoyer(O, 'proche', 'tu as vu ?', mamie.id);
  assert.equal(await parti(eM2, M), true, 'après lecture, la notification repart');
  await envoyer(P, 'peluche', 'Coucou Lina');
  assert.equal(await parti(eL, L), true, 'vers la peluche');
  assert.equal(await abonne(eP, P), true, 'l’expéditeur n’est pas prévenu');
  // L'organisateur a abonné son téléphone : un écrit pour lui le prévient, pas les autres.
  const eO = adresse(), sans = { p_jeton: null, p_peluche: null, p_secret: null };
  const chezOrganisateur = async () => (await rpc(page, 'push_etat', { p_endpoint: eO, ...sans }, moi)).data;
  await rpc(page, 'push_abonner', { p_endpoint: eO, ...cle, ...sans }, moi);
  assert.equal(await chezOrganisateur(), true);
  await envoyer(M, 'proche', 'Bonjour Papi', papi.id);
  await pause(6000);
  assert.equal(await chezOrganisateur(), true, 'un écrit entre membres ne le prévient pas');
  await envoyer(M, 'parent', 'Bonjour Sam');
  let partiO = false;
  for (const fin = Date.now() + 12000; Date.now() < fin && !partiO; await pause(700)) partiO = (await chezOrganisateur()) === false;
  assert.equal(partiO, true, 'vers l’organisateur');
});

test('autocollants : seuls les identifiants connus ; la sorte se lit dans le fil et dans la liste', async () => {
  const autocollant = (acces, vers, quoi, proche = null) => E('ecrit_envoyer', acces, { p_vers: vers, p_texte: quoi, p_vers_proche: proche, p_sorte: 'autocollant' });
  assert.ok((await autocollant(L, 'proche', 'coucou', mamie.id)).status < 300);
  assert.equal((await autocollant(L, 'proche', 'pas-un-autocollant', mamie.id)).data.code, '22023');
  assert.equal((await autocollant(L, 'proche', '<img src=x>', mamie.id)).data.code, '22023');
  assert.equal((await E('ecrit_envoyer', M, { p_vers: 'peluche', p_texte: 'coucou', p_sorte: 'video' })).data.code, '22023');
  await envoyer(M, 'peluche', 'coucou');
  assert.deepEqual((await lire(M, 'peluche')).messages.map((m) => [m.sorte, m.texte, m.a_moi]), [['texte', 'coucou', true], ['autocollant', 'coucou', false]]);
  assert.equal((await conversation(L, 'proche', mamie.id)).dernier.sorte, 'texte');
  assert.equal((await enfant(mamie.id)).messages[1].sorte, 'autocollant');
});

test('réagir : seul le destinataire pose un signe, connu ; il se lit des deux côtés et dans la liste ; on le change, on le retire', async () => {
  const reagir = (acces, ecrit, signe) => E('ecrit_reagir', acces, { p_id: ecrit, p_signe: signe });
  const ecrit = (await envoyer(M, 'peluche', 'Je pense à toi.')).data.id;
  assert.equal((await reagir(M, ecrit, 'coeur')).data.code, 'P0002', 'pas sur son propre écrit');
  assert.equal((await reagir(P, ecrit, 'coeur')).data.code, 'P0002', 'pas sur l’écrit de deux autres');
  assert.equal((await reagir(O, ecrit, 'coeur')).data.code, 'P0002', 'l’organisateur relit, il ne réagit pas à la place de l’enfant');
  assert.equal((await reagir(L, ecrit, 'pouce')).data.code, '22023');
  assert.equal((await conversation(M, 'peluche')).reaction, null);
  await ecouter(page, canalProche(mamie.jeton));
  assert.ok((await reagir(L, ecrit, 'coeur')).status < 300);
  assert.ok(await attendre(page, canalProche(mamie.jeton), 'ecrit'), 'l’expéditeur est prévenu en direct');
  assert.equal((await lire(M, 'peluche')).messages[0].reaction, 'coeur');
  assert.equal((await lire(L, 'proche', mamie.id)).messages[0].reaction, 'coeur');
  assert.equal((await enfant(mamie.id)).messages[0].reaction, 'coeur');
  const vue = (await conversation(M, 'peluche')).reaction;
  assert.deepEqual([vue.signe, vue.ecrit], ['coeur', ecrit]);
  assert.equal((await conversation(L, 'proche', mamie.id)).reaction, null, 'la réaction n’est annoncée qu’à l’auteur de l’écrit');
  await reagir(L, ecrit, 'rire');
  assert.equal((await lire(M, 'peluche')).messages[0].reaction, 'rire');
  await reagir(L, ecrit, null);
  assert.equal((await lire(M, 'peluche')).messages[0].reaction, null);
  assert.equal((await conversation(M, 'peluche')).reaction, null);
  // Messages entre membres coupés : plus de signe non plus.
  const entreMembres = (await envoyer(M, 'proche', 'Salut Papi', papi.id)).data.id;
  await rpc(page, 'cercle_reglages', { p_appels_membres: false }, moi);
  assert.equal((await reagir(P, entreMembres, 'bravo')).data.code, '42501');
  await rpc(page, 'cercle_reglages', { p_appels_membres: true }, moi);
});
