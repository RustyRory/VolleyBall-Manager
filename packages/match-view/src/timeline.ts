import type { MatchEvent, TeamSide, Tempo } from '@vbm/engine';
import {
  COURT_LENGTH,
  COURT_WIDTH,
  NET_X,
  SETTER_SPOT,
  attackSpot,
  distance,
  formation,
  lerp,
  switchedLanes,
  switchedSpot,
  toSide,
} from './geometry';
import type { CourtSnapshot, Point, Spot } from './geometry';

/**
 * Traduit le journal d'un échange en chronologie animable : trajectoires de la balle et
 * déplacements des joueurs. Tout est calculé à partir des événements, sans hasard :
 * la vue rejoue le moteur, elle ne simule rien elle-même (cadrage, section 5.1).
 */

/** Action affichée au moment d'une touche de balle. */
export type TouchKind = 'serve' | 'reception' | 'set' | 'attack' | 'block' | 'dig';

/** Vol de la balle d'un point à un autre, la hauteur suit un arc. */
export interface BallSegment {
  start: number;
  duration: number;
  from: Point;
  to: Point;
  /** Hauteurs en mètres au départ et à l'arrivée. */
  fromHeight: number;
  toHeight: number;
  /** Point le plus haut de l'arc. */
  apex: number;
  /** Joueur qui frappe la balle au départ du segment. */
  toucher?: string;
  kind?: TouchKind;
}

export interface PlayerMove {
  id: string;
  start: number;
  duration: number;
  to: Point;
}

export interface RallyTimeline {
  /** Durée totale en millisecondes, à vitesse normale. */
  duration: number;
  formation: Record<string, Point>;
  ball: BallSegment[];
  moves: PlayerMove[];
  /** Équipe qui gagne le point, connue à la fin de l'échange. */
  winner: TeamSide | undefined;
}

export interface RallyInput {
  court: CourtSnapshot;
  /** Événements du point : service, réception, passe, attaque, bloc, défense, puis `point`. */
  events: readonly MatchEvent[];
}

const SET_APEX: Record<Tempo, number> = { fast: 3.4, normal: 4.6, high: 6 };
const CONTACT = { serve: 2.6, reception: 0.8, set: 2.6, attack: 3.0, block: 3.1, dig: 0.5 };

/** Petite variation stable tirée d'un entier (numéro d'échange), dans [0, 1[. */
function vary(n: number, salt: number): number {
  const x = Math.sin(n * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

const flightTime = (from: Point, to: Point, base: number) =>
  Math.round(base + 55 * distance(from, to));

export function buildRallyTimeline({ court, events }: RallyInput): RallyTimeline {
  const spots = new Map<string, { side: TeamSide; spot: Spot }>();
  for (const side of ['home', 'away'] as const) {
    for (const spot of court[side]) spots.set(spot.id, { side, spot });
  }
  const start = formation(court);
  const at = new Map(Object.entries(start));
  const where = (id: string): Point => at.get(id) ?? { x: NET_X, y: COURT_WIDTH / 2 };
  const rallyNo = events.find((e) => 'rally' in e)?.rally ?? 0;
  const lanes = { ...switchedLanes(court.home), ...switchedLanes(court.away) };
  const switched = new Set<TeamSide>();
  /** Permutations : chaque joueur rejoint sa place de jeu (sauf ceux qui jouent la balle). */
  const switchSides = (side: TeamSide, startAt: number, duration: number, except: string[]) => {
    if (switched.has(side)) return;
    switched.add(side);
    for (const spot of court[side]) {
      if (except.includes(spot.id)) continue;
      move(spot.id, switchedSpot(side, spot, lanes), startAt, duration);
    }
  };

  const ball: BallSegment[] = [];
  const moves: PlayerMove[] = [];
  let t = 0;
  let pos: Point = { x: NET_X, y: COURT_WIDTH / 2 };
  let height = 1;

  /** Déplace un joueur vers une place, pendant que la balle vole vers lui. */
  const move = (id: string, to: Point, startAt: number, duration: number) => {
    moves.push({ id, start: startAt, duration: Math.max(150, duration), to });
    at.set(id, to);
  };

  /** La balle vole jusqu'à `to`, où `toucher` la frappe ensuite. */
  const fly = (to: Point, toHeight: number, apex: number, base: number) => {
    const duration = flightTime(pos, to, base);
    const segment: BallSegment = {
      start: t,
      duration,
      from: pos,
      to,
      fromHeight: height,
      toHeight,
      apex: Math.max(apex, height, toHeight),
    };
    ball.push(segment);
    t += duration;
    pos = to;
    height = toHeight;
    return segment;
  };
  /** Marque le joueur qui frappe la balle au départ du prochain segment. */
  let pending: { toucher: string; kind: TouchKind } | undefined;
  const flyFrom = (to: Point, toHeight: number, apex: number, base: number) => {
    const segment = fly(to, toHeight, apex, base);
    if (pending) {
      segment.toucher = pending.toucher;
      segment.kind = pending.kind;
      pending = undefined;
    }
    return segment;
  };

  let lastSetTempo: Tempo = 'normal';
  let lastAttack: { side: TeamSide; at: Point } | undefined;
  let winner: TeamSide | undefined;
  let finished = false;

  const land = (to: Point, apex: number, base = 300) => {
    flyFrom(to, 0, apex, base);
    finished = true;
  };

  for (const e of events) {
    if (finished && e.type !== 'point') continue;
    switch (e.type) {
      case 'serve': {
        pos = where(e.player);
        height = CONTACT.serve;
        pending = { toucher: e.player, kind: 'serve' };
        // Au service, l'équipe qui sert permute : le serveur rentre sur le terrain, le central
        // se place au centre du filet pour contrer, le passeur à droite.
        switchSides(e.team, 250, 1100, []);
        // Le réceptionneur visé recule au moins à 4,5 m du filet pour recevoir.
        const receiving: TeamSide = e.team === 'home' ? 'away' : 'home';
        const own = toSide(receiving, where(e.target));
        const target = toSide(receiving, { x: Math.min(own.x, NET_X - 4.5), y: own.y });
        if (e.outcome !== 'error') {
          move(e.target, target, 0, flightTime(pos, target, 500) * 0.8);
        }
        if (e.outcome === 'error') {
          // Dans le filet ou hors du terrain, selon l'échange.
          const inNet = vary(rallyNo, 1) < 0.5;
          const y = 1 + vary(rallyNo, 2) * 7;
          const to = inNet
            ? { x: e.team === 'home' ? NET_X - 0.1 : NET_X + 0.1, y }
            : toSide(e.team, { x: COURT_LENGTH + 1.2, y });
          land(to, inNet ? 2.6 : 3.4, 500);
        } else if (e.outcome === 'ace') {
          const offset = { x: (vary(rallyNo, 3) - 0.5) * 2, y: (vary(rallyNo, 4) - 0.5) * 2 };
          land({ x: target.x + offset.x, y: target.y + offset.y }, 3.4, 500);
        }
        break;
      }
      case 'reception': {
        const to = where(e.player);
        const segment = flyFrom(to, CONTACT.reception, 4, 500);
        pending = { toucher: e.player, kind: 'reception' };
        // Une fois la balle reçue, l'équipe en réception rejoint ses places d'attaque.
        switchSides(e.team, segment.start + segment.duration, 700, [e.player]);
        if (e.quality === 0) {
          // Réception ratée : la balle file hors du terrain.
          const outward = e.team === 'home' ? -3 : 3;
          land({ x: to.x + outward, y: to.y < COURT_WIDTH / 2 ? -1 : COURT_WIDTH + 1 }, 2.5);
        }
        break;
      }
      case 'dig': {
        const to = where(e.player);
        const segment = flyFrom(to, CONTACT.dig, height, 150);
        move(e.player, to, segment.start, segment.duration);
        pending = { toucher: e.player, kind: 'dig' };
        break;
      }
      case 'set': {
        const setterSpot = toSide(e.team, SETTER_SPOT);
        const startAt = t;
        const segment = flyFrom(setterSpot, CONTACT.set, 4.2, 350);
        move(e.player, setterSpot, startAt, segment.duration);
        pending = { toucher: e.player, kind: 'set' };
        lastSetTempo = e.tempo;
        if (e.outcome === 'error') {
          land(toSide(e.team, { x: NET_X - 2, y: SETTER_SPOT.y }), 3.2);
        }
        break;
      }
      case 'attack': {
        const spot = spots.get(e.player)?.spot;
        const to = spot ? attackSpot(e.team, spot, lanes) : where(e.player);
        const startAt = t;
        // Une attaque sans passe (balle haute de dépannage) part d'une balle haute.
        const tempo: Tempo = ball.at(-1)?.kind === 'set' ? lastSetTempo : 'high';
        const segment = flyFrom(to, CONTACT.attack, SET_APEX[tempo], 300);
        move(e.player, to, Math.max(0, startAt - 200), segment.duration);
        pending = { toucher: e.player, kind: 'attack' };
        lastAttack = { side: e.team, at: to };
        const defending: TeamSide = e.team === 'home' ? 'away' : 'home';
        // Les contreurs montent au filet face à l'attaquant.
        e.blockers.forEach((id, i) => {
          const y = to.y + (i - (e.blockers.length - 1) / 2) * 0.8;
          const netSide = defending === 'home' ? NET_X - 0.4 : NET_X + 0.4;
          move(id, { x: netSide, y }, startAt, segment.duration);
        });
        if (e.outcome === 'kill') {
          const drawn = toSide(defending, {
            x: 1 + vary(rallyNo + t, 5) * 6.5,
            y: 0.5 + vary(rallyNo + t, 6) * 8,
          });
          // Une attaque de loin (ligne arrière) retombe loin : la balle doit passer le filet.
          const minDepth = Math.min(8, 1.5 * Math.abs(to.x - NET_X) + 0.5);
          const side = Math.sign(drawn.x - NET_X);
          const target =
            Math.abs(drawn.x - NET_X) < minDepth ? { ...drawn, x: NET_X + side * minDepth } : drawn;
          land(target, CONTACT.attack, 150);
        } else if (e.outcome === 'error') {
          const target = toSide(defending, {
            x: vary(rallyNo, 7) < 0.5 ? -1.5 : 4,
            y: vary(rallyNo, 7) < 0.5 ? 4.5 : -1.2,
          });
          land(target, CONTACT.attack, 200);
        }
        break;
      }
      case 'block': {
        const y = lastAttack?.at.y ?? pos.y;
        const netPoint = { x: e.team === 'home' ? NET_X - 0.15 : NET_X + 0.15, y };
        flyFrom(netPoint, CONTACT.block, CONTACT.block, 100);
        pending = { toucher: e.players[0] ?? '', kind: 'block' };
        if (e.outcome === 'stuff') {
          // Contre gagnant : la balle retombe chez l'attaquant, près du filet.
          const attacking = lastAttack?.side ?? (e.team === 'home' ? 'away' : 'home');
          const x = attacking === 'home' ? NET_X - 1.5 : NET_X + 1.5;
          land({ x, y: y + (vary(rallyNo, 8) - 0.5) * 2 }, 3.2, 150);
        }
        break;
      }
      case 'point': {
        winner = e.winner;
        if (!finished) {
          // Fin d'échange sans action finale (échange interminable) : la balle tombe.
          const loser: TeamSide = e.winner === 'home' ? 'away' : 'home';
          land(toSide(loser, { x: 4, y: 4.5 }), 3);
        }
        break;
      }
      default:
        break;
    }
  }

  return { duration: t + 500, formation: start, ball, moves, winner };
}

/** Position et hauteur de la balle à l'instant t. */
export function sampleBall(
  timeline: RallyTimeline,
  t: number,
): { point: Point; height: number; segment: BallSegment | undefined } | undefined {
  const first = timeline.ball[0];
  if (!first) return undefined;
  if (t <= first.start) return { point: first.from, height: first.fromHeight, segment: first };
  for (const segment of timeline.ball) {
    if (t < segment.start + segment.duration) {
      const u = Math.max(0, (t - segment.start) / segment.duration);
      return { point: lerp(segment.from, segment.to, u), height: arc(segment, u), segment };
    }
  }
  const last = timeline.ball.at(-1)!;
  return { point: last.to, height: last.toHeight, segment: undefined };
}

/** Arc de Bézier quadratique passant au plus haut par `apex`. */
function arc(s: BallSegment, u: number): number {
  const control = 2 * s.apex - (s.fromHeight + s.toHeight) / 2;
  return (1 - u) ** 2 * s.fromHeight + 2 * u * (1 - u) * control + u ** 2 * s.toHeight;
}

const ease = (u: number) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2);

/** Position de chaque joueur à l'instant t. */
export function samplePlayers(timeline: RallyTimeline, t: number): Record<string, Point> {
  const out: Record<string, Point> = { ...timeline.formation };
  for (const m of timeline.moves) {
    if (t <= m.start) continue;
    const from = out[m.id] ?? m.to;
    const u = Math.min(1, (t - m.start) / m.duration);
    out[m.id] = lerp(from, m.to, ease(u));
  }
  return out;
}
