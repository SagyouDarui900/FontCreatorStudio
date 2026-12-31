import React from 'react';
import { DEFAULT_GRID_OPACITY, DEFAULT_GRID_SIZE } from '../../utils/gridDefaults';
import { useUserPreferences } from '../../contexts/UserPreferencesContext';
import {
  LIVE_INV_ZOOM_CSS_VAR,
  LIVE_ZOOM_CSS_VAR,
} from './viewportStore';
import { isDirectViewportGestureActive, isGpuCssTransformActive } from './hooks/gpuSvgTransform';
import { CanvasBackgroundLayer } from './CanvasBackgroundLayer';
import { JapaneseGuidesLayer } from './JapaneseGuidesLayer';
import { AdjacentGlyphsLayer } from './AdjacentGlyphsLayer';
import { GlyphComparisonLayer } from './GlyphComparisonLayer';
import { TraceReferenceLayer } from './TraceReferenceLayer';
import { CanvasRulersLayer } from './CanvasRulersLayer';
import { MetricsGuidesLayer } from './MetricsGuidesLayer';
import { CustomGuidelinesLayer } from './CustomGuidelinesLayer';
import { RulerMeasurementLayer } from './RulerMeasurementLayer';
import { MainGlyphContoursLayer } from './MainGlyphContoursLayer';
import { DraftLayersLayer } from './DraftLayersLayer';
import { AnchorsLayer } from './AnchorsLayer';
import { InteractiveContourHitLayer } from './InteractiveContourHitLayer';
import { TransformBoundingBoxLayer } from './TransformBoundingBoxLayer';
import { BezierNodeControlsLayer } from './BezierNodeControlsLayer';
import { BezierNodeCanvasOverlay } from './BezierNodeCanvasOverlay';
import { ActivePenPreviewLayer } from './ActivePenPreviewLayer';
import { CursorReticleOverlay } from './overlays/CursorReticleOverlay';
import { SmartSnapGuidesLayer } from './SmartSnapGuidesLayer';
import { OpticalCentroidLayer } from './OpticalCentroidLayer';
import { type CanvasSvgStageProps } from './CanvasStageTypes';
import { useCanvasStageEvents } from './useCanvasStageEvents';
import {
  CanvasStageDrawingOverlays,
  SimplifyPreviewOverlay,
} from './CanvasStageActiveOverlays';

export type { CanvasSvgStageProps };

export const CanvasSvgStage: React.FC<CanvasSvgStageProps> = React.memo(({
  canvasGroupRef,
  pan,
  zoom,
  panRef,
  zoomRef,
  upm,
  theme,
  isLight,
  selectionColor,
  inkFillColor,
  getCanvasCursor,
  handlePointerDown,
  handlePointerMove,
  handlePointerUp,
  handlePointerCancel,
  handlePointerLeave,
  handleLostPointerCapture,
  isAnyModalOpen,
  screenToCanvas,
  toolMode,
  generalCrosshairRef,
  drawingReticleRef,
  eraserReticleRef,
  isSpacePressed,
  isPanning,
  gridSettings,
  activeChar,
  selectedUnicode,
  advanceWidth,
  lsb,
  overlaySettings,
  project,
  traceSettings,
  handlePointerDownTraceImage,
  handlePointerDownTraceResize,
  handleResetTracePosition,
  isResizingTrace,
  onTraceImageError,
  customGuidelines,
  isGuideEraserActive,
  lockGuidelines,
  isShapeTool,
  handlePointerDownGuide,
  handleDoubleClickGuide,
  handleDeleteGuideline,
  rulerMeasurement,
  contours,
  contoursRef,
  isOutlineMode,
  selectedContourIds,
  onChangeContours,
  setSelectedContourId,
  setSelectedContourIds,
  selectedContourId,
  selectedNodeId,
  selectedNodeIds,
  setSelectedNodeId,
  setSelectedHandleType,
  nodeDragSessionRef,
  handleInsertNodeOnContour,
  onCommitHistory,
  showCanvasToast,
  handleTransformPointerDown,
  onSetToolMode,
  marqueeSelection,
  activeBrushPathRef,
  stabilizerOverlayRef,
  activeEraserPathRef,
  activeEraserGuideRef,
  eraserSize,
  activeShapeContours,
  shapeStartPoint,
  shapeCurrentPoint,
  rotateDisplayAngle,
  showNodes,
  eraserMode,
  eraserStraightMode = false,
  isEraserStraightDrag = false,
  nodeStyle,
  startNodeOrHandleDrag,
  handleToggleNodeType,
  handleNodePointerDownOnCanvas,
  handleNodeDoubleClickOnCanvas,
  activePenContour,
  penSvgPath,
  penStrokeWidth,
  penCapStyle,
  penMode,
  brushWidth,
  activeSnapGuides,
  isGlyphLocked = false,
  registerChildPointerDown,
  draftLayers,
  simplifyPreviewContours,
  anchors,
  showAnchors = false,
  onChangeAnchors,
  showCentroid = false,
}) => {
  const { preferences } = useUserPreferences();
  const verticalRulerSide = preferences.swapSidebars ? 'right' : 'left';

  const {
    svgRef,
    viewportSize,
    contourSvgMap,
    selContoursBBox,
    isHighDensityNodes,
    handleTryCanvasNodePointerDown,
    handleTryCanvasNodeDoubleClick,
    handleStagePointerEnter,
    handleStageDoubleClick,
  } = useCanvasStageEvents({
    contours,
    contoursRef,
    toolMode,
    selectedContourId,
    selectedContourIds,
    showNodes,
    eraserMode,
    nodeStyle,
    handleNodePointerDownOnCanvas,
    handleNodeDoubleClickOnCanvas,
    gridSettings,
    isSpacePressed,
    isPanning,
    screenToCanvas,
    drawingReticleRef,
    eraserReticleRef,
    generalCrosshairRef,
    isAnyModalOpen,
    zoom,
    zoomRef,
    onSetToolMode,
    setSelectedContourId,
    setSelectedContourIds,
    setSelectedNodeId,
    setSelectedHandleType,
    showCanvasToast,
  });

  return (
    <>
      <svg
        ref={svgRef}
        className="canvas-stage-svg absolute inset-0 w-full h-full touch-none select-none block"
        style={{
          touchAction: 'none',
          WebkitTouchCallout: 'none',
          WebkitUserSelect: 'none',
          userSelect: 'none',
          cursor: getCanvasCursor(),
          // First-paint values for the live-zoom CSS variables; the
          // useLiveZoomCssVars effect keeps them in sync with the store
          // during gestures (see viewportStore.ts).
          [LIVE_INV_ZOOM_CSS_VAR]: String(1 / (zoom > 0 && Number.isFinite(zoom) ? zoom : 1)),
          [LIVE_ZOOM_CSS_VAR]: String(zoom > 0 && Number.isFinite(zoom) ? zoom : 1),
        } as React.CSSProperties}
        onPointerDown={handlePointerDown}
        onPointerEnter={handleStagePointerEnter}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={handlePointerLeave}
        onLostPointerCapture={handleLostPointerCapture}
        onDoubleClick={handleStageDoubleClick}
      >
        <g
          ref={canvasGroupRef}
          // Render from React state while a GPU CSS transform carries the delta
          // on <svg>, or from viewport refs when a direct-<g> pan (wheel / hand)
          // is active ahead of React state so unrelated re-renders never snap back.
          transform={
            !isGpuCssTransformActive() &&
            (isDirectViewportGestureActive() || isPanning) &&
            panRef?.current &&
            zoomRef?.current
              ? `translate(${panRef.current.x}, ${panRef.current.y}) scale(${zoomRef.current})`
              : `translate(${pan.x}, ${pan.y}) scale(${zoom})`
          }
        >
          {/* 1. Base Canvas Background & Grid */}
          <CanvasBackgroundLayer
            isLight={isLight}
            theme={theme}
            showGrid={!!gridSettings.showGrid}
            gridSize={gridSettings.gridSize || DEFAULT_GRID_SIZE}
            gridOpacity={gridSettings.gridOpacity ?? DEFAULT_GRID_OPACITY}
            unitsPerEm={upm}
          />

          {/* 2. Japanese Calligraphy / Layout Guides */}
          <JapaneseGuidesLayer
            guideType={gridSettings.japaneseGuide}
            verticalGuide={gridSettings.verticalGuide}
            showBodyFrame={gridSettings.showBodyFrame !== false}
            showKanaFrame={gridSettings.showKanaFrame !== false}
            isLight={isLight}
            theme={theme}
            activeChar={activeChar}
            gridOpacity={gridSettings.gridOpacity ?? DEFAULT_GRID_OPACITY}
            unitsPerEm={upm}
          />

          {/* 3. Adjacent Character Context Boxes */}
          <AdjacentGlyphsLayer
            isLight={isLight}
            theme={theme}
            advanceWidth={advanceWidth}
            unitsPerEm={upm}
          />

          {/* 3.5 Glyph Overlay Comparison Layer */}
          <GlyphComparisonLayer
            overlaySettings={overlaySettings}
            project={project}
            isLight={isLight}
            activeChar={activeChar}
            activeUnicode={selectedUnicode}
            unitsPerEm={upm}
          />

          {/* 4. Trace Reference Image / Char Template Layer */}
          {traceSettings && (
            <TraceReferenceLayer
              traceSettings={traceSettings}
              isLight={isLight}
              activeChar={activeChar || ''}
              selectedUnicode={selectedUnicode != null ? String(selectedUnicode) : undefined}
              toolMode={toolMode}
              unitsPerEm={upm}
              ascender={project?.metadata?.ascender}
              advanceWidth={advanceWidth}
              onPointerDownImage={handlePointerDownTraceImage}
              onPointerDownResize={handlePointerDownTraceResize}
              onDoubleClickReset={handleResetTracePosition}
              isResizing={isResizingTrace}
              onTraceImageError={onTraceImageError}
              selectionColor={selectionColor}
            />
          )}

          {/* 6. Typography Metrics Guidelines */}
          <MetricsGuidesLayer
            showMetrics={gridSettings.showMetrics !== false}
            lsb={lsb}
            advanceWidth={advanceWidth}
            activeChar={activeChar}
            isLight={isLight}
            theme={theme}
            showVerticalCenter={gridSettings.showVerticalCenter !== false}
            suppressCenterLine={Boolean(
              (gridSettings.japaneseGuide &&
                ['cross', 'tian', 'sixteen', 'mi'].includes(gridSettings.japaneseGuide)) ||
                (gridSettings.verticalGuide &&
                  ['center', 'quarters', 'eighths'].includes(gridSettings.verticalGuide))
            )}
            gridOpacity={gridSettings.gridOpacity ?? DEFAULT_GRID_OPACITY}
            unitsPerEm={upm}
            ascender={project?.metadata?.ascender}
            descender={project?.metadata?.descender}
            capHeight={project?.metadata?.capHeight}
            xHeight={project?.metadata?.xHeight}
          />

          {/* 7. User Custom Guidelines */}
          <CustomGuidelinesLayer
            customGuidelines={customGuidelines}
            unitsPerEm={upm}
            locked={
              (!isGuideEraserActive && lockGuidelines) ||
              toolMode === 'brush' ||
              toolMode === 'pen' ||
              toolMode === 'eraser' ||
              toolMode === 'fill' ||
              isShapeTool
            }
            interactive={isGuideEraserActive || (!lockGuidelines && (toolMode === 'select' || toolMode === 'ruler'))}
            isGuideEraserActive={isGuideEraserActive}
            onPointerDownGuide={handlePointerDownGuide}
            onDoubleClickGuide={handleDoubleClickGuide}
            onDeleteGuide={handleDeleteGuideline}
          />

          {/* 8. Interactive Measurement Tool Overlay */}
          {toolMode === 'ruler' && Boolean(rulerMeasurement) && (
            <RulerMeasurementLayer
              rulerMeasurement={rulerMeasurement!}
            />
          )}

          {/* 8.5 Multi-Draft Vector Layers (rendered under main contours) */}
          <DraftLayersLayer draftLayers={draftLayers} isLight={isLight} />

          {/* 9. Main Glyph Vector Contours */}
          <g opacity={simplifyPreviewContours ? 0.28 : 1}>
            <MainGlyphContoursLayer
              contours={contours}
              isLight={isLight}
              theme={theme}
              outlineOnly={isOutlineMode}
            />
          </g>

          {/* Live Simplification Preview Overlay */}
          <SimplifyPreviewOverlay
            simplifyPreviewContours={simplifyPreviewContours}
            isLight={isLight}
            zoom={zoom}
          />

          {/* Interactive Contour Hit & Selection Strokes */}
          <InteractiveContourHitLayer
            contours={contours}
            contoursRef={contoursRef}
            selectedContourIds={selectedContourIds}
            contourSvgMap={contourSvgMap}
            selectionColor={selectionColor}
            toolMode={toolMode}
            screenToCanvas={screenToCanvas}
            onChangeContours={onChangeContours}
            setSelectedContourId={setSelectedContourId}
            setSelectedContourIds={setSelectedContourIds}
            setSelectedNodeId={setSelectedNodeId}
            setSelectedHandleType={setSelectedHandleType}
            nodeDragSessionRef={nodeDragSessionRef}
            handleInsertNodeOnContour={handleInsertNodeOnContour}
            onCommitHistory={onCommitHistory}
            showCanvasToast={showCanvasToast}
            handleTransformPointerDown={handleTransformPointerDown}
            onSetToolMode={onSetToolMode}
            isGlyphLocked={isGlyphLocked}
            registerChildPointerDown={registerChildPointerDown}
            onTryNodePointerDown={handleTryCanvasNodePointerDown}
            onTryNodeDoubleClick={handleTryCanvasNodeDoubleClick}
          />

          <CanvasStageDrawingOverlays
            marqueeSelection={marqueeSelection}
            selectionColor={selectionColor}
            zoom={zoom}
            activeBrushPathRef={activeBrushPathRef}
            isOutlineMode={isOutlineMode}
            inkFillColor={inkFillColor}
            isLight={isLight}
            stabilizerOverlayRef={stabilizerOverlayRef}
            activeEraserPathRef={activeEraserPathRef}
            activeEraserGuideRef={activeEraserGuideRef}
            eraserSize={eraserSize}
            eraserMode={eraserMode}
            eraserStraightMode={eraserStraightMode}
            isEraserStraightDrag={isEraserStraightDrag}
            isShapeTool={isShapeTool}
            activeShapeContours={activeShapeContours}
            toolMode={toolMode}
            shapeStartPoint={shapeStartPoint}
            shapeCurrentPoint={shapeCurrentPoint}
          />

          {/* Selected Contour Highlight & Interactive Bounding Box Transform UI */}
          <TransformBoundingBoxLayer
            toolMode={toolMode}
            selectedContourIds={selectedContourIds}
            selContoursBBox={selContoursBBox}
            selectionColor={selectionColor}
            selectedContoursSvgPath={null}
            rotateDisplayAngle={rotateDisplayAngle}
            handleTransformPointerDown={handleTransformPointerDown}
            isGlyphLocked={isGlyphLocked}
          />

          {/* Bezier Nodes & Control Handles */}
          <BezierNodeControlsLayer
            showNodes={showNodes}
            toolMode={toolMode}
            eraserMode={eraserMode}
            contours={contours}
            selectedContourId={selectedContourId}
            selectedContourIds={selectedContourIds}
            selectedNodeId={selectedNodeId}
            selectedNodeIds={selectedNodeIds}
            contourSvgMap={contourSvgMap}
            nodeStyle={nodeStyle}
            isLight={isLight}
            eraserSize={eraserSize}
            startNodeOrHandleDrag={startNodeOrHandleDrag}
            handleToggleNodeType={handleToggleNodeType}
            isGlyphLocked={isGlyphLocked}
            forceCanvasMode={isHighDensityNodes}
          />

          {/* Active Pen Contour Path & Rubber-band */}
          {activePenContour && (
            <ActivePenPreviewLayer
              activePenContour={activePenContour}
              penSvgPath={penSvgPath}
              penStrokeWidth={penStrokeWidth}
              penCapStyle={penCapStyle}
              selectionColor={selectionColor}
              penMode={penMode}
            />
          )}

          {/* High-Contrast Cursor Crosshair & Drawing Reticles */}
          <CursorReticleOverlay
            gridSettings={gridSettings}
            toolMode={toolMode}
            selectionColor={selectionColor}
            generalCrosshairRef={generalCrosshairRef}
            drawingReticleRef={drawingReticleRef}
            eraserReticleRef={eraserReticleRef}
            brushWidth={brushWidth}
            eraserMode={eraserMode}
            eraserSize={eraserSize}
            eraserStraightMode={eraserStraightMode}
          />

          {/* Active Smart Snap Guidelines */}
          <SmartSnapGuidesLayer
            activeSnapGuides={activeSnapGuides}
            selectionColor={selectionColor}
            unitsPerEm={upm}
          />

          {/* Glyph Anchors (mark / mkmk) Overlay & Drag Handles */}
          <AnchorsLayer
            anchors={anchors}
            showAnchors={showAnchors}
            isLight={isLight}
            isGlyphLocked={isGlyphLocked}
            screenToCanvas={screenToCanvas}
            onChangeAnchors={onChangeAnchors}
            onCommitHistory={onCommitHistory}
            registerChildPointerDown={registerChildPointerDown}
            showCanvasToast={showCanvasToast}
          />

          {/* Optical Area Centroid (Visual Center of Gravity) Crosshair */}
          <OpticalCentroidLayer
            contours={contours}
            unitsPerEm={upm}
            visible={showCentroid}
            isLight={isLight}
          />
        </g>
      </svg>

      {/* High-density Bezier nodes & handles rendered onto a hardware-accelerated 2D canvas */}
      <BezierNodeCanvasOverlay
        enabled={isHighDensityNodes}
        width={viewportSize.width}
        height={viewportSize.height}
        zoom={zoom}
        pan={pan}
        contours={contours}
        toolMode={toolMode}
        eraserMode={eraserMode}
        eraserSize={eraserSize}
        selectedContourId={selectedContourId}
        selectedContourIds={selectedContourIds}
        selectedNodeId={selectedNodeId}
        selectedNodeIds={selectedNodeIds}
        nodeStyle={nodeStyle}
        isLight={isLight}
      />

      {/* Top & Left Ruler Scales — in a dedicated pointer-events-none sibling
          SVG so CSS GPU compositing transforms on the main vector SVG never
          move or scale the fixed viewport edge rulers. */}
      {gridSettings.showRulers !== false && (
        <svg
          className="pointer-events-none absolute inset-0 w-full h-full block"
          aria-hidden="true"
        >
          <CanvasRulersLayer
            showRulers={true}
            isLight={isLight}
            theme={theme}
            unitsPerEm={upm}
            width={viewportSize.width}
            height={viewportSize.height}
            verticalRulerSide={verticalRulerSide}
          />
        </svg>
      )}
    </>
  );
});
