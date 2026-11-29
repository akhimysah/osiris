# Messages vidéo et vocaux, puis Club BeyaBear's

Chantier 2 de la feuille de route. Date : 29 novembre 2026. Statut : en attente d'approbation.
S'appuie sur le chantier 1 (`2026-11-29-comptes-proches-appels-design.md`), construit sur la branche
`claude/gracious-davinci-0hzyp8` et pas encore en ligne.

## 1. Intention

Donner aux familles une raison de s'abonner, puis le moyen de le faire.

- **Les messages** : quand l'enfant ou le proche n'est pas disponible, on se laisse un message vidéo ou vocal.
  C'est ce qui garde le lien au quotidien, et c'est la pièce maîtresse de l'abonnement.
- **Le Club BeyaBear's** : un abonnement payé par la famille, par carte, sur le site. Il remplace l'écran
  « Forfait » (aperçu eSIM), qui ne vendait rien.

Le fondateur a choisi d'ouvrir le Club avec les messages (plutôt qu'avec la seule traduction, offre jugée trop
mince), et a validé le prix : **4,99 € par mois ou 49 € par an, avec 30 jours d'essai gratuit**.

Ce sont deux sous-projets, réalisés dans cet ordre, chacun livrable et testable seul :
**A. Messages**, puis **B. Club et paiement**.

## 2. État actuel

- Chantier 1 : comptes parents (Supabase Auth), tables `familles`, `peluches`, `proches`, `appels` ; les proches
  et les peluches n'ont pas de session et présentent un secret à des fonctions `security definer` ; sonneries et
  mise en relation par Supabase Realtime ; `compte.js`, `ligne.js`, écran Appels par rôle dans `app.js`.
- La traduction en direct (`serveur/traduction-jeton`, `traduction-appel.js`) est ouverte à tous, limitée par
  appareil et par adresse (12 par appareil et par jour). **Elle est utilisée par le site en ligne.**
- L'écran « Forfait » (`openEsim` dans `app.js`, surchargé dans `clavier.js`) présente trois offres eSIM
  d'exemple, sans prix ni paiement.
- Aucun stockage de fichiers n'existe sur le projet Supabase (aucun bucket). L'extension `pg_cron` est
  disponible mais pas activée ; le coffre (`supabase_vault`) est installé.
- Les essais automatiques parlent au vrai projet. Depuis la session de travail, seul le projet Supabase est
  joignable : `api.stripe.com` ne l'est pas.

## 3. Buts, hors-champ, échecs à éviter

**Buts**

1. Un proche laisse à l'enfant un message vidéo ou vocal depuis son lien ; l'enfant en laisse un à un proche
   depuis la peluche.
2. L'enfant voit qu'un message l'attend et le regarde dans l'œil.
3. Le parent voit tous les messages de sa famille et peut les supprimer.
4. Les messages s'effacent seuls au bout de 30 jours.
5. Un parent s'abonne au Club en quelques gestes, par carte, et résilie aussi simplement.
6. Le serveur, pas l'application, décide de qui est membre et de ce qui est réservé aux membres.
7. Une famille qui cesse de payer ne perd rien de ce qu'elle a déjà : ses messages restent lisibles, ses appels
   continuent, ses peluches restent reliées.

**Hors-champ**

- Messages écrits, messages de groupe, réactions, transfert.
- Notification du proche quand un message l'attend (pas d'application installée ; chantier 4).
- Appels à plusieurs. Forfait eSIM. Paiement dans les magasins d'applications.
- Codes promotionnels, offre « mois offerts avec la peluche », parrainage.
- Factures, TVA et comptabilité : gérées par Stripe et par le fondateur.

**Échecs à éviter, même si « ça marche »**

- Un message est lisible par quelqu'un d'extérieur à la famille, ou par un proche à qui il n'était pas destiné.
- Un enfant reçoit un message d'un proche que le parent a retiré.
- Quelqu'un devient membre sans avoir payé, ou paie sans devenir membre.
- Une famille est débitée après avoir résilié, ou ne trouve pas comment résilier.
- La vente promet une fonction qui n'existe pas.
- Le site en ligne actuel, qui utilise la traduction, se dégrade avant la mise en ligne de la nouvelle version.

## 4. Contraintes

- Site statique, sans étape de construction ; tout le serveur est sur le projet Supabase existant (Paris).
- Offre gratuite de Supabase : environ 1 Go de stockage. Les limites ci-dessous en découlent.
- Français d'abord ; tout texte affiché est traduit en anglais et en espagnol.
- Aucune clé secrète dans le code publié. Les clés Stripe vont dans les secrets du serveur, posées par le fondateur.
- Données d'enfants : le contenu des messages est gardé sur le serveur, ce qui est nouveau. La page
  Confidentialité doit le dire, et le parent doit pouvoir tout effacer.
- Vendre un abonnement en ligne à des particuliers en France suppose une structure légale, des conditions de
  vente et le respect du droit de rétractation : à la charge du fondateur, avec un projet de texte fourni.

## 5. Approches étudiées

**A. Tout sur Supabase, paiement par Stripe Checkout (retenue).** Fichiers dans Supabase Storage (bucket privé),
fiches de messages dans Postgres, statut de membre dans la table `familles`, mis à jour par un webhook Stripe
reçu par une fonction Edge. Le parent paie sur la page hébergée par Stripe et gère son abonnement sur le portail
client de Stripe. Prolonge le chantier 1, aucun nouveau serveur, aucune donnée de carte chez nous.

**B. Formulaire de carte intégré à l'application (Stripe Elements).** Plus joli, mais plus de code sensible,
plus de cas d'erreur, et la résiliation à construire soi-même. Écartée : aucun gain pour la famille.

**C. Lien de paiement Stripe sans webhook, statut de membre saisi à la main.** Rapide à ouvrir, mais le
fondateur devrait activer et couper chaque abonné lui-même. Écartée : contraire aux buts 5 et 6.

**D. Abonnements des magasins d'applications.** Exige les applications natives (chantier 4) et coûte 15 à 30 %
de commission. Écartée pour ce chantier.

Le fondateur laisse les choix techniques à l'auteur : l'approche A est **une décision de l'auteur**.

## 6. Conception — A. Messages

### 6.1 Ce que voit chacun

- **Le proche**, sur sa page : un bouton « Laisser un message à {enfant} » (vidéo ou voix), et la liste des
  messages que l'enfant lui a laissés, avec une pastille sur ceux qu'il n'a pas encore regardés.
- **La peluche**, sur l'écran Appels : à côté de chaque proche, « Laisser un message » ; et une liste « Messages »
  des messages reçus. Un message non regardé s'annonce dans l'œil (« Nouveau message de Mamie ») et sur l'icône
  Appels du menu. Il se regarde dans l'œil, en grand.
- **Le parent**, sur son téléphone : la liste de tous les messages de la famille, dans les deux sens, avec pour
  chacun Regarder et Supprimer. Il ne peut pas en envoyer depuis ce téléphone : pour cela il utilise son propre
  lien de proche, comme pour les appels. *(Décision de l'auteur, par cohérence avec le chantier 1.)*

Enregistrement : compte à rebours, arrêt automatique à 60 secondes, puis Réécouter / Recommencer / Envoyer.
Rien n'est envoyé avant le geste « Envoyer ».

### 6.2 Règles

- Durée maximale **60 secondes** ; poids maximal **8 Mo** par message. Vidéo enregistrée en basse définition
  (de l'ordre de 480 lignes, autour de 600 kbit/s, soit environ 5 Mo la minute). *(Décisions de l'auteur.)*
- Au plus **30 messages gardés par famille** ; au-delà, le plus ancien déjà regardé est effacé, sinon l'envoi est
  refusé avec un message clair. Au plus **20 envois par jour** par expéditeur. *(Décisions de l'auteur.)*
- **Plafond global** : le stockage gratuit (environ 1 Go) ne tient que quelques familles actives. Tant que le
  projet est sur l'offre gratuite, l'envoi est refusé à tous au-delà de 800 Mo occupés, avec le message « La
  boîte à messages est pleine pour le moment. Réessayez plus tard. », et le fondateur en est averti par les
  journaux. Ce plafond est un réglage du serveur. **Avant d'ouvrir la vente, le projet doit passer sur l'offre
  payante de Supabase** (de l'ordre de 25 $ par mois, 100 Go), sans quoi des membres payants se verraient
  refuser l'envoi : c'est une dépense à la charge du fondateur (section 8).
- **Effacement automatique après 30 jours**, fichier compris.
- Un message de proche est destiné à l'enfant (toutes les peluches de la famille) ; un message de peluche est
  destiné à un proche précis. Un proche ne voit que les messages qui lui sont destinés et ceux qu'il a envoyés.
- Retirer un proche efface ses messages dans les deux sens. Supprimer le compte efface tout.
- Le parent peut supprimer n'importe quel message ; l'expéditeur peut supprimer le sien.

### 6.3 Technique

- Un bucket de stockage **privé**. Personne n'y accède directement : une fonction Edge vérifie l'accès de
  l'appelant (jeton du proche, secret de la peluche, session du parent) puis délivre une **adresse d'envoi ou de
  lecture signée, de courte durée**.
- Une table `messages` (famille, sens, proche concerné, sorte vidéo/voix, durée, chemin du fichier, date,
  date de lecture). Mêmes principes que le chantier 1 : protection ligne par ligne, écritures par fonctions
  `security definer` qui vérifient chacune l'appelant.
- L'arrivée d'un message prévient le destinataire sur son canal en direct ; comme pour les sonneries, ce message
  en direct n'est qu'un signal et l'application relit la liste sur le serveur.
- Format : `video/mp4` quand le navigateur sait l'enregistrer, sinon `video/webm` ; voix en `audio/mp4` ou
  `audio/webm`. Tous les couples navigateur expéditeur / navigateur destinataire ne lisent pas tous les formats :
  si la lecture échoue, l'application le dit clairement plutôt que d'afficher un écran noir. Convertir les
  fichiers sur le serveur est hors-champ.
- Nettoyage quotidien par `pg_cron` (à activer) : il efface les fiches de plus de 30 jours ; les fichiers
  orphelins sont supprimés par la fonction Edge de messages lors de ses passages. Le détail est laissé au constructeur.

## 7. Conception — B. Club et paiement

### 7.1 Gratuit et membre

| | Sans abonnement | Membre du Club |
|---|---|---|
| Appels vidéo à deux, carnet de proches | oui | oui |
| Regarder les messages déjà reçus | oui | oui |
| **Laisser** un message (proche ou peluche) | non | **oui** |
| Traduction en direct | 1 appel traduit par jour et par appareil, 15 minutes au plus | **30 appels traduits par jour pour la famille**, 60 minutes au plus chacun |
| Peluches reliées | 1 | **jusqu'à 5** |

- C'est **la famille** qui est membre. Les proches ne paient jamais : quand la famille est membre, ses proches
  peuvent laisser des messages et profitent de la traduction large pendant leurs appels avec elle.
- Les chiffres de traduction et la limite d'une peluche sont **des décisions de l'auteur**.
- Une « séance » de traduction est **un appel traduit par un appareil**, identifié par l'appel : les
  renouvellements de jeton pendant le même appel (toutes les 15 minutes, après une coupure ou un changement de
  langue) ne sont pas recomptés, dans la limite de durée du tableau.
- Fin d'abonnement : plus d'envoi de messages, traduction ramenée à l'essai quotidien, impossible de relier une
  peluche de plus. **Rien n'est retiré** : les messages restent lisibles jusqu'à leurs 30 jours, les peluches déjà
  reliées continuent de fonctionner.
- Un proche ou une peluche d'une famille non membre qui touche « Laisser un message » lit : « Les messages font
  partie du Club BeyaBear's. Un parent peut l'activer depuis son téléphone. » Aucun prix n'est montré à l'enfant.

### 7.2 S'abonner, résilier

- L'écran « Forfait » devient **« Club »** : ce que le Club apporte (uniquement ce qui existe), l'état de
  l'abonnement, et deux boutons, « 4,99 € par mois » et « 49 € par an », chacun précisant « 30 jours d'essai
  gratuit, puis … ; résiliable à tout moment ». Les trois offres eSIM d'exemple disparaissent.
- S'abonner demande d'être un parent connecté, sur le téléphone du parent. Sur une peluche, l'écran Club explique
  seulement où s'abonner.
- Le bouton ouvre la **page de paiement hébergée par Stripe**. L'essai de 30 jours est celui de Stripe : la carte
  est demandée au départ et le premier débit a lieu au 31e jour, sauf résiliation. *(Décision de l'auteur : c'est
  le fonctionnement standard, et il évite les essais sans suite.)* Un seul essai par famille.
- Au retour, l'application affiche « Bienvenue au Club » dès que le serveur a reçu la confirmation de Stripe.
- « Gérer mon abonnement » ouvre le **portail client de Stripe** : changer de carte, passer de mensuel à annuel,
  résilier. La résiliation prend effet à la fin de la période déjà payée.
- Supprimer son compte résilie l'abonnement au passage.

### 7.3 Technique

- Sur `familles` : l'identifiant client Stripe, l'état de l'abonnement et sa date de fin de droit. Une fonction
  interne `est_membre(famille)` est la seule source de vérité, utilisée par les fonctions de messages, de
  peluches et par la traduction.
- **Est membre** une famille dont l'abonnement Stripe est à l'essai (`trialing`), actif (`active`) ou en retard
  de paiement pendant que Stripe relance la carte (`past_due`) : on ne coupe pas une famille pour une carte
  expirée tant que Stripe n'a pas renoncé. **N'est pas membre** dans tous les autres états (`canceled`, `unpaid`,
  `incomplete`, `incomplete_expired`, `paused`). Une résiliation programmée laisse la famille membre jusqu'à la
  fin de la période payée. *(Décision de l'auteur.)*
- **Un seul essai par famille, même après suppression du compte** : à la suppression, on garde seulement une
  empreinte irréversible de l'adresse e-mail avec la mention « essai déjà utilisé » ; une réinscription avec la
  même adresse s'abonne sans essai. La page Confidentialité le dit. *(Décision de l'auteur.)*
- **Supprimer le compte** résilie l'abonnement immédiatement chez Stripe, sans remboursement automatique de la
  période en cours ; le fondateur peut rembourser à la main depuis Stripe. La suppression passe donc par une
  fonction Edge. Cette règle figure dans le projet de conditions du Club, à valider par le fondateur.
- Trois fonctions Edge : ouvrir un paiement (parent connecté, choix mensuel ou annuel), ouvrir le portail
  (parent connecté), et recevoir le **webhook Stripe**, dont la signature est vérifiée et qui met à jour la
  famille. Les événements sont traités de façon idempotente et dans le désordre possible.
- Secrets du serveur, posés par le fondateur : clé secrète Stripe, secret du webhook, identifiants des deux
  tarifs. Tant qu'ils manquent, l'écran Club affiche « Le Club ouvre bientôt » et rien n'est vendable.
- **Traduction** : `traduction-jeton` apprend à reconnaître la famille de l'appelant et à appliquer les limites
  du tableau. Pour ne pas dégrader le site en ligne, les appels de l'ancienne version (sans identification)
  gardent leurs limites actuelles jusqu'à la mise en ligne ; la nouvelle version s'annonce par un champ de version.
- **Essais** : `api.stripe.com` n'est pas joignable depuis la session et aucune clé n'existe encore. Les essais
  automatiques vérifient donc le webhook avec des événements signés par un secret d'essai, et tout ce qui dépend
  du statut de membre. Le parcours réel (page Stripe, portail) sera vérifié à la main, en mode test de Stripe,
  quand le fondateur aura créé son compte. Le secret d'essai est retiré avant l'ouverture.

## 8. Ce que le fondateur doit fournir

1. Son accord pour activer le stockage et `pg_cron` sur le projet Supabase, et pour modifier la fonction de
   traduction utilisée par le site en ligne.
2. Un **compte Stripe** (donc une structure légale), en mode test d'abord. Un guide pas à pas lui dira quoi créer
   (les deux tarifs, le portail, le webhook) et où coller quatre valeurs dans les secrets Supabase.
3. La relecture, par lui ou un juriste, des **conditions du Club** (prix, essai, résiliation, rétractation) et de
   la page Confidentialité mise à jour. Des projets de texte sont fournis.

4. Avant d'ouvrir la vente : le passage du projet Supabase sur l'offre payante (de l'ordre de 25 $ par mois),
   pour le stockage des messages.

Le développement de la partie A et de la mécanique de la partie B ne dépend pas des points 2, 3 et 4.

## 9. Mise en service

- Tout reste sur la branche `claude/gracious-davinci-0hzyp8`, à la suite du chantier 1. Rien dans `main`.
- Ordre : A (messages, d'abord ouverts à tous sur la branche pour pouvoir les essayer), puis B, qui pose les
  verrous de membre. La modification de la fonction de traduction, utilisée par le site en ligne, vient en
  dernier.
- L'approbation de ce document vaut accord du fondateur pour le point 1 de la section 8. Aucune migration n'est
  appliquée avant.
- La vente ne s'ouvre que lorsque : le chantier 1 est en ligne, les secrets Stripe réels sont posés, un paiement
  de bout en bout a été vérifié en mode test, et les textes légaux sont relus.

## 10. Laissé au constructeur

- Noms des tables, colonnes, fonctions, bucket et canaux ; découpage en fichiers (idéalement `messages.js` et
  `club.js`, pour toucher `app.js` le moins possible).
- Réglages précis de l'enregistrement (débit, définition) tant que 60 secondes tiennent sous 15 Mo.
- Détail du nettoyage des fichiers et des règles de stockage.
- Textes exacts des écrans, dans le ton existant, et leurs traductions.
- Stratégie d'essais, au minimum : envoi et lecture dans les deux sens avec la caméra factice ; isolement (un
  étranger, un proche non destinataire, un proche retiré ne lisent rien) ; limites (durée, poids, nombre) ;
  effacement à 30 jours ; chaque verrou de membre côté serveur ; webhook (signature fausse refusée, abonnement
  créé, renouvelé, résilié, impayé, événements dans le désordre et en double).

## 11. Critères de réussite

- Sur la branche, deux pages (peluche et proche) s'échangent un message vidéo et un message vocal ; le parent
  les voit et en supprime un ; un proche retiré n'en voit plus aucun.
- Une famille non membre ne peut pas envoyer de message, même en appelant directement le serveur ; une famille
  membre le peut ; le changement suit le webhook sans recharger la page.
- Un événement Stripe à la signature fausse ne change rien.
- Le site en ligne actuel traduit comme avant.
- En mode test de Stripe, avec le fondateur : un abonnement mensuel avec essai, puis une résiliation, se
  reflètent dans l'application.

## 12. Écarts et précisions à la réalisation (29 novembre 2026)

- **Notifications de Stripe.** Avec la clé Stripe réelle, chaque notification déclenche une relecture de
  l'abonnement chez Stripe : l'état écrit est toujours l'état courant, quel que soit l'ordre d'arrivée. Sans clé
  (essais automatiques), l'état vient de la notification elle-même, datée. Le client Stripe est créé et rattaché
  à la famille avant le paiement, et la famille est inscrite dans l'abonnement.
- **Garde-fou de durée.** Une famille cesse d'être membre trente jours après la fin de sa période payée si plus
  aucune nouvelle de Stripe n'arrive, même en état « à l'essai », « actif » ou « en relance ».
- **Essai unique.** Refusé aussi à une famille qui a déjà eu un abonnement, quelle que soit son adresse.
- **Suppression de compte.** Elle passe uniquement par la fonction du Club ; l'ancienne fonction directe est fermée.
  Si Stripe ne répond pas, la suppression est refusée plutôt que de laisser un abonnement débité.
- **Traduction.** Le compteur repose sur l'accès vérifié (proche, peluche, parent) et non sur l'appareil. Sans
  accès reconnu, pas de traduction : un invité par lien ponctuel ne peut donc pas traduire. Les membres ont leur
  propre budget, distinct du plafond global de l'essai gratuit. La page Confidentialité dit que l'usage de la
  traduction est noté trente jours.
- **Messages.** Un envoi jamais terminé ne compte pas dans les limites (cinq en attente au plus, effacés après
  deux heures). Un ménage nocturne efface les fichiers des messages supprimés et les fichiers restés sans fiche.
  Un fichier supprimé peut rester lisible quelques instants par une adresse de lecture déjà ouverte (cinq minutes au plus).
- **Écran « Forfait ».** L'ancienne saisie d'e-mail et les trois offres eSIM d'exemple ont disparu avec lui.
- **Non vérifié.** Aucun paiement réel n'a été fait : voir `docs/guide-stripe.md`, étape 6.
