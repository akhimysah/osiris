# Comptes parents, carnet de proches et appels — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Donner à BeyaBear's de vrais comptes parents, un carnet de proches gardé sur le serveur et des appels vidéo avec sonnerie dans les deux sens, sur le projet Supabase existant, sans le relais public PeerJS.

**Architecture:** Le site reste statique. Le parent s'identifie par Supabase Auth (code par e-mail). Les proches et les peluches n'ont pas de session : ils présentent un secret (jeton du lien, secret de l'appareil) à des fonctions Postgres `security definer`, seules portes d'entrée vers les tables. Les sonneries sont publiées par la base (`realtime.send`) sur des canaux Realtime publics dont le nom est un secret dérivé ; la mise en relation WebRTC s'échange sur un canal nommé par l'identifiant secret de l'appel ; la vidéo reste directe entre appareils.

**Tech Stack:** JavaScript simple sans étape de construction, `@supabase/supabase-js` 2.x copié dans `beyabears/`, Postgres 17 + pgcrypto, Supabase Realtime (broadcast), fonction Edge Deno, Playwright + `node:test` pour les essais.

**Spec:** `docs/superpowers/specs/2026-11-29-comptes-proches-appels-design.md`

## Global Constraints

- Projet Supabase : réf. `bhvnhgyutxtbfydersda`, URL `https://bhvnhgyutxtbfydersda.supabase.co`, clé publiable `sb_publishable_fQan965S462Bf8FpnAzE1A_AMsAXEfH` (publique par nature ; aucune autre clé dans le dépôt).
- C'est le projet du site en ligne : ne jamais toucher à `traduction_quota`, `prendre_jeton`, `lire_cle_gemini`, ni à la fonction `traduction-jeton`.
- Tout le travail reste sur la branche `claude/gracious-davinci-0hzyp8`. Rien dans `main`.
- Pas d'étape de construction, pas de `package.json` à la racine du site : les bibliothèques sont copiées dans `beyabears/` et chargées par `<script>` avec le suffixe `?v=` commun, à passer de `11271800` à `11291200` dans `index.html` à la tâche 6.
- Identifiants, commentaires et textes en français, dans le style du code existant. Tout nouveau texte affiché reçoit ses traductions anglaise et espagnole dans `beyabears/traduire.js` (format `"texte français": ["english", "español"]`) ou, pour la page d'accueil, dans les deux dictionnaires d'`accueil.js`.
- Tables : protection ligne par ligne activée, aucun droit d'écriture direct pour `anon` ni `authenticated`. Toute écriture passe par une fonction `security definer` avec `set search_path = ''`.
- Les secrets ne sont gardés qu'en empreinte SHA-256 hexadécimale. Empreinte `E = sha256hex(secret)` ; nom de canal `C = 'beya-' + sha256hex('canal:' + E)`.
- Une sonnerie en attente vaut **45 secondes**. Au plus **20 proches** et **5 peluches** par famille. Prénoms : 1 à 30 caractères après `trim`.
- Aucune requête vers `peerjs.com` ni chargement de `peerjs.min.js` une fois la tâche 6 terminée.
- Sans compte, toutes les applications autres qu'Appels restent utilisables comme aujourd'hui.
- Essais : serveur local `python3 -m http.server 8765 -d beyabears` ; Chromium lancé avec `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream` ; `--trace off`. Les requêtes HTTPS de Node passent par le proxy de la session : faire les appels au serveur depuis une page Playwright (ou `NODE_USE_ENV_PROXY=1` si cela fonctionne).
- Les migrations sont appliquées avec l'outil Supabase de la session (`apply_migration`) **et** enregistrées à l'identique dans `serveur/migrations/`.

## Review Focus

1. **Page ouverte juste après le début d'une sonnerie** : un proche qui ouvre son lien dans les 45 secondes doit voir l'appel entrant. Essai en tâche 2 (`etat` rend la sonnerie) et tâche 6 (bout en bout).
2. **Les deux côtés appellent en même temps** : aucun ne doit sonner dans le vide ; le second rejoint l'appel du premier (comportement actuel de `pollCall`). Essai en tâche 6.
3. **Coupure de la connexion en direct** (téléphone en veille, changement de réseau) : au retour (`visibilitychange`, `online`), la page se réabonne et relit la sonnerie en attente. Essai en tâche 5.
4. **Code faux, expiré, ou e-mail refusé** par le serveur (limite d'envoi) : message clair en français, nouvel essai possible sans recharger. Essai en tâche 4.
5. **Restes de la démonstration dans `localStorage`** (`contacts` avec des identifiants inconnus du serveur, `account` non vérifié) : rien ne casse, l'ancien carnet est ignoré, l'e-mail préremplit la connexion. Essai en tâche 6.

---

### Task 1: Banc d'essai, schéma et fonctions du parent

**Files:**
- Create: `serveur/migrations/20261129120000_familles.sql`
- Create: `essais/outils.js`, `essais/1-parent.test.js`, `essais/LISEZMOI.md`
- Modify: `.gitignore` (ajouter `essais/.env`, `node_modules/`)

**Interfaces:**
- Produces (SQL, schéma `public`) :
  - tables `familles(id uuid pk, parent uuid unique → auth.users on delete cascade, prenom_parent text, prenom_enfant text, sonnerie jsonb, cree_le timestamptz)`, `peluches(id uuid pk, famille_id → familles on delete cascade, nom text, secret_empreinte text, cree_le)`, `proches(id uuid pk, famille_id → familles on delete cascade, prenom text, jeton_empreinte text unique, sonnerie jsonb, cree_le)`, `appels(id uuid pk, famille_id → familles on delete cascade, cree_le)`.
  - `ma_famille(p_prenom_parent text default null, p_prenom_enfant text default null) returns jsonb` → `{id, prenom_parent, prenom_enfant, proches:[{id, prenom}], peluches:[{id, nom}]}` ; crée la famille au premier appel, met à jour les prénoms non nuls.
  - `ajouter_proche(p_prenom text) returns jsonb` → `{id, prenom, jeton}` (jeton : 32 octets aléatoires en hexadécimal, rendu cette seule fois).
  - `renommer_proche(p_id uuid, p_prenom text) returns void`, `retirer_proche(p_id uuid) returns void`, `nouveau_lien(p_id uuid) returns jsonb` → `{id, prenom, jeton}`.
  - `designer_peluche(p_id uuid, p_nom text) returns jsonb` → `{id, secret}` ; redésigner le même `p_id` dans la même famille renouvelle le secret.
  - `retirer_peluche(p_id uuid) returns void`, `supprimer_mon_compte() returns void` (efface la famille et la ligne `auth.users` de l'appelant).
  - Erreurs levées avec `raise exception using errcode` : `'28000'` non connecté, `'P0002'` introuvable ou pas à vous, `'22023'` prénom invalide, `'54000'` plafond atteint.
- Produces (essais) : `essais/outils.js` exporte `ouvrirPage(navigateur, chemin = '/?app=1')`, `rpc(page, nom, args, jetonAcces = null)` → `{status, data}`, `connecterParent(page)` → jeton d'accès du parent d'essai (connexion par mot de passe, variables `ESSAI_EMAIL` et `ESSAI_MDP` lues dans `essais/.env`), `nettoyer(page)` (appelle `supprimer_mon_compte` si une famille existe, puis ne supprime pas l'utilisateur d'essai : voir étape 2).

- [ ] **Step 1 : Banc d'essai.** `npm init -y` et `npm i -D playwright` ne sont pas nécessaires (Playwright est global) : créer `essais/outils.js` qui démarre le serveur local sur 8765, lance Chromium avec les drapeaux des contraintes, et fait les appels `rpc` par `page.evaluate(fetch)` vers `/rest/v1/rpc/<nom>` avec l'en-tête `apikey`. `essais/LISEZMOI.md` : comment lancer (`node --test essais/`).
- [ ] **Step 2 : Parent d'essai.** Deux comptes (`ESSAI_EMAIL`, `ESSAI_EMAIL_2`) créés par `POST /auth/v1/signup` avec mot de passe, puis confirmés en SQL par l'outil de la session (`update auth.users set email_confirmed_at = now() where email = …`). `supprimer_mon_compte` effaçant l'utilisateur, `nettoyer` recrée la famille au besoin ; les essais qui suppriment le compte le recréent par le même chemin en fin d'essai. Identifiants dans `essais/.env`, non suivi par git.
- [ ] **Step 3 : Écrire les essais qui échouent** dans `essais/1-parent.test.js` :

```js
test('ma_famille crée puis relit la même famille', …)      // deux appels → même id ; prenom_parent 'Sam' conservé
test('sans connexion, ma_famille est refusée', …)          // status 401 ou code 28000
test('ajouter_proche rend un jeton de 64 caractères hexadécimaux une seule fois', …) // ma_famille ne contient aucun jeton
test('prénom vide ou de 31 caractères refusé', …)          // code 22023
test('21e proche refusé', …)                               // code 54000
test('un autre parent ne peut ni renommer ni retirer ce proche', …) // code P0002 avec ESSAI_EMAIL_2
test('lecture directe des tables refusée à anon', …)       // GET /rest/v1/proches → [] ou 401, jamais de ligne
test('nouveau_lien change le jeton', …)
test('designer_peluche rend un secret ; 6e peluche refusée', …)
test('supprimer_mon_compte efface famille, proches, peluches et utilisateur', …)
```

- [ ] **Step 4 : Lancer** `node --test essais/1-parent.test.js` → échec « function … does not exist ».
- [ ] **Step 5 : Écrire la migration** et l'appliquer. `revoke all … from public` sur tables et fonctions ; `grant execute` des fonctions de cette tâche à `authenticated` seulement. Politiques `select` pour `authenticated` limitées à sa propre famille (colonnes d'empreinte exclues par des `grant select (colonnes)`).
- [ ] **Step 6 : Relancer** → tous verts.
- [ ] **Step 7 : Commit** `Serveur : familles, proches et peluches, avec leurs essais`.

### Task 2: Accès des peluches et des proches, sonneries, appels

**Files:**
- Create: `serveur/migrations/20261129130000_sonneries.sql`
- Create: `essais/2-sonneries.test.js`
- Modify: `essais/outils.js` (ajouter `ecouter(page, canal)` → promesse du prochain message reçu sur un canal Realtime public, via le client Supabase chargé dans la page ; `sha256hex(texte)`)

**Interfaces:**
- Consumes : tables et fonctions de la tâche 1.
- Produces (toutes exécutables par `anon` et `authenticated`) :
  - `peluche_etat(p_id uuid, p_secret text) returns jsonb` → `{id, nom, enfant, canal, proches:[{id, prenom}], sonnerie}` où `sonnerie` est `null` ou `{appel, proche, nom, le}` si elle a moins de 45 s.
  - `proche_etat(p_jeton text) returns jsonb` → `{id, prenom, enfant, sonnerie}` où `sonnerie` est `null` ou `{appel, le}`.
  - `peluche_sonner(p_id uuid, p_secret text, p_proche uuid, p_appel uuid) returns void` : note la sonnerie sur le proche, crée la ligne `appels`, publie `realtime.send(jsonb {appel, nom: 'BeyaBear’s'}, 'sonne', canal_du_proche, false)`.
  - `proche_sonner(p_jeton text, p_appel uuid) returns void` : note la sonnerie sur la famille, crée la ligne `appels`, publie `'sonne'` `{appel, proche, nom}` sur le canal de la famille.
  - `peluche_repondre(p_id, p_secret, p_appel uuid, p_accepte boolean)` et `proche_repondre(p_jeton, p_appel uuid, p_accepte boolean)` : effacent la sonnerie si c'est bien celle de `p_appel` ; publient `'pris'` ou `'refuse'` `{appel}` sur le canal de l'appel **et**, côté peluche, `'pris'` sur le canal de la famille (les autres peluches cessent de sonner).
  - `peluche_annuler(p_id, p_secret, p_proche uuid, p_appel uuid)` et `proche_annuler(p_jeton, p_appel uuid)` : l'appelant renonce ; efface la sonnerie, publie `'annule'` `{appel}` au destinataire.
  - `ouvrir_appel(p_appel uuid, p_peluche uuid default null, p_secret text default null) returns void` : appel par lien ponctuel, autorisé à une peluche (secret) ou à un parent connecté.
  - `fermer_appel(p_appel uuid) returns void` : efface la ligne ; purge au passage les `appels` de plus de 6 heures.
  - `acces_relais(p_appel uuid default null, p_jeton text default null, p_peluche uuid default null, p_secret text default null) returns boolean` : vrai si l'un des accès est valide ou si l'appelant est un parent connecté ; **exécutable par `service_role` seulement**.
  - Canal d'une famille : colonne `familles.canal text`, 32 octets aléatoires en hexadécimal préfixés de `beya-`, créée avec la famille et rendue par `peluche_etat` sous la clé `canal` (jamais rendue au parent ni aux proches). Canal d'un proche : `C` dérivé de `jeton_empreinte` comme dans les contraintes. Canal d'un appel : `'beya-appel-' || p_appel`.
  - Erreur `'P0002'` pour tout secret ou jeton inconnu ; `'57014'` si la même cible a été sonnée il y a moins de 3 secondes.

- [ ] **Step 1 : Essais qui échouent** dans `essais/2-sonneries.test.js` :

```js
test('proche_etat avec un mauvais jeton → P0002', …)
test('peluche_etat rend les prénoms des proches, sans jeton ni empreinte', …)
test('peluche_sonner : la page du proche reçoit « sonne » sur son canal', …)       // ecouter(page, canalDuProche)
test('proche_etat rend la sonnerie en attente, puis null après 45 s', …)           // vieillir la ligne en SQL plutôt que d'attendre
test('proche_sonner : la peluche reçoit « sonne » avec le prénom du proche', …)
test('un proche retiré ne peut plus sonner ; son ancien jeton → P0002', …)
test('après nouveau_lien, l’ancien jeton → P0002 et l’ancien canal ne reçoit rien', …)
test('peluche_repondre(false) publie « refuse » sur le canal de l’appel', …)
test('deux sonneries en moins de 3 s → 57014', …)
test('une peluche ne peut appeler aucune fonction du parent', …)                   // ajouter_proche sans session → 401/28000
test('acces_relais refusé à anon', …)                                               // 401/403/42501
test('ouvrir_appel puis fermer_appel : la table appels est vide', …)
```

- [ ] **Step 2 : Lancer** → échec « function … does not exist ».
- [ ] **Step 3 : Écrire et appliquer la migration.** Ajouter `familles.canal` (rempli pour les lignes existantes). Vérifier à la main que `realtime.send(…, false)` atteint bien un canal public ; sinon consulter la documentation Supabase « Broadcast from database » avant de continuer.
- [ ] **Step 4 : Relancer** → verts. Lancer aussi `essais/1-parent.test.js`.
- [ ] **Step 5 : Conseils de sécurité.** Lire les avis de sécurité Supabase du projet (outil `get_advisors`) et corriger tout avis portant sur les objets créés.
- [ ] **Step 6 : Commit** `Serveur : accès des peluches et des proches, sonneries`.

### Task 3: Fonction Edge `relais-jeton`

**Files:**
- Create: `serveur/relais-jeton/index.ts`
- Create: `essais/3-relais.test.js`

**Interfaces:**
- Consumes : `acces_relais` (tâche 2).
- Produces : `POST https://bhvnhgyutxtbfydersda.supabase.co/functions/v1/relais-jeton`, corps `{appel?, jeton?, peluche?, secret?}`, en-tête `Authorization` facultatif (parent). Réponses : `200 {iceServers: [...], relais: boolean}` ; `403 {erreur: 'refuse'}` ; `405` pour les autres méthodes hors `OPTIONS`. Mêmes origines autorisées et même forme d'en-têtes que `serveur/traduction-jeton/index.ts`. Déployée avec `verify_jwt: false`.
- Sans les secrets `TURN_KEY_ID` et `TURN_KEY_API_TOKEN` : `{iceServers: [{urls: 'stun:stun.l.google.com:19302'}], relais: false}`. Avec : identifiants Cloudflare Realtime TURN de durée 3600 s (vérifier l'adresse et le format exacts dans la documentation Cloudflare au moment d'écrire ; ne pas se fier à sa mémoire), `relais: true`.

- [ ] **Step 1 : Essais qui échouent** : `sans accès → 403`, `avec le jeton d’un proche → 200 et iceServers non vide`, `avec un appel ouvert → 200`, `avec un appel fermé → 403`, `GET → 405`.
- [ ] **Step 2 : Lancer** → échec (404).
- [ ] **Step 3 : Écrire et déployer** la fonction.
- [ ] **Step 4 : Relancer** → verts.
- [ ] **Step 5 : Commit** `Serveur : identifiants de relais vidéo de courte durée`.

### Task 4: Compte parent dans l'application

**Files:**
- Create: `beyabears/supabase.js` (copie de `dist/umd/supabase.js` du paquet npm `@supabase/supabase-js`, version notée en tête de fichier)
- Create: `beyabears/compte.js`
- Create: `essais/4-compte.test.js`
- Modify: `beyabears/index.html` (charger `supabase.js` puis `compte.js` avant `boutique.js`), `beyabears/accueil.js` (formulaire d'inscription), `beyabears/boutique.js` (formulaire `accountForm` et `account()`), `beyabears/securite.js` (boutons de compte dans les réglages), `beyabears/traduire.js`, `beyabears/style.css` si nécessaire

**Interfaces:**
- Consumes : fonctions SQL de la tâche 1.
- Produces : objet global `COMPTE` :
  - `COMPTE.client` (client Supabase), `COMPTE.URL`, `COMPTE.CLE`.
  - `COMPTE.pret : Promise<void>` résolue quand la session locale est relue.
  - `COMPTE.parent() : {email} | null`, `COMPTE.surChangement(fn)`.
  - `COMPTE.envoyerCode(email) : Promise<void>`, `COMPTE.verifierCode(email, code) : Promise<void>`, `COMPTE.deconnecter() : Promise<void>`. Les erreurs portent `.message` déjà en français parmi : `'Ce code n’est pas le bon, ou il a expiré.'`, `'Trop d’essais. Réessayez dans quelques minutes.'`, `'Adresse e-mail refusée.'`, `'Connexion impossible. Vérifiez Internet et réessayez.'`.
  - `COMPTE.famille(prenoms?) : Promise<Famille>` (appelle `ma_famille`), `COMPTE.ajouterProche(prenom)`, `COMPTE.renommerProche(id, prenom)`, `COMPTE.retirerProche(id)`, `COMPTE.nouveauLien(id)`, `COMPTE.designerPeluche(id, nom)`, `COMPTE.retirerPeluche(id)`, `COMPTE.supprimer()`.
  - `COMPTE.formulaire(element, {surConnecte})` : dessine dans `element` l'étape e-mail puis l'étape code (champ `inputmode="numeric"`, 6 chiffres, `autocomplete="one-time-code"`), bouton « Renvoyer le code » actif après 60 s.
- Après une connexion réussie, `store 'account'` reçoit `{email, child, parent}` pour que le Beya Store continue de fonctionner sans autre changement.

- [ ] **Step 1 : Essais qui échouent** (Playwright, les réponses de `/auth/v1/otp` et `/auth/v1/verify` sont simulées par `page.route`, la session renvoyée étant celle du parent d'essai obtenue par mot de passe) :

```js
test('page d’accueil : prénom + e-mail → étape code → « Ouvrir mon application »', …)
test('code faux : message « Ce code n’est pas le bon, ou il a expiré. » et nouvel essai possible', …)   // verify → 403 otp_expired
test('envoi refusé (429) : message « Trop d’essais… », le formulaire reste utilisable', …)
test('Beya Store : le formulaire de compte passe par le même code', …)
test('après rechargement, COMPTE.parent() rend toujours l’e-mail', …)
test('ancien compte de démonstration dans localStorage : l’e-mail préremplit le champ, COMPTE.parent() est null', …)
test('réglages parent : « Se déconnecter » vide la session ; « Supprimer mon compte » demande confirmation puis efface', …)
test('sans compte : Histoires, Jeux et Heure s’ouvrent comme avant', …)
```

- [ ] **Step 2 : Lancer** → échec (`COMPTE` indéfini).
- [ ] **Step 3 : Écrire `compte.js`** et brancher les trois écrans. La page d'accueil n'a plus qu'un parcours : retirer la variante « être prévenu de l'ouverture » et ses traductions.
- [ ] **Step 4 : Relancer** → verts.
- [ ] **Step 5 : Commit** `Compte parent : connexion par code reçu par e-mail`.

### Task 5: Ligne en direct (sonnerie et mise en relation)

**Files:**
- Create: `beyabears/ligne.js`, `essais/5-ligne.test.js`
- Modify: `beyabears/index.html` (charger `ligne.js` après `compte.js`)

**Interfaces:**
- Consumes : `COMPTE.client`, fonctions SQL de la tâche 2, fonction Edge de la tâche 3.
- Produces : objet global `LIGNE` :
  - `LIGNE.moi() : {role: 'parent'|'peluche'|'proche'|'invite'|'visiteur', …}` d'après, dans l'ordre : `?proche=<jeton>`, `?appel=<id>`, `store 'peluche' {id, secret}`, `COMPTE.parent()`.
  - `LIGNE.etat() : Promise<objet>` (`proche_etat` ou `peluche_etat` selon le rôle ; rejette avec `.status = 404` si le lien ou le secret n'est plus valable).
  - `LIGNE.surSonnerie(fn)` : `fn({type: 'sonne'|'annule'|'pris', appel, proche?, nom?})`. S'abonne au canal du rôle, relit `etat()` à l'abonnement, à chaque retour au premier plan (`visibilitychange`), à `online`, et toutes les 30 s.
  - `LIGNE.sonner(procheId | null, appel)`, `LIGNE.annuler(procheId | null, appel)`, `LIGNE.repondre(appel, accepte)` : choisissent la fonction SQL selon le rôle.
  - `LIGNE.ouvrirAppel(appel)`, `LIGNE.fermerAppel(appel)`.
  - `LIGNE.canalAppel(appel, surMessage) : Promise<{envoyer(type, sdp?), fermer()}>` : canal broadcast `'beya-appel-' + appel`, `self: false` ; `surMessage({type, sdp})` avec `type` parmi `join`, `offer`, `answer`, `bye`, `pris`, `refuse`, `trad`.
  - `LIGNE.serveursIce() : Promise<RTCIceServer[]>` : appelle `relais-jeton` avec l'accès du rôle ; en cas d'échec, `[{urls: 'stun:stun.l.google.com:19302'}]`.

- [ ] **Step 1 : Essais qui échouent** (deux pages Playwright, l'une peluche, l'autre proche, préparées par les fonctions SQL) :

```js
test('la peluche sonne le proche : surSonnerie reçoit {type: "sonne"} en moins de 3 s', …)
test('page du proche ouverte 5 s après la sonnerie : surSonnerie reçoit quand même « sonne »', …)
test('annuler : le proche reçoit {type: "annule"}', …)
test('canalAppel : un message envoyé d’un côté arrive de l’autre, pas chez l’émetteur', …)
test('hors ligne puis en ligne (context.setOffline) : une sonnerie émise pendant la coupure est reçue au retour', …)
test('lien retiré : etat() rejette avec status 404', …)
test('deux peluches de la même famille sonnent ; quand l’une répond, l’autre reçoit « pris »', …)
```

- [ ] **Step 2 : Lancer** → échec (`LIGNE` indéfini).
- [ ] **Step 3 : Écrire `ligne.js`.**
- [ ] **Step 4 : Relancer** → verts.
- [ ] **Step 5 : Commit** `Ligne en direct : sonnerie et mise en relation par Supabase Realtime`.

### Task 6: Brancher les appels de l'application sur la ligne

**Files:**
- Modify: `beyabears/app.js` — sections « Appels vidéo dans l'œil » (≈1248-1470), « Appel par lien sans serveur BeyaBear's » (≈1470-1820, à retirer sauf le diagnostic), « Proches et appels entrants » (≈1872-1992), « Démarrage » (≈2141-2173)
- Modify: `beyabears/index.html` (suffixe `?v=11291200` partout), `beyabears/traduire.js`
- Delete: `beyabears/peerjs.min.js`
- Create: `essais/6-appels.test.js`

**Interfaces:**
- Consumes : `COMPTE` (tâche 4), `LIGNE` (tâche 5).
- Produces : aucun nouveau nom public. Les fonctions existantes gardent leur nom et leur rôle (`startCall`, `endCall`, `renderCall`, `showIncoming`, `acceptIncoming`, `declineIncoming`, `onSignal`, `newPeer`).

**Comportement attendu, écran Appels, selon `LIGNE.moi().role` :**
- `visiteur` : texte d'invitation et `COMPTE.formulaire`. Aucun appel possible.
- `parent` : liste des proches avec, pour chacun, Renommer, Retirer, « Nouveau lien » (qui affiche lien, QR code et partage, comme l'écran actuel d'un nouveau proche) ; formulaire d'ajout (prénom, numéro WhatsApp facultatif gardé sur l'appareil) ; liste des peluches avec Retirer ; bouton « Cet appareil est la peluche de {prénom de l'enfant} » qui appelle `COMPTE.designerPeluche(deviceId, 'BeyaBear’s')`, enregistre `store 'peluche'`, puis `COMPTE.deconnecter()` ; bouton d'appel par lien WhatsApp.
- `peluche` : liste des proches à appeler (boutons existants, commande vocale « appelle Mamie » conservée), bouton d'appel par lien. Aucun formulaire d'ajout. Si `LIGNE.etat()` rejette en 404 : effacer `store 'peluche'` et afficher « Cette peluche n'est plus reliée. Un parent doit la reconnecter. »
- `proche` : écran actuel (« Bonjour {prénom} ! … », « Appeler BeyaBear's »), message existant si le lien n'est plus valable.
- `invite` : écran actuel de l'invité, l'appel démarrant à l'ouverture de la page.

**Règles d'appel :**
- L'identifiant d'un appel est `uuid()` créé par celui qui ouvre l'appel (rôle `eye` dans le code existant).
- `signal(type, sdp)` devient `canal.envoyer(type, sdp)` ; `pollCall` et son minuteur disparaissent ; les messages reçus vont à `onSignal`. L'invité renvoie `join` toutes les 2 s jusqu'à recevoir `offer`.
- `newPeer()` utilise `await LIGNE.serveursIce()`, plus le serveur TURN saisi à la main dans les réglages s'il existe.
- Sonnerie sans réponse : après 45 s, `LIGNE.annuler` puis « {prénom} n'a pas répondu. ». Refus : « Appel refusé. ».
- Si une sonnerie de l'autre côté arrive pendant qu'on le fait sonner : annuler son propre appel et rejoindre le sien (règle actuelle de `pollCall`).
- Le message `{t: 'trad'}` de la traduction passe par `canal.envoyer('trad', …)` ; le diagnostic d'appel est conservé, alimenté par `RTCPeerConnection` (`diag.relay` devient « ligne en direct connectée »).
- `api()`, `serverReady`, `state.server`, `DEMO_ONLY` restent pour l'assistant et YouTube, inchangés.
- L'ancien `store 'contacts'` n'est plus lu pour la liste ; seul le numéro WhatsApp y reste, indexé par identifiant de proche.

- [ ] **Step 1 : Essais qui échouent** (bout en bout, deux ou trois pages) :

```js
test('parent : ajoute « Mamie », voit son lien ; retire « Mamie »', …)
test('parent désigne la peluche : la page devient peluche, la session parent est fermée', …)
test('peluche appelle Mamie : la page de Mamie sonne, elle répond, les deux vidéos distantes jouent', …) // video.remote readyState ≥ 2 des deux côtés
test('Mamie appelle la peluche : sonnerie, réponse, appel établi ; raccrocher termine des deux côtés', …)
test('Mamie refuse : la peluche affiche « Appel refusé. »', …)
test('appels croisés : les deux côtés appellent en même temps, un seul appel s’établit', …)
test('appel par lien ponctuel : un invité ouvre ?appel=<id> et l’appel s’établit', …)
test('proche retiré : sa page affiche « Ce lien n’est plus valable. Demandez-en un nouveau. »', …)
test('ancien localStorage de démonstration (contacts inconnus) : l’écran Appels s’ouvre sans erreur', …)
test('aucune requête vers peerjs.com pendant tout le parcours', …)   // page.on('request')
test('visiteur sans compte : l’écran Appels propose la connexion, les autres applications s’ouvrent', …)
```

- [ ] **Step 2 : Lancer** → échecs.
- [ ] **Step 3 : Modifier `app.js`**, retirer PeerJS, mettre à jour le suffixe de version.
- [ ] **Step 4 : Relancer** `node --test essais/` (tous les fichiers) → verts.
- [ ] **Step 5 : Regarder soi-même** : captures d'écran (deviceScaleFactor 1) des cinq états de l'écran Appels en largeur téléphone ; corriger ce qui déborde ou se lit mal.
- [ ] **Step 6 : Commit** `Appels : comptes, carnet de proches et sonnerie sur notre propre ligne`.

### Task 7: Confidentialité, guide du fondateur, vérification finale

**Files:**
- Create: `beyabears/confidentialite.html`, `docs/guide-reglages-supabase.md`
- Modify: `beyabears/compte.js` (lien « Confidentialité » sous le formulaire), `beyabears/index.html` (pied de page de l'accueil), `beyabears/accueil.js`, `beyabears/traduire.js`, `beyabears/app.js` (texte de l'écran Forfait inchangé ; retirer les mentions « Démonstration » devenues fausses pour les appels)
- Modify: `docs/superpowers/specs/2026-11-29-comptes-proches-appels-design.md` seulement si la réalisation s'est écartée de la conception

**Interfaces:** aucune.

- [ ] **Step 1 : Page Confidentialité**, en français, anglais et espagnol, reprenant exactement la section 6.9 de la conception : données gardées (e-mail et prénom du parent, prénom de l'enfant, prénoms des proches), hébergement à Paris, rien d'enregistré des appels, suppression depuis les réglages parent. En-tête « Projet de texte, à faire relire avant l'ouverture au public ».
- [ ] **Step 2 : Guide du fondateur** `docs/guide-reglages-supabase.md`, pas à pas, sans jargon : (a) modèle d'e-mail « Magic Link » à remplacer par un texte contenant `{{ .Token }}` ; (b) créer la clé TURN Cloudflare et où la donner ; (c) brancher un service d'envoi d'e-mails avant l'ouverture ; (d) ajouter l'adresse du site dans les adresses autorisées si le site change de domaine.
- [ ] **Step 3 : Essai** `essais/7-finitions.test.js` : `le lien Confidentialité s’ouvre depuis le formulaire`, `?lang=en et ?lang=es : aucun des nouveaux textes ne reste en français sur l’écran Appels et le formulaire de compte`.
- [ ] **Step 4 : Tout relancer** `node --test essais/` → verts ; relire les avis de sécurité Supabase.
- [ ] **Step 5 : Nettoyer** les familles d'essai restées dans la base.
- [ ] **Step 6 : Commit et push** `Confidentialité, guide de réglage et vérification finale`.
