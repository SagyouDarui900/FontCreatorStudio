import { PathContour, Point } from "../../../types";
import {
  sampleContourPoints,
  sampleCubicBezier,
  getContourSignedArea,
  getContoursBoundingBox,
  getContourPolygon,
  isPrecomputedContourContained,
} from "../bounds";

export interface ContourTopology {
  isClosedValid: boolean[];
  signedAreas: number[];
  isHole: boolean[];
  /** For each contour index, the set of contour indices allowed for opposite-wall distance checks (self + direct outer/hole pairs). */
  pairedContours: Set<number>[];
}

export interface TaggedSegment {
  p1: Point;
  p2: Point;
  contourIdx: number;
  edgeIdx: number;
}

export function resolveValidUpm(upm?: number): number {
  return typeof upm === 'number' && Number.isFinite(upm) && upm > 0 ? upm : 1000;
}

export function buildContourTopology(contours: PathContour[]): ContourTopology {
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

export function collectContourSegments(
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
