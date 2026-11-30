/**
 * Point d'entrée du moteur de simulation.
 *
 * Phase 0 (fondations) : seul le PRNG à graine est en place.
 * La simulation point par point arrive en phase 1 (voir le document de cadrage, section 3).
 */
export const ENGINE_VERSION = '0.0.0';

export { createRng } from './rng';
export type { Rng } from './rng';
