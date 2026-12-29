import type paper from 'paper/dist/paper-core';
import { BezierNode, NodeType, PathContour, Point } from '../../types';
import { generateId } from './id';
import { getLoadedPaperSync, preloadPaper } from '../paperLoader';
import {
  getContourPrecompute,
  getContoursBoundingBox,
  groupContoursWithHoles,
  isContourContained,
  isPointInContour,
  isPointInPolygon,
  reverseContour,
  sampleContourPoints,
} from './bounds';
import { unionContours } from './booleanOperations';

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

let fillPaperScopeInstance: paper.PaperScope | null = null;

function getFillPaperScope(): paper.PaperScope | null {
  const paperMod = getLoadedPaperSync();
  if (!paperMod) {
    preloadPaper();
    return null;
  }
  if (!fillPaperScopeInstance) {
    fillPaperScopeInstance = new paperMod.PaperScope();
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      fillPaperScopeInstance.setup(canvas);
    }
  }
  if (!fillPaperScopeInstance.project) {
    fillPaperScopeInstance.setup([1, 1]);
  }
  fillPaperScopeInstance.activate();
  return fillPaperScopeInstance;
}

interface CubicSeg {
  p0: Point;
  c1: Point;
  c2: Point;
  p1: Point;
  isLine: boolean;
}

function lerpPoint(a: Point, b: Point, t: number): Point {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  };
}

function evaluateCubic(seg: CubicSeg, t: number): Point {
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

function splitCubicAt(seg: CubicSeg, t: number): [CubicSeg, CubicSeg] {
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

function reverseCubic(seg: CubicSeg): CubicSeg {
  return {
    p0: seg.p1,
    c1: seg.c2,
    c2: seg.c1,
    p1: seg.p0,
    isLine: seg.isLine,
  };
}

function contourToPaperRawPath(scope: paper.PaperScope, contour: PathContour): paper.Path {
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

function computePolygonSignedArea(poly: Point[]): number {
  let area = 0;
  for (let i = 0, n = poly.length; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    area += a.x * b.y - b.x * a.y;
  }
  return area * 0.5;
}

function sampleCubicEdgePoints(seg: CubicSeg, steps: number = 12): Point[] {
  if (seg.isLine) {
    return [seg.p0];
  }
  const pts: Point[] = [];
  for (let i = 0; i < steps; i++) {
    pts.push(evaluateCubic(seg, i / steps));
  }
  return pts;
}

function areSegsPracticallyIdentical(a: CubicSeg, b: CubicSeg): boolean {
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

function buildContourFromCycle(cycleSegs: CubicSeg[]): PathContour | null {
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

function doesOpenContourCrossOrEnterHole(openContour: PathContour, holeContour: PathContour): boolean {
  if (!openContour.nodes || openContour.nodes.length < 2) return false;
  const openBox = getContoursBoundingBox([openContour]);
  const holePre = getContourPrecompute(holeContour);
  if (
    openBox.maxX < holePre.bbox.minX - 0.5 ||
    openBox.minX > holePre.bbox.maxX + 0.5 ||
    openBox.maxY < holePre.bbox.minY - 0.5 ||
    openBox.minY > holePre.bbox.maxY + 0.5
  ) {
    return false;
  }
  const pts = sampleContourPoints(openContour, 8);
  for (const p of pts) {
    if (isPointInContour(p, holeContour)) {
      return true;
    }
  }
  // Also check if segment endpoints cross hole boundary via Paper.js
  const scope = getFillPaperScope();
  if (!scope) return false;
  try {
    const pOpen = contourToPaperRawPath(scope, openContour);
    const pHole = contourToPaperRawPath(scope, holeContour);
    return pOpen.getIntersections(pHole).length > 0;
  } finally {
    scope.project?.activeLayer?.removeChildren();
  }
}

interface ExtractedFace {
  edges: CubicSeg[];
  poly: Point[];
  signedArea: number;
  bbox: { minX: number; maxX: number; minY: number; maxY: number };
}

function computePolyBBox(poly: Point[]): { minX: number; maxX: number; minY: number; maxY: number } {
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

function extractPlanarFaces(contours: PathContour[]): ExtractedFace[] {
  const usableContours = contours.filter((c) => {
    const len = c.nodes?.length ?? 0;
    return c.closed ? len >= 3 : len >= 2;
  });
  if (usableContours.length === 0) return [];

  const scope = getFillPaperScope();
  if (!scope) return [];
  const splitParams = new Map<string, number[]>();
  const isSegmentLinear = (cIdx: number, segIdx: number): boolean => {
    const contour = usableContours[cIdx];
    const nodes = contour?.nodes;
    if (!nodes || nodes.length < 2) return false;
    const n0 = nodes[segIdx];
    const n1 = nodes[(segIdx + 1) % nodes.length];
    return Boolean(n0 && n1 && !n0.handleOut && !n1.handleIn);
  };
  const recordSplit = (cIdx: number, segIdx: number, rawT: number) => {
    if (!Number.isFinite(rawT)) return;
    const t = isSegmentLinear(cIdx, segIdx)
      ? rawT * rawT * (3 - 2 * rawT)
      : rawT;
    if (!Number.isFinite(t) || t <= 1e-4 || t >= 1 - 1e-4) return;
    const key = `${cIdx}:${segIdx}`;
    let arr = splitParams.get(key);
    if (!arr) {
      arr = [];
      splitParams.set(key, arr);
    }
    arr.push(t);
  };

  try {
    const paperPaths = usableContours.map((c) => contourToPaperRawPath(scope, c));
    const bboxes = usableContours.map((c) => getContoursBoundingBox([c]));

    // 1. Self-intersections & pairwise intersections
    for (let i = 0; i < paperPaths.length; i++) {
      const pi = paperPaths[i];
      const selfLocs = pi.getIntersections(pi);
      for (const loc of selfLocs) {
        if (loc.curve) recordSplit(i, loc.curve.index, loc.time);
        if (loc.intersection?.curve) {
          recordSplit(i, loc.intersection.curve.index, loc.intersection.time);
        }
      }

      const bi = bboxes[i];
      for (let j = i + 1; j < paperPaths.length; j++) {
        const bj = bboxes[j];
        if (
          bi.maxX + 1 < bj.minX ||
          bi.minX - 1 > bj.maxX ||
          bi.maxY + 1 < bj.minY ||
          bi.minY - 1 > bj.maxY
        ) {
          continue;
        }
        const pj = paperPaths[j];
        const locs = pi.getIntersections(pj);
        for (const loc of locs) {
          if (loc.curve) recordSplit(i, loc.curve.index, loc.time);
          if (loc.intersection?.curve) {
            recordSplit(j, loc.intersection.curve.index, loc.intersection.time);
          }
        }
      }
    }

    // 2. Micro T-junction check (strict: <= 0.05 UPM only for rounding/snap precision, never gap closing)
    const STRICT_WELD_EPS = 0.05;
    for (let i = 0; i < usableContours.length; i++) {
      const ci = usableContours[i];
      const bi = bboxes[i];
      for (let j = 0; j < paperPaths.length; j++) {
        if (i === j) continue;
        const bj = bboxes[j];
        if (
          bi.maxX + 1 < bj.minX ||
          bi.minX - 1 > bj.maxX ||
          bi.maxY + 1 < bj.minY ||
          bi.minY - 1 > bj.maxY
        ) {
          continue;
        }
        const pj = paperPaths[j];
        for (const node of ci.nodes) {
          if (
            node.x < bj.minX - 0.5 ||
            node.x > bj.maxX + 0.5 ||
            node.y < bj.minY - 0.5 ||
            node.y > bj.maxY + 0.5
          ) {
            continue;
          }
          const near = pj.getNearestLocation(new scope.Point(node.x, node.y));
          if (near && near.distance <= STRICT_WELD_EPS && near.curve) {
            recordSplit(j, near.curve.index, near.time);
          }
        }
      }
    }
  } finally {
    scope.project?.activeLayer?.removeChildren();
  }

  // 3. Split all contour segments at collected intersection parameters
  const splitSegments: CubicSeg[] = [];
  for (let cIdx = 0; cIdx < usableContours.length; cIdx++) {
    const contour = usableContours[cIdx];
    const nodes = contour.nodes;
    const segCount = contour.closed ? nodes.length : nodes.length - 1;
    for (let sIdx = 0; sIdx < segCount; sIdx++) {
      const n0 = nodes[sIdx];
      const n1 = nodes[(sIdx + 1) % nodes.length];
      const isLine = !n0.handleOut && !n1.handleIn;
      const baseSeg: CubicSeg = {
        p0: { x: n0.x, y: n0.y },
        c1: n0.handleOut ? { x: n0.handleOut.x, y: n0.handleOut.y } : { x: n0.x, y: n0.y },
        c2: n1.handleIn ? { x: n1.handleIn.x, y: n1.handleIn.y } : { x: n1.x, y: n1.y },
        p1: { x: n1.x, y: n1.y },
        isLine,
      };
      if (isLine && Math.hypot(baseSeg.p1.x - baseSeg.p0.x, baseSeg.p1.y - baseSeg.p0.y) < 1e-4) {
        continue;
      }

      const rawTs = splitParams.get(`${cIdx}:${sIdx}`);
      if (!rawTs || rawTs.length === 0) {
        splitSegments.push(baseSeg);
        continue;
      }
      const sortedTs = [...rawTs].sort((a, b) => a - b);
      const uniqueTs: number[] = [];
      for (const t of sortedTs) {
        if (uniqueTs.length === 0 || t - uniqueTs[uniqueTs.length - 1] > 1e-4) {
          uniqueTs.push(t);
        }
      }
      let remainder = baseSeg;
      let prevT = 0;
      for (const t of uniqueTs) {
        const localT = (t - prevT) / (1 - prevT);
        if (localT > 1e-4 && localT < 1 - 1e-4) {
          const [left, right] = splitCubicAt(remainder, localT);
          splitSegments.push(left);
          remainder = right;
          prevT = t;
        }
      }
      splitSegments.push(remainder);
    }
  }

  if (splitSegments.length === 0) return [];

  // 4. Cluster vertices strictly within 0.05 UPM
  const VERTEX_EPS = 0.05;
  const GRID_SIZE = 0.1;
  const vertexGrid = new Map<string, number[]>();
  const vertices: { x: number; y: number; count: number }[] = [];

  const getOrCreateVertex = (pt: Point): number => {
    const gx = Math.floor(pt.x / GRID_SIZE);
    const gy = Math.floor(pt.y / GRID_SIZE);
    let bestIdx = -1;
    let bestDist = VERTEX_EPS;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const bucket = vertexGrid.get(`${gx + dx},${gy + dy}`);
        if (!bucket) continue;
        for (const vIdx of bucket) {
          const v = vertices[vIdx];
          const d = Math.hypot(v.x - pt.x, v.y - pt.y);
          if (d <= bestDist) {
            bestDist = d;
            bestIdx = vIdx;
          }
        }
      }
    }
    if (bestIdx >= 0) {
      const v = vertices[bestIdx];
      const nextCount = v.count + 1;
      v.x = (v.x * v.count + pt.x) / nextCount;
      v.y = (v.y * v.count + pt.y) / nextCount;
      v.count = nextCount;
      return bestIdx;
    }
    const newIdx = vertices.length;
    vertices.push({ x: pt.x, y: pt.y, count: 1 });
    const key = `${gx},${gy}`;
    let bucket = vertexGrid.get(key);
    if (!bucket) {
      bucket = [];
      vertexGrid.set(key, bucket);
    }
    bucket.push(newIdx);
    return newIdx;
  };

  interface GraphEdge {
    u: number;
    v: number;
    seg: CubicSeg;
    alive: boolean;
  }

  const rawEdges: { u: number; v: number; seg: CubicSeg }[] = [];
  for (const seg of splitSegments) {
    const u = getOrCreateVertex(seg.p0);
    const v = getOrCreateVertex(seg.p1);
    const snappedSeg: CubicSeg = {
      p0: { x: vertices[u].x, y: vertices[u].y },
      c1: seg.isLine ? { x: vertices[u].x, y: vertices[u].y } : seg.c1,
      c2: seg.isLine ? { x: vertices[v].x, y: vertices[v].y } : seg.c2,
      p1: { x: vertices[v].x, y: vertices[v].y },
      isLine: seg.isLine,
    };

    if (u === v) {
      const mid = evaluateCubic(snappedSeg, 0.5);
      if (Math.hypot(mid.x - snappedSeg.p0.x, mid.y - snappedSeg.p0.y) < 0.2) {
        continue;
      }
      // Split bulging self-loop at t=0.5 so every edge connects 2 distinct vertices
      const [left, right] = splitCubicAt(snappedSeg, 0.5);
      const midIdx = getOrCreateVertex(left.p1);
      if (midIdx !== u) {
        left.p1 = { x: vertices[midIdx].x, y: vertices[midIdx].y };
        right.p0 = { x: vertices[midIdx].x, y: vertices[midIdx].y };
        if (left.isLine) left.c2 = left.p1;
        if (right.isLine) right.c1 = right.p0;
        rawEdges.push({ u, v: midIdx, seg: left });
        rawEdges.push({ u: midIdx, v: u, seg: right });
      }
      continue;
    }

    rawEdges.push({ u, v, seg: snappedSeg });
  }

  // Normalize endpoint coordinates in case vertex centroids shifted slightly after cluster additions
  for (const edge of rawEdges) {
    edge.seg.p0 = { x: vertices[edge.u].x, y: vertices[edge.u].y };
    edge.seg.p1 = { x: vertices[edge.v].x, y: vertices[edge.v].y };
    if (edge.seg.isLine) {
      edge.seg.c1 = edge.seg.p0;
      edge.seg.c2 = edge.seg.p1;
    }
  }

  // 5. Deduplicate overlapping identical parallel edges
  const edges: GraphEdge[] = [];
  const edgePairBuckets = new Map<string, number[]>();
  for (const raw of rawEdges) {
    const minV = Math.min(raw.u, raw.v);
    const maxV = Math.max(raw.u, raw.v);
    const key = `${minV}:${maxV}`;
    const existingList = edgePairBuckets.get(key);
    let duplicate = false;
    if (existingList) {
      for (const eIdx of existingList) {
        const existing = edges[eIdx];
        const oriented = existing.u === raw.u ? raw.seg : reverseCubic(raw.seg);
        if (areSegsPracticallyIdentical(existing.seg, oriented)) {
          duplicate = true;
          break;
        }
      }
    }
    if (!duplicate) {
      const eIdx = edges.length;
      edges.push({ ...raw, alive: true });
      if (!existingList) {
        edgePairBuckets.set(key, [eIdx]);
      } else {
        existingList.push(eIdx);
      }
    }
  }

  // 6. Prune dangling degree-1 vertices iteratively
  const incEdges: number[][] = Array.from({ length: vertices.length }, () => []);
  const deg = new Int32Array(vertices.length);
  for (let i = 0; i < edges.length; i++) {
    incEdges[edges[i].u].push(i);
    incEdges[edges[i].v].push(i);
    deg[edges[i].u]++;
    deg[edges[i].v]++;
  }

  const pruneQueue: number[] = [];
  for (let v = 0; v < vertices.length; v++) {
    if (deg[v] === 1) pruneQueue.push(v);
  }
  while (pruneQueue.length > 0) {
    const v = pruneQueue.pop()!;
    if (deg[v] !== 1) continue;
    for (const eIdx of incEdges[v]) {
      const e = edges[eIdx];
      if (!e.alive) continue;
      e.alive = false;
      const other = e.u === v ? e.v : e.u;
      deg[v]--;
      deg[other]--;
      if (deg[other] === 1) pruneQueue.push(other);
    }
  }

  // 7. Build directed half-edges for surviving edges
  interface HalfEdge {
    id: number;
    edgeIdx: number;
    from: number;
    to: number;
    twin: number;
    seg: CubicSeg;
  }

  const halfEdges: HalfEdge[] = [];
  const outgoing: number[][] = Array.from({ length: vertices.length }, () => []);

  for (let eIdx = 0; eIdx < edges.length; eIdx++) {
    const e = edges[eIdx];
    if (!e.alive) continue;
    const fwdId = halfEdges.length;
    const revId = fwdId + 1;
    halfEdges.push({
      id: fwdId,
      edgeIdx: eIdx,
      from: e.u,
      to: e.v,
      twin: revId,
      seg: e.seg,
    });
    halfEdges.push({
      id: revId,
      edgeIdx: eIdx,
      from: e.v,
      to: e.u,
      twin: fwdId,
      seg: reverseCubic(e.seg),
    });
    outgoing[e.u].push(fwdId);
    outgoing[e.v].push(revId);
  }

  if (halfEdges.length === 0) return [];

  const getInitialAngle = (seg: CubicSeg, t: number): number => {
    const pt = evaluateCubic(seg, t);
    return Math.atan2(pt.y - seg.p0.y, pt.x - seg.p0.x);
  };

  for (let v = 0; v < outgoing.length; v++) {
    const list = outgoing[v];
    if (list.length <= 1) continue;
    list.sort((aId, bId) => {
      const segA = halfEdges[aId].seg;
      const segB = halfEdges[bId].seg;
      for (const t of [0.002, 0.01, 0.04, 0.12]) {
        const angA = getInitialAngle(segA, t);
        const angB = getInitialAngle(segB, t);
        const diff = angA - angB;
        if (Math.abs(diff) > Math.PI) {
          // Angle-wrap boundary only applies to tie-breaker comparisons
          return angA - angB;
        }
        if (Math.abs(diff) > 1e-4) {
          return diff;
        }
        const pa = evaluateCubic(segA, t);
        const pb = evaluateCubic(segB, t);
        const vaX = pa.x - segA.p0.x;
        const vaY = pa.y - segA.p0.y;
        const vbX = pb.x - segB.p0.x;
        const vbY = pb.y - segB.p0.y;
        // Positive cross (va x vb) means vb is clockwise from va (greater atan2)
        const cross = vaX * vbY - vaY * vbX;
        if (Math.abs(cross) > 1e-7) {
          return cross > 0 ? -1 : 1;
        }
      }
      return 0;
    });
  }

  // 8. Assign DCEL next pointer: after arriving at v via h, twin(h) is at index idx -> pick (idx - 1 + deg) % deg
  const nextHalfEdge = new Int32Array(halfEdges.length);
  const posInOutgoing = new Int32Array(halfEdges.length);
  for (let v = 0; v < outgoing.length; v++) {
    const list = outgoing[v];
    for (let i = 0; i < list.length; i++) {
      posInOutgoing[list[i]] = i;
    }
  }
  for (let hId = 0; hId < halfEdges.length; hId++) {
    const h = halfEdges[hId];
    const vList = outgoing[h.to];
    const twinPos = posInOutgoing[h.twin];
    const nextIdx = (twinPos - 1 + vList.length) % vList.length;
    nextHalfEdge[hId] = vList[nextIdx];
  }

  // 9. Walk all cycles
  const visited = new Uint8Array(halfEdges.length);
  const faces: ExtractedFace[] = [];

  for (let startId = 0; startId < halfEdges.length; startId++) {
    if (visited[startId]) continue;
    const cycleSegs: CubicSeg[] = [];
    let curr = startId;
    let closedProperly = false;
    for (let step = 0; step <= halfEdges.length; step++) {
      if (visited[curr]) break;
      visited[curr] = 1;
      cycleSegs.push(halfEdges[curr].seg);
      curr = nextHalfEdge[curr];
      if (curr === startId) {
        closedProperly = true;
        break;
      }
    }
    if (!closedProperly || cycleSegs.length < 2) continue;

    const poly: Point[] = [];
    for (const seg of cycleSegs) {
      poly.push(...sampleCubicEdgePoints(seg, 12));
    }
    if (poly.length < 3) continue;
    const signedArea = computePolygonSignedArea(poly);
    if (Math.abs(signedArea) < 1.0) continue;

    faces.push({
      edges: cycleSegs,
      poly,
      signedArea,
      bbox: computePolyBBox(poly),
    });
  }

  return faces;
}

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
