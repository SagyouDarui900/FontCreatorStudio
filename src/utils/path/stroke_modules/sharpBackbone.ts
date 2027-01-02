import { BezierNode, PathContour, Point, StrokePoint, PressureCurveConfig, UserPenPreset } from "../../../types";
import { generateId } from "../id";
import { simplifyPointsRDP } from "./smoothing";
import { getContourSignedArea, reverseContour } from "../bounds";
import { evaluatePressureCurve } from "../pressure";
import {
  applyBrushFlex,
  applyTaperCurve,
  clampHalfWidth,
  inkPoolingMultiplier,
  roughnessGrainFrequency,
} from "./presetWidth";

/**
 * Options for the geometric (sharp / sharp_round / polygon) contour
 * builders. `customPreset` carries the user pen preset fields that have
 * a meaning for a geometric ribbon; see `sharpCustomWidthMultiplier`
 * and `applySharpOutlineEffects` for the supported set.
 * lineCap and lineJoin are intentionally not supported here: the cap
 * and joint are what define each geometric style (sharp: square caps
 * and miter joints; polygon: pointed caps and always-beveled joints;
 * sharp_round: round caps and round joints).
 */
export interface SharpContourOptions {
  customPreset?: Partial<UserPenPreset>;
}

// ---------------------------------------------------------------------------
// Shared backbone
// ---------------------------------------------------------------------------

/** Remove near-duplicate points (keeps the first point). */
export function dedupPoints(rawPoints: (Point | StrokePoint)[]): Point[] {
  const cleanPoints: Point[] = [{ x: rawPoints[0].x, y: rawPoints[0].y }];
  for (let i = 1; i < rawPoints.length; i++) {
    const prev = cleanPoints[cleanPoints.length - 1];
    const curr = rawPoints[i];
    if (Math.hypot(curr.x - prev.x, curr.y - prev.y) >= 2.5) {
      cleanPoints.push({ x: curr.x, y: curr.y });
    }
  }
  return cleanPoints;
}

/**
 * Straight-segment skeleton (Ramer-Douglas-Peucker), micro-bend cleanup
 * and snapping of near-horizontal / vertical / 45-degree segments.
 * Returns at least the first and last point.
 */
function buildGeometricBackbone(cleanPoints: Point[], strokeWidth: number): Point[] {
  // 直線セグメント骨格化（Ramer-Douglas-Peucker）
  // カクカク感を際立たせるため、手ブレの曲率を直線に整理
  const backboneEpsilon = Math.max(14, strokeWidth * 0.42);
  let backbone = simplifyPointsRDP(cleanPoints, backboneEpsilon);
  if (backbone.length < 2) {
    backbone = [cleanPoints[0], cleanPoints[cleanPoints.length - 1]];
  }

  // 微小な屈曲のクレンジング & 幾何学角度（水平・垂直・45度）のスナップ整流
  const refinedBackbone: Point[] = [backbone[0]];
  for (let i = 1; i < backbone.length - 1; i++) {
    const pPrev = refinedBackbone[refinedBackbone.length - 1];
    const pCurr = backbone[i];
    const pNext = backbone[i + 1];

    const v1x = pCurr.x - pPrev.x;
    const v1y = pCurr.y - pPrev.y;
    const v2x = pNext.x - pCurr.x;
    const v2y = pNext.y - pCurr.y;
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);

    if (len1 < 1 || len2 < 1) continue;

    // 2セグメント間の折れ曲がり角
    const cosAngle = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (len1 * len2)));
    const turnAngleDeg = (Math.acos(cosAngle) * 180) / Math.PI;

    // 屈曲が12度未満の極めて緩やかな角度は1本の直線として統合（角として残さない）
    if (turnAngleDeg < 12) {
      continue;
    }
    refinedBackbone.push(pCurr);
  }
  refinedBackbone.push(backbone[backbone.length - 1]);

  // 45度/水平/垂直へのマイルドなスナップ（全セグメント対象。端正な角を強調しつつ非スナップ辺でドリフトを吸収）
  const snappedBackbone: Point[] = [{ x: Math.round(refinedBackbone[0].x), y: Math.round(refinedBackbone[0].y) }];
  for (let i = 1; i < refinedBackbone.length; i++) {
    const prevRaw = refinedBackbone[i - 1];
    const currRaw = refinedBackbone[i];
    const prevSnapped = snappedBackbone[snappedBackbone.length - 1];
    const rawDx = currRaw.x - prevRaw.x;
    const rawDy = currRaw.y - prevRaw.y;
    const rawDist = Math.hypot(rawDx, rawDy);

    if (rawDist < 2) continue;

    const angleDeg = ((Math.atan2(rawDy, rawDx) * 180) / Math.PI + 360) % 360;
    // 0, 45, 90, 135, 180, 225, 270, 315 度に近いかチェック
    const nearestOct = Math.round(angleDeg / 45) * 45;
    const diff = Math.abs(angleDeg - nearestOct);

    if (diff <= 8 && rawDist >= 8) {
      const targetRad = (nearestOct * Math.PI) / 180;
      const cosT = Math.cos(targetRad);
      const sinT = Math.sin(targetRad);
      const projDist = rawDx * cosT + rawDy * sinT;
      snappedBackbone.push({
        x: Math.round(prevSnapped.x + cosT * projDist),
        y: Math.round(prevSnapped.y + sinT * projDist),
      });
    } else {
      snappedBackbone.push({ x: Math.round(currRaw.x), y: Math.round(currRaw.y) });
    }
  }

  return snappedBackbone.length >= 2 ? snappedBackbone : backbone;
}

/** Cumulative arc-length fractions along a backbone, for taper effects. */
function backboneNormDists(backbone: Point[]): number[] {
  const dists: number[] = [0];
  for (let i = 1; i < backbone.length; i++) {
    dists.push(
      dists[i - 1] + Math.hypot(backbone[i].x - backbone[i - 1].x, backbone[i].y - backbone[i - 1].y)
    );
  }
  const total = dists[dists.length - 1] || 1;
  return dists.map((d) => d / total);
}

// ---------------------------------------------------------------------------
// Pressure and custom-preset width effects
// ---------------------------------------------------------------------------

/**
 * Effective pressure per backbone vertex, from the nearest raw point.
 * With pressureSensitivity 'off', evaluatePressureCurve returns 0.5,
 * so the width factor below becomes 1.0 and the stroke is unchanged.
 */
function backbonePressures(
  rawPoints: (Point | StrokePoint)[],
  backbone: Point[],
  pressureSensitivity: 'high' | 'normal' | 'low' | 'off',
  pressureCurve?: PressureCurveConfig | null,
  pressureGamma?: number
): number[] {
  const readRawP = (rp: Point | StrokePoint): number =>
    'pressure' in rp &&
    typeof rp.pressure === 'number' &&
    Number.isFinite(rp.pressure) &&
    rp.pressure >= 0
      ? Math.max(0, Math.min(1, rp.pressure))
      : 0.5;

  return backbone.map((bp) => {
    // Blend the closest 3 raw points via inverse-distance weighting to avoid
    // jumpy single-sample pressure steps along angular/sharp strokes.
    let bestIdx = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < rawPoints.length; i++) {
      const rp = rawPoints[i];
      const d = (rp.x - bp.x) * (rp.x - bp.x) + (rp.y - bp.y) * (rp.y - bp.y);
      if (d < bestDistSq) {
        bestDistSq = d;
        bestIdx = i;
      }
    }

    let rawP: number;
    if (bestDistSq < 1e-4 || rawPoints.length === 1) {
      rawP = readRawP(rawPoints[bestIdx]);
    } else {
      let weightedSum = 0;
      let totalWeight = 0;
      const start = Math.max(0, bestIdx - 1);
      const end = Math.min(rawPoints.length - 1, bestIdx + 1);
      for (let i = start; i <= end; i++) {
        const rp = rawPoints[i];
        const dist = Math.hypot(rp.x - bp.x, rp.y - bp.y);
        const w = 1 / Math.max(1, dist);
        weightedSum += readRawP(rp) * w;
        totalWeight += w;
      }
      rawP = totalWeight > 0 ? weightedSum / totalWeight : readRawP(rawPoints[bestIdx]);
    }

    let p = evaluatePressureCurve(rawP, pressureCurve, pressureSensitivity);
    if (pressureGamma && pressureGamma !== 1.0) {
      const gamma = Math.max(0.5, Math.min(2.5, pressureGamma));
      p = Math.max(0.02, Math.min(1.0, Math.pow(p, gamma)));
    }
    return p;
  });
}

/**
 * Width factor from pressure. Neutral at p = 0.5 (factor 1.0), 0.5x at
 * p = 0, 1.5x at p = 1. The same neutral generic factor the old fast
 * preview used, so a pressure-off stroke keeps its previous width.
 */
function pressureWidthFactor(pressure: number): number {
  return 0.5 + pressure;
}

/** Taper multiplier at a normalized backbone distance (same formulas as the subdivided path). */
function sharpTaperMultiplier(normDist: number, cp: Partial<UserPenPreset>): number {
  const startLen = Math.min(0.40, (cp.taperStartLength ?? 0) / 100);
  const endLen = Math.min(0.40, (cp.taperEndLength ?? 0) / 100);
  const startW = Math.max(0.12, (cp.taperStartWidth ?? 100) / 100);
  const endW = Math.max(0.12, (cp.taperEndWidth ?? 100) / 100);
  let m = 1.0;
  if (startLen > 0.001 && normDist < startLen) {
    const t = Math.max(0, Math.min(1.0, normDist / startLen));
    const smoothT = applyTaperCurve(
      cp.taperTipShape === 'sharp' ? Math.pow(t, 1.5) : 0.5 - 0.5 * Math.cos(t * Math.PI),
      cp.taperCurve
    );
    m *= startW + (1.0 - startW) * smoothT;
  }
  if (endLen > 0.001 && normDist > 1.0 - endLen) {
    const t = Math.max(0, Math.min(1.0, (1.0 - normDist) / endLen));
    const smoothT = applyTaperCurve(
      cp.taperTipShape === 'sharp' ? Math.pow(t, 1.5) : 0.5 - 0.5 * Math.cos(t * Math.PI),
      cp.taperCurve
    );
    m *= endW + (1.0 - endW) * smoothT;
  }
  // Taper opacity is approximated as a width factor (0.7 at 0% opacity to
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
  return m * opacityMultiplier;
}

/**
 * Combined custom-preset width multiplier for one backbone vertex.
 * Mirrors the subdivided path, except the speed-driven effects: the
 * geometric path does not track speed, so speedWidthFactor and
 * speedFeatherFactor have no effect here. The nib-shape fields
 * (nibAngle / nibAspectRatio / jitterAngle) also have no effect: the
 * geometric ribbon has no nib model. lineCap and lineJoin have no
 * effect either: the cap and joint are what define each geometric
 * style (sharp: square caps and miter joints; polygon: pointed caps
 * and always-beveled joints; sharp_round: round caps and round
 * joints), so overriding them would erase the distinction between
 * the styles.
 */
function sharpCustomWidthMultiplier(
  index: number,
  pressure: number,
  normDist: number,
  cp: Partial<UserPenPreset>,
  absTurn: number
): number {
  let m = sharpTaperMultiplier(normDist, cp);
  if (cp.pressureWidthFactor && cp.pressureWidthFactor !== 0) {
    m *= 1.0 + (cp.pressureWidthFactor / 100) * (pressure - 0.5);
  }
  if (cp.pressureFeatherFactor && cp.pressureFeatherFactor > 0) {
    m *= 1.0 - (cp.pressureFeatherFactor / 100) * 0.35 * (1 - pressure);
  }
  if (cp.tipSharpness && cp.tipSharpness > 0 && normDist > 0.9) {
    m *= 1.0 - (cp.tipSharpness / 100) * 0.5 * ((normDist - 0.9) / 0.1);
  }
  if (cp.inkBleed) m *= 1.0 + (cp.inkBleed / 100) * 0.15;
  if (cp.jitterSize && cp.jitterSize > 0) {
    const organicNoise = Math.sin(index * 0.18) * 0.5 + Math.sin(index * 0.45) * 0.3 + Math.cos(index * 0.85) * 0.2;
    m *= 1.0 + organicNoise * (cp.jitterSize / 100) * 0.15;
  }
  if (cp.jitterOpacity && cp.jitterOpacity > 0) {
    const opacityNoise = Math.sin(index * 0.31) * 0.5 + Math.sin(index * 0.77) * 0.5;
    m *= 1.0 + opacityNoise * (cp.jitterOpacity / 100) * 0.15;
  }
  // inkPooling: extra width near the start and at sharp turns, the
  // same shape as in the subdivided path. At the default 0 the
  // multiplier is exactly 1.
  m *= inkPoolingMultiplier(normDist, absTurn, cp.inkPooling);
  return m;
}

/**
 * Per-vertex half-widths for a geometric stroke: pressure factor, then
 * the custom-preset width effects. With no custom preset and neutral
 * pressure this is exactly the previous constant half-width.
 */
function computeSharpHalfWidths(
  backbone: Point[],
  pressures: number[],
  normDists: number[],
  strokeWidth: number,
  minHalf: number,
  cp?: Partial<UserPenPreset>
): number[] {
  // Turn angle at each backbone vertex, for the ink-pooling corner
  // widening (0 at the ends and on straight runs).
  const turns: number[] = backbone.map((_, i) => {
    if (i === 0 || i === backbone.length - 1) return 0;
    const v1x = backbone[i].x - backbone[i - 1].x;
    const v1y = backbone[i].y - backbone[i - 1].y;
    const v2x = backbone[i + 1].x - backbone[i].x;
    const v2y = backbone[i + 1].y - backbone[i].y;
    const l1 = Math.hypot(v1x, v1y) || 1;
    const l2 = Math.hypot(v2x, v2y) || 1;
    const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
    return Math.acos(cos);
  });
  return backbone.map((_, i) => {
    let w = Math.max(minHalf, (strokeWidth / 2) * pressureWidthFactor(pressures[i]));
    if (cp) {
      if (cp.constantWidth) {
        // Uniform width along the stroke; the taper narrowing is kept.
        w = (strokeWidth / 2) * sharpTaperMultiplier(normDists[i], cp);
      } else {
        w *= sharpCustomWidthMultiplier(i, pressures[i], normDists[i], cp, turns[i]);
      }
    }
    // minWidth / maxWidth: clamp the half-width to half of the
    // full-width limit. At the defaults this is the identity.
    w = clampHalfWidth(w, cp);
    return Math.max(1.0, w);
  });
}

/** jitterPosition: deterministic centreline offset of the backbone interior points. */
function jitterBackbone(
  backbone: Point[],
  strokeWidth: number,
  cp: Partial<UserPenPreset>
): Point[] {
  if (!cp.jitterPosition || cp.jitterPosition <= 0) return backbone;
  const amp = (cp.jitterPosition / 100) * Math.max(1, strokeWidth * 0.08);
  const constrainPerp = cp.jitterConstrainPerp !== false;
  return backbone.map((p, i) => {
    if (i === 0 || i === backbone.length - 1) return { ...p };
    const prevP = backbone[i - 1];
    const nextP = backbone[i + 1];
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
      return { x: p.x + -dy * r1 * 2 * amp, y: p.y + dx * r1 * 2 * amp };
    }
    return { x: p.x + r1 * 2 * amp, y: p.y + r2 * 2 * amp };
  });
}

/**
 * Outline-level custom effects, applied to the finished node list.
 * Same formulas as the subdivided path: axisSlant shears the loop
 * around its centroid, edgeRoughness adds deterministic boundary noise.
 */
function applySharpOutlineEffects(nodes: BezierNode[], cp?: Partial<UserPenPreset>): void {
  if (!cp) return;
  if (cp.axisSlant && cp.axisSlant !== 0) {
    const slantRad = (Math.max(-45, Math.min(45, cp.axisSlant)) * Math.PI) / 180;
    const tanSlant = Math.tan(slantRad);
    let cy = 0;
    for (const p of nodes) {
      cy += p.y;
    }
    cy /= Math.max(1, nodes.length);
    for (const p of nodes) {
      p.x = Number((p.x + (cy - p.y) * tanSlant).toFixed(2));
      if (p.handleIn) {
        p.handleIn.x = Number((p.handleIn.x + (cy - p.handleIn.y) * tanSlant).toFixed(2));
      }
      if (p.handleOut) {
        p.handleOut.x = Number((p.handleOut.x + (cy - p.handleOut.y) * tanSlant).toFixed(2));
      }
    }
  }
  if (cp.edgeRoughness && cp.edgeRoughness > 0) {
    const amp = (cp.edgeRoughness / 100) * 2.5;
    // roughnessScale: the grain size of the noise. 50 (the default)
    // keeps the existing grain.
    const grainFreq = roughnessGrainFrequency(cp.roughnessScale);
    for (let i = 0; i < nodes.length; i++) {
      const n1 = Math.sin(i * 12.9898 * grainFreq) * 43758.5453;
      const n2 = Math.sin(i * 78.233 * grainFreq) * 12543.21;
      const r1 = n1 - Math.floor(n1) - 0.5;
      const r2 = n2 - Math.floor(n2) - 0.5;
      const dx = r1 * 2 * amp;
      const dy = r2 * 2 * amp;
      const node = nodes[i];
      node.x = Number((node.x + dx).toFixed(2));
      node.y = Number((node.y + dy).toFixed(2));
      if (node.handleIn) {
        node.handleIn.x = Number((node.handleIn.x + dx).toFixed(2));
        node.handleIn.y = Number((node.handleIn.y + dy).toFixed(2));
      }
      if (node.handleOut) {
        node.handleOut.x = Number((node.handleOut.x + dx).toFixed(2));
        node.handleOut.y = Number((node.handleOut.y + dy).toFixed(2));
      }
    }
  }
}

export function finishContour(nodes: BezierNode[], cp?: Partial<UserPenPreset>): PathContour {
  applySharpOutlineEffects(nodes, cp);
  const contour: PathContour = { id: generateId(), closed: true, nodes };
  return getContourSignedArea(contour) < 0 ? reverseContour(contour) : contour;
}

/** Prepare backbone, pressures and half-widths for a geometric stroke. */
export function prepareGeometricStroke(
  rawPoints: (Point | StrokePoint)[],
  strokeWidth: number,
  minHalf: number,
  pressureSensitivity: 'high' | 'normal' | 'low' | 'off',
  pressureCurve?: PressureCurveConfig | null,
  options?: SharpContourOptions
): { backbone: Point[]; halfWidths: number[] } {
  const cp = options?.customPreset;
  const cleanPoints = dedupPoints(rawPoints);
  let backbone = buildGeometricBackbone(cleanPoints, strokeWidth);
  if (cp) backbone = jitterBackbone(backbone, strokeWidth, cp);
  const pressures = backbonePressures(
    rawPoints,
    backbone,
    pressureSensitivity,
    pressureCurve,
    cp?.pressureGamma
  );
  const normDists = backboneNormDists(backbone);
  const halfWidths = computeSharpHalfWidths(backbone, pressures, normDists, strokeWidth, minHalf, cp);
  // brushFlex: lag the width changes in backbone order, the same
  // causal low-pass as in the subdivided path. At the default 0 the
  // widths are left untouched.
  if (cp?.brushFlex && cp.brushFlex > 0) {
    applyBrushFlex(halfWidths, cp.brushFlex);
  }
  return { backbone, halfWidths };
}
