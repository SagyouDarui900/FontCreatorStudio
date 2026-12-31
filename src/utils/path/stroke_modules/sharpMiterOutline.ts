import { BezierNode, PathContour, Point, StrokePoint, PressureCurveConfig } from "../../../types";
import { generateId } from "../id";
import { clampHalfWidth } from "./presetWidth";
import {
  SharpContourOptions,
  dedupPoints,
  finishContour,
  prepareGeometricStroke,
} from "./sharpBackbone";

/** 1点のみ（ドット打ち・タップ）の場合は完全な正方形 */
function squareDot(p: Point, halfWidth: number): PathContour {
  const r = Math.round(halfWidth);
  return {
    id: generateId(),
    closed: true,
    nodes: [
      { id: generateId(), x: p.x - r, y: p.y - r, type: 'corner' },
      { id: generateId(), x: p.x + r, y: p.y - r, type: 'corner' },
      { id: generateId(), x: p.x + r, y: p.y + r, type: 'corner' },
      { id: generateId(), x: p.x - r, y: p.y + r, type: 'corner' },
    ],
  };
}

/** 1点のみの場合は完全な正六角形（多角形ペンのドット） */
function hexagonDot(p: Point, halfWidth: number): PathContour {
  const r = Math.round(halfWidth);
  const nodes: BezierNode[] = [];
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    nodes.push({
      id: generateId(),
      x: Math.round(p.x + r * Math.cos(a)),
      y: Math.round(p.y + r * Math.sin(a)),
      type: 'corner',
    });
  }
  return { id: generateId(), closed: true, nodes };
}

interface MiterOutlineOptions {
  /** Pointed (hexagonal) end caps instead of square-cut caps. */
  pointedCaps: boolean;
  /** Always bevel the outer side of joints instead of mitering it. */
  bevelJoints: boolean;
}

/**
 * Build a closed corner-node outline from a backbone with per-vertex
 * half-widths. The sharp pen uses square caps and miter joints (with a
 * bevel fallback for very sharp outer corners); the polygon pen uses
 * pointed caps and always-beveled joints, so the two no longer share
 * one identical outline.
 */
function buildMiterOutline(
  backbone: Point[],
  halfWidths: number[],
  opts: MiterOutlineOptions
): BezierNode[] {
  const m = backbone.length;

  // セグメントの方向・法線ベクトル
  const segDirs: Point[] = [];
  const segNorms: Point[] = [];
  for (let i = 0; i < m - 1; i++) {
    const dx = backbone[i + 1].x - backbone[i].x;
    const dy = backbone[i + 1].y - backbone[i].y;
    const len = Math.hypot(dx, dy) || 1;
    const vx = dx / len;
    const vy = dy / len;
    segDirs.push({ x: vx, y: vy });
    segNorms.push({ x: -vy, y: vx });
  }

  // Single segment: rectangle (sharp) or hexagon (polygon).
  if (m === 2) {
    const p0 = backbone[0];
    const p1 = backbone[1];
    const nx = segNorms[0].x;
    const ny = segNorms[0].y;
    const vx = segDirs[0].x;
    const vy = segDirs[0].y;
    const w0 = halfWidths[0];
    const w1 = halfWidths[1];
    const pts: Point[] = [
      { x: Math.round(p0.x + nx * w0), y: Math.round(p0.y + ny * w0) },
      { x: Math.round(p1.x + nx * w1), y: Math.round(p1.y + ny * w1) },
    ];
    if (opts.pointedCaps) {
      pts.push({ x: Math.round(p1.x + vx * w1 * 0.9), y: Math.round(p1.y + vy * w1 * 0.9) });
    }
    pts.push(
      { x: Math.round(p1.x - nx * w1), y: Math.round(p1.y - ny * w1) },
      { x: Math.round(p0.x - nx * w0), y: Math.round(p0.y - ny * w0) }
    );
    if (opts.pointedCaps) {
      pts.push({ x: Math.round(p0.x - vx * w0 * 0.9), y: Math.round(p0.y - vy * w0 * 0.9) });
    }
    return pts.map((p) => ({ id: generateId(), x: p.x, y: p.y, type: 'corner' as const }));
  }

  // マイター結合（Miter Joint）による左右の角ばり境界点列の生成
  const leftPoints: Point[] = [];
  const rightPoints: Point[] = [];

  // 始点（スクエアカット）
  leftPoints.push({
    x: Math.round(backbone[0].x + segNorms[0].x * halfWidths[0]),
    y: Math.round(backbone[0].y + segNorms[0].y * halfWidths[0]),
  });
  rightPoints.push({
    x: Math.round(backbone[0].x - segNorms[0].x * halfWidths[0]),
    y: Math.round(backbone[0].y - segNorms[0].y * halfWidths[0]),
  });

  // 中間頂点におけるマイター角の計算
  for (let i = 1; i < m - 1; i++) {
    const pt = backbone[i];
    const w = halfWidths[i];
    const nPrev = segNorms[i - 1];
    const nCurr = segNorms[i];
    const vPrev = segDirs[i - 1];
    const vCurr = segDirs[i];

    const cross = vPrev.x * vCurr.y - vPrev.y * vCurr.x;
    const sumNx = nPrev.x + nCurr.x;
    const sumNy = nPrev.y + nCurr.y;
    const sumLen = Math.hypot(sumNx, sumNy);

    if (sumLen < 0.05) {
      // 180°折り返し
      leftPoints.push(
        { x: Math.round(pt.x + nPrev.x * w), y: Math.round(pt.y + nPrev.y * w) },
        { x: Math.round(pt.x + nCurr.x * w), y: Math.round(pt.y + nCurr.y * w) }
      );
      rightPoints.push(
        { x: Math.round(pt.x - nPrev.x * w), y: Math.round(pt.y - nPrev.y * w) },
        { x: Math.round(pt.x - nCurr.x * w), y: Math.round(pt.y - nCurr.y * w) }
      );
      continue;
    }

    const uNx = sumNx / sumLen;
    const uNy = sumNy / sumLen;
    const miter = 2 / sumLen; // 1 / cos(theta/2)

    // 内角側はストローク突き抜けを防ぐ安全なクランプ（innerMiter <= 1.4）
    const innerMiter = Math.min(1.4, miter);
    // 外角側のベベル（斜めカット2点）
    const bevel = (side: 1 | -1): Point[] => [
      { x: Math.round(pt.x + side * nPrev.x * w), y: Math.round(pt.y + side * nPrev.y * w) },
      { x: Math.round(pt.x + side * nCurr.x * w), y: Math.round(pt.y + side * nCurr.y * w) },
    ];

    if (cross > 0.05) {
      // 左に折れ曲がる（左側が内角、右側が外角）
      leftPoints.push({
        x: Math.round(pt.x + uNx * w * innerMiter),
        y: Math.round(pt.y + uNy * w * innerMiter),
      });

      // マイターリミット: 鋭すぎる外角（miter > 2.0）はベベル（斜めカット2点）
      if (opts.bevelJoints || miter > 2.0) {
        rightPoints.push(...bevel(-1));
      } else {
        rightPoints.push({
          x: Math.round(pt.x - uNx * w * miter),
          y: Math.round(pt.y - uNy * w * miter),
        });
      }
    } else if (cross < -0.05) {
      // 右に折れ曲がる（右側が内角、左側が外角）
      rightPoints.push({
        x: Math.round(pt.x - uNx * w * innerMiter),
        y: Math.round(pt.y - uNy * w * innerMiter),
      });

      if (opts.bevelJoints || miter > 2.0) {
        leftPoints.push(...bevel(1));
      } else {
        leftPoints.push({
          x: Math.round(pt.x + uNx * w * miter),
          y: Math.round(pt.y + uNy * w * miter),
        });
      }
    } else {
      // ほぼ直線
      leftPoints.push({
        x: Math.round(pt.x + uNx * w),
        y: Math.round(pt.y + uNy * w),
      });
      rightPoints.push({
        x: Math.round(pt.x - uNx * w),
        y: Math.round(pt.y - uNy * w),
      });
    }
  }

  // 終点（スクエアカット）
  const lastNorm = segNorms[segNorms.length - 1];
  leftPoints.push({
    x: Math.round(backbone[m - 1].x + lastNorm.x * halfWidths[m - 1]),
    y: Math.round(backbone[m - 1].y + lastNorm.y * halfWidths[m - 1]),
  });
  rightPoints.push({
    x: Math.round(backbone[m - 1].x - lastNorm.x * halfWidths[m - 1]),
    y: Math.round(backbone[m - 1].y - lastNorm.y * halfWidths[m - 1]),
  });

  // 時計回りの閉多角形ループを構築
  const allCorners: Point[] = [...rightPoints];
  if (opts.pointedCaps) {
    const vLast = segDirs[segDirs.length - 1];
    allCorners.push({
      x: Math.round(backbone[m - 1].x + vLast.x * halfWidths[m - 1] * 0.9),
      y: Math.round(backbone[m - 1].y + vLast.y * halfWidths[m - 1] * 0.9),
    });
  }
  allCorners.push(...leftPoints.reverse());
  if (opts.pointedCaps) {
    const v0 = segDirs[0];
    allCorners.push({
      x: Math.round(backbone[0].x - v0.x * halfWidths[0] * 0.9),
      y: Math.round(backbone[0].y - v0.y * halfWidths[0] * 0.9),
    });
  }

  // 近すぎる連続重複点を除去
  const deduplicatedCorners: Point[] = [];
  for (let i = 0; i < allCorners.length; i++) {
    if (deduplicatedCorners.length === 0) {
      deduplicatedCorners.push(allCorners[i]);
      continue;
    }
    const prev = deduplicatedCorners[deduplicatedCorners.length - 1];
    const curr = allCorners[i];
    if (Math.hypot(curr.x - prev.x, curr.y - prev.y) > 1.5) {
      deduplicatedCorners.push(curr);
    }
  }

  return deduplicatedCorners.map((p) => ({
    id: generateId(),
    x: p.x,
    y: p.y,
    type: 'corner' as const,
  }));
}

/**
 * カクカク角筆（sharp）専用の幾何学的マイター角・直線セグメント生成
 * 筆圧で太さが変わり、入り抜き・にじみ・輪郭の荒れなどのカスタム設定も
 * 反映される。筆圧OFFでは従来どおり一定幅になる。
 */
export function createSharpAngularContour(
  rawPoints: (Point | StrokePoint)[],
  strokeWidth: number = 35,
  pressureSensitivity: 'high' | 'normal' | 'low' | 'off' = 'normal',
  pressureCurve?: PressureCurveConfig | null,
  options?: SharpContourOptions
): PathContour {
  if (!rawPoints || rawPoints.length === 0) {
    return { id: generateId(), closed: true, nodes: [] };
  }

  // minWidth / maxWidth also apply to a tap dot. At the defaults
  // this is the identity.
  const halfWidth = clampHalfWidth(Math.max(2, strokeWidth / 2), options?.customPreset);

  if (rawPoints.length === 1) {
    return squareDot(rawPoints[0], halfWidth);
  }
  const cleanPoints = dedupPoints(rawPoints);
  if (cleanPoints.length < 2) {
    return squareDot(cleanPoints[0] || rawPoints[0], halfWidth);
  }

  const { backbone, halfWidths } = prepareGeometricStroke(
    rawPoints,
    strokeWidth,
    2,
    pressureSensitivity,
    pressureCurve,
    options
  );
  const nodes = buildMiterOutline(backbone, halfWidths, { pointedCaps: false, bevelJoints: false });
  return finishContour(nodes, options?.customPreset);
}

/**
 * 多角形ペン（polygon）専用の幾何学アウトライン生成
 * 角筆と同じ骨格を使うが、端は六角形の尖り、折れ角の外側は常にベベル
 * （斜めカット）になるため、角筆とは異なる面取り状の輪郭になる。
 * 筆圧とカスタム設定は角筆と同じく反映される。
 */
export function createPolygonContour(
  rawPoints: (Point | StrokePoint)[],
  strokeWidth: number = 35,
  pressureSensitivity: 'high' | 'normal' | 'low' | 'off' = 'normal',
  pressureCurve?: PressureCurveConfig | null,
  options?: SharpContourOptions
): PathContour {
  if (!rawPoints || rawPoints.length === 0) {
    return { id: generateId(), closed: true, nodes: [] };
  }

  // minWidth / maxWidth also apply to a tap dot. At the defaults
  // this is the identity.
  const halfWidth = clampHalfWidth(Math.max(2, strokeWidth / 2), options?.customPreset);

  if (rawPoints.length === 1) {
    return hexagonDot(rawPoints[0], halfWidth);
  }
  const cleanPoints = dedupPoints(rawPoints);
  if (cleanPoints.length < 2) {
    return hexagonDot(cleanPoints[0] || rawPoints[0], halfWidth);
  }

  const { backbone, halfWidths } = prepareGeometricStroke(
    rawPoints,
    strokeWidth,
    2,
    pressureSensitivity,
    pressureCurve,
    options
  );
  const nodes = buildMiterOutline(backbone, halfWidths, { pointedCaps: true, bevelJoints: true });
  return finishContour(nodes, options?.customPreset);
}
