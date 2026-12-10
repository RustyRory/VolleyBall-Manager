import { STANDARD_SQUAD, generateTeam } from './generate';
import { createRng } from './rng';
import type { Team } from './types';

/** Deux équipes générées de même niveau, pour les tests. */
export function makeTeams(seed = 1, level = 12, gender: 'male' | 'female' = 'male'): [Team, Team] {
  const rng = createRng(seed);
  return [
    generateTeam(rng, { id: 'h', name: 'Domicile', gender, level, roles: STANDARD_SQUAD }),
    generateTeam(rng, { id: 'a', name: 'Extérieur', gender, level, roles: STANDARD_SQUAD }),
  ];
}
