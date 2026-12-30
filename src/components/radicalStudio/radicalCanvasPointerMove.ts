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
  calibrateStylusPressure,
  computeMouseSpeedPressure,
  blendStrokePressure,
  isRawNonStylusPressure,
  getBrushEventTimeStamp,
} from '../../utils/brush';
import { getPenCloseThreshold, PEN_CLOSE_MIN_NODES } from '../canvas/penMouseStore';
import {
  contoursToSvgPath,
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
import type { PenDragSession } from './radicalPenActions';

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
              const snappedEnd = snapToStraightAngle(startPos.x, startPos.y, pos.x, pos.y);
              return { x: snappedEnd.x, y: snappedEnd.y };
            })()
          : pos;
        eraserStrokePointsRef.current = [startPos, endPos];
        const d = `M ${startPos.x} ${startPos.y} L ${endPos.x} ${endPos.y}`;
        activeEraserSvgDRef.current = d;
        if (activeEraserPathRef.current) {
          activeEraserPathRef.current.setAttribute('d', d);
          activeEraserPathRef.current.setAttribute('stroke-linecap', 'butt');
          activeEraserPathRef.current.setAttribute('stroke-linejoin', 'miter');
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
          activeEraserPathRef.current.setAttribute('stroke-linecap', 'round');
          activeEraserPathRef.current.setAttribute('stroke-linejoin', 'round');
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
        let nextRawPos = getCanvasCoordsFromClient(evt.clientX, evt.clientY);
        const pointerType = evt.pointerType || e.pointerType;
        const evTime = getBrushEventTimeStamp(evt.timeStamp);

        if ((pointerType === 'mouse' || pointerType === 'touch') && lastPt) {
          nextRawPos = {
            x: nextRawPos.x * 0.75 + lastPt.x * 0.25,
            y: nextRawPos.y * 0.75 + lastPt.y * 0.25,
          };
        }

        if (lastPt) {
          const dx = nextRawPos.x - lastPt.x;
          const dy = nextRawPos.y - lastPt.y;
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
              const dsScreen = Math.hypot(nextRawPos.x - anchor.x, nextRawPos.y - anchor.y) * (zoom || 1);
              const { smoothSpeed, rawPressure } = computeMouseSpeedPressure(
                dt,
                dsScreen,
                mouseSmoothSpeedRef.current
              );
              mouseSmoothSpeedRef.current = smoothSpeed;
              mouseSpeedAnchorRef.current = { x: nextRawPos.x, y: nextRawPos.y, time: evTime };
              p = blendStrokePressure(pointerType, activePressureSensitivity, rawPressure, lastPt?.pressure);
            } else {
              p = typeof lastPt?.pressure === 'number' ? lastPt.pressure : 0.55;
            }
          } else {
            mouseSpeedAnchorRef.current = { x: nextRawPos.x, y: nextRawPos.y, time: evTime };
            p = typeof lastPt?.pressure === 'number' ? lastPt.pressure : 0.55;
          }
        }
        const ptItem: StrokePoint = {
          x: nextRawPos.x,
          y: nextRawPos.y,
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
}
