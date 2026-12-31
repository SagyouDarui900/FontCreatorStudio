import type React from 'react';
import type { Point, StrokePoint } from '../../types';
import {
  calibrateStylusPressure,
  computeMouseSpeedPressure,
  blendStrokePressure,
  isRawNonStylusPressure,
  getBrushEventTimeStamp,
} from '../../utils/brush';
import {
  contoursToSvgPath,
  eraseContoursAtPoint,
  generateStraightStrokePoints,
  snapToStraightAngle,
} from '../../utils/path';
import {
  buildRadicalBrushContour,
  snapStudioPointToGuides,
} from './radicalCanvasHelpers';
import type { RadicalPointerMoveContext } from './radicalCanvasPointerMove';

/**
 * Handles continuous eraser sweep (cut path / stroke / node erase) during pointer move.
 * Returns true if the eraser handled the move event and caller should return early.
 */
export function handleRadicalEraserMove(
  ctx: RadicalPointerMoveContext,
  e: React.PointerEvent<SVGSVGElement>,
  pos: Point
): boolean {
  const {
    activePart,
    toolMode,
    eraserMode,
    eraserRadius,
    isEraserStraightMode,
    setParts,
    eraserStartPosRef,
    eraserStraightSessionRef,
    eraserStrokePointsRef,
    eraserCurrentContoursRef,
    isErasingRef,
    activeEraserSvgDRef,
    activeEraserPathRef,
    activeEraserGuideRef,
  } = ctx;

  if (!isErasingRef.current || toolMode !== 'eraser' || !activePart) {
    return false;
  }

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
  return true;
}

/**
 * Handles live brush stroke sampling, pressure calculation, straight-mode segments,
 * and RAF-throttled SVG path preview updates during pointer move.
 * Returns true if the brush engine handled the move event and caller should return early.
 */
export function handleRadicalBrushMove(
  ctx: RadicalPointerMoveContext,
  e: React.PointerEvent<SVGSVGElement>
): boolean {
  const {
    toolMode,
    zoom,
    isStraightMode,
    isSnapEnabled,
    showGrid,
    gridSize,
    isDrawingStrokeRef,
    brushStrokePointerIdRef,
    brushStrokePointsRef,
    brushFreehandPointsRef,
    wasBrushStraightModeRef,
    mouseSmoothSpeedRef,
    mouseSpeedAnchorRef,
    brushRafIdRef,
    activeBrushPathRef,
    getCanvasCoordsFromClient,
    noteBrushTapContactSize,
    getActiveBrushConfig,
    getBrushPreviewPoints,
  } = ctx;

  if (!isDrawingStrokeRef.current || toolMode !== 'brush') {
    return false;
  }

  const strokePointerId = brushStrokePointerIdRef.current;
  if (strokePointerId !== null && typeof e.pointerId === 'number' && e.pointerId !== strokePointerId) {
    return true;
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
  return true;
}
