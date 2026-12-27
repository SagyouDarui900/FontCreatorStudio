import { FontProject, GlyphData, IvsGlyphVariant } from '../types';

export const DB_NAME = 'FontStudioIndexedDB_v1';
export const DB_VERSION = 2;
export const STORE_PROJECTS = 'projects';
export const STORE_AUTOSAVE = 'autosave_history';
export const STORE_PROJECT_META = 'project_metadata';
export const STORE_GLYPHS = 'project_glyphs';
export const GLYPH_PROJECT_INDEX = 'by_project';

const ACTIVE_PROJECT_ID = 'active_project';
const LARGE_PROJECT_AUTOSAVE_GLYPH_THRESHOLD = 1000;
const LARGE_PROJECT_AUTOSAVE_THROTTLE_MS = 60_000;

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

interface DiffBaseline {
  projectId: string;
  glyphRefs: Map<number, GlyphData>;
  ivsRefs: Map<string, IvsGlyphVariant>;
  internalRefs: Map<string, GlyphData>;
}

interface PendingDirtyHints {
  unicodes: Set<number>;
  ivsKeys: Set<string>;
  internalIds: Set<string>;
  fullSync: boolean;
}

let sharedDbPromise: Promise<IDBDatabase> | null = null;
let savedDiffBaseline: DiffBaseline | null = null;
const pendingDirtyHintsByProject = new Map<string, PendingDirtyHints>();
let lastLargeAutosaveSnapshotAt = 0;
let lastAutosaveFingerprint: string | null = null;
let pendingCleanupPromise: Promise<void> = Promise.resolve();
let storageOpQueue: Promise<unknown> = Promise.resolve();
let storageEpoch = 0;

function enqueueStorageOp<T>(task: () => Promise<T>): Promise<T> {
  const run = storageOpQueue.then(task, task);
  storageOpQueue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function forgetSharedDb(): void {
  sharedDbPromise = null;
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
  storageEpoch += 1;
  savedDiffBaseline = null;
  pendingDirtyHintsByProject.clear();
  lastLargeAutosaveSnapshotAt = 0;
  lastAutosaveFingerprint = null;
}

export function resetIndexedDBForTesting(): void {
  sharedDbPromise = null;
  storageOpQueue = Promise.resolve();
  storageEpoch = 0;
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
  let entry = pendingDirtyHintsByProject.get(projectId);
  if (!entry) {
    entry = {
      unicodes: new Set<number>(),
      ivsKeys: new Set<string>(),
      internalIds: new Set<string>(),
      fullSync: false,
    };
    pendingDirtyHintsByProject.set(projectId, entry);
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

function captureDiffBaseline(project: FontProject): DiffBaseline {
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

function buildMetadataRecord(project: FontProject, updatedAt: number): IndexedDBProjectMetadataRecord {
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

function reassembleProjectFromV2(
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

function getAvailableStores(db: IDBDatabase, names: string[]): string[] {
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
  if (sharedDbPromise) return sharedDbPromise;

  sharedDbPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      sharedDbPromise = null;
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }

    let request: IDBOpenDBRequest;
    try {
      request = window.indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      sharedDbPromise = null;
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
      sharedDbPromise = null;
      reject(request.error || new Error('Failed to open IndexedDB.'));
    };

    request.onblocked = () => {
      sharedDbPromise = null;
      reject(new Error('IndexedDBの接続が他のタブ等によりブロックされました。'));
    };
  });

  return sharedDbPromise;
}

async function writeProjectToV2Stores(
  db: IDBDatabase,
  project: FontProject,
  updatedAt: number,
  diffOptions?: IndexedDBSaveDiffOptions,
  hints?: PendingDirtyHints
): Promise<void> {
  const storeNames = getAvailableStores(db, [STORE_PROJECT_META, STORE_GLYPHS, STORE_PROJECTS]);
  if (!storeNames.includes(STORE_PROJECT_META) || !storeNames.includes(STORE_GLYPHS)) {
    // Fallback for minimal mock DBs exposing only legacy STORE_PROJECTS
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_PROJECTS], 'readwrite');
      tx.objectStore(STORE_PROJECTS).put({
        id: ACTIVE_PROJECT_ID,
        updatedAt,
        project,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Primary project save was aborted.'));
    });
    return;
  }

  const baseline = savedDiffBaseline;
  const canUseDiff =
    !diffOptions?.forceFullSync &&
    !hints?.fullSync &&
    baseline !== null &&
    baseline.projectId === project.id;

  const glyphs = project.glyphs || {};
  const ivsVariants = project.ivsVariants || {};
  const internalGlyphs = project.internalGlyphs || {};

  const dirtyUnicodes = new Set<number>();
  const deletedUnicodes = new Set<number>();
  const dirtyIvsKeys = new Set<string>();
  const deletedIvsKeys = new Set<string>();
  const dirtyInternalIds = new Set<string>();
  const deletedInternalIds = new Set<string>();

  if (canUseDiff && baseline) {
    if (diffOptions?.dirtyUnicodes) {
      for (const u of diffOptions.dirtyUnicodes) dirtyUnicodes.add(u);
    }
    if (hints?.unicodes) {
      for (const u of hints.unicodes) dirtyUnicodes.add(u);
    }
    for (const key of Object.keys(glyphs)) {
      const u = Number(key);
      const glyph = glyphs[u];
      if (!Number.isFinite(u) || !glyph) continue;
      if (baseline.glyphRefs.get(u) !== glyph) {
        dirtyUnicodes.add(u);
      }
    }
    for (const prevU of baseline.glyphRefs.keys()) {
      if (!glyphs[prevU]) {
        deletedUnicodes.add(prevU);
        dirtyUnicodes.delete(prevU);
      }
    }
    for (const u of [...dirtyUnicodes]) {
      if (!glyphs[u]) {
        dirtyUnicodes.delete(u);
        deletedUnicodes.add(u);
      }
    }

    if (diffOptions?.dirtyIvsKeys) {
      for (const k of diffOptions.dirtyIvsKeys) dirtyIvsKeys.add(k);
    }
    if (hints?.ivsKeys) {
      for (const k of hints.ivsKeys) dirtyIvsKeys.add(k);
    }
    for (const k of Object.keys(ivsVariants)) {
      const variant = ivsVariants[k];
      if (!variant) continue;
      if (baseline.ivsRefs.get(k) !== variant) {
        dirtyIvsKeys.add(k);
      }
    }
    for (const prevK of baseline.ivsRefs.keys()) {
      if (!ivsVariants[prevK]) {
        deletedIvsKeys.add(prevK);
        dirtyIvsKeys.delete(prevK);
      }
    }
    for (const k of [...dirtyIvsKeys]) {
      if (!ivsVariants[k]) {
        dirtyIvsKeys.delete(k);
        deletedIvsKeys.add(k);
      }
    }

    if (diffOptions?.dirtyInternalIds) {
      for (const id of diffOptions.dirtyInternalIds) dirtyInternalIds.add(id);
    }
    if (hints?.internalIds) {
      for (const id of hints.internalIds) dirtyInternalIds.add(id);
    }
    for (const id of Object.keys(internalGlyphs)) {
      const glyph = internalGlyphs[id];
      if (!glyph) continue;
      if (baseline.internalRefs.get(id) !== glyph) {
        dirtyInternalIds.add(id);
      }
    }
    for (const prevId of baseline.internalRefs.keys()) {
      if (!internalGlyphs[prevId]) {
        deletedInternalIds.add(prevId);
        dirtyInternalIds.delete(prevId);
      }
    }
    for (const id of [...dirtyInternalIds]) {
      if (!internalGlyphs[id]) {
        dirtyInternalIds.delete(id);
        deletedInternalIds.add(id);
      }
    }
  } else {
    for (const key of Object.keys(glyphs)) {
      const u = Number(key);
      if (Number.isFinite(u) && glyphs[u]) dirtyUnicodes.add(u);
    }
    for (const k of Object.keys(ivsVariants)) {
      if (ivsVariants[k]) dirtyIvsKeys.add(k);
    }
    for (const id of Object.keys(internalGlyphs)) {
      if (internalGlyphs[id]) dirtyInternalIds.add(id);
    }
  }

  const metaRecord = buildMetadataRecord(project, updatedAt);

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeNames, 'readwrite');
    const metaStore = tx.objectStore(STORE_PROJECT_META);
    const glyphStore = tx.objectStore(STORE_GLYPHS);

    if (!canUseDiff) {
      glyphStore.clear();
    }

    metaStore.put(metaRecord);

    for (const u of dirtyUnicodes) {
      const glyph = glyphs[u];
      if (!glyph) continue;
      const record: IndexedDBGlyphRecord = {
        key: buildIndexedDBGlyphKey(project.id, u),
        projectId: project.id,
        kind: 'glyph',
        unicode: u,
        glyph,
      };
      glyphStore.put(record);
    }
    for (const u of deletedUnicodes) {
      glyphStore.delete(buildIndexedDBGlyphKey(project.id, u));
    }

    for (const ivsKey of dirtyIvsKeys) {
      const variant = ivsVariants[ivsKey];
      if (!variant) continue;
      const record: IndexedDBGlyphRecord = {
        key: buildIndexedDBIvsKey(project.id, ivsKey),
        projectId: project.id,
        kind: 'ivs',
        ivsKey,
        variant,
      };
      glyphStore.put(record);
    }
    for (const ivsKey of deletedIvsKeys) {
      glyphStore.delete(buildIndexedDBIvsKey(project.id, ivsKey));
    }

    for (const internalId of dirtyInternalIds) {
      const glyph = internalGlyphs[internalId];
      if (!glyph) continue;
      const record: IndexedDBGlyphRecord = {
        key: buildIndexedDBInternalGlyphKey(project.id, internalId),
        projectId: project.id,
        kind: 'internal',
        internalId,
        glyph,
      };
      glyphStore.put(record);
    }
    for (const internalId of deletedInternalIds) {
      glyphStore.delete(buildIndexedDBInternalGlyphKey(project.id, internalId));
    }

    // Remove legacy v1 active_project record once v2 stores have been written
    if (!canUseDiff && storeNames.includes(STORE_PROJECTS)) {
      try {
        tx.objectStore(STORE_PROJECTS).delete(ACTIVE_PROJECT_ID);
      } catch {
        // Ignore if legacy store cleanup fails
      }
    }

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Primary project save was aborted.'));
  });
}

/**
 * Save active FontProject to IndexedDB asynchronously using per-glyph differential storage.
 * The primary project save and the rolling autosave-history save use
 * separate transactions (1-7): a history failure must not block the
 * primary save. Returns true when the primary save succeeded.
 */
export function saveProjectToIndexedDB(
  project: FontProject,
  diffOptions?: IndexedDBSaveDiffOptions
): Promise<boolean> {
  return enqueueStorageOp(async () => {
    const startEpoch = storageEpoch;
    const consumedHints = pendingDirtyHintsByProject.get(project.id);
    if (consumedHints) {
      pendingDirtyHintsByProject.delete(project.id);
    }

    try {
      const db = await openFontStudioDB();

      const now = Date.now();
      const projectUpdatedAt =
        typeof project.updatedAt === 'number' && Number.isFinite(project.updatedAt) && project.updatedAt > 0
          ? project.updatedAt
          : now;
      const glyphCount = Object.keys(project.glyphs || {}).length;

      // 1. Differential put of metadata + changed/removed glyphs (its own transaction).
      await writeProjectToV2Stores(db, project, projectUpdatedAt, diffOptions, consumedHints);
      if (storageEpoch === startEpoch) {
        savedDiffBaseline = captureDiffBaseline(project);
      }

      // 2. Put rolling autosave entry (separate transaction, best effort).
      // Large projects (1000+ glyphs) throttle history snapshots and keep fewer copies
      // to prevent QuotaExceededError spikes on every single-glyph edit.
      const isLargeProject = glyphCount >= LARGE_PROJECT_AUTOSAVE_GLYPH_THRESHOLD;
      const autosaveFingerprint = `${project.id}:${projectUpdatedAt}:${glyphCount}`;
      const shouldWriteAutosaveHistory =
        autosaveFingerprint !== lastAutosaveFingerprint &&
        (!isLargeProject ||
          lastLargeAutosaveSnapshotAt === 0 ||
          now - lastLargeAutosaveSnapshotAt >= LARGE_PROJECT_AUTOSAVE_THROTTLE_MS);

      if (shouldWriteAutosaveHistory && getAvailableStores(db, [STORE_AUTOSAVE]).length > 0) {
        const maxAutosaves = isLargeProject ? 5 : 15;
        try {
          await new Promise<void>((resolve, reject) => {
            const tx = db.transaction([STORE_AUTOSAVE], 'readwrite');
            const autoStore = tx.objectStore(STORE_AUTOSAVE);
            const autoEntry: IndexedDBAutoSaveEntry = {
              id: `auto_${now}_${Math.random().toString(36).substring(2, 6)}`,
              timestamp: projectUpdatedAt,
              projectName: project.name || project.metadata?.familyName || '無題フォント',
              glyphCount,
              project,
            };
            autoStore.put(autoEntry);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error || new Error('Autosave history save was aborted.'));
          });
          if (storageEpoch === startEpoch) {
            lastAutosaveFingerprint = autosaveFingerprint;
            if (isLargeProject) {
              lastLargeAutosaveSnapshotAt = now;
            }
          }
          await cleanupOldAutosaves(db, maxAutosaves);
        } catch (historyErr) {
          if (isQuotaExceededError(historyErr)) {
            await cleanupOldAutosaves(db, 2);
          }
          console.warn('IndexedDB autosave history save failed (primary save succeeded):', historyErr);
        }
      }

      return true;
    } catch (err) {
      // Re-queue consumed dirty hints so a subsequent retry still knows what changed
      if (consumedHints && storageEpoch === startEpoch) {
        markIndexedDBDirtyKeys(project.id, consumedHints);
      }
      console.warn('IndexedDB auto-save failed:', err);
      return false;
    }
  });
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

async function readV2Project(
  db: IDBDatabase
): Promise<{ status: 'ok'; project: FontProject; updatedAt: number } | { status: 'empty' } | { status: 'error' }> {
  const storeNames = getAvailableStores(db, [STORE_PROJECT_META, STORE_GLYPHS]);
  if (!storeNames.includes(STORE_PROJECT_META) || !storeNames.includes(STORE_GLYPHS)) {
    return { status: 'empty' };
  }

  return new Promise((resolve) => {
    const tx = db.transaction([STORE_PROJECT_META, STORE_GLYPHS], 'readonly');
    const metaStore = tx.objectStore(STORE_PROJECT_META);
    const glyphStore = tx.objectStore(STORE_GLYPHS);
    const metaReq = metaStore.get(ACTIVE_PROJECT_ID);

    let metaResult: IndexedDBProjectMetadataRecord | undefined;
    let glyphRecords: IndexedDBGlyphRecord[] = [];
    let settled = false;

    const fail = (err?: unknown) => {
      if (settled) return;
      settled = true;
      console.warn('Failed to read v2 project from IndexedDB:', err);
      resolve({ status: 'error' });
    };

    metaReq.onsuccess = () => {
      metaResult = metaReq.result as IndexedDBProjectMetadataRecord | undefined;
      if (!metaResult || !metaResult.projectId) {
        settled = true;
        resolve({ status: 'empty' });
        return;
      }

      let glyphsReq: IDBRequest<IndexedDBGlyphRecord[]>;
      try {
        if (typeof glyphStore.index === 'function') {
          glyphsReq = glyphStore.index(GLYPH_PROJECT_INDEX).getAll(metaResult.projectId);
        } else {
          glyphsReq = glyphStore.getAll();
        }
      } catch {
        glyphsReq = glyphStore.getAll();
      }

      glyphsReq.onsuccess = () => {
        glyphRecords = (glyphsReq.result || []) as IndexedDBGlyphRecord[];
        const assembled = reassembleProjectFromV2(metaResult!, glyphRecords);
        const expectedGlyphs = metaResult!.glyphUnicodes?.length ?? 0;
        const expectedIvs = metaResult!.ivsKeys?.length ?? 0;
        const expectedInternal = metaResult!.internalIds?.length ?? 0;
        const actualGlyphs = Object.keys(assembled.glyphs || {}).length;
        const actualIvs = Object.keys(assembled.ivsVariants || {}).length;
        const actualInternal = Object.keys(assembled.internalGlyphs || {}).length;
        const expectsAny = expectedGlyphs > 0 || expectedIvs > 0 || expectedInternal > 0;
        const assembledAny = actualGlyphs > 0 || actualIvs > 0 || actualInternal > 0;
        if (expectsAny && !assembledAny) {
          fail(
            new Error(
              `IndexedDB v2 partial corruption: metadata expected ${expectedGlyphs} glyphs / ${expectedIvs} IVS / ${expectedInternal} internal glyphs, but none were found in ${STORE_GLYPHS}.`
            )
          );
          return;
        }
        const hasMissingGlyph = (metaResult!.glyphUnicodes || []).some(
          (u) => !Object.prototype.hasOwnProperty.call(assembled.glyphs || {}, u)
        );
        const hasMissingIvs = (metaResult!.ivsKeys || []).some(
          (k) => !Object.prototype.hasOwnProperty.call(assembled.ivsVariants || {}, k)
        );
        const hasMissingInternal = (metaResult!.internalIds || []).some(
          (id) => !Object.prototype.hasOwnProperty.call(assembled.internalGlyphs || {}, id)
        );
        if (
          actualGlyphs < expectedGlyphs ||
          actualIvs < expectedIvs ||
          actualInternal < expectedInternal ||
          hasMissingGlyph ||
          hasMissingIvs ||
          hasMissingInternal
        ) {
          fail(
            new Error(
              `IndexedDB v2 partial corruption: metadata expected ${expectedGlyphs} glyphs / ${expectedIvs} IVS / ${expectedInternal} internal glyphs, but found ${actualGlyphs} / ${actualIvs} / ${actualInternal} in ${STORE_GLYPHS}.`
            )
          );
          return;
        }
        const recordUpdatedAt =
          typeof metaResult!.updatedAt === 'number' && Number.isFinite(metaResult!.updatedAt) && metaResult!.updatedAt > 0
            ? metaResult!.updatedAt
            : 0;
        const projUpdatedAt =
          typeof assembled.updatedAt === 'number' && Number.isFinite(assembled.updatedAt) && assembled.updatedAt > 0
            ? assembled.updatedAt
            : 0;
        const fallbackUpdatedAt = recordUpdatedAt > 0 ? recordUpdatedAt : projUpdatedAt;
        settled = true;
        resolve({
          status: 'ok',
          project: assembled,
          updatedAt: fallbackUpdatedAt,
        });
      };

      glyphsReq.onerror = () => fail(glyphsReq.error);
    };

    metaReq.onerror = () => fail(metaReq.error);
    tx.onerror = () => fail(tx.error);
    tx.onabort = () => fail(tx.error || new Error('IndexedDB v2 read transaction aborted.'));
  });
}

async function readLegacyV1Project(
  db: IDBDatabase
): Promise<{ status: 'ok'; project: FontProject; updatedAt: number } | { status: 'empty' } | { status: 'error' }> {
  if (!getAvailableStores(db, [STORE_PROJECTS]).includes(STORE_PROJECTS)) {
    return { status: 'empty' };
  }

  return new Promise((resolve) => {
    const tx = db.transaction(STORE_PROJECTS, 'readonly');
    const store = tx.objectStore(STORE_PROJECTS);
    const request = store.get(ACTIVE_PROJECT_ID);

    request.onsuccess = () => {
      if (request.result && request.result.project) {
        const rawProject = request.result.project as FontProject;
        const recordUpdatedAt =
          typeof request.result.updatedAt === 'number' && Number.isFinite(request.result.updatedAt) && request.result.updatedAt > 0
            ? request.result.updatedAt
            : 0;
        const projUpdatedAt =
          typeof rawProject?.updatedAt === 'number' && Number.isFinite(rawProject.updatedAt) && rawProject.updatedAt > 0
            ? rawProject.updatedAt
            : 0;
        const fallbackUpdatedAt = recordUpdatedAt > 0 ? recordUpdatedAt : projUpdatedAt;
        resolve({
          status: 'ok',
          project: rawProject,
          updatedAt: fallbackUpdatedAt,
        });
      } else {
        resolve({ status: 'empty' });
      }
    };

    request.onerror = () => {
      console.warn('Failed to read legacy project from IndexedDB:', request.error);
      resolve({ status: 'error' });
    };
    tx.onerror = () => {
      console.warn('IndexedDB legacy read transaction failed:', tx.error);
      resolve({ status: 'error' });
    };
    tx.onabort = () => {
      console.warn('IndexedDB legacy read transaction aborted:', tx.error);
      resolve({ status: 'error' });
    };
  });
}

/**
 * Load active FontProject from IndexedDB.
 * Reads v2 split metadata + glyph stores first; if absent, reads legacy v1
 * `projects` store and automatically migrates it into v2 stores.
 * The result distinguishes a read failure from "no data" (1-1).
 */
export async function loadProjectFromIndexedDB(): Promise<IndexedDBLoadResult> {
  try {
    const db = await openFontStudioDB();

    const v2Result = await readV2Project(db);
    if (v2Result.status === 'ok') {
      savedDiffBaseline = captureDiffBaseline(v2Result.project);
      return v2Result;
    }
    if (v2Result.status === 'error') {
      return { status: 'error', project: null, updatedAt: 0 };
    }

    const legacyResult = await readLegacyV1Project(db);
    if (legacyResult.status === 'ok') {
      // Auto-migrate legacy v1 single-record project to v2 differential stores
      try {
        await writeProjectToV2Stores(db, legacyResult.project, legacyResult.updatedAt, {
          forceFullSync: true,
        });
        savedDiffBaseline = captureDiffBaseline(legacyResult.project);
      } catch (migrationErr) {
        console.warn('IndexedDB v1->v2 auto-migration failed (returning loaded project):', migrationErr);
      }
      return legacyResult;
    }
    if (legacyResult.status === 'error') {
      return { status: 'error', project: null, updatedAt: 0 };
    }

    return { status: 'empty', project: null, updatedAt: 0 };
  } catch (err) {
    console.warn('Failed to read from IndexedDB:', err);
    return { status: 'error', project: null, updatedAt: 0 };
  }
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

/**
 * Cleanup old rolling autosaves exceeding maxCount
 */
async function cleanupOldAutosaves(db: IDBDatabase, maxCount: number = 15): Promise<void> {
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
  const next = pendingCleanupPromise.then(runCleanup, runCleanup);
  pendingCleanupPromise = next;
  return next;
}

/**
 * Clear all IndexedDB project and autosave data
 */
export function clearIndexedDBStorage(): Promise<boolean> {
  return enqueueStorageOp(async () => {
    await pendingCleanupPromise;
    resetIndexedDBDiffBaseline();
    try {
      const db = await openFontStudioDB();
      const storesToClear = getAvailableStores(db, [
        STORE_PROJECT_META,
        STORE_GLYPHS,
        STORE_PROJECTS,
        STORE_AUTOSAVE,
      ]);
      if (storesToClear.length === 0) return true;

      return await new Promise<boolean>((resolve) => {
        const tx = db.transaction(storesToClear, 'readwrite');
        for (const storeName of storesToClear) {
          tx.objectStore(storeName).clear();
        }

        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
        tx.onabort = () => resolve(false);
      });
    } catch (err) {
      console.warn('Failed to clear IndexedDB:', err);
      return false;
    }
  });
}
