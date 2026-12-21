import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  CustomPart,
  PathContour,
  Point,
  StrokePoint,
  ToolMode,
  BrushStyle,
  PressureCurveConfig,
  PenPresetInfo,
  UserPenPreset,
  ShapeType,
  BezierNode,
} from '../../types';
import { buildBrushContour, BrushStrokeConfig } from '../../hooks/useBrushDrawing';
import {
  calibrateStylusPressure,
  computeMouseSpeedPressure,
  blendStrokePressure,
  getBrushEventTimeStamp,
} from '../../utils/brush';
import { STORAGE_KEYS, getStorageItem } from '../../utils/storageKeys';
import { DEFAULT_GRID_SIZE } from '../../utils/gridDefaults';
import { getPenCloseThreshold, PEN_CLOSE_MIN_NODES } from '../canvas/penMouseStore';
import {
  generateId,
  contoursToSvgPath,
  createShapeContoursFromPoints,
  isShapeToolMode,
  ShapeDragBuildOptions,
  unionContours,
  normalizeGlyphContoursWinding,
  isPointNearContour,
  eraseContoursAtPoint,
  subtractEraserStrokeFromContours,
  expandStrokeContours,
  getContoursBoundingBox,
  snapToStraightAngle,
  transformContours,
} from '../../utils/path';

export const RADICAL_MIN_ZOOM = 0.15;
export const RADICAL_MAX_ZOOM = 5.0;

export interface UseRadicalCanvasProps {
  activePart: CustomPart | null;
  commitPartChange: (contours: PathContour[]) => void;
  toolMode: ToolMode;
  setToolMode: (mode: ToolMode) => void;
  brushStyle: BrushStyle;
  brushWidth: number;
  isStraightMode: boolean;
  pressureSensitivity: 'high' | 'normal' | 'low' | 'off';
  // H1: the remaining brush settings shared with the main canvas. They
  // are fed into buildBrushContour together with the fields above, so
  // the studio draws the same outline as the main canvas for the same
  // brush. All are optional so existing callers keep working.
  pressureCurve?: PressureCurveConfig | null;
  smoothingIntensity?: number;
  autoSmoothBrush?: boolean;
  smoothStrength?: 'light' | 'standard' | 'strong' | 'mild';
  activePenPreset?: PenPresetInfo | UserPenPreset | null;
  eraserMode: 'stroke' | 'cut' | 'node';
  eraserRadius: number;
  isEraserStraightMode?: boolean;
  isAutoUnionMode: boolean;
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  zoom: number;
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  pan: Point;
  setPan: React.Dispatch<React.SetStateAction<Point>>;
  isSpacePressed: boolean;
  selectedNodeId: string | null;
  setSelectedNodeId: (id: string | null) => void;
  selectedContourId: string | null;
  setSelectedContourId: (id: string | null) => void;
  activeSnapLines: { x: number | null; y: number | null };
  setActiveSnapLines: React.Dispatch<React.SetStateAction<{ x: number | null; y: number | null }>>;
  setParts: React.Dispatch<React.SetStateAction<CustomPart[]>>;
  isSnapEnabled: boolean;
  showGrid: boolean;
  /** Grid interval in studio space; the main canvas gridSize (M22). */
  gridSize?: number;
  setUndoStack: React.Dispatch<React.SetStateAction<PathContour[][]>>;
  setRedoStack: React.Dispatch<React.SetStateAction<PathContour[][]>>;
}

/**
 * H1: the radical studio builds brush outlines with the same function
 * the main canvas uses (`buildBrushContour` in useBrushDrawing), so the
 * same brush settings (pen preset, effective smoothing, pressure curve)
 * produce the same outline in both places. Previously the studio called
 * `strokePointsToOutline` directly with a fixed smoothing of 62, no
 * pressure curve and no pen preset, so the same pen drew differently.
 */
export function buildRadicalBrushContour(pts: StrokePoint[], cfg: BrushStrokeConfig): PathContour {
  return buildBrushContour(pts, cfg);
}

export interface StudioSnapOptions {
  isSnapEnabled: boolean;
  showGrid: boolean;
  /** Grid snap interval in studio space; the main canvas gridSize (M22). */
  gridSize?: number;
}

/**
 * Magnetic guide & grid snapping for the radical studio (M22, L19).
 * Single implementation shared by the studio canvas; the duplicate in
 * useRadicalStudioState was deleted.
 *
 * - Key lines are fixed in the 1000x1000 studio space.
 * - Grid snapping uses the main canvas gridSize (default 50) and is
 *   center-aligned like the main canvas (`getNearestCenterAlignedGrid`
 *   in src/utils/snap/snapOperations.ts, center origin 500): the
 *   nearest grid line is `round((pos - 500) / step) * step + 500`.
 *   The old origin-aligned `round(pos / 25) * 25` disagreed with the
 *   main canvas whenever the grid size did not divide 500.
 * - Grid snapping only applies when the grid is shown (as before).
 */
export function snapStudioPointToGuides(
  pos: Point,
  snapDist = 12,
  options: StudioSnapOptions
): { point: Point; snapX: number | null; snapY: number | null } {
  const { isSnapEnabled, showGrid } = options;
  const gridSize =
    typeof options.gridSize === 'number' &&
    Number.isFinite(options.gridSize) &&
    options.gridSize > 0
      ? options.gridSize
      : DEFAULT_GRID_SIZE;
  if (!isSnapEnabled) {
    return { point: pos, snapX: null, snapY: null };
  }

  const keyXLines = [500, 460, 540, 333, 667];
  const keyYLines = [500, 380, 620, 333, 667];

  let snappedX = pos.x;
  let activeSnapX: number | null = null;
  let minDistX = snapDist;

  for (const lx of keyXLines) {
    const d = Math.abs(pos.x - lx);
    if (d < minDistX) {
      minDistX = d;
      snappedX = lx;
      activeSnapX = lx;
    }
  }

  if (activeSnapX === null && showGrid) {
    const gridX = Math.round((pos.x - 500) / gridSize) * gridSize + 500;
    if (Math.abs(pos.x - gridX) < snapDist) {
      snappedX = gridX;
      activeSnapX = gridX;
    }
  }

  let snappedY = pos.y;
  let activeSnapY: number | null = null;
  let minDistY = snapDist;

  for (const ly of keyYLines) {
    const d = Math.abs(pos.y - ly);
    if (d < minDistY) {
      minDistY = d;
      snappedY = ly;
      activeSnapY = ly;
    }
  }

  if (activeSnapY === null && showGrid) {
    const gridY = Math.round((pos.y - 500) / gridSize) * gridSize + 500;
    if (Math.abs(pos.y - gridY) < snapDist) {
      snappedY = gridY;
      activeSnapY = gridY;
    }
  }

  return {
    point: { x: snappedX, y: snappedY },
    snapX: activeSnapX,
    snapY: activeSnapY,
  };
}

export function useRadicalCanvas({
  activePart,
  commitPartChange,
  toolMode,
  setToolMode,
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
  const brushStrokePointsRef = useRef<StrokePoint[]>([]);
  const activeBrushPathRef = useRef<SVGPathElement>(null);
  const brushRafIdRef = useRef<number | null>(null);
  const mouseSmoothSpeedRef = useRef<number>(0.5);
  const mouseSpeedAnchorRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const isPenDraggingHandleRef = useRef<boolean>(false);
  const [isPenDraggingHandle, setIsPenDraggingHandle] = useState<boolean>(false);
  const penDragSessionRef = useRef<{
    startPos: Point;
    nodeId: string;
    isDraggingHandle: boolean;
    isClosingPath?: boolean;
    isReEditingLast?: boolean;
    lockedHandleIn?: Point | null;
    originalStartNode?: BezierNode;
    hadHandleOutBeforeReEdit?: boolean;
  } | null>(null);
  const [isPenNearFirstNode, setIsPenNearFirstNode] = useState<boolean>(false);

  const selectedNodeIdRef = useRef<string | null>(selectedNodeId);
  selectedNodeIdRef.current = selectedNodeId;
  const selectedContourIdRef = useRef<string | null>(selectedContourId);
  selectedContourIdRef.current = selectedContourId;

  const getBrushPreviewPoints = useCallback((points: StrokePoint[], maxPoints = 180): StrokePoint[] => {
    if (points.length <= 2) return points;
    const stride = Math.max(1, Math.ceil(points.length / maxPoints));
    const sampled = points.filter((_, index) => index === 0 || index === points.length - 1 || index % stride === 0);
    return sampled.length >= 2 ? sampled : [points[0], points[points.length - 1]];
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
  const [penCapStyle, setPenCapStyle] = useState<'round' | 'butt' | 'square'>(() => {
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

  // Cancel pending brush animation frame on unmount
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

  // Clean up transient gesture & drawing states on tool switch or active part change
  useEffect(() => {
    const currentPartId = activePart?.id ?? null;
    const toolChanged = prevToolModeRef.current !== toolMode;
    const partChanged = prevPartIdRef.current !== currentPartId;
    if (!toolChanged && !partChanged) return;
    prevToolModeRef.current = toolMode;
    prevPartIdRef.current = currentPartId;

    if (brushRafIdRef.current !== null) {
      cancelAnimationFrame(brushRafIdRef.current);
      brushRafIdRef.current = null;
    }

    isDrawingStrokeRef.current = false;
    brushStrokePointsRef.current = [];
    mouseSpeedAnchorRef.current = null;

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
 let dx = e.deltaX;
 let dy = e.deltaY;
 if (e.deltaMode === 1) {
 dx *= 20;
 dy *= 20;
 } else if (e.deltaMode === 2) {
 dx *= 400;
 dy *= 400;
 }

 if (e.ctrlKey || e.metaKey) {
 if (dy === 0) return;
 const rawFactor = Math.pow(1.12, -dy / 100);
 const zoomFactor = Math.max(0.5, Math.min(2.0, rawFactor));
 const safeZoom = Number.isFinite(zoomRef.current) && zoomRef.current > 0 ? zoomRef.current : 1;
 const newZoom = Math.max(RADICAL_MIN_ZOOM, Math.min(RADICAL_MAX_ZOOM, safeZoom * zoomFactor));
 if (!svgCanvasRef.current) return;
 const rect = svgCanvasRef.current.getBoundingClientRect();
 const mouseX = e.clientX - rect.left;
 const mouseY = e.clientY - rect.top;
 const prevPan = panRef.current;
 const nextPan = {
 x: mouseX - (mouseX - prevPan.x) * (newZoom / safeZoom),
 y: mouseY - (mouseY - prevPan.y) * (newZoom / safeZoom),
 };
 panRef.current = nextPan;
 zoomRef.current = newZoom;
 setPan(nextPan);
 setZoom(newZoom);
 return;
 }

 if (isSpacePressed || e.shiftKey || Math.abs(dx) > Math.abs(dy)) {
 setPan((prev) => {
 const next = {
 x: prev.x - (e.shiftKey ? dy : dx),
 y: prev.y - (e.shiftKey ? 0 : dy),
 };
 panRef.current = next;
 return next;
 });
 return;
 }

 setPan((prev) => {
 const next = {
 x: prev.x - dx,
 y: prev.y - dy,
 };
 panRef.current = next;
 return next;
 });
 };

  // Pointer event handlers on Part Canvas
  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!activePart) return;
    if (typeof e.button === 'number' && e.button !== 0 && e.button !== 1) return;

 // Multi-touch tracking for pinch-to-zoom and two-finger pan
 if (e.pointerType === 'touch') {
 activeTouchesRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
 if (activeTouchesRef.current.size >= 2) {
 const pts = Array.from(activeTouchesRef.current.values()) as { x: number; y: number }[];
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
 } catch {}

 const pos = getCanvasCoords(e);

 // Hand tool / Middle click pan / Space key pan
 if (toolMode === 'hand' || e.button === 1 || isSpacePressed) {
 isPanningRef.current = true;
 setIsPanning(true);
 const nextPanStart = { x: e.clientX - panRef.current.x, y: e.clientY - panRef.current.y };
 panStartRef.current = nextPanStart;
      return;
    }

    if (typeof e.button === 'number' && e.button !== 0) {
      return;
    }

 // Brush Tool
 if (toolMode === 'brush') {
 const isPen = e.pointerType === 'pen';
 let initialPressure = 0.5;
 if (pressureSensitivity === 'off') {
 initialPressure = 0.5;
 } else if (isPen) {
 initialPressure = calibrateStylusPressure(e.pressure && e.pressure > 0 ? e.pressure : 0.15);
 } else if (typeof e.pressure === 'number' && e.pressure > 0 && e.pressure !== 0.5) {
 initialPressure = e.pressure;
 } else {
 initialPressure = 0.55;
 }
 mouseSmoothSpeedRef.current = 0.5;
 const eventTime = getBrushEventTimeStamp(e.timeStamp);
 mouseSpeedAnchorRef.current = { x: pos.x, y: pos.y, time: eventTime };
 const firstPt: StrokePoint = {
 x: pos.x,
 y: pos.y,
 pressure: initialPressure,
 time: eventTime,
 pointerType: e.pointerType,
 };
 brushStrokePointsRef.current = [firstPt];
 isDrawingStrokeRef.current = true;
 if (activeBrushPathRef.current) {
 activeBrushPathRef.current.setAttribute('d', '');
 }
 return;
 }

  // Shape Tools
  if (isShapeToolMode(toolMode)) {
    const startSnap = e.altKey
      ? pos
      : snapToGuides(pos, Math.max(7, Math.round(12 / Math.max(0.1, zoom)))).point;
    selectedContourIdRef.current = null;
    setSelectedContourId(null);
    selectedNodeIdRef.current = null;
    setSelectedNodeId(null);
    shapeStartPointRef.current = startSnap;
    shapeCurrentPointRef.current = startSnap;
    setShapeStartPoint(startSnap);
    setShapeCurrentPoint(startSnap);
    setShapeDragModifiers({ shiftKey: Boolean(e.shiftKey), altKey: Boolean(e.altKey) });
    return;
  }

 // Eraser Tool with pointer capture & live modes
 if (toolMode === 'eraser') {
 isErasingRef.current = true;
 eraserStartPosRef.current = pos;
 eraserStraightSessionRef.current = eraserMode === 'cut' && (isEraserStraightMode || Boolean(e.shiftKey));
 eraserStrokePointsRef.current = [pos];
 eraserInitialContoursRef.current = JSON.parse(JSON.stringify(activePart.contours));
 eraserCurrentContoursRef.current = activePart.contours;
 setEraserHoverPos(pos);

 if (eraserMode === 'cut') {
 const d = `M ${pos.x} ${pos.y} L ${pos.x + 0.1} ${pos.y}`;
 activeEraserSvgDRef.current = d;
 if (activeEraserPathRef.current) {
 activeEraserPathRef.current.setAttribute('d', d);
 }
 if (activeEraserGuideRef.current) {
 activeEraserGuideRef.current.setAttribute('d', eraserStraightSessionRef.current ? d : '');
 }
 } else {
 const sourceContours = eraserCurrentContoursRef.current || activePart.contours;
 const remaining = eraseContoursAtPoint(sourceContours, pos, eraserRadius, eraserMode);
 if (remaining !== sourceContours) {
 eraserCurrentContoursRef.current = remaining;
 setParts((prevParts) =>
 prevParts.map((p) => (p.id === activePart.id ? { ...p, contours: remaining } : p))
 );
 }
 }
 return;
 }

 // Pen Tool
 if (toolMode === 'pen') {
 const currentPenContour = activePenContourRef.current;
 let penPos = e.altKey ? pos : snapToGuides(pos).point;

 if (e.shiftKey && currentPenContour && currentPenContour.nodes.length > 0) {
 const prevNode = currentPenContour.nodes[currentPenContour.nodes.length - 1];
 const dx = pos.x - prevNode.x;
 const dy = pos.y - prevNode.y;
 const dist = Math.hypot(dx, dy);
 if (dist > 0) {
 const angle = Math.atan2(dy, dx);
 const snappedAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
 penPos = {
 x: Number((prevNode.x + dist * Math.cos(snappedAngle)).toFixed(2)),
 y: Number((prevNode.y + dist * Math.sin(snappedAngle)).toFixed(2)),
 };
 }
 }

 if (!currentPenContour || currentPenContour.nodes.length === 0) {
 const newNode: BezierNode = {
 id: generateId(),
 x: penPos.x,
 y: penPos.y,
 handleIn: null,
 handleOut: null,
 type: 'corner',
 };
 const createdContour: PathContour = {
 id: generateId(),
 closed: false,
 nodes: [newNode],
 };
 activePenContourRef.current = createdContour;
 setActivePenContour(createdContour);
 selectedNodeIdRef.current = newNode.id;
 setSelectedNodeId(newNode.id);
 isPenDraggingHandleRef.current = true;
 setIsPenDraggingHandle(false);
 penDragSessionRef.current = {
 startPos: penPos,
 nodeId: newNode.id,
 isDraggingHandle: false,
 lockedHandleIn: null,
 };
 dragStartPointRef.current = penPos;
 setPenMousePos(penPos);
 } else {
 // Check if clicking near first node to close contour
 const firstNode = currentPenContour.nodes[0];
 const closeThresh = getPenCloseThreshold(zoom, e.pointerType);
 const distToFirst = Math.min(
 Math.hypot(penPos.x - firstNode.x, penPos.y - firstNode.y),
 Math.hypot(pos.x - firstNode.x, pos.y - firstNode.y)
 );

 if (distToFirst <= closeThresh && currentPenContour.nodes.length >= 2) {
 if (currentPenContour.nodes.length < PEN_CLOSE_MIN_NODES) {
 notify('パスを閉じるには3点以上が必要です', 'info');
 return;
 }
 const startAnchor = { x: firstNode.x, y: firstNode.y };
 selectedNodeIdRef.current = firstNode.id;
 setSelectedNodeId(firstNode.id);
 isPenDraggingHandleRef.current = true;
 setIsPenDraggingHandle(false);
 penDragSessionRef.current = {
 startPos: startAnchor,
 nodeId: firstNode.id,
 isDraggingHandle: false,
 isClosingPath: true,
 lockedHandleIn: firstNode.handleIn ?? null,
 originalStartNode: firstNode,
 };
 dragStartPointRef.current = startAnchor;
 setPenMousePos(startAnchor);
 setIsPenNearFirstNode(true);
 } else {
 const lastNode = currentPenContour.nodes[currentPenContour.nodes.length - 1];
 const reEditThresh = (e.pointerType === 'touch' ? 18 : 12) / Math.max(0.1, zoom);
 const distToLast = Math.min(
 Math.hypot(penPos.x - lastNode.x, penPos.y - lastNode.y),
 Math.hypot(pos.x - lastNode.x, pos.y - lastNode.y)
 );

 if (distToLast <= reEditThresh) {
 const lastAnchor = { x: lastNode.x, y: lastNode.y };
 selectedNodeIdRef.current = lastNode.id;
 setSelectedNodeId(lastNode.id);
 isPenDraggingHandleRef.current = true;
 setIsPenDraggingHandle(false);
 penDragSessionRef.current = {
 startPos: lastAnchor,
 nodeId: lastNode.id,
 isDraggingHandle: false,
 isReEditingLast: true,
 lockedHandleIn: lastNode.handleIn ?? null,
 hadHandleOutBeforeReEdit: Boolean(lastNode.handleOut),
 };
 dragStartPointRef.current = lastAnchor;
 setPenMousePos(lastAnchor);
 } else {
 const newNode: BezierNode = {
 id: generateId(),
 x: penPos.x,
 y: penPos.y,
 handleIn: null,
 handleOut: null,
 type: 'corner',
 };
 const updatedPenContour: PathContour = {
 ...currentPenContour,
 nodes: [...currentPenContour.nodes, newNode],
 };
 activePenContourRef.current = updatedPenContour;
 setActivePenContour(updatedPenContour);
 selectedNodeIdRef.current = newNode.id;
 setSelectedNodeId(newNode.id);
 isPenDraggingHandleRef.current = true;
 setIsPenDraggingHandle(false);
 penDragSessionRef.current = {
 startPos: penPos,
 nodeId: newNode.id,
 isDraggingHandle: false,
 lockedHandleIn: null,
 };
 dragStartPointRef.current = penPos;
 setPenMousePos(penPos);
 }
 }
 }
 return;
 }

 // Select Tool
 if (toolMode === 'select') {
 const initialContours = JSON.parse(JSON.stringify(activePart.contours)) as PathContour[];
 dragStartContoursRef.current = initialContours;
 dragCurrentContoursRef.current = initialContours;
 if (isMoveAllPart) {
 selectedHandleTypeRef.current = null;
 isDraggingContourRef.current = true;
 dragStartPointRef.current = pos;
 return;
 }
 const hitRadius = Math.max(12, 16 / zoom);

 // 1. Check Handle Hits on currently selected node first
 if (selectedNodeIdRef.current && selectedContourIdRef.current) {
 const targetContour = activePart.contours.find((c) => c.id === selectedContourIdRef.current);
 const targetNode = targetContour?.nodes.find((n) => n.id === selectedNodeIdRef.current);
 if (targetNode) {
 if (targetNode.handleIn) {
 const dIn = Math.hypot(pos.x - targetNode.handleIn.x, pos.y - targetNode.handleIn.y);
 if (dIn < hitRadius) {
 selectedHandleTypeRef.current = 'handleIn';
 isDraggingNodeRef.current = true;
 dragStartPointRef.current = pos;
 return;
 }
 }
 if (targetNode.handleOut) {
 const dOut = Math.hypot(pos.x - targetNode.handleOut.x, pos.y - targetNode.handleOut.y);
 if (dOut < hitRadius) {
 selectedHandleTypeRef.current = 'handleOut';
 isDraggingNodeRef.current = true;
 dragStartPointRef.current = pos;
 return;
 }
 }
 }
 }

 // 2. Check node hits
 let foundNode = false;
 for (const contour of activePart.contours) {
 for (const node of contour.nodes) {
 const distNode = Math.hypot(pos.x - node.x, pos.y - node.y);
 if (distNode < hitRadius) {
 selectedContourIdRef.current = contour.id;
 setSelectedContourId(contour.id);
 selectedNodeIdRef.current = node.id;
 setSelectedNodeId(node.id);
 selectedHandleTypeRef.current = 'node';
 isDraggingNodeRef.current = true;
 dragStartPointRef.current = pos;
 foundNode = true;
 break;
 }
 }
 if (foundNode) break;
 }

 // 3. Check contour hits (Proximity to stroke segments for accurate selection)
 if (!foundNode) {
 const contourHitThreshold = Math.max(16, 24 / zoom);
 let clickedContour = activePart.contours.find((contour) =>
 isPointNearContour(pos, contour, contourHitThreshold)
 );

 // Fallback: AABB check for filled interior of closed shapes
 if (!clickedContour) {
 clickedContour = activePart.contours.find((contour) => {
 const bbox = getContoursBoundingBox([contour]);
 return (
 pos.x >= bbox.minX &&
 pos.x <= bbox.maxX &&
 pos.y >= bbox.minY &&
 pos.y <= bbox.maxY
 );
 });
 }

 if (clickedContour) {
 selectedContourIdRef.current = clickedContour.id;
 setSelectedContourId(clickedContour.id);
 selectedNodeIdRef.current = null;
 setSelectedNodeId(null);
 isDraggingContourRef.current = true;
 dragStartPointRef.current = pos;
 } else {
 selectedContourIdRef.current = null;
 setSelectedContourId(null);
 selectedNodeIdRef.current = null;
 setSelectedNodeId(null);
 }
 selectedHandleTypeRef.current = null;
 }
 }
 };

 const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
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
 setPan({
 x: e.clientX - panStartRef.current.x,
 y: e.clientY - panStartRef.current.y,
 });
 return;
 }

 const rawPos = getCanvasCoords(e);
 const snapped = snapToGuides(rawPos, Math.max(7, Math.round(12 / Math.max(0.1, zoom))));

 if (isDraggingNodeRef.current || isDraggingContourRef.current || toolMode === 'pen' || shapeStartPointRef.current) {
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
 setEraserHoverPos(pos);
 }

 if (toolMode === 'pen') {
 const currentPenContour = activePenContourRef.current;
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
   if (currentPenContour && currentPenContour.nodes.length >= 2) {
     const firstNode = currentPenContour.nodes[0];
     const closeThresh = getPenCloseThreshold(zoom, e.pointerType);
     if (
       Math.hypot(rawPos.x - firstNode.x, rawPos.y - firstNode.y) <= closeThresh ||
       Math.hypot(previewPos.x - firstNode.x, previewPos.y - firstNode.y) <= closeThresh
     ) {
       previewPos = { x: firstNode.x, y: firstNode.y };
     }
   }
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
 const native = e.nativeEvent as PointerEvent & { getCoalescedEvents?: () => PointerEvent[] };
 const rawEvents = typeof native?.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : null;
 const events = rawEvents && rawEvents.length > 0 ? rawEvents : [e];
 
 for (const evt of events) {
 const lastPt = brushStrokePointsRef.current[brushStrokePointsRef.current.length - 1];
 let rawPos = getCanvasCoordsFromClient(evt.clientX, evt.clientY);
 const pointerType = evt.pointerType || e.pointerType;
 const evTime = getBrushEventTimeStamp(evt.timeStamp);

 if (pointerType === 'mouse' && lastPt) {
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
 continue;
 }
 }

 let p = 0.5;
 if (pressureSensitivity === 'off') {
 p = 0.5;
 } else if (pointerType === 'pen') {
 const rawPres = calibrateStylusPressure(typeof evt.pressure === 'number' ? evt.pressure : 0);
 p = blendStrokePressure(pointerType, pressureSensitivity, rawPres, lastPt?.pressure);
 } else if (typeof evt.pressure === 'number' && evt.pressure > 0 && evt.pressure !== 0.5) {
 p = blendStrokePressure(pointerType, pressureSensitivity, evt.pressure, lastPt?.pressure);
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
 p = blendStrokePressure(pointerType, pressureSensitivity, rawPressure, lastPt?.pressure);
 } else {
 p = typeof lastPt?.pressure === 'number' ? lastPt.pressure : 0.55;
 }
 } else {
 mouseSpeedAnchorRef.current = { x: rawPos.x, y: rawPos.y, time: evTime };
 p = typeof lastPt?.pressure === 'number' ? lastPt.pressure : 0.55;
 }
 }
 brushStrokePointsRef.current.push({
 x: rawPos.x,
 y: rawPos.y,
 pressure: p,
 time: evTime,
 pointerType,
 });
 }

 // Capture shiftKey synchronously before entering rAF
 const shiftHeld = e.shiftKey;

 // RAF Throttled DOM path update for maximum frame rate
 if (!brushRafIdRef.current) {
 brushRafIdRef.current = requestAnimationFrame(() => {
 brushRafIdRef.current = null;
 if (brushStrokePointsRef.current.length >= 2 && activeBrushPathRef.current) {
 const sampledPoints = getBrushPreviewPoints(brushStrokePointsRef.current);
 const pts = isStraightMode || shiftHeld
 ? [
 brushStrokePointsRef.current[0],
 brushStrokePointsRef.current[brushStrokePointsRef.current.length - 1],
 ]
 : sampledPoints;
 const contour = buildRadicalBrushContour(pts, {
   brushWidth,
   brushStyle,
   pressureSensitivity,
   pressureCurve,
   smoothingIntensity,
   autoSmoothBrush,
   smoothStrength,
   activePenPreset,
 });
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
 const closeThresh = getPenCloseThreshold(zoom, e.pointerType);
 if (currentPenContour && currentPenContour.nodes.length >= 2) {
 const firstNode = currentPenContour.nodes[0];
 const dist = Math.hypot(rawPos.x - firstNode.x, rawPos.y - firstNode.y);
 setIsPenNearFirstNode(Boolean(session?.isClosingPath) || dist <= closeThresh);
 } else {
 setIsPenNearFirstNode(false);
 }

 if (isPenDraggingHandleRef.current && session && currentPenContour) {
 let dx = rawPos.x - session.startPos.x;
 let dy = rawPos.y - session.startPos.y;
 const dist = Math.hypot(dx, dy);
 if (dist > 3 / Math.max(0.1, zoom)) {
 session.isDraggingHandle = true;
 setIsPenDraggingHandle(true);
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
 const keepExistingOut = isAlt && session.originalStartNode?.handleOut;
 return {
 ...node,
 type: isAlt ? ('corner' as const) : ('smooth' as const),
 handleIn: oppositeHandle,
 handleOut: keepExistingOut ? session.originalStartNode!.handleOut! : handleOut,
 };
 }
 if (session.isReEditingLast) {
 return {
 ...node,
 type: session.lockedHandleIn ? ('corner' as const) : ('smooth' as const),
 handleOut,
 handleIn: session.lockedHandleIn ?? null,
 };
 }
 if (!isAlt) {
 session.lockedHandleIn = oppositeHandle;
 }
 return {
 ...node,
 type: isAlt ? ('corner' as const) : ('smooth' as const),
 handleOut,
 handleIn: isAlt ? (session.lockedHandleIn ?? null) : oppositeHandle,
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
 const dx = pos.x - dragStartPointRef.current.x;
 const dy = pos.y - dragStartPointRef.current.y;
 const targetContourId = selectedContourIdRef.current;
 const targetNodeId = selectedNodeIdRef.current;
 const handleType = selectedHandleTypeRef.current;

 const sourceContours = dragCurrentContoursRef.current || activePart.contours;
 const updated = sourceContours.map((contour) => {
 if (contour.id !== targetContourId) return contour;
 return {
 ...contour,
 spiroMeta: undefined,
 nodes: contour.nodes.map((node) => {
 if (node.id !== targetNodeId) return node;

 if (handleType === 'handleIn') {
 const newHandleIn = { x: pos.x, y: pos.y };
 let newHandleOut = node.handleOut;
 if ((node.type === 'smooth' || node.type === 'symmetric') && node.handleOut) {
 const lenIn = Math.hypot(newHandleIn.x - node.x, newHandleIn.y - node.y);
 const lenOut =
 node.type === 'symmetric'
 ? lenIn
 : Math.hypot(node.handleOut.x - node.x, node.handleOut.y - node.y);
 const angleIn = Math.atan2(newHandleIn.y - node.y, newHandleIn.x - node.x);
 const angleOut = angleIn + Math.PI;
 newHandleOut = {
 x: Math.round(node.x + Math.cos(angleOut) * lenOut),
 y: Math.round(node.y + Math.sin(angleOut) * lenOut),
 };
 }
 return { ...node, handleIn: newHandleIn, handleOut: newHandleOut };
 }

 if (handleType === 'handleOut') {
 const newHandleOut = { x: pos.x, y: pos.y };
 let newHandleIn = node.handleIn;
 if ((node.type === 'smooth' || node.type === 'symmetric') && node.handleIn) {
 const lenOut = Math.hypot(newHandleOut.x - node.x, newHandleOut.y - node.y);
 const lenIn =
 node.type === 'symmetric'
 ? lenOut
 : Math.hypot(node.handleIn.x - node.x, node.handleIn.y - node.y);
 const angleOut = Math.atan2(newHandleOut.y - node.y, newHandleOut.x - node.x);
 const angleIn = angleOut + Math.PI;
 newHandleIn = {
 x: Math.round(node.x + Math.cos(angleIn) * lenIn),
 y: Math.round(node.y + Math.sin(angleIn) * lenIn),
 };
 }
 return { ...node, handleIn: newHandleIn, handleOut: newHandleOut };
 }

 // Dragging node anchor point itself
 return {
 ...node,
 x: node.x + dx,
 y: node.y + dy,
 handleIn: node.handleIn
 ? { x: node.handleIn.x + dx, y: node.handleIn.y + dy }
 : null,
 handleOut: node.handleOut
 ? { x: node.handleOut.x + dx, y: node.handleOut.y + dy }
 : null,
 };
 }),
 };
 });

 dragCurrentContoursRef.current = updated;
 dragStartPointRef.current = pos;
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

 const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
  // Pointer cancellation must discard the in-progress gesture instead of
  // committing a shape, eraser stroke, or drag as if it completed normally.
  if (e.type === 'pointercancel') {
    handlePointerCancel(e);
    return;
  }

  if (e.pointerType === 'touch') {
    activeTouchesRef.current.delete(e.pointerId);
    if (activeTouchesRef.current.size < 2) {
      touchPinchInitialDistRef.current = null;
    }
  }

  isPanningRef.current = false;
  setIsPanning(false);
  isDraggingNodeRef.current = false;
  isDraggingContourRef.current = false;
  selectedHandleTypeRef.current = null;
  setActiveSnapLines({ x: null, y: null });
  try {
    (e.currentTarget as Element).releasePointerCapture?.(e.pointerId);
  } catch {}

 // Finalize Eraser Tool
 if (isErasingRef.current && toolMode === 'eraser') {
 const usedStraight = eraserStraightSessionRef.current || isEraserStraightMode;
 isErasingRef.current = false;
 eraserStartPosRef.current = null;
 eraserStraightSessionRef.current = false;
 activeEraserSvgDRef.current = '';
 if (activeEraserPathRef.current) {
 activeEraserPathRef.current.setAttribute('d', '');
 }
 if (activeEraserGuideRef.current) {
 activeEraserGuideRef.current.setAttribute('d', '');
 }

 if (eraserMode === 'cut' && eraserStrokePointsRef.current.length > 0 && activePart) {
 const rawPts = eraserStrokePointsRef.current;
 eraserStrokePointsRef.current = [];
 const hasDragSegment =
 rawPts.length >= 2 &&
 Math.hypot(rawPts[rawPts.length - 1].x - rawPts[0].x, rawPts[rawPts.length - 1].y - rawPts[0].y) >= 1;
 const pts = rawPts.length === 1
 ? [rawPts[0], { x: rawPts[0].x + 0.1, y: rawPts[0].y + 0.1 }]
 : rawPts;
 const capStyle = usedStraight && hasDragSegment ? 'butt' : 'round';
 const updated = subtractEraserStrokeFromContours(activePart.contours, pts, eraserRadius, capStyle);
 if (updated !== activePart.contours) {
 commitPartChange(updated);
 notify(usedStraight && hasDragSegment ? '直線でパスを切断・削り取りました' : 'パスを削り・分割しました', 'info');
 }
 } else {
 eraserStrokePointsRef.current = [];
 const initialContours = eraserInitialContoursRef.current;
 const currentContours = eraserCurrentContoursRef.current;
 if (initialContours && currentContours && JSON.stringify(initialContours) !== JSON.stringify(currentContours)) {
 setUndoStack((prev) => [...prev.slice(-25), initialContours]);
 setRedoStack([]);
 setParts((prevParts) =>
   prevParts.map((p) =>
     p.id === activePart?.id
       ? { ...p, contours: currentContours, updatedAt: Date.now() }
       : p
   )
 );
 }
 }
 eraserInitialContoursRef.current = null;
 eraserCurrentContoursRef.current = null;
 return;
 }

 // Record undo state if a node or contour drag occurred in select mode
 if (dragStartContoursRef.current && dragCurrentContoursRef.current && activePart) {
 const startContours = dragStartContoursRef.current;
 const finalContours = dragCurrentContoursRef.current;
 const startJson = JSON.stringify(startContours);
 const currentJson = JSON.stringify(finalContours);
 if (startJson !== currentJson) {
 setUndoStack((prev) => [...prev.slice(-25), startContours]);
 setRedoStack([]);
 setParts((prevParts) =>
   prevParts.map((p) =>
     p.id === activePart.id
       ? { ...p, contours: finalContours, updatedAt: Date.now() }
       : p
   )
 );
 }
 dragStartContoursRef.current = null;
 dragCurrentContoursRef.current = null;
 }

 // Finalize Pen dragging
 if (toolMode === 'pen') {
 const session = penDragSessionRef.current;
 const currentPenContour = activePenContourRef.current;
 isPenDraggingHandleRef.current = false;
 setIsPenDraggingHandle(false);
 penDragSessionRef.current = null;
 if (session && currentPenContour && activePart) {
 if (session.isClosingPath && currentPenContour.nodes.length < PEN_CLOSE_MIN_NODES) {
 notify('パスを閉じるには3点以上が必要です', 'info');
 } else if (session.isClosingPath && currentPenContour.nodes.length >= PEN_CLOSE_MIN_NODES) {
 const nodes = [...currentPenContour.nodes];
 const startNode =
 !session.isDraggingHandle && session.originalStartNode
 ? { ...session.originalStartNode }
 : { ...nodes[0] };
 const lastIdx = nodes.length - 1;
 const lastNode = nodes[lastIdx];
 if (
 !session.isDraggingHandle &&
 startNode.handleOut &&
 !startNode.handleIn &&
 (startNode.type === 'smooth' || startNode.type === 'symmetric')
 ) {
 const hdx = startNode.handleOut.x - startNode.x;
 const hdy = startNode.handleOut.y - startNode.y;
 nodes[0] = {
 ...startNode,
 handleIn: {
 x: Number((startNode.x - hdx).toFixed(2)),
 y: Number((startNode.y - hdy).toFixed(2)),
 },
 };
 } else {
 nodes[0] = startNode;
 }
 if (
 lastIdx > 0 &&
 lastNode.handleIn &&
 !lastNode.handleOut &&
 (lastNode.type === 'smooth' || lastNode.type === 'symmetric')
 ) {
 const ldx = lastNode.x - lastNode.handleIn.x;
 const ldy = lastNode.y - lastNode.handleIn.y;
 nodes[lastIdx] = {
 ...lastNode,
 handleOut: {
 x: Number((lastNode.x + ldx).toFixed(2)),
 y: Number((lastNode.y + ldy).toFixed(2)),
 },
 };
 }
 const finishedContour: PathContour = {
 ...currentPenContour,
 closed: true,
 nodes,
 };
 commitPartChange([...activePart.contours, finishedContour]);
 activePenContourRef.current = null;
 setActivePenContour(null);
 selectedContourIdRef.current = finishedContour.id;
 setSelectedContourId(finishedContour.id);
 selectedNodeIdRef.current = null;
 setSelectedNodeId(null);
 setIsPenNearFirstNode(false);
 notify('パスを閉じました', 'success');
 } else if (session.isReEditingLast && !session.isDraggingHandle && session.hadHandleOutBeforeReEdit) {
 const updatedNodes = currentPenContour.nodes.map((node) =>
 node.id === session.nodeId
 ? { ...node, type: 'corner' as const, handleOut: null }
 : node
 );
 const updatedContour = { ...currentPenContour, nodes: updatedNodes };
 activePenContourRef.current = updatedContour;
 setActivePenContour(updatedContour);
 notify('次セグメントを直線（角）に切替', 'info');
 }
 }
 return;
 }

 if (!activePart) return;

 // Finalize Brush
 if (isDrawingStrokeRef.current && toolMode === 'brush') {
 if (brushRafIdRef.current !== null) {
 cancelAnimationFrame(brushRafIdRef.current);
 brushRafIdRef.current = null;
 }
 if (brushStrokePointsRef.current.length >= 2) {
 const finalPoints = isStraightMode || e.shiftKey
 ? [
 brushStrokePointsRef.current[0],
 brushStrokePointsRef.current[brushStrokePointsRef.current.length - 1],
 ]
 : brushStrokePointsRef.current;
 const rawContour = buildRadicalBrushContour(finalPoints, {
 brushWidth,
 brushStyle,
 pressureSensitivity,
 pressureCurve,
 smoothingIntensity,
 autoSmoothBrush,
 smoothStrength,
 activePenPreset,
 });
 if (rawContour && rawContour.nodes.length >= 3) {
 let strokeContour = rawContour;
 try {
 const selfMerged = unionContours([strokeContour], 1.2, true);
 if (selfMerged && selfMerged.length === 1) {
 strokeContour = selfMerged[0];
 } else if (selfMerged && selfMerged.length > 1) {
 let finalContours = normalizeGlyphContoursWinding([...activePart.contours, ...selfMerged]);
 if (isAutoUnionMode && activePart.contours.length > 0) {
 try {
 const unioned = unionContours([...activePart.contours, ...selfMerged]);
 if (unioned && unioned.length > 0) {
 finalContours = normalizeGlyphContoursWinding(unioned);
 }
 } catch {
 // fallback to un-unioned contours
 }
 }
 commitPartChange(finalContours);
 isDrawingStrokeRef.current = false;
 brushStrokePointsRef.current = [];
 mouseSpeedAnchorRef.current = null;
 if (activeBrushPathRef.current) {
 activeBrushPathRef.current.setAttribute('d', '');
 }
 return;
 }
 } catch {
 // ignore
 }

 if (isAutoUnionMode && activePart.contours.length > 0) {
 try {
 const unioned = unionContours([...activePart.contours, strokeContour]);
 if (unioned && unioned.length > 0) {
 commitPartChange(normalizeGlyphContoursWinding(unioned));
 } else {
 commitPartChange([...activePart.contours, strokeContour]);
 }
 } catch {
 commitPartChange([...activePart.contours, strokeContour]);
 }
 } else {
 commitPartChange(normalizeGlyphContoursWinding([...activePart.contours, strokeContour]));
 }
 }
 }
 isDrawingStrokeRef.current = false;
 brushStrokePointsRef.current = [];
 mouseSpeedAnchorRef.current = null;
 if (activeBrushPathRef.current) {
 activeBrushPathRef.current.setAttribute('d', '');
 }
 return;
 }

  // Finalize Shape
  const startPt = shapeStartPointRef.current;
  const currPt = shapeCurrentPointRef.current;
  if (isShapeToolMode(toolMode) && startPt && currPt) {
    const dist = Math.hypot(
      currPt.x - startPt.x,
      currPt.y - startPt.y
    );
    const isClickCreate = dist < 10 / (zoom || 1);
    const p1 = isClickCreate
      ? toolMode === 'line'
        ? { x: startPt.x - 120, y: startPt.y }
        : { x: startPt.x - 120, y: startPt.y - 120 }
      : startPt;
    const p2 = isClickCreate
      ? toolMode === 'line'
        ? { x: startPt.x + 120, y: startPt.y }
        : { x: startPt.x + 120, y: startPt.y + 120 }
      : currPt;

    const newShapeContours = getShapeContours(toolMode, p1, p2, {
      shiftKey: Boolean(e.shiftKey),
      altKey: Boolean(e.altKey),
      ignoreCenterMode: isClickCreate,
    });
    if (isAutoUnionMode && activePart.contours.length > 0) {
      try {
        const unioned = unionContours([...activePart.contours, ...newShapeContours]);
        if (unioned && unioned.length > 0) {
          commitPartChange(normalizeGlyphContoursWinding(unioned));
        } else {
          commitPartChange([...activePart.contours, ...newShapeContours]);
        }
      } catch {
        commitPartChange([...activePart.contours, ...newShapeContours]);
      }
    } else {
      commitPartChange([...activePart.contours, ...newShapeContours]);
    }
    const nextSelectedId = newShapeContours[0]?.id || null;
    selectedContourIdRef.current = nextSelectedId;
    setSelectedContourId(nextSelectedId);
    shapeStartPointRef.current = null;
    shapeCurrentPointRef.current = null;
    setShapeStartPoint(null);
    setShapeCurrentPoint(null);
    setShapeDragModifiers({ shiftKey: false, altKey: false });
    setActiveSnapLines({ x: null, y: null });
  }
  };

 const handlePointerCancel = (e: React.PointerEvent<SVGSVGElement>) => {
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
   isPanningRef.current = false;
   setIsPanning(false);
   isPenDraggingHandleRef.current = false;
   setIsPenDraggingHandle(false);
   penDragSessionRef.current = null;
   isDrawingStrokeRef.current = false;
   brushStrokePointsRef.current = [];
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
 };

 // Pen Tool actions in Radical Studio
 const handleUndoPartPenNode = () => {
 if (!activePenContour) return;
 if (activePenContour.nodes.length <= 1) {
 setActivePenContour(null);
 setSelectedNodeId(null);
 } else {
 const remaining = activePenContour.nodes.slice(0, -1);
 setActivePenContour({
 ...activePenContour,
 nodes: remaining,
 });
 setSelectedNodeId(remaining[remaining.length - 1].id);
 }
 };

 const handleResetPartPenContour = () => {
 setActivePenContour(null);
 setSelectedNodeId(null);
 };

 const handleFinishPartPenContour = (closed: boolean = false, customWidth?: number) => {
 if (!activePenContour || activePenContour.nodes.length < 2 || !activePart) return;
 setShowPenStrokeMenu(false);
 const targetWidth = customWidth ?? penStrokeWidth;

 if (!closed) {
 try {
 const rawContour: PathContour = {
 ...activePenContour,
 closed: false,
 };
 const expanded = expandStrokeContours([rawContour], targetWidth, penCapStyle);
 if (expanded && expanded.length > 0) {
 let resultContours = expanded;
 if (isAutoUnionMode && activePart.contours.length > 0) {
 try {
 const unioned = unionContours([...activePart.contours, ...expanded]);
 if (unioned && unioned.length > 0) {
 commitPartChange(normalizeGlyphContoursWinding(unioned));
 setActivePenContour(null);
 setSelectedContourId(null);
 return;
 }
 } catch {}
 }
 commitPartChange([...activePart.contours, ...resultContours]);
 setActivePenContour(null);
 setSelectedContourId(resultContours[0].id);
 return;
 }
 notify('ストロークの輪郭化に失敗したため、開いたパスのまま追加しました', 'warning');
 } catch (err) {
 console.warn('Part stroke expansion fallback:', err);
 notify('ストロークの輪郭化に失敗したため、開いたパスのまま追加しました', 'warning');
 }
 }

 const finished: PathContour = {
 ...activePenContour,
 closed,
 };
 if (isAutoUnionMode && activePart.contours.length > 0 && closed) {
 try {
 const unioned = unionContours([...activePart.contours, finished]);
 if (unioned && unioned.length > 0) {
 commitPartChange(normalizeGlyphContoursWinding(unioned));
 setActivePenContour(null);
 setSelectedContourId(null);
 return;
 }
 } catch {
 // fallback
 }
 }
 commitPartChange([...activePart.contours, finished]);
 setActivePenContour(null);
 setSelectedContourId(finished.id);
 };

 const handlePartPenHudPointerDown = (e: React.PointerEvent) => {
 e.stopPropagation();
 e.preventDefault();
 isDraggingPenHudRef.current = true;
 const target = e.currentTarget as HTMLElement;
 try {
 target.setPointerCapture?.(e.pointerId);
 } catch {
 // ignore
 }

 const containerRect = canvasContainerRef.current?.getBoundingClientRect();
 const currentLeft =
 penHudPos?.x ??
 (containerRect ? Math.max(16, (containerRect.width - 340) / 2) : 40);
 const currentTop = penHudPos?.y ?? 20;

 penHudDragOffsetRef.current = {
 x: e.clientX - currentLeft,
 y: e.clientY - currentTop,
 };
 };

 const handlePartPenHudPointerMove = (e: React.PointerEvent) => {
 if (!isDraggingPenHudRef.current) return;
 e.stopPropagation();
 e.preventDefault();
 if (!canvasContainerRef.current) return;

 const containerRect = canvasContainerRef.current.getBoundingClientRect();
 let newX = e.clientX - penHudDragOffsetRef.current.x;
 let newY = e.clientY - penHudDragOffsetRef.current.y;

 const hudWidth = containerRect.width < 640 ? 300 : 260;
 newX = Math.max(8, Math.min(containerRect.width - hudWidth, newX));
 newY = Math.max(8, Math.min(containerRect.height - 44, newY));

 setPenHudPos({ x: newX, y: newY });
 };

 const handlePartPenHudPointerUp = (e: React.PointerEvent) => {
 if (isDraggingPenHudRef.current) {
 isDraggingPenHudRef.current = false;
 try {
 (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
 } catch {
 // ignore
 }
 }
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
