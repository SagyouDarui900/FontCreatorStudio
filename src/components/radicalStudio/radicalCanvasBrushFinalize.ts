import type React from 'react';
import type { CustomPart, PathContour, Point, StrokePoint } from '../../types';
import type { BrushStrokeConfig } from '../../hooks/useBrushDrawing';
import {
  classifyBrushTap,
  getBrushContourPoints,
  trimTerminalJitter,
} from '../../utils/brush';
import { unionContours } from '../../utils/path';
import {
  buildRadicalBrushContour,
  RADICAL_MAX_ZOOM,
  RADICAL_MIN_ZOOM,
} from './radicalCanvasHelpers';

export interface ComputeWheelZoomOptions {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  isSpacePressed: boolean;
  clientX: number;
  clientY: number;
  rect: { left: number; top: number } | null;
  currentZoom: number;
  currentPan: Point;
}

export type WheelViewportResult =
  | { type: 'noop' }
  | { type: 'zoom'; zoom: number; pan: Point }
  | { type: 'panDelta'; dx: number; dy: number };

/**
 * Pure viewport delta calculation for wheel zoom and pan events on the Radical Studio canvas.
 */
export function computeRadicalWheelViewport(opts: ComputeWheelZoomOptions): WheelViewportResult {
  let dx = opts.deltaX;
  let dy = opts.deltaY;
  if (opts.deltaMode === 1) {
    dx *= 20;
    dy *= 20;
  } else if (opts.deltaMode === 2) {
    dx *= 400;
    dy *= 400;
  }

  if (opts.ctrlKey || opts.metaKey) {
    if (dy === 0 || !opts.rect) return { type: 'noop' };
    const rawFactor = Math.pow(1.12, -dy / 100);
    const zoomFactor = Math.max(0.5, Math.min(2.0, rawFactor));
    const safeZoom = Number.isFinite(opts.currentZoom) && opts.currentZoom > 0 ? opts.currentZoom : 1;
    const newZoom = Math.max(RADICAL_MIN_ZOOM, Math.min(RADICAL_MAX_ZOOM, safeZoom * zoomFactor));
    const mouseX = opts.clientX - opts.rect.left;
    const mouseY = opts.clientY - opts.rect.top;
    const nextPan: Point = {
      x: mouseX - (mouseX - opts.currentPan.x) * (newZoom / safeZoom),
      y: mouseY - (mouseY - opts.currentPan.y) * (newZoom / safeZoom),
    };
    return { type: 'zoom', zoom: newZoom, pan: nextPan };
  }

  if (opts.isSpacePressed || opts.shiftKey || Math.abs(dx) > Math.abs(dy)) {
    return {
      type: 'panDelta',
      dx: opts.shiftKey ? dy : dx,
      dy: opts.shiftKey ? 0 : dy,
    };
  }

  return { type: 'panDelta', dx, dy };
}

export interface FinalizeRadicalBrushStrokeOptions {
  allowTapDot: boolean;
  activePart: CustomPart | null;
  zoom: number;
  isAutoUnionMode: boolean;
  getActiveBrushConfig: () => BrushStrokeConfig;
  brushRafIdRef: React.MutableRefObject<number | null>;
  brushStrokePointsRef: React.MutableRefObject<StrokePoint[]>;
  brushFreehandPointsRef: React.MutableRefObject<StrokePoint[]>;
  isDrawingStrokeRef: React.MutableRefObject<boolean>;
  wasBrushStraightModeRef: React.MutableRefObject<boolean>;
  brushStrokeConfigRef: React.MutableRefObject<BrushStrokeConfig | null>;
  brushStrokePointerIdRef: React.MutableRefObject<number | null>;
  mouseSpeedAnchorRef: React.MutableRefObject<{ x: number; y: number; time: number } | null>;
  activeBrushPathRef: React.RefObject<SVGPathElement | null>;
  brushTapContactSizeRef: React.MutableRefObject<number | undefined>;
  brushStrokeStartTimeRef: React.MutableRefObject<number>;
  brushStrokeStartPosRef: React.MutableRefObject<Point>;
  lastBrushPointRef: React.MutableRefObject<{ x: number; y: number; time: number } | null>;
  commitPartChange: (contours: PathContour[]) => void;
}

/**
 * Commit or discard an in-progress brush stroke on the Radical Studio canvas.
 */
export function finalizeRadicalBrushStrokeAction({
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
}: FinalizeRadicalBrushStrokeOptions): void {
  if (!activePart) return;
  if (brushRafIdRef.current !== null) {
    cancelAnimationFrame(brushRafIdRef.current);
    brushRafIdRef.current = null;
  }
  const strokeConfig = getActiveBrushConfig();
  const pts =
    brushStrokePointsRef.current.length > 0
      ? [...brushStrokePointsRef.current]
      : [...brushFreehandPointsRef.current];

  isDrawingStrokeRef.current = false;
  brushStrokePointsRef.current = [];
  brushFreehandPointsRef.current = [];
  wasBrushStraightModeRef.current = false;
  brushStrokeConfigRef.current = null;
  brushStrokePointerIdRef.current = null;
  mouseSpeedAnchorRef.current = null;
  if (activeBrushPathRef.current) {
    activeBrushPathRef.current.setAttribute('d', '');
  }

  if (pts.length === 0) {
    brushTapContactSizeRef.current = undefined;
    return;
  }

  const safeZoom = Math.max(0.25, zoom || 1);
  const minJitterDist = 1.5 / safeZoom;
  trimTerminalJitter(pts, minJitterDist * minJitterDist);

  const nowMs =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  const duration = Math.max(0, nowMs - brushStrokeStartTimeRef.current);
  const classification = classifyBrushTap(
    pts,
    brushStrokeStartPosRef.current,
    duration,
    pts[0]?.pointerType,
    brushTapContactSizeRef.current,
    zoom
  );
  brushTapContactSizeRef.current = undefined;

  if (classification === 'accidental' || (classification === 'tapDot' && !allowTapDot)) {
    return;
  }

  const commitPts = classification === 'tapDot' ? [pts[0]] : pts;
  const strokeContour = buildRadicalBrushContour(getBrushContourPoints(commitPts), strokeConfig);
  if (strokeContour && strokeContour.nodes.length >= 3) {
    let nextContours: PathContour[];
    if (isAutoUnionMode && activePart.contours.length > 0) {
      try {
        const unioned = unionContours([...activePart.contours, strokeContour], 1.2, false, {
          solidIds: new Set([strokeContour.id]),
        });
        nextContours = unioned && unioned.length > 0 ? unioned : [...activePart.contours, strokeContour];
      } catch {
        nextContours = [...activePart.contours, strokeContour];
      }
    } else {
      nextContours = [...activePart.contours, strokeContour];
    }
    commitPartChange(nextContours);
    lastBrushPointRef.current = {
      x: commitPts[commitPts.length - 1].x,
      y: commitPts[commitPts.length - 1].y,
      time: Date.now(),
    };
  }
}
