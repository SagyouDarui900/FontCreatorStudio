import React, { useRef, useCallback, useEffect } from 'react';
import {
  Point,
  PathContour,
  BezierNode,
  ToolMode,
  GridSettings,
  SnapGuideLine,
  CustomGuideline,
  SnapMetrics,
  RulerMeasurement,
  TraceSettings,
  SpiroPointType,
  SpiroControlPoint,
} from '../../../types';
import { snapSinglePoint, getSnapThreshold } from '../../../utils/snap';
import { calibrateStylusPressure } from '../../../utils/brush';
import {
  isPointNearContour,
  hasContourIntersections,
  unionContours,
  generateId,
  solveSpiroToBezierNodes,
  getContourBoundingBox,
} from '../../../utils/path';
import { usePointerMetricsDrag } from './usePointerMetricsDrag';
import { usePointerTransformDispatch } from './usePointerTransformDispatch';
import { usePointerGuidelineDrag } from './usePointerGuidelineDrag';
import { computePinchTransform } from './viewportMath';
import { setHoverCanvasPos, getHoverCanvasPos } from '../hoverStore';
import {
  setPenMousePos,
  setPenInteractionMeta,
  resetPenInteractionMeta,
  getPenCloseThreshold,
  getPenReEditThreshold,
  PEN_CLOSE_MIN_NODES,
} from '../penMouseStore';
import { setLiveViewport } from '../viewportStore';
import { useUserPreferences } from '../../../contexts/UserPreferencesContext';
import { applyClosingHandleSymmetry } from './usePenTool';
import { createActiveInteractionToken } from '../../../utils/activeInteractionStore';
import {
  GpuSvgTransformState,
  setSvgGesturingAttr,
  beginGpuSvgGestureTransform,
  createGpuSvgTransformState,
  applyGpuSvgGestureTransform,
  commitGpuSvgGestureTransform,
  getGpuTransformGeneration,
  registerViewportRafCanceller,
  unregisterViewportRafCanceller,
  cancelViewportRaf,
} from './gpuSvgTransform';

/** Double-tap window for the touch Fit / 100% toggle. */
export const DOUBLE_TAP_MAX_INTERVAL_MS = 300;
/** Two taps count as one double-tap only within this screen distance. */
export const DOUBLE_TAP_MAX_DISTANCE_PX = 16;

export interface TapPoint {
  time: number;
  x: number;
  y: number;
}

/**
 * Pure double-tap check: the second tap must land soon enough after the
 * first and close enough to it on screen. Without the distance check,
 * two quick taps at unrelated positions would also toggle the view.
 */
export function isDoubleTap(prev: TapPoint | null, next: TapPoint): boolean {
  if (!prev) return false;
  const dt = next.time - prev.time;
  if (dt < 0 || dt >= DOUBLE_TAP_MAX_INTERVAL_MS) return false;
  const dx = next.x - prev.x;
  const dy = next.y - prev.y;
  return dx * dx + dy * dy <= DOUBLE_TAP_MAX_DISTANCE_PX * DOUBLE_TAP_MAX_DISTANCE_PX;
}

export interface UseCanvasPointerDispatcherOptions {
  // Viewport
  zoom: number;
  pan: { x: number; y: number };
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  setPan: React.Dispatch<React.SetStateAction<{ x: number; y: number }>>;
  zoomRef: React.MutableRefObject<number>;
  panRef: React.MutableRefObject<{ x: number; y: number }> | React.MutableRefObject<any>;
  screenToCanvas: (clientX: number, clientY: number) => Point;
  resetView: (mode?: 'fit' | '100%' | 'width') => void;
  containerRef: React.RefObject<HTMLDivElement | null>;
  canvasGroupRef?: React.RefObject<SVGGElement | null>;
  getContainerRectFast?: () => { left: number; top: number; width: number; height: number } | null;
  invalidateContainerRect?: () => void;
  upm?: number;
  clampPan?: (p: Point, z: number) => Point;

  // Panning & Space
  isSpacePressed: boolean;
  isPanning: boolean;
  setIsPanning: React.Dispatch<React.SetStateAction<boolean>>;
  panStartRef: React.MutableRefObject<Point>;

  // Tool Modes
  toolMode: ToolMode;
  isShapeTool: boolean;
  eraserMode: 'stroke' | 'node' | 'cut' | string;
  penMode?: 'bezier' | 'corner' | 'spiro';
  spiroPointType?: SpiroPointType;

  // Stylus & Palm Rejection
  palmRejectionMode: 'auto' | 'strict_pen_only' | 'off';
  isStylusActive: boolean;
  setIsStylusActive: (active: boolean) => void;
  setLiveStylusPressure: (pressure: number) => void;

  // Selection & Node Editing
  contours: PathContour[];
  contoursRef: React.MutableRefObject<PathContour[]>;
  selectedContourIds: string[];
  setSelectedContourIds: (ids: string[]) => void;
  selectedContourId: string | null;
  setSelectedContourId: (id: string | null) => void;
  selectedNodeId: string | null;
  setSelectedNodeId: (id: string | null) => void;
  selectedNodeIds?: string[];
  setSelectedNodeIds?: (ids: string[]) => void;
  selectedHandleType: 'handleIn' | 'handleOut' | 'node' | null;
  setSelectedHandleType: (type: 'handleIn' | 'handleOut' | 'node' | null) => void;
  marqueeSelection: { start: Point; current: Point } | null;
  setMarqueeSelection: React.Dispatch<React.SetStateAction<{ start: Point; current: Point } | null>>;
  setTouchLoupeState: React.Dispatch<React.SetStateAction<any>>;
  showTouchLoupe?: boolean;
  showNodes?: boolean;
  nodeStyle?: 'full' | 'clean' | 'selected_only';

  // Metrics
  lsb: number;
  advanceWidth: number;
  onChangeLsb: (val: number, options?: { skipHistory?: boolean }) => void;
  onChangeAdvanceWidth: (val: number, options?: { skipHistory?: boolean }) => void;
  onCommitMetricsDrag?: () => void;
  onCancelMetricsDrag?: (hadCommittedHistory: boolean) => void;
  draggingMetric: 'lsb' | 'rsb' | null;
  setDraggingMetric: React.Dispatch<React.SetStateAction<'lsb' | 'rsb' | null>>;

  // Tool Sub-hooks
  handleBrushPointerDown: (e: React.PointerEvent<SVGSVGElement>, pos: Point) => void;
  handleBrushPointerMove: (e: React.PointerEvent<SVGSVGElement>) => boolean;
  handleBrushPointerUp: (e: React.PointerEvent<SVGSVGElement>) => boolean;
  resetBrushDrawing?: () => void;
  brushStrokePointsRef: React.MutableRefObject<any[]>;
  activeBrushPathRef: React.RefObject<SVGPathElement | null>;

  handleNodePointerDownOnCanvas: (pos: Point, e: React.PointerEvent<SVGSVGElement>, options?: { skipDeselectOnMiss?: boolean }) => boolean;
  handleNodeDragMove: (e: React.PointerEvent<SVGSVGElement>, pos: Point) => boolean;
  handleNodeDragEnd: () => void;
  // H6: cancels an in-progress node drag and restores the pre-drag
  // contour. Used by handlePointerCancel instead of just dropping the
  // session ref. Optional: falls back to dropping the session ref.
  handleNodeDragCancel?: () => boolean | void;
  nodeDragSessionRef: React.MutableRefObject<any>;

  shapeStartPoint: Point | null;
  handleShapePointerDown: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => void;
  handleShapePointerMove: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => void;
  handleShapePointerUp: (e: React.PointerEvent<SVGSVGElement>) => boolean | void;
  setShapeStartPoint: (p: Point | null) => void;
  setShapeCurrentPoint: (p: Point | null) => void;

  isErasingRef: React.MutableRefObject<boolean>;
  lastErasePosRef: React.MutableRefObject<Point | null>;
  handleEraserPointerDown: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => boolean | void;
  handleEraserPointerMove: (pos: Point, e?: React.PointerEvent<SVGSVGElement>) => void;
  handleEraserPointerUp: (e?: React.PointerEvent<SVGSVGElement>) => boolean | void;
  handleEraserPointerCancel?: (e?: React.PointerEvent<SVGSVGElement>) => boolean | void;
  handleFillPointerDown?: (pos: Point, e?: React.PointerEvent<SVGSVGElement>) => boolean | void;
  eraserReticleRef: React.RefObject<SVGGElement | null>;
  drawingReticleRef: React.RefObject<SVGGElement | null>;
  generalCrosshairRef?: React.RefObject<SVGGElement | null>;
  resetEraserVisuals: () => void;

  activePenContour: PathContour | null;
  setActivePenContour: (contour: PathContour | null) => void;
  penStrokeWidth: number;
  penCapStyle: 'round' | 'butt' | 'square';
  autoResolveBrushOverlap: boolean;

  handleTransformPointerMove: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => boolean;
  handleTransformPointerUp: () => boolean;
  setTransformSession: (session: any) => void;
  // A2: cancels the transform session and clears pendingTransformContoursRef.
  // Optional: when not wired, the dispatcher falls back to setTransformSession(null).
  cancelTransformSession?: () => void;

  rulerMeasurement?: RulerMeasurement | null;
  handleRulerPointerDown: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => void;
  handleRulerPointerMove: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => boolean | void;
  handleRulerPointerUp: (e: React.PointerEvent<SVGSVGElement>) => void;

  lockGuidelines: boolean;
  draggingGuidelineId: string | null;
  setDraggingGuidelineId: (id: string | null) => void;
  updateDraggingGuideline: (pos: Point) => boolean;
  finishDraggingGuideline?: () => boolean;

  isDraggingTrace: boolean;
  isResizingTrace: boolean;
  handleTracePointerMove: (e: React.PointerEvent<SVGSVGElement>) => boolean;
  // Starts a trace drag from anywhere on the canvas in trace_adjust mode,
  // including outside the underdrawing frame.
  handleTraceAdjustPointerDown?: (e: React.PointerEvent<SVGSVGElement>) => void;
  resetTraceDragState: () => void;
  traceSettings: TraceSettings;
  onChangeTraceSettings?: React.Dispatch<React.SetStateAction<TraceSettings>>;

  // Environment & Settings
  gridSettings: GridSettings;
  snapMetrics: SnapMetrics;
  customGuidelines: CustomGuideline[];
  setActiveSnapGuides: (guides: SnapGuideLine[]) => void;

  // History & Toasts
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  onCommitHistory?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  showCanvasToast: (msg: string, desc?: string) => void;
  isGlyphLocked?: boolean;
  // C3: while the canvas context menu is open, pointerdown only closes the
  // menu instead of starting a draw or selection action.
  isContextMenuOpen?: boolean;
  onCloseContextMenu?: () => void;
  handledNativePointerEventsRef?: React.MutableRefObject<WeakSet<Event>>;
  explicitlyReleasedPointersRef?: React.MutableRefObject<Map<number, number>>;
}

export function useCanvasPointerDispatcher(opts: UseCanvasPointerDispatcherOptions) {
  const {
    setZoom,
    setPan,
    zoomRef,
    panRef,
    screenToCanvas,
    resetView,
    containerRef,
    canvasGroupRef,
    getContainerRectFast,
    upm = 1000,
    clampPan,
    isSpacePressed,
    isPanning,
    setIsPanning,
    panStartRef,
    toolMode,
    isShapeTool,
    penMode,
    palmRejectionMode,
    setIsStylusActive,
    setLiveStylusPressure,
    contours,
    selectedContourIds,
    setSelectedContourIds,
    setSelectedContourId,
    selectedNodeId,
    setSelectedNodeId,
    selectedNodeIds,
    setSelectedNodeIds,
    setSelectedHandleType,
    marqueeSelection,
    setMarqueeSelection,
    setTouchLoupeState,
    showTouchLoupe = true,
    showNodes = true,
    nodeStyle = 'full',
    lsb,
    advanceWidth,
    onChangeLsb,
    onChangeAdvanceWidth,
    onCommitMetricsDrag,
    onCancelMetricsDrag,
    draggingMetric,
    setDraggingMetric,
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
    handleTransformPointerMove,
    handleTransformPointerUp,
    setTransformSession,
    cancelTransformSession,
    handleRulerPointerDown,
    handleRulerPointerMove,
    handleRulerPointerUp,
    lockGuidelines,
    draggingGuidelineId,
    setDraggingGuidelineId,
    updateDraggingGuideline,
    finishDraggingGuideline,
    handleTracePointerMove,
    handleTraceAdjustPointerDown,
    resetTraceDragState,
    gridSettings,
    snapMetrics,
    customGuidelines,
    setActiveSnapGuides,
    onChangeContours,
    onCommitHistory,
    onUndo,
    onRedo,
    showCanvasToast,
    isGlyphLocked = false,
    isContextMenuOpen = false,
    onCloseContextMenu,
    handledNativePointerEventsRef,
  } = opts;

  const fallbackHandledPointerEventsRef = useRef<WeakSet<Event>>(new WeakSet());
  const resolvedHandledPointerEventsRef = handledNativePointerEventsRef ?? fallbackHandledPointerEventsRef;

  // Gesture preferences (enableTwoFingerUndo / enableThreeFingerRedo) are
  // read through a ref so the pointer callbacks always see the current
  // values without re-creating them on every preferences change.
  const { preferences } = useUserPreferences();
  const gesturePrefsRef = useRef(preferences);
  gesturePrefsRef.current = preferences;

  // setZoom / setPan are mirrored the same way: the tool-change effect
  // below must call them without listing them as dependencies, or it
  // would re-run (and reset the pen drag session) on every render where
  // the caller passes fresh callbacks.
  const setZoomRef = useRef(setZoom);
  setZoomRef.current = setZoom;
  const setPanRef = useRef(setPan);
  setPanRef.current = setPan;

  // Active pointer isolation to prevent concurrent pointer collisions
  const activeDrawingPointerIdRef = useRef<number | null>(null);
  const activePanPointerIdRef = useRef<number | null>(null);
  const interactionTokenRef = useRef(createActiveInteractionToken());

  // Stylus state refs
  const isPenDrawingRef = useRef<boolean>(false);
  const lastPenActiveTimeRef = useRef<number>(0);
  const isStylusActiveRef = useRef<boolean>(false);
  const lastPressureValRef = useRef<number | null>(null);
  // Live pressure display during pointermove, throttled with rAF so the
  // status bar updates at most once per frame instead of per event.
  const pressureRafIdRef = useRef<number | null>(null);
  const pendingPressureValRef = useRef<number | null>(null);
  const updateLivePressureThrottled = useCallback((val: number) => {
    lastPressureValRef.current = val;
    pendingPressureValRef.current = val;
    if (pressureRafIdRef.current === null) {
      pressureRafIdRef.current = requestAnimationFrame(() => {
        pressureRafIdRef.current = null;
        if (pendingPressureValRef.current !== null) {
          setLiveStylusPressure(pendingPressureValRef.current);
        }
      });
    }
  }, [setLiveStylusPressure]);

  // Throttled hover position mirror and rAF cancellation helper.
  // Hover lives in the external hoverStore now (not in GlyphCanvas state),
  // so writing it here does not re-render the canvas or the stage.
  const hoverCanvasPosRef = useRef<Point | null>(getHoverCanvasPos());
  const hoverRafIdRef = useRef<number | null>(null);
  const pendingHoverPosRef = useRef<Point | null>(null);
  const clearHoverPos = useCallback(() => {
    if (hoverRafIdRef.current !== null) {
      cancelAnimationFrame(hoverRafIdRef.current);
      hoverRafIdRef.current = null;
    }
    pendingHoverPosRef.current = null;
    hoverCanvasPosRef.current = null;
    setHoverCanvasPos(null);
  }, []);

  // B-new-5: pen rubber-band position, written to the pen-only store
  // at most once per frame. Pointermove used to notify
  // ActivePenPreviewLayer synchronously per move, re-rendering the
  // preview for every move event even when several arrive in one
  // frame. Batching delays rubber-band tracking by at most one frame.
  const pendingPenMousePosRef = useRef<Point | null>(null);
  const penMouseRafIdRef = useRef<number | null>(null);
  const schedulePenMousePos = useCallback((pos: Point | null) => {
    pendingPenMousePosRef.current = pos;
    if (penMouseRafIdRef.current === null) {
      penMouseRafIdRef.current = requestAnimationFrame(() => {
        penMouseRafIdRef.current = null;
        setPenMousePos(pendingPenMousePosRef.current);
      });
    }
  }, []);

  // Drop a pending batched write (e.g. the pen path was just closed and
  // the position is cleared): a stale rAF must not restore the old
  // position after the clear.
  const cancelScheduledPenMousePos = useCallback(() => {
    if (penMouseRafIdRef.current !== null) {
      cancelAnimationFrame(penMouseRafIdRef.current);
      penMouseRafIdRef.current = null;
    }
    pendingPenMousePosRef.current = null;
  }, []);

  // L12: throttled hover update (0.5 canvas units threshold + rAF).
  // Kept as a helper so handlePointerMove can update hover before the
  // pan / pinch / trace early returns below; previously hover froze
  // during those gestures because the update sat behind them.
  const updateHoverPos = useCallback((pos: Point) => {
    const currentHover = pendingHoverPosRef.current ?? hoverCanvasPosRef.current;
    if (!currentHover || Math.abs(currentHover.x - pos.x) > 0.5 || Math.abs(currentHover.y - pos.y) > 0.5) {
      pendingHoverPosRef.current = pos;
      if (hoverRafIdRef.current === null) {
        hoverRafIdRef.current = requestAnimationFrame(() => {
          hoverRafIdRef.current = null;
          hoverCanvasPosRef.current = pendingHoverPosRef.current;
          setHoverCanvasPos(pendingHoverPosRef.current);
        });
      }
    }
  }, []);

  // Synchronous mirrors for panning & marquee selection so rapid single-frame sequences never miss updates
  const isPanningRef = useRef<boolean>(isPanning);
  isPanningRef.current = isPanning;
  const marqueeSelectionRef = useRef<{ start: Point; current: Point } | null>(marqueeSelection);
  const marqueeRafIdRef = useRef<number | null>(null);
  const pendingMarqueeRef = useRef<{ start: Point; current: Point } | null>(null);
  if (pendingMarqueeRef.current === null) {
    marqueeSelectionRef.current = marqueeSelection;
  }
  const cancelMarqueeRaf = useCallback(() => {
    if (marqueeRafIdRef.current !== null) {
      cancelAnimationFrame(marqueeRafIdRef.current);
      marqueeRafIdRef.current = null;
    }
    pendingMarqueeRef.current = null;
  }, []);

  // Multi-touch refs
  const touchPointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pointerTypesRef = useRef<Map<number, string>>(new Map());
  const isTwoFingerGestureRef = useRef<boolean>(false);
  const activeTwoFingerIdsRef = useRef<[number, number] | null>(null);
  const twoFingerLastDistRef = useRef<number | null>(null);
  const twoFingerLastCenterRef = useRef<{ x: number; y: number } | null>(null);
  const twoFingerStartDistRef = useRef<number | null>(null);
  const twoFingerStartCenterRef = useRef<{ x: number; y: number } | null>(null);
  const twoFingerCooldownUntilRef = useRef<number>(0);
  const twoFingerCachedContainerRectRef = useRef<{ left: number; top: number; width: number; height: number } | null>(null);

  // High-performance pinch RAF scheduler refs
  const pinchRafIdRef = useRef<number | null>(null);
  const pendingPinchUpdateRef = useRef<{ zoom: number; pan: Point } | null>(null);
  const pinchBaseRef = useRef<GpuSvgTransformState | null>(null);
  // Generation captured when a pinch / hand-pan update was queued. If a
  // React-driven viewport change invalidated the generation before the
  // rAF fires, the queued target is stale and must be dropped.
  const pendingViewportGenerationRef = useRef<number>(getGpuTransformGeneration());

  // Last pan value the hand-pan move handler wrote to panRef. A wheel
  // event can move panRef mid-pan (finding 17); the next pointermove
  // absorbs that delta into panStartRef instead of overwriting it, so
  // the wheel's pan survives the following move.
  const lastHandPanPanRef = useRef<Point | null>(null);

  // Cancels the pinch / hand-pan rAF and drops its pending update.
  // Registered so the wheel path (or a React-driven viewport change via
  // commitPendingGpuTransform) can stop this rAF instead of letting a
  // stale frame rewrite <g> from its old target.
  useEffect(() => {
    const cancelDispatcherRaf = () => {
      if (pinchRafIdRef.current !== null) {
        cancelAnimationFrame(pinchRafIdRef.current);
        pinchRafIdRef.current = null;
      }
      pendingPinchUpdateRef.current = null;
    };
    registerViewportRafCanceller('dispatcher', cancelDispatcherRaf);
    return () => unregisterViewportRafCanceller('dispatcher', cancelDispatcherRaf);
  }, []);

  const setSvgGesturing = useCallback((active: boolean) => {
    setSvgGesturingAttr(canvasGroupRef?.current?.ownerSVGElement, active);
  }, [canvasGroupRef]);

  const commitDirectPinchToDom = useCallback(() => {
    if (pinchRafIdRef.current !== null) {
      cancelAnimationFrame(pinchRafIdRef.current);
      pinchRafIdRef.current = null;
    }
    pendingPinchUpdateRef.current = null;
    const g = canvasGroupRef?.current;
    if (g) {
      const curPan = panRef.current as { x: number; y: number };
      commitGpuSvgGestureTransform(g, zoomRef.current, curPan, pinchBaseRef);
    } else {
      // No <g> to commit to, but the gesture state still has to end so the
      // in-flight count (and the viewport ref sync guard) is released.
      commitGpuSvgGestureTransform(null, zoomRef.current, panRef.current as { x: number; y: number }, pinchBaseRef);
    }
  }, [canvasGroupRef, panRef, zoomRef]);

  const touchStartTimeRef = useRef<number>(0);
  const maxTouchCountRef = useRef<number>(0);
  const hasMovedSignificantRef = useRef<boolean>(false);
  const lastTapRef = useRef<TapPoint | null>(null);
  // A3: set when a pinch starts. A pinch starts when the 2nd finger arrives
  // well after the 1st finger was already down, or when the fingers move
  // during the gesture. While set, tap Undo/Redo does not fire.
  const pinchStartedRef = useRef<boolean>(false);
  // A9: last time the palm-rejection toast was shown, for throttling.
  const lastPalmToastTimeRef = useRef<number>(0);

  // Pen tool node handle dragging session ref & active contour ref
  const penDragHandleSessionRef = useRef<{
    startPos: Point;
    nodeId: string;
    nodeCountAtStart?: number;
    isDraggingHandle: boolean;
    isClosingPath?: boolean;
    isReEditingLast?: boolean;
    lockedHandleIn?: Point | null;
    originalStartNode?: BezierNode;
    hadHandleOutBeforeReEdit?: boolean;
  } | null>(null);
  const penSnapGuidesActiveRef = useRef<boolean>(false);

  const activePenContourRef = useRef<PathContour | null>(activePenContour);
  activePenContourRef.current = activePenContour;

  const pendingPenHandleMoveRef = useRef<{
    pos: Point;
    shiftKey: boolean;
    altKey: boolean;
    pointerType: string;
    clientX: number;
    clientY: number;
  } | null>(null);
  const penHandleMoveRafRef = useRef<number | null>(null);

  const applyPenHandleMove = useCallback(
    (move: {
      pos: Point;
      shiftKey: boolean;
      altKey: boolean;
      pointerType: string;
      clientX: number;
      clientY: number;
    }) => {
      const currentContour = activePenContourRef.current;
      const session = penDragHandleSessionRef.current;
      if (!session || !currentContour) return;
      const isSessionStale =
        (session.nodeCountAtStart !== undefined &&
          currentContour.nodes.length !== session.nodeCountAtStart) ||
        !currentContour.nodes.some((n) => n.id === session.nodeId) ||
        (session.isClosingPath && currentContour.nodes.length < PEN_CLOSE_MIN_NODES);
      if (isSessionStale) {
        penDragHandleSessionRef.current = null;
        resetPenInteractionMeta();
        return;
      }

      if (showTouchLoupe && move.pointerType === 'touch') {
        setTouchLoupeState({
          visible: true,
          screenX: move.clientX,
          screenY: move.clientY,
          canvasPos: move.pos,
        });
      }
      if (penMode === 'corner' || penMode === 'spiro' || currentContour.spiroMeta?.enabled) {
        return;
      }

      let dx = move.pos.x - session.startPos.x;
      let dy = move.pos.y - session.startPos.y;
      const dist = Math.hypot(dx, dy);

      // 3px drag threshold in screen pixels (3 / zoom)
      const threshold = 3 / zoomRef.current;
      if (dist >= threshold) {
        session.isDraggingHandle = true;
        setPenInteractionMeta({
          isDraggingHandle: true,
          isClosingPath: Boolean(session.isClosingPath),
          pointerType: move.pointerType || 'mouse',
          isShiftLocked: move.shiftKey,
        });

        // Shift key: 45° angle snapping for handle pull
        if (move.shiftKey) {
          const angle = Math.atan2(dy, dx);
          const snappedAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
          dx = dist * Math.cos(snappedAngle);
          dy = dist * Math.sin(snappedAngle);
        }

        // Drag direction defines handleOut
        const handleOut: Point = {
          x: Number((session.startPos.x + dx).toFixed(2)),
          y: Number((session.startPos.y + dy).toFixed(2)),
        };

        const oppositeHandle: Point = {
          x: Number((session.startPos.x - dx).toFixed(2)),
          y: Number((session.startPos.y - dy).toFixed(2)),
        };

        const isAlt = move.altKey;

        const updatedNodes = currentContour.nodes.map((node) => {
          if (node.id !== session.nodeId) return node;

          if (session.isClosingPath) {
            return {
              ...node,
              type: isAlt ? ('corner' as const) : ('smooth' as const),
              handleIn: oppositeHandle,
              handleOut: isAlt ? (session.originalStartNode?.handleOut ?? null) : handleOut,
            };
          }

          if (session.isReEditingLast) {
            return {
              ...node,
              type: session.lockedHandleIn ? ('corner' as const) : ('smooth' as const),
              handleOut,
              handleIn: session.lockedHandleIn ?? null,
            };
          }

          if (!isAlt) {
            session.lockedHandleIn = oppositeHandle;
          }
          return {
            ...node,
            type: isAlt ? ('corner' as const) : ('smooth' as const),
            handleOut,
            handleIn: isAlt ? (session.lockedHandleIn ?? null) : oppositeHandle,
          };
        });

        const updatedContour = {
          ...currentContour,
          nodes: updatedNodes,
        };
        activePenContourRef.current = updatedContour;
        setActivePenContour(updatedContour);
        setSelectedHandleType(session.isClosingPath ? 'handleIn' : 'handleOut');
      }
    },
    [penMode, setActivePenContour, setSelectedHandleType, setTouchLoupeState, showTouchLoupe, zoomRef]
  );

  const flushPendingPenHandleMove = useCallback(() => {
    if (penHandleMoveRafRef.current !== null) {
      cancelAnimationFrame(penHandleMoveRafRef.current);
      penHandleMoveRafRef.current = null;
    }
    const pending = pendingPenHandleMoveRef.current;
    pendingPenHandleMoveRef.current = null;
    if (pending) {
      applyPenHandleMove(pending);
    }
  }, [applyPenHandleMove]);

  const cancelPendingPenHandleMove = useCallback(() => {
    if (penHandleMoveRafRef.current !== null) {
      cancelAnimationFrame(penHandleMoveRafRef.current);
      penHandleMoveRafRef.current = null;
    }
    pendingPenHandleMoveRef.current = null;
  }, []);

  const contoursLatestRef = useRef<PathContour[]>(contours);
  contoursLatestRef.current = contours;
  const selectedContourIdsRef = useRef<string[]>(selectedContourIds);
  selectedContourIdsRef.current = selectedContourIds;
  const selectedNodeIdRef = useRef<string | null>(selectedNodeId);
  selectedNodeIdRef.current = selectedNodeId;
  const selectedNodeIdsRef = useRef<string[] | undefined>(selectedNodeIds);
  selectedNodeIdsRef.current = selectedNodeIds;
  const snapMetricsRef = useRef<SnapMetrics>(snapMetrics);
  snapMetricsRef.current = snapMetrics;
  const customGuidelinesRef = useRef<CustomGuideline[]>(customGuidelines);
  customGuidelinesRef.current = customGuidelines;
  const gridSettingsRef = useRef<GridSettings>(gridSettings);
  gridSettingsRef.current = gridSettings;
  const shapeStartPointRef = useRef<Point | null>(shapeStartPoint);
  shapeStartPointRef.current = shapeStartPoint;
  const draggingMetricRef = useRef<'lsb' | 'rsb' | null>(draggingMetric);
  draggingMetricRef.current = draggingMetric;
  const draggingGuidelineIdRef = useRef<string | null>(draggingGuidelineId);
  draggingGuidelineIdRef.current = draggingGuidelineId;
  const isDraggingTraceRef = useRef<boolean>(opts.isDraggingTrace);
  isDraggingTraceRef.current = opts.isDraggingTrace;
  const isResizingTraceRef = useRef<boolean>(opts.isResizingTrace);
  isResizingTraceRef.current = opts.isResizingTrace;

  const palmRejectedPointerIdsRef = useRef<Set<number>>(new Set());

  // Reset any active pointer locks and in-progress sessions when toolMode changes
  useEffect(() => {
    penDragHandleSessionRef.current = null;
    penSnapGuidesActiveRef.current = false;
    cancelPendingPenHandleMove();
    resetPenInteractionMeta();
    cancelMarqueeRaf();
    // Commit the pinch to React state as well as the DOM: without
    // setZoom/setPan the tool change itself re-renders and CanvasSvgStage
    // redraws <g> from the pre-pinch React state, losing the pinch.
    // Only when a pinch was actually in flight, so a plain tool change
    // does not mark the viewport as user-adjusted.
    const hadPinch = pinchBaseRef.current !== null;
    commitDirectPinchToDom();
    if (hadPinch) {
      setZoomRef.current(zoomRef.current);
      setPanRef.current(panRef.current as { x: number; y: number });
    }
    setSvgGesturing(false);
    twoFingerCachedContainerRectRef.current = null;
    activeDrawingPointerIdRef.current = null;
    activePanPointerIdRef.current = null;
    touchPointersRef.current.clear();
    pointerTypesRef.current.clear();
    palmRejectedPointerIdsRef.current.clear();
    isTwoFingerGestureRef.current = false;
    pinchStartedRef.current = false;
    activeTwoFingerIdsRef.current = null;
    isPenDrawingRef.current = false;
    interactionTokenRef.current.setActive(false);
  }, [toolMode, setSvgGesturing, commitDirectPinchToDom, cancelMarqueeRaf, cancelPendingPenHandleMove]);

  // Invalidate any in-progress pen handle drag session if activePenContour is
  // undone, reset, or finalized via keyboard shortcut or toolbar action mid-drag.
  useEffect(() => {
    const session = penDragHandleSessionRef.current;
    if (!session) return;
    const isInvalid =
      !activePenContour ||
      (session.nodeCountAtStart !== undefined &&
        activePenContour.nodes.length !== session.nodeCountAtStart) ||
      !activePenContour.nodes.some((n) => n.id === session.nodeId) ||
      (session.isClosingPath && activePenContour.nodes.length < PEN_CLOSE_MIN_NODES);
    if (isInvalid) {
      penDragHandleSessionRef.current = null;
      cancelPendingPenHandleMove();
      resetPenInteractionMeta();
      activeDrawingPointerIdRef.current = null;
    }
  }, [activePenContour, cancelPendingPenHandleMove]);

  // Clean up any pending RAFs on unmount
  useEffect(() => {
    const token = interactionTokenRef.current;
    return () => {
      token.setActive(false);
      cancelMarqueeRaf();
      cancelPendingPenHandleMove();
      commitDirectPinchToDom();
      if (pressureRafIdRef.current !== null) {
        cancelAnimationFrame(pressureRafIdRef.current);
        pressureRafIdRef.current = null;
      }
      if (hoverRafIdRef.current !== null) {
        cancelAnimationFrame(hoverRafIdRef.current);
        hoverRafIdRef.current = null;
      }
      if (penMouseRafIdRef.current !== null) {
        cancelAnimationFrame(penMouseRafIdRef.current);
        penMouseRafIdRef.current = null;
      }
      pendingPenMousePosRef.current = null;
      setSvgGesturing(false);
    };
  }, [setSvgGesturing, commitDirectPinchToDom, cancelMarqueeRaf, cancelPendingPenHandleMove]);

  const isDrawingTool =
    toolMode === 'brush' || toolMode === 'pen' || toolMode === 'eraser' || toolMode === 'fill' || isShapeTool;

  // Sub-hook delegations
  const {
    handleMetricsPointerDown,
    handleMetricsPointerMove,
    handleMetricsPointerUp,
    handleMetricsPointerCancel,
  } = usePointerMetricsDrag({
    zoom: opts.zoom,
    lsb,
    advanceWidth,
    onChangeLsb,
    onChangeAdvanceWidth,
    onCommitHistory,
    onCommitMetricsDrag,
    onCancelMetricsDrag,
    draggingMetric,
    setDraggingMetric,
    lockGuidelines,
    showMetrics: gridSettings.showMetrics !== false,
    isGlyphLocked,
    descenderY: snapMetrics.descender,
    toolMode,
    isDrawingTool,
    upm: opts.upm,
    showCanvasToast,
  });

  const {
    dispatchTransformMove,
    dispatchTransformUp,
  } = usePointerTransformDispatch({
    handleTransformPointerMove,
    handleTransformPointerUp,
  });

  const {
    handleGuidelinePointerMove,
    handleGuidelinePointerUp,
  } = usePointerGuidelineDrag({
    draggingGuidelineId,
    setDraggingGuidelineId,
    updateDraggingGuideline,
    finishDraggingGuideline,
  });

  // Coordinate child SVG targets (bounding-box handles / contour hit paths)
  // that call stopPropagation() so touch gestures, palm rejection, and
  // context-menu dismissal stay consistent with the stage pointerdown handler.
  const registerChildPointerDown = useCallback((e: React.PointerEvent): boolean => {
    if (typeof e.pointerId === 'number') {
      opts.explicitlyReleasedPointersRef?.current.delete(e.pointerId);
    }
    if (isContextMenuOpen) {
      onCloseContextMenu?.();
      return false;
    }

    if (e.pointerType === 'mouse' && e.button !== 0) {
      return false;
    }

    if (e.pointerType === 'touch' && twoFingerCooldownUntilRef.current > Date.now()) {
      e.stopPropagation();
      return false;
    }
    if (e.pointerType === 'touch' && isPenDrawingRef.current) {
      e.stopPropagation();
      return false;
    }

    pointerTypesRef.current.set(e.pointerId, e.pointerType);
    if (e.pointerType === 'touch') {
      touchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const currentTouchCount = touchPointersRef.current.size;
      if (currentTouchCount === 1) {
        touchStartTimeRef.current = Date.now();
        maxTouchCountRef.current = 1;
        hasMovedSignificantRef.current = false;
      } else {
        maxTouchCountRef.current = Math.max(maxTouchCountRef.current, currentTouchCount);
      }

      const msSincePenActive = Date.now() - lastPenActiveTimeRef.current;
      const isPenRecentlyActive = msSincePenActive < 1500;
      const isPenPostLiftCooldown = msSincePenActive < 200;
      const isPalmRejectionActive =
        palmRejectionMode === 'strict_pen_only' ||
        (palmRejectionMode === 'auto' && (isPenDrawingRef.current || isPenRecentlyActive));

      if ((isPalmRejectionActive || isPenPostLiftCooldown) && !isPenDrawingRef.current) {
        if (currentTouchCount === 1) {
          palmRejectedPointerIdsRef.current.add(e.pointerId);
          e.stopPropagation();
          return false;
        }
      }

      const fingerTouches = Array.from(touchPointersRef.current.entries())
        .filter(([id]) => pointerTypesRef.current.get(id) === 'touch');
      if (fingerTouches.length >= 2 && !isPenDrawingRef.current) {
        // Let this second touch bubble to <svg onPointerDown> so the stage
        // cleanly transitions into two-finger pinch/pan/tap-undo.
        return false;
      }
    } else if (e.pointerType === 'pen') {
      lastPenActiveTimeRef.current = Date.now();
      if (!isStylusActiveRef.current) {
        isStylusActiveRef.current = true;
        setIsStylusActive(true);
      }
    }

    interactionTokenRef.current.setActive(true);
    return true;
  }, [isContextMenuOpen, onCloseContextMenu, palmRejectionMode, setIsStylusActive]);

  const handlePointerDown = useCallback((e: React.PointerEvent<SVGSVGElement>) => {
    if (typeof e.pointerId === 'number') {
      opts.explicitlyReleasedPointersRef?.current.delete(e.pointerId);
    }
    // C3: pointerdown fires before mousedown, so a left click meant to close
    // the context menu would otherwise start drawing or selecting first.
    // While the menu is open, pointerdown only closes the menu.
    if (isContextMenuOpen) {
      onCloseContextMenu?.();
      return;
    }

    // If an existing drawing pointer is already active, reject secondary pointerdown unless 2-finger gesture
    if (activeDrawingPointerIdRef.current !== null && activeDrawingPointerIdRef.current !== e.pointerId) {
      if (e.pointerType === 'touch' && touchPointersRef.current.size >= 1) {
        // Allow transition to 2-finger gesture below
      } else {
        return;
      }
    }

    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) {
      return;
    }

    // Cooldown & active-pen guards for touch before capturing or tracking
    if (e.pointerType === 'touch' && twoFingerCooldownUntilRef.current > Date.now()) {
      return;
    }
    if (e.pointerType === 'touch' && isPenDrawingRef.current) {
      return;
    }

    // Spacebar or Middle Mouse or Hand tool = Pan canvas
    if (toolMode === 'hand' || e.button === 1 || isSpacePressed) {
      if (
        isPanningRef.current &&
        activePanPointerIdRef.current !== null &&
        activePanPointerIdRef.current !== e.pointerId
      ) {
        return;
      }
      if (e.button === 1 && e.cancelable) {
        e.preventDefault();
      }
      try {
        (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      } catch {
        // Ignored
      }
      activePanPointerIdRef.current = e.pointerId;
      isPanningRef.current = true;
      interactionTokenRef.current.setActive(true);
      setIsPanning(true);
      const curPan = panRef.current as { x: number; y: number };
      panStartRef.current = { x: e.clientX - curPan.x, y: e.clientY - curPan.y };
      lastHandPanPanRef.current = { x: curPan.x, y: curPan.y };
      return;
    }

    if (e.pointerType === 'mouse' && e.button !== 0) {
      return;
    }

    pointerTypesRef.current.set(e.pointerId, e.pointerType);
    if (e.pointerType === 'touch') {
      touchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Stylus / Apple Pencil detection
    const isPen = e.pointerType === 'pen';
    if (isPen) {
      isPenDrawingRef.current = true;
      lastPenActiveTimeRef.current = Date.now();
      isTwoFingerGestureRef.current = false;
      activeTwoFingerIdsRef.current = null;
      palmRejectedPointerIdsRef.current.clear();
      if (!isStylusActiveRef.current) {
        isStylusActiveRef.current = true;
        setIsStylusActive(true);
      }
      if (e.pressure && e.pressure > 0) {
        lastPressureValRef.current = Math.round(e.pressure * 100);
      }
    }

    // Track multi-touch tap gestures
    if (e.pointerType === 'touch') {
      const currentTouchCount = touchPointersRef.current.size;
      if (currentTouchCount === 1) {
        touchStartTimeRef.current = Date.now();
        maxTouchCountRef.current = 1;
        hasMovedSignificantRef.current = false;
      } else {
        maxTouchCountRef.current = Math.max(maxTouchCountRef.current, currentTouchCount);
      }
    }

    // PALM REJECTION
    // Keep rejected first touch inside touchPointersRef so a second finger
    // landing right after can still initiate 2-finger pinch/pan/Undo.
    const msSincePenActive = Date.now() - lastPenActiveTimeRef.current;
    const isPenRecentlyActive = msSincePenActive < 1500;
    const isPenPostLiftCooldown = msSincePenActive < 200;
    const isPalmRejectionActive =
      palmRejectionMode === 'strict_pen_only' ||
      (palmRejectionMode === 'auto' && (isPenDrawingRef.current || isPenRecentlyActive));

    if (e.pointerType === 'touch' && (isPalmRejectionActive || isPenPostLiftCooldown) && !isPenDrawingRef.current) {
      if (touchPointersRef.current.size === 1) {
        const posCheck = screenToCanvas(e.clientX, e.clientY);
        const hitThreshold = 30 / zoomRef.current;
        const isOnMetricsGuideline =
          !isPenPostLiftCooldown &&
          (Math.abs(posCheck.x - lsb) <= hitThreshold || Math.abs(posCheck.x - advanceWidth) <= hitThreshold);
        if (!isOnMetricsGuideline) {
          palmRejectedPointerIdsRef.current.add(e.pointerId);
          return;
        }
      }
    }

    try {
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    } catch {
      // Ignored
    }

    // Multi-touch gesture (Pinch zoom & 2-Finger Pan)
    const fingerTouches = Array.from(touchPointersRef.current.entries())
      .filter(([id]) => pointerTypesRef.current.get(id) === 'touch');

    if (fingerTouches.length >= 2 && !isPenDrawingRef.current) {
      palmRejectedPointerIdsRef.current.clear();
      isTwoFingerGestureRef.current = true;
      // A pinch starting now owns the viewport: stop the wheel rAF and
      // its commit timer so it cannot rewrite <g> from its old base
      // while the pinch composes its CSS delta on top.
      cancelViewportRaf('wheel');
      activeTwoFingerIdsRef.current = [fingerTouches[0][0], fingerTouches[1][0]];
      activeDrawingPointerIdRef.current = null;

      // A3: the 2nd finger arriving well after the 1st finger was already
      // down means a pinch started, not a simultaneous 2/3-finger tap.
      // After a pinch starts, tap Undo/Redo is disabled.
      if (Date.now() - touchStartTimeRef.current > 150) {
        pinchStartedRef.current = true;
      }

      // A2: end any in-progress node drag so its session does not survive
      // the gesture. handleNodeDragEnd flushes pending contours first.
      if (nodeDragSessionRef.current) {
        handleNodeDragEnd();
        nodeDragSessionRef.current = null;
      }

      setTouchLoupeState((prev: any) => (prev.visible ? { ...prev, visible: false } : prev));
      // A4: when the brush is mid-stroke, finalize the stroke instead of
      // discarding it, then start the pinch.
      if (toolMode === 'brush' && brushStrokePointsRef.current.length > 0) {
        handleBrushPointerUp(e);
      } else {
        resetBrushDrawing?.();
      }
      brushStrokePointsRef.current = [];
      if (activeBrushPathRef.current) {
        activeBrushPathRef.current.setAttribute('d', '');
      }
      // M9: pinch interruption used to finalize some tools and silently
      // discard others (transform reverted, shape vanished). Unify on
      // finalize: a shape in progress is committed, like the brush
      // stroke and node drag above.
      if (shapeStartPointRef.current) {
        handleShapePointerUp(e);
      }
      cancelMarqueeRaf();
      if (marqueeSelectionRef.current) {
        marqueeSelectionRef.current = null;
        setMarqueeSelection(null);
      }
      if (draggingMetricRef.current !== null) {
        handleMetricsPointerUp();
      }
      if (draggingGuidelineIdRef.current !== null) {
        handleGuidelinePointerUp();
      }
      if (isDraggingTraceRef.current || isResizingTraceRef.current) {
        resetTraceDragState();
      }
      // Cancel any pending hover rAF so touch pinch doesn't flush stale hover updates
      if (hoverRafIdRef.current !== null) {
        cancelAnimationFrame(hoverRafIdRef.current);
        hoverRafIdRef.current = null;
      }
      pendingHoverPosRef.current = null;
      // Commit an in-progress transform instead of cancelling it. Only
      // fall back to cancel when there is nothing to commit, so
      // pendingTransformContoursRef is still cleared.
      if (!dispatchTransformUp()) {
        if (cancelTransformSession) {
          cancelTransformSession();
        } else {
          setTransformSession(null);
        }
      }
      // Same for the eraser: a cut stroke in progress is committed; a
      // stroke-mode sweep already applied incrementally.
      if (isErasingRef.current) {
        handleEraserPointerUp(e);
      } else {
        lastErasePosRef.current = null;
      }

      const curPenContour = activePenContourRef.current;
      if (curPenContour && curPenContour.nodes.length <= 1) {
        activePenContourRef.current = null;
        setActivePenContour(null);
        setSelectedNodeId(null);
      }

      const p1 = fingerTouches[0][1];
      const p2 = fingerTouches[1][1];
      const dist = Math.max(10, Math.hypot(p1.x - p2.x, p1.y - p2.y));
      const center = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };

      twoFingerLastCenterRef.current = center;
      twoFingerLastDistRef.current = dist;
      twoFingerStartDistRef.current = dist;
      twoFingerStartCenterRef.current = center;

      // Cache container bounding rect once at gesture start to eliminate forced reflows during pinch
      const fastRect = getContainerRectFast?.();
      if (fastRect) {
        twoFingerCachedContainerRectRef.current = {
          left: fastRect.left,
          top: fastRect.top,
          width: fastRect.width,
          height: fastRect.height,
        };
      } else if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        twoFingerCachedContainerRectRef.current = {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
        };
      } else {
        twoFingerCachedContainerRectRef.current = null;
      }

      // Snapshot gesture-start viewport for GPU CSS transform delta compositing
      const basePan = panRef.current as { x: number; y: number };
      const g = canvasGroupRef?.current;
      if (g) {
        const svgEl = g.ownerSVGElement;
        const rect = twoFingerCachedContainerRectRef.current;
        const vw = rect?.width || svgEl?.clientWidth || 0;
        const vh = rect?.height || svgEl?.clientHeight || 0;
        beginGpuSvgGestureTransform(g, zoomRef.current, basePan, vw, vh, pinchBaseRef);
      } else {
        pinchBaseRef.current = createGpuSvgTransformState(
          zoomRef.current,
          basePan,
          twoFingerCachedContainerRectRef.current?.width || 0,
          twoFingerCachedContainerRectRef.current?.height || 0
        );
      }
      return;
    }

    // Double tap on mobile screen -> quick toggle Fit / 100%
    if (e.pointerType === 'touch' && (toolMode === 'select' || (toolMode as string) === 'hand')) {
      const now = Date.now();
      const tap: TapPoint = { time: now, x: e.clientX, y: e.clientY };
      if (isDoubleTap(lastTapRef.current, tap) && touchPointersRef.current.size === 1) {
        lastTapRef.current = null;
        // On a contour, suppress the Fit toggle: the dblclick handler in
        // CanvasSvgStage moves to node-edit mode for the same double-tap,
        // and both actions must not fire at once. Fall through so this
        // pointerdown still selects the contour as usual.
        const canvasPos = screenToCanvas(e.clientX, e.clientY);
        const onContour = (opts.contoursRef.current || contoursLatestRef.current).some((c) =>
          isPointNearContour(canvasPos, c, 24 / zoomRef.current)
        );
        if (!onContour) {
          if (Math.abs(zoomRef.current - 1.0) < 0.08) {
            resetView('fit');
            showCanvasToast('画面にフィット');
          } else {
            resetView('100%');
            showCanvasToast('100% 等倍表示');
          }
          return;
        }
      } else {
        lastTapRef.current = tap;
      }
    }

    const pos = screenToCanvas(e.clientX, e.clientY);

    // Metrics drag detection (LSB or RSB delegated to hook)
    if (handleMetricsPointerDown(pos, e)) {
      interactionTokenRef.current.setActive(true);
      return;
    }

    // TRACE ADJUST DRAG: start dragging from anywhere on the canvas,
    // inside or outside the underdrawing frame. Pointer moves are handled
    // by handleTracePointerMove in handlePointerMove.
    if (toolMode === 'trace_adjust') {
      handleTraceAdjustPointerDown?.(e);
      return;
    }

    // RULER TOOL
    if (toolMode === 'ruler') {
      handleRulerPointerDown(pos, e);
      return;
    }

    // Guard drawing tools when glyph is locked
    if (isGlyphLocked && (toolMode === 'pen' || toolMode === 'brush' || toolMode === 'eraser' || toolMode === 'fill' || isShapeTool)) {
      showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
      return;
    }

    // In high-density canvas overlay mode, SVG handle hit circles are omitted,
    // so delegate handle grabs on selected contours before clearing selection.
    if (toolMode === 'pen' && !activePenContourRef.current && !nodeDragSessionRef.current) {
      if (handleNodePointerDownOnCanvas(pos, e, { skipDeselectOnMiss: true })) {
        activeDrawingPointerIdRef.current = e.pointerId;
        interactionTokenRef.current.setActive(true);
        return;
      }
    }

    // Set active drawing pointer for single-pointer tools
    activeDrawingPointerIdRef.current = e.pointerId;
    interactionTokenRef.current.setActive(true);

    // Auto-clear active selection on start drawing or erasing
    const hasActiveSelection =
      selectedContourIdsRef.current.length > 0 ||
      (selectedNodeIdRef.current !== null && !activePenContourRef.current);
    if (hasActiveSelection && isDrawingTool) {
      setSelectedContourIds([]);
      setSelectedContourId(null);
      setSelectedNodeId(null);
      setSelectedHandleType(null);
    }

    // PEN TOOL
    if (toolMode === 'pen') {
      const currentContour = activePenContourRef.current;
      let penPos = pos;

      // Shift key for next node placement: snap to 45 degree angle relative to previous node
      if (e.shiftKey && currentContour && currentContour.nodes.length > 0) {
        const prevNode = currentContour.nodes[currentContour.nodes.length - 1];
        const dx = penPos.x - prevNode.x;
        const dy = penPos.y - prevNode.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0) {
          const angle = Math.atan2(dy, dx);
          const snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
          penPos = {
            x: Number((prevNode.x + dist * Math.cos(snapped)).toFixed(2)),
            y: Number((prevNode.y + dist * Math.sin(snapped)).toFixed(2)),
          };
        }
      } else if (!e.altKey && (gridSettingsRef.current.snapToGuides === true || gridSettingsRef.current.snapToGrid)) {
        // M15: the in-progress path's existing vertices are snap
        // targets, so a new node aligns with vertices already placed.
        const snapRes = snapSinglePoint(
          pos,
          opts.contoursRef.current || contoursLatestRef.current,
          snapMetricsRef.current,
          customGuidelinesRef.current,
          getSnapThreshold(zoomRef.current, gesturePrefsRef.current.snapThresholdPx),
          gridSettingsRef.current,
          currentContour ? currentContour.nodes : undefined
        );
        penPos = snapRes.point;
        penSnapGuidesActiveRef.current = snapRes.activeGuides.length > 0;
        setActiveSnapGuides(snapRes.activeGuides);
      }

      if (!currentContour || currentContour.nodes.length === 0) {
        const firstId = generateId();
        const isSpiro = penMode === 'spiro';
        const firstSpiroType: SpiroPointType = opts.spiroPointType ?? 'g4';
        const firstSpiroPt: SpiroControlPoint = {
          id: firstId,
          x: penPos.x,
          y: penPos.y,
          type: firstSpiroType,
        };
        const firstNode: BezierNode = isSpiro
          ? solveSpiroToBezierNodes([firstSpiroPt], false)[0]
          : {
              id: firstId,
              x: penPos.x,
              y: penPos.y,
              type: 'corner',
            };
        const newContour: PathContour = {
          id: generateId(),
          closed: false,
          nodes: [firstNode],
          ...(isSpiro
            ? {
                spiroMeta: {
                  enabled: true,
                  points: [firstSpiroPt],
                },
              }
            : {}),
        };
        activePenContourRef.current = newContour;
        setActivePenContour(newContour);
        setSelectedContourId(newContour.id);
        setSelectedNodeId(firstNode.id);
        setSelectedHandleType(null);

        penDragHandleSessionRef.current = {
          startPos: penPos,
          nodeId: firstNode.id,
          nodeCountAtStart: 1,
          isDraggingHandle: false,
          lockedHandleIn: null,
        };
        setPenInteractionMeta({
          isDraggingHandle: false,
          isClosingPath: false,
          pointerType: e.pointerType || 'mouse',
          isShiftLocked: Boolean(e.shiftKey),
        });
        hoverCanvasPosRef.current = penPos;
        pendingHoverPosRef.current = penPos;
        setHoverCanvasPos(penPos);
        setPenMousePos(penPos);
        if (showTouchLoupe && e.pointerType === 'touch') {
          setTouchLoupeState({
            visible: true,
            screenX: e.clientX,
            screenY: e.clientY,
            canvasPos: penPos,
          });
        }
        return;
      }

      const firstNode = currentContour.nodes[0];
      const distToStart = Math.min(
        Math.hypot(penPos.x - firstNode.x, penPos.y - firstNode.y),
        Math.hypot(pos.x - firstNode.x, pos.y - firstNode.y)
      );
      const closeThreshold = getPenCloseThreshold(zoomRef.current, e.pointerType);

      if (currentContour.nodes.length >= 2 && distToStart <= closeThreshold) {
        if (currentContour.nodes.length < PEN_CLOSE_MIN_NODES) {
          showCanvasToast('パスを閉じるには3点以上が必要です', '2点のパスのまま続けられます');
          return;
        }
        const startAnchor = { x: firstNode.x, y: firstNode.y };
        penDragHandleSessionRef.current = {
          startPos: startAnchor,
          nodeId: firstNode.id,
          nodeCountAtStart: currentContour.nodes.length,
          isDraggingHandle: false,
          isClosingPath: true,
          lockedHandleIn: firstNode.handleIn ?? null,
          originalStartNode: firstNode,
        };
        setPenInteractionMeta({
          isDraggingHandle: false,
          isClosingPath: true,
          pointerType: e.pointerType || 'mouse',
          isShiftLocked: Boolean(e.shiftKey),
        });
        setSelectedNodeId(firstNode.id);
        setSelectedHandleType(null);
        hoverCanvasPosRef.current = startAnchor;
        pendingHoverPosRef.current = startAnchor;
        setHoverCanvasPos(startAnchor);
        setPenMousePos(startAnchor);
        if (showTouchLoupe && e.pointerType === 'touch') {
          setTouchLoupeState({
            visible: true,
            screenX: e.clientX,
            screenY: e.clientY,
            canvasPos: startAnchor,
          });
        }
        return;
      }

      const lastNode = currentContour.nodes[currentContour.nodes.length - 1];
      const reEditThreshold = getPenReEditThreshold(zoomRef.current, e.pointerType);
      const distToLast = Math.min(
        Math.hypot(penPos.x - lastNode.x, penPos.y - lastNode.y),
        Math.hypot(pos.x - lastNode.x, pos.y - lastNode.y)
      );
      if (distToLast <= reEditThreshold) {
        const lastAnchor = { x: lastNode.x, y: lastNode.y };
        penDragHandleSessionRef.current = {
          startPos: lastAnchor,
          nodeId: lastNode.id,
          nodeCountAtStart: currentContour.nodes.length,
          isDraggingHandle: false,
          isReEditingLast: true,
          lockedHandleIn: lastNode.handleIn ?? null,
          hadHandleOutBeforeReEdit: Boolean(lastNode.handleOut),
        };
        setPenInteractionMeta({
          isDraggingHandle: false,
          isClosingPath: false,
          pointerType: e.pointerType || 'mouse',
          isShiftLocked: Boolean(e.shiftKey),
        });
        setSelectedNodeId(lastNode.id);
        setSelectedHandleType(null);
        hoverCanvasPosRef.current = lastAnchor;
        pendingHoverPosRef.current = lastAnchor;
        setHoverCanvasPos(lastAnchor);
        setPenMousePos(lastAnchor);
        if (showTouchLoupe && e.pointerType === 'touch') {
          setTouchLoupeState({
            visible: true,
            screenX: e.clientX,
            screenY: e.clientY,
            canvasPos: lastAnchor,
          });
        }
        return;
      }

      const nextId = generateId();
      const isSpiroActive = penMode === 'spiro' || Boolean(currentContour.spiroMeta?.enabled);
      if (isSpiroActive) {
        const existingPoints: SpiroControlPoint[] =
          currentContour.spiroMeta?.points ??
          currentContour.nodes.map((n) => ({
            id: n.id,
            x: n.x,
            y: n.y,
            type: n.type === 'corner' ? 'corner' : 'g4',
          }));
        const nextSpiroPoints: SpiroControlPoint[] = [
          ...existingPoints,
          {
            id: nextId,
            x: penPos.x,
            y: penPos.y,
            type: opts.spiroPointType ?? 'g4',
          },
        ];
        const solvedNodes = solveSpiroToBezierNodes(nextSpiroPoints, false);
        const updatedContour: PathContour = {
          ...currentContour,
          nodes: solvedNodes,
          spiroMeta: {
            enabled: true,
            points: nextSpiroPoints,
          },
        };
        activePenContourRef.current = updatedContour;
        setActivePenContour(updatedContour);
        setSelectedNodeId(nextId);
        setSelectedHandleType(null);

        penDragHandleSessionRef.current = {
          startPos: penPos,
          nodeId: nextId,
          nodeCountAtStart: nextSpiroPoints.length,
          isDraggingHandle: false,
          lockedHandleIn: null,
        };
        setPenInteractionMeta({
          isDraggingHandle: false,
          isClosingPath: false,
          pointerType: e.pointerType || 'mouse',
          isShiftLocked: Boolean(e.shiftKey),
        });
        hoverCanvasPosRef.current = penPos;
        pendingHoverPosRef.current = penPos;
        setHoverCanvasPos(penPos);
        setPenMousePos(penPos);
        if (showTouchLoupe && e.pointerType === 'touch') {
          setTouchLoupeState({
            visible: true,
            screenX: e.clientX,
            screenY: e.clientY,
            canvasPos: penPos,
          });
        }
        return;
      }

      const nextNode: BezierNode = {
        id: nextId,
        x: penPos.x,
        y: penPos.y,
        type: 'corner',
      };
      const updatedContour = {
        ...currentContour,
        nodes: [...currentContour.nodes, nextNode],
      };
      activePenContourRef.current = updatedContour;
      setActivePenContour(updatedContour);
      setSelectedNodeId(nextNode.id);
      setSelectedHandleType(null);

      penDragHandleSessionRef.current = {
        startPos: penPos,
        nodeId: nextNode.id,
        nodeCountAtStart: updatedContour.nodes.length,
        isDraggingHandle: false,
        lockedHandleIn: null,
      };
      setPenInteractionMeta({
        isDraggingHandle: false,
        isClosingPath: false,
        pointerType: e.pointerType || 'mouse',
        isShiftLocked: Boolean(e.shiftKey),
      });
      hoverCanvasPosRef.current = penPos;
      pendingHoverPosRef.current = penPos;
      setHoverCanvasPos(penPos);
      setPenMousePos(penPos);
      if (showTouchLoupe && e.pointerType === 'touch') {
        setTouchLoupeState({
          visible: true,
          screenX: e.clientX,
          screenY: e.clientY,
          canvasPos: penPos,
        });
      }
      return;
    }

    // SHAPES TOOL
    if (isShapeTool) {
      handleShapePointerDown(pos, e);
      return;
    }

    // ERASER TOOL
    if (toolMode === 'eraser') {
      handleEraserPointerDown(pos, e);
      return;
    }

    // FILL TOOL
    if (toolMode === 'fill') {
      handleFillPointerDown?.(pos, e);
      return;
    }

    // BRUSH TOOL
    if (toolMode === 'brush') {
      handleBrushPointerDown(e, pos);
      return;
    }

    // NODE TOOL / SELECT TOOL
    if (toolMode === 'node' || toolMode === 'select') {
      if (nodeDragSessionRef.current) {
        return;
      }
      if (handleNodePointerDownOnCanvas(pos, e)) {
        return;
      }
      if (!e.shiftKey) {
        setSelectedContourIds([]);
        setSelectedContourId(null);
        setSelectedNodeId(null);
        setSelectedHandleType(null);
      }
      const nextMarquee = { start: pos, current: pos };
      marqueeSelectionRef.current = nextMarquee;
      setMarqueeSelection(nextMarquee);
    }
  }, [
    toolMode,
    isSpacePressed,
    palmRejectionMode,
    screenToCanvas,
    lsb,
    advanceWidth,
    lockGuidelines,
    handleTraceAdjustPointerDown,
    penMode,
    opts.spiroPointType,
    isShapeTool,
    nodeDragSessionRef,
    setIsPanning,
    panRef,
    panStartRef,
    setIsStylusActive,
    zoomRef,
    showCanvasToast,
    resetBrushDrawing,
    brushStrokePointsRef,
    activeBrushPathRef,
    setShapeStartPoint,
    setShapeCurrentPoint,
    setMarqueeSelection,
    setDraggingMetric,
    setDraggingGuidelineId,
    resetTraceDragState,
    setTransformSession,
    cancelTransformSession,
    isErasingRef,
    lastErasePosRef,
    setActivePenContour,
    setSelectedNodeId,
    resetView,
    handleRulerPointerDown,
    setSelectedContourIds,
    setSelectedContourId,
    setSelectedHandleType,
    setActiveSnapGuides,
    onCommitHistory,
    onChangeContours,
    opts.contoursRef,
    handleMetricsPointerDown,
    handleGuidelinePointerUp,
    handleShapePointerDown,
    handleShapePointerUp,
    handleEraserPointerDown,
    handleEraserPointerUp,
    handleFillPointerDown,
    handleBrushPointerDown,
    handleBrushPointerUp,
    handleNodePointerDownOnCanvas,
    handleNodeDragEnd,
    dispatchTransformUp,
    isGlyphLocked,
    isDrawingTool,
    isContextMenuOpen,
    onCloseContextMenu,
    cancelMarqueeRaf,
    getContainerRectFast,
    containerRef,
    canvasGroupRef,
    setSvgGesturing,
    showTouchLoupe,
  ]);

  const handlePointerMove = useCallback((e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'touch' && touchPointersRef.current.has(e.pointerId)) {
      touchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (palmRejectedPointerIdsRef.current.has(e.pointerId) && !isTwoFingerGestureRef.current) {
      const palmToastNow = Date.now();
      if (
        palmRejectionMode !== 'off' &&
        palmToastNow - lastPalmToastTimeRef.current >= 5000
      ) {
        lastPalmToastTimeRef.current = palmToastNow;
        showCanvasToast('パームリジェクション', 'ペン先以外の接触を自動ブロック中');
      }
      return;
    }

    // Isolate active drawing pointer from secondary pointer movements
    if (activeDrawingPointerIdRef.current !== null && e.pointerId !== activeDrawingPointerIdRef.current && !isTwoFingerGestureRef.current) {
      return;
    }

    // Live stylus pressure display: update during pointermove as well, not
    // only on pointerdown / pointerup. Throttled to one update per frame.
    if (e.pointerType === 'pen' && e.pressure > 0) {
      updateLivePressureThrottled(Math.round(calibrateStylusPressure(e.pressure) * 100));
    }

    // Multi-touch gestures (Pinch-to-zoom & 2-finger Pan)
    if (isTwoFingerGestureRef.current) {
      if (activeTwoFingerIdsRef.current) {
        const [id1, id2] = activeTwoFingerIdsRef.current;
        const p1 = touchPointersRef.current.get(id1);
        const p2 = touchPointersRef.current.get(id2);

        if (p1 && p2) {
          const curDist = Math.max(10, Math.hypot(p1.x - p2.x, p1.y - p2.y));
          const curCenter = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };

          if (twoFingerLastDistRef.current && twoFingerLastCenterRef.current && twoFingerStartCenterRef.current && twoFingerStartDistRef.current) {
            // Detect gesture movement from start to avoid accidental undo on touch release
            const totalCenterDist = Math.hypot(curCenter.x - twoFingerStartCenterRef.current.x, curCenter.y - twoFingerStartCenterRef.current.y);
            const totalPinchDelta = Math.abs(curDist - twoFingerStartDistRef.current);
            if (totalCenterDist > 8 || totalPinchDelta > 8) {
              hasMovedSignificantRef.current = true;
            }

            const distDelta = Math.abs(curDist - twoFingerLastDistRef.current);
            const centerDelta = Math.hypot(curCenter.x - twoFingerLastCenterRef.current.x, curCenter.y - twoFingerLastCenterRef.current.y);

            // Sub-pixel jitter deadband: skip minuscule finger trembling under 0.25px
            if (distDelta > 0.25 || centerDelta > 0.25) {
              // A3: any pinch movement means this is a pinch, not a tap.
              pinchStartedRef.current = true;
              // Use cached container rect to avoid synchronous layout reflow
              let cachedRect = twoFingerCachedContainerRectRef.current;
              if (!cachedRect) {
                const fastRect = getContainerRectFast?.();
                if (fastRect) {
                  cachedRect = {
                    left: fastRect.left,
                    top: fastRect.top,
                    width: fastRect.width,
                    height: fastRect.height,
                  };
                } else if (containerRef.current) {
                  const rect = containerRef.current.getBoundingClientRect();
                  cachedRect = {
                    left: rect.left,
                    top: rect.top,
                    width: rect.width,
                    height: rect.height,
                  };
                } else {
                  cachedRect = { left: 0, top: 0, width: 0, height: 0 };
                }
                twoFingerCachedContainerRectRef.current = cachedRect;
              }

              const curPan = panRef.current as { x: number; y: number };
              const transformed = computePinchTransform({
                currentZoom: zoomRef.current,
                currentPan: curPan,
                prevDist: twoFingerLastDistRef.current,
                curDist,
                prevCenter: twoFingerLastCenterRef.current,
                curCenter,
                containerLeft: cachedRect.left,
                containerTop: cachedRect.top,
                upm,
                viewportWidth: cachedRect.width,
                viewportHeight: cachedRect.height,
                minZoom: gesturePrefsRef.current.minZoom,
                maxZoom: gesturePrefsRef.current.maxZoom,
              });

              // Immediately update refs so successive pointermove events read exact state
              zoomRef.current = transformed.zoom;
              (panRef.current as { x: number; y: number }) = transformed.pan;

              // Batch direct DOM transform updates in requestAnimationFrame with ZERO React re-renders during pinch.
              // When the transformed view stays inside the cached SVG texture bounds and resolution range,
              // use pure GPU CSS translate3d + scale on the vector SVG to avoid per-frame SVG re-rasterization.
              pendingPinchUpdateRef.current = transformed;
              pendingViewportGenerationRef.current = getGpuTransformGeneration();
              if (pinchRafIdRef.current === null) {
                pinchRafIdRef.current = requestAnimationFrame(() => {
                  pinchRafIdRef.current = null;
                  const pending = pendingPinchUpdateRef.current;
                  if (!pending) return;
                  pendingPinchUpdateRef.current = null;
                  // A React-driven viewport change since this frame was
                  // queued already committed the new viewport; drop the
                  // stale target instead of resurrecting it from the
                  // pre-reset base.
                  if (
                    pendingViewportGenerationRef.current !== getGpuTransformGeneration() ||
                    (pinchBaseRef.current !== null &&
                      pinchBaseRef.current.generation !== getGpuTransformGeneration())
                  ) {
                    pinchBaseRef.current = null;
                    return;
                  }
                  setLiveViewport(pending.zoom, pending.pan);
                  const g = canvasGroupRef?.current;
                  if (g) {
                    const svgEl = g.ownerSVGElement;
                    const rect = twoFingerCachedContainerRectRef.current;
                    const vw = rect?.width || pinchBaseRef.current?.vw || svgEl?.clientWidth || 0;
                    const vh = rect?.height || pinchBaseRef.current?.vh || svgEl?.clientHeight || 0;
                    applyGpuSvgGestureTransform({
                      g,
                      targetZoom: pending.zoom,
                      targetPan: pending.pan,
                      vw,
                      vh,
                      stateRef: pinchBaseRef,
                    });
                  } else {
                    setLiveViewport(pending.zoom, pending.pan);
                    setZoom(pending.zoom);
                    setPan(pending.pan);
                  }
                });
              }

              twoFingerLastDistRef.current = curDist;
              twoFingerLastCenterRef.current = curCenter;
            }
          } else {
            twoFingerLastDistRef.current = curDist;
            twoFingerLastCenterRef.current = curCenter;
          }
        }
      }
      return;
    }

    // L12: update hover before the single-pointer pan / trace early returns
    // below, so desktop rulers and status-bar coordinates keep tracking.
    // (Skipped during 2-finger touch pinch above to avoid wasted rAF/re-renders.)
    updateHoverPos(screenToCanvas(e.clientX, e.clientY));

    // Spacebar / Hand Pan
    if (isPanningRef.current) {
      if (activePanPointerIdRef.current !== null && e.pointerId !== activePanPointerIdRef.current) {
        return;
      }
      // A wheel event may have moved panRef since this pan last wrote it.
      // Fold that delta into the anchor so the wheel's pan is kept
      // instead of being overwritten by the next move (finding 17).
      const lastWrittenPan = lastHandPanPanRef.current;
      if (lastWrittenPan) {
        const externalDx = (panRef.current as { x: number; y: number }).x - lastWrittenPan.x;
        const externalDy = (panRef.current as { x: number; y: number }).y - lastWrittenPan.y;
        if (externalDx !== 0 || externalDy !== 0) {
          panStartRef.current = {
            x: panStartRef.current.x - externalDx,
            y: panStartRef.current.y - externalDy,
          };
        }
      }
      const rawPan = {
        x: e.clientX - panStartRef.current.x,
        y: e.clientY - panStartRef.current.y,
      };
      const newPan = clampPan ? clampPan(rawPan, zoomRef.current) : rawPan;
      (panRef.current as { x: number; y: number }) = newPan;
      lastHandPanPanRef.current = { x: newPan.x, y: newPan.y };
      if (canvasGroupRef?.current) {
        pendingPinchUpdateRef.current = { zoom: zoomRef.current, pan: newPan };
        pendingViewportGenerationRef.current = getGpuTransformGeneration();
        if (pinchRafIdRef.current === null) {
          pinchRafIdRef.current = requestAnimationFrame(() => {
            pinchRafIdRef.current = null;
            const pending = pendingPinchUpdateRef.current;
            if (!pending) return;
            pendingPinchUpdateRef.current = null;
            // A React-driven viewport change since this frame was queued
            // already committed the new viewport; drop the stale pan
            // instead of rewriting <g> (and the live viewport) with it.
            if (pendingViewportGenerationRef.current !== getGpuTransformGeneration()) {
              return;
            }
            setLiveViewport(pending.zoom, pending.pan);
            const g = canvasGroupRef.current;
            if (g) {
              setSvgGesturing(true);
              g.setAttribute('transform', `translate(${pending.pan.x}, ${pending.pan.y}) scale(${pending.zoom})`);
            }
          });
        }
      } else {
        setLiveViewport(zoomRef.current, newPan);
        setPan(newPan);
      }
      return;
    }

    // Trace handle move
    if (handleTracePointerMove(e)) {
      return;
    }

    const pos = screenToCanvas(e.clientX, e.clientY);

    // General Crosshair direct DOM positioning (0ms latency, zero drift)
    if (generalCrosshairRef?.current) {
      if (
        !gridSettingsRef.current.showCursorCrosshair ||
        isSpacePressed ||
        isPanningRef.current ||
        toolMode === 'brush' ||
        toolMode === 'eraser' ||
        toolMode === 'hand' ||
        toolMode === 'trace_adjust'
      ) {
        if (generalCrosshairRef.current.style.display !== 'none') {
          generalCrosshairRef.current.style.display = 'none';
        }
      } else {
        generalCrosshairRef.current.setAttribute('transform', `translate(${pos.x}, ${pos.y})`);
        if (generalCrosshairRef.current.style.display !== '') {
          generalCrosshairRef.current.style.display = '';
        }
      }
    }

    // Eraser Reticle direct DOM positioning
    if (toolMode === 'eraser' && eraserReticleRef.current) {
      if (!gridSettingsRef.current.showCursorCrosshair || isSpacePressed || isPanningRef.current) {
        if (eraserReticleRef.current.style.display !== 'none') {
          eraserReticleRef.current.style.display = 'none';
        }
      } else {
        eraserReticleRef.current.setAttribute('transform', `translate(${pos.x}, ${pos.y})`);
        if (eraserReticleRef.current.style.display !== '') {
          eraserReticleRef.current.style.display = '';
        }
      }
    }

    // Drawing Reticle direct DOM positioning
    if (toolMode === 'brush' && drawingReticleRef.current) {
      if (!gridSettingsRef.current.showCursorCrosshair || isSpacePressed || isPanningRef.current) {
        if (drawingReticleRef.current.style.display !== 'none') {
          drawingReticleRef.current.style.display = 'none';
        }
      } else {
        drawingReticleRef.current.setAttribute('transform', `translate(${pos.x}, ${pos.y})`);
        if (drawingReticleRef.current.style.display !== '') {
          drawingReticleRef.current.style.display = '';
        }
      }
    }

    // Update hover position (throttled; see updateHoverPos). The early
    // call above already updated it for pan / pinch / trace moves, so
    // this is a no-op when the position did not change since.
    updateHoverPos(pos);

    // Guideline drag (delegated to hook)
    if (handleGuidelinePointerMove(pos)) {
      return;
    }

    // Active Ruler drag
    if (toolMode === 'ruler' && handleRulerPointerMove(pos, e)) {
      return;
    }

    // Metric drag (delegated to hook)
    if (handleMetricsPointerMove(pos)) {
      return;
    }

    // Marquee rectangular drag selection (rAF-batched)
    if (marqueeSelectionRef.current) {
      const nextMarquee = { ...marqueeSelectionRef.current, current: pos };
      marqueeSelectionRef.current = nextMarquee;
      pendingMarqueeRef.current = nextMarquee;
      if (marqueeRafIdRef.current === null) {
        marqueeRafIdRef.current = requestAnimationFrame(() => {
          marqueeRafIdRef.current = null;
          const pending = pendingMarqueeRef.current;
          pendingMarqueeRef.current = null;
          if (pending) {
            setMarqueeSelection(pending);
          }
        });
      }
      return;
    }

    // Active bounding box transform (delegated to hook). If a mouse pointer
    // moves with button 1 released (e.g. pointerup happened outside iframe),
    // finalize/clear the transform session before dispatch so hover never stretches.
    if (e.pointerType === 'mouse' && typeof e.buttons === 'number' && (e.buttons & 1) === 0) {
      dispatchTransformUp();
    } else if (dispatchTransformMove(pos, e)) {
      return;
    }

    // Eraser sweep
    if (toolMode === 'eraser' && isErasingRef.current) {
      handleEraserPointerMove(pos, e);
      return;
    }

    // Brush sweep
    if (toolMode === 'brush') {
      if (handleBrushPointerMove(e)) return;
    }

    // Shape creation
    if (isShapeTool && shapeStartPointRef.current) {
      handleShapePointerMove(pos, e);
      return;
    }

    // Node / Select / Pen-handle drag takes priority over pen rubber-band move so
    // dragging an existing contour's handle in pen mode never freezes.
    if (handleNodeDragMove(e, pos)) {
      return;
    }

    // Pen tool handle drag & rubber-band. B-new-5: the pen position is
    // written to the pen-only external store through schedulePenMousePos
    // (rAF-batched, at most once per frame) so the rubber-band tracks
    // the pointer with at most one frame of lag instead of re-rendering
    // the preview on every move event.
    if (toolMode === 'pen') {
      const currentContour = activePenContourRef.current;
      const session = penDragHandleSessionRef.current;

      if (session && currentContour) {
        schedulePenMousePos(pos);
        pendingPenHandleMoveRef.current = {
          pos,
          shiftKey: Boolean(e.shiftKey),
          altKey: Boolean(e.altKey),
          pointerType: e.pointerType || 'mouse',
          clientX: e.clientX,
          clientY: e.clientY,
        };
        if (penHandleMoveRafRef.current === null) {
          // Leading-edge synchronous commit + same-frame rAF coalescing
          let didRunSync = false;
          const rafId = requestAnimationFrame(() => {
            didRunSync = true;
            penHandleMoveRafRef.current = null;
            const pending = pendingPenHandleMoveRef.current;
            pendingPenHandleMoveRef.current = null;
            if (pending) {
              applyPenHandleMove(pending);
            }
          });
          if (!didRunSync) {
            penHandleMoveRafRef.current = rafId;
            const pending = pendingPenHandleMoveRef.current;
            pendingPenHandleMoveRef.current = null;
            if (pending) {
              applyPenHandleMove(pending);
            }
          }
        }
        return;
      }

      // Live snap & Shift 45° preview when aiming the next anchor point
      let resolvedPos = pos;
      if (e.shiftKey && currentContour && currentContour.nodes.length > 0) {
        const prevNode = currentContour.nodes[currentContour.nodes.length - 1];
        const dx = pos.x - prevNode.x;
        const dy = pos.y - prevNode.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0) {
          const angle = Math.atan2(dy, dx);
          const snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
          resolvedPos = {
            x: Number((prevNode.x + dist * Math.cos(snapped)).toFixed(2)),
            y: Number((prevNode.y + dist * Math.sin(snapped)).toFixed(2)),
          };
        }
        if (penSnapGuidesActiveRef.current) {
          penSnapGuidesActiveRef.current = false;
          setActiveSnapGuides([]);
        }
      } else if (!e.altKey && (gridSettingsRef.current.snapToGuides === true || gridSettingsRef.current.snapToGrid)) {
        // M15: same-path vertices are snap targets in the preview too.
        const snapRes = snapSinglePoint(
          pos,
          opts.contoursRef.current || contoursLatestRef.current,
          snapMetricsRef.current,
          customGuidelinesRef.current,
          getSnapThreshold(zoomRef.current, gesturePrefsRef.current.snapThresholdPx),
          gridSettingsRef.current,
          currentContour ? currentContour.nodes : undefined
        );
        resolvedPos = snapRes.point;
        if (snapRes.activeGuides.length > 0 || penSnapGuidesActiveRef.current) {
          penSnapGuidesActiveRef.current = snapRes.activeGuides.length > 0;
          setActiveSnapGuides(snapRes.activeGuides);
        }
      } else if (penSnapGuidesActiveRef.current) {
        penSnapGuidesActiveRef.current = false;
        setActiveSnapGuides([]);
      }

      if (currentContour && currentContour.nodes.length >= PEN_CLOSE_MIN_NODES) {
        const firstNode = currentContour.nodes[0];
        const closeThreshold = getPenCloseThreshold(zoomRef.current, e.pointerType);
        const nearStart =
          Math.hypot(pos.x - firstNode.x, pos.y - firstNode.y) <= closeThreshold ||
          Math.hypot(resolvedPos.x - firstNode.x, resolvedPos.y - firstNode.y) <= closeThreshold;
        if (nearStart) {
          resolvedPos = { x: firstNode.x, y: firstNode.y };
          if (penSnapGuidesActiveRef.current) {
            penSnapGuidesActiveRef.current = false;
            setActiveSnapGuides([]);
          }
        }
      }

      schedulePenMousePos(resolvedPos);
      setPenInteractionMeta({
        isDraggingHandle: false,
        isClosingPath: false,
        pointerType: e.pointerType || 'mouse',
        isShiftLocked: Boolean(e.shiftKey),
      });

      if (showTouchLoupe && e.pointerType === 'touch' && currentContour) {
        setTouchLoupeState({
          visible: true,
          screenX: e.clientX,
          screenY: e.clientY,
          canvasPos: resolvedPos,
        });
      }

      if (currentContour) {
        return;
      }
    }
  }, [
    handleTracePointerMove,
    screenToCanvas,
    toolMode,
    setActiveSnapGuides,
    isSpacePressed,
    updateLivePressureThrottled,
    updateHoverPos,
    handleGuidelinePointerMove,
    handleRulerPointerMove,
    handleMetricsPointerMove,
    setMarqueeSelection,
    dispatchTransformMove,
    isErasingRef,
    handleEraserPointerMove,
    handleBrushPointerMove,
    isShapeTool,
    handleShapePointerMove,
    handleNodeDragMove,
    panStartRef,
    panRef,
    setPan,
    zoomRef,
    setZoom,
    clampPan,
    containerRef,
    canvasGroupRef,
    getContainerRectFast,
    upm,
    setSvgGesturing,
    eraserReticleRef,
    drawingReticleRef,
    generalCrosshairRef,
    schedulePenMousePos,
    applyPenHandleMove,
    penMode,
    setActivePenContour,
    setSelectedHandleType,
    setTouchLoupeState,
    showTouchLoupe,
  ]);

  const handlePointerUp = useCallback((e: React.PointerEvent<SVGSVGElement>) => {
    if (e.nativeEvent) {
      resolvedHandledPointerEventsRef.current.add(e.nativeEvent);
    }
    const prevActiveDrawingId = activeDrawingPointerIdRef.current;
    const isUnrelatedPointerDuringActiveStroke =
      (prevActiveDrawingId !== null && prevActiveDrawingId !== e.pointerId) ||
      (e.pointerType === 'touch' && isPenDrawingRef.current);
    if (!isUnrelatedPointerDuringActiveStroke) {
      setTouchLoupeState((prev: any) => (prev.visible ? { ...prev, visible: false } : prev));
    }
    if (activeDrawingPointerIdRef.current === e.pointerId) {
      activeDrawingPointerIdRef.current = null;
    }
    try {
      if (e.currentTarget?.hasPointerCapture?.(e.pointerId)) {
        opts.explicitlyReleasedPointersRef?.current.set(e.pointerId, Date.now());
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignored
    }

    const wasTouch = e.pointerType === 'touch';
    const wasPalmRejected = palmRejectedPointerIdsRef.current.delete(e.pointerId);
    touchPointersRef.current.delete(e.pointerId);
    pointerTypesRef.current.delete(e.pointerId);
    const activePtrType =
      activeDrawingPointerIdRef.current !== null
        ? pointerTypesRef.current.get(activeDrawingPointerIdRef.current)
        : undefined;
    if (
      touchPointersRef.current.size === 0 &&
      (activeDrawingPointerIdRef.current === null ||
        (wasTouch && activePtrType !== 'pen' && activePtrType !== 'mouse'))
    ) {
      activeDrawingPointerIdRef.current = null;
    }

    if (isUnrelatedPointerDuringActiveStroke && !isTwoFingerGestureRef.current) {
      return;
    }

    if (wasPalmRejected && !isTwoFingerGestureRef.current && touchPointersRef.current.size === 0) {
      maxTouchCountRef.current = 0;
      hasMovedSignificantRef.current = false;
      pinchStartedRef.current = false;
      if (palmRejectionMode !== 'off') {
        const palmToastNow = Date.now();
        if (palmToastNow - lastPalmToastTimeRef.current >= 5000) {
          lastPalmToastTimeRef.current = palmToastNow;
          showCanvasToast('パームリジェクション', 'ペン先以外の接触を自動ブロック中');
        }
      }
      return;
    }

    if (e.pointerType === 'pen') {
      isPenDrawingRef.current = false;
      lastPenActiveTimeRef.current = Date.now();
      if (lastPressureValRef.current !== null) {
        setLiveStylusPressure(lastPressureValRef.current);
      }
    }

    // Multi-touch gestures (Undo on 2-finger tap, Redo on 3-finger tap)
    if (wasTouch && touchPointersRef.current.size === 0) {
      const duration = Date.now() - touchStartTimeRef.current;
      const touchCount = maxTouchCountRef.current;
      const didNotMove = !hasMovedSignificantRef.current;
      // A3: tap Undo/Redo only fires when no pinch started. A pinch starts
      // when the 2nd finger arrives after the 1st was already held, or when
      // the fingers move during the gesture.
      const wasPinch = pinchStartedRef.current;

      maxTouchCountRef.current = 0;
      hasMovedSignificantRef.current = false;
      pinchStartedRef.current = false;

      // H17: never fire tap Undo/Redo while a pen path or another
      // drawing session is uncommitted. Keyboard Ctrl+Z is already
      // blocked during pen drawing for the same reason; a two-finger
      // tap must not undo the contours underneath the open path.
      const hasUncommittedDrawing =
        activePenContourRef.current !== null ||
        brushStrokePointsRef.current.length > 0 ||
        isErasingRef.current ||
        shapeStartPointRef.current !== null ||
        nodeDragSessionRef.current !== null;
      if (duration < 380 && didNotMove && !wasPinch && !hasUncommittedDrawing) {
        if (touchCount === 2 && gesturePrefsRef.current.enableTwoFingerUndo && onUndo) {
          const hadPinch = pinchBaseRef.current !== null;
          commitDirectPinchToDom();
          // A wheel move made just before the pinch changed the refs
          // without committing them to React state; commit them here so
          // the re-render triggered by the undo does not snap the
          // viewport back to the pre-wheel values.
          if (hadPinch) {
            setZoom(zoomRef.current);
            setPan(panRef.current);
          }
          setSvgGesturing(false);
          onUndo();
          isTwoFingerGestureRef.current = false;
          twoFingerCooldownUntilRef.current = Date.now() + 150;
          activeTwoFingerIdsRef.current = null;
          twoFingerCachedContainerRectRef.current = null;
          return;
        } else if (touchCount === 3 && gesturePrefsRef.current.enableThreeFingerRedo && onRedo) {
          const hadPinch = pinchBaseRef.current !== null;
          commitDirectPinchToDom();
          if (hadPinch) {
            setZoom(zoomRef.current);
            setPan(panRef.current);
          }
          setSvgGesturing(false);
          onRedo();
          isTwoFingerGestureRef.current = false;
          twoFingerCooldownUntilRef.current = Date.now() + 150;
          activeTwoFingerIdsRef.current = null;
          twoFingerCachedContainerRectRef.current = null;
          return;
        }
      }
    }

    if (isTwoFingerGestureRef.current) {
      if (touchPointersRef.current.size < 2 && pinchBaseRef.current !== null) {
        // Flush exact SVG transform, clear GPU CSS delta, and commit once to React
        // so rulers, node handle sizes, grid fade, and status bar % sync crisply.
        commitDirectPinchToDom();
        setSvgGesturing(false);
        const finalPan = panRef.current as { x: number; y: number };
        setLiveViewport(zoomRef.current, finalPan);
        setZoom(zoomRef.current);
        setPan(finalPan);
        twoFingerLastCenterRef.current = null;
        twoFingerLastDistRef.current = null;
        twoFingerStartDistRef.current = null;
        twoFingerStartCenterRef.current = null;
      }
      if (touchPointersRef.current.size === 0) {
        // A2: make sure no node drag session survives the gesture. The
        // early return below skips the handleNodeDragEnd() at the end of
        // this handler, so end it here.
        if (nodeDragSessionRef.current) {
          handleNodeDragEnd();
          nodeDragSessionRef.current = null;
        }
        pinchStartedRef.current = false;
        isTwoFingerGestureRef.current = false;
        twoFingerCooldownUntilRef.current = Date.now() + 150;
        activeTwoFingerIdsRef.current = null;
        twoFingerCachedContainerRectRef.current = null;
      }
      return;
    }

    // Flush any non-2-finger pan rAF & gesturing flag
    if (pinchRafIdRef.current !== null) {
      cancelAnimationFrame(pinchRafIdRef.current);
      pinchRafIdRef.current = null;
    }
    pendingPinchUpdateRef.current = null;
    setSvgGesturing(false);

    if (touchPointersRef.current.size < 2) {
      twoFingerLastCenterRef.current = null;
      twoFingerLastDistRef.current = null;
      twoFingerStartDistRef.current = null;
      twoFingerStartCenterRef.current = null;
      twoFingerCachedContainerRectRef.current = null;
    }

    // Reset dragging states and commit pan if we were dragging with Hand/Space
    if (isPanningRef.current) {
      if (activePanPointerIdRef.current !== null && e.pointerId !== activePanPointerIdRef.current) {
        return;
      }
      const finalPan = clampPan
        ? clampPan(panRef.current as { x: number; y: number }, zoomRef.current)
        : (panRef.current as { x: number; y: number });
      (panRef.current as { x: number; y: number }) = finalPan;
      setPan(finalPan);
    }
    lastHandPanPanRef.current = null;
    activePanPointerIdRef.current = null;
    isPanningRef.current = false;
    setIsPanning(false);
    resetTraceDragState();
    handleMetricsPointerUp();
    handleGuidelinePointerUp();

    // Resolve Marquee Selection on release
    const currentMarquee = pendingMarqueeRef.current ?? marqueeSelectionRef.current;
    cancelMarqueeRaf();
    if (currentMarquee) {
      const minX = Math.min(currentMarquee.start.x, currentMarquee.current.x);
      const maxX = Math.max(currentMarquee.start.x, currentMarquee.current.x);
      const minY = Math.min(currentMarquee.start.y, currentMarquee.current.y);
      const maxY = Math.max(currentMarquee.start.y, currentMarquee.current.y);
      const boxW = maxX - minX;
      const boxH = maxY - minY;

      // L11: the click-vs-marquee threshold must be constant on screen
      // (4 screen px), not 4 canvas units.
      const marqueeThreshold = 4 / (zoomRef.current || 1);
      if (boxW > marqueeThreshold || boxH > marqueeThreshold) {
        const liveContours = opts.contoursRef.current || contoursLatestRef.current;
        if (toolMode === 'node') {
          if (showNodes) {
            const capturedNodeIds: string[] = [];
            const capturedContourIds: string[] = [];
            const activeContourSet = new Set(selectedContourIdsRef.current);
            for (const contour of liveContours) {
              if (nodeStyle === 'selected_only' && !activeContourSet.has(contour.id)) {
                continue;
              }
              let hasNode = false;
              for (const node of contour.nodes) {
                if (node.x >= minX && node.x <= maxX && node.y >= minY && node.y <= maxY) {
                  capturedNodeIds.push(node.id);
                  hasNode = true;
                }
              }
              if (hasNode) {
                capturedContourIds.push(contour.id);
              }
            }

            if (capturedNodeIds.length > 0) {
              const nextNodeIds = e.shiftKey
                ? Array.from(new Set([...(selectedNodeIdsRef.current || []), ...capturedNodeIds]))
                : capturedNodeIds;
              const nextContourIds = e.shiftKey
                ? Array.from(new Set([...selectedContourIdsRef.current, ...capturedContourIds]))
                : capturedContourIds;

              setSelectedNodeIds?.(nextNodeIds);
              setSelectedContourIds(nextContourIds);
              showCanvasToast(`${capturedNodeIds.length} 個の頂点を囲み選択しました`);
            }
          }
        } else if (toolMode === 'select') {
          const capturedContourIds: string[] = [];
          for (const contour of liveContours) {
            if (contour.nodes.length === 0) continue;
            const cBbox = getContourBoundingBox(contour);
            if (
              !Number.isFinite(cBbox.minX) ||
              !Number.isFinite(cBbox.maxX) ||
              !Number.isFinite(cBbox.minY) ||
              !Number.isFinite(cBbox.maxY)
            ) {
              continue;
            }
            const intersects = !(
              cBbox.maxX < minX ||
              cBbox.minX > maxX ||
              cBbox.maxY < minY ||
              cBbox.minY > maxY
            );
            if (intersects) {
              capturedContourIds.push(contour.id);
            }
          }

          if (capturedContourIds.length > 0) {
            const nextContourIds = e.shiftKey
              ? Array.from(new Set([...selectedContourIdsRef.current, ...capturedContourIds]))
              : capturedContourIds;
            setSelectedContourIds(nextContourIds);
            showCanvasToast(`${capturedContourIds.length} 個の輪郭を囲み選択しました`);
          }
        }
      }
      marqueeSelectionRef.current = null;
      setMarqueeSelection(null);
    }

    // Finish Pen Tool Drag/Click determination
    if (toolMode === 'pen') {
      flushPendingPenHandleMove();
      setPenInteractionMeta({
        isDraggingHandle: false,
        isClosingPath: false,
        isShiftLocked: false,
      });
      if (penDragHandleSessionRef.current) {
        const session = penDragHandleSessionRef.current;
        const currentContour = activePenContourRef.current;
        const isSessionStale =
          !currentContour ||
          (session.nodeCountAtStart !== undefined &&
            currentContour.nodes.length !== session.nodeCountAtStart) ||
          !currentContour.nodes.some((n) => n.id === session.nodeId) ||
          (session.isClosingPath && currentContour.nodes.length < PEN_CLOSE_MIN_NODES);
        if (currentContour && !isSessionStale) {
          if (isGlyphLocked && session.isClosingPath) {
            activePenContourRef.current = null;
            setActivePenContour(null);
            penDragHandleSessionRef.current = null;
            cancelScheduledPenMousePos();
            setPenMousePos(null);
            resetPenInteractionMeta();
            showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
            return;
          }
          if (session.isClosingPath && currentContour.nodes.length < PEN_CLOSE_MIN_NODES) {
            showCanvasToast('パスを閉じるには3点以上が必要です', '2点のパスのまま続けられます');
          } else if (session.isClosingPath && currentContour.nodes.length >= PEN_CLOSE_MIN_NODES) {
            const isSpiroClosed = Boolean(currentContour.spiroMeta?.enabled);
            const nodes = isSpiroClosed
              ? solveSpiroToBezierNodes(currentContour.spiroMeta!.points, true)
              : applyClosingHandleSymmetry(
                  [
                    !session.isDraggingHandle && session.originalStartNode
                      ? { ...session.originalStartNode }
                      : { ...currentContour.nodes[0] },
                    ...currentContour.nodes.slice(1),
                  ],
                  session.isDraggingHandle
                );

            const closedContour: PathContour = {
              ...currentContour,
              closed: true,
              nodes,
            };
            const baseContours = opts.contoursRef.current || contoursLatestRef.current;
            let resultContours: PathContour[] = [closedContour];
            let didSelfMerge = false;
            if (opts.autoResolveBrushOverlap && hasContourIntersections([closedContour])) {
              try {
                const selfMerged = unionContours([closedContour], 1.2, true);
                if (selfMerged && selfMerged.length > 0) {
                  resultContours = selfMerged;
                  didSelfMerge = true;
                }
              } catch (err) {
                console.warn('Pen self-merge fallback:', err);
              }
            }
            const nextContours = [...baseContours, ...resultContours];
            onCommitHistory?.();
            opts.contoursRef.current = nextContours;
            onChangeContours(nextContours, { skipHistory: true });
            activePenContourRef.current = null;
            setActivePenContour(null);
            setSelectedContourId(resultContours[0]?.id ?? null);
            setSelectedContourIds(resultContours.map((c) => c.id));
            setSelectedNodeId(null);
            setSelectedHandleType(null);
            penSnapGuidesActiveRef.current = false;
            setActiveSnapGuides([]);
            penDragHandleSessionRef.current = null;
            cancelScheduledPenMousePos();
            setPenMousePos(null);
            resetPenInteractionMeta();
            showCanvasToast(
              didSelfMerge ? 'ペンパスを閉じて交差を結合しました' : 'ペンパスを閉じました（塗り輪郭）',
              didSelfMerge ? `${resultContours.length} 個の輪郭` : `${closedContour.nodes.length} 頂点`
            );
            return;
          }

          if (session.isReEditingLast) {
            if (!session.isDraggingHandle && session.hadHandleOutBeforeReEdit) {
              const updatedNodes = currentContour.nodes.map((node) => {
                if (node.id !== session.nodeId) return node;
                return {
                  ...node,
                  type: 'corner' as const,
                  handleOut: null,
                };
              });
              const updatedContour = { ...currentContour, nodes: updatedNodes };
              activePenContourRef.current = updatedContour;
              setActivePenContour(updatedContour);
              showCanvasToast('次セグメントを直線（角）に切替', 'このまま直線で続けられます');
            }
          } else if (currentContour.spiroMeta?.enabled || penMode === 'spiro') {
            // Keep Spiro solver synchronization intact
          } else if (penMode === 'corner' || !session.isDraggingHandle) {
            // Corner mode or single click (< 3px movement): Sharp corner vertex with no handles (linear segment)
            const updatedNodes = currentContour.nodes.map((node) => {
              if (node.id !== session.nodeId) return node;
              return {
                ...node,
                type: 'corner' as const,
                handleIn: null,
                handleOut: null,
              };
            });
            const updatedContour = { ...currentContour, nodes: updatedNodes };
            activePenContourRef.current = updatedContour;
            setActivePenContour(updatedContour);
          } else {
            // Dragged (>= 3px): Smooth cubic curve with symmetric handles (or corner if Alt pressed)
            const isAlt = e.altKey;
            const updatedNodes = currentContour.nodes.map((node) => {
              if (node.id !== session.nodeId) return node;
              return {
                ...node,
                type: isAlt ? ('corner' as const) : ('smooth' as const),
              };
            });
            const updatedContour = { ...currentContour, nodes: updatedNodes };
            activePenContourRef.current = updatedContour;
            setActivePenContour(updatedContour);
          }
        }
        penDragHandleSessionRef.current = null;
      }
      handleNodeDragEnd();
      setSelectedHandleType(null);
      penSnapGuidesActiveRef.current = false;
      setActiveSnapGuides([]);
      return;
    } else {
      penDragHandleSessionRef.current = null;
    }

    // Finish Ruler
    if (toolMode === 'ruler') {
      handleRulerPointerUp(e);
      return;
    }

    // Finish Transform (delegated to hook)
    if (dispatchTransformUp()) {
      interactionTokenRef.current.setActive(false);
      return;
    }

    // Finish Eraser
    if (toolMode === 'eraser') {
      handleEraserPointerUp(e);
      interactionTokenRef.current.setActive(false);
      return;
    }

    // Finish Fill
    if (toolMode === 'fill') {
      interactionTokenRef.current.setActive(false);
      return;
    }

    // Finish Shape
    if (isShapeTool && shapeStartPointRef.current) {
      handleShapePointerUp(e);
      interactionTokenRef.current.setActive(false);
      return;
    }

    // Finish Brush
    if (toolMode === 'brush') {
      handleBrushPointerUp(e);
      interactionTokenRef.current.setActive(false);
      return;
    }

    // Finish Node Drag
    handleNodeDragEnd();
    interactionTokenRef.current.setActive(false);
  }, [
    setTouchLoupeState,
    setLiveStylusPressure,
    setSvgGesturing,
    commitDirectPinchToDom,
    setZoom,
    setPan,
    zoomRef,
    panRef,
    clampPan,
    onUndo,
    onRedo,
    setIsPanning,
    resetTraceDragState,
    handleMetricsPointerUp,
    handleGuidelinePointerUp,
    setMarqueeSelection,
    opts.contoursRef,
    onCommitHistory,
    onChangeContours,
    setSelectedNodeIds,
    setSelectedContourIds,
    setSelectedContourId,
    setSelectedNodeId,
    showCanvasToast,
    toolMode,
    handleRulerPointerUp,
    dispatchTransformUp,
    handleEraserPointerUp,
    isShapeTool,
    handleShapePointerUp,
    handleBrushPointerUp,
    handleNodeDragEnd,
    setActivePenContour,
    setSelectedHandleType,
    setActiveSnapGuides,
    penMode,
    cancelMarqueeRaf,
    cancelScheduledPenMousePos,
    flushPendingPenHandleMove,
  ]);

  const handlePointerCancel = useCallback((e: React.PointerEvent<SVGSVGElement>) => {
    if (e.nativeEvent) {
      resolvedHandledPointerEventsRef.current.add(e.nativeEvent);
    }
    cancelMarqueeRaf();
    try {
      if ((e.currentTarget as Element).hasPointerCapture?.(e.pointerId)) {
        opts.explicitlyReleasedPointersRef?.current.set(e.pointerId, Date.now());
        (e.currentTarget as Element).releasePointerCapture?.(e.pointerId);
      }
    } catch {
      // Ignored
    }

    if (activeDrawingPointerIdRef.current === e.pointerId) {
      activeDrawingPointerIdRef.current = null;
    }
    if (activePanPointerIdRef.current === e.pointerId) {
      activePanPointerIdRef.current = null;
    }

    const cancelledPointerType = pointerTypesRef.current.get(e.pointerId) || e.pointerType;
    palmRejectedPointerIdsRef.current.delete(e.pointerId);
    pointerTypesRef.current.delete(e.pointerId);
    touchPointersRef.current.delete(e.pointerId);

    if (cancelledPointerType === 'pen' || isPenDrawingRef.current) {
      isPenDrawingRef.current = false;
      setLiveStylusPressure(0);
    }

    commitDirectPinchToDom();
    setSvgGesturing(false);

    if (isTwoFingerGestureRef.current || touchPointersRef.current.size < 2) {
      isTwoFingerGestureRef.current = false;
      pinchStartedRef.current = false;
      activeTwoFingerIdsRef.current = null;
      twoFingerLastCenterRef.current = null;
      twoFingerLastDistRef.current = null;
      twoFingerStartDistRef.current = null;
      twoFingerStartCenterRef.current = null;
      twoFingerCachedContainerRectRef.current = null;
      if (touchPointersRef.current.size === 0) {
        maxTouchCountRef.current = 0;
        hasMovedSignificantRef.current = false;
      }
      const syncedPan = clampPan
        ? clampPan(panRef.current as { x: number; y: number }, zoomRef.current)
        : (panRef.current as { x: number; y: number });
      (panRef.current as { x: number; y: number }) = syncedPan;
      setLiveViewport(zoomRef.current, syncedPan);
      setZoom(zoomRef.current);
      setPan(syncedPan);
    }

    if (isPanningRef.current) {
      isPanningRef.current = false;
      setIsPanning(false);
    }
    lastHandPanPanRef.current = null;

    // Discard in-progress interactions without committing partial work or triggering tap undo/redo
    penDragHandleSessionRef.current = null;
    penSnapGuidesActiveRef.current = false;
    cancelPendingPenHandleMove();
    cancelScheduledPenMousePos();
    setPenMousePos(null);
    resetPenInteractionMeta();
    // H6: cancel the node drag properly instead of just dropping the
    // session: restore the pre-drag contour, drop the pending RAF
    // update, and clear the handle selection, or the next hover moves
    // the selected node.
    if (handleNodeDragCancel) {
      handleNodeDragCancel();
    } else {
      nodeDragSessionRef.current = null;
    }
    marqueeSelectionRef.current = null;
    setMarqueeSelection(null);
    setShapeStartPoint(null);
    setShapeCurrentPoint(null);
    handleMetricsPointerCancel();
    setDraggingGuidelineId(null);
    setActiveSnapGuides([]);
    setTouchLoupeState((prev: any) => (prev.visible ? { ...prev, visible: false } : prev));
    resetTraceDragState();
    resetBrushDrawing?.();
    if (activeBrushPathRef.current) {
      activeBrushPathRef.current.setAttribute('d', '');
    }
    if (!handleEraserPointerCancel?.(e)) {
      isErasingRef.current = false;
      lastErasePosRef.current = null;
      resetEraserVisuals();
    }
    if (drawingReticleRef.current) drawingReticleRef.current.style.display = 'none';
    if (eraserReticleRef.current) eraserReticleRef.current.style.display = 'none';
    if (generalCrosshairRef?.current) generalCrosshairRef.current.style.display = 'none';
    if (cancelTransformSession) {
      cancelTransformSession();
    } else {
      setTransformSession(null);
    }
    interactionTokenRef.current.setActive(false);
  }, [
    setLiveStylusPressure,
    setSvgGesturing,
    commitDirectPinchToDom,
    setZoom,
    setPan,
    zoomRef,
    panRef,
    clampPan,
    setIsPanning,
    nodeDragSessionRef,
    handleNodeDragCancel,
    setMarqueeSelection,
    setShapeStartPoint,
    setShapeCurrentPoint,
    handleMetricsPointerCancel,
    setDraggingGuidelineId,
    setActiveSnapGuides,
    setTouchLoupeState,
    resetTraceDragState,
    resetBrushDrawing,
    activeBrushPathRef,
    isErasingRef,
    lastErasePosRef,
    handleEraserPointerCancel,
    resetEraserVisuals,
    drawingReticleRef,
    eraserReticleRef,
    generalCrosshairRef,
    cancelTransformSession,
    setTransformSession,
    cancelMarqueeRaf,
    cancelScheduledPenMousePos,
    cancelPendingPenHandleMove,
  ]);

  return {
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
  };
}
