import { PathContour, Point } from '../../types';
import { generateId } from './id';
import {
  getContourPrecompute,
  groupContoursWithHoles,
  isContourContained,
  isPointInContour,
  isPointInPolygon,
  reverseContour,
} from './bounds';
import { unionContours } from './booleanOperations';
import { buildContourFromCycle } from './fillRegionGeometry';
import { doesOpenContourCrossOrEnterHole, extractPlanarFaces } from './fillRegionPlanar';

export type FillRegionMode = 'merge' | 'separate';

export type FillRegionResult =
  | {
      ok: true;
      contours: PathContour[];
      addedContours: PathContour[];
      removedHoleCount: number;
      method: 'existing_hole' | 'closed_region';
    }
  | {
      ok: false;
      reason: 'empty' | 'already_filled' | 'not_closed' | 'degenerate';
    };

/**
 * Fill a strictly enclosed white region or existing hole at `point`.
 */
export function fillEnclosedRegionAtPoint(
  contours: PathContour[],
  point: Point,
  options: { mode?: FillRegionMode } = {}
): FillRegionResult {
  const mode: FillRegionMode = options.mode ?? 'merge';
  if (!contours || contours.length === 0) {
    return { ok: false, reason: 'empty' };
  }

  const closedContours = contours.filter((c) => c.closed && c.nodes && c.nodes.length >= 3);
  const openContours = contours.filter((c) => !(c.closed && c.nodes && c.nodes.length >= 3));
  const groups = groupContoursWithHoles(closedContours);

  // 1. Check whether clicked point is already on solid ink
  for (const group of groups) {
    let hits = 0;
    for (const c of group) {
      if (isPointInContour(point, c)) {
        hits++;
      }
    }
    if (hits % 2 === 1) {
      return { ok: false, reason: 'already_filled' };
    }
  }

  // 2. Fast exact path for an untouched existing hole (no open lines or islands crossing/inside it)
  for (const group of groups) {
    if (group.length < 2) continue;
    const hitContours = group.filter((c) => isPointInContour(point, c));
    if (hitContours.length === 0 || hitContours.length % 2 === 1) continue;

    hitContours.sort((a, b) => getContourPrecompute(a).absArea - getContourPrecompute(b).absArea);
    const smallest = hitContours[0];

    // Check if any contour in the glyph is inside or crosses `smallest`
    const hasOpenInsideOrCrossing = openContours.some((oc) =>
      doesOpenContourCrossOrEnterHole(oc, smallest)
    );
    if (hasOpenInsideOrCrossing) break;

    const smallestArea = getContourPrecompute(smallest).absArea;
    const hasChildIsland = closedContours.some(
      (cc) =>
        cc !== smallest &&
        getContourPrecompute(cc).absArea < smallestArea &&
        isContourContained(cc, smallest)
    );
    if (hasChildIsland) break;

    if (mode === 'merge') {
      return {
        ok: true,
        contours: contours.filter((c) => c !== smallest),
        addedContours: [],
        removedHoleCount: 1,
        method: 'existing_hole',
      };
    }

    const baseClone: PathContour = {
      id: generateId(),
      closed: true,
      nodes: smallest.nodes.map((n) => ({
        ...n,
        id: generateId(),
        handleIn: n.handleIn ? { ...n.handleIn } : null,
        handleOut: n.handleOut ? { ...n.handleOut } : null,
      })),
    };
    const positiveClone =
      getContourPrecompute(baseClone).signedArea < 0 ? reverseContour(baseClone) : baseClone;
    return {
      ok: true,
      contours: [...contours, positiveClone],
      addedContours: [positiveClone],
      removedHoleCount: 0,
      method: 'existing_hole',
    };
  }

  // 3. General planar DCEL face extraction (handles intersecting open lines, shapes, and split holes)
  const faces = extractPlanarFaces(contours);
  if (faces.length === 0) {
    return { ok: false, reason: 'not_closed' };
  }

  const enclosingFaces = faces.filter(
    (f) =>
      f.signedArea > 1.0 &&
      point.x >= f.bbox.minX &&
      point.x <= f.bbox.maxX &&
      point.y >= f.bbox.minY &&
      point.y <= f.bbox.maxY &&
      isPointInPolygon(point, f.poly)
  );

  if (enclosingFaces.length === 0) {
    return { ok: false, reason: 'not_closed' };
  }

  enclosingFaces.sort((a, b) => a.signedArea - b.signedArea);
  const targetFace = enclosingFaces[0];

  const mainContour = buildContourFromCycle(targetFace.edges);
  if (!mainContour) {
    return { ok: false, reason: 'degenerate' };
  }

  // Check for immediate disconnected islands strictly inside targetFace
  // (e.g. a hollow ring floating inside an enclosed outer contour)
  const innerOuterCycles = faces.filter((f) => {
    if (f.signedArea >= -1.0) return false;
    const absA = Math.abs(f.signedArea);
    if (absA >= targetFace.signedArea) return false;
    if (
      f.bbox.minX < targetFace.bbox.minX - 0.5 ||
      f.bbox.maxX > targetFace.bbox.maxX + 0.5 ||
      f.bbox.minY < targetFace.bbox.minY - 0.5 ||
      f.bbox.maxY > targetFace.bbox.maxY + 0.5
    ) {
      return false;
    }
    if (isPointInPolygon(point, f.poly)) return false;
    // Pick a vertex of f and confirm it's inside targetFace
    const samplePt = f.poly[0];
    return isPointInPolygon(samplePt, targetFace.poly);
  });

  // Only keep top-level islands (not contained inside a larger innerOuterCycle inside targetFace)
  const topLevelIslands = innerOuterCycles.filter((cand) => {
    const candArea = Math.abs(cand.signedArea);
    return !innerOuterCycles.some((other) => {
      if (other === cand || Math.abs(other.signedArea) <= candArea) return false;
      return isPointInPolygon(cand.poly[0], other.poly);
    });
  });

  const islandHoles: PathContour[] = [];
  for (const island of topLevelIslands) {
    const holeContour = buildContourFromCycle(island.edges);
    if (holeContour) {
      // Ensure CCW hole winding
      const normalized =
        getContourPrecompute(holeContour).signedArea > 0
          ? reverseContour(holeContour)
          : holeContour;
      islandHoles.push(normalized);
    }
  }

  const addedContours = [mainContour, ...islandHoles];

  if (mode === 'separate') {
    return {
      ok: true,
      contours: [...contours, ...addedContours],
      addedContours,
      removedHoleCount: 0,
      method: 'closed_region',
    };
  }

  // Merge mode: union closed contours with newly filled contour(s), preserving open contours cleanly
  const unionedClosed = unionContours([...closedContours, ...addedContours], 1.2, false, {
    solidIds: new Set([mainContour.id]),
  });

  return {
    ok: true,
    contours: [...openContours, ...unionedClosed],
    addedContours,
    removedHoleCount: 0,
    method: 'closed_region',
  };
}
