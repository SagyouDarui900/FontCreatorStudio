import type paper from 'paper/dist/paper-core';
import { PathContour, Point } from '../../types';
import { getLoadedPaperSync, preloadPaper } from '../paperLoader';
import {
  getContourPrecompute,
  getContoursBoundingBox,
  isPointInContour,
  sampleContourPoints,
} from './bounds';
import {
  CubicSeg,
  ExtractedFace,
  areSegsPracticallyIdentical,
  computePolyBBox,
  computePolygonSignedArea,
  contourToPaperRawPath,
  evaluateCubic,
  reverseCubic,
  sampleCubicEdgePoints,
  splitCubicAt,
} from './fillRegionGeometry';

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

export function doesOpenContourCrossOrEnterHole(openContour: PathContour, holeContour: PathContour): boolean {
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

export function extractPlanarFaces(contours: PathContour[]): ExtractedFace[] {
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
