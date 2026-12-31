'use client';

import { useState } from 'react';
import {
  BENCH_SLOTS,
  CATALOG,
  STARTER_SLOTS,
  TIERS,
  TIER_LABEL,
  autoFill,
  deckMatch,
  deckProblems,
  deckTier,
  fitsSlot,
  placeCard,
} from '@vbm/cards';
import type { Deck, DeckSlot, Tier } from '@vbm/cards';
import { overallRating } from '@vbm/engine';
import type { MatchSetup } from '@vbm/engine';
import { LiveMatchView } from '@/components/match/LiveMatchView';
import { deleteDeck, saveDeck, useDecks } from '@/lib/cards/decks';
import { CardTile, TierBadge, cardSummary } from './CardTile';

const ALL = [...CATALOG.values()];
const upTo = (tier: Tier) => ALL.filter((c) => TIERS.indexOf(c.tier) <= TIERS.indexOf(tier));

const SLOT_LABEL: Record<DeckSlot, string> = {
  setter: 'Passeur',
  outside1: 'Réceptionneur-attaquant 1',
  outside2: 'Réceptionneur-attaquant 2',
  middle1: 'Central 1',
  middle2: 'Central 2',
  opposite: 'Pointu',
  libero: 'Libéro',
  bench1: 'Remplaçant 1',
  bench2: 'Remplaçant 2',
  bench3: 'Remplaçant 3',
  bench4: 'Remplaçant 4',
  bench5: 'Remplaçant 5',
  coach: 'Entraîneur',
  venue: 'Terrain',
};
const GROUPS: { title: string; slots: readonly DeckSlot[] }[] = [
  { title: 'Titulaires', slots: STARTER_SLOTS },
  { title: 'Remplaçants', slots: BENCH_SLOTS },
  { title: 'Entraîneur et terrain', slots: ['coach', 'venue'] },
];

const secondary =
  'rounded border border-zinc-300 px-3 py-2 disabled:opacity-40 dark:border-zinc-700';
const primary =
  'rounded bg-orange-600 px-4 py-2 font-medium text-white hover:bg-orange-700 disabled:opacity-40';
const field =
  'rounded border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900';

export function DecksScreen() {
  const decks = useDecks();
  const [openId, setOpenId] = useState<string | undefined>(undefined);
  const [setup, setSetup] = useState<MatchSetup | undefined>(undefined);
  const deck = decks.find((d) => d.id === openId);

  if (setup) {
    return (
      <LiveMatchView
        key={setup.seed}
        setup={setup}
        leaveLabel="Retour au deck"
        onLeave={() => setSetup(undefined)}
      />
    );
  }
  if (deck) {
    return <DeckEditor deck={deck} onClose={() => setOpenId(undefined)} onPlay={setSetup} />;
  }

  const create = () => {
    const created: Deck = { id: newId(), name: `Deck ${decks.length + 1}`, slots: {} };
    saveDeck(created);
    setOpenId(created.id);
  };
  return (
    <div className="flex flex-col gap-6">
      <p className="text-zinc-600 dark:text-zinc-400">
        Un deck est une équipe : 6 titulaires, 1 libéro, 5 remplaçants, 1 entraîneur et 1 terrain.
        Hommes et femmes peuvent jouer ensemble.
      </p>
      <button type="button" className={`self-start ${primary}`} onClick={create}>
        Créer un deck
      </button>
      {decks.length > 0 && (
        <ul className="flex flex-col gap-2">
          {decks.map((d) => {
            const tier = deckTier(d, CATALOG);
            const complete = deckProblems(d, CATALOG).length === 0;
            return (
              <li key={d.id}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-3 rounded-lg border border-zinc-200 p-4 text-left hover:border-orange-500 dark:border-zinc-800"
                  onClick={() => setOpenId(d.id)}
                >
                  <span className="font-medium">{d.name}</span>
                  <span className="flex items-center gap-3 text-sm text-zinc-600 dark:text-zinc-400">
                    {complete ? 'Prêt à jouer' : 'Incomplet'}
                    {tier && <TierBadge tier={tier} />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Identifiant court : crypto.randomUUID manque hors HTTPS (essais sur le réseau local). */
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

function DeckEditor({
  deck,
  onClose,
  onPlay,
}: {
  deck: Deck;
  onClose: () => void;
  onPlay: (setup: MatchSetup) => void;
}) {
  const [slot, setSlot] = useState<DeckSlot | undefined>(undefined);
  const [fillTier, setFillTier] = useState<Tier>('bronze');
  const [opponent, setOpponent] = useState<Tier>('bronze');
  const [confirming, setConfirming] = useState(false);
  const problems = deckProblems(deck, CATALOG);
  const tier = deckTier(deck, CATALOG);

  if (slot) {
    return (
      <CardPicker
        deck={deck}
        slot={slot}
        onPick={(id) => {
          saveDeck(placeCard(deck, slot, id));
          setSlot(undefined);
        }}
        onCancel={() => setSlot(undefined)}
      />
    );
  }

  const play = () => {
    const rival = autoFill(
      { id: 'rival', name: `Équipe ${TIER_LABEL[opponent]}`, slots: {} },
      ALL.filter((c) => c.tier === opponent),
    );
    const seed = 1 + Math.floor(Math.random() * 2 ** 31);
    onPlay(deckMatch(deck, rival, CATALOG, { seed, balance: 'multi' }));
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          Nom du deck
          <input
            className={`w-full max-w-sm ${field}`}
            value={deck.name}
            maxLength={40}
            onChange={(e) => saveDeck({ ...deck, name: e.target.value })}
            onBlur={() => {
              if (!deck.name.trim()) saveDeck({ ...deck, name: 'Mon deck' });
            }}
          />
        </label>
        {tier && (
          <span className="py-2">
            <TierBadge tier={tier} />
          </span>
        )}
        <button type="button" className={secondary} onClick={onClose}>
          Tous les decks
        </button>
      </div>

      <section className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        <h2 className="font-semibold">Match d’essai</h2>
        {problems.length > 0 ? (
          <ul className="text-sm text-red-700 dark:text-red-400">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Contre l’ordinateur, en 3 sets gagnants de 10 points. Tu reçois sur ton terrain.
          </p>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <TierSelect label="Niveau adverse" value={opponent} onChange={setOpponent} />
          <button type="button" className={primary} disabled={problems.length > 0} onClick={play}>
            Jouer
          </button>
        </div>
      </section>

      <div className="flex flex-wrap items-end gap-3">
        <TierSelect label="Niveau maximum" value={fillTier} onChange={setFillTier} />
        <button
          type="button"
          className={secondary}
          onClick={() => saveDeck(autoFill(deck, upTo(fillTier)))}
        >
          Compléter automatiquement
        </button>
        <button
          type="button"
          className={secondary}
          onClick={() => saveDeck({ ...deck, slots: {} })}
        >
          Vider
        </button>
      </div>

      {GROUPS.map((group) => (
        <section key={group.title} className="flex flex-col gap-2">
          <h2 className="font-semibold">{group.title}</h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {group.slots.map((s) => {
              const card = CATALOG.get(deck.slots[s] ?? '');
              return (
                <li key={s}>
                  <button
                    type="button"
                    className={`flex h-full w-full items-center justify-between gap-3 rounded-lg border p-3 text-left hover:border-orange-500 ${card ? 'border-zinc-300 dark:border-zinc-700' : 'border-dashed border-zinc-400 dark:border-zinc-600'}`}
                    onClick={() => setSlot(s)}
                  >
                    <span className="min-w-0">
                      <span className="block text-xs text-zinc-600 dark:text-zinc-400">
                        {SLOT_LABEL[s]}
                      </span>
                      <span className="block truncate font-medium">
                        {card?.name ?? 'Choisir une carte'}
                      </span>
                      {card && <span className="block text-sm">{cardSummary(card)}</span>}
                    </span>
                    {card && <TierBadge tier={card.tier} />}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <div className="flex flex-wrap items-center gap-3">
        {confirming ? (
          <>
            <span className="text-sm">Supprimer ce deck ?</span>
            <button
              type="button"
              className="rounded bg-red-700 px-3 py-2 text-white"
              onClick={() => {
                onClose();
                deleteDeck(deck.id);
              }}
            >
              Oui, supprimer
            </button>
            <button type="button" className={secondary} onClick={() => setConfirming(false)}>
              Annuler
            </button>
          </>
        ) : (
          <button type="button" className={secondary} onClick={() => setConfirming(true)}>
            Supprimer le deck
          </button>
        )}
      </div>
    </div>
  );
}

function TierSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Tier;
  onChange: (tier: Tier) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      {label}
      <select className={field} value={value} onChange={(e) => onChange(e.target.value as Tier)}>
        {TIERS.map((t) => (
          <option key={t} value={t}>
            {TIER_LABEL[t]}
          </option>
        ))}
      </select>
    </label>
  );
}

function CardPicker({
  deck,
  slot,
  onPick,
  onCancel,
}: {
  deck: Deck;
  slot: DeckSlot;
  onPick: (id: string | undefined) => void;
  onCancel: () => void;
}) {
  const [tier, setTier] = useState<Tier | ''>('');
  const current = deck.slots[slot];
  const elsewhere = new Set(Object.values(deck.slots).filter((id) => id !== current));
  const cards = ALL.filter((c) => fitsSlot(c, slot) && (tier === '' || c.tier === tier)).sort(
    (a, b) =>
      TIERS.indexOf(b.tier) - TIERS.indexOf(a.tier) ||
      (a.kind === 'player' && b.kind === 'player'
        ? overallRating(b.player) - overallRating(a.player)
        : 0),
  );
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">{SLOT_LABEL[slot]}</h2>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">
          Niveau
          <select
            className={field}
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
        <button type="button" className={secondary} onClick={onCancel}>
          Retour au deck
        </button>
        {current !== undefined && (
          <button type="button" className={secondary} onClick={() => onPick(undefined)}>
            Retirer la carte
          </button>
        )}
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {cards.map((card) => (
          <li key={card.id}>
            <button
              type="button"
              className={`h-full w-full rounded-xl ${card.id === current ? 'ring-4 ring-orange-500' : ''}`}
              onClick={() => onPick(card.id)}
            >
              <CardTile card={card} />
              {elsewhere.has(card.id) && (
                <span className="mt-1 block text-xs">Déjà dans le deck : sera déplacée</span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
