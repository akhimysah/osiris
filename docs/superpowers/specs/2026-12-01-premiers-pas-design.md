# Premiers pas : réussir les cinq premières minutes

Approuvé par le fondateur le 1er décembre 2026 (« Oui, construis »).

## Pourquoi

Les journaux de ses vrais appareils montrent deux choses. Son appel du 1er décembre à 8 h 17 a été refusé parce
qu'il utilisait le site dans le navigateur intégré de l'application Google (Gmail), qui interdit la caméra. Et ses
deux comptes ont un cercle sans aucun membre ni peluche : après la connexion, rien ne dit quoi faire.

## Buts

- Quiconque ouvre le site dans le navigateur d'une autre application le sait, et en sort d'un geste.
- Un parent qui vient de se connecter arrive à un cercle utilisable : ses prénoms, un premier membre, la peluche.
- L'application installée sur l'écran d'accueil est proposée clairement.

Hors périmètre : le vrai service d'envoi d'e-mails, les applications des magasins, un tutoriel animé.
À éviter : un guide qui bloque l'écran, ou qui reste affiché quand tout est fait.

## Approches

- A. Une page d'accueil guidée à part, en plein écran. Plus visible, mais elle cache le cercle et se rate si on la ferme.
- **B. Un guide posé en haut de l'écran du cercle, dont les étapes se cochent d'après le serveur.** Retenu : rien
  à apprendre, on voit le cercle se remplir, et le guide disparaît de lui-même.
- C. Des bulles d'aide une à une. Fragile dès que l'écran se redessine.

## Ce que voit chacun

- **Dans le navigateur d'une autre application** (Google, Facebook, Instagram, Messenger…) : un bandeau en haut de
  page, « Les appels vidéo n'y fonctionnent pas », un bouton « Ouvrir dans Safari » (iPhone) ou « Ouvrir dans mon
  navigateur » (Android), un bouton « Copier le lien », et la marche à suivre si le bouton ne fait rien.
- **L'organisateur connecté** : en haut de l'écran du cercle, « Premiers pas, 1 sur 3 ». Trois étapes : vos
  prénoms (deux champs), invitez un premier membre, reliez la peluche. Chaque étape faite est cochée ; seule la
  prochaine est dépliée. Une croix masque le guide. Sur l'accueil, une carte rappelle l'étape suivante.
- **L'invitation à installer** : sous le guide. Sur iPhone, les trois gestes ; sur Android et ordinateur, un bouton
  « Installer BeyaBear's » quand le navigateur le permet. « Plus tard » la retire.

## Mes choix (le fondateur peut les corriger)

- Les étapes se lisent sur le serveur (prénoms, membres, peluches) : elles se cochent toutes seules, sur tout appareil.
- La peluche est facultative : « Je n'ai pas encore la peluche » masque le guide.
- Aucune table ni fonction nouvelle sur le serveur.

## Ce qui a été construit, et les écarts

- `beyabears/pas.js` (bandeau, guide, invitation), appels dans `app.js` (écran du cercle, accueil). Essais :
  `essais/28-premiers-pas.test.js`. Images : `docs/images/premiers-pas-bandeau.png`, `docs/images/premiers-pas-guide.png`.
- Le bandeau reconnaît le navigateur d'une autre application à sa signature. Le navigateur que Gmail ouvre par
  défaut sur iPhone ressemble en tout point à Safari : il n'est pas reconnu, mais la caméra y fonctionne.
- « Ouvrir dans Safari » demande iOS 17 ou plus récent ; avant, le bandeau donne la marche à suivre à la main.
