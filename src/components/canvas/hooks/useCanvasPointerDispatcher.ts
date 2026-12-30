import React, { useRef, useCallback, useEffect } from 'react';
import {
  Point,
  PathContour,
  GridSettings,
  CustomGuideline,
  SnapMetrics,
} from '../../../types';
import { usePointerMetricsDrag } from './usePointerMetricsDrag';
import { usePointerTransformDispatch } from './usePointerTransformDispatch';
import { usePointerGuidelineDrag } from './usePointerGuidelineDrag';
import { usePointerPenHandleDrag } from './usePointerPenHandleDrag';
import { usePointerThrottledStores } from './usePointerThrottledStores';
import { usePointerViewportGestures } from './usePointerViewportGestures';
import { runPointerCancelAction } from './pointerCancelAction';
import {
  runRegisterChildPointerDown,
  runStagePointerDown,
} from './pointerStageDownAction';
import { runStagePointerMove } from './pointerStageMoveAction';
import { runStagePointerUp } from './pointerStageUpAction';
import {
  resetPenInteractionMeta,
  PEN_CLOSE_MIN_NODES,
} from '../penMouseStore';
import { useUserPreferences } from '../../../contexts/UserPreferencesContext';
import { createActiveInteractionToken } from '../../../utils/activeInteractionStore';

import {
  DOUBLE_TAP_MAX_INTERVAL_MS,
  DOUBLE_TAP_MAX_DISTANCE_PX,
  isDoubleTap,
} from './pointerDispatcherTypes';
import type {
  TapPoint,
  UseCanvasPointerDispatcherOptions,
} from './pointerDispatcherTypes';

export {
  DOUBLE_TAP_MAX_INTERVAL_MS,
  DOUBLE_TAP_MAX_DISTANCE_PX,
  isDoubleTap,
};
export type { TapPoint, UseCanvasPointerDispatcherOptions };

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
    spiroPointType,
    palmRejectionMode,
    setIsStylusActive,
    setLiveStylusPressure,
    contours,
    contoursRef,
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
    autoResolveBrushOverlap,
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
    explicitlyReleasedPointersRef,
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
  const {
    lastPressureValRef,
    pressureRafIdRef,
    pendingPressureValRef,
    updateLivePressureThrottled,
    hoverCanvasPosRef,
    hoverRafIdRef,
    pendingHoverPosRef,
    clearHoverPos,
    pendingPenMousePosRef,
    penMouseRafIdRef,
    schedulePenMousePos,
    cancelScheduledPenMousePos,
    updateHoverPos,
  } = usePointerThrottledStores({ setLiveStylusPressure });

  const {
    isPanningRef,
    marqueeSelectionRef,
    marqueeRafIdRef,
    pendingMarqueeRef,
    cancelMarqueeRaf,
    touchPointersRef,
    pointerTypesRef,
    isTwoFingerGestureRef,
    activeTwoFingerIdsRef,
    twoFingerLastDistRef,
    twoFingerLastCenterRef,
    twoFingerStartDistRef,
    twoFingerStartCenterRef,
    twoFingerCooldownUntilRef,
    twoFingerCachedContainerRectRef,
    pinchRafIdRef,
    pendingPinchUpdateRef,
    pinchBaseRef,
    pendingViewportGenerationRef,
    lastHandPanPanRef,
    setSvgGesturing,
    commitDirectPinchToDom,
  } = usePointerViewportGestures({
    isPanning,
    marqueeSelection,
    canvasGroupRef,
    panRef,
    zoomRef,
  });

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

  const {
    penDragHandleSessionRef,
    penSnapGuidesActiveRef,
    activePenContourRef,
    pendingPenHandleMoveRef,
    penHandleMoveRafRef,
    applyPenHandleMove,
    flushPendingPenHandleMove,
    cancelPendingPenHandleMove,
  } = usePointerPenHandleDrag({
    activePenContour,
    penMode,
    showTouchLoupe,
    zoomRef,
    setActivePenContour,
    setSelectedHandleType,
    setTouchLoupeState,
  });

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
    pointerTypesRef,
    touchPointersRef,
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
  const registerChildPointerDown = useCallback((e: React.PointerEvent): boolean => (
    runRegisterChildPointerDown({
      isContextMenuOpen,
      onCloseContextMenu,
      explicitlyReleasedPointersRef,
      twoFingerCooldownUntilRef,
      isPenDrawingRef,
      pointerTypesRef,
      touchPointersRef,
      touchStartTimeRef,
      maxTouchCountRef,
      hasMovedSignificantRef,
      lastPenActiveTimeRef,
      palmRejectionMode,
      palmRejectedPointerIdsRef,
      isStylusActiveRef,
      setIsStylusActive,
      setActiveInteraction: (active) => interactionTokenRef.current.setActive(active),
    }, e)
  ), [
    isContextMenuOpen,
    onCloseContextMenu,
    palmRejectionMode,
    setIsStylusActive,
    explicitlyReleasedPointersRef,
    pointerTypesRef,
    touchPointersRef,
    twoFingerCooldownUntilRef,
  ]);

  const handlePointerDown = useCallback((e: React.PointerEvent<SVGSVGElement>) => {
    runStagePointerDown({
      toolMode,
      isSpacePressed,
      isContextMenuOpen,
      onCloseContextMenu,
      palmRejectionMode,
      lsb,
      advanceWidth,
      screenToCanvas,
      setIsPanning,
      setIsStylusActive,
      setActiveInteraction: (active) => interactionTokenRef.current.setActive(active),
      explicitlyReleasedPointersRef,
      activeDrawingPointerIdRef,
      activePanPointerIdRef,
      isPanningRef,
      panRef: panRef as React.MutableRefObject<Point>,
      panStartRef,
      lastHandPanPanRef,
      zoomRef,
      touchPointersRef,
      pointerTypesRef,
      twoFingerCooldownUntilRef,
      isPenDrawingRef,
      lastPenActiveTimeRef,
      isStylusActiveRef,
      isTwoFingerGestureRef,
      activeTwoFingerIdsRef,
      palmRejectedPointerIdsRef,
      lastPressureValRef,
      touchStartTimeRef,
      maxTouchCountRef,
      hasMovedSignificantRef,
      pinchRafIdRef,
      pendingPinchUpdateRef,
      pinchCtx: {
        toolMode,
        upm,
        palmRejectedPointerIdsRef,
        isTwoFingerGestureRef,
        activeTwoFingerIdsRef,
        activeDrawingPointerIdRef,
        touchStartTimeRef,
        pinchStartedRef,
        nodeDragSessionRef,
        handleNodeDragEnd,
        setTouchLoupeState,
        brushStrokePointsRef,
        handleBrushPointerUp,
        resetBrushDrawing,
        activeBrushPathRef,
        shapeStartPointRef,
        handleShapePointerUp,
        cancelMarqueeRaf,
        marqueeSelectionRef,
        setMarqueeSelection,
        draggingMetricRef,
        handleMetricsPointerUp,
        draggingGuidelineIdRef,
        handleGuidelinePointerUp,
        isDraggingTraceRef,
        isResizingTraceRef,
        resetTraceDragState,
        hoverRafIdRef,
        pendingHoverPosRef,
        dispatchTransformUp,
        cancelTransformSession,
        setTransformSession,
        isErasingRef,
        handleEraserPointerUp,
        lastErasePosRef,
        activePenContourRef,
        setActivePenContour,
        setSelectedNodeId,
        setSelectedHandleType,
        penDragHandleSessionRef,
        penSnapGuidesActiveRef,
        setActiveSnapGuides,
        cancelPendingPenHandleMove,
        cancelScheduledPenMousePos,
        twoFingerLastCenterRef,
        twoFingerLastDistRef,
        twoFingerStartDistRef,
        twoFingerStartCenterRef,
        getContainerRectFast,
        containerRef,
        twoFingerCachedContainerRectRef,
        panRef: panRef as React.MutableRefObject<Point>,
        zoomRef,
        canvasGroupRef,
        pinchBaseRef,
      },
      singleDownCtx: {
        toolMode,
        isShapeTool,
        isDrawingTool,
        isGlyphLocked,
        penMode,
        spiroPointType,
        showTouchLoupe,
        snapThresholdPx: gesturePrefsRef.current.snapThresholdPx,
        screenToCanvas,
        resetView,
        showCanvasToast,
        lastTapRef,
        touchPointersRef,
        zoomRef,
        contoursRef,
        contoursLatestRef,
        activePenContourRef,
        nodeDragSessionRef,
        activeDrawingPointerIdRef,
        selectedContourIdsRef,
        selectedNodeIdRef,
        gridSettingsRef,
        snapMetricsRef,
        customGuidelinesRef,
        penSnapGuidesActiveRef,
        penDragHandleSessionRef,
        hoverCanvasPosRef,
        pendingHoverPosRef,
        marqueeSelectionRef,
        setActiveInteraction: (active) => interactionTokenRef.current.setActive(active),
        handleMetricsPointerDown,
        handleTraceAdjustPointerDown,
        handleRulerPointerDown,
        handleNodePointerDownOnCanvas,
        setSelectedContourIds,
        setSelectedContourId,
        setSelectedNodeId,
        setSelectedHandleType,
        setActiveSnapGuides,
        setActivePenContour,
        setTouchLoupeState,
        handleShapePointerDown,
        handleEraserPointerDown,
        handleFillPointerDown,
        handleBrushPointerDown,
        setMarqueeSelection,
      },
    }, e);
  }, [
    pendingPinchUpdateRef,
    pinchRafIdRef,
    toolMode,
    isSpacePressed,
    palmRejectionMode,
    screenToCanvas,
    lsb,
    advanceWidth,
    handleTraceAdjustPointerDown,
    penMode,
    spiroPointType,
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
    setMarqueeSelection,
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
    contoursRef,
    handleMetricsPointerDown,
    handleMetricsPointerUp,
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
    showTouchLoupe,
    setTouchLoupeState,
    upm,
    activePenContourRef,
    activeTwoFingerIdsRef,
    explicitlyReleasedPointersRef,
    hoverCanvasPosRef,
    hoverRafIdRef,
    isPanningRef,
    isTwoFingerGestureRef,
    lastHandPanPanRef,
    lastPressureValRef,
    marqueeSelectionRef,
    penDragHandleSessionRef,
    penSnapGuidesActiveRef,
    pendingHoverPosRef,
    pinchBaseRef,
    pointerTypesRef,
    touchPointersRef,
    twoFingerCachedContainerRectRef,
    twoFingerCooldownUntilRef,
    twoFingerLastCenterRef,
    twoFingerLastDistRef,
    twoFingerStartCenterRef,
    twoFingerStartDistRef,
  ]);

  const handlePointerMove = useCallback((e: React.PointerEvent<SVGSVGElement>) => {
    runStagePointerMove({
      touchPointersRef,
      palmRejectedPointerIdsRef,
      isTwoFingerGestureRef,
      palmRejectionMode,
      lastPalmToastTimeRef,
      showCanvasToast,
      activeDrawingPointerIdRef,
      updateLivePressureThrottled,
      pinchMoveCtx: {
        activeTwoFingerIdsRef,
        touchPointersRef,
        twoFingerLastDistRef,
        twoFingerLastCenterRef,
        twoFingerStartCenterRef,
        twoFingerStartDistRef,
        hasMovedSignificantRef,
        pinchStartedRef,
        twoFingerCachedContainerRectRef,
        getContainerRectFast,
        containerRef,
        panRef: panRef as React.MutableRefObject<Point>,
        zoomRef,
        upm,
        minZoom: gesturePrefsRef.current.minZoom,
        maxZoom: gesturePrefsRef.current.maxZoom,
        pendingPinchUpdateRef,
        pendingViewportGenerationRef,
        pinchRafIdRef,
        pinchBaseRef,
        canvasGroupRef,
        setZoom,
        setPan,
      },
      screenToCanvas,
      updateHoverPos,
      isPanningRef,
      handPanMoveCtx: {
        activePanPointerIdRef,
        lastHandPanPanRef,
        panRef: panRef as React.MutableRefObject<Point>,
        panStartRef,
        zoomRef,
        clampPan,
        canvasGroupRef,
        pendingPinchUpdateRef,
        pendingViewportGenerationRef,
        pinchRafIdRef,
        setSvgGesturing,
        setPan,
      },
      handleTracePointerMove,
      toolMode,
      gridSettingsRef,
      isSpacePressed,
      generalCrosshairRef,
      eraserReticleRef,
      drawingReticleRef,
      handleGuidelinePointerMove,
      handleRulerPointerMove,
      handleMetricsPointerMove,
      marqueeSelectionRef,
      pendingMarqueeRef,
      marqueeRafIdRef,
      setMarqueeSelection,
      dispatchTransformUp,
      dispatchTransformMove,
      isErasingRef,
      handleEraserPointerMove,
      handleBrushPointerMove,
      isShapeTool,
      shapeStartPointRef,
      handleShapePointerMove,
      handleNodeDragMove,
      penMoveAimCtx: {
        activePenContourRef,
        penDragHandleSessionRef,
        schedulePenMousePos,
        pendingPenHandleMoveRef,
        penHandleMoveRafRef,
        applyPenHandleMove,
        contoursRef,
        contoursLatestRef,
        snapMetricsRef,
        customGuidelinesRef,
        gridSettingsRef,
        zoomRef,
        snapThresholdPx: gesturePrefsRef.current.snapThresholdPx,
        penSnapGuidesActiveRef,
        setActiveSnapGuides,
        showTouchLoupe,
        setTouchLoupeState,
      },
    }, e);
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
    dispatchTransformUp,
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
    setTouchLoupeState,
    showTouchLoupe,
    palmRejectionMode,
    showCanvasToast,
    contoursRef,
    activePenContourRef,
    activeTwoFingerIdsRef,
    isPanningRef,
    isTwoFingerGestureRef,
    lastHandPanPanRef,
    marqueeRafIdRef,
    marqueeSelectionRef,
    penDragHandleSessionRef,
    penHandleMoveRafRef,
    penSnapGuidesActiveRef,
    pendingMarqueeRef,
    pendingPenHandleMoveRef,
    pendingPinchUpdateRef,
    pendingViewportGenerationRef,
    pinchBaseRef,
    pinchRafIdRef,
    touchPointersRef,
    twoFingerCachedContainerRectRef,
    twoFingerLastCenterRef,
    twoFingerLastDistRef,
    twoFingerStartCenterRef,
    twoFingerStartDistRef,
  ]);

  const handlePointerUp = useCallback((e: React.PointerEvent<SVGSVGElement>) => {
    runStagePointerUp({
      resolvedHandledPointerEventsRef,
      explicitlyReleasedPointersRef,
      activeDrawingPointerIdRef,
      activePanPointerIdRef,
      isPenDrawingRef,
      lastPenActiveTimeRef,
      setTouchLoupeState,
      palmRejectedPointerIdsRef,
      touchPointersRef,
      pointerTypesRef,
      isTwoFingerGestureRef,
      maxTouchCountRef,
      hasMovedSignificantRef,
      pinchStartedRef,
      palmRejectionMode,
      lastPalmToastTimeRef,
      showCanvasToast,
      pressureRafIdRef,
      pendingPressureValRef,
      lastPressureValRef,
      setLiveStylusPressure,
      twoFingerUpCtx: {
        wasTouch: e.pointerType === 'touch',
        touchPointersRef,
        touchStartTimeRef,
        maxTouchCountRef,
        hasMovedSignificantRef,
        pinchStartedRef,
        activePenContourRef,
        brushStrokePointsRef,
        isErasingRef,
        shapeStartPointRef,
        nodeDragSessionRef,
        enableTwoFingerUndo: gesturePrefsRef.current.enableTwoFingerUndo,
        enableThreeFingerRedo: gesturePrefsRef.current.enableThreeFingerRedo,
        onUndo,
        onRedo,
        pinchBaseRef,
        commitDirectPinchToDom,
        zoomRef,
        panRef: panRef as React.MutableRefObject<Point>,
        setZoom,
        setPan,
        setSvgGesturing,
        isTwoFingerGestureRef,
        twoFingerCooldownUntilRef,
        activeTwoFingerIdsRef,
        twoFingerCachedContainerRectRef,
        twoFingerLastCenterRef,
        twoFingerLastDistRef,
        twoFingerStartDistRef,
        twoFingerStartCenterRef,
        handleNodeDragEnd,
      },
      pinchRafIdRef,
      pendingPinchUpdateRef,
      setSvgGesturing,
      twoFingerLastCenterRef,
      twoFingerLastDistRef,
      twoFingerStartDistRef,
      twoFingerStartCenterRef,
      twoFingerCachedContainerRectRef,
      isPanningRef,
      clampPan,
      panRef: panRef as React.MutableRefObject<Point>,
      zoomRef,
      setPan,
      lastHandPanPanRef,
      setIsPanning,
      resetTraceDragState,
      handleMetricsPointerUp,
      handleGuidelinePointerUp,
      finalizeToolsCtx: {
        toolMode,
        isShapeTool,
        showNodes,
        nodeStyle,
        penMode,
        isGlyphLocked,
        autoResolveBrushOverlap,
        zoomRef,
        pendingMarqueeRef,
        marqueeSelectionRef,
        cancelMarqueeRaf,
        contoursRef,
        contoursLatestRef,
        selectedContourIdsRef,
        selectedNodeIdsRef,
        setSelectedNodeIds,
        setSelectedContourIds,
        setSelectedContourId,
        setSelectedNodeId,
        setSelectedHandleType,
        setMarqueeSelection,
        flushPendingPenHandleMove,
        penDragHandleSessionRef,
        activePenContourRef,
        penSnapGuidesActiveRef,
        setActivePenContour,
        setActiveSnapGuides,
        cancelScheduledPenMousePos,
        onCommitHistory,
        onChangeContours,
        showCanvasToast,
        handleNodeDragEnd,
        handleRulerPointerUp,
        dispatchTransformUp,
        handleEraserPointerUp,
        shapeStartPointRef,
        handleShapePointerUp,
        handleBrushPointerUp,
        setActiveInteraction: (active) => interactionTokenRef.current.setActive(active),
      },
    }, e);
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
    contoursRef,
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
    activePenContourRef,
    activeTwoFingerIdsRef,
    autoResolveBrushOverlap,
    brushStrokePointsRef,
    explicitlyReleasedPointersRef,
    isErasingRef,
    isGlyphLocked,
    isPanningRef,
    isTwoFingerGestureRef,
    lastHandPanPanRef,
    lastPressureValRef,
    marqueeSelectionRef,
    nodeDragSessionRef,
    nodeStyle,
    palmRejectionMode,
    penDragHandleSessionRef,
    penSnapGuidesActiveRef,
    pendingMarqueeRef,
    pendingPinchUpdateRef,
    pendingPressureValRef,
    pinchBaseRef,
    pinchRafIdRef,
    pointerTypesRef,
    pressureRafIdRef,
    resolvedHandledPointerEventsRef,
    showNodes,
    touchPointersRef,
    twoFingerCachedContainerRectRef,
    twoFingerCooldownUntilRef,
    twoFingerLastCenterRef,
    twoFingerLastDistRef,
    twoFingerStartCenterRef,
    twoFingerStartDistRef,
  ]);

  const handlePointerCancel = useCallback((e: React.PointerEvent<SVGSVGElement>) => {
    runPointerCancelAction({
      event: e,
      handledPointerEventsRef: resolvedHandledPointerEventsRef,
      explicitlyReleasedPointersRef,
      activeDrawingPointerIdRef,
      activePanPointerIdRef,
      pointerTypesRef,
      palmRejectedPointerIdsRef,
      touchPointersRef,
      isPenDrawingRef,
      pressureRafIdRef,
      pendingPressureValRef,
      lastPressureValRef,
      isTwoFingerGestureRef,
      pinchStartedRef,
      activeTwoFingerIdsRef,
      twoFingerLastCenterRef,
      twoFingerLastDistRef,
      twoFingerStartDistRef,
      twoFingerStartCenterRef,
      twoFingerCachedContainerRectRef,
      maxTouchCountRef,
      hasMovedSignificantRef,
      panRef: panRef as React.MutableRefObject<Point>,
      zoomRef,
      isPanningRef,
      lastHandPanPanRef,
      penDragHandleSessionRef,
      activePenContourRef,
      setActivePenContour,
      setSelectedNodeId,
      setSelectedHandleType,
      penSnapGuidesActiveRef,
      nodeDragSessionRef,
      marqueeSelectionRef,
      activeBrushPathRef,
      isErasingRef,
      lastErasePosRef,
      drawingReticleRef,
      eraserReticleRef,
      generalCrosshairRef,
      interactionTokenRef,
      clampPan,
      setLiveStylusPressure,
      setSvgGesturing,
      commitDirectPinchToDom,
      setZoom,
      setPan,
      setIsPanning,
      cancelMarqueeRaf,
      cancelPendingPenHandleMove,
      cancelScheduledPenMousePos,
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
      handleEraserPointerCancel,
      resetEraserVisuals,
      cancelTransformSession,
      setTransformSession,
    });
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
    activeTwoFingerIdsRef,
    explicitlyReleasedPointersRef,
    isPanningRef,
    isTwoFingerGestureRef,
    lastHandPanPanRef,
    lastPressureValRef,
    marqueeSelectionRef,
    setActivePenContour,
    setSelectedNodeId,
    setSelectedHandleType,
    penDragHandleSessionRef,
    penSnapGuidesActiveRef,
    pendingPressureValRef,
    pointerTypesRef,
    pressureRafIdRef,
    resolvedHandledPointerEventsRef,
    touchPointersRef,
    twoFingerCachedContainerRectRef,
    twoFingerLastCenterRef,
    twoFingerLastDistRef,
    twoFingerStartCenterRef,
    twoFingerStartDistRef,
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
