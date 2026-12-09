# Importer une base de clubs

Le jeu est livré avec un monde fictif. Pour jouer avec d'autres clubs, par exemple les vrais clubs de
France, on prépare un fichier CSV et on le charge sur la page `/monde` (« Importer un fichier de
clubs »). Le fichier est lu dans le navigateur : il n'est envoyé nulle part.

## Ne pas publier de base réelle

Les noms de clubs peuvent être des marques, et les données de la FFVB ne sont pas publiées sous une
licence de réutilisation. Une base de vrais clubs reste donc un fichier personnel :

- la ranger dans `donnees-privees/` ou la nommer `*.clubs.csv` : ces fichiers sont ignorés par git ;
- ne pas la joindre au jeu ni la publier ;
- pas de logos, et les joueurs restent fictifs même dans un vrai club (le nom d'une personne est protégé).

## Format

Une ligne par équipe, séparateur `;` (une virgule marche aussi), encodage UTF-8. Modèle :
[`modele-clubs.csv`](modele-clubs.csv), aussi téléchargeable depuis la page `/monde`.

| Colonne       | Obligatoire | Valeurs                                                               |
| ------------- | ----------- | --------------------------------------------------------------------- |
| `nom`         | oui         | Nom affiché. Une réserve s'écrit comme un club à part (« Club X 2 »). |
| `ville`       | non         | Ville du club.                                                        |
| `departement` | oui         | Code du département : `44`, `2A`, `974`. « 1 » est lu comme `01`.     |
| `genre`       | oui         | `M` ou `F` (`masculin`, `féminin` acceptés).                          |
| `niveau`      | oui         | `D2`, `D1`, `R2`, `R1`, `PN`, `N3`, `N2`, `Élite`, `Pro B`, `Pro A`.  |
| `note`        | non         | Niveau moyen de l'effectif, de 1 à 20. Vide : tiré selon la division. |

Les lignes vides ou qui commencent par `#` sont ignorées. Les lignes invalides sont écartées et listées
avec leur numéro dans le rapport d'import.

## Placement dans la pyramide

- Chaque équipe va dans la poule de son niveau pour son département : D1 et D2 par département, R2,
  R1 et Prénationale par région, N3 et N2 dans la poule géographique du jeu (`N3_POOLS` dans
  `packages/game/src/pyramid.ts`). La lettre de poule officielle n'est pas reprise, pour que les
  montées et relégations suivent la géographie du jeu.
- L'Outre-mer s'arrête à la Prénationale : une équipe d'Outre-mer en N3 ou au-dessus est refusée.
- Une poule trop pleine s'agrandit. Une poule incomplète est complétée par des clubs fictifs, sauf si
  on décoche l'option : le monde ne contient alors que les clubs importés.
- Les équipes de l'autre genre sont ignorées : une carrière se joue en masculin ou en féminin.

## Constituer le fichier

Le plus simple est un tableur : une feuille avec les six colonnes, remplie poule par poule à partir des
classements que l'on consulte (site de la ligue ou du comité, application de résultats FFVB), puis
« Enregistrer sous » CSV UTF-8 avec point-virgule.
