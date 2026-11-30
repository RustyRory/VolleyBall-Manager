# VolleyBall-Manager

Jeu original de management de volley-ball en salle, au ton de simulation sérieuse.
Le joueur dirige un club sur plusieurs saisons : effectif, système de jeu, préparation des matchs,
puis simulation point par point avec des décisions en direct.

Le projet en est à la **phase 0 (fondations)** : la structure du dépôt et l'outillage sont en place,
le moteur de match arrive en phase 1.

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

Le moteur est consommé en sources TypeScript par l'application (`transpilePackages` dans
`apps/web/next.config.ts`), sans étape de build séparée.

## Feuille de route

| Phase | Contenu                       |
| ----- | ----------------------------- |
| 0     | Fondations (ce dépôt)         |
| 1     | Moteur de match et calibrage  |
| 2     | Prototype web avec vue 2D     |
| 3     | MVP : une saison complète     |
| 4     | Version 1, dont l'éditeur     |
| 5     | Ligues entre amis sur serveur |
