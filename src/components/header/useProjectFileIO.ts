import React, { useEffect, useRef, useState } from 'react';
import {
  FontMetadata,
  FontProject,
  GlyphData,
  IvsGlyphVariant,
  OpenTypeFeaturesConfig,
} from '../../types';
import { createDefaultOpenTypeFeatures, createDefaultProject } from '../../utils/font/projectDefaults';
import { validateStoredFontProjectWithReport } from '../../utils/font/validation';
import {
  createLocalSnapshot,
  exportProjectJsonFile,
  normalizeValidatedProject,
  formatRemovedDataNotice,
  preservePreRestoreSnapshot,
  hasNonEmptyProjectData,
  saveAutosaveBackupToIndexedDB,
} from '../../utils/storageManager';
import type { FontImportReport } from '../../utils/font/io';
import type { PendingFontImportSummary } from './ImportFontConfirmModal';
import type { PendingProjectLoadSummary } from './LoadProjectConfirmModal';
import type { PendingTtcSelection } from './TtcFacePickerModal';
import {
  isFileSystemAccessSupported,
  isLocalOpenPickerSupported,
  LocalFileSyncHandle,
  pickLocalProjectOpenFile,
  pickLocalProjectSaveFile,
  writeProjectToLocalFile,
} from '../../utils/localFileSync';
import { MAX_PROJECT_JSON_FILE_BYTES, parseJsonSafe } from '../../utils/jsonSafety';
import { importProjectFromUfoZip, UfoImportLimitError } from '../../utils/font/ufoIO';
import {
  scaleGlyphForUpm,
  scaleInternalGlyphsForUpm,
  scaleIvsVariantForUpm,
  scaleKerningForUpm,
  scaleOpenTypeFeaturesForUpm,
} from '../../utils/font/upmScaling';

interface UseProjectFileIOProps {
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  onProjectReplaced?: () => void;
  commitHistory?: (targetUnicode?: number) => void;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  commitProjectHistory?: () => void;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  onOpenExportModal?: () => void;
}

/**
 * Notice for font data that loadFontFromFile could not carry over
 * (Unicode-less glyphs, duplicate Unicodes, kerning). Returns null
 * when nothing was dropped.
 */
export function formatFontImportDroppedNotice(report?: FontImportReport): string | null {
  if (!report) return null;
  const parts: string[] = [];
  if (report.noUnicodeGlyphs > 0) {
    parts.push(`Unicodeを持たないグリフ${report.noUnicodeGlyphs}件を除外しました`);
  }
  if (report.duplicateUnicodes > 0) {
    parts.push(`重複するUnicodeのグリフ${report.duplicateUnicodes}件を除外しました（先に読み込んだものを採用）`);
  }
  if (report.kerningPairsSkipped > 0) {
    parts.push(`カーニング${report.kerningPairsSkipped}件は読み込まれませんでした`);
  } else if (report.kerningTablesPresent && (report.kerningPairsImported ?? 0) === 0) {
    parts.push('カーニングは読み込まれませんでした');
  }
  if (parts.length === 0) return null;
  return `${parts.join('。')}。`;
}

export function useProjectFileIO({
  project,
  setProject,
  onProjectReplaced,
  commitHistory,
  commitAtomicBatch,
  commitProjectHistory,
  onShowToast,
  onOpenExportModal,
}: UseProjectFileIOProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const [isConfirmingNew, setIsConfirmingNewState] = useState(false);
  const [newProjectName, setNewProjectName] = useState<string>('新規手書きフォント');
  const [pendingFontImportData, setPendingFontImportData] = useState<{
    summary: PendingFontImportSummary;
    metadata: Partial<FontMetadata>;
    glyphs: Record<number, GlyphData>;
    ivsVariants?: Record<string, IvsGlyphVariant>;
    internalGlyphs?: Record<string, GlyphData>;
    kerning?: Record<string, number>;
    openTypeFeatures?: OpenTypeFeaturesConfig;
    report?: FontImportReport;
  } | null>(null);
  const [pendingProjectLoadData, setPendingProjectLoadData] = useState<{
    summary: PendingProjectLoadSummary;
    project: FontProject;
    rawJson: unknown;
    removed: boolean;
    removedNotice: string | null;
  } | null>(null);
  const [pendingTtcData, setPendingTtcData] = useState<{
    file: File;
    selection: PendingTtcSelection;
  } | null>(null);

  const localFileHandleRef = useRef<LocalFileSyncHandle | null>(null);
  const pendingLinkedHandleRef = useRef<LocalFileSyncHandle | null>(null);
  const latestProjectRef = useRef<FontProject>(project);
  latestProjectRef.current = project;
  const lastSyncedUpdatedAtRef = useRef<number | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const linkGenerationRef = useRef<number>(0);
  const ufoLoadGenerationRef = useRef<number>(0);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const activeManualSaveCountRef = useRef<number>(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      linkGenerationRef.current += 1;
      ufoLoadGenerationRef.current += 1;
    };
  }, []);

  const enqueueLocalWrite = <T,>(task: () => Promise<T>): Promise<T> => {
    const run = writeQueueRef.current.then(task, task);
    writeQueueRef.current = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  };

  const [linkedLocalFileName, setLinkedLocalFileName] = useState<string | null>(null);
  const [localFileAutoSync, setLocalFileAutoSync] = useState<boolean>(false);
  const [lastLocalSyncedAt, setLastLocalSyncedAt] = useState<number | null>(null);
  const [isLocalSyncing, setIsLocalSyncing] = useState<boolean>(false);
  const localSyncSupported = isFileSystemAccessSupported();

  const notify = (text: string, type: 'success' | 'info' | 'warning' | 'error' = 'info') => {
    if (onShowToast) {
      onShowToast(text, type);
    }
  };
  const notifyRef = useRef(notify);
  notifyRef.current = notify;

  const setIsConfirmingNew = (open: boolean) => {
    if (open) {
      setNewProjectName('新規手書きフォント');
    }
    setIsConfirmingNewState(open);
  };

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
    localFileHandleRef.current = null;
    pendingLinkedHandleRef.current = null;
    lastSyncedUpdatedAtRef.current = null;
    setLinkedLocalFileName(null);
    setLocalFileAutoSync(false);
    setLastLocalSyncedAt(null);
    setProject(newProj);
    onProjectReplaced?.();
    setIsConfirmingNewState(false);
    notify(`新しいフォント『${finalName}』を作成・キャンバスをリセットしました`, 'success');
    if (autoSavedSnapshot) {
      notify('リセット前のデータを自動バックアップしました（保存管理から復元できます）', 'info');
    }
  };

  /**
   * Download the current project as a JSON backup file. Returns whether
   * the backup succeeded, so callers that reset the project afterwards
   * can abort instead of wiping the project when the download failed.
   */
  const handleSaveProjectJson = (): boolean => {
    try {
      const res = exportProjectJsonFile(latestProjectRef.current);
      if (res.success) {
        notify(`プロジェクトセーブデータ『${res.filename}』を保存しました`, 'success');
        return true;
      }
      notify('プロジェクトの保存に失敗しました', 'error');
      return false;
    } catch (err) {
      console.error('Failed to export project JSON:', err);
      notify('プロジェクトの保存に失敗しました', 'error');
      return false;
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
    // Always reset auto-sync when switching projects/handles so the user must re-confirm auto-overwrite
    setLocalFileAutoSync(false);
    if (pendingLinkedHandleRef.current) {
      localFileHandleRef.current = pendingLinkedHandleRef.current;
      setLinkedLocalFileName(pendingLinkedHandleRef.current.name);
      lastSyncedUpdatedAtRef.current = pendingProjectLoadData.project.updatedAt ?? Date.now();
      setLastLocalSyncedAt(Date.now());
      pendingLinkedHandleRef.current = null;
    } else {
      localFileHandleRef.current = null;
      lastSyncedUpdatedAtRef.current = null;
      setLinkedLocalFileName(null);
      setLastLocalSyncedAt(null);
    }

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
        try {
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
            err instanceof UfoImportLimitError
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
      queueParsedProjectJson(event.target?.result as string, file.name, null);
    };
    // Report read failures instead of silently doing nothing (1-8).
    reader.onerror = () => {
      notify('セーブデータファイルの読み込みに失敗しました', 'error');
    };
    reader.onabort = () => {
      notify('セーブデータファイルの読み込みが中断されました', 'warning');
    };
    reader.readAsText(file);
  };

  const handleOpenLinkedLocalFile = async (): Promise<boolean> => {
    if (!isLocalOpenPickerSupported()) {
      projectInputRef.current?.click();
      return false;
    }
    try {
      const res = await pickLocalProjectOpenFile();
      if ('cancelled' in res && res.cancelled) {
        return false;
      }
      return queueParsedProjectJson(res.rawText, res.name, res.handle);
    } catch (err) {
      console.error('Failed to open linked local file:', err);
      notify('ローカルファイルの連携読み込みに失敗しました', 'error');
      return false;
    }
  };

  const handleSaveToLocalFile = async (saveAs: boolean = false): Promise<boolean> => {
    if (!isFileSystemAccessSupported()) {
      return handleSaveProjectJson();
    }
    const startGen = linkGenerationRef.current;
    activeManualSaveCountRef.current += 1;
    setIsLocalSyncing(true);
    try {
      let handle = saveAs ? null : localFileHandleRef.current;
      let pickedName: string | null = null;
      if (!handle) {
        const picked = await pickLocalProjectSaveFile(latestProjectRef.current);
        if ('cancelled' in picked && picked.cancelled) {
          return false;
        }
        if (!isMountedRef.current || linkGenerationRef.current !== startGen) {
          return false;
        }
        handle = picked.handle;
        pickedName = picked.name;
      }

      const targetHandle = handle;
      return await enqueueLocalWrite(async () => {
        if (!isMountedRef.current || linkGenerationRef.current !== startGen) {
          return false;
        }
        const latest = latestProjectRef.current;
        const writeRes = await writeProjectToLocalFile(targetHandle, latest);
        if (!isMountedRef.current || linkGenerationRef.current !== startGen) {
          return false;
        }
        if (writeRes.ok) {
          if (pickedName) {
            localFileHandleRef.current = targetHandle;
            setLinkedLocalFileName(pickedName);
          }
          lastSyncedUpdatedAtRef.current = latest.updatedAt ?? Date.now();
          setLastLocalSyncedAt(Date.now());
          notify(`ローカルファイル『${writeRes.filename}』に直接保存しました`, 'success');
          return true;
        }
        notify(writeRes.error || 'ローカルファイルへの保存に失敗しました', 'error');
        return false;
      });
    } catch (err) {
      if (isMountedRef.current && linkGenerationRef.current === startGen) {
        console.error('Failed to save to local file:', err);
        notify('ローカルファイルへの保存に失敗しました', 'error');
      }
      return false;
    } finally {
      activeManualSaveCountRef.current = Math.max(0, activeManualSaveCountRef.current - 1);
      if (isMountedRef.current && activeManualSaveCountRef.current === 0) {
        setIsLocalSyncing(false);
      }
    }
  };

  const handleUnlinkLocalFile = () => {
    linkGenerationRef.current += 1;
    localFileHandleRef.current = null;
    pendingLinkedHandleRef.current = null;
    lastSyncedUpdatedAtRef.current = null;
    setLinkedLocalFileName(null);
    setLocalFileAutoSync(false);
    setLastLocalSyncedAt(null);
    notify('ローカルファイルとの直接保存連携を解除しました', 'info');
  };

  useEffect(() => {
    if (!localFileAutoSync || !localFileHandleRef.current || !localSyncSupported) return;
    const currentUpdatedAt = project.updatedAt ?? 0;
    if (lastSyncedUpdatedAtRef.current === currentUpdatedAt) return;

    const timer = window.setTimeout(() => {
      const handle = localFileHandleRef.current;
      if (!handle) return;
      const scheduledGen = linkGenerationRef.current;
      void enqueueLocalWrite(async () => {
        if (!isMountedRef.current || linkGenerationRef.current !== scheduledGen) return;
        const activeHandle = localFileHandleRef.current;
        if (!activeHandle || activeHandle !== handle) return;
        const latest = latestProjectRef.current;
        const latestUpdatedAt = latest.updatedAt ?? 0;
        if (lastSyncedUpdatedAtRef.current === latestUpdatedAt) return;
        activeManualSaveCountRef.current += 1;
        setIsLocalSyncing(true);
        try {
          const res = await writeProjectToLocalFile(activeHandle, latest);
          if (!isMountedRef.current || linkGenerationRef.current !== scheduledGen) return;
          if (res.ok) {
            lastSyncedUpdatedAtRef.current = latest.updatedAt ?? Date.now();
            setLastLocalSyncedAt(Date.now());
          } else {
            setLocalFileAutoSync(false);
            notifyRef.current(
              `${res.error || 'ローカルファイルの自動同期保存に失敗しました'}。自動同期を一時停止しました。`,
              'warning'
            );
          }
        } catch {
          if (isMountedRef.current && linkGenerationRef.current === scheduledGen) {
            setLocalFileAutoSync(false);
            notifyRef.current('ローカルファイルの自動同期保存に失敗したため、自動同期を一時停止しました', 'warning');
          }
        } finally {
          activeManualSaveCountRef.current = Math.max(0, activeManualSaveCountRef.current - 1);
          if (isMountedRef.current && activeManualSaveCountRef.current === 0) {
            setIsLocalSyncing(false);
          }
        }
      });
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [localFileAutoSync, linkedLocalFileName, localSyncSupported, project.updatedAt]);

  const commitFontImport = (
    metadata: Partial<FontMetadata>,
    glyphs: Record<number, GlyphData>,
    mode: 'overwrite' | 'addOnly',
    fileName: string,
    report?: FontImportReport,
    ivsVariants?: Record<string, IvsGlyphVariant>,
    importedExtras?: {
      internalGlyphs?: Record<string, GlyphData>;
      kerning?: Record<string, number>;
      openTypeFeatures?: OpenTypeFeaturesConfig;
    }
  ) => {
    const droppedNotice = formatFontImportDroppedNotice(report);
    const ivsCount = ivsVariants ? Object.keys(ivsVariants).length : 0;
    const importedKerning = importedExtras?.kerning;
    const importedInternalGlyphs = importedExtras?.internalGlyphs;
    const importedOpenType = importedExtras?.openTypeFeatures;
    const kerningCount = importedKerning ? Object.keys(importedKerning).length : 0;
    const vertCount = importedOpenType?.verticalWriting?.substitutions?.length ?? 0;
    const ligCount = importedOpenType?.ligatures?.length ?? 0;

    const currentProject = latestProjectRef.current;
    let importBackupQuotaSkipped = false;
    if (hasNonEmptyProjectData(currentProject)) {
      const snapRes = createLocalSnapshot(
        currentProject,
        'auto',
        `フォント読込前の自動バックアップ (${currentProject.name || currentProject.metadata.familyName || '名称未設定'})`
      );
      if (!snapRes.success) {
        void saveAutosaveBackupToIndexedDB(currentProject, 'フォント読込前');
        if (snapRes.isQuotaExceeded) {
          importBackupQuotaSkipped = true;
        }
      }
    }

    const mergeOpenTypeFeatures = (
      prevConfig: OpenTypeFeaturesConfig | undefined,
      incoming: OpenTypeFeaturesConfig | undefined,
      preferIncoming: boolean
    ): OpenTypeFeaturesConfig | undefined => {
      if (!incoming) return prevConfig;
      const base = prevConfig ?? createDefaultOpenTypeFeatures();
      const prevVertSubs = base.verticalWriting?.substitutions || [];
      const incVertSubs = incoming.verticalWriting?.substitutions || [];
      const nextVertMap = new Map<number, (typeof prevVertSubs)[number]>();
      for (const s of prevVertSubs) nextVertMap.set(s.sourceUnicode, s);
      for (const s of incVertSubs) {
        if (preferIncoming || !nextVertMap.has(s.sourceUnicode)) {
          nextVertMap.set(s.sourceUnicode, s);
        }
      }

      const prevLigs = base.ligatures || [];
      const incLigs = incoming.ligatures || [];
      const nextLigMap = new Map<string, (typeof prevLigs)[number]>();
      for (const l of prevLigs) nextLigMap.set(`${l.type}:${l.inputChars.join('\u0000')}`, l);
      for (const l of incLigs) {
        const key = `${l.type}:${l.inputChars.join('\u0000')}`;
        if (preferIncoming || !nextLigMap.has(key)) {
          nextLigMap.set(key, l);
        }
      }

      const prevCustomKern = base.customKerningPairs || [];
      const incCustomKern = incoming.customKerningPairs || [];
      const nextCustomKernMap = new Map<string, (typeof prevCustomKern)[number]>();
      for (const p of prevCustomKern) nextCustomKernMap.set(`${p.firstUnicode}_${p.secondUnicode}`, p);
      for (const p of incCustomKern) {
        const key = `${p.firstUnicode}_${p.secondUnicode}`;
        if (preferIncoming || !nextCustomKernMap.has(key)) {
          nextCustomKernMap.set(key, p);
        }
      }

      const prevPalt = base.palt;
      const incPalt = incoming.palt;
      const nextPalt = incPalt
        ? (() => {
            const paltMap = new Map<number, (typeof incPalt.paltList)[number]>();
            for (const item of prevPalt?.paltList ?? []) paltMap.set(item.unicode, item);
            for (const item of incPalt.paltList ?? []) {
              if (preferIncoming || !paltMap.has(item.unicode)) {
                paltMap.set(item.unicode, item);
              }
            }
            const vpalMap = new Map<number, (typeof incPalt.vpalList)[number]>();
            for (const item of prevPalt?.vpalList ?? []) vpalMap.set(item.unicode, item);
            for (const item of incPalt.vpalList ?? []) {
              if (preferIncoming || !vpalMap.has(item.unicode)) {
                vpalMap.set(item.unicode, item);
              }
            }
            return {
              ...(prevPalt ?? incPalt),
              ...(preferIncoming ? incPalt : {}),
              enabled: Boolean(prevPalt?.enabled || incPalt.enabled),
              autoDerivePalt: Boolean(prevPalt?.autoDerivePalt || incPalt.autoDerivePalt),
              autoDeriveVpal: Boolean(prevPalt?.autoDeriveVpal || incPalt.autoDeriveVpal),
              paltList: Array.from(paltMap.values()),
              vpalList: Array.from(vpalMap.values()),
            };
          })()
        : prevPalt;

      return {
        ...base,
        enabled: base.enabled || incoming.enabled,
        verticalWriting: {
          ...base.verticalWriting,
          enabled: base.verticalWriting?.enabled || incoming.verticalWriting?.enabled || false,
          substitutions: Array.from(nextVertMap.values()),
        },
        ligatures: Array.from(nextLigMap.values()),
        customKerningPairs: Array.from(nextCustomKernMap.values()),
        ...(nextPalt !== undefined ? { palt: nextPalt } : {}),
      };
    };

    const importedInternalCount = importedInternalGlyphs
      ? Object.keys(importedInternalGlyphs).length
      : 0;
    const hasExtraImport =
      kerningCount > 0 || vertCount > 0 || ligCount > 0 || importedInternalCount > 0;

    const hasExistingData = hasNonEmptyProjectData(currentProject);
    const prevUpm =
      typeof currentProject.metadata?.unitsPerEm === 'number' && currentProject.metadata.unitsPerEm > 0
        ? currentProject.metadata.unitsPerEm
        : 1000;
    const incomingUpm =
      typeof metadata.unitsPerEm === 'number' && metadata.unitsPerEm > 0 ? metadata.unitsPerEm : 1000;
    const shouldScaleIncoming = hasExistingData && prevUpm !== incomingUpm;
    const upmScale = shouldScaleIncoming ? prevUpm / incomingUpm : 1;

    const scaledGlyphs: Record<number, GlyphData> = shouldScaleIncoming
      ? Object.fromEntries(
          Object.entries(glyphs).map(([k, g]) => [k, scaleGlyphForUpm(g, upmScale, incomingUpm)])
        )
      : glyphs;
    const scaledIvsVariants: Record<string, IvsGlyphVariant> | undefined =
      shouldScaleIncoming && ivsVariants
        ? Object.fromEntries(
            Object.entries(ivsVariants).map(([k, v]) => [k, scaleIvsVariantForUpm(v, upmScale, incomingUpm)])
          )
        : ivsVariants;
    const scaledInternalGlyphs: Record<string, GlyphData> | undefined = shouldScaleIncoming
      ? scaleInternalGlyphsForUpm(importedInternalGlyphs, upmScale, incomingUpm)
      : importedInternalGlyphs;
    const scaledKerning: Record<string, number> | undefined = shouldScaleIncoming
      ? scaleKerningForUpm(importedKerning, upmScale)
      : importedKerning;
    const scaledOpenType: OpenTypeFeaturesConfig | undefined = shouldScaleIncoming
      ? scaleOpenTypeFeaturesForUpm(importedOpenType, upmScale)
      : importedOpenType;

    if (mode === 'overwrite') {
      const targetUnicodes = Object.keys(scaledGlyphs)
        .map(Number)
        .filter((u) => !currentProject.glyphs[u]?.locked);
      const skippedLockedCount = Object.keys(scaledGlyphs).length - targetUnicodes.length;
      const targetIvsKeys = scaledIvsVariants ? Object.keys(scaledIvsVariants) : [];
      if (commitAtomicBatch) {
        commitAtomicBatch(targetUnicodes, targetIvsKeys, {
          includeProject: true,
          label: `フォント読込 (${metadata.familyName || fileName})`,
        });
      } else {
        commitProjectHistory?.();
        for (const u of targetUnicodes) {
          commitHistory?.(u);
        }
      }

      setProject((prev) => {
        const nextGlyphs: Record<number, GlyphData> = { ...prev.glyphs };
        for (const [k, incomingGlyph] of Object.entries(scaledGlyphs)) {
          const u = Number(k);
          if (nextGlyphs[u]?.locked) continue;
          nextGlyphs[u] = incomingGlyph;
        }
        const nextMetadata: FontMetadata = shouldScaleIncoming
          ? {
              ...prev.metadata,
              familyName: metadata.familyName ?? prev.metadata.familyName,
              styleName: metadata.styleName ?? prev.metadata.styleName,
              designer: metadata.designer ?? prev.metadata.designer,
              designerUrl: metadata.designerUrl ?? prev.metadata.designerUrl,
              copyright: metadata.copyright ?? prev.metadata.copyright,
              license: metadata.license ?? prev.metadata.license,
              licenseUrl: metadata.licenseUrl ?? prev.metadata.licenseUrl,
              version: metadata.version ?? prev.metadata.version,
              manufacturer: metadata.manufacturer ?? prev.metadata.manufacturer,
              description: metadata.description ?? prev.metadata.description,
              usWeightClass: metadata.usWeightClass ?? prev.metadata.usWeightClass,
              usWidthClass: metadata.usWidthClass ?? prev.metadata.usWidthClass,
              vendorId: metadata.vendorId ?? prev.metadata.vendorId,
              italicAngle: metadata.italicAngle ?? prev.metadata.italicAngle,
              isFixedPitch: metadata.isFixedPitch ?? prev.metadata.isFixedPitch,
            }
          : {
              ...prev.metadata,
              ...metadata,
            };
        return {
          ...prev,
          metadata: nextMetadata,
          glyphs: nextGlyphs,
          ...(ivsCount > 0 && scaledIvsVariants
            ? {
                ivsVariants: {
                  ...(prev.ivsVariants || {}),
                  ...scaledIvsVariants,
                },
              }
            : {}),
          ...(scaledInternalGlyphs && importedInternalCount > 0
            ? {
                internalGlyphs: {
                  ...(prev.internalGlyphs || {}),
                  ...scaledInternalGlyphs,
                },
              }
            : {}),
          ...(kerningCount > 0 && scaledKerning
            ? {
                kerning: {
                  ...(prev.kerning || {}),
                  ...scaledKerning,
                },
              }
            : {}),
          ...(scaledOpenType
            ? { openTypeFeatures: mergeOpenTypeFeatures(prev.openTypeFeatures, scaledOpenType, true) }
            : {}),
          updatedAt: Date.now(),
        };
      });
      const extrasSummary: string[] = [];
      if (ivsCount > 0) extrasSummary.push(`IVS異体字 ${ivsCount}件`);
      if (kerningCount > 0) extrasSummary.push(`カーニング ${kerningCount}件`);
      if (vertCount + ligCount > 0) extrasSummary.push(`OpenType置換 ${vertCount + ligCount}件`);
      if (skippedLockedCount > 0) extrasSummary.push(`ロック保護により ${skippedLockedCount}文字をスキップ`);
      notify(
        `フォント「${metadata.familyName || fileName}」から ${targetUnicodes.length} 文字${extrasSummary.length > 0 ? `（${extrasSummary.join('・')}）` : ''}をインポートしました`,
        'success'
      );
      if (droppedNotice) notify(droppedNotice, 'warning');
      if (importBackupQuotaSkipped) {
        notify(
          'ブラウザ容量上限のため読込前のローカルスナップショットは省略されました（元に戻すやJSON保存は引き続き利用できます）',
          'info'
        );
      }
      return;
    }

    const addedUnicodes: number[] = [];
    const addedIvsKeys: string[] = [];
    for (const [k] of Object.entries(scaledGlyphs)) {
      const u = Number(k);
      if (!currentProject.glyphs[u]) {
        addedUnicodes.push(u);
      }
    }
    if (scaledIvsVariants) {
      for (const [k] of Object.entries(scaledIvsVariants)) {
        if (!currentProject.ivsVariants?.[k]) {
          addedIvsKeys.push(k);
        }
      }
    }
    const addedCount = addedUnicodes.length;
    const addedIvsCount = addedIvsKeys.length;

    // New glyphs, IVS, kerning, and OpenType additions get a single atomic pre-import snapshot so Ctrl+Z removes them together.
    if (commitAtomicBatch) {
      if (addedUnicodes.length > 0 || addedIvsKeys.length > 0 || hasExtraImport) {
        commitAtomicBatch(addedUnicodes, addedIvsKeys, {
          includeProject: hasExtraImport,
          label: `フォント未作成文字追加 (${metadata.familyName || fileName})`,
        });
      }
    } else {
      if (hasExtraImport) {
        commitProjectHistory?.();
      }
      for (const u of addedUnicodes) {
        commitHistory?.(u);
      }
    }

    setProject((prev) => {
      const nextGlyphs: Record<number, GlyphData> = { ...prev.glyphs };
      for (const [k, glyph] of Object.entries(scaledGlyphs)) {
        const u = Number(k);
        if (!nextGlyphs[u]) {
          nextGlyphs[u] = glyph;
        }
      }
      const nextIvs: Record<string, IvsGlyphVariant> = { ...(prev.ivsVariants || {}) };
      if (scaledIvsVariants) {
        for (const [k, variant] of Object.entries(scaledIvsVariants)) {
          if (!nextIvs[k]) {
            nextIvs[k] = variant;
          }
        }
      }
      const nextInternal: Record<string, GlyphData> = { ...(prev.internalGlyphs || {}) };
      if (scaledInternalGlyphs) {
        for (const [id, ig] of Object.entries(scaledInternalGlyphs)) {
          if (!nextInternal[id]) nextInternal[id] = ig;
        }
      }
      const nextKerning: Record<string, number> = { ...(prev.kerning || {}) };
      if (scaledKerning) {
        for (const [pairKey, val] of Object.entries(scaledKerning)) {
          if (nextKerning[pairKey] === undefined) {
            nextKerning[pairKey] = val;
          }
        }
      }
      return {
        ...prev,
        glyphs: nextGlyphs,
        ...(Object.keys(nextIvs).length > 0 ? { ivsVariants: nextIvs } : {}),
        ...(Object.keys(nextInternal).length > 0 ? { internalGlyphs: nextInternal } : {}),
        ...(Object.keys(nextKerning).length > 0 ? { kerning: nextKerning } : {}),
        ...(scaledOpenType
          ? { openTypeFeatures: mergeOpenTypeFeatures(prev.openTypeFeatures, scaledOpenType, false) }
          : {}),
        updatedAt: Date.now(),
      };
    });
    notify(
      `フォント「${metadata.familyName || fileName}」から未作成の ${addedCount} 文字${addedIvsCount > 0 ? `（+IVS異体字 ${addedIvsCount}件）` : ''}を追加しました`,
      'success'
    );
    if (droppedNotice) notify(droppedNotice, 'warning');
    if (importBackupQuotaSkipped) {
      notify(
        'ブラウザ容量上限のため読込前のローカルスナップショットは省略されました（元に戻すやJSON保存は引き続き利用できます）',
        'info'
      );
    }
  };

  const applyPendingFontImport = (mode: 'overwrite' | 'addOnly') => {
    if (!pendingFontImportData) return;
    commitFontImport(
      pendingFontImportData.metadata,
      pendingFontImportData.glyphs,
      mode,
      pendingFontImportData.summary.fileName,
      pendingFontImportData.report,
      pendingFontImportData.ivsVariants,
      {
        internalGlyphs: pendingFontImportData.internalGlyphs,
        kerning: pendingFontImportData.kerning,
        openTypeFeatures: pendingFontImportData.openTypeFeatures,
      }
    );
    setPendingFontImportData(null);
  };

  const cancelPendingFontImport = () => {
    setPendingFontImportData(null);
  };

  const processLoadedFontFile = async (file: File, ttcFaceIndex?: number) => {
    const { loadFontFromFile } = await import('../../utils/font/io');
    const {
      metadata,
      glyphs,
      ivsVariants,
      internalGlyphs,
      kerning,
      openTypeFeatures,
      report,
    } = await loadFontFromFile(file, ttcFaceIndex !== undefined ? { ttcFaceIndex } : undefined);
    const importedKeys = Object.keys(glyphs);
    const ivsCount = ivsVariants ? Object.keys(ivsVariants).length : 0;
    const kerningCount = kerning ? Object.keys(kerning).length : 0;
    const verticalSubCount = report.verticalSubstitutionsImported ?? 0;
    const ligatureCount = report.ligaturesImported ?? 0;
    const internalGlyphCount = report.internalGlyphsImported ?? 0;

    const currentProject = latestProjectRef.current;
    if (!hasNonEmptyProjectData(currentProject)) {
      commitFontImport(metadata, glyphs, 'overwrite', file.name, report, ivsVariants, {
        internalGlyphs,
        kerning,
        openTypeFeatures,
      });
    } else {
      let overwriteCount = 0;
      let newOnlyCount = 0;
      for (const k of importedKeys) {
        if (currentProject.glyphs[Number(k)]) {
          overwriteCount++;
        } else {
          newOnlyCount++;
        }
      }
      let addableIvsCount = 0;
      if (ivsVariants) {
        for (const k of Object.keys(ivsVariants)) {
          if (!currentProject.ivsVariants?.[k]) {
            addableIvsCount++;
          }
        }
      }
      setPendingFontImportData({
        summary: {
          fileName: file.name,
          familyName: metadata.familyName || file.name.replace(/\.[^/.]+$/, ''),
          totalImportedCount: importedKeys.length,
          overwriteCount,
          newOnlyCount,
          ivsCount,
          addableIvsCount,
          kerningCount,
          verticalSubCount,
          ligatureCount,
          internalGlyphCount,
          droppedNoUnicodeCount: report.noUnicodeGlyphs,
          droppedDuplicateUnicodeCount: report.duplicateUnicodes,
          droppedKerningCount: report.kerningPairsSkipped,
          kerningNotImported: report.kerningTablesPresent && report.kerningPairsImported === 0,
        },
        metadata,
        glyphs,
        ivsVariants,
        internalGlyphs,
        kerning,
        openTypeFeatures,
        report,
      });
    }
  };

  const selectTtcFace = async (faceIndex: number) => {
    const pending = pendingTtcData;
    setPendingTtcData(null);
    if (!pending) return;
    try {
      await processLoadedFontFile(pending.file, faceIndex);
    } catch (err) {
      console.error(err);
      const msg =
        err instanceof Error &&
        (err.message.includes('サイズ') || err.message.includes('TTC'))
          ? err.message
          : 'TTCコレクションからの書体読み込みに失敗しました。';
      notify(msg, 'error');
    }
  };

  const cancelTtcSelection = () => {
    setPendingTtcData(null);
  };

  const handleImportTtf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const hasTtcExtension = /\.ttc$/i.test(file.name);
      let isTtc = hasTtcExtension;
      let rawBuf: ArrayBuffer | null = null;

      if (typeof file.arrayBuffer === 'function') {
        const { isTtcBuffer } = await import('../../utils/font/ttcWriter');
        const headerSlice =
          !hasTtcExtension && typeof file.slice === 'function' ? file.slice(0, 12) : null;
        if (headerSlice && typeof headerSlice.arrayBuffer === 'function') {
          const headerBuf = await headerSlice.arrayBuffer();
          isTtc = isTtcBuffer(headerBuf);
        } else {
          rawBuf = await file.arrayBuffer();
          isTtc = hasTtcExtension || isTtcBuffer(rawBuf);
        }
      }

      if (isTtc) {
        if (!rawBuf && typeof file.arrayBuffer === 'function') {
          rawBuf = await file.arrayBuffer();
        }
        if (!rawBuf) {
          throw new Error('TTCファイルを読み込めませんでした。');
        }
        const { inspectTtcBuffer } = await import('../../utils/font/ttcWriter');
        const info = inspectTtcBuffer(rawBuf);
        if (info.faceCount > 1) {
          setPendingTtcData({
            file,
            selection: { fileName: file.name, info },
          });
          return;
        }
        await processLoadedFontFile(file, 0);
        return;
      }
      await processLoadedFontFile(file);
    } catch (err) {
      console.error(err);
      const msg =
        err instanceof Error &&
        (err.message.includes('サイズ') || err.message.includes('WOFF2') || err.message.includes('TTC'))
          ? err.message
          : 'フォントファイルの読み込みに失敗しました。TTF / OTF / WOFF / WOFF2 / TTC形式であることを確認してください。';
      notify(msg, 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleExportTtf = () => {
    onOpenExportModal?.();
  };

  return {
    fileInputRef,
    projectInputRef,
    isConfirmingNew,
    setIsConfirmingNew,
    newProjectName,
    setNewProjectName,
    pendingFontImport: pendingFontImportData?.summary ?? null,
    applyPendingFontImport,
    cancelPendingFontImport,
    pendingTtcSelection: pendingTtcData?.selection ?? null,
    selectTtcFace,
    cancelTtcSelection,
    pendingProjectLoad: pendingProjectLoadData?.summary ?? null,
    applyPendingProjectLoad,
    cancelPendingProjectLoad,
    handleNewProjectWithCustomName,
    handleBackupAndResetProject,
    handleSaveProjectJson,
    handleLoadProjectJson,
    handleOpenLinkedLocalFile,
    handleSaveToLocalFile,
    handleUnlinkLocalFile,
    linkedLocalFileName,
    localFileAutoSync,
    setLocalFileAutoSync,
    lastLocalSyncedAt,
    isLocalSyncing,
    localSyncSupported,
    handleImportTtf,
    handleExportTtf,
    notify,
  };
}

