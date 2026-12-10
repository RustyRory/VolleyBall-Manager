import { describe, expect, it } from 'vitest';
import { generateTeam, squadRoles } from './generate';
import { validateTactic } from './lineup';
import { createRng } from './rng';
import type { Role, Team } from './types';

const count = (roles: readonly Role[], role: Role) => roles.filter((r) => r === role).length;
const avgHeight = (teams: Team[], role: Role) => {
  const hs = teams.flatMap((t) =>
    t.players.filter((p) => p.role === role).map((p) => p.attributes.height),
  );
  return hs.reduce((a, b) => a + b, 0) / hs.length;
};
const teams = (level: number, gender: 'male' | 'female' = 'male') =>
  Array.from({ length: 60 }, (_, i) =>
    generateTeam(createRng(i + 1), { id: `t${i}`, name: 'T', gender, level }),
  );

describe('effectifs réalistes', () => {
  it('donne des effectifs plus courts en bas de la pyramide, complets en haut', () => {
    for (let seed = 1; seed <= 50; seed += 1) {
      const low = squadRoles(createRng(seed), 4.5);
      const pro = squadRoles(createRng(seed), 14);
      expect(low.length).toBeGreaterThanOrEqual(8);
      expect(low.length).toBeLessThanOrEqual(12);
      expect(pro.length).toBeGreaterThanOrEqual(13);
      expect(count(low, 'outside')).toBe(4);
      expect(count(low, 'middle')).toBeGreaterThanOrEqual(2);
      expect(count(low, 'setter')).toBeGreaterThanOrEqual(1);
      expect(count(pro, 'setter')).toBe(2);
      expect(count(pro, 'libero')).toBe(2);
    }
  });

  it('compose toujours un six valide, même sans pointu ni libéro', () => {
    for (const level of [3, 4.5, 6, 8, 10, 13, 15]) {
      for (const t of teams(level)) expect(() => validateTactic(t)).not.toThrow();
    }
  });

  it('réserve les grands gabarits au haut niveau', () => {
    const d2 = teams(4.5);
    const pro = teams(14.5);
    expect(avgHeight(d2, 'outside')).toBeLessThan(184);
    expect(avgHeight(d2, 'middle')).toBeLessThan(192);
    expect(avgHeight(pro, 'outside')).toBeGreaterThan(194);
    expect(avgHeight(pro, 'middle')).toBeGreaterThan(202);
    expect(avgHeight(teams(4.5, 'female'), 'outside')).toBeLessThan(171);
  });

  it('rend les amateurs plus polyvalents que les pros', () => {
    const versatile = (ts: Team[]) =>
      ts.flatMap((t) => t.players).filter((p) => p.secondaryRoles?.length).length /
      ts.flatMap((t) => t.players).length;
    expect(versatile(teams(4.5))).toBeGreaterThan(versatile(teams(14.5)) * 2);
  });
});
