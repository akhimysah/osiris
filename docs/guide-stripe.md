# Ouvrir la vente du Club BeyaBear's : ce que vous devez faire dans Stripe

Tout le Club est construit et vérifié, mais aucune vraie vente n'est possible tant que votre compte Stripe
n'est pas relié. Comptez une heure, en suivant les étapes dans l'ordre. Rien ici ne demande de programmer.

Tant que ces étapes ne sont pas faites, l'écran Club affiche « Le Club ouvre bientôt » et rien n'est vendu.

**Faites d'abord tout en « mode test » de Stripe** (l'interrupteur en haut de leur tableau de bord). Vous
recommencerez les étapes 2 à 5 en mode réel le jour de l'ouverture.

## 1. Créer le compte Stripe

1. Allez sur https://dashboard.stripe.com/register et créez le compte.
2. Stripe vous demandera votre structure (société ou micro-entreprise) et un compte bancaire : c'est
   obligatoire pour encaisser. Vous pouvez faire tous les essais avant d'avoir terminé cette partie.

## 2. Créer le produit et ses deux tarifs

1. Dans Stripe : **Catalogue de produits**, puis **Ajouter un produit**.
2. Nom : `Club BeyaBear's`.
3. Premier tarif : **Récurrent**, 4,99 €, **mensuel**. Enregistrez.
4. Sur la page du produit, **Ajouter un autre tarif** : **Récurrent**, 49 €, **annuel**.
5. Ouvrez chaque tarif et copiez son identifiant, qui commence par `price_`. Notez lequel est le mensuel et
   lequel est l'annuel.

Ne réglez pas de période d'essai dans Stripe : l'application ajoute elle-même les 30 jours, une seule fois par
adresse e-mail.

## 3. Activer le portail client

C'est la page où vos membres changent de carte, passent à l'année ou résilient.

1. Dans Stripe : **Paramètres**, **Facturation**, **Portail client**.
2. Autorisez : mettre à jour le moyen de paiement, **annuler l'abonnement** (à la fin de la période), et
   changer d'offre entre vos deux tarifs.
3. Enregistrez.
4. Toujours dans **Paramètres**, **Facturation**, ouvrez **Abonnements et e-mails** et, à la rubrique des
   paiements échoués, choisissez **annuler l'abonnement** après les dernières relances. Sans ce réglage, une
   famille dont la carte ne passe plus resterait membre jusqu'à trente jours après la fin de sa période payée.

## 4. Brancher les notifications de Stripe (webhook)

C'est par là que Stripe prévient BeyaBear's qu'un paiement a réussi ou qu'un abonnement s'arrête.

1. Dans Stripe : **Développeurs**, **Webhooks**, **Ajouter un point de terminaison**.
2. Adresse : `https://bhvnhgyutxtbfydersda.supabase.co/functions/v1/club-webhook`
3. Événements à cocher, ces quatre-là :
   - `checkout.session.completed`
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
4. Créez-le, puis affichez sa **clé secrète de signature**, qui commence par `whsec_`.

## 5. Donner les quatre valeurs au serveur

Dans Supabase (https://supabase.com/dashboard, projet **beyabears**) : **Edge Functions**, puis **Secrets**.
Ajoutez quatre secrets :

| Nom | Valeur |
|---|---|
| `STRIPE_SECRET_KEY` | la clé secrète Stripe (**Développeurs**, **Clés API**), qui commence par `sk_test_` en mode test |
| `STRIPE_WEBHOOK_SECRET` | la clé `whsec_` de l'étape 4 |
| `STRIPE_PRIX_MOIS` | l'identifiant `price_` du tarif mensuel |
| `STRIPE_PRIX_AN` | l'identifiant `price_` du tarif annuel |

Ne collez jamais ces valeurs dans une conversation, un e-mail ou le code : elles ne vont que dans cette page.

## 6. Essayer, avec moi

Prévenez-moi quand les étapes 2 à 5 sont faites en mode test. Nous vérifierons ensemble, avec la carte d'essai
de Stripe `4242 4242 4242 4242` (date future quelconque, cryptogramme quelconque) :

1. s'abonner au mois, avec l'essai de 30 jours ;
2. voir « Bienvenue au Club » dans l'application ;
3. envoyer un message vidéo ;
4. ouvrir « Gérer mon abonnement » et résilier ;
5. supprimer un compte abonné et constater que l'abonnement est bien résilié chez Stripe.

Ces points n'ont pas pu être vérifiés sans votre compte : seuls les échanges entre le serveur et l'application
l'ont été, avec des notifications d'essai. En particulier, trois morceaux de code ne s'exécutent qu'avec une
vraie clé Stripe et n'ont donc jamais tourné : la création du client et de la page de paiement, la relecture de
l'abonnement chez Stripe à chaque notification, et la résiliation avant suppression d'un compte. Attendez-vous à
de petits ajustements lors de ce premier essai.

## 7. Avant d'ouvrir pour de vrai

- Refaites les étapes 2 à 5 en **mode réel** (les clés commencent alors par `sk_live_`).
- Le **secret d'essai** du webhook, qui sert à mes essais automatiques, est refusé automatiquement dès que la clé
  Stripe réelle (`sk_live_`) est posée. Dites-moi quand même de le retirer de la base ce jour-là.
- Passez le projet Supabase sur l'**offre payante** (environ 25 $ par mois) : le stockage gratuit ne tient que
  quelques familles qui s'échangent des messages. Dites-le-moi ensuite, pour relever le plafond de sécurité.
- Relevez la limite quotidienne de traduction si besoin : secret `LIM_TOUT` (80 par défaut, pour tout le monde).
- Faites relire les **conditions du Club** (`beyabears/club.html`) et la page **Confidentialité** par un
  juriste, et complétez l'adresse de contact et l'identité du vendeur.
- Le chantier 1 doit être en ligne : voir `docs/guide-reglages-supabase.md`.
