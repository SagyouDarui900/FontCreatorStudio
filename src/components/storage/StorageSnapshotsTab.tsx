import React from 'react';
import {
  Download,
  Trash2,
  RotateCcw,
  Plus,
  RefreshCw,
  Clock,
  FileJson,
  FolderArchive,
} from 'lucide-react';
import { getThemeClasses } from '../../utils/theme';
import {
  ProjectBackupSnapshot,
  formatBytes,
  formatRelativeTime,
} from '../../utils/storageManager';

interface StorageSnapshotsTabProps {
  snapshots: ProjectBackupSnapshot[];
  isCreatingSnapshot: boolean;
  setIsCreatingSnapshot: (open: boolean) => void;
  snapshotLabel: string;
  setSnapshotLabel: (value: string) => void;
  themeClasses: ReturnType<typeof getThemeClasses>;
  onCreateSnapshot: () => void;
  onCleanCacheClick: () => void;
  onClearAllClick: () => void;
  onRestoreClick: (id: string) => void;
  onDownloadSnapshot: (snap: ProjectBackupSnapshot) => void;
  onDeleteClick: (id: string) => void;
}

export const StorageSnapshotsTab: React.FC<StorageSnapshotsTabProps> = ({
  snapshots,
  isCreatingSnapshot,
  setIsCreatingSnapshot,
  snapshotLabel,
  setSnapshotLabel,
  themeClasses,
  onCreateSnapshot,
  onCleanCacheClick,
  onClearAllClick,
  onRestoreClick,
  onDownloadSnapshot,
  onDeleteClick,
}) => (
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
              if (e.key === 'Enter') onCreateSnapshot();
              if (e.key === 'Escape') setIsCreatingSnapshot(false);
            }}
          />
          <button
            onClick={onCreateSnapshot}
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
          onClick={onCleanCacheClick}
          className={`min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors flex items-center space-x-1 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
          title="作業画面の一時キャッシュをクリアして空き容量を確保（参照表示などの設定も削除されます）"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${themeClasses.textMuted}`} />
          <span>キャッシュ整理</span>
        </button>

        {snapshots.length > 0 && (
          <button
            onClick={onClearAllClick}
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
                onClick={() => onRestoreClick(snap.id)}
                className={`min-h-[44px] sm:min-h-0 px-2.5 py-1.5 rounded-lg text-xs font-bold border flex items-center space-x-1 transition-colors cursor-pointer ${themeClasses.accentBadge} ${themeClasses.activeToolHover}`}
                title="このスナップショットを作業キャンバスに復元"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>復元</span>
              </button>

              <button
                onClick={() => onDownloadSnapshot(snap)}
                aria-label="JSONファイルとしてダウンロード"
                className={`min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1.5 flex items-center justify-center rounded-lg text-xs border transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
                title="JSONファイルとしてダウンロード"
              >
                <Download className="w-3.5 h-3.5" />
              </button>

              <button
                onClick={() => onDeleteClick(snap.id)}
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
);
