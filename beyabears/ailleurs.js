// Les abonnements de la maison : Netflix et Disney+. Ajoutés le 1er décembre 2026 à la demande du fondateur.
// Ces services interdisent qu'on les affiche à l'intérieur d'une autre application ou d'une autre page (Netflix
// répond « X-Frame-Options: DENY », et leurs films sont protégés : ils ne se lisent que dans leur propre lecteur).
// On les ouvre donc au plus direct, avec l'abonnement de la famille. Sur la peluche, l'œil EST l'écran de
// l'appareil : l'application ouverte s'y affiche. Chargé après youtube.js, avant app.js.

const AILLEURS = (() => {
  const SERVICES = {
    netflix: { nom: 'Netflix', lien: 'https://www.netflix.com/browse' },
    disney: { nom: 'Disney+', lien: 'https://www.disneyplus.com/home' },
  };
  const courant = () => (typeof state !== 'undefined' ? SERVICES[state.screen] : null);
  // Sur l'écran rond (/?oeil), il n'y a ni onglets ni clavier : un nouvel onglet laisserait l'application ouverte
  // derrière, caméra comprise, et un site qui ne répond pas donnerait une page d'erreur du navigateur, sans aucun
  // bouton pour revenir. On vérifie donc d'abord que le site répond, puis on l'ouvre à la place de l'application.
  const surEcranRond = () => typeof kiosk !== 'undefined' && kiosk;
  const dire = (texte) => { const p = screen.querySelector('.ailleurs .eoCentre p'); if (p) p.textContent = texte; };
  // Certains sites refusent cette vérification alors qu'ils marchent (Disney+ sur sa page « /home », mesuré le
  // 14 décembre 2026) : on interroge donc en même temps la page demandée, l'accueil du site et notre propre site.
  // Un seul qui répond suffit, Internet est là ; on ne dit « pas d'Internet » que si les trois se taisent.
  const TEMOIN = 'https://akhimysah.github.io/osiris/beyabears/';
  function repond(adresse) {
    const essai = (u) => fetch(u, { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(8000) }).then(() => true, () => false);
    const essais = [adresse, new URL(adresse).origin + '/', TEMOIN].map(essai);
    return new Promise((fini) => {
      let reste = essais.length;
      essais.forEach((e) => e.then((ok) => { if (ok) fini(true); else if (!--reste) fini(false); }));
    });
  }
  let enRoute = false;
  async function partir(adresse) {
    if (!surEcranRond()) {
      if (!window.open(adresse, '_blank', 'noopener')) location.href = adresse;
      return;
    }
    if (enRoute) return;
    enRoute = true;
    const ecran = state.screen;
    dire('Ouverture…');
    const ok = await repond(adresse);
    enRoute = false;
    if (state.screen !== ecran) return;                    // l'enfant est reparti au menu pendant l'attente
    if (ok) location.href = adresse;
    else dire('Pas d’Internet. Touche pour réessayer.');
  }
  function ouvrir(id) {
    const s = SERVICES[id];
    if (!s) return;
    screen.innerHTML = `<div class="eo ailleurs ai-${id}"><small data-brut>${s.nom}</small>
      <div class="eoCentre"><button class="eoBtn fort" type="button" data-ailleurs aria-label="Ouvrir ${s.nom}">▶</button><p>Touche pour regarder</p></div><div></div></div>`;
    panel.innerHTML = `${backButton}<h2 data-brut>${s.nom}</h2>
      <p>Vous avez déjà <span data-brut>${s.nom}</span> à la maison ? Touchez pour l’ouvrir avec votre abonnement.</p>
      <div class="row"><button class="btn" type="button" data-ailleurs>Ouvrir <span data-brut>${s.nom}</span></button></div>
      <p class="muted">Sur la peluche, il s’affiche dans l’œil : l’œil est l’écran de l’appareil. Sur un téléphone, il s’ouvre dans son application.</p>
      <p class="muted">Ce service n’autorise pas qu’on l’affiche à l’intérieur d’une autre application : BeyaBear’s l’ouvre donc dans la sienne. Dans Sécurité, un parent peut verrouiller cette tuile ou limiter le temps d’écran.</p>`;
  }
  document.addEventListener('click', (evenement) => {
    const s = courant();
    if (s && evenement.target.closest?.('[data-ailleurs]')) partir(s.lien);
  });
  return { ouvrir, SERVICES };
})();
