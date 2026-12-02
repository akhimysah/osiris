// BeyaBear’s — l'application de l'œil.
// La peluche reste immobile : tout se passe dans l'écran rond (#eye).
// Le panneau (#panel) sert de télécommande sur téléphone ou ordinateur.

const $ = (selector, root = document) => root.querySelector(selector);
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = {
  get(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem('boozzo.' + key)) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem('boozzo.' + key, JSON.stringify(value));
    } catch {}
  },
};

const svg = (body, filled) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="${filled ? 'currentColor' : 'none'}" stroke="${filled ? 'none' : 'currentColor'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const ICON = {
  store: svg('<path d="M5 8h14l-1 12H6z"/><path d="M9 8a3 3 0 0 1 6 0"/><path d="M12 11.5v5M9.5 14h5"/>'),
  call: svg('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>'),
  videos: svg('<path d="M8 5v14l11-7z"/>', true),
  youtube: svg('<path d="M8 5v14l11-7z"/>', true),
  ytkids: svg('<path d="M8 5v14l11-7z"/>', true),
  netflix: svg('<text x="12" y="18" text-anchor="middle" font-size="17" font-weight="900" font-family="Arial, sans-serif">N</text>', true),
  disney: svg('<text x="12" y="17" text-anchor="middle" font-size="12" font-weight="900" font-family="Arial, sans-serif">D+</text>', true),
  whatsapp: svg('<path d="M12 3a9 9 0 0 0-7.7 13.6L3 21l4.6-1.2A9 9 0 1 0 12 3Zm-3.1 4.6c.2 0 .5 0 .7.5l.9 2c.1.3 0 .5-.1.7l-.6.8c.7 1.3 1.8 2.300 3.200 3l.8-.9c.2-.2.5-.3.8-.2l1.900.9c.4.2.5.5.4.8-.3 1.100-1.300 1.800-2.400 1.700-3.600-.4-6.800-3.500-7.400-7-.2-1.100.500-2.200 1.600-2.300Z"/>', true),
  groupe: svg('<circle cx="8" cy="9" r="3"/><circle cx="16.5" cy="9.5" r="2.5"/><path d="M2.5 19a5.5 5.5 0 0 1 11 0M14 19a4.5 4.5 0 0 1 7.5-3.3"/>'),
  photo: svg('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),
  chat: svg('<path d="M4 5h16v11H9l-5 4z"/>'),
  games: svg('<rect x="3" y="8" width="18" height="10" rx="5"/><path d="M8 11v4M6 13h4"/><circle cx="16" cy="13" r="1.3"/>'),
  story: svg('<path d="M4 5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2z"/><path d="M8 8h8"/>'),
  iris: svg('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  home: svg('<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>'),
  music: svg('<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>'),
  phone: svg('<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>'),
  next: svg('<path d="M9 6l6 6-6 6"/>'),
  face: svg('<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M9 10v1M15 10v1M9 15c1.8 1.4 4.2 1.4 6 0"/>'),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>'),
  weather: svg('<circle cx="8" cy="8" r="3"/><path d="M8 2v1M2 8h1M3.8 3.8l.7.7M12.2 3.8l-.7.7"/><path d="M8.5 20h8a3.5 3.5 0 0 0 .6-6.9 5 5 0 0 0-9.5 1.3A2.8 2.8 0 0 0 8.5 20z"/>'),
  torch: svg('<path d="M8 3h8l-1.5 5v12a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1V8z"/><path d="M9.5 8h5M12 12v3"/>'),
  fil: svg('<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9.5" r="1.6"/><path d="M4 16l4.5-4 3.5 3 3-2.5 5 4.5"/>'),
  esim: svg('<path d="M7 3h7l4 4v14H7z"/><rect x="10" y="11" width="5" height="6" rx="1"/>'),
  mic: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'),
};
Object.entries(LAB_ICONS).forEach(([id, body]) => (ICON[id] = svg(body)));
// Le menu de l'œil, rangé par familles, six tuiles par page (ordre demandé par le fondateur, 1er décembre 2026).
const duLabo = (id) => LAB_APPS.find((app) => app[0] === id); // les applications définies dans labo.js
const APPS = [
  // 1. Parler
  ['call', 'Appels', 'c-call'],
  ['ecrits', 'Messages', 'c-masc'], // ecrits.js : la messagerie du cercle
  ['whatsapp', 'WhatsApp', 'c-wa'], // whatsapp.js : ouvre le vrai WhatsApp sur la bonne personne
  ['groupe', 'Famille', 'c-call'], // groupe.js : l'appel à plusieurs
  ['fil', 'Fil', 'c-fil'], // fil.js : photos et vidéos du cercle
  ['chat', 'Assistant', 'c-chat'],
  // 2. Regarder et écouter
  ['youtube', 'YouTube', 'c-yt'], // youtube.js : YouTube, et YouTube Kids à l'intérieur
  ['videos', 'Vidéos', 'c-vid'], // videos.js : les vidéos de la famille et de BeyaBear's
  ['netflix', 'Netflix', 'c-nfx'], // ailleurs.js : les abonnements de la maison
  ['disney', 'Disney+', 'c-dsn'],
  duLabo('music'),
  ['story', 'Histoires', 'c-story'],
  // 3. Jouer, apprendre, créer
  ['games', 'Jeux', 'c-games'],
  duLabo('emo'),
  ['edu', 'Éducation', 'c-masc'], // ecole.js : calcul et couleurs
  ['photo', 'Photo', 'c-photo'],
  ['face', 'Visages', 'c-face'],
  duLabo('memory'),
  // 4. Au quotidien
  ['clock', 'Heure', 'c-clock'],
  ['weather', 'Météo', 'c-weather'],
  ['torch', 'Torche', 'c-torch'],
  duLabo('dream'),
  duLabo('locate'),
  ['phone', 'Téléphone', 'c-phone'],
  // 5. La peluche et ses réglages
  ['iris', 'Iris', 'c-iris'],
  duLabo('core'),
  duLabo('link'),
  duLabo('holo'),
  ['esim', 'Club', 'c-esim'],
  ['secure', 'Sécurité', 'c-masc'], // securite.js : contrôle parental
  ['store', 'Beya Store', 'c-store'], // boutique.js : compte et téléchargement des applications
];
// Tout se passe dans BeyaBear’s : aucune tuile n'ouvre l'application ou le site d'un autre éditeur.
// (La liste reste, vide, pour le code qui la parcourt.)
const EXTERNAL = [];
// Les mascottes remplacent les pictogrammes : une image ronde par application.
// Toutes les mascottes tiennent dans une seule image : un seul chargement, donc jamais d'icône vide isolée.
// L'ordre de cette liste est celui de la planche d'images mascottes.jpg (cinq par rangée) : ne rien insérer au
// milieu, sinon toutes les mascottes suivantes se décalent. Les mascottes ajoutées depuis ont chacune leur image.
const MASCOTS = ['call', 'chat', 'clock', 'core', 'dream', 'emo', 'esim', 'face', 'games', 'holo', 'iris', 'link', 'locate', 'memory', 'mic', 'music', 'phone', 'photo', 'story', 'videos', 'torch', 'weather', 'messages', 'youtube'];
MASCOTS.forEach((id, n) => { ICON['m_' + id] = `<span class="masc" style="background-position:${(n % 5) * 25}% ${Math.floor(n / 5) * 25}%"></span>`; });
ICON.mic = ICON.m_mic; // le bouton « Parler » porte la mascotte au micro
APPS.forEach((app) => { if (MASCOTS.includes(app[0])) { ICON[app[0]] = ICON['m_' + app[0]]; app[2] = 'c-masc'; } });
ICON.edu = '<img class="mascImg" src="m/edu.webp" alt="">';
ICON.filTrait = ICON.fil; // le pictogramme au trait reste pour les boutons
ICON.ecrits = '<img class="mascImg" src="m/messages.webp?v=2" alt="">'; // la mascotte à l'enveloppe, fournie par le fondateur
ICON.fil = '<img class="mascImg" src="m/fil.webp" alt="">'; APPS.find(([id]) => id === 'fil')[2] = 'c-masc'; // la mascotte à la pelote de fil
ICON.secure = '<img class="mascImg" src="m/secure.webp" alt="">';
ICON.store = '<img class="mascImg" src="store-icone.webp" alt="">'; APPS.find(([id]) => id === 'store')[2] = 'c-masc'; // la mascotte vendeuse
// WhatsApp garde sa mascotte au téléphone. Netflix et Disney+ portent les icônes fournies par le fondateur, des
// carrés arrondis montrés en entier ; Famille porte la sienne dans un rond, comme les autres mascottes.
ICON.waTrait = ICON.whatsapp; // le pictogramme au trait reste pour les boutons
ICON.whatsapp = '<img class="mascImg" src="m/whatsapp.webp" alt="">'; APPS.find(([id]) => id === 'whatsapp')[2] = 'c-masc';
for (const id of ['netflix', 'disney']) { ICON[id] = `<img class="mascImg" src="m/${id}.webp?v=1" alt="">`; APPS.find((app) => app[0] === id)[2] = 'c-icone'; }
ICON.groupe = '<img class="mascImg" src="m/groupe.webp?v=2" alt="">'; APPS.find((app) => app[0] === 'groupe')[2] = 'c-masc';
EXTERNAL.forEach((app) => { if (MASCOTS.includes(app[0])) { app[3] = 'm_' + app[0]; app[2] = 'c-masc'; } });
const newTab = (url) => (/^https?:/.test(url) ? ' target="_blank" rel="noopener"' : '');
const externalTile = ([, label, color, icon, url], cls = '') => `<a class="${cls}" href="${url}"${newTab(url)}><i class="${color}">${ICON[icon]}</i>${label}</a>`;
// Couleur du bouton et rotation de teinte appliquée à l'image de l'iris.
const COLORS = { Azur: ['#4aa3df', 30], Émeraude: ['#4fb58a', -25], Ambre: ['#d39a45', 220], Violet: ['#9a7be0', 95] };

const params = new URLSearchParams(location.search);
const guestCallId = params.get('appel'); // page d'un proche invité à un appel ponctuel
const contactId = params.get('proche'); // page permanente d'un proche
const guestMode = Boolean(guestCallId || contactId);
const kiosk = params.has('oeil');
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

// Identifiant de cet appareil BeyaBear’s : ses proches lui sont rattachés.
const uuid = () =>
  crypto.randomUUID?.() ??
  '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
const deviceId = guestMode ? '' : store.get('device') || (store.set('device', uuid()), store.get('device'));

const eye = $('#eye');
const screen = $('#screen');
const panel = $('#panel');
const stage = $('#stage');

const DEMO_ONLY = 'Démonstration : cette fonction demande la version complète, avec son serveur.';
const state = {
  screen: 'home', // home (iris) | menu | call | videos | youtube | photo | chat | iris | phone
  color: COLORS[store.get('color')] ? store.get('color') : 'Azur',
  assistant: false,
  server: true, // faux quand la page est servie seule, sans le serveur BeyaBear’s (démonstration)
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
  talk: [], // conversation avec l'assistant : { role, content }
  camera: null,
  shot: '',
  wake: false,
  incoming: null, // appel entrant : { contact, name, call }
  handled: '', // dernier appel entrant accepté ou refusé
  me: null, // côté proche : sa fiche
  newContact: null, // proche dont on affiche le lien : { id, name, jeton }
  newPlush: '', // lien de la peluche qu'on vient de créer, montré une fois en QR code
  family: null, // famille du parent connecté, ou proches que la peluche peut appeler
  renaming: '', // proche en cours de renommage
  relink: '', // proche dont on confirme le nouveau lien
  asPlush: false, // confirmation « cet appareil est la peluche »
  unlinked: false, // la peluche a été retirée par le parent
  pendingRing: null, // sonnerie arrivée pendant l'ouverture d'un appel
  menuPage: 0, // proche dont on affiche le lien
};

// ---------- Outils d'affichage ----------

function toast(message) {
  $('#toast').textContent = message;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => ($('#toast').textContent = ''), 4500);
}
function sayInEye(text, label = '') {
  // Une histoire en cours garde sa scène animée : seul le texte change (histoires.js).
  if (label === 'Histoire' && typeof storyEye === 'function' && storyEye(text)) return;
  // En attendant, l'œil montre l'iris néon et la mascotte de l'application.
  const media = { YouTube: 'youtube', 'YouTube Kids': 'youtube', WhatsApp: 'whatsapp', Visages: 'face', Forfait: 'esim', Club: 'esim', Souvenirs: 'memory', Téléphone: 'phone', Photo: 'photo', Météo: 'weather', Appels: 'call', Appel: 'call', Messages: 'messages', Musique: 'music', Localisation: 'locate', Assistant: text.length > 90 ? '' : 'chat', 'Je réfléchis': 'chat' }[label];
  screen.innerHTML = `<div class="say${text.length > 90 ? ' long' : ''}${label === 'Histoire' ? ' story' : ''}${media ? ' assist media m-' + media : label !== 'Histoire' && state.screen === 'chat' ? ' assist' : ''}"><span>${media ? `<img class="mediaMasc" src="m/${media}.webp" alt="" width="220" height="220">` : ''}${label ? `<small>${esc(L(label))}</small>` : ''}${esc(text)}</span></div>`;
}
function applyColor() {
  $('#iris').style.filter = `hue-rotate(${COLORS[state.color][1]}deg) saturate(1.25)`;
}
function setView(eyeView) {
  stage.classList.toggle('eyeView', eyeView || kiosk);
  $('#viewToggle').textContent = stage.classList.contains('eyeView') ? 'Vue peluche' : 'Agrandir l’œil';
}
// Ce qui se joue dans l'œil doit se voir : on agrandit l'œil et on le ramène à l'écran.
function focusEye() {
  setView(true);
  if (!kiosk) window.scrollTo({ top: 0, behavior: 'smooth' });
}
async function api(path, body) {
  const response = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || 'service_indisponible'), { status: response.status });
  return data;
}
function qrSvg(text) {
  const qr = new QR(-1, 1);
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let path = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) path += `M${c + 2} ${r + 2}h1v1h-1z`;
  return `<svg class="qr" viewBox="0 0 ${n + 4} ${n + 4}" shape-rendering="crispEdges" role="img" aria-label="QR code de l’appel"><rect width="100%" height="100%" fill="#fff"/><path fill="#000" d="${path}"/></svg>`;
}
const backButton = '<button class="back" data-go="menu" type="button">‹ Accueil BeyaBear’s</button>';

// ---------- Navigation ----------

// Écran courant de l'œil ; le style s'en sert pour le bouton de retour de l'écran rond.
function setScreen(name) {
  // Quitter l'écran « Famille », par quelque chemin que ce soit (contrôle parental compris), raccroche l'appel de
  // groupe : la caméra et le micro ne restent jamais ouverts derrière un autre écran.
  if (state.screen === 'groupe' && name !== 'groupe') GROUPE.quitter();
  state.screen = name;
  document.body.dataset.screen = name;
  // Sur téléphone, l'œil dans la peluche est trop petit pour lire : dès qu'une application s'ouvre, l'œil passe en grand.
  if (!kiosk && window.innerWidth <= 700) setView(name !== 'home' && name !== 'menu');
}
function stopCamera() {
  state.camera?.getTracks().forEach((track) => track.stop());
  state.camera = null;
}
// Ouvre un écran de l'œil. Quitte proprement l'activité en cours.
function go(name, options = {}) {
  if (typeof guard === 'function' && guard(name)) return; // contrôle parental (securite.js)
  // Pendant un appel ou une sonnerie, l'écran d'appel garde la main.
  if (name === 'call' && (call.role || call.busy || state.incoming)) return renderCall();
  if (state.incoming) declineIncoming();
  if (state.screen === 'torch') keepAwake(false);
  if (state.screen === 'fil') FIL.annuler(); // une publication en préparation libère la caméra
  if (state.screen === 'ecrits' && name !== 'ecrits') ECRITS.fermer();
  if (state.screen === 'videos' && name !== 'videos') VIDEOS.fermer();
  $('.flood')?.remove();
  endCall(true, false);
  filmQuit();
  stopCamera();
  stopSpeaking();
  if (name !== 'music' && typeof musicStop === 'function') musicStop();
  setScreen(name);
  screen.replaceChildren();
  ({ home: openHome, ecrits: () => ECRITS.ouvrir(options), menu: openMenu, call: openCall, videos: () => VIDEOS.ouvrir(options), youtube: () => YOUTUBE.ouvrir(options), ytkids: () => YOUTUBE.ouvrir({ ...options, enfants: true }), whatsapp: () => WHATSAPP.ouvrir(options), netflix: () => AILLEURS.ouvrir('netflix'), disney: () => AILLEURS.ouvrir('disney'), groupe: () => GROUPE.ouvrir(), photo: openPhoto, chat: openChat, iris: openIris, story: openStories, store: openStore, edu: openEdu, secure: openSecure, clock: openClock, weather: openWeather, torch: openTorch, face: openFaces, phone: openPhone, esim: openEsim, games: openGames, emo: openEmo, music: openMusic, locate: openLocate, core: openCore, link: openLink, memory: openMemory, dream: openDream, holo: openHolo, fil: () => FIL.ouvrir() })[name](options);
  DEFILE.regler(); // une fois l'écran posé : la vidéo du repos ne se charge que si l'œil reste libre
}

function openHome() {
  renderHome();
}
// Le menu de l'œil tient sur deux pages de six grandes tuiles, lisibles sur un petit écran rond.
// Les mascottes vivent : toutes les deux à trois secondes, l'une de celles du menu saute (style.css : mascSaut).
setInterval(() => {
  if (state.screen !== 'menu' || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const mascottes = [...screen.querySelectorAll('.menu .app i.c-masc, .menu .app i.c-icone')];
  const elue = mascottes[Math.floor(Math.random() * mascottes.length)];
  if (!elue || elue.classList.contains('saute')) return;
  elue.classList.add('saute');
  setTimeout(() => elue.classList.remove('saute'), 1000);
}, 2400);
// L'œil au repos montre d'abord la vidéo du fondateur (index.html : #repos), sans son et en boucle. Elle ne se charge
// qu'au moment de jouer, et s'arrête dès que l'œil montre autre chose ou que la page est cachée.
// Si l'appareil refuse de la jouer, on retombe sur les mascottes :
// Le défilé de l'œil au repos. Sur l'accueil, les mascottes passent l'une après l'autre : à chaque tour de l'animation
// (style.css : defileTour), la suivante prend la place. Dans une application dont l'œil reste libre (Messages ou Appels
// sur un téléphone, par exemple), c'est la mascotte de cette application qui reste et qui bouge.
// L'image suivante est chargée d'avance, pour que le changement ne clignote pas.
const DEFILE = (() => {
  const TOUR = ['core', 'call', 'messages', 'photo', 'music', 'story', 'games', 'weather', 'fil', 'clock', 'dream', 'locate', 'memory', 'chat', 'face', 'videos'];
  const A_SOI = { ecrits: 'messages', call: 'call', fil: 'fil', groupe: 'groupe', chat: 'chat', store: 'core', esim: 'esim', secure: 'secure', link: 'link', locate: 'locate', memory: 'memory', photo: 'photo', games: 'games', edu: 'edu', story: 'story', music: 'music', videos: 'videos', youtube: 'youtube', whatsapp: 'whatsapp' };
  const boite = document.getElementById('defile'), image = boite?.querySelector('img');
  if (!image) return { regler() {} };
  const oeil = document.getElementById('eye'), video = document.getElementById('repos');
  let sansVideo = !video || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renoncer = () => { sansVideo = true; oeil.classList.remove('enVideo'); video?.pause(); };
  function jouer() {
    // Sur « Couleur de l'iris », l'œil montre l'iris et sa teinte : ni vidéo ni mascotte par-dessus.
    const iris = state.screen === 'iris';
    oeil.classList.toggle('irisVu', iris);
    oeil.classList.toggle('enVideo', !sansVideo && !iris);
    if (sansVideo) return;
    if (iris || screen.childElementCount || document.hidden) return video.pause();
    // Une lecture interrompue par une pause n'est pas un refus : seuls un refus ou un format illisible font renoncer.
    video.play()?.catch((erreur) => { if (['NotAllowedError', 'NotSupportedError'].includes(erreur?.name)) renoncer(); });
  }
  // Une source illisible passe la main à la suivante ; on ne renonce que si la dernière échoue (l'erreur ne remonte pas : écoute en capture).
  video?.addEventListener('error', (evenement) => { if (evenement.target === video || evenement.target === video.querySelector('source:last-of-type')) renoncer(); }, true);
  new MutationObserver(jouer).observe(screen, { childList: true });
  document.addEventListener('visibilitychange', jouer);
  let rang = 0;
  const adresse = (i) => `m/${TOUR[i % TOUR.length]}.webp`;
  const poser = (src) => { if (image.getAttribute('src') !== src) image.src = src; };
  function regler() {
    const seule = A_SOI[state.screen];
    boite.classList.toggle('seule', Boolean(seule));
    poser(seule ? `m/${seule}.webp` : adresse(rang));
    if (!seule && sansVideo) new Image().src = adresse(rang + 1);
    jouer();
  }
  boite.addEventListener('animationiteration', (evenement) => {
    if (evenement.target !== boite || boite.classList.contains('seule')) return;
    rang = (rang + 1) % TOUR.length;
    regler();
  });
  return { regler };
})();
function openMenu({ page = 0 } = {}) {
  const time = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const tiles = [
    ...APPS.filter(([id]) => appOn(id)).map(([id, label, color]) => `<button class="app" data-go="${id}" type="button"><i class="${color}">${ICON[id]}</i>${label}</button>`),
    ...EXTERNAL.filter(([id]) => appOn(id)).map((app) => externalTile(app, 'app')),
  ];
  const pages = Math.ceil(tiles.length / 6);
  state.menuPage = ((page % pages) + pages) % pages;
  screen.innerHTML = `<div class="menu"><div class="clock">${time}</div><div class="grid">${tiles.slice(state.menuPage * 6, state.menuPage * 6 + 6).join('')}</div>
    <div class="dock"><button data-go="home" type="button" aria-label="Revenir à l’iris">${ICON.home}</button><button data-listen type="button" aria-label="Parler à BeyaBear’s">${ICON.mic}</button><button data-page type="button" aria-label="Autres applications">${ICON.next}</button></div></div>`;
  renderHome();
}
function renderHome() {
  if (homeTab === 'apps') return renderApps(); // onglet Apps de la barre du bas (boutique.js)
  panel.innerHTML = `<span class="pill">La peluche dont l’œil est un écran</span>
    ${homeHero()}
    <div class="row"><button class="btn go" data-listen type="button">${ICON.mic}Parler à BeyaBear’s</button></div>
    ${account() ? '' : '<div class="setup"><b>Première mise en route</b><span>Créez votre compte pour télécharger d’autres applications.</span><button class="btn" data-go="store" type="button">Créer mon compte</button></div>'}
    ${PAS.carte()}
    <h3 class="sub">Idées <em>du moment</em></h3>
    ${homeIdeas()}
    ${homeExtras()}
    ${
      SpeechRecognition
        ? `<label class="check"><input type="checkbox" id="wake" ${state.wake ? 'checked' : ''}> Écouter en continu le mot « Beya »</label>
           <p class="muted">Exemples : « Beya, mets une vidéo », « Beya, appelle », « Beya, raconte une histoire ».</p>`
        : '<p class="muted">La reconnaissance vocale n’est pas disponible dans ce navigateur. Utilisez Chrome ou Safari, ou écrivez à l’assistant.</p>'
    }`;
}

// Une commande vocale ne peut pas ouvrir une autre application toute seule : on affiche un lien à toucher.
function offerExternal([, label, , , url]) {
  screen.innerHTML = `<div class="say"><a class="open" href="${url}"${newTab(url)}><small>Touchez pour ouvrir</small>${label}</a></div>`;
}

// ---------- Téléphone : afficher l'écran du téléphone dans l'œil ----------
// La recopie d'écran est assurée par la carte de la peluche (voir peluche/README.md), pas par cette page :
// quand le téléphone lance la recopie, son écran passe au-dessus de l'œil ; quand il l'arrête, l'œil revient.

function openPhone() {
  sayInEye('Sur le téléphone, lancez la recopie de l’écran vers BeyaBear’s.', 'Téléphone');
  panel.innerHTML = `${backButton}<h2>Mon téléphone dans l’œil</h2>
    <p>Affichez l’écran de votre téléphone dans l’œil de BeyaBear’s pour y retrouver toutes vos applications.</p>
    <p><strong>iPhone</strong><br>Ouvrez le Centre de contrôle, touchez « Recopie de l’écran », puis choisissez « BeyaBear’s ». Pour arrêter, touchez « Arrêter la recopie ».</p>
    <p><strong>Android</strong><br>Reliez le téléphone à la peluche par câble USB, ou en Wi-Fi après l’avoir autorisé une première fois (voir le guide d’installation).</p>
    <p class="muted">La recopie fonctionne uniquement sur la peluche, une fois sa carte installée avec le kit du dossier « peluche ». Le téléphone et la peluche doivent être sur le même Wi-Fi.</p>`;
}

// ---------- Heure : horloge à chiffres rouges dans l'œil ----------

// Segments allumés pour chaque chiffre, dans l'ordre a b c d e f g.
const SEGMENTS = ['1111110', '0110000', '1101101', '1111001', '0110011', '1011011', '1011111', '1110000', '1111111', '1111011'];
const SEGMENT_SHAPES = [
  'x="2" y=".6" width="6" height="1.7"', // a : haut
  'x="7.7" y="1.9" width="1.7" height="6.3"', // b : haut droit
  'x="7.7" y="9.8" width="1.7" height="6.3"', // c : bas droit
  'x="2" y="15.7" width="6" height="1.7"', // d : bas
  'x=".6" y="9.8" width="1.7" height="6.3"', // e : bas gauche
  'x=".6" y="1.9" width="1.7" height="6.3"', // f : haut gauche
  'x="2" y="8.15" width="6" height="1.7"', // g : milieu
];
const ledDigit = (digit, x) =>
  `<g transform="translate(${x} 0)">${SEGMENT_SHAPES.map((shape, i) => `<rect ${shape} rx=".7" class="${SEGMENTS[digit][i] === '1' ? 'on' : 'off'}"/>`).join('')}</g>`;
function ledClock(date = new Date()) {
  const [h1, h2] = String(date.getHours()).padStart(2, '0');
  const [m1, m2] = String(date.getMinutes()).padStart(2, '0');
  return `<div class="led" role="img" aria-label="Il est ${date.getHours()} heures ${date.getMinutes()}"><svg viewBox="0 0 49 18">
    ${ledDigit(h1, 0)}${ledDigit(h2, 11.5)}<g class="colon"><rect x="23.6" y="5" width="1.8" height="1.8" rx=".5" class="on"/><rect x="23.6" y="11.2" width="1.8" height="1.8" rx=".5" class="on"/></g>${ledDigit(m1, 27.5)}${ledDigit(m2, 39)}</svg></div>`;
}
// Quatre cadrans au choix ; le choix est gardé sur l'appareil.
const CLOCK_STYLES = [['led', 'Rouge rétro'], ['aiguilles', 'Aiguilles'], ['neon', 'Néon'], ['ciel', 'Jour et nuit']];
const hhmm = (date) => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
function handClock(date) {
  const s = date.getSeconds(), m = date.getMinutes() + s / 60, h = (date.getHours() % 12) + m / 60;
  const ticks = Array.from({ length: 60 }, (_, i) => `<path d="M50 ${i % 5 ? 7.5 : 6}v${i % 5 ? 1.6 : 4}" stroke="#1b2550" stroke-width="${i % 5 ? 0.5 : 1.3}" stroke-linecap="round" opacity="${i % 5 ? 0.45 : 1}" transform="rotate(${i * 6} 50 50)"/>`).join('');
  const nums = [[12, 50, 19], [3, 84, 53.4], [6, 50, 87.5], [9, 16, 53.4]].map(([n, x, y]) => `<text x="${x}" y="${y}" text-anchor="middle">${n}</text>`).join('');
  return `<div class="handClock" role="img" aria-label="Il est ${date.getHours()} heures ${date.getMinutes()}"><svg viewBox="0 0 100 100">
    <defs><radialGradient id="hcFace" cx=".4" cy=".3" r=".9"><stop offset="0" stop-color="#fffdf5"/><stop offset=".7" stop-color="#f6e7c8"/><stop offset="1" stop-color="#e2c796"/></radialGradient></defs>
    <circle cx="50" cy="50" r="50" fill="#14224f"/><circle cx="50" cy="50" r="46" fill="url(#hcFace)"/>${ticks}${nums}
    <path d="M50 50V27" stroke="#14224f" stroke-width="4" stroke-linecap="round" transform="rotate(${h * 30} 50 50)"/>
    <path d="M50 50V14" stroke="#2e63e0" stroke-width="2.6" stroke-linecap="round" transform="rotate(${m * 6} 50 50)"/>
    <g class="sec" style="animation-delay:-${s}s"><path d="M50 58V12" stroke="#ff4d3d" stroke-width="1" stroke-linecap="round"/></g>
    <circle cx="50" cy="50" r="5.4" fill="#0b1026"/><circle cx="50" cy="50" r="3.8" fill="#2e8bff"/><circle cx="50" cy="50" r="1.8" fill="#061022"/><circle cx="51.3" cy="48.7" r=".9" fill="#fff"/></svg></div>`;
}
function neonClock(date) {
  const s = date.getSeconds(), day = date.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  return `<div class="neonClock" role="img" aria-label="Il est ${date.getHours()} heures ${date.getMinutes()}"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" class="track"/><circle cx="50" cy="50" r="44" class="run" pathLength="60" style="animation-delay:-${s}s" transform="rotate(-90 50 50)"/></svg><b>${hhmm(date)}</b><small>${esc(day)}</small></div>`;
}
function skyClock(date) {
  const t = date.getHours() + date.getMinutes() / 60, day = t >= 7 && t < 19;
  // Le soleil (ou la lune) suit un arc : lever à gauche, zénith en haut, coucher à droite.
  const k = day ? (t - 7) / 12 : ((t + 5) % 24) / 12, x = 14 + k * 72, y = 44 - Math.sin(k * Math.PI) * 26;
  const mood = t < 7 ? 'nuit' : t < 9 ? 'aube' : t < 17 ? 'jour' : t < 19 ? 'soir' : t < 21 ? 'aube' : 'nuit';
  const hello = t < 5 ? 'Bonne nuit' : t < 12 ? 'Bonjour' : t < 18 ? 'Bon après-midi' : t < 22 ? 'Bonsoir' : 'Bonne nuit';
  const stars = day ? '' : [[20, 18], [38, 30], [62, 14], [80, 26], [50, 36], [12, 40], [88, 44]].map(([sx, sy], i) => `<circle class="tw" cx="${sx}" cy="${sy}" r=".9" fill="#fff" style="animation-delay:${i * 0.4}s"/>`).join('');
  const orb = day
    ? `<circle cx="${x}" cy="${y}" r="15" fill="#fff3b0" opacity=".35"/><circle cx="${x}" cy="${y}" r="8.5" fill="#ffcf3f"/><circle cx="${x - 2.4}" cy="${y - 2.4}" r="3" fill="#fff6c9" opacity=".8"/>`
    : `<circle cx="${x}" cy="${y}" r="14" fill="#fff3b0" opacity=".25"/><circle cx="${x}" cy="${y}" r="8" fill="#fff0b8"/><circle cx="${x + 3.4}" cy="${y - 2.6}" r="7" class="bite"/>`;
  return `<div class="skyClock m-${mood}" role="img" aria-label="Il est ${date.getHours()} heures ${date.getMinutes()}"><svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice">${stars}${orb}
    <path class="cloud" d="M20 30q3-6 9-3q5-5 10 1q6 0 5 5H18q-2-3 2-3z"/><path class="h1" d="M0 70q26-16 52-5t48-8v43H0z"/><path class="h2" d="M0 80q30-12 55-3t45-6v29H0z"/></svg><span><small>${hello}</small><b>${hhmm(date)}</b></span></div>`;
}
const CLOCK_FACES = { led: ledClock, aiguilles: handClock, neon: neonClock, ciel: skyClock };
let clockTimer = 0;
function openClock() {
  const style = CLOCK_FACES[store.get('clock')] ? store.get('clock') : 'led';
  let shown = '';
  const show = () => {
    if (state.screen !== 'clock') return clearInterval(clockTimer);
    const now = new Date(), key = style + hhmm(now);
    if (key === shown) return; // on ne redessine qu'au changement de minute : les animations restent fluides
    shown = key;
    screen.innerHTML = CLOCK_FACES[style](now);
  };
  clearInterval(clockTimer);
  clockTimer = setInterval(show, 2000);
  show();
  focusEye();
  const now = new Date();
  panel.innerHTML = `${backButton}<h2>Heure</h2>
    <p>Il est ${now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}, ${now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}.</p>
    <h3 class="sub">Choisir <em>le cadran</em></h3>
    <div class="clockStyles">${CLOCK_STYLES.map(([id, label]) => `<button type="button" data-clock="${id}" class="${id === style ? 'sel' : ''}" aria-pressed="${id === style}"><i class="ck-${id}"></i><span>${label}</span></button>`).join('')}</div>
    <p class="muted">Dites « Beya, quelle heure est-il ? » pour afficher l’heure dans l’œil.</p>`;
}

// ---------- Torche : l'œil éclaire ----------
// L'écran de l'œil passe en blanc (ou en veilleuse orangée). Sur un téléphone Android, la vraie lampe
// du téléphone s'allume en plus ; l'iPhone ne permet pas à une page web de l'allumer.

const torch = { mode: 'white', lamp: false, flood: true };
// Sur un téléphone, l'œil seul éclaire peu : la torche occupe tout l'écran, comme une lampe de poche.
function floodLight() {
  $('.flood')?.remove();
  if (state.screen !== 'torch' || !torch.flood || kiosk) return;
  document.body.insertAdjacentHTML(
    'beforeend',
    `<div class="flood flood-${torch.mode}"><div class="row"><button class="btn" data-go="menu" type="button">Éteindre</button><button class="btn light" type="button" data-torch="${torch.mode === 'white' ? 'night' : 'white'}">${torch.mode === 'white' ? 'Veilleuse' : 'Lumière blanche'}</button><button class="btn light" id="torchEye" type="button">Voir dans l’œil</button></div></div>`,
  );
}
async function phoneLamp(on) {
  const track = state.camera?.getVideoTracks()[0];
  if (!on) return stopCamera();
  if (track || !/Android/i.test(navigator.userAgent)) return;
  try {
    const stream = await camera({ video: { facingMode: 'environment' }, audio: false });
    if (state.screen !== 'torch') return stream.getTracks().forEach((t) => t.stop());
    state.camera = stream;
    const [video] = stream.getVideoTracks();
    if (!video.getCapabilities?.().torch) return stopCamera();
    await video.applyConstraints({ advanced: [{ torch: true }] });
    torch.lamp = true;
    renderTorch();
  } catch {
    stopCamera();
  }
}
function renderTorch() {
  screen.innerHTML = `<div class="beam beam-${torch.mode}"></div>`;
  panel.innerHTML = `${backButton}<h2>Torche</h2>
    <p>L’œil de BeyaBear’s éclaire. ${torch.lamp ? 'La lampe du téléphone est allumée aussi.' : 'Montez la luminosité de l’écran au maximum pour plus de lumière.'}</p>
    <div class="row">
      <button class="btn ${torch.mode === 'white' ? '' : 'light'}" type="button" data-torch="white" aria-pressed="${torch.mode === 'white'}">Lumière blanche</button>
      <button class="btn ${torch.mode === 'night' ? '' : 'light'}" type="button" data-torch="night" aria-pressed="${torch.mode === 'night'}">Veilleuse</button>
    </div>
    <div class="row"><button class="btn" id="torchFull" type="button">Éclairer en plein écran</button><button class="btn light" data-go="menu" type="button">Éteindre</button></div>
    <p class="muted">Sur la peluche, une vraie petite lampe LED pourra être ajoutée à côté de l’écran et commandée de la même façon.</p>`;
}
function openTorch({ mode = 'white' } = {}) {
  Object.assign(torch, { mode, lamp: false, flood: true });
  renderTorch();
  floodLight();
  focusEye();
  keepAwake(true);
  phoneLamp(true);
}

// ---------- Météo : le temps qu'il fait là où habite la personne ----------
// Données : Open-Meteo (service ouvert, sans clé ; gratuit pour un usage non commercial).

const WEATHER = [
  [[0], 'Ciel dégagé', 'sun'],
  [[1, 2], 'Éclaircies', 'partly'],
  [[3], 'Couvert', 'cloud'],
  [[45, 48], 'Brouillard', 'fog'],
  [[51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82], 'Pluie', 'rain'],
  [[71, 73, 75, 77, 85, 86], 'Neige', 'snow'],
  [[95, 96, 99], 'Orage', 'storm'],
];
const weatherKind = (code) => WEATHER.find(([codes]) => codes.includes(code)) || [[], 'Temps variable', 'cloud'];
const SKY = {
  sun: '<circle cx="50" cy="42" r="17" fill="#ffd34d"/><g stroke="#ffd34d" stroke-width="4" stroke-linecap="round"><path d="M50 12v8M50 64v8M20 42h8M72 42h8M29 21l6 6M65 57l6 6M71 21l-6 6M35 57l-6 6"/></g>',
  partly: '<circle cx="38" cy="32" r="13" fill="#ffd34d"/><path d="M36 66h30a12 12 0 0 0 2-23.8A17 17 0 0 0 35 46a10 10 0 0 0 1 20z" fill="#f4f7fb"/>',
  cloud: '<path d="M30 64h38a14 14 0 0 0 2.3-27.8A20 20 0 0 0 31 41a11.5 11.5 0 0 0-1 23z" fill="#e8edf3"/>',
  fog: '<path d="M30 52h38a14 14 0 0 0 2.3-27.8A20 20 0 0 0 31 29a11.5 11.5 0 0 0-1 23z" fill="#dfe5ec"/><g stroke="#dfe5ec" stroke-width="4" stroke-linecap="round"><path d="M26 62h48M32 71h36"/></g>',
  rain: '<path d="M30 54h38a14 14 0 0 0 2.3-27.8A20 20 0 0 0 31 31a11.5 11.5 0 0 0-1 23z" fill="#dfe5ec"/><g stroke="#6cc3ff" stroke-width="4" stroke-linecap="round"><path d="M38 62l-3 9M51 62l-3 9M64 62l-3 9"/></g>',
  snow: '<path d="M30 54h38a14 14 0 0 0 2.3-27.8A20 20 0 0 0 31 31a11.5 11.5 0 0 0-1 23z" fill="#eef2f7"/><g fill="#fff"><circle cx="37" cy="66" r="3"/><circle cx="50" cy="70" r="3"/><circle cx="63" cy="66" r="3"/></g>',
  storm: '<path d="M30 52h38a14 14 0 0 0 2.3-27.8A20 20 0 0 0 31 29a11.5 11.5 0 0 0-1 23z" fill="#c9d1db"/><path d="M53 54l-9 13h8l-4 11 12-15h-8z" fill="#ffd34d"/>',
};
const skyIcon = (kind) => `<svg viewBox="0 0 100 84" aria-hidden="true">${SKY[kind]}</svg>`;
const weather = { place: store.get('place', null), data: null, message: '', view: 'card', frames: null, layer: '' };
async function loadWeather() {
  if (!weather.place) return;
  weather.message = 'Je regarde le ciel…';
  renderWeather();
  try {
    const { latitude, longitude } = weather.place;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=4`;
    const response = await fetch(url);
    if (!response.ok) throw new Error('weather');
    weather.data = await response.json();
    weather.message = '';
  } catch {
    weather.data = null;
    weather.message = 'La météo n’est pas disponible pour l’instant.';
  }
  if (state.screen === 'weather') renderWeather();
}
async function setPlace(name) {
  weather.message = 'Je cherche cette ville…';
  renderWeather();
  try {
    const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=fr`);
    const found = (await response.json()).results?.[0];
    if (!found) throw new Error('place');
    weather.place = { name: found.name, region: found.admin1 || found.country || '', latitude: found.latitude, longitude: found.longitude };
    store.set('place', weather.place);
    return loadWeather();
  } catch {
    weather.message = 'Je n’ai pas trouvé cette ville. Vérifiez son nom.';
    renderWeather();
  }
}
function useMyPosition() {
  if (!navigator.geolocation) return toast('La position n’est pas disponible sur cet appareil.');
  weather.message = 'Je cherche où vous êtes…';
  renderWeather();
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      weather.place = { name: 'Ma position', region: '', latitude: Math.round(coords.latitude * 100) / 100, longitude: Math.round(coords.longitude * 100) / 100 };
      store.set('place', weather.place);
      loadWeather();
    },
    () => {
      weather.message = 'Position refusée. Écrivez plutôt le nom de votre ville.';
      renderWeather();
    },
    { timeout: 10000 },
  );
}
// ---------- Carte météo animée ----------
// Fond de carte : OpenStreetMap. Images animées : RainViewer (nuages vus par satellite quand ils sont
// disponibles, sinon les pluies vues par radar). Les deux demandent une mention de leur origine.

const MAP_ZOOM = 6; // vue régionale : environ 1 200 km de large
// Position d'un lieu en nombre de tuiles, à ce niveau de zoom.
function tilePosition({ latitude, longitude }) {
  const n = 2 ** MAP_ZOOM;
  const rad = (latitude * Math.PI) / 180;
  return { x: ((longitude + 180) / 360) * n, y: ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n };
}
async function loadMapFrames() {
  try {
    const response = await fetch('https://api.rainviewer.com/public/weather-maps.json');
    const data = await response.json();
    const clouds = data.satellite?.infrared || [];
    const rain = [...(data.radar?.past || []), ...(data.radar?.nowcast || [])];
    const useClouds = clouds.length > 2;
    const list = (useClouds ? clouds : rain).slice(-8);
    if (!list.length) throw new Error('frames');
    weather.layer = useClouds ? 'Nuages' : 'Pluies';
    weather.frames = list.map((frame) => ({ time: frame.time, base: data.host + frame.path, suffix: useClouds ? '/0/0_0.png' : '/2/1_1.png' }));
  } catch {
    weather.frames = [];
  }
}
let mapTimer = 0;
async function showWeatherMap() {
  clearInterval(mapTimer);
  if (!weather.place) return;
  screen.innerHTML = '<div class="say"><span><small>Carte météo</small>Je charge la carte…</span></div>';
  if (!weather.frames?.length) await loadMapFrames();
  if (state.screen !== 'weather' || weather.view !== 'map') return;
  if (!weather.frames.length) {
    screen.innerHTML = '<div class="say"><span><small>Carte météo</small>La carte n’est pas disponible pour l’instant.</span></div>';
    return;
  }
  const { x, y } = tilePosition(weather.place);
  const [tx, ty] = [Math.floor(x), Math.floor(y)];
  const n = 2 ** MAP_ZOOM;
  // Grille de 3 × 3 tuiles, chacune large comme la moitié de l'œil, centrée sur le lieu.
  const cells = [];
  for (let row = -1; row <= 1; row++) for (let col = -1; col <= 1; col++) cells.push({ col, row, tx: (((tx + col) % n) + n) % n, ty: ty + row });
  const place = (cell) => `style="left:${(cell.col + 1) * 33.3334}%;top:${(cell.row + 1) * 33.3334}%"`;
  const layer = (frame, i) =>
    `<div class="frame${i === weather.frames.length - 1 ? ' on' : ''}">${cells.map((cell) => `<img alt="" ${place(cell)} src="${frame.base}/256/${MAP_ZOOM}/${cell.tx}/${cell.ty}${frame.suffix}">`).join('')}</div>`;
  screen.innerHTML = `<div class="map"><div class="tiles" style="left:${50 - (1 + x - tx) * 50}%;top:${50 - (1 + y - ty) * 50}%">
      ${cells.map((cell) => `<img alt="" ${place(cell)} src="https://tile.openstreetmap.org/${MAP_ZOOM}/${cell.tx}/${cell.ty}.png">`).join('')}
      ${weather.frames.map(layer).join('')}
    </div><i class="pin"></i><span class="badge" id="mapTime"></span></div>`;
  let index = weather.frames.length - 1;
  const step = () => {
    const frames = document.querySelectorAll('#screen .frame');
    if (state.screen !== 'weather' || weather.view !== 'map' || !frames.length) return clearInterval(mapTimer);
    index = (index + 1) % frames.length;
    frames.forEach((frame, i) => frame.classList.toggle('on', i === index));
    const time = new Date(weather.frames[index].time * 1000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    $('#mapTime').textContent = `${weather.layer} · ${time}`;
  };
  step();
  // Pause plus longue sur la dernière image, comme à la télévision.
  mapTimer = setInterval(step, 650);
}
function renderWeather() {
  if (state.screen !== 'weather') return;
  const { place, data } = weather;
  const now = data?.current;
  const [, label, kind] = weatherKind(now?.weather_code);
  // Dans l'œil : la carte animée, ou la fiche du temps qu'il fait.
  if (weather.view === 'map' && place) showWeatherMap();
  else screen.innerHTML = now
    ? `<div class="sky sky-${kind}"><small>${esc(place.name)}</small>${skyIcon(kind)}<strong>${Math.round(now.temperature_2m)}°</strong><span>${label}</span><em>${Math.round(data.daily.temperature_2m_min[0])}° / ${Math.round(data.daily.temperature_2m_max[0])}°</em></div>`
    : `<div class="skyAsk"><i class="sun"></i><i class="cl c1"></i><i class="cl c2"></i><i class="cl c3"></i><i class="hill h1"></i><i class="hill h2"></i><span><img class="mediaMasc" src="m/weather.webp" alt="" width="220" height="220"><small>Météo</small><b>${esc(weather.message || 'Où habitez-vous ?')}</b></span></div>`;
  const days = data
    ? data.daily.time
        .slice(1)
        .map((day, i) => {
          const [, dayLabel, dayKind] = weatherKind(data.daily.weather_code[i + 1]);
          const name = new Date(day + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'long' });
          return `<li class="day"><i>${skyIcon(dayKind)}</i><span><strong>${name}</strong> · ${dayLabel}</span><b>${Math.round(data.daily.temperature_2m_min[i + 1])}° / ${Math.round(data.daily.temperature_2m_max[i + 1])}°</b></li>`;
        })
        .join('')
    : '';
  panel.innerHTML = `${backButton}<h2>Météo</h2>
    ${now ? `<p><strong>${esc(place.name)}</strong>${place.region ? ', ' + esc(place.region) : ''} : ${label.toLowerCase()}, ${Math.round(now.temperature_2m)}° maintenant.</p>` : `<p>${esc(weather.message || 'Indiquez la ville où vous habitez : BeyaBear’s affiche le temps qu’il y fait dans son œil.')}</p>`}
    ${place ? `<div class="row"><button class="btn" id="mapToggle" type="button">${weather.view === 'map' ? 'Voir la météo du jour' : 'Voir la carte animée'}</button></div>` : ''}
    ${weather.view === 'map' ? '<p class="muted">Les nuages ou les pluies des dernières heures défilent dans l’œil, autour de votre ville.</p>' : ''}
    ${days ? `<ul class="favs">${days}</ul>` : ''}
    <form class="line" id="placeForm"><input name="city" maxlength="60" required placeholder="Votre ville (ex. Lyon)" aria-label="Votre ville" value="${place && place.name !== 'Ma position' ? esc(place.name) : ''}" autocomplete="off"><button class="btn">Valider</button></form>
    <div class="row"><button class="btn light" id="locate" type="button">Utiliser ma position</button></div>
    <p class="muted">La ville est gardée sur cet appareil. Données météo : Open-Meteo. Carte : © contributeurs OpenStreetMap, images RainViewer.</p>`;
}
function openWeather({ map = false } = {}) {
  weather.view = map ? 'map' : 'card';
  focusEye();
  renderWeather();
  if (weather.place) loadWeather();
}

// ---------- Visages : reconnaître les personnes enregistrées ----------
// Tout se passe sur l'appareil : la bibliothèque face-api (open source, MIT) calcule une empreinte du visage,
// gardée uniquement dans le navigateur de cet appareil. Aucune image ni empreinte n'est envoyée ailleurs.
// Chaque personne s'enregistre elle-même, avec son accord (celui d'un parent pour un enfant).

const FACE_MATCH = 0.5; // distance maximale entre deux empreintes d'une même personne
const faces = () => store.get('faces', []);
const faceDistance = (a, b) => Math.sqrt(a.reduce((sum, v, i) => sum + (v - b[i]) ** 2, 0));
// Renvoie la personne enregistrée la plus proche de l'empreinte, ou null si aucune n'est assez proche.
function matchFace(descriptor, known = faces()) {
  let best = null;
  for (const person of known) {
    const distance = faceDistance(descriptor, person.d);
    if (distance < FACE_MATCH && (!best || distance < best.distance)) best = { name: person.name, distance };
  }
  return best;
}
function loadFaceLibrary() {
  return (loadFaceLibrary.loading ??= (async () => {
    await new Promise((resolve, reject) => {
      document.head.append(Object.assign(document.createElement('script'), { src: 'face/face-api.js', onload: resolve, onerror: reject }));
    });
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri('face'),
      faceapi.nets.faceLandmark68TinyNet.loadFromUri('face'),
      faceapi.nets.faceRecognitionNet.loadFromUri('face'),
    ]);
  })());
}
// Empreinte du visage visible dans la vidéo, ou null s'il n'y en a pas.
async function readFace(video) {
  const found = await faceapi
    .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 }))
    .withFaceLandmarks(true)
    .withFaceDescriptor();
  return found ? Array.from(found.descriptor, (v) => Math.round(v * 1e4) / 1e4) : null;
}
const faceState = { ready: false, status: 'Préparation…', last: '' };
function renderFaces() {
  const list = faces();
  panel.innerHTML = `${backButton}<h2>Visages</h2>
    <p>BeyaBear’s reconnaît les personnes qui se sont enregistrées et les salue par leur prénom.</p>
    <p class="notice">Chaque personne s’enregistre elle-même, avec son accord (celui d’un parent pour un enfant). L’empreinte du visage reste sur cet appareil et peut être effacée à tout moment.</p>
    <p><strong id="faceStatus">${esc(faceState.status)}</strong></p>
    <form class="line" id="faceForm"><input name="name" maxlength="30" required placeholder="Prénom à enregistrer" aria-label="Prénom" autocomplete="off"><button class="btn" ${faceState.ready ? '' : 'disabled'}>Enregistrer ce visage</button></form>
    ${list.length ? `<p class="muted">Personnes enregistrées</p><ul class="favs">${list.map((person, i) => `<li><span class="btn light">${esc(person.name)}</span><button class="x" type="button" data-unface="${i}" aria-label="Effacer ${esc(person.name)}">×</button></li>`).join('')}</ul>` : '<p class="muted">Personne n’est encore enregistré.</p>'}`;
}
function faceStatus(text) {
  faceState.status = text;
  if ($('#faceStatus')) $('#faceStatus').textContent = text;
  const badge = $('.badge', screen);
  if (badge) {
    badge.textContent = text;
    badge.dataset.s = /^Bonjour/.test(text) ? 'ok' : /^Visage/.test(text) ? 'vu' : '';
  }
}
async function openFaces() {
  Object.assign(faceState, { ready: false, status: 'Préparation de la reconnaissance…', last: '' });
  renderFaces();
  sayInEye('Je me prépare…', 'Visages');
  try {
    const [stream] = await Promise.all([camera({ video: { facingMode: 'user' }, audio: false }), loadFaceLibrary()]);
    if (state.screen !== 'face' || state.camera) return stream.getTracks().forEach((track) => track.stop());
    state.camera = stream;
  } catch (error) {
    if (state.screen !== 'face') return;
    const message = error?.name ? cameraError(error) : 'La reconnaissance des visages n’a pas pu se charger.';
    sayInEye(message, 'Visages');
    return faceStatus(message);
  }
  screen.innerHTML = '<video class="mirror" autoplay playsinline muted></video><span class="badge faceBadge"></span>';
  const video = $('video', screen);
  showStream(video, state.camera);
  focusEye();
  faceState.ready = true;
  renderFaces();
  faceStatus('Regardez l’œil…');
  // Reconnaissance en continu tant que l'écran Visages est ouvert.
  const stream = state.camera;
  while (state.screen === 'face' && state.camera === stream) {
    try {
      if (video.videoWidth) {
        const descriptor = await readFace(video);
        if (state.screen !== 'face' || state.camera !== stream) break;
        faceState.descriptor = descriptor;
        const match = descriptor && matchFace(descriptor);
        const name = match?.name || '';
        faceStatus(!descriptor ? 'Aucun visage devant l’œil.' : name ? `Bonjour, ${name} !` : faces().length ? 'Visage non reconnu.' : 'Visage détecté. Enregistrez-le avec votre prénom.');
        // Salue à voix haute une seule fois à chaque nouvelle personne reconnue.
        if (name && name !== faceState.last && window.speechSynthesis && !window.speechSynthesis.speaking) {
          const hello = new SpeechSynthesisUtterance(`Bonjour, ${name} !`);
          hello.lang = 'fr-FR';
          hello.voice = frenchVoice() || null;
          window.speechSynthesis.speak(hello);
        }
        faceState.last = name;
      }
    } catch {
      faceStatus('La reconnaissance a rencontré un problème.');
    }
    await new Promise((resolve) => setTimeout(resolve, 700));
  }
}
function enrollFace(name) {
  if (!faceState.descriptor) return toast('Placez votre visage bien en face de l’œil, puis réessayez.');
  store.set('faces', [...faces().filter((person) => person.name.toLowerCase() !== name.toLowerCase()), { name, d: faceState.descriptor }].slice(-12));
  faceState.last = '';
  renderFaces();
  toast(`Visage de ${name} enregistré sur cet appareil.`);
}

// ---------- Club ----------
// L'abonnement de la famille (club.js). Il remplace l'ancien aperçu « Forfait eSIM », qui ne vendait rien.
function openEsim() {
  CLUB.ouvrir();
}

// ---------- Iris ----------

function openIris() {
  panel.innerHTML = `${backButton}<h2>Couleur de l’iris</h2><p class="muted">Choisissez la teinte de l’œil.</p>
    <div class="colors">${Object.entries(COLORS)
      .map(([name, [hex]]) => `<button type="button" data-color="${name}" class="${name === state.color ? 'sel' : ''}" aria-pressed="${name === state.color}" style="background:${hex}" aria-label="${name}" title="${name}"></button>`)
      .join('')}</div><p id="colorName">${state.color}</p>`;
}
function setColor(name) {
  state.color = name;
  store.set('color', name);
  applyColor();
  if (state.screen === 'iris') openIris();
}

// ---------- Photo ----------

// Affiche un flux caméra dans une vidéo muette et lance la lecture : sans cela, certains
// navigateurs restent figés sur la première image.
function showStream(video, stream) {
  video.srcObject = stream;
  video.play().catch(() => {});
}
async function camera(constraints) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('indisponible');
  return navigator.mediaDevices.getUserMedia(constraints);
}
function cameraError(error) {
  return error?.name === 'NotAllowedError'
    ? 'Autorisez la caméra et le micro dans le navigateur, puis réessayez.'
    : 'Caméra indisponible sur cet appareil.';
}
// Les filtres de la caméra, façon réseaux sociaux : une teinte ou un décor animé par-dessus l'image.
// Avec un filtre, la caméra est dessinée sur un canevas carré (canvas.filtreVue) posé sur la vidéo : c'est ce canevas
// que l'on voit, que la photo capture et que le film enregistre. Sans filtre, rien ne change : la vidéo seule.
// Les filtres « visage » (beauté, chien, chat, lunettes, couronne) suivent le visage : la reconnaissance tourne dans
// l'appareil (MediaPipe Face Landmarker, licence Apache 2.0, rangé dans visage/) ; aucune image ne quitte le téléphone.
const FILTRES = [['aucun', 'Normal', '◯'], ['beaute', 'Beauté', '✨'], ['chien', 'Chien', '🐶'], ['chat', 'Chat', '🐱'], ['douceur', 'Douceur', '🌸'], ['paillettes', 'Paillettes', '💎'], ['neon', 'Néon', '⚡'], ['lunettes', 'Lunettes', '🕶️'], ['couronne', 'Couronne', '👑'], ['coeurs', 'Cœurs', '❤️'], ['fete', 'Fête', '🎉'], ['mascotte', 'Mascotte', '👋'], ['nb', 'Noir & blanc', '🎞️']];
const FILTRES_VISAGE = ['beaute', 'chien', 'chat', 'douceur', 'paillettes', 'neon', 'lunettes', 'couronne'];
const FILTRE = (() => {
  const mascotte = new Image();
  const hasard = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
  const teinte = (g, mode, couleur, force = 1) => { g.save(); g.globalCompositeOperation = mode; g.globalAlpha = force; g.fillStyle = couleur; g.fillRect(0, 0, 640, 640); g.restore(); };
  const CONFETTIS = ['#ff5fa2', '#ffd23f', '#35c98a', '#4fb4ff', '#8a6bff', '#ff9a3d'];
  // ----- Le suivi du visage : chargé seulement quand un filtre « visage » est choisi.
  let suivi = null, chargement = null, horloge = 0, langue = 0, flou = null;
  function charger() {
    chargement ||= (async () => {
      const lib = await import('./visage/vision_bundle.mjs');
      const fichiers = await lib.FilesetResolver.forVisionTasks('visage/wasm');
      const options = (delegate) => ({ baseOptions: { modelAssetPath: 'visage/face_landmarker.task', delegate }, runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true });
      suivi = await lib.FaceLandmarker.createFromOptions(fichiers, options('GPU')).catch(() => lib.FaceLandmarker.createFromOptions(fichiers, options('CPU')));
    })();
    return chargement;
  }
  const OVALE = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
  const ellipse = (g, x, y, rx, ry, couleur) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fillStyle = couleur; g.fill(); };
  function visage(g, video, nom, t) {
    if (!suivi) return;
    const w = video.videoWidth, h = video.videoHeight, cote = Math.min(w, h);
    let lu;
    try { lu = suivi.detectForVideo(video, (horloge = Math.max(horloge + 1, performance.now()))); } catch { return; }
    const points = lu.faceLandmarks?.[0];
    if (!points) { langue = 0; return; }
    // Du repère de la caméra au canevas carré, en miroir.
    const P = (i) => ({ x: 640 - ((points[i].x * w - (w - cote) / 2) / cote) * 640, y: ((points[i].y * h - (h - cote) / 2) / cote) * 640 });
    let gauche = P(234), droite = P(454);
    if (droite.x < gauche.x) [gauche, droite] = [droite, gauche];
    const large = Math.hypot(droite.x - gauche.x, droite.y - gauche.y), angle = Math.atan2(droite.y - gauche.y, droite.x - gauche.x);
    const haut = P(10), nez = P(4), levre = P(14), oeilA = P(33), oeilB = P(263);
    const pose = (p, dessin) => { g.save(); g.translate(p.x, p.y); g.rotate(angle); dessin(); g.restore(); };
    const bouche = lu.faceBlendshapes?.[0]?.categories.find((c) => c.categoryName === 'jawOpen')?.score || 0;
    if (nom === 'beaute') {
      // Peau adoucie : une copie légèrement floue (réduite puis agrandie) dans l'ovale du visage, un peu de lumière, du rose aux joues.
      flou ||= Object.assign(document.createElement('canvas'), { width: 160, height: 160 });
      flou.getContext('2d').drawImage(g.canvas, 0, 0, 160, 160);
      g.save(); g.beginPath(); OVALE.forEach((i, n) => { const p = P(i); n ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); }); g.closePath(); g.clip();
      g.globalAlpha = 0.5; g.imageSmoothingQuality = 'high'; g.drawImage(flou, 0, 0, 640, 640);
      g.globalAlpha = 0.16; g.globalCompositeOperation = 'soft-light'; g.fillStyle = '#fff'; g.fillRect(0, 0, 640, 640);
      g.restore();
      for (const i of [50, 280]) { const p = P(i), r = large * 0.17, rose = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r); rose.addColorStop(0, 'rgba(255, 105, 140, .20)'); rose.addColorStop(1, 'rgba(255, 105, 140, 0)'); g.fillStyle = rose; g.fillRect(p.x - r, p.y - r, r * 2, r * 2); }
      teinte(g, 'soft-light', '#ffd9c2', 0.25);
      g.save(); g.globalCompositeOperation = 'screen'; g.globalAlpha = 0.16; g.drawImage(flou, 0, 0, 640, 640); g.restore(); // un halo lumineux
    }
    if (nom === 'chien') {
      const ombre = (flou2, couleur = 'rgba(40, 20, 8, .45)') => { g.shadowColor = couleur; g.shadowBlur = flou2; g.shadowOffsetY = large * 0.015; };
      pose(haut, () => {
        for (const s of [-1, 1]) {
          g.save(); g.translate(s * large * 0.45, -large * 0.17); g.rotate(-s * 0.36); g.scale(s, 1);
          const oreille = (e) => { g.beginPath(); g.moveTo(0, -large * 0.04 * e); g.bezierCurveTo(large * 0.2 * e, -large * 0.05 * e, large * 0.24 * e, large * 0.3 * e, large * 0.08 * e, large * 0.52 * e); g.bezierCurveTo(-large * 0.06 * e, large * 0.6 * e, -large * 0.2 * e, large * 0.3 * e, -large * 0.14 * e, large * 0.06 * e); g.bezierCurveTo(-large * 0.11 * e, -large * 0.02 * e, -large * 0.05 * e, -large * 0.04 * e, 0, -large * 0.04 * e); g.closePath(); };
          const poil = g.createLinearGradient(-large * 0.15, 0, large * 0.2, large * 0.5); poil.addColorStop(0, '#a8703f'); poil.addColorStop(0.55, '#7b4a25'); poil.addColorStop(1, '#4e2c14');
          ombre(large * 0.08); oreille(1); g.fillStyle = poil; g.fill(); g.shadowColor = 'transparent';
          g.save(); g.translate(large * 0.01, large * 0.08); const creux = g.createLinearGradient(0, 0, 0, large * 0.4); creux.addColorStop(0, '#e9b48c'); creux.addColorStop(1, '#b9774d'); oreille(0.62); g.fillStyle = creux; g.globalAlpha = 0.9; g.fill(); g.restore();
          g.restore();
        }
      });
      pose(nez, () => {
        const r = large * 0.12, truffe = g.createRadialGradient(-r * 0.3, -r * 0.4, r * 0.1, 0, 0, r * 1.1); truffe.addColorStop(0, '#5a4a46'); truffe.addColorStop(0.5, '#1f1614'); truffe.addColorStop(1, '#070504');
        ombre(large * 0.05, 'rgba(0, 0, 0, .5)');
        g.beginPath(); g.moveTo(-r, -r * 0.25); g.bezierCurveTo(-r, -r * 0.85, r, -r * 0.85, r, -r * 0.25); g.bezierCurveTo(r, r * 0.45, r * 0.3, r * 0.8, 0, r * 0.8); g.bezierCurveTo(-r * 0.3, r * 0.8, -r, r * 0.45, -r, -r * 0.25); g.closePath(); g.fillStyle = truffe; g.fill(); g.shadowColor = 'transparent';
        ellipse(g, -r * 0.3, -r * 0.42, r * 0.34, r * 0.16, 'rgba(255, 255, 255, .5)');
        g.fillStyle = 'rgba(60, 35, 20, .55)'; for (const s of [-1, 1]) for (const [dx, dy] of [[1.7, 0.75], [2.15, 0.45], [2.05, 1.05]]) { g.beginPath(); g.arc(s * r * dx, r * dy, large * 0.011, 0, Math.PI * 2); g.fill(); }
      });
      // La langue se déroule quand la bouche s'ouvre.
      langue += ((bouche > 0.22 ? Math.min(1, (bouche - 0.12) / 0.4) : 0) - langue) * 0.25;
      if (langue > 0.04) pose(levre, () => {
        const l = large * 0.21, long = large * 0.62 * langue, balance = Math.sin(t * 5) * large * 0.012 * langue;
        const chair = g.createLinearGradient(-l / 2, 0, l / 2, 0); chair.addColorStop(0, '#f0527e'); chair.addColorStop(0.5, '#ff8fab'); chair.addColorStop(1, '#f0527e');
        ombre(large * 0.04, 'rgba(120, 20, 50, .45)');
        g.beginPath(); g.moveTo(-l * 0.42, -large * 0.03); g.bezierCurveTo(-l * 0.56, long * 0.5, -l * 0.5 + balance, long, balance, long); g.bezierCurveTo(l * 0.5 + balance, long, l * 0.56, long * 0.5, l * 0.42, -large * 0.03); g.closePath(); g.fillStyle = chair; g.fill(); g.shadowColor = 'transparent';
        g.strokeStyle = 'rgba(190, 50, 95, .7)'; g.lineWidth = Math.max(2, large * 0.012); g.lineCap = 'round'; g.beginPath(); g.moveTo(0, large * 0.03); g.quadraticCurveTo(balance * 0.5, long * 0.4, balance, long * 0.74); g.stroke();
        g.save(); g.globalAlpha = 0.35; ellipse(g, -l * 0.18, long * 0.3, l * 0.09, long * 0.2, '#fff'); g.restore();
      });
    } else langue = 0;
    if (nom === 'chat') {
      pose(haut, () => {
        for (const s of [-1, 1]) {
          const x = s * large * 0.32, pointe = (e, dy) => { g.beginPath(); g.moveTo(x - large * 0.17 * e, large * 0.07 + dy); g.quadraticCurveTo(x + s * large * 0.02, -large * 0.2 * e + dy, x + s * large * 0.07 * e, -large * 0.34 * e + dy); g.quadraticCurveTo(x + large * 0.1 * e * (s > 0 ? 1.4 : 0.6), -large * 0.1 * e + dy, x + large * 0.17 * e, large * 0.07 + dy); g.closePath(); };
          const robe = g.createLinearGradient(x, -large * 0.34, x, large * 0.07); robe.addColorStop(0, '#2a2a33'); robe.addColorStop(1, '#55556a');
          g.shadowColor = 'rgba(0, 0, 0, .4)'; g.shadowBlur = large * 0.06; pointe(1, 0); g.fillStyle = robe; g.fill(); g.shadowColor = 'transparent';
          const rose = g.createLinearGradient(x, -large * 0.2, x, large * 0.06); rose.addColorStop(0, '#ffb3c8'); rose.addColorStop(1, '#ff7aa2'); pointe(0.58, large * 0.015); g.fillStyle = rose; g.fill();
        }
      });
      pose(nez, () => {
        const r = large * 0.06, museau = g.createLinearGradient(0, -r, 0, r); museau.addColorStop(0, '#ffa3bd'); museau.addColorStop(1, '#ff5f8f');
        g.shadowColor = 'rgba(120, 20, 60, .45)'; g.shadowBlur = large * 0.03;
        g.beginPath(); g.moveTo(-r, -r * 0.5); g.quadraticCurveTo(0, -r * 0.9, r, -r * 0.5); g.quadraticCurveTo(r * 0.5, r * 0.6, 0, r * 0.8); g.quadraticCurveTo(-r * 0.5, r * 0.6, -r, -r * 0.5); g.closePath(); g.fillStyle = museau; g.fill();
        g.shadowColor = 'rgba(0, 0, 0, .35)'; g.shadowBlur = large * 0.012; g.strokeStyle = 'rgba(255, 255, 255, .95)'; g.lineWidth = Math.max(1.5, large * 0.008); g.lineCap = 'round';
        for (const s of [-1, 1]) for (const k of [-1, 0, 1]) { g.beginPath(); g.moveTo(s * large * 0.14, large * 0.04 + k * large * 0.022); g.quadraticCurveTo(s * large * 0.3, large * 0.03 + k * large * 0.06, s * large * 0.46, large * 0.05 + k * large * 0.11); g.stroke(); }
        g.shadowColor = 'transparent';
      });
    }
    if (nom === 'douceur') {
      // Taches de rousseur, joues roses et teint chaud.
      for (const [joue, s] of [[P(50), -1], [P(280), 1]]) {
        const r = large * 0.2, rose = g.createRadialGradient(joue.x, joue.y, 0, joue.x, joue.y, r); rose.addColorStop(0, 'rgba(255, 90, 130, .34)'); rose.addColorStop(1, 'rgba(255, 90, 130, 0)'); g.fillStyle = rose; g.fillRect(joue.x - r, joue.y - r, r * 2, r * 2);
        g.fillStyle = 'rgba(140, 80, 50, .5)';
        for (let i = 0; i < 16; i++) { const a2 = hasard(i, s + 20) * Math.PI * 2, d = Math.sqrt(hasard(i, s + 30)) * large * 0.13; g.beginPath(); g.arc(joue.x + Math.cos(a2) * d - s * large * 0.03, joue.y + Math.sin(a2) * d * 0.6 - large * 0.03, large * (0.005 + hasard(i, 40) * 0.006), 0, Math.PI * 2); g.fill(); }
      }
      g.fillStyle = 'rgba(140, 80, 50, .45)'; const arete = P(6), bout = P(4);
      for (let i = 0; i < 9; i++) { const k = 0.35 + hasard(i, 50) * 0.5; g.beginPath(); g.arc(arete.x + (bout.x - arete.x) * k + (hasard(i, 51) - 0.5) * large * 0.1, arete.y + (bout.y - arete.y) * k, large * 0.006, 0, Math.PI * 2); g.fill(); }
      teinte(g, 'soft-light', '#ffc9a8', 0.3);
    }
    if (nom === 'paillettes') {
      // Des éclats qui scintillent sur les pommettes.
      const eclat = (x, y, r) => { g.beginPath(); for (let k = 0; k < 8; k++) { const a2 = (k * Math.PI) / 4, d = k % 2 ? r * 0.28 : r; g.lineTo(x + Math.cos(a2) * d, y + Math.sin(a2) * d); } g.closePath(); g.fill(); };
      g.save(); g.shadowColor = 'rgba(255, 240, 200, .9)'; g.shadowBlur = large * 0.03;
      for (const [joue, oeil, s] of [[P(50), P(145), -1], [P(280), P(374), 1]]) for (let i = 0; i < 18; i++) {
        const k = 0.25 + hasard(i, s + 60) * 0.6, x = joue.x + (oeil.x - joue.x) * k + (hasard(i, s + 61) - 0.5) * large * 0.26, y = joue.y + (oeil.y - joue.y) * k + (hasard(i, s + 62) - 0.5) * large * 0.1;
        g.globalAlpha = 0.25 + 0.75 * Math.abs(Math.sin(t * (2 + hasard(i, 63) * 3) + i * 1.7)); g.fillStyle = i % 3 ? '#fff' : '#ffe08a'; eclat(x, y, large * (0.012 + hasard(i, 64) * 0.022));
      }
      g.restore();
    }
    if (nom === 'neon') {
      // Le visage tracé en lumière, sur une image assombrie.
      teinte(g, 'multiply', '#1a1440', 0.55);
      const trait = (liste, ferme) => { g.beginPath(); liste.forEach((i, n) => { const p = P(i); n ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); }); if (ferme) g.closePath(); g.stroke(); };
      const nuance = (t * 40) % 360;
      g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
      for (const [epais, flou2, alpha] of [[large * 0.03, large * 0.09, 0.5], [large * 0.011, large * 0.03, 1]]) {
        g.lineWidth = epais; g.shadowBlur = flou2; g.globalAlpha = alpha;
        g.strokeStyle = g.shadowColor = `hsl(${nuance}, 100%, 62%)`; trait(OVALE, true);
        g.strokeStyle = g.shadowColor = `hsl(${(nuance + 120) % 360}, 100%, 65%)`; trait([33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246], true); trait([263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466], true); trait([70, 63, 105, 66, 107], false); trait([336, 296, 334, 293, 300], false);
        g.strokeStyle = g.shadowColor = `hsl(${(nuance + 240) % 360}, 100%, 66%)`; trait([61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185], true);
      }
      g.restore();
    }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (nom === 'lunettes') pose({ x: (oeilA.x + oeilB.x) / 2, y: (oeilA.y + oeilB.y) / 2 }, () => { g.font = `${large * 0.95}px serif`; g.fillText('🕶️', 0, large * 0.04); });
    if (nom === 'couronne') pose(haut, () => { g.font = `${large * 0.6}px serif`; g.fillText('👑', 0, -large * 0.3); });
  }
  function dessiner(g, video, nom, t) {
    const w = video.videoWidth, h = video.videoHeight;
    if (!w) return;
    const cote = Math.min(w, h);
    g.save(); g.translate(640, 0); g.scale(-1, 1); // en miroir, comme l'aperçu
    g.drawImage(video, (w - cote) / 2, (h - cote) / 2, cote, cote, 0, 0, 640, 640);
    g.restore();
    if (nom === 'nb') teinte(g, 'saturation', '#808080');
    if (nom === 'sepia') { teinte(g, 'saturation', '#808080'); teinte(g, 'soft-light', '#d08a2e', 0.75); teinte(g, 'multiply', '#ffe8c4', 0.6); }
    if (nom === 'rose') { teinte(g, 'soft-light', '#ff5fa2', 0.6); teinte(g, 'screen', '#3a1030', 0.5); }
    if (FILTRES_VISAGE.includes(nom)) visage(g, video, nom, t);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (nom === 'coeurs') for (let i = 0; i < 10; i++) {
      const vitesse = 60 + hasard(i, 1) * 70, taille = 34 + hasard(i, 2) * 40;
      const y = 700 - ((t * vitesse + hasard(i, 3) * 760) % 760), x = 40 + hasard(i, 4) * 560 + Math.sin(t * 1.4 + i) * 16;
      g.globalAlpha = Math.min(1, y / 140); g.font = `${taille}px serif`; g.fillText('❤️', x, y);
    }
    if (nom === 'etoiles') for (let i = 0; i < 14; i++) {
      const bord = hasard(i, 5) < 0.75; // surtout autour, pour laisser le visage libre
      const x = bord ? (hasard(i, 6) < 0.5 ? 30 + hasard(i, 7) * 130 : 480 + hasard(i, 7) * 130) : 60 + hasard(i, 7) * 520, y = 30 + hasard(i, 8) * 580;
      g.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(t * (1.2 + hasard(i, 9) * 2) + i)); g.font = `${26 + hasard(i, 10) * 34}px serif`; g.fillText(i % 3 ? '✨' : '⭐', x, y);
    }
    if (nom === 'fete') for (let i = 0; i < 46; i++) {
      const y = ((t * (90 + hasard(i, 11) * 120) + hasard(i, 12) * 700) % 700) - 30, x = hasard(i, 13) * 640 + Math.sin(t * 2 + i) * 14;
      g.save(); g.translate(x, y); g.rotate(t * (2 + hasard(i, 14) * 4) + i); g.fillStyle = CONFETTIS[i % CONFETTIS.length]; g.fillRect(-12, -7, 24, 14); g.restore();
    }
    if (nom === 'mascotte') {
      if (!mascotte.src) mascotte.src = 'masc-coucou.webp';
      if (mascotte.naturalWidth) {
        const l = 250, ht = l * mascotte.naturalHeight / mascotte.naturalWidth, saut = Math.sin(t * 2.4) * 12;
        g.drawImage(mascotte, 640 - l - 6, 640 - ht + 34 + saut, l, ht);
      }
    }
    g.globalAlpha = 1;
  }
  let tour = 0;
  function boucle() {
    const moi = ++tour, debut = performance.now();
    const pas = (maintenant) => {
      if (moi !== tour) return;
      const toile = $('canvas.filtreVue', screen), video = $('video', screen);
      if (!toile || !video || state.screen !== 'photo') return;
      dessiner(toile.getContext('2d'), video, state.filtre, (maintenant - debut) / 1000);
      requestAnimationFrame(pas);
    };
    requestAnimationFrame(pas);
  }
  // Pose (ou retire) le canevas selon le filtre choisi, tant que la caméra tourne.
  function poser() {
    const video = $('video.mirror', screen);
    let toile = $('canvas.filtreVue', screen);
    if (!video || !state.camera) return;
    if (state.filtre === 'aucun') { if (!state.film?.rec) toile?.remove(); tour++; return; }
    if (!toile) { toile = Object.assign(document.createElement('canvas'), { className: 'filtreVue', width: 640, height: 640 }); video.after(toile); }
    if (FILTRES_VISAGE.includes(state.filtre) && !suivi) charger().catch(() => { chargement = null; });
    boucle();
  }
  function choisir(nom) {
    if (!FILTRES.some(([cle]) => cle === nom) || state.film?.rec) return;
    state.filtre = nom;
    store.set('filtre', nom);
    poser();
    renderPhoto();
    if (FILTRES_VISAGE.includes(nom) && !suivi) {
      toast('Le filtre se prépare…');
      charger().catch(() => { chargement = null; if (state.filtre === nom) { toast('Ce filtre n’est pas disponible sur cet appareil.'); choisir('aucun'); } });
    }
  }
  return { poser, choisir };
})();
async function openPhoto() {
  renderPhoto();
  try {
    const stream = await camera({ video: { facingMode: 'user' }, audio: false });
    if (state.screen !== 'photo' || state.camera) return stream.getTracks().forEach((track) => track.stop());
    state.camera = stream;
    screen.innerHTML = '<video class="mirror" autoplay playsinline muted></video>';
    showStream($('video', screen), state.camera);
    FILTRE.poser();
    focusEye();
    renderPhoto();
  } catch (error) {
    if (state.screen === 'photo') sayInEye(cameraError(error), 'Photo');
  }
}
function renderPhoto() {
  const shots = store.get('shots', []);
  const filming = Boolean(state.film?.rec), film = state.film?.url ? state.film : null;
  state.filtre ||= store.get('filtre', 'aucun');
  panel.innerHTML = `${backButton}<h2>Photo</h2>
    <div class="row">
      ${filming ? `<button class="btn rec" id="filmStop" type="button">■ Arrêter · <span id="filmTime">0:00</span></button>`
        : state.camera ? `<button class="btn" id="snap" type="button">${ICON.photo}Prendre la photo</button><button class="btn light" id="film" type="button">● Filmer</button>`
        : `<button class="btn" data-go="photo" type="button">${ICON.photo}Nouvelle photo</button>`}
      ${state.shot ? '<a class="btn light" id="save" download="beyabears-photo.jpg">Enregistrer</a>' : ''}
      ${film ? `<a class="btn light" id="saveFilm" download="beyabears-video.${film.ext}">Enregistrer la vidéo</a>${film.share ? '<button class="btn light" id="shareFilm" type="button">Partager</button>' : ''}<button class="btn light" id="filmSound" type="button">Écouter le son</button>` : ''}
    </div>
    ${filming ? '<p class="muted">Une minute au plus. La vidéo reste sur cet appareil.</p>' : ''}
    ${state.camera && !filming ? `<p class="muted">Filtres</p><div class="chips filtres">${FILTRES.map(([cle, nom, icone]) => `<button type="button" class="filtre${cle === state.filtre ? ' sel' : ''}" data-filtre="${cle}" aria-pressed="${cle === state.filtre}"><i aria-hidden="true">${icone}</i><span>${nom}</span></button>`).join('')}</div>` : ''}
    ${shots.length ? `<p class="muted">Dernières photos</p><div class="shots">${shots.map((s, i) => `<button type="button" data-shot="${i}" aria-label="Photo ${i + 1}"><img alt="" src="${s}"></button>`).join('')}</div>` : '<p class="muted">Les photos restent sur cet appareil.</p>'}`;
  if (state.shot) $('#save').href = state.shot;
  if (film) $('#saveFilm').href = film.url;
}
// Filmer : la caméra et le micro enregistrent une minute au plus. La vidéo n'est gardée que le temps de l'écran Photo,
// pour la regarder dans l'œil, l'enregistrer sur l'appareil ou la partager ; elle n'est envoyée nulle part.
const FILM_MAX = 60;
async function filmStart() {
  if (!window.MediaRecorder) return toast('Cet appareil ne sait pas filmer ici.');
  try {
    const stream = await camera({ video: { facingMode: 'user' }, audio: true });
    if (state.screen !== 'photo') return stream.getTracks().forEach((track) => track.stop());
    filmQuit();
    stopCamera();
    state.camera = stream;
    state.shot = null;
    screen.innerHTML = '<video class="mirror" autoplay playsinline muted></video><b class="recDot" aria-hidden="true"></b>';
    showStream($('video', screen), stream);
    state.filtre ||= 'aucun';
    FILTRE.poser();
    const toile = $('canvas.filtreVue', screen);
    const aFilmer = toile?.captureStream ? new MediaStream([...toile.captureStream(30).getVideoTracks(), ...stream.getAudioTracks()]) : stream;
    const mime = ['video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'].find((type) => MediaRecorder.isTypeSupported(type)) || '';
    const rec = new MediaRecorder(aFilmer, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: 1500000 });
    const chunks = [];
    rec.ondataavailable = (event) => event.data.size && chunks.push(event.data);
    rec.onstop = () => filmDone(new Blob(chunks, { type: rec.mimeType || mime || 'video/mp4' }));
    rec.start(1000);
    const start = Date.now();
    const tick = () => {
      const seconds = Math.floor((Date.now() - start) / 1000), label = $('#filmTime');
      if (label) label.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
      if (seconds >= FILM_MAX) filmStop();
    };
    state.film = { rec, timer: setInterval(tick, 500) };
    renderPhoto();
  } catch (error) {
    if (state.screen === 'photo') sayInEye(cameraError(error), 'Photo');
  }
}
function filmStop() {
  const film = state.film;
  if (!film?.rec) return;
  clearInterval(film.timer);
  if (film.rec.state !== 'inactive') film.rec.stop();
}
function filmDone(blob) {
  stopCamera();
  if (state.screen !== 'photo' || !blob.size) return (state.film = null), state.screen === 'photo' && (toast('La vidéo n’a pas pu être enregistrée.'), go('photo'));
  const ext = /mp4/.test(blob.type) ? 'mp4' : 'webm';
  const file = typeof File === 'function' ? new File([blob], `beyabears-video.${ext}`, { type: blob.type }) : null;
  state.film = { url: URL.createObjectURL(blob), ext, file, share: Boolean(file && navigator.canShare?.({ files: [file] })) };
  screen.innerHTML = `<video src="${state.film.url}" autoplay loop playsinline muted></video>`;
  renderPhoto();
}
// Quitte le film en cours sans rien garder (changement d'écran, nouvelle photo).
function filmQuit() {
  const film = state.film;
  if (!film) return;
  state.film = null;
  clearInterval(film.timer);
  if (film.rec) { film.rec.onstop = null; if (film.rec.state !== 'inactive') film.rec.stop(); }
  if (film.url) URL.revokeObjectURL(film.url);
}
async function snap() {
  const video = $('video', screen);
  if (!video) return;
  const toile = $('canvas.filtreVue', screen);
  if (toile && video.videoWidth) {
    showShot(toile.toDataURL('image/jpeg', 0.85));
    store.set('shots', [state.shot, ...store.get('shots', [])].slice(0, 8));
    return renderPhoto();
  }
  // La caméra vient peut-être de s'ouvrir : attendre la première image.
  if (!video.videoWidth) await new Promise((resolve) => ((video.onloadeddata = resolve), setTimeout(resolve, 2000)));
  if (!video.videoWidth) return toast('La caméra n’est pas encore prête.');
  const side = Math.min(video.videoWidth, video.videoHeight);
  const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 640 });
  canvas
    .getContext('2d')
    .drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side, 0, 0, 640, 640);
  showShot(canvas.toDataURL('image/jpeg', 0.82));
  store.set('shots', [state.shot, ...store.get('shots', [])].slice(0, 8));
  renderPhoto();
}
function showShot(dataUrl) {
  stopCamera();
  state.shot = dataUrl;
  screen.innerHTML = `<img alt="Photo prise par BeyaBear’s" src="${dataUrl}">`;
}

// ---------- Voix : parole de BeyaBear’s ----------

let speechRun = 0;
function stopSpeaking() {
  speechRun++;
  const synth = window.speechSynthesis;
  if (synth && (synth.speaking || synth.pending)) synth.cancel();
  if (!voice.paused) voice.pause();
  eye.classList.remove('listening', 'thinking');
}
// Sur iPhone, la synthèse vocale doit avoir été lancée une première fois depuis un geste.
function primeSpeech() {
  if (primeSpeech.done || !window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
  primeSpeech.done = true;
  const silent = new SpeechSynthesisUtterance(' ');
  silent.volume = 0;
  window.speechSynthesis.speak(silent);
}
function frenchVoice() {
  const voices = window.speechSynthesis?.getVoices() || [];
  return voices.find((v) => /^fr/i.test(v.lang) && /am[ée]lie|audrey|aurelie|google/i.test(v.name)) || voices.find((v) => /^fr/i.test(v.lang));
}
// La voix de BeyaBear’s. Les phrases prévues (histoires, petites réponses) ont un enregistrement dans voix/ :
// une voix douce, la même sur tous les appareils, que l'iPhone lit comme n'importe quel son.
// Les autres phrases (réponses de l'assistant, heure, prénoms) passent par la voix de l'appareil.
const voice = new Audio();
voice.preload = 'auto';
const SILENCE = 'data:audio/wav;base64,UklGRv////9XQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAATElTVBoAAABJTkZPSVNGVA4AAABMYXZmNjAuMTYuMTAwAGRhdGH/////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';
// Les navigateurs ne laissent une page jouer du son qu'après un toucher : on débloque le lecteur au premier.
function unlockVoice() {
  if (unlockVoice.done) return;
  unlockVoice.done = true;
  voice.src = SILENCE;
  voice.play().then(() => voice.src === SILENCE && voice.pause(), () => (unlockVoice.done = false));
}
document.addEventListener('pointerdown', unlockVoice);
const hasRecording = (sentence) => typeof VOICE_FILES !== 'undefined' && VOICE_FILES.has(voiceKey(sentence));
function sayWithDevice(sentence) {
  return new Promise((resolve) => {
    const fallback = setTimeout(resolve, 1200 + sentence.length * 70);
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
    const utterance = new SpeechSynthesisUtterance(sentence);
    // La voix suit la langue de l'application : une phrase anglaise n'est pas lue avec l'accent français.
    const langueVoix = { en: 'en-GB', es: 'es-ES' }[typeof DEMO_LANG === 'string' ? DEMO_LANG : 'fr'];
    utterance.lang = langueVoix || 'fr-FR';
    utterance.voice = (langueVoix ? (window.speechSynthesis.getVoices() || []).find((v) => v.lang?.slice(0, 2) === langueVoix.slice(0, 2)) : frenchVoice()) || null;
    utterance.rate = 0.95;
    utterance.pitch = 1.05;
    utterance.onend = utterance.onerror = () => (clearTimeout(fallback), resolve());
    window.speechSynthesis.speak(utterance);
  });
}
function sayRecorded(sentence) {
  return new Promise((resolve) => {
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      clearTimeout(limit);
      voice.onended = voice.onerror = null;
      resolve();
    };
    // Garde-fou : si le son ne se termine jamais, le texte continue quand même d'avancer.
    const limit = setTimeout(done, 4000 + sentence.length * 130);
    voice.onended = done;
    voice.onerror = () => sayWithDevice(sentence).then(done);
    voice.src = `voix/${voiceKey(sentence)}.mp3`;
    // Lecture refusée (aucun toucher encore) : garder le rythme de lecture du texte.
    voice.play().catch(() => setTimeout(done, 1200 + sentence.length * 70));
  });
}
// Dit le texte phrase par phrase et affiche la phrase en cours dans l'œil.
async function speak(text, label = 'BeyaBear’s') {
  stopSpeaking();
  stopRecognizer(); // BeyaBear’s ne doit pas s'entendre parler
  const run = speechRun;
  for (const sentence of splitSentences(text)) {
    if (run !== speechRun) return;
    sayInEye(sentence, label);
    await (hasRecording(sentence) ? sayRecorded(sentence) : sayWithDevice(sentence));
  }
  if (run === speechRun && state.wake) startWake();
}

// ---------- Assistant ----------

function openChat() {
  renderChat();
  sayInEye(L('Je t’écoute.'), 'Assistant');
}
function renderChat() {
  panel.innerHTML = `${backButton}<h2>Assistant</h2>
    <p class="muted">Parlez-lui comme à quelqu’un : une question, une idée de repas, une histoire, une explication. Il répond à voix haute.</p>
    <div class="talk" id="talk">${state.talk.map((m) => `<div class="${m.role}">${esc(m.content)}</div>`).join('')}</div>
    <div class="row"><button class="btn" data-listen type="button">${ICON.mic}Parler</button><button class="btn light" id="quiet" type="button">Silence</button></div>
    <form class="line" id="chatForm"><input name="text" maxlength="500" required placeholder="Ou écrivez ici…" aria-label="Message pour BeyaBear’s" autocomplete="off"><button class="btn">Envoyer</button></form>`;
  const talk = $('#talk');
  talk.scrollTop = talk.scrollHeight;
}
// ---------- Réponses intégrées : BeyaBear’s sans assistant branché ----------
// Quelques réponses et histoires embarquées, pour que la peluche parle même sans serveur ni clé.
// Ce n'est pas une intelligence artificielle : ce qui n'est pas prévu ici reçoit une réponse d'attente.



let storyIndex = 0;
let jokeIndex = 0;
// Écran Histoires : chaque histoire démarre au toucher, directement dans l'œil.
function openStories({ play = false } = {}) {
  renderStories();
  if (play) return playStory(storyIndex++ % STORIES.length);
  storyPick();
}
function renderStories(playing = -1) {
  panel.innerHTML = `${L(backButton)}<h2>${L('Histoires')}</h2>
    <p class="muted">${L('Touchez une histoire : BeyaBear’s la raconte à voix haute, dans un décor animé. Touchez la lune, les fleurs ou le nuage : ils réagissent.')}</p>
    <ul class="storyCards">${STORIES.map((story, i) => `<li><button class="${i === playing ? 'sel' : ''}" type="button" data-story="${i}">${storyThumb(i)}<b>${story.title}</b><em>${i === playing ? '♪' : '▶'}</em></button></li>`).join('')}</ul>
    <div class="row"><button class="btn light" id="quiet" type="button">${L('Arrêter l’histoire')}</button></div>
    ${state.assistant ? '<div class="row"><button class="btn light" id="newStory" type="button">Inventer une nouvelle histoire</button></div>' : ''}`;
}
function playStory(index) {
  const story = STORIES[index];
  if (!story) return;
  if (state.screen !== 'story') setScreen('story');
  storyNow = index;
  renderStories(index);
  focusEye();
  speak(story.text, 'Histoire');
}
async function builtInReply(spoken) {
  const text = plain(spoken);
  await new Promise((resolve) => setTimeout(resolve, 500));
  const now = new Date();
  const reply = /\b(histoire|conte|raconte)\b/.test(text)
    ? STORIES[storyIndex++ % STORIES.length].text
    : /\b(blague|rigol|rire|drole)\b/.test(text)
      ? JOKES[jokeIndex++ % JOKES.length]
      : /quelle heure|l.heure\b/.test(text)
        ? `Il est ${now.toLocaleTimeString('fr-FR', { hour: 'numeric', minute: '2-digit' }).replace(':', ' heures ')}.`
        : /quel jour|la date|on est quel/.test(text)
          ? `Nous sommes le ${now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}.`
          : /qui es.tu|tu es qui|comment tu t.appelles|ton nom|c.est quoi (beya|bea)/.test(text)
            ? REPLIES.who
            : /que sais.tu|tu sais faire|peux.tu faire|tu fais quoi|a quoi tu sers/.test(text)
              ? REPLIES.skills
              : /\b(bonjour|salut|coucou|bonsoir|hello)\b/.test(text)
                ? REPLIES.hello
                : /ca va|comment vas.tu|tu vas bien/.test(text)
                  ? REPLIES.fine
                  : /\bmerci\b/.test(text)
                    ? REPLIES.thanks
                    : /bonne nuit|dodo|dormir/.test(text)
                      ? REPLIES.night
                      : /je t.aime|calin/.test(text)
                        ? REPLIES.love
                        : REPLIES.unknown;
  return { reply };
}

const CHAT_ERRORS = {
  assistant_non_configure: 'L’assistant n’est pas encore branché.',
  cle_invalide: 'La clé de l’assistant est refusée.',
  trop_de_demandes: 'Trop de demandes pour l’instant. Réessayez dans une minute.',
};
// L'assistant en ligne : une vraie IA, par la fonction « assistant » du serveur (la clé reste là-bas). Deux essais
// si elle est momentanément saturée ; en dernier recours, les réponses et histoires intégrées.
async function assistantReply(text) {
  const messages = state.talk.slice(-12).map(({ role, content }) => ({ role, content }));
  const maintenant = new Date().toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  for (let essai = 0; essai < 2; essai++) {
    try {
      const r = await fetch(COMPTE.FONCTIONS + '/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: COMPTE.CLE, Authorization: 'Bearer ' + COMPTE.CLE },
        body: JSON.stringify({ messages, maintenant }),
      });
      const data = await r.json().catch(() => ({}));
      if (r.ok && data.reply) return { reply: data.reply };
      if (r.status === 400 || r.status === 429) break;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 700));
  }
  return builtInReply(text);
}
async function ask(text) {
  if (call.role || call.busy || GROUPE.actif) return toast('Dites « raccroche » pour terminer l’appel.');
  if (state.incoming) return;
  if (state.screen !== 'chat') {
    stopCamera();
    setScreen('chat');
    screen.replaceChildren();
  }
  focusEye();
  state.talk.push({ role: 'user', content: text });
  renderChat();
  stopSpeaking();
  const run = speechRun;
  eye.classList.add('thinking');
  sayInEye('…', 'Je réfléchis');
  try {
    await serverReady;
    const { reply } = state.assistant
      ? await api('api/chat', { device: deviceId, messages: state.talk.slice(-12).filter((m, i, list) => i > 0 || m.role === 'user') })
      : await assistantReply(text);
    const story = /\b(histoire|conte)\b/.test(plain(text));
    state.talk.push({ role: 'assistant', content: reply });
    if (state.screen !== 'chat' || run !== speechRun) return;
    renderChat();
    speak(reply, story ? 'Histoire' : 'BeyaBear’s');
  } catch (error) {
    state.talk.pop();
    if (state.screen !== 'chat') return;
    eye.classList.remove('thinking');
    renderChat();
    sayInEye(CHAT_ERRORS[error.message] || (state.server ? 'Je n’arrive pas à répondre pour l’instant.' : DEMO_ONLY), 'Assistant');
  }
}

// ---------- Voix : écoute et commandes ----------

const VOICE_COLORS = [[/\b(azur|bleue?)\b/, 'Azur'], [/\b([ée]meraude|verte?)\b/, 'Émeraude'], [/\b(ambre|orange|dor[ée]e?)\b/, 'Ambre'], [/\b(violet(te)?|mauve)\b/, 'Violet']];
const ORDER = /\b(mets?|mettre|lance|ouvre|montre|affiche|joue|d[ée]marre|va sur)\b/;
// Exécute une commande reconnue. Renvoie false si la phrase n'en est pas une.
// Les motifs exigent une forme d'ordre : une phrase banale doit aller à l'assistant, pas lancer une application.
// Minuscules sans accents : les limites de mots des motifs ne reconnaissent que les lettres non accentuées.
const plain = (spoken) => spoken.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe');
function command(spoken) {
  const text = plain(spoken);
  const order = ORDER.test(text);
  const color = VOICE_COLORS.find(([pattern]) => pattern.test(text));
  if (/\braccroche[rz]?\b|termine l.appel/.test(text)) return call.role || call.busy ? (endCall(), true) : false;
  if (/\b(arr[êe]te|stop|ferme|accueil|silence|tais-toi)\b/.test(text)) return go('home'), true;
  if (state.screen === 'photo' && state.camera && /\b(prends|prendre|clic|ouistiti|cheese)\b/.test(text)) return snap(), true;
  if (/you ?tube ?kid/.test(text)) return go('ytkids', { spoken }), true;
  if (/you ?tube/.test(text)) return go('youtube', { spoken }), true;
  if (/whats ?app|watsap|what s ?app/.test(text)) return go('whatsapp', { spoken }), true;
  if (/net ?flix/.test(text)) return go('netflix'), true;
  if (/disney/.test(text)) return go('disney'), true;
  if (/tik ?tok/.test(text) || (order && /\bvid[ée]os?\b/.test(text))) return go('videos', { spoken }), true;
  const external = EXTERNAL.find(([id]) => text.replace(/\s/g, '').includes(id));
  if (external) return go('home'), offerExternal(external), true;
  if (order && /\b(t[ée]l[ée]phone|portable|iphone)\b/.test(text) && !/\btelephone a\b/.test(text)) return go('phone'), true;
  if (/(?<![mts]['’])\b(appelle|appeler|appelez)\b|\btelephone a\b/.test(text)) return go('call', { spoken }), true;
  if (/\b(photo|cam[ée]ra)\b/.test(text) && (order || /\bprend/.test(text))) return go('photo'), true;
  if (/\b(raconte|lis|dis)\b.*\b(histoire|conte)\b/.test(text)) return go('story', { play: true }), true;
  if (/\b(torche|lampe|lumiere|eclaire|veilleuse)\b/.test(text)) return /\b(eteins|eteindre)\b/.test(text) ? (go('menu'), true) : (go('torch', { mode: /veilleuse/.test(text) ? 'night' : 'white' }), true);
  if (/quelle heure|\bl.heure\b|\bhorloge\b/.test(text)) return go('clock'), true;
  if (/\b(meteo|quel temps|temps qu.il fait|il fait beau|pleut|nuages)\b/.test(text)) return go('weather', { map: /\b(carte|nuages|radar)\b/.test(text) }), true;
  if (order && /\bassistant\b/.test(text)) return go('chat'), true;
  if (order && /\b(club|forfait|abonnement|esim)\b/.test(text)) return go('esim'), true;
  if (/\b(jeux?|jouer|joue|on joue|miel|calculs?|dessin|dessiner|coloriage)\b/.test(text) && !/you ?tube|musique|video/.test(text)) return go('games', /miel|course|courir/.test(text) ? { game: 'miel' } : /paire|memo/.test(text) ? { game: 'paires' } : /etoile/.test(text) ? { game: 'etoiles' } : /calcul|math|compt/.test(text) ? { game: 'calcul' } : /dessin|colori/.test(text) ? { game: 'dessin' } : {}), true;
  if (/\b(reconnais|qui suis.je|visages?)\b/.test(text)) return go('face'), true;
  if (color && (/\b(iris|œil|oeil|yeux|couleur)\b/.test(text) || /\ben\s/.test(text))) return go('home'), setColor(color[1]), true;
  if (order && /\b(iris|œil|oeil)\b/.test(text)) return go('home'), true;
  if (order && /\b(menu|applications?)\b/.test(text)) return setView(true), go('menu'), true;
  return false;
}
function heard(spoken) {
  const text = spoken.trim();
  if (!text) return;
  // Pendant une sonnerie, la voix ne sert qu'à répondre ou refuser.
  if (state.incoming) {
    const low = plain(text);
    if (/\b(refuse|non)\b/.test(low)) declineIncoming();
    else if (/r[ée]pond|d[ée]croch|accepte|\boui\b|all[oô]/.test(low)) acceptIncoming();
    return;
  }
  if (command(text)) return toast('Compris · ' + text);
  ask(text);
}

let recognizer = null;
function stopRecognizer() {
  const current = recognizer;
  recognizer = null;
  current?.abort();
  eye.classList.remove('listening');
  document.body.classList.remove('hearing');
}
// Écoute une seule phrase (bouton micro).
function listen() {
  if (!SpeechRecognition) return toast('Reconnaissance vocale indisponible dans ce navigateur.');
  primeSpeech();
  stopSpeaking();
  stopRecognizer();
  const r = (recognizer = new SpeechRecognition());
  r.lang = 'fr-FR';
  eye.classList.add('listening');
  document.body.classList.add('hearing');
  r.onresult = (event) => heard(event.results[0][0].transcript);
  r.onerror = (event) => {
    if (event.error === 'not-allowed') toast('Autorisez le micro dans le navigateur.');
    else if (event.error !== 'aborted' && event.error !== 'no-speech') toast('Écoute interrompue.');
  };
  r.onend = () => {
    if (recognizer !== r) return;
    recognizer = null;
    eye.classList.remove('listening');
    document.body.classList.remove('hearing');
    if (state.wake) startWake();
  };
  try {
    r.start();
  } catch {
    stopRecognizer();
  }
}
// Écoute continue : n'agit que si la phrase contient « BeyaBear’s » (ou ce que le navigateur en transcrit).
const WAKE = /(?:^|[\s,.!?])((?:b[eéè]y?a|baya)(?:[\s-]?b(?:ear|er|ère|air|aire)s?)?)(?![a-zà-ÿ])[\s,.!?]*/i;
function startWake() {
  // Pas d'écoute continue pendant un appel (micro partagé) ni pendant que BeyaBear’s parle.
  if (!SpeechRecognition || !state.wake || recognizer || call.role || call.busy || window.speechSynthesis?.speaking) return;
  const r = (recognizer = new SpeechRecognition());
  r.lang = 'fr-FR';
  r.continuous = true;
  r.onresult = (event) => {
    const result = event.results[event.results.length - 1];
    if (!result.isFinal) return;
    const text = result[0].transcript;
    const found = text.match(WAKE);
    if (!found) return;
    const rest = text.slice(found.index + found[0].length).trim();
    stopRecognizer();
    if (rest) heard(rest);
    else listen();
    if (!recognizer && !window.speechSynthesis?.speaking) startWake();
  };
  r.onerror = (event) => {
    if (event.error === 'not-allowed') {
      state.wake = false;
      toast('Autorisez le micro pour l’écoute continue.');
      if (state.screen === 'home' || state.screen === 'menu') renderHome();
    }
  };
  r.onend = () => {
    if (recognizer !== r) return;
    recognizer = null;
    if (state.wake) setTimeout(startWake, 400);
  };
  try {
    r.start();
  } catch {
    recognizer = null;
  }
}

// ---------- Appels vidéo dans l'œil (WebRTC entre deux appareils) ----------
// Signalisation : celui qui ouvre l'appel écrit avec le rôle 'eye', celui qui le rejoint avec 'guest'.
// BeyaBear’s ouvre l'appel quand il appelle ; le proche l'ouvre quand c'est lui qui appelle BeyaBear’s.

const call = { id: '', role: '', pc: null, local: null, cursor: '', timer: 0, muted: false, status: '', connected: false, busy: false, ring: '', name: '', polls: 0, run: 0, peer: null, conns: [], remote: '', media: null, wa: null };
// Adresse de la page sans ses paramètres : l'application peut être servie dans un sous-dossier.
const pageUrl = location.origin + location.pathname;
const callLink = () => `${pageUrl}?appel=${call.id}`;
const contactLink = (id) => `${pageUrl}?proche=${id}`;
// Les proches viennent du serveur (famille du parent connecté, ou proches que la peluche peut appeler).
const contacts = () => (state.family?.proches || []).map((p) => ({ id: p.id, name: p.prenom }));
// Les anciens numéros de téléphone gardés sur cet appareil ne servent plus : ils sont effacés.
try { localStorage.removeItem('boozzo.phones'); } catch {}
const myRingSide = guestMode ? 'guest' : 'eye';
const peerLabel = () => call.name || (guestMode ? 'BeyaBear’s' : 'ton proche');

function openCall({ start = false, spoken = '' } = {}) {
  renderCall();
  if (guestMode || state.incoming) return;
  const text = spoken.toLowerCase();
  const named = text && contacts().find((c) => text.includes(c.name.toLowerCase()));
  if (named) return startCall('eye', { contact: named });
  if (start) return startCall('eye');
  if (!call.role) sayInEye(LIGNE.moi().role === 'visiteur' ? 'Demande à un parent de se connecter.' : contacts().length ? 'Qui veux-tu appeler ?' : 'Ajoute un proche pour l’appeler.', 'Appels');
}
// Traduction en direct : chacun choisit la langue dans laquelle il veut entendre son correspondant.
const TRAD_STATUS = {
  '': '',
  connexion: 'Connexion à la traduction…',
  ecoute: 'Traduction en cours. Parlez chacun votre tour.',
  quota: 'Le temps de traduction du jour est épuisé. Réessayez demain.',
  quota_club: 'L’essai de traduction du jour est utilisé. Le Club BeyaBear’s en offre bien davantage.',
  cercle: 'La traduction en direct est réservée aux membres d’un cercle. Connectez-vous, ou ouvrez le lien de votre cercle, pour l’essayer.',
  bientot: 'La traduction arrive bientôt.',
  erreur: 'La traduction n’a pas pu démarrer. Réessayez dans un instant.',
};
function tradBlock() {
  const t = TRAD.etat;
  return `<div class="trad">
      <p><strong>Traduction en direct</strong>${call.tradPeer ? ' <span class="muted">· votre correspondant l’utilise aussi</span>' : ''}</p>
      <div class="row"><label class="muted" for="tradLang">J’écoute en</label>
        <select id="tradLang" aria-label="Langue d’écoute">${TRAD.LANGUES.map(([code, nom]) => `<option value="${code}" ${code === t.cible ? 'selected' : ''}>${nom}</option>`).join('')}</select>
        <button class="btn ${t.actif ? 'light' : ''}" id="tradToggle" data-on="${t.actif ? 1 : 0}" type="button">${t.actif ? 'Arrêter la traduction' : 'Traduire'}</button></div>
      <p class="muted" id="tradEtat" role="status">${esc(TRAD_STATUS[t.statut] || '')}</p>
      <p class="tradLine" id="tradTexte">${esc(t.sousTitre)}</p>
      <p class="muted">Une IA traduit la voix, avec un léger décalage. Rien n’est enregistré. Avec des écouteurs, c’est plus net.</p>
    </div>`;
}
function tradPaint() {
  const t = TRAD.etat;
  const line = $('#tradEtat');
  if (line) line.textContent = TRAD_STATUS[t.statut] || '';
  const text = $('#tradTexte');
  if (text) text.textContent = t.sousTitre;
  const button = $('#tradToggle');
  if (button && (button.dataset.on === '1') !== t.actif) renderCall();
  // Sous-titres dans l'œil, par-dessus le visage du correspondant.
  let subs = $('.subs', screen);
  if (!t.actif || !t.sousTitre) return subs?.remove();
  if (!subs && $('video.remote', screen)) screen.insertAdjacentHTML('beforeend', `<div class="subs${MASC.etat.visible ? ' porte' : ''}" aria-hidden="true"></div>`);
  subs = $('.subs', screen);
  if (subs) subs.textContent = t.sousTitre.length > 110 ? t.sousTitre.slice(-110).replace(/^\S*\s/, '') : t.sousTitre;
}
TRAD.surChangement(tradPaint);
function tradToggle() {
  if (TRAD.etat.actif) {
    TRAD.arreter();
  } else {
    const video = $('video.remote', screen);
    if (!video?.srcObject) return toast('La traduction démarre une fois l’appel établi.');
    TRAD.demarrer(video.srcObject, video);
  }
  // Le correspondant est prévenu qu'une IA traduit sa voix.
  try {
    call.line?.envoyer('trad', TRAD.etat.actif);
  } catch {}
  renderCall();
}
function renderCall() {
  if (MSG.occupe) return; // un message est en cours d'enregistrement : il occupe le panneau (messages.js)
  const active = Boolean(call.role);
  const busy = call.busy ? 'disabled' : '';
  let body, account = false;
  if (active) {
    // Le lien de l'appel, à envoyer par le partage du téléphone : le proche le touche et l'appel démarre.
    const invite =
      !guestMode && !call.ring && call.role === 'eye' && !call.connected
        ? `<div class="row">${call.wa ? `<a class="btn waEnvoi" href="${esc(waInvite())}" target="_blank" rel="noopener">${ICON.waTrait}Envoyer${call.wa.name ? ' à <span data-brut>' + esc(call.wa.name) + '</span>' : ''} par WhatsApp</a>` : ''}<button class="btn${call.wa ? ' light' : ''}" data-share="${esc(callLink())}" type="button">${ICON.chat}${call.wa ? 'Autre envoi' : 'Envoyer le lien'}</button></div>
           <p class="muted"><strong>Après l’envoi, revenez sur cette page</strong> : c’est ici que l’appel arrive. Dès que votre proche touche le lien, son visage apparaît dans l’œil.</p>
           <details class="inviteQr"><summary>À côté de vous ? Faites scanner ce code</summary>${qrSvg(callLink())}</details>`
        : '';
    body = `<p><strong>${esc(call.status)}</strong></p>
      <div class="row"><video class="self" id="self" autoplay playsinline muted></video></div>
      <div class="row"><button class="btn danger" id="hangup" type="button">Raccrocher</button><button class="btn light" id="mute" type="button">${call.muted ? 'Réactiver le micro' : 'Couper le micro'}</button></div>
      ${call.connected ? tradBlock() + mascBlock() : ''}
      ${invite}
      ${
        call.line
          ? `<div class="diag"><p class="muted">État de la connexion</p><ul>${diagText().map((line) => `<li>${esc(line)}</li>`).join('')}</ul>
             ${diag.ice === 'failed' || (diag.peer && !call.connected && !diag.kinds.has('relay')) ? '<p class="muted">Si la liaison vidéo reste impossible, les deux réseaux ne peuvent pas se joindre directement : essayez avec les deux téléphones sur le même Wi-Fi.</p>' : ''}</div>`
          : '<details><summary>Si l’appel ne se connecte pas</summary><p class="muted">Vérifiez que les deux appareils ont autorisé la caméra et le micro. Sur certains réseaux (4G, Wi-Fi d’entreprise), un serveur relais doit être ajouté au projet.</p></details>'
      }`;
  } else if (state.incoming) {
    body = `<p><strong>${esc(state.incoming.name)} vous appelle…</strong></p>
      <div class="row"><button class="btn" data-call="accept" type="button" ${busy}>${ICON.call}Répondre</button><button class="btn danger" data-call="decline" type="button">Refuser</button></div>`;
  } else if (contactId) {
    body = state.me
      ? `<p>${esc(call.status || `Bonjour ${state.me.name} ! Vous êtes relié à la peluche BeyaBear’s.`)}</p>
         <div class="row"><button class="btn" id="callBoozzo" type="button" ${busy}>${ICON.call}Appeler BeyaBear’s</button><button class="btn ecritsEntree" data-go="ecrits" type="button" ${busy}>${ICON.chat}Écrire un message</button></div>
         <div class="row"><button class="btn light filEntree" data-go="fil" type="button" ${busy}>${ICON.filTrait}Le Fil</button></div>${GROUPE.bloc()}
         ${state.me.membres?.length ? `<h3 class="sub">Votre <em>cercle</em></h3><ul class="favs">${state.me.membres.map((m) => `<li><button class="btn light" type="button" data-membre="${m.id}" ${busy}>${ICON.call}${esc(m.prenom)}</button></li>`).join('')}</ul>` : ''}
         ${MSG.bloc()}
         ${NOTIFS.bloc()}
         <p class="muted">${NOTIFS.etat === 'actif' ? 'Page ouverte, l’appel sonne ici ; page fermée, vous recevez une notification.' : 'Gardez cette page ouverte pour recevoir les appels de BeyaBear’s, et touchez-la une fois pour activer la sonnerie. Ajoutez-la à l’écran d’accueil de votre téléphone pour la retrouver.'}</p>`
      : `<p>${esc(call.status || 'Connexion à BeyaBear’s…')}</p>`;
  } else if (guestCallId) {
    body = `<p>${esc(call.status || 'Un proche vous appelle depuis sa peluche BeyaBear’s.')}</p>
      <div class="row"><button class="btn" id="answer" type="button" ${busy}>${ICON.call}Répondre</button></div>
      <p class="muted">Votre caméra et votre micro seront partagés avec votre proche pendant l’appel.</p>`;
  } else {
    const me = LIGNE.moi();
    const list = contacts();
    const fresh = state.newContact;
    const linkCall = `<div class="row"><button class="btn" id="startCall" type="button" ${busy}>${ICON.call}Appeler avec un lien</button></div>
      <p class="muted">BeyaBear’s ouvre l’appel et prépare un lien à envoyer. Votre proche le touche, et son visage apparaît dans l’œil.</p>`;
    const tools = `<div class="row"><button class="btn light" id="deviceTest" type="button" ${busy}>${ICON.photo}Tester ma caméra et mon micro</button></div>
      <div id="deviceResult"></div>
      <details><summary>Réglages du relais vidéo</summary>
        <p class="muted">Quand deux réseaux ne peuvent pas se joindre directement (4G, certaines box), la vidéo passe par un serveur de secours « TURN ». BeyaBear’s fournit le sien ; vous pouvez en ajouter un ici, il reste sur cet appareil.</p>
        <form class="stack" id="turnForm">
          <input name="urls" placeholder="turn:adresse:3478" aria-label="Adresse du serveur TURN" value="${esc(store.get('turn', {}).urls || '')}" autocomplete="off">
          <input name="username" placeholder="Identifiant" aria-label="Identifiant TURN" value="${esc(store.get('turn', {}).username || '')}" autocomplete="off">
          <input name="credential" placeholder="Mot de passe" aria-label="Mot de passe TURN" value="${esc(store.get('turn', {}).credential || '')}" autocomplete="off">
          <button class="btn light">Enregistrer</button>
        </form>
      </details>`;
    if (me.role === 'parent') {
      // Le téléphone du parent : il gère les proches et désigne la peluche. Il ne sonne pas.
      const renaming = list.find((c) => c.id === state.renaming);
      const relink = list.find((c) => c.id === state.relink);
      const plushes = state.family?.peluches || [];
      const child = state.family?.prenom_enfant || '';
      body = `<p>${esc(call.status || 'Votre cercle : chaque membre reçoit un lien et n’installe rien.')}</p>
      ${PAS.bloc()}
      ${list.length ? `<ul class="favs">${list.map((c) => `<li><b class="who">${esc(c.name)}</b><button class="x" type="button" data-rename="${c.id}" aria-label="Renommer ${esc(c.name)}" title="Renommer">✎</button><button class="x" type="button" data-relink="${c.id}" aria-label="Nouveau lien pour ${esc(c.name)}" title="Nouveau lien">QR</button><button class="x" type="button" data-forget="${c.id}" aria-label="Retirer ${esc(c.name)}">×</button></li>`).join('')}</ul>` : ''}
      ${renaming ? `<form class="stack" id="renameForm"><input name="name" maxlength="30" required aria-label="Nouveau prénom" value="${esc(renaming.name)}" autocomplete="off"><div class="row"><button class="btn light">Enregistrer le prénom</button><button class="btn light" type="button" data-cancel>Annuler</button></div></form>` : ''}
      ${relink ? `<div class="invite"><p><strong>Remplacer le lien de ${esc(relink.name)} ?</strong></p><p class="muted">L’ancien lien cessera de fonctionner tout de suite, sur tous ses appareils.</p><div class="row"><button class="btn" type="button" data-relink-yes="${relink.id}">Oui, nouveau lien</button><button class="btn light" type="button" data-cancel>Annuler</button></div></div>` : ''}
      ${
        fresh
          ? `<div class="invite"><p class="inviteQui">Envoyez ce lien à <strong data-brut>${esc(fresh.name)}</strong> : il suffit de le toucher, où que l’on soit dans le monde, pour entrer dans votre cercle. Rien à installer, rien à remplir.</p>
             <div class="row"><a class="btn waEnvoi" href="${esc(waLien(fresh))}" target="_blank" rel="noopener">${ICON.waTrait}Envoyer par WhatsApp</a><button class="btn light" data-share="${esc(contactLink(fresh.jeton))}" type="button">Envoyer autrement</button></div>
             <details class="inviteQr"><summary>À côté de vous ? Faites scanner ce code</summary>${qrSvg(contactLink(fresh.jeton))}</details>
             <p class="muted">Ce lien ne s’affiche qu’une fois : pour le revoir, il faudra en créer un nouveau. La personne le garde, c’est sa porte d’entrée.</p></div>`
          : ''
      }
      <form class="stack" id="contactForm"><input name="name" maxlength="30" required placeholder="Prénom du membre (ex. Mamie)" aria-label="Prénom du membre" autocomplete="off"><button class="btn light">Ajouter ce proche</button></form>
      <p class="muted">Pour appeler et publier depuis votre téléphone, ajoutez-vous aussi comme membre et gardez votre lien.</p>
      <label class="cercleReglage"><input type="checkbox" id="cercleAppels" ${state.cercle?.appels_membres === false ? '' : 'checked'}> Les membres peuvent s’appeler et s’écrire entre eux</label>
      <div class="row"><button class="btn light ecritsEntree" data-go="ecrits" type="button" ${busy}>${ICON.chat}Messages</button></div>${GROUPE.bloc()}
      ${NOTIFS.bloc()}
      ${MSG.bloc()}
      <h3 class="sub">La <em>peluche</em></h3>
      ${plushes.length ? `<ul class="favs">${plushes.map((p) => `<li><b class="who">${esc(p.nom)}</b><button class="x" type="button" data-unplush="${p.id}" aria-label="Retirer la peluche ${esc(p.nom)}">×</button></li>`).join('')}</ul>` : ''}
      ${
        state.asPlush
          ? `<div class="invite"><p><strong>Faire de cet appareil la peluche ?</strong></p><p class="muted">Il pourra appeler vos proches et recevoir leurs appels, sans pouvoir modifier la liste. Votre session de parent se fermera sur cet appareil.</p><div class="row"><button class="btn" type="button" data-plush="yes">Oui, c’est la peluche</button><button class="btn light" type="button" data-cancel>Annuler</button></div></div>`
          : `${state.newPlush ? `<div class="invite"><p><strong>QR code de la peluche</strong></p>${qrSvg(state.newPlush)}
               <p class="muted">Scannez-le avec l’appareil glissé dans la peluche : il devient la peluche, sans rien taper. Ce code ne s’affiche qu’une fois.</p>
               <div class="row"><button class="btn light" data-share="${esc(state.newPlush)}" type="button">Envoyer le lien</button></div></div>` : ''}
             <div class="row"><button class="btn" type="button" data-plush-lien ${busy}>Relier la peluche avec un QR code</button></div>
             <p class="muted">Le plus simple : le QR code s’affiche ici, vous le scannez avec l’appareil de la peluche. La peluche est facultative.</p>
             <div class="row"><button class="btn light" type="button" data-plush="ask" ${busy}>Cet appareil est la peluche de ${esc(child || 'mon enfant')}</button></div><p class="muted">À faire sur l’appareil placé dans la peluche, pas sur votre téléphone.</p>`
      }
      ${linkCall}${tools}`;
    } else if (me.role === 'peluche') {
      // La peluche : elle appelle et reçoit, sans pouvoir modifier les proches.
      body = `<p>${esc(call.status || 'Appelez un proche : son visage apparaît dans l’œil de BeyaBear’s.')}</p>
      ${list.length ? `<ul class="favs">${list.map((c) => `<li><button class="btn" type="button" data-contact="${c.id}" ${busy}>${ICON.call}${esc(c.name)}</button>${MSG.bouton(c)}</li>`).join('')}</ul>` : '<p class="muted">Aucun membre pour l’instant : l’organisateur du cercle les ajoute depuis son téléphone.</p>'}
      <div class="row"><button class="btn light ecritsEntree" data-go="ecrits" type="button" ${busy}>${ICON.chat}Messages</button></div>${GROUPE.bloc()}
      ${MSG.bloc()}
      ${NOTIFS.bloc()}
      ${linkCall}${tools}`;
    } else {
      // Sans compte : les appels passent par notre ligne, il faut donc un parent connecté.
      if ($('#callCompte', panel)) return; // ne pas effacer une saisie en cours
      body = `<p>${esc(state.unlinked ? 'Cette peluche n’est plus reliée. L’organisateur du cercle doit la reconnecter.' : 'Appels vidéo, messages et photos entre les membres de votre cercle : famille, amis, proches.')}</p>
      <p class="muted">Connectez-vous avec votre e-mail pour créer votre cercle et inviter vos proches. C’est gratuit.</p><div id="callCompte"></div>`;
      account = true;
    }
  }
  // Le panneau se redessine tout seul (liste des messages, signal du serveur) : ce qu'on est en train de taper
  // dans un de ses formulaires (le prénom d'un membre, par exemple) ne doit pas s'effacer.
  const typed = [...panel.querySelectorAll('form[id] input[name]:not([type="checkbox"]):not([type="radio"]):not([type="file"])')].map((field) => ({
    key: `#${field.form.id} input[name="${field.name}"]`, value: field.value, initial: field.defaultValue, focus: document.activeElement === field, from: field.selectionStart, to: field.selectionEnd,
  }));
  panel.innerHTML = `${guestMode ? '' : backButton}<h2>Appel dans l’œil</h2>${body}`;
  for (const kept of typed) {
    const field = panel.querySelector(kept.key);
    if (!field) continue;
    if (kept.value !== kept.initial) field.value = kept.value;
    if (kept.focus) {
      field.focus({ preventScroll: true });
      try { field.setSelectionRange(kept.from, kept.to); } catch {}
    }
  }
  if (account) COMPTE.formulaire($('#callCompte'), { surConnecte: () => loadFamily() });
  if ($('#self') && call.local) showStream($('#self'), call.local);
}
function setCallStatus(status) {
  call.status = status;
  if (state.screen === 'call') renderCall();
}
function showLocalInEye(badge) {
  screen.innerHTML = `<video class="mirror" autoplay playsinline muted></video><span class="badge">${esc(badge)}</span>`;
  showStream($('video', screen), call.local);
}
const signal = (type, sdp) => call.line?.envoyer(type, sdp);
// Arrête la sonnerie lancée par cet appareil pour cet appel.
const clearRing = (contact, callId) => LIGNE.annuler(contact, callId).catch(() => {});

// role 'eye' : ouvrir un appel (et faire sonner `contact` s'il est donné). role 'guest' : rejoindre `callId`.
// L'invitation prête à partir dans WhatsApp : le proche touche le lien, et son visage apparaît dans l'œil.
// Avec un numéro, sa conversation s'ouvre ; sans numéro, WhatsApp demande à qui l'envoyer.
// Le message WhatsApp qui porte le lien d'un membre : il suffit de choisir la personne dans WhatsApp.
const waLien = (membre) => `https://wa.me/?text=${encodeURIComponent(`Bonjour ${membre.name} ! Voici ton lien BeyaBear’s, pour nous appeler en vidéo et nous écrire. Touche-le et garde-le : ${contactLink(membre.jeton)}`)}`;
const waInvite = () => `https://wa.me/${call.wa?.phone || ''}?text=${encodeURIComponent(`Appel vidéo BeyaBear’s : touche ce lien pour me rejoindre. ${callLink()}`)}`;
// wa : la personne à inviter par WhatsApp ({ name, phone }), ou {} pour choisir dans WhatsApp (whatsapp.js).
async function startCall(role, { callId = '', contact = null, libre = false, wa = null } = {}) {
  if (call.role || call.busy || GROUPE.actif) return;
  MSG.annuler();
  MSG.stopLecture();
  stopCamera();
  stopSpeaking();
  stopRecognizer();
  if (state.screen !== 'call') {
    setScreen('call');
    screen.replaceChildren();
  }
  // Chaque étape asynchrone vérifie que l'appel n'a pas été abandonné entre-temps (endCall incrémente call.run).
  const run = ++call.run;
  call.busy = true;
  call.name = contact?.name || '';
  setCallStatus('Ouverture de la caméra…');
  // Tout appel passe par la ligne BeyaBear’s (ligne.js) : un canal secret au nom de l'appel pour se mettre en relation,
  // et une sonnerie envoyée par le serveur quand on appelle un proche du carnet.
  const me = LIGNE.moi();
  // Sans compte, seul un appel libre serait possible (un lien ponctuel, sans carnet ni sonnerie) : aucun écran ne le propose plus.
  const free = libre && role === 'eye' && me.role === 'visiteur';
  if (role === 'eye' && me.role === 'visiteur' && !free) {
    call.busy = false;
    return setCallStatus('Connectez-vous d’abord avec votre e-mail.');
  }
  let stream;
  try {
    stream = await camera({ video: { facingMode: 'user' }, audio: true });
  } catch (error) {
    if (run !== call.run) return;
    call.busy = false;
    COMPTE.incident('appel', 'caméra : ' + (error?.name || error?.message || 'inconnue'));
    sayInEye(cameraError(error), 'Appel');
    setCallStatus(cameraError(error));
    return replayRing();
  }
  if (run !== call.run) return stream.getTracks().forEach((track) => track.stop());
  call.local = stream;
  try {
    const id = role === 'eye' ? uuid() : callId;
    // L'appel libre est d'abord déclaré au serveur : c'est ce qui lui ouvre le relais vidéo.
    if (free) await LIGNE.ouvrirAppel(id);
    if (run !== call.run) return;
    const ice = withRelay([...(await LIGNE.serveursIce(free ? id : '')), ...ownTurn()]);
    if (run !== call.run) return;
    const line = await LIGNE.canalAppel(id, (message) => call.id === id && onSignal(message));
    if (run !== call.run) return line.fermer();
    Object.assign(call, { id, role, line, ice, wa, busy: false, connected: false, muted: false, ring: '', offerAt: 0, deadline: Date.now() + 120000, failure: 'BeyaBear’s ne répond pas. Demandez un nouveau lien.' });
    resetDiag();
    diag.relay = true;
    if (role === 'guest') {
      // BeyaBear’s peut être momentanément en veille : on redemande à entrer pendant deux minutes.
      signal('join');
      call.timer = setInterval(joinAgain, 2000);
    } else if (contact?.id) {
      call.ring = contact.id;
      await LIGNE.sonner(contact.id, id);
      if (run !== call.run) return;
      call.ringTimer = setTimeout(noAnswer, 45000);
      // L'autre côté a pu nous appeler pendant qu'on ouvrait la caméra : départager maintenant.
      replayRing();
    } else if (!free) await LIGNE.ouvrirAppel(id);
    if (run !== call.run) return;
    state.pendingRing = null;
  } catch (error) {
    if (run !== call.run) return;
    COMPTE.incident('appel', 'ouverture : ' + (error?.code || error?.status || error?.message || 'inconnue'));
    call.ring = '';
    endCall(false, false);
    setCallStatus(
      error.status === 404 ? (guestMode && contact?.id === contactId ? 'Ce lien n’est plus valable. Demandez-en un nouveau.' : 'Ce membre n’est plus dans le cercle.')
      : error.code === '42501' ? 'Les appels entre membres sont coupés dans ce cercle.'
      : error.code === '55006' ? `${contact?.name || 'BeyaBear’s'} est déjà en ligne. Réessayez dans un instant.`
      : error.code === '57014' ? 'Patientez quelques secondes avant de rappeler.'
      : 'Impossible d’ouvrir l’appel. Vérifiez la connexion Internet et réessayez.',
    );
    return replayRing();
  }
  const waiting = role === 'guest' ? 'Connexion…' : call.ring ? `Appel de ${peerLabel()}…` : 'En attente de ton proche';
  if (role === 'eye' && kiosk && !call.ring) screen.innerHTML = qrSvg(callLink());
  else showLocalInEye(waiting);
  // Appel lancé depuis WhatsApp : dans l'œil, un bouton vert envoie l'invitation, sans passer par le panneau.
  if (call.wa) screen.insertAdjacentHTML('beforeend', `<a class="waDansOeil" href="${esc(waInvite())}" target="_blank" rel="noopener" data-brut>${ICON.waTrait}<span>${esc(call.wa.name || 'WhatsApp')}</span></a>`);
  setCallStatus(role === 'guest' ? 'Connexion…' : call.ring ? `Appel de ${peerLabel()}… ça sonne.` : 'Appel ouvert. Envoyez le lien, puis revenez sur cette page.');
}
// Côté invité : redemande à entrer tant que la liaison n'est pas en route, puis renonce passé le délai.
function joinAgain() {
  if (call.role !== 'guest') return;
  if (call.pc && ['connecting', 'connected'].includes(call.pc.connectionState)) return;
  if (Date.now() - call.offerAt < 15000) return; // une offre vient d'arriver : la laisser aboutir
  if (Date.now() > call.deadline) {
    const why = call.failure;
    endCall(true);
    return setCallStatus(why);
  }
  signal('join');
}
// La sonnerie est restée sans réponse.
function noAnswer() {
  if (!call.ring) return;
  const name = call.name;
  endCall(true);
  setCallStatus(`${name || 'Votre proche'} n’a pas répondu.`);
}

// ---------- Relais vidéo et diagnostic de l'appel ----------

// Un serveur TURN à soi peut être enregistré sur l'appareil (Appels > Réglages du relais vidéo) : il s'ajoute à celui de BeyaBear’s.
// Quand deux réseaux ne peuvent pas se joindre directement (4G ou 5G des deux côtés, certaines box), la vidéo
// doit passer par un relais « TURN » : celui que donne le serveur BeyaBear’s (serveur/relais-jeton), ou celui
// enregistré sur l'appareil. Le relais public gratuit qui dépannait jusque-là n'existe plus : il a été retiré,
// son nom introuvable ralentissait chaque appel.
function withRelay(servers) {
  return servers;
}
function ownTurn() {
  const own = store.get('turn', null);
  return own?.urls ? [{ urls: own.urls.split(',').map((u) => u.trim()).filter(Boolean), username: own.username || '', credential: own.credential || '' }] : [];
}
// Diagnostic de l'appel en cours, affiché dans le panneau pour comprendre un blocage.
const diag = { relay: false, peer: false, ice: '', kinds: new Set(), path: '' };
function resetDiag() {
  Object.assign(diag, { relay: false, peer: false, ice: '', path: '' });
  diag.kinds.clear();
}
function diagText() {
  const video = { '': 'pas encore commencée', new: 'en préparation', checking: 'recherche d’un chemin…', connected: 'établie', completed: 'établie', disconnected: 'interrompue', failed: 'impossible', closed: 'fermée' }[diag.ice] || diag.ice;
  const path = { host: 'directe (même réseau)', srflx: 'directe (Internet)', prflx: 'directe (Internet)', relay: 'par le serveur de secours' }[diag.path];
  return [
    `Ligne BeyaBear’s : ${diag.relay ? 'connectée' : 'non connectée'}`,
    `${guestMode ? 'BeyaBear’s' : 'Votre proche'} : ${diag.peer ? 'présent' : 'pas encore là'}`,
    `Liaison vidéo : ${video}${path ? ' · ' + path : ''}`,
    `Serveur de secours : ${diag.kinds.has('relay') ? 'disponible' : 'non disponible'}`,
  ];
}
let diagTimer = 0;
function diagChanged() {
  clearTimeout(diagTimer);
  diagTimer = setTimeout(() => {
    if (!call.line) return;
    if (diag.ice === 'failed' && !call.connected)
      call.status = 'Les deux réseaux n’arrivent pas à se joindre. Nouvel essai…';
    if (state.screen === 'call') renderCall();
  }, 200);
}
// Suit l'état de la liaison vidéo d'une tentative d'appel.
function watchLink(pc) {
  pc.addEventListener('icecandidate', (event) => {
    const kind = event.candidate?.type || event.candidate?.candidate.match(/ typ (\w+)/)?.[1];
    if (kind && !diag.kinds.has(kind)) (diag.kinds.add(kind), diagChanged());
  });
  pc.addEventListener('iceconnectionstatechange', async () => {
    if (pc !== call.pc) return;
    diag.ice = pc.iceConnectionState;
    if (diag.ice === 'failed') COMPTE.incident('appel', `liaison impossible (${call.role}), adresses : ${[...diag.kinds].join(',') || 'aucune'}`);
    if (['connected', 'completed'].includes(diag.ice)) {
      try {
        const stats = await pc.getStats();
        let pair = null;
        stats.forEach((report) => {
          if (report.type === 'transport' && report.selectedCandidatePairId) pair = stats.get(report.selectedCandidatePairId);
        });
        stats.forEach((report) => {
          if (!pair && report.type === 'candidate-pair' && report.nominated && report.state === 'succeeded') pair = report;
        });
        const kinds = pair ? [stats.get(pair.localCandidateId)?.candidateType, stats.get(pair.remoteCandidateId)?.candidateType] : [];
        diag.path = kinds.includes('relay') ? 'relay' : kinds.includes('srflx') || kinds.includes('prflx') ? 'srflx' : kinds[0] || '';
      } catch {}
    }
    diagChanged();
  });
}
// Au retour sur la page (après l'envoi du lien par exemple), garder l'écran allumé pendant l'appel.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && call.role) keepAwake(true);
});

// Empêche l'écran de se mettre en veille pendant un appel (la veille coupe la caméra et la liaison).
let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && !document.hidden) {
      wakeLock = await navigator.wakeLock?.request('screen');
      wakeLock?.addEventListener('release', () => (wakeLock = null));
    } else if (!on && wakeLock) {
      const lock = wakeLock;
      wakeLock = null;
      await lock.release();
    }
  } catch {}
}
function showRemote(stream) {
  if (!$('video.remote', screen)) screen.innerHTML = '<video class="remote" autoplay playsinline></video>';
  const video = $('video.remote', screen);
  // Chaque piste (son, image) relance cet appel : ne pas recharger la vidéo pour le même flux.
  if (video.srcObject !== stream) video.srcObject = stream;
  TRAD.suivre(stream, video);
  MASC.veiller();
  video.play().catch(() => toast('Touchez l’œil pour activer le son.'));
  if (!call.connected) {
    focusEye();
    // Dès que le visage arrive, la mascotte vient dire bonjour.
    setTimeout(() => call.connected && MASC.jouer('coucou'), 1500);
  }
  call.connected = true;
  setCallStatus('En appel');
  keepAwake(true);
}
function newPeer() {
  call.pc?.close();
  const pc = (call.pc = new RTCPeerConnection({ iceServers: call.ice || state.iceServers }));
  call.local.getTracks().forEach((track) => pc.addTrack(track, call.local));
  pc.ontrack = (event) => {
    if (pc === call.pc) showRemote(event.streams[0]);
  };
  // Une liaison qui tombe ne termine pas l'appel : on laisse trente secondes pour la rétablir.
  pc.onconnectionstatechange = () => {
    if (pc !== call.pc) return;
    const s = pc.connectionState;
    if (s === 'connected') {
      clearTimeout(call.giveUp);
      setCallStatus('En appel');
    }
    if (s === 'disconnected') setCallStatus('Connexion instable…');
    if (s === 'failed') {
      call.connected = false;
      setCallStatus('La liaison a été interrompue. Reconnexion…');
      if (call.role === 'guest') Object.assign(call, { deadline: Date.now() + 30000, failure: 'L’appel a été coupé.', offerAt: 0 });
      else {
        clearTimeout(call.giveUp);
        call.giveUp = setTimeout(() => {
          if (pc !== call.pc) return;
          endCall(false);
          setCallStatus('L’appel a été coupé.');
        }, 30000);
      }
    }
  };
  watchLink(pc);
  return pc;
}
// Attend la fin de la collecte des adresses réseau pour envoyer une description complète.
function iceComplete(pc) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => (pc.removeEventListener('icegatheringstatechange', check), clearTimeout(timer), resolve());
    const check = () => pc.iceGatheringState === 'complete' && done();
    const timer = setTimeout(done, 4000);
    pc.addEventListener('icegatheringstatechange', check);
  });
}
async function onSignal({ type, sdp }) {
  // Messages du serveur : le proche a décroché (« pris ») ou refusé.
  if (type === 'pris') {
    if (!call.ring) return;
    clearTimeout(call.ringTimer);
    call.ring = '';
    // Le proche a décroché : s'il n'arrive pas (caméra refusée, page fermée), l'appel ne doit pas rester en attente.
    const name = call.name;
    clearTimeout(call.giveUp);
    call.giveUp = setTimeout(() => {
      if (call.pc && ['connecting', 'connected'].includes(call.pc.connectionState)) return;
      endCall(true);
      setCallStatus(`${name || 'Votre proche'} n’a pas pu se connecter.`);
    }, 30000);
    return setCallStatus('Connexion…');
  }
  if (type === 'refuse') {
    if (!call.ring) return;
    call.ring = '';
    endCall(false);
    return setCallStatus('Appel refusé.');
  }
  if (!diag.peer) (diag.peer = true), diagChanged();
  if (type === 'bye') {
    endCall(false);
    return toast('L’appel est terminé.');
  }
  if (type === 'masc') return MASC.jouer(String(sdp));
  if (type === 'trad') {
    // Le correspondant prévient qu'une IA traduit notre voix.
    call.tradPeer = Boolean(sdp);
    if (sdp) toast('Votre correspondant écoute votre voix traduite par une IA. Rien n’est enregistré.');
    return state.screen === 'call' && renderCall();
  }
  if (call.role === 'eye' && type === 'join') {
    clearTimeout(call.ringTimer);
    clearTimeout(call.giveUp);
    call.ring = '';
    // Un second appareil qui ouvre le même lien, ou une demande répétée, ne doit pas casser l'appel en cours.
    const etat = call.pc?.connectionState;
    if (call.pc && (['connecting', 'connected'].includes(etat) || (etat === 'new' && Date.now() - call.offerAt < 10000))) return;
    setCallStatus('Connexion…');
    call.offerAt = Date.now();
    const pc = newPeer();
    await pc.setLocalDescription(await pc.createOffer());
    await iceComplete(pc);
    if (pc === call.pc) await signal('offer', pc.localDescription.sdp);
  } else if (call.role === 'guest' && type === 'offer') {
    call.offerAt = Date.now();
    const pc = newPeer();
    await pc.setRemoteDescription({ type: 'offer', sdp });
    await pc.setLocalDescription(await pc.createAnswer());
    await iceComplete(pc);
    if (pc === call.pc) await signal('answer', pc.localDescription.sdp);
  } else if (call.role === 'eye' && type === 'answer' && call.pc?.signalingState === 'have-local-offer') {
    await call.pc.setRemoteDescription({ type: 'answer', sdp });
  }
}
function endCall(sendBye = true, show = true) {
  call.run++;
  const active = Boolean(call.role);
  if (!active && !call.busy && !call.local) return;
  clearInterval(call.timer);
  clearTimeout(call.ringTimer);
  clearTimeout(call.giveUp);
  if (call.line) {
    const line = call.line;
    if (active && sendBye) line.envoyer('bye');
    setTimeout(() => line.fermer(), 300); // laisse partir le « bye »
  }
  // Si ça sonnait encore, la sonnerie s'arrête chez le proche ; sinon l'appel ouvert par cet appareil est refermé.
  if (call.ring) clearRing(call.ring, call.id);
  else if (call.role === 'eye' && call.id) LIGNE.fermerAppel(call.id);
  call.pc?.close();
  call.local?.getTracks().forEach((track) => track.stop());
  TRAD.arreter();
  MASC.arreter();
  call.tradPeer = false;
  Object.assign(call, { id: '', role: '', pc: null, local: null, cursor: '', connected: false, muted: false, busy: false, ring: '', name: '', line: null, ice: null, wa: null, status: 'Appel terminé.' });
  screen.replaceChildren();
  keepAwake(false);
  if (show && state.screen === 'call') renderCall();
  if (state.wake) startWake();
}

// ---------- Test de la caméra et du micro avant un appel ----------

async function testDevices() {
  stopCamera();
  const result = (html) => $('#deviceResult') && ($('#deviceResult').innerHTML = html);
  result('<p class="muted">Ouverture de la caméra et du micro…</p>');
  let stream;
  try {
    stream = await camera({ video: { facingMode: 'user' }, audio: true });
  } catch (error) {
    sayInEye(cameraError(error), 'Test');
    return result(`<p class="error">${esc(cameraError(error))}</p>`);
  }
  if (state.screen !== 'call' || call.role || call.busy) return stream.getTracks().forEach((track) => track.stop());
  state.camera = stream;
  screen.innerHTML = '<video class="mirror" autoplay playsinline muted></video><span class="badge">Test de la caméra</span>';
  const video = $('video', screen);
  showStream(video, stream);
  // Niveau du micro, mesuré sur quelques secondes.
  unlockAudio();
  let heard = false;
  let analyser = null;
  try {
    analyser = audio.createAnalyser();
    audio.createMediaStreamSource(stream).connect(analyser);
  } catch {}
  const samples = new Uint8Array(analyser?.fftSize || 0);
  const report = () => {
    if (state.camera !== stream) return clearInterval(timer), clearInterval(meter);
    const image = video.videoWidth
      ? `<p>✅ Caméra : image reçue (${video.videoWidth} × ${video.videoHeight}). Vous devez vous voir dans l’œil.</p>`
      : '<p>⏳ Caméra : en attente de l’image…</p>';
    const sound = heard
      ? '<p>✅ Micro : votre voix est captée.</p>'
      : '<p>⏳ Micro : dites quelques mots…</p>';
    result(`${image}${sound}<div class="row"><button class="btn light" id="deviceStop" type="button">Arrêter le test</button></div>`);
  };
  const meter = setInterval(() => {
    if (!analyser || heard) return;
    analyser.getByteTimeDomainData(samples);
    if (Math.max(...samples.map((v) => Math.abs(v - 128))) > 6) heard = true;
  }, 80);
  const timer = setInterval(report, 500);
  report();
}
function stopDeviceTest() {
  stopCamera();
  screen.replaceChildren();
  renderCall();
}

// ---------- Proches et appels entrants ----------

async function addContact(name) {
  try {
    const contact = await COMPTE.ajouterProche(name);
    state.newContact = { id: contact.id, name: contact.prenom, jeton: contact.jeton };
  } catch (error) {
    toast(error.message);
  }
  loadFamily();
}
async function forgetContact(id) {
  if (state.newContact?.id === id) state.newContact = null;
  await COMPTE.retirerProche(id).catch((error) => toast(error.message));
  loadFamily();
}
async function renameContact(id, name) {
  state.renaming = '';
  try {
    await COMPTE.renommerProche(id, name);
    if (state.newContact?.id === id) state.newContact.name = name;
  } catch (error) {
    toast(error.message);
  }
  loadFamily();
}
// Un nouveau lien remplace l'ancien, qui cesse de fonctionner.
async function newLink(id) {
  state.relink = '';
  try {
    const contact = await COMPTE.nouveauLien(id);
    state.newContact = { id: contact.id, name: contact.prenom, jeton: contact.jeton };
  } catch (error) {
    toast(error.message);
  }
  renderCall();
}
// Cet appareil devient la peluche : il reçoit son propre accès, réduit, et la session du parent se ferme ici.
// La peluche se relie en scannant un QR code : l'organisateur le fait apparaître ici, sur son téléphone.
async function linkPlush() {
  try {
    const plush = await COMPTE.designerPeluche(uuid(), 'BeyaBear’s');
    state.newPlush = `${pageUrl}?app=1#peluche=${plush.id}.${encodeURIComponent(plush.secret)}`;
  } catch (error) {
    toast(error.message);
  }
  await loadFamily();
}
async function becomePlush() {
  state.asPlush = false;
  try {
    const plush = await COMPTE.designerPeluche(deviceId, 'BeyaBear’s');
    store.set('peluche', { id: plush.id, secret: plush.secret });
    await COMPTE.deconnecter();
    state.newContact = null;
    toast('Cet appareil est maintenant la peluche.');
  } catch (error) {
    toast(error.message);
  }
  await loadFamily();
  LIGNE.surSonnerie(onRing).catch(() => {});
}
async function removePlush(id) {
  await COMPTE.retirerPeluche(id).catch((error) => toast(error.message));
  loadFamily();
}

// Un seul contexte audio, débloqué au premier toucher : les navigateurs refusent le son sans geste.
let audio = null;
function unlockAudio() {
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    audio.resume();
  } catch {}
}
document.addEventListener('pointerdown', unlockAudio);
// Même règle pour la voix de BeyaBear’s : sur iPhone, elle ne parle qu'après un premier toucher.
document.addEventListener('pointerdown', () => primeSpeech());
const pageTitle = document.title;
let ringer = 0;
function ringStart() {
  ringStop();
  unlockAudio();
  const note = (frequency, at) => {
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, audio.currentTime + at);
    gain.gain.exponentialRampToValueAtTime(0.18, audio.currentTime + at + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + at + 0.45);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(audio.currentTime + at);
    oscillator.stop(audio.currentTime + at + 0.5);
  };
  const melody = () => {
    navigator.vibrate?.([300, 200, 300]);
    if (audio?.state === 'running') (note(659, 0), note(784, 0.25), note(988, 0.5));
  };
  ringer = setInterval(melody, 1800);
  melody();
  document.title = '📞 Appel · BeyaBear’s';
  if (audio?.state !== 'running') toast('Touchez l’écran pour entendre la sonnerie.');
}
function ringStop() {
  clearInterval(ringer);
  ringer = 0;
  document.title = pageTitle;
}
function showIncoming(incoming) {
  if (['dedans', 'appel'].includes(GROUPE.etape)) return; // déjà dans un appel de groupe : l'appel à deux ne s'impose pas par-dessus
  // Un enregistrement ou une lecture de message cède la place à l'appel.
  MSG.annuler();
  MSG.stopLecture();
  FIL.annuler();
  ECRITS_OEIL.fermer(); // la caméra et le micro de Messages sont rendus avant de répondre
  state.incoming = incoming;
  stopCamera();
  stopSpeaking();
  setScreen('call');
  focusEye();
  screen.innerHTML = `<div class="say ring"><span><small>Appel</small>${esc(incoming.name)}</span>
    <div class="answer"><button class="yes" data-call="accept" type="button" aria-label="Répondre">${ICON.call}</button><button class="no" data-call="decline" type="button" aria-label="Refuser">${ICON.call}</button></div></div>`;
  renderCall();
  ringStart();
}
function clearIncoming() {
  if (!state.incoming) return;
  state.incoming = null;
  ringStop();
  screen.replaceChildren();
  if (state.screen === 'call') renderCall();
}
function acceptIncoming() {
  const incoming = state.incoming;
  if (!incoming) return;
  state.handled = incoming.call;
  clearIncoming();
  NOTIFS.ranger();
  LIGNE.repondre(incoming.call, true).catch(() => {});
  startCall('guest', { callId: incoming.call, contact: { name: incoming.name } });
}
function declineIncoming() {
  const incoming = state.incoming;
  if (!incoming) return;
  state.handled = incoming.call;
  NOTIFS.ranger();
  LIGNE.repondre(incoming.call, false).catch(() => {});
  clearIncoming();
  call.status = 'Appel refusé.';
  renderCall();
}
// Appels entrants, annoncés par la ligne : ceux des proches côté peluche, ceux de BeyaBear’s côté proche.
function onRing(ring) {
  // Le lien de ce proche, ou cette peluche, vient d'être retiré par le parent.
  if (ring.type === 'invalide') return loadFamily();
  // Un message vidéo ou vocal vient d'arriver : la liste est relue sur le serveur.
  if (ring.type === 'message') return MSG.charger();
  // Le Fil du cercle a changé (publication, cœur, commentaire).
  if (ring.type === 'fil') return FIL.prevenir();
  // Quelqu'un vient d'écrire (ou de supprimer un écrit) dans Messages.
  if (ring.type === 'ecrit') return ECRITS.prevenir();
  // Quelqu'un est en train de m'écrire.
  if (ring.type === 'saisie') return ECRITS.saisie(ring);
  // Les vidéos du cercle ont changé (ajout, retrait, temps par jour).
  if (ring.type === 'videos') return VIDEOS.prevenir();
  // Un appel de groupe commence, change, ou se termine.
  if (ring.type === 'groupe') return GROUPE.prevenir();
  // L'abonnement de la famille au Club vient de changer.
  if (ring.type === 'club') return loadFamily(), CLUB.charger();
  if (ring.type !== 'sonne') {
    // « annule » : l'appelant a renoncé ; « pris » : une autre peluche de la famille a répondu.
    if (state.pendingRing?.appel === ring.appel) state.pendingRing = null;
    if (state.incoming?.call === ring.appel) clearIncoming();
    return;
  }
  if (ring.appel === state.handled || ring.appel === state.incoming?.call) return;
  // Les deux côtés s'appellent en même temps : l'appel au plus petit identifiant reste ouvert, l'autre le rejoint.
  // (Un membre qui appelle un autre membre n'est pas en appel croisé quand c'est la peluche qui le fait sonner.)
  if (call.role === 'eye' && call.ring && (ring.proche ? ring.proche === call.ring : guestMode && call.ring === contactId)) {
    state.handled = ring.appel;
    if (call.id < ring.appel) return;
    const name = call.name;
    endCall(true, false);
    LIGNE.repondre(ring.appel, true).catch(() => {});
    return startCall('guest', { callId: ring.appel, contact: { name } });
  }
  // Cet appareil est en train d'ouvrir son propre appel (caméra, ligne) : la sonnerie attend qu'il ait fini.
  if (call.busy) return void (state.pendingRing = ring);
  if (call.role) return;
  showIncoming({ contact: ring.proche || '', name: ring.nom || 'BeyaBear’s', call: ring.appel });
}
// Traite la sonnerie arrivée pendant l'ouverture d'un appel : appels croisés, ou appel entrant si l'ouverture a échoué.
function replayRing() {
  const ring = state.pendingRing;
  state.pendingRing = null;
  if (ring) onRing(ring);
}
// Charge ce que cet appareil a le droit de voir : la famille du parent connecté, ou les proches que la peluche peut appeler.
async function loadFamily() {
  const me = LIGNE.moi();
  try {
    if (me.role === 'parent') {
      state.family = await COMPTE.famille();
      state.cercle = (await COMPTE.client.rpc('cercle_reglages')).data || null;
    }
    else if (me.role === 'peluche') {
      const fiche = await LIGNE.etat();
      state.family = { prenom_enfant: fiche.enfant, proches: fiche.proches, peluches: [], membre: fiche.membre };
    } else if (me.role === 'proche') {
      const fiche = await LIGNE.etat();
      state.me = { id: fiche.id, name: fiche.prenom, enfant: fiche.enfant, membre: fiche.membre, membres: fiche.membres || [] };
    } else state.family = null;
  } catch (error) {
    if (error.status === 404 && me.role === 'peluche') {
      // Le parent a retiré cette peluche : l'appareil redevient un simple visiteur.
      try { localStorage.removeItem('boozzo.peluche'); } catch {}
      state.family = null;
      state.unlinked = true;
    } else if (error.status === 404 && me.role === 'proche') {
      state.me = null;
      call.status = 'Ce lien n’est plus valable. Demandez-en un nouveau.';
    }
  }
  if (state.screen === 'call') renderCall();
  MSG.charger();
  FIL.charger();
  ECRITS.charger();
  VIDEOS.oublier(); // la fiche des vidéos d'un autre compte ne reste pas en mémoire
  GROUPE.prevenir(); // un appel de groupe est peut-être en cours dans le cercle
  if (state.screen === 'videos') VIDEOS.charger();
  NOTIFS.verifier();
}

// ---------- Événements ----------

// En vue peluche, l'œil est trop petit pour viser une tuile : le premier toucher l'agrandit seulement.
document.addEventListener(
  'click',
  (event) => {
    if (kiosk || stage.classList.contains('eyeView') || !event.target.closest('#eye')) return;
    if (!['home', 'menu'].includes(state.screen)) return;
    event.preventDefault();
    event.stopPropagation();
    setView(true);
    if (state.screen === 'home') go('menu');
  },
  true,
);
document.addEventListener('click', (event) => {
  const button = event.target.closest('button, a');
  const data = button?.dataset || {};
  // Sur l'écran rond (sans panneau), l'icône Appels ouvre directement l'appel.
  if (data.go) return go(data.go, data.go === 'call' ? { start: kiosk } : undefined);
  if ('listen' in data) return listen();
  if ('page' in data) return openMenu({ page: state.menuPage + 1 });
  if (data.color) return setColor(data.color);
  if (data.story) return playStory(Number(data.story));
  if (data.clock) return store.set('clock', data.clock), openClock();
  if (data.torch) return (torch.mode = data.torch), renderTorch(), floodLight();
  if (data.unface) return store.set('faces', faces().filter((_, i) => i !== Number(data.unface))), renderFaces();
  if (data.call) return data.call === 'accept' ? acceptIncoming() : declineIncoming();
  if (data.contact) return startCall('eye', { contact: contacts().find((c) => c.id === data.contact) });
  // Depuis la page d'un membre : appeler un autre membre du cercle.
  if (data.membre) return startCall('eye', { contact: { id: data.membre, name: (state.me?.membres || []).find((m) => m.id === data.membre)?.prenom || '' } });
  if (data.rename) return (state.renaming = data.rename), (state.relink = ''), renderCall();
  if (data.relink) return (state.relink = data.relink), (state.renaming = ''), renderCall();
  if (data.relinkYes) return newLink(data.relinkYes);
  if ('cancel' in data) return (state.renaming = state.relink = ''), (state.asPlush = false), renderCall();
  if ('plushLien' in data) return linkPlush();
  if (data.plush) return data.plush === 'yes' ? becomePlush() : ((state.asPlush = true), renderCall());
  if (data.unplush) return removePlush(data.unplush);
  if (data.forget) return forgetContact(data.forget);
  if (data.share) {
    if (navigator.share) return navigator.share({ title: 'BeyaBear’s', url: data.share }).catch(() => {});
    return navigator.clipboard?.writeText(data.share).then(
      () => toast('Lien copié.'),
      () => toast(data.share),
    );
  }
  if (data.filtre) return FILTRE.choisir(data.filtre);
  if (data.shot) return showShot(store.get('shots', [])[Number(data.shot)]), renderPhoto();
  switch (button?.id) {
    case 'viewToggle':
      return setView(!stage.classList.contains('eyeView'));
    case 'snap':
      return snap();
    case 'film':
      return filmStart();
    case 'filmStop':
      return filmStop();
    case 'shareFilm':
      return state.film?.file ? navigator.share({ files: [state.film.file] }).catch(() => {}) : undefined;
    case 'filmSound': {
      const video = $('video', screen);
      if (!video) return;
      video.muted = !video.muted;
      if (!video.muted) video.play()?.catch(() => {});
      button.textContent = L(video.muted ? 'Écouter le son' : 'Couper le son');
      return;
    }
    case 'quiet':
      stopSpeaking();
      return state.screen === 'story' ? (renderStories(), sayInEye(L('Choisis une histoire.'), 'Histoire')) : undefined;
    case 'newStory':
      return ask('Raconte-moi une courte histoire douce.');
    case 'torchEye':
      torch.flood = false;
      return floodLight();
    case 'torchFull':
      torch.flood = true;
      return floodLight();
    case 'locate':
      return useMyPosition();
    case 'mapToggle':
      weather.view = weather.view === 'map' ? 'card' : 'map';
      focusEye();
      return renderWeather();
    case 'deviceTest':
      return testDevices();
    case 'deviceStop':
      return stopDeviceTest();
    case 'startCall':
      return startCall('eye');
    case 'answer':
      return startCall('guest', { callId: guestCallId });
    case 'hangup':
      return endCall();
    case 'tradToggle':
      return tradToggle();
    case 'mute':
      call.muted = !call.muted;
      call.local?.getAudioTracks().forEach((track) => (track.enabled = !call.muted));
      return renderCall();
    case 'callBoozzo':
      return startCall('eye', { contact: { id: contactId, name: 'BeyaBear’s' } });
  }
  // Toucher l'œil pendant un appel : relancer le son si le navigateur l'avait bloqué.
  if (!button && call.connected && event.target.closest('#eye')) return $('video.remote', screen)?.play().catch(() => {});
  // Toucher l'iris : ouvrir le menu des applications.
  if (!button && event.target.closest('#eye') && state.screen === 'home') go('menu');
});
document.addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.target;
  if (form.id === 'chatForm') {
    const text = form.text.value.trim();
    primeSpeech();
    if (text) ask(text);
  }
  if (form.id === 'turnForm') {
    const turn = { urls: form.urls.value.trim(), username: form.username.value.trim(), credential: form.credential.value };
    store.set('turn', turn.urls ? turn : null);
    toast(turn.urls ? 'Relais vidéo enregistré.' : 'Relais vidéo retiré.');
  }
  if (form.id === 'placeForm') {
    const city = form.city.value.trim();
    if (city) setPlace(city);
  }
  if (form.id === 'faceForm') {
    const name = form.name.value.trim();
    if (name) enrollFace(name);
  }
  if (form.id === 'renameForm') {
    const name = form.name.value.trim();
    if (name) renameContact(state.renaming, name);
  }
  if (form.id === 'contactForm') {
    const name = form.name.value.trim();
    form.name.value = ''; // envoyé : le champ ne garde pas le prénom au prochain dessin du panneau
    if (name) addContact(name);
  }
});
document.addEventListener('change', (event) => {
  if (event.target.id === 'tradLang') return TRAD.choisir(event.target.value);
  if (event.target.id !== 'wake') return;
  state.wake = event.target.checked;
  if (state.wake) startWake();
  else stopRecognizer();
});
eye.addEventListener('keydown', (event) => {
  if (event.target === eye && (event.key === 'Enter' || event.key === ' ')) (event.preventDefault(), eye.click());
});
window.addEventListener('pagehide', () => {
  endCall(true, false);
  stopCamera();
});

// ---------- Démarrage ----------

// Le serveur BeyaBear’s répond-il ? Sinon la page tourne seule (démonstration) et les appels passent par le relais.
const serverReady = api('api/config')
  .then((config) => {
    state.assistant = Boolean(config.assistant);
    if (Array.isArray(config.iceServers)) state.iceServers = config.iceServers;
    if (state.screen === 'chat') renderChat();
  })
  .catch(() => {
    state.server = false;
  });

applyColor();
// Trois peluches à montrer (la bleue, la verte, le facteur) : un bouton passe de l'une à la suivante, le choix reste sur l'appareil.
const LOOKS = { bleue: 'peluche-bleue.webp?v=1', verte: 'peluche-verte.webp?v=1', facteur: 'peluche-facteur.webp?v=1' };
function setLook(name) {
  const look = LOOKS[name] ? name : 'bleue';
  stage.dataset.look = look;
  const photo = $('.plush', stage);
  if (photo && !photo.src.endsWith(LOOKS[look])) photo.src = LOOKS[look];
  store.set('look', look);
}
setLook(store.get('look', 'bleue'));
$('#plushSwap')?.addEventListener('click', (event) => { event.stopPropagation(); const noms = Object.keys(LOOKS); setLook(noms[(noms.indexOf(stage.dataset.look) + 1) % noms.length]); });
if (LIGNE.reliee) setTimeout(() => toast('Cet appareil est maintenant la peluche.'), 600);
document.body.classList.toggle('kiosk', kiosk);
document.body.classList.toggle('guest', guestMode);
if (guestMode) $('.brand').href = location.href;
setView(kiosk);
if (guestMode) {
  setScreen('call');
  renderCall();
  // Le lien d'appel suffit : l'appel démarre dès l'ouverture de la page.
  if (guestCallId) startCall('guest', { callId: guestCallId });
} else {
  // L'œil s'ouvre sur ses applications ; un lien peut aussi ouvrir directement l'une d'elles (?go=emo).
  const wanted = params.get('go');
  go(APPS.some(([id]) => id === wanted) ? wanted : 'menu'); // l'accueil propose la création du compte, sans l'imposer
}
// La famille et les sonneries, une fois la session du parent relue. Un changement de compte recharge la famille.
COMPTE.pret.then(() => {
  // Ouverture directe sur les Appels (?go=call, ou retour par le lien de l'e-mail) : l'œil a parlé avant de savoir
  // qui est connecté ; il le redit une fois la famille lue.
  loadFamily().then(() => { if (state.screen === 'call' && !guestMode && !call.role && !call.busy && !state.incoming) openCall(); });
  if (!guestCallId) LIGNE.surSonnerie(onRing).catch(() => {});
});
COMPTE.surChangement(() => loadFamily());

// L'organisateur autorise ou coupe les appels entre membres de son cercle.
document.addEventListener('change', async (event) => {
  if (event.target.id !== 'cercleAppels') return;
  const { data, error } = await COMPTE.client.rpc('cercle_reglages', { p_appels_membres: event.target.checked });
  if (error) { event.target.checked = !event.target.checked; return toast('Réglage non enregistré. Réessayez.'); }
  state.cercle = data;
  toast(data.appels_membres ? 'Les membres peuvent s’appeler entre eux.' : 'Les appels entre membres sont coupés.');
});
