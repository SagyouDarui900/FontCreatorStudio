// @vitest-environment jsdom
// Synthetic benchmark (measurement only) for groupContoursWithHoles and
// groupContoursForRendering.
// Each timed call gets a fresh array copy ([...contours]) with the same
// contour objects — exactly what a node/transform drag hands out per
// frame. The array-keyed caches therefore miss every call, while the
// per-contour object-keyed caches (B-new-2: precompute, pair results,
// SVG path strings) stay warm across calls, so this measures the
// drag-frame cost, not a cold recompute.
//
// Baseline (2026-12-08, this VM, medians) before the optimisation in
// bounds.ts (evalCubicAt hoist + ccw hoist + hit-polygon sampling dedup):
//   mixed-rects-100: ~0.3ms, mixed-ellipses-100: ~1.5-2.1ms,
//   mixed-blobs-100 (24-node bezier): ~12-24ms,
//   concentric-10 (bezier nesting): ~50-73ms, concentric-30: ~2.9-4.5s.
// After the optimisation (same machine, interleaved A/B medians):
//   mixed-blobs-100: ~6ms, mixed-ellipses-100: ~1.4ms,
//   mixed-rects-100: ~0.3ms, far-apart-100: ~1.8ms,
//   concentric-10: ~1.7ms, concentric-20: ~15ms, concentric-30: ~77ms,
//   chain-4 (bezier nesting): ~0.4ms.
// Kept small so the normal test run stays fast; the pathological
// concentric cases are only 10 contours with few runs.
import { describe, it } from 'vitest';
import { groupContoursWithHoles, groupContoursForRendering } from './bounds';
import { createRectContour, createEllipseContour } from './shapes';
import type { PathContour } from '../../types';

function bench(name: string, contours: PathContour[], iterations: number): void {
  // Warm up (also fills the cache for the original array, which we never reuse).
  groupContoursWithHoles([...contours]);
  const times: number[] = [];
  for (let k = 0; k < iterations; k++) {
    const input = [...contours];
    const t0 = performance.now();
    groupContoursWithHoles(input);
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const mean = times.reduce((s, t) => s + t, 0) / times.length;
  const median = times[Math.floor(times.length / 2)];
  console.log(
    `${name}: n=${contours.length} mean=${mean.toFixed(3)}ms median=${median.toFixed(3)}ms max=${times[times.length - 1].toFixed(3)}ms (${iterations} runs)`
  );
}

// Mixed input: outer+hole pairs, independent rects, overlapping rects.
function mixedRects(count: number): PathContour[] {
  const out: PathContour[] = [];
  let i = 0;
  while (out.length < count) {
    const gx = (i % 5) * 700;
    const gy = Math.floor(i / 5) * 700;
    out.push(createRectContour(gx + 100, gy + 100, gx + 500, gy + 500));
    if (out.length >= count) break;
    out.push(createRectContour(gx + 200, gy + 200, gx + 400, gy + 400));
    if (out.length >= count) break;
    out.push(createRectContour(gx + 550, gy + 120, gx + 680, gy + 480));
    if (out.length >= count) break;
    out.push(createRectContour(gx + 450, gy + 150, gx + 650, gy + 550));
    i++;
  }
  return out.slice(0, count);
}

// Mixed bezier input: ellipse outer + hole pairs and overlapping ellipses.
function mixedEllipses(count: number): PathContour[] {
  const out: PathContour[] = [];
  let i = 0;
  while (out.length < count) {
    const gx = (i % 5) * 700;
    const gy = Math.floor(i / 5) * 700;
    out.push(createEllipseContour(gx + 300, gy + 300, 200, 200));
    if (out.length >= count) break;
    out.push(createEllipseContour(gx + 300, gy + 300, 100, 100));
    if (out.length >= count) break;
    out.push(createEllipseContour(gx + 615, gy + 300, 65, 180));
    if (out.length >= count) break;
    out.push(createEllipseContour(gx + 500, gy + 300, 150, 150));
    i++;
  }
  return out.slice(0, count);
}

// 24-node closed contour approximating a circle with cubic handles
// (like a real glyph outline: many nodes, bezier curves).
function blobContour(cx: number, cy: number, r: number, id: string): PathContour {
  const n = 24;
  const nodes = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    const aPrev = ((k - 1 + n) / n) * Math.PI * 2;
    const aNext = ((k + 1) / n) * Math.PI * 2;
    const kappa = 0.3;
    nodes.push({
      id: `${id}-n${k}`,
      x: cx + r * Math.cos(a),
      y: cy + r * Math.sin(a),
      type: 'smooth' as const,
      handleIn: {
        x: cx + r * Math.cos(aPrev) + r * kappa * (Math.cos(a) - Math.cos(aPrev)),
        y: cy + r * Math.sin(aPrev) + r * kappa * (Math.sin(a) - Math.sin(aPrev)),
      },
      handleOut: {
        x: cx + r * Math.cos(aNext) + r * kappa * (Math.cos(a) - Math.cos(aNext)),
        y: cy + r * Math.sin(aNext) + r * kappa * (Math.sin(a) - Math.sin(aNext)),
      },
    });
  }
  return { id, closed: true, nodes };
}

// Same layout as mixedEllipses but with 24-node bezier outlines.
function mixedBlobs(count: number): PathContour[] {
  const out: PathContour[] = [];
  let i = 0;
  while (out.length < count) {
    const gx = (i % 5) * 700;
    const gy = Math.floor(i / 5) * 700;
    out.push(blobContour(gx + 300, gy + 300, 200, `b${i}o`));
    if (out.length >= count) break;
    out.push(blobContour(gx + 300, gy + 300, 100, `b${i}h`));
    if (out.length >= count) break;
    out.push(blobContour(gx + 615, gy + 300, 65, `b${i}i`));
    if (out.length >= count) break;
    out.push(blobContour(gx + 500, gy + 300, 150, `b${i}s`));
    i++;
  }
  return out.slice(0, count);
}

// Worst case for the candidate cross-check: concentric ellipses, so every
// inner contour is contained in every larger one and doPolygonsCross runs
// over all candidate pairs (bboxes overlap, no early-out). Kept to 10
// contours: deeper nesting is pathological (~73ms at 10, ~2.9s at 30
// before the optimisation) and does not occur in real glyphs.
function concentricEllipses(count: number): PathContour[] {
  const out: PathContour[] = [];
  for (let k = 0; k < count; k++) {
    const r = 40 + k * 12;
    out.push(createEllipseContour(1000, 1000, r, r));
  }
  return out;
}

describe('groupContoursWithHoles benchmark', () => {
  it('mixed rects', () => {
    bench('mixed-rects-30', mixedRects(30), 20);
    bench('mixed-rects-60', mixedRects(60), 20);
    bench('mixed-rects-100', mixedRects(100), 20);
  });

  it('mixed ellipses (bezier)', () => {
    bench('mixed-ellipses-30', mixedEllipses(30), 20);
    bench('mixed-ellipses-60', mixedEllipses(60), 20);
    bench('mixed-ellipses-100', mixedEllipses(100), 20);
  });

  it('mixed blobs (24-node bezier)', () => {
    bench('mixed-blobs-30', mixedBlobs(30), 15);
    bench('mixed-blobs-60', mixedBlobs(60), 15);
    bench('mixed-blobs-100', mixedBlobs(100), 10);
  });

  it('concentric ellipses (worst case, 10 only)', { timeout: 60000 }, () => {
    bench('concentric-10', concentricEllipses(10), 5);
  });
});

// Full render path (grouping + SVG path formatting), the work
// MainGlyphContoursLayer does on every drag frame: each timed call gets
// a fresh array copy ([...contours]) with the same contour objects,
// exactly like a node/transform drag handing out a new array per frame
// while unchanged contours keep their identity.
function benchRender(name: string, contours: PathContour[], iterations: number): void {
  groupContoursForRendering([...contours]);
  const times: number[] = [];
  for (let k = 0; k < iterations; k++) {
    const input = [...contours];
    const t0 = performance.now();
    groupContoursForRendering(input);
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const mean = times.reduce((s, t) => s + t, 0) / times.length;
  const median = times[Math.floor(times.length / 2)];
  console.log(
    `${name}: n=${contours.length} mean=${mean.toFixed(3)}ms median=${median.toFixed(3)}ms max=${times[times.length - 1].toFixed(3)}ms (${iterations} runs)`
  );
}

describe('groupContoursForRendering benchmark (drag frame)', () => {
  it('mixed blobs (24-node bezier)', () => {
    benchRender('render-blobs-30', mixedBlobs(30), 15);
    benchRender('render-blobs-60', mixedBlobs(60), 15);
    benchRender('render-blobs-100', mixedBlobs(100), 10);
  });

  it('mixed ellipses (bezier)', () => {
    benchRender('render-ellipses-30', mixedEllipses(30), 20);
    benchRender('render-ellipses-100', mixedEllipses(100), 20);
  });
});
