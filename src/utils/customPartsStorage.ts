import { CustomPart } from '../types';
import { KANJI_RADICALS } from '../data/kanjiRadicals';
import { generateId } from './path';
import { parseJsonSafe } from './jsonSafety';
import { sanitizeCustomParts, compactCustomParts } from './customPartsSanitize';

export { sanitizeCustomParts, compactCustomParts };

const DB_NAME = 'FontEditorPartsDB';
const DB_VERSION = 1;
const STORE_NAME = 'custom_parts';
export const LOCAL_STORAGE_KEY = 'font_editor_custom_parts_v1';

/**
 * カスタムパーツの保存が一度でも成功したことを示す LocalStorage フラグ。
 * 保存データが存在しない状態と、ユーザーが全パーツを削除して空になった状態を
 * 区別するために使う。フラグがない場合だけ初回起動とみなし、既定パーツを表示する。
 */
export const CUSTOM_PARTS_INITIALIZED_KEY = 'font_editor_custom_parts_initialized_v1';

export function isCustomPartsInitialized(): boolean {
  try {
    return localStorage.getItem(CUSTOM_PARTS_INITIALIZED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markCustomPartsInitialized(): void {
  try {
    localStorage.setItem(CUSTOM_PARTS_INITIALIZED_KEY, '1');
  } catch {
    // ignore
  }
}

/**
 * 初回起動時に表示する既定の 5 件のパーツ。
 * ドロワーと radicalStudio で同じ内容を使う。
 */
export function buildDefaultCustomParts(): CustomPart[] {
  return [
    {
      id: generateId(),
      name: 'さんずい (氵)',
      category: 'hen',
      description: '三水・水に関する偏',
      contours: KANJI_RADICALS.find((r) => r.id === 'rad_sanzui')?.contours || [],
      createdAt: Date.now() - 5000,
    },
    {
      id: generateId(),
      name: 'きへん (木)',
      category: 'hen',
      description: '木偏・樹木に関する偏',
      contours: KANJI_RADICALS.find((r) => r.id === 'rad_kihen')?.contours || [],
      createdAt: Date.now() - 4000,
    },
    {
      id: generateId(),
      name: 'にんべん (亻)',
      category: 'hen',
      description: '人偏・人間に関する偏',
      contours: KANJI_RADICALS.find((r) => r.id === 'rad_ninben')?.contours || [],
      createdAt: Date.now() - 3000,
    },
    {
      id: generateId(),
      name: 'ごんべん (言)',
      category: 'hen',
      description: '言偏・言葉に関する偏',
      contours: KANJI_RADICALS.find((r) => r.id === 'rad_gonben')?.contours || [],
      createdAt: Date.now() - 2000,
    },
    {
      id: generateId(),
      name: 'くさかんむり (艹)',
      category: 'kanmuri',
      description: '草冠・植物に関する冠',
      contours: KANJI_RADICALS.find((r) => r.id === 'rad_kusakanmuri')?.contours || [],
      createdAt: Date.now() - 1000,
    },
  ];
}

/**
 * 初回描画用のカスタムパーツ配列を同期的に読み込む。
 * LocalStorage に有効なデータがあれば返し、初回起動（未初期化）時のみ既定パーツを返す。
 */
export function readInitialCustomParts(storageKey: string = LOCAL_STORAGE_KEY): CustomPart[] {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      const parsed = parseJsonSafe(saved);
      const sanitized = sanitizeCustomParts(parsed);
      if (sanitized.length > 0) return sanitized;
    }
  } catch {
    // ignore
  }
  if (isCustomPartsInitialized()) return [];
  return buildDefaultCustomParts();
}


let dbPromise: Promise<IDBDatabase> | null = null;

function forgetDb(): void {
  dbPromise = null;
}

function getDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      dbPromise = null;
      reject(new Error('IndexedDB is not supported'));
      return;
    }

    let request: IDBOpenDBRequest;
    try {
      request = window.indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      dbPromise = null;
      reject(err instanceof Error ? err : new Error('Failed to open IndexedDB.'));
      return;
    }

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      // Drop the cached connection when it closes or another tab triggers
      // a version change, so the next call opens a fresh one.
      db.addEventListener('close', forgetDb);
      db.addEventListener('versionchange', () => {
        db.close();
        forgetDb();
      });
      resolve(db);
    };

    request.onerror = () => {
      console.error('IndexedDB open error:', request.error);
      // Forget the rejected promise so the next call retries opening
      // the database instead of reusing the rejection.
      dbPromise = null;
      reject(request.error);
    };

    request.onblocked = () => {
      dbPromise = null;
      reject(new Error('IndexedDBの接続が他のタブ等によりブロックされました。'));
    };
  });

  return dbPromise;
}

function dispatchCustomPartsUpdated(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('font_custom_parts_updated'));
  }
}


/**
 * Load custom parts from IndexedDB with fallback & automatic migration from localStorage
 */
export async function loadCustomParts(): Promise<CustomPart[]> {
  let idbAvailable = true;
  try {
    const db = await getDB();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);

    const parts = await new Promise<CustomPart[]>((resolve, reject) => {
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result as CustomPart[]);
      req.onerror = () => reject(req.error);
      tx.onabort = () => reject(tx.error || new Error('IndexedDB load transaction was aborted.'));
    });

    if (parts && parts.length > 0) {
      return sanitizeCustomParts(parts).sort(
        (a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt)
      );
    }

    // IndexedDB is empty but already initialized: the user deleted all
    // parts (or saved an empty list). Do not read the LocalStorage
    // fallback, or the old copy would come back.
    if (isCustomPartsInitialized()) {
      return [];
    }
  } catch (err) {
    idbAvailable = false;
    console.warn('Failed to load from IndexedDB, trying localStorage fallback:', err);
  }

  // Fallback & automatic migration from localStorage. This runs only when
  // IndexedDB has never been initialized, or when the IndexedDB read
  // itself failed and the stored state is unknown.
  try {
    const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (saved) {
      const parsed = parseJsonSafe(saved) as CustomPart[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const sanitized = sanitizeCustomParts(parsed);
        if (sanitized.length === 0) return [];
        if (idbAvailable) {
          // Migrate to IndexedDB quietly so the read does not dispatch
          // font_custom_parts_updated back into listeners and trigger a reload loop.
          const migrateResult = await saveCustomParts(sanitized, { silent: true });
          if (migrateResult.ok && migrateResult.fallbackSavedCount === 0) {
            try {
              localStorage.removeItem(LOCAL_STORAGE_KEY);
            } catch {
              // ignore
            }
          }
        }
        return sanitized;
      }
    }
  } catch (e) {
    console.error('LocalStorage load error:', e);
  }

  return [];
}

export interface SaveCustomPartsResult {
  /** 全件が IndexedDB または LocalStorage のいずれかに保存された場合 true */
  ok: boolean;
  /** IndexedDB 保存に失敗し LocalStorage へ退避した件数（IndexedDB 保存成功時は 0） */
  fallbackSavedCount: number;
  /** 容量超過で LocalStorage への退避から除外した件数 */
  fallbackDroppedCount: number;
}

function getPartRecency(p: CustomPart): number {
  return p.updatedAt || p.createdAt || 0;
}

/**
 * IndexedDB 保存に失敗した場合の LocalStorage への退避。
 * 全件の書き込みを試み、容量を超える場合は古いパーツから順に除外して書き直す。
 * 除外した件数は戻り値に含める。
 */
function saveToLocalStorageFallback(
  compacted: CustomPart[],
  silent: boolean = false
): SaveCustomPartsResult {
  // 新しい順に並べ、末尾（最も古いもの）から除外できるようにする
  const byRecency = [...compacted].sort((a, b) => getPartRecency(b) - getPartRecency(a));

  if (byRecency.length === 0) {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, '[]');
      markCustomPartsInitialized();
      if (!silent) {
        dispatchCustomPartsUpdated();
      }
      return {
        ok: true,
        fallbackSavedCount: 0,
        fallbackDroppedCount: 0,
      };
    } catch {
      return {
        ok: false,
        fallbackSavedCount: 0,
        fallbackDroppedCount: 0,
      };
    }
  }

  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(byRecency));
    markCustomPartsInitialized();
    if (!silent) {
      dispatchCustomPartsUpdated();
    }
    return {
      ok: true,
      fallbackSavedCount: byRecency.length,
      fallbackDroppedCount: 0,
    };
  } catch {
    // 容量超過時は二分探索で保存可能な最大件数（新しい順の先頭 prefix）を求める
  }

  let low = 1;
  let high = byRecency.length - 1;
  let bestCount = 0;

  while (low <= high) {
    const mid = (low + high) >> 1;
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(byRecency.slice(0, mid)));
      bestCount = mid;
      low = mid + 1;
    } catch {
      high = mid - 1;
    }
  }

  if (bestCount > 0) {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(byRecency.slice(0, bestCount)));
      markCustomPartsInitialized();
      if (!silent) {
        dispatchCustomPartsUpdated();
      }
      return {
        ok: false,
        fallbackSavedCount: bestCount,
        fallbackDroppedCount: byRecency.length - bestCount,
      };
    } catch {
      // fall through
    }
  }

  return {
    ok: false,
    fallbackSavedCount: 0,
    fallbackDroppedCount: compacted.length,
  };
}

let customPartsWriteQueue: Promise<unknown> = Promise.resolve();

function enqueueCustomPartsWrite<T>(task: () => Promise<T>): Promise<T> {
  const run = customPartsWriteQueue.then(task, task);
  customPartsWriteQueue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

/**
 * Save custom parts asynchronously to IndexedDB (bypasses 5MB localStorage limit).
 * Concurrent writes are serialized to avoid interleaved getAllKeys()/delete/put races.
 */
export async function saveCustomParts(
  parts: CustomPart[],
  options?: { silent?: boolean }
): Promise<SaveCustomPartsResult> {
  return enqueueCustomPartsWrite(async () => {
    const silent = Boolean(options?.silent);
    const compacted = compactCustomParts(parts);

    try {
      const db = await getDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const nextIds = new Set(compacted.map((item) => item.id));

        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('IndexedDB save transaction was aborted.'));

        const keysReq = store.getAllKeys();
        keysReq.onsuccess = () => {
          const existingKeys = keysReq.result;
          for (const key of existingKeys) {
            if (typeof key === 'string' && !nextIds.has(key)) {
              store.delete(key);
            }
          }
          for (const item of compacted) {
            store.put(item);
          }
        };
        keysReq.onerror = () => reject(keysReq.error);
      });

      markCustomPartsInitialized();
      // A copy written to LocalStorage as a fallback while IndexedDB
      // saving failed must not remain after a later successful save.
      try {
        localStorage.removeItem(LOCAL_STORAGE_KEY);
      } catch {
        // ignore
      }
      if (!silent) {
        dispatchCustomPartsUpdated();
      }
      return { ok: true, fallbackSavedCount: 0, fallbackDroppedCount: 0 };
    } catch (err) {
      console.error('Failed to save to IndexedDB:', err);

      // Emergency fallback to localStorage: write all parts, dropping the oldest
      // first when the quota is exceeded. The dropped count is reported to the caller.
      try {
        return saveToLocalStorageFallback(compacted, silent);
      } catch {
        return { ok: false, fallbackSavedCount: 0, fallbackDroppedCount: compacted.length };
      }
    }
  });
}

/**
 * Delete all custom parts from IndexedDB and LocalStorage.
 * The initialized flag is kept: an empty store with the flag set means
 * the user deleted all parts, and loadCustomParts must return an empty
 * array instead of falling back to an old LocalStorage copy or showing
 * the default parts again.
 */
export async function deleteCustomParts(): Promise<boolean> {
  return enqueueCustomPartsWrite(async () => {
    let idbOk = true;
    try {
      const db = await getDB();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('Custom parts clear was aborted.'));
      });
    } catch (err) {
      idbOk = false;
      console.warn('Failed to clear custom parts from IndexedDB:', err);
    }
    try {
      localStorage.removeItem(LOCAL_STORAGE_KEY);
    } catch {
      // ignore
    }
    dispatchCustomPartsUpdated();
    return idbOk;
  });
}
