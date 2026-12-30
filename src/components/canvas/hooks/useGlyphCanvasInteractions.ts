import React, { useState, useRef, useCallback } from 'react';
import type {
  CustomGuideline,
  GridSettings,
  PathContour,
  Point,
  RulerMeasurement,
  SnapGuideLine,
  SnapMetrics,
  SpiroPointType,
  StrokePoint,
  ToolMode,
  TraceSettings,
} from '../../../types';
import type { NodeDragSession } from '../../../hooks/useNodeEditing';
import { setPenMousePos, resetPenInteractionMeta } from '../penMouseStore';
import { useCanvasPointerDispatcher } from './useCanvasPointerDispatcher';
import { useCanvasCursorAndMenu } from './useCanvasCursorAndMenu';
import { useToolModeCleanup, type TouchLoupeState } from './useToolModeCleanup';
import { useCanvasNativeGestures } from './useCanvasNativeGestures';
import { useCanvasShortcuts } from './useCanvasShortcuts';
import type { TransformSessionData } from './useTransformSession';

export interface UseGlyphCanvasInteractionsOptions {
  zoom: number;
  pan: { x: number; y: number };
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  setPan: React.Dispatch<React.SetStateAction<{ x: number; y: number }>>;
  zoomRef: React.MutableRefObject<number>;
  panRef: React.MutableRefObject<Point>;
  screenToCanvas: (clientX: number, clientY: number) => Point;
  resetView: (mode?: 'fit' | '100%' | 'width') => void;
  handleZoomStep: (factor: number) => void;
  containerRef: React.RefObject<HTMLDivElement | null>;
  canvasGroupRef: React.RefObject<SVGGElement | null>;
  getContainerRectFast: () => { left: number; top: number; width: number; height: number } | null;
  invalidateContainerRect: () => void;
  upm: number;
  clampPan: (p: Point, z: number) => Point;
  isSpacePressed: boolean;
  setIsSpacePressed: (pressed: boolean) => void;
  isPanning: boolean;
  setIsPanning: React.Dispatch<React.SetStateAction<boolean>>;
  panStartRef: React.MutableRefObject<Point>;
  toolMode: ToolMode;
  isShapeTool: boolean;
  eraserMode: 'stroke' | 'node' | 'cut';
  penMode: 'bezier' | 'corner' | 'spiro';
  spiroPointType: SpiroPointType;
  palmRejectionMode: 'auto' | 'strict_pen_only' | 'off';
  isStylusActive: boolean;
  setIsStylusActive: (active: boolean) => void;
  setLiveStylusPressure: (pressure: number) => void;
  selectedUnicode: number;
  activeIvsKey: string | null;
  effectiveIsAnyModalOpen: boolean;
  isAnyModalOpenRef: React.MutableRefObject<boolean>;
  longPressDelayMs?: number;
  registerChildPointerDownRef: React.MutableRefObject<((e: React.PointerEvent) => boolean) | null>;
  explicitlyReleasedPointersRef: React.MutableRefObject<Map<number, number>>;
  toolModeRef: React.MutableRefObject<ToolMode>;
  traceEnabledRef: React.MutableRefObject<boolean>;
  brushWidth: number;
  brushWidthRef: React.MutableRefObject<number>;
  eraserSizeRef: React.MutableRefObject<number>;
  eraserModeRef: React.MutableRefObject<'stroke' | 'cut' | 'node'>;
  onChangeBrushWidth?: (w: number) => void;
  onAdjustBrushSize?: (delta: number) => void;
  onChangeBrushWidthRef: React.MutableRefObject<((w: number) => void) | undefined>;
  onChangeTraceSettings?: React.Dispatch<React.SetStateAction<TraceSettings>>;
  onChangeTraceSettingsRef: React.MutableRefObject<React.Dispatch<React.SetStateAction<TraceSettings>> | undefined>;
  setEraserSize: React.Dispatch<React.SetStateAction<number>>;
  contours: PathContour[];
  contoursRef: React.MutableRefObject<PathContour[]>;
  selectedContourIds: string[];
  setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
  selectedContourId: string | null;
  setSelectedContourId: React.Dispatch<React.SetStateAction<string | null>>;
  selectedNodeId: string | null;
  setSelectedNodeId: React.Dispatch<React.SetStateAction<string | null>>;
  selectedNodeIds: string[];
  setSelectedNodeIds: React.Dispatch<React.SetStateAction<string[]>>;
  selectedHandleType: 'handleIn' | 'handleOut' | 'node' | null;
  setSelectedHandleType: React.Dispatch<React.SetStateAction<'handleIn' | 'handleOut' | 'node' | null>>;
  marqueeSelection: { start: Point; current: Point } | null;
  setMarqueeSelection: React.Dispatch<React.SetStateAction<{ start: Point; current: Point } | null>>;
  setTouchLoupeState: React.Dispatch<React.SetStateAction<TouchLoupeState>>;
  showTouchLoupe: boolean;
  showNodes: boolean;
  nodeStyle: 'full' | 'clean' | 'selected_only';
  stageLsb: number;
  stageAdvanceWidth: number;
  handleMetricsDragChangeLsb: (val: number, options?: { skipHistory?: boolean }) => void;
  handleMetricsDragChangeAdvanceWidth: (val: number, options?: { skipHistory?: boolean }) => void;
  handleCommitMetricsDrag: () => void;
  handleCancelMetricsDrag: (hadCommittedHistory: boolean) => void;
  draggingMetric: 'lsb' | 'rsb' | null;
  handleSetDraggingMetric: React.Dispatch<React.SetStateAction<'lsb' | 'rsb' | null>>;
  handleBrushPointerDown: (e: React.PointerEvent<SVGSVGElement>, pos: Point) => void;
  handleBrushPointerMove: (e: React.PointerEvent<SVGSVGElement>) => boolean;
  handleBrushPointerUp: (e: React.PointerEvent<SVGSVGElement>) => boolean;
  resetBrushDrawing: (options?: { clearLastPoint?: boolean }) => void;
  finalizeBrushDrawing: () => boolean;
  brushStrokePointsRef: React.MutableRefObject<StrokePoint[]>;
  activeBrushPathRef: React.RefObject<SVGPathElement | null>;
  activeBrushSvgDRef: React.MutableRefObject<string>;
  handleNodePointerDownOnCanvas: (
    pos: Point,
    e: React.PointerEvent<SVGSVGElement>,
    options?: { skipDeselectOnMiss?: boolean }
  ) => boolean;
  handleNodeDragMove: (e: React.PointerEvent<SVGSVGElement>, pos: Point) => boolean;
  handleNodeDragEnd: () => boolean;
  handleNodeDragCancel: () => boolean;
  nodeDragSessionRef: React.MutableRefObject<NodeDragSession | null>;
  shapeStartPoint: Point | null;
  handleShapePointerDown: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => void;
  handleShapePointerMove: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => void;
  handleShapePointerUp: (e: React.PointerEvent<SVGSVGElement>) => boolean;
  setShapeStartPoint: (p: Point | null) => void;
  setShapeCurrentPoint: (p: Point | null) => void;
  resetShapeCreation: () => void;
  isErasingRef: React.MutableRefObject<boolean>;
  lastErasePosRef: React.MutableRefObject<Point | null>;
  handleEraserPointerDown: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => boolean;
  handleEraserPointerMove: (pos: Point, e?: React.PointerEvent<SVGSVGElement>) => void;
  handleEraserPointerUp: (e?: React.PointerEvent<SVGSVGElement>) => boolean;
  handleEraserPointerCancel: (e?: React.PointerEvent<SVGSVGElement>) => boolean;
  handleFillPointerDown: (pos: Point, e?: React.PointerEvent<SVGSVGElement>) => boolean;
  eraserReticleRef: React.RefObject<SVGGElement | null>;
  drawingReticleRef: React.RefObject<SVGGElement | null>;
  generalCrosshairRef: React.RefObject<SVGGElement | null>;
  resetEraserVisuals: () => void;
  activePenContour: PathContour | null;
  setActivePenContour: (contour: PathContour | null) => void;
  penStrokeWidth: number;
  penCapStyle: 'round' | 'butt' | 'square';
  autoResolveBrushOverlap: boolean;
  handleFinishPenContour: (closed?: boolean) => void;
  handleResetPenContour: () => void;
  handleUndoPenNode: () => void;
  handleToggleActivePenLastNodeType?: () => void;
  transformSession: TransformSessionData | null;
  handleTransformPointerMove: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => boolean;
  handleTransformPointerUp: () => boolean;
  setTransformSession: React.Dispatch<React.SetStateAction<TransformSessionData | null>>;
  cancelTransformSession: (options?: { skipRestore?: boolean }) => void;
  pendingTransformContoursRef: React.MutableRefObject<PathContour[] | null>;
  rulerMeasurement: RulerMeasurement | null;
  setRulerMeasurement: (val: RulerMeasurement | null) => void;
  handleRulerPointerDown: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => void;
  handleRulerPointerMove: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => boolean;
  handleRulerPointerUp: (e: React.PointerEvent<SVGSVGElement>) => boolean;
  handleDrawRulerAsStroke: () => void;
  lockGuidelines: boolean;
  draggingGuidelineId: string | null;
  setDraggingGuidelineId: (id: string | null) => void;
  updateDraggingGuideline: (pos: Point) => boolean;
  finishDraggingGuideline: () => boolean;
  cancelDraggingGuideline: () => void;
  setIsGuideEraserActive: (active: boolean) => void;
  isDraggingTrace: boolean;
  isResizingTrace: boolean;
  handleTracePointerMove: (e: React.PointerEvent<SVGSVGElement>) => boolean;
  handlePointerDownTraceImage: (e: React.PointerEvent<SVGSVGElement>) => void;
  handleResetTracePosition: () => void;
  resetTraceDragState: (options?: { flush?: boolean }) => void;
  traceSettings: TraceSettings;
  gridSettings: GridSettings;
  onChangeGridSettings?: React.Dispatch<React.SetStateAction<GridSettings>>;
  snapMetrics: SnapMetrics;
  customGuidelines: CustomGuideline[];
  setActiveSnapGuides: React.Dispatch<React.SetStateAction<SnapGuideLine[]>>;
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  onCommitHistory?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  showCanvasToast: (msg: string, desc?: string) => void;
  isGlyphLocked: boolean;
  setShowMobilePartSheet: (open: boolean) => void;
  onToggleZenMode?: () => void;
  handleDeleteSelectedNode: () => void;
  handleDeleteSelected: () => void;
  handleToggleNodeType: (contourId?: string, nodeId?: string) => void;
  handleSmoothStrokeSelected: () => void;
  onSelectPrevGlyph?: () => void;
  onSelectNextGlyph?: () => void;
  setShowNodes: React.Dispatch<React.SetStateAction<boolean>>;
  setOutlineOnly: React.Dispatch<React.SetStateAction<boolean>>;
  handleNudgeSelection: (dx: number, dy: number) => void;
}

/**
 * Orchestrates pointer dispatching, cursor/context-menu handling, tool-mode
 * cleanup, native wheel/touch gestures, and keyboard shortcuts for GlyphCanvas.
 */
export function useGlyphCanvasInteractions(opts: UseGlyphCanvasInteractionsOptions) {
  const {
    zoom,
    pan,
    setZoom,
    setPan,
    zoomRef,
    panRef,
    screenToCanvas,
    resetView,
    handleZoomStep,
    containerRef,
    canvasGroupRef,
    getContainerRectFast,
    invalidateContainerRect,
    upm,
    clampPan,
    isSpacePressed,
    setIsSpacePressed,
    isPanning,
    setIsPanning,
    panStartRef,
    toolMode,
    isShapeTool,
    eraserMode,
    penMode,
    spiroPointType,
    palmRejectionMode,
    isStylusActive,
    setIsStylusActive,
    setLiveStylusPressure,
    selectedUnicode,
    activeIvsKey,
    effectiveIsAnyModalOpen,
    isAnyModalOpenRef,
    longPressDelayMs,
    registerChildPointerDownRef,
    explicitlyReleasedPointersRef,
    toolModeRef,
    traceEnabledRef,
    brushWidth,
    brushWidthRef,
    eraserSizeRef,
    eraserModeRef,
    onChangeBrushWidth,
    onAdjustBrushSize,
    onChangeBrushWidthRef,
    onChangeTraceSettings,
    onChangeTraceSettingsRef,
    setEraserSize,
    contours,
    contoursRef,
    selectedContourIds,
    setSelectedContourIds,
    selectedContourId,
    setSelectedContourId,
    selectedNodeId,
    setSelectedNodeId,
    selectedNodeIds,
    setSelectedNodeIds,
    selectedHandleType,
    setSelectedHandleType,
    marqueeSelection,
    setMarqueeSelection,
    setTouchLoupeState,
    showTouchLoupe,
    showNodes,
    nodeStyle,
    stageLsb,
    stageAdvanceWidth,
    handleMetricsDragChangeLsb,
    handleMetricsDragChangeAdvanceWidth,
    handleCommitMetricsDrag,
    handleCancelMetricsDrag,
    draggingMetric,
    handleSetDraggingMetric,
    handleBrushPointerDown,
    handleBrushPointerMove,
    handleBrushPointerUp,
    resetBrushDrawing,
    finalizeBrushDrawing,
    brushStrokePointsRef,
    activeBrushPathRef,
    activeBrushSvgDRef,
    handleNodePointerDownOnCanvas,
    handleNodeDragMove,
    handleNodeDragEnd,
    handleNodeDragCancel,
    nodeDragSessionRef,
    shapeStartPoint,
    handleShapePointerDown,
    handleShapePointerMove,
    handleShapePointerUp,
    setShapeStartPoint,
    setShapeCurrentPoint,
    resetShapeCreation,
    isErasingRef,
    lastErasePosRef,
    handleEraserPointerDown,
    handleEraserPointerMove,
    handleEraserPointerUp,
    handleEraserPointerCancel,
    handleFillPointerDown,
    eraserReticleRef,
    drawingReticleRef,
    generalCrosshairRef,
    resetEraserVisuals,
    activePenContour,
    setActivePenContour,
    penStrokeWidth,
    penCapStyle,
    autoResolveBrushOverlap,
    handleFinishPenContour,
    handleResetPenContour,
    handleUndoPenNode,
    handleToggleActivePenLastNodeType,
    transformSession,
    handleTransformPointerMove,
    handleTransformPointerUp,
    setTransformSession,
    cancelTransformSession,
    pendingTransformContoursRef,
    rulerMeasurement,
    setRulerMeasurement,
    handleRulerPointerDown,
    handleRulerPointerMove,
    handleRulerPointerUp,
    handleDrawRulerAsStroke,
    lockGuidelines,
    draggingGuidelineId,
    setDraggingGuidelineId,
    updateDraggingGuideline,
    finishDraggingGuideline,
    cancelDraggingGuideline,
    setIsGuideEraserActive,
    isDraggingTrace,
    isResizingTrace,
    handleTracePointerMove,
    handlePointerDownTraceImage,
    handleResetTracePosition,
    resetTraceDragState,
    traceSettings,
    gridSettings,
    onChangeGridSettings,
    snapMetrics,
    customGuidelines,
    setActiveSnapGuides,
    onChangeContours,
    onCommitHistory,
    onUndo,
    onRedo,
    showCanvasToast,
    isGlyphLocked,
    setShowMobilePartSheet,
    onToggleZenMode,
    handleDeleteSelectedNode,
    handleDeleteSelected,
    handleToggleNodeType,
    handleSmoothStrokeSelected,
    onSelectPrevGlyph,
    onSelectNextGlyph,
    setShowNodes,
    setOutlineOnly,
    handleNudgeSelection,
  } = opts;

  const [contextMenuState, setContextMenuState] = useState<{ x: number; y: number } | null>(null);
  const handleCloseContextMenu = useCallback(() => setContextMenuState(null), []);
  const handledNativePointerEventsRef = useRef<WeakSet<Event>>(new WeakSet());

  const {
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel,
    handleMetricsPointerUp,
    handleMetricsPointerCancel,
    registerChildPointerDown,
    clearHoverPos,
    isPenDrawingRef,
    lastPenActiveTimeRef,
    touchPointersRef,
    pointerTypesRef,
    isTwoFingerGestureRef,
    twoFingerCooldownUntilRef,
    activeDrawingPointerIdRef,
    activePanPointerIdRef,
  } = useCanvasPointerDispatcher({
    zoom,
    pan,
    setZoom,
    setPan,
    zoomRef,
    panRef,
    screenToCanvas,
    resetView,
    containerRef,
    canvasGroupRef,
    getContainerRectFast,
    invalidateContainerRect,
    upm,
    clampPan,
    isSpacePressed,
    isPanning,
    setIsPanning,
    panStartRef,
    toolMode,
    isShapeTool,
    eraserMode,
    penMode,
    spiroPointType,
    palmRejectionMode,
    isStylusActive,
    setIsStylusActive,
    setLiveStylusPressure,
    contours,
    contoursRef,
    selectedContourIds,
    setSelectedContourIds,
    selectedContourId,
    setSelectedContourId,
    selectedNodeId,
    setSelectedNodeId,
    selectedNodeIds,
    setSelectedNodeIds,
    selectedHandleType,
    setSelectedHandleType,
    marqueeSelection,
    setMarqueeSelection,
    setTouchLoupeState,
    showTouchLoupe,
    showNodes,
    nodeStyle,
    lsb: stageLsb,
    advanceWidth: stageAdvanceWidth,
    onChangeLsb: handleMetricsDragChangeLsb,
    onChangeAdvanceWidth: handleMetricsDragChangeAdvanceWidth,
    onCommitMetricsDrag: handleCommitMetricsDrag,
    onCancelMetricsDrag: handleCancelMetricsDrag,
    draggingMetric,
    setDraggingMetric: handleSetDraggingMetric,
    handleBrushPointerDown,
    handleBrushPointerMove,
    handleBrushPointerUp,
    resetBrushDrawing,
    brushStrokePointsRef,
    activeBrushPathRef,
    handleNodePointerDownOnCanvas,
    handleNodeDragMove,
    handleNodeDragEnd,
    handleNodeDragCancel,
    nodeDragSessionRef,
    shapeStartPoint,
    handleShapePointerDown,
    handleShapePointerMove,
    handleShapePointerUp,
    setShapeStartPoint,
    setShapeCurrentPoint,
    isErasingRef,
    lastErasePosRef,
    handleEraserPointerDown,
    handleEraserPointerMove,
    handleEraserPointerUp,
    handleEraserPointerCancel,
    handleFillPointerDown,
    eraserReticleRef,
    drawingReticleRef,
    generalCrosshairRef,
    resetEraserVisuals,
    activePenContour,
    setActivePenContour,
    penStrokeWidth,
    penCapStyle,
    autoResolveBrushOverlap,
    handleTransformPointerMove,
    handleTransformPointerUp,
    setTransformSession,
    cancelTransformSession,
    rulerMeasurement,
    handleRulerPointerDown,
    handleRulerPointerMove,
    handleRulerPointerUp,
    lockGuidelines,
    draggingGuidelineId,
    setDraggingGuidelineId,
    updateDraggingGuideline,
    finishDraggingGuideline,
    isDraggingTrace,
    isResizingTrace,
    handleTracePointerMove,
    handleTraceAdjustPointerDown: handlePointerDownTraceImage,
    resetTraceDragState,
    traceSettings,
    onChangeTraceSettings,
    gridSettings,
    snapMetrics,
    customGuidelines,
    setActiveSnapGuides,
    onChangeContours,
    onCommitHistory,
    onUndo,
    onRedo,
    showCanvasToast,
    isGlyphLocked,
    isContextMenuOpen: contextMenuState !== null,
    onCloseContextMenu: handleCloseContextMenu,
    handledNativePointerEventsRef,
    explicitlyReleasedPointersRef,
  });
  registerChildPointerDownRef.current = registerChildPointerDown;

  const {
    getCanvasCursor,
    handleCanvasContextMenu,
    clearCanvasLongPress,
    handleCanvasTouchStart,
    handleCanvasTouchMove,
  } = useCanvasCursorAndMenu({
    gridSettings,
    toolMode,
    eraserMode,
    isPanning,
    isSpacePressed,
    isShapeTool,
    screenToCanvas,
    contours,
    zoom,
    zoomRef,
    activePenContour,
    selectedContourIds,
    selectedNodeIds,
    handleNodeDragCancel,
    cancelTransformSession,
    handleFinishPenContour,
    handleResetPenContour,
    marqueeSelection,
    setMarqueeSelection,
    setSelectedContourIds,
    setSelectedContourId,
    setSelectedNodeId,
    setSelectedNodeIds,
    setSelectedHandleType,
    isAnyModalOpenRef,
    isTwoFingerGestureRef,
    nodeDragSessionRef,
    lastPenActiveTimeRef,
    isPenDrawingRef,
    palmRejectionMode,
    longPressDelayMs,
    contextMenuState,
    setContextMenuState,
  });

  const handlePointerLeave = useCallback(() => {
    if (generalCrosshairRef.current) generalCrosshairRef.current.style.display = 'none';
    if (eraserReticleRef.current) eraserReticleRef.current.style.display = 'none';
    if (drawingReticleRef.current) drawingReticleRef.current.style.display = 'none';
    clearHoverPos();
    setPenMousePos(null);
    resetPenInteractionMeta();
  }, [clearHoverPos, drawingReticleRef, eraserReticleRef, generalCrosshairRef]);

  const { handleLostPointerCapture } = useToolModeCleanup({
    toolMode,
    selectedUnicode,
    activeIvsKey,
    gridSettingsShowRulers: gridSettings?.showRulers,
    setShowMobilePartSheet,
    setMarqueeSelection,
    resetShapeCreation,
    resetEraserVisuals,
    setRulerMeasurement,
    cancelTransformSession,
    setActiveSnapGuides,
    setTouchLoupeState,
    resetBrushDrawing,
    finalizeBrushDrawing,
    setActivePenContour,
    setShapeStartPoint,
    setShapeCurrentPoint,
    setTransformSession,
    setSelectedContourIds,
    setSelectedNodeId,
    setSelectedHandleType,
    setDraggingMetric: handleSetDraggingMetric,
    setDraggingGuidelineId,
    activeBrushPathRef,
    activeBrushSvgDRef,
    pendingTransformContoursRef,
    isPenDrawingRef,
    isTwoFingerGestureRef,
    setIsPanning,
    resetTraceDragState,
    nodeDragSessionRef,
    drawingReticleRef,
    isErasingRef,
    activeDrawingPointerIdRef,
    handleNodeDragEnd,
    handleNodeDragCancel,
    handleTransformPointerUp,
    handleEraserPointerUp,
    handleRulerPointerUp,
    handleMetricsPointerUp,
    handleMetricsPointerCancel,
    finishDraggingGuideline,
    cancelDraggingGuideline,
    setIsGuideEraserActive,
    activePenContour,
    finalizePenContour: () => handleFinishPenContour(false),
    explicitlyReleasedPointersRef,
  });

  const handleWindowPointerEndRef = useRef<(() => void) | undefined>(undefined);
  handleWindowPointerEndRef.current = handleLostPointerCapture;
  const handleWindowPointerCancelRef = useRef<(() => void) | undefined>(undefined);
  handleWindowPointerCancelRef.current = () => {
    if (isTwoFingerGestureRef.current) return;
    activeDrawingPointerIdRef.current = null;
    handleNodeDragCancel();
    cancelTransformSession();
    resetBrushDrawing();
    if (activeBrushPathRef.current) {
      activeBrushPathRef.current.setAttribute('d', '');
    }
    if (drawingReticleRef.current) drawingReticleRef.current.style.display = 'none';
    if (!handleEraserPointerCancel()) {
      isErasingRef.current = false;
      lastErasePosRef.current = null;
      resetEraserVisuals();
    }
    if (eraserReticleRef.current) eraserReticleRef.current.style.display = 'none';
    if (generalCrosshairRef.current) generalCrosshairRef.current.style.display = 'none';
    resetShapeCreation();
    setRulerMeasurement(null);
    isPenDrawingRef.current = false;
    setIsPanning(false);
    resetTraceDragState();
    handleMetricsPointerCancel();
    cancelDraggingGuideline();
    setMarqueeSelection(null);
    setActiveSnapGuides((prev) => (prev.length === 0 ? prev : []));
    setTouchLoupeState((prev) => (prev.visible ? { ...prev, visible: false } : prev));
  };

  useCanvasNativeGestures({
    containerRef,
    canvasGroupRef,
    getContainerRectFast,
    upm,
    isAnyModalOpenRef,
    toolModeRef,
    traceEnabledRef,
    brushWidthRef,
    eraserSizeRef,
    eraserModeRef,
    onChangeBrushWidthRef,
    onChangeTraceSettingsRef,
    setEraserSize,
    setZoom,
    setPan,
    zoomRef,
    panRef,
    clampPan,
    showCanvasToast,
    setTouchLoupeState,
    isErasingRef,
    resetEraserVisuals,
    touchPointersRef,
    pointerTypesRef,
    isTwoFingerGestureRef,
    twoFingerCooldownUntilRef,
    isPenDrawingRef,
    lastPenActiveTimeRef,
    onWindowPointerEndRef: handleWindowPointerEndRef,
    onWindowPointerCancelRef: handleWindowPointerCancelRef,
    handledNativePointerEventsRef,
    activeDrawingPointerIdRef,
    activePanPointerIdRef,
  });

  useCanvasShortcuts({
    isAnyModalOpen: effectiveIsAnyModalOpen || contextMenuState !== null,
    toolMode,
    activePenContour,
    selectedContourIds,
    selectedNodeId,
    selectedNodeIds,
    selectedContourId,
    rulerMeasurement,
    gridSettings,
    onChangeGridSettings,
    resetView,
    handleZoomStep,
    onToggleZenMode,
    handleResetTracePosition,
    handleResetPenContour,
    handleUndoPenNode,
    handleFinishPenContour,
    handleToggleActivePenLastNodeType,
    handleDeleteSelectedNode,
    handleDeleteSelected,
    handleToggleNodeType,
    handleSmoothStrokeSelected,
    handleDrawRulerAsStroke,
    onSelectPrevGlyph,
    onSelectNextGlyph,
    setShowNodes,
    setOutlineOnly,
    setEraserSize,
    brushWidth,
    onChangeBrushWidth,
    onAdjustBrushSize,
    setRulerMeasurement,
    setSelectedContourIds,
    setSelectedNodeId,
    setSelectedHandleType,
    setIsSpacePressed,
    showCanvasToast,
    onNudgeSelection: handleNudgeSelection,
    isGlyphLocked,
    marqueeSelection,
    setMarqueeSelection,
    handleCancelNodeDrag: handleNodeDragCancel,
    cancelTransformSession,
    isTransformActive: Boolean(transformSession),
    isShapeDragging: Boolean(shapeStartPoint),
    handleCancelShapeCreation: resetShapeCreation,
    draggingGuidelineId,
    cancelGuidelineDrag: cancelDraggingGuideline,
    draggingMetric,
    handleCancelMetricsDrag: handleMetricsPointerCancel,
    handleCancelEraser: handleEraserPointerCancel,
  });

  return {
    contextMenuState,
    handleCloseContextMenu,
    registerChildPointerDown,
    handleMetricsPointerCancel,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel,
    handlePointerLeave,
    handleLostPointerCapture,
    getCanvasCursor,
    handleCanvasContextMenu,
    clearCanvasLongPress,
    handleCanvasTouchStart,
    handleCanvasTouchMove,
  };
}
