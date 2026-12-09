'use client';

import { useMemo, useState } from 'react';
import type { Gender } from '@vbm/engine';
import {
  CSV_TEMPLATE,
  LEVELS,
  createSeason,
  parseClubsCsv,
  endSeason,
  generateWorld,
  level,
  playRound,
  seasonOver,
  standings,
} from '@vbm/game';
import type { ImportResult, LevelId, Move, Season, World } from '@vbm/game';

interface Career {
  world: World;
  season: Season;
  /** Mouvements de la dernière intersaison. */
  lastMoves: Move[];
  previous: World | undefined;
}

function start(gender: Gender, seed: number, imported?: ImportResult, fill = true): Career {
  const world = generateWorld({
    seed,
    gender,
    ...(imported ? { clubs: imported.clubs, fillWithFictional: fill } : {}),
  });
  return { world, season: createSeason(world), lastMoves: [], previous: undefined };
}

/** Explorer le monde : pyramide, poules, classements, journées et intersaison. */
export function WorldScreen() {
  const [gender, setGender] = useState<Gender>('male');
  const [seed, setSeed] = useState(2027);
  const [career, setCareer] = useState<Career | null>(null);
  const [levelId, setLevelId] = useState<LevelId>('PROA');
  const [leagueId, setLeagueId] = useState('PROA');
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState<'fictional' | 'import'>('fictional');
  const [imported, setImported] = useState<{ file: string; result: ImportResult } | null>(null);
  const [fill, setFill] = useState(true);

  if (!career) {
    const importedForGender = imported?.result.clubs.filter((c) => c.gender === gender).length ?? 0;
    const canStart = source === 'fictional' || importedForGender > 0;
    return (
      <form
        className="flex flex-col gap-6 rounded-lg border border-zinc-200 p-6 dark:border-zinc-800"
        onSubmit={(e) => {
          e.preventDefault();
          if (!canStart) return;
          setCareer(
            source === 'import' && imported
              ? start(gender, seed, imported.result, fill)
              : start(gender, seed),
          );
        }}
      >
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 font-medium">Clubs</legend>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="source"
              checked={source === 'fictional'}
              onChange={() => setSource('fictional')}
            />
            Monde fictif (environ 2 850 clubs générés)
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="source"
              checked={source === 'import'}
              onChange={() => setSource('import')}
            />
            Importer un fichier de clubs (CSV)
          </label>
        </fieldset>

        {source === 'import' && (
          <section className="flex flex-col gap-3 rounded border border-zinc-200 p-4 text-sm dark:border-zinc-800">
            <p className="text-zinc-600 dark:text-zinc-400">
              Une ligne par équipe : <code>nom;ville;departement;genre;niveau;note</code>. Le
              fichier reste sur ton appareil, rien n’est envoyé.{' '}
              <a
                href={`data:text/csv;charset=utf-8,${encodeURIComponent(CSV_TEMPLATE)}`}
                download="modele-clubs.csv"
                className="underline"
              >
                Télécharger le modèle
              </a>
            </p>
            <input
              type="file"
              accept=".csv,text/csv"
              aria-label="Fichier de clubs"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setImported({ file: file.name, result: parseClubsCsv(await file.text()) });
              }}
            />
            {imported && <ImportReport imported={imported} gender={gender} />}
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={fill} onChange={(e) => setFill(e.target.checked)} />
              Compléter les poules avec des clubs fictifs
            </label>
          </section>
        )}

        <fieldset className="flex gap-4">
          <legend className="mb-2 font-medium">Monde</legend>
          {(['male', 'female'] as const).map((g) => (
            <label key={g} className="flex items-center gap-2">
              <input
                type="radio"
                name="gender"
                checked={gender === g}
                onChange={() => setGender(g)}
              />
              {g === 'male' ? 'Masculin' : 'Féminin'}
            </label>
          ))}
        </fieldset>
        <label className="flex flex-col gap-2">
          <span className="font-medium">Graine du monde</span>
          <input
            type="number"
            min={1}
            value={seed}
            onChange={(e) => setSeed(Math.max(1, Math.floor(Number(e.target.value)) || 1))}
            className="w-40 rounded border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700"
          />
        </label>
        <button
          type="submit"
          disabled={!canStart}
          className="self-start rounded bg-orange-600 px-4 py-2 font-medium text-white hover:bg-orange-700 disabled:opacity-40"
        >
          Générer le monde
        </button>
      </form>
    );
  }

  const { world, season } = career;
  const leaguesAtLevel = Object.values(world.leagues)
    .filter((l) => l.level === levelId)
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const league = world.leagues[leagueId] ?? leaguesAtLevel[0]!;

  /** Simule hors du rendu courant pour afficher l'état « simulation ». */
  const run = (update: (c: Career) => Career) => {
    setBusy(true);
    window.setTimeout(() => {
      setCareer((c) => (c ? update(c) : c));
      setBusy(false);
    }, 20);
  };
  // La poule affichée est jouée point par point par le moteur, les autres en résultat rapide.
  const detailed = new Set([league.id]);

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-wrap items-center gap-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        <span className="font-medium">
          Saison {season.year}-{season.year + 1} ·{' '}
          {seasonOver(season) ? 'terminée' : `journée ${season.round}/${season.rounds}`}
        </span>
        <span className="text-sm text-zinc-500">
          {Object.keys(world.clubs).length.toLocaleString('fr-FR')} clubs ·{' '}
          {world.gender === 'male' ? 'masculin' : 'féminin'}
        </span>
        <div className="ml-auto flex flex-wrap gap-2">
          {!seasonOver(season) ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run((c) => ({ ...c, season: playRound(c.world, c.season, { detailed }) }))
                }
                className="rounded bg-orange-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-orange-700 disabled:opacity-40"
              >
                Jouer la journée
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run((c) => {
                    let s = c.season;
                    while (!seasonOver(s)) s = playRound(c.world, s, { detailed });
                    return { ...c, season: s };
                  })
                }
                className="rounded border border-zinc-300 px-3 py-1.5 text-sm disabled:opacity-40 dark:border-zinc-700"
              >
                Finir la saison
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run((c) => {
                  const end = endSeason(c.world, c.season);
                  return {
                    world: end.world,
                    season: createSeason(end.world),
                    lastMoves: end.moves,
                    previous: c.world,
                  };
                })
              }
              className="rounded bg-orange-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-orange-700 disabled:opacity-40"
            >
              Montées, relégations et saison suivante
            </button>
          )}
          <button
            type="button"
            onClick={() => setCareer(null)}
            className="rounded px-3 py-1.5 text-sm text-zinc-600 underline dark:text-zinc-400"
          >
            Nouveau monde
          </button>
        </div>
        {busy && <span className="w-full text-sm text-zinc-500">Simulation…</span>}
      </section>

      <nav aria-label="Niveaux" className="flex flex-wrap gap-1">
        {[...LEVELS].reverse().map((l) => (
          <button
            key={l.id}
            type="button"
            onClick={() => {
              setLevelId(l.id);
              const first = Object.values(world.leagues)
                .filter((x) => x.level === l.id)
                .sort((a, b) => a.name.localeCompare(b.name, 'fr'))[0];
              if (first) setLeagueId(first.id);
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

      {leaguesAtLevel.length > 1 && (
        <label className="flex items-center gap-2 text-sm">
          Poule
          <select
            value={league.id}
            onChange={(e) => setLeagueId(e.target.value)}
            className="rounded border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700"
          >
            {leaguesAtLevel.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
      )}

      <LeagueView career={career} leagueId={league.id} />
    </div>
  );
}

function ImportReport({
  imported,
  gender,
}: {
  imported: { file: string; result: ImportResult };
  gender: Gender;
}) {
  const { clubs, errors } = imported.result;
  const forGender = clubs.filter((c) => c.gender === gender).length;
  const byLevel = [...LEVELS]
    .reverse()
    .map((l) => ({
      level: l,
      count: clubs.filter((c) => c.gender === gender && c.level === l.id).length,
    }))
    .filter((x) => x.count > 0);
  return (
    <div role="status" className="flex flex-col gap-2">
      <p>
        <strong>{imported.file}</strong> : {clubs.length} équipe{clubs.length > 1 ? 's' : ''} lue
        {clubs.length > 1 ? 's' : ''}, dont {forGender} en{' '}
        {gender === 'male' ? 'masculin' : 'féminin'}
        {errors.length > 0 &&
          `, ${errors.length} ligne${errors.length > 1 ? 's' : ''} écartée${errors.length > 1 ? 's' : ''}`}
        .
      </p>
      {byLevel.length > 0 && (
        <p className="text-zinc-600 dark:text-zinc-400">
          {byLevel.map((x) => `${x.level.short} : ${x.count}`).join(' · ')}
        </p>
      )}
      {errors.length > 0 && (
        <ul className="max-h-40 overflow-y-auto rounded bg-red-50 p-2 text-red-800 dark:bg-red-950 dark:text-red-200">
          {errors.slice(0, 50).map((e) => (
            <li key={e.line}>
              Ligne {e.line} : {e.message}
            </li>
          ))}
          {errors.length > 50 && <li>… et {errors.length - 50} autres</li>}
        </ul>
      )}
    </div>
  );
}

function LeagueView({ career, leagueId }: { career: Career; leagueId: string }) {
  const { world, season, lastMoves, previous } = career;
  const league = world.leagues[leagueId]!;
  const table = useMemo(() => standings(world, season, leagueId), [world, season, leagueId]);
  const relegated = level(league.level).format[world.gender].relegated;
  const fixtures = season.fixtures[leagueId] ?? [];
  // Les petites poules finissent avant les autres : on montre leur dernière journée jouée.
  const lastRound = Math.min(season.round - 1, Math.max(0, ...fixtures.map((f) => f.round)));
  const results = fixtures.filter((f) => f.round === lastRound);
  const name = (id: string) => world.clubs[id]?.name ?? id;
  const leagueName = (id: string) => world.leagues[id]?.name ?? previous?.leagues[id]?.name ?? id;
  const arrivals = lastMoves.filter((m) => m.to === leagueId);
  const parent = league.parent ? world.leagues[league.parent] : undefined;
  const hasImported = useMemo(
    () => Object.values(world.clubs).some((c) => c.source === 'imported'),
    [world],
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
      <section className="flex flex-col gap-2 overflow-x-auto rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        <h2 className="font-medium">{league.name}</h2>
        <p className="text-xs text-zinc-500">
          {parent
            ? `Montée en ${parent.name}`
            : league.level === 'PROA'
              ? 'Plus haut niveau'
              : 'Pas d’accès au national'}
          {relegated > 0 && league.level !== 'D2' ? ` · ${relegated} relégations` : ''}
        </p>
        <table className="w-full text-sm tabular-nums">
          <thead className="text-left text-xs text-zinc-500">
            <tr>
              <th className="py-1 pr-2 font-normal">#</th>
              <th className="pr-2 font-normal">Club</th>
              <th className="px-1 font-normal" title="Niveau moyen de l’effectif">
                Niv.
              </th>
              <th className="px-1 font-normal">J</th>
              <th className="px-1 font-normal">G</th>
              <th className="px-1 font-normal">P</th>
              <th className="px-1 font-normal">Sets</th>
              <th className="px-1 font-semibold">Pts</th>
            </tr>
          </thead>
          <tbody>
            {table.map((row, i) => {
              const zone =
                i === 0 && parent
                  ? 'border-l-4 border-l-emerald-500'
                  : league.level !== 'D2' && i >= table.length - relegated
                    ? 'border-l-4 border-l-red-500'
                    : 'border-l-4 border-l-transparent';
              return (
                <tr
                  key={row.club}
                  className={`border-t border-zinc-100 dark:border-zinc-900 ${zone}`}
                >
                  <td className="py-1 pr-2 pl-1">{i + 1}</td>
                  <td className="pr-2">
                    {name(row.club)}
                    {world.clubs[row.club]?.source === 'generated' && hasImported && (
                      <span className="ml-1 text-xs text-zinc-400" title="Club fictif">
                        fictif
                      </span>
                    )}
                  </td>
                  <td className="px-1 text-zinc-500">{world.clubs[row.club]?.rating.toFixed(1)}</td>
                  <td className="px-1">{row.played}</td>
                  <td className="px-1">{row.won}</td>
                  <td className="px-1">{row.lost}</td>
                  <td className="px-1">
                    {row.setsFor}-{row.setsAgainst}
                  </td>
                  <td className="px-1 font-semibold">{row.points}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <div className="flex flex-col gap-6">
        <section className="flex flex-col gap-2 rounded-lg border border-zinc-200 p-4 text-sm dark:border-zinc-800">
          <h2 className="font-medium">
            {lastRound > 0 ? `Journée ${lastRound}` : 'Pas encore de match joué'}
          </h2>
          <ul className="flex flex-col gap-1">
            {results.map((f) => (
              <li key={`${f.home}-${f.away}`} className="flex justify-between gap-2">
                <span className="truncate">
                  {name(f.home)} – {name(f.away)}
                </span>
                <span className="shrink-0 font-medium tabular-nums">
                  {f.result ? `${f.result.sets.home}-${f.result.sets.away}` : ''}
                  {f.result?.detailed && (
                    <span
                      className="ml-1 text-xs font-normal text-zinc-500"
                      title="Joué point par point"
                    >
                      ●
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
          {results.some((f) => f.result?.detailed) && (
            <p className="text-xs text-zinc-500">● joué point par point par le moteur</p>
          )}
        </section>

        {arrivals.length > 0 && (
          <section className="flex flex-col gap-2 rounded-lg border border-zinc-200 p-4 text-sm dark:border-zinc-800">
            <h2 className="font-medium">Arrivées de l’intersaison</h2>
            <ul className="flex flex-col gap-1">
              {arrivals.map((m) => (
                <li key={m.club}>
                  <span className={m.kind === 'up' ? 'text-emerald-600' : 'text-red-600'}>
                    {m.kind === 'up' ? '▲' : '▼'}
                  </span>{' '}
                  {name(m.club)} <span className="text-zinc-500">({leagueName(m.from)})</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
