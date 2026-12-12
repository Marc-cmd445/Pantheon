# Panthéon

> Vivre le sport avec son meilleur joueur.

Application web de football : classements des meilleurs joueurs par ligue, fiche détaillée de chaque joueur, **joueur préféré** avec une page immersive (entrée en scène animée, compteurs, radar, forme), calendrier des matchs, anniversaires des joueurs, comptes et parrainage.
Les données sont aujourd'hui **fictives** (`src/data/mock.js`). Les vraies API sont prêtes côté serveur et se branchent en changeant un seul fichier (voir « Passer aux vraies données »).

![logo](public/logo.svg)

## Parcours utilisateur
1. **Compte obligatoire, e-mail vérifié** : toutes les pages sauf `/login`, `/verify-email` et `/auth/action` exigent un compte dont l'e-mail est confirmé (`RequireAuth`, `App.jsx`). Après l'inscription, `/verify-email` attend le clic sur le lien reçu ; les liens des e-mails Firebase ouvrent notre page `/auth/action` (vérification, nouveau mot de passe, restauration d'e-mail). Le profil Firestore n'est créé qu'après vérification. Sans configuration Firebase, le garde est désactivé pour pouvoir développer.
2. **Monde sportif** (`/welcome`, juste après l'inscription) : championnat préféré, puis équipe, puis joueur, avec recherche à chaque étape. Enregistré dans `users/{uid}` (`favoriteLeagueId`, `favoriteTeam`, `favoritePlayerId`, `onboarded`). Tant que `onboarded` (ou un joueur préféré) manque, toute URL renvoie vers `/welcome`.
3. **Accueil** (`/`) = page du joueur préféré : état de santé (apte, ou blessure et retour estimé), match en direct de son équipe, forme, prochains matchs.
4. **En direct** (`/live`) : scores rafraîchis toutes les 30 s (`useLive`), l'équipe préférée en premier.

## Stack
React 19 · Vite 7 · React Router 7 · TanStack Query 5 · GSAP 3 · Firebase 12 (Auth + Firestore) · CSS personnalisé (un seul fichier) · Netlify Functions · Node 22.

## Démarrer
```bash
npm install
cp .env.example .env   # puis remplir les VITE_FIREBASE_*
npm run dev            # développement
npm run build          # production (dossier dist)
npm test               # teste la bascule automatique entre API
```

## Carte du code
| Chemin | Rôle |
|---|---|
| `src/main.jsx` | Providers : React Query, Router, Auth |
| `src/App.jsx` | Routes (pages chargées à la demande) |
| `src/auth.jsx` | Firebase Auth, profil Firestore, parrainage, `RequireAuth`, `setFavorite` |
| `src/hooks.js` | `useLeagues`, `useStagger`, `useAccent`, `useSpotlight`, `useBirthdayAlerts` |
| `src/services/api.js` | **Contrat de données unique** de l'interface (aujourd'hui branché sur le mock) |
| `src/services/firebase.js` | Init Firebase ; sans configuration le site reste consultable |
| `src/components/` | `Layout` (coque, menus, onglets mobiles), `Logo`, `Rail`, `Search`, `Radar`, `Badges` (Avatar, Crest), `Chips`, `Icons` |
| `src/pages/` | `League`, `Player`, `Favorite`, `Calendar`, `Birthdays`, `Invite`, `Login` |
| `src/styles.css` | Tout le design (variables en tête, couche « premium » en fin de fichier) |
| `server/football/` | Récupération des données foot avec bascule entre fournisseurs et clés |
| `netlify/functions/football.mjs` | Adaptateur Netlify (quelques lignes) autour de `server/football/` |
| `public/` | `favicon.svg`, `logo.svg` |

## Routes
| URL | Page | Accès |
|---|---|---|
| `/login` | Google ou e-mail, création de compte, mot de passe oublié | public |
| `/verify-email` | attente de la confirmation de l'e-mail, renvoi du message | connecté, e-mail non vérifié |
| `/auth/action` | page ouverte par les liens des e-mails Firebase | public |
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
Firestore : `users/{uid}` `{ name, createdAt, invitedBy, onboarded, favoriteLeagueId, favoriteTeam, favoritePlayerId }` · `users/{uid}/referrals/{newUid}` `{ name, at }` · `users/{uid}/tokens/{token}` (autorisé par `firestore.rules`, non utilisé par le code actuel).

## Design : règles à respecter
- **Une teinte pilote tout** : la variable CSS `--hue` (animée par `useAccent(hue)` quand on change de ligue). Toutes les couleurs d'accent dérivent de `--acc` / `--acc2` / `--glow`. Ne jamais coder une couleur d'accent en dur.
- **Animations** : GSAP pour les séquences (`Favorite.jsx` : intro, compteurs, barres), CSS pour les effets d'ambiance (aurore, halo, boutons). Mettre `data-in` sur un élément pour qu'il entre en cascade via `useStagger(clé)`.
- **Mouvement réduit** : toute nouvelle animation doit respecter `prefers-reduced-motion` (`reduced()` côté JS, bloc `@media` en fin de `styles.css`).
- **Performance** : animer uniquement `transform` et `opacity`, pas de `backdrop-filter` sur des listes, pages chargées à la demande (`lazy`), Firebase et GSAP dans des fichiers séparés (`vite.config.js`).
- **Mobile d'abord** : onglets en bas (< 1024 px), colonnes latérales sur grand écran. Interface en français, tutoiement sur les écrans de compte et d'invitation.
- **Logo** : `components/Logo.jsx` (suit `--hue`) et `public/logo.svg` / `favicon.svg` (version fixe). Même dessin : un temple dont les colonnes sont des jauges de performance, une étincelle dans le fronton. Pour l'imprimer, convertir le texte de `logo.svg` en tracés (Figma, Inkscape).

## Passer aux vraies données
1. Définir côté hébergeur `FOOTBALL_DATA_KEYS` et/ou `API_FOOTBALL_KEYS` (voir `.env.example`).
2. Dans `src/services/api.js`, remplacer le corps des fonctions par des appels à `/api/football?resource=matches|scorers&league=PL|PD|SA|FL1|CL`. La réponse est `{ provider, data }` ; `data` suit déjà les modèles ci-dessus. **Ne pas changer les signatures** : les pages n'ont pas à bouger.
3. Attention : `scorers` ne renvoie pas toujours `minutes`, `yellow`, `red`, `rating` (absents chez football-data). Prévoir des valeurs par défaut ou masquer ces mesures. De même, `form[8]` est aujourd'hui simulé : il faut une source réelle ou retirer le bloc.
4. **Direct** (`api.live`) : simulé aujourd'hui (minute et score suivent l'horloge). Côté fournisseurs, une requête `status=LIVE` (football-data) ou `live=all` (API-Football) couvre toutes les ligues en un seul appel : à privilégier pour les quotas. Ajouter une ressource `live` à `server/football/` avec un cache court (15 à 30 s) : la fonction Netlify met 10 minutes de cache pour tout.
5. **Blessures** (`injury`) : simulées aujourd'hui. API-Football propose un point d'accès `injuries` ; football-data n'en propose pas, à ma connaissance. Sans source réelle, retirer `Health` plutôt que d'afficher une information fausse.
6. Le classement par ligue ne montrera que les buteurs renvoyés (50 maximum chez football-data).

## E-mails Firebase (console)
Authentication, Modèles : langue français, nom de l'expéditeur, objet, et « Personnaliser l'URL d'action » = `https://<votre-site>/auth/action` (la même URL sert aux trois modèles : vérification, mot de passe, changement d'e-mail). Cette URL est unique pour le projet : en développement local, les liens des e-mails pointent vers le site en ligne.

## Variables d'environnement
- `VITE_*` : configuration Firebase web (publique), à définir aussi chez l'hébergeur.
- `FOOTBALL_PROVIDERS`, `FOOTBALL_DATA_KEYS`, `API_FOOTBALL_KEYS` : secrets, **serveur uniquement**. L'ordre des fournisseurs et des clés = l'ordre de bascule quand une clé est épuisée.
- Ne jamais commiter `.env` (déjà dans `.gitignore`).

## Changer d'hébergeur ou de domaine
1. Règle de repli SPA : toutes les URL renvoient `index.html` (voir `netlify.toml`).
2. Recopier les variables d'environnement chez le nouvel hébergeur.
3. `netlify/functions/football.mjs` est un adaptateur de quelques lignes, la logique est dans `server/football/`.
4. Firebase Console, Authentication, Paramètres, Domaines autorisés : ajouter le nouveau domaine.

Les liens d'invitation utilisent le domaine courant : rien à modifier.

## Consignes pour une IA qui travaille sur ce dépôt
- Modifier les fichiers existants ; ne créer un fichier que s'il est nécessaire.
- Garder `src/services/api.js` comme seule porte d'entrée des données.
- Pas de secret dans le code ni dans `src/` : les clés foot restent dans `server/` et les variables d'hébergeur.
- Après un changement, lancer `npm test` puis `npm run build`.

## Pistes suivantes
Vraies données (voir plus haut) · notifications push (clé VAPID et règle `tokens` déjà prévues, code non écrit) · pages équipe · comparaison de deux joueurs · mode clair.
