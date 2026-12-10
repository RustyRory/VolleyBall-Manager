'use client';

import { useSyncExternalStore } from 'react';

/**
 * Préférences du joueur, gardées dans le navigateur (localStorage) : façon de suivre les matchs,
 * niveau de détail affiché et vitesse d'animation.
 */

export type FollowMode = 'point' | 'set' | 'result';
export type DisplayMode = 'simple' | 'full';
export type SpeedId = 'slow' | 'normal' | 'fast';

export interface Settings {
  follow: FollowMode;
  display: DisplayMode;
  speed: SpeedId;
}

export const DEFAULT_SETTINGS: Settings = { follow: 'point', display: 'simple', speed: 'normal' };

export const FOLLOW_LABEL: Record<FollowMode, string> = {
  point: 'Point par point',
  set: 'Set par set',
  result: 'Résultat directement',
};
export const FOLLOW_HINT: Record<FollowMode, string> = {
  point: 'Chaque échange animé sur le terrain, tu interviens entre deux points.',
  set: 'Le set se joue d’une traite ; tu ajustes entre les sets.',
  result: 'Le match se joue sans animation, tu vois le résultat et les statistiques.',
};
export const DISPLAY_LABEL: Record<DisplayMode, string> = {
  simple: 'Simple',
  full: 'Complet',
};
export const DISPLAY_HINT: Record<DisplayMode, string> = {
  simple: 'Score, terrain, banc et consignes principales.',
  full: 'Tout : commentaire complet, statistiques détaillées, état des joueurs.',
};
export const SPEED_LABEL: Record<SpeedId, string> = {
  slow: 'Lent',
  normal: 'Normal',
  fast: 'Rapide',
};

const KEY = 'vbm:settings';
const listeners = new Set<() => void>();
let cache: Settings | undefined;

function read(): Settings {
  if (cache) return cache;
  try {
    const raw = window.localStorage.getItem(KEY);
    cache = { ...DEFAULT_SETTINGS, ...(raw ? (JSON.parse(raw) as Partial<Settings>) : {}) };
  } catch {
    cache = DEFAULT_SETTINGS;
  }
  return cache;
}

export function saveSettings(patch: Partial<Settings>): void {
  cache = { ...read(), ...patch };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // Stockage indisponible (navigation privée) : les réglages valent pour la session.
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Réglages courants ; les valeurs par défaut au rendu serveur. */
export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, read, () => DEFAULT_SETTINGS);
}
