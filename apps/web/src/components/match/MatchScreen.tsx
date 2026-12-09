'use client';

import { useState } from 'react';
import type { Gender, MatchSetup } from '@vbm/engine';
import { LEVEL_MAX, LEVEL_MIN, createFriendly } from '@/lib/match/fixture';
import { LiveMatchView } from './LiveMatchView';

/** Écran d'un match amical : réglages, puis match en direct. */
export function MatchScreen() {
  const [setup, setSetup] = useState<MatchSetup | null>(null);
  const [gender, setGender] = useState<Gender>('male');
  const [homeLevel, setHomeLevel] = useState(12);
  const [awayLevel, setAwayLevel] = useState(12);
  const [seed, setSeed] = useState(2027);

  if (setup) {
    return <LiveMatchView key={setup.seed} setup={setup} onLeave={() => setSetup(null)} />;
  }

  return (
    <form
      className="flex flex-col gap-6 rounded-lg border border-zinc-200 p-6 dark:border-zinc-800"
      onSubmit={(event) => {
        event.preventDefault();
        setSetup(createFriendly({ gender, homeLevel, awayLevel, seed }));
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 font-medium">Championnat</legend>
        <div className="flex gap-4">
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
        </div>
      </fieldset>

      <LevelSlider label="Niveau de ton équipe" value={homeLevel} onChange={setHomeLevel} />
      <LevelSlider label="Niveau de l’adversaire" value={awayLevel} onChange={setAwayLevel} />

      <label className="flex flex-col gap-2">
        <span className="font-medium">Graine du match</span>
        <span className="text-sm text-zinc-600 dark:text-zinc-400">
          La même graine et les mêmes réglages redonnent exactement le même match.
        </span>
        <div className="flex gap-2">
          <input
            type="number"
            min={1}
            value={seed}
            onChange={(e) => setSeed(Math.max(1, Math.floor(Number(e.target.value)) || 1))}
            className="w-40 rounded border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700"
          />
          <button
            type="button"
            className="rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
            onClick={() => setSeed(1 + Math.floor(Math.random() * 1_000_000))}
          >
            Au hasard
          </button>
        </div>
      </label>

      <button
        type="submit"
        className="self-start rounded bg-orange-600 px-4 py-2 font-medium text-white hover:bg-orange-700"
      >
        Lancer le match
      </button>
    </form>
  );
}

function LevelSlider({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex flex-col gap-2">
      <span className="font-medium">
        {label} : {value}/20
      </span>
      <input
        type="range"
        min={LEVEL_MIN}
        max={LEVEL_MAX}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}
