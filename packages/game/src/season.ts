import {
  FEMALE_PROFILE,
  MALE_PROFILE,
  createRng,
  generateTeam,
  simulateMatch,
  standingPoints,
} from '@vbm/engine';
import type { Rng, Score, Team } from '@vbm/engine';
import type { World } from './world';

/**
 * Saison : calendrier aller-retour de chaque poule, journées, classements.
 *
 * Deux modes de simulation : le moteur point par point pour les poules suivies de près (celle du
 * joueur et ses voisines), un résultat rapide pour les autres. Le résultat rapide suit la même
 * courbe que le moteur : probabilité de gagner un set selon l'écart de niveau (voir calibrage).
 */

export interface MatchResult {
  sets: Score;
  setScores: Score[];
  /** Joué point par point par le moteur, ou résultat rapide. */
  detailed: boolean;
}

export interface Fixture {
  round: number;
  home: string;
  away: string;
  result?: MatchResult;
}

export interface Season {
  year: number;
  /** Prochaine journée à jouer (à partir de 1). */
  round: number;
  /** Nombre de journées de la plus longue poule. */
  rounds: number;
  fixtures: Record<string, Fixture[]>;
}

/** Hachage FNV-1a : graine stable tirée de plusieurs clés. */
export function hashSeed(...parts: (string | number)[]): number {
  let h = 0x811c9dc5;
  for (const char of parts.join('|')) {
    h ^= char.charCodeAt(0);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Calendrier aller-retour par la méthode du cercle (tables de Berger). */
export function roundRobin(clubs: readonly string[]): Fixture[] {
  const teams: (string | undefined)[] = [...clubs];
  if (teams.length % 2 === 1) teams.push(undefined);
  const n = teams.length;
  const half: Fixture[] = [];
  for (let r = 0; r < n - 1; r += 1) {
    for (let i = 0; i < n / 2; i += 1) {
      const a = teams[i];
      const b = teams[n - 1 - i];
      if (a === undefined || b === undefined) continue;
      // Alterne domicile et extérieur d'une journée à l'autre.
      const [home, away] = (r + i) % 2 === 0 ? [a, b] : [b, a];
      half.push({ round: r + 1, home, away });
    }
    teams.splice(1, 0, teams.pop());
  }
  const returnLeg = half.map((f) => ({ round: f.round + n - 1, home: f.away, away: f.home }));
  return [...half, ...returnLeg];
}

export function createSeason(world: World): Season {
  const fixtures: Record<string, Fixture[]> = {};
  let rounds = 0;
  for (const league of Object.values(world.leagues)) {
    const order = shuffle(createRng(hashSeed(world.seed, world.year, league.id)), league.clubs);
    fixtures[league.id] = roundRobin(order);
    rounds = Math.max(rounds, ...fixtures[league.id]!.map((f) => f.round));
  }
  return { year: world.year, round: 1, rounds, fixtures };
}

function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.next() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Pente de la probabilité de gagner un set selon l'écart de niveau, calée sur le moteur. */
export const SET_SLOPE = 1.15;

/** Probabilité que l'équipe de niveau `a` gagne un set contre l'équipe de niveau `b`. */
export function setWinProbability(a: number, b: number): number {
  return 1 / (1 + Math.exp(-SET_SLOPE * (a - b)));
}

/** Résultat rapide d'un match, sans le moteur : quelques microsecondes. */
export function quickMatch(rng: Rng, home: number, away: number): MatchResult {
  const p = setWinProbability(home, away);
  const sets: Score = { home: 0, away: 0 };
  const setScores: Score[] = [];
  while (sets.home < 3 && sets.away < 3) {
    const tieBreak = sets.home + sets.away === 4;
    const target = tieBreak ? 15 : 25;
    const homeWins = rng.chance(p);
    // Score du perdant : plus serré quand les équipes sont proches.
    const closeness = 1 - Math.abs(p - 0.5) * 2;
    let loser = Math.round(target * (0.55 + 0.33 * closeness) + (rng.next() - 0.5) * 6);
    loser = Math.max(0, Math.min(target + 3, loser));
    const winner = loser >= target - 1 ? loser + 2 : target;
    setScores.push(homeWins ? { home: winner, away: loser } : { home: loser, away: winner });
    if (homeWins) sets.home += 1;
    else sets.away += 1;
  }
  return { sets, setScores, detailed: false };
}

/** Effectif d'un club pour une saison, généré à la demande depuis la graine du monde. */
export function clubTeam(world: World, clubId: string): Team {
  const club = world.clubs[clubId];
  if (!club) throw new Error(`Club inconnu : ${clubId}`);
  const rng = createRng(hashSeed(world.seed, world.year, 'effectif', clubId));
  return generateTeam(rng, {
    id: club.id,
    name: club.name,
    gender: world.gender,
    level: club.rating,
  });
}

export interface PlayRoundOptions {
  /** Poules jouées point par point par le moteur. */
  detailed?: ReadonlySet<string>;
  /** Effectifs à utiliser à la place de ceux générés (le club du joueur). */
  teams?: Readonly<Record<string, Team>>;
}

/** Joue la prochaine journée dans toutes les poules. Retourne une nouvelle saison. */
export function playRound(world: World, season: Season, options: PlayRoundOptions = {}): Season {
  if (season.round > season.rounds) return season;
  const profile = world.gender === 'male' ? MALE_PROFILE : FEMALE_PROFILE;
  const fixtures: Record<string, Fixture[]> = {};
  for (const [leagueId, list] of Object.entries(season.fixtures)) {
    if (!list.some((f) => f.round === season.round)) {
      fixtures[leagueId] = list;
      continue;
    }
    const detailed = options.detailed?.has(leagueId) ?? false;
    fixtures[leagueId] = list.map((f, i) => {
      if (f.round !== season.round || f.result) return f;
      const seed = hashSeed(world.seed, season.year, leagueId, i);
      if (detailed) {
        const team = (id: string) => options.teams?.[id] ?? clubTeam(world, id);
        const match = simulateMatch({
          home: team(f.home),
          away: team(f.away),
          profile,
          seed,
        });
        return { ...f, result: { sets: match.sets, setScores: match.setScores, detailed: true } };
      }
      const home = world.clubs[f.home]!.rating;
      const away = world.clubs[f.away]!.rating;
      return { ...f, result: quickMatch(createRng(seed), home, away) };
    });
  }
  return { ...season, round: season.round + 1, fixtures };
}

export const seasonOver = (season: Season) => season.round > season.rounds;

export interface StandingRow {
  club: string;
  played: number;
  won: number;
  lost: number;
  points: number;
  setsFor: number;
  setsAgainst: number;
  pointsFor: number;
  pointsAgainst: number;
}

const ratio = (a: number, b: number) => (b === 0 ? (a === 0 ? 1 : Infinity) : a / b);

/** Classement d'une poule : points, victoires, quotient des sets puis des points. */
export function standings(world: World, season: Season, leagueId: string): StandingRow[] {
  const rows = new Map<string, StandingRow>();
  for (const club of world.leagues[leagueId]?.clubs ?? []) {
    rows.set(club, {
      club,
      played: 0,
      won: 0,
      lost: 0,
      points: 0,
      setsFor: 0,
      setsAgainst: 0,
      pointsFor: 0,
      pointsAgainst: 0,
    });
  }
  for (const f of season.fixtures[leagueId] ?? []) {
    if (!f.result) continue;
    const { sets, setScores } = f.result;
    const add = (id: string, setsFor: number, setsAgainst: number, side: 'home' | 'away') => {
      const row = rows.get(id);
      if (!row) return;
      row.played += 1;
      if (setsFor > setsAgainst) row.won += 1;
      else row.lost += 1;
      row.points += standingPoints(setsFor, setsAgainst);
      row.setsFor += setsFor;
      row.setsAgainst += setsAgainst;
      for (const s of setScores) {
        row.pointsFor += s[side];
        row.pointsAgainst += s[side === 'home' ? 'away' : 'home'];
      }
    };
    add(f.home, sets.home, sets.away, 'home');
    add(f.away, sets.away, sets.home, 'away');
  }
  return [...rows.values()].sort(
    (a, b) =>
      b.points - a.points ||
      b.won - a.won ||
      ratio(b.setsFor, b.setsAgainst) - ratio(a.setsFor, a.setsAgainst) ||
      ratio(b.pointsFor, b.pointsAgainst) - ratio(a.pointsFor, a.pointsAgainst) ||
      a.club.localeCompare(b.club),
  );
}
