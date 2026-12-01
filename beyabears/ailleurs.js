// Les abonnements de la maison : Netflix et Disney+. Ajoutés le 1er décembre 2026 à la demande du fondateur.
// Ces services interdisent qu'on les affiche à l'intérieur d'une autre application ou d'une autre page (Netflix
// répond « X-Frame-Options: DENY », et leurs films sont protégés : ils ne se lisent que dans leur propre lecteur).
// On les ouvre donc au plus direct, avec l'abonnement de la famille. Sur la peluche, l'œil EST l'écran de
// l'appareil : l'application ouverte s'y affiche. Chargé après whatsapp.js, avant app.js.

const AILLEURS = (() => {
  const SERVICES = {
    netflix: { nom: 'Netflix', lien: 'https://www.netflix.com/browse' },
    disney: { nom: 'Disney+', lien: 'https://www.disneyplus.com/home' },
  };
  const courant = () => (typeof state !== 'undefined' ? SERVICES[state.screen] : null);
  function partir(adresse) {
    if (!window.open(adresse, '_blank', 'noopener')) location.href = adresse;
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
