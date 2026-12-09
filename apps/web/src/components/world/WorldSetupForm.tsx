'use client';

import { useState } from 'react';
import type { Gender } from '@vbm/engine';
import { CSV_TEMPLATE, LEVELS, parseClubsCsv } from '@vbm/game';
import type { ImportResult } from '@vbm/game';

export interface WorldSetup {
  gender: Gender;
  seed: number;
  /** Clubs importés, ou undefined pour un monde fictif. */
  imported: ImportResult | undefined;
  fill: boolean;
}

/** Réglages d'un monde : genre, graine, monde fictif ou fichier de clubs importé. */
export function WorldSetupForm({
  submitLabel,
  onSubmit,
}: {
  submitLabel: string;
  onSubmit: (setup: WorldSetup) => void;
}) {
  const [gender, setGender] = useState<Gender>('male');
  const [seed, setSeed] = useState(2027);
  const [source, setSource] = useState<'fictional' | 'import'>('fictional');
  const [imported, setImported] = useState<{ file: string; result: ImportResult } | null>(null);
  const [fill, setFill] = useState(true);
  const importedForGender = imported?.result.clubs.filter((c) => c.gender === gender).length ?? 0;
  const canStart = source === 'fictional' || importedForGender > 0;

  return (
    <form
      className="flex flex-col gap-6 rounded-lg border border-zinc-200 p-6 dark:border-zinc-800"
      onSubmit={(e) => {
        e.preventDefault();
        if (!canStart) return;
        onSubmit(
          source === 'import' && imported
            ? { gender, seed, imported: imported.result, fill }
            : { gender, seed, imported: undefined, fill },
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
            Une ligne par équipe : <code>nom;ville;departement;genre;niveau;note</code>. Le fichier
            reste sur ton appareil, rien n’est envoyé.{' '}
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
        {submitLabel}
      </button>
    </form>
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
