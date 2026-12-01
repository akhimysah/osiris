// WhatsApp depuis l'œil. Remis le 1er décembre 2026 à la demande du fondateur : c'est ce que tout le monde connaît.
// WhatsApp interdit qu'on l'affiche à l'intérieur d'une autre page (son site répond « X-Frame-Options: DENY »), et
// n'offre aucun lecteur à intégrer comme le fait YouTube. On fait donc le plus direct possible : dans l'œil, un
// rond par personne ; on le touche, et le vrai WhatsApp s'ouvre sur sa conversation, d'où l'on écrit ou l'on
// appelle en vidéo. Les numéros restent sur l'appareil. Chargé après youtube.js, avant app.js.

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

  function dessinerOeil() {
    if (!ouvert()) return;
    const gens = carnet();
    const ronds = gens.map((p, i) => `<button class="eoPers waPers" type="button" data-wa-vers="${i}"><b data-brut>${esc(p.name.slice(0, 1).toUpperCase())}</b><span data-brut>${esc(p.name)}</span></button>`).join('');
    screen.innerHTML = `<div class="eo wa eoCercle"><small data-brut>WhatsApp</small>
      <div class="eoGens">${ronds || '<p>Touche le rond vert pour ouvrir WhatsApp.</p>'}</div>
      <div class="eoBas"><button class="eoBtn waOuvrir" type="button" data-wa-ouvrir aria-label="Ouvrir WhatsApp">${ICON.whatsapp}</button></div></div>`;
  }
  function dessinerPanneau(message = '') {
    const gens = carnet();
    panel.innerHTML = `${backButton}<h2>WhatsApp</h2>
      <p>Touchez une personne : le vrai WhatsApp s’ouvre sur sa conversation, pour lui écrire ou l’appeler en vidéo.</p>
      ${gens.length ? `<ul class="favs">${gens.map((p, i) => `<li><button class="btn light" type="button" data-wa-vers="${i}">${ICON.whatsapp}<span data-brut>${esc(p.name)}</span></button><button class="x" type="button" data-wa-retirer="${i}" aria-label="Retirer ${esc(p.name)}">×</button></li>`).join('')}</ul>` : ''}
      <form class="stack" id="waForm"><input name="name" maxlength="30" required placeholder="Prénom (ex. Mamie)" aria-label="Prénom" autocomplete="off"><input name="phone" type="tel" maxlength="22" required placeholder="Numéro WhatsApp (ex. 06 12 34 56 78)" aria-label="Numéro WhatsApp" autocomplete="off"><button class="btn light">Ajouter cette personne</button></form>
      <p class="muted" id="waEtat" role="status">${esc(message)}</p>
      <div class="row"><button class="btn" type="button" data-wa-ouvrir>${ICON.whatsapp}Ouvrir WhatsApp</button></div>
      <p class="muted">WhatsApp s’ouvre dans sa propre application : il n’autorise pas qu’on l’affiche à l’intérieur de l’œil. Revenez à BeyaBear’s quand vous avez fini. Les numéros restent sur cet appareil.</p>`;
  }

  function ouvrir({ spoken = '' } = {}) {
    dessinerPanneau();
    dessinerOeil();
    // « Beya, écris à Mamie sur WhatsApp » : sa conversation s'ouvre.
    const dit = spoken.toLowerCase();
    const nomme = dit && carnet().find((p) => dit.includes(p.name.toLowerCase()));
    if (nomme) partir(lien(nomme.phone));
  }

  document.addEventListener('click', (evenement) => {
    if (!ouvert()) return;
    const d = evenement.target.closest?.('button')?.dataset || {};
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
    if (!n) return dessinerPanneauAvec(f, 'Numéro incomplet. Écrivez-le en entier, par exemple 06 12 34 56 78 ou +33 6 12 34 56 78.');
    store.set('wa', [...carnet().filter((p) => p.phone !== n), { name: nom, phone: n }].slice(-MAX));
    dessinerPanneau();
    dessinerOeil();
  });
  // Un numéro refusé ne fait pas perdre ce qui vient d'être tapé.
  function dessinerPanneauAvec(f, message) {
    const etat = document.getElementById('waEtat');
    if (etat) etat.textContent = message;
    f.phone.focus();
  }

  return { ouvrir, numero };
})();
