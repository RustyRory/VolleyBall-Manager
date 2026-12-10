import { describe, expect, it } from 'vitest';
import { makeTeams } from './fixtures';
import {
  MatchRuleError,
  eligibleSubstitutes,
  isFrontRow,
  onCourt,
  pickSetter,
  rotate,
} from './lineup';
import {
  callTimeout,
  createMatch,
  makeSubstitution,
  makeSubstitutions,
  playPoint,
  setInstructions,
  simulateMatch,
} from './match';
import type { MatchState } from './match';
import { FIVB_RULES, MALE_PROFILE } from './profiles';
import { isSetOver } from './rules';
import { playerStats } from './stats';
import type { MatchEvent } from './types';

const [home, away] = makeTeams(7);
const setup = (seed: number) => ({ home, away, profile: MALE_PROFILE, seed });

describe('déterminisme', () => {
  it('rejoue le même match avec la même graine', () => {
    expect(simulateMatch(setup(42))).toEqual(simulateMatch(setup(42)));
  });

  it('produit un autre match avec une autre graine', () => {
    expect(simulateMatch(setup(1)).events).not.toEqual(simulateMatch(setup(2)).events);
  });

  it('reprend un match sauvegardé à mi-parcours à l’identique', () => {
    const reference = simulateMatch(setup(9));
    const state = createMatch(setup(9));
    for (let i = 0; i < 80; i++) playPoint(state);
    const restored = JSON.parse(JSON.stringify(state)) as MatchState;
    while (!restored.winner) playPoint(restored);
    expect(restored.events).toEqual(reference.events);
  });
});

describe('déroulé d’un match', () => {
  const results = Array.from({ length: 40 }, (_, i) => simulateMatch(setup(100 + i)));

  it('se termine à trois sets gagnants avec des scores de set réglementaires', () => {
    for (const r of results) {
      expect(Math.max(r.sets.home, r.sets.away)).toBe(3);
      expect(r.setScores.length).toBe(r.sets.home + r.sets.away);
      r.setScores.forEach((s, i) => {
        expect(isSetOver(s.home, s.away, i + 1, FIVB_RULES)).toBe(true);
        // Le set s'arrête dès qu'il est gagné : au point précédent, il ne l'était pas.
        const winnerHome = s.home > s.away;
        const before = winnerHome ? [s.home - 1, s.away] : [s.home, s.away - 1];
        expect(isSetOver(before[0] as number, before[1] as number, i + 1, FIVB_RULES)).toBe(false);
      });
    }
    expect(results.some((r) => r.setScores.length === 5)).toBe(true);
  });

  it('fait tourner l’équipe qui reprend le service : six serveurs différents dans l’ordre', () => {
    const events = results[0]?.events ?? [];
    const serves = events.filter(
      (e): e is Extract<MatchEvent, { type: 'serve' }> => e.type === 'serve' && e.set === 1,
    );
    const homeServers = serves.filter((s) => s.team === 'home').map((s) => s.player);
    const order = homeServers.filter((id, i) => id !== homeServers[i - 1]);
    expect(new Set(order.slice(0, 6)).size).toBe(Math.min(6, order.length));
  });

  it('le libéro ne sert pas, n’attaque pas et ne contre pas', () => {
    const liberos = [home.tactic.libero, away.tactic.libero];
    for (const r of results) {
      for (const e of r.events) {
        if (e.type === 'serve' || e.type === 'attack') expect(liberos).not.toContain(e.player);
        if (e.type === 'block') for (const id of e.players) expect(liberos).not.toContain(id);
      }
    }
  });

  it('les statistiques retrouvent les points marqués sur action', () => {
    for (const r of results.slice(0, 10)) {
      const stats = playerStats(r.events);
      const scored = Object.values(stats).reduce((n, s) => n + s.kills + s.aces, 0);
      const stuffs = r.events.filter((e) => e.type === 'block' && e.outcome === 'stuff').length;
      const errors = r.events.filter(
        (e) =>
          (e.type === 'serve' || e.type === 'attack' || e.type === 'set') && e.outcome === 'error',
      ).length;
      const points = r.events.filter((e) => e.type === 'point').length;
      expect(scored + stuffs + errors).toBe(points);
    }
  });
});

describe('décisions de l’entraîneur', () => {
  it('limite les temps morts à deux par set', () => {
    const state = createMatch(setup(3));
    callTimeout(state, 'home');
    callTimeout(state, 'home');
    expect(() => callTimeout(state, 'home')).toThrow(MatchRuleError);
    expect(() => callTimeout(state, 'away')).not.toThrow();
  });

  it('remet les compteurs à zéro au set suivant', () => {
    const state = createMatch(setup(3));
    callTimeout(state, 'home');
    callTimeout(state, 'home');
    while (state.set === 1) playPoint(state);
    expect(() => callTimeout(state, 'home')).not.toThrow();
  });

  it('fait jouer le remplaçant après un remplacement', () => {
    const state = createMatch(setup(5));
    const out = home.tactic.startingSix[3];
    const sub = home.players.find((p) => p.role === 'opposite' && p.id !== out)?.id as string;
    makeSubstitution(state, 'home', out, sub);
    const start = state.events.length;
    while (state.set === 1) playPoint(state);
    const after = state.events.slice(start);
    const actors = after.flatMap((e) => ('player' in e ? [e.player] : []));
    expect(actors).toContain(sub);
    expect(actors).not.toContain(out);
  });

  it('refuse de jouer après la fin du match', () => {
    const state = createMatch(setup(8));
    while (!state.winner) playPoint(state);
    expect(() => playPoint(state)).toThrow(MatchRuleError);
  });
});

describe('consignes et temps morts en cours de match', () => {
  it('change les consignes entre deux points, sans toucher à la composition', () => {
    const [home, away] = makeTeams(21);
    const state = createMatch({ home, away, profile: MALE_PROFILE, seed: 21 });
    const six = [...state.home.tactic.startingSix];
    const target = away.players[2]!.id;
    setInstructions(state, 'home', {
      serveTarget: { kind: 'player', id: target },
      tempo: 'fast',
      attackDistribution: { outside: 1, middle: 5, opposite: 1, back: 0 },
    });
    expect(state.home.tactic.serveTarget).toEqual({ kind: 'player', id: target });
    expect(state.home.tactic.tempo).toBe('fast');
    expect(state.home.tactic.startingSix).toEqual(six);
    expect(home.tactic.tempo).not.toBe('fast');
    for (let i = 0; i < 20; i += 1) playPoint(state);
  });

  it('refuse une cible qui n’est pas adverse et une répartition nulle', () => {
    const [home, away] = makeTeams(22);
    const state = createMatch({ home, away, profile: MALE_PROFILE, seed: 22 });
    expect(() =>
      setInstructions(state, 'home', { serveTarget: { kind: 'player', id: home.players[0]!.id } }),
    ).toThrow(MatchRuleError);
    expect(() =>
      setInstructions(state, 'home', {
        attackDistribution: { outside: 0, middle: 0, opposite: 0, back: 0 },
      }),
    ).toThrow(MatchRuleError);
  });

  it('applique le message du temps mort aux joueurs sur le terrain seulement', () => {
    const [home, away] = makeTeams(23);
    const state = createMatch({ home, away, profile: MALE_PROFILE, seed: 23 });
    callTimeout(state, 'home', 'calm');
    const onCourt = state.teams.home.slots[0]!;
    const bench = state.home.players.find((p) => !state.teams.home.slots.includes(p.id))!;
    expect(state.home.players.find((p) => p.id === onCourt)!.condition!.morale).toBe(11.5);
    expect(bench.condition).toEqual(home.players.find((p) => p.id === bench.id)!.condition);
    expect(state.events.at(-1)).toMatchObject({ type: 'timeout', team: 'home', talk: 'calm' });
    expect(home.players[0]!.condition).toBeUndefined();
  });
});

describe('fatigue en match', () => {
  it('use les joueurs sur le terrain, pas le banc', () => {
    const [h, a] = makeTeams(31);
    const state = createMatch({ home: h, away: a, profile: MALE_PROFILE, seed: 31 });
    const starter = state.teams.home.slots[0]!;
    const bench = h.players.find(
      (p) => !h.tactic.startingSix.includes(p.id) && p.id !== h.tactic.libero,
    )!;
    while (state.set === 1) playPoint(state);
    const f = (id: string) => state.home.players.find((p) => p.id === id)!.condition?.fatigue ?? 0;
    expect(f(starter)).toBeGreaterThan(3);
    expect(f(starter)).toBeLessThan(20);
    expect(f(bench.id)).toBe(0);
    expect(h.players.find((p) => p.id === starter)!.condition).toBeUndefined();
  });
});

describe('remplaçants blessés', () => {
  it('ne fait pas entrer un joueur blessé', () => {
    const [h, a] = makeTeams(43);
    const hurt = h.players.find((p) => p.id === 'h-11')!;
    hurt.injury = { label: 'Entorse', weeks: 2 };
    const state = createMatch({ home: h, away: a, profile: MALE_PROFILE, seed: 43 });
    const out = state.teams.home.slots[0]!;
    expect(eligibleSubstitutes(state.home, state.teams.home, out)).not.toContain('h-11');
    expect(() => makeSubstitution(state, 'home', out, 'h-11')).toThrow(/blessé/);
  });
});

describe('double changement passeur-pointu', () => {
  it('fait passer le passeur entré derrière et attaquer le pointu entré devant, puis rétablit', () => {
    const [h, a] = makeTeams(41);
    const state = createMatch({ home: h, away: a, profile: MALE_PROFILE, seed: 41 });
    const team = state.teams.home;
    // Trois rotations : le passeur titulaire (h-1) passe devant, le pointu (h-10) derrière.
    team.slots = rotate(rotate(rotate(team.slots)));
    expect(isFrontRow((team.slots.indexOf('h-1') + 1) as 1)).toBe(true);
    makeSubstitutions(state, 'home', [
      { out: 'h-1', in: 'h-11', role: 'opposite' },
      { out: 'h-10', in: 'h-2', role: 'setter' },
    ]);
    const court = onCourt(state.home, team, false, state.rules);
    const setter = pickSetter(court, '5-1');
    expect(setter.player.id).toBe('h-2');
    expect(isFrontRow(setter.position)).toBe(false);
    const front = court.filter((c) => isFrontRow(c.position) && c.role !== 'setter');
    expect(front).toHaveLength(3);
    expect(team.roles['h-11']).toBe('opposite');

    // Retour : chacun retrouve son poste, et ne peut plus ressortir dans le set.
    makeSubstitutions(state, 'home', [
      { out: 'h-11', in: 'h-1' },
      { out: 'h-2', in: 'h-10' },
    ]);
    expect(team.roles['h-1']).toBe('setter');
    expect(team.roles['h-10']).toBe('opposite');
    expect(eligibleSubstitutes(state.home, team, 'h-1')).toEqual([]);
    expect(state.events.filter((e) => e.type === 'substitution')).toHaveLength(4);
  });

  it('n’accepte pour un remplaçant que le titulaire qu’il a remplacé', () => {
    const [h, a] = makeTeams(42);
    const state = createMatch({ home: h, away: a, profile: MALE_PROFILE, seed: 42 });
    makeSubstitution(state, 'home', 'h-3', 'h-5');
    expect(eligibleSubstitutes(state.home, state.teams.home, 'h-5')).toEqual(['h-3']);
    expect(() => makeSubstitution(state, 'home', 'h-5', 'h-6')).toThrow(MatchRuleError);
  });

  it('annule tout le double changement si un des deux est illégal', () => {
    const [h, a] = makeTeams(43);
    const state = createMatch({ home: h, away: a, profile: MALE_PROFILE, seed: 43 });
    const before = JSON.stringify(state.teams.home);
    expect(() =>
      makeSubstitutions(state, 'home', [
        { out: 'h-1', in: 'h-11' },
        { out: 'h-10', in: 'h-12' },
      ]),
    ).toThrow(MatchRuleError);
    expect(JSON.stringify(state.teams.home)).toBe(before);
  });
});
