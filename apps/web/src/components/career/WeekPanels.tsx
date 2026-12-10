'use client';

import {
  INTENSITY_LABEL,
  MATCH_DAY,
  POSITION_ATTRIBUTES,
  SESSION_LABEL,
  TALK_HINT,
  TALK_LABEL,
  TRAINING_ATTRIBUTES,
  TRAINING_LABEL,
  WEEKDAYS,
  currentWeek,
  inPreseason,
  dayDate,
  weeklyLoad,
} from '@vbm/game';
import type {
  Career,
  Session,
  SessionKind,
  TechnicalFocus,
  TrainingIntensity,
  TrainingTalk,
  WeekSchedule,
} from '@vbm/game';
import type { Team } from '@vbm/engine';
import { ROLE_SHORT } from '@/components/match/labels';
import { Gauge } from './TeamPanels';

const card = 'flex flex-col gap-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800';
const select =
  'rounded border border-zinc-300 bg-transparent px-2 py-1 text-sm dark:border-zinc-700';

const ATTRIBUTE_LABEL: Record<string, string> = {
  servePower: 'service',
  serveAccuracy: 'précision au service',
  reception: 'réception',
  setting: 'passe',
  attack: 'attaque',
  block: 'contre',
  dig: 'défense',
  forearmPass: 'manchette',
  jump: 'détente',
  speed: 'vitesse',
  stamina: 'endurance',
  strength: 'force',
  decisions: 'décisions',
  gameReading: 'lecture du jeu',
};

const dateFormat = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const shortFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

/** « lundi 20 septembre 2027 ». */
export const formatDay = (date: Date) => dateFormat.format(date);

/** Libellé court d'une séance, pour le calendrier de la semaine. */
function sessionShort(session: Session | null | undefined): string {
  if (!session) return 'Repos';
  if (session.kind === 'technical') return TRAINING_LABEL[session.focus ?? 'position'];
  return SESSION_LABEL[session.kind];
}

/** La semaine en cours : séances du lundi au vendredi, match le samedi, repos le dimanche. */
export function WeekStrip({ career, hasMatch }: { career: Career; hasMatch: boolean }) {
  const { season, schedule, day } = career;
  return (
    <ol className="grid grid-cols-7 gap-1 text-center text-xs">
      {WEEKDAYS.map((label, i) => {
        const date = dayDate(season.year, currentWeek(career), i);
        const content =
          i < MATCH_DAY
            ? sessionShort(schedule.sessions[i])
            : i === MATCH_DAY
              ? hasMatch
                ? 'Match'
                : inPreseason(career)
                  ? 'Repos'
                  : '—'
              : 'Repos';
        const session = i < MATCH_DAY ? schedule.sessions[i] : null;
        return (
          <li
            key={label}
            aria-current={i === day ? 'date' : undefined}
            className={`flex flex-col gap-0.5 rounded border px-1 py-1.5 ${
              i === day
                ? 'border-orange-500 bg-orange-50 dark:bg-orange-950'
                : i < day
                  ? 'border-transparent text-zinc-400'
                  : 'border-zinc-200 dark:border-zinc-800'
            }`}
          >
            <span className="font-medium capitalize">{label.slice(0, 3)}</span>
            <span className="text-zinc-500">{shortFormat.format(date)}</span>
            <span
              className={`truncate ${i === MATCH_DAY && hasMatch ? 'font-semibold text-orange-700 dark:text-orange-400' : ''}`}
            >
              {content}
            </span>
            {session && session.kind !== 'video' && session.kind !== 'recovery' && (
              <span className="text-zinc-500">
                {INTENSITY_LABEL[session.intensity].toLowerCase()}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

type SlotChoice = 'none' | SessionKind;
const FOCUSES = Object.keys(TRAINING_LABEL) as TechnicalFocus[];

/** Ce que travaille une séance, en clair. */
function sessionDetail(session: Session): string {
  switch (session.kind) {
    case 'technical':
      return session.focus && session.focus !== 'position'
        ? TRAINING_ATTRIBUTES[session.focus].map((a) => ATTRIBUTE_LABEL[a]).join(', ')
        : `chacun son poste (${Object.entries(POSITION_ATTRIBUTES)
            .filter(([role]) => role !== 'libero')
            .map(
              ([role, attrs]) =>
                `${ROLE_SHORT[role as keyof typeof ROLE_SHORT]} : ${attrs.map((a) => ATTRIBUTE_LABEL[a]).join(' et ')}`,
            )
            .join(' ; ')})`;
    case 'physical':
      return TRAINING_ATTRIBUTES.physical.map((a) => ATTRIBUTE_LABEL[a]).join(', ');
    case 'video':
      return 'lecture du jeu et décisions, un peu de forme, sans fatigue';
    case 'recovery':
      return 'la fatigue retombe plus vite';
  }
}

/** Planning de la semaine type, discours d'entraînement et dispenses. */
export function WeekPlanner({
  team,
  schedule,
  excused,
  onChange,
  onExcuse,
}: {
  team: Team;
  schedule: WeekSchedule;
  excused: readonly string[];
  onChange: (schedule: WeekSchedule) => void;
  onExcuse: (playerId: string, excused: boolean) => void;
}) {
  const setSession = (i: number, session: Session | null) =>
    onChange({ ...schedule, sessions: schedule.sessions.map((s, j) => (j === i ? session : s)) });
  const choose = (i: number, choice: SlotChoice) => {
    const current = schedule.sessions[i];
    const intensity = current?.intensity ?? 'normal';
    if (choice === 'none') setSession(i, null);
    else if (choice === 'technical')
      setSession(i, { kind: 'technical', focus: current?.focus ?? 'reception', intensity });
    else if (choice === 'physical') setSession(i, { kind: 'physical', intensity });
    else setSession(i, { kind: choice, intensity: 'light' });
  };
  const load = weeklyLoad(schedule);
  const sessions = schedule.sessions.filter(Boolean).length;

  return (
    <div className="flex flex-col gap-6">
      <section className={card}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-medium">Semaine d’entraînement</h2>
          <span className="text-sm text-zinc-500">
            {sessions} séance{sessions > 1 ? 's' : ''} · charge {load.label}
          </span>
        </div>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Elle se répète chaque semaine jusqu’à ce que tu la changes. Plus de séances et plus
          d’intensité font progresser plus vite, mais fatiguent et exposent aux blessures.
        </p>
        <ul className="flex flex-col divide-y divide-zinc-100 dark:divide-zinc-900">
          {schedule.sessions.map((session, i) => (
            <li key={WEEKDAYS[i]} className="flex flex-wrap items-center gap-2 py-2 text-sm">
              <span className="w-20 font-medium capitalize">{WEEKDAYS[i]}</span>
              <select
                aria-label={`Séance du ${WEEKDAYS[i]}`}
                className={select}
                value={session?.kind ?? 'none'}
                onChange={(e) => choose(i, e.target.value as SlotChoice)}
              >
                <option value="none">Repos</option>
                <option value="technical">Technique</option>
                <option value="physical">Physique</option>
                <option value="video">Vidéo</option>
                <option value="recovery">Récupération</option>
              </select>
              {session?.kind === 'technical' && (
                <select
                  aria-label={`Thème du ${WEEKDAYS[i]}`}
                  className={select}
                  value={session.focus ?? 'position'}
                  onChange={(e) =>
                    setSession(i, { ...session, focus: e.target.value as TechnicalFocus })
                  }
                >
                  {FOCUSES.map((f) => (
                    <option key={f} value={f}>
                      {TRAINING_LABEL[f]}
                    </option>
                  ))}
                </select>
              )}
              {(session?.kind === 'technical' || session?.kind === 'physical') && (
                <select
                  aria-label={`Intensité du ${WEEKDAYS[i]}`}
                  className={select}
                  value={session.intensity}
                  onChange={(e) =>
                    setSession(i, { ...session, intensity: e.target.value as TrainingIntensity })
                  }
                >
                  {(Object.keys(INTENSITY_LABEL) as TrainingIntensity[]).map((x) => (
                    <option key={x} value={x}>
                      {INTENSITY_LABEL[x]}
                    </option>
                  ))}
                </select>
              )}
              {session && (
                <span className="basis-full text-xs text-zinc-500 sm:basis-auto">
                  {sessionDetail(session)}
                </span>
              )}
            </li>
          ))}
          <li className="flex gap-2 py-2 text-sm text-zinc-500">
            <span className="w-20 font-medium">Samedi</span> Match
          </li>
          <li className="flex gap-2 py-2 text-sm text-zinc-500">
            <span className="w-20 font-medium">Dimanche</span> Repos
          </li>
        </ul>
      </section>

      <section className={card}>
        <h2 className="font-medium">Discours d’entraînement</h2>
        <div className="grid gap-2 sm:grid-cols-3">
          {(Object.keys(TALK_LABEL) as TrainingTalk[]).map((t) => (
            <label
              key={t}
              className={`flex cursor-pointer flex-col gap-1 rounded-lg border p-3 text-sm ${
                schedule.talk === t
                  ? 'border-orange-500 bg-orange-50 dark:bg-orange-950'
                  : 'border-zinc-200 dark:border-zinc-800'
              }`}
            >
              <span className="flex items-center gap-2 font-medium">
                <input
                  type="radio"
                  name="training-talk"
                  checked={schedule.talk === t}
                  onChange={() => onChange({ ...schedule, talk: t })}
                />
                {TALK_LABEL[t]}
              </span>
              <span className="text-zinc-600 dark:text-zinc-400">{TALK_HINT[t]}</span>
            </label>
          ))}
        </div>
      </section>

      <section className={card}>
        <h2 className="font-medium">Dispenses</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Un joueur dispensé ne s’entraîne pas : il récupère, ne progresse pas et ne risque pas de
          se blesser à l’entraînement. Il reste disponible pour le match.
        </p>
        <ul className="grid gap-1 sm:grid-cols-2">
          {team.players.map((p) => (
            <li key={p.id}>
              <label className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-zinc-50 dark:hover:bg-zinc-900">
                <input
                  type="checkbox"
                  checked={excused.includes(p.id)}
                  disabled={!!p.injury}
                  onChange={(e) => onExcuse(p.id, e.target.checked)}
                />
                <span className="w-6 text-xs text-zinc-500">{ROLE_SHORT[p.role]}</span>
                <span className="flex-1">
                  {p.name}
                  {p.injury && <span className="ml-1 text-xs text-red-700">blessé</span>}
                </span>
                <span title="Fatigue">
                  <Gauge value={p.condition?.fatigue ?? 0} max={100} invert />
                </span>
              </label>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
