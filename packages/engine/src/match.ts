import {
  MatchRuleError,
  initialTeamState,
  onCourt,
  rotate,
  substitute,
  validateTactic,
} from './lineup';
import type { TeamState } from './lineup';
import { FIVB_RULES } from './profiles';
import { playRally } from './rally';
import type { RallySide } from './rally';
import { createRng } from './rng';
import { isMatchOver, isSetOver, isTieBreak } from './rules';
import type { MatchEvent, MatchRules, PlayProfile, Team, TeamSide } from './types';

export interface MatchSetup {
  home: Team;
  away: Team;
  profile: PlayProfile;
  rules?: MatchRules;
  seed: number;
}

export interface Score {
  home: number;
  away: number;
}

/**
 * État complet d'un match en cours. Objet simple et sérialisable : on peut le sauvegarder,
 * l'envoyer à un Web Worker et reprendre la simulation à l'identique (le PRNG y est inclus).
 */
export interface MatchState {
  home: Team;
  away: Team;
  profile: PlayProfile;
  rules: MatchRules;
  seed: number;
  rngState: number;
  /** Set en cours (à partir de 1). */
  set: number;
  score: Score;
  setsWon: Score;
  setScores: Score[];
  serving: TeamSide;
  /** Équipe qui a servi en premier au set 1 (tirage au sort). */
  firstServer: TeamSide;
  /** Numéro d'échange depuis le début du match. */
  rally: number;
  teams: Record<TeamSide, TeamState>;
  events: MatchEvent[];
  winner: TeamSide | undefined;
}

export const other = (side: TeamSide): TeamSide => (side === 'home' ? 'away' : 'home');

/** Prépare un match : vérifie les compositions, tire au sort le premier service, ouvre le set 1. */
export function createMatch(setup: MatchSetup): MatchState {
  validateTactic(setup.home);
  validateTactic(setup.away);
  const rng = createRng(setup.seed);
  const firstServer: TeamSide = rng.chance(0.5) ? 'home' : 'away';
  const state: MatchState = {
    home: setup.home,
    away: setup.away,
    profile: setup.profile,
    rules: setup.rules ?? FIVB_RULES,
    seed: setup.seed,
    rngState: rng.state(),
    set: 1,
    score: { home: 0, away: 0 },
    setsWon: { home: 0, away: 0 },
    setScores: [],
    serving: firstServer,
    firstServer,
    rally: 0,
    teams: { home: initialTeamState(setup.home), away: initialTeamState(setup.away) },
    events: [],
    winner: undefined,
  };
  state.events.push({ type: 'setStart', set: 1, servingTeam: firstServer });
  return state;
}

/**
 * Joue un point et met à jour l'état : score, rotation au side-out, fin de set et de match.
 * Retourne les événements produits par ce point.
 */
export function playPoint(state: MatchState): MatchEvent[] {
  if (state.winner) throw new MatchRuleError('Le match est terminé');
  const start = state.events.length;
  const rng = createRng(state.rngState);
  state.rally += 1;

  const side = (s: TeamSide): RallySide => ({
    side: s,
    team: state[s],
    court: onCourt(state[s], state.teams[s], s === state.serving, state.rules),
  });
  const { winner, attacks } = playRally(
    { rng, profile: state.profile, set: state.set, rally: state.rally, events: state.events },
    side(state.serving),
    side(other(state.serving)),
  );
  state.rngState = rng.state();

  state.score[winner] += 1;
  state.events.push({
    type: 'point',
    set: state.set,
    rally: state.rally,
    winner,
    score: { ...state.score },
    attacks,
  });
  if (winner !== state.serving) {
    // Side-out : l'équipe qui récupère le service tourne avant de servir.
    state.teams[winner].slots = rotate(state.teams[winner].slots);
    state.serving = winner;
  }

  if (isSetOver(state.score.home, state.score.away, state.set, state.rules)) {
    endSet(state, winner);
  }
  return state.events.slice(start);
}

function endSet(state: MatchState, winner: TeamSide): void {
  state.events.push({ type: 'setEnd', set: state.set, winner, score: { ...state.score } });
  state.setScores.push({ ...state.score });
  state.setsWon[winner] += 1;
  if (isMatchOver(state.setsWon.home, state.setsWon.away, state.rules)) {
    state.winner = winner;
    state.events.push({ type: 'matchEnd', winner, sets: { ...state.setsWon } });
    return;
  }

  state.set += 1;
  state.score = { home: 0, away: 0 };
  state.teams = { home: initialTeamState(state.home), away: initialTeamState(state.away) };
  if (isTieBreak(state.set, state.rules)) {
    // Nouveau tirage au sort avant le tie-break.
    const rng = createRng(state.rngState);
    state.serving = rng.chance(0.5) ? 'home' : 'away';
    state.rngState = rng.state();
  } else {
    // Le premier service alterne d'un set à l'autre.
    state.serving = state.set % 2 === 1 ? state.firstServer : other(state.firstServer);
  }
  state.events.push({ type: 'setStart', set: state.set, servingTeam: state.serving });
}

/** Temps mort entre deux points (2 par set et par équipe selon les règles FIVB). */
export function callTimeout(state: MatchState, team: TeamSide): void {
  if (state.winner) throw new MatchRuleError('Le match est terminé');
  const teamState = state.teams[team];
  if (teamState.timeoutsUsed >= state.rules.timeoutsPerSet) {
    throw new MatchRuleError(
      `Plus de temps mort disponible (${state.rules.timeoutsPerSet} par set)`,
    );
  }
  teamState.timeoutsUsed += 1;
  state.events.push({ type: 'timeout', set: state.set, team });
}

/** Remplacement entre deux points, selon les règles du set en cours. */
export function makeSubstitution(
  state: MatchState,
  team: TeamSide,
  outId: string,
  inId: string,
): void {
  if (state.winner) throw new MatchRuleError('Le match est terminé');
  substitute(state[team], state.teams[team], outId, inId, state.rules);
  state.events.push({ type: 'substitution', set: state.set, team, out: outId, in: inId });
}

export interface MatchResult {
  winner: TeamSide;
  sets: Score;
  setScores: Score[];
  events: MatchEvent[];
}

/** Simule un match complet sans intervention : même graine et mêmes équipes, même match. */
export function simulateMatch(setup: MatchSetup): MatchResult {
  const state = createMatch(setup);
  while (!state.winner) playPoint(state);
  return {
    winner: state.winner,
    sets: state.setsWon,
    setScores: state.setScores,
    events: state.events,
  };
}
