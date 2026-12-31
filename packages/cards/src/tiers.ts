/** Les cinq niveaux de cartes, du plus faible au plus fort. */
export const TIERS = ['bronze', 'silver', 'gold', 'platinum', 'diamond'] as const;
export type Tier = (typeof TIERS)[number];

export const TIER_LABEL: Record<Tier, string> = {
  bronze: 'Bronze',
  silver: 'Argent',
  gold: 'Or',
  platinum: 'Platine',
  diamond: 'Diamant',
};

/** Divisions du mode solo où chaque niveau est le maximum autorisé. */
export const TIER_DIVISIONS: Record<Tier, string> = {
  bronze: 'Départementale',
  silver: 'Régionale et Prénationale',
  gold: 'Nationale 3 et 2',
  platinum: 'Nationale 1',
  diamond: 'Pro B et Pro A',
};

/** Niveau moyen des cartes sur l'échelle 1-20 du moteur, calé sur les divisions de la pyramide. */
export const TIER_LEVEL: Record<Tier, number> = {
  bronze: 5,
  silver: 7.5,
  gold: 10,
  platinum: 11.5,
  diamond: 13.5,
};

/**
 * Niveau en multi : les écarts sont resserrés pour laisser sa chance au hasard. Avec 1,6 point
 * entre le bronze et le diamant, le diamant gagne environ 97 % des matchs (cahier des charges).
 */
export const TIER_LEVEL_MULTI: Record<Tier, number> = {
  bronze: 10,
  silver: 10.4,
  gold: 10.8,
  platinum: 11.2,
  diamond: 11.6,
};
