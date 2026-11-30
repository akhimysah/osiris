# Messages (messagerie BeyaBear's) : plan de construction

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** une application « Messages » où chaque personne du cercle écrit à une autre, la peluche lisant à voix haute pour l'enfant.

**Architecture:** une table `public.ecrits` fermée, atteinte par des fonctions `security definer` qui vérifient l'accès avec `beya.qui` ; un module client `beyabears/ecrits.js` (objet `ECRITS`) branché dans `app.js` comme `fil.js` ; signal temps réel `ecrit` et notification de type `ecrit`.

**Tech Stack:** PostgreSQL (Supabase), fonctions Edge Deno, JavaScript simple sans construction, essais `node --test` + Playwright 1.64.0 contre le vrai projet.

**Spec:** `docs/superpowers/specs/2026-11-30-messagerie-design.md`

## Global Constraints

- Identifiants et commentaires en français ; aucun outil de construction.
- Table fermée : RLS activée, `revoke all … from public, anon, authenticated` ; `set search_path = ''` sur chaque fonction.
- Texte : 1 à 500 caractères ; 200 écrits par personne et par 24 heures (erreur `57014`).
- Écrire est gratuit (aucun contrôle du Club).
- Durée : un an ; un écrit supprimé par son expéditeur dans une conversation avec l'enfant reste 30 jours, visible de l'organisateur seul.
- Membre ↔ membre exige `familles.appels_membres` ; coupé : ni listé, ni lisible, ni écrivable, rien n'est effacé.
- Une notification ne porte qu'un prénom.
- Tout texte de l'application est traduit EN et ES ; le texte écrit par les gens n'est jamais traduit (repère `data-brut`).
- Rien sur la peluche ne montre un prix.
- Ne pas modifier le comportement des appels, des messages vidéo et vocaux, ni du Fil.
- Avant de commencer et avant de publier : `git fetch` et reprise de `origin/main`. Publication seulement avec l'accord du fondateur.

## Review Focus

1. Un écrit dont le texte ressemble à un mot de l'application (« Fil », « Signaler », « De rien ») ouvert avec `?lang=en` : il doit s'afficher tel quel. Essai dans la tâche 4.
2. Du texte contenant `<b>`, `&`, des guillemets ou un émoji : affiché tel quel, jamais interprété. Essai dans la tâche 3.
3. Un membre retiré pendant qu'une conversation est ouverte chez l'autre : la conversation disparaît sans erreur visible. Essai dans la tâche 1 (serveur) ; l'écran relit la liste.
4. L'interrupteur coupé alors qu'un membre a une conversation membre ↔ membre ouverte : l'envoi est refusé avec un message clair. Essais dans les tâches 1 et 3.
5. Le signal temps réel perdu : la conversation ouverte se met quand même à jour (relecture toutes les 15 secondes). Essai dans la tâche 3.

---

### Task 1 : le serveur

**Files:**
- Create: `serveur/migrations/20261130133000_ecrits.sql`
- Modify: `essais/outils.js` (aide `ecritRpc`)
- Test: `essais/21-ecrits.test.js`

**Interfaces (Produces):** un « bout » est `'parent'`, `'peluche'` ou `'proche'` (+ identifiant du proche).

- `public.ecrit_envoyer(p_vers text, p_texte text, p_vers_proche uuid default null, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns jsonb` → `{id, cree_le}`. Erreurs : `22023` (texte, ou soi-même), `P0002` (proche inconnu), `42501` (membres coupés), `57014` (trop).
- `public.ecrits_conversations(p_jeton, p_peluche, p_secret) returns jsonb` → `{moi, conversations: [{avec, proche, prenom, dernier: {texte, cree_le, a_moi} | null, non_lus}], enfant: [{proche, prenom, dernier, total}]}` ; `enfant` n'est rempli que pour l'organisateur.
- `public.ecrits_lire(p_avec text, p_avec_proche uuid default null, p_avant timestamptz default null, p_jeton, p_peluche, p_secret) returns jsonb` → `{messages: [{id, de, texte, cree_le, a_moi, lu}], suite}` ; 50 par page, du plus récent au plus ancien ; marque lus ceux adressés à l'appelant, sauf si l'appelant est la peluche.
- `public.ecrits_enfant(p_proche uuid, p_avant timestamptz default null) returns jsonb` (organisateur seul) → même forme, avec en plus `supprime` ; ne marque rien.
- `public.ecrit_lu(p_id uuid, p_jeton, p_peluche, p_secret) returns void` (le destinataire seul).
- `public.ecrit_supprimer(p_id uuid, p_jeton, p_peluche, p_secret) returns void`.
- `public.ecrits_canal() returns text` (organisateur seul) : son canal temps réel, colonne `familles.canal_parent`.
- Signal `realtime.send('{}', 'ecrit', <canal du destinataire>, false)` ; notification `beya.notifier(…, {type: 'ecrit', de: <prénom>})` pour un membre ou la peluche, au plus une par expéditeur et par destinataire toutes les 2 minutes.
- `beya.menage_ecrits()` et tâche cron `beya-menage-ecrits` (`37 3 * * *`).

- [ ] Écrire les essais serveur : chaque paire permise et refusée ; texte vide, 501 caractères ; soi-même ; proche d'une autre famille ; membres coupés (envoi, liste, lecture) puis rallumés (l'historique revient) ; non-lus et marquage ; la peluche ne marque lu qu'avec `ecrit_lu` ; suppression par l'expéditeur (dure entre adultes, douce avec l'enfant : invisible des deux bouts, visible dans `ecrits_enfant` avec `supprime`) ; suppression par l'organisateur ; un membre ne lit pas la conversation de deux autres ; retrait d'un membre → ses écrits disparaissent ; signal `ecrit` reçu sur le canal du destinataire ; accès direct à la table refusé.
- [ ] Les lancer : ils échouent (fonctions absentes).
- [ ] Écrire la migration, l'appliquer au projet, relancer : ils passent.
- [ ] Commit.

### Task 2 : notifications de type `ecrit`

**Files:** Modify `serveur/notifier/index.ts` (type accepté), `beyabears/sw.js` (textes FR/EN/ES, étiquette `ecrit-<prénom>`). Test : `essais/21-ecrits.test.js` (un envoi vers un membre abonné fait partir une notification, sur le modèle de l'essai 16 ; une rafale n'en fait partir qu'une).

- [ ] Essai, échec, modification, déploiement de `notifier`, réussite, commit.

### Task 3 : l'écran

**Files:**
- Create: `beyabears/ecrits.js` (objet `ECRITS` : `ouvrir()`, `charger()`, `nonLus()`, `signal()`, `fermer()`)
- Modify: `beyabears/app.js` (tuile `ecrits` « Messages », `go`, signal `ecrit`, bouton « Écrire » de l'écran Appels, libellé de l'interrupteur), `beyabears/boutique.js` (installée d'office, fiche), `beyabears/index.html` (script), `beyabears/style.css`, `beyabears/traduire.js`
- Test: `essais/22-ecrits-ecran.test.js`

- [ ] Essais d'écran : la liste montre chaque personne, le dernier message et les non-lus ; écrire depuis la page d'un membre, le message arrive chez l'organisateur et sur la peluche ; `<b>x</b> & "y"` s'affiche tel quel ; envoi refusé quand les membres sont coupés ; mise à jour sans signal en moins de 20 secondes ; suppression de sa bulle ; l'organisateur voit la conversation de l'enfant et supprime ; un message vidéo ou vocal apparaît dans la conversation membre ↔ enfant.
- [ ] Échec, écriture, réussite, commit.

### Task 4 : la peluche et la traduction

**Files:** Modify `beyabears/ecrits.js`, `beyabears/app.js` (annonce dans l'œil, lecture par `speak`), `beyabears/traduire.js` (respect de `data-brut` ; l'appliquer aussi aux commentaires, légendes et prénoms du Fil). Test : `essais/22-ecrits-ecran.test.js`.

- [ ] Essais : sur la peluche, pas de champ de saisie ; « Écouter » appelle la lecture avec « Mamie te dit : … » et marque lu ; un mot tout prêt s'envoie ; l'annonce dans l'œil apparaît ; avec `?lang=en`, un écrit « Fil » reste « Fil » et les boutons sont en anglais.
- [ ] Échec, écriture, réussite, commit.

### Task 5 : à côté

**Files:** `beyabears/confidentialite.html` (FR, EN, ES : les messages écrits, un an, qui les voit), `docs/` (rien), suffixe `?v=` dans `index.html`.

- [ ] Modifier, relire dans le navigateur, commit.

### Task 6 : notifications de l'organisateur

**Files:** nouvelle migration (`abonnements_push` s'ouvre à l'organisateur, `push_abonner`, `push_cibles`), `serveur/notifier/index.ts`, `beyabears/notifs.js`. Test : `essais/21-ecrits.test.js`.

- [ ] Essai, échec, écriture, réussite, commit. Si cette tâche déborde, la livrer à part et le dire au fondateur.

### Task 7 : série complète et relecture

- [ ] `node --test --test-concurrency=1 essais/*.test.js` : tout ce qui peut tourner avec les comptes d'essai disponibles est vert ; noter ce qui est sauté et pourquoi.
- [ ] Relecture de toute la branche par un relecteur neuf ; corriger ; demander l'accord de mise en ligne.
