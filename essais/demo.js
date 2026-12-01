// Prépare le cercle de démonstration et écrit une page à ouvrir sur l'ordinateur : trois QR codes (la peluche,
// Mamie, Papa). On en scanne un avec chaque appareil, sans compte ni e-mail, et on peut s'appeler tout de suite.
//
//   node essais/demo.js <adresse du site> <fichier.html à écrire>
//
// Chaque lancement refait le cercle : les anciens liens cessent de marcher, de nouveaux sont écrits dans la page.
// Cette page contient les liens d'accès du cercle de démonstration : elle reste sur l'ordinateur, hors du dépôt.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { URL_SERVEUR, CLE, env } = require('./outils');

const SITE = (process.argv[2] || '').replace(/\/?$/, '/');
const SORTIE = process.argv[3];
const COMPTE = 'demo@essais.beyabears.invalid';
if (!/^https?:\/\//.test(SITE) || !SORTIE) { console.error('Usage : node essais/demo.js <adresse du site> <fichier.html>'); process.exit(2); }

async function appel(chemin, corps, jeton) {
  const r = await fetch(URL_SERVEUR + chemin, { method: 'POST', headers: { apikey: CLE, Authorization: `Bearer ${jeton || CLE}`, 'Content-Type': 'application/json' }, body: JSON.stringify(corps) });
  const texte = await r.text();
  if (!r.ok) throw new Error(`${chemin} → ${r.status}`);
  return texte ? JSON.parse(texte) : null;
}
const QR = vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'beyabears', 'qr.js'), 'utf8') + '; QR');
function qr(texte) {
  const q = new QR(-1, 1);
  q.addData(texte);
  q.make();
  const n = q.getModuleCount();
  let trace = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) trace += `M${c + 2} ${r + 2}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n + 4} ${n + 4}" shape-rendering="crispEdges" role="img"><rect width="100%" height="100%" fill="#fff"/><path fill="#000" d="${trace}"/></svg>`;
}

(async () => {
  const jeton = (await appel('/auth/v1/token?grant_type=password', { email: COMPTE, password: env.ESSAI_MDP })).access_token;
  const rpc = (nom, args = {}) => appel('/rest/v1/rpc/' + nom, args, jeton);
  const cercle = await rpc('ma_famille', { p_prenom_parent: 'Maman', p_prenom_enfant: 'Lina' });
  for (const p of cercle.proches || []) await rpc('retirer_proche', { p_id: p.id });
  for (const p of cercle.peluches || []) await rpc('retirer_peluche', { p_id: p.id });
  await rpc('cercle_reglages', { p_appels_membres: true });
  const mamie = await rpc('ajouter_proche', { p_prenom: 'Mamie' });
  const papa = await rpc('ajouter_proche', { p_prenom: 'Papa' });
  const peluche = await rpc('designer_peluche', { p_id: crypto.randomUUID(), p_nom: 'BeyaBear’s' });
  const cartes = [
    ['1', 'La peluche', 'Sur la tablette ou le téléphone qui joue la peluche de Lina.', `${SITE}?app=1#peluche=${peluche.id}.${encodeURIComponent(peluche.secret)}`],
    ['2', 'Mamie', 'Sur un deuxième téléphone : celui de Mamie.', `${SITE}?proche=${mamie.jeton}`],
    ['3', 'Papa', 'Sur un troisième appareil, si vous en avez un.', `${SITE}?proche=${papa.jeton}`],
  ];
  const page = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Démonstration BeyaBear’s</title>
<style>
  body { margin: 0; padding: 28px 20px 48px; font: 18px/1.5 -apple-system, "Segoe UI", Roboto, Arial, sans-serif; background: #f3f7ff; color: #081c50; }
  h1 { margin: 0 0 6px; font-size: 1.9rem; } .intro { margin: 0 0 22px; color: #3b4d7c; max-width: 760px; }
  .cartes { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 18px; max-width: 1040px; }
  .carte { background: #fff; border-radius: 24px; padding: 20px; box-shadow: 0 12px 40px rgba(8, 28, 80, .1); }
  .carte h2 { margin: 0 0 4px; font-size: 1.4rem; } .carte h2 span { display: inline-grid; place-items: center; width: 34px; height: 34px; margin-right: 8px; border-radius: 50%; background: #1464e6; color: #fff; font-size: 1.1rem; }
  .carte p { margin: 0 0 12px; color: #3b4d7c; } .carte svg { display: block; width: 100%; max-width: 280px; margin: 0 auto 14px; border-radius: 12px; }
  .carte a { display: block; text-align: center; padding: 14px; border-radius: 16px; background: #1464e6; color: #fff; font-weight: 700; text-decoration: none; }
  ol { max-width: 760px; margin: 26px 0 0; padding-left: 24px; } li { margin: 6px 0; } .note { max-width: 760px; margin-top: 18px; color: #55668c; font-size: .95rem; }
</style>
<h1>Démonstration BeyaBear’s</h1>
<p class="intro">Un appareil par carte. Scannez le QR code avec l’appareil photo (ou touchez le bouton si cette page est ouverte sur l’appareil lui-même). Aucun compte, aucun e-mail.</p>
<div class="cartes">${cartes.map(([n, nom, ou, lien]) => `<div class="carte"><h2><span>${n}</span>${nom}</h2><p>${ou}</p>${qr(lien)}<a href="${lien.replace(/&/g, '&amp;')}">Ouvrir « ${nom} » ici</a></div>`).join('')}</div>
<ol>
  <li>Sur chaque appareil, acceptez la caméra et le micro quand le navigateur le demande, et gardez la page ouverte.</li>
  <li>Sur la peluche : touchez l’œil, puis « Appels », puis « Mamie ». Le téléphone de Mamie sonne ; elle répond, son visage apparaît dans l’œil.</li>
  <li>Dans l’autre sens : sur le téléphone de Mamie, touchez « Appeler BeyaBear’s ». La peluche sonne.</li>
  <li>Toutes les applications (photo, vidéos, météo, jeux, histoires…) s’ouvrent depuis l’œil de la peluche.</li>
</ol>
<p class="note">Sur iPhone, ouvrez les liens dans Safari. Le cercle de démonstration est au Club : le Fil, les messages vidéo et l’appel à plusieurs sont ouverts. Préparé le ${new Date().toLocaleString('fr-FR')} pour ${SITE}</p>
</html>`;
  fs.writeFileSync(SORTIE, page);
  console.log('Page de démonstration écrite :', SORTIE, '· cercle de Lina : Mamie, Papa, une peluche.');
})().catch((e) => { console.error('ÉCHEC :', e.message); process.exit(1); });
