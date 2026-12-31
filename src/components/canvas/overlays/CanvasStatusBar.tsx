import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  SkipBack,
  SkipForward,
  Lock,
} from 'lucide-react';
import {
  ToolMode,
  TraceSettings,
  GlyphOverlaySettings,
  GridSettings,
  PathContour,
  RulerMeasurement,
} from '../../../types';
import { GuideAssistOverlay } from './GuideAssistOverlay';
import { isShapeToolMode } from '../hooks/useShapeCreation';
import { getThemeClasses, ThemeClasses, ThemeMode } from '../../../utils/theme';
import { useUserPreferences } from '../../../contexts/UserPreferencesContext';
import { getContoursBoundingBoxAndNodeCount } from '../../../utils/path';
import { DesktopStatusCenter } from './statusBar/DesktopStatusCenter';
import { DesktopStatusRight } from './statusBar/DesktopStatusRight';
import { MobileStatusBar } from './statusBar/MobileStatusBar';

export interface CanvasStatusBarProps {
  theme?: ThemeMode;
  // Resolved theme classes from the parent (useTheme). When provided,
  // getThemeClasses() is not called here, so a system theme does not run
  // matchMedia on every render (this bar re-renders during node drags).
  themeClasses?: ThemeClasses;
  isLight: boolean;
  toolMode: ToolMode;
  onSetToolMode?: (mode: ToolMode) => void;
  isSpacePressed: boolean;
  activeChar?: string;
  selectedUnicode?: number;
  onSelectPrevGlyph?: () => void;
  onSelectNextGlyph?: () => void;
  onSelectPrevUncompletedGlyph?: () => void;
  onSelectNextUncompletedGlyph?: () => void;
  isGlyphLocked?: boolean;
  rulerMeasurement?: RulerMeasurement | null;
  setRulerMeasurement?: (val: RulerMeasurement | null) => void;
  handleDrawRulerAsStroke?: () => void;
  handleConvertRulerToGuideline?: () => void;
  selectedNodeId?: string | null;
  selectedNodeIds?: string[];
  selectedContourId?: string | null;
  handleDeleteSelectedNode?: () => void;
  handleToggleNodeType?: (contourId?: string, nodeId?: string) => void;
  setIsMobileAuxMenuOpen: (val: boolean) => void;
  resetView: (mode?: 'fit' | 'width' | '100%') => void;
  handleZoomStep: (delta: number) => void;
  zoom: number;
  showCanvasToast: (msg: string, desc?: string) => void;
  palmRejectionMode: 'auto' | 'strict_pen_only' | 'off';
  handleSetPalmRejectionMode: (mode: 'auto' | 'strict_pen_only' | 'off') => void;
  isStylusActive?: boolean;
  liveStylusPressure?: number | null;
  pressureSensitivity?: 'high' | 'normal' | 'low' | 'off';
  onChangePressureSensitivity?: (val: 'high' | 'normal' | 'low' | 'off') => void;
  traceSettings: TraceSettings;
  onChangeTraceSettings?: React.Dispatch<React.SetStateAction<TraceSettings>>;
  handleResetTracePosition: () => void;
  contours?: PathContour[];
  isOutlineMode: boolean;
  setOutlineOnly: (val: boolean) => void;
  onOpenGlyphCompareModal?: () => void;
  onDisableGlyphCompare?: () => void;
  isCompareReferenceDrawn?: boolean;
  overlaySettings?: GlyphOverlaySettings;
  onToggleZenMode?: () => void;
  isZenMode?: boolean;
  showGuideAssist: boolean;
  handleToggleGuideAssist: (show?: boolean) => void;
  completedGlyphCount?: number;
  gridSettings?: GridSettings;
  onChangeGridSettings?: React.Dispatch<React.SetStateAction<GridSettings>>;
  onOpenGuidesSheet?: () => void;
  activePenContour?: PathContour | null;
  penStrokeWidth?: number;
  handleFinishPenContour?: (closed: boolean) => void;
  handleUndoPenNode?: () => void;
  handleResetPenContour?: () => void;
  advanceWidth?: number;
  lsb?: number;
  unitsPerEm?: number;
}

export const CanvasStatusBar: React.FC<CanvasStatusBarProps> = React.memo(({
  theme,
  themeClasses: propThemeClasses,
  isLight,
  toolMode,
  onSetToolMode,
  isSpacePressed,
  activeChar = '',
  onSelectPrevGlyph,
  onSelectNextGlyph,
  onSelectPrevUncompletedGlyph,
  onSelectNextUncompletedGlyph,
  isGlyphLocked = false,
  rulerMeasurement,
  setRulerMeasurement,
  handleDrawRulerAsStroke,
  handleConvertRulerToGuideline,
  selectedNodeId,
  selectedNodeIds,
  selectedContourId,
  handleDeleteSelectedNode,
  handleToggleNodeType,
  setIsMobileAuxMenuOpen,
  resetView,
  handleZoomStep,
  zoom,
  showCanvasToast,
  palmRejectionMode,
  handleSetPalmRejectionMode,
  isStylusActive,
  liveStylusPressure,
  pressureSensitivity,
  onChangePressureSensitivity,
  traceSettings,
  onChangeTraceSettings,
  handleResetTracePosition,
  contours,
  isOutlineMode,
  setOutlineOnly,
  onOpenGlyphCompareModal,
  onDisableGlyphCompare,
  isCompareReferenceDrawn = true,
  overlaySettings,
  onToggleZenMode,
  isZenMode,
  showGuideAssist,
  handleToggleGuideAssist,
  completedGlyphCount,
  gridSettings,
  onChangeGridSettings,
  onOpenGuidesSheet,
  activePenContour,
  penStrokeWidth = 28,
  handleFinishPenContour,
  handleUndoPenNode,
  handleResetPenContour,
  advanceWidth,
  lsb,
  unitsPerEm,
}) => {
  const { preferences } = useUserPreferences();
  const isDetailedUi = preferences.uiComplexity === 'detailed';
  const zoomStepFactor = preferences.zoomStepFactor || 1.25;
  const isShapeTool = isShapeToolMode(toolMode);
  const activePenNodeCount = activePenContour?.nodes.length ?? 0;
  const hasActivePenNodes = toolMode === 'pen' && activePenNodeCount > 0;

  // Detailed metrics in one node scan: totalNodes and the bounding box
  // used to come from two separate full traversals (contours.reduce +
  // getContoursBoundingBox), both re-run on every drag frame because the
  // contours array is new each frame. The combined scan halves that work.
  const detailedMetrics = React.useMemo(() => {
    if (!isDetailedUi || !contours || contours.length === 0) {
      return { totalNodes: 0, detailedBBox: null };
    }
    const { bbox, totalNodes } = getContoursBoundingBoxAndNodeCount(contours);
    return { totalNodes, detailedBBox: totalNodes > 0 ? bbox : null };
  }, [isDetailedUi, contours]);

  const totalNodes = detailedMetrics.totalNodes;
  const detailedBBox = detailedMetrics.detailedBBox;

  const selectedNodeCount =
    selectedNodeIds && selectedNodeIds.length > 0 ? selectedNodeIds.length : selectedNodeId ? 1 : 0;
  const hasContextualCenterActions = Boolean(
    rulerMeasurement || (toolMode === 'node' && selectedNodeCount > 0) || hasActivePenNodes || toolMode === 'trace_adjust'
  );

  const themeClasses = propThemeClasses ?? (theme ? getThemeClasses(theme) : null);
  const barSurface = themeClasses
    ? `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`
    : isLight
    ? 'bg-[var(--fcs-surface-subtle)] border-[var(--fcs-border)] text-stone-700'
    : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)] text-emerald-100';

  const iconBtnClass = isLight
    ? 'hover:bg-emerald-100/70 text-stone-700'
    : 'hover:bg-emerald-900/50 text-emerald-200';

  const hasLeftNav = Boolean(
    onSelectPrevGlyph ||
      onSelectNextGlyph ||
      onSelectPrevUncompletedGlyph ||
      onSelectNextUncompletedGlyph
  );

  return (
    <div
      className={`relative w-full h-10 sm:h-8 border-t shrink-0 z-30 select-none flex items-center justify-between px-1.5 sm:px-2 gap-1.5 text-[11px] overflow-visible ${barSurface}`}
    >
      {/* Popover: Guide Legend anchored above status bar (shared for desktop & mobile) */}
      {showGuideAssist && (
        <GuideAssistOverlay
          showGuideAssist={showGuideAssist}
          handleToggleGuideAssist={handleToggleGuideAssist}
          theme={theme}
          isLight={isLight}
          activeChar={activeChar}
          traceSettings={traceSettings}
          handleResetTracePosition={handleResetTracePosition}
          onSetToolMode={onSetToolMode}
          onChangeTraceSettings={onChangeTraceSettings}
          showCanvasToast={showCanvasToast}
          upm={unitsPerEm}
        />
      )}

      {/* ==================== DESKTOP DOCKED STATUS BAR ==================== */}
      <div className="hidden sm:flex items-center justify-between w-full min-w-0 gap-2 overflow-x-auto overflow-y-hidden no-scrollbar">
        {/* Left: Glyph Navigation, Uncompleted Skip, Contour Count, Completed Count, Lock Badge */}
        <div className="flex items-center gap-1 shrink-0">
          {hasLeftNav && (
            <div className="flex items-center gap-0.5">
              {onSelectPrevUncompletedGlyph && (
                <button
                  type="button"
                  onClick={onSelectPrevUncompletedGlyph}
                  className={`h-6 px-1.5 flex items-center justify-center rounded text-[10px] font-semibold transition-colors cursor-pointer ${iconBtnClass}`}
                  title="前の未作成グリフへ移動"
                  aria-label="前の未作成グリフへ移動"
                >
                  <SkipBack className="w-3 h-3" />
                </button>
              )}
              {onSelectPrevGlyph && (
                <button
                  type="button"
                  onClick={onSelectPrevGlyph}
                  className={`h-6 px-1 flex items-center justify-center rounded text-[10px] font-semibold transition-colors cursor-pointer ${iconBtnClass}`}
                  title="前の文字へ移動"
                  aria-label="前の文字へ移動"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
              )}
              {onSelectNextGlyph && (
                <button
                  type="button"
                  onClick={onSelectNextGlyph}
                  className={`h-6 px-1 flex items-center justify-center rounded text-[10px] font-semibold transition-colors cursor-pointer ${iconBtnClass}`}
                  title="次の文字へ移動"
                  aria-label="次の文字へ移動"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
              {onSelectNextUncompletedGlyph && (
                <button
                  type="button"
                  onClick={onSelectNextUncompletedGlyph}
                  className={`h-6 px-1.5 flex items-center justify-center rounded text-[10px] font-semibold transition-colors cursor-pointer ${iconBtnClass}`}
                  title="次の未作成グリフへ移動"
                  aria-label="次の未作成グリフへ移動"
                >
                  <SkipForward className="w-3 h-3" />
                </button>
              )}
              <div className="h-3.5 w-[1px] bg-stone-300 dark:bg-emerald-800/80 mx-0.5" />
            </div>
          )}

          <span className="font-mono text-[10px] tabular-nums opacity-80 shrink-0">
            {isDetailedUi ? `${contours?.length ?? 0}パス / ${totalNodes}頂点` : `${contours?.length ?? 0}パス`}
          </span>

          {isDetailedUi && (advanceWidth !== undefined || lsb !== undefined || detailedBBox) && (
            <span
              className="hidden md:inline-flex items-center gap-1.5 font-mono text-[10px] tabular-nums px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/25 shrink-0"
              title="詳細メトリクス (送り幅 / LSB / RSB / バウンディングボックス)"
            >
              {advanceWidth !== undefined && <span>幅:{advanceWidth}</span>}
              {lsb !== undefined && <span>LSB:{detailedBBox ? Math.round(detailedBBox.minX) : lsb}</span>}
              {advanceWidth !== undefined && detailedBBox && (
                <span>RSB:{Math.round(advanceWidth - detailedBBox.maxX)}</span>
              )}
              {detailedBBox && (
                <span>
                  {Math.round(detailedBBox.width)}×{Math.round(detailedBBox.height)}
                </span>
              )}
            </span>
          )}

          {completedGlyphCount !== undefined && (
            <span
              className="hidden lg:inline font-mono text-[10px] tabular-nums opacity-75 shrink-0 px-1 py-0.5 rounded bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
              title="作成済み文字数"
            >
              作成{completedGlyphCount}字
            </span>
          )}

          {isGlyphLocked && (
            <span
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/40 text-[10px] font-bold shrink-0"
              title="この文字はロック中のため編集できません"
            >
              <Lock className="w-2.5 h-2.5" />
              <span>ロック</span>
            </span>
          )}
        </div>

        {/* Center: Active Tool, Cursor Coordinates, Contextual Actions & Hints */}
        <DesktopStatusCenter
          toolMode={toolMode}
          isSpacePressed={isSpacePressed}
          isShapeTool={isShapeTool}
          isGlyphLocked={isGlyphLocked}
          rulerMeasurement={rulerMeasurement}
          setRulerMeasurement={setRulerMeasurement}
          handleDrawRulerAsStroke={handleDrawRulerAsStroke}
          handleConvertRulerToGuideline={handleConvertRulerToGuideline}
          selectedNodeCount={selectedNodeCount}
          selectedNodeId={selectedNodeId}
          selectedContourId={selectedContourId}
          handleDeleteSelectedNode={handleDeleteSelectedNode}
          handleToggleNodeType={handleToggleNodeType}
          hasActivePenNodes={hasActivePenNodes}
          activePenNodeCount={activePenNodeCount}
          penStrokeWidth={penStrokeWidth}
          handleFinishPenContour={handleFinishPenContour}
          handleUndoPenNode={handleUndoPenNode}
          handleResetPenContour={handleResetPenContour}
          hasContextualCenterActions={hasContextualCenterActions}
        />

        {/* Right: Palm Rejection, Snap/Grid/Outline, Trace, Compare, Zen, Zoom, Guide Legend (rightmost) */}
        <DesktopStatusRight
          isLight={isLight}
          iconBtnClass={iconBtnClass}
          palmRejectionMode={palmRejectionMode}
          handleSetPalmRejectionMode={handleSetPalmRejectionMode}
          showCanvasToast={showCanvasToast}
          isStylusActive={isStylusActive}
          liveStylusPressure={liveStylusPressure}
          pressureSensitivity={pressureSensitivity}
          onChangePressureSensitivity={onChangePressureSensitivity}
          gridSettings={gridSettings}
          onChangeGridSettings={onChangeGridSettings}
          onOpenGuidesSheet={onOpenGuidesSheet}
          isOutlineMode={isOutlineMode}
          setOutlineOnly={setOutlineOnly}
          traceSettings={traceSettings}
          onChangeTraceSettings={onChangeTraceSettings}
          handleResetTracePosition={handleResetTracePosition}
          onOpenGlyphCompareModal={onOpenGlyphCompareModal}
          onDisableGlyphCompare={onDisableGlyphCompare}
          isCompareReferenceDrawn={isCompareReferenceDrawn}
          overlaySettings={overlaySettings}
          onToggleZenMode={onToggleZenMode}
          isZenMode={isZenMode}
          handleZoomStep={handleZoomStep}
          zoomStepFactor={zoomStepFactor}
          resetView={resetView}
          zoom={zoom}
          showGuideAssist={showGuideAssist}
          handleToggleGuideAssist={handleToggleGuideAssist}
        />
      </div>

      {/* ==================== MOBILE DOCKED STATUS BAR ==================== */}
      <MobileStatusBar
        isLight={isLight}
        iconBtnClass={iconBtnClass}
        toolMode={toolMode}
        isGlyphLocked={isGlyphLocked}
        setIsMobileAuxMenuOpen={setIsMobileAuxMenuOpen}
        rulerMeasurement={rulerMeasurement}
        setRulerMeasurement={setRulerMeasurement}
        handleDrawRulerAsStroke={handleDrawRulerAsStroke}
        handleConvertRulerToGuideline={handleConvertRulerToGuideline}
        selectedNodeCount={selectedNodeCount}
        selectedNodeId={selectedNodeId}
        selectedContourId={selectedContourId}
        handleDeleteSelectedNode={handleDeleteSelectedNode}
        handleToggleNodeType={handleToggleNodeType}
        hasActivePenNodes={hasActivePenNodes}
        activePenNodeCount={activePenNodeCount}
        penStrokeWidth={penStrokeWidth}
        handleFinishPenContour={handleFinishPenContour}
        handleUndoPenNode={handleUndoPenNode}
        handleResetPenContour={handleResetPenContour}
        resetView={resetView}
        zoom={zoom}
        showGuideAssist={showGuideAssist}
        handleToggleGuideAssist={handleToggleGuideAssist}
      />
    </div>
  );
});
