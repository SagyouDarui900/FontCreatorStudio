import React from 'react';
import { FontProject } from '../types';
import { ThemeMode, getThemeClasses } from '../utils/theme';
import { ModalFooter } from './modals/ModalFooter';
import {
  RotateCcw,
  Clock,
  X,
  Info,
  Database,
  Maximize2,
  Minimize2,
  GitCompare,
} from 'lucide-react';
import { SnapshotDiffPanel } from './storage/SnapshotDiffPanel';
import { useStorageManagerState } from './storage/useStorageManagerState';
import { StorageCapacityStrip } from './storage/StorageCapacityStrip';
import { StorageSnapshotsTab } from './storage/StorageSnapshotsTab';
import {
  StorageAutosaveTab,
  StorageBreakdownTab,
  StorageGuideTab,
} from './storage/StorageSecondaryTabs';
import { StorageConfirmDialogs } from './storage/StorageConfirmDialogs';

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
  const state = useStorageManagerState({
    isOpen,
    onClose,
    project,
    setProject,
    onProjectReplaced,
    onShowToast,
  });

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="保存・バックアップ管理"
      className={`fixed inset-0 z-[60] anim-fade ${
        state.isFullscreen
          ? 'p-0 w-screen h-[100dvh] bg-black/85 flex flex-col'
          : 'flex flex-col sm:items-center sm:justify-center p-0 sm:p-4 bg-black/75 select-none'
      }`}
    >
      <div
        className={`flex flex-col overflow-hidden ${themeClasses.modalBg} ${themeClasses.textPrimary} ${
          state.isFullscreen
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
              onClick={() => state.setIsFullscreen(!state.isFullscreen)}
              className={`hidden sm:flex p-1.5 px-2.5 rounded-lg border text-xs font-semibold items-center space-x-1.5 transition-colors cursor-pointer ${
                state.isFullscreen
                  ? themeClasses.activeTool
                  : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
              }`}
              title={state.isFullscreen ? '通常表示に戻す (F または Esc)' : '全画面表示に拡大 (F)'}
            >
              {state.isFullscreen ? (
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
        <StorageCapacityStrip
          breakdown={state.breakdown}
          snapshotCount={state.snapshots.length}
          browserQuota={state.browserQuota}
          lastBackupTime={state.lastBackupTime}
          themeClasses={themeClasses}
          onExportJson={state.handleExportJson}
        />

        {/* TABS NAVIGATION */}
        <div
          className={`flex items-center space-x-1 px-3 sm:px-5 border-b shrink-0 overflow-x-auto no-scrollbar whitespace-nowrap ${themeClasses.cardBg} ${themeClasses.border}`}
        >
          <button
            onClick={() => state.setActiveTab('snapshots')}
            className={`shrink-0 whitespace-nowrap px-3 max-sm:px-2.5 py-2.5 text-xs font-bold border-b-2 -mb-px flex items-center space-x-1.5 transition-colors cursor-pointer ${
              state.activeTab === 'snapshots'
                ? `${themeClasses.accentText} border-current`
                : `border-transparent ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span className="tabular-nums">手動スナップショット ({state.snapshots.length})</span>
          </button>

          <button
            onClick={() => state.setActiveTab('autosave')}
            className={`shrink-0 whitespace-nowrap px-3 max-sm:px-2.5 py-2.5 text-xs font-bold border-b-2 -mb-px flex items-center space-x-1.5 transition-colors cursor-pointer ${
              state.activeTab === 'autosave'
                ? `${themeClasses.accentText} border-current`
                : `border-transparent ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
            }`}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span className="tabular-nums">IndexedDB クラッシュ復元 ({state.autosaveEntries.length})</span>
          </button>

          <button
            onClick={() => state.setActiveTab('diff')}
            className={`shrink-0 whitespace-nowrap px-3 max-sm:px-2.5 py-2.5 text-xs font-bold border-b-2 -mb-px flex items-center space-x-1.5 transition-colors cursor-pointer ${
              state.activeTab === 'diff'
                ? `${themeClasses.accentText} border-current`
                : `border-transparent ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
            }`}
          >
            <GitCompare className="w-3.5 h-3.5 shrink-0" />
            <span>差分比較・部分復元</span>
          </button>

          <button
            onClick={() => state.setActiveTab('breakdown')}
            className={`shrink-0 whitespace-nowrap px-3 max-sm:px-2.5 py-2.5 text-xs font-bold border-b-2 -mb-px flex items-center space-x-1.5 transition-colors cursor-pointer ${
              state.activeTab === 'breakdown'
                ? `${themeClasses.accentText} border-current`
                : `border-transparent ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
            }`}
          >
            <Database className="w-3.5 h-3.5 shrink-0" />
            <span>ストレージ詳細内訳</span>
          </button>

          <button
            onClick={() => state.setActiveTab('guide')}
            className={`shrink-0 whitespace-nowrap px-3 max-sm:px-2.5 py-2.5 text-xs font-bold border-b-2 -mb-px flex items-center space-x-1.5 transition-colors cursor-pointer ${
              state.activeTab === 'guide'
                ? `${themeClasses.accentText} border-current`
                : `border-transparent ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
            }`}
          >
            <Info className="w-3.5 h-3.5 shrink-0" />
            <span>保存仕様</span>
          </button>
        </div>

        {/* TAB 1: SNAPSHOTS LIST & MANAGEMENT */}
        {state.activeTab === 'snapshots' && (
          <StorageSnapshotsTab
            snapshots={state.snapshots}
            isCreatingSnapshot={state.isCreatingSnapshot}
            setIsCreatingSnapshot={state.setIsCreatingSnapshot}
            snapshotLabel={state.snapshotLabel}
            setSnapshotLabel={state.setSnapshotLabel}
            themeClasses={themeClasses}
            onCreateSnapshot={state.handleCreateSnapshot}
            onCleanCacheClick={() => state.setConfirmCleanCache(true)}
            onClearAllClick={() => state.setConfirmClearAll(true)}
            onRestoreClick={(id) => state.setConfirmRestoreId(id)}
            onDownloadSnapshot={state.handleDownloadSnapshot}
            onDeleteClick={(id) => state.setConfirmDeleteId(id)}
          />
        )}

        {/* TAB 2: INDEXEDDB AUTOSAVE RECOVERY HISTORY */}
        {state.activeTab === 'autosave' && (
          <StorageAutosaveTab
            autosaveEntries={state.autosaveEntries}
            theme={theme}
            themeClasses={themeClasses}
            onSelectRestoreEntry={(entry) => state.setConfirmRestoreAutosave(entry)}
          />
        )}

        {/* TAB 3: DETAILED STORAGE BREAKDOWN */}
        {state.activeTab === 'breakdown' && (
          <StorageBreakdownTab
            breakdown={state.breakdown}
            themeClasses={themeClasses}
            onDeleteItemClick={(item) => state.setConfirmDeleteBreakdownItem(item)}
          />
        )}

        {/* TAB 5: SAFETY & STORAGE GUIDE */}
        {state.activeTab === 'guide' && (
          <StorageGuideTab theme={theme} themeClasses={themeClasses} />
        )}

        {/* TAB: SNAPSHOT DIFF & SELECTIVE RESTORE */}
        {state.activeTab === 'diff' && (
          <SnapshotDiffPanel
            currentProject={project}
            snapshots={state.snapshots}
            setProject={setProject}
            commitBatchHistory={commitBatchHistory}
            onRefresh={state.refreshStorageData}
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

      <StorageConfirmDialogs
        theme={theme}
        snapshots={state.snapshots}
        confirmRestoreId={state.confirmRestoreId}
        setConfirmRestoreId={state.setConfirmRestoreId}
        confirmRestoreAutosave={state.confirmRestoreAutosave}
        setConfirmRestoreAutosave={state.setConfirmRestoreAutosave}
        confirmDeleteId={state.confirmDeleteId}
        setConfirmDeleteId={state.setConfirmDeleteId}
        confirmDeleteBreakdownItem={state.confirmDeleteBreakdownItem}
        setConfirmDeleteBreakdownItem={state.setConfirmDeleteBreakdownItem}
        confirmCleanCache={state.confirmCleanCache}
        setConfirmCleanCache={state.setConfirmCleanCache}
        cleanCacheConfirmMessage={state.cleanCacheConfirmMessage}
        confirmClearAll={state.confirmClearAll}
        setConfirmClearAll={state.setConfirmClearAll}
        onRestoreSnapshot={state.handleRestoreSnapshot}
        onRestoreAutosaveEntry={state.handleRestoreAutosaveEntry}
        onDeleteSnapshot={state.handleDeleteSnapshot}
        onDeleteBreakdownItem={state.handleDeleteBreakdownItem}
        onCleanCache={state.handleCleanCache}
        onClearAllSnapshots={state.handleClearAllSnapshots}
      />
    </div>
  );
};
