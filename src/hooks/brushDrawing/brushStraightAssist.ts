import type React from 'react';
import type { MutableRefObject } from 'react';
import type { CustomGuideline, GridSettings, Point, StrokePoint } from '../../types';
import { generateStraightStrokePoints } from '../../utils/path';
import { getBrushEventTimeStamp } from '../../utils/brush';
import type { MouseSpeedAnchor, PendingBrushEvent } from './brushDrawingTypes';
import { computeStraightRulerEndPoint } from './brushEventIngest';

export interface ApplyStraightRulerMoveParams {
  e: React.PointerEvent<SVGSVGElement>;
  isPen: boolean;
  zoom: number;
  snapThresholdPx: number;
  activePressureSensitivity: 'high' | 'normal' | 'low' | 'off';
  customGuidelines: CustomGuideline[] | undefined;
  gridSettings: GridSettings | undefined;
  screenToCanvas: (clientX: number, clientY: number) => Point;
  brushStrokePointsRef: MutableRefObject<StrokePoint[]>;
  freehandPointsRef: MutableRefObject<StrokePoint[]>;
  pendingBrushEventsRef: MutableRefObject<PendingBrushEvent[]>;
  wasStraightModeRef: MutableRefObject<boolean>;
  brushRafIdRef: MutableRefObject<number | null>;
  activeBrushPathRef: MutableRefObject<SVGPathElement | null>;
  activeBrushSvgDRef: MutableRefObject<string>;
  mouseSmoothSpeedRef: MutableRefObject<number>;
  mouseSpeedAnchorRef: MutableRefObject<MouseSpeedAnchor | null>;
  ingestRawEvents: (events: PendingBrushEvent[], syncFreehand?: boolean) => boolean;
  getLivePreviewSvgPath: (pts: StrokePoint[]) => string;
  hideStabilizerOverlay: () => void;
}

export function applyStraightRulerMove({
  e,
  isPen,
  zoom,
  snapThresholdPx,
  activePressureSensitivity,
  customGuidelines,
  gridSettings,
  screenToCanvas,
  brushStrokePointsRef,
  freehandPointsRef,
  pendingBrushEventsRef,
  wasStraightModeRef,
  brushRafIdRef,
  activeBrushPathRef,
  activeBrushSvgDRef,
  mouseSmoothSpeedRef,
  mouseSpeedAnchorRef,
  ingestRawEvents,
  getLivePreviewSvgPath,
  hideStabilizerOverlay,
}: ApplyStraightRulerMoveParams): void {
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
  const originPts =
    freehandPointsRef.current.length > 0 ? freehandPointsRef.current : brushStrokePointsRef.current;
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
    snapThresholdPx,
    activePressureSensitivity,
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
}

export function enqueueCoalescedBrushEvents(
  e: React.PointerEvent<SVGSVGElement>,
  pendingBrushEventsRef: MutableRefObject<PendingBrushEvent[]>,
  noteTapContactSize: (width?: number, height?: number) => void
): void {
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
}
