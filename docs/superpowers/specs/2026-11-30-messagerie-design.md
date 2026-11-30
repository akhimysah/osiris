# Messages : la messagerie BeyaBear's

Chantier « Messages écrits » de la feuille de route. Date : 30 novembre 2026. Statut : en attente d'approbation.
Le fondateur a fixé le cap dans la conversation : « pour chaque application, je fais une vraie application. Non
pas Facebook ou bien Snap ou Instagram, je veux ma propre application », puis « Oui, vas-y » à la proposition
d'une messagerie maison. Les choix marqués *(choix de l'auteur)* sont ceux de l'auteur, à corriger par lui.

## 1. Intention

BeyaBear's ne renvoie plus vers les réseaux des autres. Le Fil remplace Instagram et Facebook ; il manque
l'équivalent maison de WhatsApp. « Messages » est une vraie application du cercle : une conversation par
personne, où l'on s'écrit, et où l'on retrouve aussi les messages vidéo et vocaux déjà existants. L'enfant ne lit
pas et la peluche n'a pas de clavier : quand on écrit à l'enfant, la peluche lit le message à voix haute et
l'enfant répond d'un geste ou à la voix. Quand elle marche, la tuile WhatsApp est retirée (décision du fondateur,
à lui redemander ; hors de ce chantier).

## 2. État actuel (30 novembre 2026)

- Rôles : `parent` en base (affiché « organisateur »), `proche` (affiché « membre », lien secret `?proche=…`),
  `peluche` (identifiant + secret). Aide commune : `beya.qui(p_jeton, p_peluche, p_secret, p_parent)` renvoie
  `beya.acces (role, famille, proche)`.
- Messages vidéo et vocaux : table `public.messages`, toujours entre un proche et l'enfant (`vers_enfant`,
  `vers_proche`), fichiers gardés 30 jours, envoi réservé au Club, l'organisateur ne peut pas en envoyer.
  Client `beyabears/messages.js` (`MSG`), affiché dans l'écran Appels.
- Le Fil a des commentaires écrits (300 caractères, limites par jour, signalement). Aucun filtre de mots.
- Appels entre membres : réglage `familles.appels_membres`, lu par `proche_etat` (`membres`), changé par
  `cercle_reglages`.
- Temps réel : canaux publics au nom secret (canal de la famille pour la peluche, `beya.canal_proche` pour un
  membre) ; un événement n'est qu'un signal, le client relit le serveur. L'organisateur n'a ni canal ni
  notification.
- Notifications : `beya.notifier(p_proche, p_famille, p_charge)` → fonction `notifier` (types `appel`, `manque`,
  `message`, `fil`) ; abonnements `abonnements_push` pour un proche ou une peluche, refusés à l'organisateur.
- Lecture à voix haute : `speak(text, label)` dans `app.js` (voix enregistrées ou `speechSynthesis`, langue
  `fr-FR` écrite en dur).
- `traduire.js` réécrit tous les textes affichés en anglais et en espagnol, y compris ce que les gens écrivent.

## 3. Buts, hors-champ, échecs à éviter

**Buts**

1. Chaque personne du cercle ouvre « Messages » et voit ses conversations : une par personne à qui elle peut
   écrire, avec le dernier message et les non-lus.
2. On écrit dans une conversation ; l'autre le reçoit tout de suite si son application est ouverte, et par une
   notification sinon.
3. Conversations possibles, toujours à deux : membre ↔ enfant, organisateur ↔ enfant, organisateur ↔ membre,
   membre ↔ membre (seulement si l'organisateur l'autorise).
4. Sur la peluche, un message écrit s'annonce dans l'œil ; l'enfant le touche et la peluche le lit à voix haute.
   L'enfant répond par un mot tout prêt (gros boutons) ou par un message vocal ou vidéo (déjà existant).
5. Dans une conversation entre un membre et l'enfant, les messages vidéo et vocaux apparaissent à leur place
   dans le fil, et se lisent d'un geste.
6. L'organisateur voit toutes les conversations de l'enfant et peut y supprimer n'importe quel message.
7. L'organisateur reçoit lui aussi ses messages en direct, puis par notification (dernière étape du chantier).

**Hors-champ**

- Groupes, photos et fichiers dans une conversation (le Fil sert à cela), réactions, modification d'un message,
  « en train d'écrire », recherche, transfert.
- Dictée vocale transformée en texte pour l'enfant. Filtre automatique de mots.
- Chiffrement de bout en bout. Retrait de la tuile WhatsApp.
- Refonte de l'écran Appels : il garde son bloc de messages vidéo et vocaux tel quel.

**Échecs à éviter, même si « ça marche »**

- Un message écrit est lu par quelqu'un d'autre que ses deux personnes (hors organisateur pour l'enfant).
- L'enfant reçoit un message d'un membre retiré, ou un membre écrit à un autre alors que l'organisateur l'a coupé.
- Le traducteur de l'application réécrit ce que quelqu'un a écrit.
- Un prix ou une invitation à payer s'affiche sur la peluche.
- Les appels, les messages vidéo et vocaux ou le Fil, qui sont en ligne, se dégradent.

## 4. Contraintes

- Site statique sans étape de construction ; JavaScript simple ; identifiants et commentaires en français.
- Tout le serveur sur le projet Supabase existant ; tables fermées (RLS, aucun droit direct), écritures par
  fonctions `security definer` qui vérifient l'accès avec `beya.qui`.
- Français d'abord ; tout texte de l'application est traduit en anglais et en espagnol.
- Une notification ne porte qu'un prénom, jamais le texte du message.
- Une autre discussion travaille sur le même dépôt : relire `origin/main` avant de commencer et avant de publier.
- Publication sur `main` seulement avec l'accord explicite du fondateur.

## 5. Approches

- **A. Une table à part pour l'écrit, `public.ecrits`, et un écran qui réunit les deux sortes.** Retenue.
  Les messages vidéo et vocaux en ligne ne sont pas touchés ; l'écran de conversation fusionne les deux listes.
- **B. Ajouter la sorte « texte » à `public.messages`.** Écartée : cette table est bâtie autour d'un fichier
  (chemin, poids, type obligatoires) et d'un proche obligatoire ; l'ouvrir à l'organisateur et aux membres entre
  eux obligerait à réécrire des fonctions durcies et en service.
- **C. Réutiliser les commentaires du Fil.** Écartée : ils sont visibles de tout le cercle.

Le fondateur a confié le « comment » à l'auteur ; A est le choix de l'auteur.

## 6. Ce qui est décidé

**Qui écrit à qui.** Les deux bouts d'une conversation sont chacun : l'organisateur, la peluche (l'enfant, au
niveau de la famille, comme pour les messages vidéo), ou un membre. Jamais deux fois le même bout. Membre ↔
membre exige `familles.appels_membres` : le même interrupteur vaut pour s'appeler et s'écrire, et son libellé
devient « Les membres peuvent s'appeler et s'écrire entre eux » *(choix de l'auteur)*.

**Gratuit.** Écrire est gratuit pour tout le cercle, comme les appels et les commentaires du Fil ; les messages
vidéo et vocaux restent au Club *(choix de l'auteur ; décision commerciale à confirmer par le fondateur)*.

**Durée.** Un message écrit est gardé un an, puis effacé par le ménage de nuit ; les vidéos et les voix restent à
30 jours *(choix de l'auteur)*. Retirer un membre efface ses écrits dans les deux sens ; supprimer le compte
efface tout.

**Limites.** 500 caractères par message ; 200 messages écrits par personne et par 24 heures ; pas de lien
cliquable (le texte reste du texte).

**Supprimer.** Chacun peut supprimer un message qu'il a envoyé : il disparaît pour les deux. L'organisateur peut
supprimer tout message d'une conversation de l'enfant. Dans une conversation avec l'enfant, un message supprimé
par son expéditeur n'est pas effacé tout de suite : il reste visible de l'organisateur seul, marqué « supprimé
par (prénom) », pendant 30 jours, pour qu'on ne puisse pas écrire à l'enfant puis effacer avant que
l'organisateur regarde *(choix de l'auteur)*. Entre adultes, la suppression efface vraiment. Pas de signalement
dans cette première version : pour l'enfant, l'organisateur voit tout ; entre adultes, l'organisateur coupe
l'interrupteur ou retire le membre.

**Interrupteur coupé.** Quand l'organisateur coupe « s'appeler et s'écrire entre eux », les conversations entre
membres ne sont plus listées ni lisibles, et l'on ne peut plus y écrire ; rien n'est effacé, elles reviennent
s'il le rallume *(choix de l'auteur)*.

**Données (`public.ecrits`).** `id`, `famille_id`, `de` et `vers` (chacun `parent`, `proche` ou `peluche`),
`de_proche` et `vers_proche` (renseignés exactement quand le bout est un proche, effacés en cascade avec lui),
`texte` (1 à 500 caractères), `cree_le`, `lu_le`, `supprime_le` (voir « Supprimer »). RLS activée, aucun droit
direct.

**Fonctions** (toutes vérifient l'accès avec `beya.qui` ; noms indicatifs) :

- `ecrit_envoyer(p_vers, p_vers_proche, p_texte, p_jeton, p_peluche, p_secret)` : applique les règles ci-dessus,
  enregistre, envoie le signal temps réel `ecrit` au destinataire et demande la notification.
- `ecrits_conversations(…)` : pour l'appelant, la liste des personnes à qui il peut écrire, chacune avec son
  dernier message et son nombre de non-lus. Pour l'organisateur, en plus, les conversations de l'enfant.
- `ecrits_lire(p_avec, p_avec_proche, p_avant, …)` : une page de 50 messages d'une conversation, du plus récent
  au plus ancien ; marque lus ceux adressés à l'appelant, sauf pour la peluche, qui les marque un par un à
  l'écoute. L'organisateur qui regarde une conversation de l'enfant avec un membre ne marque rien.
- `ecrit_supprimer(p_id, …)`.

**Temps réel.** Signal `ecrit` sur le canal du destinataire (canal de la famille pour la peluche, canal du proche
pour un membre). L'organisateur reçoit un canal à lui, dont le nom n'est donné qu'à sa session. Comme un signal
peut se perdre, une conversation ouverte se relit aussi toutes les 15 secondes et au retour sur la page.

**Notifications.** La notification déjà en service « Nouveau message de Mamie » (prénom seul), pour les membres
et la peluche ; une rafale au même destinataire, dans les deux minutes, n'en donne qu'une (décidé à la
construction : aucun nouveau type, donc la fonction d'envoi en ligne n'est pas touchée). Dernière étape :
l'organisateur peut s'abonner lui aussi (`abonnements_push` et `push_abonner` s'ouvrent à lui), pour les écrits
seulement.

**Écrans.**

- Tuile « Messages », installée d'office, identifiant d'application distinct de `chat` (pris par l'Assistant).
  En attendant une mascotte fournie par le fondateur, elle porte la mascotte actuelle de WhatsApp (le compagnon
  au téléphone, sans logo) *(choix de l'auteur)*.
- Écran 1, la liste : prénom, début du dernier message, pastille de non-lus, heure.
- Écran 2, la conversation : bulles (les miennes à droite), messages vidéo et vocaux à leur place (conversations
  avec l'enfant), champ de saisie et bouton d'envoi, suppression de ses propres bulles.
- Sur la peluche : pas de clavier. Chaque bulle reçue a un gros bouton « Écouter » ; sous le fil, six mots tout
  prêts à toucher (par exemple « Je t'aime », « Bisou », « Oui », « Non », « Merci », « Bonne nuit ») et le bouton
  de message vocal ou vidéo existant. Un nouveau message s'annonce dans l'œil (« Nouveau message de Mamie ») ;
  la lecture à voix haute se fait au toucher, avec « Mamie te dit : … », dans la langue de l'application.
  Comme pour les messages vidéo et le Fil, les boutons vivent dans le panneau, qui n'existe pas en affichage
  `?oeil` (l'œil seul) : là, toucher l'annonce dans l'œil lit à voix haute les messages non lus, du plus ancien
  au plus récent. Pour l'enfant, un message est « lu » quand il a été écouté, pas quand le fil s'ouvre
  *(choix de l'auteur)*.
- Écran Appels : inchangé, plus un bouton « Messages » qui ouvre l'application (un bouton par personne
  chargeait trop les listes : choix fait à la construction).
- Organisateur : une rubrique « Conversations de (prénom de l'enfant) », en lecture, avec suppression.

**Texte des gens et traduction.** Ce que quelqu'un a écrit (message, et au passage commentaires et légendes du
Fil, prénoms) porte un repère que `traduire.js` respecte : il n'y touche pas.

**À côté.** Page Confidentialité (FR, EN, ES) : les messages écrits, leur durée d'un an, qui les voit. Fiche du
Store. Traductions de tous les nouveaux textes. Suffixe `?v=` changé à la publication.

## 7. Ce qui reste au constructeur

- Les noms exacts (identifiant de l'application, fonctions, fichier client), le découpage en migrations, le
  détail des index et des contraintes, le nom et la rotation du canal de l'organisateur.
- La mise en page précise des écrans, dans le style existant ; les six mots tout prêts et leurs traductions.
- La manière de fusionner dans le fil les messages vidéo et vocaux (ils viennent de `messages_liste`).
- La voix de lecture selon la langue de l'application (aujourd'hui `fr-FR` en dur dans `sayWithDevice`).
- L'ordre des étapes, avec une contrainte : chaque étape laisse le site en ligne en état de marche, et
  l'ouverture des notifications à l'organisateur vient en dernier.

## 8. Essais

- Les essais parlent au vrai projet Supabase. Le fichier `essais/.env` et ses comptes d'essai sont à recréer
  avant tout (voir `essais/LISEZMOI`), et Playwright à installer.
- Nouveaux essais sur le modèle des essais 9 et 10 (messages) et 18 et 19 (Fil) : serveur (chaque règle de
  « qui écrit à qui », limites, suppression, effacement en cascade, non-lus, l'organisateur voit les
  conversations de l'enfant et pas celles entre adultes) et écran (liste, conversation, peluche : écouter et
  mots tout prêts, traduction qui ne touche pas au texte écrit, `?lang=en`).
- La série complète existante doit rester verte avant toute demande de mise en ligne.
