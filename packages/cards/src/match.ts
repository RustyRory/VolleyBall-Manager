import { FIVB_RULES, MIXED_PROFILE, heightOffset } from '@vbm/engine';
import type { Attributes, MatchRules, MatchSetup, Player, Role, Team } from '@vbm/engine';
import { FOCUS_ATTRIBUTES } from './catalog';
import type { Card, Catalog, PlayerCard } from './catalog';
import { SLOT_ROLE, STARTER_SLOTS, deckPlayers, deckProblems } from './deck';
import type { Deck } from './deck';
import { TIER_LEVEL, TIER_LEVEL_MULTI } from './tiers';

/** Format des matchs entre decks : 3 sets gagnants de 10 points, deux points d'écart. */
export const CARD_RULES: MatchRules = { ...FIVB_RULES, pointsPerSet: 10, tieBreakPoints: 10 };

/** « solo » : écarts réels entre niveaux. « multi » : écarts resserrés. */
export type Balance = 'solo' | 'multi';

function balanced(card: PlayerCard, balance: Balance): Attributes {
  const from = TIER_LEVEL[card.tier];
  const to = balance === 'multi' ? TIER_LEVEL_MULTI[card.tier] : from;
  const attributes = { ...card.player.attributes };
  for (const key of Object.keys(attributes) as (keyof Attributes)[]) {
    if (key === 'height') attributes.height += Math.round(heightOffset(to) - heightOffset(from));
    else attributes[key] = Math.min(20, Math.max(1, attributes[key] + to - from));
  }
  return attributes;
}

export interface DeckTeamOptions {
  /** Préfixe des joueurs : les deux decks peuvent contenir la même carte. */
  id: string;
  /** À domicile, la carte terrain s'applique. */
  home: boolean;
  balance: Balance;
}

/** Transforme un deck complet en équipe pour le moteur de match. */
export function deckTeam(deck: Deck, catalog: Catalog, options: DeckTeamOptions): Team {
  const problems = deckProblems(deck, catalog);
  if (problems.length) throw new Error(`${deck.name} : ${problems.join(', ')}`);
  const support = (['coach', 'venue'] as const)
    .filter((slot) => slot === 'coach' || options.home)
    .map((slot) => catalog.get(deck.slots[slot]!))
    .filter((c): c is Exclude<Card, PlayerCard> => c !== undefined && c.kind !== 'player');
  const playerId = (cardId: string) => `${options.id}:${cardId}`;

  const players = deckPlayers(deck, catalog).map((card): Player => {
    const attributes = balanced(card, options.balance);
    for (const { focus, bonus } of support) {
      for (const key of FOCUS_ATTRIBUTES[focus]) attributes[key] += bonus;
    }
    return { ...card.player, id: playerId(card.id), attributes };
  });

  const at = (slot: (typeof STARTER_SLOTS)[number]) => playerId(deck.slots[slot]!);
  const roles: Record<string, Role> = {};
  for (const slot of STARTER_SLOTS) roles[at(slot)] = SLOT_ROLE[slot];
  return {
    id: options.id,
    name: deck.name,
    players,
    tactic: {
      system: '5-1',
      startingSix: [
        at('setter'),
        at('outside1'),
        at('middle1'),
        at('opposite'),
        at('outside2'),
        at('middle2'),
      ],
      roles,
      libero: at('libero'),
      liberoReplaces: [at('middle1'), at('middle2')],
      serveType: 'auto',
      serveTarget: { kind: 'spread' },
      receptionScheme: 3,
      attackDistribution: { outside: 4, middle: 2, opposite: 3, back: 1 },
      tempo: 'normal',
    },
  };
}

/** Prépare un match entre deux decks ; le premier reçoit. */
export function deckMatch(
  home: Deck,
  away: Deck,
  catalog: Catalog,
  { seed, balance }: { seed: number; balance: Balance },
): MatchSetup {
  return {
    home: deckTeam(home, catalog, { id: 'home', home: true, balance }),
    away: deckTeam(away, catalog, { id: 'away', home: false, balance }),
    profile: MIXED_PROFILE,
    rules: CARD_RULES,
    seed,
  };
}
