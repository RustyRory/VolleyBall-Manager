import { createRng, generateTeam, validateTactic } from '@vbm/engine';
import type { Team } from '@vbm/engine';
import { describe, expect, it } from 'vitest';
import { advanceRound, createCareer, setTactic } from './career';
import { healWeeks, injuryChance, injuryWeek, repairLineup } from './injuries';
import { seasonOver } from './season';
import { generateWorld } from './world';

const team = generateTeam(createRng(3), { id: 'c', name: 'Club', gender: 'male', level: 10 });
const normal = { focus: 'attack', intensity: 'normal' } as const;
const hurt = (t: Team, id: string, weeks = 3): Team => ({
  ...t,
  players: t.players.map((p) => (p.id === id ? { ...p, injury: { label: 'Entorse', weeks } } : p)),
});

describe('blessures', () => {
  it('sont plus probables en match, fatigué et à l’entraînement intense', () => {
    const p = team.players[0]!;
    const tired = { ...p, condition: { form: 10, fatigue: 80, morale: 10 } };
    expect(injuryChance(p, normal, true)).toBeGreaterThan(injuryChance(p, normal, false));
    expect(injuryChance(tired, normal, false)).toBeGreaterThan(injuryChance(p, normal, false));
    expect(injuryChance(p, { focus: 'attack', intensity: 'intense' }, false)).toBeGreaterThan(
      injuryChance(p, normal, false),
    );
    expect(injuryChance(p, { focus: 'rest', intensity: 'normal' }, false)).toBe(0);
  });

  it('arrivent quelques fois par saison, et guérissent', () => {
    let t = team;
    const played = new Set(t.tactic.startingSix);
    let injuries = 0;
    let recoveries = 0;
    for (let w = 0; w < 22 * 20; w += 1) {
      const week = injuryWeek(createRng(w), t, { plan: normal, played });
      injuries += week.injured.length;
      recoveries += week.recovered.length;
      t = week.team;
    }
    const perSeason = injuries / 20;
    expect(perSeason).toBeGreaterThan(1);
    expect(perSeason).toBeLessThan(8);
    expect(recoveries).toBeGreaterThan(injuries * 0.8);
  });

  it('remplacent un titulaire blessé poste pour poste, sans toucher au reste', () => {
    const [s1, oh1, mb1] = team.tactic.startingSix;
    const { team: fixed, replaced } = repairLineup(hurt(team, mb1));
    expect(replaced).toHaveLength(1);
    expect(replaced[0]!.out).toBe(mb1);
    const sub = fixed.players.find((p) => p.id === replaced[0]!.in)!;
    expect(sub.injury).toBeUndefined();
    expect(fixed.tactic.startingSix[0]).toBe(s1);
    expect(fixed.tactic.startingSix[1]).toBe(oh1);
    expect(fixed.tactic.startingSix).not.toContain(mb1);
    expect(() => validateTactic(fixed)).not.toThrow();
  });

  it('guérissent pendant l’intersaison', () => {
    const id = team.players[0]!.id;
    const t = healWeeks(hurt(hurt(team, id, 25), team.players[1]!.id, 2), 12);
    expect(t.players[0]!.injury?.weeks).toBe(13);
    expect(t.players[1]!.injury).toBeUndefined();
  });
});

describe('blessures en carrière', () => {
  const world = generateWorld({ seed: 8, gender: 'male' });
  const clubId = world.leagues['R1-ARA']!.clubs[0]!;

  it('refuse un blessé dans la composition', () => {
    const career = createCareer('x', world, clubId);
    const id = career.team.tactic.startingSix[2];
    const injured = { ...career, team: hurt(career.team, id) };
    expect(() => setTactic(injured, injured.team.tactic)).toThrow(/blessé/);
  });

  it('ne fait jamais jouer un blessé quand un remplaçant valide existe', () => {
    let career = createCareer('x', world, clubId);
    let injuries = 0;
    while (!seasonOver(career.season)) {
      career = advanceRound(career);
      injuries += career.lastWeek?.injured.length ?? 0;
      const { startingSix, libero } = career.team.tactic;
      const healthy = career.team.players.filter((p) => !p.injury).length;
      if (healthy >= 7) {
        for (const id of [...startingSix, ...(libero ? [libero] : [])]) {
          expect(career.team.players.find((p) => p.id === id)!.injury).toBeUndefined();
        }
      }
      expect(() => validateTactic(career.team)).not.toThrow();
    }
    expect(injuries).toBeGreaterThan(0);
  });
});
