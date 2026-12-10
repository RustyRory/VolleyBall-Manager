import { MALE_PROFILE, createMatch, createRng, generateTeam, playPoint } from '@vbm/engine';
import type { MatchState } from '@vbm/engine';
import { describe, expect, it } from 'vitest';
import { COURT_LENGTH, COURT_WIDTH, NET_X, formation, toSide } from './geometry';
import { courtSnapshot, endsSwitched } from './snapshot';
import { buildRallyTimeline, sampleBall, samplePlayers } from './timeline';
import type { RallyTimeline } from './timeline';

function newMatch(seed = 11): MatchState {
  const rng = createRng(seed);
  const home = generateTeam(rng, { id: 'h', name: 'Domicile', gender: 'male', level: 12 });
  const away = generateTeam(rng, { id: 'a', name: 'Extérieur', gender: 'male', level: 12 });
  return createMatch({ home, away, profile: MALE_PROFILE, seed });
}

/** Joue n points et renvoie la chronologie de chacun. */
function rallies(n: number, seed = 11): RallyTimeline[] {
  const match = newMatch(seed);
  const out: RallyTimeline[] = [];
  for (let i = 0; i < n && !match.winner; i += 1) {
    const court = courtSnapshot(match);
    out.push(buildRallyTimeline({ court, events: playPoint(match) }));
  }
  return out;
}

describe('géométrie', () => {
  it("reflète le terrain pour l'équipe à l'extérieur", () => {
    expect(toSide('away', { x: 3, y: 7.5 })).toEqual({ x: COURT_LENGTH - 3, y: 1.5 });
  });

  it('place le serveur derrière sa ligne de fond, les autres dans leur camp', () => {
    const match = newMatch();
    const court = courtSnapshot(match);
    const places = formation(court);
    const server = court[court.serving].find((s) => s.position === 1)!;
    const p = places[server.id]!;
    expect(court.serving === 'home' ? p.x < 0 : p.x > COURT_LENGTH).toBe(true);
    for (const spot of court.home)
      if (spot.id !== server.id) expect(places[spot.id]!.x).toBeLessThan(NET_X);
    for (const spot of court.away)
      if (spot.id !== server.id) expect(places[spot.id]!.x).toBeGreaterThan(NET_X);
  });
});

describe('buildRallyTimeline', () => {
  const timelines = rallies(150);

  it('enchaîne les segments de balle sans trou, du service à la balle au sol', () => {
    for (const tl of timelines) {
      expect(tl.ball.length).toBeGreaterThan(0);
      expect(tl.ball[0]!.kind).toBe('serve');
      tl.ball.forEach((s, i) => {
        expect(s.duration).toBeGreaterThan(0);
        const next = tl.ball[i + 1];
        if (next) {
          expect(next.start).toBe(s.start + s.duration);
          expect(next.from).toEqual(s.to);
        }
      });
      expect(tl.ball.at(-1)!.toHeight).toBe(0);
      expect(tl.winner).toBeDefined();
      expect(tl.duration).toBeGreaterThan(tl.ball.at(-1)!.start);
    }
  });

  it('garde des durées regardables', () => {
    const durations = timelines.map((t) => t.duration);
    expect(Math.min(...durations)).toBeGreaterThan(800);
    expect(Math.max(...durations)).toBeLessThan(20000);
  });

  it('donne toujours la même chronologie pour le même point', () => {
    expect(rallies(20)).toEqual(rallies(20));
  });

  it('fait voler la balle au-dessus du filet', () => {
    for (const tl of timelines) {
      for (const s of tl.ball) {
        const crosses = (s.from.x - NET_X) * (s.to.x - NET_X) < 0;
        if (!crosses) continue;
        const u = (NET_X - s.from.x) / (s.to.x - s.from.x);
        const sample = sampleBall(tl, s.start + u * s.duration)!;
        expect(sample.height).toBeGreaterThan(2.2);
      }
    }
  });
});

describe('permutations', () => {
  const match = newMatch(5);
  const cases: { court: ReturnType<typeof courtSnapshot>; tl: RallyTimeline }[] = [];
  for (let i = 0; i < 150 && !match.winner; i += 1) {
    const court = courtSnapshot(match);
    cases.push({ court, tl: buildRallyTimeline({ court, events: playPoint(match) }) });
  }
  const inCourt = (p: { x: number; y: number }) =>
    p.x >= 0 && p.x <= COURT_LENGTH && p.y >= 0 && p.y <= COURT_WIDTH;

  it('fait rentrer le serveur sur le terrain après son service', () => {
    for (const { court, tl } of cases) {
      const server = court[court.serving].find((s) => s.position === 1)!;
      const p = samplePlayers(tl, 1500)[server.id]!;
      expect(inCourt(p)).toBe(true);
      expect(court.serving === 'home' ? p.x < NET_X : p.x > NET_X).toBe(true);
    }
  });

  it('place le central avant au centre du filet pour contrer', () => {
    for (const { court, tl } of cases) {
      const middle = court[court.serving].find(
        (s) => s.role === 'middle' && [2, 3, 4].includes(s.position),
      );
      if (!middle) continue;
      const p = samplePlayers(tl, 1500)[middle.id]!;
      expect(p.y).toBeCloseTo(COURT_WIDTH / 2, 0);
      expect(Math.abs(p.x - NET_X)).toBeLessThan(1);
    }
  });

  it('défend les ballons depuis l’intérieur du terrain', () => {
    let digs = 0;
    for (const { tl } of cases) {
      for (const s of tl.ball) {
        if (s.kind !== 'dig') continue;
        digs += 1;
        expect(inCourt(s.from)).toBe(true);
      }
    }
    expect(digs).toBeGreaterThan(0);
  });
});

describe('échantillonnage', () => {
  const [tl] = rallies(1);

  it('part de la formation et suit la balle', () => {
    expect(samplePlayers(tl!, 0)).toEqual(tl!.formation);
    const start = sampleBall(tl!, 0)!;
    expect(start.point).toEqual(tl!.ball[0]!.from);
    const end = sampleBall(tl!, tl!.duration)!;
    expect(end.height).toBe(0);
    expect(end.segment).toBeUndefined();
  });
});

describe('changement de côté', () => {
  it('change de côté après chaque set et à 8 points au tie-break', () => {
    const match = newMatch();
    expect(endsSwitched(match)).toBe(false);
    match.set = 2;
    expect(endsSwitched(match)).toBe(true);
    match.set = 5;
    match.score = { home: 7, away: 5 };
    expect(endsSwitched(match)).toBe(false);
    match.score = { home: 8, away: 5 };
    expect(endsSwitched(match)).toBe(true);
  });
});
