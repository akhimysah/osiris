// Outils communs aux essais : serveur local, navigateur, appels au serveur BeyaBear's (Supabase).
// Les requêtes partent d'une page du navigateur : c'est lui qui sait traverser le proxy de la session.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const URL_SERVEUR = 'https://bhvnhgyutxtbfydersda.supabase.co';
const CLE = 'sb_publishable_fQan965S462Bf8FpnAzE1A_AMsAXEfH';
const LOCAL = 'http://127.0.0.1:8765';

const env = {};
try {
  for (const ligne of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split('\n')) {
    const m = ligne.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) env[m[1]] = m[2];
  }
} catch {}
const EMAILS = [env.ESSAI_EMAIL, env.ESSAI_EMAIL_2, env.ESSAI_EMAIL_3, env.ESSAI_EMAIL_4, env.ESSAI_EMAIL_5];

let serveur = null;
async function demarrer() {
  const repond = () => fetch(LOCAL + '/index.html').then((r) => r.ok, () => false);
  if (!(await repond())) {
    serveur = spawn('python3', ['-m', 'http.server', '8765', '--bind', '127.0.0.1', '-d', path.join(__dirname, '..', 'beyabears')], { stdio: 'ignore' });
    for (let i = 0; i < 50 && !(await repond()); i++) await new Promise((r) => setTimeout(r, 100));
  }
  const navigateur = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
  return {
    navigateur,
    async fermer() {
      await navigateur.close();
      serveur?.kill();
      serveur = null;
    },
  };
}

// Page vide servie sur l'adresse locale : pour parler au serveur sans charger l'application.
async function pageVide(navigateur) {
  const contexte = await navigateur.newContext();
  const page = await contexte.newPage();
  await page.route('**/vide', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>vide</title>' }));
  await page.goto(LOCAL + '/vide');
  return page;
}
async function ouvrirPage(navigateur, chemin = '/?app=1', langue = 'fr-FR') {
  const contexte = await navigateur.newContext({ locale: langue, permissions: ['camera', 'microphone'], viewport: { width: 390, height: 800 } });
  const page = await contexte.newPage();
  page.setDefaultTimeout(10000);
  await page.goto(LOCAL + chemin);
  return page;
}

function requete(page, chemin, { methode = 'POST', corps, jeton = null } = {}) {
  return page.evaluate(
    async ({ url, cle, methode, corps, jeton }) => {
      const r = await fetch(url, {
        method: methode,
        headers: { apikey: cle, Authorization: `Bearer ${jeton || cle}`, 'Content-Type': 'application/json' },
        body: corps === undefined ? undefined : JSON.stringify(corps),
      });
      const texte = await r.text();
      let data = null;
      try { data = texte ? JSON.parse(texte) : null; } catch { data = texte; }
      return { status: r.status, data };
    },
    { url: URL_SERVEUR + chemin, cle: CLE, methode, corps, jeton },
  );
}
const rpc = (page, nom, args = {}, jeton = null) => requete(page, `/rest/v1/rpc/${nom}`, { corps: args, jeton });

// Connexion du parent d'essai n° 1, 2 ou 3 par mot de passe : un essai ne peut pas lire un e-mail.
async function connecterParent(page, numero = 1) {
  const r = await requete(page, '/auth/v1/token?grant_type=password', { corps: { email: EMAILS[numero - 1], password: env.ESSAI_MDP } });
  if (r.status !== 200) throw new Error(`Parent d’essai ${numero} introuvable (${r.status}) : voir essais/LISEZMOI.md`);
  return r.data.access_token;
}
// Simule l'envoi du code et sa vérification : le code 123456 ouvre la session donnée, tout autre est refusé.
async function simulerCode(page, session, { envoi = 200 } = {}) {
  const etat = { envois: 0 };
  await page.route('**/auth/v1/otp*', (route) => {
    etat.envois++;
    return envoi === 200
      ? route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
      : route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ code: 429, error_code: 'over_email_send_rate_limit', msg: 'email rate limit exceeded' }) });
  });
  await page.route('**/auth/v1/verify*', (route) =>
    route.request().postDataJSON().token === '123456'
      ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) })
      : route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' }) }));
  return etat;
}
const sessionParent = async (page, numero = 1) => (await requete(page, '/auth/v1/token?grant_type=password', { corps: { email: EMAILS[numero - 1], password: env.ESSAI_MDP } })).data;
// Remet la famille du parent à vide sans supprimer son compte.
async function vider(page, jeton) {
  const { data } = await rpc(page, 'ma_famille', {}, jeton);
  // Le Fil : les publications de l'organisateur et de la peluche ne partent pas avec les proches.
  for (let i = 0; i < 6; i++) {
    const fil = (await requete(page, '/functions/v1/messages', { corps: { action: 'fil' }, jeton })).data;
    if (!fil?.publications?.length) break;
    for (const p of fil.publications) await rpc(page, 'fil_supprimer', { p_id: p.id }, jeton);
  }
  await rpc(page, 'fil_regler', { p_publier: 'tous' }, jeton);
  await rpc(page, 'cercle_reglages', { p_appels_membres: true }, jeton);
  for (const p of data?.proches || []) await rpc(page, 'retirer_proche', { p_id: p.id }, jeton);
  for (const p of data?.peluches || []) await rpc(page, 'retirer_peluche', { p_id: p.id }, jeton);
  // Messages : les écrits entre l'organisateur et la peluche ne partent pas avec les proches.
  for (let i = 0; i < 6; i++) {
    const fil = (await rpc(page, 'ecrits_lire', { p_avec: 'peluche' }, jeton)).data;
    if (!fil?.messages?.length) break;
    for (const m of fil.messages) await rpc(page, 'ecrit_supprimer', { p_id: m.id }, jeton);
  }
  // Beya Vidéos : les vidéos de famille, les masques, les cœurs et le temps par jour.
  const videos = (await requete(page, '/functions/v1/videos', { corps: { action: 'liste' }, jeton })).data?.videos || [];
  for (const v of videos) {
    if (v.famille) await requete(page, '/functions/v1/videos', { corps: { action: 'retirer', id: v.id }, jeton });
    if (v.masquee) await rpc(page, 'video_masquer', { p_id: v.id, p_masquer: false }, jeton);
    if (v.coeur) await rpc(page, 'video_coeur', { p_id: v.id, p_oui: false, p_jeton: null, p_peluche: null, p_secret: null }, jeton);
  }
  await rpc(page, 'videos_regler', { p_minutes: null }, jeton);
}


// ---------- Canaux en direct ----------
const crypto = require('node:crypto');
const sha256hex = (texte) => crypto.createHash('sha256').update(texte, 'utf8').digest('hex');
const canalProche = (jeton) => 'beya-' + sha256hex('canal:' + sha256hex(jeton));
const canalAppel = (appel) => 'beya-appel-' + appel;
// Abonne la page à un canal public et garde les messages reçus ; rend quand l'abonnement est actif.
async function ecouter(page, canal) {
  if (!(await page.evaluate(() => typeof supabase !== 'undefined'))) await page.addScriptTag({ path: path.join(__dirname, '..', 'beyabears', 'supabase.js') });
  await page.evaluate(
    ({ url, cle, canal }) =>
      new Promise((resolve, reject) => {
        window.__sb ??= supabase.createClient(url, cle, { auth: { persistSession: false } });
        window.__recus ??= {};
        // Déjà abonné : on repart d'une liste vide, sans s'abonner deux fois.
        if (window.__recus[canal]) return resolve(void (window.__recus[canal].length = 0));
        window.__recus[canal] = [];
        window.__sb
          .channel(canal)
          .on('broadcast', { event: '*' }, (m) => window.__recus[canal].push({ type: m.event, ...m.payload }))
          .subscribe((etat) => (etat === 'SUBSCRIBED' ? resolve() : etat === 'CHANNEL_ERROR' || etat === 'TIMED_OUT' ? reject(new Error(etat)) : null));
      }),
    { url: URL_SERVEUR, cle: CLE, canal },
  );
}
// Le premier message de ce type reçu sur le canal, ou null après le délai.
async function attendre(page, canal, type, delai = 6000) {
  try {
    const h = await page.waitForFunction(({ canal, type }) => window.__recus?.[canal]?.find((m) => m.type === type) || null, { canal, type }, { timeout: delai });
    return await h.jsonValue();
  } catch {
    return null;
  }
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Messages ----------
// acces : { jeton } pour un proche, { peluche, secret } pour une peluche, { parent: jetonDeSession } pour un parent.
const corpsAcces = (acces) => ({ jeton: acces.jeton, peluche: acces.peluche, secret: acces.secret });
const argsAcces = (acces) => ({ p_jeton: acces.jeton ?? null, p_peluche: acces.peluche ?? null, p_secret: acces.secret ?? null });
// La fonction « ecrits » du serveur (photos, traduction de Messages).
const fonctionEcrits = (page, acces, corps) => requete(page, '/functions/v1/ecrits', { corps: { ...corps, ...corpsAcces(acces) }, jeton: acces.parent || null });
// Une petite photo, fabriquée dans la page, déposée puis confirmée. Rend la réponse de la première étape qui échoue, ou { status, id }.
async function envoyerPhoto(page, acces, vers, proche = null, { type = 'image/jpeg', confirmer = true } = {}) {
  const depot = await fonctionEcrits(page, acces, { action: 'photo-deposer', vers, vers_proche: proche, poids: 5000, type });
  if (depot.status !== 200) return depot;
  const pose = await page.evaluate(async ({ url, type }) => {
    const toile = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
    const c = toile.getContext('2d'); c.fillStyle = '#2e8bff'; c.fillRect(0, 0, 64, 64); c.fillStyle = '#fff'; c.fillRect(16, 16, 32, 32);
    const image = await new Promise((fait) => toile.toBlob(fait, type, 0.8));
    return (await fetch(url, { method: 'PUT', headers: { 'Content-Type': type, 'x-upsert': 'false' }, body: image })).status;
  }, { url: depot.data.envoi.url, type });
  if (pose >= 300) return { status: pose, data: null };
  if (!confirmer) return { status: 200, id: depot.data.id };
  const fin = await rpc(page, 'ecrit_photo_confirmer', { p_id: depot.data.id, ...argsAcces(acces) }, acces.parent || null);
  return { ...fin, id: depot.data.id };
}
// La fonction « videos » du serveur (Beya Vidéos).
const fonctionVideos = (page, acces, corps) => requete(page, '/functions/v1/videos', { corps: { ...corps, ...corpsAcces(acces) }, jeton: acces.parent || null });
// Dépose un vrai clip (pris dans le site), sa vignette, puis confirme. Rend la réponse de la première étape qui échoue, ou { status, id }.
async function envoyerVideo(page, parent, { titre = 'Vidéo d’essai', duree = 15, catalogue = false, rayon = null, type = 'video/mp4', confirmer = true } = {}) {
  const depot = await fonctionVideos(page, { parent }, { action: 'deposer', titre, duree, poids: 900000, type, catalogue, rayon });
  if (depot.status !== 200) return depot;
  const pose = await page.evaluate(async ({ envoi, vignette, type, site }) => {
    const clip = await (await fetch(site + '/clips/ballon.mp4')).blob(), image = await (await fetch(site + '/clips/ballon.jpg')).blob();
    const a = await fetch(envoi, { method: 'PUT', headers: { 'Content-Type': type, 'x-upsert': 'false' }, body: clip });
    const b = await fetch(vignette, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg', 'x-upsert': 'false' }, body: image });
    return Math.max(a.status, b.status);
  }, { envoi: depot.data.envoi, vignette: depot.data.vignette, type, site: LOCAL });
  if (pose >= 300) return { status: pose, data: null };
  if (!confirmer) return { status: 200, id: depot.data.id, vignette: depot.data.vignette };
  const fin = await rpc(page, 'video_confirmer', { p_id: depot.data.id }, parent);
  return { ...fin, id: depot.data.id };
}
const fonctionMessages = (page, acces, corps) => requete(page, '/functions/v1/messages', { corps: { ...corps, ...corpsAcces(acces) }, jeton: acces.parent || null });
// Prépare, dépose le fichier et confirme. Rend { status, data, id } de la première étape qui échoue, ou de la confirmation.
async function envoyerMessage(page, acces, { sorte = 'video', duree = 5, type = 'video/webm', octets = 2000, poids = null, proche = null, confirmer = true, deposer = true } = {}) {
  const r = await fonctionMessages(page, acces, { action: 'envoyer', sorte, duree, poids: poids ?? octets, type, proche });
  if (r.status !== 200) return r;
  if (deposer) {
    const depot = await page.evaluate(async ({ url, type, octets }) => {
      const corps = new Uint8Array(octets).map((_, i) => (i * 7 + 3) % 251);
      const reponse = await fetch(url, { method: 'PUT', headers: { 'Content-Type': type, 'x-upsert': 'false' }, body: corps });
      return { status: reponse.status, texte: (await reponse.text()).slice(0, 200) };
    }, { url: r.data.envoi.url, type, octets });
    if (depot.status >= 300) return { status: depot.status, data: depot.texte, id: r.data.id };
  }
  if (!confirmer) return { ...r, id: r.data.id };
  const c = await rpc(page, 'message_confirmer', { p_id: r.data.id, ...argsAcces(acces) }, acces.parent || null);
  return { ...c, id: r.data.id };
}
// ---------- Le Fil ----------
// Publie une photo (par défaut) ou une vidéo : prépare, dépose, confirme. Rend la première étape qui échoue, ou la confirmation.
async function publier(page, acces, { sorte = 'photo', duree = sorte === 'video' ? 5 : undefined, type = sorte === 'video' ? 'video/webm' : 'image/jpeg', octets = 1500, poids = null, legende = '', confirmer = true, deposer = true, typeDepot = type } = {}) {
  const r = await fonctionMessages(page, acces, { action: 'fil-publier', sorte, duree, poids: poids ?? octets, type, legende });
  if (r.status !== 200) return r;
  if (deposer) {
    const depot = await page.evaluate(async ({ url, type, octets }) => {
      const corps = new Uint8Array(octets).map((_, i) => (i * 5 + 1) % 251);
      const reponse = await fetch(url, { method: 'PUT', headers: { 'Content-Type': type, 'x-upsert': 'false' }, body: corps });
      return { status: reponse.status, texte: (await reponse.text()).slice(0, 200) };
    }, { url: r.data.envoi.url, type: typeDepot, octets });
    if (depot.status >= 300) return { status: depot.status, data: depot.texte, id: r.data.id };
  }
  if (!confirmer) return { ...r, id: r.data.id };
  const c = await rpc(page, 'fil_confirmer', { p_id: r.data.id, ...argsAcces(acces) }, acces.parent || null);
  return { ...c, id: r.data.id };
}
const lireFil = async (page, acces, avant = undefined) => (await fonctionMessages(page, acces, { action: 'fil', avant })).data;
const filRpc = (page, nom, acces, args = {}) => rpc(page, nom, { ...args, ...argsAcces(acces) }, acces.parent || null);

const listerMessages = async (page, acces) => (await rpc(page, 'messages_liste', argsAcces(acces), acces.parent || null)).data;
// Lit un message : rend { status, octets, debut } (taille et premiers octets du fichier), ou le refus du serveur.
async function lireMessage(page, acces, id) {
  const r = await fonctionMessages(page, acces, { action: 'lire', id });
  if (r.status !== 200) return r;
  return page.evaluate(async (url) => {
    const reponse = await fetch(url);
    const octets = new Uint8Array(await reponse.arrayBuffer());
    return { status: reponse.status, octets: octets.length, debut: [...octets.slice(0, 4)], type: reponse.headers.get('content-type') };
  }, r.data.url);
}

// ---------- Club : événements Stripe d'essai ----------
// Le webhook accepte aussi un secret d'essai, gardé hors du dépôt (essais/.env) : il permet de vérifier la
// mécanique d'abonnement sans appeler Stripe.
// L'ordre des événements suit leur date : chaque événement d'essai est daté à la milliseconde, toujours après le précédent.
let dernier = 0;
const instant = () => (dernier = Math.max(dernier + 2, Date.now())) / 1000;
const signer = (secret, texte) => crypto.createHmac('sha256', secret).update(texte, 'utf8').digest('hex');
async function evenementStripe(page, type, objet, { secret = env.ESSAI_WEBHOOK, le = instant(), signature, horodatage, id } = {}) {
  const corps = JSON.stringify({ id: id || 'evt_essai_' + crypto.randomUUID(), type, created: le, data: { object: objet } });
  const t = horodatage ?? Math.floor(Date.now() / 1000);
  const entete = signature === undefined ? `t=${t},v1=${signer(secret, `${t}.${corps}`)}` : signature;
  return page.evaluate(async ({ url, cle, corps, entete }) => {
    const r = await fetch(url, { method: 'POST', headers: { apikey: cle, 'Content-Type': 'application/json', ...(entete ? { 'Stripe-Signature': entete } : {}) }, body: corps });
    return { status: r.status, data: await r.json().catch(() => null) };
  }, { url: URL_SERVEUR + '/functions/v1/club-webhook', cle: CLE, corps, entete });
}
const clientDe = (famille) => 'cus_essai_' + famille.replace(/-/g, '');
const abonnement = (famille, etat, plus = {}) => ({ id: 'sub_essai_' + famille.slice(0, 8), customer: clientDe(famille), status: etat, current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400, cancel_at_period_end: false, trial_end: null, ...plus });
// Fait de la famille du parent une famille membre (ou la met dans l'état Stripe donné), comme le ferait un paiement.
async function rendreMembre(page, jetonParent, etat = 'active', plus = {}) {
  const famille = (await rpc(page, 'ma_famille', {}, jetonParent)).data.id;
  await evenementStripe(page, 'checkout.session.completed', { mode: 'subscription', client_reference_id: famille, customer: clientDe(famille) });
  const r = await evenementStripe(page, 'customer.subscription.updated', abonnement(famille, etat, plus));
  if (r.status !== 200) throw new Error('webhook d’essai refusé : ' + JSON.stringify(r));
  return famille;
}
async function finClub(page, jetonParent) {
  const famille = (await rpc(page, 'ma_famille', {}, jetonParent)).data.id;
  await evenementStripe(page, 'checkout.session.completed', { mode: 'subscription', client_reference_id: famille, customer: clientDe(famille) });
  await evenementStripe(page, 'customer.subscription.deleted', abonnement(famille, 'canceled'));
  return famille;
}

module.exports = {
  publier, lireFil, filRpc,
  evenementStripe, rendreMembre, finClub, clientDe, abonnement, instant,
  fonctionMessages, envoyerMessage, listerMessages, lireMessage, argsAcces, fonctionEcrits, envoyerPhoto, fonctionVideos, envoyerVideo,
  simulerCode, sessionParent, sha256hex, canalProche, canalAppel, ecouter, attendre, pause, URL_SERVEUR, CLE, LOCAL, EMAILS, env, demarrer, pageVide, ouvrirPage, requete, rpc, connecterParent, vider };
