import React from 'react';
import { Trash2, RotateCcw, Clock } from 'lucide-react';
import { ThemeMode, getThemeClasses } from '../../utils/theme';
import { ModalAlert } from '../modals/ModalAlert';
import {
  IndexedDBAutoSaveEntry,
  StorageUsageBreakdown,
  formatBytes,
  formatDateTime,
  formatRelativeTime,
} from '../../utils/storageManager';

interface StorageAutosaveTabProps {
  autosaveEntries: IndexedDBAutoSaveEntry[];
  theme: ThemeMode;
  themeClasses: ReturnType<typeof getThemeClasses>;
  onSelectRestoreEntry: (entry: IndexedDBAutoSaveEntry) => void;
}

export const StorageAutosaveTab: React.FC<StorageAutosaveTabProps> = ({
  autosaveEntries,
  theme,
  themeClasses,
  onSelectRestoreEntry,
}) => (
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
              onClick={() => onSelectRestoreEntry(entry)}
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
);

interface StorageBreakdownTabProps {
  breakdown: StorageUsageBreakdown;
  themeClasses: ReturnType<typeof getThemeClasses>;
  onDeleteItemClick: (item: { key: string; label: string }) => void;
}

export const StorageBreakdownTab: React.FC<StorageBreakdownTabProps> = ({
  breakdown,
  themeClasses,
  onDeleteItemClick,
}) => (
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
                onClick={() => onDeleteItemClick({ key: item.key, label: item.label })}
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
);

interface StorageGuideTabProps {
  theme: ThemeMode;
  themeClasses: ReturnType<typeof getThemeClasses>;
}

export const StorageGuideTab: React.FC<StorageGuideTabProps> = ({ theme, themeClasses }) => (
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
);
