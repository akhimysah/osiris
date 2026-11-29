# Application installable et notifications d'appel

Chantier 3 (première étape, sans magasin d'applications). Date : 29 novembre 2026.
Approuvé par le fondateur dans la conversation (« le 1, vas-y ») ; les choix techniques sont ceux de l'auteur.

## Intention

Aujourd'hui la sonnerie ne marche que si la page est ouverte. La peluche l'est toujours ; le téléphone de Mamie,
non. Il faut que Mamie soit prévenue, page fermée, quand la peluche l'appelle ou lui laisse un message.

## Buts, hors-champ, échecs à éviter

- **Buts.** Le proche installe la page sur son écran d'accueil et accepte les notifications en deux gestes. Quand
  la peluche l'appelle : « BeyaBear's vous appelle », avec un son ; il touche, la page s'ouvre et l'appel entrant
  s'affiche s'il sonne encore. Quand un message l'attend : « Nouveau message de {enfant} ». Si l'appel n'aboutit
  pas, la notification devient « Appel manqué ». Même chose pour une peluche installée sur une tablette.
- **Hors-champ.** Sonnerie continue en plein écran comme un appel téléphonique (applications des magasins) ;
  notifications pour le téléphone de gestion du parent ; mode hors ligne.
- **Échecs à éviter.** Une notification part vers quelqu'un qui n'est plus dans la famille ; le contenu d'une
  notification est lisible par un tiers ; n'importe qui peut déclencher une notification ; la page installée sur
  l'iPhone de Mamie s'ouvre sans son lien ; un utilisateur se retrouve bloqué sur une vieille version du site.

## Approches

- **Notifications web standard (retenue).** Un petit « service worker » reçoit la notification, page fermée.
  Gratuit, sans compte Apple ni Google, iPhone (16.4 et plus, page ajoutée à l'écran d'accueil) et Android.
- **Applications des magasins.** Vraie sonnerie d'appel, mais comptes développeur, Mac, validation : étape suivante.
- **SMS ou e-mail à chaque appel.** Coût par envoi et trop lent pour un appel : écartée.

## Conception

- **Installation.** La page d'un proche déclare une fiche d'installation sans adresse de départ : le téléphone
  garde donc l'adresse exacte du proche, lien compris. (Sur iPhone, une page installée ne partage pas sa mémoire
  avec Safari : le lien doit être dans l'adresse.) La fiche existante reste celle de l'application.
- **Activation.** Un bloc « Être prévenu quand BeyaBear's appelle » sur la page du proche et sur la peluche.
  Sur iPhone hors écran d'accueil, il explique d'abord comment ajouter la page. La permission n'est demandée
  qu'après un toucher. On peut désactiver sur le même bloc.
- **Serveur.** Une table des abonnements d'appareils, rattachés à un proche ou à une peluche vérifiés (mêmes
  secrets que le reste), cinq au plus par proche ou peluche, effacés avec lui. Une fonction `notifier` chiffre et
  envoie selon le standard Web Push ; sa paire de clés est créée par elle-même au premier usage et gardée dans le
  coffre de la base : la clé privée ne sort jamais du serveur. Les abonnements que le téléphone a révoqués sont effacés.
- **Déclenchement.** La base appelle `notifier` (avec un secret partagé gardé dans le coffre) quand une peluche
  fait sonner un proche, quand un proche fait sonner la famille, quand un appel est annulé sans réponse, et quand
  un message est confirmé. Personne d'autre ne peut la déclencher. La fonction n'envoie que vers les services de
  notification connus (Google, Apple, Mozilla).
- **Contenu.** Le prénom de l'appelant ou de l'enfant, rien d'autre ; chiffré de bout en bout jusqu'au téléphone.
- **Service worker.** Il affiche la notification et, au toucher, ramène la page déjà ouverte au premier plan ou
  ouvre l'adresse du proche. Il ne garde rien en mémoire cache : aucune vieille version du site ne peut rester.
- **Gratuit**, hors Club.

## Ce qui ne peut pas être vérifié depuis la session de travail

L'envoi réel vers un téléphone : les services de notification de Google et d'Apple ne sont pas joignables depuis
la session, et le navigateur d'essai ne reçoit pas de notifications. Sont vérifiés automatiquement : le
chiffrement (déchiffré par l'essai selon le standard), les règles d'abonnement, le service worker dans un
environnement simulé, et les écrans. La réception sur un vrai iPhone et un vrai Android est à faire par le
fondateur une fois la version en ligne.

## Réalisation (tâches)

1. Serveur : table et fonctions d'abonnement, module de chiffrement Web Push testé, fonction `notifier`, secret partagé.
2. Déclencheurs : sonnerie, annulation, message.
3. Site : fiche d'installation du proche, service worker, bloc d'activation, traductions.
4. Confidentialité, guide (comment Mamie installe la page), vérification, relecture indépendante.

## Après relecture : ce qui a changé

- Un lien renouvelé ou une peluche redésignée efface les abonnements de l'ancien appareil (déclencheurs en base) :
  l'ancien téléphone ne reçoit plus rien.
- Un refus 403 du service de notification (abonnement créé avec d'autres clés de serveur) efface l'abonnement,
  comme un 404 ou un 410 ; les redirections ne sont jamais suivies.
- Si les clés du serveur changent, la page se réabonne seule à sa prochaine ouverture.
- Au toucher d'une notification, la page du proche est préférée à une page annexe du site déjà ouverte.
- La notification d'appel ne reste plus collée à l'écran ; elle est retirée quand la page s'ouvre, quand on répond
  ou quand on refuse.
- Une panne passagère ne fait plus afficher « ce navigateur ne peut pas vous prévenir ».

Points mineurs laissés pour plus tard : un même appareil abonné dans deux familles, la mise en mémoire du secret
dans la fonction, un essai rejouant l'exemple officiel du standard dans la série, et la notification d'appel qui
reste affichée sur les autres appareils d'un proche quand il a répondu sur l'un d'eux.
