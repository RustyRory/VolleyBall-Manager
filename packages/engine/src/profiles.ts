import type { MatchRules, PlayProfile } from './types';

/**
 * Profils de jeu masculin et féminin (cadrage, section 3.4).
 *
 * Valeurs de départ estimées : elles seront recalibrées sur des statistiques réelles
 * de la LNV (voir `calibrate`). Les tests vérifient seulement des ordres de grandeur.
 */
export const MALE_PROFILE: PlayProfile = {
  id: 'male',
  gender: 'male',
  netHeight: 243,
  k: 0.22,
  serveMix: { jump: 0.65, float: 0.3, safe: 0.05 },
  serveErrorBase: { jump: 0.24, float: 0.1, safe: 0.03 },
  aceBase: { jump: 0.11, float: 0.05, safe: 0.01 },
  servePressure: { jump: 3, float: 1.5, safe: -2 },
  attackPowerWeight: 0.7,
  attackErrorBase: 0.1,
  blockFactor: 1,
  digBase: 0.42,
  tacticWeight: 1,
};

export const FEMALE_PROFILE: PlayProfile = {
  id: 'female',
  gender: 'female',
  netHeight: 224,
  k: 0.22,
  serveMix: { jump: 0.25, float: 0.7, safe: 0.05 },
  serveErrorBase: { jump: 0.16, float: 0.08, safe: 0.03 },
  aceBase: { jump: 0.08, float: 0.06, safe: 0.01 },
  servePressure: { jump: 2.5, float: 2, safe: -2 },
  attackPowerWeight: 0.4,
  attackErrorBase: 0.09,
  blockFactor: 0.8,
  digBase: 0.52,
  tacticWeight: 1.5,
};

/** Profil mixte du jeu de cartes : à mi-chemin des deux profils, filet propre à chaque genre. */
export const MIXED_PROFILE: PlayProfile = {
  id: 'mixed',
  gender: 'mixed',
  netHeight: 235,
  // Le repère féminin n'est pas le filet réel (224) : il compense l'avantage technique des
  // joueuses générées, pour qu'à niveau égal une équipe féminine batte une équipe masculine
  // une fois sur deux.
  netHeightByGender: { male: 243, female: 240 },
  k: 0.22,
  serveMix: { jump: 0.45, float: 0.5, safe: 0.05 },
  serveErrorBase: { jump: 0.2, float: 0.09, safe: 0.03 },
  aceBase: { jump: 0.095, float: 0.055, safe: 0.01 },
  servePressure: { jump: 2.75, float: 1.75, safe: -2 },
  attackPowerWeight: 0.55,
  attackErrorBase: 0.095,
  blockFactor: 0.9,
  digBase: 0.47,
  tacticWeight: 1.25,
};

/** Règles FIVB, reprises par le championnat de France (LNV). */
export const FIVB_RULES: MatchRules = {
  setsToWin: 3,
  pointsPerSet: 25,
  tieBreakPoints: 15,
  winMargin: 2,
  substitutionsPerSet: 6,
  timeoutsPerSet: 2,
  liberoCanServe: false,
};
