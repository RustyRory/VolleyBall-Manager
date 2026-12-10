import { overallRating } from '@vbm/engine';
import type {
  Attributes,
  GameSystem,
  Player,
  PlayerCondition,
  Role,
  Tactic,
  Team,
} from '@vbm/engine';
import { clamp } from './world';

/**
 * Effectif du club du joueur : composition selon le système de jeu, thèmes d'entraînement et
 * état des joueurs (forme, fatigue, moral). Le moteur lit cet état à chaque action.
 */

/** Thèmes d'une séance technique ; « position » : chacun travaille son poste. */
export type TechnicalFocus =
  'serve' | 'reception' | 'setting' | 'attack' | 'block' | 'defense' | 'position';

export type TrainingIntensity = 'light' | 'normal' | 'intense';

export const TRAINING_LABEL: Record<TechnicalFocus, string> = {
  serve: 'Service',
  reception: 'Réception',
  setting: 'Passe',
  attack: 'Attaque',
  block: 'Contre',
  defense: 'Défense',
  position: 'Par poste',
};

export const INTENSITY_LABEL: Record<TrainingIntensity, string> = {
  light: 'Légère',
  normal: 'Normale',
  intense: 'Intense',
};

/** Attributs travaillés par chaque thème (la séance physique comprise). */
export const TRAINING_ATTRIBUTES: Record<
  Exclude<TechnicalFocus, 'position'> | 'physical',
  readonly (keyof Attributes)[]
> = {
  serve: ['servePower', 'serveAccuracy'],
  reception: ['reception', 'forearmPass'],
  setting: ['setting', 'decisions'],
  attack: ['attack', 'gameReading'],
  block: ['block', 'jump'],
  defense: ['dig', 'speed'],
  physical: ['jump', 'strength', 'stamina', 'speed'],
};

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
