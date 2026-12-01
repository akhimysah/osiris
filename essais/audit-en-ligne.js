// Audit : rejoue les parcours d'un vrai utilisateur sur un site donné, avec un moteur donné, et relève toute erreur.
// node essais/audit-en-ligne.js <site> <chromium|webkit>
const { chromium, webkit, devices } = require('playwright');
const { demarrer, pageVide, rpc, vider, sessionParent, filRpc } = require('./outils');
const SITE = process.argv[2], MOTEUR = process.argv[3] || 'chromium';
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const constats = [];
const noter = (ou, quoi) => { constats.push(`${ou} : ${quoi}`); console.log('  ✗', ou, ':', String(quoi).slice(0, 260)); };
function ecouter(page, nom, etape) {
  page.on('pageerror', (e) => noter(`${nom} [${etape.v}]`, 'erreur JS : ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|ERR_|Failed to load resource/.test(m.text())) noter(`${nom} [${etape.v}]`, 'console : ' + m.text().slice(0, 200)); });
  page.on('response', (r) => { const u = r.url(); if (r.status() >= 400 && !/favicon/.test(u)) noter(`${nom} [${etape.v}]`, `réponse ${r.status()} ${u.replace(/[0-9a-f]{20,}/g, '…').slice(0, 140)}`); });
  page.on('requestfailed', (r) => { const u = r.url(); if (!/\.mp4|\.mp3|websocket/.test(u)) noter(`${nom} [${etape.v}]`, `requête échouée ${u.slice(0, 120)} (${r.failure()?.errorText})`); });
}
(async () => {
  const banc = await demarrer();
  const vide = await pageVide(banc.navigateur);
  const moi = (await sessionParent(vide, 1)).access_token;
  await vider(vide, moi);
  await rpc(vide, 'ma_famille', { p_prenom_parent: 'Sam', p_prenom_enfant: 'Lina' }, moi);
  const mamie = (await rpc(vide, 'ajouter_proche', { p_prenom: 'Mamie' }, moi)).data;
  const peluche = (await rpc(vide, 'designer_peluche', { p_id: crypto.randomUUID(), p_nom: 'BeyaBear’s' }, moi)).data;
  const nav = MOTEUR === 'webkit' ? await webkit.launch() : banc.navigateur;
  const profil = MOTEUR === 'webkit' ? { ...devices['iPhone 14'], locale: 'fr-FR' } : { viewport: { width: 390, height: 800 }, locale: 'fr-FR', permissions: ['camera', 'microphone'] };
  const contexte = () => nav.newContext(profil);
  console.log(`\n=== ${SITE} · ${MOTEUR} ===`);

  // 1. Visiteur : chaque application s'ouvre sans erreur.
  { const etape = { v: 'ouverture' }; const c = await contexte(), p = await c.newPage(); ecouter(p, 'visiteur', etape);
    await p.goto(SITE + '?app=1'); await pause(2500);
    const ids = await p.evaluate(() => APPS.map((a) => a[0]));
    for (const id of ids) { etape.v = id; await p.evaluate((x) => go(x), id).catch((e) => noter('visiteur [' + id + ']', 'go() a échoué : ' + e.message)); await pause(1100);
      const ecran = await p.evaluate(() => state.screen); if (ecran !== id && !['secure'].includes(ecran)) noter(`visiteur [${id}]`, `l’écran ouvert est « ${ecran} »`); }
    console.log('  1. visiteur : ' + ids.length + ' applications ouvertes'); await c.close(); }

  // 2. Connexion de l'organisateur par le lien de l'e-mail (simulé avec une vraie session du compte d'essai).
  { const etape = { v: 'lien' }; const s = await sessionParent(vide, 1); const c = await contexte(), p = await c.newPage(); ecouter(p, 'organisateur', etape);
    await p.goto(`${SITE}?app=1&go=call#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=${s.expires_in}&expires_at=${s.expires_at}&token_type=bearer&type=magiclink`);
    const ok = await p.locator('#contactForm').waitFor({ timeout: 20000 }).then(() => true, () => false);
    if (!ok) noter('organisateur [lien]', 'pas connecté après le lien : ' + (await p.locator('#panel').textContent()).slice(0, 200));
    else { etape.v = 'rechargement'; await p.reload(); const encore = await p.locator('#contactForm').waitFor({ timeout: 20000 }).then(() => true, () => false);
      if (!encore) noter('organisateur [rechargement]', 'la session ne tient pas après rechargement');
      if (/access_token/.test(p.url())) noter('organisateur [lien]', 'le jeton reste dans l’adresse');
      for (const id of ['ecrits', 'videos', 'groupe', 'esim', 'fil', 'call']) { etape.v = id; await p.evaluate((x) => go(x), id); await pause(1800); }
      etape.v = 'canal'; const canaux = await p.evaluate(async () => { const avant = COMPTE.client.getChannels().length; for (let i = 0; i < 3; i++) await ECRITS.charger(); return [avant, COMPTE.client.getChannels().length]; });
      console.log('     canaux en direct avant/après trois relectures :', canaux.join(' → ')); }
    console.log('  2. connexion par lien : ' + (ok ? 'connecté' : 'ÉCHEC')); await c.close(); }

  // 3. Un membre et la peluche : ouverture, Messages, Vidéos.
  { const etape = { v: 'membre' }; const c = await contexte(), p = await c.newPage(); ecouter(p, 'membre', etape);
    await p.goto(SITE + '?proche=' + mamie.jeton);
    const ok = await p.locator('#panel [data-go="ecrits"]').waitFor({ timeout: 20000 }).then(() => true, () => false);
    if (!ok) noter('membre', 'la page du membre ne s’affiche pas : ' + (await p.locator('#panel').textContent()).slice(0, 160));
    else { for (const id of ['ecrits', 'fil', 'groupe', 'call']) { etape.v = id; await p.evaluate((x) => go(x), id); await pause(1500); } }
    etape.v = 'vidéos'; await p.goto(SITE + '?app=1&go=videos'); const liste = await p.locator('#panel [data-bv-jouer]').first().waitFor({ timeout: 20000 }).then(() => true, () => false);
    if (!liste) noter('vidéos', 'le catalogue ne s’affiche pas');
    else { await p.locator('#panel [data-bv-jouer]').first().click(); const joue = await p.waitForFunction(() => { const v = document.querySelector('#screen .bvVideo'); return v && !v.paused && v.currentTime > 0.2; }, null, { timeout: 15000 }).then(() => true, () => false);
      if (!joue) noter('vidéos', 'la vidéo ne démarre pas : ' + await p.evaluate(() => { const v = document.querySelector('#screen .bvVideo'); return v ? JSON.stringify({ paused: v.paused, t: v.currentTime, erreur: v.error?.message || v.error?.code || null, pret: v.readyState, src: v.currentSrc.slice(-30) }) : 'pas de lecteur'; })); }
    console.log('  3. membre et vidéos : page ' + (ok ? 'ouverte' : 'ÉCHEC')); await c.close(); }

  // 4. Appel à deux (Chromium seulement : la caméra d'essai n'existe pas sous WebKit).
  if (MOTEUR === 'chromium') { const etape = { v: 'appel' }; const cm = await contexte(), cl = await contexte(), pm = await cm.newPage(), pl = await cl.newPage(); ecouter(pm, 'membre', etape); ecouter(pl, 'peluche', etape);
    await pm.goto(SITE + '?proche=' + mamie.jeton); await pm.locator('#callBoozzo').waitFor({ timeout: 20000 });
    await pm.waitForFunction(() => COMPTE.client.getChannels().some((x) => x.state === 'joined'));
    await pl.goto(SITE + 'confidentialite.html'); await pl.evaluate((v) => localStorage.setItem('boozzo.peluche', JSON.stringify(v)), peluche);
    await pl.goto(SITE + '?app=1&go=call'); const bouton = pl.locator('#panel button[data-contact]', { hasText: 'Mamie' });
    const pret = await bouton.waitFor({ timeout: 20000 }).then(() => true, () => false);
    if (!pret) noter('appel', 'la peluche ne propose pas d’appeler Mamie : ' + (await pl.locator('#panel').textContent()).slice(0, 160));
    else { await pl.waitForFunction(() => COMPTE.client.getChannels().some((x) => x.state === 'joined')); await bouton.click();
      const sonne = await pm.locator('[data-call="accept"]').first().waitFor({ timeout: 20000 }).then(() => true, () => false);
      if (!sonne) noter('appel', 'ça ne sonne pas chez Mamie : ' + (await pm.locator('#panel').textContent()).slice(0, 160));
      else { await pm.locator('[data-call="accept"]').first().click({ force: true });
        const vus = (page) => page.waitForFunction(() => { const v = document.querySelector('#screen video.remote'); return v && v.videoWidth > 0 && !v.paused; }, null, { timeout: 30000 }).then(() => true, () => false);
        const [a, b] = await Promise.all([vus(pm), vus(pl)]);
        if (!a || !b) noter('appel', `l’image n’arrive pas (chez Mamie : ${a}, sur la peluche : ${b}) — ` + await pl.evaluate(() => typeof diagText === 'function' ? diagText() : call.status));
        else { const relais = await pl.evaluate(() => (call.ice || []).map((s) => [].concat(s.urls).join(',').slice(0, 40)).join(' | ')); console.log('     relais utilisés : ' + relais.slice(0, 160)); }
        await pause(1500); await pl.evaluate(() => endCall()); await pause(1500); } }
    console.log('  4. appel à deux : ' + (pret ? 'essayé' : 'ÉCHEC')); await cm.close(); await cl.close(); }

  await vider(vide, moi);
  if (MOTEUR === 'webkit') await nav.close();
  await banc.fermer();
  console.log(constats.length ? `\n${constats.length} constat(s).` : '\nAucun constat.');
})().catch((e) => { console.error('AUDIT INTERROMPU', e); process.exit(1); });
