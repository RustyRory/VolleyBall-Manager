import { createRng } from '@vbm/engine';
import { LEVELS, level } from './pyramid';
import type { Season, StandingRow } from './season';
import { hashSeed, standings } from './season';
import { clamp, createClub, gaussian, leagueChain, strengthOf } from './world';
import type { League, World } from './world';

/**
 * Fin de saison : montées, relégations et évolution des clubs.
 *
 * On traite la pyramide du haut vers le bas. Chaque poule renvoie ses derniers vers la poule
 * inférieure de leur territoire, puis se complète avec les meilleurs des poules qui l'alimentent :
 * les premiers de chaque poule d'abord, puis les deuxièmes, départagés par les points par match.
 * Ainsi les poules gardent leur taille même quand les relégations ne tombent pas au même endroit.
 */

export interface Move {
  club: string;
  from: string;
  to: string;
  kind: 'up' | 'down';
}

export interface SeasonEnd {
  world: World;
  moves: Move[];
  /** Champion de chaque poule. */
  champions: Record<string, string>;
}

const perMatch = (row: StandingRow) => (row.played === 0 ? 0 : row.points / row.played);

export function endSeason(world: World, season: Season): SeasonEnd {
  const tables: Record<string, StandingRow[]> = {};
  for (const id of Object.keys(world.leagues)) tables[id] = standings(world, season, id);

  const promoted = new Map<string, string>(); // club -> poule d'arrivée
  const incoming: Record<string, string[]> = {};
  const members: Record<string, string[]> = {};
  const moves: Move[] = [];
  const champions: Record<string, string> = {};

  const byRank = [...LEVELS].sort((a, b) => b.rank - a.rank);
  const feedersOf = new Map<string, League[]>();
  for (const league of Object.values(world.leagues)) {
    if (!league.parent) continue;
    feedersOf.set(league.parent, [...(feedersOf.get(league.parent) ?? []), league]);
  }

  for (const def of byRank) {
    for (const league of Object.values(world.leagues)) {
      if (league.level !== def.id) continue;
      const table = (tables[league.id] ?? []).map((r) => r.club);
      if (table[0]) champions[league.id] = table[0];
      const remaining = table.filter((c) => !promoted.has(c));
      const feeders = feedersOf.get(league.id) ?? [];
      const relegated = def.rank === 1 ? 0 : level(def.id).format[world.gender].relegated;
      const down = remaining.splice(remaining.length - Math.min(relegated, remaining.length));
      const fromAbove = incoming[league.id] ?? [];
      let need = league.size - remaining.length - fromAbove.length;
      if (need < 0 && def.rank > 1) {
        // Trop de clubs relégués d'en haut : on descend quelques clubs de plus.
        down.unshift(...remaining.splice(remaining.length + need));
        need = 0;
      }

      const fromBelow = pickPromoted(feeders, tables, Math.max(0, need));
      for (const club of fromBelow) {
        promoted.set(club, league.id);
        const from = world.clubs[club]!.league;
        moves.push({ club, from, to: league.id, kind: 'up' });
      }
      for (const club of down) {
        const target = leagueChain(world.clubs[club]!.department)[def.rank - 2];
        if (!target) continue;
        (incoming[target] ??= []).push(club);
        moves.push({ club, from: league.id, to: target, kind: 'down' });
      }
      members[league.id] = [...remaining, ...fromAbove, ...fromBelow];
    }
  }

  // Nouveau monde : appartenance, évolution des notes, nouveaux clubs au plus bas niveau.
  const next: World = {
    ...world,
    year: world.year + 1,
    clubs: { ...world.clubs },
    leagues: {},
  };
  for (const [id, league] of Object.entries(world.leagues)) {
    next.leagues[id] = { ...league, clubs: members[id] ?? [] };
  }
  const rng = createRng(hashSeed(world.seed, world.year, 'intersaison'));
  for (const league of Object.values(next.leagues)) {
    for (const id of league.clubs) {
      const club = next.clubs[id]!;
      const target = strengthOf(league.level, club.region);
      // Un club tend vers le niveau de sa division, avec des hauts et des bas.
      const rating = club.rating + 0.15 * (target - club.rating) + gaussian(rng, 0, 0.3);
      next.clubs[id] = {
        ...club,
        league: league.id,
        rating: Math.round(clamp(rating, 1, 19.5) * 100) / 100,
      };
    }
  }
  const usedNames = new Set(Object.values(next.clubs).map((c) => c.name));
  for (const league of Object.values(next.leagues)) {
    if (level(league.level).rank !== 1) continue;
    // De nouveaux clubs s'engagent en D2 quand la poule s'est vidée.
    while (league.clubs.length < league.size - 2) createClub(rng, next, league, usedNames);
  }
  return { world: next, moves, champions };
}

/** Les `count` meilleurs des poules inférieures : premiers, puis deuxièmes, etc. */
function pickPromoted(
  feeders: readonly League[],
  tables: Record<string, StandingRow[]>,
  count: number,
): string[] {
  if (count === 0 || feeders.length === 0) return [];
  const candidates = feeders.flatMap((f) =>
    (tables[f.id] ?? []).map((row, position) => ({ row, position })),
  );
  candidates.sort(
    (a, b) =>
      a.position - b.position ||
      perMatch(b.row) - perMatch(a.row) ||
      a.row.club.localeCompare(b.row.club),
  );
  return candidates.slice(0, count).map((c) => c.row.club);
}
