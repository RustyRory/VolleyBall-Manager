import {
  FEMALE_PROFILE,
  MALE_PROFILE,
  MatchRuleError,
  createRng,
  validateTactic,
} from '@vbm/engine';
import type { MatchSetup, PlayProfile, Score, Tactic, Team, TeamSide } from '@vbm/engine';
import { offseason, squadRating, withBios } from './development';
import type { PlayerChange } from './development';
import { healWeeks, injuryWeek, repairLineup } from './injuries';
import type { WeekReport } from './injuries';
import { DEFAULT_TRAINING, trainWeek } from './squad';
import type { TrainingPlan } from './squad';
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
  training: TrainingPlan;
  /**
   * Écart entre la note du club (échelle de génération) et celle de son effectif : la note du
   * club suit l'effectif d'une saison à l'autre.
   */
  ratingGap: number;
  /** Nouvelles de la dernière semaine : blessures, retours, changements de composition. */
  lastWeek?: WeekReport;
}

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
    training: DEFAULT_TRAINING,
    ratingGap: world.clubs[clubId]!.rating - squadRating(team),
  };
}

/** Met à niveau une sauvegarde d'une version précédente (sans effectif propre). */
export function upgradeCareer(career: Career): Career {
  const team = withBios(career.world.seed, career.team ?? clubTeam(career.world, career.clubId));
  return {
    ...career,
    team,
    training: career.training ?? DEFAULT_TRAINING,
    ratingGap: career.ratingGap ?? careerClub(career).rating - squadRating(team),
  };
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

export function setTraining(career: Career, training: TrainingPlan): Career {
  return { ...career, training };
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
export function playMyMatch(career: Career, result: { sets: Score; setScores: Score[] }): Career {
  const next = nextMatch(career);
  if (!next) return advanceRound(career);
  const leagueId = careerLeague(career).id;
  const recorded: MatchResult = { ...result, detailed: true };
  const fixtures = {
    ...career.season.fixtures,
    [leagueId]: career.season.fixtures[leagueId]!.map((f, i) =>
      i === next.index ? { ...f, result: recorded } : f,
    ),
  };
  return advanceRound({ ...career, season: { ...career.season, fixtures } });
}

/**
 * Joue la journée (le match du club compris, s'il n'a pas été joué en direct), puis la semaine
 * d'entraînement du club.
 */
export function advanceRound(career: Career): Career {
  if (seasonOver(career.season)) return career;
  const round = career.season.round;
  const season = playRound(career.world, career.season, {
    detailed: detailedLeagues(career),
    teams: { [career.clubId]: career.team },
  });
  const mine = (season.fixtures[careerLeague(career).id] ?? []).find(
    (f) => f.round === round && (f.home === career.clubId || f.away === career.clubId),
  );
  const won = mine?.result
    ? mine.home === career.clubId
      ? mine.result.sets.home > mine.result.sets.away
      : mine.result.sets.away > mine.result.sets.home
    : undefined;
  const { startingSix, libero } = career.team.tactic;
  const played = new Set<string>(mine ? [...startingSix, ...(libero ? [libero] : [])] : []);
  const rng = createRng(hashSeed(career.world.seed, season.year, round, 'semaine'));
  const trained = trainWeek(rng, career.team, { plan: career.training, played, won });
  const medical = injuryWeek(
    createRng(hashSeed(career.world.seed, season.year, round, 'blessures')),
    trained,
    { plan: career.training, played },
  );
  const { team, replaced } = repairLineup(medical.team);
  const lastWeek: WeekReport = {
    injured: medical.injured,
    recovered: medical.recovered,
    replaced,
  };
  return { ...career, season, team, lastWeek };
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
  return {
    ...career,
    world,
    // L'intersaison dure environ trois mois : les blessures courtes sont guéries.
    team: repairLineup(healWeeks(summer.team, 12)).team,
    lastWeek: { injured: [], recovered: [], replaced: [] },
    season: createSeason(world),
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
