import { createRng, generatePlayer, overallRating } from '@vbm/engine';
import type { Gender, Player, Rng, Team } from '@vbm/engine';
import { hashSeed } from './season';
import { NEUTRAL_CONDITION, autoLineup, teamRating } from './squad';
import { clamp, gaussian } from './world';

/**
 * Évolution des joueurs du club au fil des saisons : âge, potentiel, progression des jeunes,
 * déclin physique des anciens, retraites et arrivées du centre de formation.
 */

const PHYSICAL = ['jump', 'speed', 'stamina', 'strength'] as const;
const MENTAL = ['gameReading', 'composure', 'decisions', 'leadership', 'consistency'] as const;
const TECHNICAL = [
  'servePower',
  'serveAccuracy',
  'reception',
  'setting',
  'attack',
  'block',
  'dig',
  'forearmPass',
  'aggression',
] as const;

type SkillKey = (typeof PHYSICAL)[number] | (typeof MENTAL)[number] | (typeof TECHNICAL)[number];

const round2 = (x: number) => Math.round(x * 100) / 100;

/** Marge de progression selon l'âge : un jeune a plus à gagner qu'un joueur fait. */
function headroomAt(rng: Rng, age: number): number {
  const [mean, sd] =
    age <= 19
      ? [3.5, 1.3]
      : age <= 21
        ? [2.8, 1.2]
        : age <= 24
          ? [1.8, 1]
          : age <= 27
            ? [0.8, 0.6]
            : [0.3, 0.3];
  return Math.max(0, gaussian(rng, mean, sd));
}

/** Âge et potentiel d'un joueur qui n'en a pas encore, tirés de la graine et de son identifiant. */
export function withBio(seed: number, player: Player): Player {
  if (player.age !== undefined && player.potential !== undefined) return player;
  const rng = createRng(hashSeed(seed, 'bio', player.id));
  const age = player.age ?? Math.round(clamp(gaussian(rng, 25, 4), 18, 35));
  const potential =
    player.potential ?? round2(Math.min(20, overallRating(player) + headroomAt(rng, age)));
  return { ...player, age, potential };
}

export function withBios(seed: number, team: Team): Team {
  return { ...team, players: team.players.map((p) => withBio(seed, p)) };
}

/** Probabilité de prendre sa retraite à l'intersaison, à l'âge atteint. */
export function retirementChance(age: number): number {
  if (age < 33) return 0;
  if (age >= 38) return 1;
  return Math.min(0.95, 0.15 + 0.2 * (age - 33));
}

/** Progression ou déclin d'un été, par famille d'attributs. */
function offseasonDelta(
  rng: Rng,
  player: Player,
): Record<'physical' | 'mental' | 'technical', number> {
  const age = player.age ?? 25;
  const room =
    player.potential === undefined
      ? 1
      : clamp((player.potential - overallRating(player)) / 1.5, 0, 1);
  const growth = (age <= 20 ? 0.8 : age <= 23 ? 0.5 : age <= 26 ? 0.2 : 0) * room;
  const decline = age <= 28 ? 0 : age <= 30 ? 0.25 : age <= 32 ? 0.5 : age <= 34 ? 0.8 : 1.2;
  const noise = () => 0.5 + rng.next();
  return {
    physical: (growth - decline) * noise(),
    technical: (growth - (age >= 32 ? 0.3 : 0)) * noise(),
    mental: (growth + (age >= 26 && age <= 33 ? 0.15 : 0)) * noise(),
  };
}

export interface PlayerChange {
  id: string;
  name: string;
  age: number;
  /** Note globale au poste, avant et après l'été. */
  before: number;
  after: number;
}

export interface Offseason {
  team: Team;
  retired: PlayerChange[];
  arrivals: PlayerChange[];
  /** Joueurs restés au club, avec l'évolution de leur note. */
  changes: PlayerChange[];
}

export interface OffseasonInput {
  seed: number;
  /** Saison qui vient de se terminer. */
  year: number;
  gender: Gender;
  /** Niveau du club sur l'échelle de génération (sert à doser les jeunes du centre). */
  clubLevel: number;
}

/**
 * Intersaison du club : tout le monde prend un an, progresse ou décline ; les anciens peuvent
 * partir à la retraite et sont remplacés poste pour poste par des jeunes formés au club.
 * La composition est refaite automatiquement si un titulaire est parti.
 */
export function offseason(
  team: Team,
  { seed, year, gender, clubLevel }: OffseasonInput,
): Offseason {
  const rng = createRng(hashSeed(seed, year, 'intersaison', team.id));
  const retired: PlayerChange[] = [];
  const changes: PlayerChange[] = [];
  const stayed: Player[] = [];
  for (const raw of team.players) {
    const player = withBio(seed, raw);
    const age = player.age! + 1;
    const before = round2(overallRating(player));
    if (rng.next() < retirementChance(age)) {
      retired.push({ id: player.id, name: player.name, age, before, after: before });
      continue;
    }
    const delta = offseasonDelta(rng, player);
    const attributes = { ...player.attributes };
    const apply = (keys: readonly SkillKey[], d: number) => {
      for (const key of keys) attributes[key] = round2(clamp(attributes[key] + d, 1, 20));
    };
    apply(PHYSICAL, delta.physical);
    apply(TECHNICAL, delta.technical);
    apply(MENTAL, delta.mental);
    const next: Player = { ...player, age, attributes, condition: { ...NEUTRAL_CONDITION } };
    changes.push({
      id: player.id,
      name: player.name,
      age,
      before,
      after: round2(overallRating(next)),
    });
    stayed.push(next);
  }

  const arrivals: PlayerChange[] = [];
  const youngsters = retired.map((r, i) => {
    const role = team.players.find((p) => p.id === r.id)!.role;
    const young = generatePlayer(rng, {
      id: `${team.id}-f${year + 1}-${i + 1}`,
      role,
      gender,
      level: clubLevel - 1.5 + gaussian(rng, 0, 0.8),
    });
    const age = rng.int(17, 19);
    const overall = round2(overallRating(young));
    const potential = round2(Math.min(20, overall + Math.max(1, gaussian(rng, 3.5, 1.5))));
    arrivals.push({ id: young.id, name: young.name, age, before: overall, after: overall });
    return { ...young, age, potential, condition: { ...NEUTRAL_CONDITION } };
  });

  const players = [...stayed, ...youngsters];
  let next: Team = { ...team, players };
  const ids = new Set(players.map((p) => p.id));
  const { startingSix, libero } = team.tactic;
  if (!startingSix.every((id) => ids.has(id)) || (libero !== undefined && !ids.has(libero))) {
    next = { ...next, tactic: autoLineup(next, team.tactic.system) };
  }
  return { team: next, retired, arrivals, changes };
}

/**
 * Note de l'effectif indépendante des choix de l'entraîneur : celle de la meilleure composition
 * automatique dans le système du club. Sert à faire suivre la note du club à son effectif.
 */
export function squadRating(team: Team): number {
  return teamRating({ ...team, tactic: autoLineup(team, team.tactic.system) });
}
