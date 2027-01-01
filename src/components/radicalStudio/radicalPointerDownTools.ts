import type React from 'react';
import type { CustomPart, Point, StrokePoint } from '../../types';
import type { BrushStrokeConfig } from '../../hooks/useBrushDrawing';
import {
  calibrateStylusPressure,
  isRawNonStylusPressure,
  getBrushEventTimeStamp,
} from '../../utils/brush';
import {
  contoursToSvgPath,
  eraseContoursAtPoint,
  generateStraightStrokePoints,
} from '../../utils/path';
import { cloneContours } from '../../utils/customParts';
import { buildRadicalBrushContour } from './radicalCanvasHelpers';
import type { RadicalPointerDownContext } from './radicalCanvasPointerDown';

export function handleRadicalBrushPointerDown(
  ctx: RadicalPointerDownContext,
  e: React.PointerEvent<SVGSVGElement>,
  pos: Point
): void {
  const {
    brushWidth,
    brushStyle,
    pressureSensitivity,
    pressureCurve,
    smoothingIntensity,
    autoSmoothBrush,
    smoothStrength,
    isAutoUnionMode,
    activePenPreset,
    brushStrokeConfigRef,
    brushStrokePointerIdRef,
    brushStrokeStartTimeRef,
    brushStrokeStartPosRef,
    brushTapContactSizeRef,
    noteBrushTapContactSize,
    wasBrushStraightModeRef,
    mouseSmoothSpeedRef,
    mouseSpeedAnchorRef,
    lastBrushPointRef,
    brushStrokePointsRef,
    brushFreehandPointsRef,
    isDrawingStrokeRef,
    activeBrushPathRef,
    getBrushPreviewPoints,
  } = ctx;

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
}

export function handleRadicalShapePointerDown(
  ctx: RadicalPointerDownContext,
  e: React.PointerEvent<SVGSVGElement>,
  pos: Point
): void {
  const {
    zoom,
    snapToGuides,
    selectedContourIdRef,
    setSelectedContourId,
    selectedNodeIdRef,
    setSelectedNodeId,
    shapeStartPointRef,
    shapeCurrentPointRef,
    setShapeStartPoint,
    setShapeCurrentPoint,
    setShapeDragModifiers,
  } = ctx;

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
}

export function handleRadicalEraserPointerDown(
  ctx: RadicalPointerDownContext,
  e: React.PointerEvent<SVGSVGElement>,
  pos: Point,
  activePart: CustomPart
): void {
  const {
    eraserMode,
    eraserRadius,
    isEraserStraightMode,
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
    setParts,
  } = ctx;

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
}
