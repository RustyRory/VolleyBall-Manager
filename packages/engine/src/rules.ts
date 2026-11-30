import type { MatchRules } from './types';

/** Numéro de set (à partir de 1) qui se joue en tie-break. */
export function isTieBreak(set: number, rules: MatchRules): boolean {
  return set === rules.setsToWin * 2 - 1;
}

/** Points à atteindre pour gagner ce set. */
export function setTarget(set: number, rules: MatchRules): number {
  return isTieBreak(set, rules) ? rules.tieBreakPoints : rules.pointsPerSet;
}

/** Le set est-il terminé avec ce score ? Il faut atteindre la cible avec l'écart requis. */
export function isSetOver(a: number, b: number, set: number, rules: MatchRules): boolean {
  const target = setTarget(set, rules);
  return Math.max(a, b) >= target && Math.abs(a - b) >= rules.winMargin;
}

/** Le match est-il terminé avec ce nombre de sets gagnés ? */
export function isMatchOver(setsA: number, setsB: number, rules: MatchRules): boolean {
  return setsA >= rules.setsToWin || setsB >= rules.setsToWin;
}

/**
 * Points au classement (championnat de France) : victoire 3-0 ou 3-1 = 3 points,
 * victoire 3-2 = 2 points, défaite 2-3 = 1 point, défaite 0-3 ou 1-3 = 0 point.
 */
export function standingPoints(setsFor: number, setsAgainst: number): number {
  if (setsFor > setsAgainst) return setsAgainst <= setsFor - 2 ? 3 : 2;
  return setsFor === setsAgainst - 1 && setsFor >= 2 ? 1 : 0;
}
