'use client';

import { useState } from 'react';
import { CATALOG, TIERS, TIER_DIVISIONS, TIER_LABEL } from '@vbm/cards';
import type { Card, Tier } from '@vbm/cards';
import type { Role } from '@vbm/engine';
import { ROLE_LABEL } from '@/components/match/labels';
import { CardTile } from './CardTile';

type Kind = Role | 'coach' | 'venue';
const KIND_LABEL: Record<Kind, string> = { ...ROLE_LABEL, coach: 'Entraîneur', venue: 'Terrain' };
const kindOf = (card: Card): Kind => (card.kind === 'player' ? card.player.role : card.kind);
/** Du diamant au bronze ; dans un niveau, les joueurs d'abord. */
const CARDS = [...CATALOG.values()].sort((a, b) => TIERS.indexOf(b.tier) - TIERS.indexOf(a.tier));

/** Toutes les cartes du jeu, filtrables. Les packs viendront limiter la collection de chacun. */
export function CollectionScreen() {
  const [tier, setTier] = useState<Tier | ''>('');
  const [kind, setKind] = useState<Kind | ''>('');
  const cards = CARDS.filter(
    (c) => (tier === '' || c.tier === tier) && (kind === '' || kindOf(c) === kind),
  );
  const select =
    'rounded border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900';
  return (
    <div className="flex flex-col gap-6">
      <p className="text-zinc-600 dark:text-zinc-400">
        Version d’essai : toutes les cartes sont débloquées, avec des joueurs fictifs.
      </p>
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1 text-sm">
          Niveau
          <select
            className={select}
            value={tier}
            onChange={(e) => setTier(e.target.value as Tier | '')}
          >
            <option value="">Tous</option>
            {TIERS.map((t) => (
              <option key={t} value={t}>
                {TIER_LABEL[t]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Type de carte
          <select
            className={select}
            value={kind}
            onChange={(e) => setKind(e.target.value as Kind | '')}
          >
            <option value="">Tous</option>
            {(Object.keys(KIND_LABEL) as Kind[]).map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        <p className="py-2 text-sm text-zinc-600 dark:text-zinc-400" aria-live="polite">
          {cards.length} cartes
          {tier && ` · ${TIER_DIVISIONS[tier]}`}
        </p>
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {cards.map((card) => (
          <li key={card.id}>
            <CardTile card={card} />
          </li>
        ))}
      </ul>
    </div>
  );
}
