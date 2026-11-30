const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { demarrer, pageVide, rpc, vider, sessionParent, filRpc, fonctionVideos, envoyerVideo, ecouter, attendre, env, pause } = require('./outils');

// Beya Vidéos, côté serveur : le catalogue, les vidéos de famille, qui voit quoi.
// ESSAI_CLUB_DEJA=1 : la famille d'essai n° 1 est au Club (ajouter une vidéo de famille en dépend).
// ESSAI_FONDATEUR=1 : le compte d'essai n° 1 est désigné fondateur, le temps de l'essai (table beya.fondateurs).
let banc, page, moi, autre, mamie, peluche, M, L, O;
const id = () => crypto.randomUUID();
before(async () => {
  banc = await demarrer();
  page = await pageVide(banc.navigateur);
  moi = (await sessionParent(page, 1)).access_token;
  autre = (await sessionParent(page, 2)).access_token;
  O = { parent: moi };
});
beforeEach(async () => {
  await vider(page, moi);
  await vider(page, autre);
  await rpc(page, 'ma_famille', { p_prenom_parent: 'Sam', p_prenom_enfant: 'Lina' }, moi);
  await rpc(page, 'ma_famille', { p_prenom_parent: 'Alex', p_prenom_enfant: 'Noé' }, autre);
  mamie = (await rpc(page, 'ajouter_proche', { p_prenom: 'Mamie' }, moi)).data;
  peluche = (await rpc(page, 'designer_peluche', { p_id: id(), p_nom: 'BeyaBear’s' }, moi)).data;
  M = { jeton: mamie.jeton };
  L = { peluche: peluche.id, secret: peluche.secret };
  peluche.canal = (await rpc(page, 'peluche_etat', { p_id: peluche.id, p_secret: peluche.secret })).data.canal;
});
after(async () => {
  await vider(page, moi);
  await vider(page, autre);
  await banc.fermer();
});
const liste = async (acces) => (await fonctionVideos(page, acces, { action: 'liste' })).data;
const catalogue = (fiche) => fiche.videos.filter((v) => !v.famille);
const clips = (fiche) => catalogue(fiche).filter((v) => /^clips\/[a-z]+\.mp4$/.test(v.url));

test('le catalogue : visible sans compte, par la peluche, un membre et l’organisateur ; aucun chemin de fichier ne sort', async () => {
  const visiteur = await liste({});
  assert.equal(visiteur.role, 'visiteur');
  assert.equal(clips(visiteur).length, 7, 'les sept clips livrés avec l’application');
  const clip = clips(visiteur)[0];
  assert.deepEqual([clip.sorte, clip.rayon, clip.duree_s, clip.famille, 'chemin' in clip, 'vignette' in clip], ['courte', 'decouvertes', 15, false, false, false]);
  assert.match(clip.image, /^clips\/[a-z]+\.jpg$/);
  for (const [acces, role] of [[L, 'peluche'], [M, 'proche'], [O, 'parent']]) {
    const f = await liste(acces);
    assert.equal(f.role, role);
    assert.equal(clips(f).length, 7);
    assert.equal(f.fondateur, role === 'parent' && Boolean(env.ESSAI_FONDATEUR));
  }
  assert.equal((await fonctionVideos(page, { jeton: 'f'.repeat(64) }, { action: 'liste' })).status, 403, 'un lien retiré ne donne pas le catalogue en douce');
});

test('ajouter et retirer : réservés à l’organisateur connecté ; les autres sont refusés', async () => {
  for (const acces of [{}, M, L]) {
    assert.equal((await fonctionVideos(page, acces, { action: 'deposer', titre: 'x', duree: 10, poids: 1000, type: 'video/mp4' })).status, 403);
    assert.equal((await fonctionVideos(page, acces, { action: 'retirer', id: id() })).status, 403);
  }
  assert.equal((await fonctionVideos(page, { parent: autre }, { action: 'deposer', titre: 'x', duree: 10, poids: 1000, type: 'video/mp4' })).status, 402, 'hors Club');
  if (!env.ESSAI_FONDATEUR) assert.equal((await fonctionVideos(page, O, { action: 'deposer', titre: 'x', duree: 10, poids: 1000, type: 'video/mp4', catalogue: true, rayon: 'comptines' })).status, 403, 'le catalogue est réservé au fondateur');
  assert.equal((await fonctionVideos(page, { parent: autre }, { action: 'deposer', titre: 'x', duree: 10, poids: 1000, type: 'video/mp4', catalogue: true, rayon: 'comptines' })).status, 403);
  assert.ok((await rpc(page, 'video_masquer', { p_id: id(), p_masquer: true })).status >= 400, 'sans session : pas de masque');
  assert.ok((await rpc(page, 'videos_regler', { p_minutes: 30 })).status >= 400);
});

test('masquer une vidéo du catalogue, cœur de l’enfant, temps par jour : chacun dans son cercle', async () => {
  const clip = clips(await liste(L))[0];
  // Le cœur de l'enfant.
  assert.ok((await filRpc(page, 'video_coeur', L, { p_id: clip.id, p_oui: true })).status < 300);
  assert.equal((await liste(L)).videos.find((v) => v.id === clip.id).coeur, true);
  assert.equal((await liste({ parent: autre })).videos.find((v) => v.id === clip.id).coeur, false, 'pas dans un autre cercle');
  assert.equal((await filRpc(page, 'video_coeur', L, { p_id: id(), p_oui: true })).data.code, 'P0002');
  // L'organisateur masque : l'enfant ne la voit plus (et son cœur part), l'organisateur la voit marquée, les autres cercles la gardent.
  await ecouter(page, peluche.canal);
  await pause(1500);
  assert.ok((await rpc(page, 'video_masquer', { p_id: clip.id, p_masquer: true }, moi)).status < 300);
  assert.ok(await attendre(page, peluche.canal, 'videos'), 'la peluche est prévenue en direct');
  assert.equal((await liste(L)).videos.some((v) => v.id === clip.id), false);
  assert.equal((await liste(M)).videos.some((v) => v.id === clip.id), false);
  assert.equal((await liste(O)).videos.find((v) => v.id === clip.id).masquee, true);
  assert.equal(clips(await liste({ parent: autre })).length, 7);
  assert.equal((await filRpc(page, 'video_coeur', L, { p_id: clip.id, p_oui: true })).data.code, 'P0002', 'pas de cœur sur une vidéo masquée');
  await rpc(page, 'video_masquer', { p_id: clip.id, p_masquer: false }, moi);
  const rendue = (await liste(L)).videos.find((v) => v.id === clip.id);
  assert.deepEqual([Boolean(rendue), rendue.coeur], [true, false]);
  // Le temps par jour.
  assert.equal((await liste(L)).minutes, null);
  assert.equal((await rpc(page, 'videos_regler', { p_minutes: 3 }, moi)).data.code, '22023');
  assert.ok((await rpc(page, 'videos_regler', { p_minutes: 30 }, moi)).status < 300);
  assert.equal((await liste(L)).minutes, 30);
  assert.equal((await liste({ parent: autre })).minutes, null);
});

test('vidéo de famille (Club) : déposée puis confirmée, vue du seul cercle, par une adresse signée ; retirée, elle disparaît pour tous', { skip: !env.ESSAI_CLUB_DEJA }, async () => {
  assert.equal((await fonctionVideos(page, O, { action: 'deposer', titre: 'x', duree: 10, poids: 1000, type: 'video/avi' })).status, 400);
  assert.equal((await fonctionVideos(page, O, { action: 'deposer', titre: '', duree: 10, poids: 1000, type: 'video/mp4' })).status, 400);
  assert.equal((await fonctionVideos(page, O, { action: 'deposer', titre: 'x', duree: 10, poids: 60 * 1024 * 1024, type: 'video/mp4' })).status, 400);
  const sans = await fonctionVideos(page, O, { action: 'deposer', titre: 'Jamais déposée', duree: 10, poids: 1000, type: 'video/mp4' });
  assert.equal((await rpc(page, 'video_confirmer', { p_id: sans.data.id }, moi)).data.code, 'P0002');
  assert.equal((await liste(L)).videos.some((v) => v.titre === 'Jamais déposée'), false, 'une vidéo non déposée reste invisible');
  // Cet envoi-là est terminé puis retiré, pour ne pas occuper une place d'envoi en cours pendant deux heures.
  await page.evaluate(async ({ url, site }) => fetch(url, { method: 'PUT', headers: { 'Content-Type': 'video/mp4', 'x-upsert': 'false' }, body: await (await fetch(site + '/clips/ballon.mp4')).blob() }), { url: sans.data.envoi, site: 'http://127.0.0.1:8765' });
  assert.ok((await rpc(page, 'video_confirmer', { p_id: sans.data.id }, moi)).status < 300);
  assert.equal((await fonctionVideos(page, O, { action: 'retirer', id: sans.data.id })).status, 200);
  await ecouter(page, peluche.canal);
  await pause(1500);
  const courte = await envoyerVideo(page, moi, { titre: 'Lina à la plage', duree: 15 });
  assert.ok(courte.status < 300);
  assert.ok(await attendre(page, peluche.canal, 'videos'));
  const longue = await envoyerVideo(page, moi, { titre: 'Le spectacle de l’école', duree: 150 });
  const pose = await envoyerVideo(page, moi, { titre: 'Pas à lui', confirmer: false });
  assert.equal((await rpc(page, 'video_confirmer', { p_id: pose.id }, autre)).data.code, 'P0002', 'un autre organisateur ne confirme pas mon dépôt');
  assert.equal((await fonctionVideos(page, O, { action: 'retirer', id: pose.id })).status, 403, 'un envoi non terminé ne se retire pas : son adresse de dépôt vit encore');
  // La place de la vignette n'accepte qu'une petite image : une vidéo y est refusée par le stockage.
  assert.ok(await page.evaluate(async ({ url, site }) => (await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'video/mp4', 'x-upsert': 'true' }, body: await (await fetch(site + '/clips/ballon.mp4')).blob() })).status, { url: pose.vignette, site: 'http://127.0.0.1:8765' }) >= 400);
  // (Trois envois en cours au plus par cercle : vérifié à la main, car un envoi abandonné occupe sa place deux heures.)
  assert.ok((await rpc(page, 'video_confirmer', { p_id: pose.id }, moi)).status < 300);
  assert.equal((await fonctionVideos(page, O, { action: 'retirer', id: pose.id })).status, 200);
  for (const acces of [L, M, O]) {
    const f = (await liste(acces)).videos.filter((v) => v.famille);
    assert.deepEqual(f.map((v) => [v.titre, v.sorte]).sort(), [['Le spectacle de l’école', 'longue'], ['Lina à la plage', 'courte']]);
    assert.match(f[0].url, /^https:\/\/.+\/storage\/v1\/object\/sign\/videos\/.+token=/);
    assert.match(f[0].image, /\/object\/sign\/vignettes\/.+token=/);
    assert.equal('chemin' in f[0], false);
  }
  assert.equal((await liste({ parent: autre })).videos.some((v) => v.famille), false, 'un autre cercle ne voit rien');
  const adresse = (await liste(L)).videos.find((v) => v.id === courte.id).url;
  assert.equal(await page.evaluate(async (u) => (await fetch(u, { headers: { Range: 'bytes=0-99' } })).status, adresse), 206, 'la vidéo se lit par morceaux');
  assert.ok((await filRpc(page, 'video_coeur', L, { p_id: longue.id, p_oui: true })).status < 300);
  assert.equal((await rpc(page, 'video_masquer', { p_id: longue.id, p_masquer: true }, moi)).data.code, 'P0002', 'on ne masque que le catalogue ; une vidéo de famille se retire');
  assert.equal((await fonctionVideos(page, { parent: autre }, { action: 'retirer', id: courte.id })).status, 403);
  assert.equal((await fonctionVideos(page, O, { action: 'retirer', id: courte.id })).status, 200);
  assert.equal((await liste(L)).videos.some((v) => v.id === courte.id), false);
  // (L'adresse signée déjà délivrée peut rester servie un moment par le cache du réseau : on ne l'essaie pas ici.)
  assert.equal((await fonctionVideos(page, O, { action: 'retirer', id: courte.id })).status, 403, 'déjà retirée');
});

test('le catalogue (fondateur) : il ajoute une vidéo pour toutes les familles, puis la retire', { skip: !env.ESSAI_FONDATEUR }, async () => {
  assert.equal((await fonctionVideos(page, O, { action: 'deposer', titre: 'x', duree: 10, poids: 1000, type: 'video/mp4', catalogue: true, rayon: 'inconnu' })).status, 400);
  const v = await envoyerVideo(page, moi, { titre: 'La comptine de BeyaBear’s (essai)', duree: 90, catalogue: true, rayon: 'comptines' });
  assert.ok(v.status < 300);
  for (const acces of [{}, L, { parent: autre }]) {
    const vue = (await liste(acces)).videos.find((x) => x.id === v.id);
    assert.deepEqual([vue.titre, vue.sorte, vue.rayon, vue.famille], ['La comptine de BeyaBear’s (essai)', 'longue', 'comptines', false]);
    assert.match(vue.url, /token=/);
  }
  assert.equal((await fonctionVideos(page, { parent: autre }, { action: 'retirer', id: v.id })).status, 403, 'un organisateur ordinaire ne retire rien du catalogue');
  assert.equal((await fonctionVideos(page, O, { action: 'retirer', id: v.id })).status, 200);
  assert.equal((await liste({})).videos.some((x) => x.id === v.id), false);
});
