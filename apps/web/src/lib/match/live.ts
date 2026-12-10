import {
  MatchRuleError,
  callTimeout,
  createMatch,
  eligibleSubstitutes,
  isFrontRow,
  makeSubstitutions,
  overallRating,
  playPoint,
  setInstructions,
} from '@vbm/engine';
import type {
  MatchEvent,
  MatchInstructions,
  MatchSetup,
  MatchState,
  Role,
  TeamSide,
  TimeoutTalk,
} from '@vbm/engine';
import { courtSnapshot } from '@vbm/match-view';
import type { CourtSnapshot } from '@vbm/match-view';

/**
 * Match en direct côté interface : un réducteur pur autour du moteur.
 *
 * Le moteur modifie l'état qu'on lui passe ; ici chaque action travaille sur une copie, ce qui
 * garde le réducteur pur (React peut le rejouer) et laisse l'état précédent intact.
 * L'équipe du joueur est toujours `home`, l'adversaire `away` est dirigé par une IA simple.
 */

/** Côté du joueur par défaut (match amical). En carrière, il joue aussi à l'extérieur. */
export const PLAYER_SIDE: TeamSide = 'home';
export const AI_SIDE: TeamSide = 'away';
const otherSide = (side: TeamSide): TeamSide => (side === 'home' ? 'away' : 'home');

export interface LiveMatch {
  match: MatchState;
  /** Équipe dirigée par le joueur ; l'autre est dirigée par l'IA. */
  playerSide: TeamSide;
  /** Dernière décision refusée par le règlement, affichée à l'écran. */
  error: string | undefined;
  /**
   * Dernier point joué, pour la vue 2D : qui était où au service, ce qui s'est passé, et l'état
   * d'avant (affiché tant que l'animation n'a pas montré la fin de l'échange).
   */
  lastRally: { court: CourtSnapshot; events: MatchEvent[]; before: MatchState } | undefined;
}

export type LiveAction =
  | { type: 'point' }
  | { type: 'finish' }
  /** Joue jusqu'à la fin du set en cours. */
  | { type: 'set' }
  | { type: 'timeout'; talk?: TimeoutTalk }
  | { type: 'instructions'; instructions: MatchInstructions }
  | { type: 'substitution'; out: string; in: string }
  /** Plusieurs remplacements au même arrêt de jeu (double changement). */
  | { type: 'substitutions'; changes: SubstitutionChange[] }
  | { type: 'dismissError' };

export interface SubstitutionChange {
  out: string;
  in: string;
  role?: Role;
}

export function startLive(setup: MatchSetup, playerSide: TeamSide = PLAYER_SIDE): LiveMatch {
  return { match: createMatch(setup), playerSide, error: undefined, lastRally: undefined };
}

export function liveReducer(live: LiveMatch, action: LiveAction): LiveMatch {
  if (action.type === 'dismissError') return { ...live, error: undefined };
  if (live.match.winner) return live;
  const match = structuredClone(live.match);
  let lastRally = live.lastRally;
  try {
    switch (action.type) {
      case 'point': {
        const court = courtSnapshot(match);
        lastRally = { court, events: playPoint(match), before: live.match };
        aiDecisions(match, otherSide(live.playerSide));
        break;
      }
      case 'finish':
        while (!match.winner) {
          playPoint(match);
          aiDecisions(match, otherSide(live.playerSide));
        }
        lastRally = undefined;
        break;
      case 'set': {
        const set = match.set;
        while (!match.winner && match.set === set) {
          playPoint(match);
          aiDecisions(match, otherSide(live.playerSide));
        }
        lastRally = undefined;
        break;
      }
      case 'timeout':
        callTimeout(match, live.playerSide, action.talk);
        break;
      case 'instructions':
        setInstructions(match, live.playerSide, action.instructions);
        break;
      case 'substitution':
        makeSubstitutions(match, live.playerSide, [{ out: action.out, in: action.in }]);
        break;
      case 'substitutions':
        makeSubstitutions(match, live.playerSide, action.changes);
        break;
    }
  } catch (error) {
    if (error instanceof MatchRuleError) return { ...live, error: error.message };
    throw error;
  }
  return { ...live, match, error: undefined, lastRally };
}

/** Série de points consécutifs encaissés par une équipe dans le set en cours. */
export function pointsConcededInARow(match: MatchState, side: TeamSide): number {
  let run = 0;
  for (let i = match.events.length - 1; i >= 0; i -= 1) {
    const e = match.events[i];
    if (!e) break;
    if (e.type === 'setStart' || e.type === 'timeout') break;
    if (e.type !== 'point') continue;
    if (e.winner === side) break;
    run += 1;
  }
  return run;
}

/**
 * IA de l'adversaire : un temps mort pour casser une série de 3 points encaissés,
 * ou à partir de 20 points quand elle est menée. Les remplacements viendront avec la tactique.
 */
export function aiDecisions(match: MatchState, aiSide: TeamSide = AI_SIDE): void {
  if (match.winner) return;
  aiTimeout(match, aiSide);
  if (!aiDoubleSwitch(match, aiSide)) aiSubstitution(match, aiSide);
}

/**
 * Double changement de l'IA en fin de set serré (trois attaquants au filet), puis retour des
 * titulaires quand le passeur entré passe à son tour devant.
 */
function aiDoubleSwitch(match: MatchState, aiSide: TeamSide): boolean {
  const offer = doubleSwitch(match, aiSide);
  if (!offer) return false;
  const state = match.teams[aiSide];
  if (offer.kind === 'restore') {
    const subSetter = state.substitutions.find(
      (s) => !s.returned && s.starterRole === 'opposite' && state.slots.includes(s.sub),
    )?.sub;
    const position = subSetter ? state.slots.indexOf(subSetter) + 1 : 0;
    if (!position || !isFrontRow(position as 1)) return false;
  } else {
    const { home, away } = match.score;
    if (Math.max(home, away) < AI_DOUBLE_SWITCH_FROM || Math.abs(home - away) > 4) return false;
  }
  makeSubstitutions(match, aiSide, offer.changes);
  return true;
}

function aiTimeout(match: MatchState, aiSide: TeamSide): void {
  const team = match.teams[aiSide];
  if (team.timeoutsUsed >= match.rules.timeoutsPerSet) return;
  const own = match.score[aiSide];
  const opponent = match.score[otherSide(aiSide)];
  const run = pointsConcededInARow(match, aiSide);
  const lateAndBehind = Math.max(own, opponent) >= 20 && opponent - own >= 2 && run >= 2;
  if (run >= 3 || lateAndBehind) callTimeout(match, aiSide, run >= 3 ? 'calm' : 'fire');
}

/** Fatigue à partir de laquelle l'IA cherche à faire souffler un joueur. */
export const AI_TIRED = 40;
/** Score à partir duquel l'IA tente le double changement dans un set serré. */
export const AI_DOUBLE_SWITCH_FROM = 16;
/** Effet de la fatigue sur le niveau, comme dans le moteur (-15 % à 100 de fatigue). */
const effective = (rating: number, fatigue: number) => rating * (1 - 0.0015 * fatigue);

/**
 * L'IA fait souffler un joueur épuisé quand un remplaçant du même poste, plus frais et presque
 * aussi bon, peut entrer. Un changement au plus par arrêt de jeu, dans les règles du set.
 */
function aiSubstitution(match: MatchState, aiSide: TeamSide): void {
  const team = match[aiSide];
  const state = match.teams[aiSide];
  const used = state.substitutions.reduce((n, s) => n + (s.returned ? 2 : 1), 0);
  if (used >= match.rules.substitutionsPerSet) return;
  const fatigue = (id: string) => team.players.find((p) => p.id === id)?.condition?.fatigue ?? 0;
  const tired = [...state.slots]
    .filter((id) => id !== team.tactic.libero && fatigue(id) >= AI_TIRED)
    .sort((a, b) => fatigue(b) - fatigue(a));
  for (const out of tired) {
    const role = state.roles[out] ?? team.players.find((p) => p.id === out)?.role;
    const player = team.players.find((p) => p.id === out);
    if (!role || !player) continue;
    const level = overallRating(player, role);
    const candidate = eligibleSubstitutes(team, state, out)
      .map((id) => team.players.find((p) => p.id === id)!)
      .filter(
        (p) =>
          !p.injury &&
          effective(overallRating(p, role), p.condition?.fatigue ?? 0) >=
            effective(level, fatigue(out)) + 0.2,
      )
      .sort((a, b) => overallRating(b, role) - overallRating(a, role))[0];
    if (candidate) {
      makeSubstitutions(match, aiSide, [{ out, in: candidate.id }]);
      return;
    }
  }
}

/**
 * Double changement passeur-pointu proposé quand le passeur est devant et le pointu derrière :
 * un pointu remplaçant entre à la place du passeur (trois attaquants au filet) et un passeur
 * remplaçant entre à la place du pointu, d'où il fait la passe. Ou, s'il est en cours, le retour
 * des deux titulaires.
 */
export function doubleSwitch(
  match: MatchState,
  side: TeamSide,
): { kind: 'switch' | 'restore'; changes: SubstitutionChange[] } | undefined {
  const team = match[side];
  const state = match.teams[side];
  const left =
    match.rules.substitutionsPerSet -
    state.substitutions.reduce((n, s) => n + (s.returned ? 2 : 1), 0);
  if (left < 2) return undefined;
  const positionOf = (id: string) => (state.slots.indexOf(id) + 1) as 1 | 2 | 3 | 4 | 5 | 6;

  const active = state.substitutions.filter((s) => !s.returned && state.slots.includes(s.sub));
  const setterOut = active.find((s) => s.starterRole === 'setter');
  const oppositeOut = active.find((s) => s.starterRole === 'opposite');
  if (setterOut && oppositeOut) {
    return {
      kind: 'restore',
      changes: [
        { out: setterOut.sub, in: setterOut.starter },
        { out: oppositeOut.sub, in: oppositeOut.starter },
      ],
    };
  }

  const setter = state.slots.find(
    (id) => state.roles[id] === 'setter' && isFrontRow(positionOf(id)),
  );
  const opposite = state.slots.find(
    (id) => state.roles[id] === 'opposite' && !isFrontRow(positionOf(id)),
  );
  if (!setter || !opposite) return undefined;
  const best = (ids: string[], role: Role) =>
    ids
      .map((id) => team.players.find((p) => p.id === id)!)
      .filter((p) => p.role === role || p.secondaryRoles?.includes(role))
      .sort((a, b) => overallRating(b, role) - overallRating(a, role))[0];
  const newOpposite = best(eligibleSubstitutes(team, state, setter), 'opposite');
  const newSetter = best(
    eligibleSubstitutes(team, state, opposite).filter((id) => id !== newOpposite?.id),
    'setter',
  );
  if (!newOpposite || !newSetter) return undefined;
  return {
    kind: 'switch',
    changes: [
      { out: setter, in: newOpposite.id, role: 'opposite' },
      { out: opposite, in: newSetter.id, role: 'setter' },
    ],
  };
}
