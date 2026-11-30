# Messages, version 2 : la messagerie dans l'œil

Approuvé par le fondateur le 30 novembre 2026 (« Oui » à la proposition en trois étapes).
Suite de `2026-11-30-messagerie-design.md`, qui reste valable pour tout ce qui n'est pas repris ici.

## Pourquoi

Le fondateur veut « la meilleure application au monde » pour s'écrire en famille. Ce que personne d'autre n'a,
c'est l'œil de la peluche : la messagerie doit y vivre vraiment. Constat de départ : sur l'écran rond (`?oeil`),
le panneau est caché ; la première version n'y montrait qu'une annonce à toucher. L'enfant ne pouvait pas répondre.

## Buts

- L'enfant, qui ne sait pas écrire, répond seul : en parlant, par un autocollant, par un cœur.
- L'œil réagit à ce qui arrive ; l'adulte voit que son message a touché l'enfant.
- Rester sûr : conversations à deux, cercle fermé, l'organisateur relit tout ce qui touche l'enfant.

Hors périmètre : groupes ; appels depuis une conversation ; messages qui disparaissent.
À éviter : lire un message à voix haute sans que l'enfant l'ait demandé (il peut ne pas être là) ; un écran rond
chargé de petits boutons.

## Approches

- A. Tout dans `ecrits.js`, avec un mode « œil ». Rejeté : le fichier doublerait et mêlerait deux écrans.
- **B. Un module à part, `ecrits-oeil.js`, qui dessine dans `#screen` pour la peluche et passe par `ECRITS` pour
  parler au serveur.** Retenu : un fichier par écran, la logique serveur n'existe qu'une fois.
- C. Réécrire Messages autour de l'œil et en dériver le panneau. Rejeté : casse ce qui est essayé, sans gain.

## Étape 1 — l'effet « waouh »

**Dans l'œil (peluche, rôle `peluche`, avec ou sans panneau).**
- *Le cercle* : les personnes en gros ronds (initiale, prénom, pastille de non-lus), cinq par page.
- *Une personne* : son dernier message au centre ; en bas, de gros boutons ronds : retour, écouter, parler,
  autocollant, réagir. Ouvrir une personne lit ses messages non lus à voix haute (l'enfant vient de toucher).
- *Parler* : reconnaissance vocale du navigateur, dans la langue de l'application. La peluche redit
  « Tu veux dire : … ? » ; l'enfant touche ✓ ou ↺. Sans reconnaissance (ou micro refusé) : les mots tout prêts.
- *Autocollants* : douze mascottes maison, six par page, envoyées d'un toucher.
- *Réagir* : cinq signes (cœur, rire, bravo, waouh, bisou) sur le dernier message reçu.
- *Quand un message arrive* : si l'œil est libre, la mascotte fait coucou et la peluche dit « (prénom) t'a écrit ! » ;
  toucher ouvre la conversation et lit. Si la conversation est déjà ouverte, le message s'affiche et se lit.
- *Quand une réaction arrive* : le signe s'anime dans l'œil (s'il est libre) et sur la bulle de l'adulte.

**Dans le panneau (membres, organisateur).** Bouton autocollants à côté du champ ; sous chaque bulle reçue, un
bouton pour réagir ; la réaction reçue s'affiche sur sa propre bulle.

**Serveur.** `ecrits.sorte` (`texte` | `autocollant`, le texte porte alors l'identifiant) ; `ecrits.reaction` et
`reaction_le` (une réaction par écrit, posée par son destinataire) ; `ecrit_reagir` ; la peluche peut envoyer
300 caractères (dictée) ; l'organisateur peut abonner son téléphone aux notifications et reçoit « Nouveau message
de … » (sans redéployer la fonction `notifier` : ses appareils sont visés par l'identifiant de la famille).

## Étape 2 — comme les grandes messageries

« En train d'écrire… » (signal en direct, rien n'est gardé) ; photos dans la conversation (compressées sur
l'appareil, gardées un an comme le texte, visibles de l'organisateur avec l'enfant) ; répondre à un message précis.

## Étape 3 — ce que personne d'autre n'a

Chacun dans sa langue (traduction à la lecture, réservée au Club : chaque traduction coûte) ; le bonsoir programmé
(un écrit daté, remis à l'heure dite) ; heures calmes (réglage de l'organisateur : la peluche n'annonce rien).

## Décisions du fondateur

Tout est gratuit sauf la traduction (Club) ; pas de groupes ; l'organisateur relit tout ce qui touche l'enfant.

## Laissé au constructeur

Mise en page de l'œil, choix des douze autocollants parmi les images existantes, textes exacts, animations.

## Ce qui a été construit, et les écarts

- Les trois étapes sont construites. Essais : `essais/21-ecrits.test.js` (serveur), `22-ecrits-ecran.test.js` (panneau),
  `23-ecrits-oeil.test.js` (œil). Images des écrans de l'œil : `docs/images/messages-dans-loeil.png`.
- En plus de la proposition : l'enfant peut se prendre en photo dans l'œil et l'envoyer (caméra de la peluche).
- Un écrit programmé vit dans une table à part (`beya.ecrits_prevus`) jusqu'à son heure ; une tâche le remet chaque minute.
- Les heures calmes se comptent dans le fuseau de l'organisateur (celui de son navigateur au moment du réglage).
- Traduction : proposée seulement quand un écrit semble d'une autre langue (alphabet non latin, ou mots courants d'une
  autre langue) ; sur la peluche d'un cercle au Club, un tel écrit est lu traduit. Le modèle est choisi parmi ceux que
  la clé Google permet (fonction `ecrits`), pour ne pas dépendre d'un nom de modèle.
- L'organisateur est visé, pour ses notifications, par l'identifiant de sa famille passé à la place de celui d'un
  membre : cela évite de redéployer la fonction `notifier`.
- Pas fait : groupes (décision) ; choisir une photo de la galerie depuis la peluche ; citation d'une réponse dans l'œil.
