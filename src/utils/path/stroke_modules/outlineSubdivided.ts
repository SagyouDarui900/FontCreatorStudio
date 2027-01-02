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
import { preprocessStrokeCenterline } from "./outlineCenterlinePreprocess";
import { resampleAndAnalyzeCenterline } from "./outlineCenterlineResample";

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

  if (points.length < 2) {
    return buildSinglePointDotContour(points[0], strokeWidth, style, cp);
  }

  const prepResult = preprocessStrokeCenterline(
    points,
    pressureSensitivity,
    smoothingIntensity,
    cp,
    options?.disableAutoStraight
  );
  if (!prepResult.ok) {
    return buildSinglePointDotContour(prepResult.fallbackPoint, strokeWidth, style, cp);
  }
  const prep = prepResult.data;
  const {
    isTouchInput,
    intensityNorm,
    isPostStabilization,
    speedStabNorm,
    meanSpeedNorm,
  } = prep;

  const resampleResult = resampleAndAnalyzeCenterline(
    prep,
    strokeWidth,
    pressureSensitivity,
    options
  );
  if (!resampleResult.ok) {
    return buildSinglePointDotContour(resampleResult.fallbackPoint, strokeWidth, style, cp);
  }
  const {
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
  } = resampleResult.data;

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

  // Curvature-based inner edge safety check (skipped for constantWidth and respects minWidth).
  // Propagate thinned widths smoothly over neighboring arc distance so inner offset boundaries
  // never step abruptly from full width into a sharp turn and cross themselves.
  if (!cp?.constantWidth) {
    const safeLeftCap = new Float64Array(n).fill(Infinity);
    const safeRightCap = new Float64Array(n).fill(Infinity);
    const slope = 0.55;

    for (let i = 2; i < n - 2; i++) {
      const turn = turnArr[i];
      const absTurn = Math.abs(turn);
      if (absTurn > 0.08) {
        const stepDist = dists[Math.min(n - 1, i + 2)] - dists[Math.max(0, i - 2)];
        const radiusOfCurvature = stepDist / (absTurn * 2);
        const innerW = turn > 0 ? rawLeftWidths[i] : rawRightWidths[i];
        if (radiusOfCurvature < Math.max(strokeWidth * 0.75, innerW)) {
          const safeInnerW = clampHalfWidth(Math.max(2.5, radiusOfCurvature * 0.95), cp);
          const targetCap = turn > 0 ? safeLeftCap : safeRightCap;
          const reach = Math.max(strokeWidth * 0.75, innerW * 1.4);
          const s0 = dists[i];
          if (safeInnerW < targetCap[i]) targetCap[i] = safeInnerW;
          for (let k = i - 1; k >= 0; k--) {
            const ds = s0 - dists[k];
            if (ds > reach) break;
            const cap = clampHalfWidth(safeInnerW + ds * slope, cp);
            if (cap < targetCap[k]) targetCap[k] = cap;
          }
          for (let k = i + 1; k < n; k++) {
            const ds = dists[k] - s0;
            if (ds > reach) break;
            const cap = clampHalfWidth(safeInnerW + ds * slope, cp);
            if (cap < targetCap[k]) targetCap[k] = cap;
          }
        }
      }
    }

    for (let i = 0; i < n; i++) {
      if (rawLeftWidths[i] > safeLeftCap[i]) {
        rawLeftWidths[i] = safeLeftCap[i];
      }
      if (rawRightWidths[i] > safeRightCap[i]) {
        rawRightWidths[i] = safeRightCap[i];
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
