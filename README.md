# VolleyBall-Manager

Jeu original de management de volley-ball en salle, au ton de simulation sérieuse.
Le joueur dirige un club sur plusieurs saisons : effectif, système de jeu, préparation des matchs,
puis simulation point par point avec des décisions en direct.

Le projet en est au début de la **phase 2 (prototype web)** : la page `/match` joue un match amical
entre deux clubs fictifs, point par point, sur un terrain 2D animé (PixiJS), avec commentaire texte,
temps morts et remplacements.

> **Nouvelle direction (31 décembre 2026)** : le projet devient un jeu de cartes. Chacun compose des
> decks de joueurs, d'entraîneurs et de terrains, et la simulation joue les matchs. La première étape
> est en place (`/collection`, `/decks`). La carrière décrite plus bas reste accessible en attendant
> le nouveau mode solo.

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
  cards/          Jeu de cartes : catalogue, niveaux, decks, passage au moteur
  engine/         Moteur de simulation : TypeScript pur, déterministe, sans interface
  game/           Monde de jeu : pyramide française fictive, saisons, montées et relégations
  match-view/     Vue 2D du match : rejoue le journal d'événements du moteur avec PixiJS
```

Paquets prévus par le document de cadrage, à créer quand ils deviendront utiles :

- `packages/db` : schéma Drizzle commun à SQLite (navigateur) et PostgreSQL (serveur)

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

## Jeu de cartes (`@vbm/cards`)

- **Cartes** (`catalog.ts`) : 185 cartes fictives à graine fixe, soit 30 joueurs, 4 entraîneurs et
  3 terrains par niveau (bronze, argent, or, platine, diamant). Un entraîneur renforce un domaine de
  jeu ; un terrain fait de même, à domicile seulement.
- **Deck** (`deck.ts`) : 6 titulaires, 1 libéro, 5 remplaçants, 1 entraîneur et 1 terrain. Chaque
  carte n'y figure qu'une fois et un titulaire doit savoir tenir son poste. Les decks sont mixtes.
- **Match** (`match.ts`) : 3 sets gagnants de 10 points, avec `MIXED_PROFILE`, réglé pour qu'à niveau
  égal une équipe féminine et une équipe masculine se valent.
- **Équilibre** (`tiers.ts`) : en solo, les écarts entre niveaux sont ceux des divisions. En multi, ils
  sont resserrés : le diamant bat le bronze environ 97 fois sur 100, et un niveau d'écart donne de 62 à
  73 % de victoires.
- **Écrans** : `/collection` montre toutes les cartes, `/decks` compose les équipes et lance un match
  d'essai. Les decks restent dans le navigateur en attendant les comptes.

## Prototype de match (`apps/web`)

`pnpm dev` puis http://localhost:3000/match : choisir le championnat (masculin ou féminin), le niveau
des deux équipes et une graine, puis jouer le match à la vitesse voulue ou point par point.

| Fichier                                  | Rôle                                                       |
| ---------------------------------------- | ---------------------------------------------------------- |
| `src/lib/match/fixture.ts`               | Match amical entre deux clubs fictifs générés à graine     |
| `src/lib/match/live.ts`                  | Réducteur pur du match en direct, IA de temps mort adverse |
| `src/lib/match/commentary.ts`            | Commentaire texte tiré du journal d'événements du moteur   |
| `src/components/match/MatchScreen.tsx`   | Réglages du match                                          |
| `src/components/match/LiveMatchView.tsx` | Score, terrain, banc de touche, commentaire, statistiques  |
| `src/components/match/CourtView2D.tsx`   | Terrain 2D, PixiJS chargé côté client uniquement           |

L'équipe du joueur est toujours à domicile. Le match tourne sur le fil principal : un point coûte
moins d'une milliseconde. Le Web Worker du cadrage servira à simuler une journée entière (phase 3).
Le point suivant part à la fin de l'animation du précédent ; le score et le commentaire attendent
la fin de l'échange pour ne pas le gâcher.

## Vue 2D (`@vbm/match-view`)

La vue ne simule rien : elle traduit les événements d'un point (service, réception, passe, attaque,
contre, défense) en trajectoires de balle et en déplacements de joueurs, sans hasard.

| Fichier       | Rôle                                                                      |
| ------------- | ------------------------------------------------------------------------- |
| `geometry.ts` | Terrain en mètres, places des positions 1 à 6, points de passe et attaque |
| `snapshot.ts` | Qui est où avant le service (libéro compris), depuis l'état du moteur     |
| `timeline.ts` | Chronologie d'un échange et échantillonnage à l'instant t (testé)         |
| `pixi.ts`     | Rendu PixiJS (`@vbm/match-view/pixi`), seul fichier lié au navigateur     |

## Carrière (`/carriere`)

Le mode principal du MVP. On crée un monde (fictif ou importé), on choisit son club à n'importe quel
niveau, puis on enchaîne les journées : chaque match du club se joue en direct en 2D (à domicile ou à
l'extérieur) ou se simule, le reste de la journée est simulé dans toute la France. En fin de saison,
un bilan annonce la montée, le maintien ou la relégation, et la saison suivante commence.

- La logique est dans `packages/game/src/career.ts` : un objet `Career` sérialisable (monde, saison,
  club, palmarès). Le match en direct utilise les mêmes effectifs et la même graine que la simulation.
- Les poules du club et celle du dessus sont jouées point par point, les autres en résultat rapide.
- Sauvegarde automatique après chaque journée dans IndexedDB (`apps/web/src/lib/career/storage.ts`),
  plusieurs carrières possibles. Une carrière pèse quelques Mo ; SQLite dans l'OPFS prendra le relais
  derrière la même façade.

### Effectif, tactique et entraînement

Le club géré a son propre effectif (`career.team`), qui évolue au fil des semaines ; les autres
clubs restent générés à la volée depuis la graine.

- **Effectif** : note au poste, taille, forme, fatigue et moral de chaque joueur.
- **Tactique** : système (5-1, 6-2, 4-2), six de départ et poste joué, libéro, type et cible du
  service, réception à 2, 3 ou 4, tempo, répartition des attaques. `setTactic` refuse une
  composition illégale ; l'écran signale aussi ce qui est légal mais pénalisant (pas de passeur...).
  « Composition automatique » (`autoLineup`) prend le meilleur joueur à chaque poste.
- **Entraînement** : voir « Calendrier et semaine d'entraînement » ci-dessous. Les anciennes
  sauvegardes sont mises à niveau au chargement (`upgradeCareer`).

### Calendrier et semaine d'entraînement

La saison a de vraies dates (premier match le dernier samedi de septembre) et avance jour par
jour : séances du lundi au vendredi, match le samedi, repos le dimanche
(`packages/game/src/schedule.ts`). « Jour suivant » joue la séance du jour, « Aller au samedi »
enchaîne la semaine ; le match se joue le samedi, après les séances.

- **Intersaison** : chaque saison (la première comprise) commence par 7 semaines de préparation,
  du premier lundi d'août à la reprise fin septembre (`PRESEASON_WEEKS`, `career.preseason`).
  On s'entraîne sans match de championnat ; « Aller à la reprise » saute directement à la
  semaine de la 1re journée (`skipPreseason`).

- **Semaine type**, du lundi au vendredi : repos, technique (service, réception, passe, attaque,
  contre, défense, ou « par poste » : chacun travaille son poste), physique, vidéo (lecture du jeu
  et décisions, un peu de forme, sans fatigue) ou récupération, avec une intensité. Plus de
  séances font progresser plus vite, mais fatiguent et exposent aux blessures (`trainingRisk`).
- **Discours d'entraînement** en début de semaine : encourager (moral) ou exiger plus (+15 % de
  progression, un peu de moral en moins).
- **Dispenses** : un joueur dispensé ne s'entraîne pas, récupère et ne risque pas de se blesser à
  l'entraînement ; il reste disponible pour le match.
- La progression ralentit près du maximum, du potentiel et avec la fatigue ; la fatigue retombe
  chaque jour (`DAILY_RECOVERY`).
- **Fatigue en match** (moteur) : chaque échange use les joueurs sur le terrain, plus quand il
  est long, moins avec de l'endurance ; le banc récupère. Les remplacements servent aussi à ça.

### Avant-match et match en direct

- **Discours d'avant-match** (`packages/game/src/talk.ts`) : motiver, libérer de la pression, se
  montrer exigeant ou insister sur la concentration. L'effet sur la forme et le moral, le temps du
  match, dépend du contexte (favori, match serré, outsider) et du tempérament des joueurs ; la
  réaction du vestiaire s'affiche en tête du match.
- **Banc de touche** : temps mort pour rassurer (moral, souffle) ou secouer (forme) les joueurs
  sur le terrain (`callTimeout(state, side, talk)`) ; remplacement en deux clics (qui sort, puis
  qui entre, les joueurs du poste en tête). Règles FIVB : 6 remplacements par set, un remplaçant
  ne ressort que pour le titulaire qu'il a remplacé, qui ne revient qu'une fois
  (`eligibleSubstitutes`).
- **Double changement passeur-pointu** (`makeSubstitutions`, `doubleSwitch`) : quand le passeur
  est devant et le pointu derrière, un pointu remplaçant entre devant (trois attaquants au filet)
  et un passeur remplaçant entre derrière, d'où il fait la passe. Un bouton rétablit ensuite les
  deux titulaires. Les remplacements d'un même arrêt de jeu passent tous ou aucun.
- **Vue 2D, permutations** : après le service, l'équipe qui sert rejoint ses places de jeu (le
  serveur rentre sur le terrain, le central au centre du filet pour contrer, passeur et pointu à
  droite, réceptionneurs-attaquants à gauche) ; l'équipe en réception permute une fois la balle
  reçue. Les défenseurs défendent donc depuis l'intérieur du terrain.
- **Changement de côté** (`endsSwitched`) : les équipes changent de côté après chaque set, et au
  tie-break quand une équipe atteint 8 points.
- **Adversaire** : l'IA fait souffler un joueur fatigué quand un remplaçant du même poste rend
  plus, tente le double changement passeur-pointu en fin de set serré et rétablit ses titulaires
  quand le passeur entré passe devant. Un joueur blessé ne peut pas entrer en jeu.
- **Consignes en direct** (`setInstructions`) : type de service, cible (tout le monde, le plus
  faible, ou un joueur précis), répartition des attaques par préréglages, tempo, réception à 2, 3
  ou 4. Elles valent pour le match, pas pour la tactique enregistrée.
- **Suivi** : point par point (animé), set par set, ou résultat directement ; **affichage**
  simple (score, terrain, banc, consignes, derniers échanges) ou complet (commentaire, statistiques,
  état des joueurs). Les deux se changent pendant le match.
- **Paramètres** (`/parametres`, `src/lib/settings/settings.ts`) : suivi, affichage et vitesse
  par défaut, gardés dans le navigateur.

### Fiches joueurs

- Un clic sur un joueur ouvre sa **fiche** (`apps/web/src/components/player/PlayerCard.tsx`), depuis
  l'effectif de la carrière ou depuis les tableaux du match en direct (les deux équipes). Elle
  montre :
  - l'identité : poste et postes de dépannage, âge, taille, note au poste, blessure ;
  - l'état : forme, fatigue, moral ;
  - les attributs techniques, physiques et mentaux ;
  - la progression : potentiel, note depuis le début de saison ;
  - les statistiques du match en cours, ou celles de la saison ;
  - les saisons passées au club.
- Statistiques de saison (`packages/game/src/player-stats.ts`) : chaque match du club est compté,
  qu'il soit joué en direct (journal du match) ou simulé (même simulation que la journée). Au
  bilan de fin de saison, chaque joueur reçoit une ligne d'historique (`playerHistory`).

### Effectifs réalistes et blessures

- **Gabarits selon le niveau** (`heightOffset`, moteur) : environ 15 cm de moins qu'en Pro A en
  Départementale (un réceptionneur-attaquant y mesure 1,80 m en moyenne), les grands gabarits en
  national et en pro.
- **Effectifs selon le niveau** (`squadRoles`) : 8 à 12 joueurs en Départementale, souvent un seul
  passeur et pas toujours de libéro ; 13 à 15 en pro, deux joueurs par poste au moins. Les
  amateurs sont plus souvent polyvalents (`secondaryRoles`, affichés « RA / PO »), et la compo par
  défaut se débrouille sans pointu ni libéro.
- **Blessures** (`packages/game/src/injuries.ts`) : à l'entraînement et en match, plus fréquentes
  avec la fatigue, l'intensité, l'âge et une faible endurance (2 à 4 par saison environ), de la
  contracture (1 semaine) à la rupture des croisés (20 à 30). Un blessé ne s'entraîne pas et ne
  joue pas : la compo est réparée poste pour poste en gardant les autres choix, la tactique refuse
  un blessé, et l'encart « Infirmerie » donne les nouvelles de la semaine. L'intersaison soigne
  12 semaines.

### Évolution des joueurs

Chaque joueur du club a un âge et un potentiel (note maximale à son poste), tirés de la graine
(`packages/game/src/development.ts`).

- **À l'entraînement**, les jeunes progressent vite, les anciens peu, et la progression s'éteint
  à l'approche du potentiel (`growthFactor`).
- **À l'intersaison** (`offseason`), tout le monde prend un an : les moins de 26 ans progressent
  vers leur potentiel, le physique décline à partir de 29 ans, la technique à partir de 32, le
  mental s'affine jusqu'à 33. La condition repart à neuf.
- **Retraites** à partir de 33 ans (15 %, puis +20 % par an, toujours à 38). Chaque retraité est
  remplacé, poste pour poste, par un jeune de 17 à 19 ans du centre de formation, au niveau du club
  et avec de la marge. La composition est refaite si un titulaire est parti.
- **La note du club suit son effectif** d'une saison à l'autre (`squadRating`), au lieu de la
  dérive générique des autres clubs. Le bilan de fin de saison liste retraites, arrivées, progrès
  et déclins.

## Monde de jeu (`@vbm/game`)

La page `/monde` génère toute la pyramide française et fait jouer des saisons : 10 niveaux, de la
Départementale 2 à la Pro A, pour les 101 départements, avec des clubs fictifs. L'Outre-mer a ses
propres championnats, jusqu'à la Prénationale, sans accès au national.

| Niveau               | Territoire                        | Format                                       |
| -------------------- | --------------------------------- | -------------------------------------------- |
| D2, D1               | Département                       | 1 poule de 10                                |
| R2, R1, Prénationale | Région (13 en métropole, 5 DROM)  | 1 poule de 12                                |
| Nationale 3          | 8 poules géographiques            | 12 par poule, 2 descentes (RPE FFVB)         |
| Nationale 2          | 4 poules (2 poules de N3 chacune) | 12 par poule, 2 descentes                    |
| Nationale Élite      | France                            | 14 (masculin, 3 descentes), 12 (féminin)     |
| Pro B, Pro A         | France                            | 14 (Pro B féminine : 12, équivalent Élite A) |

Environ 2 850 clubs par genre (un genre par carrière). Un club ne porte qu'une note de niveau : son
effectif se génère à la demande depuis la graine (`clubTeam`). Les poules suivies de près sont jouées
point par point par le moteur, les autres avec un résultat rapide calé sur la courbe du moteur
(probabilité de gagner un set selon l'écart de niveau). Une saison complète (environ 27 000 matchs)
se joue en 0,6 s, la génération du monde prend 0,35 s.

En fin de saison, la pyramide est traitée du haut vers le bas : chaque poule renvoie ses derniers
vers la poule inférieure de leur département, puis se complète avec les meilleurs des poules qui
l'alimentent (les premiers, puis les deuxièmes...). Les poules gardent ainsi leur taille. Les formats
sont regroupés dans `packages/game/src/pyramid.ts`.

Au lieu du monde fictif, on peut importer sa propre base de clubs en CSV (par exemple les vrais clubs
de France, pour un usage personnel) : voir [docs/import-clubs.md](docs/import-clubs.md).

## Déploiement

L'appli tourne sur un VPS dans Docker, derrière nginx (HTTPS Let's Encrypt via certbot), et se redéploie à chaque CI verte sur `main`. Mise en place pas à pas : [docs/deploiement.md](docs/deploiement.md).

## Feuille de route

| Phase | Contenu                       |
| ----- | ----------------------------- |
| 0     | Fondations (ce dépôt)         |
| 1     | Moteur de match et calibrage  |
| 2     | Prototype web avec vue 2D     |
| 3     | MVP : une saison complète     |
| 4     | Version 1, dont l'éditeur     |
| 5     | Ligues entre amis sur serveur |
