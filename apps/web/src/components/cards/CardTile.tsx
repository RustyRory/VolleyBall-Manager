import { overallRating } from '@vbm/engine';
import { FOCUSES, FOCUS_LABEL, TIER_LABEL, cardNotes } from '@vbm/cards';
import type { Card, Tier } from '@vbm/cards';
import { ROLE_LABEL, ROLE_SHORT } from '@/components/match/labels';

/** Couleurs de chaque niveau : bord et fond de la carte, puis pastille. */
const TIER_STYLE: Record<Tier, { card: string; badge: string }> = {
  bronze: {
    card: 'border-amber-700 bg-amber-50 dark:bg-amber-950/40',
    badge: 'bg-amber-800 text-white',
  },
  silver: {
    card: 'border-zinc-400 bg-zinc-50 dark:bg-zinc-800/50',
    badge: 'bg-zinc-600 text-white',
  },
  gold: {
    card: 'border-yellow-500 bg-yellow-50 dark:bg-yellow-900/25',
    badge: 'bg-yellow-400 text-yellow-950',
  },
  platinum: {
    card: 'border-teal-500 bg-teal-50 dark:bg-teal-950/50',
    badge: 'bg-teal-700 text-white',
  },
  diamond: {
    card: 'border-sky-500 bg-sky-50 dark:bg-sky-950/50',
    badge: 'bg-sky-700 text-white',
  },
};

export function TierBadge({ tier }: { tier: Tier }) {
  return (
    <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${TIER_STYLE[tier].badge}`}>
      {TIER_LABEL[tier]}
    </span>
  );
}

/** Note globale d'une carte joueur sur 100. */
const ratingOf = (card: Extract<Card, { kind: 'player' }>) =>
  Math.round(overallRating(card.player) * 5);

const bonusText = (card: Exclude<Card, { kind: 'player' }>) =>
  `+${Math.round(card.bonus * 5 * 10) / 10} en ${FOCUS_LABEL[card.focus].toLowerCase()}`.replace(
    '.',
    ',',
  );

/** Résumé d'une carte sur une ligne, pour les emplacements d'un deck. */
export function cardSummary(card: Card): string {
  if (card.kind !== 'player') return bonusText(card);
  const { role, secondaryRoles = [] } = card.player;
  return `${[role, ...secondaryRoles].map((r) => ROLE_SHORT[r]).join(' / ')} · ${ratingOf(card)}`;
}

export function CardTile({ card }: { card: Card }) {
  const notes = card.kind === 'player' ? cardNotes(card) : undefined;
  return (
    <article
      className={`flex h-full flex-col gap-3 rounded-xl border-2 p-3 text-left ${TIER_STYLE[card.tier].card}`}
    >
      <div className="flex items-start justify-between gap-2">
        <TierBadge tier={card.tier} />
        {card.kind === 'player' && (
          <span className="text-2xl leading-none font-bold tabular-nums">{ratingOf(card)}</span>
        )}
      </div>
      <div>
        <h3 className="leading-tight font-semibold">{card.name}</h3>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {card.kind === 'player'
            ? `${ROLE_LABEL[card.player.role]} · ${card.player.attributes.height} cm`
            : card.kind === 'coach'
              ? 'Entraîneur'
              : 'Terrain'}
        </p>
        {card.kind === 'player' && card.player.secondaryRoles && (
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Dépanne : {card.player.secondaryRoles.map((r) => ROLE_LABEL[r]).join(', ')}
          </p>
        )}
      </div>
      {notes ? (
        <dl className="mt-auto grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs">
          {FOCUSES.map((focus) => (
            <div key={focus} className="flex justify-between gap-1">
              <dt className="text-zinc-600 dark:text-zinc-400">{FOCUS_LABEL[focus]}</dt>
              <dd className="font-medium tabular-nums">{notes[focus]}</dd>
            </div>
          ))}
        </dl>
      ) : (
        card.kind !== 'player' && (
          <p className="mt-auto text-sm">
            {bonusText(card)}
            {card.kind === 'venue' ? ', à domicile' : ' pour toute l’équipe'}
          </p>
        )
      )}
    </article>
  );
}
