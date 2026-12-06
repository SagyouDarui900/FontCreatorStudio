import React from 'react';
import { HardDriveDownload, Check } from 'lucide-react';
import { ThemeClasses } from '../../utils/theme';

export interface JsonBackupSectionProps {
  isLight: boolean;
  themeClasses?: ThemeClasses;
  glyphCount: number;
  radicalCount: number;
  handleDownloadJsonBackup: () => void;
  isDownloaded: boolean;
}

export const JsonBackupSection: React.FC<JsonBackupSectionProps> = React.memo(({
  isLight,
  themeClasses,
  glyphCount,
  radicalCount,
  handleDownloadJsonBackup,
  isDownloaded,
}) => {
  return (
    <div
      className={`p-3 sm:p-3.5 rounded-xl border space-y-2.5 transition-colors ${
        themeClasses
          ? `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`
          : isLight
          ? 'bg-stone-50 border-stone-200 text-stone-800'
          : 'bg-zinc-900/60 border-zinc-700 text-zinc-100'
      }`}
    >
      <div className="flex items-start space-x-2.5">
        <div className="min-w-0 flex-1">
          <h4 className="text-xs font-bold flex flex-wrap items-baseline gap-1.5">
            <span>プロジェクトバックアップ (JSON形式)</span>
            <code
              className={`text-[10.5px] font-mono font-normal ${
                themeClasses ? themeClasses.textMuted : 'opacity-75'
              }`}
            >
              .fontproj.json
            </code>
          </h4>
          <p className={`text-[11px] leading-relaxed mt-0.5 ${themeClasses ? themeClasses.textMuted : 'opacity-80'}`}>
            全文字のベクター輪郭、メトリクス設定、部首パーツ定義をJSON形式でローカル保存します。
          </p>
        </div>
      </div>

      <div
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t text-[11px] ${
          themeClasses ? themeClasses.border : isLight ? 'border-stone-200' : 'border-zinc-700'
        }`}
      >
        <div className="flex items-center gap-3 tabular-nums opacity-90">
          <span>
            収録文字: <strong className="font-bold font-mono">{glyphCount}</strong> 字
          </span>
          {radicalCount > 0 && (
            <span>
              部首パーツ: <strong className="font-bold font-mono">{radicalCount}</strong> 個
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleDownloadJsonBackup}
          className={`w-full sm:w-auto px-3.5 py-2 sm:py-1.5 min-h-[44px] sm:min-h-0 rounded-lg font-bold text-xs flex items-center justify-center space-x-1.5 transition-colors active:scale-95 cursor-pointer ${
            isDownloaded
              ? themeClasses
                ? themeClasses.activeTool
                : 'bg-emerald-700 text-white'
              : themeClasses
              ? themeClasses.accentBtn
              : isLight
              ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
              : 'bg-emerald-600 hover:bg-emerald-500 text-white'
          }`}
        >
          {isDownloaded ? (
            <>
              <Check className="w-3.5 h-3.5" />
              <span>保存完了</span>
            </>
          ) : (
            <>
              <HardDriveDownload className="w-3.5 h-3.5" />
              <span>JSONバックアップ保存</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
});
