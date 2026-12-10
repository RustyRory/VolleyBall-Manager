import type { Attributes, Player, Rng, Role, Team } from '@vbm/engine';
import { NEUTRAL_CONDITION, TRAINING_ATTRIBUTES, growthFactor } from './squad';
import type { TechnicalFocus, TrainingIntensity } from './squad';
import { clamp, gaussian } from './world';

/**
 * Semaine du club, jour par jour : séances du lundi au vendredi, match le samedi, repos le
 * dimanche. Chaque séance fait progresser et fatigue ; la fatigue retombe un peu chaque jour.
 */

/** Jours de la semaine, du lundi (0) au dimanche (6). Les séances vont du lundi au vendredi. */
export const WEEKDAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
export const MATCH_DAY = 5;

export type SessionKind = 'technical' | 'physical' | 'video' | 'recovery';

export interface Session {
  kind: SessionKind;
  /** Thème d'une séance technique ; « position » : chacun travaille son poste. */
  focus?: TechnicalFocus;
  intensity: TrainingIntensity;
}

/** Discours de début de semaine, à l'entraînement. */
export type TrainingTalk = 'none' | 'encourage' | 'demand';

export interface WeekSchedule {
  /** Séances du lundi au vendredi (5 cases, null = pas d'entraînement). */
  sessions: (Session | null)[];
  talk: TrainingTalk;
}

export const SESSION_LABEL: Record<SessionKind, string> = {
  technical: 'Technique',
  physical: 'Physique',
  video: 'Vidéo',
  recovery: 'Récupération',
};

export const TALK_LABEL: Record<TrainingTalk, string> = {
  none: 'Pas de discours',
  encourage: 'Encourager',
  demand: 'Exiger plus',
};
export const TALK_HINT: Record<TrainingTalk, string> = {
  none: 'La semaine suit son cours.',
  encourage: 'Le moral monte en début de semaine.',
  demand: 'Les séances rapportent 15 % de plus, le moral baisse un peu.',
};

/** Deux soirs d'entraînement et une séance vidéo : le rythme d'un club amateur. */
export const DEFAULT_SCHEDULE: WeekSchedule = {
  sessions: [
    null,
    { kind: 'technical', focus: 'reception', intensity: 'normal' },
    null,
    { kind: 'technical', focus: 'attack', intensity: 'normal' },
    { kind: 'video', intensity: 'light' },
  ],
  talk: 'none',
};

/** Attributs travaillés à son poste, en séance « par poste ». */
export const POSITION_ATTRIBUTES: Record<Role, readonly (keyof Attributes)[]> = {
  setter: ['setting', 'decisions'],
  outside: ['reception', 'attack'],
  middle: ['block', 'attack'],
  opposite: ['attack', 'servePower'],
  libero: ['reception', 'dig'],
};

const VIDEO_ATTRIBUTES: readonly (keyof Attributes)[] = ['gameReading', 'decisions'];

/** Gain par séance sur un attribut travaillé, à intensité normale. */
export const SESSION_GAIN = 0.035;
const INTENSITY_GAIN: Record<TrainingIntensity, number> = { light: 0.6, normal: 1, intense: 1.45 };
/** Fatigue d'une séance. */
export const SESSION_LOAD: Record<TrainingIntensity, number> = { light: 4, normal: 8, intense: 14 };
/** Risque de blessure d'une séance, rapporté à une semaine normale de deux séances. */
const SESSION_RISK: Record<TrainingIntensity, number> = { light: 0.25, normal: 0.5, intense: 0.9 };
/** La fatigue retombe chaque jour (environ 0,4 sur une semaine). */
export const DAILY_RECOVERY = 0.88;
/** Fatigue d'un match pour un titulaire. */
export const MATCH_LOAD = 15;

const round2 = (x: number) => Math.round(x * 100) / 100;

/** Attributs travaillés par un joueur pendant une séance. */
export function sessionAttributes(session: Session, player: Player): readonly (keyof Attributes)[] {
  switch (session.kind) {
    case 'technical':
      return session.focus === 'position' || !session.focus
        ? POSITION_ATTRIBUTES[player.role]
        : TRAINING_ATTRIBUTES[session.focus];
    case 'physical':
      return TRAINING_ATTRIBUTES.physical;
    case 'video':
      return VIDEO_ATTRIBUTES;
    case 'recovery':
      return [];
  }
}

export interface DayInput {
  session: Session | null;
  /** Joueurs dispensés d'entraînement. */
  excused: ReadonlySet<string>;
  talk: TrainingTalk;
  /** Lundi : le discours de la semaine s'applique. */
  weekStart: boolean;
}

/**
 * Un jour d'entraînement. Tout le monde récupère un peu ; les joueurs valides et non dispensés
 * suivent la séance du jour : progression (plus lente près du maximum et du potentiel, avec la
 * fatigue) et charge selon l'intensité.
 */
export function trainDay(
  rng: Rng,
  team: Team,
  { session, excused, talk, weekStart }: DayInput,
): Team {
  const players = team.players.map((player): Player => {
    const c = player.condition ?? NEUTRAL_CONDITION;
    let { form, fatigue, morale } = c;
    fatigue *= DAILY_RECOVERY;
    if (weekStart && talk === 'encourage') morale += 0.8;
    if (weekStart && talk === 'demand') morale -= 0.4;
    const attributes = { ...player.attributes };
    const trains = session && !player.injury && !excused.has(player.id);
    if (trains) {
      const video = session.kind === 'video';
      const intensity = video ? 0.5 : INTENSITY_GAIN[session.intensity];
      const bonus = talk === 'demand' ? 1.15 : 1;
      const growth = growthFactor(player);
      for (const key of sessionAttributes(session, player)) {
        const value = attributes[key];
        const headroom = clamp((20 - value) / 10, 0.1, 1);
        const gain = SESSION_GAIN * intensity * bonus * headroom * (1 - fatigue / 200) * growth;
        attributes[key] = round2(clamp(value + gain * (0.6 + 0.8 * rng.next()), 1, 20));
      }
      if (session.kind === 'recovery') fatigue *= 0.7;
      else if (video) form += 0.3;
      else {
        // L'endurance limite la fatigue de la séance.
        const stamina = clamp(1.25 - attributes.stamina / 40, 0.75, 1.25);
        fatigue += SESSION_LOAD[session.intensity] * stamina;
        if (session.intensity === 'intense') form += 0.15;
      }
    }
    return {
      ...player,
      attributes,
      condition: {
        form: round2(clamp(form, 1, 20)),
        fatigue: round2(clamp(fatigue, 0, 100)),
        morale: round2(clamp(morale, 1, 20)),
      },
    };
  });
  return { ...team, players };
}

/**
 * Le week-end : la charge du match pour ceux qui ont joué, deux jours de récupération, puis la
 * forme et le moral qui reviennent vers la normale (le moral suit le résultat).
 */
export function weekend(
  rng: Rng,
  team: Team,
  { played, won }: { played: ReadonlySet<string>; won: boolean | undefined },
): Team {
  const players = team.players.map((player): Player => {
    const c = player.condition ?? NEUTRAL_CONDITION;
    const stamina = clamp(1.25 - player.attributes.stamina / 40, 0.75, 1.25);
    const load = played.has(player.id) ? MATCH_LOAD * stamina : 0;
    const fatigue = clamp((c.fatigue * DAILY_RECOVERY + load) * DAILY_RECOVERY, 0, 100);
    const form = clamp(
      c.form + 0.3 * (10 - c.form) + gaussian(rng, 0, 0.8) - (fatigue > 60 ? 0.8 : 0),
      1,
      20,
    );
    const morale = clamp(
      c.morale + 0.2 * (10 - c.morale) + (won === undefined ? 0 : won ? 1 : -1),
      1,
      20,
    );
    return {
      ...player,
      condition: { form: round2(form), fatigue: round2(fatigue), morale: round2(morale) },
    };
  });
  return { ...team, players };
}

/** Risque de blessure à l'entraînement sur la semaine, pour un joueur (1 = semaine normale). */
export function trainingRisk(schedule: WeekSchedule, excused: boolean): number {
  if (excused) return 0;
  return schedule.sessions.reduce(
    (risk, s) =>
      risk +
      (s && (s.kind === 'technical' || s.kind === 'physical') ? SESSION_RISK[s.intensity] : 0),
    0,
  );
}

/** Charge de la semaine pour l'affichage : fatigue apportée par les séances. */
export function weeklyLoad(schedule: WeekSchedule): { load: number; label: string } {
  const load = schedule.sessions.reduce(
    (sum, s) =>
      sum +
      (s && (s.kind === 'technical' || s.kind === 'physical') ? SESSION_LOAD[s.intensity] : 0),
    0,
  );
  const label =
    load <= 10 ? 'légère' : load <= 24 ? 'modérée' : load <= 36 ? 'élevée' : 'très élevée';
  return { load, label };
}

/** Premier samedi de la saison : le dernier week-end de septembre. */
export function seasonStart(year: number): Date {
  const date = new Date(Date.UTC(year, 8, 24));
  while (date.getUTCDay() !== 6) date.setUTCDate(date.getUTCDate() + 1);
  return date;
}

/** Date d'un jour de la saison : journée (à partir de 1) et jour de la semaine (0 = lundi). */
export function dayDate(year: number, round: number, day: number): Date {
  const date = seasonStart(year);
  date.setUTCDate(date.getUTCDate() + (round - 1) * 7 + (day - MATCH_DAY));
  return date;
}
