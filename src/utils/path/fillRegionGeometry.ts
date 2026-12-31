import type paper from 'paper/dist/paper-core';
import { BezierNode, NodeType, PathContour, Point } from '../../types';
import { generateId } from './id';

export interface CubicSeg {
  p0: Point;
  c1: Point;
  c2: Point;
  p1: Point;
  isLine: boolean;
}

export interface ExtractedFace {
  edges: CubicSeg[];
  poly: Point[];
  signedArea: number;
  bbox: { minX: number; maxX: number; minY: number; maxY: number };
}

function lerpPoint(a: Point, b: Point, t: number): Point {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  };
}

export function evaluateCubic(seg: CubicSeg, t: number): Point {
  if (seg.isLine) {
    return lerpPoint(seg.p0, seg.p1, t);
  }
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x:
      mt2 * mt * seg.p0.x +
      3 * mt2 * t * seg.c1.x +
      3 * mt * t2 * seg.c2.x +
      t2 * t * seg.p1.x,
    y:
      mt2 * mt * seg.p0.y +
      3 * mt2 * t * seg.c1.y +
      3 * mt * t2 * seg.c2.y +
      t2 * t * seg.p1.y,
  };
}

export function splitCubicAt(seg: CubicSeg, t: number): [CubicSeg, CubicSeg] {
  if (seg.isLine) {
    const mid = lerpPoint(seg.p0, seg.p1, t);
    return [
      { p0: seg.p0, c1: seg.p0, c2: mid, p1: mid, isLine: true },
      { p0: mid, c1: mid, c2: seg.p1, p1: seg.p1, isLine: true },
    ];
  }
  const q0 = lerpPoint(seg.p0, seg.c1, t);
  const q1 = lerpPoint(seg.c1, seg.c2, t);
  const q2 = lerpPoint(seg.c2, seg.p1, t);
  const r0 = lerpPoint(q0, q1, t);
  const r1 = lerpPoint(q1, q2, t);
  const s = lerpPoint(r0, r1, t);
  return [
    { p0: seg.p0, c1: q0, c2: r0, p1: s, isLine: false },
    { p0: s, c1: r1, c2: q2, p1: seg.p1, isLine: false },
  ];
}

export function reverseCubic(seg: CubicSeg): CubicSeg {
  return {
    p0: seg.p1,
    c1: seg.c2,
    c2: seg.c1,
    p1: seg.p0,
    isLine: seg.isLine,
  };
}

export function contourToPaperRawPath(scope: paper.PaperScope, contour: PathContour): paper.Path {
  const path = new scope.Path();
  path.closed = Boolean(contour.closed);
  for (const node of contour.nodes) {
    const pt = new scope.Point(node.x, node.y);
    const inPt = node.handleIn
      ? new scope.Point(node.handleIn.x - node.x, node.handleIn.y - node.y)
      : new scope.Point(0, 0);
    const outPt = node.handleOut
      ? new scope.Point(node.handleOut.x - node.x, node.handleOut.y - node.y)
      : new scope.Point(0, 0);
    path.add(new scope.Segment(pt, inPt, outPt));
  }
  return path;
}

export function computePolygonSignedArea(poly: Point[]): number {
  let area = 0;
  for (let i = 0, n = poly.length; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

export function sampleCubicEdgePoints(seg: CubicSeg, steps: number = 12): Point[] {
  if (seg.isLine) {
    return [seg.p0];
  }
  const pts: Point[] = [];
  for (let i = 0; i < steps; i++) {
    pts.push(evaluateCubic(seg, i / steps));
  }
  return pts;
}

export function areSegsPracticallyIdentical(a: CubicSeg, b: CubicSeg): boolean {
  const check = (other: CubicSeg) => {
    const mA = evaluateCubic(a, 0.5);
    const mB = evaluateCubic(other, 0.5);
    if (Math.hypot(mA.x - mB.x, mA.y - mB.y) > 0.1) return false;
    const q1A = evaluateCubic(a, 0.25);
    const q1B = evaluateCubic(other, 0.25);
    if (Math.hypot(q1A.x - q1B.x, q1A.y - q1B.y) > 0.1) return false;
    const q3A = evaluateCubic(a, 0.75);
    const q3B = evaluateCubic(other, 0.75);
    return Math.hypot(q3A.x - q3B.x, q3A.y - q3B.y) <= 0.1;
  };
  return check(b) || check(reverseCubic(b));
}

function roundCoord(v: number): number {
  return Math.round(v * 100) / 100;
}

function inferNodeType(handleIn: Point | null, handleOut: Point | null, pt: Point): NodeType {
  if (!handleIn && !handleOut) return 'corner';
  if (!handleIn || !handleOut) return 'corner';
  const vIn = { x: handleIn.x - pt.x, y: handleIn.y - pt.y };
  const vOut = { x: handleOut.x - pt.x, y: handleOut.y - pt.y };
  const lenIn = Math.hypot(vIn.x, vIn.y);
  const lenOut = Math.hypot(vOut.x, vOut.y);
  if (lenIn < 1e-3 || lenOut < 1e-3) return 'corner';
  const dot = (vIn.x * vOut.x + vIn.y * vOut.y) / (lenIn * lenOut);
  if (dot < -0.995) {
    return Math.abs(lenIn - lenOut) < 0.5 ? 'symmetric' : 'smooth';
  }
  return 'corner';
}

function cleanCollinearStraightNodes(segs: CubicSeg[]): CubicSeg[] {
  if (segs.length <= 2) return segs;
  let current = [...segs];
  let changed = true;
  while (changed && current.length > 2) {
    changed = false;
    for (let i = 0; i < current.length; i++) {
      const prevIdx = (i - 1 + current.length) % current.length;
      const prev = current[prevIdx];
      const curr = current[i];
      if (!prev.isLine || !curr.isLine) continue;
      const dx1 = prev.p1.x - prev.p0.x;
      const dy1 = prev.p1.y - prev.p0.y;
      const dx2 = curr.p1.x - curr.p0.x;
      const dy2 = curr.p1.y - curr.p0.y;
      const len1 = Math.hypot(dx1, dy1);
      const len2 = Math.hypot(dx2, dy2);
      if (len1 < 1e-4 || len2 < 1e-4) continue;
      const cross = Math.abs(dx1 * dy2 - dy1 * dx2) / (len1 * len2);
      const dot = (dx1 * dx2 + dy1 * dy2) / (len1 * len2);
      if (cross < 1e-4 && dot > 0.999) {
        const merged: CubicSeg = {
          p0: prev.p0,
          c1: prev.p0,
          c2: curr.p1,
          p1: curr.p1,
          isLine: true,
        };
        if (prevIdx < i) {
          current.splice(prevIdx, 2, merged);
        } else {
          // Wrap-around merge: prevIdx === current.length - 1, i === 0
          current = [merged, ...current.slice(1, current.length - 1)];
        }
        changed = true;
        break;
      }
    }
  }
  return current;
}

export function buildContourFromCycle(cycleSegs: CubicSeg[]): PathContour | null {
  let cleaned = cleanCollinearStraightNodes(cycleSegs);
  if (cleaned.length < 2) return null;

  // Codebase utilities (bounds, boolean, validation, eraser) require closed contours to have >= 3 nodes.
  // When a 2-edge closed loop (e.g. a curved lens) has Bezier curves, split the longer curved edge at t=0.5
  // via exact De Casteljau subdivision so geometry is preserved identically with 3 nodes.
  if (cleaned.length === 2) {
    if (cleaned.every((s) => s.isLine)) {
      return null;
    }
    const segScore = (s: CubicSeg) =>
      s.isLine
        ? -1
        : Math.hypot(s.c1.x - s.p0.x, s.c1.y - s.p0.y) +
          Math.hypot(s.c2.x - s.c1.x, s.c2.y - s.c1.y) +
          Math.hypot(s.p1.x - s.c2.x, s.p1.y - s.c2.y);
    const splitIdx = segScore(cleaned[0]) >= segScore(cleaned[1]) ? 0 : 1;
    const [left, right] = splitCubicAt(cleaned[splitIdx], 0.5);
    cleaned =
      splitIdx === 0
        ? [left, right, cleaned[1]]
        : [cleaned[0], left, right];
  }

  const nodes: BezierNode[] = cleaned.map((seg, i) => {
    const prevSeg = cleaned[(i - 1 + cleaned.length) % cleaned.length];
    const pt = { x: roundCoord(seg.p0.x), y: roundCoord(seg.p0.y) };
    const handleIn = prevSeg.isLine
      ? null
      : { x: roundCoord(prevSeg.c2.x), y: roundCoord(prevSeg.c2.y) };
    const handleOut = seg.isLine
      ? null
      : { x: roundCoord(seg.c1.x), y: roundCoord(seg.c1.y) };
    return {
      id: generateId(),
      x: pt.x,
      y: pt.y,
      type: inferNodeType(handleIn, handleOut, pt),
      handleIn,
      handleOut,
    };
  });

  if (nodes.length < 3) {
    return null;
  }

  return {
    id: generateId(),
    closed: true,
    nodes,
  };
}

export function computePolyBBox(poly: Point[]): { minX: number; maxX: number; minY: number; maxY: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of poly) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, maxX, minY, maxY };
}
