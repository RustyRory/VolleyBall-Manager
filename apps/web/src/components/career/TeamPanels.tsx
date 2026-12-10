'use client';

import { useState } from 'react';
import { MatchRuleError, overallRating } from '@vbm/engine';
import type {
  AttackDistribution,
  GameSystem,
  Player,
  ReceptionScheme,
  Role,
  ServeType,
  Tactic,
  Team,
  Tempo,
} from '@vbm/engine';
import {
  INTENSITY_LABEL,
  TRAINING_ATTRIBUTES,
  TRAINING_LABEL,
  autoLineup,
  teamRating,
} from '@vbm/game';
import type { TrainingFocus, TrainingIntensity, TrainingPlan, WeekReport } from '@vbm/game';
import { ROLE_LABEL, ROLE_SHORT } from '@/components/match/labels';

const card = 'flex flex-col gap-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800';
const select =
  'rounded border border-zinc-300 bg-transparent px-2 py-1 text-sm dark:border-zinc-700';

const ATTRIBUTE_LABEL: Record<string, string> = {
  servePower: 'Service puissance',
  serveAccuracy: 'Service précision',
  reception: 'Réception',
  setting: 'Passe',
  attack: 'Attaque',
  block: 'Contre',
  dig: 'Défense',
  forearmPass: 'Manchette',
  jump: 'Détente',
  speed: 'Vitesse',
  stamina: 'Endurance',
  strength: 'Force',
  decisions: 'Décisions',
  gameReading: 'Lecture du jeu',
};

/** Barre d'état de 0 à 100 %. */
function Gauge({ value, max, invert = false }: { value: number; max: number; invert?: boolean }) {
  const ratio = Math.max(0, Math.min(1, value / max));
  const good = invert ? 1 - ratio : ratio;
  const color = good > 0.6 ? 'bg-emerald-500' : good > 0.35 ? 'bg-amber-500' : 'bg-red-500';
  return (
    <span
      title={`${Math.round(value)} / ${max}`}
      className="inline-block h-2 w-14 overflow-hidden rounded bg-zinc-200 dark:bg-zinc-800"
    >
      <span className={`block h-full ${color}`} style={{ width: `${ratio * 100}%` }} />
    </span>
  );
}

/** Potentiel, et marge restante quand elle est nette. */
function Potential({ player, role }: { player: Player; role: Role }) {
  if (player.potential === undefined) return <>–</>;
  const room = player.potential - overallRating(player, role);
  return (
    <>
      {player.potential.toFixed(1)}
      {room >= 0.5 && <span className="ml-1 text-xs text-emerald-600">+{room.toFixed(1)}</span>}
    </>
  );
}

/** Nouvelles de la semaine : blessures, retours, changements de composition, infirmerie. */
export function MedicalReport({ team, week }: { team: Team; week: WeekReport | undefined }) {
  const name = (id: string) => team.players.find((p) => p.id === id)?.name ?? id;
  const injured = team.players.filter((p) => p.injury);
  const news = [
    ...(week?.injured ?? []).map(
      (i) =>
        `${i.name} s’est blessé : ${i.label.toLowerCase()}, ${i.weeks} semaine${i.weeks > 1 ? 's' : ''} d’absence.`,
    ),
    ...(week?.recovered ?? []).map((r) => `${r.name} est de retour.`),
    ...(week?.replaced ?? []).map(
      (r) =>
        `${name(r.in)} remplace ${name(r.out)} dans la composition (${ROLE_LABEL[r.role].toLowerCase()}).`,
    ),
  ];
  if (!news.length && !injured.length) return null;
  return (
    <section className={`${card} border-amber-300 dark:border-amber-800`}>
      <h2 className="font-medium">Infirmerie</h2>
      {news.length > 0 && (
        <ul className="list-inside list-disc text-sm">
          {news.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      {injured.length > 0 && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Indisponibles :{' '}
          {injured
            .map((p) => `${p.name} (${p.injury!.label.toLowerCase()}, ${p.injury!.weeks} sem.)`)
            .join(', ')}
          .
        </p>
      )}
    </section>
  );
}

export function SquadTable({ team }: { team: Team }) {
  const { startingSix, libero, roles = {} } = team.tactic;
  const lineup = new Set([...startingSix, ...(libero ? [libero] : [])]);
  const sorted = [...team.players].sort(
    (a, b) =>
      Number(lineup.has(b.id)) - Number(lineup.has(a.id)) || overallRating(b) - overallRating(a),
  );
  return (
    <section className={`${card} overflow-x-auto`}>
      <h2 className="font-medium">
        Effectif{' '}
        <span className="text-sm font-normal text-zinc-500">
          · note de la composition {teamRating(team).toFixed(1)}
        </span>
      </h2>
      <table className="w-full text-sm tabular-nums">
        <thead className="text-left text-xs text-zinc-500">
          <tr>
            <th className="py-1 pr-2 font-normal">Joueur</th>
            <th className="px-1 font-normal">Poste</th>
            <th className="px-1 font-normal" title="Note globale au poste">
              Note
            </th>
            <th className="px-1 font-normal">Âge</th>
            <th className="px-1 font-normal" title="Note maximale que le joueur peut atteindre">
              Potentiel
            </th>
            <th className="px-1 font-normal">Taille</th>
            <th className="px-1 font-normal">Forme</th>
            <th className="px-1 font-normal">Fatigue</th>
            <th className="px-1 font-normal">Moral</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((p) => {
            const c = p.condition ?? { form: 10, fatigue: 0, morale: 10 };
            const role = roles[p.id] ?? p.role;
            return (
              <tr
                key={p.id}
                className={`border-t border-zinc-100 dark:border-zinc-900 ${lineup.has(p.id) ? 'font-medium' : 'text-zinc-500'}`}
              >
                <td className="py-1 pr-2">
                  {p.name}
                  {p.injury && (
                    <span
                      className="ml-1 rounded bg-red-100 px-1 text-xs text-red-700 dark:bg-red-950 dark:text-red-300"
                      title={`${p.injury.label}, encore ${p.injury.weeks} semaine${p.injury.weeks > 1 ? 's' : ''}`}
                    >
                      blessé · {p.injury.weeks} sem.
                    </span>
                  )}
                  {lineup.has(p.id) && (
                    <span className="ml-1 text-xs text-orange-600" title="Dans la composition">
                      ●
                    </span>
                  )}
                </td>
                <td
                  className="px-1"
                  title={[
                    ROLE_LABEL[role],
                    ...(p.secondaryRoles ?? []).map((r) => ROLE_LABEL[r]),
                  ].join(', dépanne en ')}
                >
                  {ROLE_SHORT[role]}
                  {p.secondaryRoles?.length ? (
                    <span className="text-xs text-zinc-500">
                      {' '}
                      / {p.secondaryRoles.map((r) => ROLE_SHORT[r]).join(', ')}
                    </span>
                  ) : null}
                </td>
                <td className="px-1">{overallRating(p, role).toFixed(1)}</td>
                <td className="px-1">{p.age ?? '–'}</td>
                <td className="px-1">
                  <Potential player={p} role={role} />
                </td>
                <td className="px-1">{p.attributes.height}</td>
                <td className="px-1">
                  <Gauge value={c.form} max={20} />
                </td>
                <td className="px-1">
                  <Gauge value={c.fatigue} max={100} invert />
                </td>
                <td className="px-1">
                  <Gauge value={c.morale} max={20} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

const SYSTEMS: { value: GameSystem; label: string }[] = [
  { value: '5-1', label: '5-1 (un passeur, un pointu)' },
  { value: '6-2', label: '6-2 (le passeur arrière passe)' },
  { value: '4-2', label: '4-2 (le passeur avant passe)' },
];
const SERVES: { value: ServeType | 'auto'; label: string }[] = [
  { value: 'auto', label: 'Au choix du serveur' },
  { value: 'jump', label: 'Smashé (risqué, puissant)' },
  { value: 'float', label: 'Flottant' },
  { value: 'safe', label: 'Assuré' },
];
const TEMPOS: { value: Tempo; label: string }[] = [
  { value: 'fast', label: 'Rapide' },
  { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'Haut' },
];
const POSITIONS = [
  '1 · arrière droit (service)',
  '2 · avant droit',
  '3 · avant centre',
  '4 · avant gauche',
  '5 · arrière gauche',
  '6 · arrière centre',
];
const PLAYABLE_ROLES: Role[] = ['setter', 'outside', 'middle', 'opposite'];

/** Éditeur de tactique : système, six de départ, libéro, consignes de service, réception et attaque. */
export function TacticEditor({
  team,
  onSave,
}: {
  team: Team;
  /** Retourne un message d'erreur si la tactique est refusée. */
  onSave: (tactic: Tactic) => string | undefined;
}) {
  const [tactic, setTactic] = useState<Tactic>(team.tactic);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const roles = tactic.roles ?? {};
  const player = (id: string): Player | undefined => team.players.find((p) => p.id === id);
  const label = (p: Player) =>
    `${p.name} (${ROLE_SHORT[p.role]}, ${overallRating(p).toFixed(1)})${p.injury ? ' · blessé' : ''}`;
  const set = (patch: Partial<Tactic>) => {
    setTactic((t) => ({ ...t, ...patch }));
    setMessage(null);
  };
  const setSlot = (index: number, id: string) => {
    const previous = tactic.startingSix[index]!;
    const six = tactic.startingSix.map((x, i) =>
      i === index ? id : x,
    ) as unknown as Tactic['startingSix'];
    const nextRoles = { ...roles };
    nextRoles[id] = nextRoles[previous] ?? player(id)?.role ?? 'outside';
    if (nextRoles[id] === 'libero') nextRoles[id] = 'outside';
    delete nextRoles[previous];
    const liberoReplaces = (tactic.liberoReplaces ?? []).map((x) => (x === previous ? id : x));
    set({ startingSix: six, roles: nextRoles, liberoReplaces });
  };
  const dist = tactic.attackDistribution;
  const warnings = lineupWarnings(tactic, (id) => roles[id] ?? player(id)?.role ?? 'outside');
  const setDist = (key: keyof AttackDistribution, value: number) =>
    set({ attackDistribution: { ...dist, [key]: value } });

  return (
    <section className={card}>
      <h2 className="font-medium">Tactique</h2>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">
          Système
          <select
            className={select}
            value={tactic.system}
            onChange={(e) => set({ system: e.target.value as GameSystem })}
          >
            {SYSTEMS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="rounded border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
          onClick={() => set(autoLineup(team, tactic.system))}
        >
          Composition automatique
        </button>
      </div>

      <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="mb-1 text-sm font-medium">Six de départ (rotation de départ)</legend>
        {tactic.startingSix.map((id, i) => (
          <div key={i} className="flex flex-col gap-1 text-sm">
            <span className="text-xs text-zinc-500">Position {POSITIONS[i]}</span>
            <div className="flex gap-1">
              <select
                aria-label={`Joueur en position ${i + 1}`}
                className={`${select} min-w-0 flex-1`}
                value={id}
                onChange={(e) => setSlot(i, e.target.value)}
              >
                {team.players
                  .filter(
                    (p) =>
                      p.id === id || (p.id !== tactic.libero && !tactic.startingSix.includes(p.id)),
                  )
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {label(p)}
                    </option>
                  ))}
              </select>
              <select
                aria-label={`Poste joué en position ${i + 1}`}
                className={select}
                value={roles[id] ?? player(id)?.role ?? 'outside'}
                onChange={(e) => set({ roles: { ...roles, [id]: e.target.value as Role } })}
              >
                {PLAYABLE_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_SHORT[r]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ))}
      </fieldset>

      <div className="flex flex-wrap gap-3">
        <label className="flex flex-col gap-1 text-sm">
          Libéro
          <select
            className={select}
            value={tactic.libero ?? ''}
            onChange={(e) => {
              const { libero: _libero, liberoReplaces, ...rest } = tactic;
              void _libero;
              setTactic(
                e.target.value
                  ? {
                      ...rest,
                      libero: e.target.value,
                      liberoReplaces:
                        liberoReplaces ??
                        tactic.startingSix.filter(
                          (id) => (roles[id] ?? player(id)?.role) === 'middle',
                        ),
                    }
                  : rest,
              );
              setMessage(null);
            }}
          >
            <option value="">Sans libéro</option>
            {team.players
              .filter((p) => !tactic.startingSix.includes(p.id))
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {label(p)}
                </option>
              ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Service
          <select
            className={select}
            value={tactic.serveType}
            onChange={(e) => set({ serveType: e.target.value as ServeType | 'auto' })}
          >
            {SERVES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Cible du service
          <select
            className={select}
            value={tactic.serveTarget.kind === 'weakest' ? 'weakest' : 'spread'}
            onChange={(e) =>
              set({ serveTarget: { kind: e.target.value === 'weakest' ? 'weakest' : 'spread' } })
            }
          >
            <option value="spread">Répartie</option>
            <option value="weakest">Le réceptionneur le plus faible</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Réception
          <select
            className={select}
            value={tactic.receptionScheme}
            onChange={(e) => set({ receptionScheme: Number(e.target.value) as ReceptionScheme })}
          >
            <option value={2}>À 2 (libère un attaquant)</option>
            <option value={3}>À 3 (standard)</option>
            <option value={4}>À 4 (sécurise)</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Tempo des passes
          <select
            className={select}
            value={tactic.tempo}
            onChange={(e) => set({ tempo: e.target.value as Tempo })}
          >
            {TEMPOS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <fieldset className="flex flex-col gap-2 text-sm">
        <legend className="mb-1 font-medium">Répartition des attaques</legend>
        {(
          [
            ['outside', 'Ailes (réceptionneurs-attaquants)'],
            ['middle', 'Centre'],
            ['opposite', 'Pointu'],
            ['back', 'Attaque arrière'],
          ] as const
        ).map(([key, text]) => (
          <label key={key} className="flex items-center gap-2">
            <span className="w-56">{text}</span>
            <input
              type="range"
              min={0}
              max={6}
              value={dist[key]}
              onChange={(e) => setDist(key, Number(e.target.value))}
            />
            <span className="w-6 tabular-nums">{dist[key]}</span>
          </label>
        ))}
      </fieldset>

      {warnings.length > 0 && (
        <ul className="list-inside list-disc text-sm text-amber-700">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="rounded bg-orange-600 px-4 py-2 font-medium text-white hover:bg-orange-700"
          onClick={() => {
            const total = dist.outside + dist.middle + dist.opposite + dist.back;
            if (total <= 0) {
              setMessage({
                ok: false,
                text: 'La répartition des attaques ne peut pas être nulle.',
              });
              return;
            }
            const error = onSave(tactic);
            setMessage(
              error ? { ok: false, text: error } : { ok: true, text: 'Tactique enregistrée.' },
            );
          }}
        >
          Enregistrer la tactique
        </button>
        {message && (
          <span
            role="status"
            className={`text-sm ${message.ok ? 'text-emerald-700' : 'text-red-700'}`}
          >
            {message.text}
          </span>
        )}
      </div>
    </section>
  );
}

/** Incohérences jouables mais pénalisantes : le moteur les accepte, on prévient l'entraîneur. */
function lineupWarnings(tactic: Tactic, roleOf: (id: string) => Role): string[] {
  const count = (role: Role) => tactic.startingSix.filter((id) => roleOf(id) === role).length;
  const setters = count('setter');
  const warnings: string[] = [];
  if (setters === 0) warnings.push('Aucun passeur dans le six : le meilleur passeur improvisera.');
  if (tactic.system !== '5-1' && setters < 2)
    warnings.push(`Le ${tactic.system} demande deux passeurs dans le six.`);
  if (setters === 2) {
    const [a, b] = tactic.startingSix.flatMap((id, i) => (roleOf(id) === 'setter' ? [i] : []));
    if (b! - a! !== 3)
      warnings.push('Deux passeurs doivent être opposés (positions 1 et 4, 2 et 5 ou 3 et 6).');
  }
  if (!tactic.libero) warnings.push('Sans libéro, la réception est moins solide.');
  return warnings;
}

/** Garde la logique de validation de la tactique côté jeu, et renvoie un message lisible. */
export function tacticError(error: unknown): string {
  return error instanceof MatchRuleError ? error.message : 'Tactique invalide.';
}

export function TrainingPanel({
  plan,
  onChange,
}: {
  plan: TrainingPlan;
  onChange: (plan: TrainingPlan) => void;
}) {
  const focuses = Object.keys(TRAINING_LABEL) as TrainingFocus[];
  const intensities = Object.keys(INTENSITY_LABEL) as TrainingIntensity[];
  return (
    <section className={card}>
      <h2 className="font-medium">Entraînement de la semaine</h2>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Appliqué après chaque journée. Un thème fait progresser ses attributs, plus lentement près
        du maximum ; l’intensité accélère la progression mais fatigue, et la fatigue pèse sur les
        matchs.
      </p>
      <fieldset className="grid gap-2 sm:grid-cols-4">
        <legend className="mb-1 text-sm font-medium">Thème</legend>
        {focuses.map((f) => (
          <label key={f} className="flex items-start gap-2 text-sm">
            <input
              type="radio"
              name="focus"
              checked={plan.focus === f}
              onChange={() => onChange({ ...plan, focus: f })}
            />
            <span>
              {TRAINING_LABEL[f]}
              <span className="block text-xs text-zinc-500">
                {f === 'rest'
                  ? 'Récupération'
                  : TRAINING_ATTRIBUTES[f].map((a) => ATTRIBUTE_LABEL[a] ?? a).join(', ')}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      <fieldset className="flex flex-wrap gap-4">
        <legend className="mb-1 text-sm font-medium">Intensité</legend>
        {intensities.map((i) => (
          <label key={i} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="intensity"
              checked={plan.intensity === i}
              disabled={plan.focus === 'rest'}
              onChange={() => onChange({ ...plan, intensity: i })}
            />
            {INTENSITY_LABEL[i]}
          </label>
        ))}
      </fieldset>
    </section>
  );
}
