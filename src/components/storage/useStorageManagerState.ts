import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { FontProject } from '../../types';
import { validateStoredFontProjectWithReport } from '../../utils/font/validation';
import { useIsTopModal } from '../modals/ModalStackFrame';
import {
  StorageUsageBreakdown,
  ProjectBackupSnapshot,
  IndexedDBAutoSaveEntry,
  getStorageUsageBreakdown,
  getBackupStatusInfo,
  listSnapshots,
  listAutosaveHistoryFromIndexedDB,
  loadAutosaveEntryFromIndexedDB,
  createLocalSnapshot,
  loadProjectFromSnapshotWithReport,
  deleteSnapshot,
  deleteStorageBreakdownItem,
  clearAllSnapshots,
  clearNonEssentialCache,
  exportProjectJsonFile,
  NON_ESSENTIAL_CACHE_TARGETS,
  listNonEssentialCacheTargets,
  downloadSnapshotJsonFile,
  formatBytes,
  formatDateTime,
  normalizeValidatedProject,
  formatRemovedDataNotice,
  preservePreRestoreSnapshot,
  hasNonEmptyProjectData,
  estimateBrowserStorageQuota,
  saveAutosaveBackupToIndexedDB,
} from '../../utils/storageManager';

export type StorageManagerTab = 'snapshots' | 'autosave' | 'diff' | 'breakdown' | 'guide';

interface UseStorageManagerStateParams {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  onProjectReplaced?: () => void;
  onShowToast: (message: string, type: 'success' | 'error' | 'warning' | 'info') => void;
}

export function useStorageManagerState({
  isOpen,
  onClose,
  project,
  setProject,
  onProjectReplaced,
  onShowToast,
}: UseStorageManagerStateParams) {
  const [activeTab, setActiveTab] = useState<StorageManagerTab>('snapshots');
  const [breakdown, setBreakdown] = useState<StorageUsageBreakdown>(() =>
    isOpen
      ? getStorageUsageBreakdown()
      : {
          totalUsedBytes: 0,
          estimatedLimitBytes: 5 * 1024 * 1024,
          usedPercentage: 0,
          projectBytes: 0,
          snapshotsBytes: 0,
          customPartsBytes: 0,
          presetsBytes: 0,
          settingsBytes: 0,
          otherBytes: 0,
          items: [],
          status: 'safe',
        }
  );
  const [snapshots, setSnapshots] = useState<ProjectBackupSnapshot[]>(() => (isOpen ? listSnapshots() : []));
  const [autosaveEntries, setAutosaveEntries] = useState<IndexedDBAutoSaveEntry[]>([]);
  const [lastBackupTime, setLastBackupTime] = useState<number | null>(null);

  // New snapshot creation input state
  const [isCreatingSnapshot, setIsCreatingSnapshot] = useState(false);
  const [snapshotLabel, setSnapshotLabel] = useState('');

  // Confirmation modals state
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [confirmRestoreAutosave, setConfirmRestoreAutosave] = useState<IndexedDBAutoSaveEntry | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [confirmDeleteBreakdownItem, setConfirmDeleteBreakdownItem] = useState<{ key: string; label: string } | null>(null);
  const [confirmCleanCache, setConfirmCleanCache] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [browserQuota, setBrowserQuota] = useState<{ usageBytes: number; quotaBytes: number } | null>(null);
  const isMountedRef = useRef(true);
  const refreshGenRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      refreshGenRef.current += 1;
    };
  }, []);

  // Refresh storage data
  const refreshStorageData = useCallback(() => {
    const gen = ++refreshGenRef.current;
    setBreakdown(getStorageUsageBreakdown());
    setSnapshots(listSnapshots());
    const status = getBackupStatusInfo();
    setLastBackupTime(status.lastBackupTimestamp);

    listAutosaveHistoryFromIndexedDB()
      .then((history) => {
        if (!isMountedRef.current || refreshGenRef.current !== gen) return;
        setAutosaveEntries(history);
      })
      .catch(() => {
        if (!isMountedRef.current || refreshGenRef.current !== gen) return;
        setAutosaveEntries([]);
      });

    void estimateBrowserStorageQuota().then((est) => {
      if (!isMountedRef.current || refreshGenRef.current !== gen) return;
      setBrowserQuota(est);
    });
  }, []);

  useEffect(() => {
    if (isOpen) {
      refreshStorageData();
    }
  }, [isOpen, refreshStorageData]);

  const isTopModal = useIsTopModal();

  // Keyboard shortcut listener: Escape, Tabs (1/2/3/4/5), Refresh (R)
  useEffect(() => {
    if (!isOpen || !isTopModal) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || e.repeat) return;
      const activeEl = document.activeElement;
      const activeTag = activeEl?.tagName.toLowerCase();
      const ce = activeEl?.getAttribute('contenteditable');
      const isInput =
        activeTag === 'input' ||
        activeTag === 'textarea' ||
        activeTag === 'select' ||
        Boolean((activeEl as HTMLElement | null)?.isContentEditable) ||
        ce === '' ||
        ce === 'true' ||
        ce === 'plaintext-only';

      if (e.key === 'Escape') {
        e.preventDefault();
        if (confirmRestoreId) {
          setConfirmRestoreId(null);
        } else if (confirmRestoreAutosave) {
          setConfirmRestoreAutosave(null);
        } else if (confirmDeleteId) {
          setConfirmDeleteId(null);
        } else if (confirmDeleteBreakdownItem) {
          setConfirmDeleteBreakdownItem(null);
        } else if (confirmCleanCache) {
          setConfirmCleanCache(false);
        } else if (confirmClearAll) {
          setConfirmClearAll(false);
        } else if (isCreatingSnapshot) {
          setIsCreatingSnapshot(false);
        } else if (isFullscreen) {
          setIsFullscreen(false);
        } else {
          onClose();
        }
      } else if (
        !isInput &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !confirmRestoreId &&
        !confirmRestoreAutosave &&
        !confirmDeleteId &&
        !confirmDeleteBreakdownItem &&
        !confirmCleanCache &&
        !confirmClearAll &&
        !isCreatingSnapshot
      ) {
        if (e.key === 'f' || e.key === 'F') {
          e.preventDefault();
          setIsFullscreen((prev) => !prev);
        } else if (e.key === '1') {
          e.preventDefault();
          setActiveTab('snapshots');
        } else if (e.key === '2') {
          e.preventDefault();
          setActiveTab('autosave');
        } else if (e.key === '3') {
          e.preventDefault();
          setActiveTab('diff');
        } else if (e.key === '4') {
          e.preventDefault();
          setActiveTab('breakdown');
        } else if (e.key === '5') {
          e.preventDefault();
          setActiveTab('guide');
        } else if (e.key.toLowerCase() === 'r') {
          e.preventDefault();
          refreshStorageData();
          onShowToast('ストレージ状態を再読込しました', 'info');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isOpen,
    isTopModal,
    onClose,
    refreshStorageData,
    onShowToast,
    confirmRestoreId,
    confirmRestoreAutosave,
    confirmDeleteId,
    confirmDeleteBreakdownItem,
    confirmCleanCache,
    confirmClearAll,
    isCreatingSnapshot,
    isFullscreen,
  ]);

  // Handle manual JSON file backup export
  const handleExportJson = () => {
    const res = exportProjectJsonFile(project);
    if (res.success) {
      onShowToast(`バックアップ『${res.filename}』をダウンロードしました`, 'success');
      refreshStorageData();
    } else {
      onShowToast('バックアップファイルの書き出しに失敗しました', 'error');
    }
  };

  // Handle creating a manual snapshot
  const handleCreateSnapshot = () => {
    const label = snapshotLabel.trim() || undefined;
    const res = createLocalSnapshot(project, 'manual', label);
    if (res.success) {
      onShowToast('ローカルスナップショットを作成しました', 'success');
      setSnapshotLabel('');
      setIsCreatingSnapshot(false);
      refreshStorageData();
    } else {
      onShowToast(res.error || 'スナップショットの作成に失敗しました', 'error');
    }
  };

  // Handle restoring project from snapshot
  const handleRestoreSnapshot = (snap: ProjectBackupSnapshot) => {
    const { project: loaded, removed, warnings, removedGlyphLabels } = loadProjectFromSnapshotWithReport(snap.id);
    if (loaded) {
      let autoBackedUp = false;
      let backupQuotaWarn = false;
      if (hasNonEmptyProjectData(project)) {
        const res = createLocalSnapshot(
          project,
          'auto',
          `スナップショット復元前の自動バックアップ (${project.name || project.metadata?.familyName || '名称未設定'})`
        );
        autoBackedUp = res.success;
        if (!res.success) {
          backupQuotaWarn = true;
          void saveAutosaveBackupToIndexedDB(project, 'スナップショット復元前');
        }
      }
      setProject(loaded);
      onProjectReplaced?.();
      onShowToast(
        `スナップショット「${snap.formattedDate}」をキャンバスに復元しました${autoBackedUp ? '（復元前の作業データは自動バックアップしました）' : ''}`,
        'success'
      );
      if (backupQuotaWarn) {
        onShowToast(
          'ローカル容量上限のため復元前のLocalStorageスナップショットは省略されました（IndexedDBへの退避を試みました）',
          'warning'
        );
      }
      const removedNotice = formatRemovedDataNotice(removed, warnings, removedGlyphLabels);
      if (removedNotice) {
        onShowToast(removedNotice, 'warning');
      }
      setConfirmRestoreId(null);
      refreshStorageData();
    } else {
      setConfirmRestoreId(null);
      onShowToast('スナップショットデータが無効なため、復元できませんでした', 'error');
    }
  };

  // Handle restoring project from IndexedDB autosave history entry
  const handleRestoreAutosaveEntry = async (entry: IndexedDBAutoSaveEntry) => {
    setConfirmRestoreAutosave(null);
    const rawProject = entry.project ?? (await loadAutosaveEntryFromIndexedDB(entry.id));
    if (!isMountedRef.current) return;
    if (rawProject) {
      const { project: validated, removed, warnings, removedGlyphLabels } = normalizeValidatedProject(
        validateStoredFontProjectWithReport(rawProject)
      );
      if (validated) {
        let autoBackedUp = false;
        let backupQuotaWarn = false;
        if (hasNonEmptyProjectData(project)) {
          const res = createLocalSnapshot(
            project,
            'auto',
            `自動保存復元前の自動バックアップ (${project.name || project.metadata?.familyName || '名称未設定'})`
          );
          autoBackedUp = res.success;
          if (!res.success) {
            backupQuotaWarn = true;
            void saveAutosaveBackupToIndexedDB(project, '自動保存復元前');
          }
        }
        let rawPreserveWarn = false;
        if (removed && !preservePreRestoreSnapshot(rawProject)) {
          rawPreserveWarn = true;
          void saveAutosaveBackupToIndexedDB(rawProject, '自動保存復元前の生データ');
        }
        setProject(validated);
        onProjectReplaced?.();
        onShowToast(
          `IndexedDB自動バックアップ「${formatDateTime(entry.timestamp)}」を復元しました${autoBackedUp ? '（復元前の作業データは自動バックアップしました）' : ''}`,
          'success'
        );
        if (backupQuotaWarn || rawPreserveWarn) {
          onShowToast(
            'ローカル容量上限のため復元前のLocalStorage退避は一部省略されました（IndexedDBへの退避を試みました）',
            'warning'
          );
        }
        const removedNotice = formatRemovedDataNotice(removed, warnings, removedGlyphLabels);
        if (removedNotice) {
          onShowToast(removedNotice, 'warning');
        }
        refreshStorageData();
      } else {
        onShowToast('自動バックアップデータが無効なため、復元できませんでした', 'error');
      }
    } else {
      onShowToast('バックアップデータの復元に失敗しました', 'error');
    }
  };

  const handleDownloadSnapshot = (snap: ProjectBackupSnapshot) => {
    const ok = downloadSnapshotJsonFile(snap);
    if (ok) {
      onShowToast(`スナップショット「${snap.label || snap.formattedDate}」をJSON保存しました`, 'success');
      refreshStorageData();
    } else {
      onShowToast('スナップショットのJSON保存に失敗しました', 'error');
    }
  };

  // Handle deleting a single storage-breakdown item (1-12): the index and
  // its data keys are deleted together by deleteStorageBreakdownItem.
  const handleDeleteBreakdownItem = (key: string, label: string) => {
    const res = deleteStorageBreakdownItem(key);
    if (res.success) {
      onShowToast(`「${label}」を削除し、${formatBytes(res.freedBytes)} を開放しました`, 'info');
      setConfirmDeleteBreakdownItem(null);
      refreshStorageData();
    } else {
      onShowToast('ストレージ項目の削除に失敗しました', 'error');
    }
  };

  // Handle deleting a single snapshot
  const handleDeleteSnapshot = (id: string) => {
    const res = deleteSnapshot(id);
    if (res.success) {
      onShowToast(`スナップショットを削除し、${formatBytes(res.freedBytes)} を開放しました`, 'info');
      setConfirmDeleteId(null);
      refreshStorageData();
    } else {
      onShowToast('スナップショットの削除に失敗しました', 'error');
    }
  };

  // Handle clearing all snapshots
  const handleClearAllSnapshots = () => {
    const res = clearAllSnapshots();
    if (res.success) {
      onShowToast(`全スナップショット（${res.deletedCount}件）を削除し、${formatBytes(res.freedBytes)} を開放しました`, 'success');
      setConfirmClearAll(false);
      refreshStorageData();
    } else {
      onShowToast('スナップショットの一括削除に失敗しました', 'error');
    }
  };

  // Handle cleaning non-essential cache
  const handleCleanCache = () => {
    setConfirmCleanCache(false);
    const res = clearNonEssentialCache();
    if (res.success) {
      onShowToast(`一時キャッシュを整理し、${formatBytes(res.freedBytes)} を開放しました。削除した設定は次回起動時に既定値に戻ります`, 'success');
      refreshStorageData();
    } else {
      onShowToast('キャッシュのクリアに失敗しました', 'error');
    }
  };

  // Confirm dialog message for cache cleanup: list the user settings that
  // will be deleted (those actually stored, or the full target list when
  // nothing is stored yet).
  const cleanCacheConfirmMessage = useMemo(() => {
    if (!confirmCleanCache) return '';
    const storedLabels = listNonEssentialCacheTargets().map((t) => t.label);
    const labels =
      storedLabels.length > 0
        ? Array.from(new Set(storedLabels))
        : NON_ESSENTIAL_CACHE_TARGETS.map((t) => t.label);
    return `次の保存データを削除します（保存されているものだけが対象です）。削除した設定は次回起動時に既定値に戻ります：${labels.join('、')}。実行しますか？`;
  }, [confirmCleanCache]);

  return {
    activeTab,
    setActiveTab,
    breakdown,
    snapshots,
    autosaveEntries,
    lastBackupTime,
    isCreatingSnapshot,
    setIsCreatingSnapshot,
    snapshotLabel,
    setSnapshotLabel,
    confirmRestoreId,
    setConfirmRestoreId,
    confirmRestoreAutosave,
    setConfirmRestoreAutosave,
    confirmDeleteId,
    setConfirmDeleteId,
    confirmClearAll,
    setConfirmClearAll,
    confirmDeleteBreakdownItem,
    setConfirmDeleteBreakdownItem,
    confirmCleanCache,
    setConfirmCleanCache,
    isFullscreen,
    setIsFullscreen,
    browserQuota,
    refreshStorageData,
    handleExportJson,
    handleCreateSnapshot,
    handleRestoreSnapshot,
    handleRestoreAutosaveEntry,
    handleDownloadSnapshot,
    handleDeleteBreakdownItem,
    handleDeleteSnapshot,
    handleClearAllSnapshots,
    handleCleanCache,
    cleanCacheConfirmMessage,
  };
}
