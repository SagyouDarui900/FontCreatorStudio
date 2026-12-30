import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  PathContour,
  Point,
  StrokePoint,
  ToolMode,
  ShapeType,
} from '../../types';
import { BrushStrokeConfig } from '../../hooks/useBrushDrawing';
import { getBrushContourPoints } from '../../utils/brush';
import { STORAGE_KEYS, getStorageItem } from '../../utils/storageKeys';
import {
  contoursToSvgPath,
  createShapeContoursFromPoints,
  isShapeToolMode,
  ShapeDragBuildOptions,
} from '../../utils/path';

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
import {
  computeRadicalWheelViewport,
  finalizeRadicalBrushStrokeAction,
} from './radicalCanvasBrushFinalize';
import { runRadicalPointerDown } from './radicalCanvasPointerDown';
import { runRadicalPointerMove } from './radicalCanvasPointerMove';
import {
  runRadicalPointerCancel,
  runRadicalPointerUp,
} from './radicalCanvasUpCancel';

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
  const svgCanvasRef = useRef<SVGSVGElement>(null);
  const canvasContainerRef = useRef<HTMLDivElement>(null);

  const zoomRef = useRef<number>(zoom);
  const prevZoomPropRef = useRef<number>(zoom);
  if (prevZoomPropRef.current !== zoom) {
    prevZoomPropRef.current = zoom;
    zoomRef.current = zoom;
  }
  const panRef = useRef<Point>(pan);
  const prevPanPropRef = useRef<Point>(pan);
  if (prevPanPropRef.current !== pan) {
    prevPanPropRef.current = pan;
    panRef.current = pan;
  }

  // Pan and Drag State
  const [isPanning, setIsPanning] = useState(false);
  const isPanningRef = useRef(false);
  const panStartRef = useRef<Point>({ x: 0, y: 0 });
  const [isMoveAllPart, setIsMoveAllPart] = useState<boolean>(false);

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

  const [shapeStartPoint, setShapeStartPoint] = useState<Point | null>(null);
  const shapeStartPointRef = useRef<Point | null>(null);
  const [shapeCurrentPoint, setShapeCurrentPoint] = useState<Point | null>(null);
  const shapeCurrentPointRef = useRef<Point | null>(null);
  const [shapeDragModifiers, setShapeDragModifiers] = useState<{ shiftKey: boolean; altKey: boolean }>({
    shiftKey: false,
    altKey: false,
  });
  const [isShapeShiftLockRatio, setIsShapeShiftLockRatio] = useState<boolean>(false);
  const [isShapeAltFromCenter, setIsShapeAltFromCenter] = useState<boolean>(false);
  const [activeShapeType, setActiveShapeType] = useState<ShapeType>('rect');
  const [showShapeMenu, setShowShapeMenu] = useState<boolean>(false);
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

  // Multi-touch gestures (pinch-zoom and pan on mobile/tablet touch screens)
  const activeTouchesRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const touchPinchInitialDistRef = useRef<number | null>(null);
  const touchPinchInitialZoomRef = useRef<number>(1);
  const touchPinchInitialPanRef = useRef<Point>({ x: 0, y: 0 });
  const touchPinchInitialMidpointRef = useRef<Point>({ x: 0, y: 0 });
  const panZoomRafIdRef = useRef<number | null>(null);
  const pendingPanRef = useRef<Point | null>(null);
  const pendingZoomRef = useRef<number | null>(null);
  const eraserHoverPosRef = useRef<Point | null>(null);

  const schedulePanZoomCommit = useCallback((nextPan: Point | null, nextZoom: number | null) => {
    if (nextPan !== null) {
      pendingPanRef.current = nextPan;
      panRef.current = nextPan;
    }
    if (nextZoom !== null) {
      pendingZoomRef.current = nextZoom;
      zoomRef.current = nextZoom;
    }
    if (typeof requestAnimationFrame !== 'function') {
      if (pendingPanRef.current !== null) {
        setPan(pendingPanRef.current);
        pendingPanRef.current = null;
      }
      if (pendingZoomRef.current !== null) {
        setZoom(pendingZoomRef.current);
        pendingZoomRef.current = null;
      }
      return;
    }
    if (panZoomRafIdRef.current !== null) return;
    panZoomRafIdRef.current = requestAnimationFrame(() => {
      panZoomRafIdRef.current = null;
      if (pendingPanRef.current !== null) {
        const p = pendingPanRef.current;
        pendingPanRef.current = null;
        setPan(p);
      }
      if (pendingZoomRef.current !== null) {
        const z = pendingZoomRef.current;
        pendingZoomRef.current = null;
        setZoom(z);
      }
    });
  }, [setPan, setZoom]);

  const flushPanZoomCommit = useCallback(() => {
    if (panZoomRafIdRef.current !== null) {
      cancelAnimationFrame(panZoomRafIdRef.current);
      panZoomRafIdRef.current = null;
    }
    if (pendingPanRef.current !== null) {
      const p = pendingPanRef.current;
      pendingPanRef.current = null;
      setPan(p);
    }
    if (pendingZoomRef.current !== null) {
      const z = pendingZoomRef.current;
      pendingZoomRef.current = null;
      setZoom(z);
    }
  }, [setPan, setZoom]);

  // Cancel pending animation frames on unmount
  useEffect(() => {
    return () => {
      if (brushRafIdRef.current !== null) {
        cancelAnimationFrame(brushRafIdRef.current);
        brushRafIdRef.current = null;
      }
      if (panZoomRafIdRef.current !== null) {
        cancelAnimationFrame(panZoomRafIdRef.current);
        panZoomRafIdRef.current = null;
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

    if (brushRafIdRef.current !== null) {
      cancelAnimationFrame(brushRafIdRef.current);
      brushRafIdRef.current = null;
    }

    isDrawingStrokeRef.current = false;
    isPenDrawingRef.current = false;
    brushStrokePointsRef.current = [];
    brushFreehandPointsRef.current = [];
    wasBrushStraightModeRef.current = false;
    brushStrokeConfigRef.current = null;
    brushStrokePointerIdRef.current = null;
    brushTapContactSizeRef.current = undefined;
    mouseSpeedAnchorRef.current = null;
    if (partChanged) {
      lastBrushPointRef.current = null;
    }

    isErasingRef.current = false;
    eraserStartPosRef.current = null;
    eraserStraightSessionRef.current = false;
    eraserStrokePointsRef.current = [];
    eraserInitialContoursRef.current = null;
    eraserCurrentContoursRef.current = null;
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

    shapeStartPointRef.current = null;
    shapeCurrentPointRef.current = null;
    setShapeStartPoint((prev) => (prev === null ? prev : null));
    setShapeCurrentPoint((prev) => (prev === null ? prev : null));
    setShapeDragModifiers((prev) => (!prev.shiftKey && !prev.altKey ? prev : { shiftKey: false, altKey: false }));

    isDraggingNodeRef.current = false;
    isDraggingContourRef.current = false;

    selectedHandleTypeRef.current = null;

    dragStartContoursRef.current = null;
    dragCurrentContoursRef.current = null;

    isPanningRef.current = false;
    setIsPanning((prev) => (prev ? false : prev));
    activeTouchesRef.current.clear();
    touchPinchInitialDistRef.current = null;

    isPenDraggingHandleRef.current = false;
    setIsPenDraggingHandle((prev) => (prev ? false : prev));
    penDragSessionRef.current = null;
    setPenMousePos((prev) => (prev === null ? prev : null));
    setIsPenNearFirstNode((prev) => (prev ? false : prev));

    if (toolMode !== 'pen' || partChanged) {
      activePenContourRef.current = null;
      setActivePenContour((prev) => (prev === null ? prev : null));
    }

    setEraserHoverPos((prev) => (prev === null ? prev : null));
    setActiveSnapLines((prev) => (prev.x === null && prev.y === null ? prev : { x: null, y: null }));
  }, [toolMode, activePart?.id, setActiveSnapLines]);

  // Magnetic guide & grid snapping helper (M22, L19). Single
  // implementation; see the exported snapStudioPointToGuides above.
  const snapToGuides = useCallback(
    (pos: Point, snapDist = 12): { point: Point; snapX: number | null; snapY: number | null } =>
      snapStudioPointToGuides(pos, snapDist, { isSnapEnabled, showGrid, gridSize }),
    [isSnapEnabled, showGrid, gridSize]
  );


 // Screen to Canvas coordinate conversion helper
 const getCanvasCoordsFromClient = (clientX: number, clientY: number): Point => {
 if (!svgCanvasRef.current) return { x: 0, y: 0 };
 const rect = svgCanvasRef.current.getBoundingClientRect();
 const cx = clientX - rect.left;
 const cy = clientY - rect.top;
 const currentZoom = Number.isFinite(zoomRef.current) && zoomRef.current > 0 ? zoomRef.current : 1;
 return {
  x: (cx - panRef.current.x) / currentZoom,
  y: (cy - panRef.current.y) / currentZoom,
 };
 };

 // Screen to Canvas coordinate conversion
 const getCanvasCoords = (e: React.PointerEvent<SVGSVGElement>): Point => {
 return getCanvasCoordsFromClient(e.clientX, e.clientY);
 };

  const isShapeTool = isShapeToolMode(toolMode);

  // Keep Shift/Alt preview modifiers live even while the pointer stays still
  useEffect(() => {
    if (!isShapeTool || !shapeStartPoint) return;
    const syncModifiers = (e: KeyboardEvent) => {
      setShapeDragModifiers((prev) =>
        prev.shiftKey === e.shiftKey && prev.altKey === e.altKey
          ? prev
          : { shiftKey: e.shiftKey, altKey: e.altKey }
      );
    };
    const clearModifiers = () => {
      setShapeDragModifiers((prev) =>
        !prev.shiftKey && !prev.altKey ? prev : { shiftKey: false, altKey: false }
      );
    };
    window.addEventListener('keydown', syncModifiers);
    window.addEventListener('keyup', syncModifiers);
    window.addEventListener('blur', clearModifiers);
    return () => {
      window.removeEventListener('keydown', syncModifiers);
      window.removeEventListener('keyup', syncModifiers);
      window.removeEventListener('blur', clearModifiers);
    };
  }, [isShapeTool, shapeStartPoint]);

  // Shape helper
  const getShapeContours = useCallback(
    (mode: ToolMode, p1: Point, p2: Point, options?: ShapeDragBuildOptions): PathContour[] => {
      return createShapeContoursFromPoints(mode, p1, p2, {
        shiftKey: options?.shiftKey,
        altKey: options?.altKey,
        ignoreCenterMode: options?.ignoreCenterMode,
        forceSquare: options?.forceSquare ?? isShapeShiftLockRatio,
        fromCenter: options?.fromCenter ?? isShapeAltFromCenter,
        lineWidth: options?.lineWidth ?? (brushWidth || 32),
      });
    },
    [brushWidth, isShapeAltFromCenter, isShapeShiftLockRatio]
  );

  const activeShapeContours = React.useMemo(() => {
    if (!isShapeTool || !shapeStartPoint || !shapeCurrentPoint) return [];
    return getShapeContours(toolMode, shapeStartPoint, shapeCurrentPoint, shapeDragModifiers);
  }, [getShapeContours, isShapeTool, shapeCurrentPoint, shapeDragModifiers, shapeStartPoint, toolMode]);

  const cancelShapeCreation = useCallback(() => {
    shapeStartPointRef.current = null;
    shapeCurrentPointRef.current = null;
    setShapeStartPoint(null);
    setShapeCurrentPoint(null);
    setShapeDragModifiers({ shiftKey: false, altKey: false });
    setActiveSnapLines({ x: null, y: null });
  }, [setActiveSnapLines]);

 const handleZoomStep = useCallback(
   (factor: number) => {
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
   },
   [setPan, setZoom]
 );

 // Wheel zoom & pan on canvas. This is intentionally handled only here;
 // registering a second native listener causes every wheel gesture to apply twice.
 const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
   e.preventDefault();
   const result = computeRadicalWheelViewport({
     deltaX: e.deltaX,
     deltaY: e.deltaY,
     deltaMode: e.deltaMode,
     ctrlKey: e.ctrlKey,
     metaKey: e.metaKey,
     shiftKey: e.shiftKey,
     isSpacePressed,
     clientX: e.clientX,
     clientY: e.clientY,
     rect: svgCanvasRef.current ? svgCanvasRef.current.getBoundingClientRect() : null,
     currentZoom: zoomRef.current,
     currentPan: panRef.current,
   });
   if (result.type === 'noop') return;
   if (result.type === 'zoom') {
     panRef.current = result.pan;
     zoomRef.current = result.zoom;
     setPan(result.pan);
     setZoom(result.zoom);
     return;
   }
   setPan((prev) => {
     const next = { x: prev.x - result.dx, y: prev.y - result.dy };
     panRef.current = next;
     return next;
   });
 };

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

  // Pointer event handlers on Part Canvas
  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    runRadicalPointerDown(
      {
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
        isSpacePressed,
        isMoveAllPart,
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
        activeBrushPathRef,
        selectedContourIdRef,
        setSelectedContourId,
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
        dragStartPointRef,
        setPenMousePos,
        setIsPenNearFirstNode,
        dragStartContoursRef,
        dragCurrentContoursRef,
        isDraggingNodeRef,
        isDraggingContourRef,
        setParts,
        notify,
        finalizeRadicalBrushStroke,
        noteBrushTapContactSize,
        getBrushPreviewPoints,
        getCanvasCoords,
        snapToGuides,
      },
      e
    );
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    runRadicalPointerMove(
      {
        activePart,
        toolMode,
        eraserMode,
        eraserRadius,
        isEraserStraightMode,
        zoom,
        isStraightMode,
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
        setShapeCurrentPoint,
        setPan,
        setZoom,
        setParts,
        svgCanvasRef,
        zoomRef,
        panRef,
        panStartRef,
        isPanningRef,
        isPenDrawingRef,
        isDrawingStrokeRef,
        activeTouchesRef,
        touchPinchInitialDistRef,
        touchPinchInitialZoomRef,
        touchPinchInitialPanRef,
        touchPinchInitialMidpointRef,
        isDraggingNodeRef,
        isDraggingContourRef,
        selectedHandleTypeRef,
        selectedNodeIdRef,
        selectedContourIdRef,
        dragStartPointRef,
        dragStartContoursRef,
        dragCurrentContoursRef,
        eraserHoverPosRef,
        eraserStartPosRef,
        eraserStraightSessionRef,
        eraserStrokePointsRef,
        eraserCurrentContoursRef,
        isErasingRef,
        activeEraserSvgDRef,
        activeEraserPathRef,
        activeEraserGuideRef,
        brushStrokePointerIdRef,
        brushStrokePointsRef,
        brushFreehandPointsRef,
        wasBrushStraightModeRef,
        mouseSmoothSpeedRef,
        mouseSpeedAnchorRef,
        brushRafIdRef,
        activeBrushPathRef,
        activePenContourRef,
        penDragSessionRef,
        isPenDraggingHandleRef,
        shapeStartPointRef,
        shapeCurrentPointRef,
        schedulePanZoomCommit,
        getCanvasCoords,
        getCanvasCoordsFromClient,
        snapToGuides,
        noteBrushTapContactSize,
        getActiveBrushConfig,
        getBrushPreviewPoints,
      },
      e
    );
  };

 const buildPointerUpCancelContext = (): Parameters<typeof runRadicalPointerUp>[0] => ({
   activePart,
   toolMode,
   eraserMode,
   eraserRadius,
   isEraserStraightMode,
   isAutoUnionMode,
   zoom,
   activeTouchesRef,
   touchPinchInitialDistRef,
   isPanningRef,
   setIsPanning,
   isDraggingNodeRef,
   isDraggingContourRef,
   selectedHandleTypeRef,
   setActiveSnapLines,
   isErasingRef,
   eraserStartPosRef,
   eraserStraightSessionRef,
   eraserStrokePointsRef,
   eraserInitialContoursRef,
   eraserCurrentContoursRef,
   activeEraserSvgDRef,
   activeEraserPathRef,
   activeEraserGuideRef,
   dragStartContoursRef,
   dragCurrentContoursRef,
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
   isPenDrawingRef,
   brushRafIdRef,
   brushStrokePointsRef,
   brushFreehandPointsRef,
   wasBrushStraightModeRef,
   brushStrokeConfigRef,
   brushStrokePointerIdRef,
   brushTapContactSizeRef,
   mouseSpeedAnchorRef,
   activeBrushPathRef,
   shapeStartPointRef,
   shapeCurrentPointRef,
   setShapeStartPoint,
   setShapeCurrentPoint,
   setShapeDragModifiers,
   selectedContourIdRef,
   setSelectedContourId,
   setParts,
   setUndoStack,
   setRedoStack,
   commitPartChange,
   notify,
   flushPanZoomCommit,
   finalizeClosedPartPenContour,
   noteBrushTapContactSize,
   getActiveBrushConfig,
   getCanvasCoordsFromClient,
   finalizeRadicalBrushStroke,
   getShapeContours,
   onPointerCancel: handlePointerCancel,
 });

 const handlePointerCancel = (e: React.PointerEvent<SVGSVGElement>) => {
   runRadicalPointerCancel(buildPointerUpCancelContext(), e);
 };

 const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
   runRadicalPointerUp(buildPointerUpCancelContext(), e);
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
