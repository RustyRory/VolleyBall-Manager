/**
 * Types du modèle de match (document de cadrage, sections 3.1, 3.3 et 3.4).
 *
 * Toutes les données sont sérialisables (objets et tableaux simples) : un match se
 * sauvegarde, se transmet à un Web Worker et se rejoue depuis sa graine.
 */

/** Poste d'un joueur. */
export type Role = 'setter' | 'outside' | 'middle' | 'opposite' | 'libero';

export type Gender = 'male' | 'female';

/** Attributs notés de 1 à 20 (taille exceptée, en centimètres). */
export interface Attributes {
  // Technique
  servePower: number;
  serveAccuracy: number;
  reception: number;
  setting: number;
  attack: number;
  block: number;
  dig: number;
  /** Manchette : seconde touche quand le passeur n'est pas disponible. */
  forearmPass: number;
  // Physique
  /** Taille en centimètres, fixe. */
  height: number;
  jump: number;
  speed: number;
  stamina: number;
  strength: number;
  // Mental
  gameReading: number;
  composure: number;
  decisions: number;
  leadership: number;
  consistency: number;
  aggression: number;
}

/** État variable du joueur, appliqué en modificateur à tous ses attributs. */
export interface PlayerCondition {
  /** Forme, de 1 à 20 (10 = normale). */
  form: number;
  /** Fatigue, de 0 (reposé) à 100 (épuisé). */
  fatigue: number;
  /** Moral, de 1 à 20 (10 = normal). */
  morale: number;
}

export interface Player {
  id: string;
  name: string;
  gender: Gender;
  /** Poste principal. */
  role: Role;
  /** Postes secondaires, joués sans pénalité (ou presque). */
  secondaryRoles?: readonly Role[];
  attributes: Attributes;
  condition?: PlayerCondition;
  /** Âge en années (mode carrière ; le moteur de match l'ignore). */
  age?: number;
  /** Note globale que le joueur peut atteindre à son poste (mode carrière). */
  potential?: number;
  /** Blessure en cours (mode carrière) : le joueur ne s'entraîne pas et ne joue pas. */
  injury?: Injury;
}

export interface Injury {
  label: string;
  /** Semaines d'indisponibilité restantes. */
  weeks: number;
}

/** Positions officielles sur le terrain : 1 = serveur (arrière droit), 2-3-4 à l'avant. */
export type CourtPosition = 1 | 2 | 3 | 4 | 5 | 6;

export type GameSystem = '5-1' | '6-2' | '4-2';

export type ServeType = 'jump' | 'float' | 'safe';

/** Cible du service : répartie, sur le réceptionneur le plus faible, ou sur un joueur précis. */
export type ServeTarget = { kind: 'spread' } | { kind: 'weakest' } | { kind: 'player'; id: string };

export type Tempo = 'fast' | 'normal' | 'high';

/** Pondération des choix du passeur (valeurs relatives, au moins une positive). */
export interface AttackDistribution {
  outside: number;
  middle: number;
  opposite: number;
  /** Attaque de la ligne arrière (pipe, attaque du pointu en 1). */
  back: number;
}

/** Nombre de réceptionneurs : 2 (libère un attaquant), 3 (standard) ou 4 (sécurise). */
export type ReceptionScheme = 2 | 3 | 4;

export interface Tactic {
  system: GameSystem;
  /**
   * Six de départ, du joueur en position 1 au joueur en position 6.
   * L'ordre fixe la rotation de départ.
   */
  startingSix: readonly [string, string, string, string, string, string];
  /** Poste joué par chaque titulaire dans ce système (sinon son poste principal). */
  roles?: Readonly<Record<string, Role>>;
  libero?: string;
  /** Joueurs que le libéro remplace à l'arrière (par défaut : les centraux). */
  liberoReplaces?: readonly string[];
  serveType: ServeType | 'auto';
  serveTarget: ServeTarget;
  receptionScheme: ReceptionScheme;
  attackDistribution: AttackDistribution;
  tempo: Tempo;
}

export interface Team {
  id: string;
  name: string;
  players: readonly Player[];
  tactic: Tactic;
}

/** Règles d'une compétition : FIVB par défaut, paramétrables par ligue. */
export interface MatchRules {
  setsToWin: number;
  pointsPerSet: number;
  tieBreakPoints: number;
  winMargin: number;
  substitutionsPerSet: number;
  timeoutsPerSet: number;
  /** Certaines compétitions amateurs autorisent le libéro à servir. */
  liberoCanServe: boolean;
}

/**
 * Profil de jeu d'une ligue (section 3.4). Le même moteur sert le masculin et le féminin,
 * seuls ces paramètres changent.
 */
export interface PlayProfile {
  id: string;
  /** « mixed » : hommes et femmes dans la même équipe (jeu de cartes). */
  gender: Gender | 'mixed';
  /** Hauteur du filet en centimètres. */
  netHeight: number;
  /**
   * En mixte, chacun est jugé par rapport au repère de son genre : à notes égales, une joueuse
   * vaut un joueur malgré l'écart de gabarit.
   */
  netHeightByGender?: Readonly<Record<Gender, number>>;
  /** Part du hasard : plus k est grand, plus l'écart d'attributs décide. */
  k: number;
  /** Répartition des types de service quand la consigne est « auto ». */
  serveMix: Readonly<Record<ServeType, number>>;
  /** Taux de faute de service de base, par type, pour un serveur moyen. */
  serveErrorBase: Readonly<Record<ServeType, number>>;
  /** Taux d'ace de base, par type, contre un réceptionneur moyen. */
  aceBase: Readonly<Record<ServeType, number>>;
  /** Pression de base de chaque type de service sur la réception. */
  servePressure: Readonly<Record<ServeType, number>>;
  /** Poids de la puissance (force, hauteur) contre le placement (lecture, décision) en attaque, de 0 à 1. */
  attackPowerWeight: number;
  attackErrorBase: number;
  /** Multiplicateur du risque de contre gagnant. */
  blockFactor: number;
  /** Probabilité de base qu'une balle non tuée soit relevée en défense. */
  digBase: number;
  /** Poids de la tactique (cibles, répartition, prévisibilité) : 1 = normal. */
  tacticWeight: number;
}

/** Joueur effectivement sur le terrain à une position donnée pour un échange. */
export interface OnCourt {
  position: CourtPosition;
  player: Player;
  role: Role;
}

export type TeamSide = 'home' | 'away';

/** Message de l'entraîneur pendant un temps mort : rassurer (moral) ou secouer (forme). */
export type TimeoutTalk = 'calm' | 'fire';

/** Consignes modifiables en cours de match. */
export type MatchInstructions = Partial<
  Pick<Tactic, 'serveType' | 'serveTarget' | 'attackDistribution' | 'tempo' | 'receptionScheme'>
>;

/** Journal de simulation (MatchEvent du cadrage) : sert au rejeu, à la vue 2D et aux stats. */
export type MatchEvent =
  | { type: 'setStart'; set: number; servingTeam: TeamSide }
  | {
      type: 'serve';
      set: number;
      rally: number;
      team: TeamSide;
      player: string;
      serveType: ServeType;
      target: string;
      outcome: 'error' | 'ace' | 'in';
    }
  | {
      type: 'reception';
      set: number;
      rally: number;
      team: TeamSide;
      player: string;
      /** 0 = point perdu, 1 = mauvaise, 2 = correcte, 3 = parfaite. */
      quality: 0 | 1 | 2 | 3;
    }
  | {
      type: 'set';
      set: number;
      rally: number;
      team: TeamSide;
      player: string;
      target: string;
      tempo: Tempo;
      quality: 1 | 2 | 3;
      outcome: 'ok' | 'error';
    }
  | {
      type: 'attack';
      set: number;
      rally: number;
      team: TeamSide;
      player: string;
      blockers: string[];
      outcome: 'kill' | 'error' | 'blocked' | 'blockTouch' | 'dug';
    }
  | {
      type: 'block';
      set: number;
      rally: number;
      team: TeamSide;
      players: string[];
      outcome: 'stuff' | 'touch';
    }
  | {
      type: 'dig';
      set: number;
      rally: number;
      team: TeamSide;
      player: string;
      quality: 0 | 1 | 2 | 3;
    }
  | {
      type: 'point';
      set: number;
      rally: number;
      winner: TeamSide;
      score: { home: number; away: number };
      /** Nombre de touches d'attaque dans l'échange. */
      attacks: number;
    }
  | { type: 'timeout'; set: number; team: TeamSide; talk?: TimeoutTalk }
  | { type: 'substitution'; set: number; team: TeamSide; out: string; in: string }
  | { type: 'setEnd'; set: number; winner: TeamSide; score: { home: number; away: number } }
  | { type: 'matchEnd'; winner: TeamSide; sets: { home: number; away: number } };
