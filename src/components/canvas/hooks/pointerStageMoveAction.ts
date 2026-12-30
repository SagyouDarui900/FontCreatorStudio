import type React from 'react';
import type { GridSettings, Point, ToolMode } from '../../../types';
import { calibrateStylusPressure } from '../../../utils/brush';
import { applyHandPanMove, type ApplyHandPanMoveOptions } from './pointerHandPan';
import {
  applyTwoFingerPinchMove,
  type TwoFingerPinchMoveContext,
} from './pointerPinchGestures';
import {
  runPenMoveAndAim,
  syncCanvasReticles,
  type PenMoveAimContext,
} from './pointerMoveUpHelpers';

export interface StagePointerMoveContext {
  touchPointersRef: React.MutableRefObject<Map<number, Point>>;
  palmRejectedPointerIdsRef: React.MutableRefObject<Set<number>>;
  isTwoFingerGestureRef: React.MutableRefObject<boolean>;
  palmRejectionMode: 'auto' | 'strict_pen_only' | 'off';
  lastPalmToastTimeRef: React.MutableRefObject<number>;
  showCanvasToast: (msg: string, desc?: string) => void;
  activeDrawingPointerIdRef: React.MutableRefObject<number | null>;
  updateLivePressureThrottled: (val: number) => void;
  pinchMoveCtx: TwoFingerPinchMoveContext;
  screenToCanvas: (clientX: number, clientY: number) => Point;
  updateHoverPos: (pos: Point) => void;
  isPanningRef: React.MutableRefObject<boolean>;
  handPanMoveCtx: Omit<ApplyHandPanMoveOptions, 'pointerId' | 'clientX' | 'clientY'>;
  handleTracePointerMove: (e: React.PointerEvent<SVGSVGElement>) => boolean;
  toolMode: ToolMode;
  gridSettingsRef: React.MutableRefObject<GridSettings>;
  isSpacePressed: boolean;
  generalCrosshairRef?: React.RefObject<SVGGElement | null>;
  eraserReticleRef: React.RefObject<SVGGElement | null>;
  drawingReticleRef: React.RefObject<SVGGElement | null>;
  handleGuidelinePointerMove: (pos: Point) => boolean;
  handleRulerPointerMove: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => boolean | void;
  handleMetricsPointerMove: (pos: Point) => boolean;
  marqueeSelectionRef: React.MutableRefObject<{ start: Point; current: Point } | null>;
  pendingMarqueeRef: React.MutableRefObject<{ start: Point; current: Point } | null>;
  marqueeRafIdRef: React.MutableRefObject<number | null>;
  setMarqueeSelection: React.Dispatch<React.SetStateAction<{ start: Point; current: Point } | null>>;
  dispatchTransformUp: () => boolean;
  dispatchTransformMove: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => boolean;
  isErasingRef: React.MutableRefObject<boolean>;
  handleEraserPointerMove: (pos: Point, e?: React.PointerEvent<SVGSVGElement>) => void;
  handleBrushPointerMove: (e: React.PointerEvent<SVGSVGElement>) => boolean;
  isShapeTool: boolean;
  shapeStartPointRef: React.MutableRefObject<Point | null>;
  handleShapePointerMove: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => void;
  handleNodeDragMove: (e: React.PointerEvent<SVGSVGElement>, pos: Point) => boolean;
  penMoveAimCtx: PenMoveAimContext;
}

/**
 * Stage `<svg onPointerMove>` dispatcher: handles palm-rejection toast
 * throttling, active-pointer isolation, live pressure updates, pinch zoom,
 * pan, trace, reticles, guidelines, ruler, metrics, marquee, transforms,
 * and active tool drag routing.
 */
export function runStagePointerMove(
  ctx: StagePointerMoveContext,
  e: React.PointerEvent<SVGSVGElement>
): void {
  if (e.pointerType === 'touch' && ctx.touchPointersRef.current.has(e.pointerId)) {
    ctx.touchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }

  if (ctx.palmRejectedPointerIdsRef.current.has(e.pointerId) && !ctx.isTwoFingerGestureRef.current) {
    const palmToastNow = Date.now();
    if (
      ctx.palmRejectionMode !== 'off' &&
      palmToastNow - ctx.lastPalmToastTimeRef.current >= 5000
    ) {
      ctx.lastPalmToastTimeRef.current = palmToastNow;
      ctx.showCanvasToast('パームリジェクション', 'ペン先以外の接触を自動ブロック中');
    }
    return;
  }

  // Isolate active drawing pointer from secondary pointer movements
  if (
    ctx.activeDrawingPointerIdRef.current !== null &&
    e.pointerId !== ctx.activeDrawingPointerIdRef.current &&
    !ctx.isTwoFingerGestureRef.current
  ) {
    return;
  }

  // Live stylus pressure display: update during pointermove as well, not
  // only on pointerdown / pointerup. Throttled to one update per frame.
  if (e.pointerType === 'pen' && e.pressure > 0) {
    ctx.updateLivePressureThrottled(Math.round(calibrateStylusPressure(e.pressure) * 100));
  }

  // Multi-touch gestures (Pinch-to-zoom & 2-finger Pan)
  if (ctx.isTwoFingerGestureRef.current) {
    applyTwoFingerPinchMove(ctx.pinchMoveCtx);
    return;
  }

  // L12: update hover before the single-pointer pan / trace early returns
  // below, so desktop rulers and status-bar coordinates keep tracking.
  // (Skipped during 2-finger touch pinch above to avoid wasted rAF/re-renders.)
  ctx.updateHoverPos(ctx.screenToCanvas(e.clientX, e.clientY));

  // Spacebar / Hand Pan
  if (ctx.isPanningRef.current) {
    applyHandPanMove({
      pointerId: e.pointerId,
      clientX: e.clientX,
      clientY: e.clientY,
      ...ctx.handPanMoveCtx,
    });
    return;
  }

  // Trace handle move
  if (ctx.handleTracePointerMove(e)) {
    return;
  }

  const pos = ctx.screenToCanvas(e.clientX, e.clientY);

  syncCanvasReticles({
    pos,
    toolMode: ctx.toolMode,
    showCursorCrosshair: ctx.gridSettingsRef.current.showCursorCrosshair,
    isSpacePressed: ctx.isSpacePressed,
    isPanning: ctx.isPanningRef.current,
    generalCrosshairRef: ctx.generalCrosshairRef,
    eraserReticleRef: ctx.eraserReticleRef,
    drawingReticleRef: ctx.drawingReticleRef,
  });

  // Update hover position (throttled; see updateHoverPos). The early
  // call above already updated it for pan / pinch / trace moves, so
  // this is a no-op when the position did not change since.
  ctx.updateHoverPos(pos);

  // Guideline drag (delegated to hook)
  if (ctx.handleGuidelinePointerMove(pos)) {
    return;
  }

  // Active Ruler drag
  if (ctx.toolMode === 'ruler' && ctx.handleRulerPointerMove(pos, e)) {
    return;
  }

  // Metric drag (delegated to hook)
  if (ctx.handleMetricsPointerMove(pos)) {
    return;
  }

  // Marquee rectangular drag selection (rAF-batched)
  if (ctx.marqueeSelectionRef.current) {
    const nextMarquee = { ...ctx.marqueeSelectionRef.current, current: pos };
    ctx.marqueeSelectionRef.current = nextMarquee;
    ctx.pendingMarqueeRef.current = nextMarquee;
    if (ctx.marqueeRafIdRef.current === null) {
      ctx.marqueeRafIdRef.current = requestAnimationFrame(() => {
        ctx.marqueeRafIdRef.current = null;
        const pending = ctx.pendingMarqueeRef.current;
        ctx.pendingMarqueeRef.current = null;
        if (pending) {
          ctx.setMarqueeSelection(pending);
        }
      });
    }
    return;
  }

  // Active bounding box transform (delegated to hook). If a mouse pointer
  // moves with button 1 released (e.g. pointerup happened outside iframe),
  // finalize/clear the transform session before dispatch so hover never stretches.
  if (e.pointerType === 'mouse' && typeof e.buttons === 'number' && (e.buttons & 1) === 0) {
    ctx.dispatchTransformUp();
  } else if (ctx.dispatchTransformMove(pos, e)) {
    return;
  }

  // Eraser sweep
  if (ctx.toolMode === 'eraser' && ctx.isErasingRef.current) {
    ctx.handleEraserPointerMove(pos, e);
    return;
  }

  // Brush sweep
  if (ctx.toolMode === 'brush') {
    if (ctx.handleBrushPointerMove(e)) return;
  }

  // Shape creation
  if (ctx.isShapeTool && ctx.shapeStartPointRef.current) {
    ctx.handleShapePointerMove(pos, e);
    return;
  }

  // Node / Select / Pen-handle drag takes priority over pen rubber-band move so
  // dragging an existing contour's handle in pen mode never freezes.
  if (ctx.handleNodeDragMove(e, pos)) {
    return;
  }

  if (ctx.toolMode === 'pen' && runPenMoveAndAim(ctx.penMoveAimCtx, e, pos)) {
    return;
  }
}
