import { overallRating } from '@vbm/engine';
import type {
  Attributes,
  GameSystem,
  Player,
  PlayerCondition,
  Rng,
  Role,
  Tactic,
  Team,
} from '@vbm/engine';
import { clamp, gaussian } from './world';

/**
 * Effectif du club du joueur : composition selon le système de jeu, entraînement hebdomadaire et
 * état des joueurs (forme, fatigue, moral). Le moteur lit cet état à chaque action.
 */

export type TrainingFocus =
  'serve' | 'reception' | 'setting' | 'attack' | 'block' | 'defense' | 'physical' | 'rest';

export type TrainingIntensity = 'light' | 'normal' | 'intense';

export interface TrainingPlan {
  focus: TrainingFocus;
  intensity: TrainingIntensity;
}

export const DEFAULT_TRAINING: TrainingPlan = { focus: 'reception', intensity: 'normal' };

export const TRAINING_LABEL: Record<TrainingFocus, string> = {
  serve: 'Service',
  reception: 'Réception',
  setting: 'Passe',
  attack: 'Attaque',
  block: 'Contre',
  defense: 'Défense',
  physical: 'Physique',
  rest: 'Repos',
};

export const INTENSITY_LABEL: Record<TrainingIntensity, string> = {
  light: 'Légère',
  normal: 'Normale',
  intense: 'Intense',
};

/** Attributs travaillés par chaque thème. */
export const TRAINING_ATTRIBUTES: Record<TrainingFocus, readonly (keyof Attributes)[]> = {
  serve: ['servePower', 'serveAccuracy'],
  reception: ['reception', 'forearmPass'],
  setting: ['setting', 'decisions'],
  attack: ['attack', 'gameReading'],
  block: ['block', 'jump'],
  defense: ['dig', 'speed'],
  physical: ['jump', 'strength', 'stamina', 'speed'],
  rest: [],
};

const INTENSITY = {
  light: { gain: 0.6, load: 6 },
  normal: { gain: 1, load: 13 },
  intense: { gain: 1.45, load: 24 },
} as const;

/** Gain de base par semaine sur un attribut travaillé, à intensité normale. */
export const WEEKLY_GAIN = 0.07;
/** Fatigue d'un match pour un titulaire. */
export const MATCH_LOAD = 15;

export const NEUTRAL_CONDITION: PlayerCondition = { form: 10, fatigue: 0, morale: 10 };

const round2 = (x: number) => Math.round(x * 100) / 100;

/** Meilleurs joueurs d'un poste, par note globale à ce poste. */
function best(players: readonly Player[], role: Role, taken: Set<string>, count: number): Player[] {
  return players
    .filter((p) => !taken.has(p.id) && p.role === role && !p.injury)
    .sort((a, b) => overallRating(b, role) - overallRating(a, role))
    .slice(0, count);
}

/**
 * Composition automatique pour un système : les meilleurs à chaque poste, placés dans l'ordre de
 * rotation classique (passeur en 1, réceptionneurs-attaquants en 2 et 5, centraux en 3 et 6).
 * En 6-2 et 4-2, les deux passeurs se font face (positions 1 et 4).
 */
export function autoLineup(team: Team, system: GameSystem): Tactic {
  const taken = new Set<string>();
  const pick = (role: Role, count: number) => {
    const chosen = best(team.players, role, taken, count);
    chosen.forEach((p) => taken.add(p.id));
    return chosen;
  };
  const [libero] = pick('libero', 1);
  const setters = pick('setter', system === '5-1' ? 1 : 2);
  const middles = pick('middle', 2);
  const outsides = pick('outside', 2);
  const opposite = system === '5-1' ? pick('opposite', 1) : [];
  // Complète un poste manquant : un polyvalent du poste d'abord, puis le meilleur joueur valide
  // à ce poste, et un blessé en dernier recours.
  const fill = (role: Role) => {
    const score = (p: Player) =>
      (p.injury ? -100 : 0) + (p.secondaryRoles?.includes(role) ? 50 : 0) + overallRating(p, role);
    const rest = team.players
      .filter((p) => !taken.has(p.id) && p.role !== 'libero')
      .sort((a, b) => score(b) - score(a));
    const p = rest[0];
    if (!p) throw new Error(`${team.name} : pas assez de joueurs pour composer un six`);
    taken.add(p.id);
    return p;
  };
  const s1 = setters[0] ?? fill('setter');
  const fourth =
    system === '5-1' ? (opposite[0] ?? fill('opposite')) : (setters[1] ?? fill('setter'));
  const oh1 = outsides[0] ?? fill('outside');
  const oh2 = outsides[1] ?? fill('outside');
  const mb1 = middles[0] ?? fill('middle');
  const mb2 = middles[1] ?? fill('middle');
  const roles: Record<string, Role> = {
    [s1.id]: 'setter',
    [fourth.id]: system === '5-1' ? 'opposite' : 'setter',
    [oh1.id]: 'outside',
    [oh2.id]: 'outside',
    [mb1.id]: 'middle',
    [mb2.id]: 'middle',
  };
  const { libero: _previous, ...base } = team.tactic;
  void _previous;
  return {
    ...base,
    system,
    startingSix: [s1.id, oh1.id, mb1.id, fourth.id, oh2.id, mb2.id],
    roles,
    ...(libero ? { libero: libero.id } : {}),
    // Les centraux sont remplacés par le libéro à l'arrière.
    liberoReplaces: [mb1.id, mb2.id],
  };
}

/** Note de l'équipe : moyenne des sept joueurs de la composition (libéro compris). */
export function teamRating(team: Team): number {
  const { startingSix, libero, roles = {} } = team.tactic;
  const ids = [...startingSix, ...(libero ? [libero] : [])];
  const notes = ids.map((id) => {
    const p = team.players.find((x) => x.id === id);
    return p ? overallRating(p, roles[id] ?? p.role) : 0;
  });
  return round2(notes.reduce((a, b) => a + b, 0) / Math.max(1, notes.length));
}

/**
 * Coefficient de progression à l'entraînement : les jeunes apprennent vite, les anciens peu, et
 * personne ne dépasse vraiment son potentiel. 1 pour un joueur sans âge ni potentiel.
 */
export function growthFactor(player: Player): number {
  if (player.age === undefined || player.potential === undefined) return 1;
  const age = player.age;
  const ageFactor = age <= 21 ? 1.4 : age <= 25 ? 1.1 : age <= 29 ? 0.8 : age <= 32 ? 0.5 : 0.3;
  const room = clamp((player.potential - overallRating(player)) / 2, 0.05, 1);
  return ageFactor * room;
}

export interface WeekInput {
  plan: TrainingPlan;
  /** Joueurs qui ont joué le match de la semaine. */
  played: ReadonlySet<string>;
  /** Résultat du match de la semaine, s'il y en a eu un. */
  won: boolean | undefined;
}

/**
 * Une semaine d'entraînement : progression sur les attributs travaillés (plus lente près du
 * maximum), fatigue selon l'intensité et les matchs, forme et moral qui varient.
 */
export function trainWeek(rng: Rng, team: Team, { plan, played, won }: WeekInput): Team {
  const intensity = INTENSITY[plan.intensity];
  const resting = plan.focus === 'rest';
  const players = team.players.map((player) => {
    const c = player.condition ?? NEUTRAL_CONDITION;
    const attributes = { ...player.attributes };
    const growth = growthFactor(player);
    // Un blessé ne s'entraîne pas : il récupère seulement.
    const injured = player.injury !== undefined;
    for (const key of injured ? [] : TRAINING_ATTRIBUTES[plan.focus]) {
      const value = attributes[key];
      const headroom = clamp((20 - value) / 10, 0.1, 1);
      const gain = WEEKLY_GAIN * intensity.gain * headroom * (1 - c.fatigue / 200) * growth;
      attributes[key] = round2(clamp(value + gain * (0.6 + 0.8 * rng.next()), 1, 20));
    }
    // L'endurance limite la fatigue de la semaine.
    const staminaFactor = clamp(1.25 - attributes.stamina / 40, 0.75, 1.25);
    const load = injured
      ? 0
      : (resting ? 0 : intensity.load) + (played.has(player.id) ? MATCH_LOAD : 0) * staminaFactor;
    const recovery = resting || injured ? 0.2 : 0.45;
    const fatigue = clamp(c.fatigue * recovery + load * staminaFactor, 0, 100);
    const form = clamp(
      c.form +
        0.3 * (10 - c.form) +
        gaussian(rng, 0, 0.8) +
        (plan.intensity === 'intense' && !resting ? 0.3 : 0) -
        (fatigue > 60 ? 0.8 : 0),
      1,
      20,
    );
    const morale = clamp(
      c.morale + 0.2 * (10 - c.morale) + (won === undefined ? 0 : won ? 1 : -1),
      1,
      20,
    );
    return {
      ...player,
      attributes,
      condition: { form: round2(form), fatigue: round2(fatigue), morale: round2(morale) },
    };
  });
  return { ...team, players };
}
