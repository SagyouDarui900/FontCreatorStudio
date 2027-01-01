import React from 'react';
import { TraceSettings } from '../../../types';
import { getThemeClasses } from '../../../utils/theme';
import { useUserPreferences } from '../../../contexts/UserPreferencesContext';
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
import {
  CompareOverlayHudChip,
  MobileFocusExitBar,
  type CanvasFloatingOverlaysProps,
} from './CanvasFloatingHudBars';

export type { CanvasFloatingOverlaysProps };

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
        <MobileFocusExitBar
          overlaySide={overlaySide}
          onUndo={onUndo}
          onRedo={onRedo}
          canUndo={canUndo}
          canRedo={canRedo}
          onExit={() => setIsMobileFocusMode(false)}
        />
      )}

      {/* Active Glyph Compare Overlay HUD Chip (screen-space readable & 1-click dismissible) */}
      {hasRenderedCompareOverlay && overlaySettings?.enabled && (
        <CompareOverlayHudChip
          toolMode={toolMode}
          isLight={isLight}
          overlaySettings={overlaySettings}
          onOpenGlyphCompareModal={onOpenGlyphCompareModal}
          onDisableGlyphCompare={onDisableGlyphCompare}
        />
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
