import { PathContour } from "../../types";
import {
  tryBooleanUnionContours,
  type BooleanUnionOptions,
} from "../vectorBoolean";
import {
  getContourPrecompute,
  getContoursBoundingBox,
  isContourContained,
} from "./bounds";
import {
  getLineSegmentIntersection,
  findContourIntersections,
  hasContourIntersections,
  doContoursIntersectOrTouch,
} from "./booleanIntersections";
import { rasterizeClusterToContours } from "./booleanRasterUnion";

export {
  getLineSegmentIntersection,
  findContourIntersections,
  hasContourIntersections,
  doContoursIntersectOrTouch,
};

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

    const preservedHoles = [
      ...untouchedHoles,
      ...findIsolatedHoles(workingCluster, options?.solidIds),
    ];
    resultContours.push(
      ...rasterizeClusterToContours(
        workingCluster,
        cluster,
        bbox,
        smoothing,
        preservedHoles,
        options
      )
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
