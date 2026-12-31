import React from 'react';
import { PathContour, Point, StrokePoint, ToolMode } from '../../types';
import { BrushStrokeConfig } from '../../hooks/useBrushDrawing';
import { RADICAL_MAX_ZOOM, RADICAL_MIN_ZOOM } from './radicalCanvasHelpers';
import type { PenDragSession } from './radicalPenActions';

export interface ResetRadicalTransientStateParams {
  toolMode: ToolMode;
  partChanged: boolean;
  brushRafIdRef: React.MutableRefObject<number | null>;
  isDrawingStrokeRef: React.MutableRefObject<boolean>;
  isPenDrawingRef: React.MutableRefObject<boolean>;
  brushStrokePointsRef: React.MutableRefObject<StrokePoint[]>;
  brushFreehandPointsRef: React.MutableRefObject<StrokePoint[]>;
  wasBrushStraightModeRef: React.MutableRefObject<boolean>;
  brushStrokeConfigRef: React.MutableRefObject<BrushStrokeConfig | null>;
  brushStrokePointerIdRef: React.MutableRefObject<number | null>;
  brushTapContactSizeRef: React.MutableRefObject<number | undefined>;
  mouseSpeedAnchorRef: React.MutableRefObject<{ x: number; y: number; time: number } | null>;
  lastBrushPointRef: React.MutableRefObject<{ x: number; y: number; time: number } | null>;
  isErasingRef: React.MutableRefObject<boolean>;
  eraserStartPosRef: React.MutableRefObject<Point | null>;
  eraserStraightSessionRef: React.MutableRefObject<boolean>;
  eraserStrokePointsRef: React.MutableRefObject<Point[]>;
  eraserInitialContoursRef: React.MutableRefObject<PathContour[] | null>;
  eraserCurrentContoursRef: React.MutableRefObject<PathContour[] | null>;
  activeEraserSvgDRef: React.MutableRefObject<string>;
  activeBrushPathRef: React.RefObject<SVGPathElement | null>;
  activeEraserPathRef: React.RefObject<SVGPathElement | null>;
  activeEraserGuideRef: React.RefObject<SVGPathElement | null>;
  shapeStartPointRef: React.MutableRefObject<Point | null>;
  shapeCurrentPointRef: React.MutableRefObject<Point | null>;
  setShapeStartPoint: React.Dispatch<React.SetStateAction<Point | null>>;
  setShapeCurrentPoint: React.Dispatch<React.SetStateAction<Point | null>>;
  setShapeDragModifiers: React.Dispatch<React.SetStateAction<{ shiftKey: boolean; altKey: boolean }>>;
  isDraggingNodeRef: React.MutableRefObject<boolean>;
  isDraggingContourRef: React.MutableRefObject<boolean>;
  selectedHandleTypeRef: React.MutableRefObject<'node' | 'handleIn' | 'handleOut' | null>;
  dragStartContoursRef: React.MutableRefObject<PathContour[] | null>;
  dragCurrentContoursRef: React.MutableRefObject<PathContour[] | null>;
  isPanningRef: React.MutableRefObject<boolean>;
  setIsPanning: React.Dispatch<React.SetStateAction<boolean>>;
  activeTouchesRef: React.MutableRefObject<Map<number, { x: number; y: number }>>;
  touchPinchInitialDistRef: React.MutableRefObject<number | null>;
  isPenDraggingHandleRef: React.MutableRefObject<boolean>;
  setIsPenDraggingHandle: React.Dispatch<React.SetStateAction<boolean>>;
  penDragSessionRef: React.MutableRefObject<PenDragSession | null>;
  setPenMousePos: React.Dispatch<React.SetStateAction<Point | null>>;
  setIsPenNearFirstNode: React.Dispatch<React.SetStateAction<boolean>>;
  activePenContourRef: React.MutableRefObject<PathContour | null>;
  setActivePenContour: React.Dispatch<React.SetStateAction<PathContour | null>>;
  setEraserHoverPos: React.Dispatch<React.SetStateAction<Point | null>>;
  setActiveSnapLines: React.Dispatch<React.SetStateAction<{ x: number | null; y: number | null }>>;
}

export function resetRadicalCanvasTransientState(p: ResetRadicalTransientStateParams): void {
  if (p.brushRafIdRef.current !== null) {
    cancelAnimationFrame(p.brushRafIdRef.current);
    p.brushRafIdRef.current = null;
  }

  p.isDrawingStrokeRef.current = false;
  p.isPenDrawingRef.current = false;
  p.brushStrokePointsRef.current = [];
  p.brushFreehandPointsRef.current = [];
  p.wasBrushStraightModeRef.current = false;
  p.brushStrokeConfigRef.current = null;
  p.brushStrokePointerIdRef.current = null;
  p.brushTapContactSizeRef.current = undefined;
  p.mouseSpeedAnchorRef.current = null;
  if (p.partChanged) {
    p.lastBrushPointRef.current = null;
  }

  p.isErasingRef.current = false;
  p.eraserStartPosRef.current = null;
  p.eraserStraightSessionRef.current = false;
  p.eraserStrokePointsRef.current = [];
  p.eraserInitialContoursRef.current = null;
  p.eraserCurrentContoursRef.current = null;
  p.activeEraserSvgDRef.current = '';
  if (p.activeBrushPathRef.current) {
    p.activeBrushPathRef.current.setAttribute('d', '');
  }
  if (p.activeEraserPathRef.current) {
    p.activeEraserPathRef.current.setAttribute('d', '');
  }
  if (p.activeEraserGuideRef.current) {
    p.activeEraserGuideRef.current.setAttribute('d', '');
  }

  p.shapeStartPointRef.current = null;
  p.shapeCurrentPointRef.current = null;
  p.setShapeStartPoint((prev) => (prev === null ? prev : null));
  p.setShapeCurrentPoint((prev) => (prev === null ? prev : null));
  p.setShapeDragModifiers((prev) =>
    !prev.shiftKey && !prev.altKey ? prev : { shiftKey: false, altKey: false }
  );

  p.isDraggingNodeRef.current = false;
  p.isDraggingContourRef.current = false;

  p.selectedHandleTypeRef.current = null;

  p.dragStartContoursRef.current = null;
  p.dragCurrentContoursRef.current = null;

  p.isPanningRef.current = false;
  p.setIsPanning((prev) => (prev ? false : prev));
  p.activeTouchesRef.current.clear();
  p.touchPinchInitialDistRef.current = null;

  p.isPenDraggingHandleRef.current = false;
  p.setIsPenDraggingHandle((prev) => (prev ? false : prev));
  p.penDragSessionRef.current = null;
  p.setPenMousePos((prev) => (prev === null ? prev : null));
  p.setIsPenNearFirstNode((prev) => (prev ? false : prev));

  if (p.toolMode !== 'pen' || p.partChanged) {
    p.activePenContourRef.current = null;
    p.setActivePenContour((prev) => (prev === null ? prev : null));
  }

  p.setEraserHoverPos((prev) => (prev === null ? prev : null));
  p.setActiveSnapLines((prev) => (prev.x === null && prev.y === null ? prev : { x: null, y: null }));
}

export function stepRadicalCanvasZoom(params: {
  factor: number;
  zoomRef: React.MutableRefObject<number>;
  panRef: React.MutableRefObject<Point>;
  svgCanvasRef: React.RefObject<SVGSVGElement | null>;
  canvasContainerRef: React.RefObject<HTMLDivElement | null>;
  setPan: React.Dispatch<React.SetStateAction<Point>>;
  setZoom: React.Dispatch<React.SetStateAction<number>>;
}): void {
  const { factor, zoomRef, panRef, svgCanvasRef, canvasContainerRef, setPan, setZoom } = params;
  if (!Number.isFinite(factor) || factor <= 0) return;
  const prevZoom = Number.isFinite(zoomRef.current) && zoomRef.current > 0 ? zoomRef.current : 1;
  const nextZoom = Math.max(
    RADICAL_MIN_ZOOM,
    Math.min(RADICAL_MAX_ZOOM, Number((prevZoom * factor).toFixed(4)))
  );
  const targetEl = svgCanvasRef.current ?? canvasContainerRef.current;
  if (targetEl) {
    const rect = targetEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const centerX = rect.width / 2;
      const centerY = rect.height / 2;
      const scale = nextZoom / prevZoom;
      const prevPan = panRef.current;
      const nextPan = {
        x: centerX - (centerX - prevPan.x) * scale,
        y: centerY - (centerY - prevPan.y) * scale,
      };
      panRef.current = nextPan;
      setPan(nextPan);
    }
  }
  zoomRef.current = nextZoom;
  setZoom(nextZoom);
}
