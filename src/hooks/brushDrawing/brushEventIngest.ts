import React from 'react';
import { CustomGuideline, GridSettings, Point, StrokePoint } from '../../types';
import { getSnapThreshold } from '../../utils/snap';
import { snapToStraightAngle } from '../../utils/path';
import {
  blendStrokePressure,
  calibrateStylusPressure,
  computeMouseSpeedPressure,
  getBrushEventTimeStamp,
  getStabilizerRadiusCanvas,
  isRawNonStylusPressure,
  stepLazyStringStabilizer,
} from '../../utils/brush';
import {
  MouseSpeedAnchor,
  PendingBrushEvent,
  updateStabilizerSvgOverlay,
} from './brushDrawingTypes';

export interface IngestBrushEventsParams {
  events: PendingBrushEvent[];
  syncFreehand: boolean;
  brushStrokePointsRef: React.MutableRefObject<StrokePoint[]>;
  freehandPointsRef: React.MutableRefObject<StrokePoint[]>;
  stabilizerAnchorRef: React.MutableRefObject<Point | null>;
  rawPointerTargetRef: React.MutableRefObject<Point | null>;
  mouseSpeedAnchorRef: React.MutableRefObject<MouseSpeedAnchor | null>;
  mouseSmoothSpeedRef: React.MutableRefObject<number>;
  stabilizerOverlayEl: SVGGElement | null;
  activePressureSensitivity: 'high' | 'normal' | 'low' | 'off';
  stabilizerStrength: number;
  zoom: number;
  screenToCanvas: (clientX: number, clientY: number) => Point;
}

export function ingestBrushStrokeEvents({
  events,
  syncFreehand,
  brushStrokePointsRef,
  freehandPointsRef,
  stabilizerAnchorRef,
  rawPointerTargetRef,
  mouseSpeedAnchorRef,
  mouseSmoothSpeedRef,
  stabilizerOverlayEl,
  activePressureSensitivity,
  stabilizerStrength,
  zoom,
  screenToCanvas,
}: IngestBrushEventsParams): boolean {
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
    updateStabilizerSvgOverlay(
      stabilizerOverlayEl,
      stabilizerAnchorRef.current,
      rawPointerTargetRef.current,
      stabilizerRadius,
      zoom
    );
  }

  return hasNewPoints;
}

export interface StraightRulerEndPointParams {
  e: React.PointerEvent<SVGSVGElement>;
  p0: StrokePoint;
  isPen: boolean;
  zoom: number;
  snapThresholdPx: number;
  activePressureSensitivity: 'high' | 'normal' | 'low' | 'off';
  customGuidelines?: CustomGuideline[];
  gridSettings?: GridSettings;
  screenToCanvas: (clientX: number, clientY: number) => Point;
  mouseSmoothSpeedRef: React.MutableRefObject<number>;
  mouseSpeedAnchorRef: React.MutableRefObject<MouseSpeedAnchor | null>;
}

export function computeStraightRulerEndPoint({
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
}: StraightRulerEndPointParams): StrokePoint {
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
    const threshold = getSnapThreshold(zoom, snapThresholdPx);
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

  return {
    x: endX,
    y: endY,
    pressure: pres,
    time: eventTime,
    pointerType: e.pointerType,
  };
}
