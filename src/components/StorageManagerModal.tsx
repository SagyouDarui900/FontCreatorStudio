import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { FontProject } from '../types';
import { ThemeMode, getThemeClasses } from '../utils/theme';
import { validateStoredFontProjectWithReport } from '../utils/font/validation';
import { useIsTopModal } from './modals/ModalStackFrame';
import { ConfirmDialog } from './modals/ConfirmDialog';
import { ModalAlert } from './modals/ModalAlert';
import { ModalFooter } from './modals/ModalFooter';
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
 formatRelativeTime,
 SNAPSHOTS_INDEX_KEY,
 SNAPSHOT_DATA_PREFIX,
 normalizeValidatedProject,
 formatRemovedDataNotice,
 preservePreRestoreSnapshot,
 hasNonEmptyProjectData,
 estimateBrowserStorageQuota,
 saveAutosaveBackupToIndexedDB,
} from '../utils/storageManager';
import {
 Download,
 Trash2,
 RotateCcw,
 Plus,
 RefreshCw,
 AlertTriangle,
 CheckCircle2,
 Clock,
 FileJson,
 X,
 Info,
 ShieldCheck,
 FolderArchive,
 Database,
 Maximize2,
 Minimize2,
 GitCompare,
} from 'lucide-react';
import { SnapshotDiffPanel } from './storage/SnapshotDiffPanel';

interface StorageManagerModalProps {
 isOpen: boolean;
 onClose: () => void;
 project: FontProject;
 setProject: React.Dispatch<React.SetStateAction<FontProject>>;
 onProjectReplaced?: () => void;
 commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
 theme: ThemeMode;
 onShowToast: (message: string, type: 'success' | 'error' | 'warning' | 'info') => void;
}

export const StorageManagerModal: React.FC<StorageManagerModalProps> = ({
 isOpen,
 onClose,
 project,
 setProject,
 onProjectReplaced,
 commitBatchHistory,
 theme,
 onShowToast,
}) => {
 const themeClasses = getThemeClasses(theme);

 const [activeTab, setActiveTab] = useState<'snapshots' | 'autosave' | 'diff' | 'breakdown' | 'guide'>('snapshots');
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

 listAutosaveHistoryFromIndexedDB().then((history) => {
 if (!isMountedRef.current || refreshGenRef.current !== gen) return;
 setAutosaveEntries(history);
 }).catch(() => {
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
 const { project: validated, removed, warnings, removedGlyphLabels } = normalizeValidatedProject(validateStoredFontProjectWithReport(rawProject));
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
 const labels = storedLabels.length > 0
 ? Array.from(new Set(storedLabels))
 : NON_ESSENTIAL_CACHE_TARGETS.map((t) => t.label);
 return `次の保存データを削除します（保存されているものだけが対象です）。削除した設定は次回起動時に既定値に戻ります：${labels.join('、')}。実行しますか？`;
 }, [confirmCleanCache]);

 if (!isOpen) return null;

 return (
  <div
    role="dialog"
    aria-modal="true"
    aria-label="保存・バックアップ管理"
    className={`fixed inset-0 z-[60] anim-fade ${
      isFullscreen
        ? 'p-0 w-screen h-[100dvh] bg-black/85 flex flex-col'
        : 'flex flex-col sm:items-center sm:justify-center p-0 sm:p-4 bg-black/75 select-none'
    }`}
  >
    <div
      className={`flex flex-col overflow-hidden ${themeClasses.modalBg} ${themeClasses.textPrimary} ${
        isFullscreen
          ? 'w-screen h-[100dvh] rounded-none border-none shadow-none'
          : `w-full h-[100dvh] sm:h-auto sm:max-w-4xl lg:max-w-6xl border-0 sm:border ${themeClasses.border} rounded-none sm:rounded-2xl shadow-none sm:shadow-2xl sm:max-h-[92vh]`
      }`}
    >
      {/* MODAL HEADER */}
      <div
        className={`flex items-center justify-between px-4 sm:px-5 py-2.5 pt-[calc(0.625rem+env(safe-area-inset-top,0px))] sm:py-2.5 border-b shrink-0 ${themeClasses.headerBg} ${themeClasses.border}`}
      >
        <div className="flex items-center space-x-2.5 min-w-0">
          <div className="min-w-0 flex flex-col lg:flex-row lg:items-baseline lg:gap-3">
            <h2 className="text-sm sm:text-base font-bold truncate">
              保存・バックアップ管理
            </h2>
            <p className={`text-[11px] max-sm:hidden ${themeClasses.textMuted}`}>
              ブラウザ保存容量の確認、スナップショット履歴の復元、JSON入出力
            </p>
          </div>
        </div>
        <div className="flex items-center space-x-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsFullscreen(!isFullscreen)}
            className={`hidden sm:flex p-1.5 px-2.5 rounded-lg border text-xs font-semibold items-center space-x-1.5 transition-colors cursor-pointer ${
              isFullscreen
                ? themeClasses.activeTool
                : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
            }`}
            title={isFullscreen ? '通常表示に戻す (F または Esc)' : '全画面表示に拡大 (F)'}
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                <span>通常</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                <span>全画面</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className={`p-1.5 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center rounded-lg border transition-colors cursor-pointer shrink-0 ${themeClasses.cardBg} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* COMBINED TOP STORAGE CAPACITY + INSTANT BACKUP STRIP */}
      <div className={`grid grid-cols-1 lg:grid-cols-12 border-b shrink-0 divide-y lg:divide-y-0 lg:divide-x ${themeClasses.border}`}>
        {/* Left: Storage Capacity Hero */}
        <div className={`lg:col-span-7 px-4 sm:px-5 py-2.5 ${themeClasses.cardBg}`}>
 <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
 <div className="flex items-center space-x-2">
 <span className={`text-xs font-bold ${themeClasses.accentText}`}>
 localStorage 使用量:
 </span>
 <span className={`text-sm font-extrabold font-mono tabular-nums ${themeClasses.textPrimary}`}>
 {formatBytes(breakdown.totalUsedBytes)}
 </span>
 <span className={`text-xs font-mono tabular-nums ${themeClasses.textMuted}`}>
 / 約 {formatBytes(breakdown.estimatedLimitBytes)} ({breakdown.usedPercentage.toFixed(1)}%)
 </span>
 </div>

 {/* Health status indicator */}
 <div className="flex items-center space-x-1.5">
 {breakdown.status === 'safe' && (
 <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
 <CheckCircle2 className="w-3.5 h-3.5" />
 保存容量: 良好
 </span>
 )}
 {breakdown.status === 'warning' && (
 <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-600 dark:text-amber-400">
 <AlertTriangle className="w-3.5 h-3.5" />
 保存容量: 要注意 (65%超過)
 </span>
 )}
 {breakdown.status === 'critical' && (
 <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 dark:text-rose-400">
 <AlertTriangle className="w-3.5 h-3.5" />
 容量上限リスク (85%超過)
 </span>
 )}
 </div>
 </div>

 {/* Meter progress bar */}
 <div className="w-full h-2 rounded-sm bg-black/10 dark:bg-white/10 overflow-hidden relative">
 <div
 className={`h-full transition-[width] duration-300 rounded-sm ${
 breakdown.status === 'safe'
 ? 'bg-emerald-500'
 : breakdown.status === 'warning'
 ? 'bg-amber-500'
 : 'bg-rose-500'
 }`}
 style={{ width: `${Math.min(100, Math.max(1, breakdown.usedPercentage))}%` }}
 />
 </div>

 {/* Breakdown metrics (unboxed tabular text) */}
 <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 pt-1.5 text-[10.5px] tabular-nums ${themeClasses.textMuted}`}>
 <span className="inline-flex items-center gap-1">
 <span className="w-2 h-2 rounded-xs bg-emerald-500" />
 作業中: <strong className={themeClasses.textPrimary}>{formatBytes(breakdown.projectBytes)}</strong>
 </span>
 <span className="inline-flex items-center gap-1">
 <span className="w-2 h-2 rounded-xs bg-cyan-500" />
 スナップショット ({snapshots.length}件): <strong className={themeClasses.textPrimary}>{formatBytes(breakdown.snapshotsBytes)}</strong>
 </span>
 <span className="inline-flex items-center gap-1">
 <span className="w-2 h-2 rounded-xs bg-indigo-400" />
 部首部品: <strong className={themeClasses.textPrimary}>{formatBytes(breakdown.customPartsBytes)}</strong>
 </span>
 <span className="inline-flex items-center gap-1">
 <span className="w-2 h-2 rounded-xs bg-stone-400" />
 設定・他: <strong className={themeClasses.textPrimary}>{formatBytes(breakdown.presetsBytes + breakdown.settingsBytes + breakdown.otherBytes)}</strong>
 </span>
 {browserQuota && (
 <span className="inline-flex items-center gap-1">
 <span aria-hidden="true">·</span>
 <span>
 IndexedDB全体: <strong className={themeClasses.textPrimary}>{formatBytes(browserQuota.usageBytes)}</strong> / {formatBytes(browserQuota.quotaBytes)}
 </span>
 </span>
 )}
 </div>
        </div>

        {/* Right: Primary Action Card */}
        <div
          className={`lg:col-span-5 px-4 sm:px-5 py-2.5 flex flex-col justify-between gap-2 ${themeClasses.subtoolbarBg}`}
        >
 <div className="flex items-start space-x-2.5">
 <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${themeClasses.accentBadge}`}>
 <ShieldCheck className="w-4 h-4" />
 </div>
 <div className="min-w-0">
 <div className="text-xs font-extrabold flex flex-wrap items-center gap-1.5">
 <span>最終JSONバックアップ:</span>
 {lastBackupTime ? (
 <span className={`font-mono tabular-nums font-bold ${themeClasses.accentText}`}>
 {formatDateTime(lastBackupTime)} ({formatRelativeTime(lastBackupTime)})
 </span>
 ) : (
 <span className="text-amber-600 dark:text-amber-400 font-bold bg-amber-500/15 px-1.5 py-0.5 rounded">
 未実行（推奨）
 </span>
 )}
 </div>
 <p className={`text-[10.5px] leading-snug mt-0.5 ${themeClasses.textMuted}`}>
 キャッシュ消去による消失防止のためローカルファイルとして保存できます。
 </p>
 </div>
 </div>

 <button
 onClick={handleExportJson}
 className={`w-full min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-extrabold shadow-xs flex items-center justify-center space-x-1.5 transition-[transform,background-color] shrink-0 active:scale-95 cursor-pointer ${themeClasses.accentBtn}`}
 >
 <Download className="w-3.5 h-3.5" />
 <span>今すぐJSON保存 (.fontproj.json)</span>
 </button>
        </div>
      </div>

 {/* TABS NAVIGATION */}
 <div
 className={`flex items-center space-x-1 px-3 sm:px-5 border-b shrink-0 overflow-x-auto no-scrollbar whitespace-nowrap ${themeClasses.cardBg} ${themeClasses.border}`}
 >
 <button
 onClick={() => setActiveTab('snapshots')}
 className={`shrink-0 whitespace-nowrap px-3 max-sm:px-2.5 py-2.5 text-xs font-bold border-b-2 -mb-px flex items-center space-x-1.5 transition-colors cursor-pointer ${
 activeTab === 'snapshots'
 ? `${themeClasses.accentText} border-current`
 : `border-transparent ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
 }`}
 >
 <RotateCcw className="w-3.5 h-3.5 shrink-0" />
 <span className="tabular-nums">手動スナップショット ({snapshots.length})</span>
 </button>

 <button
 onClick={() => setActiveTab('autosave')}
 className={`shrink-0 whitespace-nowrap px-3 max-sm:px-2.5 py-2.5 text-xs font-bold border-b-2 -mb-px flex items-center space-x-1.5 transition-colors cursor-pointer ${
 activeTab === 'autosave'
 ? `${themeClasses.accentText} border-current`
 : `border-transparent ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
 }`}
 >
 <Clock className="w-3.5 h-3.5 shrink-0" />
 <span className="tabular-nums">IndexedDB クラッシュ復元 ({autosaveEntries.length})</span>
 </button>

 <button
 onClick={() => setActiveTab('diff')}
 className={`shrink-0 whitespace-nowrap px-3 max-sm:px-2.5 py-2.5 text-xs font-bold border-b-2 -mb-px flex items-center space-x-1.5 transition-colors cursor-pointer ${
 activeTab === 'diff'
 ? `${themeClasses.accentText} border-current`
 : `border-transparent ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
 }`}
 >
 <GitCompare className="w-3.5 h-3.5 shrink-0" />
 <span>差分比較・部分復元</span>
 </button>

 <button
 onClick={() => setActiveTab('breakdown')}
 className={`shrink-0 whitespace-nowrap px-3 max-sm:px-2.5 py-2.5 text-xs font-bold border-b-2 -mb-px flex items-center space-x-1.5 transition-colors cursor-pointer ${
 activeTab === 'breakdown'
 ? `${themeClasses.accentText} border-current`
 : `border-transparent ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
 }`}
 >
 <Database className="w-3.5 h-3.5 shrink-0" />
 <span>ストレージ詳細内訳</span>
 </button>

 <button
 onClick={() => setActiveTab('guide')}
 className={`shrink-0 whitespace-nowrap px-3 max-sm:px-2.5 py-2.5 text-xs font-bold border-b-2 -mb-px flex items-center space-x-1.5 transition-colors cursor-pointer ${
 activeTab === 'guide'
 ? `${themeClasses.accentText} border-current`
 : `border-transparent ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
 }`}
 >
 <Info className="w-3.5 h-3.5 shrink-0" />
 <span>保存仕様</span>
 </button>
 </div>

 {/* TAB 1: SNAPSHOTS LIST & MANAGEMENT */}
 {activeTab === 'snapshots' && (
 <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 sm:p-4 space-y-3">
 {/* Snapshot Actions Bar */}
 <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-0.5">
 {isCreatingSnapshot ? (
 <div className="flex items-center space-x-2 flex-1 max-w-md">
 <input
 type="text"
 value={snapshotLabel}
 onChange={(e) => setSnapshotLabel(e.target.value)}
 placeholder="スナップショット名 (例: ひらがな完成時点)"
 className={`flex-1 min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-current/30 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
 autoFocus
 onKeyDown={(e) => {
 if (e.nativeEvent.isComposing || e.keyCode === 229) return;
 if (e.key === 'Enter') handleCreateSnapshot();
 if (e.key === 'Escape') setIsCreatingSnapshot(false);
 }}
 />
 <button
 onClick={handleCreateSnapshot}
 className={`min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-xl text-xs font-bold shadow-xs cursor-pointer ${themeClasses.accentBtn}`}
 >
 作成
 </button>
 <button
 onClick={() => setIsCreatingSnapshot(false)}
 className={`min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
 >
 取消
 </button>
 </div>
 ) : (
 <button
 onClick={() => setIsCreatingSnapshot(true)}
 className={`min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-xl text-xs font-bold shadow-xs flex items-center justify-center space-x-1.5 transition-transform active:scale-95 cursor-pointer ${themeClasses.accentBtn}`}
 >
 <Plus className="w-3.5 h-3.5" />
 <span>現在の状態をスナップショット保存</span>
 </button>
 )}

 <div className="flex items-center space-x-2">
 <button
 onClick={() => setConfirmCleanCache(true)}
 className={`min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors flex items-center space-x-1 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
 title="作業画面の一時キャッシュをクリアして空き容量を確保（参照表示などの設定も削除されます）"
 >
 <RefreshCw className={`w-3.5 h-3.5 ${themeClasses.textMuted}`} />
 <span>キャッシュ整理</span>
 </button>

 {snapshots.length > 0 && (
 <button
 onClick={() => setConfirmClearAll(true)}
 className="min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded-xl text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 flex items-center space-x-1 transition-colors cursor-pointer"
 >
 <Trash2 className="w-3.5 h-3.5" />
 <span>全スナップショット削除</span>
 </button>
 )}
 </div>
 </div>

 {/* Snapshots Grid / List */}
 {snapshots.length === 0 ? (
 <div
 className={`text-center py-8 px-4 rounded-2xl border border-dashed ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
 >
 <FolderArchive className={`w-9 h-9 mx-auto mb-2 opacity-60 ${themeClasses.textMuted}`} />
 <h3 className={`text-xs font-bold ${themeClasses.textPrimary}`}>
 保存されたスナップショットはありません
 </h3>
 <p className={`text-xs max-w-md mx-auto mt-1 ${themeClasses.textMuted}`}>
 「現在の状態をスナップショット保存」を押すと、作業の節目で復元可能なバックアップをブラウザ内に保存できます。
 </p>
 <button
 onClick={() => setIsCreatingSnapshot(true)}
 className={`mt-3 px-3 py-1.5 rounded-lg text-xs font-bold shadow-xs inline-flex items-center space-x-1.5 transition-colors cursor-pointer ${themeClasses.accentBtn}`}
 >
 <Plus className="w-3.5 h-3.5" />
 <span>最初のスナップショットを作成</span>
 </button>
 </div>
 ) : (
 <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
 {snapshots.map((snap) => (
 <div
 key={snap.id}
 className={`p-3 rounded-xl border transition-colors duration-150 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${themeClasses.cardBg}`}
 >
 <div className="flex items-start space-x-2.5 min-w-0 flex-1">
 <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${themeClasses.accentBadge}`}>
 <FileJson className="w-4 h-4" />
 </div>
 <div className="min-w-0 flex-1">
 <div className="flex items-baseline flex-wrap gap-x-2 gap-y-0.5">
 <span className={`text-xs font-extrabold truncate ${themeClasses.textPrimary}`}>
 {snap.label || snap.familyName || '手書きフォント'}
 </span>
 <span className={`text-[10.5px] font-mono tabular-nums ${themeClasses.textMuted}`}>
 {snap.glyphCount} 文字 · <strong className={themeClasses.accentText}>{formatBytes(snap.sizeBytes)}</strong>
 </span>
 </div>
 <div className={`flex items-center space-x-1.5 text-[11px] tabular-nums mt-0.5 ${themeClasses.textMuted}`}>
 <Clock className="w-3 h-3 shrink-0" />
 <span>{snap.formattedDate}</span>
 <span>({formatRelativeTime(snap.timestamp)})</span>
 </div>
 </div>
 </div>

 {/* Snapshot Action Buttons */}
 <div className="flex items-center space-x-1.5 shrink-0 self-end sm:self-center">
 <button
 onClick={() => setConfirmRestoreId(snap.id)}
 className={`min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded-lg text-xs font-bold border flex items-center space-x-1 transition-colors cursor-pointer ${themeClasses.accentBadge} ${themeClasses.activeToolHover}`}
 title="このスナップショットを作業キャンバスに復元"
 >
 <RotateCcw className="w-3.5 h-3.5" />
 <span>復元</span>
 </button>

 <button
 onClick={() => handleDownloadSnapshot(snap)}
 aria-label="JSONファイルとしてダウンロード"
 className={`min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 flex items-center justify-center rounded-lg text-xs border transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
 title="JSONファイルとしてダウンロード"
 >
 <Download className="w-3.5 h-3.5" />
 </button>

 <button
 onClick={() => setConfirmDeleteId(snap.id)}
 aria-label="スナップショットを削除"
 className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 flex items-center justify-center rounded-lg text-xs text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 border border-transparent hover:border-rose-200 dark:hover:border-rose-900/40 transition-colors cursor-pointer"
 title="スナップショットを削除"
 >
 <Trash2 className="w-3.5 h-3.5" />
 </button>
 </div>
 </div>
 ))}
 </div>
 )}
 </div>
 )}

 {/* TAB 2: INDEXEDDB AUTOSAVE RECOVERY HISTORY */}
 {activeTab === 'autosave' && (
 <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 sm:p-4 space-y-3">
 <ModalAlert tone="info" title="IndexedDB オートセーブ履歴:" theme={theme}>
   編集データは IndexedDB に自動保存されます。直近の保存時点を選択して復元できます（現在の作業内容は自動バックアップされます）。
 </ModalAlert>

 {autosaveEntries.length === 0 ? (
 <div className={`py-8 text-center text-xs ${themeClasses.textMuted}`}>
 IndexedDB のオートセーブ履歴はまだありません。作図変更を行うと自動保存されます。
 </div>
 ) : (
 <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
 {autosaveEntries.map((entry, idx) => (
 <div
 key={entry.id}
 className={`p-3 rounded-xl border transition-colors duration-150 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${themeClasses.cardBg}`}
 >
 <div className="flex items-start space-x-2.5 min-w-0 flex-1">
 <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 font-bold text-xs tabular-nums ${themeClasses.accentBadge}`}>
 {idx === 0 ? '最新' : `#${idx + 1}`}
 </div>
 <div className="min-w-0 flex-1">
 <div className="flex items-baseline flex-wrap gap-x-2 gap-y-0.5">
 <span className={`text-xs font-extrabold truncate ${themeClasses.textPrimary}`}>
 {entry.projectName || '手書きフォント'}
 </span>
 <span className={`text-[10.5px] font-mono tabular-nums ${themeClasses.textMuted}`}>
 {entry.glyphCount} 文字収録
 {idx === 0 && (
 <>
 {' · '}
 <strong className={themeClasses.accentText}>直近保護</strong>
 </>
 )}
 </span>
 </div>
 <div className={`flex items-center space-x-1.5 text-[11px] tabular-nums mt-0.5 ${themeClasses.textMuted}`}>
 <Clock className={`w-3 h-3 shrink-0 ${themeClasses.accentText}`} />
 <span>{formatDateTime(entry.timestamp)}</span>
 <span>({formatRelativeTime(entry.timestamp)})</span>
 </div>
 </div>
 </div>

 <button
 onClick={() => setConfirmRestoreAutosave(entry)}
 className={`min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center justify-center space-x-1.5 transition-[transform,background-color] shadow-xs shrink-0 self-end sm:self-center active:scale-95 cursor-pointer ${themeClasses.cardBg} ${themeClasses.activeToolHover}`}
 >
 <RotateCcw className="w-3.5 h-3.5" />
 <span>この時点へ復元</span>
 </button>
 </div>
 ))}
 </div>
 )}
 </div>
 )}

 {/* TAB 3: DETAILED STORAGE BREAKDOWN */}
 {activeTab === 'breakdown' && (
 <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 sm:p-4 space-y-3">
 <div className={`text-xs ${themeClasses.textMuted}`}>
 ブラウザ（localStorage）内に保管されている全データの内訳と専有サイズ一覧です。
 </div>

 <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
 {breakdown.items.map((item) => (
 <div
 key={item.key}
 className={`p-2.5 sm:p-3 rounded-lg border flex items-center justify-between text-xs ${themeClasses.cardBg}`}
 >
 <div className="min-w-0 flex-1 pr-2">
 <div className={`font-bold truncate ${themeClasses.textPrimary}`}>
 {item.label}
 </div>
 <div className={`font-mono text-[10.5px] ${themeClasses.textMuted} truncate`}>
 {item.key}
 </div>
 </div>
 <div className="flex items-center space-x-2 shrink-0">
 <span className={`font-mono tabular-nums font-bold ${themeClasses.accentText}`}>
 {formatBytes(item.sizeBytes)}
 </span>
 {item.removable && (
 <button
 onClick={() => setConfirmDeleteBreakdownItem({ key: item.key, label: item.label })}
 aria-label={`「${item.label}」を削除`}
 className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 flex items-center justify-center rounded text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
 title="手動削除"
 >
 <Trash2 className="w-3.5 h-3.5" />
 </button>
 )}
 </div>
 </div>
 ))}
 </div>
 </div>
 )}

 {/* TAB 3: SAFETY & STORAGE GUIDE */}
 {activeTab === 'guide' && (
 <div className={`flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 sm:p-4 grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs leading-relaxed ${themeClasses.textPrimary}`}>
 <ModalAlert
   tone="warning"
   title="ブラウザの保存領域（localStorage）に関する注意点"
   items={[
     'ブラウザのlocalStorageは約 5MB の容量上限が定められています。',
     '文字数が増えたり、ノード数の多い複雑なベクター輪郭が増えると容量制限に達する場合があります。',
     'ブラウザの「閲覧履歴やキャッシュの削除」を実行すると、ブラウザ内の保存データが消失するリスクがあります。',
   ]}
   theme={theme}
 />

 <div
 className={`p-3.5 rounded-xl border space-y-2 ${themeClasses.accentBadge}`}
 >
 <div className="font-bold flex items-center gap-1.5">
 <span>制作データのバックアップ手順</span>
 </div>
 <ul className="list-disc list-inside space-y-1.5 text-[11px] opacity-90 pl-1">
 <li>
 <strong>「今すぐJSON保存 (.fontproj.json)」の定期実行:</strong>{' '}
 PCやiPadのファイルストレージ・Googleドライブ・iCloud等にセーブデータとして保管できます。
 </li>
 <li>
 <strong>スナップショットの適宜作成:</strong>{' '}
 大きな変更を加える前や、部首合成・一括正規化の前後にスナップショットを作成してバックアップできます。
 </li>
 <li>
 <strong>容量が逼迫した時の対処法:</strong>{' '}
 最新状態をJSONファイルとして書き出した後、古いスナップショットを一括削除して容量を開放してください。
 </li>
 </ul>
 </div>
 </div>
 )}

 {/* TAB: SNAPSHOT DIFF & SELECTIVE RESTORE */}
 {activeTab === 'diff' && (
   <SnapshotDiffPanel
     currentProject={project}
     snapshots={snapshots}
     setProject={setProject}
     commitBatchHistory={commitBatchHistory}
     onRefresh={refreshStorageData}
     themeClasses={themeClasses}
     onShowToast={onShowToast}
   />
 )}

 {/* MODAL FOOTER */}
 <ModalFooter
   primaryLabel="閉じる"
   onPrimary={onClose}
   leftInfo={
     <span className={`text-[11px] ${themeClasses.textMuted} hidden sm:flex items-center gap-1.5`}>
       <Clock className="w-3.5 h-3.5" />
       <span>自動保存: 編集時に常時バックグラウンド実行中</span>
     </span>
   }
   theme={theme}
   themeClasses={themeClasses}
 />
 </div>

 {/* CONFIRM RESTORE SNAPSHOT DIALOG */}
 {confirmRestoreId && (
 <ConfirmDialog
 title="スナップショットの復元"
 message="このスナップショットのデータを作業キャンバスに復元します。現在の作業データは復元前に自動バックアップされます。よろしいですか？"
 confirmLabel="復元を実行する"
 confirmTone="primary"
 theme={theme}
 onConfirm={() => {
 const snap = snapshots.find((s) => s.id === confirmRestoreId);
 if (snap) handleRestoreSnapshot(snap);
 else setConfirmRestoreId(null);
 }}
 onCancel={() => setConfirmRestoreId(null)}
 />
 )}

 {/* CONFIRM RESTORE AUTOSAVE DIALOG */}
 {confirmRestoreAutosave && (
 <ConfirmDialog
 title="自動保存データの復元"
 message={`${formatDateTime(confirmRestoreAutosave.timestamp)} の自動保存データ（${confirmRestoreAutosave.glyphCount} 文字）を復元します。現在の作業データは復元前に自動バックアップされます。よろしいですか？`}
 confirmLabel="復元を実行する"
 confirmTone="primary"
 theme={theme}
 onConfirm={() => handleRestoreAutosaveEntry(confirmRestoreAutosave)}
 onCancel={() => setConfirmRestoreAutosave(null)}
 />
 )}

 {/* CONFIRM DELETE SNAPSHOT DIALOG */}
 {confirmDeleteId && (
 <ConfirmDialog
 title="スナップショットの削除"
 message="このスナップショットを削除します。削除されたデータは復元できません。よろしいですか？"
 confirmLabel="削除する"
 confirmTone="danger"
 theme={theme}
 onConfirm={() => handleDeleteSnapshot(confirmDeleteId)}
 onCancel={() => setConfirmDeleteId(null)}
 />
 )}

 {/* CONFIRM STORAGE-BREAKDOWN DELETE DIALOG */}
 {confirmDeleteBreakdownItem && (
 <ConfirmDialog
 title="ストレージ項目の削除"
 message={
 confirmDeleteBreakdownItem.key === SNAPSHOTS_INDEX_KEY
 ? 'スナップショット目録を削除します。目録に登録された全てのスナップショットデータも一緒に削除されます。削除されたデータは復元できません。よろしいですか？'
 : confirmDeleteBreakdownItem.key.startsWith(SNAPSHOT_DATA_PREFIX)
 ? `「${confirmDeleteBreakdownItem.label}」を削除します。スナップショット目録からも該当項目を除きます。削除されたデータは復元できません。よろしいですか？`
 : `「${confirmDeleteBreakdownItem.label}」を削除します。削除されたデータは復元できません。よろしいですか？`
 }
 confirmLabel="削除する"
 confirmTone="danger"
 theme={theme}
 onConfirm={() => handleDeleteBreakdownItem(confirmDeleteBreakdownItem.key, confirmDeleteBreakdownItem.label)}
 onCancel={() => setConfirmDeleteBreakdownItem(null)}
 />
 )}

 {/* CONFIRM CACHE CLEANUP DIALOG */}
 {confirmCleanCache && (
 <ConfirmDialog
 title="キャッシュ整理"
 message={cleanCacheConfirmMessage}
 confirmLabel="整理する"
 theme={theme}
 onConfirm={handleCleanCache}
 onCancel={() => setConfirmCleanCache(false)}
 />
 )}

 {/* CONFIRM CLEAR ALL DIALOG */}
 {confirmClearAll && (
 <ConfirmDialog
 title="全スナップショットの一括削除"
 message={`保存されているすべてのスナップショット（${snapshots.length}件）を削除し、ブラウザの保存領域を開放します。よろしいですか？`}
 confirmLabel="全削除して容量開放"
 confirmTone="danger"
 theme={theme}
 onConfirm={handleClearAllSnapshots}
 onCancel={() => setConfirmClearAll(false)}
 />
 )}
 </div>
 );
};
