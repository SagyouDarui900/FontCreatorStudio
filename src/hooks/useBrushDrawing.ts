import React, { useRef, useCallback, useEffect } from 'react';
import {
  StrokePoint,
  Point,
  PathContour,
} from '../types';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import {
  unionContours,
  generateStraightStrokePoints,
} from '../utils/path';
import {
  calibrateStylusPressure,
  isRawNonStylusPressure,
  getBrushEventTimeStamp,
  trimTerminalJitter,
  classifyBrushTap,
  getBrushContourPoints,
  getDecimatedPointsForLivePreview,
  getStabilizerRadiusCanvas,
} from '../utils/brush';
import {
  BrushStrokeConfig,
  MouseSpeedAnchor,
  PendingBrushEvent,
  UseBrushDrawingOptions,
  UseBrushDrawingReturn,
  buildBrushContour,
  buildLiveBrushPreviewSvgPath,
} from './brushDrawing/brushDrawingTypes';
import {
  computeStraightRulerEndPoint,
  ingestBrushStrokeEvents,
} from './brushDrawing/brushEventIngest';

// Re-export for backwards compatibility
export { getDecimatedPointsForLivePreview, buildBrushContour, buildLiveBrushPreviewSvgPath };
export type { BrushStrokeConfig, UseBrushDrawingOptions, UseBrushDrawingReturn };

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
  const pendingBrushEventsRef = useRef<PendingBrushEvent[]>([]);
  const activeBrushPathRef = useRef<SVGPathElement | null>(null);
  const stabilizerOverlayRef = useRef<SVGGElement | null>(null);
  const stabilizerAnchorRef = useRef<Point | null>(null);
  const rawPointerTargetRef = useRef<Point | null>(null);
  const activeBrushSvgDRef = useRef<string>('');
  const brushRafIdRef = useRef<number | null>(null);
  const mouseSmoothSpeedRef = useRef<number>(0.5);
  const mouseSpeedAnchorRef = useRef<MouseSpeedAnchor | null>(null);
  const lastBrushPointRef = useRef<MouseSpeedAnchor | null>(null);
  const strokeBrushConfigRef = useRef<BrushStrokeConfig | null>(null);

  const hideStabilizerOverlay = useCallback(() => {
    const el = stabilizerOverlayRef.current;
    if (el) el.style.display = 'none';
  }, []);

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
    (events: PendingBrushEvent[], syncFreehand: boolean = false): boolean => {
      return ingestBrushStrokeEvents({
        events,
        syncFreehand,
        brushStrokePointsRef,
        freehandPointsRef,
        stabilizerAnchorRef,
        rawPointerTargetRef,
        mouseSpeedAnchorRef,
        mouseSmoothSpeedRef,
        stabilizerOverlayEl: stabilizerOverlayRef.current,
        activePressureSensitivity: strokeBrushConfigRef.current?.pressureSensitivity ?? pressureSensitivity,
        stabilizerStrength,
        zoom,
        screenToCanvas,
      });
    },
    [pressureSensitivity, screenToCanvas, zoom, stabilizerStrength]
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
        const pEnd = computeStraightRulerEndPoint({
          e,
          p0,
          isPen,
          zoom,
          snapThresholdPx: preferencesRef.current.snapThresholdPx,
          activePressureSensitivity: strokeBrushConfigRef.current?.pressureSensitivity ?? pressureSensitivity,
          customGuidelines,
          gridSettings,
          screenToCanvas,
          mouseSmoothSpeedRef,
          mouseSpeedAnchorRef,
        });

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
