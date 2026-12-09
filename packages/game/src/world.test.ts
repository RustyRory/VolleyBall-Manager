import { describe, expect, it } from 'vitest';
import { DEPARTMENTS, REGIONS } from './geography';
import { LEVELS } from './pyramid';
import { generateWorld, leagueChain } from './world';

describe('generateWorld', () => {
  const world = generateWorld({ seed: 1, gender: 'male' });
  const leagues = Object.values(world.leagues);
  const clubs = Object.values(world.clubs);

  it('couvre les 10 niveaux et tous les départements', () => {
    expect(new Set(leagues.map((l) => l.level)).size).toBe(10);
    expect(DEPARTMENTS).toHaveLength(101);
    expect(REGIONS).toHaveLength(18);
    for (const dep of DEPARTMENTS) {
      expect(world.leagues[`D2-${dep.code}`]?.clubs).toHaveLength(10);
      expect(world.leagues[`D1-${dep.code}`]?.clubs).toHaveLength(10);
    }
  });

  it('respecte les formats nationaux FFVB (masculin)', () => {
    const count = (level: string) => leagues.filter((l) => l.level === level);
    expect(count('N3')).toHaveLength(8);
    expect(count('N3').every((l) => l.clubs.length === 12)).toBe(true);
    expect(count('N2')).toHaveLength(4);
    expect(world.leagues.ELITE!.clubs).toHaveLength(14);
    expect(world.leagues.PROA!.clubs).toHaveLength(14);
  });

  it('reste raisonnable en volume', () => {
    expect(clubs.length).toBeGreaterThan(2500);
    expect(clubs.length).toBeLessThan(3200);
    expect(JSON.stringify(world).length).toBeLessThan(600_000);
  });

  it('donne des noms uniques et des clubs plus forts en haut de la pyramide', () => {
    expect(new Set(clubs.map((c) => c.name)).size).toBe(clubs.length);
    const mean = (level: string) => {
      const list = clubs.filter((c) => world.leagues[c.league]!.level === level);
      return list.reduce((s, c) => s + c.rating, 0) / list.length;
    };
    const means = LEVELS.map((l) => mean(l.id));
    for (let i = 1; i < means.length; i += 1) expect(means[i]!).toBeGreaterThan(means[i - 1]!);
  });

  it("limite l'Outre-mer au régional", () => {
    for (const code of ['971', '972', '973', '974', '976']) {
      const chain = leagueChain(code);
      expect(chain.slice(0, 5).every(Boolean)).toBe(true);
      expect(chain.slice(5).every((l) => l === undefined)).toBe(true);
    }
    expect(world.leagues['PN-LRE']!.parent).toBeUndefined();
  });

  it('place chaque club dans la chaîne de son département', () => {
    for (const club of clubs) expect(leagueChain(club.department)).toContain(club.league);
  });

  it('est déterministe et adapte les formats féminins', () => {
    expect(generateWorld({ seed: 1, gender: 'male' })).toEqual(world);
    const female = generateWorld({ seed: 1, gender: 'female' });
    expect(female.leagues.ELITE!.clubs).toHaveLength(12);
    expect(female.leagues.PROB!.clubs).toHaveLength(12);
  });
});
