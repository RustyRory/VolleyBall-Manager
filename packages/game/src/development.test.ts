import { createRng, generateTeam, overallRating, validateTactic } from '@vbm/engine';
import type { Player, Team } from '@vbm/engine';
import { describe, expect, it } from 'vitest';
import { advanceRound, careerClub, createCareer, finishSeason, upgradeCareer } from './career';
import type { Career } from './career';
import { offseason, retirementChance, withBios } from './development';
import { trainDay } from './schedule';
import { growthFactor } from './squad';
import { seasonOver } from './season';
import { generateWorld } from './world';

const base = generateTeam(createRng(9), { id: 'c', name: 'Club', gender: 'male', level: 10 });
const team = withBios(42, base);
const input = { seed: 42, year: 2026, gender: 'male' as const, clubLevel: 10 };
const withAge = (t: Team, age: number, potential?: number): Team => ({
  ...t,
  players: t.players.map((p) => ({ ...p, age, potential: potential ?? overallRating(p) + 3 })),
});
const mean = (players: readonly Player[]) =>
  players.reduce((a, p) => a + overallRating(p), 0) / players.length;

describe('âge et potentiel', () => {
  it('sont attribués de façon déterministe, dans des bornes réalistes', () => {
    expect(withBios(42, base)).toEqual(team);
    for (const p of team.players) {
      expect(p.age).toBeGreaterThanOrEqual(18);
      expect(p.age).toBeLessThanOrEqual(35);
      expect(p.potential).toBeGreaterThanOrEqual(overallRating(p) - 0.01);
      expect(p.potential).toBeLessThanOrEqual(20);
    }
  });

  it("font progresser les jeunes plus vite à l'entraînement, et plus du tout au plafond", () => {
    const [p] = base.players;
    const young = { ...p!, age: 19, potential: overallRating(p!) + 4 };
    const old = { ...p!, age: 33, potential: overallRating(p!) + 4 };
    const capped = { ...p!, age: 19, potential: overallRating(p!) };
    expect(growthFactor(young)).toBeGreaterThan(growthFactor(old) * 3);
    expect(growthFactor(capped)).toBeLessThan(0.1);

    const day = {
      session: { kind: 'technical', focus: 'attack', intensity: 'normal' } as const,
      excused: new Set<string>(),
      talk: 'none' as const,
      weekStart: false,
    };
    let a = withAge(base, 19);
    let b = withAge(base, 33);
    for (let w = 0; w < 40; w += 1) {
      a = trainDay(createRng(w), a, day);
      b = trainDay(createRng(w), b, day);
    }
    expect(mean(a.players)).toBeGreaterThan(mean(b.players));
  });
});

describe('intersaison', () => {
  it('fait vieillir tout le monde et remet la condition à neuf', () => {
    const summer = offseason(team, input);
    for (const c of summer.changes) {
      const before = team.players.find((p) => p.id === c.id)!;
      const after = summer.team.players.find((p) => p.id === c.id)!;
      expect(after.age).toBe(before.age! + 1);
      expect(after.condition).toEqual({ form: 10, fatigue: 0, morale: 10 });
    }
  });

  it('fait progresser les jeunes et décliner les anciens', () => {
    const young = offseason(withAge(base, 19), input);
    const old = offseason(withAge(base, 31), input);
    expect(mean(young.team.players)).toBeGreaterThan(mean(withAge(base, 19).players));
    expect(mean(old.team.players)).toBeLessThan(mean(base.players));
    expect(old.retired).toHaveLength(0);
  });

  it('remplace les retraités poste pour poste par des jeunes, et garde une composition valide', () => {
    const veterans = withAge(base, 37);
    const summer = offseason(veterans, input);
    expect(summer.retired.length).toBeGreaterThan(5);
    expect(summer.arrivals).toHaveLength(summer.retired.length);
    expect(summer.team.players).toHaveLength(base.players.length);
    const roles = (t: Team) => t.players.map((p) => p.role).sort();
    expect(roles(summer.team)).toEqual(roles(base));
    for (const a of summer.arrivals) {
      expect(a.age).toBeGreaterThanOrEqual(17);
      expect(a.age).toBeLessThanOrEqual(19);
      const p = summer.team.players.find((x) => x.id === a.id)!;
      expect(p.potential).toBeGreaterThan(overallRating(p));
    }
    expect(() => validateTactic(summer.team)).not.toThrow();
    expect(new Set(summer.team.players.map((p) => p.id)).size).toBe(summer.team.players.length);
  });

  it('suit une courbe de retraite croissante avec l’âge', () => {
    expect(retirementChance(30)).toBe(0);
    expect(retirementChance(34)).toBeGreaterThan(retirementChance(33));
    expect(retirementChance(38)).toBe(1);
  });
});

describe('carrière sur plusieurs saisons', () => {
  const world = generateWorld({ seed: 3, gender: 'male' });
  const clubId = world.leagues['N3-A']!.clubs[0]!;

  const playSeason = (c: Career) => {
    let s = c;
    while (!seasonOver(s.season)) s = advanceRound(s);
    return finishSeason(s);
  };

  it("enchaîne l'intersaison : âges, bilan de l'été et note du club qui suit l'effectif", () => {
    const start = createCareer('x', world, clubId);
    expect(start.team.players.every((p) => p.age !== undefined)).toBe(true);
    const next = playSeason(start);
    const summary = next.history.at(-1)!;
    expect(summary.changes!.length + summary.retired!.length).toBe(start.team.players.length);
    const kept = summary.changes![0]!;
    const before = start.team.players.find((p) => p.id === kept.id)!;
    expect(next.team.players.find((p) => p.id === kept.id)!.age).toBe(before.age! + 1);
    expect(careerClub(next).rating).toBeGreaterThan(1);
    expect(() => validateTactic(next.team)).not.toThrow();
  });

  it('met à niveau une sauvegarde sans âge ni écart de note', () => {
    const start = createCareer('x', world, clubId);
    const { ratingGap: _gap, ...old } = start;
    void _gap;
    const legacy = {
      ...old,
      team: {
        ...start.team,
        players: start.team.players.map((p) => {
          const copy: Partial<Player> = { ...p };
          delete copy.age;
          delete copy.potential;
          return copy;
        }),
      },
    } as unknown as Career;
    const upgraded = upgradeCareer(legacy);
    expect(upgraded.team).toEqual(start.team);
    expect(upgraded.ratingGap).toBeCloseTo(start.ratingGap);
  });
});
