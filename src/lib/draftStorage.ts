/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface StoredDraft<T> {
  key: string;
  updatedAt: number;
  data: T;
}

const DB_NAME = 'desup_admin_drafts';
const DB_VERSION = 1;
const STORE_NAME = 'drafts';
const LS_FALLBACK_PREFIX = 'desup_draft_v1:';

function openDraftDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
    } catch (err) {
      reject(err);
    }
  });
}

function readLocalStorageFallback<T>(key: string): StoredDraft<T> | null {
  try {
    const raw = window.localStorage.getItem(`${LS_FALLBACK_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDraft<T>;
    if (parsed && typeof parsed.updatedAt === 'number' && 'data' in parsed) {
      return parsed;
    }
  } catch {
    // Ignore parse/storage failures
  }
  return null;
}

function writeLocalStorageFallback<T>(record: StoredDraft<T>): boolean {
  try {
    window.localStorage.setItem(`${LS_FALLBACK_PREFIX}${record.key}`, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export async function getDraft<T>(key: string): Promise<StoredDraft<T> | null> {
  try {
    const db = await openDraftDb();
    return await new Promise<StoredDraft<T> | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const result = req.result as StoredDraft<T> | undefined;
        resolve(result || readLocalStorageFallback<T>(key));
      };
      req.onerror = () => resolve(readLocalStorageFallback<T>(key));
      tx.oncomplete = () => db.close();
      tx.onabort = () => db.close();
    });
  } catch {
    return readLocalStorageFallback<T>(key);
  }
}

export async function setDraft<T>(key: string, data: T): Promise<number> {
  const updatedAt = Date.now();
  const record: StoredDraft<T> = { key, updatedAt, data };

  try {
    const db = await openDraftDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(record);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error || new Error('IndexedDB put failed'));
      tx.oncomplete = () => db.close();
      tx.onabort = () => db.close();
    });
    return updatedAt;
  } catch {
    if (writeLocalStorageFallback(record)) {
      return updatedAt;
    }
    throw new Error('Could not persist draft locally');
  }
}

export async function deleteDraft(key: string): Promise<void> {
  try {
    window.localStorage.removeItem(`${LS_FALLBACK_PREFIX}${key}`);
  } catch {
    // Ignore localStorage cleanup failure
  }

  try {
    const db = await openDraftDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      tx.oncomplete = () => db.close();
      tx.onabort = () => db.close();
    });
  } catch {
    // Ignore IndexedDB cleanup failure
  }
}

export async function listDraftTimestampsByPrefix(
  prefix: string
): Promise<Record<string, number>> {
  const result: Record<string, number> = {};

  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const lsKey = window.localStorage.key(i);
      if (lsKey && lsKey.startsWith(`${LS_FALLBACK_PREFIX}${prefix}`)) {
        const draftKey = lsKey.slice(LS_FALLBACK_PREFIX.length);
        const parsed = readLocalStorageFallback<unknown>(draftKey);
        if (parsed) {
          result[draftKey] = parsed.updatedAt;
        }
      }
    }
  } catch {
    // Ignore localStorage scan failure
  }

  try {
    const db = await openDraftDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve();
          return;
        }
        const record = cursor.value as StoredDraft<unknown>;
        if (record && typeof record.key === 'string' && record.key.startsWith(prefix)) {
          result[record.key] = Math.max(result[record.key] || 0, record.updatedAt || 0);
        }
        cursor.continue();
      };
      req.onerror = () => resolve();
      tx.oncomplete = () => db.close();
      tx.onabort = () => db.close();
    });
  } catch {
    // Ignore IndexedDB scan failure
  }

  return result;
}
