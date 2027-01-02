import { Point, StrokePoint, UserPenPreset } from "../../../types";

export interface RawStrokePoint {
  x: number;
  y: number;
  pressure: number;
  time?: number;
  pointerType?: string;
}

export interface PreprocessedCenterline {
  rawPts: RawStrokePoint[];
  numRaw: number;
  isTouchInput: boolean;
  isPointerSmoothedInput: boolean;
  intensityNorm: number;
  isPostStabilization: boolean;
  speedStabNorm: number;
  meanSpeedNorm: number;
  rawArcLengths: Float64Array;
  smoothX: Float64Array;
  smoothY: Float64Array;
  smoothP: Float64Array;
  smoothV: Float64Array;
  cornerMask: Uint8Array;
}

export type PreprocessCenterlineResult =
  | { ok: true; data: PreprocessedCenterline }
  | { ok: false; fallbackPoint: RawStrokePoint };

export function preprocessStrokeCenterline(
  points: (Point | StrokePoint)[],
  pressureSensitivity: 'high' | 'normal' | 'low' | 'off',
  smoothingIntensity: number,
  customPreset?: Partial<UserPenPreset>,
  disableAutoStraight?: boolean
): PreprocessCenterlineResult {
  // Stabilization method: 'pre' (default) smooths the raw centreline
  // before resampling; 'post' leaves the centreline raw and carries the
  // correction in the width smoothing after the outline is computed.
  const isPostStabilization = customPreset?.stabilizationMethod === 'post';
  // speedStabilization: extra smoothing strength applied where the stroke
  // is fast (0 at the default, so existing strokes are unchanged).
  const speedStabNorm = Math.max(0, Math.min(1, (customPreset?.speedStabilization ?? 0) / 100));

  // 1. Initial point extraction with jitter filtration
  const intensityNorm = Math.max(0, Math.min(100, smoothingIntensity)) / 100;
  const rawPts: RawStrokePoint[] = [];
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
    return {
      ok: false,
      fallbackPoint: rawPts[0] || { x: 500, y: 500, pressure: 0.5 },
    };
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
  if (customPreset?.legacyStabilization && rawPts.length >= 3) {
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
        !disableAutoStraight &&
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

  // Detect genuine geometric corners (e.g. kanji 折れ) using physical chord arms >= 10 units
  // so Gaussian smoothing preserves crisp bends while still smoothing micro-tremor/zigzag.
  const cornerMask = new Uint8Array(numRaw);
  const preserveCorners = customPreset?.smoothPreserveCorners !== false;
  if (preserveCorners && numRaw >= 5 && totalRawArcLen >= 30) {
    const minArmLen = Math.max(20, 12 + 12 * intensityNorm);
    const cornerTurnCos = 0.707; // ~45 degrees
    const cornerScores = new Float64Array(numRaw);
    for (let i = 1; i < numRaw - 1; i++) {
      const sCurr = rawArcLengths[i];
      let aIdx = i - 1;
      while (aIdx > 0 && sCurr - rawArcLengths[aIdx] < minArmLen) aIdx--;
      let bIdx = i + 1;
      while (bIdx < numRaw - 1 && rawArcLengths[bIdx] - sCurr < minArmLen) bIdx++;

      const arm1 = sCurr - rawArcLengths[aIdx];
      const arm2 = rawArcLengths[bIdx] - sCurr;
      if (arm1 < minArmLen * 0.75 || arm2 < minArmLen * 0.75) continue;

      const v1x = rawPts[i].x - rawPts[aIdx].x;
      const v1y = rawPts[i].y - rawPts[aIdx].y;
      const v2x = rawPts[bIdx].x - rawPts[i].x;
      const v2y = rawPts[bIdx].y - rawPts[i].y;
      const l1 = Math.hypot(v1x, v1y);
      const l2 = Math.hypot(v2x, v2y);
      // Skip micro-zigzag oscillation where chord length collapses far below arc length
      if (l1 < arm1 * 0.88 || l2 < arm2 * 0.88) continue;

      const cos = (v1x * v2x + v1y * v2y) / (l1 * l2);
      if (cos <= cornerTurnCos) {
        cornerScores[i] = 1 - cos;
      }
    }
    for (let i = 1; i < numRaw - 1; i++) {
      if (cornerScores[i] <= 0) continue;
      let isPeak = true;
      for (let j = i - 1; j >= 0 && rawArcLengths[i] - rawArcLengths[j] <= minArmLen; j--) {
        if (cornerScores[j] > cornerScores[i]) {
          isPeak = false;
          break;
        }
      }
      if (isPeak) {
        for (let j = i + 1; j < numRaw && rawArcLengths[j] - rawArcLengths[i] <= minArmLen; j++) {
          if (cornerScores[j] > cornerScores[i] || (cornerScores[j] === cornerScores[i] && j < i)) {
            isPeak = false;
            break;
          }
        }
      }
      if (isPeak) {
        cornerMask[i] = 1;
      }
    }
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

      if (i === 0 || i === numRaw - 1 || cornerMask[i]) {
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
        if (j < i && cornerMask[j]) break;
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
        if (cornerMask[j]) break;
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

  return {
    ok: true,
    data: {
      rawPts,
      numRaw,
      isTouchInput,
      isPointerSmoothedInput,
      intensityNorm,
      isPostStabilization,
      speedStabNorm,
      meanSpeedNorm,
      rawArcLengths,
      smoothX,
      smoothY,
      smoothP,
      smoothV,
      cornerMask,
    },
  };
}
