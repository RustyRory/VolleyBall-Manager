'use client';

import { useEffect, useMemo, useReducer, useState } from 'react';
import type { ReactNode } from 'react';
import { eligibleSubstitutes, overallRating, playerStats } from '@vbm/engine';
import { buildRallyTimeline, courtSnapshot, endsSwitched, formation } from '@vbm/match-view';
import type {
  AttackDistribution,
  MatchInstructions,
  MatchSetup,
  MatchState,
  Player,
  TeamSide,
} from '@vbm/engine';
import { commentary, namesFor } from '@/lib/match/commentary';
import type { CommentaryLine } from '@/lib/match/commentary';
import { PLAYER_SIDE, doubleSwitch, liveReducer, startLive } from '@/lib/match/live';
import type { LiveMatch } from '@/lib/match/live';
import type { LiveAction } from '@/lib/match/live';
import { DISPLAY_LABEL, SPEED_LABEL, useSettings } from '@/lib/settings/settings';
import type { DisplayMode, FollowMode, SpeedId } from '@/lib/settings/settings';
import { CourtView2D } from './CourtView2D';
import { ROLE_SHORT } from './labels';
import { PlayerCard } from '@/components/player/PlayerCard';

/** Multiplicateurs de la vitesse d'animation. */
const SPEEDS: Record<SpeedId, number> = { slow: 0.6, normal: 1, fast: 2.5 };

/** Pause après la fin d'un échange, avant le service suivant (à vitesse normale). */
const BETWEEN_RALLIES_MS = 900;

export function LiveMatchView({
  setup,
  onLeave,
  playerSide = PLAYER_SIDE,
  leaveLabel = 'Nouveau match',
  onFinished,
  banner,
}: {
  setup: MatchSetup;
  onLeave: () => void;
  /** Équipe dirigée par le joueur (à domicile par défaut). */
  playerSide?: TeamSide;
  leaveLabel?: string;
  /** Match terminé : le bouton principal transmet l'état final (carrière). */
  onFinished?: (match: MatchState) => void;
  /** Message affiché en tête (réaction au discours d'avant-match). */
  banner?: ReactNode;
}) {
  const settings = useSettings();
  const [live, dispatch] = useReducer(liveReducer, setup, (s): LiveMatch =>
    startLive(s, playerSide),
  );
  const [playing, setPlaying] = useState(false);
  // Réglages du match en cours : ceux des paramètres, modifiables sans les changer.
  const [follow, setFollow] = useState<FollowMode | undefined>(undefined);
  const [display, setDisplay] = useState<DisplayMode | undefined>(undefined);
  const [speed, setSpeed] = useState<SpeedId | undefined>(undefined);
  const mode = follow ?? settings.follow;
  const detail = display ?? settings.display;
  const pace = speed ?? settings.speed;
  const factor = SPEEDS[pace];
  const { lastRally } = live;
  const timeline = useMemo(
    () => (lastRally && mode === 'point' ? buildRallyTimeline(lastRally) : undefined),
    [lastRally, mode],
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
  const match = lastRally && timeline && revealed !== lastRally ? lastRally.before : live.match;
  const over = live.match.winner !== undefined && match === live.match;
  const names = useMemo(() => namesFor(setup.home, setup.away), [setup]);
  const lines = useMemo(() => commentary(match.events, names), [match.events, names]);
  const rest = useMemo(
    () => (live.match.winner ? {} : formation(courtSnapshot(live.match))),
    [live.match],
  );

  // Le point suivant part quand l'animation du précédent est finie.
  useEffect(() => {
    if (!playing || mode !== 'point' || live.match.winner) return;
    const delay = ((timeline?.duration ?? 0) + BETWEEN_RALLIES_MS) / factor;
    const timer = window.setTimeout(() => dispatch({ type: 'point' }), delay);
    return () => window.clearTimeout(timer);
  }, [playing, mode, live.match.winner, timeline, factor]);

  // « Résultat directement » : le match se joue d'une traite.
  useEffect(() => {
    if (mode === 'result' && !live.match.winner) dispatch({ type: 'finish' });
  }, [mode, live.match.winner]);

  const secondary =
    'rounded border border-zinc-300 px-3 py-2 disabled:opacity-40 dark:border-zinc-700';
  const primary =
    'rounded bg-orange-600 px-4 py-2 font-medium text-white hover:bg-orange-700 disabled:opacity-40';

  return (
    <div className="flex flex-col gap-6">
      {banner}
      <Scoreboard match={match} playerSide={playerSide} />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <Segmented
          label="Suivi"
          value={mode}
          options={['point', 'set', 'result'] as const}
          labels={{ point: 'Point par point', set: 'Set par set', result: 'Résultat' }}
          onChange={(m) => {
            setFollow(m);
            setPlaying(false);
          }}
        />
        <Segmented
          label="Affichage"
          value={detail}
          options={['simple', 'full'] as const}
          labels={DISPLAY_LABEL}
          onChange={setDisplay}
        />
        {mode === 'point' && (
          <Segmented
            label="Vitesse"
            value={pace}
            options={['slow', 'normal', 'fast'] as const}
            labels={SPEED_LABEL}
            onChange={setSpeed}
          />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {mode === 'point' && (
          <>
            <button
              type="button"
              disabled={over}
              onClick={() => setPlaying((p) => !p)}
              className={primary}
            >
              {playing && !over ? 'Pause' : 'Jouer'}
            </button>
            <button
              type="button"
              disabled={over || playing}
              onClick={() => dispatch({ type: 'point' })}
              className={secondary}
            >
              Point suivant
            </button>
          </>
        )}
        {mode === 'set' && (
          <button
            type="button"
            disabled={over}
            onClick={() => dispatch({ type: 'set' })}
            className={primary}
          >
            {live.match.winner ? 'Match terminé' : `Jouer le set ${live.match.set}`}
          </button>
        )}
        {mode !== 'result' && (
          <button
            type="button"
            disabled={over}
            onClick={() => dispatch({ type: 'finish' })}
            className={secondary}
          >
            Aller au résultat
          </button>
        )}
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

      {mode === 'point' && (
        <CourtView2D
          home={setup.home}
          away={setup.away}
          timeline={timeline}
          speed={factor}
          rest={rest}
          flipped={endsSwitched(match)}
        />
      )}

      {!live.match.winner && (
        <div className="grid gap-6 md:grid-cols-2">
          <CoachPanel match={live.match} dispatch={dispatch} playerSide={playerSide} />
          <InstructionsPanel match={live.match} dispatch={dispatch} playerSide={playerSide} />
        </div>
      )}

      <Commentary lines={lines} playerSide={playerSide} limit={detail === 'full' ? 60 : 6} />

      {(detail === 'full' || over) && <StatsTables match={match} />}
      {detail === 'full' && !live.match.winner && (
        <ConditionTable match={live.match} playerSide={playerSide} />
      )}
    </div>
  );
}

/** Groupe de boutons à choix unique, compact. */
function Segmented<T extends string>({
  label,
  value,
  options,
  labels,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  labels: Record<T, string>;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-2">
      <span className="text-zinc-500">{label}</span>
      <div className="flex overflow-hidden rounded border border-zinc-300 dark:border-zinc-700">
        {options.map((o) => (
          <button
            key={o}
            type="button"
            aria-pressed={value === o}
            onClick={() => onChange(o)}
            className={`px-3 py-1.5 ${value === o ? 'bg-zinc-200 font-medium dark:bg-zinc-800' : ''}`}
          >
            {labels[o]}
          </button>
        ))}
      </div>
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
  const [out, setOut] = useState<string | null>(null);
  const byId = (id: string): Player | undefined => team.players.find((p) => p.id === id);
  const roleOf = (id: string) => state.roles[id] ?? byId(id)?.role ?? 'outside';
  const subsUsed = state.substitutions.reduce((n, s) => n + (s.returned ? 2 : 1), 0);
  const timeoutsLeft = match.rules.timeoutsPerSet - state.timeoutsUsed;
  const outRole = out ? roleOf(out) : undefined;
  const subsLeft = match.rules.substitutionsPerSet - subsUsed;
  // Règles FIVB : un remplaçant ne peut ressortir que pour son titulaire, qui ne revient qu'une fois.
  const eligible = (id: string) => (subsLeft > 0 ? eligibleSubstitutes(team, state, id) : []);
  const double = doubleSwitch(match, playerSide);
  const bench = (out ? eligible(out) : [])
    .map((id) => byId(id))
    .filter((p): p is Player => p !== undefined)
    .sort(
      (a, b) =>
        Number(b.role === outRole) - Number(a.role === outRole) ||
        overallRating(b, outRole) - overallRating(a, outRole),
    );
  const small =
    'rounded border border-zinc-300 px-3 py-1 text-sm disabled:opacity-40 dark:border-zinc-700';

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
      <h2 className="font-medium">Banc de touche</h2>

      <div className="flex flex-col gap-2">
        <span className="text-sm">
          Temps mort{' '}
          <span className="text-zinc-500">
            ({timeoutsLeft} restant{timeoutsLeft > 1 ? 's' : ''} dans le set)
          </span>
        </span>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={timeoutsLeft <= 0}
            onClick={() => dispatch({ type: 'timeout', talk: 'calm' })}
            className={small}
            title="Le moral remonte et les joueurs soufflent."
          >
            Temps mort · rassurer
          </button>
          <button
            type="button"
            disabled={timeoutsLeft <= 0}
            onClick={() => dispatch({ type: 'timeout', talk: 'fire' })}
            className={small}
            title="La forme remonte, au prix d'un peu de moral."
          >
            Temps mort · secouer
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-sm">
          Remplacement{' '}
          <span className="text-zinc-500">
            ({subsUsed}/{match.rules.substitutionsPerSet} dans le set)
          </span>
        </span>
        {double && !out && (
          <button
            type="button"
            onClick={() => dispatch({ type: 'substitutions', changes: double.changes })}
            className={small + ' self-start'}
            title={
              double.kind === 'switch'
                ? 'Le passeur est devant, le pointu derrière : un pointu entre devant (trois attaquants au filet) et un passeur entre derrière pour faire la passe.'
                : 'Le passeur et le pointu titulaires reviennent à leur place.'
            }
          >
            {double.kind === 'switch'
              ? `Double changement : ${double.changes.map((c) => byId(c.in)?.name).join(' et ')}`
              : 'Rétablir le passeur et le pointu'}
          </button>
        )}
        <p className="text-xs text-zinc-500">
          {out
            ? state.substitutions.some((r) => r.sub === out && !r.returned)
              ? `${byId(out)?.name} ne peut sortir que pour le titulaire qu'il a remplacé.`
              : `Qui remplace ${byId(out)?.name} ? Les joueurs du même poste sont en tête.`
            : 'Choisis le joueur qui sort.'}
        </p>
        {!out ? (
          <ul className="flex flex-col gap-1 text-sm">
            {state.slots.map((id) => {
              const p = byId(id);
              const canGo = eligible(id).length > 0;
              return (
                <li key={id} className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!canGo}
                    title={canGo ? undefined : 'Aucun remplacement possible pour ce joueur.'}
                    onClick={() => setOut(id)}
                    className="flex w-full items-center gap-2 rounded px-2 py-1 text-left hover:bg-zinc-100 disabled:opacity-40 dark:hover:bg-zinc-900"
                  >
                    <span className="w-6 text-xs text-zinc-500">{ROLE_SHORT[roleOf(id)]}</span>
                    <span className="flex-1">{p?.name ?? id}</span>
                    <Fatigue player={p} />
                  </button>
                  {p && (
                    <span className="shrink-0 text-xs">
                      <PlayerName match={match} player={p} side={playerSide} label="Fiche" />
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <>
            <ul className="flex max-h-56 flex-col gap-1 overflow-y-auto text-sm">
              {bench.map((p) => (
                <li key={p.id} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      dispatch({ type: 'substitution', out, in: p.id });
                      setOut(null);
                    }}
                    className="flex w-full items-center gap-2 rounded px-2 py-1 text-left hover:bg-zinc-100 dark:hover:bg-zinc-900"
                  >
                    <span className="w-6 text-xs text-zinc-500">{ROLE_SHORT[p.role]}</span>
                    <span className="flex-1">
                      {p.name}{' '}
                      <span className="text-xs text-zinc-500">
                        {overallRating(p, outRole).toFixed(1)}
                      </span>
                    </span>
                    <Fatigue player={p} />
                  </button>
                  <span className="shrink-0 text-xs">
                    <PlayerName match={match} player={p} side={playerSide} label="Fiche" />
                  </span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => setOut(null)}
              className="self-start text-xs underline"
            >
              Annuler
            </button>
          </>
        )}
      </div>
    </section>
  );
}

function Fatigue({ player }: { player: Player | undefined }) {
  const f = player?.condition?.fatigue ?? 0;
  const color = f < 35 ? 'bg-emerald-500' : f < 60 ? 'bg-amber-500' : 'bg-red-500';
  return (
    <span
      title={`Fatigue ${Math.round(f)} %`}
      className="inline-block h-1.5 w-10 overflow-hidden rounded bg-zinc-200 dark:bg-zinc-800"
    >
      <span className={`block h-full ${color}`} style={{ width: `${Math.max(4, f)}%` }} />
    </span>
  );
}

const ATTACK_PRESETS: { label: string; value: AttackDistribution }[] = [
  { label: 'Équilibrée', value: { outside: 4, middle: 2, opposite: 3, back: 1 } },
  { label: 'Par les ailes', value: { outside: 6, middle: 1, opposite: 2, back: 1 } },
  { label: 'Par le centre', value: { outside: 2, middle: 5, opposite: 2, back: 1 } },
  { label: 'Par le pointu', value: { outside: 2, middle: 1, opposite: 6, back: 1 } },
  { label: 'Avec l’arrière', value: { outside: 3, middle: 2, opposite: 2, back: 3 } },
];
const sameDist = (a: AttackDistribution, b: AttackDistribution) =>
  a.outside === b.outside &&
  a.middle === b.middle &&
  a.opposite === b.opposite &&
  a.back === b.back;

/** Consignes modifiables entre deux points : service, cible, attaque, tempo, réception. */
function InstructionsPanel({
  match,
  dispatch,
  playerSide,
}: {
  match: MatchState;
  dispatch: (action: LiveAction) => void;
  playerSide: TeamSide;
}) {
  const tactic = match[playerSide].tactic;
  const opponentSide: TeamSide = playerSide === 'home' ? 'away' : 'home';
  const opponents = match.teams[opponentSide].slots
    .map((id) => match[opponentSide].players.find((p) => p.id === id))
    .filter((p): p is Player => !!p && p.role !== 'setter');
  const set = (instructions: MatchInstructions) => dispatch({ type: 'instructions', instructions });
  const target = tactic.serveTarget;
  const targetValue = target.kind === 'player' ? target.id : target.kind;
  const preset = ATTACK_PRESETS.find((p) => sameDist(p.value, tactic.attackDistribution));

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-4 text-sm dark:border-zinc-800">
      <h2 className="font-medium">Consignes</h2>
      <Segmented
        label="Service"
        value={tactic.serveType}
        options={['auto', 'jump', 'float', 'safe'] as const}
        labels={{ auto: 'Libre', jump: 'Smashé', float: 'Flottant', safe: 'Assuré' }}
        onChange={(serveType) => set({ serveType })}
      />
      <label className="flex items-center gap-2">
        <span className="text-zinc-500">Servir sur</span>
        <select
          value={targetValue}
          onChange={(e) => {
            const v = e.target.value;
            set({
              serveTarget:
                v === 'spread' || v === 'weakest' ? { kind: v } : { kind: 'player', id: v },
            });
          }}
          className="min-w-0 flex-1 rounded border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700"
        >
          <option value="spread">Tout le monde</option>
          <option value="weakest">Le plus faible en réception</option>
          {opponents.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({ROLE_SHORT[p.role]}, réception {p.attributes.reception})
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-col gap-1">
        <span className="text-zinc-500">Attaque</span>
        <div className="flex flex-wrap gap-1">
          {ATTACK_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              aria-pressed={preset === p}
              onClick={() => set({ attackDistribution: p.value })}
              className={`rounded border px-2 py-1 ${
                preset === p
                  ? 'border-orange-500 bg-orange-50 font-medium dark:bg-orange-950'
                  : 'border-zinc-300 dark:border-zinc-700'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <Segmented
        label="Tempo"
        value={tactic.tempo}
        options={['fast', 'normal', 'high'] as const}
        labels={{ fast: 'Rapide', normal: 'Normal', high: 'Haut' }}
        onChange={(tempo) => set({ tempo })}
      />
      <Segmented
        label="Réception à"
        value={String(tactic.receptionScheme) as '2' | '3' | '4'}
        options={['2', '3', '4'] as const}
        labels={{ '2': '2', '3': '3', '4': '4' }}
        onChange={(r) => set({ receptionScheme: Number(r) as 2 | 3 | 4 })}
      />
    </section>
  );
}

/** État des joueurs sur le terrain (affichage complet). */
function ConditionTable({ match, playerSide }: { match: MatchState; playerSide: TeamSide }) {
  const team = match[playerSide];
  const ids = [
    ...match.teams[playerSide].slots,
    ...(team.tactic.libero ? [team.tactic.libero] : []),
  ];
  return (
    <section className="flex flex-col gap-2 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
      <h2 className="font-medium">État des joueurs</h2>
      <table className="w-full text-sm tabular-nums">
        <thead className="text-left text-xs text-zinc-500">
          <tr>
            <th className="py-1 pr-2 font-normal">Joueur</th>
            <th className="px-1 font-normal">Forme</th>
            <th className="px-1 font-normal">Moral</th>
            <th className="px-1 font-normal">Fatigue</th>
          </tr>
        </thead>
        <tbody>
          {ids.map((id) => {
            const p = team.players.find((x) => x.id === id);
            if (!p) return null;
            const c = p.condition ?? { form: 10, morale: 10, fatigue: 0 };
            return (
              <tr key={id} className="border-t border-zinc-100 dark:border-zinc-900">
                <td className="py-1 pr-2">
                  <PlayerName match={match} player={p} side={playerSide} />{' '}
                  <span className="text-xs text-zinc-500">
                    {ROLE_SHORT[match.teams[playerSide].roles[id] ?? p.role]}
                  </span>
                </td>
                <td className="px-1">{c.form.toFixed(1)}</td>
                <td className="px-1">{c.morale.toFixed(1)}</td>
                <td className="px-1">{Math.round(c.fatigue)} %</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

function Commentary({
  lines,
  playerSide,
  limit,
}: {
  lines: readonly CommentaryLine[];
  playerSide: TeamSide;
  limit: number;
}) {
  const recent = lines.slice(-limit).reverse();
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

/** Nom cliquable qui ouvre la fiche du joueur, avec ses statistiques du match. */
function PlayerName({
  match,
  player,
  side,
  label,
}: {
  match: MatchState;
  player: Player;
  side: TeamSide;
  /** Texte du lien, le nom du joueur par défaut. */
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const stats = useMemo(
    () => (open ? playerStats(match.events)[player.id] : undefined),
    [open, match.events, player.id],
  );
  const role = match.teams[side].roles[player.id] ?? player.role;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-left underline decoration-zinc-300 underline-offset-2 hover:decoration-current dark:decoration-zinc-700"
        title={`Voir la fiche de ${player.name}`}
      >
        {label ?? player.name}
      </button>
      {open && (
        <PlayerCard
          player={player}
          context={{ role, ...(stats ? { match: stats } : {}) }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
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
                    <PlayerName match={match} player={p} side={side} />{' '}
                    <span className="text-xs text-zinc-500">{ROLE_SHORT[p.role]}</span>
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
