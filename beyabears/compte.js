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
  // Le relai : l'empreinte du passe de l'écran qui a demandé l'e-mail (voir « Connexion passée d'un écran à l'autre »).
  const relai = !pageInvite && /^[0-9a-f]{64}$/.test(adresse.get('relai') || '') ? adresse.get('relai') : '';
  // Une fois lus, ni la session, ni l'erreur, ni le relai ne restent dans l'adresse.
  function nettoyer() {
    const garde = new URLSearchParams(location.search);
    garde.delete('relai');
    const suite = garde.toString();
    try { history.replaceState(null, '', location.pathname + (suite ? '?' + suite : '')); } catch {}
  }
  if (lienRefuse) nettoyer();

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
      nettoyer();
      if (parent()) await noterCompte(session.user.email); else lienRefuse = true;
    } else if (relai) nettoyer();
    if (lienRefuse) incident('connexion', 'lien refusé : ' + (retour.get('error_code') || 'sans session'));
    // Le lien s'est ouvert ailleurs que sur l'écran qui a demandé l'e-mail (souvent le navigateur de la
    // messagerie) : on propose de connecter aussi cet écran.
    // Seulement à l'arrivée par le lien : une session déjà là ne suffit pas (le serveur le vérifie aussi).
    if (relai && parent() && lire('passage', null)?.relai !== relai) demanderNombre(!lienRecu);
    // Reprise : l'écran qui a demandé l'e-mail a pu être rechargé ou quitté entre-temps (c'est courant sur
    // iPhone). Tant que son passage vaut, toute page du site rouverte dans ce navigateur vient prendre la connexion.
    const enAttente = lire('passage', null);
    if (!pageInvite && !parent() && enAttente?.passe && Date.now() - (enAttente.le || 0) < PASSAGE_MS) guetterPassage(enAttente);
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
  function adresseRetour(versRelai = '') {
    const langue = adresse.get('lang');
    return location.origin + location.pathname + '?app=1&go=call' + (langue ? '&lang=' + encodeURIComponent(langue) : '') + (versRelai ? '&relai=' + versRelai : '');
  }
  // Rend le passage ouvert pour cet écran ({ passe, relai, nombre }), ou null si le serveur ne l'a pas ouvert.
  async function envoyerCode(email) {
    const passage = await ouvrirPassage(email);
    const { error } = await client.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: adresseRetour(passage?.relai) } });
    if (error) throw erreurCompte(error, 'envoi');
    // Retenu une fois l'e-mail parti : un envoi refusé ne remplace pas le passage de l'e-mail précédent.
    if (passage) ecrire('passage', passage);
    return passage;
  }

  // ---------- Connexion passée d'un écran à l'autre ----------
  // Le lien de l'e-mail connecte le navigateur où il s'ouvre, souvent celui de la messagerie, et pas l'application
  // où l'e-mail a été demandé. L'écran qui demande garde donc un passe secret et affiche un nombre à deux chiffres ;
  // recopié là où le lien s'est ouvert, ce nombre fait déposer une connexion que cet écran vient prendre.
  const hexa = (octets) => Array.from(octets, (o) => o.toString(16).padStart(2, '0')).join('');
  async function ouvrirPassage(email) {
    try {
      const passe = hexa(crypto.getRandomValues(new Uint8Array(24)));
      const empreinte = hexa(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(passe))));
      const { data, error } = await client.rpc('connexion_ouvrir', { p_passe: passe, p_email: email });
      if (error || !data) return null;
      return { passe, relai: empreinte, nombre: String(data), le: Date.now() };
    } catch {
      return null;
    }
  }
  // 'attente' (rien encore), 'connecte' (la connexion est prise) ou 'fini' (plus rien à attendre).
  async function prendrePassage(passage) {
    // Le jeton ne sort du serveur qu'une fois : il est gardé ici, pour réessayer si le réseau flanche juste après.
    if (!passage.jeton) {
      const { data, error } = await client.rpc('connexion_prendre', { p_passe: passage.passe });
      if (error) return 'attente';
      if (data?.etat !== 'pret') return data?.etat === 'attente' ? 'attente' : 'fini';
      passage.jeton = data.jeton;
      passage.tentatives = 0;
    }
    const r = await client.auth.verifyOtp({ token_hash: passage.jeton, type: 'magiclink' });
    if (r.data?.session) { session = r.data.session; return 'connecte'; }
    const reseau = !r.error?.status || r.error.status >= 500;
    return reseau && ++passage.tentatives < 5 ? 'attente' : 'fini';
  }
  // Un seul guet par page : toutes les trois secondes tant que la page est visible, un quart d'heure au plus.
  // Les formulaires ouverts sont prévenus de l'issue ('connecte' ou 'fini').
  const PASSAGE_MS = 15 * 60000;
  let veille = 0;
  const attentes = new Set();
  function guetterPassage(passage) {
    clearInterval(veille);
    let enCours = false;
    veille = setInterval(async () => {
      if (parent() || Date.now() - (passage.le || 0) > PASSAGE_MS) return clearInterval(veille);
      if (enCours || document.hidden) return;
      enCours = true;
      const issue = await prendrePassage(passage).catch(() => 'attente');
      enCours = false;
      if (issue === 'attente') return;
      clearInterval(veille);
      // Le compte connecté est celui du navigateur où le lien s'est ouvert.
      if (issue === 'connecte') await noterCompte(session?.user?.email || '').catch(() => null);
      attentes.forEach((fn) => { try { fn(issue); } catch {} });
    }, 3000);
  }
  // ancien : le lien touché était un vieil e-mail (refusé) ; on le dit, sans rien demander.
  function demanderNombre(ancien = false) {
    if (!document.body || document.querySelector('.passage')) return;
    const voile = document.createElement('div');
    voile.className = 'passage';
    voile.setAttribute('role', 'dialog');
    voile.setAttribute('aria-modal', 'true');
    voile.setAttribute('aria-label', 'Connecter votre autre écran');
    voile.innerHTML = ancien ? `<div class="passageCarte compte">
      <h2>Cet e-mail est ancien</h2>
      <p>Ouvrez le dernier e-mail reçu et touchez son lien pour connecter votre autre écran.</p>
      <button class="btn light" type="button" data-passage="fermer">Fermer</button></div>` : `<div class="passageCarte compte">
      <h2>Vous êtes connecté ici</h2>
      <p>Vous avez demandé cet e-mail depuis un autre écran, comme l’application BeyaBear’s ? Recopiez le nombre qu’il affiche pour le connecter aussi.</p>
      <label><span>Nombre affiché sur l’autre écran</span><input name="nombre" inputmode="numeric" maxlength="2" placeholder="••" aria-label="Nombre à deux chiffres" autocomplete="off"></label>
      <button class="btn" type="button" data-passage="valider">Connecter l’autre écran</button>
      <p class="muted" data-passage="message" role="status"></p>
      <p class="muted">Ne tapez jamais un nombre qu’une autre personne vous a envoyé.</p>
      <button class="btn light" type="button" data-passage="fermer">Continuer ici</button></div>`;
    document.body.append(voile);
    const dire = (texte) => { const ligne = voile.querySelector('[data-passage="message"]'); if (ligne) ligne.textContent = texte; };
    let envoi = false;
    async function valider() {
      const nombre = (voile.querySelector('input')?.value || '').replace(/\D/g, '');
      if (nombre.length !== 2) return dire('Le nombre a deux chiffres.');
      if (envoi) return;
      envoi = true;
      dire('Vérification…');
      const r = await fetch(FONCTIONS + '/connexion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: CLE, Authorization: 'Bearer ' + (session?.access_token || CLE) },
        body: JSON.stringify({ relai, nombre }),
      }).catch(() => null);
      envoi = false;
      if (r?.ok) {
        voile.querySelector('label')?.remove();
        voile.querySelector('[data-passage="valider"]')?.remove();
        voile.querySelector('[data-passage="fermer"]').textContent = 'Fermer';
        return dire('C’est fait. Retournez sur l’autre écran : il est connecté.');
      }
      const erreur = r ? (await r.json().catch(() => ({}))).erreur : '';
      dire(erreur === 'faux' ? 'Ce n’est pas le bon nombre.' : erreur === 'ancien' ? 'Cet e-mail est ancien. Ouvrez le dernier e-mail reçu.' : erreur === 'trop' ? 'Trop d’essais. Demandez un nouvel e-mail.' : MESSAGES.reseau);
    }
    voile.addEventListener('click', (evenement) => {
      const action = evenement.target.closest?.('[data-passage]')?.dataset.passage;
      if (action === 'valider') valider();
      if (action === 'fermer') voile.remove();
    });
    voile.addEventListener('keydown', (evenement) => {
      if (evenement.key === 'Enter' && evenement.target.matches?.('input')) { evenement.preventDefault(); valider(); }
    });
  }

  // ---------- Journal des pannes ----------
  // Une erreur technique rencontrée sur un vrai appareil est notée sur le serveur : le message et le type
  // d'appareil, rien qui dise qui l'a rencontrée. Huit notes au plus par ouverture de la page ; rien en local.
  const LOCAL = /^localhost$|^127\.0\.0\.1$/.test(location.hostname);
  let notes = 0;
  function incident(ou, quoi) {
    if (LOCAL || notes >= 8 || !quoi) return;
    notes++;
    try { client.rpc('incident', { p_ou: String(ou).slice(0, 40), p_quoi: String(quoi).slice(0, 300) }).then(() => {}, () => {}); } catch {}
  }
  addEventListener('error', (evenement) => {
    if (evenement.message && evenement.message !== 'Script error.') incident('page', `${evenement.message} (${String(evenement.filename || '').split('/').pop().split('?')[0]}:${evenement.lineno || 0})`);
  });
  addEventListener('unhandledrejection', (evenement) => incident('page', 'promesse : ' + (evenement.reason?.message || evenement.reason || '')));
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
  const LIEN_REFUSE = 'Ce lien a déjà servi ou a expiré. Ouvrez le dernier e-mail reçu, ou demandez-en un nouveau.';
  function formulaire(element, options = {}) {
    let email = (options.email || lire('account', null)?.email || lire('email', '') || '').trim();
    let occupe = false, minuteur = 0, attente = null;
    const oublier = () => { if (attente) attentes.delete(attente); attente = null; };
    const dire = (texte) => { const ligne = element.querySelector('[data-compte="message"]'); if (ligne) ligne.textContent = texte; };

    function etapeEmail(message = '') {
      clearInterval(minuteur);
      // Retour par un lien expiré ou déjà utilisé : on le dit une fois, à la place du formulaire vide.
      oublier();
      if (!message && lienRefuse) { message = LIEN_REFUSE; lienRefuse = false; }
      element.innerHTML = `<div class="compte">
        <label><span>Votre e-mail</span><input name="email" type="email" maxlength="80" placeholder="prenom@exemple.fr" aria-label="Votre adresse e-mail" autocomplete="email" value="${echapper(email)}"></label>
        <button class="btn" type="button" data-compte="envoyer">Recevoir mon e-mail</button>
        <p class="muted" data-compte="message" role="status">${echapper(message)}</p>
        <p class="muted">Pas de mot de passe : nous vous envoyons un e-mail pour vous connecter.</p>
        <p class="muted"><a href="confidentialite.html${typeof DEMO_LANG === 'string' && DEMO_LANG !== 'fr' ? '?lang=' + DEMO_LANG : ''}">Confidentialité</a></p></div>`;
    }
    function etapeCode(passage = null) {
      element.innerHTML = `<div class="compte">
        <p>Nous avons envoyé un e-mail à <strong>${echapper(email)}</strong></p>
        <p class="muted">Ouvrez l’e-mail le plus récent et touchez le lien pour vous connecter. Si l’e-mail contient un code à six chiffres, saisissez-le ici.</p>
        ${passage ? `<p class="compteNombre">Si le lien s’ouvre dans une autre application, elle vous demandera ce nombre : <strong data-brut>${echapper(passage.nombre)}</strong></p>` : ''}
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
      // Le lien a pu s'ouvrir ailleurs : cet écran guette la connexion qu'on lui passe.
      oublier();
      if (!passage) return;
      attente = async (issue) => {
        oublier();
        if (!element.querySelector('input[name="code"]')) return;
        if (issue !== 'connecte') return dire('La connexion n’a pas abouti. Demandez un nouvel e-mail.');
        clearInterval(minuteur);
        occupe = true;
        try {
          const fiche = await noterCompte(session?.user?.email || email, options);
          if (options.surConnecte) options.surConnecte(fiche);
        } catch {} finally {
          occupe = false;
        }
      };
      attentes.add(attente);
      guetterPassage(passage);
    }
    async function envoyer() {
      if (occupe) return;
      const champ = element.querySelector('input[name="email"]');
      if (champ) email = champ.value.trim();
      if (!EMAIL.test(email)) return dire('Adresse e-mail incomplète.');
      occupe = true;
      dire('Envoi de l’e-mail…');
      try {
        const passage = await envoyerCode(email);
        ecrire('email', email);
        etapeCode(passage);
      } catch (erreur) {
        // Un renvoi refusé laisse l'étape du code en place : l'e-mail précédent reste valable.
        dire(erreur.message);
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
        oublier();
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
      dire(LIEN_REFUSE);
    });
    if (options.direct && EMAIL.test(email)) envoyer();
  }

  return {
    URL, CLE, FONCTIONS, client, pret, parent,
    surChangement: (fn) => ecouteurs.add(fn),
    envoyerCode, verifierCode, deconnecter, incident,
    famille, ajouterProche, renommerProche, retirerProche, nouveauLien, designerPeluche, retirerPeluche, supprimer,
    formulaire,
  };
})();
