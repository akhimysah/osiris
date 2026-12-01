// YouTube dans l'œil. Remis le 1er décembre 2026 à la demande du fondateur : pour les enfants comme pour les
// adultes, YouTube est la base. Il vit à côté de « Vidéos » (les vidéos de la famille et de BeyaBear's).
// On cherche (au clavier ou à la voix : « Beya, mets des comptines sur YouTube »), on garde ses favoris, on peut
// coller un lien. Dans l'œil : des vignettes rondes à toucher, puis la vidéo. La recherche passe par la fonction
// « youtube » du serveur, qui détient la clé et filtre en mode strict. Chargé après videos.js, avant app.js.

const YOUTUBE = (() => {
  const EXEMPLES = [{ id: 'XqZsoesa55w', name: 'Baby Shark' }, { id: 'aqz-KE-bpKQ', name: 'Big Buck Bunny' }];
  const PAR_PAGE = 6;
  // YouTube Kids : l'enfant ne sait pas écrire, il touche un thème. Seules s'affichent les vidéos que YouTube
  // lui-même classe « conçues pour les enfants » (le serveur les trie). La vraie application YouTube Kids ne peut
  // pas s'afficher dans une autre page (son site répond « X-Frame-Options: SAMEORIGIN »).
  const THEMES = [
    { signe: '🎵', nom: 'Comptines', q: 'comptines pour enfants' },
    { signe: '🐻', nom: 'Dessins animés', q: 'dessin animé pour enfants' },
    { signe: '📖', nom: 'Histoires', q: 'histoire pour enfants' },
    { signe: '🐶', nom: 'Animaux', q: 'animaux pour enfants' },
    { signe: '🚒', nom: 'Camions', q: 'camions pour enfants' },
    { signe: '🌙', nom: 'Berceuses', q: 'berceuse pour bébé' },
  ];
  let enfants = false;
  // Mots à retirer d'une phrase comme « Beya, mets des comptines sur YouTube » pour garder la recherche.
  const BRUIT = /\b(beya ?bears?|bea ?bears?|beya|bea|baya|mets?|mettre|lance|ouvre|montre|affiche|joue|cherche|trouve|moi|nous|sur|dans|you ?tube|kids?|videos?|une?|des|du|de la|de|les?|la|l|s il te plait|stp)\b/g;
  const recherche = { q: '', videos: [], message: '' };
  let page = 0, enLecture = '';
  const ouvert = () => typeof state !== 'undefined' && (state.screen === 'youtube' || state.screen === 'ytkids');
  const titre = () => (enfants ? 'YouTube Kids' : 'YouTube');
  const favoris = () => store.get('videos', []);
  const langue = () => (typeof DEMO_LANG === 'string' ? DEMO_LANG : 'fr');

  // L'identifiant d'une vidéo, ou « list:… » pour une playlist, à partir d'un lien collé.
  function identifiant(lien) {
    try {
      const url = new URL(lien.trim());
      const hote = url.hostname.toLowerCase().replace(/^(www\.|m\.|music\.)/, '');
      if (hote !== 'youtu.be' && hote !== 'youtube.com' && hote !== 'youtube-nocookie.com') return '';
      const video = hote === 'youtu.be' ? url.pathname.slice(1) : url.searchParams.get('v') || url.pathname.match(/\/(?:shorts|embed|live)\/([\w-]+)/)?.[1];
      if (/^[\w-]{11}$/.test(video || '')) return video;
      const liste = url.searchParams.get('list');
      return /^[\w-]{12,64}$/.test(liste || '') ? 'list:' + liste : '';
    } catch {
      return '';
    }
  }
  const adresse = (id) => (id.startsWith('list:')
    ? `https://www.youtube-nocookie.com/embed/videoseries?list=${id.slice(5)}&autoplay=1&playsinline=1&rel=0&fs=0`
    : `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0&fs=0`);
  const vignette = (id) => (id.startsWith('list:') ? '' : `https://i.ytimg.com/vi/${id}/mqdefault.jpg`);

  // ---------- Dans l'œil ----------
  // Ce que l'œil propose : les résultats de la dernière recherche, sinon les favoris puis les exemples.
  const choix = () => (recherche.videos.length ? recherche.videos.map((v) => ({ id: v.id, name: v.title }))
    : enfants ? [] : [...favoris(), ...EXEMPLES.filter((e) => !favoris().some((f) => f.id === e.id))]);
  const poser = (html, classe = '') => { screen.innerHTML = `<div class="eo bv yt ${classe}" data-brut>${html}</div>`; };
  function dessinerOeil() {
    if (!ouvert() || enLecture) return;
    const liste = choix(), pages = Math.max(1, Math.ceil(liste.length / PAR_PAGE));
    page %= pages;
    // Côté enfants, tant qu'aucun thème n'est choisi : six gros ronds à toucher.
    if (enfants && !liste.length) {
      const ronds = THEMES.map((t, i) => `<button class="eoPers bvRayon ytTheme" type="button" data-yt-theme="${i}"><b>${t.signe}</b><span>${t.nom}</span></button>`).join('');
      // Le retour vers YouTube est en haut, à côté du titre : en bas, il passerait sous la touche du clavier.
      screen.innerHTML = `<div class="eo bv yt eoCercle"><div class="ytTete"><button class="eoBtn" type="button" data-yt-grands aria-label="Retour à YouTube">‹</button><small data-brut>YouTube Kids</small></div>
        <div class="eoGens">${ronds}${recherche.message ? `<p class="eoNote">${esc(recherche.message)}</p>` : ''}</div><div></div></div>`;
      return;
    }
    const vignettes = liste.slice(page * PAR_PAGE, page * PAR_PAGE + PAR_PAGE).map((v) => `<button type="button" data-yt="${esc(v.id)}">
      ${vignette(v.id) ? `<img src="${esc(vignette(v.id))}" alt="">` : '<i>▶</i>'}<span>${esc(v.name)}</span></button>`).join('');
    poser(`<small>${titre()}</small><div class="bvGrille">${vignettes}${recherche.message ? `<p class="eoNote">${esc(recherche.message)}</p>` : ''}</div>
      <div class="eoBas">${enfants ? '<button class="eoBtn" type="button" data-yt-themes aria-label="Retour">‹</button>' : '<button class="eoBtn ytKids" type="button" data-yt-kids aria-label="YouTube Kids">🧸</button>'}${pages > 1 ? '<button class="eoBtn" type="button" data-yt-page aria-label="Suite">›</button>' : ''}</div>`, 'bvListe');
  }
  function jouer(id) {
    if (!/^(list:)?[\w-]{10,64}$/.test(id) || !ouvert()) return;
    if (typeof stopSpeaking === 'function') stopSpeaking();
    enLecture = id;
    // Lecture dans l'œil : pas de plein écran, l'œil s'agrandit pour regarder, un bouton ramène aux vignettes.
    poser(`<iframe title="${titre()}" allow="autoplay; encrypted-media" playsinline src="${adresse(id)}"></iframe>
      <div></div><div></div><div class="eoBas"><button class="eoBtn" type="button" data-yt-retour aria-label="Retour">‹</button></div>`, 'ytLecture');
    focusEye();
  }

  // ---------- Recherche ----------
  function resultats() {
    if (recherche.message) {
      return `<p class="muted">${esc(recherche.message)}${recherche.q && recherche.message !== 'Recherche…' ? ` <a href="https://www.youtube.com/results?search_query=${encodeURIComponent(recherche.q)}" target="_blank" rel="noopener">Ouvrir la recherche sur YouTube</a>` : ''}</p>`;
    }
    if (!recherche.videos.length) return '';
    return `<p class="muted">Résultats pour « <span data-brut>${esc(recherche.q)}</span> »</p><ul class="favs">${recherche.videos.map((v) => `<li><button class="btn light" type="button" data-yt="${esc(v.id)}">${ICON.youtube}<span data-brut>${esc(v.title)}</span></button><button class="x" type="button" data-yt-garder="${esc(v.id)}" aria-label="Garder en favori">♥</button></li>`).join('')}</ul>`;
  }
  const montrer = () => { const zone = document.getElementById('ytResultats'); if (zone) zone.innerHTML = resultats(); dessinerOeil(); };
  // Cherche, et lance la première vidéo si on l'a demandé à la voix.
  async function chercher(q, lancer = false) {
    Object.assign(recherche, { q, videos: [], message: 'Recherche…' });
    page = 0;
    montrer();
    let r = null, donnees = {};
    try {
      r = await fetch(COMPTE.FONCTIONS + '/youtube', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: COMPTE.CLE, Authorization: 'Bearer ' + COMPTE.CLE },
        body: JSON.stringify({ q, langue: langue(), ...(enfants ? { enfants: true } : {}) }),
      });
      donnees = await r.json().catch(() => ({}));
    } catch {}
    if (recherche.q !== q) return;
    const videos = r?.ok && Array.isArray(donnees.videos) ? donnees.videos : null;
    recherche.videos = videos || [];
    recherche.message = videos ? (videos.length ? '' : 'Aucune vidéo trouvée.')
      : donnees.erreur === 'quota' ? 'Le nombre de recherches du jour est atteint.'
      : donnees.erreur === 'cle' ? 'La recherche YouTube n’est pas encore branchée.'
      : 'La recherche n’a pas abouti.';
    if (!ouvert()) return;
    montrer();
    if (lancer && recherche.videos.length) jouer(recherche.videos[0].id);
  }

  // ---------- Le panneau ----------
  function dessinerPanneau() {
    const ligne = (v, i) => `<li><button class="btn light" type="button" data-yt="${esc(v.id)}">${ICON.youtube}<span data-brut>${esc(v.name)}</span></button>${i >= 0 ? `<button class="x" type="button" data-yt-retirer="${i}" aria-label="Retirer ${esc(v.name)}">×</button>` : ''}</li>`;
    const mes = favoris();
    if (enfants) {
      panel.innerHTML = `${backButton}<h2>YouTube Kids</h2>
        <p>L’enfant touche un thème dans l’œil : rien à écrire. Seules s’affichent les vidéos que YouTube classe « conçues pour les enfants ».</p>
        <div class="row wrap">${THEMES.map((t, i) => `<button class="btn light" type="button" data-yt-theme="${i}"><span data-brut>${t.signe}</span> ${t.nom}</button>`).join('')}</div>
        <form class="line" id="ytCherche"><input name="q" maxlength="80" required placeholder="Chercher une vidéo (ex. comptines)" aria-label="Chercher sur YouTube" autocomplete="off" value="${esc(recherche.q)}"><button class="btn">Chercher</button></form>
        <div id="ytResultats">${resultats()}</div>
        <div class="row"><button class="btn light" type="button" data-go="youtube">‹ Retour à YouTube</button><a class="btn light" href="https://www.youtubekids.com/" target="_blank" rel="noopener">Ouvrir la vraie application YouTube Kids</a></div>
        <p class="muted">La vraie application YouTube Kids n’autorise pas qu’on l’affiche à l’intérieur de l’œil : ici, ce sont les vidéos de YouTube triées pour les enfants. Le contrôle parental de BeyaBear’s s’applique aussi.</p>`;
      return;
    }
    panel.innerHTML = `${backButton}<h2>YouTube dans l’œil</h2>
      <div class="row"><button class="btn ytKidsEntree" type="button" data-go="ytkids">🧸 YouTube Kids : pour les petits</button></div>
      <form class="line" id="ytCherche"><input name="q" maxlength="80" required placeholder="Chercher une vidéo (ex. comptines)" aria-label="Chercher sur YouTube" autocomplete="off" value="${esc(recherche.q)}"><button class="btn">Chercher</button></form>
      <div id="ytResultats">${resultats()}</div>
      <p class="muted">À la voix : « Beya, mets des comptines sur YouTube ».</p>
      ${mes.length ? `<h3 class="sub">Mes <em>favoris</em></h3><ul class="favs">${mes.map((v, i) => ligne(v, i)).join('')}</ul>` : ''}
      <h3 class="sub">Pour <em>commencer</em></h3><ul class="favs">${EXEMPLES.map((v) => ligne(v, -1)).join('')}</ul>
      <details><summary>Ajouter une vidéo par son lien</summary>
        <form class="stack" id="ytLien"><input name="link" type="url" required placeholder="https://youtu.be/…" aria-label="Lien de la vidéo"><input name="name" maxlength="40" placeholder="Nom du favori (facultatif)" aria-label="Nom du favori"><button class="btn light">Lire dans l’œil</button></form>
        <p class="error" id="ytErreur"></p></details>
      <p class="muted">La recherche est filtrée par YouTube (mode strict). Le contrôle parental de BeyaBear’s s’applique aussi ici.</p>`;
  }
  function garder(id, nom) {
    store.set('videos', [{ id, name: nom.slice(0, 40) }, ...favoris().filter((v) => v.id !== id)].slice(0, 12));
  }

  function ouvrir({ spoken = '', enfants: pourEnfants = false } = {}) {
    if (enfants !== pourEnfants) Object.assign(recherche, { q: '', videos: [], message: '' });
    enfants = pourEnfants;
    enLecture = '';
    dessinerPanneau();
    dessinerOeil();
    if (!spoken) return;
    // « Mets Baby Shark » : un favori ou un exemple nommé part tout de suite ; sinon le reste de la phrase est cherché.
    const dit = spoken.toLowerCase();
    const nomme = !enfants && [...favoris(), ...EXEMPLES].find((v) => dit.includes(v.name.toLowerCase()));
    if (nomme) return jouer(nomme.id);
    const q = plain(spoken).replace(/[’']/g, ' ').replace(BRUIT, ' ').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
    if (q.length > 1) chercher(q, true);
  }

  document.addEventListener('click', (evenement) => {
    if (!ouvert()) return;
    const d = evenement.target.closest?.('button')?.dataset || {};
    if (d.yt) return jouer(d.yt);
    if ('ytRetour' in d) { enLecture = ''; return dessinerOeil(); }
    if ('ytPage' in d) { page++; return dessinerOeil(); }
    if ('ytKids' in d) return go('ytkids');
    if ('ytGrands' in d) return go('youtube');
    if (d.ytTheme !== undefined) { const t = THEMES[Number(d.ytTheme)]; if (t) chercher(t.q, false); return; }
    if ('ytThemes' in d) { Object.assign(recherche, { q: '', videos: [], message: '' }); dessinerPanneau(); return dessinerOeil(); }
    if (d.ytRetirer !== undefined) {
      store.set('videos', favoris().filter((_, i) => i !== Number(d.ytRetirer)));
      dessinerPanneau();
      return dessinerOeil();
    }
    if (d.ytGarder) {
      const v = recherche.videos.find((x) => x.id === d.ytGarder);
      if (v) { garder(v.id, v.title); toast('Gardé dans les favoris.'); dessinerPanneau(); }
    }
  });
  document.addEventListener('submit', (evenement) => {
    const f = evenement.target;
    if (f.id !== 'ytCherche' && f.id !== 'ytLien') return;
    evenement.preventDefault();
    if (f.id === 'ytCherche') {
      const q = f.q.value.trim();
      if (q.length > 1) chercher(q, false);
      return;
    }
    const id = identifiant(f.link.value);
    if (!id) { document.getElementById('ytErreur').textContent = 'Lien YouTube non reconnu. Collez le lien complet de la vidéo ou de la playlist.'; return; }
    const nom = f.name.value.trim();
    if (nom) garder(id, nom);
    dessinerPanneau();
    jouer(id);
  });

  return { ouvrir, chercher };
})();
