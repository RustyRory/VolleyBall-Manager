/**
 * Point d'entrée du moteur de simulation (phase 1 : moteur de match).
 * Voir le document de cadrage, section 3, et `README.md` du paquet.
 */
export const ENGINE_VERSION = '0.1.0';

export { createRng } from './rng';
export type { Rng } from './rng';
export * from './types';
export { FEMALE_PROFILE, FIVB_RULES, MALE_PROFILE, MIXED_PROFILE } from './profiles';
export { isMatchOver, isSetOver, isTieBreak, setTarget, standingPoints } from './rules';
export {
  MatchRuleError,
  eligibleSubstitutes,
  isFrontRow,
  onCourt,
  pickSetter,
  rotate,
  validateTactic,
} from './lineup';
export type { Slots, TeamState } from './lineup';
export { overallRating } from './skills';
export {
  callTimeout,
  createMatch,
  makeSubstitution,
  makeSubstitutions,
  playPoint,
  setInstructions,
  simulateMatch,
} from './match';
export type { MatchResult, MatchSetup, MatchState, Score } from './match';
export { matchMetrics, playerStats } from './stats';
export type { MatchMetrics, PlayerMatchStats } from './stats';
export { STANDARD_SQUAD, generatePlayer, generateTeam, heightOffset, squadRoles } from './generate';
export type { PlayerSpec, TeamSpec } from './generate';
export { calibrate } from './calibrate';
export type { CalibrationOptions, CalibrationReport } from './calibrate';
