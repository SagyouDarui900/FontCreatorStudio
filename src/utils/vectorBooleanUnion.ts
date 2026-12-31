import type paper from 'paper/dist/paper-core';
import { PathContour } from '../types';
import { groupContoursWithHoles, isContourContained } from './pathUtils';
import {
  contourToPaperPath,
  getPaperScope,
  isPaperItemEmpty,
  paperItemContainsItem,
  paperItemsOverlap,
  paperItemToContours,
  unionPaperPathItems,
} from './vectorBooleanPaperBridge';

/**
 * Options for booleanUnionContoursOrNull / tryBooleanUnionContours.
 *
 * `solidIds`: ids of contours that are solid ink and must never be
 * treated as holes, and must never count as containers when the
 * containment depth of other contours is computed. The brush finalize
 * step passes the id of the newly drawn stroke here: a stroke is ink
 * even when it lies fully inside the solid frame of a glyph (depth 1
 * by plain parity, which would otherwise subtract it), and a counter
 * fully covered by the stroke must not gain a depth of 2 (which would
 * otherwise fill it). Callers that do not pass options keep the
 * previous depth-parity behaviour exactly.
 */
export interface BooleanUnionOptions {
  solidIds?: Set<string>;
}

/**
 * Subtract solid ink from a hole contour, returning the part of the hole
 * that stays empty. Returns the input `holeItem` itself when no solid
 * overlaps it, a fresh item when part of it was cut away, or null when
 * the hole is fully covered by solid ink. The input item is removed
 * exactly when a fresh item is returned or null is returned; the caller
 * owns the returned item (or the input, when it is returned as-is).
 */
function subtractSolidsFromHole(
  holeItem: paper.PathItem,
  solidItems: paper.PathItem[]
): paper.PathItem | null {
  let current: paper.PathItem = holeItem;
  for (const solid of solidItems) {
    if (!paperItemsOverlap(current, solid)) continue;
    if (paperItemContainsItem(solid, current)) {
      // The whole remaining hole is covered by this solid.
      current.remove();
      return null;
    }
    const next = current.subtract(solid);
    current.remove();
    current = next;
    if (isPaperItemEmpty(current)) {
      current.remove();
      return null;
    }
  }
  return current;
}

/**
 * High-precision vector Boolean Union (Join/Combine paths):
 * Merges overlapping closed contours using exact Bézier curve intersection.
 * Non-overlapping contours are left 100% bit-exact and untouched!
 * Returns null when the operation fails, so the caller can tell failure
 * apart from a successful result.
 */
export function booleanUnionContoursOrNull(
  contours: PathContour[],
  options?: BooleanUnionOptions
): PathContour[] | null {
  if (!contours || contours.length === 0) return [];

  const scope = getPaperScope();
  if (!scope) return null;

  try {
    // Separate open and closed contours
    const openContours: PathContour[] = [];
    const closedContours: PathContour[] = [];

    for (const c of contours) {
      if (!c || !c.nodes) continue;
      if (!c.closed || c.nodes.length < 3) {
        openContours.push(c);
      } else {
        closedContours.push(c);
      }
    }

    if (closedContours.length === 0) return contours;

    // Single closed contour case:
    // Check if it has self-intersections (一筆書きストローク交差・自己ループ).
    if (closedContours.length === 1) {
      const single = closedContours[0];
      const paperPath = contourToPaperPath(scope, single);
      const crossings = paperPath.getCrossings(paperPath);

      // If no self-intersections, preserve original bit-exact contour without any alteration
      if (!crossings || crossings.length === 0) {
        paperPath.remove();
        return contours;
      }

      // Self-intersections present!
      // Unite with an empty path in Paper.js to dissolve self-overlapping regions into a solid polygon
      const empty = new scope.Path();
      const resolved = paperPath.unite(empty);
      empty.remove();
      paperPath.remove();

      if (!resolved) return contours;

      const result = paperItemToContours(resolved);
      resolved.remove();

      return [...openContours, ...(result.length > 0 ? result : closedContours)];
    }

    // Multiple closed contours case:
    // Convert to Paper paths
    const paperPaths: paper.Path[] = closedContours.map((c) => contourToPaperPath(scope, c));
    const n = paperPaths.length;
    const solidIds = options?.solidIds;

    // Determine containment depth for each path: the number of other
    // paths that strictly enclose it. A path is a hole exactly when
    // its depth is odd (even-odd / parity rule):
    //   depth 0: outer solid (e.g. the frame of "回")
    //   depth 1: hole cut out of the outer (the counter of "回")
    //   depth 2: island inside the hole (the inner "口" of "回") — solid again
    //   depth 3: hole inside the island — cut out again
    // contains[i][j] is true when path j strictly encloses path i.
    const contains: boolean[][] = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
    for (let i = 0; i < n; i++) {
      const pi = paperPaths[i];
      const areaI = Math.abs(pi.area);
      const bI = pi.bounds;
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const pj = paperPaths[j];
        // A caller-marked solid (e.g. a newly drawn brush stroke) never
        // counts as a container: it is ink, not a hole boundary. Without
        // this, a counter fully covered by the stroke would gain a depth
        // of 2 and be united (filled) instead of subtracted.
        if (solidIds !== undefined && solidIds.has(closedContours[j].id)) continue;
        const areaJ = Math.abs(pj.area);
        // Candidate parent must have strictly larger area
        if (areaJ <= areaI * 1.0001) continue;

        // Bounding box of inner must be inside bounding box of outer (with 2px tolerance)
        if (
          bI.left < pj.bounds.left - 2 ||
          bI.right > pj.bounds.right + 2 ||
          bI.top < pj.bounds.top - 2 ||
          bI.bottom > pj.bounds.bottom + 2
        ) {
          continue;
        }

        // Boundary crossing test: if they cross each other, it is an overlapping/intersecting stroke, NOT a hole!
        const crossings = pi.getCrossings(pj);
        if (crossings && crossings.length > 0) {
          continue;
        }

        // Use topology-aware containment (supports concave/C-shaped counters as well as convex ones)
        if (isContourContained(closedContours[i], closedContours[j])) {
          contains[i][j] = true;
        }
      }
    }

    const cleanPaperPath = (p: paper.Path): paper.PathItem => {
      const crossings = p.getCrossings(p);
      if (!crossings || crossings.length === 0) {
        return p;
      }
      const empty = new scope.Path();
      const cleaned = p.unite(empty);
      empty.remove();
      p.remove();
      return cleaned;
    };

    const clusterAccs: paper.PathItem[] = [];
    for (const group of groupContoursWithHoles(closedContours, { solidIds })) {
      const members = group
        .map((c) => closedContours.indexOf(c))
        .filter((idx) => idx >= 0);
      if (members.length === 0) continue;
      const rootIdx = members[0];
      // Depth within this cluster only: a contour nested in an outer
      // of another cluster must not change its role here.
      const clusterDepth = (idx: number): number => {
        let d = 0;
        for (const j of members) {
          if (contains[idx][j]) d += 1;
        }
        // Any non-solid descendant grouped under rootIdx by
        // groupContoursWithHoles must not collapse to depth 0 due to
        // sub-pixel grazing; keep it at depth >= 1 so it is subtracted
        // as a hole rather than united solid.
        if (
          d === 0 &&
          idx !== rootIdx &&
          !(solidIds !== undefined && solidIds.has(closedContours[idx].id))
        ) {
          return 1;
        }
        return d;
      };
      members.sort((a, b) => {
        if (a === rootIdx) return -1;
        if (b === rootIdx) return 1;
        const dd = clusterDepth(a) - clusterDepth(b);
        if (dd !== 0) return dd;
        // Root first; among equal depths, larger area first.
        return Math.abs(paperPaths[b].area) - Math.abs(paperPaths[a].area);
      });

      // Clean all member paths upfront so the hole-reduction below can
      // use the same cleaned solid paths the accumulator loop uses.
      const cleanedItems = new Map<number, paper.PathItem>();
      for (const idx of members) {
        cleanedItems.set(idx, cleanPaperPath(paperPaths[idx]));
      }
      const solidItems = members
        .filter((idx) => solidIds !== undefined && solidIds.has(closedContours[idx].id))
        .map((idx) => cleanedItems.get(idx)!);

      let acc: paper.PathItem | null = null;
      for (const idx of members) {
        const cleaned = cleanedItems.get(idx)!;
        if (!acc) {
          // Depth-0 root of the cluster: the solid to start from.
          acc = cleaned;
        } else if (solidIds !== undefined && solidIds.has(closedContours[idx].id)) {
          // Caller-marked solid ink: always unite, never subtract.
          const next: paper.PathItem = acc.unite(cleaned);
          acc.remove();
          cleaned.remove();
          acc = next;
        } else if (clusterDepth(idx) % 2 === 1) {
          // Hole: subtract only the part not covered by solid ink of
          // this cluster, so a stroke over a counter fills only the
          // part it covers. A fully covered hole is skipped entirely.
          const remainder = subtractSolidsFromHole(cleaned, solidItems);
          if (remainder === null) continue;
          const next: paper.PathItem = acc.subtract(remainder);
          acc.remove();
          remainder.remove();
          acc = next;
        } else {
          const next: paper.PathItem = acc.unite(cleaned);
          acc.remove();
          cleaned.remove();
          acc = next;
        }
      }
      if (acc) clusterAccs.push(acc);
    }

    if (clusterAccs.length === 0) {
      // Fallback: clean all
      for (const p of paperPaths) p.remove();
      return contours;
    }

    const outerAcc = unionPaperPathItems(scope, clusterAccs);

    if (!outerAcc) {
      return contours;
    }

    const unitedContours = paperItemToContours(outerAcc);
    outerAcc.remove();

    return [...openContours, ...(unitedContours.length > 0 ? unitedContours : closedContours)];
  } catch (err) {
    console.error('Boolean union error:', err);
    return null;
  } finally {
    try {
      scope.project?.clear();
    } catch {
      // ignore
    }
  }
}
