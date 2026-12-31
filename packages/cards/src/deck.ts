import { overallRating } from '@vbm/engine';
import type { Role } from '@vbm/engine';
import { TIERS } from './tiers';
import type { Tier } from './tiers';
import type { Card, Catalog, PlayerCard } from './catalog';

/** Les 14 emplacements d'un deck : 6 titulaires, 1 libéro, 5 remplaçants, entraîneur, terrain. */
export const STARTER_SLOTS = [
  'setter',
  'outside1',
  'middle1',
  'opposite',
  'outside2',
  'middle2',
  'libero',
] as const;
export const BENCH_SLOTS = ['bench1', 'bench2', 'bench3', 'bench4', 'bench5'] as const;
export const DECK_SLOTS = [...STARTER_SLOTS, ...BENCH_SLOTS, 'coach', 'venue'] as const;
export type StarterSlot = (typeof STARTER_SLOTS)[number];
export type DeckSlot = (typeof DECK_SLOTS)[number];

export interface Deck {
  id: string;
  name: string;
  /** Carte de chaque emplacement ; un emplacement absent est vide. */
  slots: Partial<Record<DeckSlot, string>>;
}

export const SLOT_ROLE: Record<StarterSlot, Role> = {
  setter: 'setter',
  outside1: 'outside',
  outside2: 'outside',
  middle1: 'middle',
  middle2: 'middle',
  opposite: 'opposite',
  libero: 'libero',
};

const isStarter = (slot: DeckSlot): slot is StarterSlot => slot in SLOT_ROLE;

/** Une carte va-t-elle dans cet emplacement ? Un titulaire doit tenir le poste demandé. */
export function fitsSlot(card: Card, slot: DeckSlot): boolean {
  if (slot === 'coach' || slot === 'venue') return card.kind === slot;
  if (card.kind !== 'player') return false;
  if (!isStarter(slot)) return true;
  const role = SLOT_ROLE[slot];
  return card.player.role === role || (card.player.secondaryRoles?.includes(role) ?? false);
}

/** Place une carte ; si elle était ailleurs dans le deck, elle quitte son ancien emplacement. */
export function placeCard(deck: Deck, slot: DeckSlot, cardId: string | undefined): Deck {
  const slots: Deck['slots'] = {};
  for (const s of DECK_SLOTS) {
    const id = deck.slots[s];
    if (id !== undefined && s !== slot && id !== cardId) slots[s] = id;
  }
  if (cardId !== undefined) slots[slot] = cardId;
  return { ...deck, slots };
}

/** Raisons pour lesquelles un deck ne peut pas jouer ; vide s'il est complet et valide. */
export function deckProblems(deck: Deck, catalog: Catalog): string[] {
  const problems: string[] = [];
  const used = new Set<string>();
  let empty = 0;
  for (const slot of DECK_SLOTS) {
    const id = deck.slots[slot];
    if (id === undefined) {
      empty += 1;
      continue;
    }
    const card = catalog.get(id);
    if (!card) problems.push(`Carte inconnue : ${id}`);
    else if (!fitsSlot(card, slot)) problems.push(`${card.name} ne peut pas tenir ce poste`);
    if (used.has(id)) problems.push(`${card?.name ?? id} est présent deux fois`);
    used.add(id);
  }
  if (empty > 0) problems.unshift(`Il manque ${empty} carte${empty > 1 ? 's' : ''} sur 14`);
  return problems;
}

/** Niveau de la meilleure carte du deck : c'est lui que limitera chaque division en solo. */
export function deckTier(deck: Deck, catalog: Catalog): Tier | undefined {
  const ranks = DECK_SLOTS.flatMap((slot) => {
    const card = catalog.get(deck.slots[slot] ?? '');
    return card ? [TIERS.indexOf(card.tier)] : [];
  });
  return ranks.length ? TIERS[Math.max(...ranks)] : undefined;
}

const SLOT_ORDER: readonly DeckSlot[] = [
  'setter',
  'opposite',
  'outside1',
  'outside2',
  'middle1',
  'middle2',
  'libero',
  'coach',
  'venue',
];
/** Banc équilibré : un remplaçant par poste, puis un réceptionneur de plus. */
const BENCH_ROLES: readonly Role[] = ['setter', 'opposite', 'middle', 'outside', 'outside'];

/** Complète les emplacements vides avec les meilleures cartes disponibles. */
export function autoFill(deck: Deck, cards: readonly Card[]): Deck {
  const used = new Set(Object.values(deck.slots));
  const slots = { ...deck.slots };
  const rank = (c: Card) => TIERS.indexOf(c.tier);
  const take = (slot: DeckSlot, role: Role | undefined) => {
    if (slots[slot] !== undefined) return;
    const score = (c: Card) =>
      c.kind === 'player' ? overallRating(c.player, role ?? c.player.role) : rank(c);
    const free = cards.filter((c) => !used.has(c.id) && fitsSlot(c, slot));
    const natural = free.filter((c) => c.kind !== 'player' || !role || c.player.role === role);
    const [best] = (natural.length ? natural : free).toSorted((a, b) => score(b) - score(a));
    if (!best) return;
    slots[slot] = best.id;
    used.add(best.id);
  };
  for (const slot of SLOT_ORDER) take(slot, isStarter(slot) ? SLOT_ROLE[slot] : undefined);
  BENCH_SLOTS.forEach((slot, i) => take(slot, BENCH_ROLES[i]));
  return { ...deck, slots };
}

/** Cartes joueur du deck, dans l'ordre des emplacements. */
export function deckPlayers(deck: Deck, catalog: Catalog): PlayerCard[] {
  return DECK_SLOTS.flatMap((slot) => {
    const card = catalog.get(deck.slots[slot] ?? '');
    return card?.kind === 'player' ? [card] : [];
  });
}
