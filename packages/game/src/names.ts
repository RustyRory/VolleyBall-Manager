import type { Rng } from '@vbm/engine';

/**
 * Noms de villes et de clubs fictifs, assemblés à partir de syllabes à consonance française.
 * Aucun club réel : les vrais clubs arriveront par import dans l'éditeur (V1).
 */

const STARTS = [
  'Bel',
  'Ver',
  'Mont',
  'Roche',
  'Val',
  'Cour',
  'Fon',
  'Lan',
  'Mar',
  'Sau',
  'Bré',
  'Cha',
  'Vil',
  'Ro',
  'Ar',
  'Gué',
  'Lis',
  'Pré',
  'Bois',
  'Mé',
  'Tor',
  'Cla',
  'Fré',
  'Gra',
  'Lou',
  'Nan',
  'Pon',
  'Sar',
  'Ta',
  'Vau',
] as const;

const ENDS = [
  'ac',
  'an',
  'ière',
  'eville',
  'ois',
  'ay',
  'oux',
  'ens',
  'ignac',
  'elles',
  'court',
  'mont',
  'ville',
  'on',
  'oire',
  'eaux',
  'ain',
  'ange',
  'erre',
  'iers',
] as const;

const SUFFIXES = [
  '-sur-Mer',
  '-les-Bains',
  '-en-Val',
  '-la-Forêt',
  '-le-Château',
  '-sur-Loue',
  '-les-Pins',
] as const;

export function townName(rng: Rng): string {
  const prefix = rng.chance(0.1) ? 'Saint-' : '';
  const base = `${rng.pick(STARTS)}${rng.pick(ENDS)}`;
  const suffix = rng.chance(0.15) ? rng.pick(SUFFIXES) : '';
  return `${prefix}${base}${suffix}`;
}

const PATTERNS: readonly ((town: string) => string)[] = [
  (t) => `${t} Volley`,
  (t) => `VC ${t}`,
  (t) => `AS ${t}`,
  (t) => `${t} VB`,
  (t) => `Stade ${t} Volley`,
  (t) => `Union ${t}`,
  (t) => `Entente ${t}`,
  (t) => `Volley-Ball ${t}`,
  (t) => `Olympique ${t}`,
  (t) => `${t} Volley Club`,
];

export function clubName(rng: Rng): string {
  return rng.pick(PATTERNS)(townName(rng));
}
