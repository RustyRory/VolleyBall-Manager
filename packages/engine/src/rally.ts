import { attackOptions, facingPosition, isFrontRow, pickSetter } from './lineup';
import type { AttackCategory, AttackOption } from './lineup';
import type { Rng } from './rng';
import {
  attackSkill,
  blockSkill,
  clamp,
  digSkill,
  edge,
  eff,
  logistic,
  receptionSkill,
  serveSkill,
  setSkill,
} from './skills';
import type {
  MatchEvent,
  OnCourt,
  PlayProfile,
  ReceptionScheme,
  ServeType,
  Team,
  TeamSide,
  Tempo,
} from './types';

/** Une équipe pendant un échange : ses joueurs sur le terrain, position 1 en tête. */
export interface RallySide {
  side: TeamSide;
  team: Team;
  court: OnCourt[];
}

export interface RallyContext {
  rng: Rng;
  profile: PlayProfile;
  set: number;
  rally: number;
  events: MatchEvent[];
}

export interface RallyResult {
  winner: TeamSide;
  attacks: number;
}

type Quality = 0 | 1 | 2 | 3;

/**
 * Niveaux de référence (échelle 1-20) d'un réceptionneur, d'un attaquant et d'une défense
 * moyens : à ces niveaux, les taux de base du profil s'appliquent tels quels.
 */
const REF_RECEPTION = 13;
const REF_ATTACK = 13.5;
/** Écart attaque-défense moyen (un attaquant est meilleur à son poste qu'un défenseur moyen). */
const REF_DEFENSE = -0.8;

/** Garde-fou : au-delà, l'échange est arrêté (n'arrive pas en pratique). */
const MAX_ATTACKS = 60;

/** Couverture du terrain par le schéma de réception : bonus en réception, coût en attaque. */
const SCHEME_RECEPTION: Record<ReceptionScheme, number> = { 2: -1, 3: 0, 4: 0.7 };
const SCHEME_ATTACK: Record<ReceptionScheme, number> = { 2: 0.4, 3: 0, 4: -0.3 };

/** Joue un échange complet, du service au point, et l'inscrit dans le journal. */
export function playRally(ctx: RallyContext, server: RallySide, receiver: RallySide): RallyResult {
  const serve = resolveServe(ctx, server, receiver);
  if (serve.kind === 'point') return { winner: serve.winner, attacks: 0 };

  let attacking = receiver;
  let defending = server;
  let quality = serve.quality;
  let toucher: string | undefined = serve.receiver;
  let firstBall = true;
  for (let attacks = 1; attacks <= MAX_ATTACKS; attacks++) {
    const result = resolveAttack(ctx, attacking, defending, quality, toucher, firstBall);
    if (result.kind === 'point') return { winner: result.winner, attacks };
    firstBall = false;
    quality = result.quality;
    toucher = result.toucher;
    if (result.side !== attacking.side) [attacking, defending] = [defending, attacking];
  }
  return { winner: ctx.rng.chance(0.5) ? 'home' : 'away', attacks: MAX_ATTACKS };
}

type ServeResult =
  { kind: 'point'; winner: TeamSide } | { kind: 'reception'; quality: 1 | 2 | 3; receiver: string };

function resolveServe(ctx: RallyContext, server: RallySide, receiver: RallySide): ServeResult {
  const { rng, profile } = ctx;
  const { k } = profile;
  const tactic = server.team.tactic;
  const serverPlayer = server.court[0] as OnCourt;
  const type = chooseServeType(rng, profile, tactic.serveType, serverPlayer);
  const skill = serveSkill(serverPlayer, type);

  const receivers = pickReceivers(receiver.court, receiver.team.tactic.receptionScheme);
  const { target, targeted } = chooseServeTarget(ctx, receivers, tactic.serveTarget);
  const base = {
    type: 'serve' as const,
    set: ctx.set,
    rally: ctx.rally,
    team: server.side,
    player: serverPlayer.player.id,
    serveType: type,
    target: target.player.id,
  };

  let pError = profile.serveErrorBase[type] * edge(11 - skill, k);
  if (targeted && type === 'jump') pError *= 1.15;
  if (rng.chance(pError)) {
    ctx.events.push({ ...base, outcome: 'error' });
    return { kind: 'point', winner: receiver.side };
  }

  const recv = receptionSkill(target) + SCHEME_RECEPTION[receiver.team.tactic.receptionScheme];
  const targetPressure = targeted ? 0.5 * (profile.tacticWeight - 1) + 0.3 : 0;
  const pAce =
    profile.aceBase[type] * edge(REF_RECEPTION + 0.4 * (skill - 11) + targetPressure - recv, k);
  if (rng.chance(pAce)) {
    ctx.events.push({ ...base, outcome: 'ace' });
    pushReception(ctx, receiver.side, target, 0);
    return { kind: 'point', winner: server.side };
  }

  ctx.events.push({ ...base, outcome: 'in' });
  const pressure = profile.servePressure[type] + 0.4 * (skill - 11) + targetPressure;
  const quality = drawQuality(rng, logistic(k * (recv - REF_RECEPTION - pressure)));
  pushReception(ctx, receiver.side, target, quality);
  return { kind: 'reception', quality, receiver: target.player.id };
}

function pushReception(ctx: RallyContext, team: TeamSide, c: OnCourt, quality: Quality): void {
  ctx.events.push({
    type: 'reception',
    set: ctx.set,
    rally: ctx.rally,
    team,
    player: c.player.id,
    quality,
  });
}

/** Qualité 1 à 3 tirée selon x, la probabilité de bien jouer le ballon. */
function drawQuality(rng: Rng, x: number): 1 | 2 | 3 {
  return (weightedIndex(rng, [(1 - x) ** 2, 2 * x * (1 - x), 1.5 * x * x]) + 1) as 1 | 2 | 3;
}

function chooseServeType(
  rng: Rng,
  profile: PlayProfile,
  choice: ServeType | 'auto',
  server: OnCourt,
): ServeType {
  if (choice !== 'auto') return choice;
  // Un serveur peu puissant smashe moins souvent.
  const power = eff(server, 'servePower');
  const weights = [
    profile.serveMix.jump * clamp(power / 12, 0.2, 1.6),
    profile.serveMix.float,
    profile.serveMix.safe,
  ];
  return (['jump', 'float', 'safe'] as const)[weightedIndex(rng, weights)] as ServeType;
}

/** Réceptionneurs prévus par le schéma : libéro d'abord, puis réceptionneurs-attaquants. */
export function pickReceivers(court: readonly OnCourt[], scheme: ReceptionScheme): OnCourt[] {
  const order: Record<OnCourt['role'], number> = {
    libero: 0,
    outside: 1,
    opposite: 2,
    middle: 3,
    setter: 4,
  };
  const sorted = [...court].sort(
    (a, b) =>
      order[a.role] - order[b.role] ||
      Number(isFrontRow(a.position)) - Number(isFrontRow(b.position)) ||
      a.position - b.position,
  );
  return sorted.slice(0, scheme);
}

function chooseServeTarget(
  ctx: RallyContext,
  receivers: readonly OnCourt[],
  target: Team['tactic']['serveTarget'],
): { target: OnCourt; targeted: boolean } {
  const { rng, profile } = ctx;
  const spread = () => {
    const weights = receivers.map((r) => (r.role === 'libero' ? 1.3 : 1));
    return receivers[weightedIndex(rng, weights)] as OnCourt;
  };
  // Le serveur ne touche pas sa cible à chaque fois ; la tactique pèse plus en féminin.
  const hit = clamp(0.5 + 0.25 * profile.tacticWeight, 0, 0.9);
  if (target.kind === 'weakest') {
    const weakest = receivers.reduce((a, b) => (receptionSkill(b) < receptionSkill(a) ? b : a));
    if (rng.chance(hit)) return { target: weakest, targeted: true };
  } else if (target.kind === 'player') {
    const chosen = receivers.find((r) => r.player.id === target.id);
    if (chosen && rng.chance(hit)) return { target: chosen, targeted: true };
  }
  return { target: spread(), targeted: false };
}

type AttackResult =
  | { kind: 'point'; winner: TeamSide }
  | { kind: 'continue'; side: TeamSide; quality: 1 | 2 | 3; toucher: string | undefined };

const BASE_BLOCKERS: Record<Tempo, number> = { fast: 1.1, normal: 1.8, high: 2.4 };
const TEMPO_SET_BONUS: Record<Tempo, number> = { fast: -0.3, normal: 0, high: -0.6 };

function resolveAttack(
  ctx: RallyContext,
  attacking: RallySide,
  defending: RallySide,
  quality: 1 | 2 | 3,
  toucher: string | undefined,
  firstBall: boolean,
): AttackResult {
  const { rng, profile } = ctx;
  const { k } = profile;
  const tactic = attacking.team.tactic;

  // Passe : le passeur du système, sauf s'il vient de jouer le ballon.
  let setter = pickSetter(attacking.court, tactic.system);
  const backup = setter.player.id === toucher;
  if (backup) {
    const others = attacking.court.filter((c) => c.player.id !== toucher);
    setter = others.reduce((a, b) => (setSkill(b) > setSkill(a) ? b : a));
  }
  const q = backup ? (Math.min(quality, 2) as 1 | 2) : quality;
  let tempo: Tempo = q === 1 || backup ? 'high' : tactic.tempo;
  if (tempo === 'fast' && q === 2) tempo = 'normal';

  const options = attackOptions(attacking.court, setter);
  const availability = (category: AttackCategory) =>
    category === 'middle' ? [0, 0, 0.5, 1][q] : category === 'back' ? [0, 0.3, 0.7, 1][q] : 1;
  const dist = tactic.attackDistribution;
  const setScore = setSkill(setter);
  const sharpness = 1 + (eff(setter, 'decisions') - 10) / 10;
  const weights = options.map(
    (o) =>
      dist[o.category] *
      (availability(o.category) ?? 0) *
      (Math.max(attackSkill(o.attacker, profile), 1) / 12) ** sharpness,
  );
  const fallback = weights.every((w) => w <= 0);
  const option = options[
    weightedIndex(rng, fallback ? options.map((o) => (o.category === 'middle' ? 0 : 1)) : weights)
  ] as AttackOption;
  const attacker = option.attacker;

  const setBonus = 0.15 * (setScore - 12) + (q - 2) * 0.8 + TEMPO_SET_BONUS[tempo];
  const setQuality: 1 | 2 | 3 = setBonus > 0.6 ? 3 : setBonus > -0.6 ? 2 : 1;
  const pSetError =
    (0.008 + (tempo === 'fast' ? 0.02 : 0) + (q === 1 ? 0.015 : 0)) * edge(12 - setScore, k);
  const setBase = {
    type: 'set' as const,
    set: ctx.set,
    rally: ctx.rally,
    team: attacking.side,
    player: setter.player.id,
    target: attacker.player.id,
    tempo,
    quality: setQuality,
  };
  if (rng.chance(pSetError)) {
    ctx.events.push({ ...setBase, outcome: 'error' });
    return { kind: 'point', winner: defending.side };
  }
  ctx.events.push({ ...setBase, outcome: 'ok' });

  // Bloc : plus la répartition est prévisible et la passe lente, plus il y a de bloqueurs.
  const read =
    predictability(options, dist, availability) * profile.tacticWeight -
    0.08 * (eff(setter, 'decisions') - 10) * profile.tacticWeight;
  const frontBlockers = defending.court.filter(
    (c) => isFrontRow(c.position) && c.role !== 'libero',
  );
  const middle = frontBlockers.find((c) => c.role === 'middle');
  const middleRead = middle ? 0.05 * (eff(middle, 'gameReading') + eff(middle, 'speed') - 20) : 0;
  const expected = clamp(
    BASE_BLOCKERS[tempo] +
      (option.category === 'middle' ? -0.5 : 0) +
      (option.category === 'back' ? 0.2 : 0) +
      0.6 * read +
      middleRead,
    0,
    frontBlockers.length,
  );
  const count = Math.min(
    frontBlockers.length,
    Math.floor(expected) + (rng.chance(expected - Math.floor(expected)) ? 1 : 0),
  );
  const facing = facingPosition(attacker.position);
  const blockers = [...frontBlockers]
    .sort((a, b) => blockOrder(a, facing) - blockOrder(b, facing))
    .slice(0, count);
  const blockerIds = blockers.map((b) => b.player.id);
  const block =
    count > 0
      ? blockers.reduce((s, b) => s + blockSkill(b, profile), 0) / count + 1.2 * (count - 1)
      : 0;

  const a =
    attackSkill(attacker, profile) +
    setBonus +
    (firstBall ? SCHEME_ATTACK[tactic.receptionScheme] : 0);
  const defenders = defending.court.filter((c) => !blockerIds.includes(c.player.id));
  const defense =
    defenders.reduce((s, c) => s + digSkill(c) * digWeight(c), 0) /
    defenders.reduce((s, c) => s + digWeight(c), 0);

  const pError = profile.attackErrorBase * edge(REF_ATTACK - a, k) * (q === 1 ? 1.3 : 1);
  const pStuff = count === 0 ? 0 : 0.055 * profile.blockFactor * count ** 0.7 * edge(block - a, k);
  const pDefend = clamp(
    profile.digBase * edge(defense + 0.7 * count + REF_DEFENSE - a, k),
    0.05,
    0.9,
  );

  const attackBase = {
    type: 'attack' as const,
    set: ctx.set,
    rally: ctx.rally,
    team: attacking.side,
    player: attacker.player.id,
    blockers: blockerIds,
  };
  const u = rng.next();
  if (u < pError) {
    ctx.events.push({ ...attackBase, outcome: 'error' });
    return { kind: 'point', winner: defending.side };
  }
  if (u < pError + pStuff) {
    ctx.events.push({ ...attackBase, outcome: 'blocked' });
    ctx.events.push({
      type: 'block',
      set: ctx.set,
      rally: ctx.rally,
      team: defending.side,
      players: blockerIds,
      outcome: 'stuff',
    });
    return { kind: 'point', winner: defending.side };
  }
  if (!rng.chance(pDefend)) {
    ctx.events.push({ ...attackBase, outcome: 'kill' });
    return { kind: 'point', winner: attacking.side };
  }

  // Bloc touché : le ballon revient d'un côté ou de l'autre, le jeu continue.
  if (count > 0 && rng.chance(0.3)) {
    ctx.events.push({ ...attackBase, outcome: 'blockTouch' });
    ctx.events.push({
      type: 'block',
      set: ctx.set,
      rally: ctx.rally,
      team: defending.side,
      players: blockerIds,
      outcome: 'touch',
    });
    if (rng.chance(0.5)) {
      return {
        kind: 'continue',
        side: attacking.side,
        quality: rng.chance(0.5) ? 1 : 2,
        toucher: undefined,
      };
    }
    return dig(ctx, defending, defenders, a - 1.5);
  }
  ctx.events.push({ ...attackBase, outcome: 'dug' });
  return dig(ctx, defending, defenders, a);
}

function dig(
  ctx: RallyContext,
  side: RallySide,
  defenders: readonly OnCourt[],
  attack: number,
): AttackResult {
  const digger = defenders[
    weightedIndex(
      ctx.rng,
      defenders.map((c) => digWeight(c)),
    )
  ] as OnCourt;
  const x = logistic(ctx.profile.k * (digSkill(digger) - attack + 1));
  const quality = (weightedIndex(ctx.rng, [(1 - x) ** 2 + 0.2, 2 * x * (1 - x), 0.6 * x * x]) +
    1) as 1 | 2 | 3;
  ctx.events.push({
    type: 'dig',
    set: ctx.set,
    rally: ctx.rally,
    team: side.side,
    player: digger.player.id,
    quality,
  });
  return { kind: 'continue', side: side.side, quality, toucher: digger.player.id };
}

/** Le libéro et la ligne arrière défendent le plus ; les avants non bloqueurs couvrent moins. */
function digWeight(c: OnCourt): number {
  if (c.role === 'libero') return 1.6;
  return isFrontRow(c.position) ? 0.5 : 1;
}

/** Le central bloque d'abord, puis le joueur en face de l'attaquant, puis l'autre ailier. */
function blockOrder(c: OnCourt, facing: number): number {
  if (c.position === 3) return 0;
  return c.position === facing ? 1 : 2;
}

/**
 * Prévisibilité de la répartition entre 0 (équilibrée) et 1 (un seul choix), sur les options
 * réellement disponibles. Le bloc adverse la lit pour se placer.
 */
function predictability(
  options: readonly AttackOption[],
  dist: Team['tactic']['attackDistribution'],
  availability: (c: AttackCategory) => number | undefined,
): number {
  const categories = [...new Set(options.map((o) => o.category))];
  const weights = categories.map((c) => dist[c] * (availability(c) ?? 0));
  const total = weights.reduce((s, w) => s + w, 0);
  const n = weights.filter((w) => w > 0).length;
  if (total <= 0 || n <= 1) return 1;
  const h = weights.reduce((s, w) => s + (w / total) ** 2, 0);
  return (h - 1 / n) / (1 - 1 / n);
}

/** Indice tiré selon des poids positifs (au moins un poids non nul). */
export function weightedIndex(rng: Rng, weights: readonly number[]): number {
  const total = weights.reduce((s, w) => s + Math.max(0, w), 0);
  if (total <= 0) throw new RangeError('Aucun poids positif');
  let u = rng.next() * total;
  for (let i = 0; i < weights.length; i++) {
    u -= Math.max(0, weights[i] ?? 0);
    if (u < 0) return i;
  }
  return weights.length - 1;
}
