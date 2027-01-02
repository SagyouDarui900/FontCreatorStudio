import React, { MutableRefObject, useRef, useState } from 'react';
import type { FontProject } from '../../../types';
import { createDefaultProject } from '../../../utils/font/projectDefaults';
import { validateStoredFontProjectWithReport } from '../../../utils/font/validation';
import {
  createLocalSnapshot,
  formatRemovedDataNotice,
  hasNonEmptyProjectData,
  normalizeValidatedProject,
  preservePreRestoreSnapshot,
  saveAutosaveBackupToIndexedDB,
} from '../../../utils/storageManager';
import {
  isLocalOpenPickerSupported,
  LocalFileSyncHandle,
  pickLocalProjectOpenFile,
} from '../../../utils/localFileSync';
import { MAX_PROJECT_JSON_FILE_BYTES, parseJsonSafe } from '../../../utils/jsonSafety';
import type { NotifyFn, PendingProjectLoadData } from './fileIOHelpers';

interface UseProjectJsonIOParams {
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  onProjectReplaced?: () => void;
  latestProjectRef: MutableRefObject<FontProject>;
  isMountedRef: MutableRefObject<boolean>;
  linkGenerationRef: MutableRefObject<number>;
  ufoLoadGenerationRef: MutableRefObject<number>;
  fontLoadGenerationRef?: MutableRefObject<number>;
  pendingLinkedHandleRef: MutableRefObject<LocalFileSyncHandle | null>;
  resetLocalLink: () => void;
  activatePendingLinkedHandle: (updatedAt?: number) => void;
  setIsConfirmingNewState: (open: boolean) => void;
  handleSaveProjectJson: () => boolean;
  notify: NotifyFn;
}

export function useProjectJsonIO({
  setProject,
  onProjectReplaced,
  latestProjectRef,
  isMountedRef,
  linkGenerationRef,
  ufoLoadGenerationRef,
  fontLoadGenerationRef,
  pendingLinkedHandleRef,
  resetLocalLink,
  activatePendingLinkedHandle,
  setIsConfirmingNewState,
  handleSaveProjectJson,
  notify,
}: UseProjectJsonIOParams) {
  const projectInputRef = useRef<HTMLInputElement>(null);
  const [pendingProjectLoadData, setPendingProjectLoadData] =
    useState<PendingProjectLoadData | null>(null);

  const handleNewProjectWithCustomName = (
    customName?: string,
    options?: { skipAutoSnapshot?: boolean }
  ) => {
    const currentProject = latestProjectRef.current;
    let autoSavedSnapshot = false;
    if (!options?.skipAutoSnapshot && hasNonEmptyProjectData(currentProject)) {
      const snapRes = createLocalSnapshot(
        currentProject,
        'auto',
        `新規リセット前の自動バックアップ (${currentProject.name || currentProject.metadata.familyName || '名称未設定'})`
      );
      autoSavedSnapshot = snapRes.success;
      if (!snapRes.success) {
        void saveAutosaveBackupToIndexedDB(currentProject, '新規リセット前');
      }
    }

    const newProj = createDefaultProject();
    const finalName = customName && customName.trim() ? customName.trim() : '新規手書きフォント';
    newProj.name = finalName;
    newProj.metadata.familyName = finalName;
    linkGenerationRef.current += 1;
    ufoLoadGenerationRef.current += 1;
    if (fontLoadGenerationRef) fontLoadGenerationRef.current += 1;
    resetLocalLink();
    setProject(newProj);
    onProjectReplaced?.();
    setIsConfirmingNewState(false);
    notify(`新しいフォント『${finalName}』を作成・キャンバスをリセットしました`, 'success');
    if (autoSavedSnapshot) {
      notify('リセット前のデータを自動バックアップしました（保存管理から復元できます）', 'info');
    }
  };

  /**
   * "JSONバックアップして新規リセット": download a JSON backup first and
   * abort the reset when the backup fails, so a failed download can never
   * wipe the current project. Before resetting, also keep the current
   * project as a local snapshot; abort when even that retreat cannot be
   * created (same rule as creating a new weight project).
   */
  const handleBackupAndResetProject = (customName?: string): boolean => {
    if (!handleSaveProjectJson()) return false;
    const currentProject = latestProjectRef.current;
    const snapshotRes = createLocalSnapshot(
      currentProject,
      'manual',
      `新規リセット前のバックアップ (${currentProject.name || currentProject.metadata.familyName || '名称未設定'})`
    );
    if (!snapshotRes.success) {
      notify(
        snapshotRes.error ||
          'スナップショットの作成に失敗したため、新規作成を中止しました',
        'error'
      );
      return false;
    }
    handleNewProjectWithCustomName(customName, { skipAutoSnapshot: true });
    return true;
  };

  const applyPendingProjectLoad = (backupJsonFirst: boolean): boolean => {
    if (!pendingProjectLoadData) return false;
    const currentProject = latestProjectRef.current;

    if (backupJsonFirst && hasNonEmptyProjectData(currentProject)) {
      if (!handleSaveProjectJson()) {
        return false;
      }
    }

    let currentBackedUp = false;
    if (hasNonEmptyProjectData(currentProject)) {
      const snapRes = createLocalSnapshot(
        currentProject,
        'auto',
        `セーブ読込前の自動バックアップ (${currentProject.name || currentProject.metadata.familyName || '名称未設定'})`
      );
      currentBackedUp = snapRes.success;
      if (!snapRes.success) {
        void saveAutosaveBackupToIndexedDB(currentProject, 'セーブ読込前');
      }
    }

    // Data dropped by validation would otherwise be lost when auto-save
    // overwrites storage with the sanitized project: preserve raw file data too.
    let preserved = false;
    let preserveFailed = false;
    if (pendingProjectLoadData.removed) {
      preserved = preservePreRestoreSnapshot(pendingProjectLoadData.rawJson);
      if (!preserved) {
        preserveFailed = true;
        if (pendingProjectLoadData.rawJson && typeof pendingProjectLoadData.rawJson === 'object') {
          void saveAutosaveBackupToIndexedDB(
            pendingProjectLoadData.rawJson as FontProject,
            '読込検証前の生データ'
          );
        }
      }
    }

    linkGenerationRef.current += 1;
    ufoLoadGenerationRef.current += 1;
    if (fontLoadGenerationRef) fontLoadGenerationRef.current += 1;
    activatePendingLinkedHandle(pendingProjectLoadData.project.updatedAt);

    setProject(pendingProjectLoadData.project);
    onProjectReplaced?.();
    notify(
      `プロジェクトセーブデータ「${pendingProjectLoadData.summary.loadedName}」を読み込みました`,
      'success'
    );
    if (pendingProjectLoadData.removedNotice) {
      notify(pendingProjectLoadData.removedNotice, 'warning');
    }
    if (currentBackedUp || preserved) {
      notify('読み込み前のデータはスナップショットに保護しました（保存管理から復元できます）', 'info');
    }
    if (preserveFailed) {
      notify(
        'ローカル容量上限のため除外前の生データをLocalStorageスナップショットに保存できませんでした（IndexedDBへの退避を試みました）',
        'warning'
      );
    }
    setPendingProjectLoadData(null);
    return true;
  };

  const cancelPendingProjectLoad = () => {
    ufoLoadGenerationRef.current += 1;
    pendingLinkedHandleRef.current = null;
    setPendingProjectLoadData(null);
  };

  const queueParsedProjectObject = (
    json: unknown,
    fileName: string,
    linkedHandle: LocalFileSyncHandle | null = null
  ): boolean => {
    try {
      const { project: validated, removed, warnings, removedGlyphLabels } = normalizeValidatedProject(
        validateStoredFontProjectWithReport(json)
      );
      if (validated) {
        pendingLinkedHandleRef.current = linkedHandle;
        const removedNotice = formatRemovedDataNotice(removed, warnings, removedGlyphLabels);
        const currentProject = latestProjectRef.current;
        setPendingProjectLoadData({
          project: validated,
          rawJson: json,
          removed: Boolean(removed),
          removedNotice,
          summary: {
            fileName,
            loadedName: validated.metadata?.familyName || validated.name || fileName,
            loadedGlyphCount: Object.keys(validated.glyphs || {}).length,
            loadedIvsCount: Object.keys(validated.ivsVariants || {}).length,
            loadedKerningCount: Object.keys(validated.kerning || {}).length,
            loadedUpm: validated.metadata?.unitsPerEm || 1000,
            currentName: currentProject.metadata?.familyName || currentProject.name || '現在のプロジェクト',
            currentGlyphCount: Object.keys(currentProject.glyphs || {}).length,
            currentIvsCount: Object.keys(currentProject.ivsVariants || {}).length,
            hasExistingData: hasNonEmptyProjectData(currentProject),
            removedNotice,
          },
        });
        return true;
      }
      notify('無効なセーブデータファイルです。データが破損しているため読み込みませんでした', 'error');
      return false;
    } catch {
      notify('セーブデータファイルの読み込みに失敗しました', 'error');
      return false;
    }
  };

  const queueParsedProjectJson = (
    rawText: string,
    fileName: string,
    linkedHandle: LocalFileSyncHandle | null = null
  ): boolean => {
    try {
      const json = parseJsonSafe(rawText);
      return queueParsedProjectObject(json, fileName, linkedHandle);
    } catch {
      notify('セーブデータファイルの読み込みに失敗しました', 'error');
      return false;
    }
  };

  const handleLoadProjectJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_PROJECT_JSON_FILE_BYTES) {
      notify('セーブデータファイルが大きすぎます（最大 100MB まで）', 'error');
      return;
    }
    const loadGen = ++ufoLoadGenerationRef.current;
    if (file.name.toLowerCase().endsWith('.zip')) {
      void (async () => {
        let ufoImportLimitErrorCtor: (new (message: string) => Error) | undefined;
        try {
          const { importProjectFromUfoZip, UfoImportLimitError } = await import(
            '../../../utils/font/ufoIO'
          );
          ufoImportLimitErrorCtor = UfoImportLimitError;
          const imported = await importProjectFromUfoZip(file);
          if (!isMountedRef.current || ufoLoadGenerationRef.current !== loadGen) return;
          if (imported.glyphCount === 0) {
            notify('UFOアーカイブ内に読み込めるグリフ (.glif) が見つかりませんでした', 'warning');
            return;
          }
          if (queueParsedProjectObject(imported.project, file.name, null)) {
            const dupNotice =
              imported.duplicateUnicodeCount > 0
                ? `（重複Unicode ${imported.duplicateUnicodeCount}件を除外）`
                : '';
            notify(`UFO v3 (${imported.glyphCount}字) を読み込みました${dupNotice}。確認して反映してください`, 'info');
          }
        } catch (err) {
          if (!isMountedRef.current || ufoLoadGenerationRef.current !== loadGen) return;
          console.error('Failed to import UFO zip:', err);
          notify(
            ufoImportLimitErrorCtor && err instanceof ufoImportLimitErrorCtor
              ? err.message
              : 'UFO (.ufo.zip) の読み込みに失敗しました',
            'error'
          );
        }
      })();
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      if (!isMountedRef.current || ufoLoadGenerationRef.current !== loadGen) return;
      queueParsedProjectJson(event.target?.result as string, file.name, null);
    };
    // Report read failures instead of silently doing nothing (1-8).
    reader.onerror = () => {
      if (!isMountedRef.current || ufoLoadGenerationRef.current !== loadGen) return;
      notify('セーブデータファイルの読み込みに失敗しました', 'error');
    };
    reader.onabort = () => {
      if (!isMountedRef.current || ufoLoadGenerationRef.current !== loadGen) return;
      notify('セーブデータファイルの読み込みが中断されました', 'warning');
    };
    reader.readAsText(file);
  };

  const handleOpenLinkedLocalFile = async (): Promise<boolean> => {
    if (!isLocalOpenPickerSupported()) {
      projectInputRef.current?.click();
      return false;
    }
    const loadGen = ++ufoLoadGenerationRef.current;
    try {
      const res = await pickLocalProjectOpenFile();
      if (!isMountedRef.current || ufoLoadGenerationRef.current !== loadGen) return false;
      if ('cancelled' in res && res.cancelled) {
        return false;
      }
      return queueParsedProjectJson(res.rawText, res.name, res.handle);
    } catch (err) {
      if (!isMountedRef.current || ufoLoadGenerationRef.current !== loadGen) return false;
      console.error('Failed to open linked local file:', err);
      notify('ローカルファイルの連携読み込みに失敗しました', 'error');
      return false;
    }
  };

  return {
    projectInputRef,
    pendingProjectLoad: pendingProjectLoadData?.summary ?? null,
    applyPendingProjectLoad,
    cancelPendingProjectLoad,
    handleNewProjectWithCustomName,
    handleBackupAndResetProject,
    handleLoadProjectJson,
    handleOpenLinkedLocalFile,
  };
}
