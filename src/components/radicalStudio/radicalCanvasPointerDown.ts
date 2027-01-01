import type React from 'react';
import type {
  BrushStyle,
  CustomPart,
  PathContour,
  PenPresetInfo,
  Point,
  PressureCurveConfig,
  StrokePoint,
  ToolMode,
  UserPenPreset,
} from '../../types';
import type { BrushStrokeConfig } from '../../hooks/useBrushDrawing';
import { isShapeToolMode } from '../../utils/path';
import type { PenDragSession } from './radicalPenActions';
import {
  handleRadicalBrushPointerDown,
  handleRadicalEraserPointerDown,
  handleRadicalShapePointerDown,
} from './radicalPointerDownTools';
import {
  handleRadicalPenPointerDown,
  handleRadicalSelectPointerDown,
} from './radicalPointerDownPenSelect';

export interface RadicalPointerDownContext {
  activePart: CustomPart | null;
  toolMode: ToolMode;
  brushWidth: number;
  brushStyle: BrushStyle;
  pressureSensitivity: 'high' | 'normal' | 'low' | 'off';
  pressureCurve?: PressureCurveConfig | null;
  smoothingIntensity: number;
  autoSmoothBrush?: boolean;
  smoothStrength?: 'light' | 'standard' | 'strong' | 'mild';
  isAutoUnionMode: boolean;
  activePenPreset?: PenPresetInfo | UserPenPreset | null;
  eraserMode: 'stroke' | 'cut' | 'node';
  eraserRadius: number;
  isEraserStraightMode: boolean;
  zoom: number;
  isSpacePressed: boolean;
  isMoveAllPart: boolean;
  activeTouchesRef: React.MutableRefObject<Map<number, { x: number; y: number }>>;
  touchPinchInitialDistRef: React.MutableRefObject<number | null>;
  touchPinchInitialZoomRef: React.MutableRefObject<number>;
  touchPinchInitialPanRef: React.MutableRefObject<Point>;
  touchPinchInitialMidpointRef: React.MutableRefObject<Point>;
  zoomRef: React.MutableRefObject<number>;
  panRef: React.MutableRefObject<Point>;
  panStartRef: React.MutableRefObject<Point>;
  isPanningRef: React.MutableRefObject<boolean>;
  setIsPanning: React.Dispatch<React.SetStateAction<boolean>>;
  isDrawingStrokeRef: React.MutableRefObject<boolean>;
  isPenDrawingRef: React.MutableRefObject<boolean>;
  brushStrokeConfigRef: React.MutableRefObject<BrushStrokeConfig | null>;
  brushStrokePointerIdRef: React.MutableRefObject<number | null>;
  brushStrokeStartTimeRef: React.MutableRefObject<number>;
  brushStrokeStartPosRef: React.MutableRefObject<Point>;
  brushTapContactSizeRef: React.MutableRefObject<number | undefined>;
  mouseSmoothSpeedRef: React.MutableRefObject<number>;
  mouseSpeedAnchorRef: React.MutableRefObject<{ x: number; y: number; time: number } | null>;
  lastBrushPointRef: React.MutableRefObject<{ x: number; y: number; time: number } | null>;
  wasBrushStraightModeRef: React.MutableRefObject<boolean>;
  brushStrokePointsRef: React.MutableRefObject<StrokePoint[]>;
  brushFreehandPointsRef: React.MutableRefObject<StrokePoint[]>;
  activeBrushPathRef: React.RefObject<SVGPathElement | null>;
  selectedContourIdRef: React.MutableRefObject<string | null>;
  setSelectedContourId: (id: string | null) => void;
  selectedNodeIdRef: React.MutableRefObject<string | null>;
  setSelectedNodeId: (id: string | null) => void;
  selectedHandleTypeRef: React.MutableRefObject<'node' | 'handleIn' | 'handleOut' | null>;
  shapeStartPointRef: React.MutableRefObject<Point | null>;
  shapeCurrentPointRef: React.MutableRefObject<Point | null>;
  setShapeStartPoint: React.Dispatch<React.SetStateAction<Point | null>>;
  setShapeCurrentPoint: React.Dispatch<React.SetStateAction<Point | null>>;
  setShapeDragModifiers: React.Dispatch<React.SetStateAction<{ shiftKey: boolean; altKey: boolean }>>;
  isErasingRef: React.MutableRefObject<boolean>;
  eraserStartPosRef: React.MutableRefObject<Point | null>;
  eraserStraightSessionRef: React.MutableRefObject<boolean>;
  eraserStrokePointsRef: React.MutableRefObject<Point[]>;
  eraserInitialContoursRef: React.MutableRefObject<PathContour[] | null>;
  eraserCurrentContoursRef: React.MutableRefObject<PathContour[] | null>;
  eraserHoverPosRef: React.MutableRefObject<Point | null>;
  setEraserHoverPos: React.Dispatch<React.SetStateAction<Point | null>>;
  activeEraserSvgDRef: React.MutableRefObject<string>;
  activeEraserPathRef: React.RefObject<SVGPathElement | null>;
  activeEraserGuideRef: React.RefObject<SVGPathElement | null>;
  activePenContourRef: React.MutableRefObject<PathContour | null>;
  setActivePenContour: React.Dispatch<React.SetStateAction<PathContour | null>>;
  isPenDraggingHandleRef: React.MutableRefObject<boolean>;
  setIsPenDraggingHandle: React.Dispatch<React.SetStateAction<boolean>>;
  penDragSessionRef: React.MutableRefObject<PenDragSession | null>;
  dragStartPointRef: React.MutableRefObject<Point>;
  setPenMousePos: React.Dispatch<React.SetStateAction<Point | null>>;
  setIsPenNearFirstNode: React.Dispatch<React.SetStateAction<boolean>>;
  dragStartContoursRef: React.MutableRefObject<PathContour[] | null>;
  dragCurrentContoursRef: React.MutableRefObject<PathContour[] | null>;
  isDraggingNodeRef: React.MutableRefObject<boolean>;
  isDraggingContourRef: React.MutableRefObject<boolean>;
  setParts: React.Dispatch<React.SetStateAction<CustomPart[]>>;
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  finalizeRadicalBrushStroke: (allowTapDot: boolean) => void;
  noteBrushTapContactSize: (width?: number, height?: number) => void;
  getBrushPreviewPoints: (points: StrokePoint[], maxPoints?: number) => StrokePoint[];
  getCanvasCoords: (e: React.PointerEvent<SVGSVGElement>) => Point;
  snapToGuides: (pos: Point, snapDist?: number) => { point: Point; snapX: number | null; snapY: number | null };
}

/**
 * Handles pointer down dispatch on the Radical Studio canvas across pinch gestures,
 * hand panning, brush/shape/eraser/pen tools, and select mode hit-testing.
 */
export function runRadicalPointerDown(
  ctx: RadicalPointerDownContext,
  e: React.PointerEvent<SVGSVGElement>
): void {
  const {
    activePart,
    toolMode,
    isSpacePressed,
    activeTouchesRef,
    touchPinchInitialDistRef,
    touchPinchInitialZoomRef,
    touchPinchInitialPanRef,
    touchPinchInitialMidpointRef,
    zoomRef,
    panRef,
    panStartRef,
    isPanningRef,
    setIsPanning,
    isDrawingStrokeRef,
    isPenDrawingRef,
    selectedNodeIdRef,
    setSelectedNodeId,
    selectedHandleTypeRef,
    shapeStartPointRef,
    shapeCurrentPointRef,
    setShapeStartPoint,
    setShapeCurrentPoint,
    setShapeDragModifiers,
    isErasingRef,
    eraserStartPosRef,
    eraserStraightSessionRef,
    eraserStrokePointsRef,
    eraserInitialContoursRef,
    eraserCurrentContoursRef,
    eraserHoverPosRef,
    setEraserHoverPos,
    activeEraserSvgDRef,
    activeEraserPathRef,
    activeEraserGuideRef,
    activePenContourRef,
    setActivePenContour,
    isPenDraggingHandleRef,
    setIsPenDraggingHandle,
    penDragSessionRef,
    setPenMousePos,
    setIsPenNearFirstNode,
    dragStartContoursRef,
    dragCurrentContoursRef,
    isDraggingNodeRef,
    isDraggingContourRef,
    setParts,
    finalizeRadicalBrushStroke,
    getCanvasCoords,
  } = ctx;

  if (!activePart) return;
  if (typeof e.button === 'number' && e.button !== 0 && e.button !== 1) return;

  // Palm rejection: ignore stray finger touches while a stylus stroke is active
  if (e.pointerType === 'touch' && isPenDrawingRef.current) {
    return;
  }
  if (e.pointerType === 'pen') {
    isPenDrawingRef.current = true;
  }

  // Multi-touch tracking for pinch-to-zoom and two-finger pan
  if (e.pointerType === 'touch') {
    activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activeTouchesRef.current.size >= 2) {
      if (isDrawingStrokeRef.current && toolMode === 'brush') {
        finalizeRadicalBrushStroke(false);
      }
      if (isErasingRef.current) {
        if (eraserInitialContoursRef.current) {
          const initialContours = eraserInitialContoursRef.current;
          setParts((prevParts) =>
            prevParts.map((p) =>
              p.id === activePart.id
                ? { ...p, contours: initialContours, updatedAt: Date.now() }
                : p
            )
          );
        }
        isErasingRef.current = false;
        eraserStartPosRef.current = null;
        eraserStraightSessionRef.current = false;
        eraserStrokePointsRef.current = [];
        eraserInitialContoursRef.current = null;
        eraserCurrentContoursRef.current = null;
        activeEraserSvgDRef.current = '';
        if (activeEraserPathRef.current) activeEraserPathRef.current.setAttribute('d', '');
        if (activeEraserGuideRef.current) activeEraserGuideRef.current.setAttribute('d', '');
      }
      eraserHoverPosRef.current = null;
      setEraserHoverPos(null);
      if (shapeStartPointRef.current || shapeCurrentPointRef.current) {
        shapeStartPointRef.current = null;
        shapeCurrentPointRef.current = null;
        setShapeStartPoint(null);
        setShapeCurrentPoint(null);
        setShapeDragModifiers({ shiftKey: false, altKey: false });
      }
      if (isDraggingNodeRef.current || isDraggingContourRef.current) {
        if (dragStartContoursRef.current) {
          const initialContours = dragStartContoursRef.current;
          setParts((prevParts) =>
            prevParts.map((p) =>
              p.id === activePart.id
                ? { ...p, contours: initialContours, updatedAt: Date.now() }
                : p
            )
          );
        }
        isDraggingNodeRef.current = false;
        isDraggingContourRef.current = false;
        selectedHandleTypeRef.current = null;
        dragStartContoursRef.current = null;
        dragCurrentContoursRef.current = null;
      }
      const pendingPenSession = penDragSessionRef.current;
      if (toolMode === 'pen' && pendingPenSession) {
        const restoredPen = pendingPenSession.preContourSnapshot ?? null;
        activePenContourRef.current = restoredPen;
        setActivePenContour(restoredPen);
        const restoredLastId = restoredPen?.nodes[restoredPen.nodes.length - 1]?.id ?? null;
        selectedNodeIdRef.current = restoredLastId;
        setSelectedNodeId(restoredLastId);
        setPenMousePos(null);
        setIsPenNearFirstNode(false);
      }
      isPenDraggingHandleRef.current = false;
      setIsPenDraggingHandle(false);
      penDragSessionRef.current = null;
      const pts = Array.from(activeTouchesRef.current.values());
      touchPinchInitialDistRef.current = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      touchPinchInitialZoomRef.current = Number.isFinite(zoomRef.current) && zoomRef.current > 0 ? zoomRef.current : 1;
      touchPinchInitialPanRef.current = { ...panRef.current };
      touchPinchInitialMidpointRef.current = {
        x: (pts[0].x + pts[1].x) / 2,
        y: (pts[0].y + pts[1].y) / 2,
      };
      isPanningRef.current = false;
      setIsPanning(false);
      return;
    }
  }

  try {
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  } catch {
    // Ignore pointer capture rejection
  }

  const pos = getCanvasCoords(e);

  // Hand tool / Middle click pan / Space key pan
  if (toolMode === 'hand' || e.button === 1 || isSpacePressed) {
    isPanningRef.current = true;
    setIsPanning(true);
    panStartRef.current = { x: e.clientX - panRef.current.x, y: e.clientY - panRef.current.y };
    return;
  }

  if (typeof e.button === 'number' && e.button !== 0) {
    return;
  }

  if (toolMode === 'brush') {
    handleRadicalBrushPointerDown(ctx, e, pos);
    return;
  }

  if (isShapeToolMode(toolMode)) {
    handleRadicalShapePointerDown(ctx, e, pos);
    return;
  }

  if (toolMode === 'eraser') {
    handleRadicalEraserPointerDown(ctx, e, pos, activePart);
    return;
  }

  if (toolMode === 'pen') {
    handleRadicalPenPointerDown(ctx, e, pos);
    return;
  }

  if (toolMode === 'select') {
    handleRadicalSelectPointerDown(ctx, e, pos, activePart);
  }
}
