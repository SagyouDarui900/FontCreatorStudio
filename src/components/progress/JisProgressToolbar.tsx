import React from 'react';
import {
  CheckCircle2,
  CircleDashed,
  ArrowRight,
  Search,
  Hash,
  Copy,
  AlertTriangle,
} from 'lucide-react';
import type { calculateJisProgress, JisStandardId } from '../../data/jisKanjiSets';
import type { ThemeClasses } from '../../utils/theme';

type StandardTab = JisStandardId;
type StatusFilter = 'all' | 'missing' | 'completed' | 'needsReview';
type SortOrder = 'standard' | 'kuten' | 'unicode';

interface JisProgressToolbarProps {
  themeClasses: ThemeClasses;
  progress: ReturnType<typeof calculateJisProgress>;
  activeTab: StandardTab;
  onSelectTab: (tab: StandardTab) => void;
  statusFilter: StatusFilter;
  onSelectStatusFilter: (status: StatusFilter) => void;
  tabStatusCounts: {
    total: number;
    missing: number;
    completed: number;
    needsReview: number;
  };
  sortOrder: SortOrder;
  onSelectSortOrder: (order: SortOrder) => void;
  searchQuery: string;
  onChangeSearchQuery: (query: string) => void;
  onCopyMissingChars: () => void;
  onJumpToFirstMissing: () => void;
}

export const JisProgressToolbar: React.FC<JisProgressToolbarProps> = ({
  themeClasses,
  progress,
  activeTab,
  onSelectTab,
  statusFilter,
  onSelectStatusFilter,
  tabStatusCounts,
  sortOrder,
  onSelectSortOrder,
  searchQuery,
  onChangeSearchQuery,
  onCopyMissingChars,
  onJumpToFirstMissing,
}) => {
  return (
    <>
      {/* Metric Cards Top Section */}
      <div
        className={`p-2 sm:px-4 sm:py-2 border-b grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5 sm:gap-2 shrink-0 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
      >
        {[
          {
            id: 'jouyou' as StandardTab,
            shortLabel: '常用漢字',
            fullLabel: '常用漢字 (2,136字)',
            item: progress.jouyou,
            activeBorder: themeClasses.accentBorder,
            textColor: 'fcs-status-success-text',
            barColor: 'fcs-status-success-bg',
          },
          {
            id: 'jinmeiyo' as StandardTab,
            shortLabel: '人名用',
            fullLabel: '人名用漢字 (864字)',
            item: progress.jinmeiyo,
            activeBorder: 'border-indigo-500',
            textColor: 'text-indigo-600 dark:text-indigo-400',
            barColor: 'bg-indigo-500',
          },
          {
            id: 'jis1' as StandardTab,
            shortLabel: 'JIS第1',
            fullLabel: 'JIS第1水準 (2,965字)',
            item: progress.jis1,
            activeBorder: 'border-teal-500',
            textColor: 'text-teal-600 dark:text-teal-400',
            barColor: 'bg-teal-500',
          },
          {
            id: 'jis2' as StandardTab,
            shortLabel: 'JIS第2',
            fullLabel: 'JIS第2水準 (3,390字)',
            item: progress.jis2,
            activeBorder: 'border-cyan-500',
            textColor: 'text-cyan-600 dark:text-cyan-400',
            barColor: 'bg-cyan-500',
          },
          {
            id: 'jis3' as StandardTab,
            shortLabel: 'JIS第3',
            fullLabel: 'JIS第3水準 (1,259字)',
            item: progress.jis3,
            activeBorder: 'border-sky-500',
            textColor: 'text-sky-600 dark:text-sky-400',
            barColor: 'bg-sky-500',
          },
          {
            id: 'jis4' as StandardTab,
            shortLabel: 'JIS第4',
            fullLabel: 'JIS第4水準 (2,436字)',
            item: progress.jis4,
            activeBorder: 'border-amber-500',
            textColor: 'text-amber-600 dark:text-amber-400',
            barColor: 'bg-amber-500',
          },
        ].map((card) => {
          const isActive = activeTab === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => onSelectTab(card.id)}
              className={`p-2 sm:px-3 sm:py-2 rounded-xl border text-left transition-colors cursor-pointer relative overflow-hidden ${
                isActive
                  ? `${themeClasses.cardBg} border-2 ${card.activeBorder}`
                  : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
              }`}
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <span className={`text-[11px] sm:text-xs font-bold truncate ${themeClasses.textPrimary}`}>
                  <span className="sm:hidden">{card.shortLabel}</span>
                  <span className="hidden sm:inline">{card.fullLabel}</span>
                </span>
                <span className={`font-mono tabular-nums font-bold text-xs sm:text-sm shrink-0 ${card.textColor}`}>
                  {card.item.percent}%
                </span>
              </div>
              <div className="w-full h-1.5 rounded-sm bg-black/10 dark:bg-white/10 overflow-hidden sm:mb-1">
                <div
                  className={`h-full ${card.barColor} rounded-sm`}
                  style={{ width: `${card.item.percent}%` }}
                />
              </div>
              <div className={`hidden sm:flex items-center justify-between text-[11px] tabular-nums ${themeClasses.textMuted}`}>
                <span>完了: <strong className={themeClasses.textPrimary}>{card.item.completed}</strong> 字</span>
                <span>未作: {card.item.missingChars.length} 字</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Filter and Action Bar */}
      <div
        className={`px-3 sm:px-4 py-1.5 sm:py-2 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
      >
        {/* Status filter tabs */}
        <div className="flex items-center gap-1 overflow-x-auto max-w-full no-scrollbar whitespace-nowrap">
          <button
            type="button"
            onClick={() => onSelectStatusFilter('all')}
            className={`shrink-0 whitespace-nowrap px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              statusFilter === 'all'
                ? themeClasses.accentBtn
                : `${themeClasses.textMuted} hover:bg-black/5 dark:hover:bg-white/10`
            }`}
          >
            全文字 ({tabStatusCounts.total})
          </button>
          <button
            type="button"
            onClick={() => onSelectStatusFilter('missing')}
            className={`shrink-0 whitespace-nowrap px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 ${
              statusFilter === 'missing'
                ? 'bg-rose-500 text-white'
                : 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
            }`}
          >
            <CircleDashed className="w-3.5 h-3.5 shrink-0" />
            未作成のみ ({tabStatusCounts.missing})
          </button>
          <button
            type="button"
            onClick={() => onSelectStatusFilter('completed')}
            className={`shrink-0 whitespace-nowrap px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 ${
              statusFilter === 'completed'
                ? themeClasses.accentBtn
                : 'text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            完成済み ({tabStatusCounts.completed})
          </button>
          <button
            type="button"
            onClick={() => onSelectStatusFilter('needsReview')}
            className={`shrink-0 whitespace-nowrap px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 ${
              statusFilter === 'needsReview'
                ? 'bg-amber-600 text-white'
                : 'text-amber-600 dark:text-amber-400 hover:bg-amber-500/10'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            要確認 ({tabStatusCounts.needsReview})
          </button>
        </div>

        {/* Sort Order, Quick Jump & Search Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Sort Mode Selector */}
          <div className={`flex items-center rounded-lg border p-0.5 text-[11px] ${themeClasses.cardBg} ${themeClasses.border}`}>
            <span className={`px-1.5 flex items-center gap-0.5 font-bold ${themeClasses.textMuted}`}>
              <Hash className="w-3 h-3" />
              <span className="hidden sm:inline">並び順:</span>
            </span>
            {[
              { id: 'standard', label: '標準' },
              { id: 'kuten', label: 'JIS区点' },
              { id: 'unicode', label: 'Unicode' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSelectSortOrder(opt.id as SortOrder)}
                className={`px-2 py-0.5 rounded-md font-bold transition-colors cursor-pointer ${
                  sortOrder === opt.id
                    ? themeClasses.accentBtn
                    : `${themeClasses.textMuted} hover:bg-black/5 dark:hover:bg-white/10`
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onCopyMissingChars}
            className={`px-2.5 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
            title="現在の規格タブで未作成の文字一覧をクリップボードへコピー"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>未作成コピー</span>
          </button>

          <button
            onClick={onJumpToFirstMissing}
            className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer ${themeClasses.accentBtn}`}
            title="未作成の先頭文字をエディタで開いて制作を開始"
          >
            <span>次の未作成文字へジャンプ</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>

          {/* Search */}
          <div className="relative">
            <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${themeClasses.textMuted}`} />
            <input
              type="text"
              placeholder="文字・区点・U+..."
              value={searchQuery}
              onChange={(e) => onChangeSearchQuery(e.target.value)}
              className={`w-32 sm:w-40 border rounded-lg pl-7 pr-2 py-1 text-xs focus:outline-hidden ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
            />
          </div>
        </div>
      </div>
    </>
  );
};
