import { playerStats, simulateMatch } from '@vbm/engine';
import { describe, expect, it } from 'vitest';
import {
  advanceRound,
  advanceToMatchDay,
  createCareer,
  finishSeason,
  matchSetup,
  nextMatch,
  playMyMatch,
  skipPreseason,
} from './career';
import { seasonOver } from './season';
import { generateWorld } from './world';

const world = generateWorld({ seed: 5, gender: 'male' });
const clubId = world.leagues['R1-BRE']!.clubs[0]!;
const fresh = () => skipPreseason(createCareer('test', world, clubId));

describe('statistiques de saison des joueurs', () => {
  it('compte le match simulé de la journée pour les joueurs du club', () => {
    const before = advanceToMatchDay(fresh());
    expect(before.seasonStats).toEqual({});
    const next = nextMatch(before)!;
    const sim = simulateMatch(matchSetup(before, next));
    const after = advanceRound(before);
    const { startingSix } = before.team.tactic;
    for (const id of startingSix) expect(after.seasonStats[id]?.matches).toBe(1);
    const expected = playerStats(sim.events);
    const id = startingSix[0]!;
    expect(after.seasonStats[id]?.points).toBe(expected[id]?.points ?? 0);
    // Aucun joueur adverse dans les statistiques du club.
    const mine = new Set(before.team.players.map((p) => p.id));
    for (const key of Object.keys(after.seasonStats)) expect(mine.has(key)).toBe(true);
  });

  it('prend le journal du match joué en direct', () => {
    const before = fresh();
    const next = nextMatch(before)!;
    const live = simulateMatch({ ...matchSetup(before, next), seed: 999 });
    const after = playMyMatch(before, live);
    const expected = playerStats(live.events);
    const id = before.team.tactic.startingSix[1]!;
    expect(after.seasonStats[id]?.kills).toBe(expected[id]?.kills ?? 0);
  });

  it('archive la saison dans l’historique des joueurs et repart à zéro', () => {
    let career = fresh();
    while (!seasonOver(career.season)) career = advanceRound(career);
    const [id, { matches }] = Object.entries(career.seasonStats).sort(
      (a, b) => b[1].matches - a[1].matches,
    )[0]!;
    expect(matches).toBeGreaterThan(15);
    const next = finishSeason(career);
    expect(next.seasonStats).toEqual({});
    expect(next.playerHistory[id]).toHaveLength(1);
    expect(next.playerHistory[id]![0]!.matches).toBe(matches);
    expect(next.playerHistory[id]![0]!.year).toBe(career.season.year);
    expect(Object.keys(next.seasonStartRatings).length).toBe(next.team.players.length);
  });
});
