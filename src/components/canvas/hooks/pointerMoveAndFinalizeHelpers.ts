import type React from 'react';
import type {
  CustomGuideline,
  GridSettings,
  PathContour,
  Point,
  SnapGuideLine,
  SnapMetrics,
  ToolMode,
} from '../../../types';
import { setPenInteractionMeta } from '../penMouseStore';
import type { PenDragHandleSession } from './pointerPenDownAction';
import { finalizePenPointerUp } from './pointerPenUp';
import { resolveMarqueeCapture } from './pointerMarquee';
import { resolvePenAimPoint } from './pointerReticles';
import type { PendingPenHandleMove } from './usePointerPenHandleDrag';
import type { TouchLoupeState } from './useToolModeCleanup';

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
