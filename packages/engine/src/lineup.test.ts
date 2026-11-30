import { describe, expect, it } from 'vitest';
import { makeTeams } from './fixtures';
import {
  MatchRuleError,
  attackOptions,
  initialTeamState,
  onCourt,
  pickSetter,
  rotate,
  substitute,
  validateTactic,
} from './lineup';
import type { Slots } from './lineup';
import { FIVB_RULES } from './profiles';
import type { Team } from './types';

// Six de base de l'équipe générée : passeur h-1 en 1, R4 h-3 en 2, central h-7 en 3,
// pointu h-10 en 4, R4 h-4 en 5, central h-8 en 6 ; libéro h-12.
const [team] = makeTeams();
const home = team as Team;

const ids = (court: ReturnType<typeof onCourt>) => court.map((c) => c.player.id);

describe('rotation', () => {
  it('fait tourner dans le sens des aiguilles d’une montre', () => {
    const slots: Slots = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
    expect(rotate(slots)).toEqual(['p2', 'p3', 'p4', 'p5', 'p6', 'p1']);
    let s = slots;
    for (let i = 0; i < 6; i++) s = rotate(s);
    expect(s).toEqual(slots);
  });
});

describe('composition', () => {
  it('accepte la tactique générée', () => {
    expect(() => validateTactic(home)).not.toThrow();
  });

  it('refuse un six avec un doublon ou le libéro', () => {
    const dup = {
      ...home,
      tactic: { ...home.tactic, startingSix: ['h-1', 'h-1', 'h-7', 'h-10', 'h-4', 'h-8'] as const },
    };
    expect(() => validateTactic(dup)).toThrow(MatchRuleError);
    const lib = {
      ...home,
      tactic: {
        ...home.tactic,
        startingSix: ['h-12', 'h-3', 'h-7', 'h-10', 'h-4', 'h-8'] as const,
      },
    };
    expect(() => validateTactic(lib)).toThrow(MatchRuleError);
  });
});

describe('libéro', () => {
  it('remplace le central de la ligne arrière', () => {
    const state = initialTeamState(home);
    expect(ids(onCourt(home, state, false, FIVB_RULES))).toEqual([
      'h-1',
      'h-3',
      'h-7',
      'h-10',
      'h-4',
      'h-12',
    ]);
  });

  it('laisse servir le central en position 1, sauf si les règles autorisent le libéro', () => {
    const state = initialTeamState(home);
    state.slots = ['h-8', 'h-1', 'h-3', 'h-7', 'h-10', 'h-4'];
    expect(ids(onCourt(home, state, true, FIVB_RULES))[0]).toBe('h-8');
    expect(ids(onCourt(home, state, false, FIVB_RULES))[0]).toBe('h-12');
    expect(ids(onCourt(home, state, true, { ...FIVB_RULES, liberoCanServe: true }))[0]).toBe(
      'h-12',
    );
  });

  it('ne monte jamais à l’avant', () => {
    let state = initialTeamState(home);
    for (let i = 0; i < 6; i++) {
      const court = onCourt(home, state, false, FIVB_RULES);
      const libero = court.find((c) => c.role === 'libero');
      if (libero) expect([1, 5, 6]).toContain(libero.position);
      state = { ...state, slots: rotate(state.slots) };
    }
  });
});

describe('passeur et attaquants', () => {
  it('en 5-1, le passeur ne figure pas parmi les attaquants et le libéro non plus', () => {
    const court = onCourt(home, initialTeamState(home), false, FIVB_RULES);
    const setter = pickSetter(court, '5-1');
    expect(setter.player.id).toBe('h-1');
    const options = attackOptions(court, setter).map(
      (o) => `${o.attacker.player.id}:${o.category}`,
    );
    // Avant : R4 en 2, central en 3, pointu en 4. Arrière : seul le R4 en 5... qui n'attaque pas depuis 5.
    expect(options).toEqual(['h-3:outside', 'h-7:middle', 'h-10:opposite']);
  });

  it('en 6-2, le passeur arrière passe et le passeur avant attaque', () => {
    const twoSetters: Team = {
      ...home,
      tactic: {
        ...home.tactic,
        system: '6-2',
        startingSix: ['h-1', 'h-3', 'h-7', 'h-2', 'h-4', 'h-8'],
      },
    };
    const court = onCourt(twoSetters, initialTeamState(twoSetters), false, FIVB_RULES);
    const setter = pickSetter(court, '6-2');
    expect(setter.player.id).toBe('h-1');
    const options = attackOptions(court, setter).map((o) => o.attacker.player.id);
    expect(options).toContain('h-2');
    expect(pickSetter(court, '4-2').player.id).toBe('h-2');
  });
});

describe('remplacements', () => {
  it('suit la règle du retour à la même place', () => {
    const state = initialTeamState(home);
    substitute(home, state, 'h-10', 'h-11', FIVB_RULES);
    expect(state.slots[3]).toBe('h-11');
    expect(state.roles['h-11']).toBe('opposite');
    // Le remplaçant ne peut être remplacé que par le titulaire qu'il a remplacé.
    expect(() => substitute(home, state, 'h-11', 'h-14', FIVB_RULES)).toThrow(MatchRuleError);
    substitute(home, state, 'h-11', 'h-10', FIVB_RULES);
    expect(state.slots[3]).toBe('h-10');
    // Le titulaire est déjà sorti une fois dans le set.
    expect(() => substitute(home, state, 'h-10', 'h-11', FIVB_RULES)).toThrow(MatchRuleError);
  });

  it('refuse le libéro, un joueur déjà sur le terrain et le septième remplacement', () => {
    const state = initialTeamState(home);
    expect(() => substitute(home, state, 'h-3', 'h-12', FIVB_RULES)).toThrow(MatchRuleError);
    expect(() => substitute(home, state, 'h-3', 'h-4', FIVB_RULES)).toThrow(MatchRuleError);
    const limited = { ...FIVB_RULES, substitutionsPerSet: 1 };
    substitute(home, state, 'h-3', 'h-5', limited);
    expect(() => substitute(home, state, 'h-4', 'h-6', limited)).toThrow(MatchRuleError);
  });

  it('transmet au remplaçant le remplacement par le libéro', () => {
    const state = initialTeamState(home);
    substitute(home, state, 'h-8', 'h-9', FIVB_RULES);
    expect(state.liberoReplaces).toContain('h-9');
    expect(ids(onCourt(home, state, false, FIVB_RULES))[5]).toBe('h-12');
  });
});
