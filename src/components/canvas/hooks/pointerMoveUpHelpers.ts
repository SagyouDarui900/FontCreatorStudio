import type React from 'react';
import type {
  CustomGuideline,
  GridSettings,
  PathContour,
  Point,
  SnapGuideLine,
  SnapMetrics,
  SpiroPointType,
  ToolMode,
} from '../../../types';
import type { NodeDragSession } from '../../../hooks/useNodeEditing';
import { snapSinglePoint, getSnapThreshold } from '../../../utils/snap';
import { isPointNearContour } from '../../../utils/path';
import { setPenInteractionMeta } from '../penMouseStore';
import { handlePenToolPointerDown, type PenDragHandleSession } from './pointerPenDownAction';
import { finalizePenPointerUp } from './pointerPenUp';
import { resolveMarqueeCapture } from './pointerMarquee';
import { syncCanvasReticles, resolvePenAimPoint } from './pointerReticles';
import type { PendingPenHandleMove } from './usePointerPenHandleDrag';
import type { TouchLoupeState } from './useToolModeCleanup';
import { isDoubleTap, type TapPoint } from './pointerDispatcherTypes';

export interface PenMoveAimContext {
  activePenContourRef: React.MutableRefObject<PathContour | null>;
  penDragHandleSessionRef: React.MutableRefObject<PenDragHandleSession | null>;
  schedulePenMousePos: (pos: Point | null) => void;
  pendingPenHandleMoveRef: React.MutableRefObject<PendingPenHandleMove | null>;
  penHandleMoveRafRef: React.MutableRefObject<number | null>;
  applyPenHandleMove: (pending: PendingPenHandleMove) => void;
  contoursRef: React.MutableRefObject<PathContour[]>;
  contoursLatestRef: React.MutableRefObject<PathContour[]>;
  snapMetricsRef: React.MutableRefObject<SnapMetrics>;
  customGuidelinesRef: React.MutableRefObject<CustomGuideline[]>;
  gridSettingsRef: React.MutableRefObject<GridSettings>;
  zoomRef: React.MutableRefObject<number>;
  snapThresholdPx?: number;
  penSnapGuidesActiveRef: React.MutableRefObject<boolean>;
  setActiveSnapGuides: (guides: SnapGuideLine[]) => void;
  showTouchLoupe: boolean;
  setTouchLoupeState: React.Dispatch<React.SetStateAction<TouchLoupeState>>;
}

/**
 * Handles pen handle drag coalescing and snapped rubber-band aim tracking
 * during pointermove. Returns true if pointermove should short-circuit.
 */
export function runPenMoveAndAim(
  ctx: PenMoveAimContext,
  e: React.PointerEvent<SVGSVGElement>,
  pos: Point
): boolean {
  const currentContour = ctx.activePenContourRef.current;
  const session = ctx.penDragHandleSessionRef.current;

  if (session && currentContour) {
    ctx.schedulePenMousePos(pos);
    ctx.pendingPenHandleMoveRef.current = {
      pos,
      shiftKey: Boolean(e.shiftKey),
      altKey: Boolean(e.altKey),
      pointerType: e.pointerType || 'mouse',
      clientX: e.clientX,
      clientY: e.clientY,
    };
    if (ctx.penHandleMoveRafRef.current === null) {
      let didRunSync = false;
      const rafId = requestAnimationFrame(() => {
        didRunSync = true;
        ctx.penHandleMoveRafRef.current = null;
        const pending = ctx.pendingPenHandleMoveRef.current;
        ctx.pendingPenHandleMoveRef.current = null;
        if (pending) {
          ctx.applyPenHandleMove(pending);
        }
      });
      if (!didRunSync) {
        ctx.penHandleMoveRafRef.current = rafId;
        const pending = ctx.pendingPenHandleMoveRef.current;
        ctx.pendingPenHandleMoveRef.current = null;
        if (pending) {
          ctx.applyPenHandleMove(pending);
        }
      }
    }
    return true;
  }

  const aimResult = resolvePenAimPoint({
    pos,
    shiftKey: Boolean(e.shiftKey),
    altKey: Boolean(e.altKey),
    pointerType: e.pointerType,
    currentContour,
    contours: ctx.contoursRef.current || ctx.contoursLatestRef.current,
    snapMetrics: ctx.snapMetricsRef.current,
    customGuidelines: ctx.customGuidelinesRef.current,
    gridSettings: ctx.gridSettingsRef.current,
    zoom: ctx.zoomRef.current,
    snapThresholdPx: ctx.snapThresholdPx,
  });
  const resolvedPos = aimResult.point;
  if (aimResult.guides !== null) {
    const hasGuides = aimResult.guides.length > 0;
    if (hasGuides || ctx.penSnapGuidesActiveRef.current) {
      ctx.penSnapGuidesActiveRef.current = hasGuides;
      ctx.setActiveSnapGuides(aimResult.guides);
    }
  } else if (ctx.penSnapGuidesActiveRef.current) {
    ctx.penSnapGuidesActiveRef.current = false;
    ctx.setActiveSnapGuides([]);
  }

  ctx.schedulePenMousePos(resolvedPos);
  setPenInteractionMeta({
    isDraggingHandle: false,
    isClosingPath: false,
    pointerType: e.pointerType || 'mouse',
    isShiftLocked: Boolean(e.shiftKey),
  });

  if (ctx.showTouchLoupe && e.pointerType === 'touch' && currentContour) {
    ctx.setTouchLoupeState({
      visible: true,
      screenX: e.clientX,
      screenY: e.clientY,
      canvasPos: resolvedPos,
    });
  }

  return Boolean(currentContour);
}

export interface FinalizePointerUpToolsContext {
  toolMode: ToolMode;
  isShapeTool: boolean;
  showNodes: boolean;
  nodeStyle: 'full' | 'clean' | 'selected_only';
  penMode?: 'bezier' | 'corner' | 'spiro';
  isGlyphLocked: boolean;
  autoResolveBrushOverlap: boolean;
  zoomRef: React.MutableRefObject<number>;
  pendingMarqueeRef: React.MutableRefObject<{ start: Point; current: Point } | null>;
  marqueeSelectionRef: React.MutableRefObject<{ start: Point; current: Point } | null>;
  cancelMarqueeRaf: () => void;
  contoursRef: React.MutableRefObject<PathContour[]>;
  contoursLatestRef: React.MutableRefObject<PathContour[]>;
  selectedContourIdsRef: React.MutableRefObject<string[]>;
  selectedNodeIdsRef: React.MutableRefObject<string[] | undefined>;
  setSelectedNodeIds?: (ids: string[]) => void;
  setSelectedContourIds: (ids: string[]) => void;
  setSelectedContourId: (id: string | null) => void;
  setSelectedNodeId: (id: string | null) => void;
  setSelectedHandleType: (type: 'handleIn' | 'handleOut' | 'node' | null) => void;
  setMarqueeSelection: React.Dispatch<React.SetStateAction<{ start: Point; current: Point } | null>>;
  flushPendingPenHandleMove: () => void;
  penDragHandleSessionRef: React.MutableRefObject<PenDragHandleSession | null>;
  activePenContourRef: React.MutableRefObject<PathContour | null>;
  penSnapGuidesActiveRef: React.MutableRefObject<boolean>;
  setActivePenContour: (contour: PathContour | null) => void;
  setActiveSnapGuides: (guides: SnapGuideLine[]) => void;
  cancelScheduledPenMousePos: () => void;
  onCommitHistory?: () => void;
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  showCanvasToast: (msg: string, desc?: string) => void;
  handleNodeDragEnd: () => void;
  handleRulerPointerUp: (e: React.PointerEvent<SVGSVGElement>) => void;
  dispatchTransformUp: () => boolean;
  handleEraserPointerUp: (e?: React.PointerEvent<SVGSVGElement>) => boolean | void;
  shapeStartPointRef: React.MutableRefObject<Point | null>;
  handleShapePointerUp: (e: React.PointerEvent<SVGSVGElement>) => boolean | void;
  handleBrushPointerUp: (e: React.PointerEvent<SVGSVGElement>) => boolean;
  setActiveInteraction: (active: boolean) => void;
}

/**
 * Resolves marquee selection capture and completes active tool actions
 * (pen, ruler, transform, eraser, fill, shape, brush, node drag) on pointerup.
 */
export function finalizePointerUpTools(
  ctx: FinalizePointerUpToolsContext,
  e: React.PointerEvent<SVGSVGElement>
): void {
  const currentMarquee = ctx.pendingMarqueeRef.current ?? ctx.marqueeSelectionRef.current;
  ctx.cancelMarqueeRaf();
  if (currentMarquee) {
    const capture = resolveMarqueeCapture({
      marquee: currentMarquee,
      zoom: ctx.zoomRef.current,
      toolMode: ctx.toolMode,
      showNodes: ctx.showNodes,
      nodeStyle: ctx.nodeStyle,
      contours: ctx.contoursRef.current || ctx.contoursLatestRef.current,
      selectedContourIds: ctx.selectedContourIdsRef.current,
      selectedNodeIds: ctx.selectedNodeIdsRef.current || [],
      shiftKey: Boolean(e.shiftKey),
    });
    if (capture?.kind === 'nodes') {
      ctx.setSelectedNodeIds?.(capture.nextNodeIds);
      ctx.setSelectedContourIds(capture.nextContourIds);
      ctx.showCanvasToast(`${capture.capturedCount} 個の頂点を囲み選択しました`);
    } else if (capture?.kind === 'contours') {
      ctx.setSelectedContourIds(capture.nextContourIds);
      ctx.showCanvasToast(`${capture.capturedCount} 個の輪郭を囲み選択しました`);
    }
    ctx.marqueeSelectionRef.current = null;
    ctx.setMarqueeSelection(null);
  }

  if (ctx.toolMode === 'pen') {
    ctx.flushPendingPenHandleMove();
    setPenInteractionMeta({
      isDraggingHandle: false,
      isClosingPath: false,
      isShiftLocked: false,
    });
    if (
      finalizePenPointerUp({
        altKey: e.altKey,
        isGlyphLocked: ctx.isGlyphLocked,
        penMode: ctx.penMode,
        autoResolveBrushOverlap: ctx.autoResolveBrushOverlap,
        penDragHandleSessionRef: ctx.penDragHandleSessionRef,
        activePenContourRef: ctx.activePenContourRef,
        contoursRef: ctx.contoursRef,
        contoursLatestRef: ctx.contoursLatestRef,
        penSnapGuidesActiveRef: ctx.penSnapGuidesActiveRef,
        setActivePenContour: ctx.setActivePenContour,
        setSelectedContourId: ctx.setSelectedContourId,
        setSelectedContourIds: ctx.setSelectedContourIds,
        setSelectedNodeId: ctx.setSelectedNodeId,
        setSelectedHandleType: ctx.setSelectedHandleType,
        setActiveSnapGuides: ctx.setActiveSnapGuides,
        cancelScheduledPenMousePos: ctx.cancelScheduledPenMousePos,
        onCommitHistory: ctx.onCommitHistory,
        onChangeContours: ctx.onChangeContours,
        showCanvasToast: ctx.showCanvasToast,
      })
    ) {
      return;
    }
    ctx.handleNodeDragEnd();
    ctx.setSelectedHandleType(null);
    ctx.penSnapGuidesActiveRef.current = false;
    ctx.setActiveSnapGuides([]);
    return;
  } else {
    ctx.penDragHandleSessionRef.current = null;
  }

  if (ctx.toolMode === 'ruler') {
    ctx.handleRulerPointerUp(e);
    return;
  }

  if (ctx.dispatchTransformUp()) {
    ctx.setActiveInteraction(false);
    return;
  }

  if (ctx.toolMode === 'eraser') {
    ctx.handleEraserPointerUp(e);
    ctx.setActiveInteraction(false);
    return;
  }

  if (ctx.toolMode === 'fill') {
    ctx.setActiveInteraction(false);
    return;
  }

  if (ctx.isShapeTool && ctx.shapeStartPointRef.current) {
    ctx.handleShapePointerUp(e);
    ctx.setActiveInteraction(false);
    return;
  }

  if (ctx.toolMode === 'brush') {
    ctx.handleBrushPointerUp(e);
    ctx.setActiveInteraction(false);
    return;
  }

  ctx.handleNodeDragEnd();
  ctx.setActiveInteraction(false);
}

export interface SinglePointerDownContext {
  toolMode: ToolMode;
  isShapeTool: boolean;
  isDrawingTool: boolean;
  isGlyphLocked: boolean;
  penMode?: 'bezier' | 'corner' | 'spiro';
  spiroPointType?: SpiroPointType;
  showTouchLoupe: boolean;
  snapThresholdPx?: number;
  screenToCanvas: (clientX: number, clientY: number) => Point;
  resetView: (mode?: 'fit' | '100%' | 'width') => void;
  showCanvasToast: (msg: string, desc?: string) => void;
  lastTapRef: React.MutableRefObject<TapPoint | null>;
  touchPointersRef: React.MutableRefObject<Map<number, Point>>;
  zoomRef: React.MutableRefObject<number>;
  contoursRef: React.MutableRefObject<PathContour[]>;
  contoursLatestRef: React.MutableRefObject<PathContour[]>;
  activePenContourRef: React.MutableRefObject<PathContour | null>;
  nodeDragSessionRef: React.MutableRefObject<NodeDragSession | null>;
  activeDrawingPointerIdRef: React.MutableRefObject<number | null>;
  selectedContourIdsRef: React.MutableRefObject<string[]>;
  selectedNodeIdRef: React.MutableRefObject<string | null>;
  gridSettingsRef: React.MutableRefObject<GridSettings>;
  snapMetricsRef: React.MutableRefObject<SnapMetrics>;
  customGuidelinesRef: React.MutableRefObject<CustomGuideline[]>;
  penSnapGuidesActiveRef: React.MutableRefObject<boolean>;
  penDragHandleSessionRef: React.MutableRefObject<PenDragHandleSession | null>;
  hoverCanvasPosRef: React.MutableRefObject<Point | null>;
  pendingHoverPosRef: React.MutableRefObject<Point | null>;
  marqueeSelectionRef: React.MutableRefObject<{ start: Point; current: Point } | null>;
  setActiveInteraction: (active: boolean) => void;
  handleMetricsPointerDown: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => boolean;
  handleTraceAdjustPointerDown?: (e: React.PointerEvent<SVGSVGElement>) => void;
  handleRulerPointerDown: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => void;
  handleNodePointerDownOnCanvas: (
    pos: Point,
    e: React.PointerEvent<SVGSVGElement>,
    options?: { skipDeselectOnMiss?: boolean }
  ) => boolean;
  setSelectedContourIds: (ids: string[]) => void;
  setSelectedContourId: (id: string | null) => void;
  setSelectedNodeId: (id: string | null) => void;
  setSelectedHandleType: (type: 'handleIn' | 'handleOut' | 'node' | null) => void;
  setActiveSnapGuides: (guides: SnapGuideLine[]) => void;
  setActivePenContour: (contour: PathContour | null) => void;
  setTouchLoupeState: React.Dispatch<React.SetStateAction<TouchLoupeState>>;
  handleShapePointerDown: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => void;
  handleEraserPointerDown: (pos: Point, e: React.PointerEvent<SVGSVGElement>) => boolean | void;
  handleFillPointerDown?: (pos: Point, e?: React.PointerEvent<SVGSVGElement>) => boolean | void;
  handleBrushPointerDown: (e: React.PointerEvent<SVGSVGElement>, pos: Point) => void;
  setMarqueeSelection: React.Dispatch<React.SetStateAction<{ start: Point; current: Point } | null>>;
}

/**
 * Dispatches single-pointer pointerdown across mobile double-tap Fit/100%,
 * metrics/trace/ruler/pen/shape/eraser/fill/brush/select tools.
 */
export function runSinglePointerDownDispatch(
  ctx: SinglePointerDownContext,
  e: React.PointerEvent<SVGSVGElement>
): void {
  const { toolMode } = ctx;

  // Double tap on mobile screen -> quick toggle Fit / 100%
  if (e.pointerType === 'touch' && (toolMode === 'select' || (toolMode as string) === 'hand')) {
    const now = Date.now();
    const tap: TapPoint = { time: now, x: e.clientX, y: e.clientY };
    if (isDoubleTap(ctx.lastTapRef.current, tap) && ctx.touchPointersRef.current.size === 1) {
      ctx.lastTapRef.current = null;
      const canvasPos = ctx.screenToCanvas(e.clientX, e.clientY);
      const onContour = (ctx.contoursRef.current || ctx.contoursLatestRef.current).some((c) =>
        isPointNearContour(canvasPos, c, 24 / ctx.zoomRef.current)
      );
      if (!onContour) {
        if (Math.abs(ctx.zoomRef.current - 1.0) < 0.08) {
          ctx.resetView('fit');
          ctx.showCanvasToast('画面にフィット');
        } else {
          ctx.resetView('100%');
          ctx.showCanvasToast('100% 等倍表示');
        }
        return;
      }
    } else {
      ctx.lastTapRef.current = tap;
    }
  }

  const pos = ctx.screenToCanvas(e.clientX, e.clientY);

  if (ctx.handleMetricsPointerDown(pos, e)) {
    ctx.setActiveInteraction(true);
    return;
  }

  if (toolMode === 'trace_adjust') {
    ctx.handleTraceAdjustPointerDown?.(e);
    return;
  }

  if (toolMode === 'ruler') {
    ctx.handleRulerPointerDown(pos, e);
    return;
  }

  if (
    ctx.isGlyphLocked &&
    (toolMode === 'pen' || toolMode === 'brush' || toolMode === 'eraser' || toolMode === 'fill' || ctx.isShapeTool)
  ) {
    ctx.showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
    return;
  }

  if (toolMode === 'pen' && !ctx.activePenContourRef.current && !ctx.nodeDragSessionRef.current) {
    if (ctx.handleNodePointerDownOnCanvas(pos, e, { skipDeselectOnMiss: true })) {
      ctx.activeDrawingPointerIdRef.current = e.pointerId;
      ctx.setActiveInteraction(true);
      return;
    }
  }

  ctx.activeDrawingPointerIdRef.current = e.pointerId;
  ctx.setActiveInteraction(true);

  const hasActiveSelection =
    ctx.selectedContourIdsRef.current.length > 0 ||
    (ctx.selectedNodeIdRef.current !== null && !ctx.activePenContourRef.current);
  if (hasActiveSelection && ctx.isDrawingTool) {
    ctx.setSelectedContourIds([]);
    ctx.setSelectedContourId(null);
    ctx.setSelectedNodeId(null);
    ctx.setSelectedHandleType(null);
  }

  if (toolMode === 'pen') {
    const currentContour = ctx.activePenContourRef.current;
    let penPos = pos;

    if (e.shiftKey && currentContour && currentContour.nodes.length > 0) {
      const prevNode = currentContour.nodes[currentContour.nodes.length - 1];
      const dx = penPos.x - prevNode.x;
      const dy = penPos.y - prevNode.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 0) {
        const angle = Math.atan2(dy, dx);
        const snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
        const cos = Math.cos(snapped);
        const sin = Math.sin(snapped);
        penPos = {
          x: Number((prevNode.x + dist * cos).toFixed(2)),
          y: Number((prevNode.y + dist * sin).toFixed(2)),
        };
        if (!e.altKey && (ctx.gridSettingsRef.current.snapToGuides === true || ctx.gridSettingsRef.current.snapToGrid)) {
          const isHorizontal = Math.abs(sin) < 1e-6;
          const isVertical = Math.abs(cos) < 1e-6;
          if (isHorizontal || isVertical) {
            const snapRes = snapSinglePoint(
              penPos,
              ctx.contoursRef.current || ctx.contoursLatestRef.current,
              ctx.snapMetricsRef.current,
              ctx.customGuidelinesRef.current,
              getSnapThreshold(ctx.zoomRef.current, ctx.snapThresholdPx),
              ctx.gridSettingsRef.current,
              currentContour.nodes
            );
            penPos = isHorizontal
              ? { x: snapRes.point.x, y: prevNode.y }
              : { x: prevNode.x, y: snapRes.point.y };
            const axisGuides = snapRes.activeGuides.filter((g) =>
              g.type === (isHorizontal ? 'v' : 'h')
            );
            ctx.penSnapGuidesActiveRef.current = axisGuides.length > 0;
            ctx.setActiveSnapGuides(axisGuides);
          } else if (ctx.penSnapGuidesActiveRef.current) {
            ctx.penSnapGuidesActiveRef.current = false;
            ctx.setActiveSnapGuides([]);
          }
        } else if (ctx.penSnapGuidesActiveRef.current) {
          ctx.penSnapGuidesActiveRef.current = false;
          ctx.setActiveSnapGuides([]);
        }
      }
    } else if (!e.altKey && (ctx.gridSettingsRef.current.snapToGuides === true || ctx.gridSettingsRef.current.snapToGrid)) {
      const snapRes = snapSinglePoint(
        pos,
        ctx.contoursRef.current || ctx.contoursLatestRef.current,
        ctx.snapMetricsRef.current,
        ctx.customGuidelinesRef.current,
        getSnapThreshold(ctx.zoomRef.current, ctx.snapThresholdPx),
        ctx.gridSettingsRef.current,
        currentContour ? currentContour.nodes : undefined
      );
      penPos = snapRes.point;
      ctx.penSnapGuidesActiveRef.current = snapRes.activeGuides.length > 0;
      ctx.setActiveSnapGuides(snapRes.activeGuides);
    } else if (ctx.penSnapGuidesActiveRef.current) {
      ctx.penSnapGuidesActiveRef.current = false;
      ctx.setActiveSnapGuides([]);
    }

    handlePenToolPointerDown({
      currentContour,
      pos,
      penPos,
      clientX: e.clientX,
      clientY: e.clientY,
      pointerType: e.pointerType,
      shiftKey: e.shiftKey,
      zoom: ctx.zoomRef.current,
      penMode: ctx.penMode,
      spiroPointType: ctx.spiroPointType,
      showTouchLoupe: ctx.showTouchLoupe,
      activePenContourRef: ctx.activePenContourRef,
      penDragHandleSessionRef: ctx.penDragHandleSessionRef,
      hoverCanvasPosRef: ctx.hoverCanvasPosRef,
      pendingHoverPosRef: ctx.pendingHoverPosRef,
      setActivePenContour: ctx.setActivePenContour,
      setSelectedContourId: ctx.setSelectedContourId,
      setSelectedNodeId: ctx.setSelectedNodeId,
      setSelectedHandleType: ctx.setSelectedHandleType,
      setTouchLoupeState: ctx.setTouchLoupeState,
      showCanvasToast: ctx.showCanvasToast,
    });
    return;
  }

  if (ctx.isShapeTool) {
    ctx.handleShapePointerDown(pos, e);
    return;
  }

  if (toolMode === 'eraser') {
    ctx.handleEraserPointerDown(pos, e);
    return;
  }

  if (toolMode === 'fill') {
    ctx.handleFillPointerDown?.(pos, e);
    return;
  }

  if (toolMode === 'brush') {
    ctx.handleBrushPointerDown(e, pos);
    return;
  }

  if (toolMode === 'node' || toolMode === 'select') {
    if (ctx.nodeDragSessionRef.current) {
      return;
    }
    if (ctx.handleNodePointerDownOnCanvas(pos, e)) {
      return;
    }
    if (!e.shiftKey) {
      ctx.setSelectedContourIds([]);
      ctx.setSelectedContourId(null);
      ctx.setSelectedNodeId(null);
      ctx.setSelectedHandleType(null);
    }
    const nextMarquee = { start: pos, current: pos };
    ctx.marqueeSelectionRef.current = nextMarquee;
    ctx.setMarqueeSelection(nextMarquee);
  }
}

export { syncCanvasReticles };
