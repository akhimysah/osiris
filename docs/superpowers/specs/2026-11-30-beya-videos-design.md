# Beya Vidéos : les vidéos de BeyaBear's, à la place de YouTube et de TikTok

Approuvé par le fondateur le 30 novembre 2026 (« Oui, construis »). Il a choisi l'approche « les deux rayons ».

## Pourquoi

Le fondateur veut que tout se passe dans sa propre application. Aujourd'hui les tuiles YouTube et TikTok jouent,
dans l'œil, des vidéos venues de ces services (lien collé, recherche YouTube, favoris gardés sur l'appareil).
Elles portent la marque d'un autre, et l'enfant y a accès à des vidéos que personne n'a choisies pour lui.

## Buts

- Une seule application, « Vidéos », qui remplace les deux tuiles.
- L'enfant ne voit que ce qu'un adulte a mis pour lui : aucune recherche ouverte.
- Deux façons de regarder : les longues (on choisit) et les courtes (on fait glisser).

Hors périmètre : vidéos publiques entre cercles, commentaires, publicité, téléchargement, direct.
À éviter : une application vide le premier jour ; un enfant qui tombe sur la vidéo d'un autre cercle.

## Approches

- A. Famille seulement : l'organisateur ajoute des vidéos pour son cercle. Marche tout de suite, mais ce n'est pas
  l'univers BeyaBear's.
- B. Catalogue seulement : les vidéos de BeyaBear's, les mêmes pour tous. Vide tant que le fondateur n'en fournit pas.
- **C. Les deux rayons, « Ma famille » et « BeyaBear's ».** Retenu par le fondateur.

## Ce que voit chacun

- **L'enfant (dans l'œil).** Deux gros boutons : « Longues » et « Courtes ». Longues : des vignettes rondes, six par
  page, on touche pour lancer. Courtes : une vidéo plein œil, un glissement pour la suivante. Un cœur garde une
  vidéo dans « Mes préférées ». À la voix : « BeyaBear's, mets une vidéo ».
- **L'organisateur (sur son téléphone).** Il ajoute une vidéo depuis son téléphone (titre, longue ou courte), la
  retire, et peut masquer une vidéo du catalogue pour son enfant. Il règle un temps de vidéo par jour.
- **Le fondateur.** Un écran « Catalogue », visible de son seul compte : ajouter une vidéo, son titre, son rayon
  (Comptines, Histoires, Découvertes), la publier ou la retirer.

## Mes choix (le fondateur peut les corriger)

- Seul l'organisateur ajoute les vidéos de famille (les membres partagent déjà les leurs dans le Fil).
- Regarder est gratuit ; ajouter des vidéos de famille fait partie du Club (chaque vidéo occupe le serveur).
- Une vidéo : 50 Mo au plus (la limite du serveur), soit environ trois minutes en qualité téléphone réduite.
  Courte = une minute au plus. Par cercle : 40 vidéos.
- Le catalogue démarre avec les sept clips déjà présents dans l'application (`beyabears/clips/`).
- Les tuiles YouTube et TikTok, la recherche YouTube et les favoris gardés sur l'appareil disparaissent le jour où
  Vidéos est en ligne.

## Serveur

Un espace de stockage privé à part (`videos`, 50 Mo par fichier). Tables fermées `videos` (famille ou catalogue,
titre, sorte, durée, chemin, vignette) et `videos_masquees` ; accès par fonctions, comme le reste. Adresses signées
de courte durée, délivrées par une fonction du serveur. Le compte du fondateur est désigné dans une table réservée.

## Ce que cela coûte

Sur la formule gratuite de Supabase : 1 Go de stockage en tout et un débit mensuel limité. Avec des vidéos, la
formule payante devient nécessaire dès que quelques familles s'en servent.

## Laissé au constructeur

Mise en page de l'œil, noms des rayons, génération des vignettes, textes exacts.

## Ce qui a été construit, et les écarts

- Construit : `beyabears/videos.js`, `serveur/videos/index.ts`, migrations `20261130180000_videos.sql` et
  `20261130190000_videos_relecture.sql`. Essais : `essais/24-videos.test.js`, `essais/25-videos-ecran.test.js`.
  Images des écrans de l'œil : `docs/images/beya-videos-dans-loeil.png`.
- « Courtes » lance tout de suite la première vidéo (un bouton ou un glissement pour la suivante) ; « Longues » et
  « Préférées » montrent une grille de vignettes.
- Les sept clips du catalogue de départ restent des fichiers du site (chemin `statique:…`) : ils n'occupent pas le serveur.
- Les vignettes ont leur propre stockage (`vignettes`, 300 Ko). Budget par cercle : 40 vidéos, 300 Mo, trois envois
  en cours. Un envoi abandonné occupe sa place deux heures.
- Le temps de vidéo par jour se compte sur la peluche (il ne suit pas l'enfant d'un appareil à l'autre).
- Les adresses des vidéos vivent trois heures ; l'écran les redemande toutes les demi-heures et après une erreur.
  Une adresse déjà délivrée peut rester servie un moment après le retrait d'une vidéo (cache du réseau).
- Le compte du fondateur est désigné à la main dans `beya.fondateurs` (jamais dans le dépôt).
- Pas fait : modifier le titre ou le rayon d'une vidéo (on la retire et on la rajoute) ; sous-titres ; réduire une
  vidéo trop lourde sur l'appareil.
