/**
 * Générateur pseudo-aléatoire à graine (mulberry32).
 *
 * Le moteur n'utilise jamais Math.random : à graine et entrées identiques,
 * un match doit se rejouer à l'identique (rejeu, tests, calibrage).
 */
export interface Rng {
  /** Nombre réel dans [0, 1). */
  next(): number;
  /** Entier dans [min, max], bornes incluses. */
  int(min: number, max: number): number;
  /** Vrai avec la probabilité p (entre 0 et 1). */
  chance(p: number): boolean;
  /** Élément choisi au hasard dans une liste non vide. */
  pick<T>(items: readonly T[]): T;
  /** État interne courant, pour sauvegarder puis reprendre une séquence. */
  state(): number;
}

export function createRng(seed: number): Rng {
  let a = seed >>> 0;

  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    next,
    int(min, max) {
      if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
        throw new RangeError(`Bornes invalides : [${min}, ${max}]`);
      }
      return min + Math.floor(next() * (max - min + 1));
    },
    chance(p) {
      return next() < p;
    },
    pick(items) {
      if (items.length === 0) {
        throw new RangeError('Impossible de choisir dans une liste vide');
      }
      return items[Math.floor(next() * items.length)] as (typeof items)[number];
    },
    state() {
      return a;
    },
  };
}
