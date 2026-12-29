import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  PathContour,
  Point,
  StrokePoint,
  ToolMode,
  ShapeType,
} from '../../types';
import { BrushStrokeConfig } from '../../hooks/useBrushDrawing';
import {
  calibrateStylusPressure,
  computeMouseSpeedPressure,
  blendStrokePressure,
  isRawNonStylusPressure,
  getBrushEventTimeStamp,
  getBrushContourPoints,
} from '../../utils/brush';
import { STORAGE_KEYS, getStorageItem } from '../../utils/storageKeys';
import { getPenCloseThreshold, PEN_CLOSE_MIN_NODES } from '../canvas/penMouseStore';
import {
  contoursToSvgPath,
  createShapeContoursFromPoints,
  isShapeToolMode,
  ShapeDragBuildOptions,
  eraseContoursAtPoint,
  generateStraightStrokePoints,
  snapToStraightAngle,
  transformContours,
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

 if (toolMode === 'pen') {
 const currentPenContour = activePenContourRef.current;
 const session = penDragSessionRef.current;
 let previewPos = e.altKey ? rawPos : pos;
 if (!isPenDraggingHandleRef.current) {
   if (e.shiftKey && currentPenContour && currentPenContour.nodes.length > 0) {
     const prevNode = currentPenContour.nodes[currentPenContour.nodes.length - 1];
     const dx = rawPos.x - prevNode.x;
     const dy = rawPos.y - prevNode.y;
     const dist = Math.hypot(dx, dy);
     if (dist > 0) {
       const angle = Math.atan2(dy, dx);
       const snappedAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
       previewPos = {
         x: Number((prevNode.x + dist * Math.cos(snappedAngle)).toFixed(2)),
         y: Number((prevNode.y + dist * Math.sin(snappedAngle)).toFixed(2)),
       };
     }
     if (activeSnapLines.x !== null || activeSnapLines.y !== null) {
       setActiveSnapLines({ x: null, y: null });
     }
   }
   let isNearFirst = Boolean(session?.isClosingPath);
   if (currentPenContour && currentPenContour.nodes.length >= PEN_CLOSE_MIN_NODES) {
     const firstNode = currentPenContour.nodes[0];
     const closeThresh = getPenCloseThreshold(zoom, e.pointerType);
     const distToFirst = e.shiftKey
       ? Math.hypot(previewPos.x - firstNode.x, previewPos.y - firstNode.y)
       : Math.min(
           Math.hypot(rawPos.x - firstNode.x, rawPos.y - firstNode.y),
           Math.hypot(previewPos.x - firstNode.x, previewPos.y - firstNode.y)
         );
     if (distToFirst <= closeThresh) {
       previewPos = { x: firstNode.x, y: firstNode.y };
       isNearFirst = true;
     }
   }
   setIsPenNearFirstNode(isNearFirst);
   if (!penMousePos || Math.hypot(penMousePos.x - previewPos.x, penMousePos.y - previewPos.y) > 0.5) {
     setPenMousePos(previewPos);
   }
 }
 }

 // Eraser continuous sweep while dragging
 if (isErasingRef.current && toolMode === 'eraser' && activePart) {
 const prev = eraserStrokePointsRef.current[eraserStrokePointsRef.current.length - 1] || pos;

 if (eraserMode === 'cut') {
 const shiftHeld = Boolean(e.shiftKey);
 const isStraight = isEraserStraightMode || shiftHeld;
 eraserStraightSessionRef.current = isStraight;
 if (isStraight) {
 const startPos = eraserStartPosRef.current || eraserStrokePointsRef.current[0] || prev;
 const endPos = shiftHeld
 ? (() => {
 const snapped = snapToStraightAngle(startPos.x, startPos.y, pos.x, pos.y);
 return { x: snapped.x, y: snapped.y };
 })()
 : pos;
 eraserStrokePointsRef.current = [startPos, endPos];
 const d = `M ${startPos.x} ${startPos.y} L ${endPos.x} ${endPos.y}`;
 activeEraserSvgDRef.current = d;
 if (activeEraserPathRef.current) {
 activeEraserPathRef.current.setAttribute('d', d);
 }
 if (activeEraserGuideRef.current) {
 activeEraserGuideRef.current.setAttribute('d', d);
 }
 } else {
 eraserStrokePointsRef.current.push(pos);
 const pts = eraserStrokePointsRef.current;
 let d = `M ${pts[0].x} ${pts[0].y}`;
 for (let i = 1; i < pts.length; i++) {
 d += ` L ${pts[i].x} ${pts[i].y}`;
 }
 activeEraserSvgDRef.current = d;
 if (activeEraserPathRef.current) {
 activeEraserPathRef.current.setAttribute('d', d);
 }
 if (activeEraserGuideRef.current) {
 activeEraserGuideRef.current.setAttribute('d', '');
 }
 }
 } else {
 eraserStrokePointsRef.current.push(pos);
 const sourceContours = eraserCurrentContoursRef.current || activePart.contours;
 const remaining = eraseContoursAtPoint(sourceContours, pos, eraserRadius, eraserMode, prev);
 if (remaining !== sourceContours) {
 setParts((prevParts) =>
 prevParts.map((p) => (p.id === activePart.id ? { ...p, contours: remaining } : p))
 );
 eraserCurrentContoursRef.current = remaining;
 }
 }
 return;
 }

 // Live Brush Stroke Engine
 if (isDrawingStrokeRef.current && toolMode === 'brush') {
 const strokePointerId = brushStrokePointerIdRef.current;
 if (strokePointerId !== null && typeof e.pointerId === 'number' && e.pointerId !== strokePointerId) {
 return;
 }
 noteBrushTapContactSize(e.width, e.height);
 const activeConfig = getActiveBrushConfig();
 const activePressureSensitivity = activeConfig.pressureSensitivity;

 if (e.shiftKey || isStraightMode) {
 wasBrushStraightModeRef.current = true;
 const originPts =
 brushFreehandPointsRef.current.length > 0
 ? brushFreehandPointsRef.current
 : brushStrokePointsRef.current;
 const p0 = originPts[originPts.length - 1] || { x: 0, y: 0 };
 const rawEnd = getCanvasCoordsFromClient(e.clientX, e.clientY);
 const snappedAngle = snapToStraightAngle(p0.x, p0.y, rawEnd.x, rawEnd.y);
 let endPt: Point = { x: snappedAngle.x, y: snappedAngle.y };
 if (!e.altKey && isSnapEnabled) {
 endPt = snapStudioPointToGuides(
 endPt,
 Math.max(7, Math.round(12 / Math.max(0.1, zoom || 1))),
 { isSnapEnabled, showGrid, gridSize }
 ).point;
 }
 const evTime = getBrushEventTimeStamp(e.timeStamp);
 const isPen = e.pointerType === 'pen';
 let pres = 0.5;
 if (activePressureSensitivity === 'off') {
 pres = 0.5;
 } else if (isPen) {
 const rawPres = calibrateStylusPressure(typeof e.pressure === 'number' ? e.pressure : 0);
 pres = blendStrokePressure(e.pointerType, activePressureSensitivity, rawPres, p0.pressure);
 } else {
 const p0Time = typeof p0.time === 'number' ? p0.time : evTime;
 const dt = evTime - p0Time;
 const ds = Math.hypot(endPt.x - p0.x, endPt.y - p0.y) * (zoom || 1);
 if (dt >= 8 && ds > 0) {
 const { smoothSpeed, rawPressure } = computeMouseSpeedPressure(dt, ds, mouseSmoothSpeedRef.current);
 mouseSmoothSpeedRef.current = smoothSpeed;
 mouseSpeedAnchorRef.current = { x: endPt.x, y: endPt.y, time: evTime };
 pres = blendStrokePressure(e.pointerType, activePressureSensitivity, rawPressure, p0.pressure);
 } else if (typeof p0.pressure === 'number') {
 pres = p0.pressure;
 }
 }
 const pEnd: StrokePoint = {
 x: endPt.x,
 y: endPt.y,
 pressure: pres,
 time: evTime,
 pointerType: e.pointerType,
 };
 const straightPts = generateStraightStrokePoints(p0, pEnd);
 brushStrokePointsRef.current =
 brushFreehandPointsRef.current.length > 1
 ? [...brushFreehandPointsRef.current, ...straightPts.slice(1)]
 : straightPts;
 } else {
 if (wasBrushStraightModeRef.current) {
 wasBrushStraightModeRef.current = false;
 if (brushStrokePointsRef.current.length > 0) {
 brushFreehandPointsRef.current = [...brushStrokePointsRef.current];
 } else if (brushFreehandPointsRef.current.length > 0) {
 brushStrokePointsRef.current = [...brushFreehandPointsRef.current];
 }
 }
 const native = e.nativeEvent as PointerEvent & { getCoalescedEvents?: () => PointerEvent[] };
 const rawEvents = typeof native?.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : null;
 const events = rawEvents && rawEvents.length > 0 ? rawEvents : [e];

 for (const evt of events) {
 noteBrushTapContactSize(evt.width, evt.height);
 const lastPt = brushStrokePointsRef.current[brushStrokePointsRef.current.length - 1];
 let rawPos = getCanvasCoordsFromClient(evt.clientX, evt.clientY);
 const pointerType = evt.pointerType || e.pointerType;
 const evTime = getBrushEventTimeStamp(evt.timeStamp);

 if ((pointerType === 'mouse' || pointerType === 'touch') && lastPt) {
 rawPos = {
 x: rawPos.x * 0.75 + lastPt.x * 0.25,
 y: rawPos.y * 0.75 + lastPt.y * 0.25,
 };
 }

 if (lastPt) {
 const dx = rawPos.x - lastPt.x;
 const dy = rawPos.y - lastPt.y;
 const minSampleDist = 1.5 / (zoom || 1);
 if (dx * dx + dy * dy < minSampleDist * minSampleDist) {
 if (pointerType === 'pen' && activePressureSensitivity !== 'off') {
 const rawPres = calibrateStylusPressure(typeof evt.pressure === 'number' ? evt.pressure : 0);
 const blendedPres = blendStrokePressure(pointerType, activePressureSensitivity, rawPres, lastPt.pressure);
 if (Math.abs(blendedPres - (lastPt.pressure ?? 0.5)) >= 0.03) {
 lastPt.pressure = blendedPres;
 lastPt.time = evTime;
 }
 }
 continue;
 }
 }

 let p: number;
 if (activePressureSensitivity === 'off') {
 p = 0.5;
 } else if (pointerType === 'pen') {
 const rawPres = calibrateStylusPressure(typeof evt.pressure === 'number' ? evt.pressure : 0);
 p = blendStrokePressure(pointerType, activePressureSensitivity, rawPres, lastPt?.pressure);
 } else if (isRawNonStylusPressure(pointerType, evt.pressure)) {
 p = blendStrokePressure(pointerType, activePressureSensitivity, evt.pressure, lastPt?.pressure);
 } else {
 const anchor =
 mouseSpeedAnchorRef.current ||
 (lastPt ? { x: lastPt.x, y: lastPt.y, time: lastPt.time ?? evTime } : null);
 if (anchor) {
 const dt = evTime - anchor.time;
 if (dt >= 8) {
 const dsScreen = Math.hypot(rawPos.x - anchor.x, rawPos.y - anchor.y) * (zoom || 1);
 const { smoothSpeed, rawPressure } = computeMouseSpeedPressure(
 dt,
 dsScreen,
 mouseSmoothSpeedRef.current
 );
 mouseSmoothSpeedRef.current = smoothSpeed;
 mouseSpeedAnchorRef.current = { x: rawPos.x, y: rawPos.y, time: evTime };
 p = blendStrokePressure(pointerType, activePressureSensitivity, rawPressure, lastPt?.pressure);
 } else {
 p = typeof lastPt?.pressure === 'number' ? lastPt.pressure : 0.55;
 }
 } else {
 mouseSpeedAnchorRef.current = { x: rawPos.x, y: rawPos.y, time: evTime };
 p = typeof lastPt?.pressure === 'number' ? lastPt.pressure : 0.55;
 }
 }
 const ptItem: StrokePoint = {
 x: rawPos.x,
 y: rawPos.y,
 pressure: p,
 time: evTime,
 pointerType,
 };
 brushStrokePointsRef.current.push(ptItem);
 brushFreehandPointsRef.current.push(ptItem);
 }
 }

 // RAF Throttled DOM path update for maximum frame rate
 if (!brushRafIdRef.current) {
 brushRafIdRef.current = requestAnimationFrame(() => {
 brushRafIdRef.current = null;
 if (brushStrokePointsRef.current.length >= 2 && activeBrushPathRef.current) {
 const sampledPoints = getBrushPreviewPoints(brushStrokePointsRef.current);
 const contour = buildRadicalBrushContour(sampledPoints, getActiveBrushConfig());
 if (contour && contour.nodes.length >= 3) {
 activeBrushPathRef.current.setAttribute('d', contoursToSvgPath([contour]));
 }
 }
 });
 }
 return;
 }

 // Pen Tool Hover and Dragging Handle
 if (toolMode === 'pen') {
 const currentPenContour = activePenContourRef.current;
 const session = penDragSessionRef.current;
 if (session?.isClosingPath) {
 setIsPenNearFirstNode(true);
 }

 if (isPenDraggingHandleRef.current && session && currentPenContour) {
 let dx = rawPos.x - session.startPos.x;
 let dy = rawPos.y - session.startPos.y;
 const dist = Math.hypot(dx, dy);
 const retractThreshold = 3 / Math.max(0.1, zoom);
 if (dist > retractThreshold) {
 session.isDraggingHandle = true;
 session.isHandleCollapsed = false;
 setIsPenDraggingHandle(true);
 if (e.altKey) {
 session.hasBrokenHandleSymmetry = true;
 }
 if (e.shiftKey) {
 const angle = Math.atan2(dy, dx);
 const snappedAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
 dx = dist * Math.cos(snappedAngle);
 dy = dist * Math.sin(snappedAngle);
 }
 const handleOut: Point = {
 x: Number((session.startPos.x + dx).toFixed(2)),
 y: Number((session.startPos.y + dy).toFixed(2)),
 };
 const oppositeHandle: Point = {
 x: Number((session.startPos.x - dx).toFixed(2)),
 y: Number((session.startPos.y - dy).toFixed(2)),
 };
 const isAlt = e.altKey;
 const updatedNodes = currentPenContour.nodes.map((node) => {
 if (node.id !== session.nodeId) return node;
 if (session.isClosingPath) {
 const keepExistingOut = isAlt && session.originalStartNode;
 return {
 ...node,
 type: isAlt ? ('corner' as const) : ('smooth' as const),
 handleIn: oppositeHandle,
 handleOut: keepExistingOut ? (session.originalStartNode!.handleOut ?? null) : handleOut,
 };
 }
 if (session.isReEditingLast) {
 return {
 ...node,
 type: 'corner' as const,
 handleOut,
 handleIn: session.lockedHandleIn ?? null,
 };
 }
 if (!isAlt && !session.hasBrokenHandleSymmetry) {
 session.lockedHandleIn = oppositeHandle;
 }
 const isCornerType = isAlt || Boolean(session.hasBrokenHandleSymmetry);
 return {
 ...node,
 type: isCornerType ? ('corner' as const) : ('smooth' as const),
 handleOut,
 handleIn: isCornerType ? (session.lockedHandleIn ?? null) : oppositeHandle,
 };
 });
 const updatedPenContour = {
 ...currentPenContour,
 nodes: updatedNodes,
 };
 activePenContourRef.current = updatedPenContour;
 setActivePenContour(updatedPenContour);
 } else if (session.isDraggingHandle) {
 session.isHandleCollapsed = true;
 setIsPenDraggingHandle(false);
 const updatedNodes = currentPenContour.nodes.map((node) => {
 if (node.id !== session.nodeId) return node;
 if (session.isClosingPath && session.originalStartNode) {
 return { ...session.originalStartNode };
 }
 if (session.isReEditingLast) {
 return {
 ...node,
 type: 'corner' as const,
 handleOut: null,
 handleIn: session.lockedHandleIn ?? null,
 };
 }
 return {
 ...node,
 type: 'corner' as const,
 handleOut: null,
 handleIn: session.hasBrokenHandleSymmetry ? (session.lockedHandleIn ?? null) : null,
 };
 });
 const updatedPenContour = {
 ...currentPenContour,
 nodes: updatedNodes,
 };
 activePenContourRef.current = updatedPenContour;
 setActivePenContour(updatedPenContour);
 }
 }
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

 // Dragging handle or node in Select mode
 if (isDraggingNodeRef.current && selectedNodeIdRef.current && selectedContourIdRef.current && activePart) {
 const roundTenth = (v: number) => Math.round(v * 10) / 10;
 const targetContourId = selectedContourIdRef.current;
 const targetNodeId = selectedNodeIdRef.current;
 const handleType = selectedHandleTypeRef.current;
 const movePos = e.altKey ? rawPos : pos;
 const totalDx = movePos.x - dragStartPointRef.current.x;
 const totalDy = movePos.y - dragStartPointRef.current.y;
 const roundedHandlePos = { x: roundTenth(rawPos.x), y: roundTenth(rawPos.y) };

 const sourceContours = dragStartContoursRef.current || activePart.contours;
 const updated = sourceContours.map((contour) => {
 if (contour.id !== targetContourId) return contour;
 return {
 ...contour,
 spiroMeta: undefined,
 nodes: contour.nodes.map((node) => {
 if (node.id !== targetNodeId) return node;

 if (handleType === 'handleIn') {
 let nextHandleIn = roundedHandlePos;
 if (e.shiftKey) {
 const sdx = nextHandleIn.x - node.x;
 const sdy = nextHandleIn.y - node.y;
 const dist = Math.hypot(sdx, sdy);
 if (dist > 0.01) {
 const snapAngle = Math.round(Math.atan2(sdy, sdx) / (Math.PI / 4)) * (Math.PI / 4);
 nextHandleIn = {
 x: roundTenth(node.x + Math.cos(snapAngle) * dist),
 y: roundTenth(node.y + Math.sin(snapAngle) * dist),
 };
 }
 }
 if (e.altKey) {
 return { ...node, type: 'corner' as const, handleIn: nextHandleIn };
 }
 let nextHandleOut = node.handleOut;
 if ((node.type === 'smooth' || node.type === 'symmetric') && node.handleOut) {
 const hdx = nextHandleIn.x - node.x;
 const hdy = nextHandleIn.y - node.y;
 const lenIn = Math.hypot(hdx, hdy);
 if (lenIn > 0.01) {
 const lenOut =
 node.type === 'symmetric'
 ? lenIn
 : Math.hypot(node.handleOut.x - node.x, node.handleOut.y - node.y);
 const angleOut = Math.atan2(hdy, hdx) + Math.PI;
 nextHandleOut = {
 x: roundTenth(node.x + Math.cos(angleOut) * lenOut),
 y: roundTenth(node.y + Math.sin(angleOut) * lenOut),
 };
 }
 }
 return { ...node, handleIn: nextHandleIn, handleOut: nextHandleOut };
 }

 if (handleType === 'handleOut') {
 let nextHandleOut = roundedHandlePos;
 if (e.shiftKey) {
 const sdx = nextHandleOut.x - node.x;
 const sdy = nextHandleOut.y - node.y;
 const dist = Math.hypot(sdx, sdy);
 if (dist > 0.01) {
 const snapAngle = Math.round(Math.atan2(sdy, sdx) / (Math.PI / 4)) * (Math.PI / 4);
 nextHandleOut = {
 x: roundTenth(node.x + Math.cos(snapAngle) * dist),
 y: roundTenth(node.y + Math.sin(snapAngle) * dist),
 };
 }
 }
 if (e.altKey) {
 return { ...node, type: 'corner' as const, handleOut: nextHandleOut };
 }
 let nextHandleIn = node.handleIn;
 if ((node.type === 'smooth' || node.type === 'symmetric') && node.handleIn) {
 const hdx = nextHandleOut.x - node.x;
 const hdy = nextHandleOut.y - node.y;
 const lenOut = Math.hypot(hdx, hdy);
 if (lenOut > 0.01) {
 const lenIn =
 node.type === 'symmetric'
 ? lenOut
 : Math.hypot(node.handleIn.x - node.x, node.handleIn.y - node.y);
 const angleIn = Math.atan2(hdy, hdx) + Math.PI;
 nextHandleIn = {
 x: roundTenth(node.x + Math.cos(angleIn) * lenIn),
 y: roundTenth(node.y + Math.sin(angleIn) * lenIn),
 };
 }
 }
 return { ...node, handleIn: nextHandleIn, handleOut: nextHandleOut };
 }

 // Dragging node anchor point itself from initial drag-start geometry
 return {
 ...node,
 x: roundTenth(node.x + totalDx),
 y: roundTenth(node.y + totalDy),
 handleIn: node.handleIn
 ? { x: roundTenth(node.handleIn.x + totalDx), y: roundTenth(node.handleIn.y + totalDy) }
 : null,
 handleOut: node.handleOut
 ? { x: roundTenth(node.handleOut.x + totalDx), y: roundTenth(node.handleOut.y + totalDy) }
 : null,
 };
 }),
 };
 });

 dragCurrentContoursRef.current = updated;
 setParts((prev) =>
 prev.map((p) => (p.id === activePart.id ? { ...p, contours: updated } : p))
 );
 return;
 }

 // Dragging whole selected contour
 if (isDraggingContourRef.current && activePart && (selectedContourIdRef.current || isMoveAllPart)) {
 const dx = pos.x - dragStartPointRef.current.x;
 const dy = pos.y - dragStartPointRef.current.y;
 const targetContourId = selectedContourIdRef.current;

 const sourceContours = dragCurrentContoursRef.current || activePart.contours;
 const updated = sourceContours.map((contour) => {
 if (!isMoveAllPart && contour.id !== targetContourId) return contour;
 return transformContours([contour], (p) => ({ x: p.x + dx, y: p.y + dy }))[0];
 });

 dragCurrentContoursRef.current = updated;
 dragStartPointRef.current = pos;
 setParts((prev) =>
 prev.map((p) => (p.id === activePart.id ? { ...p, contours: updated } : p))
 );
 return;
 }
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
