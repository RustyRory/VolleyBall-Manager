import { createRng } from '@vbm/engine';
import type { Gender, Rng } from '@vbm/engine';
import { DEPARTMENTS, REGIONS } from './geography';
import type { Department } from './geography';
import { LEVELS, N2_OF_N3, N3_POOLS, OVERSEAS_STRENGTH_OFFSET, level } from './pyramid';
import type { LevelId } from './pyramid';
import { clubName } from './names';
import type { ImportedClub } from './import';

/**
 * Monde de jeu : toute la pyramide française, clubs fictifs générés à graine.
 *
 * Un club ne porte qu'une note (niveau moyen 1-20) : son effectif détaillé se génère à la demande
 * depuis la graine (`clubTeam`), ce qui garde le monde léger (environ 2 800 clubs par genre).
 */

export interface Club {
  id: string;
  name: string;
  department: string;
  region: string;
  /** Niveau moyen de l'effectif, sur l'échelle 1-20 du moteur. */
  rating: number;
  league: string;
  city?: string;
  /** Club généré par le jeu ou importé depuis un fichier (seuls ces derniers s'exportent). */
  source: 'generated' | 'imported';
}

export interface League {
  id: string;
  level: LevelId;
  name: string;
  /** Nombre d'équipes visé ; la poule la plus basse peut s'en écarter un peu. */
  size: number;
  /** Poule où montent les meilleurs, absente pour la Pro A et l'Outre-mer. */
  parent: string | undefined;
  region?: string;
  department?: string;
  clubs: string[];
}

export interface World {
  seed: number;
  gender: Gender;
  /** Année de début de la saison en cours (2027 pour 2027-2028). */
  year: number;
  clubs: Record<string, Club>;
  leagues: Record<string, League>;
}

const POOL_LETTERS = 'ABCDEFGH';

export const departmentOf = (code: string): Department => {
  const dep = DEPARTMENTS.find((d) => d.code === code);
  if (!dep) throw new Error(`Département inconnu : ${code}`);
  return dep;
};

const regionName = (code: string) => REGIONS.find((r) => r.code === code)?.name ?? code;
const isOverseas = (region: string) => REGIONS.find((r) => r.code === region)?.overseas ?? false;

/** Poule de N3 (0-7) d'une région de métropole, undefined en Outre-mer. */
export function n3PoolOf(region: string): number | undefined {
  const index = N3_POOLS.findIndex((regions) => regions.includes(region));
  return index < 0 ? undefined : index;
}

/**
 * Chaîne des championnats d'un territoire, du plus bas (D2) au plus haut. Un club monte et
 * descend toujours le long de la chaîne de son département.
 */
export function leagueChain(department: string): (string | undefined)[] {
  const dep = departmentOf(department);
  const n3 = n3PoolOf(dep.region);
  const national =
    n3 === undefined
      ? [undefined, undefined, undefined, undefined, undefined]
      : [`N3-${POOL_LETTERS[n3]}`, `N2-${POOL_LETTERS[N2_OF_N3[n3]!]}`, 'ELITE', 'PROB', 'PROA'];
  return [
    `D2-${dep.code}`,
    `D1-${dep.code}`,
    `R2-${dep.region}`,
    `R1-${dep.region}`,
    `PN-${dep.region}`,
    ...national,
  ];
}

/** Structure des championnats, sans les clubs. */
export function buildLeagues(gender: Gender): Record<string, League> {
  const leagues: Record<string, League> = {};
  const add = (league: Omit<League, 'clubs'>) => {
    leagues[league.id] = { ...league, clubs: [] };
  };
  const size = (id: LevelId) => level(id).format[gender].teamsPerPool;

  for (const dep of DEPARTMENTS) {
    for (const id of ['D2', 'D1'] as const) {
      add({
        id: `${id}-${dep.code}`,
        level: id,
        name: `${level(id).name} · ${dep.name}`,
        size: size(id),
        parent: id === 'D2' ? `D1-${dep.code}` : `R2-${dep.region}`,
        region: dep.region,
        department: dep.code,
      });
    }
  }
  for (const region of REGIONS) {
    const n3 = n3PoolOf(region.code);
    for (const id of ['R2', 'R1', 'PN'] as const) {
      const parent =
        id === 'R2'
          ? `R1-${region.code}`
          : id === 'R1'
            ? `PN-${region.code}`
            : n3 === undefined
              ? undefined
              : `N3-${POOL_LETTERS[n3]}`;
      add({
        id: `${id}-${region.code}`,
        level: id,
        name: `${level(id).name} · ${region.name}`,
        size: size(id),
        parent,
        region: region.code,
      });
    }
  }
  N3_POOLS.forEach((_, i) => {
    add({
      id: `N3-${POOL_LETTERS[i]}`,
      level: 'N3',
      name: `Nationale 3 · Poule ${POOL_LETTERS[i]}`,
      size: size('N3'),
      parent: `N2-${POOL_LETTERS[N2_OF_N3[i]!]}`,
    });
  });
  for (let i = 0; i < level('N2').format[gender].pools; i += 1) {
    add({
      id: `N2-${POOL_LETTERS[i]}`,
      level: 'N2',
      name: `Nationale 2 · Poule ${POOL_LETTERS[i]}`,
      size: size('N2'),
      parent: 'ELITE',
    });
  }
  add({
    id: 'ELITE',
    level: 'ELITE',
    name: 'Nationale Élite',
    size: size('ELITE'),
    parent: 'PROB',
  });
  add({ id: 'PROB', level: 'PROB', name: 'Pro B', size: size('PROB'), parent: 'PROA' });
  add({ id: 'PROA', level: 'PROA', name: 'Pro A', size: size('PROA'), parent: undefined });
  return leagues;
}

/** Championnats qui alimentent une poule (montées), du plus fort au plus faible niveau. */
export function feeders(world: Pick<World, 'leagues'>, leagueId: string): League[] {
  return Object.values(world.leagues).filter((l) => l.parent === leagueId);
}

/** Départements possibles pour un club d'un championnat donné. */
function departmentsFor(league: League): Department[] {
  if (league.department) return [departmentOf(league.department)];
  if (league.region) return DEPARTMENTS.filter((d) => d.region === league.region);
  const n3Pools =
    league.level === 'N3'
      ? [POOL_LETTERS.indexOf(league.id.slice(3))]
      : league.level === 'N2'
        ? N2_OF_N3.flatMap((n2, i) => (n2 === POOL_LETTERS.indexOf(league.id.slice(3)) ? [i] : []))
        : N3_POOLS.map((_, i) => i);
  const regions = n3Pools.flatMap((i) => N3_POOLS[i] ?? []);
  return DEPARTMENTS.filter((d) => regions.includes(d.region));
}

export function gaussian(rng: Rng, mean = 0, sd = 1): number {
  const u = 1 - rng.next();
  const v = rng.next();
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));

export function strengthOf(levelId: LevelId, region: string): number {
  return level(levelId).strength + (isOverseas(region) ? OVERSEAS_STRENGTH_OFFSET : 0);
}

/** Crée un club fictif dans un championnat. */
export function createClub(
  rng: Rng,
  world: Pick<World, 'clubs'>,
  league: League,
  usedNames: Set<string>,
): Club {
  const dep = rng.pick(departmentsFor(league));
  let name = clubName(rng);
  while (usedNames.has(name)) name = clubName(rng);
  usedNames.add(name);
  const id = `c${Object.keys(world.clubs).length + 1}`;
  const club: Club = {
    id,
    name,
    department: dep.code,
    region: dep.region,
    rating:
      Math.round(clamp(gaussian(rng, strengthOf(league.level, dep.region), 0.6), 1, 19) * 100) /
      100,
    league: league.id,
    source: 'generated',
  };
  world.clubs[id] = club;
  league.clubs.push(id);
  return club;
}

export interface WorldOptions {
  seed: number;
  gender: Gender;
  year?: number;
  /** Clubs importés d'un fichier ; ceux de l'autre genre sont ignorés. */
  clubs?: readonly ImportedClub[];
  /** Complète les poules avec des clubs fictifs (par défaut oui). */
  fillWithFictional?: boolean;
}

/**
 * Génère tout le monde : environ 2 800 clubs répartis sur les 10 niveaux. Les clubs importés
 * prennent leur place d'abord, dans la poule de leur département ; une poule trop pleine
 * s'agrandit, une poule incomplète se complète de clubs fictifs.
 */
export function generateWorld({
  seed,
  gender,
  year = 2027,
  clubs: imported = [],
  fillWithFictional = true,
}: WorldOptions): World {
  const rng = createRng(seed);
  const world: World = { seed, gender, year, clubs: {}, leagues: buildLeagues(gender) };
  const usedNames = new Set<string>();

  for (const entry of imported) {
    if (entry.gender !== gender) continue;
    const league = leagueFor(world, entry);
    if (!league) continue;
    const dep = departmentOf(entry.department);
    const id = `c${Object.keys(world.clubs).length + 1}`;
    world.clubs[id] = {
      id,
      name: entry.name,
      department: dep.code,
      region: dep.region,
      rating:
        entry.rating ??
        Math.round(clamp(gaussian(rng, strengthOf(league.level, dep.region), 0.6), 1, 19) * 100) /
          100,
      league: league.id,
      ...(entry.city ? { city: entry.city } : {}),
      source: 'imported',
    };
    league.clubs.push(id);
    usedNames.add(entry.name);
  }

  for (const league of Object.values(world.leagues)) {
    league.size = fillWithFictional
      ? Math.max(league.size, league.clubs.length)
      : league.clubs.length;
  }

  // Du plus haut niveau au plus bas : les clubs historiques des grandes villes prennent les noms en premier.
  const ordered = [...LEVELS].sort((a, b) => b.rank - a.rank);
  for (const def of ordered) {
    for (const league of Object.values(world.leagues)) {
      if (league.level !== def.id) continue;
      while (league.clubs.length < league.size) createClub(rng, world, league, usedNames);
    }
  }
  return world;
}

/** Poule d'un club importé : celle de son niveau dans la chaîne de son département. */
export function leagueFor(
  world: Pick<World, 'leagues'>,
  club: Pick<ImportedClub, 'department' | 'level'>,
): League | undefined {
  const id = leagueChain(club.department)[level(club.level).rank - 1];
  return id ? world.leagues[id] : undefined;
}

export const describeTerritory = (league: League): string =>
  league.department
    ? departmentOf(league.department).name
    : league.region
      ? regionName(league.region)
      : 'France';
