// WhatsApp et l'œil. Remis le 1er décembre 2026 à la demande du fondateur, « comme avant » : on appelle en vidéo
// DANS l'œil de BeyaBear's, et c'est WhatsApp qui porte l'invitation. On touche une personne : l'appel s'ouvre dans
// l'œil, WhatsApp reçoit un message tout prêt avec le lien ; le proche le touche, et son visage apparaît dans l'œil.
// WhatsApp lui-même ne peut pas s'afficher dans l'œil (son site répond « X-Frame-Options: DENY ») : pour écrire, on
// ouvre sa conversation dans WhatsApp. Les numéros restent sur l'appareil. Chargé après youtube.js, avant app.js.

const WHATSAPP = (() => {
  const MAX = 12;
  const mobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const ouvert = () => typeof state !== 'undefined' && state.screen === 'whatsapp';
  const carnet = () => store.get('wa', []);
  // WhatsApp n'ouvre un lien que si le numéro est complet : indicatif du pays, sans « + » ni zéro devant.
  // « 06 12 34 56 78 » est compris comme un numéro français.
  function numero(brut) {
    let chiffres = String(brut || '').replace(/\D/g, '').replace(/^00/, '');
    if (/^0[1-9]\d{8}$/.test(chiffres)) chiffres = '33' + chiffres.slice(1);
    return /^[1-9]\d{8,14}$/.test(chiffres) ? chiffres : '';
  }
  const lien = (n) => 'https://wa.me/' + n;
  const appli = () => (mobile() ? 'whatsapp://send' : 'https://web.whatsapp.com/');
  // Ouvre le vrai WhatsApp : sur téléphone ou tablette, l'application ; sur ordinateur, WhatsApp Web.
  function partir(adresse) {
    if (/^https:/.test(adresse)) { if (!window.open(adresse, '_blank', 'noopener')) location.href = adresse; } else location.href = adresse;
  }
  // L'appel vidéo dans l'œil : BeyaBear's ouvre l'appel, puis propose d'envoyer l'invitation par WhatsApp
  // (un bouton vert dans l'œil et dans le panneau : app.js, startCall). Sans compte, c'est un appel par lien ponctuel.
  function appeler(personne) {
    return startCall('eye', { libre: true, wa: personne ? { name: personne.name, phone: personne.phone } : {} });
  }

  function dessinerOeil() {
    if (!ouvert()) return;
    const gens = carnet();
    // Rien en bas de l'œil : c'est la place de la touche du clavier. La mascotte de WhatsApp accueille en haut.
    const ronds = gens.slice(0, 6).map((p, i) => `<button class="eoPers waPers" type="button" data-wa-appel="${i}" aria-label="Appeler ${esc(p.name)} en vidéo"><b data-brut>${esc(p.name.slice(0, 1).toUpperCase())}</b><span data-brut>${esc(p.name)}</span></button>`).join('');
    screen.innerHTML = gens.length
      ? `<div class="eo wa eoCercle"><div class="waTete"><img src="m/whatsapp.webp" alt=""><small>Appel vidéo</small></div><div class="eoGens">${ronds}</div><div></div></div>`
      : `<div class="eo wa waVide"><small data-brut>WhatsApp</small><div class="eoCentre"><img class="waMasc" src="m/whatsapp.webp" alt=""><button class="waGros" type="button" data-wa-appel="">Appel vidéo</button></div><div></div></div>`;
  }
  function dessinerPanneau(message = '') {
    const gens = carnet();
    panel.innerHTML = `${backButton}<h2>WhatsApp</h2>
      <p>Appelez en vidéo dans l’œil de BeyaBear’s : l’application ouvre l’appel et prépare un message WhatsApp avec le lien. Votre proche le touche, et son visage apparaît dans l’œil.</p>
      ${gens.length ? `<ul class="favs waListe">${gens.map((p, i) => `<li><button class="btn" type="button" data-wa-appel="${i}">${ICON.call}<span data-brut>${esc(p.name)}</span></button><button class="btn light waEcrire" type="button" data-wa-vers="${i}" aria-label="Écrire à ${esc(p.name)} dans WhatsApp">Écrire</button><button class="x" type="button" data-wa-retirer="${i}" aria-label="Retirer ${esc(p.name)}">×</button></li>`).join('')}</ul>` : ''}
      <div class="row"><button class="btn${gens.length ? ' light' : ''}" type="button" data-wa-appel="">${ICON.call}Appel vidéo par lien WhatsApp</button></div>
      <h3 class="sub">Ajouter <em>une personne</em></h3>
      <form class="stack" id="waForm"><input name="name" maxlength="30" required placeholder="Prénom (ex. Mamie)" aria-label="Prénom" autocomplete="off"><input name="phone" type="tel" maxlength="22" required placeholder="Numéro WhatsApp (ex. 06 12 34 56 78)" aria-label="Numéro WhatsApp" autocomplete="off"><button class="btn light">Ajouter cette personne</button></form>
      <p class="muted" id="waEtat" role="status">${esc(message)}</p>
      <div class="row"><button class="btn light" type="button" data-wa-ouvrir>${ICON.waTrait}Ouvrir WhatsApp</button></div>
      <p class="muted">L’appel vidéo se passe dans l’œil. Pour écrire, WhatsApp s’ouvre dans sa propre application : il n’autorise pas qu’on l’affiche à l’intérieur de l’œil. Les numéros restent sur cet appareil.</p>`;
  }

  function ouvrir({ spoken = '' } = {}) {
    dessinerPanneau();
    dessinerOeil();
    // « Beya, appelle Mamie sur WhatsApp » : l'appel s'ouvre dans l'œil. « Écris à Mamie… » : sa conversation s'ouvre.
    const dit = spoken.toLowerCase();
    const nomme = dit && carnet().find((p) => dit.includes(p.name.toLowerCase()));
    if (!nomme) return;
    if (/appel/.test(dit)) appeler(nomme); else partir(lien(nomme.phone));
  }

  document.addEventListener('click', (evenement) => {
    if (!ouvert()) return;
    const d = evenement.target.closest?.('button')?.dataset || {};
    if (d.waAppel !== undefined) return appeler(d.waAppel === '' ? null : carnet()[Number(d.waAppel)]);
    if (d.waVers !== undefined) { const p = carnet()[Number(d.waVers)]; if (p) partir(lien(p.phone)); return; }
    if ('waOuvrir' in d) return partir(appli());
    if (d.waRetirer !== undefined) {
      store.set('wa', carnet().filter((_, i) => i !== Number(d.waRetirer)));
      dessinerPanneau();
      dessinerOeil();
    }
  });
  document.addEventListener('submit', (evenement) => {
    const f = evenement.target;
    if (f.id !== 'waForm') return;
    evenement.preventDefault();
    const nom = f.name.value.trim(), n = numero(f.phone.value);
    if (!nom) return;
    if (!n) {
      // Un numéro refusé ne fait pas perdre ce qui vient d'être tapé.
      const etat = document.getElementById('waEtat');
      if (etat) etat.textContent = 'Numéro incomplet. Écrivez-le en entier, par exemple 06 12 34 56 78 ou +33 6 12 34 56 78.';
      return f.phone.focus();
    }
    store.set('wa', [...carnet().filter((p) => p.phone !== n), { name: nom, phone: n }].slice(-MAX));
    dessinerPanneau();
    dessinerOeil();
  });

  return { ouvrir, numero };
})();
