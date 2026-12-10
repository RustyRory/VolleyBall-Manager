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

/** Taille moyenne (cm) par poste et par genre, au niveau professionnel. */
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
  attributes.height = Math.round(
    gaussian(
      rng,
      HEIGHT[spec.gender][spec.role] + heightOffset(spec.level),
      heightSpread(spec.level),
    ),
  );
  const first = rng.pick(FIRST_NAMES[spec.gender]);
  const secondary = secondaryRolesFor(rng, spec.role, spec.level);
  return {
    id: spec.id,
    name: `${first} ${rng.pick(LAST_NAMES)}`,
    gender: spec.gender,
    role: spec.role,
    ...(secondary.length ? { secondaryRoles: secondary } : {}),
    attributes,
  };
}

/**
 * Écart de taille au gabarit professionnel selon le niveau (échelle 1-20) : les grands gabarits
 * se concentrent en haut de la pyramide. Environ -15 cm en Départementale, 0 en Pro A.
 */
export function heightOffset(level: number): number {
  return clamp(-1.6 * (13.5 - level), -16, 2);
}

/** Plus de variété de gabarits en bas de la pyramide, où le recrutement est local. */
const heightSpread = (level: number) => (level < 9 ? 6.5 : 5);

/** Postes voisins qu'un joueur peut tenir sans pénalité. */
const NEIGHBOUR_ROLES: Record<Role, readonly Role[]> = {
  setter: ['opposite'],
  outside: ['opposite', 'libero'],
  middle: ['opposite'],
  opposite: ['outside'],
  libero: ['outside'],
};

/** Polyvalence : fréquente chez les amateurs, où chacun dépanne, plus rare chez les pros. */
function secondaryRolesFor(rng: Rng, role: Role, level: number): Role[] {
  const chance = clamp(0.45 - 0.025 * level, 0.08, 0.4);
  return NEIGHBOUR_ROLES[role].filter(() => rng.next() < chance);
}

export interface TeamSpec {
  id: string;
  name: string;
  gender: Gender;
  level: number;
  /** Postes de l'effectif ; par défaut, une composition réaliste pour le niveau (`squadRoles`). */
  roles?: readonly Role[];
}

/** Effectif type de 14 joueurs, dans un ordre fixe (tests et calibrage). */
export const STANDARD_SQUAD: readonly Role[] = [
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
 * Composition de l'effectif selon le niveau : 8 à 12 joueurs en Départementale, souvent un seul
 * passeur et pas toujours de libéro ; 13 à 14 en professionnel, deux joueurs par poste au moins.
 */
export function squadRoles(rng: Rng, level: number): Role[] {
  const pick = (min: number, max: number) => rng.int(min, max);
  const pro = level >= 12;
  const national = level >= 9;
  const regional = level >= 6.5;
  const counts: Record<Role, number> = pro
    ? { setter: 2, outside: pick(4, 5), middle: pick(3, 4), opposite: 2, libero: 2 }
    : national
      ? { setter: 2, outside: pick(4, 5), middle: 3, opposite: pick(1, 2), libero: pick(1, 2) }
      : regional
        ? { setter: pick(1, 2), outside: 4, middle: pick(2, 3), opposite: pick(1, 2), libero: 1 }
        : {
            setter: pick(1, 2),
            outside: 4,
            middle: pick(2, 3),
            opposite: pick(1, 2),
            libero: pick(0, 1),
          };
  const roles: Role[] = [];
  for (const role of ['setter', 'outside', 'middle', 'opposite', 'libero'] as const) {
    for (let i = 0; i < counts[role]; i += 1) roles.push(role);
  }
  return roles;
}

/**
 * Génère une équipe et une tactique 5-1 par défaut : passeur en 1, réceptionneur-attaquant en 2,
 * central en 3, pointu en 4, réceptionneur-attaquant en 5, central en 6.
 */
export function generateTeam(rng: Rng, spec: TeamSpec): Team {
  const players = (spec.roles ?? squadRoles(rng, spec.level)).map((role, i) =>
    generatePlayer(rng, {
      id: `${spec.id}-${i + 1}`,
      role,
      gender: spec.gender,
      level: spec.level,
    }),
  );
  // Premier joueur disponible du poste, sinon un polyvalent, sinon n'importe quel joueur de champ.
  const taken = new Set<string>();
  const roles: Record<string, Role> = {};
  const take = (role: Role): string => {
    const p =
      players.find((x) => !taken.has(x.id) && x.role === role) ??
      players.find((x) => !taken.has(x.id) && x.secondaryRoles?.includes(role)) ??
      players.find((x) => !taken.has(x.id) && x.role !== 'libero');
    if (!p) throw new Error(`${spec.name} : pas assez de joueurs pour composer un six`);
    taken.add(p.id);
    if (p.role !== role) roles[p.id] = role;
    return p.id;
  };
  const s1 = take('setter');
  const opp = take('opposite');
  const oh1 = take('outside');
  const oh2 = take('outside');
  const mb1 = take('middle');
  const mb2 = take('middle');
  const libero = players.find((p) => p.role === 'libero')?.id;
  const tactic: Tactic = {
    system: '5-1',
    startingSix: [s1, oh1, mb1, opp, oh2, mb2],
    ...(Object.keys(roles).length ? { roles } : {}),
    ...(libero !== undefined ? { libero } : {}),
    serveType: 'auto',
    serveTarget: { kind: 'spread' },
    receptionScheme: 3,
    attackDistribution: { outside: 4, middle: 2, opposite: 3, back: 1 },
    tempo: 'normal',
  };
  return { id: spec.id, name: spec.name, players, tactic };
}
