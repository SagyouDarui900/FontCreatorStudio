import { StrokePoint } from '../../types';

/** Maximum number of points fed to the live preview path generator. */
export const MAX_LIVE_PREVIEW_POINTS = 160;

/**
 * Points a brush contour is built from, shared by the live preview and
 * the commit. Strokes up to MAX_LIVE_PREVIEW_POINTS (160) keep every
 * point; longer strokes are evenly sampled down to exactly
 * MAX_LIVE_PREVIEW_POINTS points (including first and last), avoiding
 * the abrupt halving jump at a stride boundary while ensuring the
 * committed contour matches the live preview.
 */
export const getBrushContourPoints = (pts: StrokePoint[]): StrokePoint[] => {
  if (pts.length <= MAX_LIVE_PREVIEW_POINTS) return pts;
  const out: StrokePoint[] = [];
  const lastIdx = pts.length - 1;
  const step = lastIdx / (MAX_LIVE_PREVIEW_POINTS - 1);
  for (let i = 0; i < MAX_LIVE_PREVIEW_POINTS - 1; i++) {
    out.push(pts[Math.round(i * step)]);
  }
  out.push(pts[lastIdx]);
  return out;
};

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
