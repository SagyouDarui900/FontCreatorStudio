import React, { useState, useEffect, useRef, useCallback } from 'react';
import { FontProject } from '../types';
import { createDefaultProject } from '../utils/font/projectDefaults';
import { saveProjectToIndexedDB } from '../utils/storageManager';
import {
  type ProjectDirtyHint,
  INDEXEDDB_AUTO_SAVE_RETRY_DELAY_MS,
  LOCAL_STORAGE_KEY,
  LOCAL_STORAGE_SAFE_JSON_BYTES,
  MAX_INDEXEDDB_AUTO_SAVE_RETRIES,
  consumeProjectDirtyHint,
  estimateProjectStorageBytes,
  markProjectDirtyDiff,
  selectNewerStoredProject,
  withProjectDirtyHint,
} from './projectStorage/projectStorageHelpers';
import { useProjectHydration } from './projectStorage/useProjectHydration';
import { useProjectPersistenceEffects } from './projectStorage/useProjectPersistenceEffects';

export {
  type ProjectDirtyHint,
  LOCAL_STORAGE_KEY,
  LOCAL_STORAGE_SAFE_JSON_BYTES,
  estimateProjectStorageBytes,
  selectNewerStoredProject,
  withProjectDirtyHint,
};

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
    const dirtyHint = consumeProjectDirtyHint();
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
  const notifiedOversizedInfoProjectIdsRef = useRef<Set<string>>(new Set());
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

  const { retryRestore, discardCorruptDataAndStartFresh } = useProjectHydration({
    restoreAttempt,
    setRestoreAttempt,
    setIsStorageLoading,
    setRestoreFailed,
    setRestoreError,
    isHydratedRef,
    lastHydratedUpdatedAtRef,
    lastHydratedProjectRef,
    restoreFailedRef,
    indexedDbWriteBlockedRef,
    projectRef,
    setProject,
    onShowToastRef,
    lastLocalSavedProjectRef,
    localSaveSeqRef,
    saveProjectToIndexedDbWhenIdle,
  });

  useProjectPersistenceEffects({
    autoSaveEnabled,
    effectiveAutoSaveIntervalMs,
    isStorageLoading,
    project,
    autoSaveEnabledRef,
    isHydratedRef,
    restoreFailedRef,
    lastHydratedUpdatedAtRef,
    lastHydratedProjectRef,
    projectRef,
    onShowToastRef,
    lastQuotaWarningRef,
    notifiedOversizedInfoProjectIdsRef,
    lastAutoSaveErrorToastRef,
    autoSaveTimerRef,
    autoSaveRetryTimerRef,
    saveProjectToIndexedDbWhenIdleRef,
    lastHiddenSaveRef,
    lastUnloadSavedProjectRef,
    lastLocalSavedProjectRef,
    localSaveSeqRef,
    cancelIdleAutoSaveRef,
    lastLocalStorageQuotaBypassRef,
    saveProjectToIndexedDbWhenIdle,
    shouldSkipLocalStorageMirror,
  });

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
