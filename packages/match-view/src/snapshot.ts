import { onCourt } from '@vbm/engine';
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
