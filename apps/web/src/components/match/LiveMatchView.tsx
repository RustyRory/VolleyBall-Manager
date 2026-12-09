'use client';

import { useEffect, useMemo, useReducer, useState } from 'react';
import { playerStats } from '@vbm/engine';
import { buildRallyTimeline, courtSnapshot, formation } from '@vbm/match-view';
import type { MatchSetup, MatchState, Player, TeamSide } from '@vbm/engine';
import { commentary, namesFor } from '@/lib/match/commentary';
import type { CommentaryLine } from '@/lib/match/commentary';
import { PLAYER_SIDE, liveReducer, startLive } from '@/lib/match/live';
import type { LiveMatch } from '@/lib/match/live';
import type { LiveAction } from '@/lib/match/live';
import { CourtView2D } from './CourtView2D';
import { ROLE_SHORT } from './labels';

/** Multiplicateurs de la vitesse d'animation. */
const SPEEDS = [
  { label: 'Lent', factor: 0.6 },
  { label: 'Normal', factor: 1 },
  { label: 'Rapide', factor: 2.5 },
] as const;

/** Pause après la fin d'un échange, avant le service suivant (à vitesse normale). */
const BETWEEN_RALLIES_MS = 900;

export function LiveMatchView({
  setup,
  onLeave,
  playerSide = PLAYER_SIDE,
  leaveLabel = 'Nouveau match',
  onFinished,
}: {
  setup: MatchSetup;
  onLeave: () => void;
  /** Équipe dirigée par le joueur (à domicile par défaut). */
  playerSide?: TeamSide;
  leaveLabel?: string;
  /** Match terminé : le bouton principal transmet l'état final (carrière). */
  onFinished?: (match: MatchState) => void;
}) {
  const [live, dispatch] = useReducer(liveReducer, setup, (s): LiveMatch =>
    startLive(s, playerSide),
  );
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const factor = SPEEDS[speed]?.factor ?? 1;
  const { lastRally } = live;
  const timeline = useMemo(
    () => (lastRally ? buildRallyTimeline(lastRally) : undefined),
    [lastRally],
  );

  // Le score et le commentaire attendent la fin de l'animation pour ne pas gâcher l'échange.
  const [revealed, setRevealed] = useState<typeof lastRally>(undefined);
  useEffect(() => {
    if (!lastRally || !timeline) return;
    const timer = window.setTimeout(
      () => setRevealed(lastRally),
      timeline.ball.at(-1)!.start / factor + 400,
    );
    return () => window.clearTimeout(timer);
  }, [lastRally, timeline, factor]);
  const match = lastRally && revealed !== lastRally ? lastRally.before : live.match;
  const over = live.match.winner !== undefined && match === live.match;
  const names = useMemo(() => namesFor(setup.home, setup.away), [setup]);
  const lines = useMemo(() => commentary(match.events, names), [match.events, names]);
  const rest = useMemo(
    () => (live.match.winner ? {} : formation(courtSnapshot(live.match))),
    [live.match],
  );

  // Le point suivant part quand l'animation du précédent est finie.
  useEffect(() => {
    if (!playing || live.match.winner) return;
    const delay = ((timeline?.duration ?? 0) + BETWEEN_RALLIES_MS) / factor;
    const timer = window.setTimeout(() => dispatch({ type: 'point' }), delay);
    return () => window.clearTimeout(timer);
  }, [playing, live.match.winner, timeline, factor]);

  return (
    <div className="flex flex-col gap-6">
      <Scoreboard match={match} playerSide={playerSide} />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={over}
          onClick={() => setPlaying((p) => !p)}
          className="rounded bg-orange-600 px-4 py-2 font-medium text-white hover:bg-orange-700 disabled:opacity-40"
        >
          {playing && !over ? 'Pause' : 'Jouer'}
        </button>
        <button
          type="button"
          disabled={over || playing}
          onClick={() => dispatch({ type: 'point' })}
          className="rounded border border-zinc-300 px-3 py-2 disabled:opacity-40 dark:border-zinc-700"
        >
          Point suivant
        </button>
        <div className="flex overflow-hidden rounded border border-zinc-300 dark:border-zinc-700">
          {SPEEDS.map((s, i) => (
            <button
              key={s.label}
              type="button"
              onClick={() => setSpeed(i)}
              className={`px-3 py-2 text-sm ${i === speed ? 'bg-zinc-200 font-medium dark:bg-zinc-800' : ''}`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          disabled={over}
          onClick={() => dispatch({ type: 'finish' })}
          className="rounded border border-zinc-300 px-3 py-2 disabled:opacity-40 dark:border-zinc-700"
        >
          Aller au résultat
        </button>
        <button
          type="button"
          onClick={onLeave}
          className="ml-auto rounded px-3 py-2 text-sm text-zinc-600 underline dark:text-zinc-400"
        >
          {leaveLabel}
        </button>
      </div>

      {over && onFinished && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-300 bg-emerald-50 p-4 dark:border-emerald-900 dark:bg-emerald-950">
          <span className="font-medium">
            {live.match.winner === playerSide ? 'Victoire' : 'Défaite'}{' '}
            {live.match.setsWon[playerSide]}-
            {live.match.setsWon[playerSide === 'home' ? 'away' : 'home']}
          </span>
          <button
            type="button"
            onClick={() => onFinished(live.match)}
            className="rounded bg-orange-600 px-4 py-2 font-medium text-white hover:bg-orange-700"
          >
            Enregistrer le résultat et continuer
          </button>
        </div>
      )}

      {live.error && (
        <p
          role="alert"
          className="flex items-center justify-between rounded border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200"
        >
          {live.error}
          <button type="button" onClick={() => dispatch({ type: 'dismissError' })}>
            Fermer
          </button>
        </p>
      )}

      <CourtView2D
        home={setup.home}
        away={setup.away}
        timeline={timeline}
        speed={factor}
        rest={rest}
      />

      <div className="grid gap-6 md:grid-cols-2">
        <CoachPanel match={match} dispatch={dispatch} playerSide={playerSide} />
        <Commentary lines={lines} playerSide={playerSide} />
      </div>

      <StatsTables match={match} />
    </div>
  );
}

function Scoreboard({ match, playerSide }: { match: MatchState; playerSide: TeamSide }) {
  const row = (side: TeamSide) => (
    <div className="flex items-center gap-3">
      <span
        aria-label={match.serving === side && !match.winner ? 'au service' : undefined}
        className={`h-2 w-2 rounded-full ${match.serving === side && !match.winner ? 'bg-orange-500' : 'bg-transparent'}`}
      />
      <span className={`flex-1 truncate ${match.winner === side ? 'font-semibold' : ''}`}>
        {match[side].name}
        {side === playerSide && <span className="ml-2 text-xs text-zinc-500">(toi)</span>}
      </span>
      {match.setScores.map((s, i) => (
        <span key={i} className="w-7 text-center text-sm text-zinc-500 tabular-nums">
          {s[side]}
        </span>
      ))}
      <span className="w-8 text-center text-lg font-semibold tabular-nums">
        {match.setsWon[side]}
      </span>
      {!match.winner && (
        <span className="w-10 text-center text-2xl font-bold tabular-nums">
          {match.score[side]}
        </span>
      )}
    </div>
  );
  return (
    <section className="flex flex-col gap-2 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
      <p className="text-sm text-zinc-500">{match.winner ? 'Match terminé' : `Set ${match.set}`}</p>
      {row('home')}
      {row('away')}
    </section>
  );
}

function CoachPanel({
  match,
  dispatch,
  playerSide,
}: {
  match: MatchState;
  dispatch: (action: LiveAction) => void;
  playerSide: TeamSide;
}) {
  const team = match[playerSide];
  const state = match.teams[playerSide];
  const onCourtIds = state.slots;
  const bench = team.players.filter(
    (p) => !onCourtIds.includes(p.id) && p.id !== team.tactic.libero,
  );
  const [out, setOut] = useState('');
  const [into, setInto] = useState('');
  const byId = (id: string): Player | undefined => team.players.find((p) => p.id === id);
  const over = match.winner !== undefined;
  const subsUsed = state.substitutions.reduce((n, s) => n + (s.returned ? 2 : 1), 0);

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
      <h2 className="font-medium">Banc de touche</h2>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm">
          Temps morts : {state.timeoutsUsed}/{match.rules.timeoutsPerSet}
        </span>
        <button
          type="button"
          disabled={over || state.timeoutsUsed >= match.rules.timeoutsPerSet}
          onClick={() => dispatch({ type: 'timeout' })}
          className="rounded border border-zinc-300 px-3 py-1 text-sm disabled:opacity-40 dark:border-zinc-700"
        >
          Demander un temps mort
        </button>
      </div>
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!out || !into) return;
          dispatch({ type: 'substitution', out, in: into });
          setOut('');
          setInto('');
        }}
      >
        <span className="text-sm">
          Remplacements : {subsUsed}/{match.rules.substitutionsPerSet}
        </span>
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Joueur qui sort"
            value={out}
            onChange={(e) => setOut(e.target.value)}
            className="min-w-0 flex-1 rounded border border-zinc-300 bg-transparent px-2 py-1 text-sm dark:border-zinc-700"
          >
            <option value="">Sort…</option>
            {onCourtIds.map((id) => {
              const p = byId(id);
              return (
                <option key={id} value={id}>
                  {p ? `${p.name} (${ROLE_SHORT[state.roles[id] ?? p.role]})` : id}
                </option>
              );
            })}
          </select>
          <select
            aria-label="Joueur qui entre"
            value={into}
            onChange={(e) => setInto(e.target.value)}
            className="min-w-0 flex-1 rounded border border-zinc-300 bg-transparent px-2 py-1 text-sm dark:border-zinc-700"
          >
            <option value="">Entre…</option>
            {bench.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({ROLE_SHORT[p.role]})
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={over || !out || !into}
            className="rounded border border-zinc-300 px-3 py-1 text-sm disabled:opacity-40 dark:border-zinc-700"
          >
            Valider
          </button>
        </div>
      </form>
    </section>
  );
}

function Commentary({
  lines,
  playerSide,
}: {
  lines: readonly CommentaryLine[];
  playerSide: TeamSide;
}) {
  const recent = lines.slice(-40).reverse();
  return (
    <section className="flex flex-col gap-2 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
      <h2 className="font-medium">Commentaire</h2>
      <ol aria-live="polite" className="flex max-h-80 flex-col gap-1 overflow-y-auto text-sm">
        {recent.map((line) => (
          <li
            key={line.key}
            className={`flex gap-2 ${line.highlight ? 'font-semibold' : ''} ${
              line.team === playerSide ? '' : 'text-zinc-600 dark:text-zinc-400'
            }`}
          >
            {line.score && (
              <span className="w-12 shrink-0 tabular-nums">
                {line.score.home}-{line.score.away}
              </span>
            )}
            <span>{line.text}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function StatsTables({ match }: { match: MatchState }) {
  const stats = useMemo(() => playerStats(match.events), [match.events]);
  const table = (side: TeamSide) => {
    const rows = match[side].players.filter((p) => stats[p.id]);
    return (
      <div key={side} className="overflow-x-auto">
        <h3 className="mb-2 text-sm font-medium">{match[side].name}</h3>
        <table className="w-full text-sm tabular-nums">
          <thead className="text-left text-xs text-zinc-500">
            <tr>
              <th className="py-1 pr-2 font-normal">Joueur</th>
              <th className="px-1 font-normal" title="Points marqués">
                Pts
              </th>
              <th className="px-1 font-normal" title="Attaques gagnantes / tentées">
                Att.
              </th>
              <th className="px-1 font-normal">Aces</th>
              <th className="px-1 font-normal" title="Contres gagnants">
                Ctr
              </th>
              <th className="px-1 font-normal" title="Réceptions positives">
                Réc+
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const s = stats[p.id]!;
              const rec = s.receptions
                ? `${Math.round((100 * s.receptionsPositive) / s.receptions)} %`
                : '–';
              return (
                <tr key={p.id} className="border-t border-zinc-100 dark:border-zinc-900">
                  <td className="py-1 pr-2">
                    {p.name} <span className="text-xs text-zinc-500">{ROLE_SHORT[p.role]}</span>
                  </td>
                  <td className="px-1">{s.points}</td>
                  <td className="px-1">
                    {s.kills}/{s.attacks}
                  </td>
                  <td className="px-1">{s.aces}</td>
                  <td className="px-1">{s.blocks}</td>
                  <td className="px-1">{rec}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };
  return (
    <section className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
      <h2 className="font-medium">Statistiques</h2>
      <div className="grid gap-6 md:grid-cols-2">
        {table('home')}
        {table('away')}
      </div>
    </section>
  );
}
