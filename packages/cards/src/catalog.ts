import { createRng, generatePlayer } from '@vbm/engine';
import type { Attributes, Gender, Player, Rng, Role } from '@vbm/engine';
import { TIERS, TIER_LEVEL } from './tiers';
import type { Tier } from './tiers';

/** Domaine de jeu renforcé par un entraîneur ou un terrain. */
export const FOCUSES = ['serve', 'reception', 'setting', 'attack', 'block', 'defense'] as const;
export type Focus = (typeof FOCUSES)[number];

export const FOCUS_LABEL: Record<Focus, string> = {
  serve: 'Service',
  reception: 'Réception',
  setting: 'Passe',
  attack: 'Attaque',
  block: 'Bloc',
  defense: 'Défense',
};

/** Attributs du moteur derrière chaque domaine : bonus des cartes et notes affichées. */
export const FOCUS_ATTRIBUTES: Record<Focus, readonly (keyof Attributes)[]> = {
  serve: ['servePower', 'serveAccuracy'],
  reception: ['reception', 'forearmPass'],
  setting: ['setting', 'decisions'],
  attack: ['attack', 'strength'],
  block: ['block', 'jump'],
  defense: ['dig', 'speed'],
};

interface BaseCard {
  id: string;
  name: string;
  tier: Tier;
}
export interface PlayerCard extends BaseCard {
  kind: 'player';
  player: Player;
}
export interface CoachCard extends BaseCard {
  kind: 'coach';
  focus: Focus;
  /** Points ajoutés aux attributs du domaine pour toute l'équipe. */
  bonus: number;
}
export interface VenueCard extends BaseCard {
  kind: 'venue';
  focus: Focus;
  /** Même effet qu'un entraîneur, mais seulement à domicile. */
  bonus: number;
}
export type Card = PlayerCard | CoachCard | VenueCard;
export type Catalog = ReadonlyMap<string, Card>;

/** Joueurs par poste et par niveau : de quoi composer deux decks différents. */
const PLAYERS_PER_TIER: Record<Role, number> = {
  setter: 5,
  outside: 9,
  middle: 7,
  opposite: 5,
  libero: 4,
};
const ROLE_CODE: Record<Role, string> = {
  setter: 'pa',
  outside: 'ra',
  middle: 'ce',
  opposite: 'po',
  libero: 'li',
};

const COACH_NAMES = [
  'Armand Vautrin',
  'Solène Kermadec',
  'Yannick Dorval',
  'Mireille Castan',
  'Bruno Lestrade',
  'Agnès Morvan',
  'Fabrice Oriol',
  'Claire Montagnac',
  'Denis Roquebrune',
  'Nadège Fourcade',
  'Marc Tavernier',
  'Sylvie Brisson',
  'Thierry Galland',
  'Odile Peyrac',
  'Gilles Sorbier',
  'Laure Vignal',
  'Pascal Dumontet',
  'Estelle Arcand',
  'Régis Coulomb',
  'Hélène Bastide',
] as const;

/** Trois salles fictives par niveau, de la petite salle à l'aréna. */
const VENUE_NAMES: Record<Tier, readonly [string, string, string]> = {
  bronze: ['Gymnase des Tilleuls', 'Salle du Vieux Lavoir', 'Gymnase du Collège'],
  silver: ['Halle des Quatre Vents', 'Gymnase de la Rocade', 'Salle des Brumes'],
  gold: ['Complexe des Falaises', 'Palais des Salines', 'Halle du Grand Pont'],
  platinum: ['Palais des Remparts', 'Dôme du Val Clair', 'Arène des Vignes'],
  diamond: ['Aréna du Grand Port', 'Dôme des Hautes Terres', 'Colisée du Bocage'],
};

const CATALOG_SEED = 20270101;
const COACHES_PER_TIER = 4;

/** Bonus d'un entraîneur ou d'un terrain : de 0,3 (bronze) à 0,7 (diamant). */
const bonusOf = (tier: Tier) => (3 + TIERS.indexOf(tier)) / 10;

function uniquePlayer(rng: Rng, taken: Set<string>, spec: Parameters<typeof generatePlayer>[1]) {
  for (;;) {
    const player = generatePlayer(rng, spec);
    if (taken.has(player.name)) continue;
    taken.add(player.name);
    return player;
  }
}

/**
 * Catalogue fictif, identique pour tout le monde. Les identifiants servent aux decks enregistrés :
 * changer la graine ou les effectifs change les cartes déjà utilisées.
 */
function buildCatalog(): Catalog {
  const rng = createRng(CATALOG_SEED);
  const cards = new Map<string, Card>();
  const names = new Set<string>();
  let next = 0;
  for (const tier of TIERS) {
    for (const role of Object.keys(PLAYERS_PER_TIER) as Role[]) {
      for (let i = 0; i < PLAYERS_PER_TIER[role]; i += 1) {
        const gender: Gender = next++ % 2 === 0 ? 'female' : 'male';
        const id = `${tier}-${ROLE_CODE[role]}-${i + 1}`;
        const player = uniquePlayer(rng, names, { id, role, gender, level: TIER_LEVEL[tier] });
        cards.set(id, { kind: 'player', id, name: player.name, tier, player });
      }
    }
    const t = TIERS.indexOf(tier);
    for (let i = 0; i < COACHES_PER_TIER; i += 1) {
      const n = t * COACHES_PER_TIER + i;
      const id = `${tier}-coach-${i + 1}`;
      const focus = FOCUSES[n % FOCUSES.length]!;
      cards.set(id, {
        kind: 'coach',
        id,
        name: COACH_NAMES[n]!,
        tier,
        focus,
        bonus: bonusOf(tier),
      });
    }
    VENUE_NAMES[tier].forEach((name, i) => {
      const id = `${tier}-salle-${i + 1}`;
      const focus = FOCUSES[(t * 3 + i) % FOCUSES.length]!;
      cards.set(id, { kind: 'venue', id, name, tier, focus, bonus: bonusOf(tier) });
    });
  }
  return cards;
}

export const CATALOG: Catalog = buildCatalog();

/** Notes d'une carte joueur sur 100, une par domaine, pour l'affichage. */
export function cardNotes(card: PlayerCard): Record<Focus, number> {
  const notes = {} as Record<Focus, number>;
  for (const focus of FOCUSES) {
    const keys = FOCUS_ATTRIBUTES[focus];
    const sum = keys.reduce((total, key) => total + card.player.attributes[key], 0);
    notes[focus] = Math.round((sum / keys.length) * 5);
  }
  return notes;
}
