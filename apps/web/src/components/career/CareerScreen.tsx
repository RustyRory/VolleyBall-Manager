'use client';

import { useEffect, useMemo, useState } from 'react';
import { createRng } from '@vbm/engine';
import type { MatchSetup, MatchState, Tactic, TeamSide } from '@vbm/engine';
import {
  LEVELS,
  MATCH_DAY,
  advanceDay,
  advanceRound,
  advanceToMatchDay,
  applyTeamTalk,
  dayDate,
  careerClub,
  careerLabel,
  careerLeague,
  createCareer,
  currentWeek,
  finishSeason,
  generateWorld,
  hashSeed,
  inPreseason,
  PRESEASON_WEEKS,
  level,
  matchContext,
  matchSetup,
  nextMatch,
  playMyMatch,
  seasonOver,
  setTactic,
  skipPreseason,
  setExcused,
  setSchedule,
  standings,
  upgradeCareer,
} from '@vbm/game';
import type { Career, LevelId, NextMatch, SeasonSummary, WeekSchedule, World } from '@vbm/game';
import { LiveMatchView } from '@/components/match/LiveMatchView';
import { WorldSetupForm } from '@/components/world/WorldSetupForm';
import { PreMatch } from './PreMatch';
import { MedicalReport, SquadTable, TacticEditor, tacticError } from './TeamPanels';
import { WeekPlanner, WeekStrip, formatDay } from './WeekPanels';
import { deleteCareer, listSaves, loadCareer, saveCareer } from '@/lib/career/storage';
import type { SaveSummary } from '@/lib/career/storage';

type View =
  | { kind: 'menu' }
  | { kind: 'setup' }
  | { kind: 'pick'; world: World }
  | { kind: 'hub' }
  | { kind: 'prematch'; next: NextMatch }
  | { kind: 'match'; setup: MatchSetup; side: TeamSide; reaction: string };

const button =
  'rounded bg-orange-600 px-4 py-2 font-medium text-white hover:bg-orange-700 disabled:opacity-40';
const secondary =
  'rounded border border-zinc-300 px-3 py-2 text-sm disabled:opacity-40 dark:border-zinc-700';
/** Rang en français : 1er, 2e, 3e... */
function Rank({ n }: { n: number }) {
  return (
    <>
      {n}
      <sup>{n === 1 ? 'er' : 'e'}</sup>
    </>
  );
}

type Tab = 'club' | 'squad' | 'tactic' | 'training';
const TABS: { id: Tab; label: string }[] = [
  { id: 'club', label: 'Championnat' },
  { id: 'squad', label: 'Effectif' },
  { id: 'tactic', label: 'Tactique' },
  { id: 'training', label: 'Entraînement' },
];

const card = 'flex flex-col gap-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800';

/** Mode carrière : sauvegardes, création, écran du club et matchs. */
export function CareerScreen() {
  const [view, setView] = useState<View>({ kind: 'menu' });
  const [career, setCareer] = useState<Career | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  /** Applique une étape de la carrière, puis la sauvegarde. */
  const persist = (next: Career) => {
    setCareer(next);
    saveCareer(next, careerLabel(next)).then(
      () => setSaveError(null),
      () =>
        setSaveError(
          'La sauvegarde a échoué : la partie continue, mais elle n’est pas enregistrée.',
        ),
    );
  };
  /** Applique une étape longue (simulation) en laissant l'écran afficher l'attente. */
  const update = (step: (c: Career) => Career) => {
    if (!career) return;
    setBusy(true);
    window.setTimeout(() => {
      persist(step(career));
      setBusy(false);
    }, 20);
  };

  if (view.kind === 'menu') {
    return (
      <SavesMenu
        onNew={() => setView({ kind: 'setup' })}
        onLoad={async (id) => {
          const loaded = await loadCareer(id);
          if (!loaded) return;
          setCareer(upgradeCareer(loaded));
          setView({ kind: 'hub' });
        }}
      />
    );
  }

  if (view.kind === 'setup') {
    return (
      <div className="flex flex-col gap-4">
        <BackButton onClick={() => setView({ kind: 'menu' })} />
        <WorldSetupForm
          submitLabel="Créer le monde"
          onSubmit={({ gender, seed, imported, fill }) =>
            setView({
              kind: 'pick',
              world: generateWorld({
                gender,
                seed,
                ...(imported ? { clubs: imported.clubs, fillWithFictional: fill } : {}),
              }),
            })
          }
        />
      </div>
    );
  }

  if (view.kind === 'pick') {
    return (
      <ClubPicker
        world={view.world}
        onBack={() => setView({ kind: 'setup' })}
        onPick={async (clubId) => {
          const created = createCareer(crypto.randomUUID(), view.world, clubId);
          setCareer(created);
          setView({ kind: 'hub' });
          await saveCareer(created, careerLabel(created)).catch(() =>
            setSaveError(
              'La sauvegarde a échoué : la partie continue, mais elle n’est pas enregistrée.',
            ),
          );
        }}
      />
    );
  }

  if (!career) return null;

  if (view.kind === 'prematch') {
    return (
      <PreMatch
        career={career}
        next={view.next}
        onBack={() => setView({ kind: 'hub' })}
        onStart={(talk) => {
          const { next } = view;
          const setup = matchSetup(career, next);
          const opponent = career.world.clubs[next.opponent]!;
          const rng = createRng(
            hashSeed(career.world.seed, career.season.year, career.season.round, 'discours'),
          );
          const result = applyTeamTalk(
            rng,
            setup[next.side],
            talk,
            matchContext(careerClub(career).rating, opponent.rating),
          );
          setView({
            kind: 'match',
            setup: { ...setup, [next.side]: result.team },
            side: next.side,
            reaction: result.reaction,
          });
        }}
      />
    );
  }

  if (view.kind === 'match') {
    return (
      <LiveMatchView
        setup={view.setup}
        playerSide={view.side}
        banner={
          <p className="rounded border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800">
            Vestiaire : {view.reaction}
          </p>
        }
        leaveLabel="Revenir sans jouer"
        onLeave={() => setView({ kind: 'hub' })}
        onFinished={(match: MatchState) => {
          setView({ kind: 'hub' });
          update((c) =>
            playMyMatch(c, {
              sets: match.setsWon,
              setScores: match.setScores,
              events: match.events,
            }),
          );
        }}
      />
    );
  }

  return (
    <Hub
      career={career}
      busy={busy}
      saveError={saveError}
      onPlay={() => {
        const next = nextMatch(career);
        if (next) setView({ kind: 'prematch', next });
      }}
      onSimulate={() => update(advanceRound)}
      onSimulateSeason={() =>
        update((c) => {
          let s = c;
          while (!seasonOver(s.season)) s = advanceRound(s);
          return s;
        })
      }
      onFinishSeason={() => update(finishSeason)}
      onTactic={(tactic) => {
        let next: Career;
        try {
          next = setTactic(career, tactic);
        } catch (error) {
          return tacticError(error);
        }
        persist(next);
        return undefined;
      }}
      onSchedule={(schedule) => persist(setSchedule(career, schedule))}
      onExcuse={(id, excused) => persist(setExcused(career, id, excused))}
      onNextDay={() => update(advanceDay)}
      onToMatchDay={() => update(advanceToMatchDay)}
      onSkipPreseason={() => update(skipPreseason)}
      onQuit={() => {
        setCareer(null);
        setView({ kind: 'menu' });
      }}
    />
  );
}

/** Bilan de l'été : retraites, jeunes du centre de formation, plus fortes évolutions. */
function OffseasonReport({ summary }: { summary: SeasonSummary }) {
  const { retired = [], arrivals = [], changes = [] } = summary;
  if (!retired.length && !arrivals.length && !changes.length) return null;
  const moves = [...changes]
    .map((c) => ({ ...c, delta: c.after - c.before }))
    .filter((c) => Math.abs(c.delta) >= 0.3)
    .sort((a, b) => b.delta - a.delta);
  const up = moves.filter((c) => c.delta > 0).slice(0, 3);
  const down = moves
    .filter((c) => c.delta < 0)
    .slice(-3)
    .reverse();
  const list = (items: { name: string; age: number; detail: string }[]) =>
    items.map((i) => `${i.name} (${i.age} ans${i.detail})`).join(', ');
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {retired.length > 0 && (
        <li>
          <strong>Retraites</strong> : {list(retired.map((r) => ({ ...r, detail: '' })))}.
        </li>
      )}
      {arrivals.length > 0 && (
        <li>
          <strong>Centre de formation</strong> :{' '}
          {list(arrivals.map((a) => ({ ...a, detail: `, note ${a.after.toFixed(1)}` })))}.
        </li>
      )}
      {up.length > 0 && (
        <li>
          <strong>En progrès</strong> :{' '}
          {list(up.map((c) => ({ ...c, detail: `, +${c.delta.toFixed(1)}` })))}.
        </li>
      )}
      {down.length > 0 && (
        <li>
          <strong>En déclin</strong> :{' '}
          {list(down.map((c) => ({ ...c, detail: `, ${c.delta.toFixed(1)}` })))}.
        </li>
      )}
    </ul>
  );
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="self-start text-sm underline">
      ← Retour
    </button>
  );
}

function SavesMenu({ onNew, onLoad }: { onNew: () => void; onLoad: (id: string) => void }) {
  const [saves, setSaves] = useState<SaveSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);

  useEffect(() => {
    listSaves().then(setSaves, () => setFailed(true));
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <button type="button" onClick={onNew} className={`self-start ${button}`}>
        Nouvelle carrière
      </button>
      <section className={card}>
        <h2 className="font-medium">Carrières sauvegardées</h2>
        {failed && (
          <p className="text-sm text-red-700">
            Les sauvegardes ne sont pas accessibles dans ce navigateur (navigation privée ?).
          </p>
        )}
        {saves?.length === 0 && <p className="text-sm text-zinc-500">Aucune pour l’instant.</p>}
        <ul className="flex flex-col gap-2">
          {saves?.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => onLoad(s.id)} className="text-left underline">
                {s.label}
              </button>
              <span className="text-xs text-zinc-500">
                {new Date(s.savedAt).toLocaleString('fr-FR')}
              </span>
              {confirming === s.id ? (
                <button
                  type="button"
                  className="ml-auto text-sm text-red-700 underline"
                  onClick={async () => {
                    await deleteCareer(s.id);
                    setConfirming(null);
                    setSaves((list) => list?.filter((x) => x.id !== s.id) ?? null);
                  }}
                >
                  Confirmer la suppression
                </button>
              ) : (
                <button
                  type="button"
                  className="ml-auto text-sm text-zinc-500 underline"
                  onClick={() => setConfirming(s.id)}
                >
                  Supprimer
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function ClubPicker({
  world,
  onBack,
  onPick,
}: {
  world: World;
  onBack: () => void;
  onPick: (clubId: string) => void;
}) {
  const [levelId, setLevelId] = useState<LevelId>('D1');
  const leagues = useMemo(
    () =>
      Object.values(world.leagues)
        .filter((l) => l.level === levelId && l.clubs.length > 0)
        .sort((a, b) => a.name.localeCompare(b.name, 'fr')),
    [world, levelId],
  );
  const [leagueId, setLeagueId] = useState<string>('');
  const league = world.leagues[leagueId] ?? leagues[0];
  const [clubId, setClubId] = useState<string>('');
  const clubs = (league?.clubs ?? [])
    .map((id) => world.clubs[id]!)
    .sort((a, b) => b.rating - a.rating);

  return (
    <div className="flex flex-col gap-4">
      <BackButton onClick={onBack} />
      <h2 className="text-lg font-medium">Choisis ton club</h2>
      <nav aria-label="Niveaux" className="flex flex-wrap gap-1">
        {[...LEVELS].reverse().map((l) => (
          <button
            key={l.id}
            type="button"
            onClick={() => {
              setLevelId(l.id);
              setLeagueId('');
              setClubId('');
            }}
            className={`rounded px-3 py-1.5 text-sm ${
              l.id === levelId
                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                : 'border border-zinc-300 dark:border-zinc-700'
            }`}
          >
            {l.short}
          </button>
        ))}
      </nav>
      {leagues.length > 1 && (
        <label className="flex items-center gap-2 text-sm">
          Poule
          <select
            value={league?.id ?? ''}
            onChange={(e) => {
              setLeagueId(e.target.value);
              setClubId('');
            }}
            className="rounded border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700"
          >
            {leagues.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <fieldset className={card}>
        <legend className="sr-only">Club</legend>
        {clubs.map((c) => (
          <label key={c.id} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="club"
              checked={clubId === c.id}
              onChange={() => setClubId(c.id)}
            />
            <span className="flex-1">
              {c.name}
              {c.city && <span className="text-zinc-500"> · {c.city}</span>}
            </span>
            <span className="text-zinc-500 tabular-nums" title="Niveau moyen de l’effectif">
              {c.rating.toFixed(1)}
            </span>
          </label>
        ))}
      </fieldset>
      <button
        type="button"
        disabled={!clubId}
        onClick={() => onPick(clubId)}
        className={`self-start ${button}`}
      >
        Prendre les commandes
      </button>
    </div>
  );
}

function Hub({
  career,
  busy,
  saveError,
  onPlay,
  onSimulate,
  onSimulateSeason,
  onFinishSeason,
  onTactic,
  onSchedule,
  onExcuse,
  onNextDay,
  onToMatchDay,
  onSkipPreseason,
  onQuit,
}: {
  career: Career;
  busy: boolean;
  saveError: string | null;
  onPlay: () => void;
  onSimulate: () => void;
  onSimulateSeason: () => void;
  onFinishSeason: () => void;
  onTactic: (tactic: Tactic) => string | undefined;
  onSchedule: (schedule: WeekSchedule) => void;
  onExcuse: (playerId: string, excused: boolean) => void;
  onNextDay: () => void;
  onToMatchDay: () => void;
  onSkipPreseason: () => void;
  onQuit: () => void;
}) {
  const [tab, setTab] = useState<Tab>('club');
  const { world, season } = career;
  const club = careerClub(career);
  const league = careerLeague(career);
  const next = nextMatch(career);
  const over = seasonOver(season);
  const today = dayDate(season.year, currentWeek(career), career.day);
  const preseason = inPreseason(career);
  const matchDay = career.day >= MATCH_DAY;
  const table = useMemo(() => standings(world, season, league.id), [world, season, league.id]);
  const position = table.findIndex((r) => r.club === club.id) + 1;
  const name = (id: string) => world.clubs[id]?.name ?? id;
  const myFixtures = (season.fixtures[league.id] ?? [])
    .filter((f) => f.home === club.id || f.away === club.id)
    .sort((a, b) => a.round - b.round);
  const lastSummary = career.history.at(-1);
  const showSummary = lastSummary && season.round === 1;
  const relegated = level(league.level).format[world.gender].relegated;
  const leagueRounds = Math.max(0, ...myFixtures.map((f) => f.round));

  return (
    <div className="flex flex-col gap-6">
      <section className={`${card} sm:flex-row sm:items-center`}>
        <div className="flex-1">
          <h2 className="text-xl font-semibold">{club.name}</h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {league.name} ·{' '}
            {preseason ? (
              `${table.length} clubs`
            ) : (
              <>
                <Rank n={position} /> sur {table.length}
              </>
            )}{' '}
            · Saison {season.year}-{season.year + 1}
            {preseason
              ? ' · préparation'
              : !over && ` · journée ${Math.min(season.round, leagueRounds)}/${leagueRounds}`}
          </p>
        </div>
        <button type="button" onClick={onQuit} className="text-sm underline">
          Quitter
        </button>
      </section>

      {saveError && <p className="text-sm text-red-700">{saveError}</p>}

      {showSummary && lastSummary && (
        <section
          className={`${card} ${
            lastSummary.outcome === 'up'
              ? 'border-emerald-400 bg-emerald-50 dark:bg-emerald-950'
              : lastSummary.outcome === 'down'
                ? 'border-red-400 bg-red-50 dark:bg-red-950'
                : ''
          }`}
        >
          <h2 className="font-medium">
            {lastSummary.outcome === 'up'
              ? 'Montée !'
              : lastSummary.outcome === 'down'
                ? 'Relégation'
                : 'Maintien'}
          </h2>
          <p className="text-sm">
            Saison {lastSummary.year}-{lastSummary.year + 1} terminée à la{' '}
            <Rank n={lastSummary.position} /> place de {lastSummary.leagueName} (
            {lastSummary.points} points, {lastSummary.won} victoires). Cette saison :{' '}
            {lastSummary.nextLeagueName}.
          </p>
          <OffseasonReport summary={lastSummary} />
        </section>
      )}

      <section className={card}>
        {over ? (
          <>
            <h2 className="font-medium">Saison terminée</h2>
            <p className="text-sm">
              {club.name} finit <Rank n={position} /> sur {table.length}.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={onFinishSeason}
              className={`self-start ${button}`}
            >
              Montées, relégations et saison suivante
            </button>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-medium first-letter:uppercase">{formatDay(today)}</h2>
              <span className="text-sm text-zinc-500">
                {preseason
                  ? `Préparation · semaine ${PRESEASON_WEEKS - career.preseason + 1}/${PRESEASON_WEEKS}`
                  : `Journée ${season.round}`}
              </span>
            </div>
            {preseason ? (
              <p className="text-sm">
                Intersaison : la reprise du championnat est le{' '}
                <strong>{formatDay(dayDate(season.year, 1, MATCH_DAY))}</strong>. Prépare ton
                effectif : entraînements, condition physique et tactique.
              </p>
            ) : next ? (
              <p>
                Samedi : {next.side === 'home' ? 'à domicile contre ' : 'à l’extérieur, chez '}
                <strong>{name(next.opponent)}</strong>{' '}
                <span className="text-sm text-zinc-500">
                  (<Rank n={table.findIndex((r) => r.club === next.opponent) + 1} />, niveau{' '}
                  {world.clubs[next.opponent]?.rating.toFixed(1)} contre {club.rating.toFixed(1)})
                </span>
              </p>
            ) : (
              <p className="text-sm">Pas de match ce week-end : ta poule a fini sa saison.</p>
            )}
            <WeekStrip career={career} hasMatch={!!next} />
            <div className="flex flex-wrap gap-2">
              {matchDay && next ? (
                <>
                  <button type="button" disabled={busy} onClick={onPlay} className={button}>
                    Jouer le match
                  </button>
                  <button type="button" disabled={busy} onClick={onSimulate} className={secondary}>
                    Simuler le match
                  </button>
                </>
              ) : matchDay && preseason ? (
                <button type="button" disabled={busy} onClick={onSimulate} className={button}>
                  Semaine suivante
                </button>
              ) : matchDay ? (
                <button type="button" disabled={busy} onClick={onSimulate} className={button}>
                  Semaine suivante
                </button>
              ) : (
                <>
                  <button type="button" disabled={busy} onClick={onNextDay} className={button}>
                    Jour suivant
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onToMatchDay}
                    className={secondary}
                  >
                    Aller au samedi
                  </button>
                </>
              )}
              {preseason && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={onSkipPreseason}
                  className={secondary}
                >
                  Aller à la reprise
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={onSimulateSeason}
                className={secondary}
              >
                {next ? 'Simuler la fin de saison' : 'Aller à la fin de saison'}
              </button>
            </div>
          </>
        )}
        {busy && <span className="text-sm text-zinc-500">Simulation de la journée…</span>}
      </section>

      <MedicalReport team={career.team} week={career.lastWeek} />

      <nav
        className="flex flex-wrap gap-1 border-b border-zinc-200 dark:border-zinc-800"
        aria-label="Sections du club"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-current={tab === t.id ? 'page' : undefined}
            onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${
              tab === t.id
                ? 'border-orange-600 font-medium'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {tab === 'squad' && (
        <SquadTable
          team={career.team}
          cardContext={(p) => ({
            ...(career.seasonStats[p.id] ? { season: career.seasonStats[p.id] } : {}),
            ...(career.playerHistory[p.id] ? { history: career.playerHistory[p.id] } : {}),
            ...(career.seasonStartRatings[p.id] !== undefined
              ? { startRating: career.seasonStartRatings[p.id] }
              : {}),
          })}
        />
      )}
      {tab === 'tactic' && <TacticEditor team={career.team} onSave={onTactic} />}
      {tab === 'training' && (
        <WeekPlanner
          team={career.team}
          schedule={career.schedule}
          excused={career.excused}
          onChange={onSchedule}
          onExcuse={onExcuse}
        />
      )}

      {tab === 'club' && (
        <>
          <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
            <section className={`${card} overflow-x-auto`}>
              <h2 className="font-medium">{league.name}</h2>
              <table className="w-full text-sm tabular-nums">
                <thead className="text-left text-xs text-zinc-500">
                  <tr>
                    <th className="py-1 pr-2 pl-1 font-normal">#</th>
                    <th className="pr-2 font-normal">Club</th>
                    <th className="px-1 font-normal">J</th>
                    <th className="px-1 font-normal">G</th>
                    <th className="px-1 font-normal">P</th>
                    <th className="px-1 font-normal">Sets</th>
                    <th className="px-1 font-semibold">Pts</th>
                  </tr>
                </thead>
                <tbody>
                  {table.map((row, i) => (
                    <tr
                      key={row.club}
                      className={`border-t border-zinc-100 dark:border-zinc-900 ${
                        row.club === club.id ? 'bg-orange-50 font-medium dark:bg-orange-950' : ''
                      } ${
                        i === 0 && league.parent
                          ? 'border-l-4 border-l-emerald-500'
                          : league.level !== 'D2' && i >= table.length - relegated
                            ? 'border-l-4 border-l-red-500'
                            : 'border-l-4 border-l-transparent'
                      }`}
                    >
                      <td className="py-1 pr-2 pl-1">{i + 1}</td>
                      <td className="pr-2">{name(row.club)}</td>
                      <td className="px-1">{row.played}</td>
                      <td className="px-1">{row.won}</td>
                      <td className="px-1">{row.lost}</td>
                      <td className="px-1">
                        {row.setsFor}-{row.setsAgainst}
                      </td>
                      <td className="px-1 font-semibold">{row.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className={card}>
              <h2 className="font-medium">Calendrier</h2>
              <ol className="flex flex-col gap-1 text-sm">
                {myFixtures.map((f) => {
                  const home = f.home === club.id;
                  const won =
                    f.result &&
                    (home
                      ? f.result.sets.home > f.result.sets.away
                      : f.result.sets.away > f.result.sets.home);
                  return (
                    <li
                      key={`${f.round}-${f.home}`}
                      className={`flex gap-2 ${f.round === season.round ? 'font-semibold' : ''}`}
                    >
                      <span className="w-8 shrink-0 text-zinc-500 tabular-nums">J{f.round}</span>
                      <span className="w-4 shrink-0 text-zinc-500">{home ? 'D' : 'E'}</span>
                      <span className="flex-1 truncate">{name(home ? f.away : f.home)}</span>
                      {f.result && (
                        <span
                          className={`tabular-nums ${won ? 'text-emerald-600' : 'text-red-600'}`}
                        >
                          {home
                            ? `${f.result.sets.home}-${f.result.sets.away}`
                            : `${f.result.sets.away}-${f.result.sets.home}`}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
            </section>
          </div>

          {career.history.length > 0 && (
            <section className={card}>
              <h2 className="font-medium">Palmarès</h2>
              <ul className="flex flex-col gap-1 text-sm">
                {career.history.map((h) => (
                  <li key={h.year}>
                    {h.year}-{h.year + 1} : {h.leagueName}, <Rank n={h.position} />/{h.teams}
                    {h.outcome === 'up' ? ' · montée' : h.outcome === 'down' ? ' · relégation' : ''}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
