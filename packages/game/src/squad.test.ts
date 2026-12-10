import { MatchRuleError, createRng, generateTeam, validateTactic } from '@vbm/engine';
import { describe, expect, it } from 'vitest';
import { advanceRound, createCareer, setSchedule, setTactic } from './career';
import { autoLineup, teamRating } from './squad';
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
    const block = { kind: 'technical', focus: 'block', intensity: 'intense' } as const;
    let career = setSchedule(createCareer('x', world, clubId), {
      sessions: [block, null, block, null, block],
      talk: 'none',
    });
    career = setTactic(career, autoLineup(career.team, '6-2'));
    const before = sum(career.team, ['block']);
    for (let i = 0; i < 5; i += 1) career = advanceRound(career);
    expect(sum(career.team, ['block'])).toBeGreaterThan(before);
    expect(career.team.players.some((p) => (p.condition?.fatigue ?? 0) > 0)).toBe(true);
    expect(career.team.tactic.system).toBe('6-2');
  });
});
