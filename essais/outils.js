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
const EMAILS = [env.ESSAI_EMAIL, env.ESSAI_EMAIL_2, env.ESSAI_EMAIL_3];

let serveur = null;
async function demarrer() {
  const repond = () => fetch(LOCAL + '/index.html').then((r) => r.ok, () => false);
  if (!(await repond())) {
    serveur = spawn('python3', ['-m', 'http.server', '8765', '--bind', '127.0.0.1', '-d', path.join(__dirname, '..', 'beyabears')], { stdio: 'ignore' });
    for (let i = 0; i < 50 && !(await repond()); i++) await new Promise((r) => setTimeout(r, 100));
  }
  const navigateur = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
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
async function ouvrirPage(navigateur, chemin = '/?app=1') {
  const contexte = await navigateur.newContext({ permissions: ['camera', 'microphone'], viewport: { width: 390, height: 800 } });
  const page = await contexte.newPage();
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
// Remet la famille du parent à vide sans supprimer son compte.
async function vider(page, jeton) {
  const { data } = await rpc(page, 'ma_famille', {}, jeton);
  for (const p of data?.proches || []) await rpc(page, 'retirer_proche', { p_id: p.id }, jeton);
  for (const p of data?.peluches || []) await rpc(page, 'retirer_peluche', { p_id: p.id }, jeton);
}

module.exports = { URL_SERVEUR, CLE, LOCAL, EMAILS, env, demarrer, pageVide, ouvrirPage, requete, rpc, connecterParent, vider };
