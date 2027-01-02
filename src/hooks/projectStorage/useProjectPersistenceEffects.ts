import React, { useEffect } from 'react';
import { FontProject } from '../../types';
import { isQuotaExceededError } from '../../utils/indexedDBStorage';
import { setLastAutoSaveTimestamp } from '../../utils/storageManager';
import { isInteractionActive, onNextInteractionIdle } from '../../utils/activeInteractionStore';
import {
  AUTO_SAVE_ERROR_TOAST_THROTTLE_MS,
  hasSessionNotifiedOversizedProject,
  LOCAL_STORAGE_KEY,
  markSessionNotifiedOversizedProject,
} from './projectStorageHelpers';

type ToastFn = (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;

type LocalStorageMirrorCheck =
  | { skip: true; reason: 'oversized' | 'quota'; estimatedBytes: number }
  | { skip: false; reason: null; estimatedBytes: number };

interface UseProjectPersistenceEffectsParams {
  autoSaveEnabled: boolean;
  effectiveAutoSaveIntervalMs: number;
  isStorageLoading: boolean;
  project: FontProject;
  autoSaveEnabledRef: React.MutableRefObject<boolean>;
  isHydratedRef: React.MutableRefObject<boolean>;
  restoreFailedRef: React.MutableRefObject<boolean>;
  lastHydratedUpdatedAtRef: React.MutableRefObject<number | null>;
  lastHydratedProjectRef: React.MutableRefObject<FontProject | null>;
  projectRef: React.MutableRefObject<FontProject>;
  onShowToastRef: React.MutableRefObject<ToastFn>;
  lastQuotaWarningRef: React.MutableRefObject<number>;
  notifiedOversizedInfoProjectIdsRef: React.MutableRefObject<Set<string>>;
  lastAutoSaveErrorToastRef: React.MutableRefObject<number>;
  autoSaveTimerRef: React.MutableRefObject<NodeJS.Timeout | null>;
  autoSaveRetryTimerRef: React.MutableRefObject<NodeJS.Timeout | null>;
  saveProjectToIndexedDbWhenIdleRef: React.MutableRefObject<(nextProject: FontProject) => Promise<boolean>>;
  lastHiddenSaveRef: React.MutableRefObject<{
    project: FontProject;
    updatedAt: number;
    localSaved: boolean;
    indexedDbSaved: boolean;
  } | null>;
  lastUnloadSavedProjectRef: React.MutableRefObject<FontProject | null>;
  lastLocalSavedProjectRef: React.MutableRefObject<FontProject | null>;
  localSaveSeqRef: React.MutableRefObject<number>;
  cancelIdleAutoSaveRef: React.MutableRefObject<(() => void) | null>;
  lastLocalStorageQuotaBypassRef: React.MutableRefObject<{
    projectId: string;
    estimatedBytes: number;
  } | null>;
  saveProjectToIndexedDbWhenIdle: (nextProject: FontProject) => Promise<boolean>;
  shouldSkipLocalStorageMirror: (targetProject: FontProject) => LocalStorageMirrorCheck;
}

export function useProjectPersistenceEffects({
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
}: UseProjectPersistenceEffectsParams) {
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

      const notifyOversizedIndexedDbSavedOnce = (projectId: string, message: string) => {
        if (
          notifiedOversizedInfoProjectIdsRef.current.has(projectId) ||
          hasSessionNotifiedOversizedProject(projectId)
        ) {
          notifiedOversizedInfoProjectIdsRef.current.add(projectId);
          return;
        }
        notifiedOversizedInfoProjectIdsRef.current.add(projectId);
        markSessionNotifiedOversizedProject(projectId);
        onShowToastRef.current(message, 'info');
      };

      // 2. Best-effort mirror to LocalStorage (skip synchronous JSON.stringify when oversized)
      const mirrorCheck = shouldSkipLocalStorageMirror(targetProject);
      if (mirrorCheck.skip) {
        if (indexedDbSaved) {
          setLastAutoSaveTimestamp(Date.now());
          notifyOversizedIndexedDbSavedOnce(
            targetProject.id,
            'プロジェクトが大容量のためIndexedDBに完全保存されています（LocalStorage上限回避中）。'
          );
        } else if (Date.now() - lastQuotaWarningRef.current > AUTO_SAVE_ERROR_TOAST_THROTTLE_MS) {
          lastQuotaWarningRef.current = Date.now();
          onShowToastRef.current(
            'プロジェクトが大容量のためLocalStorage上限を超過しました。IndexedDBへの保存が確認できていません。編集内容は保持されています。',
            'error'
          );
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
          if (indexedDbSaved) {
            setLastAutoSaveTimestamp(Date.now());
            notifyOversizedIndexedDbSavedOnce(
              targetProject.id,
              'プロジェクトが大容量のためLocalStorage上限を超過しました。IndexedDBに完全保存されています。'
            );
          } else if (Date.now() - lastQuotaWarningRef.current > AUTO_SAVE_ERROR_TOAST_THROTTLE_MS) {
            lastQuotaWarningRef.current = Date.now();
            onShowToastRef.current(
              'プロジェクトが大容量のためLocalStorage上限を超過しました。IndexedDBへの保存が確認できていません。編集内容は保持されています。',
              'error'
            );
          }
        } else if (Date.now() - lastAutoSaveErrorToastRef.current > AUTO_SAVE_ERROR_TOAST_THROTTLE_MS) {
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
    autoSaveTimerRef,
    cancelIdleAutoSaveRef,
    isHydratedRef,
    restoreFailedRef,
    lastHydratedUpdatedAtRef,
    lastHydratedProjectRef,
    autoSaveEnabledRef,
    projectRef,
    localSaveSeqRef,
    lastLocalSavedProjectRef,
    lastQuotaWarningRef,
    notifiedOversizedInfoProjectIdsRef,
    onShowToastRef,
    lastLocalStorageQuotaBypassRef,
    lastAutoSaveErrorToastRef,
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
  }, [
    saveProjectToIndexedDbWhenIdle,
    shouldSkipLocalStorageMirror,
    autoSaveEnabledRef,
    isHydratedRef,
    restoreFailedRef,
    projectRef,
    lastHiddenSaveRef,
    lastUnloadSavedProjectRef,
    lastLocalSavedProjectRef,
    localSaveSeqRef,
    lastLocalStorageQuotaBypassRef,
    saveProjectToIndexedDbWhenIdleRef,
    autoSaveRetryTimerRef,
    onShowToastRef,
  ]);
}
