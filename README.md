# Panthéon

> Vivre le sport avec son meilleur joueur.

Application web de football : classements des meilleurs joueurs par ligue, fiche détaillée de chaque joueur, **joueur préféré** avec une page immersive (entrée en scène animée, compteurs, radar, forme), calendrier des matchs, anniversaires des joueurs, comptes et parrainage.
Deux sources de données, choisies à la compilation : **démonstration** (données fictives, hors ligne, par défaut avec `npm run dev`) et **vraies API de football** (par défaut en production), servies par un cache partagé qui ménage le quota (voir « Données »).

![logo](public/logo.svg)

## Parcours utilisateur
1. **Compte obligatoire : e-mail vérifié, puis pseudo unique** : toutes les pages sauf `/login`, `/verify-email`, `/auth/action` et `/pseudo` exigent un compte dont l'e-mail est confirmé et qui a un pseudo (`RequireAuth`, `App.jsx`). À l'inscription, le formulaire contrôle le pseudo en direct (« disponible » / « déjà pris »). `/verify-email` attend le clic sur le lien reçu ; les liens des e-mails Firebase ouvrent notre page `/auth/action` (vérification, nouveau mot de passe, restauration d'e-mail). Une fois l'e-mail vérifié, le pseudo est réservé et le profil créé en une seule écriture. Les comptes Google et les anciens comptes sans pseudo passent par `/pseudo`. Sans configuration Firebase, le garde est désactivé pour pouvoir développer.
2. **Monde sportif** (`/welcome`, juste après l'inscription) : championnat préféré, puis équipe, puis joueur, avec recherche à chaque étape. Enregistré dans `users/{uid}` (`favoriteLeagueId`, `favoriteTeam`, `favoritePlayerId`, `onboarded`). Tant que `onboarded` (ou un joueur préféré) manque, toute URL renvoie vers `/welcome`.
3. **Accueil** (`/`) = page du joueur préféré : état de santé (apte, ou blessure et retour estimé), match en direct de son équipe, forme, prochains matchs.
4. **En direct** (`/live`) : scores rafraîchis toutes les 30 s (`useLive`), l'équipe préférée en premier.

## Stack
React 19 · Vite 7 · React Router 7 · TanStack Query 5 · GSAP 3 · Firebase 12 (Auth + Firestore) · CSS personnalisé (un seul fichier) · Netlify Functions · Node 22.

## Démarrer
```bash
npm install
cp .env.example .env   # puis remplir les VITE_FIREBASE_*
npm run dev            # développement (données de démonstration)
npm run build          # production (dossier dist, vraies données)
npm test               # serveur (cache, bascule entre API, quotas) + client (pseudos, calculs dérivés)
npm run check:api      # interroge chaque API une fois avec les clés de .env (consomme quelques requêtes)
npm run test:rules     # règles Firestore dans l'émulateur (Java requis ; voir « Sécurité Firebase »)
```

## Carte du code
| Chemin | Rôle |
|---|---|
| `src/main.jsx` | Providers : React Query, Router, Auth |
| `src/App.jsx` | Routes (pages chargées à la demande) |
| `src/auth.jsx` | Firebase Auth, réservation du pseudo + profil Firestore, parrainage, `RequireAuth`, favoris |
| `src/username.js` | Règles des pseudos (format, mots réservés), miroir de `firestore.rules` |
| `src/hooks.js` | `useLeagues`, `useStagger`, `useAccent`, `useSpotlight`, `useBirthdayAlerts` |
| `src/services/api.js` | **Contrat de données unique** de l'interface ; choisit `mockApi.js` ou `realApi.js` à la compilation |
| `src/services/realApi.js`, `derive.js` | Vraies données : 4 ressources serveur, tout le reste (fiches, recherche, calendrier) calculé côté client |
| `src/services/firebase.js` | Init Firebase ; sans configuration le site reste consultable |
| `src/components/` | `Layout` (coque, menus, onglets mobiles), `Logo`, `Rail`, `Search`, `Radar`, `Badges` (Avatar, Crest), `Chips`, `Icons` |
| `src/pages/` | `League`, `Player`, `Favorite`, `Calendar`, `Birthdays`, `Invite`, `Login`, `VerifyEmail`, `AuthAction`, `ChoosePseudo`, `Welcome`, `Live` |
| `src/styles.css` | Tout le design (variables en tête, couche « premium » en fin de fichier) |
| `server/football/` | Données foot : fournisseurs, bascule, cache, politique de durées, couche HTTP (testés) |
| `firestore.rules`, `firebase.json`, `tests/rules/` | Règles de sécurité Firestore, config de déploiement et tests de l'émulateur |
| `scripts/check-api.mjs` | Diagnostic des clés API (`npm run check:api`) |
| `netlify/functions/football.mjs` | Adaptateur Netlify (quelques lignes) autour de `server/football/` |
| `public/` | `favicon.svg`, `logo.svg` |

## Routes
| URL | Page | Accès |
|---|---|---|
| `/login` | Google ou e-mail, création de compte, mot de passe oublié | public |
| `/verify-email` | attente de la confirmation de l'e-mail, renvoi du message | connecté, e-mail non vérifié |
| `/auth/action` | page ouverte par les liens des e-mails Firebase | public |
| `/pseudo` | choix du pseudo unique (comptes Google, anciens comptes) | connecté, e-mail vérifié, sans pseudo |
| `/welcome` | parcours d'accueil : championnat, équipe, joueur | connecté |
| `/` | redirige vers `/favorite` | connecté |
| `/favorite` | joueur préféré : santé, direct, radar, forme, prochains matchs | connecté |
| `/live` | matchs en direct | connecté |
| `/league/:id` | classement (critère, poste, filtre nom, podium) | connecté |
| `/player/:id` | fiche joueur, bouton « Choisir comme joueur préféré » | connecté |
| `/calendar` | matchs sur 22 jours, filtre par ligue | connecté |
| `/birthdays` | anniversaires à 30 jours, notifications navigateur | connecté |
| `/invite` | lien de parrainage | connecté |

## Modèles de données
```js
League  { id: 'CL'|'PL'|'PD'|'SA'|'FL1', name, hue }          // hue = teinte d'accent de la ligue
Player  { id, name, pos: 'GK'|'DF'|'MF'|'FW', teamName, leagueId, cl: boolean, dob: 'YYYY-MM-DD',
          stats: { apps, minutes, goals, assists, yellow, red, rating } }
// api.player(id) ajoute : daysUntil, turns (prochain anniversaire), form[8] = { rating, goals, assists }
//   et injury = { type, since: ISO, returnDate: ISO (estimée) } | null  (null = apte)
Match   { id, leagueId, date: ISO, home, away, score: [dom, ext] | null }   // null = à venir
// api.live() renvoie les matchs en cours : { ...Match, status: 'LIVE', minute, score }
```
Firestore (toutes les écritures sont validées par `firestore.rules`) :
- `users/{uid}` `{ username, usernameKey, name, createdAt, invitedBy, onboarded, favoriteLeagueId, favoriteTeam, favoritePlayerId }` : `username` = pseudo affiché, `usernameKey` = en minuscules, `name` = copie du pseudo. Lisible par son propriétaire seulement.
- `usernames/{usernameKey}` `{ at }` : réservation du pseudo, c'est elle qui garantit l'unicité. Lisible individuellement par tous (pour dire « déjà pris » avant la création du compte), jamais en liste ; jamais modifiée ni supprimée.
- `users/{uid}/referrals/{newUid}` `{ name, at }` : écrit par le filleul, lu par le parrain.
- Les jetons de notification (`tokens`) ne sont plus autorisés tant que le code ne les utilise pas.

## Design : règles à respecter
- **Une teinte pilote tout** : la variable CSS `--hue` (animée par `useAccent(hue)` quand on change de ligue). Toutes les couleurs d'accent dérivent de `--acc` / `--acc2` / `--glow`. Ne jamais coder une couleur d'accent en dur.
- **Animations** : GSAP pour les séquences (`Favorite.jsx` : intro, compteurs, barres), CSS pour les effets d'ambiance (aurore, halo, boutons). Mettre `data-in` sur un élément pour qu'il entre en cascade via `useStagger(clé)`.
- **Mouvement réduit** : toute nouvelle animation doit respecter `prefers-reduced-motion` (`reduced()` côté JS, bloc `@media` en fin de `styles.css`).
- **Performance** : animer uniquement `transform` et `opacity`, pas de `backdrop-filter` sur des listes, pages chargées à la demande (`lazy`), Firebase et GSAP dans des fichiers séparés (`vite.config.js`).
- **Mobile d'abord** : onglets en bas (< 1024 px), colonnes latérales sur grand écran. Interface en français, tutoiement sur les écrans de compte et d'invitation.
- **Logo** : `components/Logo.jsx` (suit `--hue`) et `public/logo.svg` / `favicon.svg` (version fixe). Même dessin : un temple dont les colonnes sont des jauges de performance, une étincelle dans le fronton. Pour l'imprimer, convertir le texte de `logo.svg` en tracés (Figma, Inkscape).

## Données : démonstration ou vraies API
`src/services/api.js` est la seule porte d'entrée des données de l'interface. Un interrupteur figé à la compilation (`vite.config.js`, variable `VITE_DATA_SOURCE`) choisit la source :

| Mode | Par défaut | Code |
|---|---|---|
| `mock` | `npm run dev` | `src/services/mockApi.js` + `src/data/mock.js` : données fictives, hors ligne |
| `api` | `npm run build` | `src/services/realApi.js` → `/api/football` (fonction Netlify) |

Le code de démonstration n'est pas livré en production (vérifié : aucun bloc de démonstration dans `dist`).

**Essayer les vraies données en local** : mettre les clés dans `.env` (voir `.env.example`), puis `VITE_DATA_SOURCE=api npm run dev`. Vite sert alors `/api/football` avec le même code que Netlify ; les clés restent dans Node et n'arrivent jamais au navigateur. `npm run check:api` interroge chaque ressource une fois et indique ce qui répond (fournisseur utilisé, nombres reçus, effectifs disponibles ou non).

### Même résultat, peu de requêtes
Principe : **le serveur interroge les API, pas les visiteurs.** Un cache partagé répond à tout le monde : mille visiteurs coûtent les mêmes requêtes qu'un seul.
- **Durées de cache intelligentes** (`server/football/policy.mjs`) : matchs 2 min pendant un match, sinon jusqu'à 5 min avant le prochain coup d'envoi (6 h maximum) ; buteurs 3 h ; équipes et effectifs 24 h ; direct 30 s.
- **Une seule requête à la fois par ressource**, même si cent visiteurs la demandent au même instant.
- **Réponse périmée plutôt qu'une erreur** quand l'API est en panne ou le quota épuisé (jusqu'à 7 jours).
- **Cache à trois niveaux** : mémoire de la fonction + magasin durable partagé (Netlify Blobs, facultatif : un démarrage à froid ne repart pas de zéro), CDN de Netlify (`Netlify-CDN-Cache-Control` durable, `stale-while-revalidate`, `ETag`/304) et navigateur.
- **Le navigateur n'interroge le direct que pendant les créneaux de match** (de 10 min avant le coup d'envoi à 3 h après), toutes les 30 s.
- **Quatre ressources seulement** (équipes avec effectifs, matchs, buteurs, direct) ; fiches joueurs, recherche, calendrier et anniversaires en sont déduits côté client, sans requête de plus.
- **Limiteur de débit** par clé (10 requêtes par minute) et **bascule ciblée** : clé épuisée, clé suivante ; puis fournisseur suivant. Un refus d'accès (401/403) met en pause la clé ou la ressource concernée, pas tout le reste.

Ordre de grandeur avec football-data (gratuit, 10 requêtes par minute) : quelques requêtes par heure hors matchs, environ 5 par minute au pire pendant les matchs, quel que soit le nombre de visiteurs. C'est un calcul à partir des durées de cache, pas une mesure.

### Ce que les API gratuites ne donnent pas
Ces informations sont **masquées**, jamais inventées : minutes jouées, cartons, note moyenne (selon le fournisseur), forme sur 8 matchs, blessures et retour estimé. Le radar n'apparaît que s'il a au moins trois statistiques réelles. Un bandeau signale quand les données sont indisponibles, et le pied de page cite la source.
- football-data (gratuit) : 5 championnats, scores légèrement différés, 10 requêtes par minute.
- API-Football (gratuit) : 100 requêtes par jour et saisons parfois restreintes. C'est un filet de sécurité, pas un fournisseur à plein temps ; il ne fournit pas les effectifs (déduits des matchs et des buteurs).
- Au basculement d'un fournisseur à l'autre, noms et identifiants d'équipes peuvent différer : un joueur ou une équipe favoris peuvent alors ne plus correspondre.
- **Non vérifié avec de vraies clés** (aucune disponible lors de la préparation) : lancer `npm run check:api` en premier. Les effectifs de football-data en formule gratuite sont le point à contrôler ; un repli est prévu.

## Sécurité Firebase
### Qui impose quoi
| Exigence | Imposée par |
|---|---|
| E-mail vérifié avant d'entrer | l'interface (`RequireAuth`) **et** les règles Firestore (`email_verified`), donc même un script ne peut rien écrire sans |
| Un seul compte par adresse e-mail | Firebase Auth, réglage d'association des comptes (console, étape 2) ; le code affiche un message clair |
| Pseudo unique, insensible à la casse | `firestore.rules` : un document `usernames/{pseudo}` créé dans la même écriture que le profil ; Firestore refuse de créer deux fois le même, même simultanément |
| Pseudo valide (3 à 20 caractères ASCII, mots réservés refusés) | `firestore.rules` ; `src/username.js` donne le message immédiat |
| Profil, favoris, parrainage non falsifiables | `firestore.rules` : champs exacts, types, tailles, `createdAt` et parrain figés, pseudo définitif |
| Lien d'e-mail → notre page | console (étape 5) + `src/pages/AuthAction.jsx` |

Les vérifications faites dans le navigateur (format, « déjà pris » en direct) sont du **confort** : un navigateur se modifie. La protection réelle est dans Firebase Auth et les règles.

### À faire dans la console Firebase (dans l'ordre)
1. **Authentication, Méthode de connexion** : activer *E-mail/Mot de passe* et *Google*.
2. **Authentication, Paramètres, Association de comptes** : choisir *Associer les comptes qui utilisent le même e-mail* (un seul compte par adresse).
3. **Authentication, Paramètres, Règle de mot de passe** : longueur minimale 10, majuscule, minuscule, chiffre ; application *Obligatoire*. (Le formulaire annonce « 10 caractères, majuscule, minuscule, chiffre » et ajoute le caractère spécial seulement si la console l'exige.)
4. **Authentication, Paramètres, Protection contre l'énumération des e-mails** : activer. Le site est déjà compatible (messages génériques).
5. **Authentication, Modèles, Personnaliser l'URL d'action** : `https://<votre-site>/auth/action`. Cette URL sert aux trois modèles (vérification, mot de passe, changement d'e-mail) et le domaine doit figurer dans *Paramètres, Domaines autorisés*.
6. **Authentication, Modèles** : langue *Français*, puis nom d'expéditeur *Panthéon*, adresse de réponse (la vôtre) et objets ci-dessous.
7. **Firestore, Règles** : déployer `firestore.rules` : `npx firebase-tools login`, puis `npx firebase-tools deploy --only firestore:rules --project <id-du-projet>`. À défaut, coller le fichier dans l'éditeur de règles de la console et publier (l'éditeur signale les erreurs de syntaxe).
8. **Google Cloud, API et services, Identifiants** : restreindre la clé API web aux « référents HTTP » de votre domaine (et `localhost` pour le développement).
9. **App Check** (recommandé) : enregistrer l'app web avec reCAPTCHA v3, renseigner `VITE_APPCHECK_SITE_KEY`, observer les métriques quelques jours, puis *Appliquer* pour Firestore. Cela freine les créations de comptes automatisées, que les règles seules ne peuvent pas empêcher.
10. **Netlify, Environment variables** : `FOOTBALL_DATA_KEYS`, `API_FOOTBALL_KEYS` (portée *Functions*), et les `VITE_FIREBASE_*`.

Conseil : utiliser **un projet Firebase de développement distinct** de celui de production. L'URL d'action est unique pour tout le projet : en local, les liens des e-mails pointeraient sinon vers le site en ligne.

### Textes des e-mails (à coller dans Authentication, Modèles)
Seul le modèle *Réinitialisation du mot de passe* permet de modifier le **corps** du message. Pour la *vérification* et le *changement d'adresse*, Firebase n'autorise que l'expéditeur, l'adresse de réponse, l'objet et la langue (le corps français par défaut est conservé).

| Modèle | Objet |
|---|---|
| Vérification de l'adresse | `Confirme ton e-mail pour entrer dans Panthéon` |
| Réinitialisation du mot de passe | `Choisis un nouveau mot de passe Panthéon` |
| Modification de l'adresse | `Ton adresse e-mail Panthéon a été modifiée` |

Corps du modèle *Réinitialisation du mot de passe* :
```
Bonjour,

Tu as demandé à changer ton mot de passe Panthéon. Clique sur ce lien pour en choisir un nouveau :

%LINK%

Si tu n'es pas à l'origine de cette demande, ignore ce message : ton mot de passe ne changera pas.

L'équipe Panthéon
```
Pour un e-mail de vérification entièrement personnalisé (corps, mise en page) ou un expéditeur sur votre domaine sans passer par Firebase, il faut le générer côté serveur (Firebase Admin SDK) et l'envoyer avec un service d'e-mail : possible, non fait ici. Option simple et gratuite : *Modèles, Domaine personnalisé* (SPF/DKIM) pour que les e-mails partent de votre adresse et arrivent moins souvent dans les indésirables.

### Dépannage : « Service momentanément indisponible » / renvoi vers `/pseudo` / e-mail non reçu
- `unavailable` = le navigateur n'atteint pas Firestore. Causes : base `(default)` non créée (console, Firestore Database, Créer une base), API *Cloud Firestore* désactivée (Google Cloud, API et services), `VITE_FIREBASE_PROJECT_ID` qui ne correspond pas au projet, bloqueur de publicité / antivirus / VPN / réseau qui coupe `firestore.googleapis.com`, ou App Check appliqué sans jeton valide. Le client active déjà le long polling automatique (`src/services/firebase.js`) ; si cela ne suffit pas, passer `experimentalAutoDetectLongPolling` en `experimentalForceLongPolling`.
- Un profil illisible n'envoie plus vers `/pseudo` : l'écran « Base de données injoignable » s'affiche avec le code d'erreur (`DbUnavailable`, `src/auth.jsx`).
- Si l'envoi de l'e-mail de vérification échoue à l'inscription, `/verify-email` affiche le code d'erreur au lieu de dire que l'e-mail est parti. Un e-mail « envoyé » mais non reçu est presque toujours dans les indésirables (expéditeur `noreply@<projet>.firebaseapp.com`) ; Outlook/Hotmail le bloquent souvent.

### Limites connues (à savoir avant la mise en ligne)
- **Les règles Firestore n'ont pas pu être exécutées** là où le projet a été préparé (téléchargement de l'émulateur impossible). Elles ont été relues par un second regard indépendant. Lancez `npm run test:rules` avant la mise en ligne (Java et Node récents requis). Les tests sont écrits mais n'ont pas encore tourné : un premier passage peut demander un ajustement.
- « Un compte par e-mail » vaut pour l'adresse exacte (la casse est ignorée) : `jean+1@gmail.com` et `j.ean@gmail.com` restent des adresses différentes pour Firebase.
- Un pseudo est **définitif** et n'est pas libéré si le compte est supprimé. Supprimer un compte Auth ne supprime pas son profil, sa réservation ni ses parrainages : prévoir une suppression côté serveur (Admin SDK ou extension *Delete User Data*) avant de proposer la suppression de compte aux utilisateurs.
- Seuls les mots réservés exacts sont refusés (`admin`, `support`…, et tout pseudo contenant `pantheon`) ; `admin1` ou `Adm1n` passent. Les lettres jumelles (`l`, `I`, `1`) ne sont pas distinguées.
- Les comptes jamais vérifiés ne sont pas nettoyés automatiquement.
- Plusieurs faux comptes avec de vraies adresses restent possibles : App Check et la vérification d'e-mail limitent, sans supprimer le risque.
- `npm audit` signale `@grpc/grpc-js` via Firebase (partie serveur Node du SDK, non embarquée dans le site). Se règle en passant à Firebase 13, changement majeur non fait ici.

## Variables d'environnement
- `VITE_FIREBASE_*` : configuration Firebase web (publique), à définir aussi chez l'hébergeur. `VITE_APPCHECK_SITE_KEY` : clé reCAPTCHA v3 d'App Check (publique, facultative). `VITE_APPCHECK_DEBUG_TOKEN` : développement local seulement.
- `VITE_DATA_SOURCE` : `mock` ou `api`, figé à la compilation (défaut : mock en développement, api en production).
- `FOOTBALL_PROVIDERS`, `FOOTBALL_DATA_KEYS`, `API_FOOTBALL_KEYS` : secrets, **serveur uniquement**. L'ordre des fournisseurs et des clés = l'ordre de bascule quand une clé est épuisée.
- Ne jamais commiter `.env` (déjà dans `.gitignore`).

## Changer d'hébergeur ou de domaine
1. Règle de repli SPA : toutes les URL renvoient `index.html` (voir `netlify.toml`).
2. Recopier les variables d'environnement chez le nouvel hébergeur.
3. `netlify/functions/football.mjs` est un adaptateur de quelques lignes, la logique est dans `server/football/`.
4. Firebase Console, Authentication, Paramètres, Domaines autorisés : ajouter le nouveau domaine, et mettre à jour l'URL d'action des e-mails (voir « Sécurité Firebase »).

Les liens d'invitation utilisent le domaine courant : rien à modifier.

## Consignes pour une IA qui travaille sur ce dépôt
- Modifier les fichiers existants ; ne créer un fichier que s'il est nécessaire.
- Garder `src/services/api.js` comme seule porte d'entrée des données.
- Pas de secret dans le code ni dans `src/` : les clés foot restent dans `server/` et les variables d'hébergeur.
- Après un changement, lancer `npm test` puis `npm run build`. Après un changement de `firestore.rules`, lancer aussi `npm run test:rules`.
- Les règles de pseudo existent à deux endroits (`src/username.js` et `firestore.rules`) : les modifier ensemble.

## Pistes suivantes
Notifications push (clé VAPID prévue ; il faudra réintroduire une règle `tokens`) · e-mail de vérification entièrement personnalisé (Admin SDK) · suppression de compte avec libération contrôlée des données · pages équipe · comparaison de deux joueurs · mode clair.
