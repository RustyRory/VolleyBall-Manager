# VolleyBall-Manager

Jeu original de management de volley-ball en salle, au ton de simulation sérieuse.
Le joueur dirige un club sur plusieurs saisons : effectif, système de jeu, préparation des matchs,
puis simulation point par point avec des décisions en direct.

Le projet en est à la **phase 1 (moteur de match)** : le moteur simule un match complet point par point,
sans interface pour l'instant. La vue 2D arrive en phase 2.

## Prérequis

- Node.js 22 ou plus (voir `.nvmrc`)
- pnpm 10 (`corepack enable` suffit, la version est fixée dans `package.json`)

Sur Fedora :

```bash
sudo dnf install nodejs
corepack enable
```

## Démarrer

```bash
pnpm install
pnpm dev        # application sur http://localhost:3000
```

## Commandes

| Commande            | Rôle                                                   |
| ------------------- | ------------------------------------------------------ |
| `pnpm dev`          | Lance l'application Next.js en développement           |
| `pnpm build`        | Construit tous les paquets et l'application            |
| `pnpm lint`         | ESLint sur tout le dépôt                               |
| `pnpm format`       | Formate le code avec Prettier                          |
| `pnpm format:check` | Vérifie le formatage sans rien modifier                |
| `pnpm typecheck`    | Vérification TypeScript de chaque paquet               |
| `pnpm test`         | Tests Vitest de chaque paquet                          |
| `pnpm check`        | Enchaîne lint, formatage, types et tests (comme la CI) |

La CI GitHub Actions (`.github/workflows/ci.yml`) lance ces vérifications et le build à chaque
pull request.

## Structure

```
apps/
  web/            Application Next.js (App Router, TypeScript strict, Tailwind CSS)
packages/
  engine/         Moteur de simulation : TypeScript pur, déterministe, sans interface
```

Paquets prévus par le document de cadrage, à créer quand ils deviendront utiles :

- `packages/game` : saison, calendrier, IA des clubs, marché des transferts
- `packages/db` : schéma Drizzle commun à SQLite (navigateur) et PostgreSQL (serveur)
- `packages/match-view` : vue 2D du match avec PixiJS, rejouée depuis les événements du moteur

## Principes du moteur (`@vbm/engine`)

- **Déterministe** : même graine et mêmes entrées donnent le même match. Tout le hasard passe
  par `createRng(seed)` ; `Math.random` est interdit par ESLint dans ce paquet.
- **Isolé de l'interface** : aucune dépendance à React, Next.js ou au DOM (la config TypeScript
  du paquet n'inclut pas les types du navigateur, et ESLint bloque ces imports).
- **Portable** : le même code tournera dans un Web Worker pour le solo et sur le serveur pour les
  ligues entre amis.

### Utiliser le moteur

```ts
import { MALE_PROFILE, createRng, generateTeam, simulateMatch, playerStats } from '@vbm/engine';

const rng = createRng(2027);
const home = generateTeam(rng, { id: 'nantes', name: 'Nantes', gender: 'male', level: 12 });
const away = generateTeam(rng, { id: 'tours', name: 'Tours', gender: 'male', level: 12 });

const match = simulateMatch({ home, away, profile: MALE_PROFILE, seed: 42 });
match.setScores; // [{ home: 25, away: 22 }, ...]
playerStats(match.events); // points, aces, kills, réceptions... par joueur
```

Pour un match joué en direct, `createMatch` puis `playPoint` point par point, avec `callTimeout` et
`makeSubstitution` entre deux points. L'état (`MatchState`) est un objet JSON simple : il se sauvegarde
et la simulation reprend à l'identique.

| Fichier        | Rôle                                                                        |
| -------------- | --------------------------------------------------------------------------- |
| `types.ts`     | Attributs, joueurs, tactique, règles, profils de jeu, journal d'événements  |
| `profiles.ts`  | Profils masculin et féminin, règles FIVB                                    |
| `rules.ts`     | Fin de set et de match, tie-break, points au classement                     |
| `lineup.ts`    | Rotation, libéro, passeur selon le système, remplacements                   |
| `skills.ts`    | Attributs effectifs (état, hors poste), notes par action, note globale      |
| `rally.ts`     | Résolution d'un échange : service, réception, passe, attaque, bloc, défense |
| `match.ts`     | Déroulé du match, side-out, sets, temps morts                               |
| `stats.ts`     | Statistiques par joueur et indicateurs globaux                              |
| `generate.ts`  | Joueurs et équipes fictifs à graine                                         |
| `calibrate.ts` | Simulation de séries de matchs pour le calibrage                            |

Le moteur est consommé en sources TypeScript par l'application (`transpilePackages` dans
`apps/web/next.config.ts`), sans étape de build séparée.

## Déploiement

L'appli est déployée sur un VPS via Docker et Caddy (HTTPS automatique), à chaque CI verte sur `main`. Mise en place pas à pas : [docs/deploiement.md](docs/deploiement.md).

## Feuille de route

| Phase | Contenu                       |
| ----- | ----------------------------- |
| 0     | Fondations (ce dépôt)         |
| 1     | Moteur de match et calibrage  |
| 2     | Prototype web avec vue 2D     |
| 3     | MVP : une saison complète     |
| 4     | Version 1, dont l'éditeur     |
| 5     | Ligues entre amis sur serveur |
