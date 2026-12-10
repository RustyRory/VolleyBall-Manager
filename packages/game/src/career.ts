import {
  FEMALE_PROFILE,
  MALE_PROFILE,
  MatchRuleError,
  createRng,
  simulateMatch,
  validateTactic,
} from '@vbm/engine';
import type {
  MatchEvent,
  MatchSetup,
  PlayProfile,
  Score,
  Tactic,
  Team,
  TeamSide,
} from '@vbm/engine';
import { addMatchStats, ratingSnapshot, seasonLines } from './player-stats';
import type { PlayerSeasonLine, PlayerSeasonStats } from './player-stats';
import { offseason, squadRating, withBios } from './development';
import type { PlayerChange } from './development';
import { healWeeks, injuryWeek, repairLineup } from './injuries';
import type { WeekReport } from './injuries';
import { DEFAULT_SCHEDULE, MATCH_DAY, trainDay, trainingRisk, weekend } from './schedule';
import type { Session, WeekSchedule } from './schedule';
import type { TechnicalFocus } from './squad';
import { endSeason } from './promotion';
import type { Move } from './promotion';
import { level } from './pyramid';
import { clamp } from './world';
import { clubTeam, createSeason, hashSeed, playRound, seasonOver, standings } from './season';
import type { Fixture, MatchResult, Season } from './season';
import type { World } from './world';

/**
 * Carrière : un club dirigé par le joueur dans le monde, saison après saison.
 * Tout l'état tient dans un objet sérialisable, sauvegardé tel quel dans le navigateur.
 */

export interface SeasonSummary {
  year: number;
  league: string;
  leagueName: string;
  position: number;
  teams: number;
  points: number;
  won: number;
  lost: number;
  outcome: 'up' | 'down' | 'stay';
  /** Division de la saison suivante. */
  nextLeagueName: string;
  /** Intersaison du club : retraites, jeunes formés au club, évolution des joueurs restés. */
  retired?: PlayerChange[];
  arrivals?: PlayerChange[];
  changes?: PlayerChange[];
}

export interface Career {
  id: string;
  clubId: string;
  world: World;
  season: Season;
  history: SeasonSummary[];
  /** Mouvements de la dernière intersaison (pour le bilan affiché au joueur). */
  lastMoves: Move[];
  /** Effectif du club, conservé d'un match à l'autre : il s'entraîne et se fatigue. */
  team: Team;
  /** Semaine type : séances du lundi au vendredi et discours d'entraînement. */
  schedule: WeekSchedule;
  /** Joueurs dispensés d'entraînement, jusqu'à nouvel ordre. */
  excused: string[];
  /** Jour de la semaine en cours (0 = lundi, 5 = samedi, jour de match). */
  day: number;
  /**
   * Écart entre la note du club (échelle de génération) et celle de son effectif : la note du
   * club suit l'effectif d'une saison à l'autre.
   */
  ratingGap: number;
  /** Nouvelles de la dernière semaine : blessures, retours, changements de composition. */
  lastWeek?: WeekReport;
  /**
   * Semaines de préparation avant la reprise du championnat (0 = championnat en cours). La
   * saison commence à l'intersaison : on s'entraîne plusieurs semaines avant la 1re journée.
   */
  preseason: number;
  /** Statistiques de la saison en cours, par joueur du club. */
  seasonStats: Record<string, PlayerSeasonStats>;
  /** Saisons passées au club, par joueur (fiches joueurs). */
  playerHistory: Record<string, PlayerSeasonLine[]>;
  /** Note de chaque joueur au début de la saison, pour sa progression. */
  seasonStartRatings: Record<string, number>;
}

/** Durée de la préparation : du premier lundi d'août à la reprise, le dernier week-end de septembre. */
export const PRESEASON_WEEKS = 7;

export function createCareer(id: string, world: World, clubId: string): Career {
  if (!world.clubs[clubId]) throw new Error(`Club inconnu : ${clubId}`);
  const team = withBios(world.seed, clubTeam(world, clubId));
  return {
    id,
    clubId,
    world,
    season: createSeason(world),
    history: [],
    lastMoves: [],
    team,
    schedule: DEFAULT_SCHEDULE,
    excused: [],
    day: 0,
    ratingGap: world.clubs[clubId]!.rating - squadRating(team),
    preseason: PRESEASON_WEEKS,
    seasonStats: {},
    playerHistory: {},
    seasonStartRatings: ratingSnapshot(team),
  };
}

/** En préparation d'avant-saison : pas encore de match de championnat. */
export function inPreseason(career: Career): boolean {
  return career.preseason > 0;
}

/**
 * Semaine en cours, comptée par rapport à la 1re journée : 1 pour la semaine de la 1re journée,
 * 0 pour la dernière semaine de préparation, -6 pour la première (avec 7 semaines).
 */
export function currentWeek(career: Career): number {
  return career.season.round - career.preseason;
}

/** Met à niveau une sauvegarde d'une version précédente (sans effectif propre). */
export function upgradeCareer(career: Career): Career {
  const team = withBios(career.world.seed, career.team ?? clubTeam(career.world, career.clubId));
  return {
    ...career,
    team,
    schedule: career.schedule ?? scheduleFromLegacy(career),
    excused: career.excused ?? [],
    day: career.day ?? 0,
    preseason: career.preseason ?? 0,
    seasonStats: career.seasonStats ?? {},
    playerHistory: career.playerHistory ?? {},
    seasonStartRatings: career.seasonStartRatings ?? ratingSnapshot(team),
    ratingGap: career.ratingGap ?? careerClub(career).rating - squadRating(team),
  };
}

/** Anciennes sauvegardes : un thème unique devient deux séances par semaine. */
function scheduleFromLegacy(career: Career): WeekSchedule {
  const legacy = (career as { training?: { focus: string; intensity: string } }).training;
  if (!legacy) return DEFAULT_SCHEDULE;
  const intensity = legacy.intensity as Session['intensity'];
  const session: Session | null =
    legacy.focus === 'rest'
      ? { kind: 'recovery', intensity: 'light' }
      : legacy.focus === 'physical'
        ? { kind: 'physical', intensity }
        : { kind: 'technical', focus: legacy.focus as TechnicalFocus, intensity };
  return { sessions: [null, session, null, session, null], talk: 'none' };
}

/** Change la tactique du club. Lève une erreur si la composition est invalide. */
export function setTactic(career: Career, tactic: Tactic): Career {
  const team = { ...career.team, tactic };
  validateTactic(team);
  for (const id of [...tactic.startingSix, ...(tactic.libero ? [tactic.libero] : [])]) {
    const player = team.players.find((p) => p.id === id);
    if (player?.injury) {
      throw new MatchRuleError(`${player.name} est blessé (${player.injury.label.toLowerCase()})`);
    }
  }
  return { ...career, team };
}

export function setSchedule(career: Career, schedule: WeekSchedule): Career {
  if (schedule.sessions.length !== MATCH_DAY) throw new Error('Une semaine compte cinq jours');
  return { ...career, schedule };
}

/** Dispense un joueur d'entraînement, ou le fait revenir. */
export function setExcused(career: Career, playerId: string, excused: boolean): Career {
  const others = career.excused.filter((id) => id !== playerId);
  return { ...career, excused: excused ? [...others, playerId] : others };
}

export const careerClub = (career: Career) => career.world.clubs[career.clubId]!;
export const careerLeague = (career: Career) => career.world.leagues[careerClub(career).league]!;

export const profileOf = (world: World): PlayProfile =>
  world.gender === 'male' ? MALE_PROFILE : FEMALE_PROFILE;

/** Poules jouées point par point : celle du club et celle du dessus (enjeu de montée). */
export function detailedLeagues(career: Career): Set<string> {
  const league = careerLeague(career);
  return new Set([league.id, ...(league.parent ? [league.parent] : [])]);
}

export interface NextMatch {
  fixture: Fixture;
  /** Position du match dans la liste des rencontres de la poule. */
  index: number;
  side: TeamSide;
  opponent: string;
}

/** Match du club pour la journée en cours, s'il en a un. */
export function nextMatch(career: Career): NextMatch | undefined {
  if (inPreseason(career)) return undefined;
  const { season } = career;
  const league = careerLeague(career);
  const list = season.fixtures[league.id] ?? [];
  const index = list.findIndex(
    (f) =>
      f.round === season.round &&
      !f.result &&
      (f.home === career.clubId || f.away === career.clubId),
  );
  const fixture = list[index];
  if (!fixture) return undefined;
  const side: TeamSide = fixture.home === career.clubId ? 'home' : 'away';
  return { fixture, index, side, opponent: side === 'home' ? fixture.away : fixture.home };
}

/** Préparation du match en direct : mêmes effectifs et même graine que la simulation. */
export function matchSetup(career: Career, next: NextMatch): MatchSetup {
  const { world, season } = career;
  const team = (id: string) => (id === career.clubId ? career.team : clubTeam(world, id));
  return {
    home: team(next.fixture.home),
    away: team(next.fixture.away),
    profile: profileOf(world),
    seed: hashSeed(world.seed, season.year, careerLeague(career).id, next.index),
  };
}

/** Enregistre le résultat du match joué par le joueur, puis joue le reste de la journée. */
export function playMyMatch(
  current: Career,
  result: { sets: Score; setScores: Score[]; events?: readonly MatchEvent[] },
): Career {
  // Le match se joue le samedi : les séances restantes de la semaine passent d'abord.
  const career = advanceToMatchDay(current);
  const next = nextMatch(career);
  if (!next) return advanceRound(career);
  const leagueId = careerLeague(career).id;
  const recorded: MatchResult = { sets: result.sets, setScores: result.setScores, detailed: true };
  const fixtures = {
    ...career.season.fixtures,
    [leagueId]: career.season.fixtures[leagueId]!.map((f, i) =>
      i === next.index ? { ...f, result: recorded } : f,
    ),
  };
  return playMatchDay(
    { ...career, season: { ...career.season, fixtures } },
    {
      index: next.index,
      side: next.side,
      events: result.events,
    },
  );
}

/** Avance d'un jour : séance du jour, ou, le samedi, la journée de championnat. */
export function advanceDay(career: Career): Career {
  if (seasonOver(career.season)) return career;
  if (career.day >= MATCH_DAY) return playMatchDay(career);
  const { season } = career;
  const week = currentWeek(career);
  const rng = createRng(hashSeed(career.world.seed, season.year, week, 'jour', career.day));
  const team = trainDay(rng, career.team, {
    session: career.schedule.sessions[career.day] ?? null,
    excused: new Set(career.excused),
    talk: career.schedule.talk,
    weekStart: career.day === 0,
  });
  return { ...career, team, day: career.day + 1 };
}

/** Avance jusqu'au samedi, en suivant les séances prévues. */
export function advanceToMatchDay(career: Career): Career {
  let c = career;
  while (c.day < MATCH_DAY && !seasonOver(c.season)) c = advanceDay(c);
  return c;
}

/**
 * Joue la journée (le match du club compris, s'il n'a pas été joué en direct), puis le week-end.
 * En préparation, termine simplement la semaine d'entraînement.
 */
export function advanceRound(career: Career): Career {
  return playMatchDay(advanceToMatchDay(career));
}

/** Enchaîne les semaines de préparation restantes, jusqu'à la semaine de la 1re journée. */
export function skipPreseason(career: Career): Career {
  let c = career;
  while (inPreseason(c)) c = advanceRound(c);
  return c;
}

/** Le match du club de la journée, avant qu'il soit joué (ou déjà joué en direct). */
function myFixture(career: Career): { index: number; side: TeamSide } | undefined {
  const list = career.season.fixtures[careerLeague(career).id] ?? [];
  const index = list.findIndex(
    (f) =>
      f.round === career.season.round && (f.home === career.clubId || f.away === career.clubId),
  );
  const f = list[index];
  if (!f) return undefined;
  return { index, side: f.home === career.clubId ? 'home' : 'away' };
}

function playMatchDay(
  career: Career,
  live?: { index: number; side: TeamSide; events: readonly MatchEvent[] | undefined },
): Career {
  if (seasonOver(career.season)) return career;
  // Journal du match du club, pour les statistiques des joueurs : celui du match en direct, ou
  // la même simulation que la journée (même graine, mêmes effectifs).
  const fixture = inPreseason(career) ? undefined : (live ?? myFixture(career));
  let events = live?.events;
  if (fixture && !events) {
    const f = career.season.fixtures[careerLeague(career).id]![fixture.index]!;
    const opponent = fixture.side === 'home' ? f.away : f.home;
    events = simulateMatch(
      matchSetup(career, { fixture: f, index: fixture.index, side: fixture.side, opponent }),
    ).events;
  }
  const seasonStats =
    fixture && events
      ? addMatchStats(career.seasonStats, career.team, fixture.side, events)
      : career.seasonStats;
  const round = career.season.round;
  const preseason = inPreseason(career);
  const week = currentWeek(career);
  // En préparation, le samedi n'a pas de match : le week-end passe, et la semaine suivante.
  const season = preseason
    ? career.season
    : playRound(career.world, career.season, {
        detailed: detailedLeagues(career),
        teams: { [career.clubId]: career.team },
      });
  const mine = preseason
    ? undefined
    : (season.fixtures[careerLeague(career).id] ?? []).find(
        (f) => f.round === round && (f.home === career.clubId || f.away === career.clubId),
      );
  const won = mine?.result
    ? mine.home === career.clubId
      ? mine.result.sets.home > mine.result.sets.away
      : mine.result.sets.away > mine.result.sets.home
    : undefined;
  const { startingSix, libero } = career.team.tactic;
  const played = new Set<string>(mine ? [...startingSix, ...(libero ? [libero] : [])] : []);
  const rested = weekend(
    createRng(hashSeed(career.world.seed, season.year, week, 'semaine')),
    career.team,
    { played, won },
  );
  const excused = new Set(career.excused);
  const medical = injuryWeek(
    createRng(hashSeed(career.world.seed, season.year, week, 'blessures')),
    rested,
    { trainingRisk: (p) => trainingRisk(career.schedule, excused.has(p.id)), played },
  );
  const { team, replaced } = repairLineup(medical.team);
  const lastWeek: WeekReport = {
    injured: medical.injured,
    recovered: medical.recovered,
    replaced,
  };
  return {
    ...career,
    season,
    team,
    lastWeek,
    seasonStats,
    day: 0,
    preseason: Math.max(0, career.preseason - (preseason ? 1 : 0)),
  };
}

/** Clôt la saison : bilan du club, montées et relégations, nouvelle saison. */
export function finishSeason(career: Career): Career {
  if (!seasonOver(career.season)) return career;
  const league = careerLeague(career);
  const table = standings(career.world, career.season, league.id);
  const position = table.findIndex((r) => r.club === career.clubId);
  const row = table[position]!;
  const end = endSeason(career.world, career.season);
  const nextLeague = end.world.leagues[end.world.clubs[career.clubId]!.league]!;
  const move = end.moves.find((m) => m.club === career.clubId);
  const summer = offseason(career.team, {
    seed: career.world.seed,
    year: career.season.year,
    gender: career.world.gender,
    clubLevel: careerClub(career).rating,
  });
  // La note du club suit son effectif, au lieu de la dérive générique de l'intersaison.
  const club = end.world.clubs[career.clubId]!;
  const rating =
    Math.round(clamp(squadRating(summer.team) + career.ratingGap, 1, 19.5) * 100) / 100;
  const world = { ...end.world, clubs: { ...end.world.clubs, [club.id]: { ...club, rating } } };
  const summary: SeasonSummary = {
    year: career.season.year,
    league: league.id,
    leagueName: league.name,
    position: position + 1,
    teams: table.length,
    points: row.points,
    won: row.won,
    lost: row.lost,
    outcome: move?.kind ?? 'stay',
    nextLeagueName: nextLeague.name,
    retired: summer.retired,
    arrivals: summer.arrivals,
    changes: summer.changes,
  };
  const lines = seasonLines(career.team, career.seasonStats, career.season.year, league.name);
  const playerHistory = { ...career.playerHistory };
  for (const [id, line] of Object.entries(lines)) {
    playerHistory[id] = [...(playerHistory[id] ?? []), line];
  }
  const team = repairLineup(healWeeks(summer.team, 12)).team;
  return {
    ...career,
    world,
    // L'intersaison dure environ trois mois : les blessures courtes sont guéries.
    team,
    seasonStats: {},
    playerHistory,
    seasonStartRatings: ratingSnapshot(team),
    lastWeek: { injured: [], recovered: [], replaced: [] },
    day: 0,
    season: createSeason(world),
    preseason: PRESEASON_WEEKS,
    history: [...career.history, summary],
    lastMoves: end.moves,
  };
}

/** Résumé court pour la liste des sauvegardes. */
export function careerLabel(career: Career): string {
  const club = careerClub(career);
  const league = careerLeague(career);
  return `${club.name} · ${level(league.level).short} · ${career.season.year}-${career.season.year + 1}`;
}
