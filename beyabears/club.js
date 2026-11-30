// Le Club BeyaBear's : l'abonnement de la famille. Il ouvre l'envoi de messages vidéo et vocaux, la traduction
// large et les peluches supplémentaires. Le parent paie sur la page sécurisée de Stripe et gère son abonnement
// sur le portail de Stripe : aucune donnée de carte ne passe par l'application. C'est le serveur qui décide
// qui est membre (serveur/club-webhook) ; cet écran ne fait que l'afficher. Chargé après messages.js.

const CLUB = (() => {
  let etat = null; // côté parent : { membre, etat, fin, resiliation, essai_disponible }
  let ouvert = null; // la vente est-elle ouverte ? (les clés Stripe sont-elles posées sur le serveur)
  let attente = false; // retour du paiement : on attend la confirmation de Stripe
  let message = '';
  const params = new URLSearchParams(location.search);
  const role = () => LIGNE.moi().role;
  const surEcran = () => typeof state !== 'undefined' && state.screen === 'esim';
  const redessiner = () => { if (surEcran()) dessiner(); };

  async function fonction(methode, corps) {
    const session = (await COMPTE.client.auth.getSession()).data.session;
    const r = await fetch(COMPTE.URL + '/functions/v1/club-paiement', {
      method: methode,
      headers: { 'Content-Type': 'application/json', apikey: COMPTE.CLE, Authorization: 'Bearer ' + (session?.access_token || COMPTE.CLE) },
      body: corps ? JSON.stringify({ ...corps, retour: location.origin + location.pathname }) : undefined,
    });
    return { status: r.status, data: await r.json().catch(() => ({})) };
  }
  // La famille est-elle membre ? Le parent le lit sur son compte, la peluche et le proche sur leur fiche.
  function membre() {
    const r = role();
    if (r === 'parent') return Boolean(etat?.membre);
    return Boolean(r === 'proche' ? state.me?.membre : state.family?.membre);
  }
  async function charger() {
    if (role() === 'parent') {
      const { data, error } = await COMPTE.client.rpc('club_etat');
      if (!error && data) etat = data;
    } else etat = null;
    if (ouvert === null) ouvert = await fonction('GET').then((r) => (r.status === 200 ? Boolean(r.data.ouvert) : null), () => null);
    redessiner();
  }

  const jour = (iso) => { try { return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }); } catch { return ''; } };
  function bloc() {
    const r = role();
    if (attente) return '<p><strong>Paiement reçu, activation en cours…</strong></p>';
    if (r === 'visiteur') return '<p>Le Club se prend avec le compte de l’organisateur du cercle.</p><div class="row"><button class="btn" data-go="call" type="button">Me connecter</button></div>';
    if (r !== 'parent') return `<p>Le Club se gère depuis le téléphone de l’organisateur du cercle.</p><p class="muted">${membre() ? 'Le Club est actif pour ce cercle.' : 'Le Club n’est pas actif pour ce cercle.'}</p>`;
    if (!etat) return '<p class="muted">Chargement…</p>';
    if (etat.membre) {
      const quand = etat.fin ? jour(etat.fin) : '';
      const ligne = etat.etat === 'past_due' ? '<p class="notice">Votre carte a été refusée : mettez-la à jour pour rester membre.</p>'
        : etat.resiliation ? `<p>Votre abonnement se termine le <strong>${esc(quand)}</strong></p>`
        : etat.etat === 'trialing' ? `<p>Essai gratuit jusqu’au <strong>${esc(quand)}</strong></p>`
        : `<p>Prochain paiement le <strong>${esc(quand)}</strong></p>`;
      return `<p><strong>Vous êtes membre du Club.</strong></p>${ligne}<div class="row"><button class="btn" data-club="gerer" type="button">Gérer mon abonnement</button></div>
        <p class="muted">Changer de carte, passer à l’année ou résilier : tout se fait sur la page sécurisée de Stripe.</p>`;
    }
    if (ouvert === false) return '<p class="notice">Le Club ouvre bientôt.</p>';
    if (ouvert === null) return '<p class="muted">Chargement…</p>';
    return `<div class="row wrap"><button class="btn" data-club="mois" type="button">4,99 € par mois</button><button class="btn light" data-club="an" type="button">49 € par an</button></div>
      <p class="muted">${etat.essai_disponible ? '30 jours d’essai gratuit, puis 4,99 € par mois ou 49 € par an. Résiliable à tout moment.' : 'Résiliable à tout moment.'}</p>
      <p class="muted">Le paiement se fait par carte, sur la page sécurisée de Stripe.</p>`;
  }
  function dessiner() {
    sayInEye(membre() ? 'Membre du Club' : 'Le Club BeyaBear’s', 'Club');
    panel.innerHTML = `${backButton}<span class="pill">Club</span><h2>Le Club BeyaBear’s</h2>
      <ul class="clubPlus"><li>Publier dans le Fil privé de votre cercle</li><li>Laisser des messages vidéo et vocaux, dans les deux sens</li><li>Traduction en direct : jusqu’à 30 appels par jour</li><li>Jusqu’à cinq peluches reliées</li></ul>
      ${bloc()}
      <p class="muted" id="clubEtat" role="status">${esc(message)}</p>
      <p class="muted"><a href="club.html${typeof DEMO_LANG === 'string' && DEMO_LANG !== 'fr' ? '?lang=' + DEMO_LANG : ''}">Conditions du Club</a></p>`;
  }
  function ouvrir() {
    dessiner();
    charger();
  }

  async function aller(action, offre) {
    message = action === 'payer' ? 'Ouverture du paiement…' : 'Ouverture de votre espace…';
    redessiner();
    const r = await fonction('POST', { action, offre }).catch(() => ({ status: 0, data: {} }));
    if (r.status === 200 && r.data.url) return location.assign(r.data.url);
    if (r.data?.erreur === 'bientot') ouvert = false;
    message = r.data?.erreur === 'bientot' ? '' : r.data?.erreur === 'deja' ? 'Vous êtes déjà membre du Club.' : r.status === 401 ? 'Connectez-vous d’abord avec votre e-mail.' : 'Paiement indisponible pour le moment. Réessayez plus tard.';
    if (r.data?.erreur === 'deja') await charger();
    redessiner();
  }
  // Retour de la page de paiement : Stripe prévient le serveur de son côté, on attend sa confirmation.
  async function retourPaiement() {
    const issue = params.get('club');
    if (!issue) return;
    try { history.replaceState(null, '', location.pathname + '?app=1&go=esim'); } catch {}
    if (issue !== 'merci') return;
    attente = true;
    redessiner();
    await COMPTE.pret;
    for (let i = 0; i < 15 && !etat?.membre; i++) {
      await charger();
      if (!etat?.membre) await new Promise((r) => setTimeout(r, 2000));
    }
    attente = false;
    message = etat?.membre ? 'Bienvenue au Club BeyaBear’s !' : 'L’activation prend plus de temps que prévu. Rechargez cette page dans une minute.';
    redessiner();
  }

  document.addEventListener('click', (evenement) => {
    const choix = evenement.target.closest?.('button')?.dataset.club;
    if (choix === 'mois' || choix === 'an') aller('payer', choix);
    if (choix === 'gerer') aller('gerer');
  });
  COMPTE.surChangement(() => { etat = null; charger(); });
  retourPaiement();

  return { get etat() { return etat; }, membre, charger, ouvrir, fonction };
})();
