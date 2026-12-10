import type { MatchEvent, Team, TeamSide } from '@vbm/engine';

/**
 * Commentaire texte tiré du journal du moteur : une ligne par échange, plus les temps morts,
 * remplacements et fins de set. La vue 2D rejouera les mêmes événements (phase 2).
 */

export interface CommentaryLine {
  /** Clé stable pour React : position du dernier événement couvert dans le journal. */
  key: number;
  set: number;
  text: string;
  /** Équipe à l'honneur (gagnante du point, auteur du temps mort...). */
  team?: TeamSide;
  /** Score après le point, quand la ligne conclut un échange. */
  score?: { home: number; away: number };
  /** Ligne mise en avant : fin de set ou de match. */
  highlight?: boolean;
}

export interface Names {
  player: (id: string) => string;
  team: (side: TeamSide) => string;
}

export function namesFor(home: Team, away: Team): Names {
  const players = new Map<string, string>();
  for (const p of [...home.players, ...away.players]) players.set(p.id, p.name);
  return {
    player: (id) => players.get(id) ?? id,
    team: (side) => (side === 'home' ? home.name : away.name),
  };
}

const list = (ids: readonly string[], names: Names) => {
  const all = ids.map(names.player);
  if (all.length <= 1) return all.join('');
  return `${all.slice(0, -1).join(', ')} et ${all.at(-1)}`;
};

/** Décrit l'action qui a conclu un échange (le dernier événement avant `point`). */
export function describeRally(
  rally: readonly MatchEvent[],
  winner: TeamSide,
  names: Names,
): string {
  const attacks = rally.filter((e) => e.type === 'attack').length;
  const last = rally.at(-1);
  let action: string;
  switch (last?.type) {
    case 'serve':
      action =
        last.outcome === 'ace'
          ? `Ace de ${names.player(last.player)} !`
          : `Faute au service de ${names.player(last.player)}.`;
      break;
    case 'reception': {
      const serve = rally.findLast((e) => e.type === 'serve');
      const by = serve ? ` sur le service de ${names.player(serve.player)}` : '';
      action = `Réception manquée de ${names.player(last.player)}${by}.`;
      break;
    }
    case 'set':
      action = `Passe fautive de ${names.player(last.player)}.`;
      break;
    case 'attack':
      action =
        last.outcome === 'kill'
          ? `Attaque gagnante de ${names.player(last.player)}.`
          : `Faute d’attaque de ${names.player(last.player)}.`;
      break;
    case 'block': {
      if (last.outcome !== 'stuff') {
        action = `Point pour ${names.team(winner)}.`;
        break;
      }
      const attack = rally.findLast((e) => e.type === 'attack');
      const against = attack ? ` sur ${names.player(attack.player)}` : '';
      action = `Contre gagnant de ${list(last.players, names)}${against} !`;
      break;
    }
    default:
      action = `Point pour ${names.team(winner)}.`;
  }
  return attacks >= 3 ? `Long échange (${attacks} attaques). ${action}` : action;
}

/** Transforme un morceau du journal en lignes de commentaire, dans l'ordre chronologique. */
export function commentary(
  events: readonly MatchEvent[],
  names: Names,
  offset = 0,
): CommentaryLine[] {
  const lines: CommentaryLine[] = [];
  let rallyStart = 0;
  events.forEach((e, i) => {
    const key = offset + i;
    switch (e.type) {
      case 'setStart':
        lines.push({
          key,
          set: e.set,
          text: `Début du set ${e.set}, service ${names.team(e.servingTeam)}.`,
        });
        rallyStart = i + 1;
        break;
      case 'point':
        lines.push({
          key,
          set: e.set,
          team: e.winner,
          score: e.score,
          text: describeRally(
            events.slice(rallyStart, i).filter((x) => 'rally' in x && x.rally === e.rally),
            e.winner,
            names,
          ),
        });
        rallyStart = i + 1;
        break;
      case 'timeout':
        lines.push({
          key,
          set: e.set,
          team: e.team,
          text: `Temps mort ${names.team(e.team)}${
            e.talk === 'calm'
              ? ' : l’entraîneur rassure ses joueurs.'
              : e.talk === 'fire'
                ? ' : l’entraîneur secoue ses joueurs.'
                : '.'
          }`,
        });
        rallyStart = i + 1;
        break;
      case 'substitution':
        lines.push({
          key,
          set: e.set,
          team: e.team,
          text: `Remplacement ${names.team(e.team)} : ${names.player(e.in)} entre, ${names.player(e.out)} sort.`,
        });
        rallyStart = i + 1;
        break;
      case 'setEnd':
        lines.push({
          key,
          set: e.set,
          team: e.winner,
          highlight: true,
          text: `${names.team(e.winner)} remporte le set ${e.set} (${e.score.home}-${e.score.away}).`,
        });
        rallyStart = i + 1;
        break;
      case 'matchEnd':
        lines.push({
          key,
          set: 0,
          team: e.winner,
          highlight: true,
          text: `Fin du match : ${names.team(e.winner)} s’impose ${Math.max(e.sets.home, e.sets.away)}-${Math.min(e.sets.home, e.sets.away)}.`,
        });
        break;
      default:
        break;
    }
  });
  return lines;
}
