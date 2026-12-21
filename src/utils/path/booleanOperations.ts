import {
  BezierNode,
  PathContour,
  Point,
} from "../../types";
import {
  tryBooleanUnionContours,
  type BooleanUnionOptions,
} from "../vectorBoolean";
import { generateId } from "./id";
import { contoursToSvgPath } from "./svg";
import {
  getContourPrecompute,
  getContoursBoundingBox,
  isContourContained,
  isPointInContour,
  isPointInPolygon,
  normalizeGlyphContoursWinding,
  sampleContourPoints,
} from "./bounds";
import { rdpSimplify } from "../imageVectorizer";
import { computeEraserBitmapScale } from "./eraser";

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

/**
 * Boolean Union / Pathfinder Merge (合体・一筆書き白抜き解消):
 * Combines multiple overlapping or intersecting contours into unified outer contour(s),
 * eliminating internal overlapping boundaries and resolving self-intersections with high resolution.
 * Non-intersecting contours are guaranteed to remain 100% untouched with 0% distortion.
 */
/**
 * Direction 5: structural holes of a cluster that the unresolved
 * intersection does not touch. A contour qualifies when it is a hole
 * (contained by an odd number of other closed contours of the
 * cluster), crosses no other contour of the cluster, and contains no
 * other contour (an island inside it would be lost if the hole were
 * excluded from the raster input). Such holes are kept out of the
 * raster fallback and re-added bit-exact afterwards.
 */
function findIsolatedHoles(
  cluster: PathContour[],
  solidIds?: Set<string>
): PathContour[] {
  const closed = cluster.filter((c) => c.closed && (c.nodes?.length ?? 0) >= 3);
  const containmentCache = new Map<PathContour, Map<PathContour, boolean>>();
  const isContained = (inner: PathContour, outer: PathContour): boolean => {
    let byOuter = containmentCache.get(inner);
    if (!byOuter) {
      byOuter = new Map<PathContour, boolean>();
      containmentCache.set(inner, byOuter);
    }
    let cached = byOuter.get(outer);
    if (cached === undefined) {
      cached = isContourContained(inner, outer);
      byOuter.set(outer, cached);
    }
    return cached;
  };
  const result: PathContour[] = [];
  for (const c of closed) {
    if (solidIds?.has(c.id)) continue;
    let depth = 0;
    for (const d of closed) {
      if (d === c || solidIds?.has(d.id)) continue;
      if (isContained(c, d)) depth += 1;
    }
    if (depth % 2 === 0) continue;
    let touchesOther = false;
    for (const d of cluster) {
      if (d === c) continue;
      if (
        hasContourIntersections([c, d]) ||
        (solidIds?.has(d.id) && doContoursIntersectOrTouch(c, d))
      ) {
        touchesOther = true;
        break;
      }
    }
    if (touchesOther) continue;
    let containsOther = false;
    for (const d of cluster) {
      if (d === c) continue;
      if (isContained(d, c)) {
        containsOther = true;
        break;
      }
    }
    if (containsOther) continue;
    result.push(c);
  }
  return result;
}

export function unionContours(
  contoursToUnion: PathContour[],
  smoothing: number = 1.2,
  forceProcessSingle: boolean = false,
  options?: BooleanUnionOptions
): PathContour[] {
  if (!contoursToUnion || contoursToUnion.length === 0) return [];

  // 単独輪郭の場合: 自己交差がなければ絶対に何も変形させずに元輪郭を100%完全返却
  if (contoursToUnion.length === 1) {
    const hasSelf = hasContourIntersections(contoursToUnion);
    if (!hasSelf && !forceProcessSingle) {
      return contoursToUnion;
    }
  }

  // 1. 実際に幾何学的に交差・接触している輪郭のみを連結グラフでクラスタリング
  // 非交差・独立ストロークは絶対にクラスタを分離し、元のベジェ曲線を100%完全保持する
  const n = contoursToUnion.length;
  const precomputes = contoursToUnion.map((c) => getContourPrecompute(c));
  const adj: number[][] = Array.from({ length: n }, () => []);

  for (let i = 0; i < n; i++) {
    const b1 = precomputes[i].bbox;
    for (let j = i + 1; j < n; j++) {
      const b2 = precomputes[j].bbox;
      if (
        b1.maxX + 1.0 < b2.minX ||
        b1.minX - 1.0 > b2.maxX ||
        b1.maxY + 1.0 < b2.minY ||
        b1.minY - 1.0 > b2.maxY
      ) {
        continue;
      }
      if (doContoursIntersectOrTouch(contoursToUnion[i], contoursToUnion[j])) {
        adj[i].push(j);
        adj[j].push(i);
      }
    }
  }

  const visited = new Set<number>();
  const clusters: PathContour[][] = [];

  for (let i = 0; i < n; i++) {
    if (visited.has(i)) continue;
    const clusterIndices: number[] = [];
    const queue = [i];
    visited.add(i);

    while (queue.length > 0) {
      const curr = queue.shift()!;
      clusterIndices.push(curr);
      for (const neighbor of adj[curr]) {
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          queue.push(neighbor);
        }
      }
    }
    clusters.push(clusterIndices.map((idx) => contoursToUnion[idx]));
  }

  const resultContours: PathContour[] = [];

  for (const cluster of clusters) {
    // 独立した単独輪郭の場合: 自己交差がない限り、元のパスを1点たりとも変形させずにそのまま保持
    if (cluster.length === 1) {
      const single = cluster[0];
      const hasSelf = hasContourIntersections(cluster);
      if (!hasSelf && !forceProcessSingle) {
        resultContours.push(single);
        continue;
      }
    }

    const bbox = getContoursBoundingBox(cluster);
    if (bbox.width <= 0 || bbox.height <= 0) {
      resultContours.push(...cluster);
      continue;
    }

    // When solidIds are supplied (e.g. brush auto-union), structural
    // holes that the new stroke neither touches nor encloses can be
    // preserved bit-exact across the union and re-attached if still
    // enclosed by an odd number of resulting outer contours.
    const untouchedHoles =
      options?.solidIds && options.solidIds.size > 0
        ? findIsolatedHoles(cluster, options.solidIds)
        : [];
    const workingCluster =
      untouchedHoles.length > 0
        ? cluster.filter((c) => !untouchedHoles.includes(c))
        : cluster;
    if (workingCluster.length === 0) {
      resultContours.push(...cluster);
      continue;
    }

    const reattachUntouchedHoles = (mergedOut: PathContour[]): PathContour[] => {
      if (untouchedHoles.length === 0) return mergedOut;
      const kept = [...mergedOut];
      for (const uHole of untouchedHoles) {
        let enclosingCount = 0;
        for (const resContour of mergedOut) {
          if (resContour.closed && (resContour.nodes?.length ?? 0) >= 3 && isContourContained(uHole, resContour)) {
            enclosingCount++;
          }
        }
        if (enclosingCount % 2 === 1) {
          kept.push(uHole);
        }
      }
      return kept;
    };

    const closedCount = workingCluster.filter((c) => c.closed && (c.nodes?.length ?? 0) >= 3).length;
    const hasClusterIntersections = hasContourIntersections(workingCluster);

    try {
      const unionRes = tryBooleanUnionContours(workingCluster, options);
      if (unionRes.ok && unionRes.contours.length > 0) {
        if (!unionRes.unchanged) {
          resultContours.push(...reattachUntouchedHoles(unionRes.contours));
          continue;
        }
        // Paper.js silently returned the input unchanged: the overlaps were
        // not resolved. A clean contour set with <=1 closed contour and no
        // intersections needs nothing more, whereas intersecting closed
        // clusters fall through to the raster fallback below.
        if (closedCount <= 1 && !hasClusterIntersections) {
          resultContours.push(...reattachUntouchedHoles(workingCluster));
          continue;
        }
        // Diagnostic (direction 4): the raster fallback below runs from
        // here. Paper.js could not resolve this cluster.
        console.warn(
          '[unionContours] Paper.js returned the cluster unchanged; falling back to raster union',
          { clusterSize: workingCluster.length, closedCount, hasClusterIntersections }
        );
      }
    } catch (err) {
      // Diagnostic (direction 4): the raster fallback below runs from here.
      console.warn('[unionContours] Paper.js union failed; falling back to raster union', err);
      // Fallback to raster algorithm below
    }

    // Never rasterize clusters made solely of open paths (fill('nonzero') cannot union strokes).
    if (closedCount === 0) {
      resultContours.push(...reattachUntouchedHoles(workingCluster));
      continue;
    }

    const margin = 24;
    const minX = Math.floor(bbox.minX - margin);
    const minY = Math.floor(bbox.minY - margin);
    const maxX = Math.ceil(bbox.maxX + margin);
    const maxY = Math.ceil(bbox.maxY + margin);
    const w = Math.max(32, maxX - minX);
    const h = Math.max(32, maxY - minY);

    // 超高解像度スーパーサンプリング（Safari の 4096px / 16M px 上限内に収める）
    const scale = computeEraserBitmapScale(w, h);
    const canvasW = Math.max(32, Math.round(w * scale));
    const canvasH = Math.max(32, Math.round(h * scale));

    const canvas: HTMLCanvasElement | OffscreenCanvas | null =
      typeof document !== 'undefined'
        ? document.createElement('canvas')
        : typeof OffscreenCanvas !== 'undefined'
          ? new OffscreenCanvas(canvasW, canvasH)
          : null;
    if (!canvas) {
      resultContours.push(...cluster);
      continue;
    }
    if ('width' in canvas) {
      canvas.width = canvasW;
      canvas.height = canvasH;
    }
    const ctx = canvas.getContext('2d', { willReadFrequently: true }) as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    if (!ctx) {
      resultContours.push(...cluster);
      continue;
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvasW, canvasH);

    ctx.scale(scale, scale);
    ctx.translate(-minX, -minY);

    // 輪郭群の包含関係（内外階層）に基づきワインディングを正規化:
    // 外輪郭群は正の向き（Clockwise / +1）、内包される穴（「あ」「日」「口」など）は負の向き（Counter-Clockwise / -1）
    // これによりNon-Zero塗りつぶし時、重なり合う外側ストロークは加算融合（+1 + 1 = 2）され、
    // 内側の穴は(+1 + -1 = 0)として完全に白抜き保持される
    // Direction 5: structural holes of this cluster that the unresolved
    // intersection does not touch. They are excluded from the raster
    // input below and re-added bit-exact afterwards, so an untouched
    // counter is not rebuilt by the 0.1 rounding / RDP / Catmull-Rom
    // pass. A hole qualifies only when it crosses no other contour of
    // the cluster and contains no other contour (an island inside it
    // would be lost if the hole were excluded from the raster input).
    const preservedHoles = [
      ...untouchedHoles,
      ...findIsolatedHoles(workingCluster, options?.solidIds),
    ];
    const rasterCluster =
      preservedHoles.length > 0
        ? workingCluster.filter((c) => !preservedHoles.includes(c))
        : workingCluster;
    if (rasterCluster.length === 0) {
      // Everything in the cluster is an untouched hole: nothing to
      // rasterize, keep the cluster as-is.
      resultContours.push(...cluster);
      continue;
    }
    const alignedCluster = normalizeGlyphContoursWinding(rasterCluster, options?.solidIds);

    ctx.fillStyle = '#000000';
    const clusterSvg = contoursToSvgPath(alignedCluster);
    try {
      const p2d = new Path2D(clusterSvg);
      ctx.fill(p2d, 'nonzero');
    } catch {
      // ignore parse failure
    }

    let imgData: ImageData;
    try {
      imgData = ctx.getImageData(0, 0, canvasW, canvasH);
    } catch {
      resultContours.push(...cluster);
      continue;
    }
    const data = imgData.data;
    const binary = new Uint8Array(canvasW * canvasH);

    for (let i = 0; i < data.length; i += 4) {
      const brightness = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      binary[i / 4] = brightness < 128 ? 1 : 0;
    }

    const edgeMap = new Map<string, Point[]>();
    const visitedEdges = new Set<string>();

    const addEdge = (p1: Point, p2: Point) => {
      const key = `${p1.x},${p1.y}`;
      let list = edgeMap.get(key);
      if (!list) {
        list = [];
        edgeMap.set(key, list);
      }
      list.push(p2);
    };

    const getPixel = (px: number, py: number): number => {
      if (px < 0 || px >= canvasW || py < 0 || py >= canvasH) return 0;
      return binary[py * canvasW + px];
    };

    // Scan through canvasH / canvasW inclusive so outer boundary edges against OOB 0 pixels are emitted
    for (let y = 0; y <= canvasH; y++) {
      for (let x = 0; x <= canvasW; x++) {
        const top = getPixel(x, y - 1);
        const bottom = getPixel(x, y);
        if (top !== bottom) {
          if (top === 0 && bottom === 1) addEdge({ x, y }, { x: x + 1, y });
          else addEdge({ x: x + 1, y }, { x, y });
        }
        const left = getPixel(x - 1, y);
        const right = getPixel(x, y);
        if (left !== right) {
          if (left === 1 && right === 0) addEdge({ x, y }, { x, y: y + 1 });
          else addEdge({ x, y: y + 1 }, { x, y });
        }
      }
    }

    const loops: Point[][] = [];
    for (const [startKey, targets] of edgeMap.entries()) {
      while (targets.length > 0) {
        const nextP = targets.pop()!;
        const [sx, sy] = startKey.split(',').map(Number);
        const startPt: Point = { x: sx, y: sy };
        const initialEdgeKey = `${startPt.x},${startPt.y}->${nextP.x},${nextP.y}`;
        if (visitedEdges.has(initialEdgeKey)) continue;
        visitedEdges.add(initialEdgeKey);

        const loop: Point[] = [startPt, nextP];
        let curr = nextP;
        let steps = 0;
        const maxSteps = canvasW * canvasH * 2;
        let closed = false;

        while (steps++ < maxSteps) {
          if (curr.x === startPt.x && curr.y === startPt.y) {
            closed = true;
            break;
          }
          const currKey = `${curr.x},${curr.y}`;
          const outList = edgeMap.get(currKey);
          if (!outList || outList.length === 0) break;

          let chosen: Point | null = null;
          let chosenIdx = -1;
          for (let i = 0; i < outList.length; i++) {
            const cand = outList[i];
            const k = `${curr.x},${curr.y}->${cand.x},${cand.y}`;
            if (!visitedEdges.has(k)) {
              chosen = cand;
              chosenIdx = i;
              break;
            }
          }
          if (!chosen) break;
          outList.splice(chosenIdx, 1);
          visitedEdges.add(`${curr.x},${curr.y}->${chosen.x},${chosen.y}`);
          loop.push(chosen);
          curr = chosen;
        }

        // 正常に始点に循環到達したループのみを採用し、末尾の重複始点を削除
        if (closed && loop.length >= 4) {
          loop.pop();
          loops.push(loop);
        }
      }
    }

    const round1 = (v: number) => Math.round(v * 10) / 10;
    const transformedLoops = loops.map((loop) =>
      loop.map((p) => ({
        x: round1(minX + p.x / scale),
        y: round1(minY + p.y / scale),
      }))
    );

    // 微小ゴミノイズ（面積 < 25 font units）を除去。ただし他のループに
    // 包含されるループ（カウンタなどの穴）は、面積が小さくても残す。
    // 穴を消すとカウンタが塗りつぶされる。包含の判定にはループの
    // 重心を代表点として使う。
    const validLoops = transformedLoops.filter((loop, loopIdx) => {
      if (loop.length < 3) return false;
      let a = 0;
      for (let i = 0; i < loop.length; i++) {
        const j = (i + 1) % loop.length;
        a += loop[i].x * loop[j].y - loop[j].x * loop[i].y;
      }
      if (Math.abs(a / 2) >= 25) return true;
      const cx = loop.reduce((s, p) => s + p.x, 0) / loop.length;
      const cy = loop.reduce((s, p) => s + p.y, 0) / loop.length;
      for (let k = 0; k < transformedLoops.length; k++) {
        if (k === loopIdx) continue;
        if (isPointInPolygon({ x: cx, y: cy }, transformedLoops[k])) return true;
      }
      return false;
    });

    const simplified = validLoops
      .map((loop) => {
        if (loop.length <= 4) return loop;
        const half = Math.floor(loop.length / 2);
        const h1 = rdpSimplify(loop.slice(0, half + 1), smoothing);
        const h2 = rdpSimplify([...loop.slice(half), loop[0]], smoothing);
        const merged = [...h1.slice(0, -1), ...h2.slice(0, -1)];
        return merged.length >= 3 ? merged : loop;
      })
      .filter((l) => l.length >= 3);

    if (simplified.length === 0) {
      resultContours.push(...cluster);
      continue;
    }

    // 多角形頂点列を高品位なベジェ曲線ノード列に復元
    const mergedClusterContours = simplified.map((pts) => {
      const numPts = pts.length;
      const nodes: BezierNode[] = [];

      for (let i = 0; i < numPts; i++) {
        const curr = pts[i];
        const prev = pts[(i - 1 + numPts) % numPts];
        const next = pts[(i + 1) % numPts];

        const v1x = curr.x - prev.x;
        const v1y = curr.y - prev.y;
        const d1 = Math.hypot(v1x, v1y);

        const v2x = next.x - curr.x;
        const v2y = next.y - curr.y;
        const d2 = Math.hypot(v2x, v2y);

        if (d1 < 0.001 || d2 < 0.001) {
          nodes.push({ id: generateId(), x: curr.x, y: curr.y, type: 'corner' });
          continue;
        }

        const dot = (v1x * v2x + v1y * v2y) / (d1 * d2);
        // 急峻な折れ角（> 42°）はシャープな角ノードとして保持
        if (dot < 0.74) {
          nodes.push({ id: generateId(), x: curr.x, y: curr.y, type: 'corner' });
        } else {
          // 滑らかな曲線部：オーバーシュート抑制付きCatmull-Rom接線ハンドル
          const dx = (next.x - prev.x) * 0.25;
          const dy = (next.y - prev.y) * 0.25;
          const hLen = Math.hypot(dx, dy);
          const maxAllowed = Math.min(d1, d2) * 0.32;
          const s = hLen > maxAllowed && hLen > 0.001 ? maxAllowed / hLen : 1.0;
          const hx = dx * s;
          const hy = dy * s;

          nodes.push({
            id: generateId(),
            x: curr.x,
            y: curr.y,
            type: 'smooth',
            handleIn: { x: round1(curr.x - hx), y: round1(curr.y - hy) },
            handleOut: { x: round1(curr.x + hx), y: round1(curr.y + hy) },
          });
        }
      }

      return {
        id: generateId(),
        closed: true,
        nodes,
      };
    });

    // Direction 5: re-add the untouched structural holes bit-exact while
    // normalizing their winding together with the merged outer contours.
    resultContours.push(
      ...normalizeGlyphContoursWinding([...mergedClusterContours, ...preservedHoles])
    );
  }

  return resultContours;
}

/**
 * 一筆書きや手書き文字の自己交差・重なりによる白抜きを自動解消（ブーリアン融解）
 */
export function resolveContourOverlaps(
  contours: PathContour[],
  options?: { smoothing?: number; forceProcessSingle?: boolean }
): PathContour[] {
  return unionContours(contours, options?.smoothing ?? 1.2, options?.forceProcessSingle ?? true);
}

export {
  booleanSubtractContours,
  booleanIntersectContours,
  booleanExcludeContours,
  tryBooleanExcludeContours,
  applyContourBooleanOp,
  type ContourBooleanOp,
} from "../vectorBoolean";

