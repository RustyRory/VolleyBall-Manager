import { Application, Container, Graphics, Text } from 'pixi.js';
import type { TeamSide } from '@vbm/engine';
import { ATTACK_LINE, COURT_LENGTH, COURT_WIDTH, NET_X, lerp } from './geometry';
import type { Point } from './geometry';
import { samplePlayers, sampleBall } from './timeline';
import type { RallyTimeline, TouchKind } from './timeline';

/**
 * Rendu PixiJS du terrain, vue de dessus. Ce module touche au navigateur : l'application le
 * charge en import dynamique, côté client uniquement.
 */

export interface RosterEntry {
  id: string;
  side: TeamSide;
  /** Texte dans le pion (poste abrégé). */
  label: string;
  name: string;
  libero: boolean;
}

export interface MatchView {
  /** Rejoue un échange ; `speed` multiplie la vitesse (1 = normale). */
  play(timeline: RallyTimeline, speed: number): void;
  /** Places de repos entre deux échanges (rotation, remplacements). */
  setRest(positions: Record<string, Point>): void;
  /** Côtés inversés : l'équipe à domicile joue à droite (changement de côté entre les sets). */
  setFlipped(flipped: boolean): void;
  destroy(): void;
}

const MARGIN_X = 3;
const MARGIN_Y = 1.6;
export const VIEW_WIDTH = COURT_LENGTH + 2 * MARGIN_X;
export const VIEW_HEIGHT = COURT_WIDTH + 2 * MARGIN_Y;

const COLORS = {
  floor: 0x2f3b4c,
  court: 0xe0894a,
  line: 0xffffff,
  net: 0x111111,
  home: 0x2563eb,
  away: 0xdc2626,
  libero: 0xf59e0b,
  ball: 0xfde047,
  shadow: 0x000000,
  highlight: 0xffffff,
};

const TOUCH_LABEL: Record<TouchKind, string> = {
  serve: 'Service',
  reception: 'Réception',
  set: 'Passe',
  attack: 'Attaque',
  block: 'Contre',
  dig: 'Défense',
};

interface Pawn {
  entry: RosterEntry;
  node: Container;
  disc: Graphics;
  ring: Graphics;
  label: Text;
  name: Text;
  at: Point | undefined;
}

export async function createMatchView(
  host: HTMLElement,
  roster: readonly RosterEntry[],
): Promise<MatchView> {
  const app = new Application();
  await app.init({
    resizeTo: host,
    background: COLORS.floor,
    antialias: true,
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
  });
  app.canvas.setAttribute('aria-hidden', 'true');
  host.appendChild(app.canvas);

  const court = new Graphics();
  const shadow = new Graphics();
  const pawnsLayer = new Container();
  const ball = new Graphics();
  const caption = new Text({ text: '', style: { fill: 0xffffff, fontFamily: 'sans-serif' } });
  app.stage.addChild(court, shadow, pawnsLayer, ball, caption);

  let ppm = 1;
  const px = (p: Point) => ({ x: (p.x + MARGIN_X) * ppm, y: (p.y + MARGIN_Y) * ppm });
  let flipped = false;
  /** Position à l'écran d'un joueur ou de la balle, côtés inversés compris. */
  const onScreen = (p: Point) => px(flipped ? { x: COURT_LENGTH - p.x, y: COURT_WIDTH - p.y } : p);

  const pawns = new Map<string, Pawn>();
  for (const entry of roster) {
    const node = new Container();
    const ring = new Graphics();
    const disc = new Graphics();
    const label = new Text({
      text: entry.label,
      style: { fill: 0xffffff, fontFamily: 'sans-serif', fontWeight: 'bold' },
    });
    label.anchor.set(0.5);
    const name = new Text({
      text: entry.name.split(' ').at(-1) ?? entry.name,
      style: { fill: 0xffffff, fontFamily: 'sans-serif' },
    });
    name.anchor.set(0.5, 0);
    node.addChild(ring, disc, label, name);
    node.visible = false;
    pawnsLayer.addChild(node);
    pawns.set(entry.id, { entry, node, disc, ring, label, name, at: undefined });
  }

  const layout = () => {
    ppm = Math.min(app.screen.width / VIEW_WIDTH, app.screen.height / VIEW_HEIGHT);
    const line = Math.max(1, 0.06 * ppm);
    const tl = px({ x: 0, y: 0 });
    court.clear();
    court.rect(tl.x, tl.y, COURT_LENGTH * ppm, COURT_WIDTH * ppm).fill(COLORS.court);
    court.rect(tl.x, tl.y, COURT_LENGTH * ppm, COURT_WIDTH * ppm).stroke({
      width: line,
      color: COLORS.line,
    });
    for (const x of [NET_X - ATTACK_LINE, NET_X + ATTACK_LINE]) {
      const a = px({ x, y: 0 });
      const b = px({ x, y: COURT_WIDTH });
      court.moveTo(a.x, a.y).lineTo(b.x, b.y).stroke({ width: line, color: COLORS.line });
    }
    const n1 = px({ x: NET_X, y: -0.5 });
    const n2 = px({ x: NET_X, y: COURT_WIDTH + 0.5 });
    court
      .moveTo(n1.x, n1.y)
      .lineTo(n2.x, n2.y)
      .stroke({ width: line * 2.5, color: COLORS.net });
    court.circle(n1.x, n1.y, line * 2).fill(COLORS.net);
    court.circle(n2.x, n2.y, line * 2).fill(COLORS.net);

    const r = 0.42 * ppm;
    for (const pawn of pawns.values()) {
      const color = pawn.entry.libero ? COLORS.libero : COLORS[pawn.entry.side];
      pawn.disc.clear().circle(0, 0, r).fill(color).stroke({ width: line, color: 0xffffff });
      pawn.ring
        .clear()
        .circle(0, 0, r * 1.45)
        .stroke({ width: line * 1.5, color: COLORS.highlight });
      pawn.label.style.fontSize = Math.max(8, 0.36 * ppm);
      pawn.name.style.fontSize = Math.max(8, 0.3 * ppm);
      pawn.name.y = r + 2;
    }
    caption.style.fontSize = Math.max(11, 0.45 * ppm);
    caption.position.set(0.3 * ppm, 0.2 * ppm);
  };
  layout();
  app.renderer.on('resize', layout);

  let rest: Record<string, Point> = {};
  let anim: { timeline: RallyTimeline; t: number; speed: number } | undefined;

  const drawBall = (point: Point | undefined, height: number) => {
    ball.clear();
    shadow.clear();
    if (!point) return;
    const p = onScreen(point);
    const r = (0.16 + 0.025 * height) * ppm;
    shadow.ellipse(p.x, p.y, 0.2 * ppm, 0.11 * ppm).fill({ color: COLORS.shadow, alpha: 0.35 });
    // La hauteur se lit par le décalage avec l'ombre.
    ball
      .circle(p.x, p.y - height * 0.45 * ppm, r)
      .fill(COLORS.ball)
      .stroke({
        width: Math.max(1, 0.03 * ppm),
        color: 0x854d0e,
      });
  };

  const placePawns = (positions: Record<string, Point>, highlight: string | undefined) => {
    for (const [id, pawn] of pawns) {
      const p = positions[id];
      pawn.node.visible = p !== undefined;
      if (!p) continue;
      pawn.at = p;
      const s = onScreen(p);
      pawn.node.position.set(s.x, s.y);
      pawn.ring.visible = id === highlight;
    }
  };

  app.ticker.add((ticker) => {
    if (anim) {
      anim.t += ticker.deltaMS * anim.speed;
      const { timeline, t } = anim;
      const sample = sampleBall(timeline, t);
      const segment = sample?.segment;
      const recent = segment?.toucher && t - segment.start < 350 ? segment.toucher : undefined;
      placePawns(samplePlayers(timeline, t), recent);
      drawBall(sample?.point, sample?.height ?? 0);
      if (segment?.toucher && segment.kind) {
        const who = pawns.get(segment.toucher)?.entry.name ?? '';
        caption.text = `${TOUCH_LABEL[segment.kind]} · ${who}`;
      }
      if (t >= timeline.duration) anim = undefined;
      return;
    }
    // Au repos : chacun regagne sa place.
    const k = 1 - Math.exp(-ticker.deltaMS / 180);
    const positions: Record<string, Point> = {};
    for (const [id, target] of Object.entries(rest)) {
      const from = pawns.get(id)?.at ?? target;
      positions[id] = lerp(from, target, k);
    }
    placePawns(positions, undefined);
    drawBall(undefined, 0);
  });

  return {
    play(timeline, speed) {
      caption.text = '';
      anim = { timeline, t: 0, speed: Math.max(0.1, speed) };
    },
    setRest(positions) {
      rest = positions;
    },
    setFlipped(value) {
      flipped = value;
    },
    destroy() {
      app.renderer.off('resize', layout);
      app.destroy({ removeView: true }, { children: true });
    },
  };
}
