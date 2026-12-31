import { FontProject } from '../types';
import {
  enqueueStorageOp,
  getAvailableStores,
  idbRuntimeState,
  IndexedDBAutoSaveEntry,
  isQuotaExceededError,
  LARGE_PROJECT_AUTOSAVE_GLYPH_THRESHOLD,
  openFontStudioDB,
  STORE_AUTOSAVE,
} from './indexedDBCore';

/**
 * Cleanup old rolling autosaves exceeding maxCount
 */
export async function cleanupOldAutosaves(db: IDBDatabase, maxCount: number = 15): Promise<void> {
  if (!db || typeof db.transaction !== 'function') return;
  const runCleanup = async () => {
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_AUTOSAVE, 'readwrite');
        const store = tx.objectStore(STORE_AUTOSAVE);
        const index = store.index('timestamp');

        if (typeof index.openCursor === 'function') {
          let kept = 0;
          const request = index.openCursor(null, 'prev');
          request.onsuccess = () => {
            try {
              const cursor = request.result;
              if (!cursor) return;
              kept += 1;
              if (kept > maxCount) {
                cursor.delete();
              }
              cursor.continue();
            } catch (err) {
              console.warn('Error deleting old autosave entry:', err);
            }
          };
          request.onerror = (e) => {
            console.warn('Failed to iterate autosave cursor for cleanup:', e);
          };
        } else {
          const request = index.getAll();
          request.onsuccess = () => {
            try {
              const entries: IndexedDBAutoSaveEntry[] = request.result || [];
              if (entries.length > maxCount) {
                entries.sort((a, b) => b.timestamp - a.timestamp);
                const toDelete = entries.slice(maxCount);
                for (const entry of toDelete) {
                  store.delete(entry.id);
                }
              }
            } catch (err) {
              console.warn('Error deleting old autosave entry:', err);
            }
          };
          request.onerror = (e) => {
            console.warn('Failed to fetch autosave index for cleanup:', e);
          };
        }

        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      });
    } catch (err) {
      console.warn('Error during IndexedDB autosave cleanup:', err);
    }
  };
  const next = idbRuntimeState.pendingCleanupPromise.then(runCleanup, runCleanup);
  idbRuntimeState.pendingCleanupPromise = next;
  return next;
}

/**
 * Store a point-in-time backup entry in IndexedDB autosave history.
 * Used as an async fallback when synchronous LocalStorage snapshot creation
 * exceeds browser quota.
 */
export function saveAutosaveBackupToIndexedDB(
  project: FontProject,
  label?: string
): Promise<boolean> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(false);
  }
  return enqueueStorageOp(async () => {
    try {
      const db = await openFontStudioDB();
      if (getAvailableStores(db, [STORE_AUTOSAVE]).length === 0) {
        return false;
      }

      const now = Date.now();
      const glyphCount = Object.keys(project.glyphs || {}).length;
      const baseName = project.name || project.metadata?.familyName || '無題フォント';
      const projectName = label ? `${baseName} (${label})` : baseName;
      const isLargeProject = glyphCount >= LARGE_PROJECT_AUTOSAVE_GLYPH_THRESHOLD;
      const maxAutosaves = isLargeProject ? 5 : 15;

      const writeEntry = () =>
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction([STORE_AUTOSAVE], 'readwrite');
          const autoStore = tx.objectStore(STORE_AUTOSAVE);
          const autoEntry: IndexedDBAutoSaveEntry = {
            id: `auto_${now}_${Math.random().toString(36).substring(2, 6)}`,
            timestamp: now,
            projectName,
            glyphCount,
            project,
          };
          autoStore.put(autoEntry);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error || new Error('Autosave backup was aborted.'));
        });

      try {
        await writeEntry();
        await cleanupOldAutosaves(db, maxAutosaves);
        return true;
      } catch (err) {
        if (isQuotaExceededError(err)) {
          await cleanupOldAutosaves(db, 2);
          try {
            await writeEntry();
            await cleanupOldAutosaves(db, 3);
            return true;
          } catch (retryErr) {
            console.warn('IndexedDB autosave backup retry failed after cleanup:', retryErr);
            return false;
          }
        }
        console.warn('IndexedDB autosave backup failed:', err);
        return false;
      }
    } catch (err) {
      console.warn('Failed to save backup to IndexedDB:', err);
      return false;
    }
  });
}

/**
 * List rolling autosave history entry metadata from IndexedDB without retaining
 * full FontProject payloads simultaneously in memory.
 */
export async function listAutosaveHistoryFromIndexedDB(): Promise<IndexedDBAutoSaveEntry[]> {
  try {
    const db = await openFontStudioDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_AUTOSAVE, 'readonly');
      const store = tx.objectStore(STORE_AUTOSAVE);
      const index = store.index('timestamp');
      const toMeta = (row: IndexedDBAutoSaveEntry): IndexedDBAutoSaveEntry => ({
        id: row.id,
        timestamp: row.timestamp,
        projectName: row.projectName,
        glyphCount: row.glyphCount,
      });

      if (typeof index.openCursor === 'function') {
        const results: IndexedDBAutoSaveEntry[] = [];
        const request = index.openCursor(null, 'prev');
        request.onsuccess = () => {
          const cursor = request.result;
          if (cursor) {
            const val = cursor.value as IndexedDBAutoSaveEntry | undefined;
            if (val && typeof val.id === 'string') {
              results.push(toMeta(val));
            }
            cursor.continue();
          } else {
            resolve(results);
          }
        };
        request.onerror = () => resolve([]);
        tx.onerror = () => resolve([]);
        tx.onabort = () => resolve([]);
        return;
      }

      const request = index.getAll();
      request.onsuccess = () => {
        const raw: IndexedDBAutoSaveEntry[] = request.result || [];
        const results = raw.map(toMeta);
        results.sort((a, b) => b.timestamp - a.timestamp);
        resolve(results);
      };

      request.onerror = () => resolve([]);
      tx.onerror = () => resolve([]);
      tx.onabort = () => resolve([]);
    });
  } catch (err) {
    console.warn('Failed to list IndexedDB autosave history:', err);
    return [];
  }
}

/**
 * Load specific autosave snapshot from IndexedDB
 */
export async function loadAutosaveEntryFromIndexedDB(id: string): Promise<FontProject | null> {
  try {
    const db = await openFontStudioDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_AUTOSAVE, 'readonly');
      const store = tx.objectStore(STORE_AUTOSAVE);
      const request = store.get(id);

      request.onsuccess = () => {
        if (request.result && request.result.project) {
          resolve(request.result.project as FontProject);
        } else {
          resolve(null);
        }
      };

      request.onerror = () => resolve(null);
      tx.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    });
  } catch (err) {
    console.warn('Failed to load entry from IndexedDB:', err);
    return null;
  }
}
