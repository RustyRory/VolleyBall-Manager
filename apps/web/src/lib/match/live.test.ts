import { describe, expect, it } from 'vitest';
import { createFriendly } from './fixture';
import { onCourt, pickSetter } from '@vbm/engine';
import {
  AI_SIDE,
  AI_TIRED,
  aiDecisions,
  PLAYER_SIDE,
  doubleSwitch,
  liveReducer,
  pointsConcededInARow,
  startLive,
} from './live';

const setup = () => createFriendly({ gender: 'female', homeLevel: 12, awayLevel: 12, seed: 7 });

describe('createFriendly', () => {
  it('donne le même match pour la même graine', () => {
    expect(setup()).toEqual(setup());
  });

  it('oppose deux clubs fictifs différents', () => {
    const { home, away } = setup();
    expect(home.name).not.toBe(away.name);
    expect(home.players.length).toBeGreaterThanOrEqual(8);
    expect(home.players.length).toBeLessThanOrEqual(15);
  });
});

describe('liveReducer', () => {
  it("joue un point sans modifier l'état précédent", () => {
    const before = startLive(setup());
    const after = liveReducer(before, { type: 'point' });
    expect(before.match.rally).toBe(0);
    expect(after.match.rally).toBe(1);
    expect(after.match.score.home + after.match.score.away).toBe(1);
    // La vue 2D reçoit le point joué et l'état d'avant, à montrer pendant l'animation.
    expect(after.lastRally?.before).toBe(before.match);
    expect(after.lastRally?.events.at(-1)?.type).toMatch(/point|setEnd|setStart|timeout/);
    expect(after.lastRally?.court.home).toHaveLength(6);
  });

  it('va au bout du match et reste déterministe', () => {
    const a = liveReducer(startLive(setup()), { type: 'finish' });
    const b = liveReducer(startLive(setup()), { type: 'finish' });
    expect(a.match.winner).toBeDefined();
    expect(a.match.setScores).toEqual(b.match.setScores);
    expect(liveReducer(a, { type: 'point' })).toBe(a);
  });

  it('refuse un troisième temps mort dans le set avec un message', () => {
    let live = startLive(setup());
    live = liveReducer(live, { type: 'timeout' });
    live = liveReducer(live, { type: 'timeout' });
    expect(live.error).toBeUndefined();
    live = liveReducer(live, { type: 'timeout' });
    expect(live.error).toMatch(/temps mort/i);
    expect(live.match.teams[PLAYER_SIDE].timeoutsUsed).toBe(2);
    expect(liveReducer(live, { type: 'dismissError' }).error).toBeUndefined();
  });

  it('applique un remplacement du joueur', () => {
    const live = startLive(setup());
    const out = live.match.teams.home.slots[1];
    const bench = live.match.home.players.find(
      (p) =>
        !live.match.teams.home.slots.includes(p.id) &&
        p.id !== live.match.home.tactic.libero &&
        p.role === 'outside',
    );
    const next = liveReducer(live, { type: 'substitution', out, in: bench!.id });
    expect(next.error).toBeUndefined();
    expect(next.match.teams.home.slots[1]).toBe(bench!.id);
  });
});

describe('IA adverse', () => {
  it('ne dépasse jamais ses temps morts et casse les séries', () => {
    const live = liveReducer(startLive(setup()), { type: 'finish' });
    const timeouts = live.match.events.flatMap((e) =>
      e.type === 'timeout' && e.team === AI_SIDE ? [e] : [],
    );
    expect(timeouts.length).toBeGreaterThan(0);
    for (let set = 1; set <= live.match.set; set += 1) {
      expect(timeouts.filter((e) => e.set === set).length).toBeLessThanOrEqual(2);
    }
  });

  it('compte les points encaissés à la suite depuis le dernier temps mort', () => {
    const live = startLive(setup());
    expect(pointsConcededInARow(live.match, AI_SIDE)).toBe(0);
  });
});

describe('consignes et rythme', () => {
  it('joue un set entier d’un coup', () => {
    let live = startLive(setup());
    live = liveReducer(live, { type: 'set' });
    expect(live.match.set === 2 || live.match.winner).toBeTruthy();
    expect(live.match.setScores).toHaveLength(1);
    expect(live.lastRally).toBeUndefined();
  });

  it('applique une consigne au joueur, refuse une consigne invalide', () => {
    let live = startLive(setup());
    live = liveReducer(live, { type: 'instructions', instructions: { tempo: 'fast' } });
    expect(live.match[PLAYER_SIDE].tactic.tempo).toBe('fast');
    live = liveReducer(live, {
      type: 'instructions',
      instructions: { attackDistribution: { outside: 0, middle: 0, opposite: 0, back: 0 } },
    });
    expect(live.error).toMatch(/nulle/);
  });

  it('transmet le message du temps mort', () => {
    const live = liveReducer(startLive(setup()), { type: 'timeout', talk: 'fire' });
    expect(live.match.events.at(-1)).toMatchObject({ type: 'timeout', talk: 'fire' });
  });
});

describe('double changement passeur-pointu', () => {
  it('le propose quand le passeur est devant, puis le rétablit', () => {
    let live = startLive(setup());
    let offer = doubleSwitch(live.match, PLAYER_SIDE);
    for (let i = 0; i < 60 && !offer; i += 1) {
      live = liveReducer(live, { type: 'point' });
      offer = doubleSwitch(live.match, PLAYER_SIDE);
    }
    expect(offer?.kind).toBe('switch');
    const [toOpposite, toSetter] = offer!.changes;
    live = liveReducer(live, { type: 'substitutions', changes: offer!.changes });
    expect(live.error).toBeUndefined();
    const state = live.match.teams[PLAYER_SIDE];
    expect(state.roles[toOpposite!.in]).toBe('opposite');
    expect(state.roles[toSetter!.in]).toBe('setter');
    // Le passeur entré derrière fait la passe : trois attaquants au filet.
    const court = onCourt(
      live.match[PLAYER_SIDE],
      state,
      live.match.serving === PLAYER_SIDE,
      live.match.rules,
    );
    expect(pickSetter(court, '5-1').player.id).toBe(toSetter!.in);

    const back = doubleSwitch(live.match, PLAYER_SIDE);
    expect(back?.kind).toBe('restore');
    live = liveReducer(live, { type: 'substitutions', changes: back!.changes });
    const after = live.match.teams[PLAYER_SIDE];
    expect(after.slots).toContain(toOpposite!.out);
    expect(after.roles[toOpposite!.out]).toBe('setter');
    expect(after.roles[toSetter!.out]).toBe('opposite');
  });
});

describe('remplacements de l’IA', () => {
  it('fait souffler un joueur épuisé avec un remplaçant du même poste', () => {
    const live = startLive(setup());
    const match = structuredClone(live.match);
    const team = match[AI_SIDE];
    const state = match.teams[AI_SIDE];
    const out = state.slots.find((id) => state.roles[id] === 'outside')!;
    const tired = team.players.find((p) => p.id === out)!;
    tired.condition = { form: 10, morale: 10, fatigue: AI_TIRED + 15 };
    // Un réceptionneur-attaquant du banc, frais et du même niveau.
    const bench = team.players.find(
      (p) => p.role === 'outside' && !state.slots.includes(p.id) && p.id !== team.tactic.libero,
    )!;
    bench.attributes = { ...tired.attributes };
    delete bench.injury;
    bench.condition = { form: 10, morale: 10, fatigue: 0 };
    aiDecisions(match, AI_SIDE);
    expect(state.slots).not.toContain(out);
    const sub = state.substitutions[0]!;
    expect(sub.starter).toBe(out);
    expect(team.players.find((p) => p.id === sub.sub)?.role).toBe('outside');
    // Pas de nouveau changement tant que personne d’autre n’est épuisé.
    aiDecisions(match, AI_SIDE);
    expect(state.substitutions).toHaveLength(1);
  });

  it('tente le double changement en fin de set serré, dans les règles', () => {
    const done = liveReducer(startLive(setup()), { type: 'finish' });
    const subs = done.match.events.filter((e) => e.type === 'substitution' && e.team === AI_SIDE);
    expect(subs.length).toBeGreaterThan(0);
  });
});
