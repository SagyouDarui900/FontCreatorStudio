import { StrokePoint } from '../../types';

/** Maximum number of points fed to the live preview path generator. */
export const MAX_LIVE_PREVIEW_POINTS = 160;

/**
 * Points a brush contour is built from, shared by the live preview and
 * the commit. Strokes over 96 points are decimated to at most 160, so
 * the committed contour is exactly the shape the preview showed. The
 * decimation keeps every Nth point plus the stroke tip; smoothing still
 * runs over the resulting list. Using the full point list for the commit
 * would keep slightly more fine detail on very long strokes, but the
 * shape would then differ from the preview.
 */
export const getBrushContourPoints = (pts: StrokePoint[]): StrokePoint[] =>
  pts.length > 96 ? getDecimatedPointsForLivePreview(pts) : pts;

/**
 * Decimate points for fast live stroke rendering during rapid pointermove events.
 * Keeps the existing every-other-point sampling for ordinary strokes, and
 * widens the stride only once the halved count would exceed
 * MAX_LIVE_PREVIEW_POINTS, so short strokes render exactly as before.
 * The last point is always kept so the stroke tip tracks the pointer.
 */
export const getDecimatedPointsForLivePreview = (pts: StrokePoint[]): StrokePoint[] => {
  if (pts.length <= 4) return pts;
  const stride = Math.max(2, Math.ceil(pts.length / MAX_LIVE_PREVIEW_POINTS));
  const out: StrokePoint[] = [];
  for (let i = 0; i < pts.length; i += stride) out.push(pts[i]);
  const last = pts[pts.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  return out;
};

/**
 * Computes effective smoothing intensity based on auto-smooth setting, preset strength, and manual slider.
 */
export function calculateEffectiveSmoothing(
  autoSmoothBrush?: boolean,
  smoothStrength?: 'light' | 'standard' | 'strong' | 'mild',
  smoothingIntensity: number = 50
): number {
  if (!autoSmoothBrush) {
    return smoothingIntensity;
  }
  if (smoothStrength === 'strong') {
    return Math.max(82, smoothingIntensity);
  }
  if (smoothStrength === 'standard') {
    return Math.max(62, smoothingIntensity);
  }
  return Math.max(40, smoothingIntensity);
}

/**
 * M12: the effective smoothing for a pen preset, using the same
 * calculation as the canvas drawing path (buildBrushContour). The
 * modal preview and scratchpad must use this instead of the raw
 * smoothingIntensity, or the preview shows a different smoothness
 * than the stroke actually drawn.
 */
export function effectiveSmoothingForPreset(preset: {
  autoSmoothBrush?: boolean;
  smoothStrength?: 'light' | 'standard' | 'strong' | 'mild';
  smoothingIntensity?: number;
}): number {
  return calculateEffectiveSmoothing(
    preset.autoSmoothBrush,
    preset.smoothStrength,
    preset.smoothingIntensity ?? 50
  );
}
