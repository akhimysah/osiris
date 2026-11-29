# Être prévenu d'un appel, page fermée : comment ça s'installe et ce qu'il faut vérifier

Depuis ce chantier, le téléphone d'un proche peut recevoir une notification « Lina vous appelle » ou « Nouveau
message de Lina » même quand la page BeyaBear's est fermée. Il n'y a rien à télécharger dans un magasin
d'applications : la page s'ajoute à l'écran d'accueil.

## Ce que fait le proche, une seule fois

**Sur iPhone (iOS 16.4 ou plus récent)**

1. Ouvrir son lien BeyaBear's dans **Safari**.
2. Toucher le bouton **Partager**, puis **« Sur l'écran d'accueil »**.
3. Ouvrir BeyaBear's depuis la nouvelle icône.
4. Toucher **« Me prévenir quand BeyaBear's appelle »** et accepter les notifications.

**Sur Android**

1. Ouvrir son lien BeyaBear's dans Chrome.
2. Toucher **« Me prévenir quand BeyaBear's appelle »** et accepter les notifications.
3. Conseillé : menu de Chrome, **« Ajouter à l'écran d'accueil »**, pour retrouver la page.

Ensuite, quand la peluche appelle, le proche touche la notification : la page s'ouvre et l'appel entrant s'affiche
tant qu'il sonne (45 secondes). S'il arrive trop tard, la notification devient « Appel manqué ».

## Les limites à connaître

- C'est une **notification**, pas une sonnerie continue en plein écran comme un appel téléphonique. Si le
  téléphone est en silencieux ou en mode « Ne pas déranger », elle peut passer inaperçue.
- Sur iPhone, l'étape « écran d'accueil » est obligatoire : c'est une règle d'Apple.
- Si le proche change de téléphone, vide les données de son navigateur ou reçoit un nouveau lien, il doit
  réactiver les notifications.
- Le téléphone du parent (celui qui gère la famille) ne reçoit pas de notifications : pour être prévenu, le parent
  utilise son propre lien de proche.

## Ce que je n'ai pas pu vérifier, et que vous devez essayer

Depuis ma session, je ne peux pas faire sonner un vrai téléphone. Ont été vérifiés : le chiffrement, les règles
d'abonnement, le comportement à la réception (simulé) et les écrans. J'ai aussi constaté, avec un abonnement
d'essai, que notre serveur joint bien celui de Google : Google a répondu que cet abonnement n'existait pas (ce qui
est normal pour un faux), et notre serveur l'a alors effacé. Cela prouve que le chemin est ouvert, pas qu'une
notification arrive sur un vrai téléphone. **La réception réelle sur un iPhone et sur un Android reste à essayer**,
une fois la version en ligne :

1. Un proche active les notifications sur son téléphone, puis ferme la page.
2. Depuis la peluche, l'appeler : la notification doit arriver en quelques secondes.
3. Toucher la notification : la page s'ouvre et l'appel entrant s'affiche.
4. Recommencer sans répondre : la notification doit devenir « Appel manqué ».
5. Laisser un message depuis la peluche : « Nouveau message de … » doit arriver.
6. Sur Android, après « Ajouter à l'écran d'accueil » : ouvrir BeyaBear's depuis l'icône et vérifier que c'est bien
   la page du proche qui s'ouvre (avec son prénom), et non la page d'accueil du site.
7. Demander un nouveau lien pour ce proche (dans « Mon compte ») puis appeler : l'ancien téléphone ne doit plus
   rien recevoir tant qu'il n'a pas ouvert le nouveau lien et réactivé les notifications.

Dites-moi ce qui se passe à chaque étape sur chacun des deux types de téléphone : c'est là que des ajustements
sont le plus probables, surtout sur iPhone.

## Note technique (pour la personne qui maintiendra le serveur)

La fonction `notifier` doit être déployée avec la vérification JWT **désactivée** (`verify_jwt: false`) : la base
l'appelle avec son propre secret, et les téléphones y lisent la clé publique sans être connectés. Si un jour le
serveur change de clés de notification, les téléphones se réabonnent seuls à leur prochaine ouverture de la page ;
entre-temps ils ne reçoivent plus rien.
