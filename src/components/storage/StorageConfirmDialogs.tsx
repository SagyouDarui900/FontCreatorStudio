import React from 'react';
import { ThemeMode } from '../../utils/theme';
import { ConfirmDialog } from '../modals/ConfirmDialog';
import {
  IndexedDBAutoSaveEntry,
  ProjectBackupSnapshot,
  SNAPSHOT_DATA_PREFIX,
  SNAPSHOTS_INDEX_KEY,
  formatDateTime,
} from '../../utils/storageManager';

interface StorageConfirmDialogsProps {
  theme: ThemeMode;
  snapshots: ProjectBackupSnapshot[];
  confirmRestoreId: string | null;
  setConfirmRestoreId: (id: string | null) => void;
  confirmRestoreAutosave: IndexedDBAutoSaveEntry | null;
  setConfirmRestoreAutosave: (entry: IndexedDBAutoSaveEntry | null) => void;
  confirmDeleteId: string | null;
  setConfirmDeleteId: (id: string | null) => void;
  confirmDeleteBreakdownItem: { key: string; label: string } | null;
  setConfirmDeleteBreakdownItem: (item: { key: string; label: string } | null) => void;
  confirmCleanCache: boolean;
  setConfirmCleanCache: (open: boolean) => void;
  cleanCacheConfirmMessage: string;
  confirmClearAll: boolean;
  setConfirmClearAll: (open: boolean) => void;
  onRestoreSnapshot: (snap: ProjectBackupSnapshot) => void;
  onRestoreAutosaveEntry: (entry: IndexedDBAutoSaveEntry) => void;
  onDeleteSnapshot: (id: string) => void;
  onDeleteBreakdownItem: (key: string, label: string) => void;
  onCleanCache: () => void;
  onClearAllSnapshots: () => void;
}

export const StorageConfirmDialogs: React.FC<StorageConfirmDialogsProps> = ({
  theme,
  snapshots,
  confirmRestoreId,
  setConfirmRestoreId,
  confirmRestoreAutosave,
  setConfirmRestoreAutosave,
  confirmDeleteId,
  setConfirmDeleteId,
  confirmDeleteBreakdownItem,
  setConfirmDeleteBreakdownItem,
  confirmCleanCache,
  setConfirmCleanCache,
  cleanCacheConfirmMessage,
  confirmClearAll,
  setConfirmClearAll,
  onRestoreSnapshot,
  onRestoreAutosaveEntry,
  onDeleteSnapshot,
  onDeleteBreakdownItem,
  onCleanCache,
  onClearAllSnapshots,
}) => (
  <>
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
          if (snap) onRestoreSnapshot(snap);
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
        onConfirm={() => onRestoreAutosaveEntry(confirmRestoreAutosave)}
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
        onConfirm={() => onDeleteSnapshot(confirmDeleteId)}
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
        onConfirm={() => onDeleteBreakdownItem(confirmDeleteBreakdownItem.key, confirmDeleteBreakdownItem.label)}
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
        onConfirm={onCleanCache}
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
        onConfirm={onClearAllSnapshots}
        onCancel={() => setConfirmClearAll(false)}
      />
    )}
  </>
);
