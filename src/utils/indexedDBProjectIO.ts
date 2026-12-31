import { FontProject } from '../types';
import {
  ACTIVE_PROJECT_ID,
  buildIndexedDBGlyphKey,
  buildIndexedDBInternalGlyphKey,
  buildIndexedDBIvsKey,
  buildMetadataRecord,
  captureDiffBaseline,
  enqueueStorageOp,
  getAvailableStores,
  GLYPH_PROJECT_INDEX,
  idbRuntimeState,
  IndexedDBAutoSaveEntry,
  IndexedDBGlyphRecord,
  IndexedDBLoadResult,
  IndexedDBProjectMetadataRecord,
  IndexedDBSaveDiffOptions,
  isQuotaExceededError,
  LARGE_PROJECT_AUTOSAVE_GLYPH_THRESHOLD,
  LARGE_PROJECT_AUTOSAVE_THROTTLE_MS,
  markIndexedDBDirtyKeys,
  openFontStudioDB,
  PendingDirtyHints,
  reassembleProjectFromV2,
  resetIndexedDBDiffBaseline,
  STORE_AUTOSAVE,
  STORE_GLYPHS,
  STORE_PROJECT_META,
  STORE_PROJECTS,
} from './indexedDBCore';
import { cleanupOldAutosaves } from './indexedDBAutosave';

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

  const baseline = idbRuntimeState.savedDiffBaseline;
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
    const startEpoch = idbRuntimeState.storageEpoch;
    const consumedHints = idbRuntimeState.pendingDirtyHintsByProject.get(project.id);
    if (consumedHints) {
      idbRuntimeState.pendingDirtyHintsByProject.delete(project.id);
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
      if (idbRuntimeState.storageEpoch === startEpoch) {
        idbRuntimeState.savedDiffBaseline = captureDiffBaseline(project);
      }

      // 2. Put rolling autosave entry (separate transaction, best effort).
      // Large projects (1000+ glyphs) throttle history snapshots and keep fewer copies
      // to prevent QuotaExceededError spikes on every single-glyph edit.
      const isLargeProject = glyphCount >= LARGE_PROJECT_AUTOSAVE_GLYPH_THRESHOLD;
      const autosaveFingerprint = `${project.id}:${projectUpdatedAt}:${glyphCount}`;
      const shouldWriteAutosaveHistory =
        autosaveFingerprint !== idbRuntimeState.lastAutosaveFingerprint &&
        (!isLargeProject ||
          idbRuntimeState.lastLargeAutosaveSnapshotAt === 0 ||
          now - idbRuntimeState.lastLargeAutosaveSnapshotAt >= LARGE_PROJECT_AUTOSAVE_THROTTLE_MS);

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
          if (idbRuntimeState.storageEpoch === startEpoch) {
            idbRuntimeState.lastAutosaveFingerprint = autosaveFingerprint;
            if (isLargeProject) {
              idbRuntimeState.lastLargeAutosaveSnapshotAt = now;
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
      if (consumedHints && idbRuntimeState.storageEpoch === startEpoch) {
        markIndexedDBDirtyKeys(project.id, consumedHints);
      }
      console.warn('IndexedDB auto-save failed:', err);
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
      idbRuntimeState.savedDiffBaseline = captureDiffBaseline(v2Result.project);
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
        idbRuntimeState.savedDiffBaseline = captureDiffBaseline(legacyResult.project);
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
 * Clear all IndexedDB project and autosave data
 */
export function clearIndexedDBStorage(): Promise<boolean> {
  return enqueueStorageOp(async () => {
    await idbRuntimeState.pendingCleanupPromise;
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
