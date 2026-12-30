import type React from 'react';
import type { Point } from '../../../types';
import {
  handleTwoFingerPointerUp,
  type TwoFingerPointerUpContext,
} from './pointerPinchGestures';
import {
  finalizePointerUpTools,
  type FinalizePointerUpToolsContext,
} from './pointerMoveUpHelpers';

export interface StagePointerUpContext {
  resolvedHandledPointerEventsRef: React.MutableRefObject<WeakSet<Event>>;
  explicitlyReleasedPointersRef?: React.MutableRefObject<Map<number, number>>;
  activeDrawingPointerIdRef: React.MutableRefObject<number | null>;
  activePanPointerIdRef: React.MutableRefObject<number | null>;
  isPenDrawingRef: React.MutableRefObject<boolean>;
  lastPenActiveTimeRef: React.MutableRefObject<number>;
  setTouchLoupeState: React.Dispatch<React.SetStateAction<any>>;
  palmRejectedPointerIdsRef: React.MutableRefObject<Set<number>>;
  touchPointersRef: React.MutableRefObject<Map<number, Point>>;
  pointerTypesRef: React.MutableRefObject<Map<number, string>>;
  isTwoFingerGestureRef: React.MutableRefObject<boolean>;
  maxTouchCountRef: React.MutableRefObject<number>;
  hasMovedSignificantRef: React.MutableRefObject<boolean>;
  pinchStartedRef: React.MutableRefObject<boolean>;
  palmRejectionMode: 'auto' | 'strict_pen_only' | 'off';
  lastPalmToastTimeRef: React.MutableRefObject<number>;
  showCanvasToast: (msg: string, desc?: string) => void;
  pressureRafIdRef: React.MutableRefObject<number | null>;
  pendingPressureValRef: React.MutableRefObject<number | null>;
  lastPressureValRef: React.MutableRefObject<number | null>;
  setLiveStylusPressure: (pressure: number) => void;
  twoFingerUpCtx: TwoFingerPointerUpContext;
  pinchRafIdRef: React.MutableRefObject<number | null>;
  pendingPinchUpdateRef: React.MutableRefObject<{ zoom: number; pan: Point } | null>;
  setSvgGesturing: (gesturing: boolean) => void;
  twoFingerLastCenterRef: React.MutableRefObject<Point | null>;
  twoFingerLastDistRef: React.MutableRefObject<number | null>;
  twoFingerStartDistRef: React.MutableRefObject<number | null>;
  twoFingerStartCenterRef: React.MutableRefObject<Point | null>;
  twoFingerCachedContainerRectRef: React.MutableRefObject<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>;
  isPanningRef: React.MutableRefObject<boolean>;
  clampPan?: (pan: Point, zoom: number) => Point;
  panRef: React.MutableRefObject<Point>;
  zoomRef: React.MutableRefObject<number>;
  setPan: (pan: Point) => void;
  lastHandPanPanRef: React.MutableRefObject<Point | null>;
  setIsPanning: React.Dispatch<React.SetStateAction<boolean>>;
  resetTraceDragState: () => void;
  handleMetricsPointerUp: () => void;
  handleGuidelinePointerUp: () => void;
  finalizeToolsCtx: FinalizePointerUpToolsContext;
}

/**
 * Stage `<svg onPointerUp>` dispatcher: releases captures, tracks palm
 * rejections, flushes final pen pressure, resolves multi-touch tap Undo/Redo
 * and pinch end, commits pan, and finalizes active tool interactions.
 */
export function runStagePointerUp(
  ctx: StagePointerUpContext,
  e: React.PointerEvent<SVGSVGElement>
): void {
  if (e.nativeEvent) {
    ctx.resolvedHandledPointerEventsRef.current.add(e.nativeEvent);
  }
  const prevActiveDrawingId = ctx.activeDrawingPointerIdRef.current;
  const isUnrelatedPointerDuringActiveStroke =
    (prevActiveDrawingId !== null && prevActiveDrawingId !== e.pointerId) ||
    (e.pointerType === 'touch' && ctx.isPenDrawingRef.current);
  if (!isUnrelatedPointerDuringActiveStroke) {
    ctx.setTouchLoupeState((prev: any) => (prev.visible ? { ...prev, visible: false } : prev));
  }
  if (ctx.activeDrawingPointerIdRef.current === e.pointerId) {
    ctx.activeDrawingPointerIdRef.current = null;
  }
  try {
    if (e.currentTarget?.hasPointerCapture?.(e.pointerId)) {
      ctx.explicitlyReleasedPointersRef?.current.set(e.pointerId, Date.now());
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  } catch {
    // Ignored
  }

  const wasTouch = e.pointerType === 'touch';
  const wasPalmRejected = ctx.palmRejectedPointerIdsRef.current.delete(e.pointerId);
  ctx.touchPointersRef.current.delete(e.pointerId);
  ctx.pointerTypesRef.current.delete(e.pointerId);
  const activePtrType =
    ctx.activeDrawingPointerIdRef.current !== null
      ? ctx.pointerTypesRef.current.get(ctx.activeDrawingPointerIdRef.current)
      : undefined;
  if (
    ctx.touchPointersRef.current.size === 0 &&
    (ctx.activeDrawingPointerIdRef.current === null ||
      (wasTouch && activePtrType !== 'pen' && activePtrType !== 'mouse'))
  ) {
    ctx.activeDrawingPointerIdRef.current = null;
  }

  if (isUnrelatedPointerDuringActiveStroke && !ctx.isTwoFingerGestureRef.current) {
    return;
  }

  if (wasPalmRejected && !ctx.isTwoFingerGestureRef.current && ctx.touchPointersRef.current.size === 0) {
    ctx.maxTouchCountRef.current = 0;
    ctx.hasMovedSignificantRef.current = false;
    ctx.pinchStartedRef.current = false;
    if (ctx.palmRejectionMode !== 'off') {
      const palmToastNow = Date.now();
      if (palmToastNow - ctx.lastPalmToastTimeRef.current >= 5000) {
        ctx.lastPalmToastTimeRef.current = palmToastNow;
        ctx.showCanvasToast('パームリジェクション', 'ペン先以外の接触を自動ブロック中');
      }
    }
    return;
  }

  if (e.pointerType === 'pen') {
    ctx.isPenDrawingRef.current = false;
    ctx.lastPenActiveTimeRef.current = Date.now();
    if (ctx.pressureRafIdRef.current !== null) {
      cancelAnimationFrame(ctx.pressureRafIdRef.current);
      ctx.pressureRafIdRef.current = null;
    }
    const finalPressure = ctx.pendingPressureValRef.current ?? ctx.lastPressureValRef.current;
    ctx.pendingPressureValRef.current = null;
    if (finalPressure !== null) {
      ctx.lastPressureValRef.current = finalPressure;
      ctx.setLiveStylusPressure(finalPressure);
    }
  }

  // Multi-touch gestures (Undo on 2-finger tap, Redo on 3-finger tap) & pinch end
  if (handleTwoFingerPointerUp(ctx.twoFingerUpCtx)) {
    return;
  }

  // Flush any non-2-finger pan rAF & gesturing flag
  if (ctx.pinchRafIdRef.current !== null) {
    cancelAnimationFrame(ctx.pinchRafIdRef.current);
    ctx.pinchRafIdRef.current = null;
  }
  ctx.pendingPinchUpdateRef.current = null;
  ctx.setSvgGesturing(false);

  if (ctx.touchPointersRef.current.size < 2) {
    ctx.twoFingerLastCenterRef.current = null;
    ctx.twoFingerLastDistRef.current = null;
    ctx.twoFingerStartDistRef.current = null;
    ctx.twoFingerStartCenterRef.current = null;
    ctx.twoFingerCachedContainerRectRef.current = null;
  }

  // Reset dragging states and commit pan if we were dragging with Hand/Space
  if (ctx.isPanningRef.current) {
    if (ctx.activePanPointerIdRef.current !== null && e.pointerId !== ctx.activePanPointerIdRef.current) {
      return;
    }
    const finalPan = ctx.clampPan
      ? ctx.clampPan(ctx.panRef.current as { x: number; y: number }, ctx.zoomRef.current)
      : (ctx.panRef.current as { x: number; y: number });
    (ctx.panRef.current as { x: number; y: number }) = finalPan;
    ctx.setPan(finalPan);
  }
  ctx.lastHandPanPanRef.current = null;
  ctx.activePanPointerIdRef.current = null;
  ctx.isPanningRef.current = false;
  ctx.setIsPanning(false);
  ctx.resetTraceDragState();
  ctx.handleMetricsPointerUp();
  ctx.handleGuidelinePointerUp();

  finalizePointerUpTools(ctx.finalizeToolsCtx, e);
}
