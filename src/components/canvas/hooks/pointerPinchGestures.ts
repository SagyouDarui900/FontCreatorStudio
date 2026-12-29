import type React from 'react';
import type { PathContour, Point, SnapGuideLine, ToolMode } from '../../../types';
import type { NodeDragSession } from '../../../hooks/useNodeEditing';
import { resetPenInteractionMeta, setPenMousePos } from '../penMouseStore';
import { setLiveViewport } from '../viewportStore';
import type { PenDragHandleSession } from './usePointerPenHandleDrag';
import type { TouchLoupeState } from './useToolModeCleanup';
import { computePinchTransform } from './viewportMath';
import {
  applyGpuSvgGestureTransform,
  beginGpuSvgGestureTransform,
  cancelViewportRaf,
  createGpuSvgTransformState,
  getGpuTransformGeneration,
  type GpuSvgTransformState,
} from './gpuSvgTransform';

export interface BeginTwoFingerPinchContext {
  toolMode: ToolMode;
  upm: number;
  palmRejectedPointerIdsRef: React.MutableRefObject<Set<number>>;
  isTwoFingerGestureRef: React.MutableRefObject<boolean>;
  activeTwoFingerIdsRef: React.MutableRefObject<[number, number] | null>;
  activeDrawingPointerIdRef: React.MutableRefObject<number | null>;
  touchStartTimeRef: React.MutableRefObject<number>;
  pinchStartedRef: React.MutableRefObject<boolean>;
  nodeDragSessionRef: React.MutableRefObject<NodeDragSession | null>;
  handleNodeDragEnd: () => void;
  setTouchLoupeState: React.Dispatch<React.SetStateAction<TouchLoupeState>>;
  brushStrokePointsRef: React.MutableRefObject<unknown[]>;
  handleBrushPointerUp: (e: React.PointerEvent<SVGSVGElement>) => boolean;
  resetBrushDrawing?: () => void;
  activeBrushPathRef: React.RefObject<SVGPathElement | null>;
  shapeStartPointRef: React.MutableRefObject<Point | null>;
  handleShapePointerUp: (e: React.PointerEvent<SVGSVGElement>) => boolean | void;
  cancelMarqueeRaf: () => void;
  marqueeSelectionRef: React.MutableRefObject<{ start: Point; current: Point } | null>;
  setMarqueeSelection: React.Dispatch<React.SetStateAction<{ start: Point; current: Point } | null>>;
  draggingMetricRef: React.MutableRefObject<'lsb' | 'rsb' | null>;
  handleMetricsPointerUp: () => void;
  draggingGuidelineIdRef: React.MutableRefObject<string | null>;
  handleGuidelinePointerUp: () => void;
  isDraggingTraceRef: React.MutableRefObject<boolean>;
  isResizingTraceRef: React.MutableRefObject<boolean>;
  resetTraceDragState: () => void;
  hoverRafIdRef: React.MutableRefObject<number | null>;
  pendingHoverPosRef: React.MutableRefObject<Point | null>;
  dispatchTransformUp: () => boolean;
  cancelTransformSession?: () => void;
  setTransformSession: (session: null) => void;
  isErasingRef: React.MutableRefObject<boolean>;
  handleEraserPointerUp: (e?: React.PointerEvent<SVGSVGElement>) => boolean | void;
  lastErasePosRef: React.MutableRefObject<Point | null>;
  activePenContourRef: React.MutableRefObject<PathContour | null>;
  setActivePenContour: (contour: PathContour | null) => void;
  setSelectedNodeId: (id: string | null) => void;
  setSelectedHandleType?: (type: 'node' | 'handleIn' | 'handleOut' | null) => void;
  penDragHandleSessionRef?: React.MutableRefObject<PenDragHandleSession | null>;
  penSnapGuidesActiveRef?: React.MutableRefObject<boolean>;
  setActiveSnapGuides?: (guides: SnapGuideLine[]) => void;
  cancelPendingPenHandleMove?: () => void;
  cancelScheduledPenMousePos?: () => void;
  twoFingerLastCenterRef: React.MutableRefObject<Point | null>;
  twoFingerLastDistRef: React.MutableRefObject<number | null>;
  twoFingerStartDistRef: React.MutableRefObject<number | null>;
  twoFingerStartCenterRef: React.MutableRefObject<Point | null>;
  getContainerRectFast?: () => { left: number; top: number; width: number; height: number } | null;
  containerRef: React.RefObject<HTMLDivElement | null>;
  twoFingerCachedContainerRectRef: React.MutableRefObject<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>;
  panRef: React.MutableRefObject<Point>;
  zoomRef: React.MutableRefObject<number>;
  canvasGroupRef?: React.RefObject<SVGGElement | null>;
  pinchBaseRef: React.MutableRefObject<GpuSvgTransformState | null>;
}

/**
 * Transitions single-pointer canvas interactions cleanly into a two-finger
 * pinch-zoom / pan gesture, committing active tool strokes and initializing
 * GPU SVG transform state.
 */
export function beginTwoFingerPinchGesture(
  ctx: BeginTwoFingerPinchContext,
  fingerTouches: [number, Point][],
  e: React.PointerEvent<SVGSVGElement>
): void {
  ctx.palmRejectedPointerIdsRef.current.clear();
  ctx.isTwoFingerGestureRef.current = true;
  cancelViewportRaf('wheel');
  ctx.activeTwoFingerIdsRef.current = [fingerTouches[0][0], fingerTouches[1][0]];
  ctx.activeDrawingPointerIdRef.current = null;

  if (Date.now() - ctx.touchStartTimeRef.current > 150) {
    ctx.pinchStartedRef.current = true;
  }

  if (ctx.nodeDragSessionRef.current) {
    ctx.handleNodeDragEnd();
    ctx.nodeDragSessionRef.current = null;
  }

  ctx.setTouchLoupeState((prev) => (prev.visible ? { ...prev, visible: false } : prev));
  if (ctx.toolMode === 'brush' && ctx.brushStrokePointsRef.current.length > 0) {
    ctx.handleBrushPointerUp(e);
  } else {
    ctx.resetBrushDrawing?.();
  }
  ctx.brushStrokePointsRef.current = [];
  if (ctx.activeBrushPathRef.current) {
    ctx.activeBrushPathRef.current.setAttribute('d', '');
  }
  if (ctx.shapeStartPointRef.current) {
    ctx.handleShapePointerUp(e);
  }
  ctx.cancelMarqueeRaf();
  if (ctx.marqueeSelectionRef.current) {
    ctx.marqueeSelectionRef.current = null;
    ctx.setMarqueeSelection(null);
  }
  if (ctx.draggingMetricRef.current !== null) {
    ctx.handleMetricsPointerUp();
  }
  if (ctx.draggingGuidelineIdRef.current !== null) {
    ctx.handleGuidelinePointerUp();
  }
  if (ctx.isDraggingTraceRef.current || ctx.isResizingTraceRef.current) {
    ctx.resetTraceDragState();
  }
  if (ctx.hoverRafIdRef.current !== null) {
    cancelAnimationFrame(ctx.hoverRafIdRef.current);
    ctx.hoverRafIdRef.current = null;
  }
  ctx.pendingHoverPosRef.current = null;
  if (!ctx.dispatchTransformUp()) {
    if (ctx.cancelTransformSession) {
      ctx.cancelTransformSession();
    } else {
      ctx.setTransformSession(null);
    }
  }
  if (ctx.isErasingRef.current) {
    ctx.handleEraserPointerUp(e);
  } else {
    ctx.lastErasePosRef.current = null;
  }

  const pendingPenSession = ctx.penDragHandleSessionRef?.current;
  if (ctx.toolMode === 'pen' && pendingPenSession) {
    const restored = pendingPenSession.preContourSnapshot ?? null;
    ctx.activePenContourRef.current = restored;
    ctx.setActivePenContour(restored);
    ctx.setSelectedNodeId(
      restored && restored.nodes.length > 0
        ? restored.nodes[restored.nodes.length - 1].id
        : null
    );
    ctx.setSelectedHandleType?.(null);
    if (ctx.penDragHandleSessionRef) {
      ctx.penDragHandleSessionRef.current = null;
    }
    if (ctx.penSnapGuidesActiveRef) {
      ctx.penSnapGuidesActiveRef.current = false;
    }
    ctx.setActiveSnapGuides?.([]);
    ctx.cancelPendingPenHandleMove?.();
    ctx.cancelScheduledPenMousePos?.();
    setPenMousePos(null);
    resetPenInteractionMeta();
  } else {
    const curPenContour = ctx.activePenContourRef.current;
    if (curPenContour && curPenContour.nodes.length <= 1) {
      ctx.activePenContourRef.current = null;
      ctx.setActivePenContour(null);
      ctx.setSelectedNodeId(null);
    }
  }

  const p1 = fingerTouches[0][1];
  const p2 = fingerTouches[1][1];
  const dist = Math.max(10, Math.hypot(p1.x - p2.x, p1.y - p2.y));
  const center = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };

  ctx.twoFingerLastCenterRef.current = center;
  ctx.twoFingerLastDistRef.current = dist;
  ctx.twoFingerStartDistRef.current = dist;
  ctx.twoFingerStartCenterRef.current = center;

  const fastRect = ctx.getContainerRectFast?.();
  if (fastRect) {
    ctx.twoFingerCachedContainerRectRef.current = {
      left: fastRect.left,
      top: fastRect.top,
      width: fastRect.width,
      height: fastRect.height,
    };
  } else if (ctx.containerRef.current) {
    const rect = ctx.containerRef.current.getBoundingClientRect();
    ctx.twoFingerCachedContainerRectRef.current = {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    };
  } else {
    ctx.twoFingerCachedContainerRectRef.current = null;
  }

  const basePan = ctx.panRef.current;
  const g = ctx.canvasGroupRef?.current;
  if (g) {
    const svgEl = g.ownerSVGElement;
    const rect = ctx.twoFingerCachedContainerRectRef.current;
    const vw = rect?.width || svgEl?.clientWidth || 0;
    const vh = rect?.height || svgEl?.clientHeight || 0;
    beginGpuSvgGestureTransform(g, ctx.zoomRef.current, basePan, vw, vh, ctx.pinchBaseRef);
  } else {
    ctx.pinchBaseRef.current = createGpuSvgTransformState(
      ctx.zoomRef.current,
      basePan,
      ctx.twoFingerCachedContainerRectRef.current?.width || 0,
      ctx.twoFingerCachedContainerRectRef.current?.height || 0
    );
  }
}

export interface TwoFingerPinchMoveContext {
  activeTwoFingerIdsRef: React.MutableRefObject<[number, number] | null>;
  touchPointersRef: React.MutableRefObject<Map<number, Point>>;
  twoFingerLastDistRef: React.MutableRefObject<number | null>;
  twoFingerLastCenterRef: React.MutableRefObject<Point | null>;
  twoFingerStartCenterRef: React.MutableRefObject<Point | null>;
  twoFingerStartDistRef: React.MutableRefObject<number | null>;
  hasMovedSignificantRef: React.MutableRefObject<boolean>;
  pinchStartedRef: React.MutableRefObject<boolean>;
  twoFingerCachedContainerRectRef: React.MutableRefObject<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>;
  getContainerRectFast?: () => { left: number; top: number; width: number; height: number } | null;
  containerRef: React.RefObject<HTMLDivElement | null>;
  panRef: React.MutableRefObject<Point>;
  zoomRef: React.MutableRefObject<number>;
  upm: number;
  minZoom?: number;
  maxZoom?: number;
  pendingPinchUpdateRef: React.MutableRefObject<{ zoom: number; pan: Point } | null>;
  pendingViewportGenerationRef: React.MutableRefObject<number>;
  pinchRafIdRef: React.MutableRefObject<number | null>;
  pinchBaseRef: React.MutableRefObject<GpuSvgTransformState | null>;
  canvasGroupRef?: React.RefObject<SVGGElement | null>;
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  setPan: React.Dispatch<React.SetStateAction<Point>>;
}

/**
 * Updates live pinch-zoom and two-finger pan transforms in an animation frame
 * without triggering React re-renders mid-gesture.
 */
export function applyTwoFingerPinchMove(ctx: TwoFingerPinchMoveContext): void {
  if (!ctx.activeTwoFingerIdsRef.current) return;
  const [id1, id2] = ctx.activeTwoFingerIdsRef.current;
  const p1 = ctx.touchPointersRef.current.get(id1);
  const p2 = ctx.touchPointersRef.current.get(id2);
  if (!p1 || !p2) return;

  const curDist = Math.max(10, Math.hypot(p1.x - p2.x, p1.y - p2.y));
  const curCenter = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };

  if (
    ctx.twoFingerLastDistRef.current &&
    ctx.twoFingerLastCenterRef.current &&
    ctx.twoFingerStartCenterRef.current &&
    ctx.twoFingerStartDistRef.current
  ) {
    const totalCenterDist = Math.hypot(
      curCenter.x - ctx.twoFingerStartCenterRef.current.x,
      curCenter.y - ctx.twoFingerStartCenterRef.current.y
    );
    const totalPinchDelta = Math.abs(curDist - ctx.twoFingerStartDistRef.current);
    if (totalCenterDist > 8 || totalPinchDelta > 8) {
      ctx.hasMovedSignificantRef.current = true;
    }

    const distDelta = Math.abs(curDist - ctx.twoFingerLastDistRef.current);
    const centerDelta = Math.hypot(
      curCenter.x - ctx.twoFingerLastCenterRef.current.x,
      curCenter.y - ctx.twoFingerLastCenterRef.current.y
    );

    if (distDelta > 0.25 || centerDelta > 0.25) {
      ctx.pinchStartedRef.current = true;
      let cachedRect = ctx.twoFingerCachedContainerRectRef.current;
      if (!cachedRect) {
        const fastRect = ctx.getContainerRectFast?.();
        if (fastRect) {
          cachedRect = {
            left: fastRect.left,
            top: fastRect.top,
            width: fastRect.width,
            height: fastRect.height,
          };
        } else if (ctx.containerRef.current) {
          const rect = ctx.containerRef.current.getBoundingClientRect();
          cachedRect = {
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
          };
        } else {
          cachedRect = { left: 0, top: 0, width: 0, height: 0 };
        }
        ctx.twoFingerCachedContainerRectRef.current = cachedRect;
      }

      const transformed = computePinchTransform({
        currentZoom: ctx.zoomRef.current,
        currentPan: ctx.panRef.current,
        prevDist: ctx.twoFingerLastDistRef.current,
        curDist,
        prevCenter: ctx.twoFingerLastCenterRef.current,
        curCenter,
        containerLeft: cachedRect.left,
        containerTop: cachedRect.top,
        upm: ctx.upm,
        viewportWidth: cachedRect.width,
        viewportHeight: cachedRect.height,
        minZoom: ctx.minZoom,
        maxZoom: ctx.maxZoom,
      });

      ctx.zoomRef.current = transformed.zoom;
      ctx.panRef.current = transformed.pan;

      ctx.pendingPinchUpdateRef.current = transformed;
      ctx.pendingViewportGenerationRef.current = getGpuTransformGeneration();
      if (ctx.pinchRafIdRef.current === null) {
        ctx.pinchRafIdRef.current = requestAnimationFrame(() => {
          ctx.pinchRafIdRef.current = null;
          const pending = ctx.pendingPinchUpdateRef.current;
          if (!pending) return;
          ctx.pendingPinchUpdateRef.current = null;
          if (
            ctx.pendingViewportGenerationRef.current !== getGpuTransformGeneration() ||
            (ctx.pinchBaseRef.current !== null &&
              ctx.pinchBaseRef.current.generation !== getGpuTransformGeneration())
          ) {
            ctx.pinchBaseRef.current = null;
            return;
          }
          setLiveViewport(pending.zoom, pending.pan);
          const g = ctx.canvasGroupRef?.current;
          if (g) {
            const svgEl = g.ownerSVGElement;
            const rect = ctx.twoFingerCachedContainerRectRef.current;
            const vw = rect?.width || pinchBaseWidthFallback(ctx.pinchBaseRef.current, svgEl);
            const vh = rect?.height || pinchBaseHeightFallback(ctx.pinchBaseRef.current, svgEl);
            applyGpuSvgGestureTransform({
              g,
              targetZoom: pending.zoom,
              targetPan: pending.pan,
              vw,
              vh,
              stateRef: ctx.pinchBaseRef,
            });
          } else {
            setLiveViewport(pending.zoom, pending.pan);
            ctx.setZoom(pending.zoom);
            ctx.setPan(pending.pan);
          }
        });
      }

      ctx.twoFingerLastDistRef.current = curDist;
      ctx.twoFingerLastCenterRef.current = curCenter;
    }
  } else {
    ctx.twoFingerLastDistRef.current = curDist;
    ctx.twoFingerLastCenterRef.current = curCenter;
  }
}

function pinchBaseWidthFallback(
  state: GpuSvgTransformState | null,
  svgEl: SVGSVGElement | null
): number {
  return state?.vw || svgEl?.clientWidth || 0;
}

function pinchBaseHeightFallback(
  state: GpuSvgTransformState | null,
  svgEl: SVGSVGElement | null
): number {
  return state?.vh || svgEl?.clientHeight || 0;
}

export interface TwoFingerPointerUpContext {
  wasTouch: boolean;
  touchPointersRef: React.MutableRefObject<Map<number, Point>>;
  touchStartTimeRef: React.MutableRefObject<number>;
  maxTouchCountRef: React.MutableRefObject<number>;
  hasMovedSignificantRef: React.MutableRefObject<boolean>;
  pinchStartedRef: React.MutableRefObject<boolean>;
  activePenContourRef: React.MutableRefObject<PathContour | null>;
  brushStrokePointsRef: React.MutableRefObject<unknown[]>;
  isErasingRef: React.MutableRefObject<boolean>;
  shapeStartPointRef: React.MutableRefObject<Point | null>;
  nodeDragSessionRef: React.MutableRefObject<NodeDragSession | null>;
  enableTwoFingerUndo?: boolean;
  enableThreeFingerRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  pinchBaseRef: React.MutableRefObject<GpuSvgTransformState | null>;
  commitDirectPinchToDom: () => void;
  zoomRef: React.MutableRefObject<number>;
  panRef: React.MutableRefObject<Point>;
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  setPan: React.Dispatch<React.SetStateAction<Point>>;
  setSvgGesturing: (active: boolean) => void;
  isTwoFingerGestureRef: React.MutableRefObject<boolean>;
  twoFingerCooldownUntilRef: React.MutableRefObject<number>;
  activeTwoFingerIdsRef: React.MutableRefObject<[number, number] | null>;
  twoFingerCachedContainerRectRef: React.MutableRefObject<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>;
  twoFingerLastCenterRef: React.MutableRefObject<Point | null>;
  twoFingerLastDistRef: React.MutableRefObject<number | null>;
  twoFingerStartDistRef: React.MutableRefObject<number | null>;
  twoFingerStartCenterRef: React.MutableRefObject<Point | null>;
  handleNodeDragEnd: () => void;
}

/**
 * Handles multi-touch tap Undo/Redo and pinch gesture finalization on pointerup.
 * Returns true if the caller should return early without finishing a single-pointer tool.
 */
export function handleTwoFingerPointerUp(ctx: TwoFingerPointerUpContext): boolean {
  if (ctx.wasTouch && ctx.touchPointersRef.current.size === 0) {
    const duration = Date.now() - ctx.touchStartTimeRef.current;
    const touchCount = ctx.maxTouchCountRef.current;
    const didNotMove = !ctx.hasMovedSignificantRef.current;
    const wasPinch = ctx.pinchStartedRef.current;

    ctx.maxTouchCountRef.current = 0;
    ctx.hasMovedSignificantRef.current = false;
    ctx.pinchStartedRef.current = false;

    const hasUncommittedDrawing =
      ctx.activePenContourRef.current !== null ||
      ctx.brushStrokePointsRef.current.length > 0 ||
      ctx.isErasingRef.current ||
      ctx.shapeStartPointRef.current !== null ||
      ctx.nodeDragSessionRef.current !== null;
    if (duration < 380 && didNotMove && !wasPinch && !hasUncommittedDrawing) {
      if (touchCount === 2 && ctx.enableTwoFingerUndo && ctx.onUndo) {
        const hadPinch = ctx.pinchBaseRef.current !== null;
        ctx.commitDirectPinchToDom();
        if (hadPinch) {
          ctx.setZoom(ctx.zoomRef.current);
          ctx.setPan(ctx.panRef.current);
        }
        ctx.setSvgGesturing(false);
        ctx.onUndo();
        ctx.isTwoFingerGestureRef.current = false;
        ctx.twoFingerCooldownUntilRef.current = Date.now() + 150;
        ctx.activeTwoFingerIdsRef.current = null;
        ctx.twoFingerCachedContainerRectRef.current = null;
        return true;
      } else if (touchCount === 3 && ctx.enableThreeFingerRedo && ctx.onRedo) {
        const hadPinch = ctx.pinchBaseRef.current !== null;
        ctx.commitDirectPinchToDom();
        if (hadPinch) {
          ctx.setZoom(ctx.zoomRef.current);
          ctx.setPan(ctx.panRef.current);
        }
        ctx.setSvgGesturing(false);
        ctx.onRedo();
        ctx.isTwoFingerGestureRef.current = false;
        ctx.twoFingerCooldownUntilRef.current = Date.now() + 150;
        ctx.activeTwoFingerIdsRef.current = null;
        ctx.twoFingerCachedContainerRectRef.current = null;
        return true;
      }
    }
  }

  if (ctx.isTwoFingerGestureRef.current) {
    if (ctx.touchPointersRef.current.size < 2 && ctx.pinchBaseRef.current !== null) {
      ctx.commitDirectPinchToDom();
      ctx.setSvgGesturing(false);
      const finalPan = ctx.panRef.current;
      setLiveViewport(ctx.zoomRef.current, finalPan);
      ctx.setZoom(ctx.zoomRef.current);
      ctx.setPan(finalPan);
      ctx.twoFingerLastCenterRef.current = null;
      ctx.twoFingerLastDistRef.current = null;
      ctx.twoFingerStartDistRef.current = null;
      ctx.twoFingerStartCenterRef.current = null;
    }
    if (ctx.touchPointersRef.current.size === 0) {
      if (ctx.nodeDragSessionRef.current) {
        ctx.handleNodeDragEnd();
        ctx.nodeDragSessionRef.current = null;
      }
      ctx.pinchStartedRef.current = false;
      ctx.isTwoFingerGestureRef.current = false;
      ctx.twoFingerCooldownUntilRef.current = Date.now() + 150;
      ctx.activeTwoFingerIdsRef.current = null;
      ctx.twoFingerCachedContainerRectRef.current = null;
    }
    return true;
  }

  return false;
}
