# Essais

Les essais parlent au vrai projet Supabase `beyabears`, avec trois comptes parents d'essai.

    node --test --test-concurrency=1 essais/*.test.js

- `essais/.env` (non suivi par git) contient `ESSAI_EMAIL`, `ESSAI_EMAIL_2`, `ESSAI_EMAIL_3` et `ESSAI_MDP`.
- Les comptes d'essai sont créés en SQL dans `auth.users` (adresses en `.invalid`, aucun e-mail n'est envoyé).
- Les comptes n° 3, 4 et 5 sont à usage unique (suppression de compte par le serveur, par l'écran, premier achat du Club) :
  les essais qui en ont besoin sont sautés tant que ces comptes n'ont pas été recréés en SQL.
- Les comptes n° 1 et 2 gardent un client Stripe d'essai : ils ne peuvent plus être supprimés par la fonction.
- Le site est servi par `python3 -m http.server 8765 -d beyabears`, lancé par les essais s'il ne tourne pas déjà.

## Si l'essai « membre : plusieurs appels le même jour » échoue

Un membre a droit à 30 appels traduits par jour et par famille. En relançant la série de nombreuses fois le même
jour, la famille d'essai atteint ce plafond : ce n'est pas un défaut. Vider les lignes du jour de
`public.traduction_seances` (ce sont toutes des lignes d'essai tant que le site en ligne n'utilise pas la
version 2 de la traduction), ou attendre le lendemain.

## Si les essais de Messages (21, 22) répondent « 57014 » dès le début

Chaque personne a droit à 200 écrits par 24 heures. Les membres sont recréés à chaque essai, mais l'organisateur
et la peluche de la famille d'essai restent les mêmes : en relançant la série de nombreuses fois le même jour, ils
atteignent ce plafond. Ce n'est pas un défaut. Vider les lignes de la famille d'essai dans `beya.ecrit_envois`,
ou attendre le lendemain.

## Beya Vidéos

- `24-videos.test.js` et `25-videos-ecran.test.js`. Ajouter une vidéo de famille demande le Club : mettre la famille
  d'essai n° 1 au Club à la main puis `ESSAI_CLUB_DEJA=1` dans `essais/.env`. Les essais du catalogue demandent de
  désigner le compte d'essai n° 1 dans `beya.fondateurs`, le temps de l'essai seulement, puis `ESSAI_FONDATEUR=1`.
  **Retirer ensuite cette désignation** : ce compte ne doit pas pouvoir toucher au catalogue de tous.
- Un envoi de vidéo abandonné occupe une place « en cours » pendant deux heures (trois au plus par cercle). Si un essai
  interrompu en laisse, effacer les fiches `public.videos` non prêtes de la famille d'essai.

## Appels de groupe

- `26-groupe.test.js`. Réservé au Club (`ESSAI_CLUB_DEJA=1`, comme pour Beya Vidéos). Un cercle ouvre douze appels de
  groupe par heure au plus : après plusieurs passages, effacer les lignes `public.salons` de la famille d'essai.

## Audit du site en ligne

`node essais/audit-en-ligne.js <adresse du site> <chromium|webkit>` rejoue, sur le site publié, les parcours d'un
vrai utilisateur (les 27 applications, la connexion par le lien de l'e-mail, Messages, Vidéos, un appel) et relève
toute erreur. `webkit` imite Safari sur iPhone ; il ne remplace pas un essai sur un vrai téléphone.

Les pannes rencontrées sur les vrais appareils sont notées par l'application dans `beya.incidents` (le message
technique, le type d'appareil, le site ; rien en local) : `select * from beya.incidents order by cree_le desc`.

## Connexion passée d'un écran à l'autre (27)

`27-audit.test.js` ouvre de vraies sessions pour le compte d'essai n° 1 (la fonction `connexion` fabrique un jeton
de connexion sans envoyer d'e-mail). Le dernier essai fait passer une liaison par le relais vidéo installé sur
le serveur du site (`serveur/vps/relais.sh`) : il échoue si ce relais est arrêté.

## Démonstration prête à l'emploi

`node essais/demo.js <adresse du site> <fichier.html>` refait le cercle de démonstration (compte
`demo@essais.beyabears.invalid`, au Club, même mot de passe que les comptes d'essai) et écrit une page avec trois
QR codes : la peluche, Mamie, Papa. On en scanne un par appareil, sans compte ni e-mail. La page contient les liens
d'accès de ce cercle : elle reste sur l'ordinateur, jamais dans le dépôt. Chaque lancement remplace les liens.
