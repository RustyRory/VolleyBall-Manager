import { overallRating } from '@vbm/engine';
import type { Player, Rng, Role, Team } from '@vbm/engine';
import { clamp } from './world';

/**
 * Blessures du club du joueur : elles surviennent à l'entraînement et en match, plus souvent quand
 * on est fatigué, qu'on s'entraîne dur ou qu'on vieillit. Un blessé ne joue pas et ne progresse pas.
 */

interface InjuryKind {
  label: string;
  min: number;
  max: number;
  weight: number;
}

/** Blessures courantes du volley, de la plus bénigne à la plus grave, avec leur fréquence. */
export const INJURY_KINDS: readonly InjuryKind[] = [
  { label: 'Contracture', min: 1, max: 1, weight: 30 },
  { label: 'Entorse de la cheville', min: 2, max: 4, weight: 22 },
  { label: 'Doigt luxé', min: 1, max: 2, weight: 15 },
  { label: 'Douleur à l’épaule', min: 1, max: 3, weight: 12 },
  { label: 'Lombalgie', min: 1, max: 2, weight: 10 },
  { label: 'Tendinite rotulienne', min: 2, max: 5, weight: 6 },
  { label: 'Déchirure musculaire', min: 3, max: 6, weight: 4 },
  { label: 'Rupture des ligaments croisés', min: 20, max: 30, weight: 1 },
];

/** Risque hebdomadaire de base : une semaine normale d'entraînement, et un match. */
export const TRAINING_INJURY_RATE = 0.004;
export const MATCH_INJURY_RATE = 0.012;

/**
 * Probabilité qu'un joueur valide se blesse cette semaine. `trainingRisk` mesure la semaine
 * d'entraînement (1 = deux séances normales, 0 = dispensé ou au repos, voir `trainingRisk`).
 */
export function injuryChance(player: Player, trainingRisk: number, played: boolean): number {
  const base = TRAINING_INJURY_RATE * trainingRisk + (played ? MATCH_INJURY_RATE : 0);
  const fatigue = 1 + (player.condition?.fatigue ?? 0) / 60;
  const age = (player.age ?? 25) >= 30 ? 1.3 : 1;
  const stamina = clamp(1.2 - player.attributes.stamina / 50, 0.8, 1.2);
  return base * fatigue * age * stamina;
}

function drawInjury(rng: Rng): { label: string; weeks: number } {
  const total = INJURY_KINDS.reduce((a, k) => a + k.weight, 0);
  let r = rng.next() * total;
  for (const kind of INJURY_KINDS) {
    r -= kind.weight;
    if (r <= 0) return { label: kind.label, weeks: rng.int(kind.min, kind.max) };
  }
  const last = INJURY_KINDS.at(-1)!;
  return { label: last.label, weeks: last.min };
}

export interface InjuryNews {
  id: string;
  name: string;
  label: string;
  weeks: number;
}

export interface LineupChange {
  out: string;
  in: string;
  role: Role;
}

export interface WeekReport {
  injured: InjuryNews[];
  recovered: { id: string; name: string }[];
  /** Changements faits dans la composition pour remplacer les blessés. */
  replaced: LineupChange[];
}

/** Semaine médicale : les blessés guérissent d'une semaine, de nouveaux joueurs se blessent. */
export function injuryWeek(
  rng: Rng,
  team: Team,
  {
    trainingRisk,
    played,
  }: { trainingRisk: (player: Player) => number; played: ReadonlySet<string> },
): { team: Team; injured: InjuryNews[]; recovered: { id: string; name: string }[] } {
  const injured: InjuryNews[] = [];
  const recovered: { id: string; name: string }[] = [];
  const players = team.players.map((p): Player => {
    if (p.injury) {
      const weeks = p.injury.weeks - 1;
      if (weeks > 0) return { ...p, injury: { ...p.injury, weeks } };
      recovered.push({ id: p.id, name: p.name });
      const { injury: _healed, ...rest } = p;
      void _healed;
      return rest;
    }
    if (rng.next() >= injuryChance(p, trainingRisk(p), played.has(p.id))) return p;
    const injury = drawInjury(rng);
    injured.push({ id: p.id, name: p.name, ...injury });
    return { ...p, injury };
  });
  return { team: { ...team, players }, injured, recovered };
}

/** Fait passer des semaines d'un coup (l'intersaison). */
export function healWeeks(team: Team, weeks: number): Team {
  return {
    ...team,
    players: team.players.map((p) => {
      if (!p.injury) return p;
      if (p.injury.weeks > weeks)
        return { ...p, injury: { ...p.injury, weeks: p.injury.weeks - weeks } };
      const { injury: _healed, ...rest } = p;
      void _healed;
      return rest;
    }),
  };
}

/**
 * Remplace les blessés de la composition, poste pour poste, en gardant le reste des choix de
 * l'entraîneur : un joueur valide du poste, sinon un polyvalent, sinon le meilleur valide. Sans
 * joueur valide, le blessé reste (il joue diminué plutôt que de laisser un trou).
 */
export function repairLineup(team: Team): { team: Team; replaced: LineupChange[] } {
  const { tactic } = team;
  const byId = new Map(team.players.map((p) => [p.id, p]));
  const inLineup = new Set([...tactic.startingSix, ...(tactic.libero ? [tactic.libero] : [])]);
  const replaced: LineupChange[] = [];
  const roles = { ...(tactic.roles ?? {}) };
  const candidates = (role: Role) =>
    team.players
      .filter(
        (p) =>
          !p.injury &&
          !inLineup.has(p.id) &&
          (role === 'libero'
            ? p.role === 'libero' || !!p.secondaryRoles?.includes('libero')
            : p.role !== 'libero'),
      )
      .sort(
        (a, b) =>
          Number(b.role === role || !!b.secondaryRoles?.includes(role)) -
            Number(a.role === role || !!a.secondaryRoles?.includes(role)) ||
          overallRating(b, role) - overallRating(a, role),
      );

  const six = tactic.startingSix.map((id) => {
    const player = byId.get(id);
    if (!player?.injury) return id;
    const role = roles[id] ?? player.role;
    const sub = candidates(role)[0];
    if (!sub) return id;
    inLineup.add(sub.id);
    delete roles[id];
    if (sub.role !== role) roles[sub.id] = role;
    replaced.push({ out: id, in: sub.id, role });
    return sub.id;
  }) as unknown as Team['tactic']['startingSix'];

  const liberoReplaces = (tactic.liberoReplaces ?? []).map(
    (id) => replaced.find((r) => r.out === id)?.in ?? id,
  );
  let libero = tactic.libero;
  const liberoHurt = libero !== undefined && !!byId.get(libero)?.injury;
  if (liberoHurt) {
    // Un autre libéro, sinon un réceptionneur qui dépanne, sinon on joue sans libéro.
    const sub = candidates('libero')[0];
    if (sub) replaced.push({ out: libero!, in: sub.id, role: 'libero' });
    libero = sub?.id;
  }
  if (!replaced.length && !liberoHurt) return { team, replaced };
  const { libero: _old, ...rest } = tactic;
  void _old;
  return {
    team: {
      ...team,
      tactic: {
        ...rest,
        startingSix: six,
        roles,
        liberoReplaces,
        ...(libero ? { libero } : {}),
      },
    },
    replaced,
  };
}
