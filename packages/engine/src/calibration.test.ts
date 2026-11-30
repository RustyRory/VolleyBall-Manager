import { describe, expect, it } from 'vitest';
import { calibrate } from './calibrate';
import { FEMALE_PROFILE, MALE_PROFILE } from './profiles';
import type { Team } from './types';

/**
 * Garde-fous statistiques : des ordres de grandeur larges, pas les cibles finales.
 * Les cibles réelles par profil viendront des statistiques de la LNV (cadrage, 3.3 et 3.4).
 */
describe('calibrage', () => {
  const male = calibrate({ profile: MALE_PROFILE, matches: 150, seed: 11 });
  const female = calibrate({ profile: FEMALE_PROFILE, matches: 150, seed: 11 });

  it.each([
    ['masculin', male],
    ['féminin', female],
  ])('produit des indicateurs plausibles en %s', (_, r) => {
    expect(r.sideOutRate).toBeGreaterThan(0.55);
    expect(r.sideOutRate).toBeLessThan(0.72);
    expect(r.aceRate).toBeGreaterThan(0.02);
    expect(r.aceRate).toBeLessThan(0.1);
    expect(r.serveErrorRate).toBeGreaterThan(0.05);
    expect(r.serveErrorRate).toBeLessThan(0.22);
    expect(r.killRate).toBeGreaterThan(0.3);
    expect(r.killRate).toBeLessThan(0.58);
    expect(r.pointsPerSet).toBeGreaterThan(40);
    expect(r.pointsPerSet).toBeLessThan(50);
    expect(r.homeWinRate).toBeGreaterThan(0.38);
    expect(r.homeWinRate).toBeLessThan(0.62);
  });

  it('distingue les profils : plus d’aces et de kills en masculin, échanges plus longs en féminin', () => {
    expect(male.aceRate).toBeGreaterThan(female.aceRate);
    expect(male.serveErrorRate).toBeGreaterThan(female.serveErrorRate);
    expect(male.killRate).toBeGreaterThan(female.killRate);
    expect(female.attacksPerRally).toBeGreaterThan(male.attacksPerRally);
  });

  it('fait gagner nettement l’équipe la plus forte', () => {
    const r = calibrate({
      profile: MALE_PROFILE,
      matches: 100,
      seed: 12,
      homeLevel: 13,
      awayLevel: 11,
    });
    expect(r.homeWinRate).toBeGreaterThan(0.85);
  });

  it('rend la tactique visible : une attaque prévisible et l’absence de libéro coûtent des matchs', () => {
    const predictable = (t: Team) => {
      t.tactic = {
        ...t.tactic,
        attackDistribution: { outside: 1, middle: 0, opposite: 0, back: 0 },
      };
    };
    const noLibero = (t: Team) => {
      t.tactic = { ...t.tactic };
      delete t.tactic.libero;
    };
    for (const adjust of [predictable, noLibero]) {
      const r = calibrate({
        profile: MALE_PROFILE,
        matches: 200,
        seed: 13,
        adjust: (h) => adjust(h),
      });
      expect(r.homeWinRate).toBeLessThan(0.42);
    }
  });
});
