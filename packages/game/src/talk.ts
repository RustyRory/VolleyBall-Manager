import type { Player, Rng, Team } from '@vbm/engine';
import { clamp } from './world';

/**
 * Discours d'avant-match : il joue sur la forme et le moral des joueurs le temps du match.
 * Son effet dépend du contexte (favori ou outsider) et du caractère des joueurs.
 */

export type TeamTalk = 'motivate' | 'relax' | 'demand' | 'focus';

export const TEAM_TALKS: readonly { id: TeamTalk; label: string; hint: string }[] = [
  {
    id: 'motivate',
    label: 'Motiver',
    hint: 'Gonfler le groupe à bloc. Idéal en outsider, risque l’excès de confiance en favori.',
  },
  {
    id: 'relax',
    label: 'Libérer de la pression',
    hint: 'Jouer sans peur du résultat. Rassure un groupe qui doute ou qui n’a rien à perdre.',
  },
  {
    id: 'demand',
    label: 'Se montrer exigeant',
    hint: 'Rappeler qu’on doit gagner. Efficace en favori, pèse sur le moral en outsider.',
  },
  {
    id: 'focus',
    label: 'Concentration',
    hint: 'Insister sur le plan de jeu. Effet modéré mais sûr, quel que soit l’adversaire.',
  },
];

/** Contexte du match : favori si l'équipe est nettement meilleure, outsider si l'inverse. */
export type MatchContext = 'favourite' | 'balanced' | 'underdog';

export function matchContext(own: number, opponent: number): MatchContext {
  if (own - opponent >= 0.6) return 'favourite';
  if (opponent - own >= 0.6) return 'underdog';
  return 'balanced';
}

/** Amplitude des effets : un bon discours vaut environ 2 % sur les attributs le temps du match. */
const STRENGTH = 2;

/** Effet moyen (forme, moral) de chaque discours selon le contexte, avant amplitude. */
const EFFECT: Record<TeamTalk, Record<MatchContext, { form: number; morale: number }>> = {
  motivate: {
    favourite: { form: -0.3, morale: 0.8 },
    balanced: { form: 0.6, morale: 1 },
    underdog: { form: 1, morale: 1.5 },
  },
  relax: {
    favourite: { form: -0.5, morale: 0.5 },
    balanced: { form: 0.2, morale: 1 },
    underdog: { form: 0.4, morale: 1.8 },
  },
  demand: {
    favourite: { form: 1.2, morale: 0 },
    balanced: { form: 0.6, morale: -0.4 },
    underdog: { form: 0, morale: -1.5 },
  },
  focus: {
    favourite: { form: 0.6, morale: 0.2 },
    balanced: { form: 0.6, morale: 0.2 },
    underdog: { form: 0.4, morale: 0.3 },
  },
};

export interface TalkResult {
  team: Team;
  /** Variation moyenne (forme + moral) sur l'effectif : positive si le discours a porté. */
  impact: number;
  reaction: string;
}

function reactionText(impact: number): string {
  if (impact >= 3.2) return 'Les joueurs sont gonflés à bloc.';
  if (impact >= 1.6) return 'Le discours a porté : le groupe est concentré.';
  if (impact >= 0.4) return 'Les joueurs ont écouté sans grande réaction.';
  if (impact > -1) return 'Le message est mal passé : quelques visages se ferment.';
  return 'Le vestiaire est tendu : les joueurs entrent crispés.';
}

/**
 * Applique le discours à l'effectif. Les joueurs à fort tempérament (leadership, sang-froid)
 * réagissent plus nettement, avec une part de hasard.
 */
export function applyTeamTalk(
  rng: Rng,
  team: Team,
  talk: TeamTalk,
  context: MatchContext,
): TalkResult {
  const effect = EFFECT[talk][context];
  let total = 0;
  const players = team.players.map((p): Player => {
    const c = p.condition ?? { form: 10, fatigue: 0, morale: 10 };
    const temper = STRENGTH * (0.7 + (p.attributes.leadership + p.attributes.composure) / 40);
    const noise = () => (rng.next() - 0.5) * 1.2;
    const form = effect.form * temper + noise();
    const morale = effect.morale * temper + noise();
    total += form + morale;
    return {
      ...p,
      condition: {
        ...c,
        form: Math.round(clamp(c.form + form, 1, 20) * 100) / 100,
        morale: Math.round(clamp(c.morale + morale, 1, 20) * 100) / 100,
      },
    };
  });
  const impact = Math.round((total / Math.max(1, players.length)) * 100) / 100;
  return { team: { ...team, players }, impact, reaction: reactionText(impact) };
}
