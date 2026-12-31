import React, { useEffect, useState, useMemo } from 'react';
import { Sliders, X, Layers, Lock } from 'lucide-react';
import { GlyphAnchor, GlyphColorLabel, GlyphComponentRef, GlyphData, GlyphStatus, PathContour, ThemeClasses } from '../../types';
import type { ReverseComponentReferenceEntry } from '../../utils/componentRefs';
import { GlyphWorkflowSection } from './GlyphWorkflowSection';
import { PrecisionInspector } from '../precision/PrecisionInspector';
import { useUserPreferences } from '../../contexts/UserPreferencesContext';
import { getContoursBoundingBox } from '../../utils/path';
import { AutoSpacingPreset } from '../../utils/metricsHelper';
import { ExtractedFontStyleProfile } from '../../utils/font/styleProfiler';
import { ThemeMode, isLightTheme, getThemeClasses } from '../../utils/theme';
import { useViewportWidth } from '../../utils/viewportLayout';

import { NavigationSection } from './NavigationSection';
import { AdvanceWidthSection } from './AdvanceWidthSection';
import { AutoSpaceSection } from './AutoSpaceSection';
import { SimplifySection } from './SimplifySection';
import { TransformSection } from './TransformSection';
import { VerticalMetricsAnchorSection } from './VerticalMetricsAnchorSection';
import { ComponentLinksSection } from './ComponentLinksSection';
import { StyleExtractionSection } from './StyleExtractionSection';
import { useMetricsPanelActions } from './useMetricsPanelActions';

export interface MetricsPanelProps {
  advanceWidth: number;
  lsb: number;
  onChangeAdvanceWidth: (val: number, options?: { skipHistory?: boolean }) => void;
  onChangeLsb: (val: number, options?: { skipHistory?: boolean }) => void;
  contours: PathContour[];
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  /** Combined contours+lsb update in one setProject call. Optional: when absent, the two separate callbacks are used. */
  onChangeContoursAndLsb?: (
    contours: PathContour[],
    lsb: number,
    options?: { skipHistory?: boolean }
  ) => void;
  onCommitHistory: () => void;
  selectedChar: string;
  selectedUnicode: number;
  isOpen?: boolean;
  onClose?: () => void;
  theme: ThemeMode;
  isOverlay?: boolean;
  // Navigation Callbacks
  onSelectPrevGlyph?: () => void;
  onSelectNextGlyph?: () => void;
  onSelectPrevUncompletedGlyph?: () => void;
  onSelectNextUncompletedGlyph?: () => void;
  unitsPerEm?: number;
  // Feature Callbacks
  onAutoSpaceGlyph?: (preset: AutoSpacingPreset, options?: { marginScale?: number }) => void;
  onSimplifyGlyph?: (level: 'mild' | 'normal' | 'strong') => void;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  selectedContourIds?: string[];
  selectedNodeId?: string | null;
  selectedHandleType?: 'node' | 'handleIn' | 'handleOut' | null;
  isGlyphLocked?: boolean;
  projectGlyphs?: Record<number, GlyphData>;
  onApplyExtractedStyle?: (profile: ExtractedFontStyleProfile) => void;
  componentRefs?: GlyphComponentRef[];
  dependentComponentCount?: number;
  onPropagateComponentUpdates?: () => void;
  ascender?: number;
  defaultVertAdvance?: number;
  defaultVertOriginY?: number;
  vertAdvanceHeight?: number;
  vertTopSideBearing?: number;
  vertOriginY?: number;
  anchors?: GlyphAnchor[];
  onChangeVerticalMetrics?: (patch: {
    vertAdvanceHeight?: number;
    vertTopSideBearing?: number;
    vertOriginY?: number;
  }) => void;
  onChangeAnchors?: (anchors: GlyphAnchor[]) => void;
  status?: GlyphStatus;
  colorLabel?: GlyphColorLabel;
  notes?: string;
  tags?: string[];
  onChangeGlyphMeta?: (patch: {
    status?: GlyphStatus;
    colorLabel?: GlyphColorLabel | null;
    notes?: string;
    tags?: string[];
  }) => void;
  reverseComponentRefs?: ReverseComponentReferenceEntry[];
  allGlyphs?: Record<number, GlyphData>;
  allIvsVariants?: Record<string, import('../../types').IvsGlyphVariant>;
  onSelectGlyphByUnicode?: (unicode: number) => void;
  onDetachComponentRef?: (refId: string) => void;
  onResyncComponentRef?: (refId: string) => void;
}

export const MetricsPanel: React.FC<MetricsPanelProps> = React.memo(({
  advanceWidth,
  lsb,
  onChangeAdvanceWidth,
  onChangeLsb,
  contours,
  onChangeContours,
  onChangeContoursAndLsb,
  onCommitHistory,
  selectedChar,
  selectedUnicode,
  isOpen = true,
  onClose,
  theme,
  isOverlay,
  unitsPerEm = 1000,
  onSelectPrevGlyph,
  onSelectNextGlyph,
  onSelectPrevUncompletedGlyph,
  onSelectNextUncompletedGlyph,
  onAutoSpaceGlyph,
  onSimplifyGlyph,
  onShowToast,
  selectedContourIds = [],
  selectedNodeId = null,
  selectedHandleType = null,
  isGlyphLocked = false,
  projectGlyphs,
  onApplyExtractedStyle,
  componentRefs,
  dependentComponentCount = 0,
  onPropagateComponentUpdates,
  ascender,
  defaultVertAdvance,
  defaultVertOriginY,
  vertAdvanceHeight,
  vertTopSideBearing,
  vertOriginY,
  anchors,
  onChangeVerticalMetrics,
  onChangeAnchors,
  status,
  colorLabel,
  notes,
  tags,
  onChangeGlyphMeta,
  reverseComponentRefs,
  allGlyphs,
  allIvsVariants,
  onSelectGlyphByUnicode,
  onDetachComponentRef,
  onResyncComponentRef,
}) => {
  const upm = unitsPerEm || 1000;
  const { preferences } = useUserPreferences();
  const isDetailedUi = preferences.uiComplexity === 'detailed';
  const [activeTab, setActiveTab] = useState<'metrics' | 'precision'>('metrics');
  const [isImpactModalOpen, setIsImpactModalOpen] = useState<boolean>(false);
  const [extractedStyle, setExtractedStyle] = useState<ExtractedFontStyleProfile | null>(null);
  const viewportWidth = useViewportWidth();
  const [expandedSections, setExpandedSections] = useState<{
    nav: boolean;
    simplify: boolean;
    autospace: boolean;
    metrics: boolean;
    vertical: boolean;
    transform: boolean;
    outline: boolean;
  }>(() => ({
    nav: true,
    simplify: isDetailedUi,
    autospace: isDetailedUi,
    metrics: true,
    vertical: isDetailedUi,
    transform: isDetailedUi || viewportWidth >= 640,
    outline: isDetailedUi,
  }));

  useEffect(() => {
    if (isDetailedUi) {
      setExpandedSections({
        nav: true,
        simplify: true,
        autospace: true,
        metrics: true,
        vertical: true,
        transform: true,
        outline: true,
      });
    }
  }, [isDetailedUi]);

  const toggleSection = (key: keyof typeof expandedSections) => {
    setExpandedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const isAllExpanded = Object.values(expandedSections).every(Boolean);
  const handleToggleAll = () => {
    const next = !isAllExpanded;
    setExpandedSections({
      nav: next,
      simplify: next,
      autospace: next,
      metrics: next,
      vertical: next,
      transform: next,
      outline: next,
    });
  };

  const bbox = useMemo(() => getContoursBoundingBox(contours), [contours]);
  const isLight = isLightTheme(theme);
  const themeClasses: ThemeClasses = getThemeClasses(theme);
  const effectiveIsOverlay = isOverlay !== undefined ? isOverlay : false;

  // Node count summary
  const totalNodes = useMemo(() => {
    return contours.reduce((acc, c) => acc + (c.nodes ? c.nodes.length : 0), 0);
  }, [contours]);
  const hasContourNodes = totalNodes > 0;

  const actions = useMetricsPanelActions({
    advanceWidth,
    lsb,
    upm,
    contours,
    bbox,
    hasContourNodes,
    selectedChar,
    selectedUnicode,
    selectedContourIds,
    isGlyphLocked,
    onChangeAdvanceWidth,
    onChangeLsb,
    onChangeContours,
    onChangeContoursAndLsb,
    onCommitHistory,
    onAutoSpaceGlyph,
    onSimplifyGlyph,
    onShowToast,
  });

  if (!isOpen) return null;

  return (
    <div
      className={`relative z-10 w-full min-w-0 flex flex-col h-full overflow-hidden select-none transition-colors ${
        effectiveIsOverlay ? 'anim-slide-right' : ''
      } ${themeClasses.sidebarBg}`}
    >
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
              onClick={handleToggleAll}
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
          {selectedContourIds && selectedContourIds.length > 0 && (
            <span className="ml-0.5 px-1 py-0.5 text-[10px] font-mono tabular-nums font-bold rounded bg-emerald-500 text-white shrink-0">
              {selectedContourIds.length}
            </span>
          )}
        </button>
      </div>

      {activeTab === 'precision' ? (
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
            onChangeContours={(nextContours, options) => {
              // Contours and lsb reach the parent through the combined
              // handler when available (one setProject); otherwise the two
              // separate callbacks. The history commit stays single:
              // PrecisionInspector calls onCommitHistory once and the
              // update uses skipHistory.
              actions.applyContoursAndSyncLsb(nextContours, options);
            }}
            onCommitHistory={onCommitHistory}
            unitsPerEm={upm}
            advanceWidth={advanceWidth}
            showToast={(title, desc) => onShowToast?.(desc ? `${title}: ${desc}` : title, 'info')}
            isLight={isLight}
            themeClasses={themeClasses}
            isGlyphLocked={isGlyphLocked}
          />
        </div>
      ) : (
        /* Scrollable Panel Content */
        <div
          className={`flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y p-2 space-y-2 ${
            effectiveIsOverlay
              ? 'pb-5 sm:pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))]'
              : 'pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]'
          }`}
        >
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
                <span>輪郭: {contours.length} / 頂点: {totalNodes}</span>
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
          {onChangeGlyphMeta && (
            <GlyphWorkflowSection
              status={status}
              colorLabel={colorLabel}
              notes={notes}
              tags={tags}
              selectedUnicode={selectedUnicode}
              hasContours={contours.length > 0}
              isGlyphLocked={isGlyphLocked}
              themeClasses={themeClasses}
              onChangeGlyphMeta={onChangeGlyphMeta}
            />
          )}
          {(dependentComponentCount > 0 || (reverseComponentRefs && reverseComponentRefs.length > 0) || (componentRefs && componentRefs.length > 0)) && (
            <ComponentLinksSection
              selectedChar={selectedChar}
              contours={contours}
              upm={upm}
              themeClasses={themeClasses}
              isGlyphLocked={isGlyphLocked}
              componentRefs={componentRefs}
              dependentComponentCount={dependentComponentCount}
              reverseComponentRefs={reverseComponentRefs}
              projectGlyphs={projectGlyphs}
              allGlyphs={allGlyphs}
              allIvsVariants={allIvsVariants}
              isImpactModalOpen={isImpactModalOpen}
              setIsImpactModalOpen={setIsImpactModalOpen}
              onPropagateComponentUpdates={onPropagateComponentUpdates}
              onSelectGlyphByUnicode={onSelectGlyphByUnicode}
              onDetachComponentRef={onDetachComponentRef}
              onResyncComponentRef={onResyncComponentRef}
            />
          )}
          {/* 1. Fast Glyph Navigation & Active Character Card */}
          <NavigationSection
            selectedChar={selectedChar}
            selectedUnicode={selectedUnicode}
            contours={contours}
            totalNodes={totalNodes}
            isExpanded={expandedSections.nav}
            onToggle={() => toggleSection('nav')}
            themeClasses={themeClasses}
            onSelectPrevGlyph={onSelectPrevGlyph}
            onSelectNextGlyph={onSelectNextGlyph}
            onSelectPrevUncompletedGlyph={onSelectPrevUncompletedGlyph}
            onSelectNextUncompletedGlyph={onSelectNextUncompletedGlyph}
          />

          {/* 2. Manual Metrics Adjustment (送り幅 & LSB) */}
          <AdvanceWidthSection
            advanceWidth={advanceWidth}
            lsb={lsb}
            upm={upm}
            contours={contours}
            bbox={bbox}
            isExpanded={expandedSections.metrics}
            onToggle={() => toggleSection('metrics')}
            isLight={isLight}
            themeClasses={themeClasses}
            selectedUnicode={selectedUnicode}
            isGlyphLocked={isGlyphLocked}
            onChangeAdvanceWidth={(v) => {
              if (actions.guardLocked()) return;
              const nextVal = Math.max(50, Math.round(v));
              if (nextVal === advanceWidth) return;
              onCommitHistory();
              onChangeAdvanceWidth(nextVal, { skipHistory: true });
            }}
            onChangeLsb={(v) => {
              if (actions.guardLocked()) return;
              actions.applyTargetLsb(v);
            }}
            onStepAdvance={actions.handleStepAdvance}
            onStepLsb={actions.handleStepLsb}
            onSetAdvancePreset={actions.handleSetAdvancePreset}
            onSetLsbPreset={actions.handleSetLsbPreset}
            onCenterWithinAdvance={actions.handleCenterWithinAdvance}
          />

          {/* 3. Auto-Spacing (サイドベアリング自動設定) Section */}
          <AutoSpaceSection
            contours={contours}
            upm={upm}
            spacingPreset={actions.spacingPreset}
            setSpacingPreset={actions.setSpacingPreset}
            marginScale={actions.autoSpaceMarginScale}
            setMarginScale={actions.setAutoSpaceMarginScale}
            onExecuteAutoSpacing={actions.handleExecuteAutoSpacing}
            isExpanded={expandedSections.autospace}
            onToggle={() => toggleSection('autospace')}
            themeClasses={themeClasses}
            isGlyphLocked={isGlyphLocked}
          />

          {/* 3.2 Vertical Metrics (vmtx/vhea/VORG) & Anchor Placement */}
          {(onChangeVerticalMetrics || onChangeAnchors) && (
            <VerticalMetricsAnchorSection
              upm={upm}
              contours={contours}
              bbox={bbox}
              ascender={typeof ascender === 'number' && Number.isFinite(ascender) ? ascender : Math.round(upm * 0.8)}
              defaultVertAdvance={defaultVertAdvance}
              defaultVertOriginY={defaultVertOriginY}
              vertAdvanceHeight={vertAdvanceHeight}
              vertTopSideBearing={vertTopSideBearing}
              vertOriginY={vertOriginY}
              anchors={anchors}
              selectedContourIds={selectedContourIds}
              isExpanded={expandedSections.vertical}
              onToggle={() => toggleSection('vertical')}
              themeClasses={themeClasses}
              isGlyphLocked={isGlyphLocked}
              onChangeVerticalMetrics={onChangeVerticalMetrics}
              onChangeAnchors={onChangeAnchors}
              onAlignContoursToAnchor={actions.handleAlignContoursToAnchor}
            />
          )}

          {/* 3.5 Project Style Extraction (太さ・字面率の学習) */}
          {projectGlyphs && (
            <StyleExtractionSection
              projectGlyphs={projectGlyphs}
              upm={upm}
              themeClasses={themeClasses}
              extractedStyle={extractedStyle}
              setExtractedStyle={setExtractedStyle}
              onApplyExtractedStyle={onApplyExtractedStyle}
              onShowToast={onShowToast}
            />
          )}

          {/* 4. Simplify (輪郭の単純化・頂点数削減) Section */}
          <SimplifySection
            contours={contours}
            totalNodes={totalNodes}
            simplifyLevel={actions.simplifyLevel}
            setSimplifyLevel={actions.setSimplifyLevel}
            onExecuteSimplify={actions.handleExecuteSimplify}
            isExpanded={expandedSections.simplify}
            onToggle={() => toggleSection('simplify')}
            themeClasses={themeClasses}
            isGlyphLocked={isGlyphLocked}
          />

          {/* 5. Transform Tools & Outline & Clear */}
          <TransformSection
            contours={contours}
            upm={upm}
            selectedChar={selectedChar}
            isExpanded={expandedSections.transform}
            onToggle={() => toggleSection('transform')}
            isOutlineExpanded={expandedSections.outline}
            onToggleOutline={() => toggleSection('outline')}
            strokeOutlineWidth={actions.strokeOutlineWidth}
            setStrokeOutlineWidth={actions.setStrokeOutlineWidth}
            onOutlineStrokePaths={actions.handleOutlineStrokePaths}
            onFlipH={actions.handleFlipH}
            onFlipV={actions.handleFlipV}
            onSlant={actions.handleSlant}
            onScale={actions.handleScale}
            onAspectScale={actions.handleAspectScale}
            onSmoothAndFix={actions.handleSmoothAndFix}
            cornerRoundRadius={actions.cornerRoundRadius}
            setCornerRoundRadius={actions.setCornerRoundRadius}
            onRoundCorners={actions.handleRoundCorners}
            selectedContourCount={selectedContourIds?.length ?? 0}
            onCenter={actions.handleCenter}
            onFitToEmBox={actions.handleFitToEmBox}
            onConvertToSmallKana={actions.handleConvertToSmallKana}
            isConfirmingClear={actions.isConfirmingClear}
            setIsConfirmingClear={actions.setIsConfirmingClear}
            onExecuteClear={actions.handleExecuteClear}
            isLight={isLight}
            themeClasses={themeClasses}
            isGlyphLocked={isGlyphLocked}
          />
        </div>
      )}
    </div>
  );
});

MetricsPanel.displayName = 'MetricsPanel';
export default MetricsPanel;
