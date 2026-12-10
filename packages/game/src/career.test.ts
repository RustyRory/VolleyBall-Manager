import { simulateMatch } from '@vbm/engine';
import { describe, expect, it } from 'vitest';
import {
  advanceRound,
  advanceToMatchDay,
  careerLeague,
  createCareer,
  finishSeason,
  matchSetup,
  nextMatch,
  playMyMatch,
  skipPreseason,
} from './career';
import type { Career } from './career';
import { seasonOver, standings } from './season';
import { generateWorld } from './world';

const world = generateWorld({ seed: 5, gender: 'male' });
const clubId = world.leagues['R1-BRE']!.clubs[0]!;
const fresh = () => skipPreseason(createCareer('test', world, clubId));

describe('carrière', () => {
  it('trouve le match du club à chaque journée', () => {
    const career = fresh();
    const next = nextMatch(career)!;
    expect(next.fixture.round).toBe(1);
    expect([next.fixture.home, next.fixture.away]).toContain(clubId);
    expect(next.opponent).not.toBe(clubId);
  });

  it('joue le même match en direct que la simulation de la journée', () => {
    // Le match en direct se joue le samedi, après les séances de la semaine.
    const career = advanceToMatchDay(fresh());
    const next = nextMatch(career)!;
    const live = simulateMatch(matchSetup(career, next));
    const played = playMyMatch(career, { sets: live.sets, setScores: live.setScores });
    const simulated = advanceRound(career);
    const pick = (c: Career) => c.season.fixtures['R1-BRE']![next.index]!.result!;
    expect(pick(played).sets).toEqual(pick(simulated).sets);
    expect(played.season.round).toBe(2);
  });

  it('enregistre le résultat du joueur tel quel', () => {
    const career = fresh();
    const next = nextMatch(career)!;
    const result = {
      sets: next.side === 'home' ? { home: 3, away: 0 } : { home: 0, away: 3 },
      setScores: [1, 2, 3].map(() =>
        next.side === 'home' ? { home: 25, away: 10 } : { home: 10, away: 25 },
      ),
    };
    const after = playMyMatch(career, result);
    const row = standings(after.world, after.season, 'R1-BRE').find((r) => r.club === clubId)!;
    expect(row.won).toBe(1);
    expect(row.points).toBe(3);
  });

  it('enchaîne une saison complète et fait le bilan', () => {
    let career = fresh();
    while (!seasonOver(career.season)) career = advanceRound(career);
    const table = standings(career.world, career.season, 'R1-BRE');
    expect(table.every((r) => r.played === 22)).toBe(true);
    const next = finishSeason(career);
    expect(next.history).toHaveLength(1);
    const summary = next.history[0]!;
    expect(summary.position).toBe(table.findIndex((r) => r.club === clubId) + 1);
    expect(next.season.year).toBe(world.year + 1);
    expect(next.season.round).toBe(1);
    const expected = summary.outcome === 'up' ? 'PN' : summary.outcome === 'down' ? 'R2' : 'R1';
    expect(careerLeague(next).level).toBe(expected);
    // La carrière se sauvegarde telle quelle.
    expect(JSON.parse(JSON.stringify(next))).toEqual(next);
  });
});
