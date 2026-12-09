import { MatchRuleError, createRng, generateTeam, validateTactic } from '@vbm/engine';
import { describe, expect, it } from 'vitest';
import { advanceRound, createCareer, setTactic, setTraining } from './career';
import { TRAINING_ATTRIBUTES, autoLineup, teamRating, trainWeek } from './squad';
import { generateWorld } from './world';

const team = generateTeam(createRng(4), { id: 't', name: 'Test', gender: 'female', level: 11 });
const sum = (
  t: typeof team,
  keys: readonly (keyof (typeof team)['players'][number]['attributes'])[],
) => t.players.reduce((a, p) => a + keys.reduce((b, k) => b + p.attributes[k], 0), 0);

describe('autoLineup', () => {
  it('compose un six valide dans les trois systèmes', () => {
    for (const system of ['5-1', '6-2', '4-2'] as const) {
      const tactic = autoLineup(team, system);
      expect(() => validateTactic({ ...team, tactic })).not.toThrow();
      const setters = tactic.startingSix.filter((id) => tactic.roles?.[id] === 'setter');
      expect(setters).toHaveLength(system === '5-1' ? 1 : 2);
      // Les deux passeurs se font face.
      if (system !== '5-1') expect([tactic.startingSix[0], tactic.startingSix[3]]).toEqual(setters);
    }
  });

  it('donne une note d’équipe proche du niveau', () => {
    expect(teamRating(team)).toBeGreaterThan(9);
    expect(teamRating(team)).toBeLessThan(16);
  });
});

describe('trainWeek', () => {
  const run = (plan: Parameters<typeof trainWeek>[2]['plan'], weeks: number) => {
    let t = team;
    const rng = createRng(9);
    for (let i = 0; i < weeks; i += 1) {
      t = trainWeek(rng, t, { plan, played: new Set(t.tactic.startingSix), won: i % 2 === 0 });
    }
    return t;
  };
  it('fait progresser les attributs travaillés, pas les autres', () => {
    const trained = run({ focus: 'serve', intensity: 'normal' }, 20);
    const serve = TRAINING_ATTRIBUTES.serve;
    const perPlayer = (sum(trained, serve) - sum(team, serve)) / team.players.length / serve.length;
    expect(perPlayer).toBeGreaterThan(0.6);
    expect(perPlayer).toBeLessThan(2);
    expect(sum(trained, ['block'])).toBe(sum(team, ['block']));
  });

  it("fatigue plus en intense qu'au repos", () => {
    const fatigue = (t: typeof team) =>
      t.players.reduce((a, p) => a + (p.condition?.fatigue ?? 0), 0) / t.players.length;
    expect(fatigue(run({ focus: 'attack', intensity: 'intense' }, 6))).toBeGreaterThan(
      fatigue(run({ focus: 'rest', intensity: 'normal' }, 6)) + 10,
    );
  });

  it('garde des valeurs dans les bornes', () => {
    const t = run({ focus: 'physical', intensity: 'intense' }, 60);
    for (const p of t.players) {
      for (const v of Object.values(p.attributes))
        expect(v).toBeLessThanOrEqual(p.attributes.height > 20 ? 250 : 20);
      expect(p.condition!.fatigue).toBeLessThanOrEqual(100);
      expect(p.condition!.form).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('carrière : tactique et entraînement', () => {
  const world = generateWorld({ seed: 2, gender: 'female' });
  const clubId = world.leagues['N2-A']!.clubs[0]!;

  it('refuse une composition invalide', () => {
    const career = createCareer('x', world, clubId);
    const [a] = career.team.tactic.startingSix;
    const bad = {
      ...career.team.tactic,
      startingSix: [a, a, a, a, a, a] as typeof career.team.tactic.startingSix,
    };
    expect(() => setTactic(career, bad)).toThrow(MatchRuleError);
  });

  it("applique l'entraînement à chaque journée", () => {
    let career = setTraining(createCareer('x', world, clubId), {
      focus: 'block',
      intensity: 'intense',
    });
    career = setTactic(career, autoLineup(career.team, '6-2'));
    const before = sum(career.team, ['block']);
    for (let i = 0; i < 5; i += 1) career = advanceRound(career);
    expect(sum(career.team, ['block'])).toBeGreaterThan(before);
    expect(career.team.players.some((p) => (p.condition?.fatigue ?? 0) > 0)).toBe(true);
    expect(career.team.tactic.system).toBe('6-2');
  });
});
