import { FEMALE_PROFILE, MALE_PROFILE, createRng, generateTeam } from '@vbm/engine';
import type { Gender, MatchSetup } from '@vbm/engine';

/**
 * Prépare un match amical entre deux clubs fictifs générés à graine.
 * En attendant le monde de jeu (phase 3), c'est la seule source d'équipes de l'application.
 */

export interface FriendlyOptions {
  gender: Gender;
  /** Niveau moyen de l'équipe du joueur, sur l'échelle 1-20 du moteur. */
  homeLevel: number;
  /** Niveau moyen de l'adversaire. */
  awayLevel: number;
  seed: number;
}

/** Noms de clubs fictifs : aucun club réel (cadrage, section 2). */
const CLUB_NAMES = [
  'Union des Remparts',
  'Volley Club des Falaises',
  'Entente du Val Clair',
  'Stade des Trois Ponts',
  'Avenir de la Presqu’île',
  'Cercle des Hautes Terres',
  'Racing des Salines',
  'Olympique du Grand Port',
  'Association des Vignes',
  'Étoile du Bocage',
] as const;

export const LEVEL_MIN = 6;
export const LEVEL_MAX = 18;

export function createFriendly(options: FriendlyOptions): MatchSetup {
  const rng = createRng(options.seed);
  const homeName = rng.pick(CLUB_NAMES);
  const awayName = rng.pick(CLUB_NAMES.filter((name) => name !== homeName));
  const home = generateTeam(rng, {
    id: 'home',
    name: homeName,
    gender: options.gender,
    level: options.homeLevel,
  });
  const away = generateTeam(rng, {
    id: 'away',
    name: awayName,
    gender: options.gender,
    level: options.awayLevel,
  });
  return {
    home,
    away,
    profile: options.gender === 'male' ? MALE_PROFILE : FEMALE_PROFILE,
    seed: rng.int(1, 2 ** 31 - 1),
  };
}
