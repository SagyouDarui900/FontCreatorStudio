import { FontProject, GlyphData, IvsGlyphVariant } from '../types';

export const DB_NAME = 'FontStudioIndexedDB_v1';
export const DB_VERSION = 2;
export const STORE_PROJECTS = 'projects';
export const STORE_AUTOSAVE = 'autosave_history';
export const STORE_PROJECT_META = 'project_metadata';
export const STORE_GLYPHS = 'project_glyphs';
export const GLYPH_PROJECT_INDEX = 'by_project';

export const ACTIVE_PROJECT_ID = 'active_project';
export const LARGE_PROJECT_AUTOSAVE_GLYPH_THRESHOLD = 1000;
export const LARGE_PROJECT_AUTOSAVE_THROTTLE_MS = 60_000;

export interface IndexedDBAutoSaveEntry {
  id: string;
  timestamp: number;
  projectName: string;
  glyphCount: number;
  /** Omitted by listAutosaveHistoryFromIndexedDB() to avoid retaining all full snapshots in memory. Load via loadAutosaveEntryFromIndexedDB(id). */
  project?: FontProject;
}

export interface IndexedDBLoadResult {
  status: 'ok' | 'empty' | 'error';
  project: FontProject | null;
  updatedAt: number;
}

export interface IndexedDBSaveDiffOptions {
  dirtyUnicodes?: Iterable<number>;
  dirtyIvsKeys?: Iterable<string>;
  dirtyInternalIds?: Iterable<string>;
  forceFullSync?: boolean;
}

export interface IndexedDBGlyphRecord {
  key: string;
  projectId: string;
  kind: 'glyph' | 'ivs' | 'internal';
  unicode?: number;
  ivsKey?: string;
  internalId?: string;
  glyph?: GlyphData;
  variant?: IvsGlyphVariant;
}

export interface IndexedDBProjectMetadataRecord {
  id: string;
  schemaVersion: 2;
  projectId: string;
  updatedAt: number;
  glyphUnicodes: number[];
  ivsKeys: string[];
  internalIds: string[];
  metadataProject: Omit<FontProject, 'glyphs' | 'ivsVariants' | 'internalGlyphs'>;
}

export interface DiffBaseline {
  projectId: string;
  glyphRefs: Map<number, GlyphData>;
  ivsRefs: Map<string, IvsGlyphVariant>;
  internalRefs: Map<string, GlyphData>;
}

export interface PendingDirtyHints {
  unicodes: Set<number>;
  ivsKeys: Set<string>;
  internalIds: Set<string>;
  fullSync: boolean;
}

export const idbRuntimeState = {
  sharedDbPromise: null as Promise<IDBDatabase> | null,
  savedDiffBaseline: null as DiffBaseline | null,
  pendingDirtyHintsByProject: new Map<string, PendingDirtyHints>(),
  lastLargeAutosaveSnapshotAt: 0,
  lastAutosaveFingerprint: null as string | null,
  pendingCleanupPromise: Promise.resolve() as Promise<void>,
  storageOpQueue: Promise.resolve() as Promise<unknown>,
  storageEpoch: 0,
};

export function enqueueStorageOp<T>(task: () => Promise<T>): Promise<T> {
  const run = idbRuntimeState.storageOpQueue.then(task, task);
  idbRuntimeState.storageOpQueue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function forgetSharedDb(): void {
  idbRuntimeState.sharedDbPromise = null;
}

export function buildIndexedDBGlyphKey(projectId: string, unicode: number): string {
  return `${projectId}:${unicode}`;
}

export function buildIndexedDBIvsKey(projectId: string, ivsKey: string): string {
  return `${projectId}:${ivsKey}`;
}

export function buildIndexedDBInternalGlyphKey(projectId: string, internalId: string): string {
  return `${projectId}:internal:${internalId}`;
}

export function resetIndexedDBDiffBaseline(): void {
  idbRuntimeState.storageEpoch += 1;
  idbRuntimeState.savedDiffBaseline = null;
  idbRuntimeState.pendingDirtyHintsByProject.clear();
  idbRuntimeState.lastLargeAutosaveSnapshotAt = 0;
  idbRuntimeState.lastAutosaveFingerprint = null;
}

export function resetIndexedDBForTesting(): void {
  idbRuntimeState.sharedDbPromise = null;
  idbRuntimeState.storageOpQueue = Promise.resolve();
  idbRuntimeState.storageEpoch = 0;
  resetIndexedDBDiffBaseline();
}

export function markIndexedDBDirtyKeys(
  projectId: string,
  hints: {
    unicodes?: Iterable<number>;
    ivsKeys?: Iterable<string>;
    internalIds?: Iterable<string>;
    fullSync?: boolean;
  }
): void {
  if (!projectId) return;
  let entry = idbRuntimeState.pendingDirtyHintsByProject.get(projectId);
  if (!entry) {
    entry = {
      unicodes: new Set<number>(),
      ivsKeys: new Set<string>(),
      internalIds: new Set<string>(),
      fullSync: false,
    };
    idbRuntimeState.pendingDirtyHintsByProject.set(projectId, entry);
  }
  if (hints.fullSync) {
    entry.fullSync = true;
  }
  if (hints.unicodes) {
    for (const u of hints.unicodes) {
      if (Number.isFinite(u)) entry.unicodes.add(u);
    }
  }
  if (hints.ivsKeys) {
    for (const k of hints.ivsKeys) {
      if (k) entry.ivsKeys.add(k);
    }
  }
  if (hints.internalIds) {
    for (const id of hints.internalIds) {
      if (id) entry.internalIds.add(id);
    }
  }
}

export function captureDiffBaseline(project: FontProject): DiffBaseline {
  const glyphRefs = new Map<number, GlyphData>();
  const glyphs = project.glyphs || {};
  for (const key of Object.keys(glyphs)) {
    const unicode = Number(key);
    const glyph = glyphs[unicode];
    if (Number.isFinite(unicode) && glyph) {
      glyphRefs.set(unicode, glyph);
    }
  }

  const ivsRefs = new Map<string, IvsGlyphVariant>();
  const ivsVariants = project.ivsVariants || {};
  for (const ivsKey of Object.keys(ivsVariants)) {
    const variant = ivsVariants[ivsKey];
    if (variant) {
      ivsRefs.set(ivsKey, variant);
    }
  }

  const internalRefs = new Map<string, GlyphData>();
  const internalGlyphs = project.internalGlyphs || {};
  for (const id of Object.keys(internalGlyphs)) {
    const glyph = internalGlyphs[id];
    if (glyph) {
      internalRefs.set(id, glyph);
    }
  }

  return {
    projectId: project.id,
    glyphRefs,
    ivsRefs,
    internalRefs,
  };
}

export function buildMetadataRecord(project: FontProject, updatedAt: number): IndexedDBProjectMetadataRecord {
  const { glyphs, ivsVariants, internalGlyphs, ...metadataProject } = project;
  const glyphUnicodes = Object.keys(glyphs || {})
    .map((k) => Number(k))
    .filter((n) => Number.isFinite(n) && Boolean((glyphs || {})[n]));
  const ivsKeys = Object.keys(ivsVariants || {}).filter((k) => Boolean((ivsVariants || {})[k]));
  const internalIds = Object.keys(internalGlyphs || {}).filter((k) => Boolean((internalGlyphs || {})[k]));

  return {
    id: ACTIVE_PROJECT_ID,
    schemaVersion: 2,
    projectId: project.id,
    updatedAt,
    glyphUnicodes,
    ivsKeys,
    internalIds,
    metadataProject,
  };
}

export function reassembleProjectFromV2(
  meta: IndexedDBProjectMetadataRecord,
  records: IndexedDBGlyphRecord[]
): FontProject {
  const glyphs: Record<number, GlyphData> = {};
  const ivsVariants: Record<string, IvsGlyphVariant> = {};
  const internalGlyphs: Record<string, GlyphData> = {};

  for (const rec of records) {
    if (!rec || rec.projectId !== meta.projectId) continue;
    if (rec.kind === 'glyph' && typeof rec.unicode === 'number' && rec.glyph) {
      glyphs[rec.unicode] = rec.glyph;
    } else if (rec.kind === 'ivs' && typeof rec.ivsKey === 'string' && rec.variant) {
      ivsVariants[rec.ivsKey] = rec.variant;
    } else if (rec.kind === 'internal' && typeof rec.internalId === 'string' && rec.glyph) {
      internalGlyphs[rec.internalId] = rec.glyph;
    }
  }

  const base = meta.metadataProject || ({} as IndexedDBProjectMetadataRecord['metadataProject']);
  const assembled: FontProject = {
    ...base,
    id: base.id || meta.projectId,
    updatedAt:
      typeof base.updatedAt === 'number' && Number.isFinite(base.updatedAt) && base.updatedAt > 0
        ? base.updatedAt
        : meta.updatedAt,
    glyphs,
  };

  if (Object.keys(ivsVariants).length > 0) {
    assembled.ivsVariants = ivsVariants;
  }
  if (Object.keys(internalGlyphs).length > 0) {
    assembled.internalGlyphs = internalGlyphs;
  }
  return assembled;
}

export function getAvailableStores(db: IDBDatabase, names: string[]): string[] {
  return names.filter((name) => {
    try {
      return !db.objectStoreNames || typeof db.objectStoreNames.contains !== 'function' || db.objectStoreNames.contains(name);
    } catch {
      return false;
    }
  });
}

/**
 * Safely detect browser storage quota exceeded errors without relying on any casts.
 */
export function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { name?: unknown; code?: unknown };
  return (
    record.name === 'QuotaExceededError' ||
    record.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    record.code === 22 ||
    record.code === 1014
  );
}

/**
 * Open or upgrade the IndexedDB database
 */
export function openFontStudioDB(): Promise<IDBDatabase> {
  if (idbRuntimeState.sharedDbPromise) return idbRuntimeState.sharedDbPromise;

  idbRuntimeState.sharedDbPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      idbRuntimeState.sharedDbPromise = null;
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }

    let request: IDBOpenDBRequest;
    try {
      request = window.indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      idbRuntimeState.sharedDbPromise = null;
      reject(err instanceof Error ? err : new Error('Failed to open IndexedDB.'));
      return;
    }

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;

      // Legacy v1 primary project store (retained for seamless v1->v2 migration)
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
      }

      // v2 project metadata store (excludes glyph payloads)
      if (!db.objectStoreNames.contains(STORE_PROJECT_META)) {
        db.createObjectStore(STORE_PROJECT_META, { keyPath: 'id' });
      }

      // v2 per-glyph store (keys: `${projectId}:${unicode}`, `${projectId}:${ivsKey}`, `${projectId}:internal:${id}`)
      if (!db.objectStoreNames.contains(STORE_GLYPHS)) {
        const glyphStore = db.createObjectStore(STORE_GLYPHS, { keyPath: 'key' });
        glyphStore.createIndex(GLYPH_PROJECT_INDEX, 'projectId', { unique: false });
      } else if (request.transaction) {
        try {
          const glyphStore = request.transaction.objectStore(STORE_GLYPHS);
          if (!glyphStore.indexNames.contains(GLYPH_PROJECT_INDEX)) {
            glyphStore.createIndex(GLYPH_PROJECT_INDEX, 'projectId', { unique: false });
          }
        } catch {
          // Ignore if mock/upgrade transaction does not expose indexNames
        }
      }

      // Autosave history rolling snapshots store
      if (!db.objectStoreNames.contains(STORE_AUTOSAVE)) {
        const autoStore = db.createObjectStore(STORE_AUTOSAVE, { keyPath: 'id' });
        autoStore.createIndex('timestamp', 'timestamp', { unique: false });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.addEventListener('close', forgetSharedDb);
      db.addEventListener('versionchange', () => {
        db.close();
        forgetSharedDb();
      });
      resolve(db);
    };

    request.onerror = () => {
      idbRuntimeState.sharedDbPromise = null;
      reject(request.error || new Error('Failed to open IndexedDB.'));
    };

    request.onblocked = () => {
      idbRuntimeState.sharedDbPromise = null;
      reject(new Error('IndexedDBの接続が他のタブ等によりブロックされました。'));
    };
  });

  return idbRuntimeState.sharedDbPromise;
}
