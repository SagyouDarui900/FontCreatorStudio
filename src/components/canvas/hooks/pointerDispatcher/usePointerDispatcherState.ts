import { useRef, useEffect } from 'react';
import {
  Point,
  PathContour,
  GridSettings,
  CustomGuideline,
  SnapMetrics,
} from '../../../../types';
import { usePointerMetricsDrag } from '../usePointerMetricsDrag';
import { usePointerTransformDispatch } from '../usePointerTransformDispatch';
import { usePointerGuidelineDrag } from '../usePointerGuidelineDrag';
import { usePointerPenHandleDrag } from '../usePointerPenHandleDrag';
import { usePointerThrottledStores } from '../usePointerThrottledStores';
import { usePointerViewportGestures } from '../usePointerViewportGestures';
import {
  resetPenInteractionMeta,
  PEN_CLOSE_MIN_NODES,
} from '../../penMouseStore';
import { useUserPreferences } from '../../../../contexts/UserPreferencesContext';
import { createActiveInteractionToken } from '../../../../utils/activeInteractionStore';
import type {
  TapPoint,
  UseCanvasPointerDispatcherOptions,
} from '../pointerDispatcherTypes';

export function usePointerDispatcherState(opts: UseCanvasPointerDispatcherOptions) {
  const {
    setZoom,
    setPan,
    zoomRef,
    panRef,
    canvasGroupRef,
    isPanning,
    toolMode,
    isShapeTool,
    penMode,
    setLiveStylusPressure,
    contours,
    selectedContourIds,
    selectedNodeId,
    selectedNodeIds,
    setSelectedHandleType,
    marqueeSelection,
    setTouchLoupeState,
    showTouchLoupe = true,
    lsb,
    advanceWidth,
    onChangeLsb,
    onChangeAdvanceWidth,
    onCommitMetricsDrag,
    onCancelMetricsDrag,
    draggingMetric,
    setDraggingMetric,
    activePenContour,
    setActivePenContour,
    handleTransformPointerMove,
    handleTransformPointerUp,
    lockGuidelines,
    draggingGuidelineId,
    setDraggingGuidelineId,
    updateDraggingGuideline,
    finishDraggingGuideline,
    gridSettings,
    snapMetrics,
    customGuidelines,
    onCommitHistory,
    showCanvasToast,
    isGlyphLocked = false,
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
  const throttledStores = usePointerThrottledStores({ setLiveStylusPressure });
  const {
    pressureRafIdRef,
    hoverRafIdRef,
    penMouseRafIdRef,
    pendingPenMousePosRef,
  } = throttledStores;

  const viewportGestures = usePointerViewportGestures({
    isPanning,
    marqueeSelection,
    canvasGroupRef,
    panRef,
    zoomRef,
  });
  const {
    isTwoFingerGestureRef,
    activeTwoFingerIdsRef,
    twoFingerCachedContainerRectRef,
    pinchBaseRef,
    cancelMarqueeRaf,
    setSvgGesturing,
    commitDirectPinchToDom,
  } = viewportGestures;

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

  const penHandleDrag = usePointerPenHandleDrag({
    activePenContour,
    penMode,
    showTouchLoupe,
    zoomRef,
    setActivePenContour,
    setSelectedHandleType,
    setTouchLoupeState,
  });
  const {
    penDragHandleSessionRef,
    penSnapGuidesActiveRef,
    cancelPendingPenHandleMove,
  } = penHandleDrag;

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
  const shapeStartPointRef = useRef<Point | null>(opts.shapeStartPoint);
  shapeStartPointRef.current = opts.shapeStartPoint;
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
    viewportGestures.touchPointersRef.current.clear();
    viewportGestures.pointerTypesRef.current.clear();
    palmRejectedPointerIdsRef.current.clear();
    isTwoFingerGestureRef.current = false;
    pinchStartedRef.current = false;
    activeTwoFingerIdsRef.current = null;
    isPenDrawingRef.current = false;
    interactionTokenRef.current.setActive(false);
  }, [
    toolMode,
    setSvgGesturing,
    commitDirectPinchToDom,
    cancelMarqueeRaf,
    cancelPendingPenHandleMove,
    activeTwoFingerIdsRef,
    isTwoFingerGestureRef,
    panRef,
    penDragHandleSessionRef,
    penSnapGuidesActiveRef,
    pinchBaseRef,
    viewportGestures.pointerTypesRef,
    viewportGestures.touchPointersRef,
    twoFingerCachedContainerRectRef,
    zoomRef,
  ]);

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
  }, [activePenContour, cancelPendingPenHandleMove, penDragHandleSessionRef]);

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
  }, [
    setSvgGesturing,
    commitDirectPinchToDom,
    cancelMarqueeRaf,
    cancelPendingPenHandleMove,
    hoverRafIdRef,
    penMouseRafIdRef,
    pendingPenMousePosRef,
    pressureRafIdRef,
  ]);

  const isDrawingTool =
    toolMode === 'brush' || toolMode === 'pen' || toolMode === 'eraser' || toolMode === 'fill' || isShapeTool;

  // Sub-hook delegations
  const metricsDrag = usePointerMetricsDrag({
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

  const transformDispatch = usePointerTransformDispatch({
    handleTransformPointerMove,
    handleTransformPointerUp,
  });

  const guidelineDrag = usePointerGuidelineDrag({
    draggingGuidelineId,
    setDraggingGuidelineId,
    updateDraggingGuideline,
    finishDraggingGuideline,
  });

  return {
    resolvedHandledPointerEventsRef,
    gesturePrefsRef,
    activeDrawingPointerIdRef,
    activePanPointerIdRef,
    interactionTokenRef,
    isPenDrawingRef,
    lastPenActiveTimeRef,
    isStylusActiveRef,
    ...throttledStores,
    ...viewportGestures,
    touchStartTimeRef,
    maxTouchCountRef,
    hasMovedSignificantRef,
    lastTapRef,
    pinchStartedRef,
    lastPalmToastTimeRef,
    ...penHandleDrag,
    contoursLatestRef,
    selectedContourIdsRef,
    selectedNodeIdRef,
    selectedNodeIdsRef,
    snapMetricsRef,
    customGuidelinesRef,
    gridSettingsRef,
    shapeStartPointRef,
    draggingMetricRef,
    draggingGuidelineIdRef,
    isDraggingTraceRef,
    isResizingTraceRef,
    palmRejectedPointerIdsRef,
    isDrawingTool,
    ...metricsDrag,
    ...transformDispatch,
    ...guidelineDrag,
  };
}

export type PointerDispatcherState = ReturnType<typeof usePointerDispatcherState>;
