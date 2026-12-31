import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  PathContour,
  Point,
  StrokePoint,
  ToolMode,
} from '../../types';
import { BrushStrokeConfig } from '../../hooks/useBrushDrawing';
import { getBrushContourPoints } from '../../utils/brush';
import { STORAGE_KEYS, getStorageItem } from '../../utils/storageKeys';
import { contoursToSvgPath } from '../../utils/path';

import {
  RADICAL_MIN_ZOOM,
  RADICAL_MAX_ZOOM,
  buildRadicalBrushContour,
  snapStudioPointToGuides,
} from './radicalCanvasHelpers';
import type {
  UseRadicalCanvasProps,
  StudioSnapOptions,
} from './radicalCanvasHelpers';
import { createRadicalPenActions, type PenDragSession } from './radicalPenActions';
import { finalizeRadicalBrushStrokeAction } from './radicalCanvasBrushFinalize';
import { runRadicalPointerDown } from './radicalCanvasPointerDown';
import { runRadicalPointerMove } from './radicalCanvasPointerMove';
import {
  runRadicalPointerCancel,
  runRadicalPointerUp,
} from './radicalCanvasUpCancel';
import { resetRadicalCanvasTransientState } from './radicalCanvasStateReset';
import {
  buildRadicalPointerDownArgs,
  buildRadicalPointerMoveArgs,
  buildRadicalPointerUpCancelArgs,
  type RadicalCanvasPointerContextSource,
} from './radicalCanvasPointerContexts';
import { useRadicalCanvasViewport } from './useRadicalCanvasViewport';
import { useRadicalCanvasShapeState } from './useRadicalCanvasShapeState';

export {
  RADICAL_MIN_ZOOM,
  RADICAL_MAX_ZOOM,
  buildRadicalBrushContour,
  snapStudioPointToGuides,
};
export type { UseRadicalCanvasProps, StudioSnapOptions };

export function useRadicalCanvas({
  activePart,
  commitPartChange,
  toolMode,
  setToolMode: _setToolMode,
  brushStyle,
  brushWidth,
  isStraightMode,
  pressureSensitivity,
  pressureCurve,
  smoothingIntensity = 50,
  autoSmoothBrush,
  smoothStrength,
  activePenPreset,
  eraserMode,
  eraserRadius,
  isEraserStraightMode = false,
  isAutoUnionMode,
  notify,
  zoom,
  setZoom,
  pan,
  setPan,
  isSpacePressed,
  selectedNodeId,
  setSelectedNodeId,
  selectedContourId,
  setSelectedContourId,
  activeSnapLines,
  setActiveSnapLines,
  setParts,
  isSnapEnabled,
  showGrid,
  gridSize,
  setUndoStack,
  setRedoStack,
}: UseRadicalCanvasProps) {
  const {
    svgCanvasRef,
    canvasContainerRef,
    zoomRef,
    panRef,
    isPanning,
    setIsPanning,
    isPanningRef,
    panStartRef,
    isMoveAllPart,
    setIsMoveAllPart,
    activeTouchesRef,
    touchPinchInitialDistRef,
    touchPinchInitialZoomRef,
    touchPinchInitialPanRef,
    touchPinchInitialMidpointRef,
    schedulePanZoomCommit,
    flushPanZoomCommit,
    getCanvasCoordsFromClient,
    getCanvasCoords,
    handleZoomStep,
    handleWheel,
  } = useRadicalCanvasViewport({ zoom, setZoom, pan, setPan, isSpacePressed });

  const {
    shapeStartPoint,
    setShapeStartPoint,
    shapeStartPointRef,
    shapeCurrentPoint,
    setShapeCurrentPoint,
    shapeCurrentPointRef,
    setShapeDragModifiers,
    isShapeShiftLockRatio,
    setIsShapeShiftLockRatio,
    isShapeAltFromCenter,
    setIsShapeAltFromCenter,
    activeShapeType,
    setActiveShapeType,
    showShapeMenu,
    setShowShapeMenu,
    snapToGuides,
    getShapeContours,
    activeShapeContours,
    cancelShapeCreation,
  } = useRadicalCanvasShapeState({
    toolMode,
    brushWidth,
    isSnapEnabled,
    showGrid,
    gridSize,
    setActiveSnapLines,
  });

  // Node Dragging State
  const isDraggingNodeRef = useRef(false);

  // Node & Handle Selection Drag States
  const selectedHandleTypeRef = useRef<'node' | 'handleIn' | 'handleOut' | null>(null);
  const dragStartPointRef = useRef<Point>({ x: 0, y: 0 });
  const dragStartContoursRef = useRef<PathContour[] | null>(null);
  const dragCurrentContoursRef = useRef<PathContour[] | null>(null);

  // Contour Dragging State
  const isDraggingContourRef = useRef(false);

  // Brush / Shape / Pen tool in-progress state & high-performance drawing refs
  const isDrawingStrokeRef = useRef(false);
  const isPenDrawingRef = useRef(false);
  const brushStrokePointsRef = useRef<StrokePoint[]>([]);
  const brushFreehandPointsRef = useRef<StrokePoint[]>([]);
  const wasBrushStraightModeRef = useRef<boolean>(false);
  const brushStrokeConfigRef = useRef<BrushStrokeConfig | null>(null);
  const brushStrokePointerIdRef = useRef<number | null>(null);
  const brushStrokeStartTimeRef = useRef<number>(0);
  const brushStrokeStartPosRef = useRef<Point>({ x: 0, y: 0 });
  const brushTapContactSizeRef = useRef<number | undefined>(undefined);
  const lastBrushPointRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const activeBrushPathRef = useRef<SVGPathElement>(null);
  const brushRafIdRef = useRef<number | null>(null);
  const mouseSmoothSpeedRef = useRef<number>(0.5);
  const mouseSpeedAnchorRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const isPenDraggingHandleRef = useRef<boolean>(false);
  const [isPenDraggingHandle, setIsPenDraggingHandle] = useState<boolean>(false);
  const penDragSessionRef = useRef<PenDragSession | null>(null);
  const [isPenNearFirstNode, setIsPenNearFirstNode] = useState<boolean>(false);

  const selectedNodeIdRef = useRef<string | null>(selectedNodeId);
  selectedNodeIdRef.current = selectedNodeId;
  const selectedContourIdRef = useRef<string | null>(selectedContourId);
  selectedContourIdRef.current = selectedContourId;

  const noteBrushTapContactSize = useCallback((width?: number, height?: number) => {
    const size = Math.max(
      typeof width === 'number' ? width : 0,
      typeof height === 'number' ? height : 0
    );
    if (size > 1) {
      brushTapContactSizeRef.current = Math.max(
        brushTapContactSizeRef.current ?? 0,
        size
      );
    }
  }, []);

  const getActiveBrushConfig = useCallback((): BrushStrokeConfig => {
    return (
      brushStrokeConfigRef.current || {
        brushWidth,
        brushStyle,
        pressureSensitivity,
        pressureCurve,
        smoothingIntensity,
        autoSmoothBrush,
        smoothStrength,
        autoUnionBrush: isAutoUnionMode,
        activePenPreset,
      }
    );
  }, [
    brushWidth,
    brushStyle,
    pressureSensitivity,
    pressureCurve,
    smoothingIntensity,
    autoSmoothBrush,
    smoothStrength,
    isAutoUnionMode,
    activePenPreset,
  ]);

  const getBrushPreviewPoints = useCallback((points: StrokePoint[], _maxPoints = 180): StrokePoint[] => {
    return getBrushContourPoints(points);
  }, []);

  const [activePenContour, setActivePenContour] = useState<PathContour | null>(null);
  const activePenContourRef = useRef<PathContour | null>(null);
  activePenContourRef.current = activePenContour;
  const [penMousePos, setPenMousePos] = useState<Point | null>(null);
  const [penHudPos, setPenHudPos] = useState<{ x: number; y: number } | null>(null);
  const [penStrokeWidth, setPenStrokeWidth] = useState<number>(() => {
    const saved = getStorageItem(STORAGE_KEYS.PEN_STROKE_WIDTH);
    if (saved) {
      const val = parseInt(saved, 10);
      if (val >= 2 && val <= 300) return val;
    }
    return 40;
  });
  const [penCapStyle] = useState<'round' | 'butt' | 'square'>(() => {
    const saved = getStorageItem(STORAGE_KEYS.PEN_CAP_STYLE);
    if (saved === 'round' || saved === 'butt' || saved === 'square') return saved;
    return 'round';
  });
  const [showPenStrokeMenu, setShowPenStrokeMenu] = useState<boolean>(false);
  const isDraggingPenHudRef = useRef(false);
  const penHudDragOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Eraser modes & settings
  const isErasingRef = useRef<boolean>(false);
  const eraserStartPosRef = useRef<Point | null>(null);
  const eraserStraightSessionRef = useRef<boolean>(false);
  const eraserStrokePointsRef = useRef<Point[]>([]);
  const eraserInitialContoursRef = useRef<PathContour[] | null>(null);
  const eraserCurrentContoursRef = useRef<PathContour[] | null>(null);
  const [eraserHoverPos, setEraserHoverPos] = useState<Point | null>(null);
  const activeEraserSvgDRef = useRef<string>('');
  const activeEraserPathRef = useRef<SVGPathElement | null>(null);
  const activeEraserGuideRef = useRef<SVGPathElement | null>(null);
  const eraserHoverPosRef = useRef<Point | null>(null);

  // Cancel pending animation frames on unmount
  useEffect(() => {
    return () => {
      if (brushRafIdRef.current !== null) {
        cancelAnimationFrame(brushRafIdRef.current);
        brushRafIdRef.current = null;
      }
    };
  }, []);

  const prevToolModeRef = useRef<ToolMode>(toolMode);
  const prevPartIdRef = useRef<string | null>(activePart?.id ?? null);
  const finishPartPenRef = useRef<((closed?: boolean, customWidth?: number) => void) | null>(null);

  // Clean up transient gesture & drawing states on tool switch or active part change
  useEffect(() => {
    const currentPartId = activePart?.id ?? null;
    const toolChanged = prevToolModeRef.current !== toolMode;
    const partChanged = prevPartIdRef.current !== currentPartId;
    if (!toolChanged && !partChanged) return;
    prevToolModeRef.current = toolMode;
    prevPartIdRef.current = currentPartId;

    if (!partChanged && toolMode !== 'pen' && activePenContourRef.current && activePenContourRef.current.nodes.length >= 2) {
      finishPartPenRef.current?.(false);
    }

    resetRadicalCanvasTransientState({
      toolMode,
      partChanged,
      brushRafIdRef,
      isDrawingStrokeRef,
      isPenDrawingRef,
      brushStrokePointsRef,
      brushFreehandPointsRef,
      wasBrushStraightModeRef,
      brushStrokeConfigRef,
      brushStrokePointerIdRef,
      brushTapContactSizeRef,
      mouseSpeedAnchorRef,
      lastBrushPointRef,
      isErasingRef,
      eraserStartPosRef,
      eraserStraightSessionRef,
      eraserStrokePointsRef,
      eraserInitialContoursRef,
      eraserCurrentContoursRef,
      activeEraserSvgDRef,
      activeBrushPathRef,
      activeEraserPathRef,
      activeEraserGuideRef,
      shapeStartPointRef,
      shapeCurrentPointRef,
      setShapeStartPoint,
      setShapeCurrentPoint,
      setShapeDragModifiers,
      isDraggingNodeRef,
      isDraggingContourRef,
      selectedHandleTypeRef,
      dragStartContoursRef,
      dragCurrentContoursRef,
      isPanningRef,
      setIsPanning,
      activeTouchesRef,
      touchPinchInitialDistRef,
      isPenDraggingHandleRef,
      setIsPenDraggingHandle,
      penDragSessionRef,
      setPenMousePos,
      setIsPenNearFirstNode,
      activePenContourRef,
      setActivePenContour,
      setEraserHoverPos,
      setActiveSnapLines,
    });
  }, [
    toolMode,
    activePart?.id,
    setActiveSnapLines,
    activeTouchesRef,
    isPanningRef,
    setIsPanning,
    setShapeCurrentPoint,
    setShapeDragModifiers,
    setShapeStartPoint,
    shapeCurrentPointRef,
    shapeStartPointRef,
    touchPinchInitialDistRef,
  ]);

  const finalizeRadicalBrushStroke = (allowTapDot: boolean) => {
    finalizeRadicalBrushStrokeAction({
      allowTapDot,
      activePart,
      zoom,
      isAutoUnionMode,
      getActiveBrushConfig,
      brushRafIdRef,
      brushStrokePointsRef,
      brushFreehandPointsRef,
      isDrawingStrokeRef,
      wasBrushStraightModeRef,
      brushStrokeConfigRef,
      brushStrokePointerIdRef,
      mouseSpeedAnchorRef,
      activeBrushPathRef,
      brushTapContactSizeRef,
      brushStrokeStartTimeRef,
      brushStrokeStartPosRef,
      lastBrushPointRef,
      commitPartChange,
    });
  };

  const {
    finalizeClosedPartPenContour,
    handleUndoPartPenNode,
    handleResetPartPenContour,
    handleFinishPartPenContour,
    handlePartPenHudPointerDown,
    handlePartPenHudPointerMove,
    handlePartPenHudPointerUp,
  } = createRadicalPenActions({
    activePart,
    isAutoUnionMode,
    penStrokeWidth,
    penCapStyle,
    penHudPos,
    canvasContainerRef,
    activePenContourRef,
    penDragSessionRef,
    isPenDraggingHandleRef,
    selectedContourIdRef,
    selectedNodeIdRef,
    isDraggingPenHudRef,
    penHudDragOffsetRef,
    setIsPenDraggingHandle,
    setActivePenContour,
    setPenMousePos,
    setIsPenNearFirstNode,
    setSelectedContourId,
    setSelectedNodeId,
    setShowPenStrokeMenu,
    setPenHudPos,
    commitPartChange,
    notify,
  });
  finishPartPenRef.current = handleFinishPartPenContour;

  const pointerContextSource: RadicalCanvasPointerContextSource = {
    activePart,
    toolMode,
    brushWidth,
    brushStyle,
    pressureSensitivity,
    pressureCurve,
    smoothingIntensity,
    autoSmoothBrush,
    smoothStrength,
    isAutoUnionMode,
    activePenPreset,
    eraserMode,
    eraserRadius,
    isEraserStraightMode,
    zoom,
    isStraightMode,
    isSpacePressed,
    isMoveAllPart,
    isSnapEnabled,
    showGrid,
    gridSize,
    activeSnapLines,
    setActiveSnapLines,
    penMousePos,
    setPenMousePos,
    setIsPenNearFirstNode,
    setIsPenDraggingHandle,
    setActivePenContour,
    setEraserHoverPos,
    setShapeDragModifiers,
    setShapeStartPoint,
    setShapeCurrentPoint,
    setPan,
    setZoom,
    setParts,
    setUndoStack,
    setRedoStack,
    setIsPanning,
    setSelectedContourId,
    setSelectedNodeId,
    svgCanvasRef,
    zoomRef,
    panRef,
    panStartRef,
    isPanningRef,
    isDrawingStrokeRef,
    isPenDrawingRef,
    brushStrokeConfigRef,
    brushStrokePointerIdRef,
    brushStrokeStartTimeRef,
    brushStrokeStartPosRef,
    brushTapContactSizeRef,
    mouseSmoothSpeedRef,
    mouseSpeedAnchorRef,
    lastBrushPointRef,
    wasBrushStraightModeRef,
    brushStrokePointsRef,
    brushFreehandPointsRef,
    brushRafIdRef,
    activeBrushPathRef,
    selectedContourIdRef,
    selectedNodeIdRef,
    selectedHandleTypeRef,
    shapeStartPointRef,
    shapeCurrentPointRef,
    isErasingRef,
    eraserStartPosRef,
    eraserStraightSessionRef,
    eraserStrokePointsRef,
    eraserInitialContoursRef,
    eraserCurrentContoursRef,
    eraserHoverPosRef,
    activeEraserSvgDRef,
    activeEraserPathRef,
    activeEraserGuideRef,
    activePenContourRef,
    isPenDraggingHandleRef,
    penDragSessionRef,
    dragStartPointRef,
    dragStartContoursRef,
    dragCurrentContoursRef,
    isDraggingNodeRef,
    isDraggingContourRef,
    activeTouchesRef,
    touchPinchInitialDistRef,
    touchPinchInitialZoomRef,
    touchPinchInitialPanRef,
    touchPinchInitialMidpointRef,
    notify,
    commitPartChange,
    schedulePanZoomCommit,
    flushPanZoomCommit,
    finalizeClosedPartPenContour,
    finalizeRadicalBrushStroke,
    noteBrushTapContactSize,
    getBrushPreviewPoints,
    getActiveBrushConfig,
    getCanvasCoords,
    getCanvasCoordsFromClient,
    snapToGuides,
    getShapeContours,
  };

  // Pointer event handlers on Part Canvas
  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    runRadicalPointerDown(buildRadicalPointerDownArgs(pointerContextSource), e);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    runRadicalPointerMove(buildRadicalPointerMoveArgs(pointerContextSource), e);
  };

  const handlePointerCancel = (e: React.PointerEvent<SVGSVGElement>) => {
    runRadicalPointerCancel(
      buildRadicalPointerUpCancelArgs(pointerContextSource, handlePointerCancel),
      e
    );
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    runRadicalPointerUp(
      buildRadicalPointerUpCancelArgs(pointerContextSource, handlePointerCancel),
      e
    );
  };

  const penSvgPath = activePenContour ? contoursToSvgPath([activePenContour]) : '';
  const brushSvgPath = '';

  return {
    svgCanvasRef,
    canvasContainerRef,
    isPanning,
    isMoveAllPart,
    setIsMoveAllPart,
    activeBrushPathRef,
    activeEraserPathRef,
    activeEraserGuideRef,
    activePenContour,
    setActivePenContour,
    penMousePos,
    penHudPos,
    setPenHudPos,
    isPenNearFirstNode,
    isPenDraggingHandle,
    eraserHoverPos,
    setEraserHoverPos,
    shapeStartPoint,
    shapeCurrentPoint,
    activeShapeContours,
    cancelShapeCreation,
    isShapeShiftLockRatio,
    setIsShapeShiftLockRatio,
    isShapeAltFromCenter,
    setIsShapeAltFromCenter,
    activeShapeType,
    setActiveShapeType,
    showShapeMenu,
    setShowShapeMenu,
    penStrokeWidth,
    setPenStrokeWidth,
    showPenStrokeMenu,
    setShowPenStrokeMenu,
    brushSvgPath,
    penSvgPath,
    getShapeContours,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel,
    handleWheel,
    handleZoomStep,
    handleUndoPartPenNode,
    handleResetPartPenContour,
    handleFinishPartPenContour,
    handlePartPenHudPointerDown,
    handlePartPenHudPointerMove,
    handlePartPenHudPointerUp,
  };
}
