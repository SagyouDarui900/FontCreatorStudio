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
  const n = pts.length;
  if (n <= MAX_LIVE_PREVIEW_POINTS) return pts;

  // Compute cumulative arc length along raw samples
  const cumArc = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    cumArc[i] = cumArc[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  const totalArc = cumArc[n - 1];
  if (totalArc <= 1e-6) {
    const out: StrokePoint[] = [];
    const lastIdx = n - 1;
    const step = lastIdx / (MAX_LIVE_PREVIEW_POINTS - 1);
    for (let i = 0; i < MAX_LIVE_PREVIEW_POINTS - 1; i++) {
      out.push(pts[Math.round(i * step)]);
    }
    out.push(pts[lastIdx]);
    return out;
  }

  // 1. Score interior vertices by geometric turn/chord deviation + pressure inflection
  const scores = new Float64Array(n);
  const candidates: number[] = [];
  for (let i = 1; i < n - 1; i++) {
    const aIdx = Math.max(0, i - 2);
    const cIdx = Math.min(n - 1, i + 2);
    const a = pts[aIdx];
    const b = pts[i];
    const c = pts[cIdx];

    const v1x = b.x - a.x;
    const v1y = b.y - a.y;
    const v2x = c.x - b.x;
    const v2y = c.y - b.y;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);

    let turn = 0;
    let chordDev = 0;
    if (l1 > 0.5 && l2 > 0.5) {
      const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
      turn = Math.acos(cos);
      const chordLen = Math.hypot(c.x - a.x, c.y - a.y) || 1;
      chordDev = Math.abs((c.y - a.y) * b.x - (c.x - a.x) * b.y + c.x * a.y - c.y * a.x) / chordLen;
    }

    const pPrev = pts[i - 1].pressure ?? 0.5;
    const pCurr = b.pressure ?? 0.5;
    const pNext = pts[i + 1].pressure ?? 0.5;
    const pDev = Math.abs(pCurr - 0.5 * (pPrev + pNext));

    if (turn >= 0.45 || chordDev >= 2.2 || pDev >= 0.08) {
      scores[i] = turn * 18 + chordDev * 2.5 + pDev * 35;
      candidates.push(i);
    }
  }

  // Keep highest-scoring non-adjacent key points (up to 40% of budget)
  const maxAnchors = Math.floor(MAX_LIVE_PREVIEW_POINTS * 0.4);
  candidates.sort((i, j) => scores[j] - scores[i]);
  const pickedMask = new Uint8Array(n);
  pickedMask[0] = 1;
  pickedMask[n - 1] = 1;
  const keyIndices: number[] = [];
  for (const idx of candidates) {
    if (keyIndices.length >= maxAnchors) break;
    if (pickedMask[idx] || pickedMask[idx - 1] || pickedMask[idx + 1]) continue;
    if (scores[idx] >= scores[idx - 1] && scores[idx] >= scores[idx + 1]) {
      pickedMask[idx] = 1;
      keyIndices.push(idx);
    }
  }
  keyIndices.sort((a, b) => a - b);

  const anchors = [0, ...keyIndices, n - 1];
  const intervalCount = anchors.length - 1;
  const remainingBudget = MAX_LIVE_PREVIEW_POINTS - anchors.length;

  // 2. Distribute remaining points proportionally by arc length across spans
  const counts = new Int32Array(intervalCount);
  const avail = new Int32Array(intervalCount);
  const remFracs: { idx: number; frac: number }[] = [];
  let assigned = 0;

  for (let m = 0; m < intervalCount; m++) {
    avail[m] = Math.max(0, anchors[m + 1] - anchors[m] - 1);
    const spanLen = cumArc[anchors[m + 1]] - cumArc[anchors[m]];
    const exact = (remainingBudget * spanLen) / totalArc;
    const base = Math.min(avail[m], Math.floor(exact));
    counts[m] = base;
    assigned += base;
    if (base < avail[m]) {
      remFracs.push({ idx: m, frac: exact - base });
    }
  }

  let leftover = remainingBudget - assigned;
  if (leftover > 0 && remFracs.length > 0) {
    remFracs.sort((a, b) => b.frac - a.frac);
    let r = 0;
    while (leftover > 0 && r < remFracs.length) {
      const m = remFracs[r].idx;
      if (counts[m] < avail[m]) {
        counts[m]++;
        leftover--;
      }
      r++;
    }
  }

  // 3. Assemble strictly ordered output using arc-length sampling within each span
  const out: StrokePoint[] = [];
  for (let m = 0; m < intervalCount; m++) {
    const idxA = anchors[m];
    const idxB = anchors[m + 1];
    out.push(pts[idxA]);

    const k = counts[m];
    if (k > 0) {
      const arcA = cumArc[idxA];
      const spanLen = cumArc[idxB] - arcA;
      let cursor = idxA + 1;
      for (let t = 1; t <= k; t++) {
        const targetArc = arcA + (spanLen * t) / (k + 1);
        const maxAllowed = idxB - (k - t + 1);
        while (cursor < maxAllowed && cumArc[cursor] < targetArc) {
          cursor++;
        }
        // Choose closer of cursor-1 and cursor if cursor > minAllowed
        out.push(pts[cursor]);
        cursor++;
      }
    }
  }
  out.push(pts[n - 1]);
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
