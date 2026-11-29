# Comptes parents, carnet de proches et appels sur notre propre infrastructure

Chantier 1 de la feuille de route « BeyaBear's, la ligne privée de la famille ».
Date : 29 novembre 2026. Statut : en attente d'approbation.

## 1. Intention

BeyaBear's doit devenir une vraie application d'appels vidéo par Internet entre un
enfant (sa peluche) et les proches que ses parents ont approuvés. Les minutes sont
gratuites : l'appel passe d'un appareil à l'autre par Internet, sans opérateur
téléphonique.

Ce chantier pose le socle sans lequel rien d'autre n'est possible :

- un **compte parent** réel, qu'on retrouve sur n'importe quel appareil ;
- un **carnet de proches** permanent, gardé sur le serveur ;
- la **sonnerie** dans les deux sens (la peluche appelle un proche, un proche appelle la peluche) ;
- des appels qui ne dépendent plus du relais public PeerJS, sans garantie de service.

Le chantier 2 (le Club, abonnement payant) a besoin de ces comptes pour savoir qui
est membre. Il n'est pas traité ici.

## 2. État actuel (lu dans le code)

- L'application est un site statique sans étape de construction (`beyabears/`, JavaScript
  simple, bibliothèques copiées dans le dossier), publié sur GitHub Pages depuis `main`.
  Textes en français, traduits en anglais et espagnol par `traduire.js` et `accueil.js`.
- `app.js` a été écrit pour un « serveur BeyaBear's » joint par des adresses relatives
  (`api/config`, `api/contacts`, `api/contacts/:id/ring`, `api/devices/:id/rings`,
  `api/calls`, `api/calls/:id/signal`). **Ce serveur n'existe pas** dans le dépôt ni sur
  GitHub Pages : `api/config` échoue, `state.server` passe à `false`, et l'application
  affiche « Démonstration » pour l'ajout d'un proche et pour la sonnerie.
- Seul fonctionne en ligne l'**appel par lien** (`?appel=<id>`), via `startRelayCall` :
  bibliothèque PeerJS, relais public PeerJS pour la mise en relation, et serveurs TURN
  publics de PeerJS « en dépannage » (`relayIceServers`).
- Le chemin « serveur » existe déjà côté client : `RTCPeerConnection` natif, `signal()`,
  `pollCall()` (interrogation chaque seconde), `setRing`/`clearRing`, `watchRings`
  (interrogation toutes les 3 secondes), écran d'appel entrant avec sonnerie.
- Un proche a une page permanente `?proche=<id>` ; un invité ponctuel `?appel=<id>`.
  Le mode `?oeil` est l'affichage plein écran destiné à la peluche.
- Le « compte » est un prénom et un e-mail gardés dans `localStorage`
  (`boozzo.account`, `boozzo.inscription`), sans vérification. Les proches sont dans
  `localStorage` (`contacts`), avec un numéro WhatsApp facultatif qui ne quitte pas l'appareil.
- Le contrôle parental (`securite.js`) est local, code gardé en clair, annoncé comme démonstration.
- Un projet Supabase existe déjà : `beyabears` (réf. `bhvnhgyutxtbfydersda`, région
  `eu-west-3`, Paris). Il contient la fonction `traduction-jeton` (source dans
  `serveur/traduction-jeton/`) et la table `traduction_quota`.

## 3. Buts, hors-champ et échecs à éviter

**Buts**

1. Un parent crée son compte avec son e-mail, sans mot de passe, et le retrouve sur un autre appareil.
2. Il ajoute, renomme et retire des proches ; la liste est la même partout.
3. Chaque proche reçoit un lien permanent et **n'installe rien et ne crée pas de compte**.
4. La peluche fait sonner la page d'un proche ; un proche fait sonner la peluche.
5. Seuls les proches approuvés peuvent joindre l'enfant. Retirer un proche coupe son lien immédiatement.
6. Les appels fonctionnent en 4G et derrière les box qui bloquent la liaison directe,
   avec un relais vidéo à nous.
7. Les fonctions existantes restent intactes : traduction en direct, partage par
   WhatsApp, QR code, diagnostic d'appel, mode `?oeil`.

**Hors-champ (chantiers suivants)**

- Le Club, le paiement, les fonctions réservées aux membres (chantier 2).
- Messages écrits, vocaux et vidéo ; historique des appels (chantier 3).
- Applications iPhone et Android, sonnerie quand l'application est fermée, notifications (chantier 4).
- Appels à plus de deux.
- Synchronisation du contrôle parental et du code parent : ils restent locaux.
- Forfait eSIM : l'écran reste tel quel.

**Échecs à éviter, même si « ça marche »**

- Un inconnu parvient à appeler un enfant, ou à lire la liste des proches d'une famille.
- Un visiteur ne peut plus essayer l'application sans créer de compte.
- Un proche âgé doit créer un compte, retenir un mot de passe ou installer quelque chose.
- Le contenu d'un appel (image, voix) est enregistré ou transite par nos serveurs
  autrement que chiffré par le relais vidéo.
- Une clé secrète se retrouve dans le code publié sur GitHub Pages.

## 4. Contraintes

- Site statique sur GitHub Pages : pas de serveur à nous derrière la page, pas d'étape de construction.
- Coût de départ proche de zéro ; pas de serveur à administrer par le fondateur, qui n'est pas technicien.
- Données d'enfants et de familles en France : RGPD, hébergement dans l'Union européenne,
  le strict minimum de données, suppression du compte possible depuis l'application.
- Tout nouveau texte visible est écrit en français et traduit en anglais et en espagnol
  dans le mécanisme existant.
- Pas de mot de passe côté parent, rien à installer côté proche.

## 5. Approches étudiées

**A. Tout sur Supabase (retenue).** Comptes par Supabase Auth, données dans Postgres
protégées ligne par ligne, sonnerie et mise en relation par Supabase Realtime, fonctions
Edge pour les jetons. Le projet existe déjà, en région Paris, avec une offre gratuite
suffisante pour démarrer. Aucun serveur à administrer. Inconvénient : dépendance à un
prestataire (dont le logiciel est open source et peut s'héberger soi-même plus tard).

**B. Notre propre serveur.** Un serveur Node qui implémente les adresses `api/…` que
l'application attend déjà, plus PeerServer et coturn, sur une machine louée. Indépendance
totale et moins de changements dans `app.js`, mais il faut louer, sécuriser, sauvegarder
et surveiller une machine, et écrire soi-même les comptes et l'envoi d'e-mails.
Écartée : trop de maintenance pour un fondateur seul, et un risque de sécurité sur des
données d'enfants.

**C. Garder PeerJS public et n'ajouter que les comptes.** Le moins de travail, mais la
sonnerie resterait impossible et le service resterait à la merci d'un relais gratuit
sans garantie. Écartée : ne répond pas aux buts 4 et 6.

Le fondateur a validé la direction générale (comptes, carnet de proches, serveur d'appel
à nous, Supabase) et a laissé les choix techniques à l'auteur de ce document. Le choix
de l'approche A est donc **une décision de l'auteur**, à confirmer à la lecture.

## 6. Conception

### 6.1 Compte parent

- Connexion par **code à six chiffres envoyé par e-mail** (Supabase Auth, OTP), saisi
  dans l'application. Pas de lien à cliquer : cela évite les redirections et fonctionne
  quand l'e-mail est lu sur un autre appareil. *(Décision de l'auteur.)*
- L'inscription de la page d'accueil et celle du Beya Store deviennent cette même
  connexion. La page d'accueil n'a plus qu'un seul parcours : la variante « être prévenu
  de l'ouverture » disparaît, les titulaires d'un compte étant les personnes à prévenir.
  *(Décision de l'auteur.)* Le prénom et l'e-mail déjà gardés dans `localStorage` préremplissent le formulaire.
- La session reste ouverte sur le téléphone du parent. Un bouton « Se déconnecter » et un bouton
  « Supprimer mon compte » (qui efface la famille, les peluches et les proches) sont
  placés dans les réglages protégés par le code parent.
- **Sans compte, l'application reste une démonstration complète** (histoires, jeux,
  œil, etc.). Seuls les appels demandent un compte, car ils utilisent notre relais.
  *(Décision de l'auteur : aujourd'hui l'appel par lien marche sans compte ; il en demandera un.)*

### 6.2 Données

Quatre objets, tous dans le projet Supabase existant, avec protection ligne par ligne.
Les secrets (lien d'un proche, accès d'une peluche) ne sont gardés que sous forme d'empreinte :

| Objet | Contenu | Qui y accède |
|---|---|---|
| **Famille** | parent propriétaire (compte), prénom du parent, prénom de l'enfant | le parent |
| **Peluche** | un appareil désigné comme BeyaBear's de l'enfant, rattaché à une famille, son nom | le parent ; l'appareil lui-même, avec des droits réduits |
| **Proche** | rattaché à une famille, prénom, jeton secret de son lien, date de création | le parent ; le proche, pour sa seule fiche |
| **Appel en cours** | fiche technique d'un appel ouvert, effacée quand on raccroche | le serveur |

- Une famille par compte parent pour ce chantier. Plusieurs peluches par famille sont
  possibles dans les données, même si l'écran n'en gère qu'une au départ.
- Le numéro WhatsApp d'un proche **reste sur l'appareil**, comme aujourd'hui.
- Aucune donnée d'appel n'est gardée : ni contenu, ni journal. Seule exception : une
  fiche technique d'appel en cours, nécessaire pour autoriser les deux participants,
  effacée dès qu'on raccroche (et par un nettoyage automatique si la page est fermée brutalement).
- Les tables et fonctions sont décrites par des fichiers de migration versionnés dans
  `serveur/migrations/`.

### 6.3 Deux sortes d'appareils dans la famille

*(Toute cette section est une décision de l'auteur.)*

- **Le téléphone du parent** : là où le parent est connecté à son compte. Il sert à
  gérer la famille : ajouter, renommer, retirer des proches, renouveler un lien,
  désigner une peluche, supprimer le compte. Il ne sonne pas et n'est pas une peluche.
  Pour appeler son enfant, le parent s'ajoute lui-même comme proche (« Papa », « Maman »)
  et utilise son lien, comme tout le monde.
- **La peluche** : l'appareil de l'enfant. Pour la créer, le parent se connecte sur cet
  appareil avec son code, touche « Cet appareil est la peluche de … », et l'appareil
  reçoit alors **son propre accès restreint** (un secret gardé sur l'appareil, sur le
  même principe que le lien d'un proche). La session du parent est aussitôt fermée sur
  cet appareil.
- Une peluche peut seulement : lire les prénoms des proches de sa famille, les faire
  sonner, être sonnée par eux, ouvrir un appel par lien ponctuel. Elle ne peut ni
  ajouter ni retirer un proche, ni toucher au compte. Un enfant qui contourne le code
  parent local ne peut donc rien casser.
- L'identifiant local `device` existant devient l'identifiant de la peluche.
- Quand un proche appelle, **toutes les peluches de la famille sonnent** ; la première
  qui répond prend l'appel et les autres cessent de sonner.
- Le parent peut retirer une peluche depuis son téléphone, ce qui coupe son accès.

### 6.4 Les proches, sans compte

- Ajouter un proche crée sa fiche et un **lien permanent** `?proche=<jeton>`, où le
  jeton est un secret aléatoire long, impossible à deviner. L'écran actuel de partage
  (lien, QR code, WhatsApp) est conservé.
- **Le lien est la clé.** La page du proche présente son jeton au serveur à chaque
  opération (voir sa fiche, être sonné, appeler). Il n'y a ni compte ni session côté
  proche, donc aucune limite d'appareils : le même lien marche sur son téléphone et sa
  tablette. *(Révision du 29 novembre : la première version prévoyait des sessions
  anonymes limitées à cinq appareils ; elles sont désactivées sur le projet et
  n'apportaient rien de plus que le jeton.)*
- Le parent dispose d'un bouton « Nouveau lien » par proche : l'ancien lien et tous ses
  appareils cessent de fonctionner. C'est le recours si un lien a été transmis à la
  mauvaise personne.
- Retirer un proche supprime sa fiche et ses sessions : son lien affiche le message
  existant « Ce lien n'est plus valable. Demandez-en un nouveau. »
- L'**appel par lien ponctuel** (`?appel=<id>`, pour un invité qui n'est pas dans le
  carnet) est conservé : il peut être ouvert par une peluche ou par le téléphone du
  parent, et l'invité le rejoint sans aucune formalité, avec le seul identifiant de l'appel,
  secret et valable le temps de cet appel seulement.

### 6.5 Sonnerie et mise en relation

- Supabase Realtime remplace à la fois l'interrogation périodique des adresses `api/…`
  et le relais public PeerJS.
- Chaque famille (ses peluches) et chaque proche écoute un canal dont le nom est un
  secret dérivé de son accès : personne d'autre ne peut le deviner ni l'écouter.
- **Faire sonner passe toujours par le serveur**, qui vérifie le jeton de l'appelant puis
  publie lui-même sur le canal du destinataire. Un proche ne connaît donc jamais le canal
  de la peluche, et un proche retiré ne peut plus rien faire sonner.
- La sonnerie en attente est aussi notée sur le serveur pendant 45 secondes : une page
  ouverte juste après le début de la sonnerie sonne quand même.
- Chaque appel a son canal, nommé par un identifiant aléatoire secret transmis avec la
  sonnerie (ou dans le lien ponctuel), où s'échangent les messages de mise en relation
  WebRTC. La liaison vidéo elle-même reste directe entre les deux appareils
  (`RTCPeerConnection` natif, déjà présent dans `app.js`).
- La sonnerie ne retentit que si la page est ouverte : c'est le cas de la peluche (mode
  `?oeil`, allumée en permanence). Pour un proche dont la page est fermée, l'appelant
  garde le bouton existant d'envoi du lien par WhatsApp. La sonnerie application fermée
  est le chantier 4.
- Comportements existants à conserver : appel refusé, appel manqué, une liaison qui
  tombe ne termine pas l'appel, raccrocher des deux côtés, canal de données de la traduction.
- La bibliothèque PeerJS et le code du relais public sont retirés une fois le nouveau
  chemin validé.

### 6.6 Relais vidéo (TURN)

- Une fonction Edge délivre, aux seules sessions autorisées, des identifiants TURN de
  **courte durée**. Aucune clé durable n'apparaît dans le code publié.
- Fournisseur de départ : **Cloudflare Realtime TURN** (offre gratuite jusqu'à un volume
  mensuel confortable, puis facturation au volume ; à revérifier à l'ouverture du compte).
  *(Décision de l'auteur.)* La liste des serveurs étant un simple réglage, on peut passer
  plus tard à un serveur open source coturn loué par nos soins sans toucher à l'application.
- Le réglage manuel « relais vidéo » de l'écran d'appel (TURN saisi à la main) est
  conservé comme secours.

### 6.7 Fonction de traduction existante

Elle n'est pas modifiée dans ce chantier. La réserver aux membres relève du chantier 2.

### 6.8 E-mails

L'envoi d'e-mails intégré à Supabase est limité à quelques messages par heure : suffisant
pour développer, pas pour ouvrir au public. Avant l'ouverture, brancher un service
d'envoi (par exemple Resend, offre gratuite) avec une adresse d'expéditeur sur un nom
de domaine BeyaBear's.

### 6.9 Confidentialité

- Données gardées : e-mail et prénom du parent, prénom de l'enfant, prénoms des proches. Rien d'autre.
- Hébergement à Paris (`eu-west-3`).
- Une courte page « Confidentialité » liée depuis l'inscription dit ce qui est gardé,
  où, et comment tout supprimer. Sa rédaction doit être relue par le fondateur ; une
  validation juridique avant l'ouverture au public reste à sa charge.

## 7. Ce que le fondateur doit fournir

1. Son accord pour appliquer les migrations sur le projet Supabase `beyabears`, qui est
   celui du site en ligne (il ne contient aujourd'hui que le quota de traduction).
2. Un compte Cloudflare (gratuit) et la clé TURN, enregistrée dans les secrets du serveur.
3. Avant l'ouverture au public : un nom de domaine et un compte d'envoi d'e-mails.

Le développement et les essais peuvent commencer sans les points 2 et 3, avec les
serveurs de secours actuels et l'e-mail intégré.

## 8. Mise en service

- Tout le travail se fait sur une branche. Rien n'est fusionné dans `main` (le site en
  ligne) tant que le relais vidéo Cloudflare et l'envoi d'e-mails ne sont pas en place :
  l'appel par lien actuel continue donc de fonctionner pour les visiteurs jusque-là.
- Pendant le développement seulement, les serveurs de secours actuels et l'e-mail
  intégré suffisent ; le critère « aucune requête vers PeerJS » vaut pour la version fusionnée.
- Essais : sur une base Supabase locale si l'environnement le permet ; sinon sur le
  projet `beyabears` avec des comptes d'essai effacés après chaque passage. L'offre
  gratuite de l'organisation est déjà à sa limite de deux projets.
- Les migrations, les fonctions Edge et leurs secrets sont posés par le constructeur
  avec l'accès Supabase de la session. Les réglages qui ne se font que dans le tableau
  de bord (modèle d'e-mail à code, puis service d'envoi d'e-mails) font l'objet
  d'un guide pas à pas illustré pour le fondateur, s'ils ne sont pas accessibles autrement.

## 9. Laissé au constructeur

- Le découpage du code : idéalement un nouveau fichier qui fournit comptes, proches,
  sonnerie et mise en relation, pour qu'`app.js` change le moins possible.
- Le nom exact des tables, des colonnes, des canaux et des fonctions.
- La manière de charger la bibliothèque Supabase (copiée dans le dossier, comme les autres).
- Le détail des règles de protection ligne par ligne et d'autorisation des canaux, tant
  que les garanties de la section 3 tiennent.
- Le texte exact des écrans, dans le ton existant.
- La stratégie d'essais. Minimum attendu : un essai automatisé de bout en bout dans un
  navigateur (Playwright est disponible) couvrant inscription, ajout d'un proche,
  sonnerie dans les deux sens, appel établi, retrait d'un proche ; et des essais montrant
  qu'une session étrangère ne peut ni lire une famille ni faire sonner une peluche.

## 10. Critères de réussite

- Sur le site publié, un parent s'inscrit, ajoute un proche, lui envoie son lien ; le
  proche ouvre le lien sur un autre réseau (4G) et l'appel vidéo s'établit dans les deux sens.
- Le parent se connecte sur un second appareil et retrouve ses proches.
- Un proche retiré ne peut plus appeler ; un lien renouvelé rend l'ancien inutilisable.
- Les essais automatisés connectent le parent d'essai par mot de passe, faute de pouvoir
  lire un e-mail ; le parcours par code est vérifié à la main une fois le modèle d'e-mail réglé.
- Depuis une peluche, il est impossible d'ajouter ou de retirer un proche, même en
  appelant directement le serveur.
- Un visiteur sans compte peut toujours parcourir toute la démonstration.
- Aucune requête de l'application ne part vers les serveurs publics de PeerJS.

## 11. Écarts constatés à la réalisation (29 novembre 2026)

- **Page de présentation.** Elle n'est plus affichée : l'adresse du site ouvre directement l'application
  (`index.html`), et `accueil.js` ne s'exécute plus. La connexion du parent se fait donc dans l'application :
  écran **Appels** et bloc **Mon compte** des réglages parent. La section 6.1 parlait de l'inscription de la
  page d'accueil ; il n'y en a pas.
- **Beya Store.** Il garde son compte local instantané (adresse non vérifiée) pour que les visiteurs puissent
  le découvrir sans vérifier un e-mail ; un parent connecté y est reconnu sans formulaire. La section 6.1
  prévoyait d'y mettre la connexion par code. À trancher par le fondateur.
- **Lien d'un proche.** Il n'est affiché qu'à sa création : le serveur n'en garde que l'empreinte. Pour le
  revoir, le parent crée un nouveau lien, ce qui coupe l'ancien.
- **Confirmations.** « Nouveau lien » et « Cet appareil est la peluche » demandent une confirmation.
- **Peluche désignée par erreur.** Les réglages parent offrent « Ne plus utiliser cet appareil comme peluche ».
- **Relais vidéo.** La fonction est en place ; tant que la clé Cloudflare n'est pas fournie, seuls les serveurs
  de secours publics (STUN) sont utilisés, ce qui ne suffit pas entre deux réseaux fermés.
