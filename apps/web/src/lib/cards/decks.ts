'use client';

import { useSyncExternalStore } from 'react';
import type { Deck } from '@vbm/cards';

/**
 * Decks gardés dans le navigateur (localStorage). Les comptes prendront le relais derrière les
 * mêmes fonctions.
 */
const KEY = 'vbm:decks';
const EMPTY: readonly Deck[] = [];
const listeners = new Set<() => void>();
let cache: readonly Deck[] | undefined;

function read(): readonly Deck[] {
  if (cache) return cache;
  try {
    const decks: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '[]');
    cache = Array.isArray(decks) ? (decks as Deck[]) : EMPTY;
  } catch {
    cache = EMPTY;
  }
  return cache;
}

function write(decks: readonly Deck[]): void {
  cache = decks;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(decks));
  } catch {
    // Stockage indisponible (navigation privée) : les decks valent pour la session.
  }
  listeners.forEach((l) => l());
}

/** Ajoute le deck ou remplace celui qui porte le même identifiant. */
export function saveDeck(deck: Deck): void {
  const decks = read();
  write(
    decks.some((d) => d.id === deck.id)
      ? decks.map((d) => (d.id === deck.id ? deck : d))
      : [...decks, deck],
  );
}

export function deleteDeck(id: string): void {
  write(read().filter((d) => d.id !== id));
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useDecks(): readonly Deck[] {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}
