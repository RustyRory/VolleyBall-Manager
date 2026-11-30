import type { MatchEvent } from './types';

/** Statistiques d'un joueur sur un match, agrégées depuis le journal (PlayerMatchStats). */
export interface PlayerMatchStats {
  /** Points marqués : attaques gagnantes, aces et contres gagnants. */
  points: number;
  serves: number;
  aces: number;
  serveErrors: number;
  receptions: number;
  /** Réceptions de qualité 2 ou 3. */
  receptionsPositive: number;
  receptionsPerfect: number;
  receptionErrors: number;
  attacks: number;
  kills: number;
  attackErrors: number;
  attacksBlocked: number;
  /** Contres gagnants (chaque bloqueur est crédité). */
  blocks: number;
  digs: number;
}

const emptyStats = (): PlayerMatchStats => ({
  points: 0,
  serves: 0,
  aces: 0,
  serveErrors: 0,
  receptions: 0,
  receptionsPositive: 0,
  receptionsPerfect: 0,
  receptionErrors: 0,
  attacks: 0,
  kills: 0,
  attackErrors: 0,
  attacksBlocked: 0,
  blocks: 0,
  digs: 0,
});

export function playerStats(events: readonly MatchEvent[]): Record<string, PlayerMatchStats> {
  const stats: Record<string, PlayerMatchStats> = {};
  const of = (id: string) => (stats[id] ??= emptyStats());
  for (const e of events) {
    switch (e.type) {
      case 'serve': {
        const s = of(e.player);
        s.serves += 1;
        if (e.outcome === 'ace') {
          s.aces += 1;
          s.points += 1;
        } else if (e.outcome === 'error') s.serveErrors += 1;
        break;
      }
      case 'reception': {
        const s = of(e.player);
        s.receptions += 1;
        if (e.quality >= 2) s.receptionsPositive += 1;
        if (e.quality === 3) s.receptionsPerfect += 1;
        if (e.quality === 0) s.receptionErrors += 1;
        break;
      }
      case 'attack': {
        const s = of(e.player);
        s.attacks += 1;
        if (e.outcome === 'kill') {
          s.kills += 1;
          s.points += 1;
        } else if (e.outcome === 'error') s.attackErrors += 1;
        else if (e.outcome === 'blocked') s.attacksBlocked += 1;
        break;
      }
      case 'block':
        if (e.outcome === 'stuff') {
          for (const id of e.players) {
            of(id).blocks += 1;
            of(id).points += 1;
          }
        }
        break;
      case 'dig':
        of(e.player).digs += 1;
        break;
    }
  }
  return stats;
}

/** Indicateurs globaux d'un ou plusieurs matchs, pour le calibrage (section 3.3). */
export interface MatchMetrics {
  rallies: number;
  sets: number;
  /** Part des échanges gagnés par l'équipe en réception. */
  sideOutRate: number;
  aceRate: number;
  serveErrorRate: number;
  killRate: number;
  attackErrorRate: number;
  blockedRate: number;
  /** Efficacité d'attaque : (kills - fautes - contrés) / attaques. */
  attackEfficiency: number;
  perfectReceptionRate: number;
  positiveReceptionRate: number;
  attacksPerRally: number;
  pointsPerSet: number;
}

export function matchMetrics(events: readonly MatchEvent[]): MatchMetrics {
  let rallies = 0;
  let sideOuts = 0;
  let sets = 0;
  let serves = 0;
  let aces = 0;
  let serveErrors = 0;
  let attacks = 0;
  let kills = 0;
  let attackErrors = 0;
  let blocked = 0;
  let receptions = 0;
  let perfect = 0;
  let positive = 0;
  let attackTouches = 0;
  let server: string | undefined;
  for (const e of events) {
    switch (e.type) {
      case 'serve':
        serves += 1;
        server = e.team;
        if (e.outcome === 'ace') aces += 1;
        if (e.outcome === 'error') serveErrors += 1;
        break;
      case 'reception':
        if (e.quality > 0) {
          receptions += 1;
          if (e.quality >= 2) positive += 1;
          if (e.quality === 3) perfect += 1;
        }
        break;
      case 'attack':
        attacks += 1;
        if (e.outcome === 'kill') kills += 1;
        if (e.outcome === 'error') attackErrors += 1;
        if (e.outcome === 'blocked') blocked += 1;
        break;
      case 'point':
        rallies += 1;
        attackTouches += e.attacks;
        if (e.winner !== server) sideOuts += 1;
        break;
      case 'setEnd':
        sets += 1;
        break;
    }
  }
  const ratio = (a: number, b: number) => (b === 0 ? 0 : a / b);
  return {
    rallies,
    sets,
    sideOutRate: ratio(sideOuts, rallies),
    aceRate: ratio(aces, serves),
    serveErrorRate: ratio(serveErrors, serves),
    killRate: ratio(kills, attacks),
    attackErrorRate: ratio(attackErrors, attacks),
    blockedRate: ratio(blocked, attacks),
    attackEfficiency: ratio(kills - attackErrors - blocked, attacks),
    perfectReceptionRate: ratio(perfect, receptions),
    positiveReceptionRate: ratio(positive, receptions),
    attacksPerRally: ratio(attackTouches, rallies),
    pointsPerSet: ratio(rallies, sets),
  };
}
