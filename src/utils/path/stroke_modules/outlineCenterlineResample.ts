import { UserPenPreset } from "../../../types";
import { PreprocessedCenterline } from "./outlineCenterlinePreprocess";

export interface ResampledStrokePoint {
  x: number;
  y: number;
  pressure: number;
  speed?: number;
  time?: number;
}

export interface ResampledCenterlineData {
  resampled: ResampledStrokePoint[];
  n: number;
  dists: Float64Array;
  totalLength: number;
  timeStartLen: number;
  timeEndLen: number;
  txArr: Float64Array;
  tyArr: Float64Array;
  nxArr: Float64Array;
  nyArr: Float64Array;
  turnArr: Float64Array;
  isTailFlick: boolean;
  tailFlickFactor: number;
}

export type ResampleCenterlineResult =
  | { ok: true; data: ResampledCenterlineData }
  | { ok: false; fallbackPoint: ResampledStrokePoint };

export function resampleAndAnalyzeCenterline(
  prep: PreprocessedCenterline,
  strokeWidth: number,
  pressureSensitivity: 'high' | 'normal' | 'low' | 'off',
  options?: {
    subdivisionStep?: number;
    density?: 'ultra' | 'high' | 'normal';
    customPreset?: Partial<UserPenPreset>;
  }
): ResampleCenterlineResult {
  const {
    rawPts,
    numRaw,
    intensityNorm,
    rawArcLengths,
    smoothX,
    smoothY,
    smoothP,
    smoothV,
    cornerMask,
  } = prep;
  const cp = options?.customPreset;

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

  const resampled: ResampledStrokePoint[] = [];
  resampled.push({ x: smoothX[0], y: smoothY[0], pressure: smoothP[0], speed: smoothV[0], time: rawPts[0].time });

  for (let i = 0; i < numRaw - 1; i++) {
    const p1x = smoothX[i];
    const p1y = smoothY[i];
    const p1v = smoothV[i];
    const p2x = smoothX[i + 1];
    const p2y = smoothY[i + 1];
    const p2v = smoothV[i + 1];
    const p0x = i > 0 && (!cornerMask[i] || intensityNorm <= 0.05) ? smoothX[i - 1] : p1x;
    const p0y = i > 0 && (!cornerMask[i] || intensityNorm <= 0.05) ? smoothY[i - 1] : p1y;
    const p3x = i + 2 < numRaw && (!cornerMask[i + 1] || intensityNorm <= 0.05) ? smoothX[i + 2] : p2x;
    const p3y = i + 2 < numRaw && (!cornerMask[i + 1] || intensityNorm <= 0.05) ? smoothY[i + 2] : p2y;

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
    return { ok: false, fallbackPoint: resampled[0] };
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

  // Time-based taper (taperStartTime / taperEndTime)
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

    // Guard against tangent cancellation / flipping on tight acute or 180-deg hairpin bends
    const bx = resampled[i].x - resampled[prevIdx].x;
    const by = resampled[i].y - resampled[prevIdx].y;
    const fx = resampled[nextIdx].x - resampled[i].x;
    const fy = resampled[nextIdx].y - resampled[i].y;
    const bLen = Math.hypot(bx, by);
    const fLen = Math.hypot(fx, fy);

    let dx = resampled[nextIdx].x - resampled[prevIdx].x;
    let dy = resampled[nextIdx].y - resampled[prevIdx].y;

    if (bLen > 0.25 && fLen > 0.25) {
      const cosLegs = (bx * fx + by * fy) / (bLen * fLen);
      if (cosLegs < -0.45) {
        const p1 = Math.max(0, i - 1);
        const n1 = Math.min(n - 1, i + 1);
        const ldx = resampled[n1].x - resampled[p1].x;
        const ldy = resampled[n1].y - resampled[p1].y;
        if (ldx * ldx + ldy * ldy >= 0.01) {
          dx = ldx;
          dy = ldy;
        }
      }
    }

    if (dx * dx + dy * dy < 0.000001) {
      dx = resampled[Math.min(n - 1, i + 1)].x - resampled[Math.max(0, i - 1)].x;
      dy = resampled[Math.min(n - 1, i + 1)].y - resampled[Math.max(0, i - 1)].y;
    }
    const len = Math.hypot(dx, dy) || 1;
    txArr[i] = dx / len;
    tyArr[i] = dy / len;
  }

  for (let pass = 0; pass < 2; pass++) {
    const prevTx = new Float64Array(txArr);
    const prevTy = new Float64Array(tyArr);
    for (let i = 1; i < n - 1; i++) {
      // Do not blend opposing unit tangents across hairpins (>105 deg)
      const dotL = prevTx[i - 1] * prevTx[i] + prevTy[i - 1] * prevTy[i];
      const dotR = prevTx[i + 1] * prevTx[i] + prevTy[i + 1] * prevTy[i];
      const wL = dotL > -0.25 ? 0.25 : 0;
      const wR = dotR > -0.25 ? 0.25 : 0;
      const wC = 1.0 - wL - wR;
      const avgTx = prevTx[i - 1] * wL + prevTx[i] * wC + prevTx[i + 1] * wR;
      const avgTy = prevTy[i - 1] * wL + prevTy[i] * wC + prevTy[i + 1] * wR;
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

  return {
    ok: true,
    data: {
      resampled,
      n,
      dists,
      totalLength,
      timeStartLen,
      timeEndLen,
      txArr,
      tyArr,
      nxArr,
      nyArr,
      turnArr,
      isTailFlick,
      tailFlickFactor,
    },
  };
}
