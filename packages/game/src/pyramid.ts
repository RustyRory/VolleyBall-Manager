import type { Gender } from '@vbm/engine';

/**
 * Pyramide des championnats, de la Départementale 2 à la Pro A.
 *
 * Les formats nationaux suivent les règlements FFVB 2026-2027 (RPE N3, N2, Élite), simplifiés :
 * une poule fixe par niveau régional et départemental, des poules nationales géographiques
 * stables d'une saison à l'autre. Les valeurs sont regroupées ici pour être corrigées facilement.
 */

export type LevelId = 'D2' | 'D1' | 'R2' | 'R1' | 'PN' | 'N3' | 'N2' | 'ELITE' | 'PROB' | 'PROA';

export type Scope = 'department' | 'region' | 'national';

export interface LevelFormat {
  /** Nombre de poules (niveaux nationaux uniquement ; ailleurs, une poule par territoire). */
  pools: number;
  teamsPerPool: number;
  /** Équipes reléguées par poule en fin de saison (avant ajustement à la taille des poules). */
  relegated: number;
}

export interface LevelDef {
  id: LevelId;
  /** 1 = Départementale 2, 10 = Pro A. */
  rank: number;
  name: string;
  short: string;
  scope: Scope;
  /** Niveau moyen des clubs, sur l'échelle 1-20 du moteur. */
  strength: number;
  format: Record<Gender, LevelFormat>;
}

const same = (format: LevelFormat): Record<Gender, LevelFormat> => ({
  male: format,
  female: format,
});

export const LEVELS: readonly LevelDef[] = [
  {
    id: 'D2',
    rank: 1,
    name: 'Départementale 2',
    short: 'D2',
    scope: 'department',
    strength: 4.5,
    format: same({ pools: 1, teamsPerPool: 10, relegated: 0 }),
  },
  {
    id: 'D1',
    rank: 2,
    name: 'Départementale 1',
    short: 'D1',
    scope: 'department',
    strength: 5.5,
    format: same({ pools: 1, teamsPerPool: 10, relegated: 2 }),
  },
  {
    id: 'R2',
    rank: 3,
    name: 'Régionale 2',
    short: 'R2',
    scope: 'region',
    strength: 6.5,
    format: same({ pools: 1, teamsPerPool: 12, relegated: 2 }),
  },
  {
    id: 'R1',
    rank: 4,
    name: 'Régionale 1',
    short: 'R1',
    scope: 'region',
    strength: 7.5,
    format: same({ pools: 1, teamsPerPool: 12, relegated: 2 }),
  },
  {
    id: 'PN',
    rank: 5,
    name: 'Prénationale',
    short: 'PN',
    scope: 'region',
    strength: 8.5,
    format: same({ pools: 1, teamsPerPool: 12, relegated: 2 }),
  },
  {
    // RPE N3 2026-27 : 8 poules de 12, le premier de chaque poule monte en N2.
    id: 'N3',
    rank: 6,
    name: 'Nationale 3',
    short: 'N3',
    scope: 'national',
    strength: 9.5,
    format: same({ pools: 8, teamsPerPool: 12, relegated: 2 }),
  },
  {
    // RPE N2 2026-27 : 4 poules de 12.
    id: 'N2',
    rank: 7,
    name: 'Nationale 2',
    short: 'N2',
    scope: 'national',
    strength: 10.5,
    format: same({ pools: 4, teamsPerPool: 12, relegated: 2 }),
  },
  {
    // Élite masculine : 1 poule de 14, 3 descentes. Élite féminine : poule B de 12, 2 descentes.
    id: 'ELITE',
    rank: 8,
    name: 'Nationale Élite',
    short: 'Élite',
    scope: 'national',
    strength: 11.5,
    format: {
      male: { pools: 1, teamsPerPool: 14, relegated: 3 },
      female: { pools: 1, teamsPerPool: 12, relegated: 2 },
    },
  },
  {
    // Ligue B masculine ; en féminin, l'équivalent est la poule A de l'Élite.
    id: 'PROB',
    rank: 9,
    name: 'Pro B',
    short: 'Pro B',
    scope: 'national',
    strength: 12.75,
    format: {
      male: { pools: 1, teamsPerPool: 14, relegated: 1 },
      female: { pools: 1, teamsPerPool: 12, relegated: 1 },
    },
  },
  {
    id: 'PROA',
    rank: 10,
    name: 'Pro A',
    short: 'Pro A',
    scope: 'national',
    strength: 14.5,
    format: same({ pools: 1, teamsPerPool: 14, relegated: 1 }),
  },
];

export function level(id: LevelId): LevelDef {
  const def = LEVELS.find((l) => l.id === id);
  if (!def) throw new Error(`Niveau inconnu : ${id}`);
  return def;
}

/** Niveau immédiatement supérieur, ou undefined pour la Pro A. */
export function levelAbove(id: LevelId): LevelId | undefined {
  return LEVELS.find((l) => l.rank === level(id).rank + 1)?.id;
}

/**
 * Poules géographiques de Nationale 3 (8) : chaque région de métropole en alimente une.
 * Les poules de N2 regroupent deux poules de N3.
 */
export const N3_POOLS: readonly (readonly string[])[] = [
  ['HDF'],
  ['NOR', 'BRE'],
  ['IDF'],
  ['GES'],
  ['PDL', 'CVL'],
  ['BFC', 'ARA'],
  ['NAQ', 'OCC'],
  ['PAC', 'COR'],
];

/** Poule de N2 (0-3) de chaque poule de N3 (0-7). */
export const N2_OF_N3: readonly number[] = [0, 1, 0, 2, 1, 2, 3, 3];

/** Retrait de niveau des championnats d'Outre-mer, plus petits. */
export const OVERSEAS_STRENGTH_OFFSET = -0.5;
