import type React from 'react';
import type { Point, ToolMode } from '../../../types';
import { calibrateStylusPressure } from '../../../utils/brush';
import {
  beginTwoFingerPinchGesture,
  type BeginTwoFingerPinchContext,
} from './pointerPinchGestures';
import {
  runSinglePointerDownDispatch,
  type SinglePointerDownContext,
} from './pointerMoveUpHelpers';

export interface RegisterChildPointerDownContext {
  isContextMenuOpen: boolean;
  onCloseContextMenu?: () => void;
  explicitlyReleasedPointersRef?: React.MutableRefObject<Map<number, number>>;
  twoFingerCooldownUntilRef: React.MutableRefObject<number>;
  isPenDrawingRef: React.MutableRefObject<boolean>;
  pointerTypesRef: React.MutableRefObject<Map<number, string>>;
  touchPointersRef: React.MutableRefObject<Map<number, Point>>;
  touchStartTimeRef: React.MutableRefObject<number>;
  maxTouchCountRef: React.MutableRefObject<number>;
  hasMovedSignificantRef: React.MutableRefObject<boolean>;
  lastPenActiveTimeRef: React.MutableRefObject<number>;
  palmRejectionMode: 'auto' | 'strict_pen_only' | 'off';
  palmRejectedPointerIdsRef: React.MutableRefObject<Set<number>>;
  isStylusActiveRef: React.MutableRefObject<boolean>;
  setIsStylusActive: (active: boolean) => void;
  setActiveInteraction: (active: boolean) => void;
}

/**
 * Coordinate child SVG targets (bounding-box handles / contour hit paths)
 * that call stopPropagation() so touch gestures, palm rejection, and
 * context-menu dismissal stay consistent with the stage pointerdown handler.
 */
export function runRegisterChildPointerDown(
  ctx: RegisterChildPointerDownContext,
  e: React.PointerEvent
): boolean {
  if (typeof e.pointerId === 'number') {
    ctx.explicitlyReleasedPointersRef?.current.delete(e.pointerId);
  }
  if (ctx.isContextMenuOpen) {
    ctx.onCloseContextMenu?.();
    return false;
  }

  if (e.pointerType === 'mouse' && e.button !== 0) {
    return false;
  }

  if (e.pointerType === 'touch' && ctx.twoFingerCooldownUntilRef.current > Date.now()) {
    e.stopPropagation();
    return false;
  }
  if (e.pointerType === 'touch' && ctx.isPenDrawingRef.current) {
    e.stopPropagation();
    return false;
  }

  ctx.pointerTypesRef.current.set(e.pointerId, e.pointerType);
  if (e.pointerType === 'touch') {
    ctx.touchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const currentTouchCount = ctx.touchPointersRef.current.size;
    if (currentTouchCount === 1) {
      ctx.touchStartTimeRef.current = Date.now();
      ctx.maxTouchCountRef.current = 1;
      ctx.hasMovedSignificantRef.current = false;
    } else {
      ctx.maxTouchCountRef.current = Math.max(ctx.maxTouchCountRef.current, currentTouchCount);
    }

    const msSincePenActive = Date.now() - ctx.lastPenActiveTimeRef.current;
    const isPenRecentlyActive = msSincePenActive < 1500;
    const isPenPostLiftCooldown = msSincePenActive < 200;
    const isPalmRejectionActive =
      ctx.palmRejectionMode === 'strict_pen_only' ||
      (ctx.palmRejectionMode === 'auto' && (ctx.isPenDrawingRef.current || isPenRecentlyActive));

    if ((isPalmRejectionActive || isPenPostLiftCooldown) && !ctx.isPenDrawingRef.current) {
      if (currentTouchCount === 1) {
        ctx.palmRejectedPointerIdsRef.current.add(e.pointerId);
        e.stopPropagation();
        return false;
      }
    }

    const fingerTouches = Array.from(ctx.touchPointersRef.current.entries())
      .filter(([id]) => ctx.pointerTypesRef.current.get(id) === 'touch');
    if (fingerTouches.length >= 2 && !ctx.isPenDrawingRef.current) {
      // Let this second touch bubble to <svg onPointerDown> so the stage
      // cleanly transitions into two-finger pinch/pan/tap-undo.
      return false;
    }
  } else if (e.pointerType === 'pen') {
    ctx.lastPenActiveTimeRef.current = Date.now();
    if (!ctx.isStylusActiveRef.current) {
      ctx.isStylusActiveRef.current = true;
      ctx.setIsStylusActive(true);
    }
  }

  ctx.setActiveInteraction(true);
  return true;
}

export interface StagePointerDownContext {
  toolMode: ToolMode;
  isSpacePressed: boolean;
  isContextMenuOpen: boolean;
  onCloseContextMenu?: () => void;
  palmRejectionMode: 'auto' | 'strict_pen_only' | 'off';
  lsb: number;
  advanceWidth: number;
  screenToCanvas: (clientX: number, clientY: number) => Point;
  setIsPanning: React.Dispatch<React.SetStateAction<boolean>>;
  setIsStylusActive: (active: boolean) => void;
  setActiveInteraction: (active: boolean) => void;
  explicitlyReleasedPointersRef?: React.MutableRefObject<Map<number, number>>;
  activeDrawingPointerIdRef: React.MutableRefObject<number | null>;
  activePanPointerIdRef: React.MutableRefObject<number | null>;
  isPanningRef: React.MutableRefObject<boolean>;
  panRef: React.MutableRefObject<Point>;
  panStartRef: React.MutableRefObject<Point>;
  lastHandPanPanRef: React.MutableRefObject<Point | null>;
  zoomRef: React.MutableRefObject<number>;
  touchPointersRef: React.MutableRefObject<Map<number, Point>>;
  pointerTypesRef: React.MutableRefObject<Map<number, string>>;
  twoFingerCooldownUntilRef: React.MutableRefObject<number>;
  isPenDrawingRef: React.MutableRefObject<boolean>;
  lastPenActiveTimeRef: React.MutableRefObject<number>;
  isStylusActiveRef: React.MutableRefObject<boolean>;
  isTwoFingerGestureRef: React.MutableRefObject<boolean>;
  activeTwoFingerIdsRef: React.MutableRefObject<[number, number] | null>;
  palmRejectedPointerIdsRef: React.MutableRefObject<Set<number>>;
  lastPressureValRef: React.MutableRefObject<number | null>;
  touchStartTimeRef: React.MutableRefObject<number>;
  maxTouchCountRef: React.MutableRefObject<number>;
  hasMovedSignificantRef: React.MutableRefObject<boolean>;
  pinchRafIdRef: React.MutableRefObject<number | null>;
  pendingPinchUpdateRef: React.MutableRefObject<{ zoom: number; pan: Point } | null>;
  pinchCtx: BeginTwoFingerPinchContext;
  singleDownCtx: SinglePointerDownContext;
}

function beginSinglePointerPan(
  ctx: StagePointerDownContext,
  e: React.PointerEvent<SVGSVGElement>,
  preventMiddleDefault: boolean
): void {
  if (
    ctx.isPanningRef.current &&
    ctx.activePanPointerIdRef.current !== null &&
    ctx.activePanPointerIdRef.current !== e.pointerId
  ) {
    return;
  }
  if (preventMiddleDefault && e.button === 1 && e.cancelable) {
    e.preventDefault();
  }
  try {
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  } catch {
    // Ignored
  }
  ctx.activePanPointerIdRef.current = e.pointerId;
  ctx.isPanningRef.current = true;
  ctx.setActiveInteraction(true);
  ctx.setIsPanning(true);
  const curPan = ctx.panRef.current as { x: number; y: number };
  ctx.panStartRef.current = { x: e.clientX - curPan.x, y: e.clientY - curPan.y };
  ctx.lastHandPanPanRef.current = { x: curPan.x, y: curPan.y };
}

/**
 * Stage `<svg onPointerDown>` dispatcher: handles context-menu dismissal,
 * active pointer isolation, Hand/Space pan, stylus & palm rejection,
 * two-finger pinch transitions, and single-pointer tool dispatch.
 */
export function runStagePointerDown(
  ctx: StagePointerDownContext,
  e: React.PointerEvent<SVGSVGElement>
): void {
  if (typeof e.pointerId === 'number') {
    ctx.explicitlyReleasedPointersRef?.current.delete(e.pointerId);
  }
  // C3: pointerdown fires before mousedown, so a left click meant to close
  // the context menu would otherwise start drawing or selecting first.
  // While the menu is open, pointerdown only closes the menu.
  if (ctx.isContextMenuOpen) {
    ctx.onCloseContextMenu?.();
    return;
  }

  // If an existing drawing pointer is already active, reject secondary pointerdown unless 2-finger gesture
  if (ctx.activeDrawingPointerIdRef.current !== null && ctx.activeDrawingPointerIdRef.current !== e.pointerId) {
    if (e.pointerType === 'touch' && ctx.touchPointersRef.current.size >= 1) {
      // Allow transition to 2-finger gesture below
    } else {
      return;
    }
  }

  if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) {
    return;
  }

  // Cooldown & active-pen guards for touch before capturing or tracking
  if (e.pointerType === 'touch' && ctx.twoFingerCooldownUntilRef.current > Date.now()) {
    return;
  }
  if (e.pointerType === 'touch' && ctx.isPenDrawingRef.current) {
    return;
  }

  // Track touch pointers before the Hand/Space pan branch so a second finger
  // can seamlessly transition a 1-finger pan into a 2-finger pinch zoom.
  if (e.pointerType === 'touch') {
    ctx.pointerTypesRef.current.set(e.pointerId, e.pointerType);
    ctx.touchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const currentTouchCount = ctx.touchPointersRef.current.size;
    if (currentTouchCount === 1) {
      ctx.touchStartTimeRef.current = Date.now();
      ctx.maxTouchCountRef.current = 1;
      ctx.hasMovedSignificantRef.current = false;
    } else {
      ctx.maxTouchCountRef.current = Math.max(ctx.maxTouchCountRef.current, currentTouchCount);
    }
  }

  // Spacebar or Middle Mouse or Hand tool = Pan canvas (with 2-finger pinch zoom support)
  if (ctx.toolMode === 'hand' || e.button === 1 || ctx.isSpacePressed) {
    if (e.pointerType === 'touch') {
      const fingerTouches = Array.from(ctx.touchPointersRef.current.entries())
        .filter(([id]) => ctx.pointerTypesRef.current.get(id) === 'touch');
      if (fingerTouches.length >= 2 && !ctx.isPenDrawingRef.current) {
        if (ctx.pinchRafIdRef.current !== null) {
          cancelAnimationFrame(ctx.pinchRafIdRef.current);
          ctx.pinchRafIdRef.current = null;
        }
        ctx.pendingPinchUpdateRef.current = null;
        ctx.lastHandPanPanRef.current = null;
        ctx.activePanPointerIdRef.current = null;
        ctx.isPanningRef.current = false;
        ctx.setIsPanning(false);
        // Fall through to the multi-touch pinch-zoom handler below
      } else {
        beginSinglePointerPan(ctx, e, false);
        return;
      }
    } else {
      beginSinglePointerPan(ctx, e, true);
      return;
    }
  }

  if (e.pointerType === 'mouse' && e.button !== 0) {
    return;
  }

  ctx.pointerTypesRef.current.set(e.pointerId, e.pointerType);
  if (e.pointerType === 'touch') {
    ctx.touchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }

  // Stylus / Apple Pencil detection
  const isPen = e.pointerType === 'pen';
  if (isPen) {
    ctx.isPenDrawingRef.current = true;
    ctx.lastPenActiveTimeRef.current = Date.now();
    ctx.isTwoFingerGestureRef.current = false;
    ctx.activeTwoFingerIdsRef.current = null;
    ctx.palmRejectedPointerIdsRef.current.clear();
    if (!ctx.isStylusActiveRef.current) {
      ctx.isStylusActiveRef.current = true;
      ctx.setIsStylusActive(true);
    }
    if (e.pressure && e.pressure > 0) {
      ctx.lastPressureValRef.current = Math.round(calibrateStylusPressure(e.pressure) * 100);
    }
  }

  // Track multi-touch tap gestures
  if (e.pointerType === 'touch') {
    const currentTouchCount = ctx.touchPointersRef.current.size;
    if (currentTouchCount === 1) {
      ctx.touchStartTimeRef.current = Date.now();
      ctx.maxTouchCountRef.current = 1;
      ctx.hasMovedSignificantRef.current = false;
    } else {
      ctx.maxTouchCountRef.current = Math.max(ctx.maxTouchCountRef.current, currentTouchCount);
    }
  }

  // PALM REJECTION
  // Keep rejected first touch inside touchPointersRef so a second finger
  // landing right after can still initiate 2-finger pinch/pan/Undo.
  const msSincePenActive = Date.now() - ctx.lastPenActiveTimeRef.current;
  const isPenRecentlyActive = msSincePenActive < 1500;
  const isPenPostLiftCooldown = msSincePenActive < 200;
  const isPalmRejectionActive =
    ctx.palmRejectionMode === 'strict_pen_only' ||
    (ctx.palmRejectionMode === 'auto' && (ctx.isPenDrawingRef.current || isPenRecentlyActive));

  if (e.pointerType === 'touch' && (isPalmRejectionActive || isPenPostLiftCooldown) && !ctx.isPenDrawingRef.current) {
    if (ctx.touchPointersRef.current.size === 1) {
      const posCheck = ctx.screenToCanvas(e.clientX, e.clientY);
      const hitThreshold = 30 / ctx.zoomRef.current;
      const isOnMetricsGuideline =
        !isPenPostLiftCooldown &&
        (Math.abs(posCheck.x - ctx.lsb) <= hitThreshold || Math.abs(posCheck.x - ctx.advanceWidth) <= hitThreshold);
      if (!isOnMetricsGuideline) {
        ctx.palmRejectedPointerIdsRef.current.add(e.pointerId);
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
  const fingerTouches = Array.from(ctx.touchPointersRef.current.entries())
    .filter(([id]) => ctx.pointerTypesRef.current.get(id) === 'touch');

  if (fingerTouches.length >= 2 && !ctx.isPenDrawingRef.current) {
    beginTwoFingerPinchGesture(ctx.pinchCtx, fingerTouches, e);
    return;
  }

  runSinglePointerDownDispatch(ctx.singleDownCtx, e);
}
