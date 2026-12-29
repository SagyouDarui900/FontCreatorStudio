import React, { useRef, useCallback, useEffect } from 'react';
import {
  Point,
  PathContour,
  GridSettings,
  CustomGuideline,
  SnapMetrics,
} from '../../../types';
import { calibrateStylusPressure } from '../../../utils/brush';
import { usePointerMetricsDrag } from './usePointerMetricsDrag';
import { usePointerTransformDispatch } from './usePointerTransformDispatch';
import { usePointerGuidelineDrag } from './usePointerGuidelineDrag';
import { usePointerPenHandleDrag } from './usePointerPenHandleDrag';
import { usePointerThrottledStores } from './usePointerThrottledStores';
import { usePointerViewportGestures } from './usePointerViewportGestures';
import { applyHandPanMove } from './pointerHandPan';
import { runPointerCancelAction } from './pointerCancelAction';
import {
  applyTwoFingerPinchMove,
  beginTwoFingerPinchGesture,
  handleTwoFingerPointerUp,
} from './pointerPinchGestures';
import {
  finalizePointerUpTools,
  runPenMoveAndAim,
  runSinglePointerDownDispatch,
  syncCanvasReticles,
} from './pointerMoveUpHelpers';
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
  const registerChildPointerDown = useCallback((e: React.PointerEvent): boolean => {
    if (typeof e.pointerId === 'number') {
      explicitlyReleasedPointersRef?.current.delete(e.pointerId);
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
  }, [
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
    if (typeof e.pointerId === 'number') {
      explicitlyReleasedPointersRef?.current.delete(e.pointerId);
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

    // Track touch pointers before the Hand/Space pan branch so a second finger
    // can seamlessly transition a 1-finger pan into a 2-finger pinch zoom.
    if (e.pointerType === 'touch') {
      pointerTypesRef.current.set(e.pointerId, e.pointerType);
      touchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const currentTouchCount = touchPointersRef.current.size;
      if (currentTouchCount === 1) {
        touchStartTimeRef.current = Date.now();
        maxTouchCountRef.current = 1;
        hasMovedSignificantRef.current = false;
      } else {
        maxTouchCountRef.current = Math.max(maxTouchCountRef.current, currentTouchCount);
      }
    }

    // Spacebar or Middle Mouse or Hand tool = Pan canvas (with 2-finger pinch zoom support)
    if (toolMode === 'hand' || e.button === 1 || isSpacePressed) {
      if (e.pointerType === 'touch') {
        const fingerTouches = Array.from(touchPointersRef.current.entries())
          .filter(([id]) => pointerTypesRef.current.get(id) === 'touch');
        if (fingerTouches.length >= 2 && !isPenDrawingRef.current) {
          if (pinchRafIdRef.current !== null) {
            cancelAnimationFrame(pinchRafIdRef.current);
            pinchRafIdRef.current = null;
          }
          pendingPinchUpdateRef.current = null;
          lastHandPanPanRef.current = null;
          activePanPointerIdRef.current = null;
          isPanningRef.current = false;
          setIsPanning(false);
          // Fall through to the multi-touch pinch-zoom handler below
        } else {
          if (
            isPanningRef.current &&
            activePanPointerIdRef.current !== null &&
            activePanPointerIdRef.current !== e.pointerId
          ) {
            return;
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
      } else {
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
        lastPressureValRef.current = Math.round(calibrateStylusPressure(e.pressure) * 100);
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
      beginTwoFingerPinchGesture(
        {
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
          panRef,
          zoomRef,
          canvasGroupRef,
          pinchBaseRef,
        },
        fingerTouches,
        e
      );
      return;
    }

    runSinglePointerDownDispatch(
      {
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
      e
    );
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
      applyTwoFingerPinchMove({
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
        panRef,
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
      });
      return;
    }

    // L12: update hover before the single-pointer pan / trace early returns
    // below, so desktop rulers and status-bar coordinates keep tracking.
    // (Skipped during 2-finger touch pinch above to avoid wasted rAF/re-renders.)
    updateHoverPos(screenToCanvas(e.clientX, e.clientY));

    // Spacebar / Hand Pan
    if (isPanningRef.current) {
      applyHandPanMove({
        pointerId: e.pointerId,
        clientX: e.clientX,
        clientY: e.clientY,
        activePanPointerIdRef,
        lastHandPanPanRef,
        panRef,
        panStartRef,
        zoomRef,
        clampPan,
        canvasGroupRef,
        pendingPinchUpdateRef,
        pendingViewportGenerationRef,
        pinchRafIdRef,
        setSvgGesturing,
        setPan,
      });
      return;
    }

    // Trace handle move
    if (handleTracePointerMove(e)) {
      return;
    }

    const pos = screenToCanvas(e.clientX, e.clientY);

    syncCanvasReticles({
      pos,
      toolMode,
      showCursorCrosshair: gridSettingsRef.current.showCursorCrosshair,
      isSpacePressed,
      isPanning: isPanningRef.current,
      generalCrosshairRef,
      eraserReticleRef,
      drawingReticleRef,
    });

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

    if (
      toolMode === 'pen' &&
      runPenMoveAndAim(
        {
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
        e,
        pos
      )
    ) {
      return;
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
        explicitlyReleasedPointersRef?.current.set(e.pointerId, Date.now());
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
      if (pressureRafIdRef.current !== null) {
        cancelAnimationFrame(pressureRafIdRef.current);
        pressureRafIdRef.current = null;
      }
      const finalPressure = pendingPressureValRef.current ?? lastPressureValRef.current;
      pendingPressureValRef.current = null;
      if (finalPressure !== null) {
        lastPressureValRef.current = finalPressure;
        setLiveStylusPressure(finalPressure);
      }
    }

    // Multi-touch gestures (Undo on 2-finger tap, Redo on 3-finger tap) & pinch end
    if (
      handleTwoFingerPointerUp({
        wasTouch,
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
        panRef,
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
      })
    ) {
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

    finalizePointerUpTools(
      {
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
      e
    );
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
