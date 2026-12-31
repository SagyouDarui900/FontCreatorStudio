import React from 'react';
import type {
  CustomPart,
  PathContour,
  Point,
  StrokePoint,
  ToolMode,
} from '../../types';
import { ShapeDragBuildOptions } from '../../utils/path';
import { BrushStrokeConfig } from '../../hooks/useBrushDrawing';
import type { PenDragSession } from './radicalPenActions';
import type { runRadicalPointerDown } from './radicalCanvasPointerDown';
import type { runRadicalPointerMove } from './radicalCanvasPointerMove';
import type { runRadicalPointerUp } from './radicalCanvasUpCancel';

export interface RadicalCanvasPointerContextSource {
  activePart: CustomPart | null;
  toolMode: ToolMode;
  brushWidth: number;
  brushStyle: Parameters<typeof runRadicalPointerDown>[0]['brushStyle'];
  pressureSensitivity: Parameters<typeof runRadicalPointerDown>[0]['pressureSensitivity'];
  pressureCurve: Parameters<typeof runRadicalPointerDown>[0]['pressureCurve'];
  smoothingIntensity: number;
  autoSmoothBrush: Parameters<typeof runRadicalPointerDown>[0]['autoSmoothBrush'];
  smoothStrength: Parameters<typeof runRadicalPointerDown>[0]['smoothStrength'];
  isAutoUnionMode: boolean;
  activePenPreset: Parameters<typeof runRadicalPointerDown>[0]['activePenPreset'];
  eraserMode: 'stroke' | 'cut' | 'node';
  eraserRadius: number;
  isEraserStraightMode: boolean;
  zoom: number;
  isStraightMode: boolean;
  isSpacePressed: boolean;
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
  setShapeStartPoint: React.Dispatch<React.SetStateAction<Point | null>>;
  setShapeCurrentPoint: React.Dispatch<React.SetStateAction<Point | null>>;
  setPan: React.Dispatch<React.SetStateAction<Point>>;
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  setParts: React.Dispatch<React.SetStateAction<CustomPart[]>>;
  setUndoStack: React.Dispatch<React.SetStateAction<PathContour[][]>>;
  setRedoStack: React.Dispatch<React.SetStateAction<PathContour[][]>>;
  setIsPanning: React.Dispatch<React.SetStateAction<boolean>>;
  setSelectedContourId: (id: string | null) => void;
  setSelectedNodeId: (id: string | null) => void;
  svgCanvasRef: React.RefObject<SVGSVGElement | null>;
  zoomRef: React.MutableRefObject<number>;
  panRef: React.MutableRefObject<Point>;
  panStartRef: React.MutableRefObject<Point>;
  isPanningRef: React.MutableRefObject<boolean>;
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
  brushRafIdRef: React.MutableRefObject<number | null>;
  activeBrushPathRef: React.RefObject<SVGPathElement | null>;
  selectedContourIdRef: React.MutableRefObject<string | null>;
  selectedNodeIdRef: React.MutableRefObject<string | null>;
  selectedHandleTypeRef: React.MutableRefObject<'node' | 'handleIn' | 'handleOut' | null>;
  shapeStartPointRef: React.MutableRefObject<Point | null>;
  shapeCurrentPointRef: React.MutableRefObject<Point | null>;
  isErasingRef: React.MutableRefObject<boolean>;
  eraserStartPosRef: React.MutableRefObject<Point | null>;
  eraserStraightSessionRef: React.MutableRefObject<boolean>;
  eraserStrokePointsRef: React.MutableRefObject<Point[]>;
  eraserInitialContoursRef: React.MutableRefObject<PathContour[] | null>;
  eraserCurrentContoursRef: React.MutableRefObject<PathContour[] | null>;
  eraserHoverPosRef: React.MutableRefObject<Point | null>;
  activeEraserSvgDRef: React.MutableRefObject<string>;
  activeEraserPathRef: React.RefObject<SVGPathElement | null>;
  activeEraserGuideRef: React.RefObject<SVGPathElement | null>;
  activePenContourRef: React.MutableRefObject<PathContour | null>;
  isPenDraggingHandleRef: React.MutableRefObject<boolean>;
  penDragSessionRef: React.MutableRefObject<PenDragSession | null>;
  dragStartPointRef: React.MutableRefObject<Point>;
  dragStartContoursRef: React.MutableRefObject<PathContour[] | null>;
  dragCurrentContoursRef: React.MutableRefObject<PathContour[] | null>;
  isDraggingNodeRef: React.MutableRefObject<boolean>;
  isDraggingContourRef: React.MutableRefObject<boolean>;
  activeTouchesRef: React.MutableRefObject<Map<number, { x: number; y: number }>>;
  touchPinchInitialDistRef: React.MutableRefObject<number | null>;
  touchPinchInitialZoomRef: React.MutableRefObject<number>;
  touchPinchInitialPanRef: React.MutableRefObject<Point>;
  touchPinchInitialMidpointRef: React.MutableRefObject<Point>;
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  commitPartChange: (contours: PathContour[]) => void;
  schedulePanZoomCommit: (nextPan: Point | null, nextZoom: number | null) => void;
  flushPanZoomCommit: () => void;
  finalizeClosedPartPenContour: (contour: PathContour, skipStartMirror: boolean, successMsg: string) => void;
  finalizeRadicalBrushStroke: (allowTapDot: boolean) => void;
  noteBrushTapContactSize: (width?: number, height?: number) => void;
  getBrushPreviewPoints: (points: StrokePoint[], maxPoints?: number) => StrokePoint[];
  getActiveBrushConfig: () => BrushStrokeConfig;
  getCanvasCoords: (e: React.PointerEvent<SVGSVGElement>) => Point;
  getCanvasCoordsFromClient: (clientX: number, clientY: number) => Point;
  snapToGuides: (pos: Point, snapDist?: number) => { point: Point; snapX: number | null; snapY: number | null };
  getShapeContours: (mode: ToolMode, p1: Point, p2: Point, options?: ShapeDragBuildOptions) => PathContour[];
}

export function buildRadicalPointerDownArgs(
  s: RadicalCanvasPointerContextSource
): Parameters<typeof runRadicalPointerDown>[0] {
  return {
    activePart: s.activePart,
    toolMode: s.toolMode,
    brushWidth: s.brushWidth,
    brushStyle: s.brushStyle,
    pressureSensitivity: s.pressureSensitivity,
    pressureCurve: s.pressureCurve,
    smoothingIntensity: s.smoothingIntensity,
    autoSmoothBrush: s.autoSmoothBrush,
    smoothStrength: s.smoothStrength,
    isAutoUnionMode: s.isAutoUnionMode,
    activePenPreset: s.activePenPreset,
    eraserMode: s.eraserMode,
    eraserRadius: s.eraserRadius,
    isEraserStraightMode: s.isEraserStraightMode,
    zoom: s.zoom,
    isSpacePressed: s.isSpacePressed,
    isMoveAllPart: s.isMoveAllPart,
    activeTouchesRef: s.activeTouchesRef,
    touchPinchInitialDistRef: s.touchPinchInitialDistRef,
    touchPinchInitialZoomRef: s.touchPinchInitialZoomRef,
    touchPinchInitialPanRef: s.touchPinchInitialPanRef,
    touchPinchInitialMidpointRef: s.touchPinchInitialMidpointRef,
    zoomRef: s.zoomRef,
    panRef: s.panRef,
    panStartRef: s.panStartRef,
    isPanningRef: s.isPanningRef,
    setIsPanning: s.setIsPanning,
    isDrawingStrokeRef: s.isDrawingStrokeRef,
    isPenDrawingRef: s.isPenDrawingRef,
    brushStrokeConfigRef: s.brushStrokeConfigRef,
    brushStrokePointerIdRef: s.brushStrokePointerIdRef,
    brushStrokeStartTimeRef: s.brushStrokeStartTimeRef,
    brushStrokeStartPosRef: s.brushStrokeStartPosRef,
    brushTapContactSizeRef: s.brushTapContactSizeRef,
    mouseSmoothSpeedRef: s.mouseSmoothSpeedRef,
    mouseSpeedAnchorRef: s.mouseSpeedAnchorRef,
    lastBrushPointRef: s.lastBrushPointRef,
    wasBrushStraightModeRef: s.wasBrushStraightModeRef,
    brushStrokePointsRef: s.brushStrokePointsRef,
    brushFreehandPointsRef: s.brushFreehandPointsRef,
    activeBrushPathRef: s.activeBrushPathRef,
    selectedContourIdRef: s.selectedContourIdRef,
    setSelectedContourId: s.setSelectedContourId,
    selectedNodeIdRef: s.selectedNodeIdRef,
    setSelectedNodeId: s.setSelectedNodeId,
    selectedHandleTypeRef: s.selectedHandleTypeRef,
    shapeStartPointRef: s.shapeStartPointRef,
    shapeCurrentPointRef: s.shapeCurrentPointRef,
    setShapeStartPoint: s.setShapeStartPoint,
    setShapeCurrentPoint: s.setShapeCurrentPoint,
    setShapeDragModifiers: s.setShapeDragModifiers,
    isErasingRef: s.isErasingRef,
    eraserStartPosRef: s.eraserStartPosRef,
    eraserStraightSessionRef: s.eraserStraightSessionRef,
    eraserStrokePointsRef: s.eraserStrokePointsRef,
    eraserInitialContoursRef: s.eraserInitialContoursRef,
    eraserCurrentContoursRef: s.eraserCurrentContoursRef,
    eraserHoverPosRef: s.eraserHoverPosRef,
    setEraserHoverPos: s.setEraserHoverPos,
    activeEraserSvgDRef: s.activeEraserSvgDRef,
    activeEraserPathRef: s.activeEraserPathRef,
    activeEraserGuideRef: s.activeEraserGuideRef,
    activePenContourRef: s.activePenContourRef,
    setActivePenContour: s.setActivePenContour,
    isPenDraggingHandleRef: s.isPenDraggingHandleRef,
    setIsPenDraggingHandle: s.setIsPenDraggingHandle,
    penDragSessionRef: s.penDragSessionRef,
    dragStartPointRef: s.dragStartPointRef,
    setPenMousePos: s.setPenMousePos,
    setIsPenNearFirstNode: s.setIsPenNearFirstNode,
    dragStartContoursRef: s.dragStartContoursRef,
    dragCurrentContoursRef: s.dragCurrentContoursRef,
    isDraggingNodeRef: s.isDraggingNodeRef,
    isDraggingContourRef: s.isDraggingContourRef,
    setParts: s.setParts,
    notify: s.notify,
    finalizeRadicalBrushStroke: s.finalizeRadicalBrushStroke,
    noteBrushTapContactSize: s.noteBrushTapContactSize,
    getBrushPreviewPoints: s.getBrushPreviewPoints,
    getCanvasCoords: s.getCanvasCoords,
    snapToGuides: s.snapToGuides,
  };
}

export function buildRadicalPointerMoveArgs(
  s: RadicalCanvasPointerContextSource
): Parameters<typeof runRadicalPointerMove>[0] {
  return {
    activePart: s.activePart,
    toolMode: s.toolMode,
    eraserMode: s.eraserMode,
    eraserRadius: s.eraserRadius,
    isEraserStraightMode: s.isEraserStraightMode,
    zoom: s.zoom,
    isStraightMode: s.isStraightMode,
    isMoveAllPart: s.isMoveAllPart,
    isSnapEnabled: s.isSnapEnabled,
    showGrid: s.showGrid,
    gridSize: s.gridSize,
    activeSnapLines: s.activeSnapLines,
    setActiveSnapLines: s.setActiveSnapLines,
    penMousePos: s.penMousePos,
    setPenMousePos: s.setPenMousePos,
    setIsPenNearFirstNode: s.setIsPenNearFirstNode,
    setIsPenDraggingHandle: s.setIsPenDraggingHandle,
    setActivePenContour: s.setActivePenContour,
    setEraserHoverPos: s.setEraserHoverPos,
    setShapeDragModifiers: s.setShapeDragModifiers,
    setShapeCurrentPoint: s.setShapeCurrentPoint,
    setPan: s.setPan,
    setZoom: s.setZoom,
    setParts: s.setParts,
    svgCanvasRef: s.svgCanvasRef,
    zoomRef: s.zoomRef,
    panRef: s.panRef,
    panStartRef: s.panStartRef,
    isPanningRef: s.isPanningRef,
    isPenDrawingRef: s.isPenDrawingRef,
    isDrawingStrokeRef: s.isDrawingStrokeRef,
    activeTouchesRef: s.activeTouchesRef,
    touchPinchInitialDistRef: s.touchPinchInitialDistRef,
    touchPinchInitialZoomRef: s.touchPinchInitialZoomRef,
    touchPinchInitialPanRef: s.touchPinchInitialPanRef,
    touchPinchInitialMidpointRef: s.touchPinchInitialMidpointRef,
    isDraggingNodeRef: s.isDraggingNodeRef,
    isDraggingContourRef: s.isDraggingContourRef,
    selectedHandleTypeRef: s.selectedHandleTypeRef,
    selectedNodeIdRef: s.selectedNodeIdRef,
    selectedContourIdRef: s.selectedContourIdRef,
    dragStartPointRef: s.dragStartPointRef,
    dragStartContoursRef: s.dragStartContoursRef,
    dragCurrentContoursRef: s.dragCurrentContoursRef,
    eraserHoverPosRef: s.eraserHoverPosRef,
    eraserStartPosRef: s.eraserStartPosRef,
    eraserStraightSessionRef: s.eraserStraightSessionRef,
    eraserStrokePointsRef: s.eraserStrokePointsRef,
    eraserCurrentContoursRef: s.eraserCurrentContoursRef,
    isErasingRef: s.isErasingRef,
    activeEraserSvgDRef: s.activeEraserSvgDRef,
    activeEraserPathRef: s.activeEraserPathRef,
    activeEraserGuideRef: s.activeEraserGuideRef,
    brushStrokePointerIdRef: s.brushStrokePointerIdRef,
    brushStrokePointsRef: s.brushStrokePointsRef,
    brushFreehandPointsRef: s.brushFreehandPointsRef,
    wasBrushStraightModeRef: s.wasBrushStraightModeRef,
    mouseSmoothSpeedRef: s.mouseSmoothSpeedRef,
    mouseSpeedAnchorRef: s.mouseSpeedAnchorRef,
    brushRafIdRef: s.brushRafIdRef,
    activeBrushPathRef: s.activeBrushPathRef,
    activePenContourRef: s.activePenContourRef,
    penDragSessionRef: s.penDragSessionRef,
    isPenDraggingHandleRef: s.isPenDraggingHandleRef,
    shapeStartPointRef: s.shapeStartPointRef,
    shapeCurrentPointRef: s.shapeCurrentPointRef,
    schedulePanZoomCommit: s.schedulePanZoomCommit,
    getCanvasCoords: s.getCanvasCoords,
    getCanvasCoordsFromClient: s.getCanvasCoordsFromClient,
    snapToGuides: s.snapToGuides,
    noteBrushTapContactSize: s.noteBrushTapContactSize,
    getActiveBrushConfig: s.getActiveBrushConfig,
    getBrushPreviewPoints: s.getBrushPreviewPoints,
  };
}

export function buildRadicalPointerUpCancelArgs(
  s: RadicalCanvasPointerContextSource,
  onPointerCancel: (e: React.PointerEvent<SVGSVGElement>) => void
): Parameters<typeof runRadicalPointerUp>[0] {
  return {
    activePart: s.activePart,
    toolMode: s.toolMode,
    eraserMode: s.eraserMode,
    eraserRadius: s.eraserRadius,
    isEraserStraightMode: s.isEraserStraightMode,
    isAutoUnionMode: s.isAutoUnionMode,
    zoom: s.zoom,
    activeTouchesRef: s.activeTouchesRef,
    touchPinchInitialDistRef: s.touchPinchInitialDistRef,
    isPanningRef: s.isPanningRef,
    setIsPanning: s.setIsPanning,
    isDraggingNodeRef: s.isDraggingNodeRef,
    isDraggingContourRef: s.isDraggingContourRef,
    selectedHandleTypeRef: s.selectedHandleTypeRef,
    setActiveSnapLines: s.setActiveSnapLines,
    isErasingRef: s.isErasingRef,
    eraserStartPosRef: s.eraserStartPosRef,
    eraserStraightSessionRef: s.eraserStraightSessionRef,
    eraserStrokePointsRef: s.eraserStrokePointsRef,
    eraserInitialContoursRef: s.eraserInitialContoursRef,
    eraserCurrentContoursRef: s.eraserCurrentContoursRef,
    activeEraserSvgDRef: s.activeEraserSvgDRef,
    activeEraserPathRef: s.activeEraserPathRef,
    activeEraserGuideRef: s.activeEraserGuideRef,
    dragStartContoursRef: s.dragStartContoursRef,
    dragCurrentContoursRef: s.dragCurrentContoursRef,
    activePenContourRef: s.activePenContourRef,
    setActivePenContour: s.setActivePenContour,
    isPenDraggingHandleRef: s.isPenDraggingHandleRef,
    setIsPenDraggingHandle: s.setIsPenDraggingHandle,
    penDragSessionRef: s.penDragSessionRef,
    selectedNodeIdRef: s.selectedNodeIdRef,
    setSelectedNodeId: s.setSelectedNodeId,
    setPenMousePos: s.setPenMousePos,
    setIsPenNearFirstNode: s.setIsPenNearFirstNode,
    isDrawingStrokeRef: s.isDrawingStrokeRef,
    isPenDrawingRef: s.isPenDrawingRef,
    brushRafIdRef: s.brushRafIdRef,
    brushStrokePointsRef: s.brushStrokePointsRef,
    brushFreehandPointsRef: s.brushFreehandPointsRef,
    wasBrushStraightModeRef: s.wasBrushStraightModeRef,
    brushStrokeConfigRef: s.brushStrokeConfigRef,
    brushStrokePointerIdRef: s.brushStrokePointerIdRef,
    brushTapContactSizeRef: s.brushTapContactSizeRef,
    mouseSpeedAnchorRef: s.mouseSpeedAnchorRef,
    activeBrushPathRef: s.activeBrushPathRef,
    shapeStartPointRef: s.shapeStartPointRef,
    shapeCurrentPointRef: s.shapeCurrentPointRef,
    setShapeStartPoint: s.setShapeStartPoint,
    setShapeCurrentPoint: s.setShapeCurrentPoint,
    setShapeDragModifiers: s.setShapeDragModifiers,
    selectedContourIdRef: s.selectedContourIdRef,
    setSelectedContourId: s.setSelectedContourId,
    setParts: s.setParts,
    setUndoStack: s.setUndoStack,
    setRedoStack: s.setRedoStack,
    commitPartChange: s.commitPartChange,
    notify: s.notify,
    flushPanZoomCommit: s.flushPanZoomCommit,
    finalizeClosedPartPenContour: s.finalizeClosedPartPenContour,
    noteBrushTapContactSize: s.noteBrushTapContactSize,
    getActiveBrushConfig: s.getActiveBrushConfig,
    getCanvasCoordsFromClient: s.getCanvasCoordsFromClient,
    finalizeRadicalBrushStroke: s.finalizeRadicalBrushStroke,
    getShapeContours: s.getShapeContours,
    onPointerCancel,
  };
}
