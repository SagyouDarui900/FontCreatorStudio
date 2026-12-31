import React from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Copy,
  Layers,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { FontProject } from '../../types';
import { DiagnosticItem, DiagnosticScope, ProjectDiagnosticsReport } from '../../utils/projectDiagnostics';
import { DIAGNOSTIC_SCOPE_OPTIONS, DiagnosticFilter } from './diagnosticsTypesAndHelpers';

export interface DiagnosticsOverviewSectionProps {
  project: FontProject;
  isLight: boolean;
  diagReport: ProjectDiagnosticsReport | null;
  diagScope: DiagnosticScope;
  setDiagScope: (scope: DiagnosticScope) => void;
  diagFilter: DiagnosticFilter;
  setDiagFilter: (filter: DiagnosticFilter) => void;
  diagCategoryFilter: string;
  setDiagCategoryFilter: (cat: string) => void;
  isDiagScanning: boolean;
  filteredItems: DiagnosticItem[];
  showCategoryProgress: boolean;
  setShowCategoryProgress: React.Dispatch<React.SetStateAction<boolean>>;
  onRescan: (scope?: DiagnosticScope, targetProject?: FontProject) => void;
  onCopyUnfinished: () => void;
  onBatchAddFilteredEmpty: () => void;
}

export const DiagnosticsOverviewSection: React.FC<DiagnosticsOverviewSectionProps> = ({
  project,
  isLight,
  diagReport,
  diagScope,
  setDiagScope,
  diagFilter,
  setDiagFilter,
  diagCategoryFilter,
  setDiagCategoryFilter,
  isDiagScanning,
  filteredItems,
  showCategoryProgress,
  setShowCategoryProgress,
  onRescan,
  onCopyUnfinished,
  onBatchAddFilteredEmpty,
}) => (
  <>
    {/* Top Scope & Global Actions Bar */}
    <div
      className={`px-3 sm:px-5 py-2.5 sm:py-3 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
        isLight ? 'bg-amber-50/50 border-stone-200' : 'bg-[var(--fcs-surface)]/60 border-[var(--fcs-border)]'
      }`}
    >
      {/* Scope Selector */}
      <div className="flex items-center space-x-2 min-w-0">
        <div className="text-xs font-bold text-stone-600 dark:text-stone-300 flex items-center space-x-1.5 shrink-0">
          <Layers className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
          <span>スコープ:</span>
        </div>
        <div className="relative flex-1 min-w-0">
          <div className="flex items-center space-x-1 overflow-x-auto no-scrollbar py-0.5 max-w-full">
            {DIAGNOSTIC_SCOPE_OPTIONS.map((sc) => (
              <button
                key={sc.id}
                onClick={() => {
                  setDiagScope(sc.id);
                  onRescan(sc.id);
                }}
                className={`px-2 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors border shrink-0 ${
                  diagScope === sc.id
                    ? isLight
                      ? 'bg-amber-600 text-white border-amber-700'
                      : 'bg-amber-500 text-stone-950 border-amber-400 font-bold'
                    : isLight
                    ? 'bg-white text-stone-600 border-stone-200 hover:bg-stone-100'
                    : 'bg-[var(--fcs-surface)] text-stone-300 border-[var(--fcs-border)] hover:bg-[var(--fcs-surface-hover)]'
                }`}
              >
                {sc.label}
              </button>
            ))}
          </div>
          <div
            className={`pointer-events-none absolute inset-y-0 right-0 w-10 bg-linear-to-l to-transparent sm:hidden ${
              isLight ? 'from-amber-50' : 'from-[#1a2016]'
            }`}
          />
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-1.5 sm:space-x-2">
        <button
          onClick={onCopyUnfinished}
          className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg border text-xs font-semibold flex items-center space-x-1 transition-colors ${
            isLight
              ? 'bg-white border-stone-200 text-stone-700 hover:bg-stone-100'
              : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-emerald-200 hover:bg-[var(--fcs-surface-hover)]'
          }`}
          title="未完成および著しく低い複雑度の文字リストをクリップボードにコピー"
        >
          <Copy className="w-3.5 h-3.5 text-stone-500" />
          <span>リストコピー</span>
        </button>

        {/* Batch Add Empty Glyphs if there are unregistered characters in scope */}
        {filteredItems.some((it) => it.status === 'empty' && !it.isRegisteredInProject) && (
          <button
            onClick={onBatchAddFilteredEmpty}
            className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg border text-xs font-bold flex items-center space-x-1 transition-colors ${
              isLight
                ? 'bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700'
                : 'bg-emerald-500 text-stone-950 border-emerald-400 hover:bg-emerald-400'
            }`}
            title="現在リストに表示されている未登録文字を一括でプロジェクトに空グリフとして追加"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>未登録一括追加</span>
          </button>
        )}

        <button
          onClick={() => onRescan()}
          disabled={isDiagScanning}
          className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg border text-xs font-semibold flex items-center space-x-1 transition-colors ${
            isLight
              ? 'bg-white border-stone-200 text-stone-700 hover:bg-stone-100'
              : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-emerald-200 hover:bg-[var(--fcs-surface-hover)]'
          }`}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isDiagScanning ? 'opacity-60' : ''}`} />
          <span>{isDiagScanning ? '診断中...' : '再診断'}</span>
        </button>
        {Object.keys(project.ivsVariants || {}).length > 0 && (
          <span
            className={`px-2 py-1 rounded-md border text-[11px] font-mono font-semibold ${
              isLight
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-amber-950/50 text-amber-300 border-amber-800'
            }`}
            title="プロジェクトに登録済みのIVS異体字（品質検査タブで形状検証・一括修正可能）"
          >
            IVS {Object.keys(project.ivsVariants || {}).length}件
          </span>
        )}
      </div>
    </div>

    {/* 4 Overview Statistics Cards */}
    {diagReport && (
      <div
        className={`grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-3 p-3 sm:p-4 border-b shrink-0 ${
          isLight ? 'bg-stone-50/70 border-stone-200' : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)]'
        }`}
      >
        {/* Card 1: Overall Completion Rate */}
        <button
          onClick={() => setDiagFilter('all')}
          className={`p-2.5 sm:p-3 rounded-xl border text-left transition-colors ${
            diagFilter === 'all'
              ? isLight
                ? 'bg-white border-emerald-500 ring-1 ring-emerald-500/20'
                : 'bg-[var(--fcs-surface-card)] border-emerald-500 ring-1 ring-emerald-500/30'
              : isLight
              ? 'bg-white/80 border-stone-200 hover:border-stone-300'
              : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] hover:border-stone-700'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400 font-medium">
            <span>総合完成度</span>
            <span className="font-bold text-emerald-600 dark:text-emerald-400">
              {diagReport.overallCompletionRate}%
            </span>
          </div>
          <div className="flex items-baseline space-x-1.5 mt-1">
            <span className="text-xl font-black text-stone-900 dark:text-white">
              {diagReport.completedCount}
            </span>
            <span className="text-xs text-stone-400 font-mono">/ {diagReport.totalTargetChars} 字完成</span>
          </div>
          <div className="w-full h-1.5 bg-stone-200 dark:bg-stone-700 rounded-sm overflow-hidden mt-2">
            <div
              className="h-full bg-emerald-500 transition-[width] duration-300"
              style={{ width: `${diagReport.overallCompletionRate}%` }}
            />
          </div>
        </button>

        {/* Card 2: Empty Glyphs */}
        <button
          onClick={() => setDiagFilter('empty')}
          className={`p-3 rounded-xl border text-left transition-colors ${
            diagFilter === 'empty'
              ? isLight
                ? 'bg-white border-rose-500 ring-1 ring-rose-500/20'
                : 'bg-[var(--fcs-surface-card)] border-rose-500 ring-1 ring-rose-500/30'
              : isLight
              ? 'bg-white/80 border-stone-200 hover:border-stone-300'
              : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] hover:border-stone-700'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] text-rose-600 dark:text-rose-400 font-semibold">
            <span className="flex items-center space-x-1">
              <AlertCircle className="w-3 h-3" />
              <span>未作成・空グリフ</span>
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 font-bold font-mono">
              未着手
            </span>
          </div>
          <div className="flex items-baseline space-x-1.5 mt-1">
            <span className="text-xl font-black text-rose-600 dark:text-rose-400">
              {diagReport.emptyCount}
            </span>
            <span className="text-xs text-stone-400 font-mono">文字</span>
          </div>
          <p className="text-[10px] text-stone-500 dark:text-stone-400 mt-1 truncate">
            輪郭パスが 0 件の未着手文字
          </p>
        </button>

        {/* Card 3: Critically Low Complexity */}
        <button
          onClick={() => setDiagFilter('critically_low')}
          className={`p-3 rounded-xl border text-left transition-colors ${
            diagFilter === 'critically_low'
              ? isLight
                ? 'bg-white border-amber-500 ring-1 ring-amber-500/20'
                : 'bg-[var(--fcs-surface-card)] border-amber-500 ring-1 ring-amber-500/30'
              : isLight
              ? 'bg-white/80 border-stone-200 hover:border-stone-300'
              : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] hover:border-stone-700'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] text-amber-600 dark:text-amber-400 font-semibold">
            <span className="flex items-center space-x-1">
              <AlertTriangle className="w-3 h-3" />
              <span>著しく低い字形複雑度</span>
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300 font-bold font-mono">
              仮置き疑い
            </span>
          </div>
          <div className="flex items-baseline space-x-1.5 mt-1">
            <span className="text-xl font-black text-amber-600 dark:text-amber-400">
              {diagReport.criticallyLowComplexityCount}
            </span>
            <span className="text-xs text-stone-400 font-mono">文字</span>
          </div>
          <p className="text-[10px] text-stone-500 dark:text-stone-400 mt-1 truncate">
            画数に対してノード数や輪郭が極少
          </p>
        </button>

        {/* Card 4: Draft / In-Progress */}
        <button
          onClick={() => setDiagFilter('draft')}
          className={`p-3 rounded-xl border text-left transition-colors ${
            diagFilter === 'draft'
              ? isLight
                ? 'bg-white border-orange-500 ring-1 ring-orange-500/20'
                : 'bg-[var(--fcs-surface-card)] border-orange-500 ring-1 ring-orange-500/30'
              : isLight
              ? 'bg-white/80 border-stone-200 hover:border-stone-300'
              : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] hover:border-stone-700'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] text-orange-600 dark:text-orange-400 font-semibold">
            <span className="flex items-center space-x-1">
              <Activity className="w-3 h-3" />
              <span>作業中・描きかけ</span>
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-orange-100 dark:bg-orange-950/80 text-orange-700 dark:text-orange-300 font-bold font-mono">
              未閉合など
            </span>
          </div>
          <div className="flex items-baseline space-x-1.5 mt-1">
            <span className="text-xl font-black text-orange-600 dark:text-orange-400">
              {diagReport.draftCount}
            </span>
            <span className="text-xs text-stone-400 font-mono">文字</span>
          </div>
          <p className="text-[10px] text-stone-500 dark:text-stone-400 mt-1 truncate">
            パス未閉合や極少ノードの作業中文字
          </p>
        </button>
      </div>
    )}

    {/* Category Progress Bars (Expandable) */}
    {diagReport && diagReport.categoryStats.length > 0 && (
      <div
        className={`border-b px-3.5 sm:px-5 py-2 sm:py-2.5 transition-colors shrink-0 ${
          isLight ? 'bg-stone-100/50 border-stone-200' : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)]'
        }`}
      >
        <div className="flex items-center justify-between">
          <button
            onClick={() => setShowCategoryProgress((prev) => !prev)}
            className="flex items-center space-x-1.5 text-xs font-bold text-stone-600 dark:text-stone-300 hover:text-stone-900"
          >
            <BarChart3 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>文字種別・進捗状況 ({diagReport.categoryStats.length} カテゴリ)</span>
            {showCategoryProgress ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          {diagCategoryFilter !== 'all' && (
            <button
              onClick={() => setDiagCategoryFilter('all')}
              className="text-[11px] font-semibold text-emerald-600 hover:underline"
            >
              すべてのカテゴリを表示
            </button>
          )}
        </div>

        {showCategoryProgress && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 mt-2.5">
            {diagReport.categoryStats.map((cat) => (
              <button
                key={cat.id}
                onClick={() =>
                  setDiagCategoryFilter(
                    diagCategoryFilter === cat.id ? 'all' : cat.id
                  )
                }
                className={`p-2 rounded-lg border text-left transition-colors text-xs ${
                  diagCategoryFilter === cat.id
                    ? isLight
                      ? 'bg-white border-amber-500 ring-1 ring-amber-500/30'
                      : 'bg-[var(--fcs-surface-card)] border-amber-400 ring-1 ring-amber-400/30'
                    : isLight
                    ? 'bg-white border-stone-200 hover:bg-stone-50'
                    : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] hover:bg-[var(--fcs-surface-hover)]'
                }`}
              >
                <div className="flex items-center justify-between font-bold text-[11px] truncate">
                  <span className="truncate">{cat.name}</span>
                  <span
                    className={`font-mono text-[10px] ${
                      cat.completionRate === 100
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : cat.completionRate >= 70
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {cat.completionRate}%
                  </span>
                </div>
                <div className="text-[10px] text-stone-500 dark:text-stone-400 mt-0.5 font-mono">
                  {cat.completedChars} / {cat.totalChars} 字
                </div>
                <div className="w-full h-1 bg-stone-200 dark:bg-stone-700 rounded-sm overflow-hidden mt-1.5">
                  <div
                    className={`h-full ${
                      cat.completionRate === 100
                        ? 'bg-emerald-500'
                        : cat.completionRate >= 70
                        ? 'bg-amber-500'
                        : 'bg-rose-500'
                    }`}
                    style={{ width: `${cat.completionRate}%` }}
                  />
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    )}
  </>
);
