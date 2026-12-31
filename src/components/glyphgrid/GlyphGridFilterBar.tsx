import React from 'react';
import {
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  CircleDashed,
  Wand2,
  ArrowLeftRight,
  ShieldCheck,
  BarChart3,
} from 'lucide-react';
import { GlyphColorLabel, GlyphStatus } from '../../types';
import { GLYPH_COLOR_LABEL_OPTIONS, GLYPH_STATUS_OPTIONS } from '../../utils/glyphStatus';
import { ThemeClasses } from '../../utils/theme';

export interface GlyphGridFilterBarProps {
  themeClasses: ThemeClasses;
  isLight: boolean;
  validPage: number;
  totalPages: number;
  sidebarWidth: number;
  activeCategoryName: string;
  categoryStats: { completed: number; total: number; percent: number };
  isFilterExpanded: boolean;
  setIsFilterExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  statusFilter: 'all' | 'completed' | 'pending';
  setStatusFilter: (f: 'all' | 'completed' | 'pending') => void;
  setCurrentPage: React.Dispatch<React.SetStateAction<number>>;
  workflowStatusFilter: 'all' | GlyphStatus;
  setWorkflowStatusFilter?: (f: 'all' | GlyphStatus) => void;
  colorLabelFilter: 'all' | GlyphColorLabel;
  setColorLabelFilter?: (f: 'all' | GlyphColorLabel) => void;
  tagFilter: string;
  setTagFilter?: (tag: string) => void;
  availableTags?: Array<{ tag: string; count: number }>;
  workflowStatusCounts?: Record<GlyphStatus, number>;
  rawCategoryListLength: number;
  onOpenJisProgressModal: () => void;
  onOpenGlyphSynthesisModal?: () => void;
  onOpenKerningModal?: () => void;
  onOpenQualityModal?: () => void;
}

export const GlyphGridFilterBar: React.FC<GlyphGridFilterBarProps> = ({
  themeClasses,
  isLight,
  validPage,
  totalPages,
  sidebarWidth,
  activeCategoryName,
  categoryStats,
  isFilterExpanded,
  setIsFilterExpanded,
  statusFilter,
  setStatusFilter,
  setCurrentPage,
  workflowStatusFilter,
  setWorkflowStatusFilter,
  colorLabelFilter,
  setColorLabelFilter,
  tagFilter,
  setTagFilter,
  availableTags,
  workflowStatusCounts,
  rawCategoryListLength,
  onOpenJisProgressModal,
  onOpenGlyphSynthesisModal,
  onOpenKerningModal,
  onOpenQualityModal,
}) => {
  return (
    <div
      className={`px-2 py-1 border-b flex flex-col gap-1 shrink-0 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
    >
      {/* Progress header + JIS/Tools buttons */}
      <div className="flex items-center justify-between text-[11px] gap-1 min-w-0">
        <span className="font-bold flex items-center gap-1 min-w-0 truncate">
          <span className={`truncate ${themeClasses.textPrimary}`}>
            {activeCategoryName}:
          </span>
          <span className={`font-mono font-bold tabular-nums shrink-0 ${themeClasses.accentText}`}>
            {categoryStats.completed} / {categoryStats.total} 字
          </span>
          <span className={`font-mono tabular-nums text-[10px] shrink-0 ${themeClasses.textMuted}`}>
            ({categoryStats.percent}%)
          </span>
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {totalPages > 1 && (
            <span
              className={`text-[9.5px] px-1 py-0.5 rounded font-mono font-bold border tabular-nums ${themeClasses.accentBadge}`}
            >
              {validPage}/{totalPages}
            </span>
          )}
          <button
            type="button"
            onClick={onOpenJisProgressModal}
            className={`px-1.5 py-0.5 rounded text-[10px] font-bold border transition-colors flex items-center gap-0.5 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
            title="常用漢字・JIS第1・第2水準の進捗ダッシュボードを開く"
          >
            <BarChart3 className="w-3 h-3 fcs-status-success-text shrink-0" />
            <span className="sm:hidden">進捗</span>
            <span className="hidden sm:inline">JIS進捗</span>
          </button>
          {(onOpenGlyphSynthesisModal || onOpenKerningModal || onOpenQualityModal) && (
            <button
              type="button"
              onClick={() => setIsFilterExpanded((prev) => !prev)}
              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border flex items-center gap-0.5 transition-colors cursor-pointer ${
                isFilterExpanded
                  ? themeClasses.activeTool
                  : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
              }`}
              title={isFilterExpanded ? '補助ツールショートカットを隠す' : '一括生成・カーニング・品質チェックを表示'}
            >
              <span>ツール</span>
              {isFilterExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          )}
        </div>
      </div>

      {/* Thin progress track */}
      <div className={`w-full h-[3px] rounded-xs overflow-hidden ${themeClasses.toolbarBg}`}>
        <div
          className="h-full fcs-status-success-bg rounded-xs transition-[width] duration-300"
          style={{ width: `${categoryStats.percent}%` }}
        />
      </div>

      {/* Compact Status Filter Segmented Control */}
      <div
        className={`grid grid-cols-3 gap-0.5 p-0.5 rounded-md text-[10.5px] font-bold border ${themeClasses.toolbarBg} ${themeClasses.border}`}
      >
        <button
          type="button"
          onClick={() => {
            setStatusFilter('all');
            setCurrentPage(1);
          }}
          className={`py-0.5 px-1 rounded text-center truncate whitespace-nowrap tabular-nums transition-colors cursor-pointer ${
            statusFilter === 'all'
              ? `${themeClasses.activeTool} shadow-xs border`
              : `${themeClasses.textMuted} hover:bg-black/5 dark:hover:bg-white/10`
          }`}
          title="すべて表示"
        >
          すべて ({rawCategoryListLength})
        </button>
        <button
          type="button"
          onClick={() => {
            setStatusFilter('completed');
            setCurrentPage(1);
          }}
          className={`py-0.5 px-1 rounded text-center flex items-center justify-center gap-1 truncate whitespace-nowrap tabular-nums transition-colors cursor-pointer ${
            statusFilter === 'completed'
              ? `${themeClasses.activeTool} shadow-xs border`
              : `${themeClasses.textMuted} hover:bg-black/5 dark:hover:bg-white/10`
          }`}
          title="作成済みのみ表示"
        >
          <CheckCircle2 className={`w-3 h-3 shrink-0 ${statusFilter === 'completed' ? 'text-current' : themeClasses.accentText}`} />
          <span className="truncate">済 ({categoryStats.completed})</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setStatusFilter('pending');
            setCurrentPage(1);
          }}
          className={`py-0.5 px-1 rounded text-center flex items-center justify-center gap-1 truncate whitespace-nowrap tabular-nums transition-colors cursor-pointer ${
            statusFilter === 'pending'
              ? `${themeClasses.activeTool} shadow-xs border`
              : `${themeClasses.textMuted} hover:bg-black/5 dark:hover:bg-white/10`
          }`}
          title="未作成のみ表示"
        >
          <CircleDashed className={`w-3 h-3 shrink-0 ${statusFilter === 'pending' ? 'text-current' : themeClasses.textMuted}`} />
          <span className="truncate">未 ({categoryStats.total - categoryStats.completed})</span>
        </button>
      </div>

      {/* Compact Workflow Status & Color Label Filter Row */}
      {(setWorkflowStatusFilter || setColorLabelFilter) && (
        <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
          {setWorkflowStatusFilter && (
            <div className="flex items-center gap-0.5 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setWorkflowStatusFilter('all');
                  setCurrentPage(1);
                }}
                className={`px-1.5 py-0.5 rounded border font-semibold cursor-pointer ${
                  workflowStatusFilter === 'all'
                    ? themeClasses.activeTool
                    : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted}`
                }`}
                title="全ステータスを表示"
              >
                全
              </button>
              {GLYPH_STATUS_OPTIONS.map((st) => {
                const active = workflowStatusFilter === st.id;
                const count = workflowStatusCounts?.[st.id] ?? 0;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setWorkflowStatusFilter(active ? 'all' : st.id);
                      setCurrentPage(1);
                    }}
                    className={`px-1.5 py-0.5 rounded border font-semibold cursor-pointer tabular-nums ${
                      active
                        ? isLight ? st.lightBadgeClass : st.darkBadgeClass
                        : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
                    }`}
                    title={`進捗「${st.label}」で絞り込み (${count}字)`}
                  >
                    {st.shortLabel} {count}
                  </button>
                );
              })}
            </div>
          )}
          {setColorLabelFilter && (
            <div className="flex items-center gap-1" role="group" aria-label="カラーラベル絞り込み">
              {GLYPH_COLOR_LABEL_OPTIONS.map((cl) => {
                const active = colorLabelFilter === cl.id;
                return (
                  <button
                    key={cl.id}
                    type="button"
                    onClick={() => {
                      setColorLabelFilter(active ? 'all' : cl.id);
                      setCurrentPage(1);
                    }}
                    aria-label={`ラベル「${cl.label}」で絞り込み`}
                    aria-pressed={active}
                    title={`ラベル「${cl.label}」${active ? '（解除）' : 'で絞り込み'}`}
                    className={`w-3.5 h-3.5 rounded-full border cursor-pointer transition-transform ${cl.swatchClass} ${
                      active ? 'ring-2 ring-offset-1 ring-current scale-110 border-white' : 'border-black/20 opacity-75 hover:opacity-100'
                    }`}
                  />
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tag Filter Chips (shown only when project has tags) */}
      {setTagFilter && availableTags && availableTags.length > 0 && (
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 text-[10px]">
          <button
            type="button"
            onClick={() => {
              setTagFilter('all');
              setCurrentPage(1);
            }}
            className={`px-1.5 py-0.5 rounded border font-semibold shrink-0 cursor-pointer ${
              tagFilter === 'all'
                ? themeClasses.activeTool
                : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted}`
            }`}
          >
            全タグ
          </button>
          {availableTags.slice(0, 12).map(({ tag, count }) => {
            const active = tagFilter === tag;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => {
                  setTagFilter(active ? 'all' : tag);
                  setCurrentPage(1);
                }}
                className={`px-1.5 py-0.5 rounded border font-semibold shrink-0 cursor-pointer tabular-nums ${
                  active
                    ? themeClasses.accentBadge
                    : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
                }`}
              >
                #{tag} ({count})
              </button>
            );
          })}
        </div>
      )}

      {/* Collapsible Quick Batch Studios Action Buttons */}
      {isFilterExpanded && (onOpenGlyphSynthesisModal || onOpenKerningModal || onOpenQualityModal) && (
        <div
          className={`grid gap-1 pt-1 border-t ${themeClasses.border} ${
            sidebarWidth >= 290 ? 'grid-cols-3' : 'grid-cols-2'
          }`}
        >
          {onOpenGlyphSynthesisModal && (
            <button
              type="button"
              onClick={onOpenGlyphSynthesisModal}
              className={`py-1 px-1 rounded text-[10px] font-bold flex items-center justify-center gap-0.5 transition-colors truncate border cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
              title="濁点・半濁点・小書き文字を一括自動生成"
            >
              <Wand2 className="w-3 h-3 text-amber-500 shrink-0" />
              <span className="truncate">濁点・小文字</span>
            </button>
          )}
          {onOpenKerningModal && (
            <button
              type="button"
              onClick={onOpenKerningModal}
              className={`py-1 px-1 rounded text-[10px] font-bold flex items-center justify-center gap-0.5 transition-colors truncate border cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
              title="ペアごとの字間・サイドベアリング一括設定"
            >
              <ArrowLeftRight className={`w-3 h-3 shrink-0 ${themeClasses.accentText}`} />
              <span className="truncate">カーニング</span>
            </button>
          )}
          {onOpenQualityModal && (
            <button
              type="button"
              onClick={onOpenQualityModal}
              className={`${
                sidebarWidth >= 290 ? '' : 'col-span-2'
              } py-1 px-1 rounded text-[10px] font-bold flex items-center justify-center gap-0.5 transition-colors truncate border cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
              title="字形重複・パス交差・過剰ノード・ベースライン逸脱の品質検査"
            >
              <ShieldCheck className={`w-3 h-3 shrink-0 ${themeClasses.accentText}`} />
              <span className="truncate">品質検査</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
