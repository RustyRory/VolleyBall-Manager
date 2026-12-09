import type { Career } from '@vbm/game';

/**
 * Sauvegardes de carrière dans IndexedDB : une carrière pèse quelques Mo (monde et résultats de
 * la saison), trop pour localStorage. Le cadrage prévoit SQLite dans l'OPFS ; ce module en sera
 * la façade, le reste de l'application n'aura pas à changer.
 */

export interface SaveSummary {
  id: string;
  label: string;
  savedAt: string;
}

const DB_NAME = 'volleyball-manager';
const DB_VERSION = 1;
const CAREERS = 'careers';
const SUMMARIES = 'summaries';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(CAREERS)) db.createObjectStore(CAREERS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(SUMMARIES)) {
        db.createObjectStore(SUMMARIES, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(
  stores: string[],
  mode: IDBTransactionMode,
  action: (tx: IDBTransaction) => IDBRequest<T> | undefined,
): Promise<T | undefined> {
  const db = await open();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      const request = action(tx);
      tx.oncomplete = () => resolve(request?.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function listSaves(): Promise<SaveSummary[]> {
  const all = await run<SaveSummary[]>([SUMMARIES], 'readonly', (tx) =>
    tx.objectStore(SUMMARIES).getAll(),
  );
  return (all ?? []).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export async function loadCareer(id: string): Promise<Career | undefined> {
  return run<Career>([CAREERS], 'readonly', (tx) => tx.objectStore(CAREERS).get(id));
}

export async function saveCareer(career: Career, label: string): Promise<void> {
  const summary: SaveSummary = { id: career.id, label, savedAt: new Date().toISOString() };
  await run([CAREERS, SUMMARIES], 'readwrite', (tx) => {
    tx.objectStore(CAREERS).put(career);
    tx.objectStore(SUMMARIES).put(summary);
    return undefined;
  });
}

export async function deleteCareer(id: string): Promise<void> {
  await run([CAREERS, SUMMARIES], 'readwrite', (tx) => {
    tx.objectStore(CAREERS).delete(id);
    tx.objectStore(SUMMARIES).delete(id);
    return undefined;
  });
}
