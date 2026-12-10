import { isTieBreak, onCourt } from '@vbm/engine';
import type { MatchState, TeamSide } from '@vbm/engine';
import type { CourtSnapshot, Spot } from './geometry';

/** Photographie qui est où avant le prochain service (libéro compris). */
export function courtSnapshot(state: MatchState): CourtSnapshot {
  const side = (s: TeamSide): Spot[] =>
    onCourt(state[s], state.teams[s], state.serving === s, state.rules).map((c) => ({
      id: c.player.id,
      position: c.position,
      role: c.role,
    }));
  return { serving: state.serving, home: side('home'), away: side('away') };
}

/** Points qui font changer de côté au tie-break (8 points en salle). */
export const TIE_BREAK_SWITCH = 8;

/**
 * Les équipes changent de côté après chaque set, et au tie-break quand une équipe atteint 8
 * points. Renvoie vrai si l'équipe à domicile joue à droite.
 */
export function endsSwitched(state: MatchState): boolean {
  let switches = state.set - 1;
  if (
    isTieBreak(state.set, state.rules) &&
    Math.max(state.score.home, state.score.away) >= TIE_BREAK_SWITCH
  ) {
    switches += 1;
  }
  return switches % 2 === 1;
}
