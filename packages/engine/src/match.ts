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
import type {
  MatchEvent,
  MatchInstructions,
  MatchRules,
  PlayProfile,
  Role,
  Team,
  TeamSide,
  TimeoutTalk,
} from './types';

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
  const serving = side(state.serving);
  const receiving = side(other(state.serving));
  const { winner, attacks } = playRally(
    { rng, profile: state.profile, set: state.set, rally: state.rally, events: state.events },
    serving,
    receiving,
  );
  state.rngState = rng.state();
  for (const s of [serving, receiving])
    tire(state, s.side, new Set(s.court.map((c) => c.player.id)), attacks);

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

/** Fatigue gagnée par échange sur le terrain (un match en 4 sets : environ +25). */
export const RALLY_FATIGUE = 0.12;
/** Récupération par échange sur le banc. */
export const BENCH_RECOVERY = 0.08;

/**
 * Fatigue pendant le match : chaque échange use les joueurs sur le terrain (plus quand il est
 * long, moins avec de l'endurance), le banc récupère. Elle pèse sur tous les attributs.
 */
function tire(state: MatchState, team: TeamSide, onCourtIds: Set<string>, attacks: number): void {
  const length = 1 + 0.25 * Math.max(0, attacks - 1);
  state[team] = {
    ...state[team],
    players: state[team].players.map((p) => {
      const c = p.condition ?? { form: 10, fatigue: 0, morale: 10 };
      const playing = onCourtIds.has(p.id);
      if (!playing && c.fatigue === 0) return p;
      const stamina = Math.min(1.25, Math.max(0.75, 1.25 - p.attributes.stamina / 40));
      const fatigue = playing
        ? c.fatigue + RALLY_FATIGUE * length * stamina
        : c.fatigue - BENCH_RECOVERY;
      return {
        ...p,
        condition: { ...c, fatigue: Math.round(Math.min(100, Math.max(0, fatigue)) * 100) / 100 },
      };
    }),
  };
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

/** Effet d'un message de temps mort sur les joueurs sur le terrain, le temps du match. */
const TALK_EFFECT: Record<TimeoutTalk, { form: number; morale: number; fatigue: number }> = {
  calm: { form: 0, morale: 1.5, fatigue: -3 },
  fire: { form: 1.5, morale: -0.3, fatigue: -1 },
};

/**
 * Temps mort entre deux points (2 par set et par équipe selon les règles FIVB). Avec un message
 * de l'entraîneur, les joueurs sur le terrain en tirent un léger effet pour la suite du match.
 */
export function callTimeout(state: MatchState, team: TeamSide, talk?: TimeoutTalk): void {
  if (state.winner) throw new MatchRuleError('Le match est terminé');
  const teamState = state.teams[team];
  if (teamState.timeoutsUsed >= state.rules.timeoutsPerSet) {
    throw new MatchRuleError(
      `Plus de temps mort disponible (${state.rules.timeoutsPerSet} par set)`,
    );
  }
  teamState.timeoutsUsed += 1;
  if (talk) {
    const effect = TALK_EFFECT[talk];
    const onCourtIds = new Set(teamState.slots);
    const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x));
    state[team] = {
      ...state[team],
      players: state[team].players.map((p) => {
        if (!onCourtIds.has(p.id)) return p;
        const c = p.condition ?? { form: 10, fatigue: 0, morale: 10 };
        return {
          ...p,
          condition: {
            form: clamp(c.form + effect.form, 1, 20),
            morale: clamp(c.morale + effect.morale, 1, 20),
            fatigue: clamp(c.fatigue + effect.fatigue, 0, 100),
          },
        };
      }),
    };
  }
  state.events.push({ type: 'timeout', set: state.set, team, ...(talk ? { talk } : {}) });
}

/**
 * Change les consignes d'une équipe entre deux points : service, cible, répartition des
 * attaques, tempo, réception. La composition, elle, ne change que par remplacement.
 */
export function setInstructions(
  state: MatchState,
  team: TeamSide,
  instructions: MatchInstructions,
): void {
  if (state.winner) throw new MatchRuleError('Le match est terminé');
  const target = instructions.serveTarget;
  if (target?.kind === 'player' && !state[other(team)].players.some((p) => p.id === target.id)) {
    throw new MatchRuleError('La cible du service doit être un joueur adverse');
  }
  const dist = instructions.attackDistribution;
  if (dist && dist.outside + dist.middle + dist.opposite + dist.back <= 0) {
    throw new MatchRuleError('La répartition des attaques ne peut pas être nulle');
  }
  state[team] = { ...state[team], tactic: { ...state[team].tactic, ...instructions } };
}

/** Remplacement entre deux points, selon les règles du set en cours. */
export function makeSubstitution(
  state: MatchState,
  team: TeamSide,
  outId: string,
  inId: string,
  role?: Role,
): void {
  makeSubstitutions(state, team, [{ out: outId, in: inId, ...(role ? { role } : {}) }]);
}

/**
 * Plusieurs remplacements pendant le même arrêt de jeu (double changement) : tous passent, ou
 * aucun. Chacun compte dans la limite du set.
 */
export function makeSubstitutions(
  state: MatchState,
  team: TeamSide,
  changes: readonly { out: string; in: string; role?: Role }[],
): void {
  if (state.winner) throw new MatchRuleError('Le match est terminé');
  const current = state.teams[team];
  const before: TeamState = {
    ...current,
    slots: [...current.slots] as TeamState['slots'],
    roles: { ...current.roles },
    liberoReplaces: [...current.liberoReplaces],
    substitutions: current.substitutions.map((x) => ({ ...x })),
  };
  try {
    for (const c of changes)
      substitute(state[team], state.teams[team], c.out, c.in, state.rules, c.role);
  } catch (error) {
    state.teams[team] = before;
    throw error;
  }
  for (const c of changes) {
    state.events.push({ type: 'substitution', set: state.set, team, out: c.out, in: c.in });
  }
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
