'use client';

import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { overallRating } from '@vbm/engine';
import type { Attributes, Player, PlayerMatchStats, Role } from '@vbm/engine';
import type { PlayerSeasonLine, PlayerSeasonStats } from '@vbm/game';
import { Gauge } from '@/components/career/TeamPanels';
import { ROLE_LABEL } from '@/components/match/labels';

/** Ce que la fiche peut montrer en plus du joueur lui-même, selon où elle est ouverte. */
export interface PlayerCardContext {
  /** Poste tenu dans la composition, s'il diffère du poste principal. */
  role?: Role;
  /** Statistiques de la saison en cours (carrière). */
  season?: PlayerSeasonStats;
  /** Saisons précédentes au club (carrière). */
  history?: readonly PlayerSeasonLine[];
  /** Note au début de la saison, pour la progression (carrière). */
  startRating?: number;
  /** Statistiques du match en cours. */
  match?: PlayerMatchStats;
}

const GROUPS: { title: string; keys: (keyof Attributes)[] }[] = [
  {
    title: 'Technique',
    keys: [
      'servePower',
      'serveAccuracy',
      'reception',
      'setting',
      'attack',
      'block',
      'dig',
      'forearmPass',
    ],
  },
  { title: 'Physique', keys: ['jump', 'speed', 'stamina', 'strength'] },
  {
    title: 'Mental',
    keys: ['gameReading', 'composure', 'decisions', 'leadership', 'consistency', 'aggression'],
  },
];

export const ATTRIBUTE_NAME: Record<keyof Attributes, string> = {
  servePower: 'Service',
  serveAccuracy: 'Précision serv.',
  reception: 'Réception',
  setting: 'Passe',
  attack: 'Attaque',
  block: 'Contre',
  dig: 'Défense',
  forearmPass: 'Manchette',
  height: 'Taille',
  jump: 'Détente',
  speed: 'Vitesse',
  stamina: 'Endurance',
  strength: 'Force',
  gameReading: 'Lecture du jeu',
  composure: 'Sang-froid',
  decisions: 'Décisions',
  leadership: 'Leadership',
  consistency: 'Régularité',
  aggression: 'Agressivité',
};

const pct = (n: number, d: number) => (d > 0 ? `${Math.round((100 * n) / d)} %` : '–');

/** Fiche d'un joueur, en fenêtre par-dessus la page. */
export function PlayerCard({
  player,
  context = {},
  onClose,
}: {
  player: Player;
  context?: PlayerCardContext;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  const role = context.role ?? player.role;
  const rating = overallRating(player, role);
  const c = player.condition ?? { form: 10, fatigue: 0, morale: 10 };
  const { season, history = [], startRating, match } = context;
  const delta = startRating !== undefined ? rating - startRating : undefined;

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        // Un clic sur le fond (hors de la fiche) la ferme.
        if (e.target === ref.current) ref.current?.close();
      }}
      aria-label={`Fiche de ${player.name}`}
      className="m-auto w-[min(44rem,calc(100vw-2rem))] rounded-lg bg-white p-0 text-zinc-900 shadow-xl backdrop:bg-black/50 dark:bg-zinc-950 dark:text-zinc-100"
    >
      <div className="flex max-h-[85vh] flex-col gap-5 overflow-y-auto p-5">
        <header className="flex items-start gap-3">
          <div className="flex-1">
            <h2 className="text-xl font-semibold">{player.name}</h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {ROLE_LABEL[role]}
              {player.secondaryRoles?.length
                ? `, dépanne en ${player.secondaryRoles.map((r) => ROLE_LABEL[r].toLowerCase()).join(', ')}`
                : ''}
              {player.age !== undefined && ` · ${player.age} ans`} · {player.attributes.height} cm
            </p>
            {player.injury && (
              <p className="mt-1 text-sm text-red-700 dark:text-red-400">
                Blessé : {player.injury.label.toLowerCase()}, encore {player.injury.weeks} semaine
                {player.injury.weeks > 1 ? 's' : ''}.
              </p>
            )}
          </div>
          <div className="text-right">
            <div className="text-3xl font-semibold tabular-nums">{rating.toFixed(1)}</div>
            <div className="text-xs text-zinc-500">note au poste</div>
          </div>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            className="text-sm underline"
            aria-label="Fermer la fiche"
          >
            Fermer
          </button>
        </header>

        <div className="grid gap-4 sm:grid-cols-2">
          <Block title="État">
            <Row label="Forme">
              <Gauge value={c.form} max={20} />
            </Row>
            <Row label="Fatigue">
              <Gauge value={c.fatigue} max={100} invert />
            </Row>
            <Row label="Moral">
              <Gauge value={c.morale} max={20} />
            </Row>
          </Block>
          <Block title="Progression">
            {player.potential !== undefined && (
              <Row label="Potentiel">
                {player.potential.toFixed(1)}
                {player.potential - rating >= 0.5 && (
                  <span className="ml-1 text-xs text-emerald-600">
                    +{(player.potential - rating).toFixed(1)} à gagner
                  </span>
                )}
              </Row>
            )}
            {startRating !== undefined && delta !== undefined && (
              <Row label="Depuis le début de saison">
                {startRating.toFixed(1)} → {rating.toFixed(1)}{' '}
                <span
                  className={`text-xs ${delta > 0.05 ? 'text-emerald-600' : delta < -0.05 ? 'text-red-600' : 'text-zinc-500'}`}
                >
                  ({delta >= 0 ? '+' : ''}
                  {delta.toFixed(1)})
                </span>
              </Row>
            )}
            {player.potential === undefined && startRating === undefined && (
              <p className="text-sm text-zinc-500">Pas de suivi hors carrière.</p>
            )}
          </Block>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          {GROUPS.map((g) => (
            <Block key={g.title} title={g.title}>
              {g.keys.map((k) => (
                <Row key={k} label={ATTRIBUTE_NAME[k]}>
                  <span className="mr-2 w-8 text-right tabular-nums">
                    {Number.isInteger(player.attributes[k])
                      ? player.attributes[k]
                      : player.attributes[k].toFixed(1)}
                  </span>
                  <Gauge value={player.attributes[k]} max={20} />
                </Row>
              ))}
            </Block>
          ))}
        </div>

        {match && (
          <Block title="Ce match">
            <StatGrid stats={match} />
          </Block>
        )}

        {season && (
          <Block
            title={`Saison en cours · ${season.matches} match${season.matches > 1 ? 's' : ''}`}
          >
            <StatGrid stats={season} perMatch={season.matches} />
          </Block>
        )}

        {history.length > 0 && (
          <Block title="Saisons au club">
            <table className="w-full text-sm tabular-nums">
              <thead className="text-left text-xs text-zinc-500">
                <tr>
                  <th className="py-1 pr-2 font-normal">Saison</th>
                  <th className="px-1 font-normal">Division</th>
                  <th className="px-1 font-normal">Note</th>
                  <th className="px-1 font-normal">Matchs</th>
                  <th className="px-1 font-normal">Points</th>
                  <th className="px-1 font-normal">Aces</th>
                  <th className="px-1 font-normal">Contres</th>
                </tr>
              </thead>
              <tbody>
                {[...history].reverse().map((h) => (
                  <tr key={h.year} className="border-t border-zinc-100 dark:border-zinc-900">
                    <td className="py-1 pr-2">
                      {h.year}-{h.year + 1}
                    </td>
                    <td className="px-1">{h.leagueName}</td>
                    <td className="px-1">{h.rating.toFixed(1)}</td>
                    <td className="px-1">{h.matches}</td>
                    <td className="px-1">{h.points}</td>
                    <td className="px-1">{h.aces}</td>
                    <td className="px-1">{h.blocks}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Block>
        )}
      </div>
    </dialog>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="text-sm font-medium">{title}</h3>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span className="text-zinc-600 dark:text-zinc-400">{label}</span>
      <span className="flex items-center">{children}</span>
    </div>
  );
}

function StatGrid({ stats, perMatch }: { stats: PlayerMatchStats; perMatch?: number }) {
  const items: [string, string][] = [
    [
      'Points',
      perMatch
        ? `${stats.points} (${(stats.points / perMatch).toFixed(1)} par match)`
        : `${stats.points}`,
    ],
    [
      'Attaques gagnantes',
      `${stats.kills} / ${stats.attacks} (${pct(stats.kills, stats.attacks)})`,
    ],
    ['Fautes d’attaque', `${stats.attackErrors + stats.attacksBlocked}`],
    ['Aces', `${stats.aces} (${stats.serveErrors} fautes)`],
    ['Contres gagnants', `${stats.blocks}`],
    [
      'Réceptions positives',
      `${stats.receptionsPositive} / ${stats.receptions} (${pct(stats.receptionsPositive, stats.receptions)})`,
    ],
    ['Défenses', `${stats.digs}`],
  ];
  return (
    <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
      {items.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-2">
          <dt className="text-zinc-600 dark:text-zinc-400">{label}</dt>
          <dd className="tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
