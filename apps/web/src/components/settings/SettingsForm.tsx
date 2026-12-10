'use client';

import {
  DISPLAY_HINT,
  DISPLAY_LABEL,
  FOLLOW_HINT,
  FOLLOW_LABEL,
  SPEED_LABEL,
  saveSettings,
  useSettings,
} from '@/lib/settings/settings';
import type { DisplayMode, FollowMode, SpeedId } from '@/lib/settings/settings';

/** Choix exclusif présenté en cartes : un clic, et l'explication sous chaque option. */
function Choice<T extends string>({
  legend,
  name,
  value,
  options,
  labels,
  hints,
  onChange,
}: {
  legend: string;
  name: string;
  value: T;
  options: readonly T[];
  labels: Record<T, string>;
  hints?: Record<T, string>;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 font-medium">{legend}</legend>
      <div className="grid gap-2 sm:grid-cols-3">
        {options.map((o) => (
          <label
            key={o}
            className={`flex cursor-pointer flex-col gap-1 rounded-lg border p-3 text-sm ${
              value === o
                ? 'border-orange-500 bg-orange-50 dark:bg-orange-950'
                : 'border-zinc-200 dark:border-zinc-800'
            }`}
          >
            <span className="flex items-center gap-2 font-medium">
              <input type="radio" name={name} checked={value === o} onChange={() => onChange(o)} />
              {labels[o]}
            </span>
            {hints && <span className="text-zinc-600 dark:text-zinc-400">{hints[o]}</span>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function SettingsForm() {
  const settings = useSettings();
  return (
    <div className="flex flex-col gap-6">
      <Choice<FollowMode>
        legend="Suivre mes matchs"
        name="follow"
        value={settings.follow}
        options={['point', 'set', 'result']}
        labels={FOLLOW_LABEL}
        hints={FOLLOW_HINT}
        onChange={(follow) => saveSettings({ follow })}
      />
      <Choice<DisplayMode>
        legend="Affichage du match"
        name="display"
        value={settings.display}
        options={['simple', 'full']}
        labels={DISPLAY_LABEL}
        hints={DISPLAY_HINT}
        onChange={(display) => saveSettings({ display })}
      />
      <Choice<SpeedId>
        legend="Vitesse d’animation"
        name="speed"
        value={settings.speed}
        options={['slow', 'normal', 'fast']}
        labels={SPEED_LABEL}
        onChange={(speed) => saveSettings({ speed })}
      />
      <p className="text-sm text-zinc-500">
        Enregistré automatiquement sur cet appareil. Tu peux aussi changer ces réglages pendant un
        match.
      </p>
    </div>
  );
}
