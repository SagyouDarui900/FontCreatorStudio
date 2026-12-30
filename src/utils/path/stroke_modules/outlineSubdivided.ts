import {
  PathContour,
  Point,
  StrokePoint,
  BrushStyle,
  PressureCurveConfig,
  UserPenPreset,
} from "../../../types";
import { createSharpAngularContour, createPolygonContour, createSharpRoundedContour } from "./sharpContours";
import {
  applyBrushFlex,
  clampHalfWidth,
} from "./presetWidth";
import {
  buildDoubleLineLoop,
  buildDottedLoop,
  buildSinglePointDotContour,
  resolveDoubleLineGapPx,
  resolveDottedSpacingPx,
} from "./outlineSpecialStrokes";
import { computeStrokeHalfWidths } from "./outlineWidthCalc";
import {
  buildCappedStrokeLoop,
  finalizeOutlineContour,
} from "./outlineLoopAndBezier";

export interface SubdividedStrokeOptions {
  /** Target distance between fine sub-segments in font units (default: 1.25) */
  subdivisionStep?: number;
  /** Density level for sub-segmentation: 'ultra' (0.8px), 'high' (1.25px), 'normal' (1.8px) */
  density?: 'ultra' | 'high' | 'normal';
  /** Whether to use adaptive sub-segmentation that increases density where pressure changes fast */
  adaptiveDensity?: boolean;
  /** Width smoothing passes for pressure transitions */
  widthSmoothingPasses?: number;
  /** Custom Pen / Brush preset parameters (ibisPaint brush parameters) */
  customPreset?: Partial<UserPenPreset>;
  /** Disable automatic straightening for curved preview or delicate calligraphic strokes */
  disableAutoStraight?: boolean;
}



/**
 * Convert freehand stroke points (with optional stylus pressure & timing) into a closed smoothed or angular vector outline
 */
export function strokePointsToOutline(
  points: (Point | StrokePoint)[],
  strokeWidth: number = 40,
  style: BrushStyle = 'brush',
  roundCap: boolean = true,
  pressureSensitivity: 'high' | 'normal' | 'low' | 'off' = 'normal',
  pressureCurve?: PressureCurveConfig | null,
  smoothingIntensity: number = 50,
  options?: SubdividedStrokeOptions
): PathContour {
  // カクカク角筆・ポリゴン筆は専用の幾何学的マイター角・直線セグメント生成ルーチンを使用
  // 多角形ペンは角筆と別ルーチン（以前は同じ関数で輪郭が同一だった）。
  // 3種とも筆圧とカスタム設定が反映される。
  if (style === 'sharp') {
    return createSharpAngularContour(points, strokeWidth, pressureSensitivity, pressureCurve, {
      customPreset: options?.customPreset,
    });
  }
  if (style === 'polygon') {
    return createPolygonContour(points, strokeWidth, pressureSensitivity, pressureCurve, {
      customPreset: options?.customPreset,
    });
  }

  // カクカク角丸筆は幾何学直線骨格＋角丸フィレット・ラウンドキャップルーチンを使用
  if (style === 'sharp_round') {
    return createSharpRoundedContour(points, strokeWidth, pressureSensitivity, pressureCurve, {
      customPreset: options?.customPreset,
    });
  }

  const cp = options?.customPreset;

  // Stabilization method: 'pre' (default) smooths the raw centreline
  // before resampling; 'post' leaves the centreline raw and carries the
  // correction in the width smoothing after the outline is computed.
  const isPostStabilization = cp?.stabilizationMethod === 'post';
  // speedStabilization: extra smoothing strength applied where the stroke
  // is fast (0 at the default, so existing strokes are unchanged).
  const speedStabNorm = Math.max(0, Math.min(1, (cp?.speedStabilization ?? 0) / 100));

  if (points.length < 2) {
    return buildSinglePointDotContour(points[0], strokeWidth, style, cp);
  }

  // 1. Initial point extraction with jitter filtration
  const intensityNorm = Math.max(0, Math.min(100, smoothingIntensity)) / 100;
  const rawPts: { x: number; y: number; pressure: number; time?: number; pointerType?: string }[] = [];
  const minJitterDistSq = intensityNorm <= 0.05 ? 0.25 : 0.8;

  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    let pres = 0.5;
    if (
      pressureSensitivity !== 'off' &&
      'pressure' in pt &&
      typeof pt.pressure === 'number' &&
      Number.isFinite(pt.pressure) &&
      pt.pressure >= 0
    ) {
      pres = Math.max(0, Math.min(1, pt.pressure));
    }
    const t = 'time' in pt && typeof pt.time === 'number' ? pt.time : undefined;
    const ptrType = 'pointerType' in pt && typeof pt.pointerType === 'string' ? pt.pointerType : undefined;
    if (rawPts.length === 0) {
      rawPts.push({ x: pt.x, y: pt.y, pressure: pres, time: t, pointerType: ptrType });
    } else {
      const prev = rawPts[rawPts.length - 1];
      const dx = pt.x - prev.x;
      const dy = pt.y - prev.y;
      if (dx * dx + dy * dy >= minJitterDistSq) {
        rawPts.push({ x: pt.x, y: pt.y, pressure: pres, time: t, pointerType: ptrType });
      } else if (ptrType === 'pen' && prev.pointerType === 'pen') {
        prev.pressure = pres;
        if (t !== undefined) prev.time = t;
      }
    }
  }

  if (rawPts.length < 2) {
    const p = rawPts[0] || { x: 500, y: 500, pressure: 0.5 };
    return strokePointsToOutline([p], strokeWidth, style, roundCap, pressureSensitivity, pressureCurve, smoothingIntensity, options);
  }

  const numRaw = rawPts.length;

  // Check if stroke was created using a mouse or touch
  const isMouseInput = rawPts.some((p) => p.pointerType === 'mouse');
  const isTouchInput = rawPts.some((p) => p.pointerType === 'touch');
  const isPointerSmoothedInput = isMouseInput || isTouchInput;

  // For mouse/touch inputs: gentle 1px sub-pixel noise filtering without cutting sharp corners
  if (isPointerSmoothedInput && rawPts.length >= 4) {
    const origX = rawPts.map((p) => p.x);
    const origY = rawPts.map((p) => p.y);
    for (let i = 1; i < rawPts.length - 1; i++) {
      rawPts[i].x = origX[i - 1] * 0.10 + origX[i] * 0.80 + origX[i + 1] * 0.10;
      rawPts[i].y = origY[i - 1] * 0.10 + origY[i] * 0.80 + origY[i + 1] * 0.10;
    }
  }

  // legacyStabilization: the old pre-correction, one 3-point box pass over
  // the raw centreline before arc lengths are computed. Off by default,
  // so existing strokes are unchanged.
  if (cp?.legacyStabilization && rawPts.length >= 3) {
    const origX = rawPts.map((p) => p.x);
    const origY = rawPts.map((p) => p.y);
    for (let i = 1; i < rawPts.length - 1; i++) {
      rawPts[i].x = origX[i - 1] * 0.25 + origX[i] * 0.5 + origX[i + 1] * 0.25;
      rawPts[i].y = origY[i - 1] * 0.25 + origY[i] * 0.5 + origY[i + 1] * 0.25;
    }
  }

  // Compute cumulative physical arc-length along raw points
  const rawArcLengths = new Float64Array(numRaw);
  for (let i = 1; i < numRaw; i++) {
    const dx = rawPts[i].x - rawPts[i - 1].x;
    const dy = rawPts[i].y - rawPts[i - 1].y;
    rawArcLengths[i] = rawArcLengths[i - 1] + Math.hypot(dx, dy);
  }
  const totalRawArcLen = rawArcLengths[numRaw - 1];

  // Auto-Straight Line Detection
  if (numRaw >= 4 && totalRawArcLen > 25) {
    const pStart = rawPts[0];
    const pEnd = rawPts[numRaw - 1];
    const chordDist = Math.hypot(pEnd.x - pStart.x, pEnd.y - pStart.y);
    const straightnessRatio = chordDist / totalRawArcLen;

    if (chordDist > 1) {
      const dx = pEnd.x - pStart.x;
      const dy = pEnd.y - pStart.y;
      let maxDev = 0;
      for (let i = 1; i < numRaw - 1; i++) {
        const dev = Math.abs(dy * rawPts[i].x - dx * rawPts[i].y + pEnd.x * pStart.y - pEnd.y * pStart.x) / chordDist;
        if (dev > maxDev) maxDev = dev;
      }

      const isAutoStraight =
        !options?.disableAutoStraight &&
        straightnessRatio > 0.998 &&
        maxDev < Math.min(1.8, totalRawArcLen * 0.012);
      if (isAutoStraight) {
        for (let i = 1; i < numRaw - 1; i++) {
          const t = rawArcLengths[i] / totalRawArcLen;
          rawPts[i].x = pStart.x + dx * t;
          rawPts[i].y = pStart.y + dy * t;
        }
      }
    }
  }

  // Calculate instantaneous velocities (px/ms)
  const rawSpeeds = new Float64Array(numRaw);
  let validTimeCount = 0;
  for (let i = 1; i < numRaw; i++) {
    const t1 = rawPts[i].time;
    if (typeof t1 === 'number') {
      let j = i - 1;
      while (j > 0 && typeof rawPts[j].time === 'number' && t1 - rawPts[j].time! < 8) {
        j--;
      }
      const t0 = rawPts[j].time;
      if (typeof t0 === 'number' && t1 > t0) {
        const dt = Math.max(2, t1 - t0);
        const ds = rawArcLengths[i] - rawArcLengths[j];
        rawSpeeds[i] = Math.max(0.08, Math.min(2.5, ds / dt));
        validTimeCount++;
        continue;
      }
    }
    rawSpeeds[i] = rawSpeeds[i - 1] || 0.5;
  }
  if (validTimeCount > 0) {
    rawSpeeds[0] = rawSpeeds[1] || 0.5;
    const speedPasses = isPointerSmoothedInput ? 4 : 2;
    for (let p = 0; p < speedPasses; p++) {
      for (let i = 1; i < numRaw - 1; i++) {
        rawSpeeds[i] = (rawSpeeds[i - 1] + rawSpeeds[i] * 2 + rawSpeeds[i + 1]) * 0.25;
      }
    }
  } else {
    rawSpeeds.fill(0.5);
  }

  // 2. Continuous Spatial Gaussian smoothing
  const smoothX = new Float64Array(numRaw);
  const smoothY = new Float64Array(numRaw);
  const smoothP = new Float64Array(numRaw);
  const smoothV = new Float64Array(numRaw);

  // Mean speed of the stroke (px/ms, normalized to 0-1), used by the
  // 'post' stabilization width passes below.
  let meanSpeedNorm = 0;
  if (numRaw > 0) {
    let speedSum = 0;
    for (let i = 0; i < numRaw; i++) speedSum += rawSpeeds[i];
    meanSpeedNorm = Math.max(0, Math.min(1, speedSum / numRaw / 2.5));
  }

  if (numRaw >= 3 && intensityNorm > 0.05 && totalRawArcLen > 2 && !isPostStabilization) {
    const baseSigma = isPointerSmoothedInput ? 2.2 : 1.8;
    const maxSigmaBonus = isPointerSmoothedInput ? 11.0 : 13.0;
    const sigma = baseSigma + maxSigmaBonus * intensityNorm;

    for (let i = 0; i < numRaw; i++) {
      // speedStabilization widens the smoothing kernel where the stroke
      // is fast; at the default 0 the kernel is the previous one.
      const localSpeedNorm = Math.max(0, Math.min(1, (rawSpeeds[i] - 0.5) / 2.0));
      const sigmaI = sigma * (1 + speedStabNorm * localSpeedNorm);
      const filterRadius = sigmaI * 2.5;
      const twoSigmaSq = 2 * sigmaI * sigmaI;

      if (i === 0 || i === numRaw - 1) {
        smoothX[i] = rawPts[i].x;
        smoothY[i] = rawPts[i].y;
        smoothP[i] = rawPts[i].pressure;
        smoothV[i] = rawSpeeds[i];
        continue;
      }

      const sCenter = rawArcLengths[i];
      let sumW = 0;
      let sumX = 0;
      let sumY = 0;
      let sumP = 0;
      let sumV = 0;

      for (let j = i; j >= 0; j--) {
        const ds = sCenter - rawArcLengths[j];
        if (ds > filterRadius) break;
        const w = Math.exp(-(ds * ds) / twoSigmaSq);
        sumW += w;
        sumX += rawPts[j].x * w;
        sumY += rawPts[j].y * w;
        sumP += rawPts[j].pressure * w;
        sumV += rawSpeeds[j] * w;
      }
      for (let j = i + 1; j < numRaw; j++) {
        const ds = rawArcLengths[j] - sCenter;
        if (ds > filterRadius) break;
        const w = Math.exp(-(ds * ds) / twoSigmaSq);
        sumW += w;
        sumX += rawPts[j].x * w;
        sumY += rawPts[j].y * w;
        sumP += rawPts[j].pressure * w;
        sumV += rawSpeeds[j] * w;
      }

      if (sumW > 0.0001) {
        const distFromEnd = Math.min(sCenter, totalRawArcLen - sCenter);
        const endBlend = Math.min(1.0, distFromEnd / Math.max(3.0, sigmaI * 0.75));
        smoothX[i] = rawPts[i].x * (1 - endBlend) + (sumX / sumW) * endBlend;
        smoothY[i] = rawPts[i].y * (1 - endBlend) + (sumY / sumW) * endBlend;
        smoothP[i] = rawPts[i].pressure * (1 - endBlend) + (sumP / sumW) * endBlend;
        smoothV[i] = rawSpeeds[i] * (1 - endBlend) + (sumV / sumW) * endBlend;
      } else {
        smoothX[i] = rawPts[i].x;
        smoothY[i] = rawPts[i].y;
        smoothP[i] = rawPts[i].pressure;
        smoothV[i] = rawSpeeds[i];
      }
    }
  } else {
    for (let i = 0; i < numRaw; i++) {
      smoothX[i] = rawPts[i].x;
      smoothY[i] = rawPts[i].y;
      smoothP[i] = rawPts[i].pressure;
      smoothV[i] = rawSpeeds[i];
    }
  }

  // Monotone Cubic Hermite Tangents
  const pTangents = new Float64Array(numRaw);
  if (numRaw >= 2) {
    const secants = new Float64Array(numRaw - 1);
    for (let k = 0; k < numRaw - 1; k++) {
      const ds = Math.max(0.001, rawArcLengths[k + 1] - rawArcLengths[k]);
      secants[k] = (smoothP[k + 1] - smoothP[k]) / ds;
    }
    pTangents[0] = secants[0];
    pTangents[numRaw - 1] = secants[numRaw - 2];
    for (let k = 1; k < numRaw - 1; k++) {
      if (secants[k - 1] * secants[k] <= 0) {
        pTangents[k] = 0;
      } else {
        pTangents[k] = (secants[k - 1] + secants[k]) * 0.5;
      }
    }
  }

  const evalHermitePressure = (k: number, u: number, h: number): number => {
    const p0 = smoothP[k];
    const p1 = smoothP[k + 1];
    const m0 = pTangents[k] * h;
    const m1 = pTangents[k + 1] * h;
    const u2 = u * u;
    const u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;
    const val = h00 * p0 + h10 * m0 + h01 * p1 + h11 * m1;
    return Math.max(0.0, Math.min(1.0, val));
  };

  const evalCentripetalCatmullRom = (
    p0x: number, p0y: number,
    p1x: number, p1y: number,
    p2x: number, p2y: number,
    p3x: number, p3y: number,
    u: number
  ): { x: number; y: number } => {
    const d01 = Math.pow(Math.hypot(p1x - p0x, p1y - p0y), 0.5) || 0.0001;
    const d12 = Math.pow(Math.hypot(p2x - p1x, p2y - p1y), 0.5) || 0.0001;
    const d23 = Math.pow(Math.hypot(p3x - p2x, p3y - p2y), 0.5) || 0.0001;

    const t0 = 0;
    const t1 = t0 + d01;
    const t2 = t1 + d12;
    const t3 = t2 + d23;

    const t = t1 + u * (t2 - t1);

    const a1x = ((t1 - t) * p0x + (t - t0) * p1x) / (t1 - t0);
    const a1y = ((t1 - t) * p0y + (t - t0) * p1y) / (t1 - t0);
    const a2x = ((t2 - t) * p1x + (t - t1) * p2x) / (t2 - t1);
    const a2y = ((t2 - t) * p1y + (t - t1) * p2y) / (t2 - t1);
    const a3x = ((t3 - t) * p2x + (t - t2) * p3x) / (t3 - t2);
    const a3y = ((t3 - t) * p2y + (t - t2) * p3y) / (t3 - t2);

    const b1x = ((t2 - t) * a1x + (t - t0) * a2x) / (t2 - t0);
    const b1y = ((t2 - t) * a1y + (t - t0) * a2y) / (t2 - t0);
    const b2x = ((t3 - t) * a2x + (t - t1) * a3x) / (t3 - t1);
    const b2y = ((t3 - t) * a2y + (t - t1) * a3y) / (t3 - t1);

    const cx = ((t2 - t) * b1x + (t - t1) * b2x) / (t2 - t1);
    const cy = ((t2 - t) * b1y + (t - t1) * b2y) / (t2 - t1);

    return { x: cx, y: cy };
  };

  // 3. Resample & Spline-Interpolate centerline
  const densityMultiplier = options?.density === 'ultra' ? 0.75 : options?.density === 'normal' ? 1.4 : 1.0;
  const customStep = options?.subdivisionStep;
  const stepTarget = (customStep || (intensityNorm <= 0.05 ? 1.25 : 1.25 + 0.75 * intensityNorm)) * densityMultiplier;

  // nibSpacing: the pen-tip spacing used as the outline sampling
  // interval. 1% is the default and leaves the step unchanged; 100%
  // quadruples it, so the outline is sampled more coarsely.
  const nibSpacingFactor = cp
    ? 1 + ((Math.max(1, Math.min(100, cp.nibSpacing ?? 1)) - 1) / 99) * 3
    : 1;
  const baseStepTarget = stepTarget * nibSpacingFactor;
  // jitterSpacing: deterministic per-segment variation of the sampling
  // interval, combined with nibSpacing. 0% is the default (no variation).
  const jitterSpacingNorm = cp ? Math.max(0, Math.min(100, cp.jitterSpacing ?? 0)) / 100 : 0;

  const resampled: { x: number; y: number; pressure: number; speed?: number; time?: number }[] = [];
  resampled.push({ x: smoothX[0], y: smoothY[0], pressure: smoothP[0], speed: smoothV[0], time: rawPts[0].time });

  for (let i = 0; i < numRaw - 1; i++) {
    const p0x = i > 0 ? smoothX[i - 1] : smoothX[i];
    const p0y = i > 0 ? smoothY[i - 1] : smoothY[i];
    const p1x = smoothX[i];
    const p1y = smoothY[i];
    const p1v = smoothV[i];
    const p2x = smoothX[i + 1];
    const p2y = smoothY[i + 1];
    const p2v = smoothV[i + 1];
    const p3x = i + 2 < numRaw ? smoothX[i + 2] : p2x;
    const p3y = i + 2 < numRaw ? smoothY[i + 2] : p2y;

    const segDist = Math.hypot(p2x - p1x, p2y - p1y);
    let segStep = baseStepTarget;
    if (jitterSpacingNorm > 0) {
      const spacingNoise1 = Math.sin(i * 12.9898) * 43758.5453;
      const spacingNoise = (spacingNoise1 - Math.floor(spacingNoise1) - 0.5) * 2;
      segStep = baseStepTarget * Math.max(0.5, 1 + jitterSpacingNorm * 0.5 * spacingNoise);
    }
    const subSteps = Math.max(1, Math.ceil(segDist / segStep));

    for (let s = 1; s <= subSteps; s++) {
      const u = s / subSteps;
      const pt = evalCentripetalCatmullRom(p0x, p0y, p1x, p1y, p2x, p2y, p3x, p3y, u);
      const pres = evalHermitePressure(i, u, segDist);
      const vel = p1v + (p2v - p1v) * u;
      const t0seg = rawPts[i].time;
      const t1seg = rawPts[i + 1].time;
      const segTime =
        typeof t0seg === 'number' && typeof t1seg === 'number'
          ? t0seg + (t1seg - t0seg) * u
          : undefined;
      resampled.push({ x: pt.x, y: pt.y, pressure: pres, speed: vel, time: segTime });
    }
  }

  const n = resampled.length;
  if (n < 2) {
    return strokePointsToOutline([resampled[0]], strokeWidth, style, roundCap, pressureSensitivity, pressureCurve, smoothingIntensity, options);
  }

  // jitterPosition: deterministic centreline offset. When
  // jitterConstrainPerp is true the offset is perpendicular to the stroke
  // (normal direction); otherwise it uses a pseudo-random direction.
  // Applied before cumulative distances are computed.
  if (cp?.jitterPosition && cp.jitterPosition > 0) {
    const amp = (cp.jitterPosition / 100) * Math.max(1, strokeWidth * 0.08);
    const constrainPerp = cp.jitterConstrainPerp !== false;
    for (let i = 1; i < n - 1; i++) {
      const prevP = resampled[i - 1];
      const nextP = resampled[i + 1];
      let dx = nextP.x - prevP.x;
      let dy = nextP.y - prevP.y;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len;
      dy /= len;
      const noise1 = Math.sin(i * 12.9898) * 43758.5453;
      const noise2 = Math.sin(i * 78.233) * 12543.21;
      const r1 = noise1 - Math.floor(noise1) - 0.5;
      const r2 = noise2 - Math.floor(noise2) - 0.5;
      if (constrainPerp) {
        resampled[i].x += -dy * r1 * 2 * amp;
        resampled[i].y += dx * r1 * 2 * amp;
      } else {
        resampled[i].x += r1 * 2 * amp;
        resampled[i].y += r2 * 2 * amp;
      }
    }
  }

  // 4. Cumulative distance
  const dists = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    const dx = resampled[i].x - resampled[i - 1].x;
    const dy = resampled[i].y - resampled[i - 1].y;
    dists[i] = dists[i - 1] + Math.hypot(dx, dy);
  }
  const totalLength = dists[n - 1] || 1;

  // Time-based taper (taperStartTime / taperEndTime): the taper zone is
  // the distance covered during the first/last X% of the stroke duration,
  // capped by the length-based taper zone. At the default 100% the whole
  // duration is covered, so the length-based zone applies unchanged, and
  // without timestamps the length zone applies as before. Writing speed
  // therefore changes how the entry and exit taper appear: a slow start
  // covers little distance in the same time, so the entry taper is
  // shorter in space than a fast start.
  let timeStartLen = 1;
  let timeEndLen = 1;
  const timeFirst = resampled[0].time;
  const timeLast = resampled[n - 1].time;
  if (typeof timeFirst === 'number' && typeof timeLast === 'number' && timeLast > timeFirst) {
    const startTimeFrac = Math.max(0, Math.min(1, (cp?.taperStartTime ?? 100) / 100));
    const endTimeFrac = Math.max(0, Math.min(1, (cp?.taperEndTime ?? 100) / 100));
    for (let i = 0; i < n; i++) {
      const ti = resampled[i].time;
      const frac = typeof ti === 'number' ? (ti - timeFirst) / (timeLast - timeFirst) : dists[i] / totalLength;
      if (frac >= startTimeFrac) {
        timeStartLen = dists[i] / totalLength;
        break;
      }
    }
    for (let i = n - 1; i >= 0; i--) {
      const ti = resampled[i].time;
      const frac = typeof ti === 'number' ? (ti - timeFirst) / (timeLast - timeFirst) : dists[i] / totalLength;
      if (frac <= 1 - endTimeFrac) {
        timeEndLen = 1 - dists[i] / totalLength;
        break;
      }
    }
  }

  // 5. Continuous Tangents and Normals
  const txArr = new Float64Array(n);
  const tyArr = new Float64Array(n);
  const nxArr = new Float64Array(n);
  const nyArr = new Float64Array(n);
  const turnArr = new Float64Array(n);

  const windowRadius = Math.max(2, Math.min(6, Math.round(16 / baseStepTarget)));
  for (let i = 0; i < n; i++) {
    const prevIdx = Math.max(0, i - windowRadius);
    const nextIdx = Math.min(n - 1, i + windowRadius);
    let dx = resampled[nextIdx].x - resampled[prevIdx].x;
    let dy = resampled[nextIdx].y - resampled[prevIdx].y;
    if (dx * dx + dy * dy < 0.000001) {
      dx = resampled[Math.min(n - 1, i + 1)].x - resampled[Math.max(0, i - 1)].x;
      dy = resampled[Math.min(n - 1, i + 1)].y - resampled[Math.max(0, i - 1)].y;
    }
    const len = Math.hypot(dx, dy) || 1;
    txArr[i] = dx / len;
    tyArr[i] = dy / len;
  }

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i < n - 1; i++) {
      const avgTx = txArr[i - 1] * 0.25 + txArr[i] * 0.5 + txArr[i + 1] * 0.25;
      const avgTy = tyArr[i - 1] * 0.25 + tyArr[i] * 0.5 + tyArr[i + 1] * 0.25;
      const len = Math.hypot(avgTx, avgTy) || 1;
      txArr[i] = avgTx / len;
      tyArr[i] = avgTy / len;
    }
  }

  for (let i = 0; i < n; i++) {
    nxArr[i] = -tyArr[i];
    nyArr[i] = txArr[i];

    if (i > 0 && i < n - 1) {
      const cross = txArr[i - 1] * tyArr[i + 1] - tyArr[i - 1] * txArr[i + 1];
      const dot = txArr[i - 1] * txArr[i + 1] + tyArr[i - 1] * tyArr[i + 1];
      turnArr[i] = Math.atan2(cross, Math.max(-1, Math.min(1, dot)));
    }
  }

  const smoothstep01 = (edge0: number, edge1: number, x: number): number => {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  };

  let isTailFlick = false;
  let tailFlickFactor = 0;
  if (n >= 4 && totalLength > 15) {
    const pEnd = resampled[n - 1].pressure ?? 0.5;
    const pBefore = resampled[Math.max(0, Math.floor(n * 0.7))].pressure ?? 0.5;
    const vEnd = resampled[n - 1].speed ?? 0.5;
    const vBefore = resampled[Math.max(0, Math.floor(n * 0.7))].speed ?? 0.5;

    const isStylusStroke = rawPts.some((p) => p.pointerType === 'pen');
    if (isStylusStroke) {
      const pressureDropFactor =
        pressureSensitivity !== 'off'
          ? Math.max(
              smoothstep01(0.45, 0.25, pEnd),
              smoothstep01(-0.08, -0.20, pEnd - pBefore)
            )
          : 0;
      const speedFlickFactor = Math.max(
        smoothstep01(0.90, 1.25, vEnd),
        smoothstep01(1.10, 1.45, vEnd / Math.max(0.08, vBefore)) *
          smoothstep01(0.55, 0.85, vEnd)
      );
      const endTurnAngle = Math.abs(turnArr[Math.max(0, n - 2)] || 0);
      const hookFlickFactor =
        smoothstep01(0.24, 0.42, endTurnAngle) *
        Math.max(
          smoothstep01(0.48, 0.72, vEnd),
          smoothstep01(0.52, 0.34, pEnd)
        );
      tailFlickFactor = Math.max(pressureDropFactor, speedFlickFactor, hookFlickFactor);
      isTailFlick = tailFlickFactor > 0.5;
    } else {
      // Smooth ramp for mouse/touch so live strokes don't snap between swell and taper
      const speedRamp = smoothstep01(1.3, 2.2, vEnd);
      const accelRamp = smoothstep01(1.15, 1.65, vEnd / Math.max(0.08, vBefore));
      tailFlickFactor = speedRamp * accelRamp;
      isTailFlick = tailFlickFactor > 0.5;
    }
  }

  // 6. Width Modulation calculation
  const { rawLeftWidths, rawRightWidths } = computeStrokeHalfWidths({
    resampled,
    dists,
    totalLength,
    txArr,
    tyArr,
    nxArr,
    nyArr,
    turnArr,
    strokeWidth,
    style,
    pressureSensitivity,
    pressureCurve,
    customPreset: cp,
    timeStartLen,
    timeEndLen,
    tailFlickFactor,
  });

  // brushFlex: lag the width changes in stroke order (a causal
  // low-pass over the per-point widths), so a pressure rise reaches
  // the width later. At the default 0 the widths are left untouched.
  // Applied before the curvature safety check and the width smoothing
  // passes, so both see the flexed widths.
  if (cp?.brushFlex && cp.brushFlex > 0) {
    applyBrushFlex(rawLeftWidths, cp.brushFlex);
    applyBrushFlex(rawRightWidths, cp.brushFlex);
  }

  // Curvature-based inner edge safety check (skipped for constantWidth and respects minWidth)
  if (!cp?.constantWidth) {
    for (let i = 2; i < n - 2; i++) {
      const turn = turnArr[i];
      const absTurn = Math.abs(turn);
      if (absTurn > 0.08) {
        const stepDist = dists[Math.min(n - 1, i + 2)] - dists[Math.max(0, i - 2)];
        const radiusOfCurvature = stepDist / (absTurn * 2);
        const innerW = turn > 0 ? rawLeftWidths[i] : rawRightWidths[i];
        if (radiusOfCurvature < Math.max(strokeWidth * 0.75, innerW)) {
          const safeInnerW = clampHalfWidth(Math.max(2.5, radiusOfCurvature * 0.95), cp);
          if (turn > 0 && rawLeftWidths[i] > safeInnerW) {
            rawLeftWidths[i] = safeInnerW;
          } else if (turn < 0 && rawRightWidths[i] > safeInnerW) {
            rawRightWidths[i] = safeInnerW;
          }
        }
      }
    }
  }

  // 7. Width Smoothing Pass
  const smoothedLeftWidths = new Float64Array(n);
  const smoothedRightWidths = new Float64Array(n);
  smoothedLeftWidths.set(rawLeftWidths);
  smoothedRightWidths.set(rawRightWidths);

  const defaultPasses = intensityNorm > 0.05 ? Math.max(2, Math.round(2 + 4 * intensityNorm)) : 2;
  // Extra width smoothing only when the preset adds high-frequency width
  // variation (jitterSize / jitterOpacity). Previously any active preset
  // forced 16 passes, so merely selecting a preset changed the stroke
  // even with every field at its default, and it halved the wobbly
  // wobble detail.
  const hasWidthJitter =
    Boolean(cp) && ((cp?.jitterSize ?? 0) > 0 || (cp?.jitterOpacity ?? 0) > 0);
  const customPasses = hasWidthJitter ? 16 : 0;
  // 'post' stabilization: the centreline was not pre-smoothed, so the
  // width smoothing after the outline is computed carries the correction
  // instead, with more passes at higher intensity. At the default 'pre'
  // method this adds nothing. speedStabilization adds passes where the
  // stroke is fast; at its default 0 it adds none.
  const postPasses = isPostStabilization
    ? Math.round(2 + 10 * intensityNorm + 6 * speedStabNorm * meanSpeedNorm)
    : 0;
  const touchWidthPasses =
    isTouchInput &&
    options?.widthSmoothingPasses === undefined &&
    style !== 'wobbly' &&
    style !== 'bristle' &&
    style !== 'reed'
      ? 6
      : 0;
  const widthPasses = Math.max(
    options?.widthSmoothingPasses ?? defaultPasses,
    customPasses,
    postPasses,
    touchWidthPasses
  );
  for (let pass = 0; pass < widthPasses; pass++) {
    for (let i = 1; i < n - 1; i++) {
      smoothedLeftWidths[i] = (smoothedLeftWidths[i - 1] + smoothedLeftWidths[i] * 2 + smoothedLeftWidths[i + 1]) * 0.25;
      smoothedRightWidths[i] = (smoothedRightWidths[i - 1] + smoothedRightWidths[i] * 2 + smoothedRightWidths[i + 1]) * 0.25;
    }
    if (n >= 2) {
      smoothedLeftWidths[0] = smoothedLeftWidths[0] * 0.70 + smoothedLeftWidths[1] * 0.30;
      smoothedRightWidths[0] = smoothedRightWidths[0] * 0.70 + smoothedRightWidths[1] * 0.30;
      smoothedLeftWidths[n - 1] = smoothedLeftWidths[n - 1] * 0.70 + smoothedLeftWidths[n - 2] * 0.30;
      smoothedRightWidths[n - 1] = smoothedRightWidths[n - 1] * 0.70 + smoothedRightWidths[n - 2] * 0.30;
    }
  }

  const dwL_ds = new Float64Array(n);
  const dwR_ds = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const prevIdx = Math.max(0, i - 1);
    const nextIdx = Math.min(n - 1, i + 1);
    const ds = Math.max(0.001, dists[nextIdx] - dists[prevIdx]);
    dwL_ds[i] = (smoothedLeftWidths[nextIdx] - smoothedLeftWidths[prevIdx]) / ds;
    dwR_ds[i] = (smoothedRightWidths[nextIdx] - smoothedRightWidths[prevIdx]) / ds;
  }

  // 8. Chisel Ribbon vs Normal Offset Coordinates
  const isChiselStyle = style === 'calligraphy' || style === 'highlighter';
  const chiselAngleRad = style === 'highlighter' ? (90 * Math.PI) / 180 : (45 * Math.PI) / 180;
  const chiselDx = Math.cos(chiselAngleRad);
  const chiselDy = Math.sin(chiselAngleRad);

  const rightOffsets: Point[] = new Array(n);
  const leftOffsets: Point[] = new Array(n);

  // Pick a single consistent chisel orientation across the stroke so curved
  // calligraphy/highlighter strokes do not teleport left/right sides and twist.
  let chiselSign = 1;
  if (isChiselStyle) {
    let dotNSum = 0;
    for (let i = 0; i < n; i++) {
      dotNSum += chiselDx * nxArr[i] + chiselDy * nyArr[i];
    }
    chiselSign = dotNSum >= 0 ? 1 : -1;
  }

  for (let i = 0; i < n; i++) {
    const nx = nxArr[i];
    const ny = nyArr[i];
    const lw = smoothedLeftWidths[i];
    const rw = smoothedRightWidths[i];

    if (isChiselStyle) {
      const cLeftX = chiselDx * chiselSign;
      const cLeftY = chiselDy * chiselSign;
      const minEdgeThickness = Math.max(2.0, (strokeWidth / 2) * 0.09);

      leftOffsets[i] = {
        x: Number((resampled[i].x + cLeftX * lw + nx * minEdgeThickness).toFixed(2)),
        y: Number((resampled[i].y + cLeftY * lw + ny * minEdgeThickness).toFixed(2)),
      };
      rightOffsets[i] = {
        x: Number((resampled[i].x - cLeftX * rw - nx * minEdgeThickness).toFixed(2)),
        y: Number((resampled[i].y - cLeftY * rw - ny * minEdgeThickness).toFixed(2)),
      };
    } else {
      rightOffsets[i] = {
        x: Number((resampled[i].x - nx * rw).toFixed(2)),
        y: Number((resampled[i].y - ny * rw).toFixed(2)),
      };
      leftOffsets[i] = {
        x: Number((resampled[i].x + nx * lw).toFixed(2)),
        y: Number((resampled[i].y + ny * lw).toFixed(2)),
      };
    }
  }

  // Round B: double-line and dotted pens use a folded closed loop
  // (buildDoubleLineLoop / buildDottedLoop) instead of the sampled
  // single-line loop with caps below. An explicit gap / spacing of 0
  // falls through to the normal path, so the result is exactly the
  // single line.
  const doubleLineGapPx = style === 'double_line' ? resolveDoubleLineGapPx(strokeWidth, style, cp) : 0;
  const dottedSpacingPx = style === 'dotted' ? resolveDottedSpacingPx(strokeWidth, style, cp) : 0;
  const useDoubleLineLoop = style === 'double_line' && doubleLineGapPx > 0.5;
  const useDottedLoop = style === 'dotted' && dottedSpacingPx > 0.5;

  let loopPoints: Point[];
  if (useDoubleLineLoop) {
    loopPoints = buildDoubleLineLoop(resampled, nxArr, nyArr, smoothedLeftWidths, smoothedRightWidths, doubleLineGapPx);
  } else if (useDottedLoop) {
    loopPoints = buildDottedLoop(resampled, leftOffsets, rightOffsets, dists, totalLength, strokeWidth, dottedSpacingPx);
  } else {
    loopPoints = buildCappedStrokeLoop({
      resampled,
      rightOffsets,
      leftOffsets,
      txArr,
      tyArr,
      nxArr,
      nyArr,
      turnArr,
      dwL_ds,
      dwR_ds,
      smoothedLeftWidths,
      smoothedRightWidths,
      intensityNorm,
      roundCap,
      isChiselStyle,
      isTailFlick,
      tailFlickFactor,
      customPreset: cp,
    });
  }

  return finalizeOutlineContour(loopPoints, strokeWidth, style, cp);
}
