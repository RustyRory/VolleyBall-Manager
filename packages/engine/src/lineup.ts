import type { CourtPosition, GameSystem, MatchRules, OnCourt, Player, Role, Team } from './types';

/** Erreur levée quand une décision viole le règlement (remplacement, temps mort, composition). */
export class MatchRuleError extends Error {
  override name = 'MatchRuleError';
}

/** Positions 1 à 6 : l'indice 0 du tableau correspond à la position 1. */
export const POSITIONS: readonly CourtPosition[] = [1, 2, 3, 4, 5, 6];

export function isFrontRow(position: CourtPosition): boolean {
  return position === 2 || position === 3 || position === 4;
}

/** Joueurs aux positions 1 à 6, par identifiant. */
export type Slots = [string, string, string, string, string, string];

/**
 * Rotation dans le sens des aiguilles d'une montre : le joueur en 2 passe en 1 et sert,
 * le joueur en 1 passe en 6, etc.
 */
export function rotate(slots: Slots): Slots {
  const [p1, p2, p3, p4, p5, p6] = slots;
  return [p2, p3, p4, p5, p6, p1];
}

interface SubstitutionRecord {
  starter: string;
  sub: string;
  returned: boolean;
  /** Poste que tenait le titulaire, qu'il retrouve à son retour. */
  starterRole?: Role;
}

/** État d'une équipe pendant un set : rotation, remplacements et temps morts. */
export interface TeamState {
  slots: Slots;
  /** Poste joué par chaque joueur sur le terrain. */
  roles: Record<string, Role>;
  liberoReplaces: string[];
  substitutions: SubstitutionRecord[];
  timeoutsUsed: number;
}

export function findPlayer(team: Team, id: string): Player {
  const player = team.players.find((p) => p.id === id);
  if (!player) throw new MatchRuleError(`Joueur inconnu dans ${team.name} : ${id}`);
  return player;
}

/** Vérifie la composition de départ d'une équipe et lève une MatchRuleError si elle est invalide. */
export function validateTactic(team: Team): void {
  const { startingSix, libero } = team.tactic;
  if (new Set(startingSix).size !== 6) {
    throw new MatchRuleError(`${team.name} : le six de départ doit compter six joueurs différents`);
  }
  startingSix.forEach((id) => findPlayer(team, id));
  if (libero !== undefined) {
    findPlayer(team, libero);
    if (startingSix.includes(libero)) {
      throw new MatchRuleError(`${team.name} : le libéro ne peut pas figurer dans le six de base`);
    }
  }
  for (const id of team.tactic.liberoReplaces ?? []) {
    if (!startingSix.includes(id)) {
      throw new MatchRuleError(
        `${team.name} : le libéro ne peut remplacer qu'un titulaire (${id})`,
      );
    }
  }
}

/** État de l'équipe au début d'un set : rotation de départ, compteurs à zéro. */
export function initialTeamState(team: Team): TeamState {
  const { startingSix, roles = {} } = team.tactic;
  const roleOf: Record<string, Role> = {};
  for (const id of startingSix) {
    const role = roles[id] ?? findPlayer(team, id).role;
    roleOf[id] = role === 'libero' ? 'outside' : role;
  }
  const liberoReplaces =
    team.tactic.liberoReplaces ?? startingSix.filter((id) => roleOf[id] === 'middle');
  return {
    slots: [...startingSix] as Slots,
    roles: roleOf,
    liberoReplaces: [...liberoReplaces],
    substitutions: [],
    timeoutsUsed: 0,
  };
}

/**
 * Joueurs effectivement sur le terrain pour un échange. Le libéro entre à l'arrière à la place
 * d'un joueur qu'il remplace, sauf au service si les règles l'interdisent.
 */
export function onCourt(
  team: Team,
  state: TeamState,
  serving: boolean,
  rules: MatchRules,
): OnCourt[] {
  const players = state.slots.map((id, i) => ({
    position: POSITIONS[i] as CourtPosition,
    player: findPlayer(team, id),
    role: state.roles[id] ?? 'outside',
  }));
  const liberoId = team.tactic.libero;
  if (liberoId === undefined) return players;
  const libero = findPlayer(team, liberoId);
  // Ordre de préférence : 5, 6 puis 1 (le libéro ne remplace qu'un joueur à la fois).
  for (const position of [5, 6, 1] as const) {
    const current = players[position - 1];
    if (!current || !state.liberoReplaces.includes(current.player.id)) continue;
    if (position === 1 && serving && !rules.liberoCanServe) continue;
    players[position - 1] = { position, player: libero, role: 'libero' };
    break;
  }
  return players;
}

/**
 * Passeur de l'échange selon le système : en 5-1 le passeur unique, en 6-2 le passeur arrière,
 * en 4-2 le passeur avant. Sans passeur sur le terrain, le meilleur passeur disponible.
 */
export function pickSetter(court: readonly OnCourt[], system: GameSystem): OnCourt {
  const setters = court.filter((c) => c.role === 'setter');
  const prefer =
    system === '6-2'
      ? setters.find((c) => !isFrontRow(c.position))
      : system === '4-2'
        ? setters.find((c) => isFrontRow(c.position))
        : undefined;
  const chosen = prefer ?? setters[0];
  if (chosen) return chosen;
  return bestBy(
    court.filter((c) => c.role !== 'libero'),
    (c) => c.player.attributes.setting,
  );
}

export type AttackCategory = 'outside' | 'middle' | 'opposite' | 'back';

export interface AttackOption {
  attacker: OnCourt;
  category: AttackCategory;
}

/**
 * Attaquants possibles une fois le passeur désigné : toute la ligne avant (un passeur avant qui
 * ne passe pas attaque comme un pointu), plus les attaques arrière depuis les positions 1 et 6.
 */
export function attackOptions(court: readonly OnCourt[], setter: OnCourt): AttackOption[] {
  const options: AttackOption[] = [];
  for (const c of court) {
    if (c === setter || c.role === 'libero') continue;
    if (isFrontRow(c.position)) {
      const category: AttackCategory =
        c.role === 'middle' ? 'middle' : c.role === 'outside' ? 'outside' : 'opposite';
      options.push({ attacker: c, category });
    } else if (
      (c.position === 1 || c.position === 6) &&
      c.role !== 'setter' &&
      c.role !== 'middle'
    ) {
      options.push({ attacker: c, category: 'back' });
    }
  }
  return options;
}

/** Position adverse qui fait face à une attaque partant de cette position. */
export function facingPosition(position: CourtPosition): CourtPosition {
  switch (position) {
    case 4:
    case 5:
      return 2;
    case 3:
    case 6:
      return 3;
    default:
      return 4;
  }
}

/** Nombre de remplacements utilisés dans le set. */
export function substitutionsUsed(state: TeamState): number {
  return state.substitutions.reduce((n, s) => n + (s.returned ? 2 : 1), 0);
}

/**
 * Joueurs autorisés à remplacer `outId` (règles FIVB 15.6) : un remplaçant ne peut être remplacé
 * que par le titulaire qu'il a remplacé ; un titulaire sorti puis revenu ne ressort plus ; un
 * remplaçant n'entre qu'une fois par set, et le libéro n'entre jamais par un remplacement.
 */
export function eligibleSubstitutes(team: Team, state: TeamState, outId: string): string[] {
  if (!state.slots.includes(outId)) return [];
  const asSub = state.substitutions.find((s) => s.sub === outId && !s.returned);
  if (asSub) return [asSub.starter];
  if (state.substitutions.some((s) => s.starter === outId || s.sub === outId)) return [];
  return team.players
    .filter(
      (p) =>
        p.id !== team.tactic.libero &&
        !p.injury &&
        !state.slots.includes(p.id) &&
        !state.substitutions.some((s) => s.sub === p.id || s.starter === p.id),
    )
    .map((p) => p.id);
}

/**
 * Remplacement réglementaire : un titulaire sort une fois et ne peut revenir qu'à sa place,
 * à la place de son remplaçant ; un remplaçant n'entre qu'une fois par set.
 *
 * Le joueur qui entre prend par défaut le poste de celui qui sort ; `role` permet de lui donner
 * un autre poste (double changement passeur-pointu : le passeur qui entre derrière fait la passe).
 * Un titulaire qui revient retrouve son poste.
 */
export function substitute(
  team: Team,
  state: TeamState,
  outId: string,
  inId: string,
  rules: MatchRules,
  role?: Role,
): void {
  const slot = state.slots.indexOf(outId);
  if (slot < 0) throw new MatchRuleError(`${outId} n'est pas sur le terrain`);
  const incoming = findPlayer(team, inId);
  if (incoming.injury) throw new MatchRuleError(`${incoming.name} est blessé`);
  if (inId === team.tactic.libero) {
    throw new MatchRuleError('Le libéro ne peut pas entrer par un remplacement');
  }
  if (role === 'libero') throw new MatchRuleError('Un remplaçant ne peut pas jouer libéro');
  if (state.slots.includes(inId)) throw new MatchRuleError(`${inId} est déjà sur le terrain`);
  if (substitutionsUsed(state) >= rules.substitutionsPerSet) {
    throw new MatchRuleError(
      `Plus de remplacement disponible (${rules.substitutionsPerSet} par set)`,
    );
  }

  const outRole = state.roles[outId] ?? 'outside';
  let inRole: Role = role ?? outRole;
  const asSub = state.substitutions.find((s) => s.sub === outId && !s.returned);
  if (asSub) {
    if (asSub.starter !== inId) {
      throw new MatchRuleError(`${outId} ne peut être remplacé que par ${asSub.starter}`);
    }
    asSub.returned = true;
    inRole = role ?? asSub.starterRole ?? outRole;
  } else {
    if (state.substitutions.some((s) => s.starter === outId)) {
      throw new MatchRuleError(`${outId} est déjà sorti une fois dans ce set`);
    }
    if (state.substitutions.some((s) => s.sub === inId || s.starter === inId)) {
      throw new MatchRuleError(`${inId} a déjà participé à un remplacement dans ce set`);
    }
    state.substitutions.push({ starter: outId, sub: inId, returned: false, starterRole: outRole });
  }

  state.slots[slot] = inId;
  state.roles[inId] = inRole;
  delete state.roles[outId];
  state.liberoReplaces = state.liberoReplaces.map((id) => (id === outId ? inId : id));
}

function bestBy<T>(items: readonly T[], score: (item: T) => number): T {
  let best = items[0];
  if (best === undefined) throw new MatchRuleError('Aucun joueur disponible');
  for (const item of items) if (score(item) > score(best)) best = item;
  return best;
}
