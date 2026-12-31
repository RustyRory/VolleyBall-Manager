import type { Attributes, OnCourt, Player, PlayProfile, Role } from './types';

/** Fonction logistique : transforme un écart d'attributs en probabilité. */
export function logistic(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

/**
 * Multiplicateur centré sur 1 : vaut 1 quand l'acteur et la difficulté s'équilibrent,
 * monte vers 2 quand l'acteur domine et descend vers 0 sinon. `k` règle la part du hasard.
 */
export function edge(diff: number, k: number): number {
  return 2 * logistic(k * diff);
}

export function clamp(x: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, x));
}

/** Pénalité hors poste : un joueur à un poste qui n'est ni le sien ni un secondaire. */
export const OFF_ROLE_FACTOR = 0.85;

/** Modificateur d'état : forme, fatigue et moral (section 3.1, « État »). */
export function conditionFactor(player: Player): number {
  const c = player.condition;
  if (!c) return 1;
  return 1 + (0.05 * (c.form - 10)) / 10 - (0.15 * c.fatigue) / 100 + (0.03 * (c.morale - 10)) / 10;
}

function roleFactor(player: Player, role: Role): number {
  if (role === player.role || player.secondaryRoles?.includes(role)) return 1;
  return OFF_ROLE_FACTOR;
}

/** Attribut effectif d'un joueur à son poste, état compris (A_eff du cadrage). */
export function eff(c: OnCourt, key: keyof Attributes): number {
  return c.player.attributes[key] * conditionFactor(c.player) * roleFactor(c.player, c.role);
}

/**
 * Indice physique sur l'échelle 1-20 : hauteur atteinte au-dessus du filet (taille, détente).
 * Un joueur moyen du profil se situe autour de 10 à 12.
 */
export function reachIndex(c: OnCourt, profile: PlayProfile): number {
  const { height, jump } = c.player.attributes;
  const reach = height * 1.33 + jump * 4;
  const net = profile.netHeightByGender?.[c.player.gender] ?? profile.netHeight;
  return 10 + (reach - net - 65) / 4;
}

/** Note de service selon le type : puissance pour le smashé, précision pour le flottant. */
export function serveSkill(c: OnCourt, type: 'jump' | 'float' | 'safe'): number {
  const power = eff(c, 'servePower');
  const accuracy = eff(c, 'serveAccuracy');
  const raw =
    type === 'jump'
      ? 0.65 * power + 0.35 * accuracy
      : type === 'float'
        ? 0.3 * power + 0.7 * accuracy
        : accuracy;
  return 0.85 * raw + 0.15 * eff(c, 'composure');
}

export function receptionSkill(c: OnCourt): number {
  return 0.8 * eff(c, 'reception') + 0.1 * eff(c, 'gameReading') + 0.1 * eff(c, 'consistency');
}

/** Note d'attaque : la technique, puis puissance (force, hauteur) ou placement selon le profil. */
export function attackSkill(c: OnCourt, profile: PlayProfile): number {
  const power = 0.5 * eff(c, 'strength') + 0.5 * reachIndex(c, profile);
  const placement = 0.5 * eff(c, 'gameReading') + 0.5 * eff(c, 'decisions');
  const w = profile.attackPowerWeight;
  return 0.55 * eff(c, 'attack') + 0.45 * (w * power + (1 - w) * placement);
}

export function blockSkill(c: OnCourt, profile: PlayProfile): number {
  return 0.45 * eff(c, 'block') + 0.35 * reachIndex(c, profile) + 0.2 * eff(c, 'gameReading');
}

export function digSkill(c: OnCourt): number {
  return 0.6 * eff(c, 'dig') + 0.2 * eff(c, 'gameReading') + 0.2 * eff(c, 'speed');
}

export function setSkill(c: OnCourt): number {
  if (c.role === 'setter') return 0.8 * eff(c, 'setting') + 0.2 * eff(c, 'decisions');
  // Seconde touche d'un non-passeur : moitié passe, moitié manchette, avec une pénalité.
  return 0.85 * (0.5 * eff(c, 'setting') + 0.5 * eff(c, 'forearmPass'));
}

/** Poids des attributs dans la note globale, par poste (section 3.1). */
const OVERALL_WEIGHTS: Record<Role, Partial<Record<keyof Attributes, number>>> = {
  setter: { setting: 5, decisions: 2, gameReading: 2, block: 1, dig: 1, serveAccuracy: 1 },
  outside: { attack: 3, reception: 3, dig: 1, servePower: 1, jump: 1, gameReading: 1 },
  middle: { block: 4, attack: 3, jump: 2, gameReading: 2, speed: 1 },
  opposite: { attack: 5, block: 2, jump: 2, strength: 2, servePower: 1 },
  libero: { reception: 4, dig: 4, gameReading: 2, speed: 1, consistency: 1 },
};

/** Note globale de 1 à 20 d'un joueur à un poste (hors poste : pénalité). */
export function overallRating(player: Player, role: Role = player.role): number {
  const weights = OVERALL_WEIGHTS[role];
  let total = 0;
  let sum = 0;
  for (const [key, w] of Object.entries(weights) as [keyof Attributes, number][]) {
    total += player.attributes[key] * w;
    sum += w;
  }
  return (total / sum) * roleFactor(player, role);
}
