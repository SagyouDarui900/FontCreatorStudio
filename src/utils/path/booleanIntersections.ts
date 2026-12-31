import {
  PathContour,
  Point,
} from "../../types";
import {
  getContoursBoundingBox,
  isPointInContour,
  sampleContourPoints,
} from "./bounds";

export function getLineSegmentIntersection(
  p1: Point,
  p2: Point,
  p3: Point,
  p4: Point
): Point | null {
  const dx1 = p2.x - p1.x;
  const dy1 = p2.y - p1.y;
  const dx2 = p4.x - p3.x;
  const dy2 = p4.y - p3.y;

  const len1Sq = dx1 * dx1 + dy1 * dy1;
  const len2Sq = dx2 * dx2 + dy2 * dy2;
  if (len1Sq < 1e-9 || len2Sq < 1e-9) return null;

  const det = dx1 * dy2 - dy1 * dx2;
  // Parallel or collinear case
  if (Math.abs(det) <= 1e-6 * Math.sqrt(len1Sq * len2Sq)) {
    const cross = (p3.x - p1.x) * dy1 - (p3.y - p1.y) * dx1;
    if ((cross * cross) / len1Sq > 1e-4) {
      return null; // Parallel and disjoint
    }
    const u3 = ((p3.x - p1.x) * dx1 + (p3.y - p1.y) * dy1) / len1Sq;
    const u4 = ((p4.x - p1.x) * dx1 + (p4.y - p1.y) * dy1) / len1Sq;
    const overlapStart = Math.max(0, Math.min(u3, u4));
    const overlapEnd = Math.min(1, Math.max(u3, u4));
    if (overlapEnd < overlapStart - 1e-4) {
      return null;
    }
    const uMid = Math.max(0, Math.min(1, (overlapStart + overlapEnd) / 2));
    return {
      x: Math.round(p1.x + uMid * dx1),
      y: Math.round(p1.y + uMid * dy1),
    };
  }

  const s = ((p3.x - p1.x) * dy2 - (p3.y - p1.y) * dx2) / det;
  const t = ((p3.x - p1.x) * dy1 - (p3.y - p1.y) * dx1) / det;

  if (s >= -1e-4 && s <= 1 + 1e-4 && t >= -1e-4 && t <= 1 + 1e-4) {
    const clampedS = Math.max(0, Math.min(1, s));
    return {
      x: Math.round(p1.x + clampedS * dx1),
      y: Math.round(p1.y + clampedS * dy1),
    };
  }

  return null;
}

/**
 * 輪郭群のパス交差（自己交差および輪郭間交差）を検出
 */
export function findContourIntersections(contours: PathContour[]): Point[] {
  const intersections: Point[] = [];
  if (!contours || contours.length === 0) return intersections;

  interface FastSegment {
    p1: Point;
    p2: Point;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    contourIdx: number;
    segIdx: number;
  }

  const allSegments: FastSegment[] = [];
  const segCountByContour: number[] = [];
  const isClosedByContour: boolean[] = [];

  contours.forEach((contour, cIdx) => {
    isClosedByContour[cIdx] = Boolean(contour.closed);
    if (!contour.nodes || contour.nodes.length < 2) {
      segCountByContour[cIdx] = 0;
      return;
    }
    const points = sampleContourPoints(contour, 3);
    if (points.length < 2) {
      segCountByContour[cIdx] = 0;
      return;
    }

    let count = 0;
    for (let i = 0; i < points.length - 1; i++) {
      const p1 = points[i];
      const p2 = points[i + 1];
      if (Math.hypot(p2.x - p1.x, p2.y - p1.y) < 1e-4) continue;
      allSegments.push({
        p1,
        p2,
        minX: p1.x < p2.x ? p1.x : p2.x,
        maxX: p1.x > p2.x ? p1.x : p2.x,
        minY: p1.y < p2.y ? p1.y : p2.y,
        maxY: p1.y > p2.y ? p1.y : p2.y,
        contourIdx: cIdx,
        segIdx: count++,
      });
    }

    if (contour.closed && points.length > 2) {
      const p1 = points[points.length - 1];
      const p2 = points[0];
      if (Math.hypot(p2.x - p1.x, p2.y - p1.y) >= 1e-4) {
        allSegments.push({
          p1,
          p2,
          minX: p1.x < p2.x ? p1.x : p2.x,
          maxX: p1.x > p2.x ? p1.x : p2.x,
          minY: p1.y < p2.y ? p1.y : p2.y,
          maxY: p1.y > p2.y ? p1.y : p2.y,
          contourIdx: cIdx,
          segIdx: count++,
        });
      }
    }
    segCountByContour[cIdx] = count;
  });

  allSegments.sort((a, b) => a.minX - b.minX);
  const segCount = allSegments.length;

  for (let i = 0; i < segCount; i++) {
    const s1 = allSegments[i];
    const xLimit = s1.maxX + 0.01;
    for (let j = i + 1; j < segCount; j++) {
      const s2 = allSegments[j];

      // Prune by X: no subsequent segment can overlap in X
      if (s2.minX > xLimit) break;

      // Fast Y AABB bounding box overlap rejection
      if (s1.maxY < s2.minY - 0.01 || s1.minY > s2.maxY + 0.01) {
        continue;
      }

      // 同一輪郭で隣接するセグメントは端点を共有するため除外（閉じた輪郭の先頭・末尾を含む）
      if (s1.contourIdx === s2.contourIdx) {
        const diff = Math.abs(s1.segIdx - s2.segIdx);
        const count = segCountByContour[s1.contourIdx] || 0;
        if (diff <= 1 || (isClosedByContour[s1.contourIdx] && count > 2 && diff >= count - 1)) {
          continue;
        }
      }

      const pt = getLineSegmentIntersection(s1.p1, s1.p2, s2.p1, s2.p2);
      if (pt) {
        const isNearby = intersections.some(
          (existing) => Math.hypot(existing.x - pt.x, existing.y - pt.y) < 8
        );
        if (!isNearby) {
          intersections.push(pt);
          if (intersections.length >= 25) return intersections;
        }
      }
    }
  }

  return intersections;
}

/**
 * 輪郭群に自己交差または輪郭間の交差が存在するか高速判定（最初の交点が見つかった瞬間に早期脱出）
 */
export function hasContourIntersections(contours: PathContour[]): boolean {
  if (!contours || contours.length === 0) return false;

  interface FastSegment {
    p1: Point;
    p2: Point;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    contourIdx: number;
    segIdx: number;
  }

  const allSegments: FastSegment[] = [];
  const segCountByContour: number[] = [];
  const isClosedByContour: boolean[] = [];

  for (let cIdx = 0; cIdx < contours.length; cIdx++) {
    const contour = contours[cIdx];
    if (!contour.nodes || contour.nodes.length < 2) {
      segCountByContour.push(0);
      isClosedByContour.push(false);
      continue;
    }
    const points = sampleContourPoints(contour, 3);
    if (points.length < 2) {
      segCountByContour.push(0);
      isClosedByContour.push(false);
      continue;
    }

    let segCount = 0;
    for (let i = 0; i < points.length - 1; i++) {
      const p1 = points[i];
      const p2 = points[i + 1];
      if (Math.hypot(p2.x - p1.x, p2.y - p1.y) < 1e-4) continue;
      allSegments.push({
        p1,
        p2,
        minX: p1.x < p2.x ? p1.x : p2.x,
        maxX: p1.x > p2.x ? p1.x : p2.x,
        minY: p1.y < p2.y ? p1.y : p2.y,
        maxY: p1.y > p2.y ? p1.y : p2.y,
        contourIdx: cIdx,
        segIdx: segCount++,
      });
    }

    if (contour.closed && points.length > 2) {
      const p1 = points[points.length - 1];
      const p2 = points[0];
      if (Math.hypot(p2.x - p1.x, p2.y - p1.y) < 1e-4) {
        segCountByContour.push(segCount);
        isClosedByContour.push(true);
        continue;
      }
      allSegments.push({
        p1,
        p2,
        minX: p1.x < p2.x ? p1.x : p2.x,
        maxX: p1.x > p2.x ? p1.x : p2.x,
        minY: p1.y < p2.y ? p1.y : p2.y,
        maxY: p1.y > p2.y ? p1.y : p2.y,
        contourIdx: cIdx,
        segIdx: segCount++,
      });
    }
    segCountByContour.push(segCount);
    isClosedByContour.push(contour.closed && points.length > 2);
  }

  // 1D Sweep-line sorted by minX for 100% complete intersection check with zero segment skipping
  allSegments.sort((a, b) => a.minX - b.minX);
  const totalSegs = allSegments.length;

  for (let i = 0; i < totalSegs; i++) {
    const s1 = allSegments[i];
    for (let j = i + 1; j < totalSegs; j++) {
      const s2 = allSegments[j];

      // Prune by X: No subsequent segment can overlap in X
      if (s2.minX > s1.maxX) break;

      // Prune by Y: Fast AABB rejection
      if (s1.maxY < s2.minY || s1.minY > s2.maxY) continue;

      // Adjacent segments on the same contour share an endpoint; exclude.
      // The first/last pair is adjacent only for closed contours: an open
      // contour whose end returns to its start is a real self-intersection.
      if (s1.contourIdx === s2.contourIdx) {
        const diff = Math.abs(s1.segIdx - s2.segIdx);
        const count = segCountByContour[s1.contourIdx] || 0;
        if (diff <= 1 || (isClosedByContour[s1.contourIdx] && count > 2 && diff >= count - 1)) continue;
      }

      if (getLineSegmentIntersection(s1.p1, s1.p2, s2.p1, s2.p2)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * 2つの輪郭が実際に幾何学的に交差しているか、または接触・重なり合っているかを精密判定
 * （単なる外接矩形AABBの近接判定ではなく、実際の線分交差・内部包含・真の接触を検証）
 */
export function doContoursIntersectOrTouch(c1: PathContour, c2: PathContour): boolean {
  if (!c1?.nodes || c1.nodes.length < 2 || !c2?.nodes || c2.nodes.length < 2) return false;

  // 1. 高速 AABB バウンディングボックス判定（完全に離れている場合は即座に false）
  const b1 = getContoursBoundingBox([c1]);
  const b2 = getContoursBoundingBox([c2]);

  if (
    b1.minX > b2.maxX + 0.5 ||
    b1.maxX < b2.minX - 0.5 ||
    b1.minY > b2.maxY + 0.5 ||
    b1.maxY < b2.minY - 0.5
  ) {
    return false;
  }

  // 2. パス線分サンプリングによる線分交差チェック
  const pts1 = sampleContourPoints(c1, 5);
  const pts2 = sampleContourPoints(c2, 5);
  if (pts1.length < 2 || pts2.length < 2) return false;

  const segs1: { p1: Point; p2: Point; minX: number; maxX: number; minY: number; maxY: number }[] = [];
  for (let i = 0; i < pts1.length - 1; i++) {
    const p1 = pts1[i];
    const p2 = pts1[i + 1];
    segs1.push({
      p1, p2,
      minX: Math.min(p1.x, p2.x), maxX: Math.max(p1.x, p2.x),
      minY: Math.min(p1.y, p2.y), maxY: Math.max(p1.y, p2.y),
    });
  }
  if (c1.closed && pts1.length > 2) {
    const p1 = pts1[pts1.length - 1];
    const p2 = pts1[0];
    segs1.push({
      p1, p2,
      minX: Math.min(p1.x, p2.x), maxX: Math.max(p1.x, p2.x),
      minY: Math.min(p1.y, p2.y), maxY: Math.max(p1.y, p2.y),
    });
  }

  const segs2: { p1: Point; p2: Point; minX: number; maxX: number; minY: number; maxY: number }[] = [];
  for (let i = 0; i < pts2.length - 1; i++) {
    const p1 = pts2[i];
    const p2 = pts2[i + 1];
    segs2.push({
      p1, p2,
      minX: Math.min(p1.x, p2.x), maxX: Math.max(p1.x, p2.x),
      minY: Math.min(p1.y, p2.y), maxY: Math.max(p1.y, p2.y),
    });
  }
  if (c2.closed && pts2.length > 2) {
    const p1 = pts2[pts2.length - 1];
    const p2 = pts2[0];
    segs2.push({
      p1, p2,
      minX: Math.min(p1.x, p2.x), maxX: Math.max(p1.x, p2.x),
      minY: Math.min(p1.y, p2.y), maxY: Math.max(p1.y, p2.y),
    });
  }

  // 線分交差の探索
  for (let i = 0; i < segs1.length; i++) {
    const s1 = segs1[i];
    for (let j = 0; j < segs2.length; j++) {
      const s2 = segs2[j];
      if (
        s1.maxX < s2.minX ||
        s1.minX > s2.maxX ||
        s1.maxY < s2.minY ||
        s1.minY > s2.maxY
      ) {
        continue;
      }
      if (getLineSegmentIntersection(s1.p1, s1.p2, s2.p1, s2.p2)) {
        return true;
      }
    }
  }

  // 3. 内部包含チェック（一方が他方の内部に完全または部分的に食い込んでいる場合）
  if (c1.closed) {
    const testCount = Math.min(10, pts2.length);
    const step = Math.max(1, Math.floor(pts2.length / testCount));
    for (let i = 0; i < pts2.length; i += step) {
      if (isPointInContour(pts2[i], c1)) {
        return true;
      }
    }
  }

  if (c2.closed) {
    const testCount = Math.min(10, pts1.length);
    const step = Math.max(1, Math.floor(pts1.length / testCount));
    for (let i = 0; i < pts1.length; i += step) {
      if (isPointInContour(pts1[i], c2)) {
        return true;
      }
    }
  }

  // 4. 輪郭同士の極小接触チェック（物理的に接触している場合: 距離 <= 0.6px）
  for (let i = 0; i < pts1.length; i += 2) {
    const p = pts1[i];
    if (
      p.x < b2.minX - 1 ||
      p.x > b2.maxX + 1 ||
      p.y < b2.minY - 1 ||
      p.y > b2.maxY + 1
    ) {
      continue;
    }
    for (let j = 0; j < segs2.length; j++) {
      const s = segs2[j];
      const dx = s.p2.x - s.p1.x;
      const dy = s.p2.y - s.p1.y;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1e-4) continue;
      const t = Math.max(0, Math.min(1, ((p.x - s.p1.x) * dx + (p.y - s.p1.y) * dy) / lenSq));
      const projX = s.p1.x + t * dx;
      const projY = s.p1.y + t * dy;
      const distSq = (p.x - projX) * (p.x - projX) + (p.y - projY) * (p.y - projY);
      if (distSq <= 0.36) {
        return true;
      }
    }
  }

  return false;
}
