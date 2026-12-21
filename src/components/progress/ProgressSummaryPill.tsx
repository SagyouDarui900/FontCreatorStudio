import React, { useMemo } from 'react';
import { BarChart3, ChevronRight } from 'lucide-react';
import { FontProject } from '../../types';
import { calculateJisProgressFromChars } from '../../data/jisKanjiSets';
import { getImmutableCompletedGlyphStats } from '../../utils/glyphCompletion';
import { isLightTheme, ThemeMode } from '../../utils/theme';

export interface ProgressSummaryPillProps {
  project: FontProject;
  theme: ThemeMode;
  onOpenDashboard: () => void;
  compact?: boolean;
}

const ProgressSummaryPillBase: React.FC<ProgressSummaryPillProps> = ({
  project,
  theme,
  onOpenDashboard,
  compact = false,
}) => {
  const isLight = isLightTheme(theme);

  const completedChars = useMemo(
    () => getImmutableCompletedGlyphStats(project?.glyphs).completedChars,
    [project?.glyphs]
  );

  const progress = useMemo(() => {
    return calculateJisProgressFromChars(completedChars);
  }, [completedChars]);

  const ivsCount = useMemo(
    () => Object.keys(project?.ivsVariants || {}).length,
    [project?.ivsVariants]
  );

  const summaryTitle = useMemo(() => {
    const parts = [
      `常用 ${progress.jouyou.completed}/${progress.jouyou.total} (${progress.jouyou.percent}%)`,
      `JIS1 ${progress.jis1.completed}/${progress.jis1.total}`,
      `JIS2 ${progress.jis2.completed}/${progress.jis2.total}`,
      `JIS3 ${progress.jis3.completed}/${progress.jis3.total}`,
      `JIS4 ${progress.jis4.completed}/${progress.jis4.total}`,
    ];
    if (ivsCount > 0) parts.push(`IVS ${ivsCount}件`);
    return `JIS規格・常用漢字の制作進捗ダッシュボードを開く (${parts.join(' / ')})`;
  }, [progress, ivsCount]);

  return (
    <button
      onClick={onOpenDashboard}
      className={`group h-7 flex items-center gap-1.5 px-2 rounded-md border text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
        isLight
          ? 'bg-emerald-50/80 hover:bg-emerald-100/70 border-emerald-200/90 hover:border-emerald-400 text-stone-800'
          : 'bg-[#15221a] hover:bg-[#1a2b20] border-emerald-800/60 hover:border-emerald-600 text-emerald-200'
      }`}
      title={summaryTitle}
    >
      <div className="flex items-center gap-1 shrink-0">
        <BarChart3 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
        <span className="font-bold hidden sm:inline">進捗</span>
      </div>

      <div className="flex items-center gap-1.5">
        {/* 常用漢字 */}
        <div className="flex items-center gap-1">
          <span className="text-[10px] text-stone-500 dark:text-emerald-400/70 font-mono">常用</span>
          <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-300 text-[11px]">
            {progress.jouyou.percent}%
          </span>
          <div className="w-9 sm:w-11 h-1.5 rounded-xs bg-stone-200 dark:bg-stone-800 overflow-hidden hidden md:block">
            <div
              className="h-full bg-emerald-500 rounded-xs transition-[width] duration-300"
              style={{ width: `${progress.jouyou.percent}%` }}
            />
          </div>
        </div>

        {/* JIS第1水準 */}
        {!compact && (
          <div className="flex items-center gap-1 hidden lg:flex border-l border-emerald-200 dark:border-emerald-800/80 pl-1.5">
            <span className="text-[10px] text-stone-500 dark:text-emerald-400/70 font-mono">JIS1</span>
            <span className="font-mono tabular-nums font-bold text-teal-700 dark:text-teal-300 text-[11px]">
              {progress.jis1.percent}%
            </span>
            <div className="w-9 sm:w-11 h-1.5 rounded-xs bg-stone-200 dark:bg-stone-800 overflow-hidden">
              <div
                className="h-full bg-teal-500 rounded-xs transition-[width] duration-300"
                style={{ width: `${progress.jis1.percent}%` }}
              />
            </div>
          </div>
        )}
      </div>

      <ChevronRight className="w-3 h-3 text-stone-400 dark:text-emerald-500" />
    </button>
  );
};

export const ProgressSummaryPill = React.memo(
  ProgressSummaryPillBase,
  (prev, next) =>
    prev.project?.glyphs === next.project?.glyphs &&
    prev.project?.ivsVariants === next.project?.ivsVariants &&
    prev.theme === next.theme &&
    prev.compact === next.compact &&
    prev.onOpenDashboard === next.onOpenDashboard
);
