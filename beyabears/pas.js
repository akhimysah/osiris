// Premiers pas : faire réussir les cinq premières minutes.
// 1. Un bandeau quand le site est ouvert dans le navigateur intégré d'une autre application (Google, Facebook,
//    Instagram…), où la caméra est refusée : il propose d'ouvrir le site dans Safari ou dans le vrai navigateur.
// 2. Pour l'organisateur qui vient de se connecter, un guide en trois étapes, cochées d'après le serveur :
//    ses prénoms, un premier membre, la peluche.
// 3. L'invitation à garder BeyaBear's sur l'écran d'accueil.
// Chargé après club.js et avant app.js, qui appelle PAS.bloc() (écran du cercle) et PAS.carte() (accueil).

const PAS = (() => {
  const ua = navigator.userAgent || '';
  const iphone = () => /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = () => /Android/.test(ua);
  const installee = () => navigator.standalone === true || (window.matchMedia?.('(display-mode: standalone)').matches ?? false);
  const propre = (texte) => String(texte).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const lire = (cle) => { try { return localStorage.getItem('boozzo.' + cle) || ''; } catch { return ''; } };
  const ecrire = (cle, valeur) => { try { localStorage.setItem('boozzo.' + cle, valeur); } catch {} };
  const role = () => LIGNE.moi().role;
  const redessiner = () => {
    if (typeof state === 'undefined') return;
    if (state.screen === 'call') renderCall();
    if (state.screen === 'home') renderHome();
  };

  // ---------- Le navigateur d'une autre application ----------
  // Ces navigateurs intégrés se reconnaissent à leur signature. Celui que Gmail ouvre par défaut sur iPhone est
  // un vrai Safari : il n'est pas reconnu, et la caméra y fonctionne.
  const dansUneAppli = () => !installee()
    && (/GSA\/|FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|Snapchat|musical_ly|BytedanceWebview|TikTok|LinkedInApp|Pinterest|Twitter/i.test(ua) || (android() && /; wv\)/.test(ua)));
  function adresseDehors() {
    const ici = location.href.split('#')[0];
    if (iphone()) return ici.replace(/^https:\/\//, 'x-safari-https://');
    if (android()) return `intent://${location.host}${location.pathname}${location.search}#Intent;scheme=https;action=android.intent.action.VIEW;end`;
    return ici;
  }
  function bandeau() {
    let ferme = false;
    try { ferme = sessionStorage.getItem('boozzo.dehors') === 'ferme'; } catch {}
    if (!dansUneAppli() || ferme || !document.body || document.querySelector('.dehors')) return;
    const bande = document.createElement('div');
    bande.className = 'dehors';
    bande.setAttribute('role', 'region');
    bande.setAttribute('aria-label', 'Ouvrir dans le navigateur');
    bande.innerHTML = `<p><strong>Vous êtes dans le navigateur d’une autre application.</strong> Les appels vidéo n’y fonctionnent pas.</p>
      <div class="row"><a class="btn" href="${propre(adresseDehors())}">${iphone() ? 'Ouvrir dans Safari' : 'Ouvrir dans mon navigateur'}</a><button class="btn light" type="button" data-dehors="copier">Copier le lien</button><button class="btn light" type="button" data-dehors="fermer">Rester ici</button></div>
      <p class="muted" data-dehors="aide" role="status">Si rien ne se passe : touchez le menu « ⋯ » de cette page, puis « Ouvrir dans le navigateur ».</p>`;
    // En tête de l'application (et non de la page de présentation) : c'est là que le traducteur passe.
    (document.querySelector('main') || document.body).prepend(bande);
    bande.addEventListener('click', async (evenement) => {
      const action = evenement.target.closest?.('[data-dehors]')?.dataset.dehors;
      if (action === 'fermer') {
        try { sessionStorage.setItem('boozzo.dehors', 'ferme'); } catch {}
        bande.remove();
      }
      if (action === 'copier') {
        const aide = bande.querySelector('[data-dehors="aide"]');
        try {
          await navigator.clipboard.writeText(location.href.split('#')[0]);
          aide.textContent = iphone() ? 'Lien copié. Ouvrez Safari et collez-le dans la barre d’adresse.' : 'Lien copié. Ouvrez votre navigateur et collez-le dans la barre d’adresse.';
        } catch {
          aide.textContent = 'La copie n’a pas marché. Touchez le menu « ⋯ » de cette page, puis « Ouvrir dans le navigateur ».';
        }
      }
    });
  }

  // ---------- Le guide de l'organisateur ----------
  let message = '', occupe = false;
  function etapes() {
    const f = (typeof state !== 'undefined' && state.family) || {};
    return [
      { cle: 'prenoms', titre: 'Vos prénoms', fait: Boolean(f.prenom_parent && f.prenom_enfant) },
      { cle: 'membre', titre: 'Invitez un premier membre', fait: (f.proches || []).length > 0 },
      { cle: 'peluche', titre: 'Reliez la peluche', fait: (f.peluches || []).length > 0 },
    ];
  }
  const famille = () => (typeof state !== 'undefined' && role() === 'parent' && state.family?.id) || '';
  const masque = () => lire('pas') === famille();
  // Ce qui reste à faire : [étapes, nombre de faites], ou null quand le guide n'a plus lieu d'être.
  function reste() {
    if (!famille() || masque()) return null;
    const liste = etapes(), faites = liste.filter((e) => e.fait).length;
    return faites === liste.length ? null : [liste, faites];
  }
  function corps(cle) {
    const f = state.family || {};
    if (cle === 'prenoms') {
      return `<form class="stack" id="pasForm">
        <input name="parent" maxlength="30" required placeholder="Votre prénom" aria-label="Votre prénom" autocomplete="given-name" value="${propre(f.prenom_parent || '')}">
        <input name="enfant" maxlength="30" required placeholder="Prénom de l’enfant" aria-label="Prénom de l’enfant" autocomplete="off" value="${propre(f.prenom_enfant || '')}">
        <button class="btn" ${occupe ? 'disabled' : ''}>Enregistrer</button></form>
        <p class="muted">Ils s’affichent pour les membres de votre cercle, et la peluche appelle l’enfant par son prénom.</p>`;
    }
    if (cle === 'membre') {
      return `<p class="muted">Mamie, Papi, un oncle, une amie : chaque membre reçoit un lien et n’installe rien.</p>
        <div class="row"><button class="btn" type="button" data-pas="membre">Ajouter un membre</button></div>`;
    }
    return `<p class="muted">Sur l’appareil glissé dans la peluche : ouvrez BeyaBear’s, connectez-vous avec le même e-mail, puis touchez « Cet appareil est la peluche ».</p>
      <div class="row"><button class="btn light" type="button" data-pas="peluche">Voir où toucher</button><button class="btn light" type="button" data-pas="masquer">Je n’ai pas encore la peluche</button></div>`;
  }
  function invitation() {
    if (installee() || dansUneAppli() || lire('installer') === 'non') return '';
    // Les notifications affichent déjà ces gestes sur iPhone (notifs.js) : pas deux fois sur le même écran.
    if (typeof NOTIFS !== 'undefined' && NOTIFS.etat === 'ios_installer') return '';
    const plusTard = '<button class="btn light" type="button" data-pas="plus-tard">Plus tard</button>';
    if (invite) {
      return `<div class="pasInstaller"><p><strong>Gardez BeyaBear’s sous la main.</strong> Installée, elle s’ouvre comme une application.</p>
        <div class="row"><button class="btn light" type="button" data-pas="installer">Installer BeyaBear’s</button>${plusTard}</div></div>`;
    }
    if (iphone()) {
      return `<div class="pasInstaller"><p><strong>Gardez BeyaBear’s sous la main.</strong> Ajoutez-la à l’écran d’accueil de votre iPhone :</p>
        <ol class="notifPas"><li>Touchez le bouton Partager de Safari.</li><li>Choisissez « Sur l’écran d’accueil ».</li><li>Ouvrez BeyaBear’s depuis sa nouvelle icône et connectez-vous.</li></ol>
        <div class="row">${plusTard}</div></div>`;
    }
    return '';
  }
  // Le guide, en haut de l'écran du cercle.
  function bloc() {
    if (!famille()) return '';
    const r = reste();
    if (!r) return invitation();
    const [liste, faites] = r;
    const ici = liste.find((e) => !e.fait).cle;
    return `<section class="pas" aria-label="Premiers pas">
      <div class="pasTete"><b>Premiers pas</b><span data-brut>${faites} / ${liste.length}</span><button class="x" type="button" data-pas="masquer" aria-label="Masquer les premiers pas">×</button></div>
      <ol class="pasListe">${liste.map((e, i) => `<li class="${e.fait ? 'fait' : e.cle === ici ? 'ici' : ''}" data-etape="${e.cle}"><i aria-hidden="true" data-brut>${e.fait ? '✓' : i + 1}</i><div><b>${e.titre}</b>${e.fait ? '<span class="pasFait">Fait</span>' : ''}${e.cle === ici ? corps(e.cle) : ''}</div></li>`).join('')}</ol>
      ${message ? `<p class="muted" role="status">${propre(message)}</p>` : ''}</section>${invitation()}`;
  }
  // Sur l'accueil : le rappel de l'étape suivante.
  function carte() {
    const r = reste();
    if (!r) return '';
    const [liste, faites] = r;
    return `<div class="setup pasCarte"><b>Premiers pas</b><span><span data-brut>${faites} / ${liste.length}</span> · <span>${liste.find((e) => !e.fait).titre}</span></span><button class="btn" data-go="call" type="button">Continuer</button></div>`;
  }

  async function enregistrer(formulaire) {
    const parent = formulaire.parent.value.trim(), enfant = formulaire.enfant.value.trim();
    if (!parent || !enfant || occupe) return;
    occupe = true;
    message = '';
    try {
      const fiche = await COMPTE.famille({ parent, enfant });
      // Le compte gardé sur l'appareil suit (le Beya Store et l'accueil le lisent).
      store.set('account', { ...(store.get('account', null) || {}), email: COMPTE.parent()?.email || '', parent: fiche?.prenom_parent || parent, child: fiche?.prenom_enfant || enfant });
    } catch (erreur) {
      message = erreur.message;
    }
    occupe = false;
    await loadFamily();
    redessiner();
  }
  const montrer = (selecteur, viser) => {
    const cible = document.querySelector(selecteur);
    if (!cible) return;
    cible.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (viser) cible.focus({ preventScroll: true });
  };

  // Android et ordinateur : le navigateur dit quand l'installation est possible.
  let invite = null;
  addEventListener('beforeinstallprompt', (evenement) => { evenement.preventDefault(); invite = evenement; redessiner(); });
  addEventListener('appinstalled', () => { invite = null; redessiner(); });

  document.addEventListener('submit', (evenement) => {
    if (evenement.target.id !== 'pasForm') return;
    evenement.preventDefault();
    enregistrer(evenement.target);
  });
  document.addEventListener('click', async (evenement) => {
    const action = evenement.target.closest?.('[data-pas]')?.dataset.pas;
    if (!action) return;
    if (action === 'masquer') { ecrire('pas', famille()); redessiner(); }
    if (action === 'membre') montrer('#contactForm input[name="name"]', true);
    if (action === 'peluche') montrer('[data-plush]', false);
    if (action === 'plus-tard') { ecrire('installer', 'non'); redessiner(); }
    if (action === 'installer' && invite) {
      const demande = invite;
      invite = null;
      try { await demande.prompt(); } catch {}
      redessiner();
    }
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bandeau); else bandeau();

  return { bloc, carte, dansUneAppli };
})();
