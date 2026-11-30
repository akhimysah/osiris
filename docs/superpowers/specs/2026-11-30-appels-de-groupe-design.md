# Appels de groupe : « Famille », l'appel à plusieurs

Approuvé par le fondateur le 30 novembre 2026 (« Oui, construis »). Dernier chantier de la feuille de route
réalisable sans compte de développeur Apple ou Google.

## Pourquoi

Un appel réunit aujourd'hui deux appareils. L'enfant veut voir Mamie et Papi ensemble, la famille veut se retrouver.

## Buts

- Jusqu'à quatre personnes dans le même appel : la peluche, l'organisateur, des membres du cercle.
- Tout le monde sonne en même temps ; chacun répond quand il veut et peut rejoindre un appel déjà commencé.
- Dans l'œil, les visages se partagent l'écran rond.

Hors périmètre : plus de quatre personnes, traduction en direct, mascotte d'appel, partage d'écran, enregistrement.
À éviter : toucher aux appels à deux, qui marchent et ne sont pas encore essayés sur de vrais téléphones.

## Approches

- A. Étendre l'appel à deux (`call`, une seule liaison) pour en gérer plusieurs. Rejeté : il faudrait réécrire le
  cœur de ce qui marche.
- **B. Un module à part (`groupe.js`), avec ses propres « salons » sur le serveur et une liaison directe entre
  chaque paire d'appareils.** Retenu : rien ne change pour l'appel à deux ; quatre personnes font six liaisons, ce
  qu'un téléphone tient.
- C. Un serveur vidéo qui redistribue les images (pour dix personnes et plus). Rejeté pour l'instant : payant, et
  inutile à quatre.

## Ce que voit chacun

- Une tuile « Famille » (et un bouton sur l'écran Appels). On choisit jusqu'à trois personnes, puis on appelle.
  Sur la peluche, les personnes sont de gros ronds dans l'œil et un bouton vert lance l'appel.
- Chez les invités : « (prénom) appelle la famille », répondre ou refuser ; la sonnerie dure 45 secondes, mais on
  peut encore rejoindre l'appel tant qu'il dure.
- Pendant l'appel : un visage plein œil à deux, deux moitiés à trois, quatre parts à quatre ; raccrocher, couper
  son micro. Sur un téléphone, le panneau montre qui est là et sa propre image.

## Décisions du fondateur

Réservé au Club ; quatre personnes au plus ; ni traduction ni mascotte dans cette première version ; construit à
part des appels à deux.

## Serveur

Tables fermées `salons` et `salon_membres` ; fonctions `salon_invitables`, `salon_ouvrir`, `salon_etat` (qui sert
aussi de battement de cœur), `salon_repondre`, `salon_quitter`. Un seul salon actif par cercle. La mise en relation
passe par un canal en direct au nom du salon, connu de ses seuls membres ; les relais vidéo sont ceux des appels à deux.

## Laissé au constructeur

Mise en page des visages, textes, reprise d'une liaison tombée.

## Ce qui a été construit, et les écarts

- Construit : `beyabears/groupe.js`, migrations `20261130200000_salons.sql` et `20261130210000_salons_relecture.sql`.
  Essais : `essais/26-groupe.test.js` (dont un vrai appel à trois entre trois navigateurs). Images :
  `docs/images/appel-de-groupe-dans-loeil.png`.
- Une tuile « Famille » et un bouton « Appel à plusieurs » sur l'écran Appels. Dans l'œil, six personnes au plus
  sont proposées (pas de seconde page).
- L'organisateur peut être invité : il est prévenu par son canal et par la notification d'appel.
- Limites : quinze secondes entre deux appels de groupe d'un cercle, douze par heure, quarante par jour ; deux heures
  par appel. Une même personne n'est dans l'appel que sur un appareil à la fois.
- Quitter l'écran « Famille », par quelque chemin que ce soit, raccroche (caméra et micro rendus). L'appel à
  plusieurs, comme l'appel à deux, ne compte pas dans le temps d'écran.
- Entre participants, chacun se fie à la clé annoncée par l'autre sur le canal du salon : un participant malveillant
  du même appel pourrait perturber une liaison. On ne se relie jamais à quelqu'un que le serveur ne dit pas « dedans ».
- Pas fait : appel de groupe par la voix (« raccroche »), plus de quatre personnes, traduction, mascotte d'appel.
