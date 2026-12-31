import React, { useState, useMemo, useRef } from 'react';
import {
  Search,
  ListFilter,
} from 'lucide-react';
import { FontProject, GlyphData } from '../types';
import { copyTextToClipboard } from '../utils/clipboard';
import {
  ProjectDiagnosticsReport,
  DiagnosticItem,
  DiagnosticScope,
} from '../utils/projectDiagnostics';
import {
  DiagnosticFilter,
  DiagnosticSort,
  isDiagnosticFilter,
  isDiagnosticSort,
} from './diagnostics/diagnosticsTypesAndHelpers';
import { DiagnosticsOverviewSection } from './diagnostics/DiagnosticsOverviewSection';
import { DiagnosticsItemList } from './diagnostics/DiagnosticsItemList';

export interface ProjectDiagnosticsPanelProps {
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  isLight: boolean;
  diagReport: ProjectDiagnosticsReport | null;
  diagScope: DiagnosticScope;
  setDiagScope: (scope: DiagnosticScope) => void;
  diagFilter: DiagnosticFilter;
  setDiagFilter: (filter: DiagnosticFilter) => void;
  diagCategoryFilter: string;
  setDiagCategoryFilter: (cat: string) => void;
  diagSortBy: DiagnosticSort;
  setDiagSortBy: (sort: DiagnosticSort) => void;
  diagSearchQuery: string;
  setDiagSearchQuery: (query: string) => void;
  isDiagScanning: boolean;
  onRescan: (scope?: DiagnosticScope, targetProject?: FontProject) => void;
  onSelectGlyph?: (unicode: number) => void;
  onCloseModal: () => void;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  commitHistory?: (targetUnicode?: number) => void;
  commitBatchHistory?: (targetUnicodes: number[]) => void;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
}

export const ProjectDiagnosticsPanel: React.FC<ProjectDiagnosticsPanelProps> = ({
  project,
  setProject,
  isLight,
  diagReport,
  diagScope,
  setDiagScope,
  diagFilter,
  setDiagFilter,
  diagCategoryFilter,
  setDiagCategoryFilter,
  diagSortBy,
  setDiagSortBy,
  diagSearchQuery,
  setDiagSearchQuery,
  isDiagScanning,
  onRescan,
  onSelectGlyph,
  onCloseModal,
  onShowToast,
  commitHistory,
  commitBatchHistory,
  commitAtomicBatch,
}) => {
  const [showCategoryProgress, setShowCategoryProgress] = useState<boolean>(true);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const notify = (text: string, type: 'success' | 'info' | 'warning' | 'error' = 'info') => {
    if (onShowToast) {
      onShowToast(text, type);
    }
  };

  // Filter and sort items
  const filteredItems = useMemo(() => {
    if (!diagReport) return [];

    return diagReport.items
      .filter((item) => {
        // Status filter
        if (diagFilter === 'all_attention') {
          if (item.status === 'complete') return false;
        } else if (diagFilter === 'empty') {
          if (item.status !== 'empty') return false;
        } else if (diagFilter === 'critically_low') {
          if (item.status !== 'critically_low_complexity') return false;
        } else if (diagFilter === 'draft') {
          if (item.status !== 'draft') return false;
        } else if (diagFilter === 'complete') {
          if (item.status !== 'complete') return false;
        }

        // Category filter
        if (diagCategoryFilter !== 'all') {
          if (item.categoryType !== diagCategoryFilter && item.categoryId !== diagCategoryFilter) {
            return false;
          }
        }

        // Search query
        if (diagSearchQuery.trim()) {
          const q = diagSearchQuery.trim().toLowerCase();
          const charMatch = item.char.toLowerCase().includes(q);
          const nameMatch = item.glyphName.toLowerCase().includes(q);
          const hexMatch = item.unicode.toString(16).toLowerCase().includes(q);
          const reasonMatch = item.reason.toLowerCase().includes(q);
          const catMatch = item.categoryName.toLowerCase().includes(q);
          if (!charMatch && !nameMatch && !hexMatch && !reasonMatch && !catMatch) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        if (diagSortBy === 'complexity_asc') {
          return (
            a.metrics.complexityScore - b.metrics.complexityScore ||
            a.metrics.nodeCount - b.metrics.nodeCount ||
            a.unicode - b.unicode
          );
        }
        if (diagSortBy === 'complexity_desc') {
          return b.metrics.complexityScore - a.metrics.complexityScore || b.unicode - a.unicode;
        }
        if (diagSortBy === 'nodes_asc') {
          return a.metrics.nodeCount - b.metrics.nodeCount || a.unicode - b.unicode;
        }
        if (diagSortBy === 'unicode') {
          return a.unicode - b.unicode;
        }
        if (diagSortBy === 'severity') {
          const rank = { error: 0, warning: 1, info: 2, success: 3 };
          return rank[a.severity] - rank[b.severity] || a.unicode - b.unicode;
        }
        return 0;
      });
  }, [diagReport, diagFilter, diagCategoryFilter, diagSearchQuery, diagSortBy]);

  // Jump to glyph editor
  const handleOpenGlyph = (unicode: number) => {
    if (onSelectGlyph) {
      onSelectGlyph(unicode);
      onCloseModal();
    }
  };

  // Add empty glyph to project
  const handleAddGlyph = (item: DiagnosticItem) => {
    if (commitHistory) commitHistory(item.unicode);

    const newGlyph: GlyphData = {
      unicode: item.unicode,
      char: item.char,
      name: item.glyphName,
      advanceWidth: project.metadata.unitsPerEm || 1000,
      lsb: 50,
      contours: [],
      modified: true,
    };

    const nextProject: FontProject = {
      ...project,
      glyphs: {
        ...project.glyphs,
        [item.unicode]: newGlyph,
      },
      updatedAt: Date.now(),
    };
    setProject(nextProject);

    notify(`文字「${item.char}」(U+${item.unicode.toString(16).toUpperCase()}) を空グリフとして登録しました`, 'success');
    onRescan(diagScope, nextProject);
  };

  // Copy unfinished characters to clipboard
  const handleCopyUnfinished = () => {
    if (!diagReport) return;
    const attentionItems = diagReport.items.filter((it) => it.status !== 'complete');
    if (attentionItems.length === 0) {
      notify('未完成または要確認の文字はありません', 'info');
      return;
    }

    const charsText = attentionItems.map((it) => it.char).join('');
    const detailText = attentionItems
      .map(
        (it) =>
          `[${it.statusLabel}] ${it.char} (U+${it.unicode.toString(16).toUpperCase()}): ${it.reason}`
      )
      .join('\n');

    const fullExport = `【フォント制作診断 未完了・要確認文字リスト (${attentionItems.length}字)】\n対象スコープ: ${diagScope}\n要確認文字一覧:\n${charsText}\n\n詳細リスト:\n${detailText}`;

    copyTextToClipboard(fullExport)
      .then((ok) => {
        if (ok) {
          notify(`要確認文字 ${attentionItems.length} 字のリストをクリップボードにコピーしました`, 'success');
        } else {
          notify('クリップボードへのコピーに失敗しました', 'error');
        }
      })
      .catch(() => {
        notify('クリップボードへのコピーに失敗しました', 'error');
      });
  };

  // Batch register all filtered empty glyphs
  const handleBatchAddFilteredEmpty = () => {
    const unregEmptyItems = filteredItems.filter((it) => it.status === 'empty' && !it.isRegisteredInProject);
    if (unregEmptyItems.length === 0) {
      notify('追加可能な未登録文字はありません', 'info');
      return;
    }

    const addedUnicodes = unregEmptyItems.map((it) => it.unicode);
    if (commitAtomicBatch) {
      commitAtomicBatch(addedUnicodes, undefined, { label: 'diagnostics-batch-add' });
    } else if (commitBatchHistory) {
      commitBatchHistory(addedUnicodes);
    } else if (commitHistory) {
      addedUnicodes.forEach((unicode) => commitHistory(unicode));
    }

    const nextGlyphs = { ...project.glyphs };
    unregEmptyItems.forEach((it) => {
      nextGlyphs[it.unicode] = {
        unicode: it.unicode,
        char: it.char,
        name: it.glyphName,
        advanceWidth: project.metadata.unitsPerEm || 1000,
        lsb: 50,
        contours: [],
        modified: true,
      };
    });
    const nextProject: FontProject = {
      ...project,
      glyphs: nextGlyphs,
      updatedAt: Date.now(),
    };
    setProject(nextProject);

    notify(`未登録文字 ${unregEmptyItems.length} 字をプロジェクトに一括登録しました`, 'success');
    onRescan(diagScope, nextProject);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-y-auto overscroll-contain sm:overflow-hidden">
      <DiagnosticsOverviewSection
        project={project}
        isLight={isLight}
        diagReport={diagReport}
        diagScope={diagScope}
        setDiagScope={setDiagScope}
        diagFilter={diagFilter}
        setDiagFilter={setDiagFilter}
        diagCategoryFilter={diagCategoryFilter}
        setDiagCategoryFilter={setDiagCategoryFilter}
        isDiagScanning={isDiagScanning}
        filteredItems={filteredItems}
        showCategoryProgress={showCategoryProgress}
        setShowCategoryProgress={setShowCategoryProgress}
        onRescan={onRescan}
        onCopyUnfinished={handleCopyUnfinished}
        onBatchAddFilteredEmpty={handleBatchAddFilteredEmpty}
      />

      {/* Filter, Search & Sort Toolbar */}
      <div
        className={`px-5 max-sm:px-3 py-2.5 border-b flex flex-wrap items-center justify-between gap-2.5 text-xs ${
          isLight ? 'bg-white border-stone-200' : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)]'
        }`}
      >
        {/* Left: Search & Status Filters */}
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[280px] max-sm:min-w-0">
          <div className="relative min-w-[160px] max-w-xs flex-1">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400" />
            <input
              ref={searchInputRef}
              data-diag-search="true"
              type="text"
              value={diagSearchQuery}
              onChange={(e) => setDiagSearchQuery(e.target.value)}
              placeholder="文字、Unicode、理由で検索... (/)"
              className={`w-full pl-8 pr-3 py-1.5 rounded-lg border text-xs outline-hidden transition-colors ${
                isLight
                  ? 'bg-stone-50 border-stone-200 focus:border-amber-600 focus:bg-white text-stone-900'
                  : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)] focus:border-amber-500 text-emerald-100'
              }`}
            />
          </div>

          {/* Status Tabs */}
          <div className="flex items-center space-x-1 overflow-x-auto py-0.5">
            {[
              { id: 'all_attention', label: '要対応すべて', count: diagReport?.totalAttentionCount },
              { id: 'empty', label: '未作成のみ', count: diagReport?.emptyCount },
              { id: 'critically_low', label: '著しく低い複雑度', count: diagReport?.criticallyLowComplexityCount },
              { id: 'draft', label: '作業中のみ', count: diagReport?.draftCount },
              { id: 'all', label: '全文字 (完成含む)', count: diagReport?.totalTargetChars },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => {
                  if (isDiagnosticFilter(f.id)) {
                    setDiagFilter(f.id);
                  }
                }}
                className={`shrink-0 px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors flex items-center space-x-1 border ${
                  diagFilter === f.id
                    ? isLight
                      ? 'bg-amber-100 text-amber-950 border-amber-300 font-bold'
                      : 'bg-amber-950/80 text-amber-200 border-amber-700 font-bold'
                    : isLight
                    ? 'border-transparent text-stone-600 hover:bg-stone-100'
                    : 'border-transparent text-stone-400 hover:bg-[var(--fcs-surface-hover)]'
                }`}
              >
                <span>{f.label}</span>
                {f.count !== undefined && (
                  <span className="font-mono text-[10px] opacity-75">({f.count})</span>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Right: Sort By Dropdown */}
        <div className="flex items-center space-x-2">
          <div className="text-stone-500 dark:text-stone-400 text-[11px] font-medium flex items-center space-x-1">
            <ListFilter className="w-3.5 h-3.5" />
            <span>並び替え:</span>
          </div>
          <select
            value={diagSortBy}
            onChange={(e) => {
              if (isDiagnosticSort(e.target.value)) {
                setDiagSortBy(e.target.value);
              }
            }}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium outline-hidden transition-colors ${
              isLight
                ? 'bg-white border-stone-200 text-stone-800'
                : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-100'
            }`}
          >
            <option value="complexity_asc">字形複雑度が低い順（昇順）</option>
            <option value="complexity_desc">字形複雑度が高い順（降順）</option>
            <option value="nodes_asc">ノード数が少ない順</option>
            <option value="unicode">Unicode順（U+XXXX）</option>
            <option value="severity">深刻度順（未作成・警告優先）</option>
          </select>
        </div>
      </div>

      <DiagnosticsItemList
        project={project}
        isLight={isLight}
        diagFilter={diagFilter}
        filteredItems={filteredItems}
        onOpenGlyph={handleOpenGlyph}
        onAddGlyph={handleAddGlyph}
      />
    </div>
  );
};
