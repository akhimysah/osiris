// La mascotte s'invite dans l'appel : elle passe la tête, traverse l'œil ou réagit, chez les deux personnes à la fois.
// C'est un décor posé par-dessus la vidéo : rien n'est ajouté à l'image envoyée, et chacun peut la couper chez soi.
const MASC = (() => {
  const POSES = { coucou: 'coucou', passe: 'marche', rire: 'rire', coeur: 'face', bravo: 'face' };
  const DUREES = { coucou: 3400, passe: 5200, rire: 3200, coeur: 3200, bravo: 3200 };
  const REACTIONS = { rire: '😂', coeur: '❤️', bravo: '👏' };
  const lire = () => { try { return localStorage.getItem('boozzo.masc') !== '0'; } catch { return true; } };
  const etat = { visible: lire() };
  let fin = 0, veille = 0;
  const scene = () => document.querySelector('#screen');

  function jouer(action) {
    if (!etat.visible || !DUREES[action]) return;
    const s = scene();
    if (!s || !s.querySelector('video.remote')) return;
    s.querySelector('.mascScene')?.remove();
    const emoji = REACTIONS[action];
    const el = document.createElement('div');
    el.className = `mascScene mascScene-${emoji ? 'reac' : action}`;
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `<img src="masc-${POSES[action]}.webp" alt="">${emoji ? Array.from({ length: 6 }, (_, i) => `<span style="--i:${i}">${emoji}</span>`).join('') : ''}`;
    s.appendChild(el);
    clearTimeout(fin);
    fin = setTimeout(() => el.remove(), DUREES[action]);
  }

  // Envoie l'animation au correspondant, puis la joue ici.
  function envoyer(action) {
    try { call.line?.envoyer('masc', action); } catch {}
    jouer(action);
  }

  // De temps en temps, elle passe la tête toute seule, tant que l'appel dure.
  function veiller() {
    clearTimeout(veille);
    veille = setTimeout(() => {
      if (typeof call === 'undefined' || !call.connected) return;
      if (!scene()?.querySelector('.subs')) jouer('coucou');
      veiller();
    }, 45000 + Math.random() * 35000);
  }

  function arreter() {
    clearTimeout(veille);
    clearTimeout(fin);
    scene()?.querySelector('.mascScene')?.remove();
  }

  document.addEventListener('click', (event) => {
    const bouton = event.target.closest?.('[data-masc]');
    if (bouton) envoyer(bouton.dataset.masc);
  });
  document.addEventListener('change', (event) => {
    if (event.target.id !== 'mascVisible') return;
    etat.visible = event.target.checked;
    try { localStorage.setItem('boozzo.masc', etat.visible ? '1' : '0'); } catch {}
    if (!etat.visible) scene()?.querySelector('.mascScene')?.remove();
    document.querySelector('.subs')?.classList.toggle('porte', etat.visible);
  });

  return { etat, jouer, envoyer, veiller, arreter };
})();

function mascBlock() {
  return `<div class="trad mascBloc">
      <p><strong>La mascotte s’invite</strong></p>
      <div class="row">
        <button class="btn light" data-masc="coucou" type="button">Coucou</button>
        <button class="btn light" data-masc="passe" type="button">Traverser</button>
        <button class="btn light petitEmoji" data-masc="rire" type="button" aria-label="Rire">😂</button>
        <button class="btn light petitEmoji" data-masc="coeur" type="button" aria-label="Cœur">❤️</button>
        <button class="btn light petitEmoji" data-masc="bravo" type="button" aria-label="Bravo">👏</button>
      </div>
      <label class="muted mascChoix"><input type="checkbox" id="mascVisible" ${MASC.etat.visible ? 'checked' : ''}> Afficher la mascotte sur mon écran</label>
      <p class="muted">Votre correspondant la voit en même temps que vous, sauf s’il l’a coupée chez lui.</p>
    </div>`;
}
