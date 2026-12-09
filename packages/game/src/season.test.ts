import { createRng } from '@vbm/engine';
import { describe, expect, it } from 'vitest';
import { endSeason } from './promotion';
import {
  createSeason,
  playRound,
  quickMatch,
  roundRobin,
  seasonOver,
  setWinProbability,
  standings,
} from './season';
import type { Season } from './season';
import { generateWorld, leagueChain } from './world';
import type { World } from './world';

const playAll = (world: World, detailed?: ReadonlySet<string>): Season => {
  let season = createSeason(world);
  while (!seasonOver(season)) season = playRound(world, season, detailed ? { detailed } : {});
  return season;
};

describe('calendrier', () => {
  it('fait jouer chaque équipe deux fois contre chaque autre, une fois à domicile', () => {
    const clubs = ['a', 'b', 'c', 'd', 'e', 'f'];
    const fixtures = roundRobin(clubs);
    expect(fixtures).toHaveLength(30);
    expect(Math.max(...fixtures.map((f) => f.round))).toBe(10);
    for (const a of clubs)
      for (const b of clubs)
        if (a !== b) expect(fixtures.filter((f) => f.home === a && f.away === b)).toHaveLength(1);
    for (let r = 1; r <= 10; r += 1) {
      const playing = fixtures.filter((f) => f.round === r).flatMap((f) => [f.home, f.away]);
      expect(new Set(playing).size).toBe(6);
    }
  });
});

describe('résultat rapide', () => {
  it('suit la courbe du moteur et produit des scores valides', () => {
    expect(setWinProbability(10, 10)).toBeCloseTo(0.5);
    expect(setWinProbability(11, 10)).toBeGreaterThan(0.7);
    const rng = createRng(3);
    let wins = 0;
    for (let i = 0; i < 2000; i += 1) {
      const r = quickMatch(rng, 10.5, 10);
      expect(Math.max(r.sets.home, r.sets.away)).toBe(3);
      for (const [i2, s] of r.setScores.entries()) {
        const target = i2 === 4 ? 15 : 25;
        const hi = Math.max(s.home, s.away);
        const lo = Math.min(s.home, s.away);
        expect(hi).toBeGreaterThanOrEqual(target);
        expect(hi - lo).toBeGreaterThanOrEqual(2);
        if (hi > target) expect(hi - lo).toBe(2);
      }
      if (r.sets.home === 3) wins += 1;
    }
    // Le moteur donne environ 71 % de victoires pour un demi-point d'écart.
    expect(wins / 2000).toBeGreaterThan(0.62);
    expect(wins / 2000).toBeLessThan(0.82);
  });
});

describe('saison complète', () => {
  const world = generateWorld({ seed: 7, gender: 'female' });
  const detailed = new Set(['R1-BRE']);
  const season = playAll(world, detailed);

  it('joue tous les matchs, point par point dans les poules suivies', () => {
    for (const [id, list] of Object.entries(season.fixtures)) {
      for (const f of list) {
        expect(f.result).toBeDefined();
        expect(f.result!.detailed).toBe(detailed.has(id));
      }
    }
    const table = standings(world, season, 'PROA');
    expect(table).toHaveLength(14);
    expect(table.every((r) => r.played === 26)).toBe(true);
    expect(table[0]!.points).toBeGreaterThanOrEqual(table[13]!.points);
  });

  it('applique montées et relégations en gardant la taille des poules', () => {
    const { world: next, moves, champions } = endSeason(world, season);
    expect(next.year).toBe(world.year + 1);
    for (const league of Object.values(next.leagues)) {
      if (league.level === 'D2') continue;
      expect(league.clubs.length, league.id).toBe(league.size);
    }
    // Chaque club est dans une seule poule, de la chaîne de son département.
    const all = Object.values(next.leagues).flatMap((l) => l.clubs);
    expect(new Set(all).size).toBe(all.length);
    for (const id of all) {
      const club = next.clubs[id]!;
      expect(leagueChain(club.department)).toContain(club.league);
    }
    // Le champion de Pro B monte, le dernier de Pro A descend.
    expect(next.leagues.PROA!.clubs).toContain(champions.PROB);
    const last = standings(world, season, 'PROA').at(-1)!.club;
    expect(next.leagues.PROB!.clubs).toContain(last);
    expect(moves.filter((m) => m.kind === 'up').length).toBeGreaterThan(200);
  });

  it('enchaîne plusieurs saisons sans dériver', () => {
    let w = world;
    for (let i = 0; i < 3; i += 1) w = endSeason(w, playAll(w)).world;
    const count = Object.keys(w.clubs).length;
    const inLeagues = Object.values(w.leagues).reduce((n, l) => n + l.clubs.length, 0);
    expect(inLeagues).toBe(count);
    expect(w.leagues.PROA!.clubs).toHaveLength(14);
  });
});
