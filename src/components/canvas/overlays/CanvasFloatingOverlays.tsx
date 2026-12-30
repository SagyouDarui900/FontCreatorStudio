import React from 'react';
import {
  Undo,
  Redo,
  Minimize,
  ArrowRightLeft,
  X,
} from 'lucide-react';
import {
  Point,
  ToolMode,
  TraceSettings,
  GridSettings,
  CustomGuideline,
  GlyphOverlaySettings,
  BrushStyle,
  PathContour,
  DraftLayer,
} from '../../../types';
import { ThemeMode, ThemeClasses, getThemeClasses } from '../../../utils/theme';
import { useUserPreferences } from '../../../contexts/UserPreferencesContext';
import { formatOverlayReferenceLabel } from '../../../utils/glyphOverlay';
import type { AlignDirection, DistributeDirection } from '../../../utils/geometry/alignment';
import { TraceAdjustFloatingHud } from './TraceAdjustFloatingHud';
import { CanvasTouchLoupe } from './CanvasTouchLoupe';
import { CanvasToastNotification } from './CanvasToastNotification';
import { MobileAuxMenuDrawer } from './MobileAuxMenuDrawer';
import { MobileSelectionActionBar } from './MobileSelectionActionBar';
import { MobilePartTransformSheet } from './MobilePartTransformSheet';
import { MobileBrushSettingsSheet } from './MobileBrushSettingsSheet';
import { GuidesAndGridModal } from './GuidesAndGridModal';
import { SimplifyPreviewBar } from './SimplifyPreviewBar';
import { DraftLayersDrawer } from './DraftLayersDrawer';

export interface CanvasFloatingOverlaysProps {
  isMobileFocusMode: boolean;
  setIsMobileFocusMode: (val: boolean) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  toolMode: ToolMode;
  isSpacePressed: boolean;
  isLight: boolean;
  theme: ThemeMode;
  themeClasses?: ThemeClasses;
  upm: number;
  traceSettings?: TraceSettings;
  onChangeTraceSettings?: React.Dispatch<React.SetStateAction<TraceSettings>>;
  handleResetTracePosition: () => void;
  handleResetTraceAll: () => void;
  onSetToolMode?: (mode: ToolMode) => void;
  returnToolMode?: ToolMode;
  showCanvasToast: (msg: string, sub?: string) => void;
  touchLoupeState: { visible: boolean; screenX: number; screenY: number; canvasPos: Point | null };
  contours: PathContour[];
  isOutlineMode: boolean;
  canvasToast: { message: string; subText?: string; id: number } | null;
  selectedNodeId?: string | null;
  selectedNodeIds?: string[];
  selectedContourId?: string | null;
  handleDeleteSelectedNode?: () => void;
  handleToggleNodeType: (contourId?: string, nodeId?: string) => void;
  isGlyphLocked?: boolean;
  isMobileAuxMenuOpen: boolean;
  setIsMobileAuxMenuOpen: (val: boolean) => void;
  resetView: (target?: '100%' | 'fit' | 'width') => void;
  handleZoomStep: (delta: number) => void;
  zoom: number;
  onChangeGridSettings: (settings: GridSettings | ((prev: GridSettings) => GridSettings)) => void;
  gridSettings: GridSettings;
  palmRejectionMode: 'auto' | 'strict_pen_only' | 'off';
  handleSetPalmRejectionMode: (mode: 'auto' | 'strict_pen_only' | 'off') => void;
  pressureSensitivity: 'high' | 'normal' | 'low' | 'off';
  onChangePressureSensitivity?: (val: 'high' | 'normal' | 'low' | 'off') => void;
  handleClearAllContours: () => void;
  setOutlineOnly: (val: boolean) => void;
  onOpenGlyphCompareModal?: () => void;
  onDisableGlyphCompare?: () => void;
  hasRenderedCompareOverlay?: boolean;
  overlaySettings?: GlyphOverlaySettings;
  onToggleZenMode?: () => void;
  isZenMode: boolean;
  selectedContourIds: string[];
  handleMergeSelectedContours: () => void;
  showMobilePartSheet: boolean;
  setShowMobilePartSheet: (val: boolean) => void;
  handleDuplicateSelected: () => void;
  handleDeleteSelected: () => void;
  setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedContourId?: (id: string | null) => void;
  setSelectedNodeId: (id: string | null) => void;
  setSelectedHandleType?: (t: 'node' | 'handleIn' | 'handleOut' | null) => void;
  handleFlipHSelected: () => void;
  handleFlipVSelected: () => void;
  handleRotateSelected: (angleDeg?: number) => void;
  handleSlantSelected: (slantDelta: number) => void;
  handleScaleSelected: (scaleFactor: number) => void;
  handleAlignSelected?: (direction: AlignDirection) => void;
  handleDistributeSelected?: (direction: DistributeDirection) => void;
  handleSmoothStrokeSelected: () => void;
  handleSimplifySelected: () => void;
  handleSubtractSelectedContours?: () => void;
  handleIntersectSelectedContours?: () => void;
  handleConvertToCornersSelected?: () => void;
  handleConvertToSmoothSelected?: () => void;
  handleExpandStrokeSelected?: () => void;
  handleReverseWindingSelected?: () => void;
  handleRegisterSelectedAsCustomPart?: () => void;
  showMobileBrushSheet: boolean;
  setShowMobileBrushSheet: (val: boolean) => void;
  brushWidth: number;
  onChangeBrushWidth?: (w: number) => void;
  smoothingIntensity: number;
  onChangeSmoothingIntensity?: (val: number) => void;
  stabilizerStrength?: number;
  onChangeStabilizerStrength?: (val: number) => void;
  brushStraightMode: boolean;
  setBrushStraightMode: (val: boolean) => void;
  brushStyle: BrushStyle;
  onChangeBrushStyle?: (style: BrushStyle) => void;
  onOpenPenPresetsModal?: () => void;
  showMobileGuidesSheet: boolean;
  setShowMobileGuidesSheet: (val: boolean) => void;
  nodeStyle: 'clean' | 'full' | 'selected_only';
  setNodeStyle: React.Dispatch<React.SetStateAction<'clean' | 'full' | 'selected_only'>>;
  showNodes: boolean;
  setShowNodes: React.Dispatch<React.SetStateAction<boolean>>;
  customGuidelines: CustomGuideline[];
  setCustomGuidelines: React.Dispatch<React.SetStateAction<CustomGuideline[]>>;
  // M14: shared clear-all handler (asks for confirmation; guidelines
  // have no Undo). Returns true when the clear actually happened.
  handleClearAllGuidelines?: () => boolean | Promise<boolean>;
  lockGuidelines: boolean;
  setLockGuidelines: (val: boolean) => void;
  activeChar?: string;
  selectedUnicode?: number;
  onGenerateDakutenTarget?: (targetChar: string, isHandakuten?: boolean) => void;
  onDuplicateAsSmallKana?: (sourceUnicode: number) => void;
  onOpenGlyphSynthesisModal?: () => void;
  onSelectPrevUncompletedGlyph?: () => void;
  onSelectNextUncompletedGlyph?: () => void;
  activePenContour?: PathContour | null;
  penSvgPath?: string;
  showTouchLoupe?: boolean;
  handleToggleTouchLoupe?: () => void;
  simplifyPreviewOpen?: boolean;
  simplifyTolerance?: number;
  onChangeSimplifyTolerance?: (val: number) => void;
  simplifyOriginalNodeCount?: number;
  simplifyReducedNodeCount?: number;
  simplifyTargetContourCount?: number;
  onApplySimplifyPreview?: () => void;
  onCancelSimplifyPreview?: () => void;
  showDraftLayersDrawer?: boolean;
  onCloseDraftLayersDrawer?: () => void;
  draftLayers?: DraftLayer[];
  onChangeDraftLayers?: (layers: DraftLayer[]) => void;
  onDraftChangeMainContours?: (contours: PathContour[]) => void;
  containerRef?: React.RefObject<HTMLDivElement | null>;
}

export const CanvasFloatingOverlays: React.FC<CanvasFloatingOverlaysProps> = React.memo(({
  isMobileFocusMode,
  setIsMobileFocusMode,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  toolMode,
  isLight,
  theme,
  themeClasses,
  upm,
  traceSettings,
  onChangeTraceSettings,
  handleResetTracePosition,
  handleResetTraceAll,
  onSetToolMode,
  returnToolMode,
  showCanvasToast,
  touchLoupeState,
  contours,
  isOutlineMode,
  canvasToast,
  selectedNodeId,
  selectedNodeIds,
  selectedContourId,
  handleDeleteSelectedNode,
  handleToggleNodeType,
  isGlyphLocked = false,
  isMobileAuxMenuOpen,
  setIsMobileAuxMenuOpen,
  resetView,
  handleZoomStep,
  zoom,
  onChangeGridSettings,
  gridSettings,
  palmRejectionMode,
  handleSetPalmRejectionMode,
  pressureSensitivity,
  onChangePressureSensitivity,
  handleClearAllContours,
  setOutlineOnly,
  onOpenGlyphCompareModal,
  onDisableGlyphCompare,
  hasRenderedCompareOverlay = false,
  overlaySettings,
  onToggleZenMode,
  isZenMode,
  selectedContourIds,
  handleMergeSelectedContours,
  showMobilePartSheet,
  setShowMobilePartSheet,
  handleDuplicateSelected,
  handleDeleteSelected,
  setSelectedContourIds,
  setSelectedContourId,
  setSelectedNodeId,
  setSelectedHandleType,
  handleFlipHSelected,
  handleFlipVSelected,
  handleRotateSelected,
  handleSlantSelected,
  handleScaleSelected,
  handleAlignSelected,
  handleDistributeSelected,
  handleSmoothStrokeSelected,
  handleSimplifySelected,
  handleSubtractSelectedContours,
  handleIntersectSelectedContours,
  handleConvertToCornersSelected,
  handleConvertToSmoothSelected,
  handleExpandStrokeSelected,
  handleReverseWindingSelected,
  handleRegisterSelectedAsCustomPart,
  showMobileBrushSheet,
  setShowMobileBrushSheet,
  brushWidth,
  onChangeBrushWidth,
  smoothingIntensity,
  onChangeSmoothingIntensity,
  stabilizerStrength = 0,
  onChangeStabilizerStrength,
  brushStraightMode,
  setBrushStraightMode,
  brushStyle,
  onChangeBrushStyle,
  onOpenPenPresetsModal,
  showMobileGuidesSheet,
  setShowMobileGuidesSheet,
  nodeStyle,
  setNodeStyle,
  showNodes,
  setShowNodes,
  customGuidelines,
  setCustomGuidelines,
  handleClearAllGuidelines,
  lockGuidelines,
  setLockGuidelines,
  activeChar,
  selectedUnicode,
  onGenerateDakutenTarget,
  onDuplicateAsSmallKana,
  onOpenGlyphSynthesisModal,
  onSelectPrevUncompletedGlyph,
  onSelectNextUncompletedGlyph,
  activePenContour = null,
  penSvgPath = '',
  showTouchLoupe = true,
  handleToggleTouchLoupe,
  simplifyPreviewOpen = false,
  simplifyTolerance = 4,
  onChangeSimplifyTolerance,
  simplifyOriginalNodeCount = 0,
  simplifyReducedNodeCount = 0,
  simplifyTargetContourCount = 0,
  onApplySimplifyPreview,
  onCancelSimplifyPreview,
  showDraftLayersDrawer = false,
  onCloseDraftLayersDrawer,
  draftLayers = [],
  onChangeDraftLayers,
  onDraftChangeMainContours,
  containerRef,
}) => {
  const effectiveTraceSettings: TraceSettings = traceSettings || {
    enabled: false,
    type: 'char',
    text: '',
    fontFamily: 'serif',
    fontSize: 500,
    opacity: 0.3,
    scale: 1,
    offsetX: 0,
    offsetY: 0,
  };

  const { preferences } = useUserPreferences();
  const overlaySide: 'left' | 'right' = preferences.swapSidebars ? 'left' : 'right';
  const showRulers = gridSettings.showRulers !== false;
  const hasSelectionBar = (toolMode === 'select' || toolMode === 'node') && selectedContourIds.length > 0;

  return (
    <>
      {/* Mobile Focus Mode Top Exit Bar */}
      {isMobileFocusMode && (
        <div
          className={`sm:hidden absolute top-2 ${
            overlaySide === 'left' ? 'left-2' : 'right-2'
          } z-30 flex items-center space-x-1 bg-stone-900/90 px-1.5 py-1 rounded-md border border-white/20 text-white`}
        >
          {onUndo && (
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              className="p-1 rounded hover:bg-white/20 disabled:opacity-30"
              title="1つ戻す"
            >
              <Undo className="w-3.5 h-3.5" />
            </button>
          )}
          {onRedo && (
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              className="p-1 rounded hover:bg-white/20 disabled:opacity-30"
              title="やり直す"
            >
              <Redo className="w-3.5 h-3.5" />
            </button>
          )}
          <div className="w-[1px] h-3 bg-white/30 mx-0.5" />
          <button
            type="button"
            onClick={() => setIsMobileFocusMode(false)}
            className="flex items-center space-x-1 px-1.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-[10px] font-bold text-white"
          >
            <Minimize className="w-3.5 h-3.5" />
            <span>完了</span>
          </button>
        </div>
      )}

      {/* Active Glyph Compare Overlay HUD Chip (screen-space readable & 1-click dismissible) */}
      {hasRenderedCompareOverlay && overlaySettings?.enabled && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className={`absolute ${
            toolMode === 'trace_adjust' ? 'max-sm:top-[5.25rem] sm:top-8' : 'top-8'
          } left-8 z-20 flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold pointer-events-auto shadow-xs ${
            isLight
              ? 'bg-white/95 border-sky-300 text-sky-900'
              : 'bg-[var(--fcs-surface-inset)]/95 border-sky-700 text-sky-200'
          }`}
        >
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: overlaySettings.color || (isLight ? '#0284c7' : '#38bdf8') }}
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={onOpenGlyphCompareModal}
            className="flex items-center gap-1 hover:underline cursor-pointer"
            title="グリフ重ね合わせ比較の設定を開く"
          >
            <ArrowRightLeft className="w-3 h-3 shrink-0" />
            <span>比較表示中: {formatOverlayReferenceLabel(overlaySettings)}</span>
          </button>
          {onDisableGlyphCompare && (
            <button
              type="button"
              onClick={onDisableGlyphCompare}
              aria-label="重ね合わせ比較をOFFにする"
              title="重ね合わせ比較をOFFにする"
              className={`ml-0.5 p-0.5 rounded transition-colors cursor-pointer ${
                isLight ? 'hover:bg-sky-100 text-sky-700' : 'hover:bg-sky-900/70 text-sky-300'
              }`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Enhanced Trace Adjust Mode Active Floating HUD Bar */}
      {traceSettings && (
        <TraceAdjustFloatingHud
          toolMode={toolMode}
          traceSettings={traceSettings}
          onChangeTraceSettings={onChangeTraceSettings}
          handleResetTracePosition={handleResetTracePosition}
          handleResetTraceAll={handleResetTraceAll}
          onSetToolMode={onSetToolMode}
          returnToolMode={returnToolMode}
          showCanvasToast={showCanvasToast}
          isLight={isLight}
          themeClasses={themeClasses}
          isMobileFocusMode={isMobileFocusMode}
          showRulers={showRulers}
        />
      )}

      {/* Mobile & Tablet Precision Touch Loupe */}
      <CanvasTouchLoupe
        enabled={showTouchLoupe}
        touchLoupeState={touchLoupeState}
        contours={contours}
        theme={theme}
        isOutlineMode={isOutlineMode}
        selectedContourIds={selectedContourIds}
        selectedNodeId={selectedNodeId}
        selectedNodeIds={selectedNodeIds}
        nodeStyle={nodeStyle}
        activePenContour={activePenContour}
        penSvgPath={penSvgPath}
        upm={upm}
        gridSize={gridSettings.gridSize}
        containerRef={containerRef}
      />

      {/* Toast Notification */}
      <CanvasToastNotification
        canvasToast={canvasToast}
        isLight={isLight}
        side={overlaySide}
        hasSelectionBar={hasSelectionBar}
      />

      {/* Mobile Canvas Bottom Sheet Drawer */}
      <MobileAuxMenuDrawer
        isOpen={isMobileAuxMenuOpen}
        onClose={() => setIsMobileAuxMenuOpen(false)}
        theme={theme}
        isLight={isLight}
        zoom={zoom}
        handleZoomStep={handleZoomStep}
        resetView={resetView}
        isOutlineMode={isOutlineMode}
        setOutlineOnly={setOutlineOnly}
        showCanvasToast={showCanvasToast}
        onToggleZenMode={onToggleZenMode}
        isZenMode={isZenMode}
        palmRejectionMode={palmRejectionMode}
        handleSetPalmRejectionMode={handleSetPalmRejectionMode}
        showTouchLoupe={showTouchLoupe}
        onToggleTouchLoupe={handleToggleTouchLoupe}
        toolMode={toolMode}
        selectedNodeId={selectedNodeId || null}
        selectedNodeIds={selectedNodeIds}
        selectedContourId={selectedContourId || null}
        handleToggleNodeType={handleToggleNodeType}
        handleDeleteSelectedNode={handleDeleteSelectedNode || (() => {})}
        isGlyphLocked={isGlyphLocked}
        traceSettings={effectiveTraceSettings}
        onChangeTraceSettings={onChangeTraceSettings}
        handleResetTracePosition={handleResetTracePosition}
        onOpenGlyphCompareModal={onOpenGlyphCompareModal}
        onDisableGlyphCompare={onDisableGlyphCompare}
        overlaySettings={overlaySettings}
        contours={contours}
        handleClearAllContours={handleClearAllContours}
        activeChar={activeChar}
        selectedUnicode={selectedUnicode}
        onGenerateDakutenTarget={onGenerateDakutenTarget}
        onDuplicateAsSmallKana={onDuplicateAsSmallKana}
        onOpenGlyphSynthesisModal={onOpenGlyphSynthesisModal}
        onSelectPrevUncompletedGlyph={onSelectPrevUncompletedGlyph}
        onSelectNextUncompletedGlyph={onSelectNextUncompletedGlyph}
      />

      {/* Mobile Selected Contour Quick Action Bar */}
      <MobileSelectionActionBar
        toolMode={toolMode}
        selectedContourIds={selectedContourIds}
        isLight={isLight}
        handleMergeSelectedContours={handleMergeSelectedContours}
        setShowMobilePartSheet={setShowMobilePartSheet}
        handleDuplicateSelected={handleDuplicateSelected}
        handleDeleteSelected={handleDeleteSelected}
        setSelectedContourIds={setSelectedContourIds}
        setSelectedContourId={setSelectedContourId}
        setSelectedNodeId={setSelectedNodeId}
        setSelectedHandleType={setSelectedHandleType}
        isGlyphLocked={isGlyphLocked}
      />

      {/* Mobile Part Transform Bottom Sheet */}
      <MobilePartTransformSheet
        isOpen={showMobilePartSheet}
        onClose={() => setShowMobilePartSheet(false)}
        theme={theme}
        isLight={isLight}
        selectedContourIds={selectedContourIds}
        handleMergeSelectedContours={handleMergeSelectedContours}
        handleFlipHSelected={handleFlipHSelected}
        handleFlipVSelected={handleFlipVSelected}
        handleRotateSelected={handleRotateSelected}
        handleSlantSelected={handleSlantSelected}
        handleScaleSelected={handleScaleSelected}
        handleAlignSelected={handleAlignSelected}
        handleDistributeSelected={handleDistributeSelected}
        handleDuplicateSelected={handleDuplicateSelected}
        handleSmoothStrokeSelected={handleSmoothStrokeSelected}
        handleSimplifySelected={handleSimplifySelected}
        handleSubtractSelectedContours={handleSubtractSelectedContours}
        handleIntersectSelectedContours={handleIntersectSelectedContours}
        handleConvertToCornersSelected={handleConvertToCornersSelected}
        handleConvertToSmoothSelected={handleConvertToSmoothSelected}
        handleExpandStrokeSelected={handleExpandStrokeSelected}
        handleReverseWindingSelected={handleReverseWindingSelected}
        handleRegisterSelectedAsCustomPart={handleRegisterSelectedAsCustomPart}
        handleDeleteSelected={handleDeleteSelected}
        isGlyphLocked={isGlyphLocked}
      />

      {/* Mobile Brush Presets & Width Bottom Sheet */}
      <MobileBrushSettingsSheet
        isOpen={showMobileBrushSheet}
        onClose={() => setShowMobileBrushSheet(false)}
        theme={theme}
        isLight={isLight}
        brushWidth={brushWidth}
        onChangeBrushWidth={onChangeBrushWidth}
        pressureSensitivity={pressureSensitivity}
        onChangePressureSensitivity={onChangePressureSensitivity}
        smoothingIntensity={smoothingIntensity}
        onChangeSmoothingIntensity={onChangeSmoothingIntensity}
        stabilizerStrength={stabilizerStrength}
        onChangeStabilizerStrength={onChangeStabilizerStrength}
        brushStraightMode={brushStraightMode}
        setBrushStraightMode={setBrushStraightMode}
        showCanvasToast={showCanvasToast}
        brushStyle={brushStyle}
        onChangeBrushStyle={onChangeBrushStyle}
        onOpenPenPresetsModal={onOpenPenPresetsModal}
      />

      {/* Guides & Grid Settings Modal / Sheet */}
      <GuidesAndGridModal
        isOpen={showMobileGuidesSheet}
        onClose={() => setShowMobileGuidesSheet(false)}
        theme={theme}
        isLight={isLight}
        gridSettings={gridSettings}
        onChangeGridSettings={onChangeGridSettings}
        upm={upm}
        isOutlineMode={isOutlineMode}
        setOutlineOnly={setOutlineOnly}
        nodeStyle={nodeStyle}
        setNodeStyle={setNodeStyle}
        showNodes={showNodes}
        setShowNodes={setShowNodes}
        customGuidelines={customGuidelines}
        setCustomGuidelines={setCustomGuidelines}
        handleClearAllGuidelines={handleClearAllGuidelines}
        lockGuidelines={lockGuidelines}
        setLockGuidelines={setLockGuidelines}
        showCanvasToast={showCanvasToast}
      />
      {/* Live Path Simplification Bar */}
      <SimplifyPreviewBar
        isOpen={Boolean(simplifyPreviewOpen)}
        tolerance={simplifyTolerance}
        onChangeTolerance={onChangeSimplifyTolerance || (() => {})}
        originalNodeCount={simplifyOriginalNodeCount}
        simplifiedNodeCount={simplifyReducedNodeCount}
        targetContourCount={simplifyTargetContourCount}
        onApply={onApplySimplifyPreview || (() => {})}
        onCancel={onCancelSimplifyPreview || (() => {})}
        themeClasses={themeClasses || getThemeClasses(theme)}
        showRulers={showRulers}
      />

      {/* Multi-Draft Vector Layers Drawer */}
      <DraftLayersDrawer
        isOpen={Boolean(showDraftLayersDrawer)}
        onClose={onCloseDraftLayersDrawer || (() => {})}
        theme={theme}
        draftLayers={draftLayers}
        mainContours={contours}
        isGlyphLocked={isGlyphLocked}
        onChangeDraftLayers={onChangeDraftLayers || (() => {})}
        onChangeMainContours={onDraftChangeMainContours || (() => {})}
        showCanvasToast={showCanvasToast}
        side={overlaySide}
        showRulers={showRulers}
      />
    </>
  );
});
