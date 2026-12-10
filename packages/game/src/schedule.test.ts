import { createRng, generateTeam } from '@vbm/engine';
import type { Attributes, Team } from '@vbm/engine';
import { describe, expect, it } from 'vitest';
import {
  advanceDay,
  advanceRound,
  advanceToMatchDay,
  PRESEASON_WEEKS,
  createCareer,
  currentWeek,
  finishSeason,
  nextMatch,
  skipPreseason,
  setExcused,
  setSchedule,
  upgradeCareer,
} from './career';
import type { Career } from './career';
import {
  DEFAULT_SCHEDULE,
  MATCH_DAY,
  dayDate,
  seasonStart,
  trainDay,
  weeklyLoad,
} from './schedule';
import type { Session, WeekSchedule } from './schedule';
import { generateWorld } from './world';

const team = generateTeam(createRng(4), { id: 't', name: 'Test', gender: 'female', level: 11 });
const sum = (t: Team, keys: readonly (keyof Attributes)[], ids?: Set<string>) =>
  t.players
    .filter((p) => !ids || ids.has(p.id))
    .reduce((a, p) => a + keys.reduce((b, k) => b + p.attributes[k], 0), 0);
const fatigue = (t: Team) =>
  t.players.reduce((a, p) => a + (p.condition?.fatigue ?? 0), 0) / t.players.length;
const days = (t: Team, session: Session | null, n: number, excused = new Set<string>()) => {
  let x = t;
  for (let i = 0; i < n; i += 1) {
    x = trainDay(createRng(i), x, { session, excused, talk: 'none', weekStart: i % 7 === 0 });
  }
  return x;
};

describe('séances', () => {
  it('font progresser le thème travaillé, pas le reste', () => {
    const t = days(team, { kind: 'technical', focus: 'serve', intensity: 'normal' }, 40);
    const gain =
      (sum(t, ['servePower', 'serveAccuracy']) - sum(team, ['servePower', 'serveAccuracy'])) /
      team.players.length /
      2;
    expect(gain).toBeGreaterThan(0.6);
    expect(gain).toBeLessThan(2);
    expect(sum(t, ['block'])).toBe(sum(team, ['block']));
  });

  it('font travailler son poste en séance « par poste »', () => {
    const t = days(team, { kind: 'technical', focus: 'position', intensity: 'normal' }, 30);
    const setters = new Set(team.players.filter((p) => p.role === 'setter').map((p) => p.id));
    const middles = new Set(team.players.filter((p) => p.role === 'middle').map((p) => p.id));
    expect(sum(t, ['setting'], setters)).toBeGreaterThan(sum(team, ['setting'], setters));
    expect(sum(t, ['setting'], middles)).toBe(sum(team, ['setting'], middles));
    expect(sum(t, ['block'], middles)).toBeGreaterThan(sum(team, ['block'], middles));
  });

  it('fatiguent selon l’intensité, la vidéo et la récupération non', () => {
    const intense = days(team, { kind: 'physical', intensity: 'intense' }, 3);
    const video = days(team, { kind: 'video', intensity: 'light' }, 3);
    expect(fatigue(intense)).toBeGreaterThan(20);
    expect(fatigue(video)).toBe(0);
    const recovered = days(intense, { kind: 'recovery', intensity: 'light' }, 1);
    const rested = days(intense, null, 1);
    expect(fatigue(recovered)).toBeLessThan(fatigue(rested));
  });

  it('épargnent les dispensés', () => {
    const id = team.players[0]!.id;
    const t = days(team, { kind: 'physical', intensity: 'intense' }, 5, new Set([id]));
    expect(t.players[0]!.attributes).toEqual(team.players[0]!.attributes);
    expect(t.players[0]!.condition!.fatigue).toBe(0);
    expect(t.players[1]!.condition!.fatigue).toBeGreaterThan(0);
  });

  it('chiffrent la charge de la semaine', () => {
    expect(weeklyLoad(DEFAULT_SCHEDULE).label).toBe('modérée');
    const heavy: WeekSchedule = {
      sessions: Array(5).fill({ kind: 'physical', intensity: 'intense' }),
      talk: 'none',
    };
    expect(weeklyLoad(heavy).label).toBe('très élevée');
  });
});

describe('calendrier', () => {
  it('commence la saison un samedi de fin septembre', () => {
    const start = seasonStart(2027);
    expect(start.getUTCDay()).toBe(6);
    expect(start.getUTCMonth()).toBe(8);
    expect(start.getUTCDate()).toBeGreaterThanOrEqual(24);
    expect(dayDate(2027, 1, MATCH_DAY)).toEqual(start);
    expect(dayDate(2027, 2, 0).getUTCDay()).toBe(1);
  });
});

describe('carrière jour par jour', () => {
  const world = generateWorld({ seed: 6, gender: 'male' });
  const clubId = world.leagues['R2-BRE']!.clubs[0]!;

  it('avance du lundi au samedi, puis joue la journée et repart au lundi', () => {
    let career = skipPreseason(createCareer('x', world, clubId));
    expect(career.day).toBe(0);
    career = advanceDay(career);
    expect(career.day).toBe(1);
    career = advanceToMatchDay(career);
    expect(career.day).toBe(MATCH_DAY);
    expect(career.season.round).toBe(1);
    career = advanceDay(career);
    expect(career.day).toBe(0);
    expect(career.season.round).toBe(2);
  });

  it('commence la carrière par la préparation d’avant-saison', () => {
    let career = createCareer('x', world, clubId);
    expect(career.preseason).toBe(PRESEASON_WEEKS);
    expect(nextMatch(career)).toBeUndefined();
    // Première semaine de préparation : début août, deux mois avant la 1re journée.
    const monday = dayDate(career.season.year, currentWeek(career), 0);
    expect(monday.getUTCMonth()).toBe(7);
    // Une semaine de préparation passe sans match de championnat.
    const before = career.team;
    career = advanceRound(career);
    expect(career.preseason).toBe(PRESEASON_WEEKS - 1);
    expect(career.season.round).toBe(1);
    expect(career.day).toBe(0);
    expect(career.team).not.toEqual(before);
    expect(
      Object.values(career.season.fixtures)
        .flat()
        .some((f) => f.result),
    ).toBe(false);
    // Après la préparation, la semaine de la 1re journée.
    career = skipPreseason(career);
    expect(career.preseason).toBe(0);
    expect(currentWeek(career)).toBe(1);
    expect(nextMatch(career)).toBeDefined();
  });

  it('repart en préparation après le bilan de saison', () => {
    let career = skipPreseason(createCareer('x', world, clubId));
    while (career.season.round <= career.season.rounds) career = advanceRound(career);
    const next = finishSeason(career);
    expect(next.preseason).toBe(PRESEASON_WEEKS);
    expect(nextMatch(next)).toBeUndefined();
  });

  it('donne le même résultat jour par jour ou d’un coup', () => {
    const start = createCareer('x', world, clubId);
    let stepwise = start;
    for (let i = 0; i <= MATCH_DAY; i += 1) stepwise = advanceDay(stepwise);
    expect(advanceRound(start)).toEqual(stepwise);
  });

  it('fait plus progresser une semaine chargée qu’une semaine légère', () => {
    const attack: Session = { kind: 'technical', focus: 'attack', intensity: 'normal' };
    const busy = setSchedule(createCareer('x', world, clubId), {
      sessions: [attack, attack, attack, attack, attack],
      talk: 'none',
    });
    const light = setSchedule(createCareer('x', world, clubId), {
      sessions: [null, attack, null, null, null],
      talk: 'none',
    });
    const after = (c: Career) => sum(advanceToMatchDay(c).team, ['attack']);
    expect(after(busy)).toBeGreaterThan(after(light));
  });

  it('garde les dispenses, et met à niveau une ancienne sauvegarde', () => {
    const career = createCareer('x', world, clubId);
    const id = career.team.players[3]!.id;
    expect(setExcused(career, id, true).excused).toEqual([id]);
    expect(setExcused(setExcused(career, id, true), id, false).excused).toEqual([]);
    const { schedule: _s, excused: _e, day: _d, ...rest } = career;
    void _s;
    void _e;
    void _d;
    const legacy = {
      ...rest,
      training: { focus: 'block', intensity: 'intense' },
    } as unknown as Career;
    const upgraded = upgradeCareer(legacy);
    expect(upgraded.day).toBe(0);
    expect(upgraded.excused).toEqual([]);
    expect(upgraded.schedule.sessions[1]).toEqual({
      kind: 'technical',
      focus: 'block',
      intensity: 'intense',
    });
  });
});
