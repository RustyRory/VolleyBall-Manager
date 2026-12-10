import { createRng, generateTeam } from '@vbm/engine';
import { describe, expect, it } from 'vitest';
import { applyTeamTalk, matchContext } from './talk';

const team = generateTeam(createRng(5), { id: 't', name: 'T', gender: 'female', level: 9 });

describe('discours d’avant-match', () => {
  it('lit le contexte du match', () => {
    expect(matchContext(9, 7.5)).toBe('favourite');
    expect(matchContext(7.5, 9)).toBe('underdog');
    expect(matchContext(8, 8.3)).toBe('balanced');
  });

  it('motive un outsider, mais l’exigence le crispe', () => {
    const motivate = applyTeamTalk(createRng(1), team, 'motivate', 'underdog');
    const demand = applyTeamTalk(createRng(1), team, 'demand', 'underdog');
    expect(motivate.impact).toBeGreaterThan(2);
    expect(demand.impact).toBeLessThan(0);
    expect(motivate.reaction).not.toBe(demand.reaction);
  });

  it('pousse un favori exigeant, et garde les valeurs dans les bornes', () => {
    const r = applyTeamTalk(createRng(2), team, 'demand', 'favourite');
    expect(r.impact).toBeGreaterThan(0.5);
    for (const p of r.team.players) {
      expect(p.condition!.form).toBeGreaterThanOrEqual(1);
      expect(p.condition!.form).toBeLessThanOrEqual(20);
      expect(p.condition!.fatigue).toBe(0);
    }
    expect(team.players[0]!.condition).toBeUndefined();
  });
});
