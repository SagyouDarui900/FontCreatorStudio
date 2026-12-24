import { PathContour, Point } from "../../../types";
import {
  sampleContourPoints,
  sampleCubicBezier,
  getContourSignedArea,
  getContoursBoundingBox,
  getContourPolygon,
  isPrecomputedContourContained,
} from "../bounds";

export interface StrokeWidthAnalysis {
  minWidth: number;
  maxWidth: number;
  avgWidth: number;
  medianWidth: number;
  stdDev: number;
  isExcessivelyThin: boolean;
  isExcessivelyThick: boolean;
  hasInconsistency: boolean;
  sampleCount: number;
  thinPoints: Point[];
  thickPoints: Point[];
}

export interface StrokeEqualizationOptions {
  targetWidth?: number;
  mode?: 'balanced' | 'boost_thin' | 'shrink_thick';
  strength?: number; // 0.1 ~ 1.0 (default: 0.65)
  minThreshold?: number; // default: scaled from 22 @ 1000 UPM
  maxThreshold?: number; // default: scaled from 110 @ 1000 UPM
  preserveSharpCorners?: boolean; // default: true
  maxDeviation?: number; // default: scaled from 16 @ 1000 UPM
  upm?: number; // font unitsPerEm (default: 1000)
}

export interface StrokeEqualizationResult {
  contours: PathContour[];
  adjusted: boolean;
  originalAnalysis: StrokeWidthAnalysis;
  newAnalysis: StrokeWidthAnalysis;
  thinFixedCount: number;
  thickFixedCount: number;
  message: string;
}

interface ContourTopology {
  isClosedValid: boolean[];
  signedAreas: number[];
  isHole: boolean[];
  /** For each contour index, the set of contour indices allowed for opposite-wall distance checks (self + direct outer/hole pairs). */
  pairedContours: Set<number>[];
}

function resolveValidUpm(upm?: number): number {
  return typeof upm === 'number' && Number.isFinite(upm) && upm > 0 ? upm : 1000;
}

function buildContourTopology(contours: PathContour[]): ContourTopology {
  const count = contours.length;
  const isClosedValid = contours.map((c) => Boolean(c.closed && c.nodes && c.nodes.length >= 3));
  const bboxes = contours.map((c, i) => (isClosedValid[i] ? getContoursBoundingBox([c]) : null));
  const signedAreas = contours.map((c, i) => (isClosedValid[i] ? getContourSignedArea(c) : 0));
  const absAreas = signedAreas.map((a) => Math.abs(a));
  const sampledPolys = contours.map((c, i) => (isClosedValid[i] ? sampleContourPoints(c, 8) : []));
  const hitPolys = contours.map((c, i) => (isClosedValid[i] ? getContourPolygon(c, 8) : []));

  const enclosing: number[][] = Array.from({ length: count }, () => []);
  for (let i = 0; i < count; i++) {
    if (!isClosedValid[i] || !bboxes[i] || sampledPolys[i].length === 0) continue;
    for (let j = 0; j < count; j++) {
      if (i === j || !isClosedValid[j] || !bboxes[j] || hitPolys[j].length < 3) continue;
      if (
        isPrecomputedContourContained(
          bboxes[i]!,
          absAreas[i],
          sampledPolys[i],
          bboxes[j]!,
          absAreas[j],
          hitPolys[j]
        )
      ) {
        enclosing[i].push(j);
      }
    }
  }

  const isHole = enclosing.map((list) => list.length % 2 === 1);
  const pairedContours: Set<number>[] = Array.from({ length: count }, (_, i) => new Set<number>([i]));

  // Only pair each contour with its immediate enclosing contour (smallest enclosing area)
  // so outer strokes measure against their own inner holes, not unrelated sibling strokes.
  for (let i = 0; i < count; i++) {
    if (enclosing[i].length === 0) continue;
    let parentIdx = enclosing[i][0];
    let smallestParentArea = absAreas[parentIdx];
    for (let k = 1; k < enclosing[i].length; k++) {
      const cand = enclosing[i][k];
      if (absAreas[cand] < smallestParentArea) {
        smallestParentArea = absAreas[cand];
        parentIdx = cand;
      }
    }
    pairedContours[i].add(parentIdx);
    pairedContours[parentIdx].add(i);
  }

  return { isClosedValid, signedAreas, isHole, pairedContours };
}

interface TaggedSegment {
  p1: Point;
  p2: Point;
  contourIdx: number;
  edgeIdx: number;
}

function collectContourSegments(
  contour: PathContour,
  contourIdx: number,
  samplesPerSegment: number
): TaggedSegment[] {
  const nodes = contour.nodes || [];
  const n = nodes.length;
  const segments: TaggedSegment[] = [];
  if (n < 2) return segments;

  for (let i = 0; i < n; i++) {
    const isLast = i === n - 1;
    if (isLast && !contour.closed) break;
    const curr = nodes[i];
    const next = nodes[(i + 1) % n];
    const cp1 = curr.handleOut || { x: curr.x, y: curr.y };
    const cp2 = next.handleIn || { x: next.x, y: next.y };
    const isStraight =
      Math.abs(cp1.x - curr.x) < 1e-4 &&
      Math.abs(cp1.y - curr.y) < 1e-4 &&
      Math.abs(cp2.x - next.x) < 1e-4 &&
      Math.abs(cp2.y - next.y) < 1e-4;

    if (isStraight) {
      segments.push({
        p1: { x: curr.x, y: curr.y },
        p2: { x: next.x, y: next.y },
        contourIdx,
        edgeIdx: i,
      });
    } else {
      const sampled = sampleCubicBezier(
        { x: curr.x, y: curr.y },
        cp1,
        cp2,
        { x: next.x, y: next.y },
        samplesPerSegment
      );
      let prevPt: Point = { x: curr.x, y: curr.y };
      for (let s = 0; s < sampled.length; s++) {
        segments.push({ p1: prevPt, p2: sampled[s], contourIdx, edgeIdx: i });
        prevPt = sampled[s];
      }
    }
  }
  return segments;
}

/**
 * 輪郭群（グリフ全体）の線幅（ストローク太さ）を幾何学的にサンプリング・詳細分析
 */
export function analyzeGlyphStrokeWidths(contours: PathContour[], upm?: number): StrokeWidthAnalysis {
  const emptyResult: StrokeWidthAnalysis = {
    minWidth: 0,
    maxWidth: 0,
    avgWidth: 0,
    medianWidth: 0,
    stdDev: 0,
    isExcessivelyThin: false,
    isExcessivelyThick: false,
    hasInconsistency: false,
    sampleCount: 0,
    thinPoints: [],
    thickPoints: [],
  };

  if (!contours || contours.length === 0) return emptyResult;

  const emScale = resolveValidUpm(upm) / 1000;
  const minOppositeCheckDist = 4 * emScale;
  const minValidWidth = 3 * emScale;
  const maxValidWidth = 350 * emScale;
  const minSegLenSq = Math.max(0.25, emScale * emScale);
  const endpointSkipDist = Math.max(1, 2 * emScale);

  const topology = buildContourTopology(contours);

  // 全閉輪郭のサンプリング点とセグメントを抽出
  interface SampleWithNormal {
    pt: Point;
    normal: Point; // 輪郭の外側・内側直交ベクトル
    contourIdx: number;
    nodeIdx: number;
    isCorner: boolean;
  }

  const allSamples: SampleWithNormal[] = [];
  const allSegments: TaggedSegment[] = [];

  contours.forEach((contour, cIdx) => {
    if (!topology.isClosedValid[cIdx]) return;
    const n = contour.nodes.length;
    allSegments.push(...collectContourSegments(contour, cIdx, 6));

    // 各ノードでの法線と位置を抽出
    for (let i = 0; i < n; i++) {
      const curr = contour.nodes[i];
      const prev = contour.nodes[(i - 1 + n) % n];
      const next = contour.nodes[(i + 1) % n];

      const v1x = curr.x - prev.x;
      const v1y = curr.y - prev.y;
      const len1 = Math.hypot(v1x, v1y) || 1;

      const v2x = next.x - curr.x;
      const v2y = next.y - curr.y;
      const len2 = Math.hypot(v2x, v2y) || 1;

      // 角度変化チェック（鋭角コーナーか否か）
      const dot = (v1x * v2x + v1y * v2y) / (len1 * len2);
      const angleDeg = Math.acos(Math.max(-1, Math.min(1, dot))) * (180 / Math.PI);
      const isCorner = angleDeg > 35;

      // 法線（右回転: (vy, -vx)）
      const n1x = v1y / len1;
      const n1y = -v1x / len1;
      const n2x = v2y / len2;
      const n2y = -v2x / len2;

      let nx = (n1x + n2x) / 2;
      let ny = (n1y + n2y) / 2;
      const nLen = Math.hypot(nx, ny) || 1;
      nx /= nLen;
      ny /= nLen;

      allSamples.push({
        pt: { x: curr.x, y: curr.y },
        normal: { x: nx, y: ny },
        contourIdx: cIdx,
        nodeIdx: i,
        isCorner,
      });
    }
  });

  if (allSamples.length === 0 || allSegments.length === 0) return emptyResult;

  // 各サンプル点から反対側の輪郭までの距離（局所線幅）を測定
  const widths: number[] = [];
  const thinPoints: Point[] = [];
  const thickPoints: Point[] = [];

  for (const sample of allSamples) {
    let minOppositeDist = Infinity;
    const px = sample.pt.x;
    const py = sample.pt.y;
    const nx = sample.normal.x;
    const ny = sample.normal.y;
    const allowedContours = topology.pairedContours[sample.contourIdx];

    // 前後直交方向（法線に沿ったレイと各セグメントの交差）
    for (const seg of allSegments) {
      // 別ストローク（兄弟外輪郭同士）の白空間を誤って線幅として測らない
      if (!allowedContours.has(seg.contourIdx)) continue;

      const segDx = seg.p2.x - seg.p1.x;
      const segDy = seg.p2.y - seg.p1.y;
      const segLenSq = segDx * segDx + segDy * segDy;
      if (segLenSq < minSegLenSq) continue;

      // 同じ輪郭上のノード自身に接続している隣接エッジ全体を除外
      if (seg.contourIdx === sample.contourIdx) {
        const nodeCount = contours[sample.contourIdx].nodes.length;
        const prevEdgeIdx = (sample.nodeIdx - 1 + nodeCount) % nodeCount;
        if (seg.edgeIdx === sample.nodeIdx || seg.edgeIdx === prevEdgeIdx) {
          continue;
        }
        if (
          Math.hypot(px - seg.p1.x, py - seg.p1.y) < endpointSkipDist ||
          Math.hypot(px - seg.p2.x, py - seg.p2.y) < endpointSkipDist
        ) {
          continue;
        }
      }

      // 点と線分の最短距離
      const t = Math.max(0, Math.min(1, ((px - seg.p1.x) * segDx + (py - seg.p1.y) * segDy) / segLenSq));
      const projX = seg.p1.x + t * segDx;
      const projY = seg.p1.y + t * segDy;
      const dist = Math.hypot(px - projX, py - projY);

      if (dist < minOppositeCheckDist) continue; // 同一点付近はスキップ

      // 法線方向との整合性チェック（法線ベクトルと投影ベクトルの内積）
      const dirX = (projX - px) / dist;
      const dirY = (projY - py) / dist;
      const align = Math.abs(dirX * nx + dirY * ny);

      // 法線と大まかに揃っている（対向面である）場合
      if (align > 0.45) {
        if (dist < minOppositeDist) {
          minOppositeDist = dist;
        }
      }
    }

    if (minOppositeDist > minValidWidth && minOppositeDist < maxValidWidth) {
      widths.push(minOppositeDist);
      if (minOppositeDist < 18 * emScale) {
        thinPoints.push(sample.pt);
      } else if (minOppositeDist > 140 * emScale) {
        thickPoints.push(sample.pt);
      }
    }
  }

  if (widths.length === 0) return emptyResult;

  widths.sort((a, b) => a - b);
  const minWidth = Math.round(widths[0]);
  const maxWidth = Math.round(widths[widths.length - 1]);
  const medianWidth = Math.round(widths[Math.floor(widths.length / 2)]);
  const sum = widths.reduce((acc, v) => acc + v, 0);
  const avgWidth = Math.round(sum / widths.length);

  // 標準偏差
  const variance = widths.reduce((acc, v) => acc + Math.pow(v - avgWidth, 2), 0) / widths.length;
  const stdDev = Math.round(Math.sqrt(variance) * 10) / 10;

  // かすれ判定: 極端に細い（< 15u@1000 または 中央値の42%未満）
  const isExcessivelyThin =
    minWidth < 15 * emScale || (medianWidth >= 28 * emScale && minWidth < medianWidth * 0.42);
  // 潰れ判定: 極端に太い（> 175u@1000 または 中央値の2.6倍以上）
  const isExcessivelyThick =
    maxWidth > 175 * emScale || (medianWidth <= 70 * emScale && maxWidth > medianWidth * 2.6);
  // 線幅のばらつき判定: max/min比率 > 3.8 または 標準偏差 > 24u@1000
  const hasInconsistency =
    (maxWidth / Math.max(1, minWidth) > 3.8 && (minWidth < 20 * emScale || maxWidth > 120 * emScale)) ||
    stdDev > 24 * emScale;

  return {
    minWidth,
    maxWidth,
    avgWidth,
    medianWidth,
    stdDev,
    isExcessivelyThin,
    isExcessivelyThick,
    hasInconsistency,
    sampleCount: widths.length,
    thinPoints: thinPoints.slice(0, 8),
    thickPoints: thickPoints.slice(0, 8),
  };
}

/**
 * 文字のストローク線幅を均一化（かすれ・細線の補強および過度な太線のスリム化）
 */
export function equalizeContoursStrokeWidth(
  contours: PathContour[],
  options: StrokeEqualizationOptions = {}
): StrokeEqualizationResult {
  const validUpm = resolveValidUpm(options.upm);
  const emScale = validUpm / 1000;
  const originalAnalysis = analyzeGlyphStrokeWidths(contours, validUpm);

  if (!contours || contours.length === 0) {
    return {
      contours: [],
      adjusted: false,
      originalAnalysis,
      newAnalysis: originalAnalysis,
      thinFixedCount: 0,
      thickFixedCount: 0,
      message: '輪郭が存在しません',
    };
  }

  const mode = options.mode || 'balanced';
  const strength = Math.max(0.1, Math.min(1.0, options.strength ?? 0.65));
  const preserveSharpCorners = options.preserveSharpCorners ?? true;
  const maxDeviation = options.maxDeviation ?? 16 * emScale;

  // 目標線幅の自動算出（中央値が妥当なら中央値を基準、極端なら標準的な32~75u@1000にクランプ）
  const autoTarget =
    originalAnalysis.medianWidth > 0
      ? Math.max(32 * emScale, Math.min(75 * emScale, originalAnalysis.medianWidth))
      : 48 * emScale;
  const targetWidth = options.targetWidth ?? autoTarget;

  const minThreshold = options.minThreshold ?? Math.max(18 * emScale, Math.round(targetWidth * 0.65));
  const maxThreshold = options.maxThreshold ?? Math.min(130 * emScale, Math.round(targetWidth * 1.55));
  const minSegLenSq = Math.max(0.25, emScale * emScale);
  const minOppositeCheckDist = 4 * emScale;
  const minLocalDist = 2 * emScale;
  const endpointSkipDist = Math.max(1, 2 * emScale);

  const topology = buildContourTopology(contours);

  let thinFixedCount = 0;
  let thickFixedCount = 0;

  // 閉輪郭ごとのエッジ付きセグメント情報を収集
  const allSegments: TaggedSegment[] = [];
  contours.forEach((contour, cIdx) => {
    if (!topology.isClosedValid[cIdx]) return;
    allSegments.push(...collectContourSegments(contour, cIdx, 5));
  });

  const adjustedContours = contours.map((contour, cIdx) => {
    // 開輪郭は外側／内側が定義できず描いた順序で片側へズレるため変更しない
    if (!topology.isClosedValid[cIdx]) return contour;
    const n = contour.nodes.length;

    const origArea = topology.signedAreas[cIdx];
    const isHole = topology.isHole[cIdx];
    // 画面座標(Y下向き)ではCW(area>=0)の右法線が外側、CCW(area<0)の右法線が内側
    const normalToOutwardSign = origArea >= 0 ? 1 : -1;
    // 外枠は外側(+1)、穴は内側(-1)に動かすとストロークが太くなる
    const glyphExpandSign = isHole ? -1 : 1;
    const outwardSign = normalToOutwardSign * glyphExpandSign;
    const allowedContours = topology.pairedContours[cIdx];

    const newNodes = contour.nodes.map((node, i) => {
      const prev = contour.nodes[(i - 1 + n) % n];
      const next = contour.nodes[(i + 1) % n];

      // ベクトルと法線
      const v1x = node.x - prev.x;
      const v1y = node.y - prev.y;
      const len1 = Math.hypot(v1x, v1y) || 1;

      const v2x = next.x - node.x;
      const v2y = next.y - node.y;
      const len2 = Math.hypot(v2x, v2y) || 1;

      // コーナー角度判定
      const dot = (v1x * v2x + v1y * v2y) / (len1 * len2);
      const angleDeg = Math.acos(Math.max(-1, Math.min(1, dot))) * (180 / Math.PI);
      const isSharpCorner = angleDeg > 35;

      // 法線
      const n1x = v1y / len1;
      const n1y = -v1x / len1;
      const n2x = v2y / len2;
      const n2y = -v2x / len2;

      let nx = (n1x + n2x) / 2;
      let ny = (n1y + n2y) / 2;
      const nLen = Math.hypot(nx, ny) || 1;
      nx /= nLen;
      ny /= nLen;

      // 局所線幅測定
      let localDist = Infinity;
      for (const seg of allSegments) {
        if (!allowedContours.has(seg.contourIdx)) continue;

        const segDx = seg.p2.x - seg.p1.x;
        const segDy = seg.p2.y - seg.p1.y;
        const segLenSq = segDx * segDx + segDy * segDy;
        if (segLenSq < minSegLenSq) continue;

        if (seg.contourIdx === cIdx) {
          const prevEdgeIdx = (i - 1 + n) % n;
          if (seg.edgeIdx === i || seg.edgeIdx === prevEdgeIdx) {
            continue;
          }
          if (
            Math.hypot(node.x - seg.p1.x, node.y - seg.p1.y) < endpointSkipDist ||
            Math.hypot(node.x - seg.p2.x, node.y - seg.p2.y) < endpointSkipDist
          ) {
            continue;
          }
        }

        const t = Math.max(0, Math.min(1, ((node.x - seg.p1.x) * segDx + (node.y - seg.p1.y) * segDy) / segLenSq));
        const projX = seg.p1.x + t * segDx;
        const projY = seg.p1.y + t * segDy;
        const dist = Math.hypot(node.x - projX, node.y - projY);

        if (dist < minOppositeCheckDist) continue;
        const dirX = (projX - node.x) / dist;
        const dirY = (projY - node.y) / dist;
        const align = Math.abs(dirX * nx + dirY * ny);

        if (align > 0.45 && dist < localDist) {
          localDist = dist;
        }
      }

      let deltaOffset = 0;

      if (localDist < Infinity && localDist > minLocalDist) {
        if (localDist < minThreshold && (mode === 'balanced' || mode === 'boost_thin')) {
          // 細すぎる箇所を太く補強
          const diff = minThreshold - localDist;
          deltaOffset = diff * strength * 0.55;
          thinFixedCount++;
        } else if (localDist > maxThreshold && (mode === 'balanced' || mode === 'shrink_thick')) {
          // 太すぎる箇所をスリム化
          const diff = localDist - maxThreshold;
          deltaOffset = -diff * strength * 0.45;
          thickFixedCount++;
        }
      }

      // 鋭角コーナーや先端の保護（角を潰さないよう移動量を大きく減衰）
      if (preserveSharpCorners && isSharpCorner) {
        deltaOffset *= 0.15;
      }

      // 許容最大移動量にクランプ
      deltaOffset = Math.max(-maxDeviation, Math.min(maxDeviation, deltaOffset));

      const shiftX = Math.round(nx * outwardSign * deltaOffset);
      const shiftY = Math.round(ny * outwardSign * deltaOffset);

      if (shiftX === 0 && shiftY === 0) {
        return node;
      }

      return {
        ...node,
        x: node.x + shiftX,
        y: node.y + shiftY,
        handleIn: node.handleIn
          ? { x: node.handleIn.x + shiftX, y: node.handleIn.y + shiftY }
          : null,
        handleOut: node.handleOut
          ? { x: node.handleOut.x + shiftX, y: node.handleOut.y + shiftY }
          : null,
      };
    });

    // 形状妥当性チェック（符号付き面積が反転・極端に縮小していないか）
    const candidateContour: PathContour = { ...contour, nodes: newNodes };
    const newArea = getContourSignedArea(candidateContour);
    if (
      (origArea > 0 && newArea <= 0) ||
      (origArea < 0 && newArea >= 0) ||
      (Math.abs(origArea) > 1 && Math.abs(newArea) < Math.abs(origArea) * 0.1)
    ) {
      return contour; // 反転・潰れが起きた場合は元を維持
    }

    return candidateContour;
  });

  const newAnalysis = analyzeGlyphStrokeWidths(adjustedContours, validUpm);
  const adjusted = thinFixedCount > 0 || thickFixedCount > 0;

  return {
    contours: adjustedContours,
    adjusted,
    originalAnalysis,
    newAnalysis,
    thinFixedCount,
    thickFixedCount,
    message: adjusted
      ? `線幅を均一化しました (補強箇所: ${thinFixedCount}, 調整箇所: ${thickFixedCount})`
      : '目立った線幅の偏りは検出されませんでした',
  };
}

// =========================================================================
// ベジェ曲線 極点最適化（Extrema Optimization）
// =========================================================================
