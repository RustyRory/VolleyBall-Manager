import { describe, expect, it } from 'vitest';
import { MIXED_PROFILE, createRng, generateTeam, simulateMatch } from '@vbm/engine';
import {
  CARD_RULES,
  CATALOG,
  DECK_SLOTS,
  TIERS,
  autoFill,
  cardNotes,
  deckMatch,
  deckProblems,
  deckTeam,
  deckTier,
  fitsSlot,
  placeCard,
} from './index';
import type { Card, Deck, Tier } from './index';

const all = [...CATALOG.values()];
const deckOf = (tier: Tier): Deck =>
  autoFill(
    { id: tier, name: tier, slots: {} },
    all.filter((c) => c.tier === tier),
  );

/** Taux de victoire du premier deck, en alternant qui reçoit. */
function winRate(a: Deck, b: Deck, matches: number): number {
  let wins = 0;
  for (let i = 0; i < matches; i += 1) {
    const [home, away] = i % 2 ? [b, a] : [a, b];
    const { winner } = simulateMatch(deckMatch(home, away, CATALOG, { seed: i, balance: 'multi' }));
    if ((winner === 'home') === (home === a)) wins += 1;
  }
  return wins / matches;
}

describe('catalogue', () => {
  it('a des noms uniques et des hommes et des femmes à chaque niveau', () => {
    expect(new Set(all.map((c) => c.name)).size).toBe(all.length);
    for (const tier of TIERS) {
      const genders = all.flatMap((c) =>
        c.tier === tier && c.kind === 'player' ? [c.player.gender] : [],
      );
      expect(genders.filter((g) => g === 'male')).toHaveLength(15);
      expect(genders.filter((g) => g === 'female')).toHaveLength(15);
    }
  });

  it('affiche des notes entre 5 et 100', () => {
    for (const card of all) {
      if (card.kind !== 'player') continue;
      for (const note of Object.values(cardNotes(card))) {
        expect(note).toBeGreaterThanOrEqual(5);
        expect(note).toBeLessThanOrEqual(100);
      }
    }
  });
});

describe('deck', () => {
  it('se complète tout seul à chaque niveau', () => {
    for (const tier of TIERS) {
      const deck = deckOf(tier);
      expect(Object.keys(deck.slots)).toHaveLength(14);
      expect(deckProblems(deck, CATALOG)).toEqual([]);
      expect(deckTier(deck, CATALOG)).toBe(tier);
    }
  });

  it('garde les cartes déjà choisies en se complétant', () => {
    const start = placeCard({ id: 'x', name: 'x', slots: {} }, 'setter', 'bronze-pa-3');
    const deck = autoFill(start, all);
    expect(deck.slots.setter).toBe('bronze-pa-3');
    expect(deckTier(deck, CATALOG)).toBe('diamond');
  });

  it('signale les cartes manquantes, mal placées ou en double', () => {
    const deck = deckOf('gold');
    expect(deckProblems(placeCard(deck, 'coach', undefined), CATALOG)[0]).toContain('manque 1');
    const twice = { ...deck, slots: { ...deck.slots, bench1: deck.slots.setter! } };
    expect(deckProblems(twice, CATALOG).join()).toContain('deux fois');
    const misplaced = placeCard(deck, 'coach', deck.slots.venue);
    expect(deckProblems(misplaced, CATALOG).join()).toContain('ne peut pas');
  });

  it('déplace une carte au lieu de la dupliquer', () => {
    const deck = deckOf('gold');
    const moved = placeCard(deck, 'bench1', deck.slots.setter);
    expect(moved.slots.setter).toBeUndefined();
    expect(moved.slots.bench1).toBe(deck.slots.setter);
  });

  it('n’accepte dans un poste que ceux qui savent le tenir', () => {
    const libero = CATALOG.get('gold-li-1') as Card;
    expect(fitsSlot(libero, 'libero')).toBe(true);
    expect(fitsSlot(libero, 'setter')).toBe(false);
    expect(fitsSlot(libero, 'coach')).toBe(false);
    expect(DECK_SLOTS.filter((s) => fitsSlot(CATALOG.get('gold-coach-1')!, s))).toEqual(['coach']);
  });
});

describe('match entre decks', () => {
  it('ajoute le bonus du terrain à domicile seulement', () => {
    const deck = deckOf('gold');
    const venue = CATALOG.get(deck.slots.venue!)!;
    const home = deckTeam(deck, CATALOG, { id: 'h', home: true, balance: 'solo' });
    const away = deckTeam(deck, CATALOG, { id: 'a', home: false, balance: 'solo' });
    const sum = (t: typeof home) =>
      t.players.reduce((n, p) => n + Object.values(p.attributes).reduce((a, b) => a + b, 0), 0);
    expect(venue.kind === 'venue' && venue.bonus).toBeCloseTo(0.5);
    expect(sum(home) - sum(away)).toBeCloseTo(12 * 2 * 0.5);
  });

  it('se joue en 3 sets gagnants de 10 points, même deck contre lui-même', () => {
    const deck = deckOf('silver');
    const setup = deckMatch(deck, deck, CATALOG, { seed: 4, balance: 'multi' });
    const match = simulateMatch(setup);
    expect(Math.max(match.sets.home, match.sets.away)).toBe(3);
    for (const s of match.setScores) {
      expect(Math.max(s.home, s.away)).toBeGreaterThanOrEqual(10);
      expect(Math.abs(s.home - s.away)).toBeGreaterThanOrEqual(2);
    }
  });

  it('laisse une petite chance au bronze contre le diamant en multi', () => {
    const rate = winRate(deckOf('diamond'), deckOf('bronze'), 600);
    expect(rate).toBeGreaterThan(0.9);
    expect(rate).toBeLessThan(1);
  });

  it('donne la même valeur à une équipe féminine et masculine de même niveau', () => {
    const rng = createRng(3);
    let wins = 0;
    const matches = 600;
    for (let i = 0; i < matches; i += 1) {
      const team = (gender: 'male' | 'female') =>
        generateTeam(rng, { id: gender, name: gender, gender, level: 10 });
      const { winner } = simulateMatch({
        home: team('female'),
        away: team('male'),
        profile: MIXED_PROFILE,
        rules: CARD_RULES,
        seed: i,
      });
      if (winner === 'home') wins += 1;
    }
    expect(wins / matches).toBeGreaterThan(0.4);
    expect(wins / matches).toBeLessThan(0.6);
  });
});
