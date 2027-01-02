import React from 'react';
import { Download, AlertTriangle, CheckCircle2, ShieldCheck } from 'lucide-react';
import { getThemeClasses } from '../../utils/theme';
import {
  StorageUsageBreakdown,
  formatBytes,
  formatDateTime,
  formatRelativeTime,
} from '../../utils/storageManager';

interface StorageCapacityStripProps {
  breakdown: StorageUsageBreakdown;
  snapshotCount: number;
  browserQuota: { usageBytes: number; quotaBytes: number } | null;
  lastBackupTime: number | null;
  themeClasses: ReturnType<typeof getThemeClasses>;
  onExportJson: () => void;
}

export const StorageCapacityStrip: React.FC<StorageCapacityStripProps> = ({
  breakdown,
  snapshotCount,
  browserQuota,
  lastBackupTime,
  themeClasses,
  onExportJson,
}) => (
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
            <span className="inline-flex items-center gap-1 text-[11px] font-bold fcs-status-success-text">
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
          style={{
            width: `${
              breakdown.totalUsedBytes > 0
                ? Math.min(100, Math.max(1, breakdown.usedPercentage))
                : 0
            }%`,
          }}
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
          スナップショット ({snapshotCount}件): <strong className={themeClasses.textPrimary}>{formatBytes(breakdown.snapshotsBytes)}</strong>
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
        onClick={onExportJson}
        className={`w-full min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-extrabold shadow-xs flex items-center justify-center space-x-1.5 transition-[transform,background-color] shrink-0 active:scale-95 cursor-pointer ${themeClasses.accentBtn}`}
      >
        <Download className="w-3.5 h-3.5" />
        <span>今すぐJSON保存 (.fontproj.json)</span>
      </button>
    </div>
  </div>
);
