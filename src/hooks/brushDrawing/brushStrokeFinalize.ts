import type { MutableRefObject } from 'react';
import type { PathContour, StrokePoint } from '../../types';
import { unionContours } from '../../utils/path';
import {
  classifyBrushTap,
  getBrushContourPoints,
  trimTerminalJitter,
} from '../../utils/brush';
import type { BrushStrokeConfig, MouseSpeedAnchor } from './brushDrawingTypes';

export interface CommitFinalizedBrushStrokeParams {
  pts: StrokePoint[];
  zoom: number;
  startTimeMs: number;
  startPos: { x: number; y: number };
  tapContactSize: number | undefined;
  allowTapDot: boolean;
  config: BrushStrokeConfig;
  contoursRef: MutableRefObject<PathContour[]>;
  getProcessedBrushContour: (pts: StrokePoint[], isFinalize?: boolean) => PathContour;
  onCommitHistory?: () => void;
  onChangeContours: (newContours: PathContour[], options?: { skipHistory?: boolean }) => void;
}

export function commitFinalizedBrushStroke({
  pts,
  zoom,
  startTimeMs,
  startPos,
  tapContactSize,
  allowTapDot,
  config,
  contoursRef,
  getProcessedBrushContour,
  onCommitHistory,
  onChangeContours,
}: CommitFinalizedBrushStrokeParams): { committed: boolean; lastPoint?: MouseSpeedAnchor } {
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
  const duration = Math.max(0, nowMs - startTimeMs);
  const classification = classifyBrushTap(
    pts,
    startPos,
    duration,
    pts[0]?.pointerType,
    tapContactSize,
    zoom
  );

  // A tap-dot is only stamped when the stroke pointer itself lifted.
  // When allowTapDot is false the finalize was triggered by a different
  // pointer (e.g. the second finger of a pinch), so a tap-shaped
  // stroke is the first finger of a gesture, not a dot.
  if (
    classification === 'accidental' ||
    (classification === 'tapDot' && !allowTapDot)
  ) {
    return { committed: false };
  }

  // A finger tap stamps a minimum-size dot at the tap position: reduce
  // the tap to its first point so the outline builder takes its
  // single-point dot branch (a circle of radius max(6, width/2) for the
  // brush style, a square/circle for the sharp styles) instead of a
  // sliver from two near-identical points.
  const commitPts = classification === 'tapDot' ? [pts[0]] : pts;
  if (commitPts.length === 0) {
    return { committed: false };
  }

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
  const isFoldedSlitStyle =
    config.brushStyle === 'double_line' || config.brushStyle === 'dotted';
  const shouldUnion =
    Boolean(config.autoUnionBrush) &&
    (currentContours.length > 0 || !isFoldedSlitStyle);
  const nextContours = shouldUnion
    ? unionContours([...currentContours, finalizedContour], 1.2, false, {
        solidIds: new Set([finalizedContour.id]),
      })
    : [...currentContours, finalizedContour];
  onCommitHistory?.();
  contoursRef.current = nextContours;
  onChangeContours(nextContours, { skipHistory: true });
  return {
    committed: true,
    lastPoint: {
      x: commitPts[commitPts.length - 1].x,
      y: commitPts[commitPts.length - 1].y,
      time: Date.now(),
    },
  };
}
