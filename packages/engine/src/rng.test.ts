import { describe, expect, it } from 'vitest';
import { createRng } from './rng';

const draw = (seed: number, n: number) => {
  const rng = createRng(seed);
  return Array.from({ length: n }, () => rng.next());
};

describe('createRng', () => {
  it('produit la même séquence pour la même graine', () => {
    expect(draw(42, 100)).toEqual(draw(42, 100));
  });

  it('produit des séquences différentes pour des graines différentes', () => {
    expect(draw(1, 10)).not.toEqual(draw(2, 10));
  });

  it('reste dans [0, 1) avec une moyenne proche de 0,5', () => {
    const values = draw(123, 10_000);
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
    const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
    expect(mean).toBeGreaterThan(0.48);
    expect(mean).toBeLessThan(0.52);
  });

  it('reprend une séquence à partir de son état sauvegardé', () => {
    const rng = createRng(7);
    rng.next();
    rng.next();
    const resumed = createRng(rng.state());
    expect(resumed.next()).toBe(rng.next());
  });

  it('int respecte les bornes incluses et couvre toutes les valeurs', () => {
    const rng = createRng(99);
    const seen = new Set<number>();
    for (let i = 0; i < 1_000; i++) {
      const v = rng.int(1, 6);
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(6);
      seen.add(v);
    }
    expect(seen.size).toBe(6);
  });

  it('refuse des bornes invalides et une liste vide', () => {
    const rng = createRng(0);
    expect(() => rng.int(5, 1)).toThrow(RangeError);
    expect(() => rng.pick([])).toThrow(RangeError);
  });
});
