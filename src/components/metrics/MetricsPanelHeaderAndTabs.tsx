import React from 'react';
import { Sliders, X, Layers, Lock } from 'lucide-react';
import { PathContour, ThemeClasses } from '../../types';
import { PrecisionInspector } from '../precision/PrecisionInspector';

interface MetricsPanelHeaderAndTabsProps {
  activeTab: 'metrics' | 'precision';
  setActiveTab: (tab: 'metrics' | 'precision') => void;
  isAllExpanded: boolean;
  onToggleAll: () => void;
  onClose?: () => void;
  selectedContourCount: number;
  themeClasses: ThemeClasses;
}

export const MetricsPanelHeaderAndTabs: React.FC<MetricsPanelHeaderAndTabsProps> = ({
  activeTab,
  setActiveTab,
  isAllExpanded,
  onToggleAll,
  onClose,
  selectedContourCount,
  themeClasses,
}) => (
  <>
    {/* Panel Header */}
    <div
      className={`flex items-center justify-between gap-1.5 px-2.5 py-2 border-b shrink-0 z-10 min-w-0 ${themeClasses.headerBg} ${themeClasses.border}`}
    >
      <div className="flex items-center gap-1.5 min-w-0 flex-1">
        <div className="flex flex-col min-w-0">
          <span className={`text-xs font-bold truncate ${themeClasses.textPrimary}`}>
            メトリクス・文字ツール
          </span>
          <span className={`text-[10px] ${themeClasses.textMuted} truncate`}>
            送り幅・余白・変形・単純化
          </span>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {activeTab === 'metrics' && (
          <button
            onClick={onToggleAll}
            className={`px-1.5 py-1 rounded text-[10px] font-bold border transition-colors cursor-pointer whitespace-nowrap ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
            title={isAllExpanded ? 'すべての項目を折りたたむ' : 'すべての項目を展開'}
          >
            {isAllExpanded ? '全閉' : '全開'}
          </button>
        )}

        {onClose && (
          <button
            onClick={onClose}
            className={`h-6 px-1.5 rounded transition-colors flex items-center gap-0.5 text-[11px] font-bold active:scale-95 cursor-pointer border whitespace-nowrap ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
            title="パネルを閉じる (作図エリアへ戻る)"
          >
            <X className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xs:inline">閉じる</span>
          </button>
        )}
      </div>
    </div>

    {/* Panel Tabs: Metrics vs Precision Design */}
    <div className={`flex border-b px-2 py-1 gap-1 shrink-0 min-w-0 ${themeClasses.border} ${themeClasses.cardBg}`}>
      <button
        type="button"
        onClick={() => setActiveTab('metrics')}
        className={`flex-1 min-w-0 overflow-hidden flex items-center justify-center gap-1.5 py-1 px-2 max-sm:px-1 rounded text-xs max-sm:text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
          activeTab === 'metrics'
            ? `${themeClasses.activeTool} shadow-sm`
            : `${themeClasses.textMuted} hover:bg-black/5 dark:hover:bg-white/10`
        }`}
      >
        <Sliders className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">メトリクス</span>
      </button>
      <button
        type="button"
        onClick={() => setActiveTab('precision')}
        className={`flex-1 min-w-0 overflow-hidden flex items-center justify-center gap-1.5 py-1 px-2 max-sm:px-1 rounded text-xs max-sm:text-[11px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
          activeTab === 'precision'
            ? `${themeClasses.activeTool} shadow-sm`
            : `${themeClasses.textMuted} hover:bg-black/5 dark:hover:bg-white/10`
        }`}
      >
        <Layers className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">精密整列・数値</span>
        {selectedContourCount > 0 && (
          <span className="ml-0.5 px-1 py-0.5 text-[10px] font-mono tabular-nums font-bold rounded bg-[var(--fcs-selection-color)] text-white shrink-0">
            {selectedContourCount}
          </span>
        )}
      </button>
    </div>
  </>
);

interface MetricsPrecisionTabPaneProps {
  effectiveIsOverlay: boolean;
  contours: PathContour[];
  selectedContourIds: string[];
  selectedNodeId: string | null;
  selectedHandleType: 'node' | 'handleIn' | 'handleOut' | null;
  onChangeContours: (nextContours: PathContour[], options?: { skipHistory?: boolean }) => void;
  onCommitHistory: () => void;
  upm: number;
  advanceWidth: number;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  isLight: boolean;
  themeClasses: ThemeClasses;
  isGlyphLocked: boolean;
}

export const MetricsPrecisionTabPane: React.FC<MetricsPrecisionTabPaneProps> = ({
  effectiveIsOverlay,
  contours,
  selectedContourIds,
  selectedNodeId,
  selectedHandleType,
  onChangeContours,
  onCommitHistory,
  upm,
  advanceWidth,
  onShowToast,
  isLight,
  themeClasses,
  isGlyphLocked,
}) => (
  <div
    className={`flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y p-2 ${
      effectiveIsOverlay
        ? 'pb-5 sm:pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]'
        : 'pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]'
    }`}
  >
    <PrecisionInspector
      contours={contours}
      selectedContourIds={selectedContourIds || []}
      selectedNodeId={selectedNodeId || null}
      selectedHandleType={selectedHandleType || null}
      onChangeContours={onChangeContours}
      onCommitHistory={onCommitHistory}
      unitsPerEm={upm}
      advanceWidth={advanceWidth}
      showToast={(title, desc) => onShowToast?.(desc ? `${title}: ${desc}` : title, 'info')}
      isLight={isLight}
      themeClasses={themeClasses}
      isGlyphLocked={isGlyphLocked}
    />
  </div>
);

interface MetricsTopBannersProps {
  isGlyphLocked: boolean;
  isLight: boolean;
  isDetailedUi: boolean;
  themeClasses: ThemeClasses;
  selectedUnicode: number;
  contourCount: number;
  totalNodes: number;
  hasContourNodes: boolean;
  advanceWidth: number;
  upm: number;
  bbox: { minX: number; minY: number; maxX: number; maxY: number };
}

export const MetricsTopBanners: React.FC<MetricsTopBannersProps> = ({
  isGlyphLocked,
  isLight,
  isDetailedUi,
  themeClasses,
  selectedUnicode,
  contourCount,
  totalNodes,
  hasContourNodes,
  advanceWidth,
  upm,
  bbox,
}) => (
  <>
    {isGlyphLocked && (
      <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 text-[11px] font-semibold ${isLight ? 'text-amber-800' : 'text-amber-300'}`}>
        <Lock className="w-3.5 h-3.5 shrink-0" />
        <span>編集ロック中（移動・変形は無効）</span>
      </div>
    )}
    {isDetailedUi && (
      <div
        className={`rounded-lg border px-2.5 py-2 text-[10.5px] font-mono tabular-nums space-y-1 ${themeClasses.cardBg} ${themeClasses.border}`}
      >
        <div className="flex items-center justify-between font-sans font-bold">
          <span className={themeClasses.accentText}>詳細座標・文字組み情報</span>
          <span className={themeClasses.textMuted}>
            U+{selectedUnicode.toString(16).toUpperCase().padStart(4, '0')}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-x-2 gap-y-0.5">
          <span>輪郭: {contourCount} / 頂点: {totalNodes}</span>
          <span>RSB: {hasContourNodes ? Math.round((advanceWidth ?? upm) - bbox.maxX) : '---'}</span>
          <span>
            X: {hasContourNodes ? `${Math.round(bbox.minX)}..${Math.round(bbox.maxX)}` : '---'}
          </span>
          <span>
            Y: {hasContourNodes ? `${Math.round(bbox.minY)}..${Math.round(bbox.maxY)}` : '---'}
          </span>
        </div>
      </div>
    )}
  </>
);
