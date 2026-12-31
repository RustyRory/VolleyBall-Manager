import { generateTeam } from './generate';
import { simulateMatch } from './match';
import { createRng } from './rng';
import { matchMetrics } from './stats';
import type { MatchEvent, PlayProfile, Team } from './types';
import type { MatchMetrics } from './stats';

export interface CalibrationOptions {
  profile: PlayProfile;
  matches: number;
  seed: number;
  /** Niveau des deux équipes (identique par défaut : un match équilibré). */
  homeLevel?: number;
  awayLevel?: number;
  /** Ajuste les équipes générées avant chaque match (tactique testée, par exemple). */
  adjust?: (home: Team, away: Team) => void;
}

export interface CalibrationReport extends MatchMetrics {
  matches: number;
  homeWinRate: number;
  /** Répartition des scores en sets du point de vue du vainqueur : 3-0, 3-1, 3-2. */
  setScores: Record<'3-0' | '3-1' | '3-2', number>;
}

/**
 * Simule des matchs entre équipes générées et agrège leurs indicateurs, pour comparer
 * le moteur aux statistiques réelles (side-out, aces, efficacité d'attaque...).
 */
export function calibrate(options: CalibrationOptions): CalibrationReport {
  const { profile, matches, seed } = options;
  const rng = createRng(seed);
  const events: MatchEvent[] = [];
  let homeWins = 0;
  const setScores = { '3-0': 0, '3-1': 0, '3-2': 0 };
  const gender = () =>
    profile.gender === 'mixed' ? rng.pick(['male', 'female'] as const) : profile.gender;
  for (let i = 0; i < matches; i++) {
    const home = generateTeam(rng, {
      id: 'home',
      name: 'Domicile',
      gender: gender(),
      level: options.homeLevel ?? 12,
    });
    const away = generateTeam(rng, {
      id: 'away',
      name: 'Extérieur',
      gender: gender(),
      level: options.awayLevel ?? 12,
    });
    options.adjust?.(home, away);
    const result = simulateMatch({ home, away, profile, seed: rng.int(0, 2 ** 31) });
    if (result.winner === 'home') homeWins += 1;
    const lost = Math.min(result.sets.home, result.sets.away);
    setScores[`3-${lost}` as keyof typeof setScores] += 1;
    for (const e of result.events) events.push(e);
  }
  return { ...matchMetrics(events), matches, homeWinRate: homeWins / matches, setScores };
}
