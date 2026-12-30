import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_GRID_OPACITY, DEFAULT_GRID_SIZE } from '../../utils/gridDefaults';
import {
  PathContour,
  BezierNode,
  Point,
  ToolMode,
  TraceSettings,
  GridSettings,
  SnapGuideLine,
  CustomGuideline,
  GlyphOverlaySettings,
  FontProject,
  RulerMeasurement,
  DraftLayer,
  GlyphAnchor,
} from '../../types';
import { ThemeMode } from '../../utils/theme';
import { useUserPreferences } from '../../contexts/UserPreferencesContext';
import {
  contoursToSvgPath,
  getContourSvgPath,
  getContoursBoundingBox,
  isPointNearContour,
} from '../../utils/path';
import {
  getLiveViewport,
  useLiveZoomCssVars,
  liveInvZoomCalc,
  LIVE_INV_ZOOM_CSS_VAR,
  LIVE_ZOOM_CSS_VAR,
} from './viewportStore';
import { isDirectViewportGestureActive, isGpuCssTransformActive } from './hooks/gpuSvgTransform';
import { CanvasBackgroundLayer } from './CanvasBackgroundLayer';
import { JapaneseGuidesLayer } from './JapaneseGuidesLayer';
import { AdjacentGlyphsLayer } from './AdjacentGlyphsLayer';
import { GlyphComparisonLayer } from './GlyphComparisonLayer';
import { TraceReferenceLayer, TraceResizeHandle } from './TraceReferenceLayer';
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
import {
  BezierNodeCanvasOverlay,
  HIGH_DENSITY_NODE_THRESHOLD,
  countVisibleBezierNodes,
} from './BezierNodeCanvasOverlay';
import { ActivePenPreviewLayer } from './ActivePenPreviewLayer';
import { CursorReticleOverlay } from './overlays/CursorReticleOverlay';
import { SmartSnapGuidesLayer } from './SmartSnapGuidesLayer';
import { OpticalCentroidLayer } from './OpticalCentroidLayer';
import type { NodeDragSession } from '../../hooks/useNodeEditing';
import type { TransformHandleType } from './hooks/useTransformSession';

export interface CanvasSvgStageProps {
  canvasGroupRef: React.RefObject<SVGGElement | null>;
  pan: Point;
  zoom: number;
  panRef?: React.RefObject<Point>;
  zoomRef?: React.RefObject<number>;
  upm: number;
  theme: ThemeMode;
  isLight: boolean;
  selectionColor: string;
  inkFillColor: string;
  getCanvasCursor: () => string;
  handlePointerDown: (e: React.PointerEvent<SVGSVGElement>) => void;
  handlePointerMove: (e: React.PointerEvent<SVGSVGElement>) => void;
  handlePointerUp: (e: React.PointerEvent<SVGSVGElement>) => void;
  handlePointerCancel: (e: React.PointerEvent<SVGSVGElement>) => void;
  handlePointerLeave: () => void;
  handleLostPointerCapture: (e?: React.PointerEvent<SVGSVGElement>) => void;
  isAnyModalOpen: boolean;
  screenToCanvas: (x: number, y: number) => Point;
  toolMode: ToolMode;
  generalCrosshairRef?: React.RefObject<SVGGElement | null>;
  drawingReticleRef: React.RefObject<SVGGElement | null>;
  eraserReticleRef: React.RefObject<SVGGElement | null>;
  isSpacePressed: boolean;
  isPanning: boolean;
  gridSettings: GridSettings;
  activeChar?: string;
  selectedUnicode?: number;
  advanceWidth: number;
  lsb: number;
  overlaySettings?: GlyphOverlaySettings;
  project?: FontProject;
  traceSettings?: TraceSettings;
  handlePointerDownTraceImage: (e: React.PointerEvent) => void;
  handlePointerDownTraceResize: (e: React.PointerEvent, handle: TraceResizeHandle) => void;
  handleResetTracePosition: () => void;
  isResizingTrace: boolean;
  onTraceImageError?: () => void;
  customGuidelines: CustomGuideline[];
  isGuideEraserActive: boolean;
  lockGuidelines: boolean;
  isShapeTool: boolean;
  handlePointerDownGuide: (e: React.PointerEvent, guideId: string) => void;
  handleDoubleClickGuide: (e: React.MouseEvent, guideId: string) => void;
  handleDeleteGuideline: (id: string) => void;
  rulerMeasurement: RulerMeasurement | null;
  handleDrawRulerAsStroke: () => void;
  handleConvertRulerToGuideline: () => void;
  setRulerMeasurement: React.Dispatch<React.SetStateAction<RulerMeasurement | null>>;
  contours: PathContour[];
  contoursRef?: React.MutableRefObject<PathContour[]>;
  isOutlineMode: boolean;
  selectedContourIds: string[];
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  setSelectedContourId: (id: string | null) => void;
  setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
  selectedContourId: string | null;
  selectedNodeId: string | null;
  selectedNodeIds?: string[];
  setSelectedNodeId: (id: string | null) => void;
  selectedHandleType: 'node' | 'handleIn' | 'handleOut' | null;
  setSelectedHandleType: (type: 'node' | 'handleIn' | 'handleOut' | null) => void;
  nodeDragSessionRef: React.MutableRefObject<NodeDragSession | null>;
  handleInsertNodeOnContour?: (e: React.PointerEvent, contour: PathContour) => boolean;
  onCommitHistory?: () => void;
  showCanvasToast: (msg: string, sub?: string) => void;
  handleTransformPointerDown: (
    e: React.PointerEvent,
    handle: TransformHandleType,
    overrideTargetIds?: string[]
  ) => void;
  onSetToolMode?: (mode: ToolMode) => void;
  marqueeSelection: { start: Point; current: Point } | null;
  activeBrushPathRef: React.RefObject<SVGPathElement | null>;
  stabilizerOverlayRef?: React.RefObject<SVGGElement | null>;
  activeEraserPathRef: React.RefObject<SVGPathElement | null>;
  activeEraserGuideRef?: React.RefObject<SVGPathElement | null>;
  eraserSize: number;
  activeShapeContours: PathContour[];
  shapeStartPoint?: Point | null;
  shapeCurrentPoint?: Point | null;
  rotateDisplayAngle: number | null;
  showNodes: boolean;
  eraserMode: 'stroke' | 'cut' | 'all' | 'node';
  eraserStraightMode?: boolean;
  // True while the in-progress cut drag is straight (toggle ON, or Shift held
  // during the drag). Drives the preview line caps; see useCanvasEraser.
  isEraserStraightDrag?: boolean;
  nodeStyle: 'clean' | 'full' | 'selected_only';
  startNodeOrHandleDrag: (
    e: React.PointerEvent,
    contour: PathContour,
    node: BezierNode,
    handleType: 'node' | 'handleIn' | 'handleOut'
  ) => void;
  handleToggleNodeType: (contourId: string, nodeId: string) => void;
  handleNodePointerDownOnCanvas?: (
    pos: Point,
    e: React.PointerEvent,
    options?: { skipDeselectOnMiss?: boolean }
  ) => boolean;
  handleNodeDoubleClickOnCanvas?: (pos: Point, e?: React.MouseEvent) => boolean;
  activePenContour: PathContour | null;
  penSvgPath: string;
  penStrokeWidth: number;
  penCapStyle: 'round' | 'butt' | 'square';
  penMode?: 'bezier' | 'corner' | 'spiro';
  brushWidth: number;
  activeSnapGuides: SnapGuideLine[];
  isGlyphLocked?: boolean;
  registerChildPointerDown?: (e: React.PointerEvent) => boolean;
  draftLayers?: DraftLayer[];
  simplifyPreviewContours?: PathContour[] | null;
  anchors?: GlyphAnchor[];
  showAnchors?: boolean;
  onChangeAnchors?: (anchors: GlyphAnchor[], options?: { skipHistory?: boolean }) => void;
  showCentroid?: boolean;
}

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
  // Per-contour path strings, cached by contour object identity (see
  // getContourSvgPath in utils/path/svg.ts): a drag frame hands out a
  // new contours array, but unchanged contours keep their identity, so
  // this map rebuilds without any per-coordinate formatting. The old
  // content-keyed lookup rebuilt its key from every coordinate
  // (toFixed per node) on every frame.
  const contourSvgMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of contours) {
      map.set(c.id, getContourSvgPath(c));
    }
    return map;
  }, [contours]);

  // Stable callbacks for memoized layers: inline arrows here would create a
  // new reference on every stage render and defeat the layers' React.memo.
  const selContours = useMemo(
    () =>
      toolMode === 'select' && selectedContourIds.length > 0
        ? contours.filter((c) => selectedContourIds.includes(c.id) && c.nodes.length > 0)
        : [],
    [toolMode, contours, selectedContourIds]
  );

  const selContoursBBox = useMemo(
    () => (selContours.length > 0 ? getContoursBoundingBox(selContours) : null),
    [selContours]
  );

  const isHighDensityNodes = useMemo(
    () =>
      countVisibleBezierNodes(contours, {
        showNodes,
        toolMode,
        eraserMode,
        nodeStyle,
        selectedContourId,
        selectedContourIds,
      }) > HIGH_DENSITY_NODE_THRESHOLD,
    [contours, showNodes, toolMode, eraserMode, nodeStyle, selectedContourId, selectedContourIds]
  );

  const handleTryCanvasNodePointerDown = useMemo(
    () =>
      isHighDensityNodes && handleNodePointerDownOnCanvas
        ? (pos: Point, e: React.PointerEvent) =>
            handleNodePointerDownOnCanvas(pos, e, { skipDeselectOnMiss: true })
        : undefined,
    [isHighDensityNodes, handleNodePointerDownOnCanvas]
  );

  const handleTryCanvasNodeDoubleClick = useMemo(
    () =>
      isHighDensityNodes && handleNodeDoubleClickOnCanvas
        ? handleNodeDoubleClickOnCanvas
        : undefined,
    [isHighDensityNodes, handleNodeDoubleClickOnCanvas]
  );

  // Viewport size for the rulers, which live outside the panning/zooming
  // <g> below so they stay fixed at the top and left edges of the screen.
  const svgRef = useRef<SVGSVGElement | null>(null);
  // Keep the live-zoom CSS variables in sync on the <svg> so layers that
  // size themselves in constant screen pixels (grid fade, guide labels,
  // hit strokes) track wheel/pinch gestures without re-rendering.
  useLiveZoomCssVars(svgRef);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    // Measure the clipped container rather than the <svg> itself so GPU
    // overscan expansion during zoom-out gestures never alters ruler bounds.
    const target = el.parentElement ?? el;
    const update = () => {
      const width = target.clientWidth;
      const height = target.clientHeight;
      setViewportSize((prev) =>
        prev.width === width && prev.height === height ? prev : { width, height }
      );
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    let rafId: number | null = null;
    const scheduleUpdate = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        update();
      });
    };
    const observer = new ResizeObserver(scheduleUpdate);
    observer.observe(target);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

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
      onPointerEnter={(e) => {
        if (!gridSettings.showCursorCrosshair || isSpacePressed || isPanning) return;
        const pos = screenToCanvas(e.clientX, e.clientY);
        if (toolMode === 'brush' && drawingReticleRef.current) {
          drawingReticleRef.current.setAttribute('transform', `translate(${pos.x}, ${pos.y})`);
          drawingReticleRef.current.style.display = '';
        } else if (toolMode === 'eraser' && eraserReticleRef.current) {
          eraserReticleRef.current.setAttribute('transform', `translate(${pos.x}, ${pos.y})`);
          eraserReticleRef.current.style.display = '';
        } else if (
          generalCrosshairRef?.current &&
          toolMode !== 'brush' &&
          toolMode !== 'eraser' &&
          toolMode !== 'hand' &&
          toolMode !== 'trace_adjust'
        ) {
          generalCrosshairRef.current.setAttribute('transform', `translate(${pos.x}, ${pos.y})`);
          generalCrosshairRef.current.style.display = '';
        }
      }}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onPointerLeave={handlePointerLeave}
      onLostPointerCapture={handleLostPointerCapture}
      onDoubleClick={(e) => {
        if (isAnyModalOpen || e.button !== 0) return;
        if (toolMode === 'node') {
          if (isHighDensityNodes && handleNodeDoubleClickOnCanvas) {
            const clickPos = screenToCanvas(e.clientX, e.clientY);
            if (handleNodeDoubleClickOnCanvas(clickPos, e)) {
              e.stopPropagation();
            }
          }
          return;
        }
        if (toolMode !== 'select') return;
        const clickPos = screenToCanvas(e.clientX, e.clientY);
        const currentZoom = zoomRef?.current || getLiveViewport()?.zoom || zoom || 1;
        const safeDblZoom = Math.max(0.1, currentZoom);
        const hitDist = 12 / safeDblZoom;
        const liveContours = contoursRef?.current || contours;
        let hitContour = undefined;
        for (let i = liveContours.length - 1; i >= 0; i--) {
          if (isPointNearContour(clickPos, liveContours[i], hitDist)) {
            hitContour = liveContours[i];
            break;
          }
        }
        if (hitContour) {
          if (onSetToolMode) {
            onSetToolMode('node');
          }
          setSelectedContourId(hitContour.id);
          setSelectedContourIds([hitContour.id]);
          setSelectedNodeId(null);
          setSelectedHandleType(null);
          showCanvasToast('ノード編集モードに切り替えました', 'アンカーポイントとハンドルを直接編集できます');
        }
      }}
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
        {simplifyPreviewContours && simplifyPreviewContours.length > 0 && (
          <g id="simplify-preview-overlay" className="pointer-events-none select-none">
            {simplifyPreviewContours.map((contour) => {
              const d = getContourSvgPath(contour);
              if (!d) return null;
              return (
                <g key={`simplify-preview-${contour.id}`}>
                  <path
                    d={d}
                    fill="none"
                    stroke={isLight ? '#0284c7' : '#38bdf8'}
                    strokeWidth={2}
                    strokeDasharray="6 3"
                    vectorEffect="non-scaling-stroke"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {contour.nodes.map((node) => (
                    <circle
                      key={`simplify-pt-${node.id}`}
                      cx={node.x}
                      cy={node.y}
                      r={3.2 / Math.max(0.25, zoom)}
                      fill={isLight ? '#0284c7' : '#38bdf8'}
                      stroke="#ffffff"
                      strokeWidth={1 / Math.max(0.25, zoom)}
                    />
                  ))}
                </g>
              );
            })}
          </g>
        )}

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

        {/* Marquee Selection Box */}
        {marqueeSelection && (
          <rect
            x={Math.min(marqueeSelection.start.x, marqueeSelection.current.x)}
            y={Math.min(marqueeSelection.start.y, marqueeSelection.current.y)}
            width={Math.abs(marqueeSelection.current.x - marqueeSelection.start.x)}
            height={Math.abs(marqueeSelection.current.y - marqueeSelection.start.y)}
            fill="rgba(16, 185, 129, 0.14)"
            stroke={selectionColor}
            strokeWidth={1.5 / Math.max(0.1, zoom)}
            strokeDasharray="4 2"
            pointerEvents="none"
          />
        )}

        {/* Active Brush Stroke in-progress */}
        <path
          ref={activeBrushPathRef}
          d=""
          fill={isOutlineMode ? 'none' : inkFillColor}
          stroke={isOutlineMode ? (isLight ? '#0284c7' : '#38bdf8') : 'none'}
          strokeWidth={isOutlineMode ? 1.5 : 0}
          vectorEffect={isOutlineMode ? 'non-scaling-stroke' : undefined}
          fillRule="nonzero"
          pointerEvents="none"
        />

        {/* Pulled-String Brush Stabilizer Tether Overlay (DOM-driven) */}
        {stabilizerOverlayRef && (
          <g
            ref={stabilizerOverlayRef}
            style={{ display: 'none' }}
            pointerEvents="none"
            aria-hidden="true"
          >
            <circle
              data-role="ring"
              cx={0}
              cy={0}
              r={0}
              fill="none"
              stroke={isLight ? '#059669' : '#34d399'}
              strokeOpacity={0.45}
            />
            <line
              data-role="line"
              x1={0}
              y1={0}
              x2={0}
              y2={0}
              stroke={isLight ? '#d97706' : '#fbbf24'}
              strokeLinecap="round"
            />
            <circle
              data-role="dot"
              cx={0}
              cy={0}
              r={0}
              fill={isLight ? '#059669' : '#34d399'}
            />
            <circle
              data-role="cursor"
              cx={0}
              cy={0}
              r={0}
              fill={isLight ? '#d97706' : '#fbbf24'}
            />
          </g>
        )}

        {/* Active Cut Eraser Stroke in-progress */}
        <path
          ref={activeEraserPathRef}
          d=""
          fill="none"
          stroke="#f43f5e"
          strokeWidth={Math.max(4, eraserSize)}
          strokeLinecap={eraserMode === 'cut' && (eraserStraightMode || isEraserStraightDrag) ? 'butt' : 'round'}
          strokeLinejoin={eraserMode === 'cut' && (eraserStraightMode || isEraserStraightDrag) ? 'miter' : 'round'}
          strokeOpacity={0.65}
          pointerEvents="none"
        />
        {activeEraserGuideRef && (
          <path
            ref={activeEraserGuideRef}
            d=""
            fill="none"
            stroke="#ffffff"
            strokeWidth={1.25}
            vectorEffect="non-scaling-stroke"
            strokeDasharray="4 3"
            strokeOpacity={0.95}
            pointerEvents="none"
          />
        )}

        {/* Active Shape in-progress */}
        {isShapeTool && activeShapeContours.length > 0 && (() => {
          const previewBox = getContoursBoundingBox(activeShapeContours);
          let dimLabel = '';
          if (toolMode === 'line' && shapeStartPoint && shapeCurrentPoint) {
            const dx = shapeCurrentPoint.x - shapeStartPoint.x;
            const dy = shapeCurrentPoint.y - shapeStartPoint.y;
            const len = Math.round(Math.hypot(dx, dy));
            const deg = Math.round(((Math.atan2(dy, dx) * 180) / Math.PI) * 10) / 10;
            dimLabel = `L:${len}  ${deg}°`;
          } else {
            dimLabel = `${Math.round(previewBox.width)} × ${Math.round(previewBox.height)}`;
          }
          const badgeW = Math.max(82, dimLabel.length * 7.2 + 16);
          return (
            <g pointerEvents="none">
              <path
                d={contoursToSvgPath(activeShapeContours)}
                fill={isOutlineMode ? 'none' : selectionColor}
                fillOpacity={isOutlineMode ? 0 : 0.22}
                stroke={selectionColor}
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
                fillRule="evenodd"
              />
              <g transform={`translate(${previewBox.centerX}, ${previewBox.minY})`}>
                <g style={{ transform: `translate(0px, ${liveInvZoomCalc(-14)})` }}>
                  <g className="fcs-live-scale">
                    <rect
                      x={-badgeW / 2}
                      y={-11}
                      width={badgeW}
                      height={20}
                      rx={6}
                      fill={selectionColor}
                      stroke="#ffffff"
                      strokeWidth={1.25}
                      vectorEffect="non-scaling-stroke"
                    />
                  </g>
                  <text
                    x={0}
                    y={-1}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="#ffffff"
                    style={{ fontSize: liveInvZoomCalc(11) }}
                    fontWeight="bold"
                    fontFamily="ui-monospace, SFMono-Regular, monospace"
                  >
                    {dimLabel}
                  </text>
                </g>
              </g>
            </g>
          );
        })()}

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
