# Réglages à faire vous-même avant d'ouvrir BeyaBear's au public

Trois réglages ne peuvent pas être faits depuis le code : ils se font dans vos comptes, en quelques clics.
Comptez une vingtaine de minutes en tout. Rien ici ne demande de savoir programmer.

Tant qu'ils ne sont pas faits, la nouvelle version reste sur sa branche de travail et le site en ligne ne change pas.

## 1. Faire arriver un code à six chiffres dans l'e-mail (facultatif)

Sans ce réglage, l'e-mail de connexion contient un lien à toucher : l'application l'accepte et connecte le parent
sur l'appareil où il ouvre l'e-mail. Avec ce réglage, l'e-mail contient un code à six chiffres à saisir, ce qui
permet de se connecter sur un autre appareil que celui où l'on lit ses e-mails.

**À faire après le point 2.** Supabase n'autorise la modification des modèles d'e-mail qu'une fois un vrai service
d'envoi branché (constaté le 29 novembre 2026, offre gratuite).

1. Ouvrez https://supabase.com/dashboard et choisissez le projet **beyabears**.
2. Dans le menu de gauche : **Authentication**, puis **Emails** (ou **Email Templates**).
3. Ouvrez le modèle **Magic Link**.
4. Remplacez l'objet par : `Votre code BeyaBear's : {{ .Token }}`
5. Remplacez tout le texte du message par :

   ```html
   <h2>Votre code BeyaBear's</h2>
   <p>Saisissez ce code dans l'application :</p>
   <p style="font-size:28px;letter-spacing:6px"><strong>{{ .Token }}</strong></p>
   <p>Il est valable une heure. Si vous n'avez rien demandé, ignorez ce message.</p>
   ```

6. Enregistrez (**Save**).
7. Faites exactement la même chose pour le modèle **Confirm signup** : c'est celui qui part la toute première fois qu'un parent s'inscrit.

Pour vérifier : ouvrez l'application, allez dans **Appels**, saisissez votre adresse. Vous devez recevoir un e-mail avec six chiffres.

## 2. Brancher un vrai service d'envoi d'e-mails (obligatoire avant l'ouverture)

L'envoi intégré à Supabase sert seulement aux essais : quelques e-mails par heure, et seulement vers les adresses de
votre équipe. Des parents ne recevraient donc pas leur code.

1. Il vous faut un **nom de domaine** à vous (par exemple `beyabears.fr`).
2. Créez un compte gratuit chez un service d'envoi, par exemple https://resend.com, et suivez leur assistant pour
   « vérifier » votre nom de domaine (ils vous donnent quelques lignes à recopier chez votre vendeur de nom de domaine).
3. Chez Resend, créez une **clé API** et gardez-la sous la main.
4. Dans Supabase : **Authentication**, puis **Emails**, onglet **SMTP Settings**. Activez **Enable Custom SMTP** et
   recopiez les réglages donnés par Resend (hôte, port, identifiant, mot de passe = la clé API).
   Adresse d'expéditeur conseillée : `bonjour@votre-domaine`. Nom d'expéditeur : `BeyaBear's`.
5. Enregistrez, puis refaites la vérification du point 1 avec une adresse qui n'est pas la vôtre.

## 3. Le relais vidéo (fortement conseillé)

Deux téléphones en 4G, ou derrière certaines box, ne peuvent pas se joindre directement : la vidéo doit passer par un
relais. Sans lui, une partie des appels ne s'établira pas.

1. Créez un compte gratuit sur https://dash.cloudflare.com.
2. Dans le menu : **Realtime**, puis **TURN Server**, puis **Create**. Donnez-lui le nom `beyabears`.
3. Cloudflare affiche deux valeurs : un **Turn Token ID** et un **API Token**. Copiez-les.
4. Dans Supabase : **Edge Functions**, puis **Secrets**. Ajoutez deux secrets :
   - nom `TURN_KEY_ID`, valeur : le Turn Token ID ;
   - nom `TURN_KEY_API_TOKEN`, valeur : l'API Token.
5. Prévenez-moi : je vérifierai avec un appel d'essai que le relais répond. La forme exacte de la réponse de Cloudflare
   n'a pas pu être contrôlée à l'avance ; si elle diffère, la correction est petite.

Ne collez jamais ces valeurs dans une conversation, un e-mail ou le code : elles ne vont que dans la page « Secrets ».

Coût : l'offre gratuite de Cloudflare couvre un volume mensuel confortable pour démarrer ; au-delà, c'est facturé au
volume. Vérifiez le tarif affiché le jour où vous créez le compte.

## 4. Si le site change d'adresse

Aujourd'hui les fonctions du serveur n'acceptent que le site `https://akhimysah.github.io`. Si vous passez sur votre
propre nom de domaine, dites-le-moi : il y a deux lignes à mettre à jour côté serveur.

## 5. Pour le Club et les messages

Le Club (abonnement) et les messages vidéo ont leur propre guide : `docs/guide-stripe.md`. Il vous demande
notamment de passer Supabase sur son offre payante avant d'ouvrir la vente.

## Ce qui est déjà fait côté serveur

- Les tables des familles, des proches et des peluches, et les fonctions qui les protègent.
- La fonction qui délivre les accès au relais vidéo.
- Trois comptes d'essai (adresses en `@essais.beyabears.invalid`) servent aux essais automatiques ; ils ne reçoivent
  aucun e-mail et peuvent être supprimés quand vous voulez.
