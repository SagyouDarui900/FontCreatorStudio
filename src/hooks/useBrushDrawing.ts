import React, { useRef, useCallback, useEffect } from 'react';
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
} from '../types';
import { getSnapThreshold } from '../utils/snap';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import {
  strokePointsToOutline,
  contoursToSvgPath,
  unionContours,
  generateStraightStrokePoints,
  snapToStraightAngle,
} from '../utils/path';
import {
  calibrateStylusPressure,
  computeMouseSpeedPressure,
  blendStrokePressure,
  isRawNonStylusPressure,
  getBrushEventTimeStamp,
  trimTerminalJitter,
  classifyBrushTap,
  calculateEffectiveSmoothing,
  getBrushContourPoints,
  getDecimatedPointsForLivePreview,
  getStabilizerRadiusCanvas,
  stepLazyStringStabilizer,
} from '../utils/brush';

// Re-export for backwards compatibility
export { getDecimatedPointsForLivePreview };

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

export function useBrushDrawing(options: UseBrushDrawingOptions): UseBrushDrawingReturn {
  const {
    toolMode,
    brushWidth,
    brushStyle,
    pressureSensitivity,
    pressureCurve,
    smoothingIntensity,
    stabilizerStrength = 0,
    zoom = 1,
    autoSmoothBrush,
    smoothStrength,
    autoUnionBrush,
    activePenPreset,
    brushStraightMode,
    customGuidelines,
    gridSettings,
    screenToCanvas,
    contoursRef,
    onChangeContours,
    onCommitHistory,
    setIsStylusActive,
    isStylusActive,
    onPressureUpdate,
  } = options;

  // snapThresholdPx is read through a ref so the pointer callbacks always
  // see the current value without re-creating them on every change.
  const { preferences } = useUserPreferences();
  const preferencesRef = useRef(preferences);
  preferencesRef.current = preferences;

  const brushStrokePointsRef = useRef<StrokePoint[]>([]);
  const freehandPointsRef = useRef<StrokePoint[]>([]);
  const wasStraightModeRef = useRef<boolean>(false);
  const brushStrokeStartTimeRef = useRef<number>(0);
  const brushStrokeStartPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  // Pointer that started the current stroke, so a finalize triggered by a
  // different pointer (e.g. the second finger of a pinch, routed through
  // handleBrushPointerUp) can be told apart from the stroke pointer
  // lifting. See handleBrushPointerUp.
  const brushStrokePointerIdRef = useRef<number | null>(null);
  // Largest PointerEvent contact dimension (CSS px) seen during the stroke.
  // Unknown when the platform does not report contact size (<= 1).
  // Used to keep a palm-sized tap discarded while a fingertip tap dots.
  const brushTapContactSizeRef = useRef<number | undefined>(undefined);
  const pendingBrushEventsRef = useRef<
    { clientX: number; clientY: number; pressure: number; timeStamp: number; pointerType: string }[]
  >([]);
  const activeBrushPathRef = useRef<SVGPathElement | null>(null);
  const stabilizerOverlayRef = useRef<SVGGElement | null>(null);
  const stabilizerAnchorRef = useRef<Point | null>(null);
  const rawPointerTargetRef = useRef<Point | null>(null);
  const activeBrushSvgDRef = useRef<string>('');
  const brushRafIdRef = useRef<number | null>(null);
  const mouseSmoothSpeedRef = useRef<number>(0.5);
  const mouseSpeedAnchorRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const lastBrushPointRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const strokeBrushConfigRef = useRef<BrushStrokeConfig | null>(null);

  const hideStabilizerOverlay = useCallback(() => {
    const el = stabilizerOverlayRef.current;
    if (el) el.style.display = 'none';
  }, []);

  const updateStabilizerOverlay = useCallback((anchor: Point, target: Point, radiusCanvas: number) => {
    const el = stabilizerOverlayRef.current;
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
  }, [zoom]);

  const resetBrushDrawing = useCallback((resetOpts?: { clearLastPoint?: boolean }) => {
    if (brushRafIdRef.current != null) {
      cancelAnimationFrame(brushRafIdRef.current);
      brushRafIdRef.current = null;
    }
    brushStrokePointsRef.current = [];
    freehandPointsRef.current = [];
    wasStraightModeRef.current = false;
    pendingBrushEventsRef.current = [];
    strokeBrushConfigRef.current = null;
    brushStrokePointerIdRef.current = null;
    brushTapContactSizeRef.current = undefined;
    mouseSpeedAnchorRef.current = null;
    stabilizerAnchorRef.current = null;
    rawPointerTargetRef.current = null;
    hideStabilizerOverlay();
    if (resetOpts?.clearLastPoint) {
      lastBrushPointRef.current = null;
    }
    activeBrushSvgDRef.current = '';
    if (activeBrushPathRef.current) {
      activeBrushPathRef.current.setAttribute('d', '');
    }
  }, [hideStabilizerOverlay]);

  // Record the largest contact ellipse seen so far in this stroke.
  // PointerEvent width/height are CSS px; values <= 1 mean "unknown"
  // (some browsers report 1 for touch) and are ignored.
  const noteTapContactSize = useCallback((width?: number, height?: number) => {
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

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (brushRafIdRef.current != null) {
        cancelAnimationFrame(brushRafIdRef.current);
      }
    };
  }, []);

  // Configuration snapshot taken at stroke start, falling back to the
  // current props when no stroke is active.
  const getStrokeConfig = useCallback((): BrushStrokeConfig => {
    return (
      strokeBrushConfigRef.current || {
        brushWidth,
        brushStyle,
        pressureSensitivity,
        pressureCurve,
        smoothingIntensity,
        autoSmoothBrush,
        smoothStrength,
        autoUnionBrush,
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
    autoUnionBrush,
    activePenPreset,
  ]);

  const getProcessedBrushContour = useCallback(
    (pts: StrokePoint[], _isFinalize: boolean = false) => {
      return buildBrushContour(pts, getStrokeConfig());
    },
    [getStrokeConfig]
  );

  const getLivePreviewSvgPath = useCallback(
    (pts: StrokePoint[]): string => {
      return buildLiveBrushPreviewSvgPath(pts, getStrokeConfig());
    },
    [getStrokeConfig]
  );

  // Helper to ingest incoming pointer events into stroke points
  const ingestRawEvents = useCallback(
    (
      events: { clientX: number; clientY: number; pressure: number; timeStamp: number; pointerType: string }[],
      syncFreehand: boolean = false
    ): boolean => {
      let lastP = brushStrokePointsRef.current[brushStrokePointsRef.current.length - 1];
      let hasNewPoints = false;
      const stabilizerRadius = getStabilizerRadiusCanvas(stabilizerStrength, zoom);

      for (let k = 0; k < events.length; k++) {
        const ev = events[k];
        let subPos = screenToCanvas(ev.clientX, ev.clientY);

        if (stabilizerRadius > 0) {
          const prevAnchor = stabilizerAnchorRef.current ?? subPos;
          const nextAnchor = stepLazyStringStabilizer(prevAnchor, subPos, stabilizerRadius);
          stabilizerAnchorRef.current = nextAnchor;
          rawPointerTargetRef.current = subPos;
          subPos = nextAnchor;
        }

        // Remove 1px staircase noise for mouse and finger touch when stabilizer is off
        if (stabilizerRadius <= 0 && (ev.pointerType === 'mouse' || ev.pointerType === 'touch') && lastP) {
          subPos = {
            x: subPos.x * 0.75 + lastP.x * 0.25,
            y: subPos.y * 0.75 + lastP.y * 0.25,
          };
        }

        const activePressureSensitivity =
          strokeBrushConfigRef.current?.pressureSensitivity ?? pressureSensitivity;

        // Ignore micro-sampling (< 1.5 screen px, i.e. 1.5 / zoom canvas
        // units, L11). A fixed canvas-unit threshold sampled far too
        // coarsely at high zoom and far too finely at low zoom.
        // For stylus inputs, still apply meaningful stationary pressure ramps
        // to the last point so start presses and lift-offs are preserved.
        if (lastP) {
          const dx = subPos.x - lastP.x;
          const dy = subPos.y - lastP.y;
          const minSampleDist = 1.5 / (zoom || 1);
          if (dx * dx + dy * dy < minSampleDist * minSampleDist) {
            if (ev.pointerType === 'pen' && activePressureSensitivity !== 'off') {
              const rawPres = calibrateStylusPressure(typeof ev.pressure === 'number' ? ev.pressure : 0);
              const blendedPres = blendStrokePressure(ev.pointerType, activePressureSensitivity, rawPres, lastP.pressure);
              if (Math.abs(blendedPres - (lastP.pressure ?? 0.5)) >= 0.03) {
                lastP.pressure = blendedPres;
                lastP.time = ev.timeStamp;
                hasNewPoints = true;
              }
            }
            continue;
          }
        }

        let pres: number;
        if (activePressureSensitivity === 'off') {
          pres = 0.5;
        } else if (ev.pointerType === 'pen') {
          const rawPres = calibrateStylusPressure(typeof ev.pressure === 'number' ? ev.pressure : 0);
          pres = blendStrokePressure(ev.pointerType, activePressureSensitivity, rawPres, lastP?.pressure);
        } else if (isRawNonStylusPressure(ev.pointerType, ev.pressure)) {
          pres = blendStrokePressure(ev.pointerType, activePressureSensitivity, ev.pressure, lastP?.pressure);
        } else {
          const anchor =
            mouseSpeedAnchorRef.current ||
            (lastP ? { x: lastP.x, y: lastP.y, time: lastP.time ?? ev.timeStamp } : null);
          if (anchor) {
            const dt = ev.timeStamp - anchor.time;
            if (dt >= 8) {
              const dsScreen = Math.hypot(subPos.x - anchor.x, subPos.y - anchor.y) * (zoom || 1);
              const { smoothSpeed, rawPressure } = computeMouseSpeedPressure(
                dt,
                dsScreen,
                mouseSmoothSpeedRef.current
              );
              mouseSmoothSpeedRef.current = smoothSpeed;
              mouseSpeedAnchorRef.current = { x: subPos.x, y: subPos.y, time: ev.timeStamp };
              pres = blendStrokePressure(ev.pointerType, activePressureSensitivity, rawPressure, lastP?.pressure);
            } else {
              pres = typeof lastP?.pressure === 'number' ? lastP.pressure : 0.55;
            }
          } else {
            mouseSpeedAnchorRef.current = { x: subPos.x, y: subPos.y, time: ev.timeStamp };
            pres = typeof lastP?.pressure === 'number' ? lastP.pressure : 0.55;
          }
        }
        const ptItem: StrokePoint = {
          x: subPos.x,
          y: subPos.y,
          pressure: pres,
          time: ev.timeStamp,
          pointerType: ev.pointerType,
        };
        brushStrokePointsRef.current.push(ptItem);
        if (syncFreehand) {
          freehandPointsRef.current.push(ptItem);
        }
        lastP = ptItem;
        hasNewPoints = true;
      }

      if (stabilizerRadius > 0 && stabilizerAnchorRef.current && rawPointerTargetRef.current) {
        updateStabilizerOverlay(
          stabilizerAnchorRef.current,
          rawPointerTargetRef.current,
          stabilizerRadius
        );
      }

      return hasNewPoints;
    },
    [pressureSensitivity, screenToCanvas, zoom, stabilizerStrength, updateStabilizerOverlay]
  );

  const handleBrushPointerDown = useCallback(
    (e: React.PointerEvent<SVGSVGElement>, pos: Point) => {
      pendingBrushEventsRef.current = [];
      wasStraightModeRef.current = false;
      mouseSmoothSpeedRef.current = 0.5;
      brushStrokeStartTimeRef.current =
        typeof performance !== 'undefined' && typeof performance.now === 'function'
          ? performance.now()
          : Date.now();
      brushStrokeStartPosRef.current = { x: pos.x, y: pos.y };
      brushStrokePointerIdRef.current =
        typeof e.pointerId === 'number' ? e.pointerId : null;
      brushTapContactSizeRef.current = undefined;
      noteTapContactSize(e.width, e.height);

      // Snapshot active brush configuration at stroke inception to prevent mid-stroke jump
      strokeBrushConfigRef.current = {
        brushWidth,
        brushStyle,
        pressureSensitivity,
        pressureCurve,
        smoothingIntensity,
        autoSmoothBrush,
        smoothStrength,
        autoUnionBrush,
        activePenPreset,
      };

      const isPen = e.pointerType === 'pen';
      let pres: number;
      if (pressureSensitivity === 'off') {
        pres = 0.5;
      } else if (isPen) {
        if (!isStylusActive && setIsStylusActive) {
          setIsStylusActive(true);
        }
        pres = calibrateStylusPressure(typeof e.pressure === 'number' ? e.pressure : 0);
        if (onPressureUpdate) {
          onPressureUpdate(Math.round(pres * 100));
        }
      } else if (isRawNonStylusPressure(e.pointerType, e.pressure)) {
        pres = e.pressure;
      } else {
        pres = 0.55;
      }

      const eventTime = getBrushEventTimeStamp(e.timeStamp);
      mouseSpeedAnchorRef.current = { x: pos.x, y: pos.y, time: eventTime };
      stabilizerAnchorRef.current = { x: pos.x, y: pos.y };
      rawPointerTargetRef.current = { x: pos.x, y: pos.y };
      hideStabilizerOverlay();

      // Shift-Click straight line connection from previous stroke endpoint
      if (e.shiftKey && lastBrushPointRef.current && Date.now() - lastBrushPointRef.current.time < 120000) {
        const pPrev: StrokePoint = {
          x: lastBrushPointRef.current.x,
          y: lastBrushPointRef.current.y,
          pressure: pres,
          time: eventTime - 50,
          pointerType: e.pointerType,
        };
        const pCurr: StrokePoint = { x: pos.x, y: pos.y, pressure: pres, time: eventTime, pointerType: e.pointerType };
        const straightPts = generateStraightStrokePoints(pPrev, pCurr);
        brushStrokePointsRef.current = straightPts;
        freehandPointsRef.current = straightPts;
        if (activeBrushPathRef.current) {
          const d = getLivePreviewSvgPath(brushStrokePointsRef.current);
          activeBrushSvgDRef.current = d;
          activeBrushPathRef.current.setAttribute('d', d);
        }
      } else {
        const firstPt: StrokePoint = {
          x: pos.x,
          y: pos.y,
          pressure: pres,
          time: eventTime,
          pointerType: e.pointerType,
        };
        brushStrokePointsRef.current = [firstPt];
        freehandPointsRef.current = [firstPt];
        activeBrushSvgDRef.current = '';
        if (activeBrushPathRef.current) {
          activeBrushPathRef.current.setAttribute('d', '');
        }
      }
    },
    [
      brushWidth,
      brushStyle,
      pressureSensitivity,
      pressureCurve,
      smoothingIntensity,
      autoSmoothBrush,
      smoothStrength,
      autoUnionBrush,
      activePenPreset,
      isStylusActive,
      setIsStylusActive,
      onPressureUpdate,
      getLivePreviewSvgPath,
      noteTapContactSize,
      hideStabilizerOverlay,
    ]
  );

  const handleBrushPointerMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>): boolean => {
      if (toolMode !== 'brush' || brushStrokePointsRef.current.length === 0) {
        return false;
      }
      noteTapContactSize(e.width, e.height);
      const isPen = e.pointerType === 'pen';
      if (isPen && !isStylusActive && setIsStylusActive) {
        setIsStylusActive(true);
      }

      // Straight Ruler Assist: When Shift is held or straight mode is ON
      if (e.shiftKey || brushStraightMode) {
        if (brushRafIdRef.current != null) {
          cancelAnimationFrame(brushRafIdRef.current);
          brushRafIdRef.current = null;
        }
        if (pendingBrushEventsRef.current.length > 0) {
          const pending = pendingBrushEventsRef.current;
          pendingBrushEventsRef.current = [];
          ingestRawEvents(pending, true);
        }
        wasStraightModeRef.current = true;
        hideStabilizerOverlay();
        const originPts = freehandPointsRef.current.length > 0 ? freehandPointsRef.current : brushStrokePointsRef.current;
        // M10: the straight segment starts from the end of the freehand
        // part, not from the stroke origin. Previously the whole stroke
        // was replaced by one straight line from its first point, so
        // lifting the pen while Shift was held discarded the freehand
        // curve. The stroke now keeps freehand points plus the tail.
        const p0 = originPts[originPts.length - 1] || { x: 0, y: 0 };
        const subPos = screenToCanvas(e.clientX, e.clientY);
        const snapped = snapToStraightAngle(p0.x, p0.y, subPos.x, subPos.y);
        let endX = snapped.x;
        let endY = snapped.y;

        // M11: straight-line guide snap honors the guide-snap setting,
        // uses the same zoom-dependent threshold as every other snap,
        // picks the nearest guide (not the last one in range), and Alt
        // disables it. Diagonal guides stay out of scope here: a
        // straight segment snaps per axis only.
        if (!e.altKey && gridSettings?.snapToGuides === true && customGuidelines && customGuidelines.length > 0) {
          const threshold = getSnapThreshold(zoom, preferencesRef.current.snapThresholdPx);
          let bestH: { position: number; diff: number } | null = null;
          let bestV: { position: number; diff: number } | null = null;
          for (const guide of customGuidelines) {
            if (guide.type === 'h') {
              const diff = Math.abs(endY - guide.position);
              if (diff <= threshold && (bestH === null || diff < bestH.diff)) {
                bestH = { position: guide.position, diff };
              }
            } else if (guide.type === 'v') {
              const diff = Math.abs(endX - guide.position);
              if (diff <= threshold && (bestV === null || diff < bestV.diff)) {
                bestV = { position: guide.position, diff };
              }
            }
          }
          if (bestH) endY = bestH.position;
          if (bestV) endX = bestV.position;
        }

        // Straight-line pressure: same rules as normal drawing. Pen uses
        // calibrated stylus pressure; mouse / touch use the speed-based
        // pseudo pressure instead of a fixed 0.5.
        const eventTime = getBrushEventTimeStamp(e.timeStamp);
        const activePressureSensitivity =
          strokeBrushConfigRef.current?.pressureSensitivity ?? pressureSensitivity;
        let pres = 0.5;
        if (activePressureSensitivity === 'off') {
          pres = 0.5;
        } else if (isPen) {
          const rawPres = calibrateStylusPressure(typeof e.pressure === 'number' ? e.pressure : 0);
          pres = blendStrokePressure(e.pointerType, activePressureSensitivity, rawPres, p0.pressure);
        } else {
          const p0Time = typeof p0.time === 'number' ? p0.time : eventTime;
          const dt = eventTime - p0Time;
          const ds = Math.hypot(endX - p0.x, endY - p0.y) * (zoom || 1);
          if (dt >= 8 && ds > 0) {
            const { smoothSpeed, rawPressure } = computeMouseSpeedPressure(dt, ds, mouseSmoothSpeedRef.current);
            mouseSmoothSpeedRef.current = smoothSpeed;
            mouseSpeedAnchorRef.current = { x: endX, y: endY, time: eventTime };
            pres = blendStrokePressure(e.pointerType, activePressureSensitivity, rawPressure, p0.pressure);
          } else if (typeof p0.pressure === 'number') {
            pres = p0.pressure;
          }
        }

        const pEnd: StrokePoint = {
          x: endX,
          y: endY,
          pressure: pres,
          time: eventTime,
          pointerType: e.pointerType,
        };

        // M10: keep the freehand part and append the straight tail, so
        // the preview shows the whole stroke and finalize keeps both.
        // With straight mode on from the start, freehand holds only the
        // first point and this is exactly the straight line.
        const straightPts = generateStraightStrokePoints(p0, pEnd);
        brushStrokePointsRef.current =
          freehandPointsRef.current.length > 1
            ? [...freehandPointsRef.current, ...straightPts.slice(1)]
            : straightPts;

        if (brushRafIdRef.current == null) {
          brushRafIdRef.current = requestAnimationFrame(() => {
            brushRafIdRef.current = null;
            if (activeBrushPathRef.current && brushStrokePointsRef.current.length > 0) {
              const d = getLivePreviewSvgPath(brushStrokePointsRef.current);
              activeBrushSvgDRef.current = d;
              activeBrushPathRef.current.setAttribute('d', d);
            }
          });
        }
        return true;
      }

      // Restore freehand points when releasing Shift / straight mode mid-stroke
      if (wasStraightModeRef.current) {
        wasStraightModeRef.current = false;
        // M10: keep the straight tail that was drawn while Shift was
        // held: adopt the current stroke (freehand + tail) as the new
        // freehand base, so later points continue from the tail end
        // instead of the tail vanishing.
        if (brushStrokePointsRef.current.length > 0) {
          freehandPointsRef.current = [...brushStrokePointsRef.current];
          const tail = brushStrokePointsRef.current[brushStrokePointsRef.current.length - 1];
          stabilizerAnchorRef.current = { x: tail.x, y: tail.y };
        } else if (freehandPointsRef.current.length > 0) {
          brushStrokePointsRef.current = [...freehandPointsRef.current];
          const tail = freehandPointsRef.current[freehandPointsRef.current.length - 1];
          stabilizerAnchorRef.current = { x: tail.x, y: tail.y };
        }
      }

      // Defer all non-straight brush drawing events to requestAnimationFrame
      const nativeEv = (e.nativeEvent || e) as PointerEvent;
      const rawEvents = typeof nativeEv?.getCoalescedEvents === 'function' ? nativeEv.getCoalescedEvents() : null;
      const eventsToProcess = rawEvents && rawEvents.length > 0 ? rawEvents : [e];

      for (let k = 0; k < eventsToProcess.length; k++) {
        const ev = eventsToProcess[k];
        // A palm landing grows over a few ms; keep the largest contact seen.
        noteTapContactSize(ev.width, ev.height);
        pendingBrushEventsRef.current.push({
          clientX: ev.clientX,
          clientY: ev.clientY,
          pressure: ev.pressure,
          timeStamp: getBrushEventTimeStamp(ev.timeStamp),
          pointerType: ev.pointerType || e.pointerType,
        });
      }

      if (brushRafIdRef.current == null) {
        brushRafIdRef.current = requestAnimationFrame(() => {
          brushRafIdRef.current = null;
          if (pendingBrushEventsRef.current.length === 0) return;

          const events = pendingBrushEventsRef.current;
          pendingBrushEventsRef.current = [];

          const hasNewPoints = ingestRawEvents(events, true);

          if (hasNewPoints && activeBrushPathRef.current && brushStrokePointsRef.current.length > 0) {
            const d = getLivePreviewSvgPath(brushStrokePointsRef.current);
            activeBrushSvgDRef.current = d;
            activeBrushPathRef.current.setAttribute('d', d);
          }
        });
      }
      return true;
    },
    [
      toolMode,
      isStylusActive,
      setIsStylusActive,
      brushStraightMode,
      screenToCanvas,
      customGuidelines,
      gridSettings,
      zoom,
      pressureSensitivity,
      ingestRawEvents,
      getLivePreviewSvgPath,
      noteTapContactSize,
      hideStabilizerOverlay,
    ]
  );

  const finalizeBrushDrawing = useCallback((options?: { allowTapDot?: boolean }): boolean => {
    if (brushRafIdRef.current != null) {
      cancelAnimationFrame(brushRafIdRef.current);
      brushRafIdRef.current = null;
    }

    if (pendingBrushEventsRef.current.length > 0) {
      const events = pendingBrushEventsRef.current;
      pendingBrushEventsRef.current = [];
      ingestRawEvents(events);
    }

    if (activeBrushPathRef.current) {
      activeBrushPathRef.current.setAttribute('d', '');
    }
    activeBrushSvgDRef.current = '';

    const pts =
      brushStrokePointsRef.current.length > 0
        ? [...brushStrokePointsRef.current]
        : [...freehandPointsRef.current];

    brushStrokePointsRef.current = [];
    freehandPointsRef.current = [];
    mouseSpeedAnchorRef.current = null;
    wasStraightModeRef.current = false;
    stabilizerAnchorRef.current = null;
    rawPointerTargetRef.current = null;
    hideStabilizerOverlay();

    if (pts.length === 0) {
      strokeBrushConfigRef.current = null;
      return false;
    }

    // Trim micro-jitter at stroke end (scaled to screen px, matching sampling)
    const safeZoom = Math.max(0.25, zoom || 1);
    const minJitterDist = 1.5 / safeZoom;
    trimTerminalJitter(pts, minJitterDist * minJitterDist);

    // Distinguish an accidental stray tap from an intentional mark or a
    // finger tap that stamps a dot (see classifyBrushTap).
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
    brushStrokePointerIdRef.current = null;

    // A tap-dot is only stamped when the stroke pointer itself lifted.
    // When allowTapDot is false the finalize was triggered by a different
    // pointer (e.g. the second finger of a pinch), so a tap-shaped
    // stroke is the first finger of a gesture, not a dot.
    if (
      classification === 'accidental' ||
      (classification === 'tapDot' && options?.allowTapDot === false)
    ) {
      strokeBrushConfigRef.current = null;
      return true;
    }

    // A finger tap stamps a minimum-size dot at the tap position: reduce
    // the tap to its first point so the outline builder takes its
    // single-point dot branch (a circle of radius max(6, width/2) for the
    // brush style, a square/circle for the sharp styles) instead of a
    // sliver from two near-identical points.
    const commitPts = classification === 'tapDot' ? [pts[0]] : pts;

    if (commitPts.length > 0) {
      // Build the committed contour from the same (decimated) point list
      // as the live preview, so the committed shape is the shape the
      // preview showed. Strokes of 96 points or fewer are unaffected.
      const finalizedContour = getProcessedBrushContour(getBrushContourPoints(commitPts), true);
      const currentContours = contoursRef.current || [];
      // M11: autoUnionBrush merges a committed stroke with the
      // contours it overlaps. unionContours leaves non-overlapping
      // contours untouched (same objects), so a stroke that touches
      // nothing commits exactly as before. forceProcessSingle is
      // false, matching the pen tool's open-stroke self-merge, so a
      // lone stroke is not re-processed.
      // The new stroke is marked as solid ink: it must never be
      // classified as a hole of the glyph it lies in (a stroke fully
      // inside the solid frame), and it must not turn a counter it
      // covers into solid (a counter keeps only the part the stroke
      // does not cover). See booleanUnionContoursOrNull.
      const nextContours =
        getStrokeConfig().autoUnionBrush && currentContours.length > 0
          ? unionContours([...currentContours, finalizedContour], 1.2, false, {
              solidIds: new Set([finalizedContour.id]),
            })
          : [...currentContours, finalizedContour];
      onCommitHistory?.();
      contoursRef.current = nextContours;
      onChangeContours(nextContours, { skipHistory: true });
      lastBrushPointRef.current = {
        x: commitPts[commitPts.length - 1].x,
        y: commitPts[commitPts.length - 1].y,
        time: Date.now(),
      };
    }
    strokeBrushConfigRef.current = null;
    return true;
  }, [
    ingestRawEvents,
    getProcessedBrushContour,
    getStrokeConfig,
    contoursRef,
    onChangeContours,
    onCommitHistory,
    zoom,
    hideStabilizerOverlay,
  ]);

  const handleBrushPointerUp = useCallback(
    (e: React.PointerEvent<SVGSVGElement>): boolean => {
      if (
        toolMode !== 'brush' ||
        (brushStrokePointsRef.current.length === 0 &&
          pendingBrushEventsRef.current.length === 0 &&
          freehandPointsRef.current.length === 0)
      ) {
        return false;
      }

      // The dispatcher also routes a second finger's pointerdown through
      // this handler when a pinch starts, to finalize the stroke in
      // progress. That event carries the second finger's pointerId, not
      // the stroke pointer's. A tap-shaped stroke finalized that way is
      // the first finger of a pinch gesture, not a dot, so suppress the
      // tap-dot there (a real stroke is still committed, as before).
      // When the pointerId is missing or matches the stroke pointer, the
      // stroke pointer itself lifted and a tap may stamp a dot.
      const strokePointerId = brushStrokePointerIdRef.current;
      const allowTapDot =
        strokePointerId === null ||
        typeof e.pointerId !== 'number' ||
        e.pointerId === strokePointerId;
      const stabilizerActive = getStabilizerRadiusCanvas(stabilizerStrength, zoom) > 0;
      if (
        allowTapDot &&
        !wasStraightModeRef.current &&
        !stabilizerActive &&
        typeof e.clientX === 'number' &&
        Number.isFinite(e.clientX) &&
        typeof e.clientY === 'number' &&
        Number.isFinite(e.clientY)
      ) {
        noteTapContactSize(e.width, e.height);
        pendingBrushEventsRef.current.push({
          clientX: e.clientX,
          clientY: e.clientY,
          pressure: e.pressure,
          timeStamp: getBrushEventTimeStamp(e.timeStamp),
          pointerType: e.pointerType,
        });
      }
      return finalizeBrushDrawing({ allowTapDot });
    },
    [toolMode, finalizeBrushDrawing, noteTapContactSize, stabilizerStrength, zoom]
  );

  const isActivelyDrawing = useCallback(() => {
    return brushStrokePointsRef.current.length > 0;
  }, []);

  return {
    brushStrokePointsRef,
    activeBrushPathRef,
    activeBrushSvgDRef,
    stabilizerOverlayRef,
    resetBrushDrawing,
    finalizeBrushDrawing,
    handleBrushPointerDown,
    handleBrushPointerMove,
    handleBrushPointerUp,
    isActivelyDrawing,
  };
}
