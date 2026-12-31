import React, { useCallback, useEffect } from 'react';
import { FontProject } from '../../types';
import { createDefaultProject } from '../../utils/font/projectDefaults';
import { validateStoredFontProjectWithReport } from '../../utils/font/validation';
import {
  clearIndexedDBStorage,
  markIndexedDBDirtyKeys,
} from '../../utils/indexedDBStorage';
import {
  formatRemovedDataNotice,
  loadProjectFromIndexedDB,
  normalizeValidatedProject,
  preservePreRestoreSnapshot,
  setLastAutoSaveTimestamp,
} from '../../utils/storageManager';
import { parseJsonSafe } from '../../utils/jsonSafety';
import {
  LOCAL_STORAGE_KEY,
  selectNewerStoredProject,
} from './projectStorageHelpers';

type ToastFn = (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;

interface UseProjectHydrationParams {
  restoreAttempt: number;
  setRestoreAttempt: React.Dispatch<React.SetStateAction<number>>;
  setIsStorageLoading: React.Dispatch<React.SetStateAction<boolean>>;
  setRestoreFailed: React.Dispatch<React.SetStateAction<boolean>>;
  setRestoreError: React.Dispatch<React.SetStateAction<string | null>>;
  isHydratedRef: React.MutableRefObject<boolean>;
  lastHydratedUpdatedAtRef: React.MutableRefObject<number | null>;
  lastHydratedProjectRef: React.MutableRefObject<FontProject | null>;
  restoreFailedRef: React.MutableRefObject<boolean>;
  indexedDbWriteBlockedRef: React.MutableRefObject<boolean>;
  projectRef: React.MutableRefObject<FontProject>;
  setProject: (update: React.SetStateAction<FontProject>) => void;
  onShowToastRef: React.MutableRefObject<ToastFn>;
  lastLocalSavedProjectRef: React.MutableRefObject<FontProject | null>;
  localSaveSeqRef: React.MutableRefObject<number>;
  saveProjectToIndexedDbWhenIdle: (nextProject: FontProject) => Promise<boolean>;
}

export function useProjectHydration({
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
}: UseProjectHydrationParams) {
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
  }, [
    restoreAttempt,
    setProject,
    restoreFailedRef,
    indexedDbWriteBlockedRef,
    setRestoreFailed,
    setRestoreError,
    projectRef,
    lastHydratedUpdatedAtRef,
    lastHydratedProjectRef,
    isHydratedRef,
    setIsStorageLoading,
    onShowToastRef,
  ]);

  // Retry hydration after a restore failure, chosen by the user.
  const retryRestore = useCallback(() => {
    restoreFailedRef.current = false;
    indexedDbWriteBlockedRef.current = false;
    setRestoreFailed(false);
    setRestoreError(null);
    setIsStorageLoading(true);
    setRestoreAttempt((attempt) => attempt + 1);
  }, [
    restoreFailedRef,
    indexedDbWriteBlockedRef,
    setRestoreFailed,
    setRestoreError,
    setIsStorageLoading,
    setRestoreAttempt,
  ]);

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
  }, [
    saveProjectToIndexedDbWhenIdle,
    setProject,
    projectRef,
    lastHydratedUpdatedAtRef,
    lastHydratedProjectRef,
    restoreFailedRef,
    indexedDbWriteBlockedRef,
    setRestoreFailed,
    setRestoreError,
    isHydratedRef,
    setIsStorageLoading,
    onShowToastRef,
    lastLocalSavedProjectRef,
    localSaveSeqRef,
  ]);

  return {
    retryRestore,
    discardCorruptDataAndStartFresh,
  };
}
