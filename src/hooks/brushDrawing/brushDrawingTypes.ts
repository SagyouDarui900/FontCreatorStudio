import React from 'react';
import {
  StrokePoint,
  Point,
  PathContour,
  ToolMode,
  BrushStyle,
  PressureCurveConfig,
  PenPresetInfo,
  UserPenPreset,
  CustomGuideline,
  GridSettings,
} from '../../types';
import { strokePointsToOutline, contoursToSvgPath } from '../../utils/path';
import {
  calculateEffectiveSmoothing,
  getBrushContourPoints,
} from '../../utils/brush';

export interface PendingBrushEvent {
  clientX: number;
  clientY: number;
  pressure: number;
  timeStamp: number;
  pointerType: string;
  isFinal?: boolean;
}

export interface MouseSpeedAnchor {
  x: number;
  y: number;
  time: number;
}

/**
 * Snapshot of the brush configuration taken at stroke start, so the live
 * preview and the committed outline use exactly the same settings.
 */
export interface BrushStrokeConfig {
  brushWidth: number;
  brushStyle: BrushStyle;
  pressureSensitivity: 'high' | 'normal' | 'low' | 'off';
  pressureCurve?: PressureCurveConfig | null;
  smoothingIntensity: number;
  autoSmoothBrush?: boolean;
  smoothStrength?: 'light' | 'standard' | 'strong' | 'mild';
  // M11: when true, a committed stroke is merged with the existing
  // contours it overlaps (the preset's "autoUnionBrush" setting).
  autoUnionBrush?: boolean;
  activePenPreset?: PenPresetInfo | UserPenPreset | null;
}

/**
 * The single outline computation shared by the live preview and the
 * finalize step. Both call this with the same configuration, so the shape
 * on screen cannot change when the pen is lifted.
 */
export function buildBrushContour(pts: StrokePoint[], cfg: BrushStrokeConfig): PathContour {
  const effectiveSmoothing = calculateEffectiveSmoothing(
    cfg.autoSmoothBrush,
    cfg.smoothStrength,
    cfg.smoothingIntensity
  );
  return strokePointsToOutline(
    pts,
    cfg.brushWidth,
    cfg.brushStyle,
    true,
    cfg.pressureSensitivity,
    cfg.pressureCurve,
    effectiveSmoothing,
    { customPreset: cfg.activePenPreset || undefined }
  );
}

/**
 * Live preview path for the stroke being drawn.
 *
 * The preview is the same outline the commit produces, not a fast
 * approximation. Previously the preview used a generic-width outline
 * that ignored the per-style width formulas, taper, tipSharpness,
 * pressureWidthFactor, jitter, feather and edgeRoughness, so the shape
 * visibly changed when the pen was lifted. The preview and the commit
 * now build from the same point list (see getBrushContourPoints), so
 * the committed contour is the shape the preview showed. The per-frame
 * cost of the shared path is about 3-6ms for a long stroke (measured
 * on this VM), inside one animation frame.
 */
export function buildLiveBrushPreviewSvgPath(pts: StrokePoint[], cfg: BrushStrokeConfig): string {
  if (!pts || pts.length === 0) return '';
  return contoursToSvgPath([buildBrushContour(getBrushContourPoints(pts), cfg)]);
}

export interface UseBrushDrawingOptions {
  toolMode: ToolMode;
  brushWidth: number;
  brushStyle: BrushStyle;
  pressureSensitivity: 'high' | 'normal' | 'low' | 'off';
  pressureCurve?: PressureCurveConfig | null;
  smoothingIntensity: number;
  // Real-time pulled-string (lazy-string) stabilizer strength (0..100, default 0 = OFF).
  stabilizerStrength?: number;
  // L11: viewport zoom, so the micro-sampling distance stays constant on
  // screen (1.5 screen px) instead of 1.5 canvas units.
  zoom?: number;
  autoSmoothBrush?: boolean;
  smoothStrength?: 'light' | 'standard' | 'strong' | 'mild';
  autoUnionBrush?: boolean;
  activePenPreset?: PenPresetInfo | UserPenPreset | null;
  brushStraightMode?: boolean;
  customGuidelines?: CustomGuideline[];
  gridSettings?: GridSettings;
  screenToCanvas: (clientX: number, clientY: number) => Point;
  contoursRef: React.MutableRefObject<PathContour[]>;
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  onCommitHistory?: () => void;
  setIsStylusActive?: (active: boolean) => void;
  isStylusActive?: boolean;
  onPressureUpdate?: (pressureVal: number) => void;
}

export interface UseBrushDrawingReturn {
  brushStrokePointsRef: React.MutableRefObject<StrokePoint[]>;
  activeBrushPathRef: React.RefObject<SVGPathElement | null>;
  activeBrushSvgDRef: React.MutableRefObject<string>;
  stabilizerOverlayRef: React.RefObject<SVGGElement | null>;
  resetBrushDrawing: (options?: { clearLastPoint?: boolean }) => void;
  finalizeBrushDrawing: (options?: { allowTapDot?: boolean }) => boolean;
  handleBrushPointerDown: (e: React.PointerEvent<SVGSVGElement>, pos: Point) => void;
  handleBrushPointerMove: (e: React.PointerEvent<SVGSVGElement>) => boolean;
  handleBrushPointerUp: (e: React.PointerEvent<SVGSVGElement>) => boolean;
  isActivelyDrawing: () => boolean;
}

export function updateStabilizerSvgOverlay(
  el: SVGGElement | null,
  anchor: Point,
  target: Point,
  radiusCanvas: number,
  zoom: number
): void {
  if (!el) return;
  if (radiusCanvas <= 0) {
    el.style.display = 'none';
    return;
  }
  el.style.display = '';
  const inv = 1 / Math.max(0.1, zoom || 1);
  const ring = el.querySelector('[data-role="ring"]');
  const dot = el.querySelector('[data-role="dot"]');
  const line = el.querySelector('[data-role="line"]');
  const cursorDot = el.querySelector('[data-role="cursor"]');
  if (ring) {
    ring.setAttribute('cx', String(anchor.x));
    ring.setAttribute('cy', String(anchor.y));
    ring.setAttribute('r', String(radiusCanvas));
    ring.setAttribute('stroke-width', String(1.25 * inv));
    ring.setAttribute('stroke-dasharray', `${3.5 * inv} ${2.5 * inv}`);
  }
  if (line) {
    line.setAttribute('x1', String(anchor.x));
    line.setAttribute('y1', String(anchor.y));
    line.setAttribute('x2', String(target.x));
    line.setAttribute('y2', String(target.y));
    line.setAttribute('stroke-width', String(1.4 * inv));
  }
  if (dot) {
    dot.setAttribute('cx', String(anchor.x));
    dot.setAttribute('cy', String(anchor.y));
    dot.setAttribute('r', String(2.8 * inv));
  }
  if (cursorDot) {
    cursorDot.setAttribute('cx', String(target.x));
    cursorDot.setAttribute('cy', String(target.y));
    cursorDot.setAttribute('r', String(2.2 * inv));
  }
}
