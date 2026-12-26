import { BezierNode, PathContour, Point } from '../types';
import { generateId } from './path/id';
import { getContoursBoundingBox } from './path/bounds';
import { transformContours } from './path/transform';

export interface VectorizeOptions {
  threshold?: number; // 0 to 255 (default: 128)
  smoothing?: number; // RDP epsilon (default: 2.5)
  contrast?: number; // 0.5 to 2.5 (default: 1.1)
  brightness?: number; // -100 to 100 (default: 0)
  invert?: boolean; // invert binary mask (default: false)
  minArea?: number; // minimum contour point count to filter noise (default: 8)
  fitMargin?: number; // margin inside the EM box (default: 80)
  unitsPerEm?: number; // EM square size the contours and SVG viewBox are fitted to (default: 1000)
  /**
   * Optional target rectangle in EM coordinates matching the full source canvas bounds
   * `(0, 0) .. (canvasW, canvasH)`. When set, contours preserve their original size and
   * position inside the cell instead of stretching each glyph's tight bbox to fill the EM box.
   */
  fitCanvasRect?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

export interface VectorizeFitMapping {
  /** Fitted rectangle inside the EM square corresponding to the full source canvas (0,0)-(width,height). */
  imageX: number;
  imageY: number;
  imageWidth: number;
  imageHeight: number;
}

export interface VectorizeResult {
  contours: PathContour[];
  svgString: string;
  width: number;
  height: number;
  /** Mapping of the full source image rect into EM coordinates so UI overlays align with fitted contours. */
  fitMapping?: VectorizeFitMapping;
}

/**
 * High-performance browser-side vectorizer:
 * Converts raster image (sketches, handwriting, photo lettering) into smooth Cubic Bezier PathContour[]
 */
export async function vectorizeImage(
  imageSource: string | HTMLImageElement | HTMLCanvasElement,
  options: VectorizeOptions = {}
): Promise<VectorizeResult> {
  const opts = {
    threshold: 128,
    contrast: 1.1,
    brightness: 0,
    invert: false,
    smoothing: 2.5,
    minArea: 8,
    fitMargin: 80,
    unitsPerEm: 1000,
    ...options,
  };

  // EM square size for the fitted contours and the SVG viewBox. Invalid
  // values fall back to 1000 so the previous output is unchanged.
  const unitsPerEm =
    Number.isFinite(opts.unitsPerEm) && opts.unitsPerEm > 0 ? opts.unitsPerEm : 1000;

  let canvasW: number;
  let canvasH: number;
  let ctx: CanvasRenderingContext2D;

  if (typeof imageSource === 'object' && imageSource !== null && 'getContext' in imageSource) {
    const srcCanvas = imageSource as HTMLCanvasElement;
    canvasW = srcCanvas.width;
    canvasH = srcCanvas.height;
    const maxDim = 1024;
    if (canvasW > maxDim || canvasH > maxDim) {
      const scale = Math.min(maxDim / canvasW, maxDim / canvasH);
      canvasW = Math.round(canvasW * scale);
      canvasH = Math.round(canvasH * scale);
    }
    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const c = canvas.getContext('2d', { willReadFrequently: true });
    if (!c) throw new Error('Canvas 2D context creation failed');
    c.drawImage(srcCanvas, 0, 0, canvasW, canvasH);
    ctx = c;
  } else {
    // 1. Load image if string provided
    let img: HTMLImageElement;
    if (typeof imageSource === 'string') {
      img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('画像の読み込みに失敗しました。'));
        img.src = imageSource;
      });
    } else {
      img = imageSource as HTMLImageElement;
      // A not-yet-loaded (or broken) image has complete === false or a
      // zero natural size; drawing it would silently produce a blank
      // canvas, so fail loudly instead of returning empty contours.
      if (!img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) {
        throw new Error('画像がまだ読み込まれていないか、サイズが 0 です。');
      }
    }

    // High resolution for clean interactive tracing (up to 1024px)
    const maxDim = 1024;
    canvasW = img.naturalWidth || img.width || 400;
    canvasH = img.naturalHeight || img.height || 400;
    if (canvasW > maxDim || canvasH > maxDim) {
      const scale = Math.min(maxDim / canvasW, maxDim / canvasH);
      canvasW = Math.round(canvasW * scale);
      canvasH = Math.round(canvasH * scale);
    }

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const c = canvas.getContext('2d', { willReadFrequently: true });
    if (!c) {
      throw new Error('Canvas 2D context creation failed');
    }
    c.drawImage(img, 0, 0, canvasW, canvasH);
    ctx = c;
  }
  // A zero width or height makes getImageData throw IndexSizeError.
  // The canvas branch can reach this with a 0-size source canvas, and
  // the image branch can reach it when downscaling rounds a 1px side
  // to 0, so guard here where both branches meet.
  if (canvasW <= 0 || canvasH <= 0) {
    throw new Error('幅または高さが 0 の画像はベクター化できません。');
  }
  const imgData = ctx.getImageData(0, 0, canvasW, canvasH);
  const data = imgData.data;

  // 2. Preprocess & Binary Thresholding (Grayscale + Contrast + Threshold)
  const binary = new Uint8Array(canvasW * canvasH);
  const contrastFactor = opts.contrast;
  const threshold = opts.threshold;
  const invert = opts.invert;

  for (let i = 0; i < data.length; i += 4) {
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];
    const a = data[i + 3];

    // Transparent pixel is treated as background (white)
    if (a < 64) {
      binary[i / 4] = invert ? 1 : 0;
      continue;
    }

    // Composite semi-transparent anti-aliased edge pixels onto white background
    if (a < 255) {
      const alpha = a / 255;
      r = r * alpha + 255 * (1 - alpha);
      g = g * alpha + 255 * (1 - alpha);
      b = b * alpha + 255 * (1 - alpha);
    }

    // Apply brightness & contrast
    if (opts.brightness !== 0) {
      r = Math.min(255, Math.max(0, r + opts.brightness));
      g = Math.min(255, Math.max(0, g + opts.brightness));
      b = Math.min(255, Math.max(0, b + opts.brightness));
    }

    let gray = 0.299 * r + 0.587 * g + 0.114 * b;
    gray = (gray - 128) * contrastFactor + 128;
    gray = Math.min(255, Math.max(0, gray));

    // Foreground letter is typically darker (ink on paper)
    const isDark = gray < threshold;
    binary[i / 4] = invert ? (isDark ? 0 : 1) : isDark ? 1 : 0;
  }

  // 3. Marching Squares / Boundary Edge Walk
  // Edges are stored as packed vertex ids (y * (canvasW + 1) + x) in
  // plain number arrays instead of "x,y" string keys with one Point
  // object per edge: a 1024x1024 noise image creates ~1M edges, and
  // the string keys plus Point objects cost tens of MB. The walk in
  // traceClosedBoundaryLoops decodes the ids back to Points.
  const edgeStride = canvasW + 1;
  const edgeMap = new Map<number, number[]>();

  const addEdge = (p1: Point, p2: Point) => {
    const key = p1.y * edgeStride + p1.x;
    const target = p2.y * edgeStride + p2.x;
    const list = edgeMap.get(key);
    if (list) {
      list.push(target);
    } else {
      edgeMap.set(key, [target]);
    }
  };

  const getPixel = (px: number, py: number): number => {
    if (px < 0 || px >= canvasW || py < 0 || py >= canvasH) return 0;
    return binary[py * canvasW + px];
  };

  // Find all horizontal and vertical boundaries between 1 and 0 pixels
  for (let y = 0; y <= canvasH; y++) {
    for (let x = 0; x <= canvasW; x++) {
      // Horizontal edge between (x, y-1) and (x, y)
      const top = getPixel(x, y - 1);
      const bottom = getPixel(x, y);

      if (top !== bottom) {
        if (top === 0 && bottom === 1) {
          // Left to right edge
          addEdge({ x, y }, { x: x + 1, y });
        } else {
          // Right to left edge
          addEdge({ x: x + 1, y }, { x, y });
        }
      }

      // Vertical edge between (x-1, y) and (x, y)
      const left = getPixel(x - 1, y);
      const right = getPixel(x, y);

      if (left !== right) {
        if (left === 1 && right === 0) {
          // Top to bottom edge
          addEdge({ x, y }, { x, y: y + 1 });
        } else {
          // Bottom to top edge
          addEdge({ x, y: y + 1 }, { x, y });
        }
      }
    }
  }

  // 4. Trace closed loops from edges
  const loops = traceClosedBoundaryLoops(edgeMap, canvasW, canvasH, opts.minArea);

  // 5. Strip duplicate closing vertex so cyclic smoothing/snapping have no zero-length seam edge
  const openCyclicLoops = loops.map((loop) => {
    if (loop.length >= 2) {
      const first = loop[0];
      const last = loop[loop.length - 1];
      if (first.x === last.x && first.y === last.y) {
        return loop.slice(0, -1);
      }
    }
    return loop;
  });

  // 5b. Pre-filter loops with corner-preserving sub-pixel Laplacian anti-aliasing to eliminate 1px raster staircases
  const preSmoothedLoops = openCyclicLoops.map((loop) => smoothPolygonLoop(loop, 1));

  // 6. Simplify closed loops with Ramer-Douglas-Peucker (RDP) algorithm (split at farthest point to avoid seam bias)
  const simplifyClosedLoop = (loop: Point[], epsilon: number): Point[] => {
    if (loop.length <= 3) return loop;
    const anchor = loop[0];
    let farIdx = 1;
    let maxDistSq = -1;
    for (let i = 1; i < loop.length; i++) {
      const dx = loop[i].x - anchor.x;
      const dy = loop[i].y - anchor.y;
      const dSq = dx * dx + dy * dy;
      if (dSq > maxDistSq) {
        maxDistSq = dSq;
        farIdx = i;
      }
    }
    const halfA = rdpSimplify(loop.slice(0, farIdx + 1), epsilon);
    const halfB = rdpSimplify(loop.slice(farIdx).concat(anchor), epsilon);
    return halfA.slice(0, -1).concat(halfB.slice(0, -1));
  };

  const simplifiedLoops = preSmoothedLoops
    .map((loop) => simplifyClosedLoop(loop, opts.smoothing))
    .map(snapCollinearAndAxisAlignedSegments)
    .filter((loop) => loop.length >= 3);

  // 7. Convert simplified polygons to smooth cubic Bezier nodes
  const rawContours: PathContour[] = simplifiedLoops.map((pts) => {
    const nodes = pointsToBezierContourNodes(pts);
    return {
      id: generateId(),
      closed: true,
      nodes,
    };
  });

  // 8. Normalize & Fit to the unitsPerEm x unitsPerEm EM Box coordinate system
  if (rawContours.length === 0) {
    return {
      contours: [],
      svgString: `<svg viewBox="0 0 ${unitsPerEm} ${unitsPerEm}" xmlns="http://www.w3.org/2000/svg"></svg>`,
      width: canvasW,
      height: canvasH,
    };
  }

  let fittedContours: PathContour[];
  let fitMapping: VectorizeFitMapping;
  if (opts.fitCanvasRect && canvasW > 0 && canvasH > 0) {
    const rect = opts.fitCanvasRect;
    const scaleX = rect.width / canvasW;
    const scaleY = rect.height / canvasH;
    fittedContours = transformContours(rawContours, (p) => ({
      x: Math.round(rect.x + p.x * scaleX),
      y: Math.round(rect.y + p.y * scaleY),
    }));
    fitMapping = {
      imageX: rect.x,
      imageY: rect.y,
      imageWidth: rect.width,
      imageHeight: rect.height,
    };
  } else {
    const bbox = getContoursBoundingBox(rawContours);
    const targetSize = unitsPerEm - opts.fitMargin * 2;
    const scale = Math.min(targetSize / (bbox.width || 1), targetSize / (bbox.height || 1));

    const targetX = opts.fitMargin + (targetSize - bbox.width * scale) / 2;
    const targetY = opts.fitMargin + (targetSize - bbox.height * scale) / 2;

    fittedContours = transformContours(rawContours, (p) => ({
      x: Math.round(targetX + (p.x - bbox.minX) * scale),
      y: Math.round(targetY + (p.y - bbox.minY) * scale),
    }));
    fitMapping = {
      imageX: targetX - bbox.minX * scale,
      imageY: targetY - bbox.minY * scale,
      imageWidth: canvasW * scale,
      imageHeight: canvasH * scale,
    };
  }

  // Generate SVG string
  const svgPathData = fittedContours
    .map((c) => {
      if (c.nodes.length === 0) return '';
      let d = `M ${c.nodes[0].x} ${c.nodes[0].y}`;
      for (let i = 0; i < c.nodes.length; i++) {
        const curr = c.nodes[i];
        const next = c.nodes[(i + 1) % c.nodes.length];
        const cp1 = curr.handleOut || { x: curr.x, y: curr.y };
        const cp2 = next.handleIn || { x: next.x, y: next.y };
        d += ` C ${cp1.x} ${cp1.y} ${cp2.x} ${cp2.y} ${next.x} ${next.y}`;
      }
      d += ' Z';
      return d;
    })
    .join(' ');

  const svgString = `<svg viewBox="0 0 ${unitsPerEm} ${unitsPerEm}" xmlns="http://www.w3.org/2000/svg">\n  <path d="${svgPathData}" fill="#000000" fill-rule="evenodd" />\n</svg>`;

  return {
    contours: fittedContours,
    svgString,
    width: canvasW,
    height: canvasH,
    fitMapping,
  };
}

/**
 * Trace boundary loops from the marching-squares edge map.
 * Only loops that return to their start point are closed contours and are
 * returned. A walk that dead-ends (e.g. where two shapes touch at a single
 * point) must not be adopted as a closed contour: the later steps would
 * join its start and end with a spurious straight edge (M22).
 *
 * The edge map uses packed vertex ids (y * (canvasW + 1) + x) as keys
 * and targets; visited edges are packed the same way into a single
 * number (from * vertexCount + to), so no per-edge strings or Point
 * objects are allocated during the walk.
 */
export function traceClosedBoundaryLoops(
  edgeMap: Map<number, number[]>,
  canvasW: number,
  canvasH: number,
  minArea: number
): Point[][] {
  const loops: Point[][] = [];
  const visitedEdges = new Set<number>();
  const stride = canvasW + 1;
  const vertexCount = stride * (canvasH + 1);
  const decode = (v: number): Point => ({ x: v % stride, y: Math.floor(v / stride) });

  for (const [startKey, targets] of edgeMap.entries()) {
    while (targets.length > 0) {
      const nextP = targets.pop()!;
      const startPt: Point = decode(startKey);

      const edgeKey = startKey * vertexCount + nextP;
      if (visitedEdges.has(edgeKey)) continue;
      visitedEdges.add(edgeKey);

      const loop: Point[] = [startPt, decode(nextP)];
      let curr = nextP;
      let steps = 0;
      const maxSteps = canvasW * canvasH * 4;

      while (steps++ < maxSteps) {
        const outList = edgeMap.get(curr);

        if (!outList || outList.length === 0) break;

        const prevPt = loop[loop.length - 2];
        const currPt = loop[loop.length - 1];
        const curDx = currPt.x - prevPt.x;
        const curDy = currPt.y - prevPt.y;

        let nextIdx = -1;
        let chosen: number | null = null;
        let maxTurn = -Infinity;

        for (let i = 0; i < outList.length; i++) {
          const cand = outList[i];
          const k = curr * vertexCount + cand;
          if (visitedEdges.has(k)) continue;
          const candPt = decode(cand);
          const candDx = candPt.x - currPt.x;
          const candDy = candPt.y - currPt.y;
          // At 4-way diagonal checkerboard vertices, turn as sharply RIGHT
          // (clockwise in screen space) to hug the filled pixel and prevent figure-8 crossings.
          const cross = curDx * candDy - curDy * candDx;
          const dot = curDx * candDx + curDy * candDy;
          const angle = Math.atan2(cross, dot);
          if (chosen === null || angle > maxTurn) {
            maxTurn = angle;
            chosen = cand;
            nextIdx = i;
          }
        }

        if (chosen === null) break;

        outList.splice(nextIdx, 1);
        visitedEdges.add(curr * vertexCount + chosen);
        loop.push(decode(chosen));
        curr = chosen;

        // Check if loop closed
        if (curr === startKey) {
          break;
        }
      }

      const lastPt = loop[loop.length - 1];
      const isClosed = lastPt.x === startPt.x && lastPt.y === startPt.y;
      if (isClosed && loop.length >= minArea) {
        loops.push(loop);
      }
    }
  }

  return loops;
}

/**
 * Snap near-horizontal or near-vertical segments to perfect orthogonal lines and collapse redundant collinear points
 */
export function snapCollinearAndAxisAlignedSegments(points: Point[]): Point[] {
  if (points.length < 3) return points;
  const n = points.length;
  const snapped: Point[] = points.map((p) => ({ x: p.x, y: p.y }));

  // 1. Snap near-horizontal and near-vertical segments
  for (let i = 0; i < n; i++) {
    const nextIdx = (i + 1) % n;
    const p1 = snapped[i];
    const p2 = snapped[nextIdx];
    const dx = Math.abs(p2.x - p1.x);
    const dy = Math.abs(p2.y - p1.y);

    // Near horizontal line (within 2px over > 12px span)
    if (dy <= 2.2 && dx >= 12) {
      const avgY = Math.round((p1.y + p2.y) / 2);
      p1.y = avgY;
      p2.y = avgY;
    }
    // Near vertical line (within 2px over > 12px span)
    else if (dx <= 2.2 && dy >= 12) {
      const avgX = Math.round((p1.x + p2.x) / 2);
      p1.x = avgX;
      p2.x = avgX;
    }
  }

  // 2. Collapse redundant collinear points (triplets on the exact same straight line)
  const result: Point[] = [];
  for (let i = 0; i < n; i++) {
    const prev = snapped[(i - 1 + n) % n];
    const curr = snapped[i];
    const next = snapped[(i + 1) % n];

    const v1x = curr.x - prev.x;
    const v1y = curr.y - prev.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;

    const cross = Math.abs(v1x * v2y - v1y * v2x);
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);

    // If points are perfectly collinear and in the same direction, skip intermediate point
    if (len1 > 0 && len2 > 0 && cross / (len1 * len2) < 0.02 && (v1x * v2x + v1y * v2y) > 0) {
      continue;
    }
    result.push(curr);
  }

  return result.length >= 3 ? result : snapped;
}

/**
 * Corner-preserving sub-pixel Laplacian polygon smoothing to eliminate rasterization staircases
 */
export function smoothPolygonLoop(points: Point[], passes: number = 1): Point[] {
  if (points.length < 4) return points;
  let pts = points;
  for (let p = 0; p < passes; p++) {
    const nextPts: Point[] = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const prev = pts[(i - 1 + n) % n];
      const curr = pts[i];
      const next = pts[(i + 1) % n];

      const v1x = curr.x - prev.x;
      const v1y = curr.y - prev.y;
      const len1 = Math.hypot(v1x, v1y);

      const v2x = next.x - curr.x;
      const v2y = next.y - curr.y;
      const len2 = Math.hypot(v2x, v2y);

      if (len1 === 0 || len2 === 0) {
        nextPts.push(curr);
        continue;
      }

      // If angle is a sharp corner (> 30°), DO NOT smooth it to prevent corner rounding & distortion
      const dot = (v1x * v2x + v1y * v2y) / (len1 * len2);
      if (dot < 0.866) {
        nextPts.push(curr);
        continue;
      }

      // Gentle sub-pixel smoothing for continuous curve spans only
      nextPts.push({
        x: prev.x * 0.18 + curr.x * 0.64 + next.x * 0.18,
        y: prev.y * 0.18 + curr.y * 0.64 + next.y * 0.18,
      });
    }
    pts = nextPts;
  }
  return pts;
}

/**
 * Ramer-Douglas-Peucker line simplification algorithm
 */
export function rdpSimplify(points: Point[], epsilon: number): Point[] {
  const n = points.length;
  if (n <= 2) return points;

  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;

  const stack: Array<[number, number]> = [[0, n - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    if (end - start <= 1) continue;

    let maxDist = 0;
    let index = start;
    const first = points[start];
    const last = points[end];

    for (let i = start + 1; i < end; i++) {
      const dist = perpendicularDistance(points[i], first, last);
      if (dist > maxDist) {
        maxDist = dist;
        index = i;
      }
    }

    if (maxDist > epsilon && index > start && index < end) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }

  const out: Point[] = [];
  for (let i = 0; i < n; i++) {
    if (keep[i]) out.push(points[i]);
  }
  return out;
}

export function perpendicularDistance(p: Point, p1: Point, p2: Point): number {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return Math.hypot(p.x - p1.x, p.y - p1.y);
  return Math.abs(dy * p.x - dx * p.y + p2.x * p1.y - p2.y * p1.x) / len;
}

/**
 * Convert polygon points into smooth cubic Bezier nodes with Catmull-Rom style handles,
 * while accurately preserving sharp corners (strokes, serifs, turns) and flat edges.
 * @param closed When false, the point list is an open contour: the first node
 * only sees the next segment and the last node only the previous one, so the
 * ends get a single handle along their one real segment instead of a
 * wrap-around handle from the opposite end (M21/L8).
 */
export function pointsToBezierContourNodes(points: Point[], closed: boolean = true): BezierNode[] {
  let cleanPoints = points;
  if (cleanPoints.length >= 2) {
    const first = cleanPoints[0];
    const last = cleanPoints[cleanPoints.length - 1];
    if (first.x === last.x && first.y === last.y) {
      cleanPoints = cleanPoints.slice(0, -1);
    }
  }

  const n = cleanPoints.length;
  if (n === 0) return [];

  const nodes: BezierNode[] = [];
  const tension = 0.28; // Controlled tension for authentic typographic curves

  for (let i = 0; i < n; i++) {
    const curr = cleanPoints[i];
    const prev = closed || i > 0 ? cleanPoints[(i - 1 + n) % n] : null;
    const next = closed || i < n - 1 ? cleanPoints[(i + 1) % n] : null;

    if (!prev || !next) {
      // Open contour endpoint (or a lone point): only one adjacent segment
      // exists, so the end gets a single handle along it instead of a
      // wrap-around handle from the opposite end.
      const neighbour = prev ?? next;
      if (!neighbour) {
        nodes.push({ id: generateId(), x: Math.round(curr.x), y: Math.round(curr.y), type: 'corner', handleIn: null, handleOut: null });
        continue;
      }
      const dx = neighbour.x - curr.x;
      const dy = neighbour.y - curr.y;
      const segLen = Math.hypot(dx, dy);
      if (segLen === 0) {
        nodes.push({ id: generateId(), x: Math.round(curr.x), y: Math.round(curr.y), type: 'corner', handleIn: null, handleOut: null });
        continue;
      }
      const hLen = Math.min(segLen * tension, Math.min(segLen * 0.35, 90));
      const ux = dx / segLen;
      const uy = dy / segLen;
      // For the first node the neighbour is ahead (handleOut); for the
      // last node it is behind (handleIn).
      const isFirst = !prev;
      const handle = {
        x: Math.round(curr.x + ux * hLen),
        y: Math.round(curr.y + uy * hLen),
      };
      nodes.push({
        id: generateId(),
        x: Math.round(curr.x),
        y: Math.round(curr.y),
        type: 'smooth',
        handleIn: isFirst ? null : handle,
        handleOut: isFirst ? handle : null,
      });
      continue;
    }

    const v1x = curr.x - prev.x;
    const v1y = curr.y - prev.y;
    const len1 = Math.hypot(v1x, v1y);

    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const len2 = Math.hypot(v2x, v2y);

    if (len1 === 0 || len2 === 0) {
      nodes.push({ id: generateId(), x: Math.round(curr.x), y: Math.round(curr.y), type: 'corner', handleIn: null, handleOut: null });
      continue;
    }

    // Angle of deflection between incoming and outgoing segment
    const dot = (v1x * v2x + v1y * v2y) / (len1 * len2);
    const clampedDot = Math.max(-1, Math.min(1, dot));

    // Sharp corners (angle > 28° or dot < 0.88): MUST be crisp corner nodes without handles
    // This perfectly protects serifs, stroke turns, and orthogonal junctions (90°)
    if (clampedDot < 0.88) {
      nodes.push({
        id: generateId(),
        x: Math.round(curr.x),
        y: Math.round(curr.y),
        type: 'corner',
        handleIn: null,
        handleOut: null,
      });
      continue;
    }

    // Check if both segments are nearly collinear (straight line span)
    if (clampedDot > 0.998) {
      nodes.push({
        id: generateId(),
        x: Math.round(curr.x),
        y: Math.round(curr.y),
        type: 'corner',
        handleIn: null,
        handleOut: null,
      });
      continue;
    }

    // Tangent calculation with harmonic bisector weighting for curved spans
    const u1x = v1x / len1;
    const u1y = v1y / len1;
    const u2x = v2x / len2;
    const u2y = v2y / len2;

    let tanX = u1x + u2x;
    let tanY = u1y + u2y;
    let tanLen = Math.hypot(tanX, tanY);

    if (tanLen < 0.001) {
      tanX = -u1y;
      tanY = u1x;
      tanLen = 1;
    } else {
      tanX /= tanLen;
      tanY /= tanLen;
    }

    // Curvature damping for smooth, natural cubic transitions
    const cornerDamping = Math.max(0.1, (1 + clampedDot) * 0.5);
    const handleRatio = tension * cornerDamping;

    const maxInLen = Math.min(len1 * 0.35, 90);
    const maxOutLen = Math.min(len2 * 0.35, 90);
    const hInLen = Math.min(len1 * handleRatio, maxInLen);
    const hOutLen = Math.min(len2 * handleRatio, maxOutLen);

    nodes.push({
      id: generateId(),
      x: Math.round(curr.x),
      y: Math.round(curr.y),
      type: 'smooth',
      handleIn: {
        x: Math.round(curr.x - tanX * hInLen),
        y: Math.round(curr.y - tanY * hInLen),
      },
      handleOut: {
        x: Math.round(curr.x + tanX * hOutLen),
        y: Math.round(curr.y + tanY * hOutLen),
      },
    });
  }

  return nodes;
}
