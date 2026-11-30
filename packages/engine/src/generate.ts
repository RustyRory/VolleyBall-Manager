import type { Rng } from './rng';
import { clamp } from './skills';
import type { Attributes, Gender, Player, Role, Tactic, Team } from './types';

/**
 * Générateur de joueurs et d'équipes fictifs, à graine. Sert aux tests, au calibrage et,
 * plus tard, aux ligues inférieures générées (cadrage, section 2).
 */

const FIRST_NAMES: Record<Gender, readonly string[]> = {
  male: [
    'Adrien',
    'Bastien',
    'Cédric',
    'Damien',
    'Élie',
    'Florian',
    'Gaël',
    'Hugo',
    'Ilan',
    'Jules',
    'Kévin',
    'Loïc',
    'Maël',
    'Nolan',
    'Olivier',
    'Paul',
    'Quentin',
    'Rémi',
    'Simon',
    'Théo',
  ],
  female: [
    'Alice',
    'Bérénice',
    'Camille',
    'Diane',
    'Élise',
    'Fanny',
    'Gaëlle',
    'Hélène',
    'Inès',
    'Jade',
    'Katia',
    'Léa',
    'Manon',
    'Nina',
    'Océane',
    'Pauline',
    'Romane',
    'Salomé',
    'Tess',
    'Zoé',
  ],
};
const LAST_NAMES = [
  'Arnaud',
  'Barbier',
  'Carré',
  'Delorme',
  'Éluard',
  'Fabre',
  'Garnier',
  'Hamon',
  'Imbert',
  'Joly',
  'Lacroix',
  'Marchal',
  'Noël',
  'Perrin',
  'Rivière',
  'Sauvage',
  'Texier',
  'Vasseur',
  'Weber',
  'Yvon',
];

/** Taille moyenne (cm) par poste et par genre. */
const HEIGHT: Record<Gender, Record<Role, number>> = {
  male: { setter: 191, outside: 196, middle: 204, opposite: 200, libero: 183 },
  female: { setter: 178, outside: 183, middle: 189, opposite: 186, libero: 170 },
};

/** Attributs forts (+) et faibles (-) de chaque poste. */
const ROLE_BIAS: Record<Role, Partial<Record<keyof Attributes, number>>> = {
  setter: { setting: 4, decisions: 2, gameReading: 2, attack: -3, reception: -2, servePower: -1 },
  outside: { attack: 2, reception: 2, dig: 1, setting: -3, block: -1 },
  middle: { block: 4, attack: 1, jump: 1, reception: -4, dig: -3, setting: -3, forearmPass: -2 },
  opposite: { attack: 4, strength: 2, servePower: 2, block: 1, reception: -4, setting: -3 },
  libero: { reception: 4, dig: 4, forearmPass: 3, attack: -8, block: -8, servePower: -6, jump: -2 },
};

/** Le profil masculin pèse plus sur le physique, le féminin sur la technique et la lecture. */
const GENDER_BIAS: Record<Gender, Partial<Record<keyof Attributes, number>>> = {
  male: { jump: 1, strength: 1, servePower: 1 },
  female: { reception: 1, dig: 1, gameReading: 1, decisions: 0.5 },
};

const SKILL_KEYS = [
  'servePower',
  'serveAccuracy',
  'reception',
  'setting',
  'attack',
  'block',
  'dig',
  'forearmPass',
  'jump',
  'speed',
  'stamina',
  'strength',
  'gameReading',
  'composure',
  'decisions',
  'leadership',
  'consistency',
  'aggression',
] as const satisfies readonly (keyof Attributes)[];

/** Tirage gaussien (Box-Muller) à partir du PRNG. */
export function gaussian(rng: Rng, mean = 0, sd = 1): number {
  const u = 1 - rng.next();
  const v = rng.next();
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export interface PlayerSpec {
  id: string;
  role: Role;
  gender: Gender;
  /** Niveau moyen visé, sur l'échelle 1-20 (12 = bon niveau national). */
  level: number;
}

export function generatePlayer(rng: Rng, spec: PlayerSpec): Player {
  const bias = ROLE_BIAS[spec.role];
  const gender = GENDER_BIAS[spec.gender];
  const attributes = { height: 0 } as Attributes;
  for (const key of SKILL_KEYS) {
    const value = gaussian(rng, spec.level + (bias[key] ?? 0) + (gender[key] ?? 0), 1.8);
    attributes[key] = Math.round(clamp(value, 1, 20));
  }
  attributes.height = Math.round(gaussian(rng, HEIGHT[spec.gender][spec.role], 5));
  const first = rng.pick(FIRST_NAMES[spec.gender]);
  return {
    id: spec.id,
    name: `${first} ${rng.pick(LAST_NAMES)}`,
    gender: spec.gender,
    role: spec.role,
    attributes,
  };
}

export interface TeamSpec {
  id: string;
  name: string;
  gender: Gender;
  level: number;
}

/** Effectif type de 14 joueurs. */
const SQUAD: readonly Role[] = [
  'setter',
  'setter',
  'outside',
  'outside',
  'outside',
  'outside',
  'middle',
  'middle',
  'middle',
  'opposite',
  'opposite',
  'libero',
  'libero',
  'outside',
];

/**
 * Génère une équipe et une tactique 5-1 par défaut : passeur en 1, réceptionneur-attaquant en 2,
 * central en 3, pointu en 4, réceptionneur-attaquant en 5, central en 6.
 */
export function generateTeam(rng: Rng, spec: TeamSpec): Team {
  const players = SQUAD.map((role, i) =>
    generatePlayer(rng, {
      id: `${spec.id}-${i + 1}`,
      role,
      gender: spec.gender,
      level: spec.level,
    }),
  );
  const byRole = (role: Role) => players.filter((p) => p.role === role).map((p) => p.id);
  const [s1] = byRole('setter');
  const [oh1, oh2] = byRole('outside');
  const [mb1, mb2] = byRole('middle');
  const [opp] = byRole('opposite');
  const [libero] = byRole('libero');
  const tactic: Tactic = {
    system: '5-1',
    startingSix: [s1, oh1, mb1, opp, oh2, mb2] as Tactic['startingSix'],
    ...(libero !== undefined ? { libero } : {}),
    serveType: 'auto',
    serveTarget: { kind: 'spread' },
    receptionScheme: 3,
    attackDistribution: { outside: 4, middle: 2, opposite: 3, back: 1 },
    tempo: 'normal',
  };
  return { id: spec.id, name: spec.name, players, tactic };
}
