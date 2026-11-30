// Compte parent : connexion sans mot de passe, par l'e-mail que nous envoyons (un lien à toucher, ou un code
// à six chiffres selon le modèle d'e-mail réglé sur le serveur), et gestion de la famille (proches, peluches)
// sur le serveur BeyaBear's (Supabase).
// Chargé avant boutique.js et app.js. Les proches et les peluches n'ont pas de compte : voir ligne.js.

const COMPTE = (() => {
  const URL = 'https://bhvnhgyutxtbfydersda.supabase.co';
  const CLE = 'sb_publishable_fQan965S462Bf8FpnAzE1A_AMsAXEfH'; // clé publique, faite pour être dans la page
  // Les fonctions du serveur ne répondent qu'aux adresses connues du site (GitHub Pages, essais en local). Sur un
  // autre hébergement, le site les appelle par sa propre adresse, que son serveur relaie vers elles.
  const FONCTIONS = (/(^|\.)github\.io$|^localhost$|^127\.0\.0\.1$/.test(location.hostname) ? URL : location.origin) + '/functions/v1';

  // Le lien de l'e-mail ramène sur cette page avec la session dans l'adresse (après le #). On ne l'accepte pas sur
  // la page d'un proche ou d'un invité, qui n'ont pas de compte. Un lien expiré ou déjà utilisé revient avec une
  // erreur : on la retire de l'adresse avant de créer le client, pour qu'elle ne ferme pas une session en cours.
  const adresse = new URLSearchParams(location.search);
  const pageInvite = adresse.has('proche') || adresse.has('appel');
  const retour = new URLSearchParams(location.hash.slice(1));
  const lienRecu = !pageInvite && retour.has('access_token');
  let lienRefuse = !pageInvite && (retour.has('error_code') || retour.has('error_description'));
  if (lienRefuse) { try { history.replaceState(null, '', location.pathname + location.search); } catch {} }

  const client = supabase.createClient(URL, CLE, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: lienRecu } });

  const lire = (cle, defaut) => { try { return JSON.parse(localStorage.getItem('boozzo.' + cle)) ?? defaut; } catch { return defaut; } };
  const ecrire = (cle, valeur) => { try { localStorage.setItem('boozzo.' + cle, JSON.stringify(valeur)); } catch {} };
  const echapper = (texte) => String(texte).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

  let session = null;
  const ecouteurs = new Set();
  const pret = client.auth.getSession().then(async ({ data }) => {
    session = data.session;
    // Arrivée par le lien de l'e-mail : même suite qu'après un code validé.
    if (lienRecu) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch {}
      if (parent()) await noterCompte(session.user.email); else lienRefuse = true;
    }
  }, () => {});
  client.auth.onAuthStateChange((_evenement, nouvelle) => {
    const avant = session?.user?.id;
    session = nouvelle;
    if (avant !== nouvelle?.user?.id) ecouteurs.forEach((fn) => { try { fn(); } catch {} });
  });
  const parent = () => (session?.user?.email && !session.user.is_anonymous ? { email: session.user.email } : null);

  // ---------- Erreurs dites en français ----------
  const MESSAGES = {
    code: 'Ce code n’est pas le bon, ou il a expiré.',
    limite: 'Trop d’essais. Réessayez dans quelques minutes.',
    adresse: 'Adresse e-mail refusée.',
    reseau: 'Connexion impossible. Vérifiez Internet et réessayez.',
    '22023': 'Le prénom doit faire entre 1 et 30 caractères.',
    '54000': 'La limite est atteinte : 20 proches et 5 peluches par famille.',
    P0002: 'Introuvable. Rechargez la page et réessayez.',
    '28000': 'Connectez-vous d’abord avec votre e-mail.',
    BB001: 'Relier une autre peluche fait partie du Club BeyaBear’s.',
  };
  function erreurCompte(erreur, pendant) {
    const code = erreur?.code || '', statut = erreur?.status || 0;
    const sorte = statut === 429 || /rate_limit/.test(code) ? 'limite'
      : pendant === 'code' && (statut === 403 || statut === 401 || /otp|invalid_credentials/.test(code)) ? 'code'
      : pendant === 'envoi' && (statut === 400 || statut === 422 || /email|validation/.test(code)) ? 'adresse'
      : 'reseau';
    return Object.assign(new Error(MESSAGES[sorte]), { sorte });
  }

  // Où le lien de l'e-mail ramène : l'application, écran Appels, dans la langue en cours.
  function adresseRetour() {
    const langue = adresse.get('lang');
    return location.origin + location.pathname + '?app=1&go=call' + (langue ? '&lang=' + encodeURIComponent(langue) : '');
  }
  async function envoyerCode(email) {
    const { error } = await client.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: adresseRetour() } });
    if (error) throw erreurCompte(error, 'envoi');
  }
  async function verifierCode(email, code) {
    const { data, error } = await client.auth.verifyOtp({ email, token: code, type: 'email' });
    if (error || !data?.session) throw erreurCompte(error, 'code');
    session = data.session;
  }
  async function deconnecter() {
    // Cet appareil ne doit plus recevoir les notifications du cercle (notifs.js), tant que la session vaut encore.
    if (typeof NOTIFS !== 'undefined') await NOTIFS.oublier();
    await client.auth.signOut({ scope: 'local' }).catch(() => {});
    session = null;
  }

  // ---------- Famille ----------
  async function appeler(nom, args = {}) {
    const { data, error } = await client.rpc(nom, args);
    if (error) throw Object.assign(new Error(MESSAGES[error.code] || MESSAGES.reseau), { code: error.code || '' });
    return data;
  }
  const famille = ({ parent: prenomParent = null, enfant = null } = {}) => appeler('ma_famille', { p_prenom_parent: prenomParent, p_prenom_enfant: enfant });
  // Après une connexion : crée ou relit la famille, et note le compte local que lisent le Beya Store et le reste
  // de l'application.
  async function noterCompte(email, options = {}) {
    const fiche = await famille({ parent: options.prenom || null, enfant: options.enfant || null }).catch(() => null);
    ecrire('account', { email, child: fiche?.prenom_enfant || options.enfant || '', parent: fiche?.prenom_parent || options.prenom || '' });
    return fiche;
  }
  const ajouterProche = (prenom) => appeler('ajouter_proche', { p_prenom: prenom });
  const renommerProche = (id, prenom) => appeler('renommer_proche', { p_id: id, p_prenom: prenom });
  const retirerProche = (id) => appeler('retirer_proche', { p_id: id });
  const nouveauLien = (id) => appeler('nouveau_lien', { p_id: id });
  const designerPeluche = (id, nom) => appeler('designer_peluche', { p_id: id, p_nom: nom });
  const retirerPeluche = (id) => appeler('retirer_peluche', { p_id: id });
  // La suppression passe par le serveur du Club, qui résilie d'abord l'abonnement : on ne supprime jamais
  // un compte qui continuerait d'être débité.
  async function supprimer() {
    const r = await fetch(FONCTIONS + '/club-paiement', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: CLE, Authorization: 'Bearer ' + (session?.access_token || CLE) },
      body: JSON.stringify({ action: 'supprimer' }),
    }).catch(() => null);
    if (!r || !r.ok) {
      const erreur = r ? (await r.json().catch(() => ({}))).erreur : '';
      throw new Error(erreur === 'stripe' ? 'Suppression impossible pour le moment : l’abonnement n’a pas pu être résilié. Réessayez plus tard.' : MESSAGES.reseau);
    }
    await deconnecter();
    try { ['account', 'inscription', 'email'].forEach((cle) => localStorage.removeItem('boozzo.' + cle)); } catch {}
  }

  // ---------- Formulaire de connexion ----------
  // Dessine dans `element` l'étape e-mail, puis l'étape code. Pas de <form> : il peut vivre dans un formulaire existant.
  // options : { email, prenom, enfant, direct (envoyer le code tout de suite), surConnecte(famille) }
  const ATTENTE_RENVOI_S = 60;
  function formulaire(element, options = {}) {
    let email = (options.email || lire('account', null)?.email || lire('email', '') || '').trim();
    let occupe = false, minuteur = 0;
    const dire = (texte) => { const ligne = element.querySelector('[data-compte="message"]'); if (ligne) ligne.textContent = texte; };

    function etapeEmail(message = '') {
      clearInterval(minuteur);
      // Retour par un lien expiré ou déjà utilisé : on le dit une fois, à la place du formulaire vide.
      if (!message && lienRefuse) { message = 'Ce lien n’est plus valable. Demandez un nouvel e-mail.'; lienRefuse = false; }
      element.innerHTML = `<div class="compte">
        <label><span>Votre e-mail</span><input name="email" type="email" maxlength="80" placeholder="prenom@exemple.fr" aria-label="Votre adresse e-mail" autocomplete="email" value="${echapper(email)}"></label>
        <button class="btn" type="button" data-compte="envoyer">Recevoir mon e-mail</button>
        <p class="muted" data-compte="message" role="status">${echapper(message)}</p>
        <p class="muted">Pas de mot de passe : nous vous envoyons un e-mail pour vous connecter.</p>
        <p class="muted"><a href="confidentialite.html${typeof DEMO_LANG === 'string' && DEMO_LANG !== 'fr' ? '?lang=' + DEMO_LANG : ''}">Confidentialité</a></p></div>`;
    }
    function etapeCode() {
      element.innerHTML = `<div class="compte">
        <p>Nous avons envoyé un e-mail à <strong>${echapper(email)}</strong></p>
        <p class="muted">Touchez le lien dans l’e-mail pour vous connecter. Si l’e-mail contient un code à six chiffres, saisissez-le ici.</p>
        <label><span>Code reçu par e-mail</span><input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="••••••" aria-label="Code à six chiffres" autocomplete="one-time-code"></label>
        <button class="btn" type="button" data-compte="valider">Valider</button>
        <p class="muted" data-compte="message" role="status"></p>
        <div class="row"><button class="btn light" type="button" data-compte="renvoyer" disabled>Renvoyer l’e-mail</button><button class="btn light" type="button" data-compte="retour">Changer d’adresse</button></div></div>`;
      element.querySelector('input[name="code"]')?.focus({ preventScroll: true });
      const debut = Date.now();
      clearInterval(minuteur);
      minuteur = setInterval(() => {
        const bouton = element.querySelector('[data-compte="renvoyer"]');
        if (!bouton) return clearInterval(minuteur);
        if (Date.now() - debut >= ATTENTE_RENVOI_S * 1000) { bouton.disabled = false; clearInterval(minuteur); }
      }, 1000);
    }
    async function envoyer() {
      if (occupe) return;
      const champ = element.querySelector('input[name="email"]');
      if (champ) email = champ.value.trim();
      if (!EMAIL.test(email)) return dire('Adresse e-mail incomplète.');
      occupe = true;
      dire('Envoi de l’e-mail…');
      try {
        await envoyerCode(email);
        ecrire('email', email);
        etapeCode();
      } catch (erreur) {
        if (!element.querySelector('input[name="email"]')) etapeEmail(erreur.message);
        else dire(erreur.message);
      } finally {
        occupe = false;
      }
    }
    async function valider() {
      if (occupe) return;
      const code = (element.querySelector('input[name="code"]')?.value || '').replace(/\D/g, '');
      if (code.length !== 6) return dire('Le code a six chiffres.');
      occupe = true;
      dire('Vérification…');
      try {
        await verifierCode(email, code);
        const fiche = await noterCompte(email, options);
        clearInterval(minuteur);
        if (options.surConnecte) options.surConnecte(fiche);
      } catch (erreur) {
        dire(erreur.message);
      } finally {
        occupe = false;
      }
    }
    element.onclick = (evenement) => {
      const action = evenement.target.closest?.('[data-compte]')?.dataset.compte;
      if (action === 'envoyer' || action === 'renvoyer') { evenement.preventDefault(); envoyer(); }
      if (action === 'valider') { evenement.preventDefault(); valider(); }
      if (action === 'retour') { evenement.preventDefault(); etapeEmail(); }
    };
    element.onkeydown = (evenement) => {
      if (evenement.key !== 'Enter' || !evenement.target.matches?.('.compte input')) return;
      evenement.preventDefault();
      if (evenement.target.name === 'code') valider(); else envoyer();
    };
    etapeEmail();
    // Le formulaire peut s'afficher avant que le lien de l'e-mail ait été contrôlé : s'il est refusé, on le dit ici.
    pret.then(() => {
      if (!lienRefuse || occupe || !element.querySelector('input[name="email"]')) return;
      lienRefuse = false;
      dire('Ce lien n’est plus valable. Demandez un nouvel e-mail.');
    });
    if (options.direct && EMAIL.test(email)) envoyer();
  }

  return {
    URL, CLE, FONCTIONS, client, pret, parent,
    surChangement: (fn) => ecouteurs.add(fn),
    envoyerCode, verifierCode, deconnecter,
    famille, ajouterProche, renommerProche, retirerProche, nouveauLien, designerPeluche, retirerPeluche, supprimer,
    formulaire,
  };
})();
