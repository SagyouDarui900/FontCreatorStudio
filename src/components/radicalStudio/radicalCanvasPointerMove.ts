import type React from 'react';
import type {
  CustomPart,
  PathContour,
  Point,
  StrokePoint,
  ToolMode,
} from '../../types';
import type { BrushStrokeConfig } from '../../hooks/useBrushDrawing';
import {
  RADICAL_MIN_ZOOM,
  RADICAL_MAX_ZOOM,
} from './radicalCanvasHelpers';
import type { PenDragSession } from './radicalPenActions';
import {
  handleRadicalEraserMove,
  handleRadicalBrushMove,
} from './radicalPointerMoveBrushEraser';
import {
  handleRadicalPenHoverMove,
  handleRadicalPenHandleDragMove,
  handleRadicalNodeAndContourDragMove,
} from './radicalPointerMovePenNode';

export interface RadicalPointerMoveContext {
  activePart: CustomPart | null;
  toolMode: ToolMode;
  eraserMode: 'stroke' | 'cut' | 'node';
  eraserRadius: number;
  isEraserStraightMode: boolean;
  zoom: number;
  isStraightMode: boolean;
  isMoveAllPart: boolean;
  isSnapEnabled: boolean;
  showGrid: boolean;
  gridSize?: number;
  activeSnapLines: { x: number | null; y: number | null };
  setActiveSnapLines: React.Dispatch<React.SetStateAction<{ x: number | null; y: number | null }>>;
  penMousePos: Point | null;
  setPenMousePos: React.Dispatch<React.SetStateAction<Point | null>>;
  setIsPenNearFirstNode: React.Dispatch<React.SetStateAction<boolean>>;
  setIsPenDraggingHandle: React.Dispatch<React.SetStateAction<boolean>>;
  setActivePenContour: React.Dispatch<React.SetStateAction<PathContour | null>>;
  setEraserHoverPos: React.Dispatch<React.SetStateAction<Point | null>>;
  setShapeDragModifiers: React.Dispatch<React.SetStateAction<{ shiftKey: boolean; altKey: boolean }>>;
  setShapeCurrentPoint: React.Dispatch<React.SetStateAction<Point | null>>;
  setPan: React.Dispatch<React.SetStateAction<Point>>;
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  setParts: React.Dispatch<React.SetStateAction<CustomPart[]>>;
  svgCanvasRef: React.RefObject<SVGSVGElement | null>;
  zoomRef: React.MutableRefObject<number>;
  panRef: React.MutableRefObject<Point>;
  panStartRef: React.MutableRefObject<Point>;
  isPanningRef: React.MutableRefObject<boolean>;
  isPenDrawingRef: React.MutableRefObject<boolean>;
  isDrawingStrokeRef: React.MutableRefObject<boolean>;
  activeTouchesRef: React.MutableRefObject<Map<number, { x: number; y: number }>>;
  touchPinchInitialDistRef: React.MutableRefObject<number | null>;
  touchPinchInitialZoomRef: React.MutableRefObject<number>;
  touchPinchInitialPanRef: React.MutableRefObject<Point>;
  touchPinchInitialMidpointRef: React.MutableRefObject<Point>;
  isDraggingNodeRef: React.MutableRefObject<boolean>;
  isDraggingContourRef: React.MutableRefObject<boolean>;
  selectedHandleTypeRef: React.MutableRefObject<'node' | 'handleIn' | 'handleOut' | null>;
  selectedNodeIdRef: React.MutableRefObject<string | null>;
  selectedContourIdRef: React.MutableRefObject<string | null>;
  dragStartPointRef: React.MutableRefObject<Point>;
  dragStartContoursRef: React.MutableRefObject<PathContour[] | null>;
  dragCurrentContoursRef: React.MutableRefObject<PathContour[] | null>;
  eraserHoverPosRef: React.MutableRefObject<Point | null>;
  eraserStartPosRef: React.MutableRefObject<Point | null>;
  eraserStraightSessionRef: React.MutableRefObject<boolean>;
  eraserStrokePointsRef: React.MutableRefObject<Point[]>;
  eraserCurrentContoursRef: React.MutableRefObject<PathContour[] | null>;
  isErasingRef: React.MutableRefObject<boolean>;
  activeEraserSvgDRef: React.MutableRefObject<string>;
  activeEraserPathRef: React.RefObject<SVGPathElement | null>;
  activeEraserGuideRef: React.RefObject<SVGPathElement | null>;
  brushStrokePointerIdRef: React.MutableRefObject<number | null>;
  brushStrokePointsRef: React.MutableRefObject<StrokePoint[]>;
  brushFreehandPointsRef: React.MutableRefObject<StrokePoint[]>;
  wasBrushStraightModeRef: React.MutableRefObject<boolean>;
  mouseSmoothSpeedRef: React.MutableRefObject<number>;
  mouseSpeedAnchorRef: React.MutableRefObject<{ x: number; y: number; time: number } | null>;
  brushRafIdRef: React.MutableRefObject<number | null>;
  activeBrushPathRef: React.RefObject<SVGPathElement | null>;
  activePenContourRef: React.MutableRefObject<PathContour | null>;
  penDragSessionRef: React.MutableRefObject<PenDragSession | null>;
  isPenDraggingHandleRef: React.MutableRefObject<boolean>;
  shapeStartPointRef: React.MutableRefObject<Point | null>;
  shapeCurrentPointRef: React.MutableRefObject<Point | null>;
  schedulePanZoomCommit: (nextPan: Point | null, nextZoom: number | null) => void;
  getCanvasCoords: (e: React.PointerEvent<SVGSVGElement>) => Point;
  getCanvasCoordsFromClient: (clientX: number, clientY: number) => Point;
  snapToGuides: (pos: Point, snapDist?: number) => { point: Point; snapX: number | null; snapY: number | null };
  noteBrushTapContactSize: (width?: number, height?: number) => void;
  getActiveBrushConfig: () => BrushStrokeConfig;
  getBrushPreviewPoints: (points: StrokePoint[], maxPoints?: number) => StrokePoint[];
}

/**
 * Handles pointer move dispatch on the Radical Studio canvas across pinch gestures,
 * panning, snapping, eraser sweeps, live brush strokes, pen handle dragging,
 * shape resizing, and node/contour drags.
 */
export function runRadicalPointerMove(
  ctx: RadicalPointerMoveContext,
  e: React.PointerEvent<SVGSVGElement>
): void {
  const {
    toolMode,
    zoom,
    activeSnapLines,
    setActiveSnapLines,
    setEraserHoverPos,
    setShapeDragModifiers,
    setShapeCurrentPoint,
    setPan,
    setZoom,
    svgCanvasRef,
    zoomRef,
    panRef,
    panStartRef,
    isPanningRef,
    isPenDrawingRef,
    activeTouchesRef,
    touchPinchInitialDistRef,
    touchPinchInitialZoomRef,
    touchPinchInitialPanRef,
    touchPinchInitialMidpointRef,
    isDraggingNodeRef,
    isDraggingContourRef,
    selectedHandleTypeRef,
    eraserHoverPosRef,
    shapeStartPointRef,
    shapeCurrentPointRef,
    schedulePanZoomCommit,
    getCanvasCoords,
    snapToGuides,
  } = ctx;

  // Palm rejection: ignore stray finger moves while stylus is drawing
  if (e.pointerType === 'touch' && isPenDrawingRef.current) {
    return;
  }
  // Multi-touch gestures (pinch-zoom and pan)
  if (e.pointerType === 'touch') {
    activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activeTouchesRef.current.size >= 2 && touchPinchInitialDistRef.current) {
      const pts = Array.from(activeTouchesRef.current.values()) as { x: number; y: number }[];
      const newDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const scale = newDist / touchPinchInitialDistRef.current;
      const safeInitialZoom =
        Number.isFinite(touchPinchInitialZoomRef.current) && touchPinchInitialZoomRef.current > 0
          ? touchPinchInitialZoomRef.current
          : 1;
      const newZoom = Math.max(RADICAL_MIN_ZOOM, Math.min(RADICAL_MAX_ZOOM, safeInitialZoom * scale));

      const currMid = {
        x: (pts[0].x + pts[1].x) / 2,
        y: (pts[0].y + pts[1].y) / 2,
      };
      const dMidX = currMid.x - touchPinchInitialMidpointRef.current.x;
      const dMidY = currMid.y - touchPinchInitialMidpointRef.current.y;

      if (svgCanvasRef.current) {
        const rect = svgCanvasRef.current.getBoundingClientRect();
        const midX = touchPinchInitialMidpointRef.current.x - rect.left;
        const midY = touchPinchInitialMidpointRef.current.y - rect.top;
        const nextPan = {
          x: midX - (midX - touchPinchInitialPanRef.current.x) * (newZoom / safeInitialZoom) + dMidX,
          y: midY - (midY - touchPinchInitialPanRef.current.y) * (newZoom / safeInitialZoom) + dMidY,
        };
        panRef.current = nextPan;
        setPan(nextPan);
      }
      zoomRef.current = newZoom;
      setZoom(newZoom);
      return;
    }
  }

  if (isPanningRef.current) {
    schedulePanZoomCommit(
      {
        x: e.clientX - panStartRef.current.x,
        y: e.clientY - panStartRef.current.y,
      },
      null
    );
    return;
  }

  const rawPos = getCanvasCoords(e);
  const snapped = snapToGuides(rawPos, Math.max(7, Math.round(12 / Math.max(0.1, zoom))));

  const isNodeSnapSuppressed =
    isDraggingNodeRef.current &&
    (Boolean(e.altKey) ||
      selectedHandleTypeRef.current === 'handleIn' ||
      selectedHandleTypeRef.current === 'handleOut');
  if (
    !isNodeSnapSuppressed &&
    (isDraggingNodeRef.current || isDraggingContourRef.current || toolMode === 'pen' || shapeStartPointRef.current)
  ) {
    if (activeSnapLines.x !== snapped.snapX || activeSnapLines.y !== snapped.snapY) {
      setActiveSnapLines({ x: snapped.snapX, y: snapped.snapY });
    }
  } else if (activeSnapLines.x !== null || activeSnapLines.y !== null) {
    setActiveSnapLines({ x: null, y: null });
  }

  // Freehand input must follow the pointer exactly. Snapping is reserved for
  // discrete geometry and editing operations, otherwise a brush stroke can
  // visibly jump toward guides.
  const pos = toolMode === 'brush' || toolMode === 'eraser' ? rawPos : snapped.point;

  // Track eraser hover position for the high-visibility circular reticle
  if (toolMode === 'eraser') {
    const prevHover = eraserHoverPosRef.current;
    if (!prevHover || Math.hypot(prevHover.x - pos.x, prevHover.y - pos.y) > 0.5) {
      eraserHoverPosRef.current = pos;
      setEraserHoverPos(pos);
    }
  }

  handleRadicalPenHoverMove(ctx, e, rawPos, pos);

  if (handleRadicalEraserMove(ctx, e, pos)) {
    return;
  }

  if (handleRadicalBrushMove(ctx, e)) {
    return;
  }

  if (handleRadicalPenHandleDragMove(ctx, e, rawPos)) {
    return;
  }

  if (shapeStartPointRef.current) {
    const nextShift = Boolean(e.shiftKey);
    const nextAlt = Boolean(e.altKey);
    setShapeDragModifiers((prev) =>
      prev.shiftKey === nextShift && prev.altKey === nextAlt
        ? prev
        : { shiftKey: nextShift, altKey: nextAlt }
    );
    shapeCurrentPointRef.current = pos;
    setShapeCurrentPoint(pos);
    return;
  }

  handleRadicalNodeAndContourDragMove(ctx, e, rawPos, pos);
}
