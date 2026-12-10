import { overallRating, playerStats } from '@vbm/engine';
import type { MatchEvent, PlayerMatchStats, Team, TeamSide } from '@vbm/engine';

/**
 * Statistiques de saison des joueurs du club et historique d'une saison à l'autre, pour les
 * fiches joueurs. Seuls les matchs du club du joueur sont comptés.
 */

export interface PlayerSeasonStats extends PlayerMatchStats {
  /** Matchs joués (titulaire ou entré en jeu). */
  matches: number;
}

/** Une ligne d'historique : la saison d'un joueur au club. */
export interface PlayerSeasonLine {
  year: number;
  leagueName: string;
  age?: number;
  /** Note globale au poste en fin de saison. */
  rating: number;
  matches: number;
  points: number;
  kills: number;
  aces: number;
  blocks: number;
  digs: number;
}

export const emptySeasonStats = (): PlayerSeasonStats => ({
  matches: 0,
  points: 0,
  serves: 0,
  aces: 0,
  serveErrors: 0,
  receptions: 0,
  receptionsPositive: 0,
  receptionsPerfect: 0,
  receptionErrors: 0,
  attacks: 0,
  kills: 0,
  attackErrors: 0,
  attacksBlocked: 0,
  blocks: 0,
  digs: 0,
});

/** Ajoute un match du club aux statistiques de saison de ses joueurs. */
export function addMatchStats(
  stats: Readonly<Record<string, PlayerSeasonStats>>,
  team: Team,
  side: TeamSide,
  events: readonly MatchEvent[],
): Record<string, PlayerSeasonStats> {
  const mine = new Set(team.players.map((p) => p.id));
  const { startingSix, libero } = team.tactic;
  const played = new Set<string>([...startingSix, ...(libero ? [libero] : [])]);
  for (const e of events) {
    if (e.type === 'substitution' && e.team === side) played.add(e.in);
  }
  const match = playerStats(events);
  for (const id of Object.keys(match)) if (mine.has(id)) played.add(id);

  const out: Record<string, PlayerSeasonStats> = { ...stats };
  for (const id of played) {
    if (!mine.has(id)) continue;
    const before = out[id] ?? emptySeasonStats();
    const add = match[id];
    const next: PlayerSeasonStats = { ...before, matches: before.matches + 1 };
    if (add) {
      for (const key of Object.keys(add) as (keyof PlayerMatchStats)[]) {
        next[key] = before[key] + add[key];
      }
    }
    out[id] = next;
  }
  return out;
}

/** Lignes d'historique de fin de saison, pour chaque joueur de l'effectif. */
export function seasonLines(
  team: Team,
  stats: Readonly<Record<string, PlayerSeasonStats>>,
  year: number,
  leagueName: string,
): Record<string, PlayerSeasonLine> {
  const lines: Record<string, PlayerSeasonLine> = {};
  for (const p of team.players) {
    const s = stats[p.id] ?? emptySeasonStats();
    lines[p.id] = {
      year,
      leagueName,
      ...(p.age !== undefined ? { age: p.age } : {}),
      rating: Math.round(overallRating(p) * 10) / 10,
      matches: s.matches,
      points: s.points,
      kills: s.kills,
      aces: s.aces,
      blocks: s.blocks,
      digs: s.digs,
    };
  }
  return lines;
}

/** Notes des joueurs à une date donnée (début de saison), pour mesurer leur progression. */
export function ratingSnapshot(team: Team): Record<string, number> {
  return Object.fromEntries(
    team.players.map((p) => [p.id, Math.round(overallRating(p) * 100) / 100]),
  );
}
