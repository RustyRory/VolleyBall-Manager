import type { MatchEvent } from '@vbm/engine';
import { describe, expect, it } from 'vitest';
import { commentary, describeRally, namesFor } from './commentary';
import { createFriendly } from './fixture';
import { liveReducer, startLive } from './live';

const setup = createFriendly({ gender: 'male', homeLevel: 12, awayLevel: 11, seed: 3 });
const names = namesFor(setup.home, setup.away);
const [p1, p2] = setup.home.players;
const [b1, b2] = setup.away.players;

describe('describeRally', () => {
  const base = { set: 1, rally: 1 } as const;
  it('nomme les aces et fautes de service', () => {
    const ace: MatchEvent[] = [
      {
        ...base,
        type: 'serve',
        team: 'home',
        player: p1!.id,
        serveType: 'jump',
        target: b1!.id,
        outcome: 'ace',
      },
    ];
    expect(describeRally(ace, 'home', names)).toBe(`Ace de ${p1!.name} !`);
  });

  it('nomme les contreurs et le joueur contré', () => {
    const rally: MatchEvent[] = [
      {
        ...base,
        type: 'attack',
        team: 'home',
        player: p2!.id,
        blockers: [b1!.id, b2!.id],
        outcome: 'blocked',
      },
      { ...base, type: 'block', team: 'away', players: [b1!.id, b2!.id], outcome: 'stuff' },
    ];
    expect(describeRally(rally, 'away', names)).toBe(
      `Contre gagnant de ${b1!.name} et ${b2!.name} sur ${p2!.name} !`,
    );
  });
});

describe('commentary', () => {
  it('donne une ligne par point et annonce la fin du match', () => {
    const { match } = liveReducer(startLive(setup), { type: 'finish' });
    const lines = commentary(match.events, names);
    const points = match.events.filter((e) => e.type === 'point').length;
    expect(lines.filter((l) => l.score).length).toBe(points);
    expect(lines.at(-1)?.text).toMatch(/^Fin du match/);
    expect(new Set(lines.map((l) => l.key)).size).toBe(lines.length);
    expect(lines.every((l) => l.text.length > 0 && !l.text.includes('undefined'))).toBe(true);
    // Chaque fin d'échange produite par le moteur a sa propre phrase.
    expect(lines.some((l) => l.text.startsWith('Point pour'))).toBe(false);
  });
});
