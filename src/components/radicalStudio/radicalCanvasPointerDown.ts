import type React from 'react';
import type {
  BezierNode,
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
import {
  calibrateStylusPressure,
  isRawNonStylusPressure,
  getBrushEventTimeStamp,
} from '../../utils/brush';
import { getPenCloseThreshold, PEN_CLOSE_MIN_NODES } from '../canvas/penMouseStore';
import {
  contoursToSvgPath,
  eraseContoursAtPoint,
  generateId,
  generateStraightStrokePoints,
  getContoursBoundingBox,
  isPointNearContour,
  isShapeToolMode,
} from '../../utils/path';
import { cloneContours } from '../../utils/customParts';
import { buildRadicalBrushContour } from './radicalCanvasHelpers';
import type { PenDragSession } from './radicalPenActions';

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

  // Brush Tool
  if (toolMode === 'brush') {
    const snapConfig: BrushStrokeConfig = {
      brushWidth,
      brushStyle,
      pressureSensitivity,
      pressureCurve,
      smoothingIntensity,
      autoSmoothBrush,
      smoothStrength,
      autoUnionBrush: isAutoUnionMode,
      activePenPreset,
    };
    brushStrokeConfigRef.current = snapConfig;
    brushStrokePointerIdRef.current = typeof e.pointerId === 'number' ? e.pointerId : null;
    brushStrokeStartTimeRef.current =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();
    brushStrokeStartPosRef.current = { x: pos.x, y: pos.y };
    brushTapContactSizeRef.current = undefined;
    noteBrushTapContactSize(e.width, e.height);
    wasBrushStraightModeRef.current = false;

    const isPen = e.pointerType === 'pen';
    let initialPressure: number;
    if (pressureSensitivity === 'off') {
      initialPressure = 0.5;
    } else if (isPen) {
      initialPressure = calibrateStylusPressure(typeof e.pressure === 'number' ? e.pressure : 0);
    } else if (isRawNonStylusPressure(e.pointerType, e.pressure)) {
      initialPressure = e.pressure;
    } else {
      initialPressure = 0.55;
    }
    mouseSmoothSpeedRef.current = 0.5;
    const eventTime = getBrushEventTimeStamp(e.timeStamp);
    mouseSpeedAnchorRef.current = { x: pos.x, y: pos.y, time: eventTime };

    if (e.shiftKey && lastBrushPointRef.current && Date.now() - lastBrushPointRef.current.time < 120000) {
      const pPrev: StrokePoint = {
        x: lastBrushPointRef.current.x,
        y: lastBrushPointRef.current.y,
        pressure: initialPressure,
        time: eventTime - 50,
        pointerType: e.pointerType,
      };
      const pCurr: StrokePoint = {
        x: pos.x,
        y: pos.y,
        pressure: initialPressure,
        time: eventTime,
        pointerType: e.pointerType,
      };
      const straightPts = generateStraightStrokePoints(pPrev, pCurr);
      brushStrokePointsRef.current = straightPts;
      brushFreehandPointsRef.current = straightPts;
      isDrawingStrokeRef.current = true;
      if (activeBrushPathRef.current) {
        const contour = buildRadicalBrushContour(getBrushPreviewPoints(straightPts), snapConfig);
        activeBrushPathRef.current.setAttribute('d', contoursToSvgPath([contour]));
      }
    } else {
      const firstPt: StrokePoint = {
        x: pos.x,
        y: pos.y,
        pressure: initialPressure,
        time: eventTime,
        pointerType: e.pointerType,
      };
      brushStrokePointsRef.current = [firstPt];
      brushFreehandPointsRef.current = [firstPt];
      isDrawingStrokeRef.current = true;
      if (activeBrushPathRef.current) {
        activeBrushPathRef.current.setAttribute('d', '');
      }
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
    eraserInitialContoursRef.current = cloneContours(activePart.contours);
    eraserCurrentContoursRef.current = activePart.contours;
    eraserHoverPosRef.current = pos;
    setEraserHoverPos(pos);

    if (eraserMode === 'cut') {
      const d = `M ${pos.x} ${pos.y} L ${pos.x + 0.1} ${pos.y}`;
      activeEraserSvgDRef.current = d;
      if (activeEraserPathRef.current) {
        activeEraserPathRef.current.setAttribute('d', d);
        activeEraserPathRef.current.setAttribute('stroke-linecap', eraserStraightSessionRef.current ? 'butt' : 'round');
        activeEraserPathRef.current.setAttribute('stroke-linejoin', eraserStraightSessionRef.current ? 'miter' : 'round');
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
    const preContourSnapshot = currentPenContour ? { ...currentPenContour, nodes: [...currentPenContour.nodes] } : null;
    const safeZoom = Math.max(0.1, zoom);
    const snapDist = Math.max(7, Math.round(12 / safeZoom));
    let penPos = e.altKey ? pos : snapToGuides(pos, snapDist).point;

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
        preContourSnapshot,
      };
      dragStartPointRef.current = penPos;
      setPenMousePos(penPos);
    } else {
      const firstNode = currentPenContour.nodes[0];
      const closeThresh = getPenCloseThreshold(zoom, e.pointerType);
      const distToFirst = e.shiftKey
        ? Math.hypot(penPos.x - firstNode.x, penPos.y - firstNode.y)
        : Math.min(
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
          preContourSnapshot,
        };
        dragStartPointRef.current = startAnchor;
        setPenMousePos(startAnchor);
        setIsPenNearFirstNode(true);
      } else {
        const lastNode = currentPenContour.nodes[currentPenContour.nodes.length - 1];
        const reEditThresh = (e.pointerType === 'touch' ? 18 : 12) / safeZoom;
        const directAnchorHitThresh = (e.pointerType === 'touch' ? 10 : 6) / safeZoom;
        const effectiveReEditThresh = lastNode.handleOut ? reEditThresh : directAnchorHitThresh;
        const distToLast = Math.min(
          Math.hypot(penPos.x - lastNode.x, penPos.y - lastNode.y),
          Math.hypot(pos.x - lastNode.x, pos.y - lastNode.y)
        );

        if (distToLast <= effectiveReEditThresh) {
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
            preContourSnapshot,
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
            preContourSnapshot,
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
    const initialContours = cloneContours(activePart.contours);
    dragStartContoursRef.current = initialContours;
    dragCurrentContoursRef.current = initialContours;
    if (isMoveAllPart) {
      selectedHandleTypeRef.current = null;
      isDraggingContourRef.current = true;
      dragStartPointRef.current = pos;
      return;
    }
    const safeZoom = Math.max(0.1, zoom);
    const hitRadius = (e.pointerType === 'touch' ? 24 : 16) / safeZoom;

    // 1. Check Handle Hits on all nodes of the selected contour (prioritizing selectedNodeId first)
    if (selectedContourIdRef.current) {
      const targetContour = activePart.contours.find((c) => c.id === selectedContourIdRef.current);
      if (targetContour) {
        const orderedNodes = selectedNodeIdRef.current
          ? [
              ...targetContour.nodes.filter((n) => n.id === selectedNodeIdRef.current),
              ...targetContour.nodes.filter((n) => n.id !== selectedNodeIdRef.current),
            ]
          : targetContour.nodes;
        for (const targetNode of orderedNodes) {
          if (targetNode.handleIn) {
            const dIn = Math.hypot(pos.x - targetNode.handleIn.x, pos.y - targetNode.handleIn.y);
            if (dIn < hitRadius) {
              selectedNodeIdRef.current = targetNode.id;
              setSelectedNodeId(targetNode.id);
              selectedHandleTypeRef.current = 'handleIn';
              isDraggingNodeRef.current = true;
              dragStartPointRef.current = pos;
              return;
            }
          }
          if (targetNode.handleOut) {
            const dOut = Math.hypot(pos.x - targetNode.handleOut.x, pos.y - targetNode.handleOut.y);
            if (dOut < hitRadius) {
              selectedNodeIdRef.current = targetNode.id;
              setSelectedNodeId(targetNode.id);
              selectedHandleTypeRef.current = 'handleOut';
              isDraggingNodeRef.current = true;
              dragStartPointRef.current = pos;
              return;
            }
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
}
