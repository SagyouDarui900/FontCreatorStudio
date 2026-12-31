import { BezierNode, PathContour, Point } from '../../types';
import { generateId } from './id';
import { contoursToSvgPath } from './svg';
import { getContoursBoundingBox, normalizeGlyphContoursWinding } from './bounds';
import { rdpSimplify } from '../imageVectorizer';

const round1 = (v: number) => Math.round(v * 10) / 10;

// iOS/iPadOS Safari canvas limits. There was no such check anywhere in
// src, so a large glyph could push the bitmap past both limits.
export const ERASER_MAX_CANVAS_EDGE = 4096;
export const ERASER_MAX_CANVAS_AREA = 16777216;

/**
 * Supersampling scale for the bitmap eraser fallback, capped so the
 * canvas stays within the Safari limits (4096px per edge,
 * 16,777,216px total area). The old formula forced a minimum scale of
 * 2.0, so a 2048upm full-width glyph (w ~= 2128) produced a ~4256px
 * canvas that Safari cannot back and reads back blank — which the
 * caller then adopted as "everything erased", deleting the glyph.
 */
export function computeEraserBitmapScale(w: number, h: number): number {
  const base = Math.min(4.0, Math.max(2.0, 1800 / Math.max(w, h)));
  return Math.min(
    base,
    ERASER_MAX_CANVAS_EDGE / Math.max(w, 1),
    ERASER_MAX_CANVAS_EDGE / Math.max(h, 1),
    Math.sqrt(ERASER_MAX_CANVAS_AREA / Math.max(w * h, 1))
  );
}

/** Count pixels darker than the 128 brightness threshold. */
function countBlackPixels(data: Uint8ClampedArray): number {
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    const brightness = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    if (brightness < 128) count++;
  }
  return count;
}

export function subtractEraserStrokeFromClosedContours(
  contours: PathContour[],
  strokePoints: Point[],
  radius: number,
  capStyle: 'round' | 'butt' = 'round'
): PathContour[] {
  if (!contours || contours.length === 0 || !strokePoints || strokePoints.length === 0) {
    return contours || [];
  }
  const validContours = contours.filter((c) => c.nodes && c.nodes.length >= 3);
  if (validContours.length === 0) return [];

  const bbox = getContoursBoundingBox(validContours);
  if (bbox.width <= 0 || bbox.height <= 0) return [];

  let ptsMinX = Infinity;
  let ptsMaxX = -Infinity;
  let ptsMinY = Infinity;
  let ptsMaxY = -Infinity;

  for (const pt of strokePoints) {
    if (pt.x < ptsMinX) ptsMinX = pt.x;
    if (pt.x > ptsMaxX) ptsMaxX = pt.x;
    if (pt.y < ptsMinY) ptsMinY = pt.y;
    if (pt.y > ptsMaxY) ptsMaxY = pt.y;
  }

  const margin = Math.ceil(Math.max(radius * 2 + 16, 40));
  const minX = Math.floor(Math.min(bbox.minX, ptsMinX - radius) - margin);
  const minY = Math.floor(Math.min(bbox.minY, ptsMinY - radius) - margin);
  const maxX = Math.ceil(Math.max(bbox.maxX, ptsMaxX + radius) + margin);
  const maxY = Math.ceil(Math.max(bbox.maxY, ptsMaxY + radius) + margin);

  const w = Math.max(32, maxX - minX);
  const h = Math.max(32, maxY - minY);

  // High-resolution supersampling (up to 4x, max 1800px) for razor-sharp vector carve,
  // capped to the iOS Safari canvas limits (see computeEraserBitmapScale).
  const scale = computeEraserBitmapScale(w, h);
  const canvasW = Math.max(32, Math.round(w * scale));
  const canvasH = Math.max(32, Math.round(h * scale));

  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return contours;

  // Background white
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvasW, canvasH);

  ctx.scale(scale, scale);
  ctx.translate(-minX, -minY);

  // Draw contours in solid black with evenodd fill rule
  ctx.fillStyle = '#000000';
  const contourSvg = contoursToSvgPath(normalizeGlyphContoursWinding(validContours));
  try {
    const p2d = new Path2D(contourSvg);
    ctx.fill(p2d, 'evenodd');
  } catch {
    return contours;
  }

  // Read the drawn contours back BEFORE carving: if the canvas failed
  // (e.g. over-limit on iOS Safari) it reads back blank, and that must
  // not be mistaken for "everything erased". A glyph that rasterizes
  // to fewer than 16 black pixels is likewise left untouched rather
  // than deleted. Only when the canvas provably drew the glyph does a
  // near-empty read after carving mean a legitimate full erase.
  try {
    if (countBlackPixels(ctx.getImageData(0, 0, canvasW, canvasH).data) < 16) {
      return contours;
    }
  } catch {
    return contours;
  }

  // Carve out eraser stroke in solid white
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = radius * 2;
  ctx.lineCap = capStyle;
  ctx.lineJoin = capStyle === 'butt' ? 'miter' : 'round';

  if (strokePoints.length === 1) {
    const p = strokePoints[0];
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(strokePoints[0].x, strokePoints[0].y);
    for (let i = 1; i < strokePoints.length; i++) {
      ctx.lineTo(strokePoints[i].x, strokePoints[i].y);
    }
    ctx.stroke();

    if (capStyle === 'round') {
      for (let i = 0; i < strokePoints.length; i++) {
        ctx.beginPath();
        ctx.arc(strokePoints[i].x, strokePoints[i].y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  let imgData: ImageData;
  try {
    imgData = ctx.getImageData(0, 0, canvasW, canvasH);
  } catch {
    // A failed readback (e.g. an over-limit canvas) must keep the
    // original contours, not delete the glyph.
    return contours;
  }
  const data = imgData.data;
  const binary = new Uint8Array(canvasW * canvasH);
  let blackPixelCount = 0;

  for (let i = 0; i < data.length; i += 4) {
    const brightness = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    if (brightness < 128) {
      binary[i / 4] = 1;
      blackPixelCount++;
    } else {
      binary[i / 4] = 0;
    }
  }

  // Legitimate full erase: the pre-carve readback above proved the
  // canvas drew the glyph, so almost no black pixels left here means
  // the eraser really removed it.
  if (blackPixelCount < 16) {
    return [];
  }

  const edgeMap = new Map<string, Point[]>();
  const visitedEdges = new Set<string>();

  const addEdge = (pA: Point, pB: Point) => {
    const key = `${pA.x},${pA.y}`;
    if (!edgeMap.has(key)) edgeMap.set(key, []);
    edgeMap.get(key)!.push(pB);
  };

  const getPixel = (px: number, py: number): number => {
    if (px < 0 || px >= canvasW || py < 0 || py >= canvasH) return 0;
    return binary[py * canvasW + px];
  };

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
      const edgeKey = `${startPt.x},${startPt.y}->${nextP.x},${nextP.y}`;
      if (visitedEdges.has(edgeKey)) continue;
      visitedEdges.add(edgeKey);

      const loop: Point[] = [startPt, nextP];
      let curr = nextP;
      let steps = 0;
      const maxSteps = canvasW * canvasH * 4;
      let isClosedLoop = false;

      while (steps++ < maxSteps) {
        const currKey = `${curr.x},${curr.y}`;
        const outList = edgeMap.get(currKey);
        if (!outList || outList.length === 0) break;

        let nextIdx = 0;
        let chosen: Point | null = null;
        for (let i = 0; i < outList.length; i++) {
          const cand = outList[i];
          const k = `${curr.x},${curr.y}->${cand.x},${cand.y}`;
          if (!visitedEdges.has(k)) {
            chosen = cand;
            nextIdx = i;
            break;
          }
        }
        if (!chosen) break;
        outList.splice(nextIdx, 1);
        visitedEdges.add(`${curr.x},${curr.y}->${chosen.x},${chosen.y}`);
        loop.push(chosen);
        curr = chosen;
        if (curr.x === startPt.x && curr.y === startPt.y) {
          isClosedLoop = true;
          break;
        }
      }

      if (isClosedLoop && loop.length >= 6) {
        let cleanLoop = loop;
        if (cleanLoop.length >= 2) {
          const first = cleanLoop[0];
          const last = cleanLoop[cleanLoop.length - 1];
          if (first.x === last.x && first.y === last.y) {
            cleanLoop = cleanLoop.slice(0, -1);
          }
        }
        if (cleanLoop.length >= 3) {
          loops.push(cleanLoop);
        }
      }
    }
  }

  const transformedLoops = loops.map((loop) =>
    loop.map((p) => ({
      x: round1(minX + p.x / scale),
      y: round1(minY + p.y / scale),
    }))
  );

  // Filter out tiny micro-loops (< 20 font units area)
  const validLoops = transformedLoops.filter((loop) => {
    let a = 0;
    for (let i = 0; i < loop.length; i++) {
      const j = (i + 1) % loop.length;
      a += loop[i].x * loop[j].y - loop[j].x * loop[i].y;
    }
    return Math.abs(a / 2) >= 20;
  });

  if (validLoops.length === 0) {
    return [];
  }

  const simplified = validLoops
    .map((loop) => {
      if (loop.length <= 4) return loop;
      const half = Math.floor(loop.length / 2);
      const h1 = rdpSimplify(loop.slice(0, half + 1), 0.75);
      const h2 = rdpSimplify([...loop.slice(half), loop[0]], 0.75);
      const merged = [...h1.slice(0, -1), ...h2.slice(0, -1)];
      return merged.length >= 3 ? merged : loop;
    })
    .filter((l) => l.length >= 3);

  if (simplified.length === 0) {
    return [];
  }

  // Convert simplified polygon loops to high-quality Bézier contours
  const resultingContours: PathContour[] = simplified.map((pts) => {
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
      // Sharp corners (> 45°) are kept as corner nodes
      if (dot < 0.70) {
        nodes.push({ id: generateId(), x: curr.x, y: curr.y, type: 'corner' });
      } else {
        const dx = (next.x - prev.x) * 0.28;
        const dy = (next.y - prev.y) * 0.28;
        const hLen = Math.hypot(dx, dy);
        const maxAllowed = Math.min(d1, d2) * 0.35;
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

  return normalizeGlyphContoursWinding(resultingContours);
}

export function subtractEraserFromClosedContours(
  contours: PathContour[],
  point: Point,
  radius: number,
  prevPoint?: Point | null
): PathContour[] {
  const pts = prevPoint ? [prevPoint, point] : [point];
  return subtractEraserStrokeFromClosedContours(contours, pts, radius);
}
