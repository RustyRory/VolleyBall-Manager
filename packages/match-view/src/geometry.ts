import type { CourtPosition, Role, TeamSide } from '@vbm/engine';

/**
 * Géométrie du terrain, en mètres, vue de dessus.
 *
 * x va de 0 (ligne de fond de l'équipe à domicile, à gauche) à 18 (ligne de fond adverse),
 * le filet est en x = 9. y va de 0 (haut de l'écran) à 9 (bas). Tout se calcule dans le repère
 * de l'équipe à domicile, puis se reflète pour l'équipe à l'extérieur.
 */

export interface Point {
  x: number;
  y: number;
}

export const COURT_LENGTH = 18;
export const COURT_WIDTH = 9;
export const NET_X = 9;
/** Ligne des 3 mètres, depuis le filet. */
export const ATTACK_LINE = 3;

/** Joueur sur le terrain au moment d'un échange. */
export interface Spot {
  id: string;
  position: CourtPosition;
  role: Role;
}

/** Qui est où avant le service : les six (ou sept avec le libéro) de chaque équipe. */
export interface CourtSnapshot {
  serving: TeamSide;
  home: readonly Spot[];
  away: readonly Spot[];
}

/** Reflète un point du repère domicile vers le repère de l'équipe donnée. */
export function toSide(side: TeamSide, p: Point): Point {
  return side === 'home' ? p : { x: COURT_LENGTH - p.x, y: COURT_WIDTH - p.y };
}

/**
 * Places de base dans le repère domicile, l'équipe regardant le filet (vers les x croissants) :
 * sa droite est vers le bas de l'écran. 1 = arrière droit, 2-3-4 à l'avant de droite à gauche.
 */
const BASE: Record<CourtPosition, Point> = {
  1: { x: 3, y: 7.5 },
  2: { x: 7.3, y: 7.5 },
  3: { x: 7.3, y: 4.5 },
  4: { x: 7.3, y: 1.5 },
  5: { x: 3, y: 1.5 },
  6: { x: 3, y: 4.5 },
};

export const SERVER_SPOT: Point = { x: -1.2, y: 7.5 };
/** Zone de passe, entre les postes 2 et 3, contre le filet. */
export const SETTER_SPOT: Point = { x: 8.2, y: 6 };

export function isBackRow(position: CourtPosition): boolean {
  return position === 1 || position === 5 || position === 6;
}

export function basePosition(side: TeamSide, position: CourtPosition): Point {
  return toSide(side, BASE[position]);
}

/** Point d'attaque d'un joueur selon sa place : au filet devant, avant la ligne des 3 m derrière. */
export function attackSpot(side: TeamSide, position: CourtPosition): Point {
  const base = BASE[position];
  const x = isBackRow(position) ? NET_X - ATTACK_LINE - 0.6 : NET_X - 0.8;
  return toSide(side, { x, y: base.y });
}

/** Formation au repos : chacun à sa place, le serveur derrière sa ligne de fond. */
export function formation(court: CourtSnapshot): Record<string, Point> {
  const out: Record<string, Point> = {};
  for (const side of ['home', 'away'] as const) {
    for (const spot of court[side]) {
      out[spot.id] =
        side === court.serving && spot.position === 1
          ? toSide(side, SERVER_SPOT)
          : basePosition(side, spot.position);
    }
  }
  return out;
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function lerp(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}
