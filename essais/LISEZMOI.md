# Essais

Les essais parlent au vrai projet Supabase `beyabears`, avec trois comptes parents d'essai.

    node --test --test-concurrency=1 essais/*.test.js

- `essais/.env` (non suivi par git) contient `ESSAI_EMAIL`, `ESSAI_EMAIL_2`, `ESSAI_EMAIL_3` et `ESSAI_MDP`.
- Les comptes d'essai sont créés en SQL dans `auth.users` (adresses en `.invalid`, aucun e-mail n'est envoyé).
- Les comptes n° 3, 4 et 5 sont à usage unique (suppression de compte par le serveur, par l'écran, premier achat du Club) :
  les essais qui en ont besoin sont sautés tant que ces comptes n'ont pas été recréés en SQL.
- Les comptes n° 1 et 2 gardent un client Stripe d'essai : ils ne peuvent plus être supprimés par la fonction.
- Le site est servi par `python3 -m http.server 8765 -d beyabears`, lancé par les essais s'il ne tourne pas déjà.
