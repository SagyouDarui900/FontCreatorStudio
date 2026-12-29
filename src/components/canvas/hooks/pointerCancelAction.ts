import type React from 'react';
import type { PathContour, Point, SnapGuideLine } from '../../../types';
import { resetPenInteractionMeta, setPenMousePos } from '../penMouseStore';
import { setLiveViewport } from '../viewportStore';
import { createActiveInteractionToken } from '../../../utils/activeInteractionStore';
import type { PenDragHandleSession } from './usePointerPenHandleDrag';

export interface RunPointerCancelActionOptions {
  event: React.PointerEvent<SVGSVGElement>;
  handledPointerEventsRef: React.MutableRefObject<WeakSet<Event>>;
  explicitlyReleasedPointersRef?: React.MutableRefObject<Map<number, number>>;
  activeDrawingPointerIdRef: React.MutableRefObject<number | null>;
  activePanPointerIdRef: React.MutableRefObject<number | null>;
  pointerTypesRef: React.MutableRefObject<Map<number, string>>;
  palmRejectedPointerIdsRef: React.MutableRefObject<Set<number>>;
  touchPointersRef: React.MutableRefObject<Map<number, { x: number; y: number }>>;
  isPenDrawingRef: React.MutableRefObject<boolean>;
  pressureRafIdRef: React.MutableRefObject<number | null>;
  pendingPressureValRef: React.MutableRefObject<number | null>;
  lastPressureValRef: React.MutableRefObject<number | null>;
  isTwoFingerGestureRef: React.MutableRefObject<boolean>;
  pinchStartedRef: React.MutableRefObject<boolean>;
  activeTwoFingerIdsRef: React.MutableRefObject<[number, number] | null>;
  twoFingerLastCenterRef: React.MutableRefObject<{ x: number; y: number } | null>;
  twoFingerLastDistRef: React.MutableRefObject<number | null>;
  twoFingerStartDistRef: React.MutableRefObject<number | null>;
  twoFingerStartCenterRef: React.MutableRefObject<{ x: number; y: number } | null>;
  twoFingerCachedContainerRectRef: React.MutableRefObject<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>;
  maxTouchCountRef: React.MutableRefObject<number>;
  hasMovedSignificantRef: React.MutableRefObject<boolean>;
  panRef: React.MutableRefObject<Point>;
  zoomRef: React.MutableRefObject<number>;
  isPanningRef: React.MutableRefObject<boolean>;
  lastHandPanPanRef: React.MutableRefObject<Point | null>;
  penDragHandleSessionRef: React.MutableRefObject<PenDragHandleSession | null>;
  activePenContourRef?: React.MutableRefObject<PathContour | null>;
  setActivePenContour?: (contour: PathContour | null) => void;
  setSelectedNodeId?: (id: string | null) => void;
  setSelectedHandleType?: (type: 'node' | 'handleIn' | 'handleOut' | null) => void;
  penSnapGuidesActiveRef: React.MutableRefObject<boolean>;
  nodeDragSessionRef: React.MutableRefObject<unknown>;
  marqueeSelectionRef: React.MutableRefObject<{ start: Point; current: Point } | null>;
  activeBrushPathRef: React.RefObject<SVGPathElement | null>;
  isErasingRef: React.MutableRefObject<boolean>;
  lastErasePosRef: React.MutableRefObject<Point | null>;
  drawingReticleRef: React.RefObject<SVGGElement | SVGElement | null>;
  eraserReticleRef: React.RefObject<SVGGElement | SVGElement | null>;
  generalCrosshairRef?: React.RefObject<SVGGElement | SVGElement | null>;
  interactionTokenRef: React.MutableRefObject<ReturnType<typeof createActiveInteractionToken>>;
  clampPan?: (pan: Point, zoom: number) => Point;
  setLiveStylusPressure: (pressure: number) => void;
  setSvgGesturing: (gesturing: boolean) => void;
  commitDirectPinchToDom: () => void;
  setZoom: (zoom: number) => void;
  setPan: (pan: Point) => void;
  setIsPanning: (panning: boolean) => void;
  cancelMarqueeRaf: () => void;
  cancelPendingPenHandleMove: () => void;
  cancelScheduledPenMousePos: () => void;
  handleNodeDragCancel?: () => void;
  setMarqueeSelection: (marquee: { start: Point; current: Point } | null) => void;
  setShapeStartPoint: (pt: Point | null) => void;
  setShapeCurrentPoint: (pt: Point | null) => void;
  handleMetricsPointerCancel: () => void;
  setDraggingGuidelineId: (id: string | null) => void;
  setActiveSnapGuides: (guides: SnapGuideLine[]) => void;
  setTouchLoupeState: (updater: (prev: { visible: boolean } & Record<string, unknown>) => { visible: boolean } & Record<string, unknown>) => void;
  resetTraceDragState: () => void;
  resetBrushDrawing?: () => void;
  handleEraserPointerCancel?: (e: React.PointerEvent<SVGSVGElement>) => boolean | void;
  resetEraserVisuals: () => void;
  cancelTransformSession?: () => void;
  setTransformSession: (session: null) => void;
}

/**
 * Clean up all in-progress canvas gestures, drags, strokes, and reticles
 * when a pointer interaction is cancelled by the browser or OS.
 */
export function runPointerCancelAction(ctx: RunPointerCancelActionOptions): void {
  const { event: e } = ctx;
  if (e.nativeEvent) {
    ctx.handledPointerEventsRef.current.add(e.nativeEvent);
  }
  ctx.cancelMarqueeRaf();
  try {
    if ((e.currentTarget as Element).hasPointerCapture?.(e.pointerId)) {
      ctx.explicitlyReleasedPointersRef?.current.set(e.pointerId, Date.now());
      (e.currentTarget as Element).releasePointerCapture?.(e.pointerId);
    }
  } catch {
    // Ignored
  }

  if (ctx.activeDrawingPointerIdRef.current === e.pointerId) {
    ctx.activeDrawingPointerIdRef.current = null;
  }
  if (ctx.activePanPointerIdRef.current === e.pointerId) {
    ctx.activePanPointerIdRef.current = null;
  }

  const cancelledPointerType = ctx.pointerTypesRef.current.get(e.pointerId) || e.pointerType;
  ctx.palmRejectedPointerIdsRef.current.delete(e.pointerId);
  ctx.pointerTypesRef.current.delete(e.pointerId);
  ctx.touchPointersRef.current.delete(e.pointerId);

  if (cancelledPointerType === 'pen' || ctx.isPenDrawingRef.current) {
    ctx.isPenDrawingRef.current = false;
    if (ctx.pressureRafIdRef.current !== null) {
      cancelAnimationFrame(ctx.pressureRafIdRef.current);
      ctx.pressureRafIdRef.current = null;
    }
    ctx.pendingPressureValRef.current = null;
    ctx.lastPressureValRef.current = 0;
    ctx.setLiveStylusPressure(0);
  }

  ctx.commitDirectPinchToDom();
  ctx.setSvgGesturing(false);

  if (ctx.isTwoFingerGestureRef.current || ctx.touchPointersRef.current.size < 2) {
    ctx.isTwoFingerGestureRef.current = false;
    ctx.pinchStartedRef.current = false;
    ctx.activeTwoFingerIdsRef.current = null;
    ctx.twoFingerLastCenterRef.current = null;
    ctx.twoFingerLastDistRef.current = null;
    ctx.twoFingerStartDistRef.current = null;
    ctx.twoFingerStartCenterRef.current = null;
    ctx.twoFingerCachedContainerRectRef.current = null;
    if (ctx.touchPointersRef.current.size === 0) {
      ctx.maxTouchCountRef.current = 0;
      ctx.hasMovedSignificantRef.current = false;
    }
    const syncedPan = ctx.clampPan
      ? ctx.clampPan(ctx.panRef.current, ctx.zoomRef.current)
      : ctx.panRef.current;
    ctx.panRef.current = syncedPan;
    setLiveViewport(ctx.zoomRef.current, syncedPan);
    ctx.setZoom(ctx.zoomRef.current);
    ctx.setPan(syncedPan);
  }

  if (ctx.isPanningRef.current) {
    ctx.isPanningRef.current = false;
    ctx.setIsPanning(false);
  }
  ctx.lastHandPanPanRef.current = null;

  // Discard in-progress interactions without committing partial work or triggering tap undo/redo
  const cancelledPenSession = ctx.penDragHandleSessionRef.current;
  if (cancelledPenSession && ctx.activePenContourRef && ctx.setActivePenContour) {
    const restored = cancelledPenSession.preContourSnapshot ?? null;
    ctx.activePenContourRef.current = restored;
    ctx.setActivePenContour(restored);
    ctx.setSelectedNodeId?.(
      restored && restored.nodes.length > 0
        ? restored.nodes[restored.nodes.length - 1].id
        : null
    );
    ctx.setSelectedHandleType?.(null);
  }
  ctx.penDragHandleSessionRef.current = null;
  ctx.penSnapGuidesActiveRef.current = false;
  ctx.cancelPendingPenHandleMove();
  ctx.cancelScheduledPenMousePos();
  setPenMousePos(null);
  resetPenInteractionMeta();
  // H6: cancel the node drag properly instead of just dropping the
  // session: restore the pre-drag contour, drop the pending RAF
  // update, and clear the handle selection, or the next hover moves
  // the selected node.
  if (ctx.handleNodeDragCancel) {
    ctx.handleNodeDragCancel();
  } else {
    ctx.nodeDragSessionRef.current = null;
  }
  ctx.marqueeSelectionRef.current = null;
  ctx.setMarqueeSelection(null);
  ctx.setShapeStartPoint(null);
  ctx.setShapeCurrentPoint(null);
  ctx.handleMetricsPointerCancel();
  ctx.setDraggingGuidelineId(null);
  ctx.setActiveSnapGuides([]);
  ctx.setTouchLoupeState((prev) => (prev.visible ? { ...prev, visible: false } : prev));
  ctx.resetTraceDragState();
  ctx.resetBrushDrawing?.();
  if (ctx.activeBrushPathRef.current) {
    ctx.activeBrushPathRef.current.setAttribute('d', '');
  }
  if (!ctx.handleEraserPointerCancel?.(e)) {
    ctx.isErasingRef.current = false;
    ctx.lastErasePosRef.current = null;
    ctx.resetEraserVisuals();
  }
  if (ctx.drawingReticleRef.current) ctx.drawingReticleRef.current.style.display = 'none';
  if (ctx.eraserReticleRef.current) ctx.eraserReticleRef.current.style.display = 'none';
  if (ctx.generalCrosshairRef?.current) ctx.generalCrosshairRef.current.style.display = 'none';
  if (ctx.cancelTransformSession) {
    ctx.cancelTransformSession();
  } else {
    ctx.setTransformSession(null);
  }
  ctx.interactionTokenRef.current.setActive(false);
}
