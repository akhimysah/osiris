# Essais

Les essais parlent au vrai projet Supabase `beyabears`, avec trois comptes parents d'essai.

    node --test --test-concurrency=1 essais/*.test.js

- `essais/.env` (non suivi par git) contient `ESSAI_EMAIL`, `ESSAI_EMAIL_2`, `ESSAI_EMAIL_3` et `ESSAI_MDP`.
- Les comptes d'essai sont créés en SQL dans `auth.users` (adresses en `.invalid`, aucun e-mail n'est envoyé).
- L'essai « supprimer mon compte » consomme le compte n° 3 : il est sauté tant que ce compte n'a pas été recréé.
- Le site est servi par `python3 -m http.server 8765 -d beyabears`, lancé par les essais s'il ne tourne pas déjà.
