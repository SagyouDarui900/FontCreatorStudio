import type React from 'react';
import type {
  CustomPart,
  PathContour,
  Point,
  StrokePoint,
  ToolMode,
} from '../../types';
import type { BrushStrokeConfig } from '../../hooks/useBrushDrawing';
import type { ShapeDragBuildOptions } from '../../utils/path';
import type { PenDragSession } from './radicalPenActions';

export interface RadicalPointerUpCancelContext {
  activePart: CustomPart | null;
  toolMode: ToolMode;
  eraserMode: 'stroke' | 'cut' | 'node';
  eraserRadius: number;
  isEraserStraightMode: boolean;
  isAutoUnionMode: boolean;
  zoom: number;
  activeTouchesRef: React.MutableRefObject<Map<number, { x: number; y: number }>>;
  touchPinchInitialDistRef: React.MutableRefObject<number | null>;
  isPanningRef: React.MutableRefObject<boolean>;
  setIsPanning: React.Dispatch<React.SetStateAction<boolean>>;
  isDraggingNodeRef: React.MutableRefObject<boolean>;
  isDraggingContourRef: React.MutableRefObject<boolean>;
  selectedHandleTypeRef: React.MutableRefObject<'node' | 'handleIn' | 'handleOut' | null>;
  setActiveSnapLines: React.Dispatch<React.SetStateAction<{ x: number | null; y: number | null }>>;
  isErasingRef: React.MutableRefObject<boolean>;
  eraserStartPosRef: React.MutableRefObject<Point | null>;
  eraserStraightSessionRef: React.MutableRefObject<boolean>;
  eraserStrokePointsRef: React.MutableRefObject<Point[]>;
  eraserInitialContoursRef: React.MutableRefObject<PathContour[] | null>;
  eraserCurrentContoursRef: React.MutableRefObject<PathContour[] | null>;
  activeEraserSvgDRef: React.MutableRefObject<string>;
  activeEraserPathRef: React.RefObject<SVGPathElement | null>;
  activeEraserGuideRef: React.RefObject<SVGPathElement | null>;
  dragStartContoursRef: React.MutableRefObject<PathContour[] | null>;
  dragCurrentContoursRef: React.MutableRefObject<PathContour[] | null>;
  activePenContourRef: React.MutableRefObject<PathContour | null>;
  setActivePenContour: React.Dispatch<React.SetStateAction<PathContour | null>>;
  isPenDraggingHandleRef: React.MutableRefObject<boolean>;
  setIsPenDraggingHandle: React.Dispatch<React.SetStateAction<boolean>>;
  penDragSessionRef: React.MutableRefObject<PenDragSession | null>;
  selectedNodeIdRef?: React.MutableRefObject<string | null>;
  setSelectedNodeId?: (id: string | null) => void;
  setPenMousePos?: React.Dispatch<React.SetStateAction<Point | null>>;
  setIsPenNearFirstNode?: React.Dispatch<React.SetStateAction<boolean>>;
  isDrawingStrokeRef: React.MutableRefObject<boolean>;
  isPenDrawingRef: React.MutableRefObject<boolean>;
  brushRafIdRef: React.MutableRefObject<number | null>;
  brushStrokePointsRef: React.MutableRefObject<StrokePoint[]>;
  brushFreehandPointsRef: React.MutableRefObject<StrokePoint[]>;
  wasBrushStraightModeRef: React.MutableRefObject<boolean>;
  brushStrokeConfigRef: React.MutableRefObject<BrushStrokeConfig | null>;
  brushStrokePointerIdRef: React.MutableRefObject<number | null>;
  brushTapContactSizeRef: React.MutableRefObject<number | undefined>;
  mouseSpeedAnchorRef: React.MutableRefObject<{ x: number; y: number; time: number } | null>;
  activeBrushPathRef: React.RefObject<SVGPathElement | null>;
  shapeStartPointRef: React.MutableRefObject<Point | null>;
  shapeCurrentPointRef: React.MutableRefObject<Point | null>;
  setShapeStartPoint: React.Dispatch<React.SetStateAction<Point | null>>;
  setShapeCurrentPoint: React.Dispatch<React.SetStateAction<Point | null>>;
  setShapeDragModifiers: React.Dispatch<React.SetStateAction<{ shiftKey: boolean; altKey: boolean }>>;
  selectedContourIdRef: React.MutableRefObject<string | null>;
  setSelectedContourId: (id: string | null) => void;
  setParts: React.Dispatch<React.SetStateAction<CustomPart[]>>;
  setUndoStack: React.Dispatch<React.SetStateAction<PathContour[][]>>;
  setRedoStack: React.Dispatch<React.SetStateAction<PathContour[][]>>;
  commitPartChange: (contours: PathContour[]) => void;
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  flushPanZoomCommit: () => void;
  finalizeClosedPartPenContour: (contour: PathContour, skipStartMirror: boolean, successMsg: string) => void;
  noteBrushTapContactSize: (width?: number, height?: number) => void;
  getActiveBrushConfig: () => BrushStrokeConfig;
  getCanvasCoordsFromClient: (clientX: number, clientY: number) => Point;
  finalizeRadicalBrushStroke: (allowTapDot: boolean) => void;
  getShapeContours: (mode: ToolMode, p1: Point, p2: Point, options?: ShapeDragBuildOptions) => PathContour[];
  onPointerCancel: (e: React.PointerEvent<SVGSVGElement>) => void;
}

/**
 * Handles pointercancel on the Radical Studio canvas, restoring any mid-drag
 * contours and resetting transient stroke/shape/pen/pan states.
 */
export function runRadicalPointerCancel(
  ctx: RadicalPointerUpCancelContext,
  e: React.PointerEvent<SVGSVGElement>
): void {
  const {
    activePart,
    toolMode,
    activeTouchesRef,
    touchPinchInitialDistRef,
    eraserInitialContoursRef,
    dragStartContoursRef,
    setParts,
    brushRafIdRef,
    flushPanZoomCommit,
    isPanningRef,
    setIsPanning,
    activePenContourRef,
    setActivePenContour,
    isPenDraggingHandleRef,
    setIsPenDraggingHandle,
    penDragSessionRef,
    selectedNodeIdRef,
    setSelectedNodeId,
    setPenMousePos,
    setIsPenNearFirstNode,
    isDrawingStrokeRef,
    brushStrokePointsRef,
    brushFreehandPointsRef,
    wasBrushStraightModeRef,
    brushStrokeConfigRef,
    brushStrokePointerIdRef,
    brushTapContactSizeRef,
    mouseSpeedAnchorRef,
    eraserStrokePointsRef,
    eraserStartPosRef,
    eraserStraightSessionRef,
    eraserCurrentContoursRef,
    isErasingRef,
    dragCurrentContoursRef,
    shapeStartPointRef,
    shapeCurrentPointRef,
    setShapeStartPoint,
    setShapeCurrentPoint,
    setShapeDragModifiers,
    isDraggingNodeRef,
    isDraggingContourRef,
    selectedHandleTypeRef,
    setActiveSnapLines,
    activeEraserSvgDRef,
    activeBrushPathRef,
    activeEraserPathRef,
    activeEraserGuideRef,
  } = ctx;

  if (e.pointerType === 'pen') {
    ctx.isPenDrawingRef.current = false;
  }
  if (e.pointerType === 'touch') {
    activeTouchesRef.current.delete(e.pointerId);
    if (activeTouchesRef.current.size < 2) {
      touchPinchInitialDistRef.current = null;
    }
  }
  try {
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    }
  } catch {
    // The browser may have released the pointer already.
  }

  if (activePart && eraserInitialContoursRef.current) {
    const initialContours = eraserInitialContoursRef.current;
    setParts((prevParts) =>
      prevParts.map((p) =>
        p.id === activePart.id
          ? { ...p, contours: initialContours, updatedAt: Date.now() }
          : p
      )
    );
  } else if (activePart && dragStartContoursRef.current) {
    const initialContours = dragStartContoursRef.current;
    setParts((prevParts) =>
      prevParts.map((p) =>
        p.id === activePart.id
          ? { ...p, contours: initialContours, updatedAt: Date.now() }
          : p
      )
    );
  }

  if (brushRafIdRef.current !== null) {
    cancelAnimationFrame(brushRafIdRef.current);
    brushRafIdRef.current = null;
  }
  flushPanZoomCommit();
  isPanningRef.current = false;
  setIsPanning(false);
  const cancelledPenSession = penDragSessionRef.current;
  if (toolMode === 'pen' && cancelledPenSession) {
    const restoredPen = cancelledPenSession.preContourSnapshot ?? null;
    activePenContourRef.current = restoredPen;
    setActivePenContour(restoredPen);
    const restoredLastId = restoredPen?.nodes[restoredPen.nodes.length - 1]?.id ?? null;
    if (selectedNodeIdRef) {
      selectedNodeIdRef.current = restoredLastId;
    }
    setSelectedNodeId?.(restoredLastId);
    setPenMousePos?.(null);
    setIsPenNearFirstNode?.(false);
  }
  isPenDraggingHandleRef.current = false;
  setIsPenDraggingHandle(false);
  penDragSessionRef.current = null;
  isDrawingStrokeRef.current = false;
  brushStrokePointsRef.current = [];
  brushFreehandPointsRef.current = [];
  wasBrushStraightModeRef.current = false;
  brushStrokeConfigRef.current = null;
  brushStrokePointerIdRef.current = null;
  brushTapContactSizeRef.current = undefined;
  mouseSpeedAnchorRef.current = null;
  eraserStrokePointsRef.current = [];
  eraserStartPosRef.current = null;
  eraserStraightSessionRef.current = false;
  eraserInitialContoursRef.current = null;
  eraserCurrentContoursRef.current = null;
  isErasingRef.current = false;
  dragStartContoursRef.current = null;
  dragCurrentContoursRef.current = null;
  shapeStartPointRef.current = null;
  shapeCurrentPointRef.current = null;
  setShapeStartPoint(null);
  setShapeCurrentPoint(null);
  setShapeDragModifiers({ shiftKey: false, altKey: false });
  isDraggingNodeRef.current = false;
  isDraggingContourRef.current = false;
  selectedHandleTypeRef.current = null;
  setActiveSnapLines({ x: null, y: null });
  activeEraserSvgDRef.current = '';
  if (activeBrushPathRef.current) {
    activeBrushPathRef.current.setAttribute('d', '');
  }
  if (activeEraserPathRef.current) {
    activeEraserPathRef.current.setAttribute('d', '');
  }
  if (activeEraserGuideRef.current) {
    activeEraserGuideRef.current.setAttribute('d', '');
  }
}
