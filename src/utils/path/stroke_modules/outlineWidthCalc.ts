import {
  BrushStyle,
  PressureCurveConfig,
  UserPenPreset,
} from "../../../types";
import { evaluatePressureCurve } from "../pressure";
import {
  applyTaperCurve,
  clampHalfWidth,
  inkPoolingMultiplier,
} from "./presetWidth";

export interface ResampledStrokePoint {
  x: number;
  y: number;
  pressure: number;
  speed?: number;
  time?: number;
}

export interface ComputeStrokeHalfWidthsParams {
  resampled: ResampledStrokePoint[];
  dists: Float64Array;
  totalLength: number;
  txArr: Float64Array;
  tyArr: Float64Array;
  nxArr: Float64Array;
  nyArr: Float64Array;
  turnArr: Float64Array;
  strokeWidth: number;
  style: BrushStyle;
  pressureSensitivity: 'high' | 'normal' | 'low' | 'off';
  pressureCurve?: PressureCurveConfig | null;
  customPreset?: Partial<UserPenPreset>;
  timeStartLen: number;
  timeEndLen: number;
  tailFlickFactor: number;
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Compute raw left and right half-widths along the resampled centerline
 * according to brush style, pressure sensitivity/curve, and custom preset modifiers.
 */
export function computeStrokeHalfWidths(
  params: ComputeStrokeHalfWidthsParams
): { rawLeftWidths: Float64Array; rawRightWidths: Float64Array } {
  const {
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
  } = params;

  const n = resampled.length;
  const rawLeftWidths = new Float64Array(n);
  const rawRightWidths = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    const normDist = dists[i] / totalLength;

    let pointPressure: number;
    if (pressureSensitivity === 'off') {
      pointPressure = 0.5;
    } else {
      const rawP = resampled[i].pressure ?? 0.5;
      pointPressure = evaluatePressureCurve(rawP, pressureCurve, pressureSensitivity);
      // pressureGamma: additional response exponent (0.5 - 2.5, 1.0 = neutral).
      if (cp?.pressureGamma && cp.pressureGamma !== 1.0) {
        const gamma = Math.max(0.5, Math.min(2.5, cp.pressureGamma));
        pointPressure = Math.max(0.02, Math.min(1.0, Math.pow(pointPressure, gamma)));
      }
    }

    let leftHalfWidth = strokeWidth / 2;
    let rightHalfWidth = strokeWidth / 2;

    if (style === 'signpen') {
      const presFactor = pressureSensitivity === 'off' ? 1.0 : (0.35 + 1.15 * Math.pow(pointPressure, 1.0));
      leftHalfWidth = rightHalfWidth = Math.max(3, (strokeWidth / 2) * presFactor);
    } else if (style === 'sumi') {
      const presFactor = pressureSensitivity === 'off' ? 1.0 : (0.22 + 1.40 * Math.pow(pointPressure, 1.05));
      let sumiPool = 1.0;
      if (normDist < 0.12) {
        const t = (0.12 - normDist) / 0.12;
        sumiPool += 0.35 * Math.sin(t * Math.PI * 0.5);
      } else if (normDist > 0.82) {
        const t = (normDist - 0.82) / 0.18;
        const normalPool = 1.0 + 0.25 * Math.sin(t * Math.PI);
        const flickTaper = Math.max(0.08, Math.pow(1.0 - t, 1.35));
        sumiPool = normalPool * (1 - tailFlickFactor) + flickTaper * tailFlickFactor;
      }
      const absTurn = Math.abs(turnArr[i]);
      if (absTurn > 0.40) {
        sumiPool += Math.min(0.25, ((absTurn - 0.40) / (Math.PI - 0.40)) * 0.25);
      }
      leftHalfWidth = rightHalfWidth = Math.max(3, (strokeWidth / 2) * presFactor * sumiPool);
    } else if (style === 'marumoji') {
      const presFactor = pressureSensitivity === 'off' ? 1.0 : (0.45 + 0.95 * pointPressure);
      let bubbleEnd = 1.0;
      if (normDist < 0.12) {
        const t = Math.sin((normDist / 0.12) * Math.PI * 0.5);
        bubbleEnd = 1.25 - 0.25 * t;
      } else if (normDist > 0.88) {
        const t = Math.sin(((normDist - 0.88) / 0.12) * Math.PI * 0.5);
        bubbleEnd = 1.0 + 0.25 * t;
      }
      leftHalfWidth = rightHalfWidth = Math.max(4, (strokeWidth / 2) * presFactor * bubbleEnd);
    } else if (style === 'brush') {
      const ux = txArr[i];
      const uy = tyArr[i];
      const nx = nxArr[i];
      const ny = nyArr[i];

      // C1-continuous direction weighting: thicker on downward/down-right strokes,
      // thinner on upward strokes, without piecewise step jumps across uy = ±0.15.
      const diagRightDown = (ux + uy) * 0.7071;
      const downBlend = smoothstep01(-0.10, 0.45, uy);
      const upBlend = smoothstep01(-0.10, -0.75, uy);
      const diagBlend = smoothstep01(0.15, 0.55, diagRightDown);
      const downWeight =
        (1.0 + 0.10 * Math.max(0, uy)) * (1 - diagBlend) +
        (1.0 + 0.18 * Math.max(0, diagRightDown)) * diagBlend;
      const upWeight = Math.max(0.78, 1.0 + 0.20 * Math.min(0, uy));
      const horizWeight = 0.94;
      const dirWeight =
        horizWeight * (1 - downBlend - upBlend) +
        downWeight * downBlend +
        upWeight * upBlend;

      const localSpeed = resampled[i].speed ?? 0.5;
      const speedMul = Math.max(0.80, Math.min(1.20, 1.08 - localSpeed * 0.16));

      let presFactor: number;
      if (pressureSensitivity === 'off') {
        presFactor = speedMul;
      } else {
        const p = pointPressure;
        const pSens = Math.pow(p, 1.0);
        presFactor = (0.35 + 1.15 * pSens) * (0.90 + 0.15 * speedMul);
      }

      const baseWidth = (strokeWidth / 2) * dirWeight * presFactor;

      const bellyX = 0.7071;
      const bellyY = 0.7071;
      const leftBellyProj = nx * bellyX + ny * bellyY;
      const asymBias = 0.06 * leftBellyProj;
      let leftMul = 1.0 + asymBias;
      let rightMul = 1.0 - asymBias;

      const localTurn = turnArr[i];
      const absLocalTurn = Math.abs(localTurn);
      if (absLocalTurn > 0.20) {
        const shoulder = Math.min(0.18, (absLocalTurn - 0.20) * 0.18);
        if (localTurn > 0) rightMul += shoulder;
        else leftMul += shoulder;
      }

      if (normDist < 0.15) {
        const t = normDist / 0.15;
        const smoothEntry = 0.65 + 0.35 * (0.5 - 0.5 * Math.cos(t * Math.PI));
        leftMul *= smoothEntry;
        rightMul *= smoothEntry;
      } else if (normDist > 0.82) {
        const t = (normDist - 0.82) / 0.18;
        const smoothExit = 1.0 - 0.28 * (0.5 - 0.5 * Math.cos(t * Math.PI));
        const taper = Math.max(0.12, 1.0 - 0.88 * Math.sin(t * Math.PI * 0.5));
        const exitMul = smoothExit * (1 - tailFlickFactor) + taper * tailFlickFactor;
        leftMul *= exitMul;
        rightMul *= exitMul;
      }

      leftHalfWidth = Math.max(2.0, baseWidth * leftMul);
      rightHalfWidth = Math.max(2.0, baseWidth * rightMul);
    } else if (style === 'fountain') {
      const ux = txArr[i];
      const uy = tyArr[i];
      const angle = Math.atan2(Math.abs(uy), Math.abs(ux) + 0.001);
      const isDownward = uy > 0 ? 0.40 * uy : 0;
      const angleContrast = 0.25 + 0.85 * Math.sin(angle) + isDownward;
      const presFactor = pressureSensitivity === 'off' ? 1.0 : (0.20 + 1.40 * Math.pow(pointPressure, 1.15));
      leftHalfWidth = rightHalfWidth = Math.max(2.0, (strokeWidth / 2) * angleContrast * presFactor);
    } else if (style === 'mincho_nib') {
      const uy = tyArr[i];
      const vertContrast = 0.38 + 1.12 * Math.pow(Math.abs(uy), 0.85);
      const presFactor = pressureSensitivity === 'off' ? 1.0 : (0.35 + 1.15 * Math.pow(pointPressure, 1.1));
      leftHalfWidth = rightHalfWidth = Math.max(2.0, (strokeWidth / 2) * vertContrast * presFactor);
    } else if (style === 'reisho_chisel') {
      const ux = txArr[i];
      const uy = tyArr[i];
      const flatAngle = Math.atan2(Math.abs(uy * 0.9 + ux * 0.25), Math.abs(ux) + 0.001);
      const reishoContrast = 0.32 + 1.05 * Math.sin(flatAngle);
      const presFactor = pressureSensitivity === 'off' ? 1.0 : (0.50 + 0.90 * pointPressure);
      leftHalfWidth = rightHalfWidth = Math.max(3.0, (strokeWidth / 2) * reishoContrast * presFactor);
    } else if (style === 'g_pen') {
      const presFactor = pressureSensitivity === 'off' ? 1.0 : (0.12 + 1.65 * Math.pow(pointPressure, 1.30));
      leftHalfWidth = rightHalfWidth = Math.max(1.5, (strokeWidth / 2) * presFactor);
    } else if (style === 'pixel_dot') {
      // Pixel pen: width follows pressure; the bitmap look comes from
      // grid quantization of the outline below, not from a constant width.
      const presFactor = pressureSensitivity === 'off' ? 1.0 : (0.35 + 1.15 * pointPressure);
      leftHalfWidth = rightHalfWidth = Math.max(3.0, (strokeWidth / 2) * presFactor);
    } else if (style === 'marker') {
      const presFactor = pressureSensitivity === 'off' ? 1.0 : (0.55 + 0.70 * pointPressure);
      leftHalfWidth = rightHalfWidth = Math.max(3, (strokeWidth / 2) * presFactor);
    } else if (style === 'ballpoint') {
      const presFactor = pressureSensitivity === 'off' ? 1.0 : (0.40 + 1.00 * pointPressure);
      leftHalfWidth = rightHalfWidth = Math.max(2, (strokeWidth / 3.0) * presFactor);
    } else if (style === 'chalk') {
      const endBubble = Math.max(
        smoothstep01(0.14, 0.04, normDist),
        smoothstep01(0.86, 0.96, normDist)
      );
      const bubble = 1.0 + 0.12 * endBubble;
      const presFactor = pressureSensitivity === 'off' ? 1.0 : (0.50 + 0.85 * pointPressure);
      leftHalfWidth = rightHalfWidth = Math.max(4, (strokeWidth * 0.54) * presFactor * bubble);
    } else if (style === 'calligraphy') {
      const presFactor = pressureSensitivity === 'off' ? 1.0 : (0.25 + 1.35 * Math.pow(pointPressure, 1.05));
      leftHalfWidth = rightHalfWidth = Math.max(2.5, (strokeWidth / 2) * presFactor);
    } else if (style === 'highlighter') {
      const presFactor = pressureSensitivity === 'off' ? 1.0 : (0.70 + 0.50 * pointPressure);
      leftHalfWidth = rightHalfWidth = Math.max(3.0, (strokeWidth / 2) * presFactor);
    } else if (style === 'pencil') {
      const presFactor = pressureSensitivity === 'off' ? 1.0 : (0.25 + 1.25 * Math.pow(pointPressure, 1.10));
      leftHalfWidth = rightHalfWidth = Math.max(1.8, (strokeWidth / 3.6) * presFactor);
    } else if (style === 'wobbly') {
      const wobbleLeft = Math.sin(normDist * 28 + i * 0.75) * 0.22;
      const wobbleRight = Math.cos(normDist * 32 - i * 0.65) * 0.20;
      const presFactor = pressureSensitivity === 'off' ? 1.0 : (0.50 + 0.80 * pointPressure);
      leftHalfWidth = Math.max(3, (strokeWidth / 2) * (presFactor + wobbleLeft));
      rightHalfWidth = Math.max(3, (strokeWidth / 2) * (presFactor + wobbleRight));
    } else if (style === 'double_line' || style === 'dotted') {
      // Uniform marker-like width; the hollow / divided shape comes from
      // the folded loop assembly below, not from the width.
      const presFactor = pressureSensitivity === 'off' ? 1.0 : (0.55 + 0.70 * pointPressure);
      leftHalfWidth = rightHalfWidth = Math.max(3, (strokeWidth / 2) * presFactor);
    } else if (style === 'bristle') {
      const presFactor = pressureSensitivity === 'off' ? 1.0 : (0.60 + 0.75 * pointPressure);
      // Bristle grooves: deterministic width modulation along the arc
      // length, separate from edgeRoughness (which is index-based xy
      // noise on the finished loop). The wavelengths (12px / 23px)
      // survive the width smoothing passes, and a deeper notch every
      // 41px reads as a separated bristle.
      const s = dists[i];
      const groove =
        1 +
        0.09 * Math.sin(s * 0.5236 + 1.3) +
        0.05 * Math.sin(s * 0.2732 + 4.1) -
        0.14 * Math.pow(Math.max(0, Math.sin(s * 0.1532 + 0.7)), 6);
      leftHalfWidth = rightHalfWidth = Math.max(3, (strokeWidth / 2) * presFactor * groove);
    } else if (style === 'reed') {
      const presFactor = pressureSensitivity === 'off' ? 1.0 : (0.15 + 1.60 * Math.pow(pointPressure, 1.3));
      // Kasuri (feather): periodic deep narrowings along the arc length,
      // plus a moderate-frequency width noise for the rough edge. The
      // kasuri wavelength (25px) survives the width smoothing passes;
      // the dips use sin^2 (not a sharper power) so they stay wide
      // enough not to be smoothed away.
      const s = dists[i];
      const kasuri = Math.pow(Math.max(0, Math.sin(s * 0.2513 + 0.9)), 2);
      const rough = 1 + 0.06 * Math.sin(s * 0.5712 + 2.0) + 0.04 * Math.sin(s * 0.3702 + 5.0);
      leftHalfWidth = rightHalfWidth = Math.max(2, (strokeWidth / 2) * presFactor * (1 - 0.65 * kasuri) * rough);
    } else if (style === 'round_nib') {
      // Fine uniform round nib: less pressure response than ballpoint
      // (a smaller width change) and a harder tip, so the line stays thin
      // and even. The width is strokeWidth / 3.2 against ballpoint's / 3.0.
      const presFactor = pressureSensitivity === 'off' ? 1.0 : (0.70 + 0.55 * pointPressure);
      leftHalfWidth = rightHalfWidth = Math.max(2, (strokeWidth / 3.2) * presFactor);
    } else if (style === 'fine_brush') {
      const presFactor = pressureSensitivity === 'off' ? 1.0 : (0.22 + 1.55 * Math.pow(pointPressure, 1.25));
      // A thin small brush: narrower than brush (0.85 factor) with a
      // stronger entry and exit taper, so the tip reads as pointed.
      let fineMul = 1.0;
      if (normDist < 0.15) {
        const t = normDist / 0.15;
        fineMul *= 0.55 + 0.45 * (0.5 - 0.5 * Math.cos(t * Math.PI));
      } else if (normDist > 0.85) {
        const t = (normDist - 0.85) / 0.15;
        const normalExit = 1.0 - 0.65 * (0.5 - 0.5 * Math.cos(t * Math.PI));
        const flickTaper = Math.max(0.12, 1.0 - 0.88 * Math.sin(t * Math.PI * 0.5));
        fineMul *= normalExit * (1 - tailFlickFactor) + flickTaper * tailFlickFactor;
      }
      leftHalfWidth = rightHalfWidth = Math.max(1.5, (strokeWidth / 2) * presFactor * 0.85 * fineMul);
    }

    if (cp) {
      const startLen = Math.min(0.40, (cp.taperStartLength ?? 0) / 100, timeStartLen);
      const endLen = Math.min(0.40, (cp.taperEndLength ?? 0) / 100, timeEndLen);
      const startW = Math.max(0.12, (cp.taperStartWidth ?? 100) / 100);
      const endW = Math.max(0.12, (cp.taperEndWidth ?? 100) / 100);

      let taperMultiplier = 1.0;
      if (startLen > 0.001 && normDist < startLen) {
        const t = Math.max(0, Math.min(1.0, normDist / startLen));
        const smoothT = applyTaperCurve(
          cp.taperTipShape === 'sharp' ? Math.pow(t, 1.5) : 0.5 - 0.5 * Math.cos(t * Math.PI),
          cp.taperCurve
        );
        taperMultiplier *= startW + (1.0 - startW) * smoothT;
      }
      if (endLen > 0.001 && normDist > 1.0 - endLen) {
        const t = Math.max(0, Math.min(1.0, (1.0 - normDist) / endLen));
        const smoothT = applyTaperCurve(
          cp.taperTipShape === 'sharp' ? Math.pow(t, 1.5) : 0.5 - 0.5 * Math.cos(t * Math.PI),
          cp.taperCurve
        );
        taperMultiplier *= endW + (1.0 - endW) * smoothT;
      }

      let shapeMultiplier = 1.0;
      const aspect = Math.min(0.85, (cp.nibAspectRatio ?? 0) / 100);
      if (aspect > 0.01) {
        // jitterAngle: deterministic variation of the nib angle.
        const angleJitter = cp.jitterAngle
          ? (Math.sin(i * 0.53) * 0.5 + Math.cos(i * 0.29) * 0.5) * (cp.jitterAngle / 100) * 30
          : 0;
        const angleDeg = (cp.nibAngle ?? 0) + angleJitter;
        const angleRad = (angleDeg * Math.PI) / 180;
        let deltaTheta: number;
        if (cp.nibFollowDirection) {
          const tanTheta = Math.atan2(tyArr[i], txArr[i]);
          deltaTheta = tanTheta - angleRad;
        } else {
          const normTheta = Math.atan2(nyArr[i], nxArr[i]);
          deltaTheta = normTheta - angleRad;
        }
        const flatRatio = Math.max(0.35, 1.0 - 0.65 * aspect);
        shapeMultiplier = Math.max(0.35, Math.sqrt(Math.pow(Math.cos(deltaTheta), 2) + Math.pow(flatRatio * Math.sin(deltaTheta), 2)));
      }

      let speedMultiplier = 1.0;
      if (cp.speedWidthFactor && cp.speedWidthFactor !== 0) {
        const speedVal = resampled[i].speed ?? 0.5;
        const factor = (cp.speedWidthFactor / 100) * 0.35;
        speedMultiplier = Math.max(0.70, Math.min(1.30, 1.0 + factor * (speedVal - 0.5)));
      }

      let jitterMultiplier = 1.0;
      if (cp.jitterSize && cp.jitterSize > 0) {
        const organicNoise = Math.sin(i * 0.18) * 0.5 + Math.sin(i * 0.45) * 0.3 + Math.cos(i * 0.85) * 0.2;
        jitterMultiplier = 1.0 + organicNoise * (cp.jitterSize / 100) * 0.15;
      }
      // jitterOpacity: a vector outline has no per-point opacity channel, so
      // opacity jitter is approximated as a small deterministic width
      // variation, the same channel used for jitterSize.
      if (cp.jitterOpacity && cp.jitterOpacity > 0) {
        const opacityNoise = Math.sin(i * 0.31) * 0.5 + Math.sin(i * 0.77) * 0.5;
        jitterMultiplier *= 1.0 + opacityNoise * (cp.jitterOpacity / 100) * 0.15;
      }

      // Taper opacity: approximated as a width factor (0.7 at 0% opacity to
      // 1.0 at 100%), because a filled vector outline cannot carry opacity.
      let opacityMultiplier = 1.0;
      const startOpacity = cp.taperStartOpacity !== undefined ? Math.max(0, Math.min(100, cp.taperStartOpacity)) / 100 : 1;
      const endOpacity = cp.taperEndOpacity !== undefined ? Math.max(0, Math.min(100, cp.taperEndOpacity)) / 100 : 1;
      if (startLen > 0.001 && normDist < startLen) {
        const t = Math.max(0, Math.min(1.0, normDist / startLen));
        const opacityAt = startOpacity + (1 - startOpacity) * t;
        opacityMultiplier *= 0.7 + 0.3 * opacityAt;
      }
      if (endLen > 0.001 && normDist > 1.0 - endLen) {
        const t = Math.max(0, Math.min(1.0, (1.0 - normDist) / endLen));
        const opacityAt = endOpacity + (1 - endOpacity) * t;
        opacityMultiplier *= 0.7 + 0.3 * opacityAt;
      }

      // speedFeatherFactor / pressureFeatherFactor: kasuri simulated by
      // narrowing the stroke at high speed or light pressure.
      let featherMultiplier = 1.0;
      if (cp.speedFeatherFactor && cp.speedFeatherFactor > 0) {
        const speedVal = resampled[i].speed ?? 0.5;
        if (speedVal > 0.5) {
          featherMultiplier *= 1.0 - (cp.speedFeatherFactor / 100) * 0.35 * Math.min(1, speedVal - 0.5);
        }
      }
      if (cp.pressureFeatherFactor && cp.pressureFeatherFactor > 0) {
        featherMultiplier *= 1.0 - (cp.pressureFeatherFactor / 100) * 0.35 * (1 - pointPressure);
      }

      // pressureWidthFactor: extra width change driven by pressure.
      let pressureWidthMultiplier = 1.0;
      if (cp.pressureWidthFactor && cp.pressureWidthFactor !== 0) {
        pressureWidthMultiplier = 1.0 + (cp.pressureWidthFactor / 100) * (pointPressure - 0.5);
      }

      // inkBleed: bleed widens the stroke slightly.
      const inkBleedMultiplier = cp.inkBleed ? 1.0 + (cp.inkBleed / 100) * 0.15 : 1.0;

      // tipSharpness: extra narrowing in the last 10% of the stroke.
      let tipMultiplier = 1.0;
      if (cp.tipSharpness && cp.tipSharpness > 0 && normDist > 0.9) {
        tipMultiplier = 1.0 - (cp.tipSharpness / 100) * 0.5 * ((normDist - 0.9) / 0.1);
      }

      // inkPooling: extra width near the start of the stroke and at
      // sharp turns, mirroring the built-in sumi pooling shape. At the
      // default 0 the multiplier is exactly 1, so existing strokes are
      // unchanged (including sumi, whose built-in pooling stays as is
      // and stacks with this field).
      const poolMultiplier = inkPoolingMultiplier(normDist, Math.abs(turnArr[i]), cp.inkPooling);

      const combinedMul =
        taperMultiplier *
        shapeMultiplier *
        speedMultiplier *
        jitterMultiplier *
        opacityMultiplier *
        featherMultiplier *
        pressureWidthMultiplier *
        inkBleedMultiplier *
        tipMultiplier *
        poolMultiplier;

      leftHalfWidth *= combinedMul;
      rightHalfWidth *= combinedMul;

      // constantWidth: uniform width along the stroke. The taper tip
      // narrowing is kept, all other width variation is discarded.
      if (cp.constantWidth) {
        const uniform = (strokeWidth / 2) * taperMultiplier;
        leftHalfWidth = uniform;
        rightHalfWidth = uniform;
      }
    }

    // minWidth / maxWidth: clamp each half-width to half of the
    // full-width limit, so the total width stays within the limits.
    leftHalfWidth = clampHalfWidth(leftHalfWidth, cp);
    rightHalfWidth = clampHalfWidth(rightHalfWidth, cp);

    if (isNaN(leftHalfWidth) || !isFinite(leftHalfWidth) || leftHalfWidth < 0.5) {
      leftHalfWidth = 1.0;
    }
    if (isNaN(rightHalfWidth) || !isFinite(rightHalfWidth) || rightHalfWidth < 0.5) {
      rightHalfWidth = 1.0;
    }

    rawLeftWidths[i] = leftHalfWidth;
    rawRightWidths[i] = rightHalfWidth;
  }

  return { rawLeftWidths, rawRightWidths };
}
