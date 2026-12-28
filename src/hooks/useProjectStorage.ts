import React, { useState, useEffect, useRef, useCallback } from 'react';
import { FontProject } from '../types';
import { createDefaultProject } from '../utils/font/projectDefaults';
import { validateStoredFontProjectWithReport } from '../utils/font/validation';
import {
  clearIndexedDBStorage,
  isQuotaExceededError,
  markIndexedDBDirtyKeys,
} from '../utils/indexedDBStorage';
import {
  setLastAutoSaveTimestamp,
  LOCAL_STORAGE_PROJECT_KEY,
  saveProjectToIndexedDB,
  loadProjectFromIndexedDB,
  normalizeValidatedProject,
  formatRemovedDataNotice,
  preservePreRestoreSnapshot,
} from '../utils/storageManager';
import { isInteractionActive, onNextInteractionIdle } from '../utils/activeInteractionStore';
import { parseJsonSafe } from '../utils/jsonSafety';

export interface ProjectDirtyHint {
  unicodes?: number[];
  ivsKeys?: string[];
  internalIds?: string[];
}

let activeProjectDirtyHint: ProjectDirtyHint | null = null;

/**
 * Run a synchronous `setProject` call with explicit mutated key hints so
 * `markProjectDirtyDiff` skips full O(N) scans over `prev.glyphs` /
 * `prev.ivsVariants` when only known glyph keys changed.
 */
export function withProjectDirtyHint<T>(hint: ProjectDirtyHint, fn: () => T): T {
  const previousHint = activeProjectDirtyHint;
  activeProjectDirtyHint = hint;
  try {
    return fn();
  } finally {
    activeProjectDirtyHint = previousHint;
  }
}

function markProjectDirtyDiff(
  prev: FontProject,
  next: FontProject,
  hint?: ProjectDirtyHint | null
): void {
  if (!next || next === prev) return;
  if (!prev || prev.id !== next.id) {
    markIndexedDBDirtyKeys(next.id, { fullSync: true });
    return;
  }

  const unicodes: number[] = [];
  if (prev.glyphs !== next.glyphs) {
    const prevGlyphs = prev.glyphs || {};
    const nextGlyphs = next.glyphs || {};
    if (hint?.unicodes && hint.unicodes.length > 0) {
      for (let i = 0; i < hint.unicodes.length; i++) {
        const u = hint.unicodes[i];
        if (Number.isFinite(u) && nextGlyphs[u] !== prevGlyphs[u]) {
          unicodes.push(u);
        }
      }
    } else if (!hint?.ivsKeys || hint.ivsKeys.length === 0) {
      for (const k in nextGlyphs) {
        if (!Object.prototype.hasOwnProperty.call(nextGlyphs, k)) continue;
        const u = Number(k);
        if (Number.isFinite(u) && nextGlyphs[u] !== prevGlyphs[u]) {
          unicodes.push(u);
        }
      }
      for (const k in prevGlyphs) {
        if (!Object.prototype.hasOwnProperty.call(prevGlyphs, k)) continue;
        const u = Number(k);
        if (Number.isFinite(u) && !nextGlyphs[u]) {
          unicodes.push(u);
        }
      }
    }
  }

  const ivsKeys: string[] = [];
  if (prev.ivsVariants !== next.ivsVariants) {
    const prevIvs = prev.ivsVariants || {};
    const nextIvs = next.ivsVariants || {};
    if (hint?.ivsKeys && hint.ivsKeys.length > 0) {
      for (let i = 0; i < hint.ivsKeys.length; i++) {
        const k = hint.ivsKeys[i];
        if (nextIvs[k] !== prevIvs[k]) {
          ivsKeys.push(k);
        }
      }
    } else if (!hint?.unicodes || hint.unicodes.length === 0) {
      for (const k in nextIvs) {
        if (!Object.prototype.hasOwnProperty.call(nextIvs, k)) continue;
        if (nextIvs[k] !== prevIvs[k]) {
          ivsKeys.push(k);
        }
      }
      for (const k in prevIvs) {
        if (!Object.prototype.hasOwnProperty.call(prevIvs, k)) continue;
        if (!nextIvs[k]) {
          ivsKeys.push(k);
        }
      }
    }
  }

  const internalIds: string[] = [];
  if (prev.internalGlyphs !== next.internalGlyphs) {
    const prevInternal = prev.internalGlyphs || {};
    const nextInternal = next.internalGlyphs || {};
    if (hint?.internalIds && hint.internalIds.length > 0) {
      for (let i = 0; i < hint.internalIds.length; i++) {
        const id = hint.internalIds[i];
        if (nextInternal[id] !== prevInternal[id]) {
          internalIds.push(id);
        }
      }
    } else if (!hint?.unicodes?.length && !hint?.ivsKeys?.length) {
      for (const id in nextInternal) {
        if (!Object.prototype.hasOwnProperty.call(nextInternal, id)) continue;
        if (nextInternal[id] !== prevInternal[id]) {
          internalIds.push(id);
        }
      }
      for (const id in prevInternal) {
        if (!Object.prototype.hasOwnProperty.call(prevInternal, id)) continue;
        if (!nextInternal[id]) {
          internalIds.push(id);
        }
      }
    }
  }

  if (unicodes.length > 0 || ivsKeys.length > 0 || internalIds.length > 0) {
    markIndexedDBDirtyKeys(next.id, { unicodes, ivsKeys, internalIds });
  }
}

export const LOCAL_STORAGE_KEY = LOCAL_STORAGE_PROJECT_KEY;

/**
 * H5: choose which stored copy to restore by updatedAt. Returns 'db'
 * when the IndexedDB copy is newer or the two are equal (IndexedDB wins
 * ties, as before), 'local' when the LocalStorage copy is newer, and
 * null when neither copy exists. Missing or non-finite updatedAt counts
 * as 0, so a copy without a timestamp never beats a timestamped one.
 */
export function selectNewerStoredProject(
  dbProject: FontProject | null,
  localProject: FontProject | null
): 'db' | 'local' | null {
  if (dbProject && !localProject) return 'db';
  if (localProject && !dbProject) return 'local';
  if (!dbProject || !localProject) return null;
  const dbAt =
    typeof dbProject.updatedAt === 'number' && Number.isFinite(dbProject.updatedAt)
      ? dbProject.updatedAt
      : 0;
  const localAt =
    typeof localProject.updatedAt === 'number' && Number.isFinite(localProject.updatedAt)
      ? localProject.updatedAt
      : 0;
  return localAt > dbAt ? 'local' : 'db';
}

// IndexedDB auto-save retry policy: bounded retries, no infinite loop.
const MAX_INDEXEDDB_AUTO_SAVE_RETRIES = 3;
const INDEXEDDB_AUTO_SAVE_RETRY_DELAY_MS = 5000;
const AUTO_SAVE_ERROR_TOAST_THROTTLE_MS = 120000;
export const LOCAL_STORAGE_SAFE_JSON_BYTES = 3_800_000;

function estimateContourArrayStorageBytes(contours?: { nodes: unknown[] }[]): number {
  if (!contours || contours.length === 0) return 0;
  let bytes = 16;
  for (let i = 0; i < contours.length; i++) {
    bytes += 64 + (contours[i]?.nodes?.length ?? 0) * 105;
  }
  return bytes;
}

function estimateGlyphExtrasBytes(g: FontProject['glyphs'][number]): number {
  let extra = 0;
  if (g.anchors?.length) extra += g.anchors.length * 96;
  if (g.notes) extra += g.notes.length * 2;
  if (g.tags?.length) {
    for (let i = 0; i < g.tags.length; i++) {
      extra += 8 + (g.tags[i]?.length ?? 0) * 2;
    }
  }
  if (g.componentRefs?.length) extra += g.componentRefs.length * 140;
  return extra;
}

/**
 * Fast O(total nodes + pixels) estimate of serialized UTF-16 JSON size for a FontProject
 * without allocating a giant JSON string on the main thread.
 */
export function estimateProjectStorageBytes(project: FontProject): number {
  let bytes = 2048;
  if (project.kerning) {
    bytes += Object.keys(project.kerning).length * 32;
  }
  const glyphs = project.glyphs;
  for (const key in glyphs) {
    if (!Object.prototype.hasOwnProperty.call(glyphs, key)) continue;
    const g = glyphs[key as unknown as number];
    if (!g) continue;
    bytes += 180;
    bytes += estimateContourArrayStorageBytes(g.contours);
    bytes += estimateContourArrayStorageBytes(g.vectorContoursBackup);
    bytes += estimateGlyphExtrasBytes(g);
    if (g.pixelData?.data) {
      bytes += 128 + g.pixelData.data.length * 2.2;
    }
  }
  if (project.ivsVariants) {
    for (const ivsKey in project.ivsVariants) {
      if (!Object.prototype.hasOwnProperty.call(project.ivsVariants, ivsKey)) continue;
      const variant = project.ivsVariants[ivsKey];
      if (!variant?.glyph) continue;
      bytes += 220;
      bytes += estimateContourArrayStorageBytes(variant.glyph.contours);
      bytes += estimateContourArrayStorageBytes(variant.glyph.vectorContoursBackup);
      bytes += estimateGlyphExtrasBytes(variant.glyph);
      if (variant.glyph.pixelData?.data) {
        bytes += 128 + variant.glyph.pixelData.data.length * 2.2;
      }
    }
  }
  if (project.internalGlyphs) {
    for (const internalId in project.internalGlyphs) {
      if (!Object.prototype.hasOwnProperty.call(project.internalGlyphs, internalId)) continue;
      const g = project.internalGlyphs[internalId];
      if (!g) continue;
      bytes += 180;
      bytes += estimateContourArrayStorageBytes(g.contours);
      bytes += estimateContourArrayStorageBytes(g.vectorContoursBackup);
      bytes += estimateGlyphExtrasBytes(g);
      if (g.pixelData?.data) {
        bytes += 128 + g.pixelData.data.length * 2.2;
      }
    }
  }
  if (project.kerningGroups?.length) {
    for (const group of project.kerningGroups) {
      bytes += 96 + (group?.glyphUnicodes?.length ?? 0) * 8;
    }
  }
  if (project.kerningClassPairs?.length) {
    bytes += project.kerningClassPairs.length * 96;
  }
  if (project.openTypeFeatures) {
    const ot = project.openTypeFeatures;
    bytes += 256;
    bytes += (ot.verticalWriting?.substitutions?.length ?? 0) * 140;
    bytes += (ot.ligatures?.length ?? 0) * 180;
    bytes += (ot.contextualAlternates?.length ?? 0) * 200;
    bytes += (ot.stylisticSets?.length ?? 0) * 160;
    bytes += (ot.customKerningPairs?.length ?? 0) * 120;
    bytes += (ot.palt?.paltList?.length ?? 0) * 140;
    bytes += (ot.palt?.vpalList?.length ?? 0) * 140;
    if (ot.customFeaSource) {
      bytes += ot.customFeaSource.length * 2;
    }
  }
  if (project.mojikumiSettings) {
    bytes += 1024;
  }
  if (project.masters?.length) {
    for (const master of project.masters) {
      bytes += 160;
      const mGlyphs = master?.glyphs;
      if (!mGlyphs) continue;
      for (const mk in mGlyphs) {
        if (!Object.prototype.hasOwnProperty.call(mGlyphs, mk)) continue;
        const mg = mGlyphs[mk as unknown as number];
        if (!mg) continue;
        bytes += 160;
        bytes += estimateContourArrayStorageBytes(mg.contours);
        bytes += estimateContourArrayStorageBytes(mg.vectorContoursBackup);
        bytes += estimateGlyphExtrasBytes(mg);
        if (mg.pixelData?.data) {
          bytes += 128 + mg.pixelData.data.length * 2.2;
        }
      }
    }
  }
  return Math.ceil(bytes);
}

interface UseProjectStorageOptions {
  onShowToast: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  autoSaveEnabled?: boolean;
  autoSaveIntervalMs?: number;
}

export function useProjectStorage({
  onShowToast,
  autoSaveEnabled = true,
  autoSaveIntervalMs = 2000,
}: UseProjectStorageOptions) {
  const effectiveAutoSaveIntervalMs = Math.max(500, Math.min(30000, Math.round(autoSaveIntervalMs || 2000)));
  const autoSaveEnabledRef = useRef(autoSaveEnabled);
  autoSaveEnabledRef.current = autoSaveEnabled;
  const isHydratedRef = useRef(false);
  const lastHydratedUpdatedAtRef = useRef<number | null>(null);
  const lastHydratedProjectRef = useRef<FontProject | null>(null);
  const [isStorageLoading, setIsStorageLoading] = useState(true);

  // Restore failure state (1-1): set when stored data exists but cannot be
  // loaded or validated. While set, auto-save stays stopped so the stored
  // data is not silently overwritten with a default project. Exposed so
  // App can render it; the failure is also shown with a Toast.
  const [restoreFailed, setRestoreFailed] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const restoreFailedRef = useRef(false);
  const indexedDbWriteBlockedRef = useRef(false);
  const [restoreAttempt, setRestoreAttempt] = useState(0);

  // Auto-save failure state (1-3): retained pending data is kept in
  // pendingIndexedDbProjectRef and can be retried with retryAutoSave.
  const [autoSaveFailed, setAutoSaveFailed] = useState(false);
  const [autoSaveError, setAutoSaveError] = useState<string | null>(null);

  // Initialize with a clean default project while IndexedDB is read
  const [project, setProjectState] = useState<FontProject>(() => createDefaultProject());
  const projectRef = useRef<FontProject>(project);

  // Keep projectRef in sync at the setProject call site, not only in
  // the effect below: two setProject calls in one tick used to leave
  // projectRef pointing at the pre-first-change project, so the second
  // history commit snapshotted the wrong "before" state. The updater
  // form is resolved against projectRef.current, which is always the
  // latest project because every set goes through here. The wrapper
  // keeps the same signature (and a stable identity) as the raw
  // setter, so callers are unaffected.
  const setProject = useCallback((update: React.SetStateAction<FontProject>) => {
    const dirtyHint = activeProjectDirtyHint;
    activeProjectDirtyHint = null;
    const prev = projectRef.current;
    const next =
      typeof update === 'function'
        ? (update as (prev: FontProject) => FontProject)(prev)
        : update;
    if (isHydratedRef.current && !indexedDbWriteBlockedRef.current && next !== prev) {
      markProjectDirtyDiff(prev, next, dirtyHint);
    }
    projectRef.current = next;
    setProjectState(next);
  }, []);

  useEffect(() => {
    projectRef.current = project;
  }, [project]);

  // Keep the latest onShowToast in a ref so async callbacks do not capture
  // a stale closure and hydration does not need to re-run when it changes.
  const onShowToastRef = useRef(onShowToast);
  useEffect(() => {
    onShowToastRef.current = onShowToast;
  }, [onShowToast]);

  // Quota warning throttle ref & timers
  const lastQuotaWarningRef = useRef<number>(0);
  const lastAutoSaveErrorToastRef = useRef<number>(0);
  const autoSaveTimerRef = useRef<NodeJS.Timeout | null>(null);
  const pendingIndexedDbProjectRef = useRef<{ project: FontProject; seq: number; waitingForRetry?: boolean } | null>(null);
  const saveRequestSeqRef = useRef<number>(0);
  const lastQueueSavedRef = useRef<boolean>(true);
  const autoSaveRetryCountRef = useRef<number>(0);
  const autoSaveRetryTimerRef = useRef<NodeJS.Timeout | null>(null);
  // Serialized IndexedDB save queue. Each call returns a promise that
  // resolves to whether that project was saved (1-6), so callers can
  // confirm the save instead of assuming it succeeded.
  const saveQueueRef = useRef<Promise<boolean>>(Promise.resolve(true));
  const saveProjectToIndexedDbWhenIdleRef = useRef<(nextProject: FontProject) => Promise<boolean>>(async () => false);
  // Last save completed while the page was hidden (8-12): used to skip a
  // duplicate save in beforeunload/pagehide when the same project object was already saved.
  const lastHiddenSaveRef = useRef<{
    project: FontProject;
    updatedAt: number;
    localSaved: boolean;
    indexedDbSaved: boolean;
  } | null>(null);
  const lastUnloadSavedProjectRef = useRef<FontProject | null>(null);
  const lastLocalSavedProjectRef = useRef<FontProject | null>(null);
  const localSaveSeqRef = useRef<number>(0);
  const cancelIdleAutoSaveRef = useRef<(() => void) | null>(null);
  const lastLocalStorageQuotaBypassRef = useRef<{
    projectId: string;
    estimatedBytes: number;
  } | null>(null);

  const shouldSkipLocalStorageMirror = useCallback((targetProject: FontProject) => {
    const estimatedBytes = estimateProjectStorageBytes(targetProject);
    if (estimatedBytes > LOCAL_STORAGE_SAFE_JSON_BYTES) {
      return { skip: true as const, reason: 'oversized' as const, estimatedBytes };
    }
    const prevBypass = lastLocalStorageQuotaBypassRef.current;
    if (
      prevBypass &&
      prevBypass.projectId === targetProject.id &&
      estimatedBytes >= prevBypass.estimatedBytes * 0.9
    ) {
      return { skip: true as const, reason: 'quota' as const, estimatedBytes };
    }
    if (prevBypass && (prevBypass.projectId !== targetProject.id || estimatedBytes < prevBypass.estimatedBytes * 0.9)) {
      lastLocalStorageQuotaBypassRef.current = null;
    }
    return { skip: false as const, reason: null, estimatedBytes };
  }, []);

  const saveProjectToIndexedDbWhenIdle = useCallback((nextProject: FontProject): Promise<boolean> => {
    if (!isHydratedRef.current) return Promise.resolve(false);
    if (restoreFailedRef.current || indexedDbWriteBlockedRef.current) return Promise.resolve(false);
    const seq = ++saveRequestSeqRef.current;
    pendingIndexedDbProjectRef.current = { project: nextProject, seq };
    if (autoSaveRetryTimerRef.current) {
      clearTimeout(autoSaveRetryTimerRef.current);
      autoSaveRetryTimerRef.current = null;
    }
    const run = saveQueueRef.current.then(async () => {
      const entry = pendingIndexedDbProjectRef.current;
      if (!entry) {
        return lastQueueSavedRef.current;
      }
      if (entry.waitingForRetry) {
        return false;
      }
      pendingIndexedDbProjectRef.current = null;
      const saved = await saveProjectToIndexedDB(entry.project);
      lastQueueSavedRef.current = saved;
      if (!saved) {
        // Keep the failed snapshot for retry ONLY if no newer edit arrived while saving.
        if (!pendingIndexedDbProjectRef.current) {
          pendingIndexedDbProjectRef.current = { ...entry, waitingForRetry: true };
          autoSaveRetryCountRef.current += 1;
          if (autoSaveRetryCountRef.current <= MAX_INDEXEDDB_AUTO_SAVE_RETRIES) {
            if (!autoSaveRetryTimerRef.current) {
              autoSaveRetryTimerRef.current = setTimeout(() => {
                autoSaveRetryTimerRef.current = null;
                const pending = pendingIndexedDbProjectRef.current;
                if (pending) {
                  void saveProjectToIndexedDbWhenIdleRef.current(pending.project);
                }
              }, INDEXEDDB_AUTO_SAVE_RETRY_DELAY_MS);
            }
          } else {
            const message = '自動保存に失敗しました。編集内容は保持されています。再試行してください。';
            setAutoSaveFailed(true);
            setAutoSaveError(message);
            onShowToastRef.current(message, 'error');
          }
        } else {
          // A newer snapshot arrived while the stale write failed; reset failure count for it.
          autoSaveRetryCountRef.current = 0;
        }
        return false;
      }
      autoSaveRetryCountRef.current = 0;
      setAutoSaveFailed(false);
      setAutoSaveError(null);
      return true;
    });
    // Keep the queue alive after a rejection so later saves still run.
    saveQueueRef.current = run.catch(() => false);
    return run;
  }, []);

  useEffect(() => {
    saveProjectToIndexedDbWhenIdleRef.current = saveProjectToIndexedDbWhenIdle;
  }, [saveProjectToIndexedDbWhenIdle]);

  // Clear a pending retry timer on unmount.
  useEffect(() => {
    return () => {
      if (autoSaveRetryTimerRef.current) {
        clearTimeout(autoSaveRetryTimerRef.current);
        autoSaveRetryTimerRef.current = null;
      }
    };
  }, []);

  const retryAutoSave = useCallback(() => {
    autoSaveRetryCountRef.current = 0;
    setAutoSaveFailed(false);
    setAutoSaveError(null);
    if (!isHydratedRef.current || restoreFailedRef.current) return;
    const pending = pendingIndexedDbProjectRef.current?.project ?? projectRef.current;
    void saveProjectToIndexedDbWhenIdle(pending);
  }, [saveProjectToIndexedDbWhenIdle]);

  // Priority 1: Hydrate from IndexedDB (Source of Truth) as top priority on initial mount
  useEffect(() => {
    let isCancelled = false;

    async function hydrateInitialStorage() {
      // Reset the failure flags for a fresh attempt (including retryRestore).
      restoreFailedRef.current = false;
      indexedDbWriteBlockedRef.current = false;
      setRestoreFailed(false);
      setRestoreError(null);
      let storedDataFound = false;
      let restoreFailure: string | null = null;

      try {
        // H5: read both stores and adopt the newer copy by updatedAt.
        // IndexedDB is no longer adopted blindly: a LocalStorage copy
        // written later (for example by the synchronous save on page
        // close, when the IndexedDB write did not finish in time) wins.
        // When IndexedDB cannot be read at all, its data may still be
        // newer, so a LocalStorage copy is used only as a fallback and is
        // not written back over the unreadable IndexedDB data.
        type ValidatedCandidate = ReturnType<typeof normalizeValidatedProject>;
        let dbCandidate: ValidatedCandidate | null = null;
        let dbRaw: unknown = null;
        let dbUnreadable = false;
        let localCandidate: ValidatedCandidate | null = null;
        let localRaw: unknown = null;

        // 1. Try reading from IndexedDB. A read failure ('error') is not
        // "no data" (1-1): record it and fall through to the LocalStorage
        // fallback, but never treat it as an empty store.
        const dbResult = await loadProjectFromIndexedDB();
        if (dbResult.status === 'error') {
          storedDataFound = true;
          dbUnreadable = true;
          restoreFailure = 'IndexedDBに保存されたプロジェクトデータの読み込みに失敗しました。';
        } else if (dbResult.status === 'ok' && dbResult.project) {
          storedDataFound = true;
          dbRaw = dbResult.project;
          const validated = normalizeValidatedProject(
            validateStoredFontProjectWithReport(dbResult.project)
          );
          if (validated.project) {
            dbCandidate = validated;
          } else {
            restoreFailure = 'IndexedDBに保存されたプロジェクトデータが無効なため、復元できませんでした。';
          }
        }

        // 2. Read LocalStorage as a candidate, not only as a fallback.
        try {
          const savedLocal = localStorage.getItem(LOCAL_STORAGE_KEY);
          if (savedLocal) {
            storedDataFound = true;
            let parsed: unknown;
            try {
              parsed = parseJsonSafe(savedLocal);
            } catch (e) {
              console.warn('LocalStorage data failed JSON parsing:', e);
              if (!restoreFailure) {
                restoreFailure = 'LocalStorageに保存されたプロジェクトデータの読み込みに失敗しました。';
              }
              parsed = undefined;
            }
            if (parsed !== undefined) {
              localRaw = parsed;
              const validated = normalizeValidatedProject(
                validateStoredFontProjectWithReport(parsed)
              );
              if (validated.project) {
                localCandidate = validated;
              } else if (!restoreFailure) {
                restoreFailure = 'LocalStorageに保存されたプロジェクトデータが無効なため、復元できませんでした。';
              }
            }
          }
        } catch (e) {
          console.warn('LocalStorage data failed integrity validation:', e);
          storedDataFound = true;
          if (!restoreFailure) {
            restoreFailure = 'LocalStorageに保存されたプロジェクトデータの読み込みに失敗しました。';
          }
        }

        // 3. Adopt the newer of the two validated candidates.
        const chosenSource = selectNewerStoredProject(
          dbCandidate?.project ?? null,
          localCandidate?.project ?? null
        );
        if (chosenSource && !isCancelled) {
          const chosen = chosenSource === 'db' ? dbCandidate! : localCandidate!;
          const chosenRaw = chosenSource === 'db' ? dbRaw : localRaw;
          const { project: validated, removed, warnings, removedGlyphLabels } = chosen;
          // Unreachable: selectNewerStoredProject only picks a copy that exists.
          if (!validated) return;
          if (removed) preservePreRestoreSnapshot(chosenRaw);
          projectRef.current = validated;
          lastHydratedUpdatedAtRef.current = validated.updatedAt ?? null;
          lastHydratedProjectRef.current = validated;
          setProject(validated);
          isHydratedRef.current = true;
          setIsStorageLoading(false);
          const removedNotice = formatRemovedDataNotice(removed, warnings, removedGlyphLabels);
          if (removedNotice) {
            onShowToastRef.current(removedNotice, 'warning');
          }
          if (chosenSource === 'local') {
            if (dbUnreadable) {
              // IndexedDB could not be read, so the LocalStorage
              // copy is used instead. Block IndexedDB writes for this
              // session so auto-save never wipes potentially newer
              // unreadable IndexedDB data.
              indexedDbWriteBlockedRef.current = true;
              onShowToastRef.current(
                `${restoreFailure} 古いLocalStorageのコピーを表示しています。IndexedDBのデータは上書きしていません。`,
                'warning'
              );
            } else {
              markIndexedDBDirtyKeys(validated.id, { fullSync: true });
              if (dbCandidate?.project) {
                onShowToastRef.current(
                  'LocalStorageにIndexedDBより新しい保存がありました。新しい方のコピーを復元しました。',
                  'info'
                );
              }
            }
          }
          return;
        }

        // 4. Fallback to fresh default project if nothing was in storage.
        // If stored data existed but could not be restored, do not silently
        // overwrite it with a default project: keep the default only in
        // memory, leave hydration incomplete so auto-save stays stopped,
        // and wait for the user to choose retry or discard.
        if (!isCancelled) {
          if (storedDataFound && restoreFailure) {
            console.warn('Stored project failed validation/loading; pausing auto-save until user chooses retry or discard:', restoreFailure);
            const defaultProject = createDefaultProject();
            projectRef.current = defaultProject;
            lastHydratedUpdatedAtRef.current = defaultProject.updatedAt ?? null;
            lastHydratedProjectRef.current = defaultProject;
            setProject(defaultProject);
            restoreFailedRef.current = true;
            setRestoreFailed(true);
            setRestoreError(restoreFailure);
            setIsStorageLoading(false);
            onShowToastRef.current(
              `${restoreFailure} 既存データを保護するため自動保存を停止しました。再試行または破棄を選択してください。`,
              'error'
            );
            return;
          }
          const defaultProject = createDefaultProject();
          projectRef.current = defaultProject;
          lastHydratedUpdatedAtRef.current = defaultProject.updatedAt ?? null;
          lastHydratedProjectRef.current = defaultProject;
          setProject(defaultProject);
          isHydratedRef.current = true;
          setIsStorageLoading(false);
        }
      } catch (err) {
        console.warn('Failed to load project from storage:', err);
        if (!isCancelled) {
          const message = '保存されたプロジェクトデータの読み込みに失敗しました。';
          const defaultProject = createDefaultProject();
          projectRef.current = defaultProject;
          lastHydratedUpdatedAtRef.current = defaultProject.updatedAt ?? null;
          lastHydratedProjectRef.current = defaultProject;
          setProject(defaultProject);
          restoreFailedRef.current = true;
          setRestoreFailed(true);
          setRestoreError(message);
          setIsStorageLoading(false);
          onShowToastRef.current(
            `${message} 既存データを保護するため自動保存を停止しました。再試行または破棄を選択してください。`,
            'error'
          );
        }
      }
    }

    void hydrateInitialStorage();

    return () => {
      isCancelled = true;
    };
  }, [restoreAttempt, setProject]);

  // Retry hydration after a restore failure, chosen by the user.
  const retryRestore = useCallback(() => {
    restoreFailedRef.current = false;
    indexedDbWriteBlockedRef.current = false;
    setRestoreFailed(false);
    setRestoreError(null);
    setIsStorageLoading(true);
    setRestoreAttempt((attempt) => attempt + 1);
  }, []);

  // Discard the unrestorable stored data and start from a default project,
  // chosen by the user. Only after this choice does auto-save resume and
  // overwrite the stored data with the default project.
  const discardCorruptDataAndStartFresh = useCallback(() => {
    const defaultProject = createDefaultProject();
    projectRef.current = defaultProject;
    lastHydratedUpdatedAtRef.current = defaultProject.updatedAt ?? null;
    lastHydratedProjectRef.current = defaultProject;
    restoreFailedRef.current = false;
    indexedDbWriteBlockedRef.current = false;
    setRestoreFailed(false);
    setRestoreError(null);
    setProject(defaultProject);
    isHydratedRef.current = true;
    setIsStorageLoading(false);
    onShowToastRef.current('破損した保存データを破棄し、新規プロジェクトで開始します。', 'warning');
    void (async () => {
      // Remove the corrupt stored data first so it cannot be restored
      // again (1-2). The IndexedDB clear runs before the fresh save so
      // the two do not race.
      let indexedDbCleared = false;
      try {
        indexedDbCleared = await clearIndexedDBStorage();
      } catch (e) {
        console.warn('Failed to clear IndexedDB while discarding corrupt data:', e);
      }
      try {
        localStorage.removeItem(LOCAL_STORAGE_KEY);
      } catch (e) {
        console.warn('Failed to remove corrupt LocalStorage data:', e);
      }
      if (!indexedDbCleared) {
        onShowToastRef.current(
          '破損したIndexedDBデータの削除に失敗しました。新規プロジェクトの保存を試みます。',
          'error'
        );
      }
      // Only write the fresh project if the user has not already replaced or edited it while clearing.
      if (projectRef.current !== defaultProject) {
        return;
      }
      // Force-save the fresh project now: the auto-save effect skips this
      // project because its updatedAt matches the hydrated value, so
      // without this the corrupt data would linger until the next edit.
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(defaultProject));
        lastLocalSavedProjectRef.current = defaultProject;
        localSaveSeqRef.current += 1;
        setLastAutoSaveTimestamp(Date.now());
      } catch (e) {
        console.warn('Failed to write fresh project to LocalStorage:', e);
      }
      await saveProjectToIndexedDbWhenIdle(defaultProject);
    })();
  }, [saveProjectToIndexedDbWhenIdle, setProject]);

  // Auto-save effect: ONLY runs after hydration is complete to prevent overwriting IndexedDB with stale/default data
  useEffect(() => {
    if (!autoSaveEnabled) {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
      cancelIdleAutoSaveRef.current?.();
      cancelIdleAutoSaveRef.current = null;
      return;
    }
    if (isStorageLoading || !isHydratedRef.current || restoreFailedRef.current) {
      return;
    }
    if (
      lastHydratedUpdatedAtRef.current !== null &&
      project === lastHydratedProjectRef.current &&
      project.updatedAt === lastHydratedUpdatedAtRef.current
    ) {
      return;
    }
    lastHydratedUpdatedAtRef.current = null;
    lastHydratedProjectRef.current = null;

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }
    cancelIdleAutoSaveRef.current?.();
    cancelIdleAutoSaveRef.current = null;

    const executeAutoSave = async () => {
      if (!isHydratedRef.current || restoreFailedRef.current || !autoSaveEnabledRef.current) return;

      if (isInteractionActive()) {
        cancelIdleAutoSaveRef.current?.();
        cancelIdleAutoSaveRef.current = onNextInteractionIdle(() => {
          cancelIdleAutoSaveRef.current = null;
          void executeAutoSave();
        });
        return;
      }

      const targetProject = projectRef.current;
      const saveSeqBeforeIdb = localSaveSeqRef.current;

      // 1. Write to IndexedDB (Primary Source of Truth, no 5MB quota constraint).
      // Wait for the result before reporting anything about the save (1-6).
      const indexedDbSaved = await saveProjectToIndexedDbWhenIdle(targetProject);

      if (
        lastLocalSavedProjectRef.current === targetProject ||
        localSaveSeqRef.current !== saveSeqBeforeIdb
      ) {
        if (indexedDbSaved) {
          setLastAutoSaveTimestamp(Date.now());
        }
        return;
      }

      // 2. Best-effort mirror to LocalStorage (skip synchronous JSON.stringify when oversized)
      const mirrorCheck = shouldSkipLocalStorageMirror(targetProject);
      if (mirrorCheck.skip) {
        if (indexedDbSaved) {
          setLastAutoSaveTimestamp(Date.now());
        }
        if (Date.now() - lastQuotaWarningRef.current > AUTO_SAVE_ERROR_TOAST_THROTTLE_MS) {
          lastQuotaWarningRef.current = Date.now();
          if (indexedDbSaved) {
            onShowToastRef.current(
              'プロジェクトが大容量のためIndexedDBに完全保存されています（LocalStorage上限回避中）。',
              'info'
            );
          } else {
            onShowToastRef.current(
              'プロジェクトが大容量のためLocalStorage上限を超過しました。IndexedDBへの保存が確認できていません。編集内容は保持されています。',
              'error'
            );
          }
        }
        return;
      }

      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(targetProject));
        lastLocalSavedProjectRef.current = targetProject;
        localSaveSeqRef.current += 1;
        setLastAutoSaveTimestamp(Date.now());
      } catch (e: unknown) {
        const isQuota = isQuotaExceededError(e);
        if (isQuota) {
          lastLocalStorageQuotaBypassRef.current = {
            projectId: targetProject.id,
            estimatedBytes: mirrorCheck.estimatedBytes,
          };
        }
        if (isQuota && Date.now() - lastQuotaWarningRef.current > AUTO_SAVE_ERROR_TOAST_THROTTLE_MS) {
          lastQuotaWarningRef.current = Date.now();
          if (indexedDbSaved) {
            onShowToastRef.current(
              'プロジェクトが大容量のためLocalStorage上限を超過しました。IndexedDBに完全保存されています。',
              'info'
            );
          } else {
            onShowToastRef.current(
              'プロジェクトが大容量のためLocalStorage上限を超過しました。IndexedDBへの保存が確認できていません。編集内容は保持されています。',
              'error'
            );
          }
        } else if (!isQuota && Date.now() - lastAutoSaveErrorToastRef.current > AUTO_SAVE_ERROR_TOAST_THROTTLE_MS) {
          lastAutoSaveErrorToastRef.current = Date.now();
          onShowToastRef.current(
            '自動保存の一部（LocalStorageへの書き込み）に失敗しました。編集内容は保持されています。',
            'error'
          );
        }
      }
    };

    autoSaveTimerRef.current = setTimeout(() => {
      void executeAutoSave();
    }, effectiveAutoSaveIntervalMs);

    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }
      cancelIdleAutoSaveRef.current?.();
      cancelIdleAutoSaveRef.current = null;
    };
  }, [
    autoSaveEnabled,
    effectiveAutoSaveIntervalMs,
    isStorageLoading,
    project,
    saveProjectToIndexedDbWhenIdle,
    shouldSkipLocalStorageMirror,
  ]);

  // Persist the recovery copy before leaving (guarded against saving pre-hydration)
  useEffect(() => {
    const persistBeforeLeave = () => {
      if (!autoSaveEnabledRef.current || !isHydratedRef.current || restoreFailedRef.current) return;
      const currentProject = projectRef.current;
      // Skip when this exact project object was already persisted by hidden-state or an earlier unload event
      const hiddenSave = lastHiddenSaveRef.current;
      if (
        hiddenSave &&
        hiddenSave.project === currentProject &&
        hiddenSave.localSaved &&
        hiddenSave.indexedDbSaved
      ) {
        return;
      }
      if (lastUnloadSavedProjectRef.current === currentProject) {
        return;
      }
      lastUnloadSavedProjectRef.current = currentProject;
      const mirrorCheck = shouldSkipLocalStorageMirror(currentProject);
      if (!mirrorCheck.skip) {
        try {
          localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(currentProject));
          lastLocalSavedProjectRef.current = currentProject;
          localSaveSeqRef.current += 1;
          setLastAutoSaveTimestamp(Date.now());
        } catch (error) {
          if (isQuotaExceededError(error)) {
            lastLocalStorageQuotaBypassRef.current = {
              projectId: currentProject.id,
              estimatedBytes: mirrorCheck.estimatedBytes,
            };
          }
          console.warn('Final localStorage project save failed:', error);
        }
      }
      // Best-effort IndexedDB save of the latest edits before the page closes.
      // IndexedDB writes are asynchronous and may not complete before unload;
      // the synchronous LocalStorage write above is attempted only when within quota.
      void saveProjectToIndexedDbWhenIdleRef.current(currentProject);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (!autoSaveEnabledRef.current || !isHydratedRef.current || restoreFailedRef.current) return;
        // Flush any scheduled retry immediately instead of waiting for it.
        if (autoSaveRetryTimerRef.current) {
          clearTimeout(autoSaveRetryTimerRef.current);
          autoSaveRetryTimerRef.current = null;
        }
        const snapshot = projectRef.current;
        // Save while the page is hidden, where a toast can still be shown
        // (8-12). beforeunload/pagehide cannot display a failure, so this is the
        // place where a last-moment save failure is reported.
        void (async () => {
          const mirrorCheck = shouldSkipLocalStorageMirror(snapshot);
          let localSaved = false;
          if (!mirrorCheck.skip) {
            try {
              localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(snapshot));
              lastLocalSavedProjectRef.current = snapshot;
              localSaveSeqRef.current += 1;
              setLastAutoSaveTimestamp(Date.now());
              localSaved = true;
            } catch (error) {
              if (isQuotaExceededError(error)) {
                lastLocalStorageQuotaBypassRef.current = {
                  projectId: snapshot.id,
                  estimatedBytes: mirrorCheck.estimatedBytes,
                };
              }
              console.warn('Visibility-change project save failed:', error);
            }
          }
          const indexedDbSaved = await saveProjectToIndexedDbWhenIdle(snapshot);
          if (mirrorCheck.skip && indexedDbSaved) {
            setLastAutoSaveTimestamp(Date.now());
          }
          lastHiddenSaveRef.current = {
            project: snapshot,
            updatedAt: snapshot.updatedAt,
            localSaved: localSaved || mirrorCheck.skip,
            indexedDbSaved,
          };
          if (!localSaved && !mirrorCheck.skip) {
            if (indexedDbSaved) {
              onShowToastRef.current(
                '終了直前のLocalStorageへの保存に失敗しましたが、IndexedDBに保存しました。',
                'warning'
              );
            } else {
              onShowToastRef.current(
                '終了直前の保存に失敗しました。IndexedDBへの保存も確認できていません。編集内容は保持されています。',
                'error'
              );
            }
          } else if (mirrorCheck.skip && !indexedDbSaved) {
            onShowToastRef.current(
              '終了直前の保存に失敗しました。IndexedDBへの保存が確認できていません。編集内容は保持されています。',
              'error'
            );
          }
        })();
      }
    };

    window.addEventListener('beforeunload', persistBeforeLeave);
    window.addEventListener('pagehide', persistBeforeLeave);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', persistBeforeLeave);
      window.removeEventListener('pagehide', persistBeforeLeave);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [saveProjectToIndexedDbWhenIdle, shouldSkipLocalStorageMirror]);

  return {
    project,
    setProject,
    projectRef,
    saveProjectToIndexedDbWhenIdle,
    isStorageLoading,
    restoreFailed,
    restoreError,
    retryRestore,
    discardCorruptDataAndStartFresh,
    autoSaveFailed,
    autoSaveError,
    retryAutoSave,
  };
}
