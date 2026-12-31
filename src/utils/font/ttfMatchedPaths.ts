import * as opentype from 'opentype.js';
import type { TrueTypePoint } from './ttfTables';

interface CubicSeg {
  p0: { x: number; y: number };
  c1: { x: number; y: number };
  c2: { x: number; y: number };
  p3: { x: number; y: number };
}

function cubicQuadApproxError(seg: CubicSeg): number {
  const d1 = Math.hypot(seg.c1.x - seg.p0.x, seg.c1.y - seg.p0.y);
  const d2 = Math.hypot(seg.c2.x - seg.p3.x, seg.c2.y - seg.p3.y);
  if (d1 < 0.1 && d2 < 0.1) return 0;
  const ex = seg.p3.x - 3 * seg.c2.x + 3 * seg.c1.x - seg.p0.x;
  const ey = seg.p3.y - 3 * seg.c2.y + 3 * seg.c1.y - seg.p0.y;
  return Math.hypot(ex, ey) / (12 * Math.sqrt(3));
}

function splitCubicAtT(seg: CubicSeg, t: number): [CubicSeg, CubicSeg] {
  const lerp = (a: { x: number; y: number }, b: { x: number; y: number }) => ({
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  });
  const p01 = lerp(seg.p0, seg.c1);
  const p12 = lerp(seg.c1, seg.c2);
  const p23 = lerp(seg.c2, seg.p3);
  const p012 = lerp(p01, p12);
  const p123 = lerp(p12, p23);
  const p0123 = lerp(p012, p123);
  return [
    { p0: seg.p0, c1: p01, c2: p012, p3: p0123 },
    { p0: p0123, c1: p123, c2: p23, p3: seg.p3 },
  ];
}

function cubicToSingleQuad(seg: CubicSeg): { q: { x: number; y: number }; p2: { x: number; y: number } } {
  const d1 = Math.hypot(seg.c1.x - seg.p0.x, seg.c1.y - seg.p0.y);
  const d2 = Math.hypot(seg.c2.x - seg.p3.x, seg.c2.y - seg.p3.y);
  if (d1 < 0.1 && d2 < 0.1) {
    return { q: { x: (seg.p0.x + seg.p3.x) / 2, y: (seg.p0.y + seg.p3.y) / 2 }, p2: seg.p3 };
  }
  return {
    q: {
      x: (3 * (seg.c1.x + seg.c2.x) - (seg.p0.x + seg.p3.x)) / 4,
      y: (3 * (seg.c1.y + seg.c2.y) - (seg.p0.y + seg.p3.y)) / 4,
    },
    p2: seg.p3,
  };
}

function sampleMatchedCubicTuple(
  segs: CubicSeg[],
  tolerance: number,
  maxDepth: number
): Array<Array<{ q: { x: number; y: number }; p2: { x: number; y: number } }>> {
  let maxErr = 0;
  for (const s of segs) {
    const err = cubicQuadApproxError(s);
    if (err > maxErr) maxErr = err;
  }
  if (maxErr <= tolerance || maxDepth <= 0) {
    return segs.map((s) => [cubicToSingleQuad(s)]);
  }
  const halves = segs.map((s) => splitCubicAtT(s, 0.5));
  const leftRes = sampleMatchedCubicTuple(
    halves.map((h) => h[0]),
    tolerance,
    maxDepth - 1
  );
  const rightRes = sampleMatchedCubicTuple(
    halves.map((h) => h[1]),
    tolerance,
    maxDepth - 1
  );
  return segs.map((_, i) => [...leftRes[i], ...rightRes[i]]);
}

/**
 * Convert multiple compatible opentype.Path objects into TrueType quadratic contours
 * using IDENTICAL De Casteljau subdivision parameters `t` across all masters.
 * Eliminates vertex-count mismatches caused by independent cubic-to-quadratic splitting.
 * Returns null if command topology does not match across the provided paths.
 */
export function convertMatchedOpenTypePathsToTrueTypeContours(
  paths: Array<opentype.Path | undefined>,
  tolerance: number = 0.5,
  maxDepth: number = 6
): TrueTypePoint[][][] | null {
  const mCount = paths.length;
  if (mCount === 0) return [];
  const cmdArrays = paths.map((p) => p?.commands || []);
  const cmdLen = cmdArrays[0].length;
  if (cmdLen === 0) return paths.map(() => []);

  for (let m = 1; m < mCount; m++) {
    if (cmdArrays[m].length !== cmdLen) return null;
  }
  for (let i = 0; i < cmdLen; i++) {
    const t = cmdArrays[0][i].type;
    for (let m = 1; m < mCount; m++) {
      if (cmdArrays[m][i].type !== t) return null;
    }
  }

  const rawContoursByMaster: TrueTypePoint[][][] = Array.from({ length: mCount }, () => []);
  const currentByMaster: TrueTypePoint[][] = Array.from({ length: mCount }, () => []);
  const startByMaster = Array.from({ length: mCount }, () => ({ x: 0, y: 0 }));
  const currByMaster = Array.from({ length: mCount }, () => ({ x: 0, y: 0 }));

  const finalizeContourTuple = () => {
    const hasAny = currentByMaster.some((c) => c.length > 0);
    if (!hasAny) return;
    const len0 = currentByMaster[0].length;
    if (currentByMaster.some((c) => c.length !== len0)) return;

    const roundedByMaster: TrueTypePoint[][] = currentByMaster.map((pts) =>
      pts.map((pt) => ({
        x: Math.round(pt.x),
        y: Math.round(pt.y),
        onCurve: pt.onCurve,
      }))
    );

    // Filter consecutive duplicate on-curve points ONLY if ALL masters agree at that index
    const keepIndices: number[] = [];
    for (let i = 0; i < len0; i++) {
      if (keepIndices.length > 0) {
        const prevIdx = keepIndices[keepIndices.length - 1];
        const allDup = roundedByMaster.every((pts) => {
          const prev = pts[prevIdx];
          const cur = pts[i];
          return prev.onCurve && cur.onCurve && prev.x === cur.x && prev.y === cur.y;
        });
        if (allDup) continue;
      }
      keepIndices.push(i);
    }

    // Remove trailing point duplicating index 0 only if ALL masters match
    if (keepIndices.length >= 2) {
      const firstIdx = keepIndices[0];
      const lastIdx = keepIndices[keepIndices.length - 1];
      const allCloseDup = roundedByMaster.every((pts) => {
        const f = pts[firstIdx];
        const l = pts[lastIdx];
        return f.onCurve && l.onCurve && f.x === l.x && f.y === l.y;
      });
      if (allCloseDup) {
        keepIndices.pop();
      }
    }

    const filteredByMaster = roundedByMaster.map((pts) => keepIndices.map((idx) => pts[idx]));
    const n = keepIndices.length;
    if (n < 2) return;
    if (
      n === 2 &&
      filteredByMaster[0][0].onCurve &&
      filteredByMaster[0][1].onCurve
    ) {
      return;
    }

    // Omit implied on-curve midpoints ONLY when ALL masters have exact midpoint alignment
    const finalByMaster: TrueTypePoint[][] = filteredByMaster.map(() => []);
    if (n >= 4) {
      const removed = new Array<boolean>(n).fill(false);
      let remaining = n;
      for (let i = 0; i < n; i++) {
        if (remaining < 3) break;
        const prevIdx = (i - 1 + n) % n;
        const nextIdx = (i + 1) % n;
        if (removed[prevIdx] || removed[nextIdx]) continue;
        const allImplied = filteredByMaster.every((pts) => {
          const pt = pts[i];
          const prev = pts[prevIdx];
          const next = pts[nextIdx];
          return (
            pt.onCurve &&
            !prev.onCurve &&
            !next.onCurve &&
            prev.x + next.x === pt.x * 2 &&
            prev.y + next.y === pt.y * 2
          );
        });
        if (allImplied) {
          removed[i] = true;
          remaining--;
        }
      }
      for (let i = 0; i < n; i++) {
        if (removed[i]) continue;
        for (let m = 0; m < mCount; m++) {
          finalByMaster[m].push(filteredByMaster[m][i]);
        }
      }
    } else {
      for (let m = 0; m < mCount; m++) {
        finalByMaster[m] = filteredByMaster[m];
      }
    }

    // Skip contour only if EVERY master is degenerate (all points equal)
    const allDegenerate = finalByMaster.every((pts) =>
      pts.every((p) => p.x === pts[0].x && p.y === pts[0].y)
    );
    if (allDegenerate) return;

    for (let m = 0; m < mCount; m++) {
      rawContoursByMaster[m].push(finalByMaster[m]);
    }
  };

  for (let i = 0; i < cmdLen; i++) {
    const type = cmdArrays[0][i].type;
    if (type === 'M') {
      if (currentByMaster[0].length > 0) {
        finalizeContourTuple();
        for (let m = 0; m < mCount; m++) currentByMaster[m] = [];
      }
      for (let m = 0; m < mCount; m++) {
        const cmd = cmdArrays[m][i] as { type: 'M'; x: number; y: number };
        startByMaster[m] = { x: cmd.x, y: cmd.y };
        currByMaster[m] = { x: cmd.x, y: cmd.y };
        currentByMaster[m] = [{ x: cmd.x, y: cmd.y, onCurve: true }];
      }
    } else if (type === 'L') {
      for (let m = 0; m < mCount; m++) {
        const cmd = cmdArrays[m][i] as { type: 'L'; x: number; y: number };
        if (currentByMaster[m].length === 0) {
          startByMaster[m] = { x: cmd.x, y: cmd.y };
        }
        currentByMaster[m].push({ x: cmd.x, y: cmd.y, onCurve: true });
        currByMaster[m] = { x: cmd.x, y: cmd.y };
      }
    } else if (type === 'Q') {
      for (let m = 0; m < mCount; m++) {
        const cmd = cmdArrays[m][i] as { type: 'Q'; x1: number; y1: number; x: number; y: number };
        if (currentByMaster[m].length === 0) {
          startByMaster[m] = { ...currByMaster[m] };
          currentByMaster[m].push({ x: currByMaster[m].x, y: currByMaster[m].y, onCurve: true });
        }
        currentByMaster[m].push({ x: cmd.x1, y: cmd.y1, onCurve: false });
        currentByMaster[m].push({ x: cmd.x, y: cmd.y, onCurve: true });
        currByMaster[m] = { x: cmd.x, y: cmd.y };
      }
    } else if (type === 'C') {
      const segs: CubicSeg[] = [];
      for (let m = 0; m < mCount; m++) {
        const cmd = cmdArrays[m][i] as {
          type: 'C';
          x1: number;
          y1: number;
          x2: number;
          y2: number;
          x: number;
          y: number;
        };
        if (currentByMaster[m].length === 0) {
          startByMaster[m] = { ...currByMaster[m] };
          currentByMaster[m].push({ x: currByMaster[m].x, y: currByMaster[m].y, onCurve: true });
        }
        segs.push({
          p0: { ...currByMaster[m] },
          c1: { x: cmd.x1, y: cmd.y1 },
          c2: { x: cmd.x2, y: cmd.y2 },
          p3: { x: cmd.x, y: cmd.y },
        });
      }
      const matchedQuads = sampleMatchedCubicTuple(segs, tolerance, maxDepth);
      for (let m = 0; m < mCount; m++) {
        for (const qSeg of matchedQuads[m]) {
          currentByMaster[m].push({ x: qSeg.q.x, y: qSeg.q.y, onCurve: false });
          currentByMaster[m].push({ x: qSeg.p2.x, y: qSeg.p2.y, onCurve: true });
        }
        currByMaster[m] = { ...segs[m].p3 };
      }
    } else if (type === 'Z') {
      if (currentByMaster[0].length > 0) {
        finalizeContourTuple();
        for (let m = 0; m < mCount; m++) currentByMaster[m] = [];
      }
      for (let m = 0; m < mCount; m++) {
        currByMaster[m] = { ...startByMaster[m] };
      }
    }
  }

  if (currentByMaster[0].length > 0) {
    finalizeContourTuple();
  }

  return rawContoursByMaster;
}
