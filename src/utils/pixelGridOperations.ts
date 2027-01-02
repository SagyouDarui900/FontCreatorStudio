import type { Point } from '../types';

/**
 * Resample pixel grid from source dimensions (srcW, srcH) to destination dimensions (dstW, dstH)
 * using nearest-neighbor interpolation.
 */
export function resamplePixelGrid(
  sourceGrid: Uint8Array | number[],
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number
): Uint8Array {
  if (
    !Number.isFinite(srcW) ||
    !Number.isFinite(srcH) ||
    !Number.isFinite(dstW) ||
    !Number.isFinite(dstH)
  ) {
    return new Uint8Array(0);
  }
  const sW = Math.floor(srcW);
  const sH = Math.floor(srcH);
  const dW = Math.floor(dstW);
  const dH = Math.floor(dstH);
  if (dW <= 0 || dH <= 0) {
    return new Uint8Array(0);
  }
  const result = new Uint8Array(dW * dH);
  if (sW <= 0 || sH <= 0 || !sourceGrid || sourceGrid.length === 0) {
    return result;
  }

  for (let dy = 0; dy < dH; dy++) {
    const sy = Math.min(sH - 1, Math.floor((dy / dH) * sH));
    for (let dx = 0; dx < dW; dx++) {
      const sx = Math.min(sW - 1, Math.floor((dx / dW) * sW));
      const srcIdx = sy * sW + sx;
      if (srcIdx < sourceGrid.length) {
        result[dy * dW + dx] = sourceGrid[srcIdx] ? 1 : 0;
      }
    }
  }
  return result;
}

/**
 * Normalize pixel data values to 0 or 1. Values other than 0 are treated
 * as filled, so every processing path (merged contours, individual dots,
 * preview, validation) sees the same binary grid.
 */
export function normalizePixelDataValues(
  data: ArrayLike<number> | undefined | null
): number[] {
  if (!data) return [];
  const out: number[] = new Array(data.length);
  for (let i = 0; i < data.length; i++) {
    const v = data[i];
    out[i] = typeof v === 'number' && Number.isFinite(v) && v !== 0 ? 1 : 0;
  }
  return out;
}

export function normalizePixelGrid(
  data: ArrayLike<number> | undefined | null
): Uint8Array<ArrayBuffer> {
  return new Uint8Array(normalizePixelDataValues(data));
}

/**
 * Check that pixel data has a positive width and height and that the data
 * length matches width * height.
 */
export function isPixelDataLengthValid(p: {
  width?: unknown;
  height?: unknown;
  data?: unknown;
}): boolean {
  return (
    typeof p.width === 'number' &&
    Number.isFinite(p.width) &&
    p.width > 0 &&
    typeof p.height === 'number' &&
    Number.isFinite(p.height) &&
    p.height > 0 &&
    Array.isArray(p.data) &&
    p.data.length === p.width * p.height
  );
}

/**
 * Bresenham Line Drawing Algorithm
 */
export function getBresenhamLine(x0: number, y0: number, x1: number, y1: number): Point[] {
  if (
    !Number.isFinite(x0) ||
    !Number.isFinite(y0) ||
    !Number.isFinite(x1) ||
    !Number.isFinite(y1)
  ) {
    return [];
  }
  const ix0 = Math.round(x0);
  const iy0 = Math.round(y0);
  const ix1 = Math.round(x1);
  const iy1 = Math.round(y1);

  const points: Point[] = [];
  const dx = Math.abs(ix1 - ix0);
  const dy = Math.abs(iy1 - iy0);
  const sx = ix0 < ix1 ? 1 : -1;
  const sy = iy0 < iy1 ? 1 : -1;
  let err = dx - dy;

  let cx = ix0;
  let cy = iy0;
  const maxSteps = dx + dy + 2;

  for (let step = 0; step < maxSteps; step++) {
    points.push({ x: cx, y: cy });
    if (cx === ix1 && cy === iy1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      cx += sx;
    }
    if (e2 < dx) {
      err += dx;
      cy += sy;
    }
  }
  return points;
}

/**
 * Midpoint Circle Drawing Algorithm
 */
export function getMidpointCircle(
  cx: number,
  cy: number,
  radius: number,
  filled: boolean = false
): Point[] {
  if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(radius)) {
    return [];
  }
  const icx = Math.round(cx);
  const icy = Math.round(cy);
  const ir = Math.round(radius);

  const points: Point[] = [];
  const visited = new Set<string>();

  const addPt = (x: number, y: number) => {
    const key = `${x},${y}`;
    if (!visited.has(key)) {
      visited.add(key);
      points.push({ x, y });
    }
  };

  if (ir <= 0) {
    addPt(icx, icy);
    return points;
  }

  let x = ir;
  let y = 0;
  let p = 1 - ir;

  const plotSymmetric = (px: number, py: number) => {
    if (filled) {
      for (let ix = icx - px; ix <= icx + px; ix++) {
        addPt(ix, icy + py);
        addPt(ix, icy - py);
      }
      for (let ix = icx - py; ix <= icx + py; ix++) {
        addPt(ix, icy + px);
        addPt(ix, icy - px);
      }
    } else {
      addPt(icx + px, icy + py);
      addPt(icx - px, icy + py);
      addPt(icx + px, icy - py);
      addPt(icx - px, icy - py);
      addPt(icx + py, icy + px);
      addPt(icx - py, icy + px);
      addPt(icx + py, icy - px);
      addPt(icx - py, icy - px);
    }
  };

  plotSymmetric(x, y);

  while (x > y) {
    y++;
    if (p <= 0) {
      p += 2 * y + 1;
    } else {
      x--;
      p += 2 * (y - x) + 1;
    }
    if (x < y) break;
    plotSymmetric(x, y);
  }

  return points;
}

/**
 * Pixel Triangle rasterizer (bounding-box drag; dragging upward draws an inverted triangle)
 */
export function getPixelTriangle(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  filled: boolean = false
): Point[] {
  if (
    !Number.isFinite(x0) ||
    !Number.isFinite(y0) ||
    !Number.isFinite(x1) ||
    !Number.isFinite(y1)
  ) {
    return [];
  }
  const ix0 = Math.round(x0);
  const iy0 = Math.round(y0);
  const ix1 = Math.round(x1);
  const iy1 = Math.round(y1);
  const minX = Math.min(ix0, ix1);
  const maxX = Math.max(ix0, ix1);
  const minY = Math.min(iy0, iy1);
  const maxY = Math.max(iy0, iy1);
  const inverted = iy1 < iy0;
  const apexX = Math.round((minX + maxX) / 2);

  const p0: Point = inverted ? { x: minX, y: minY } : { x: apexX, y: minY };
  const p1: Point = inverted ? { x: maxX, y: minY } : { x: maxX, y: maxY };
  const p2: Point = inverted ? { x: apexX, y: maxY } : { x: minX, y: maxY };

  const points: Point[] = [];
  const visited = new Set<string>();
  const addPt = (x: number, y: number) => {
    const key = `${x},${y}`;
    if (!visited.has(key)) {
      visited.add(key);
      points.push({ x, y });
    }
  };

  for (const [a, b] of [[p0, p1], [p1, p2], [p2, p0]] as const) {
    for (const pt of getBresenhamLine(a.x, a.y, b.x, b.y)) {
      addPt(pt.x, pt.y);
    }
  }

  if (filled && maxY > minY && maxX > minX) {
    const rowBounds = new Map<number, { min: number; max: number }>();
    for (const pt of points) {
      const cur = rowBounds.get(pt.y);
      if (!cur) {
        rowBounds.set(pt.y, { min: pt.x, max: pt.x });
      } else {
        if (pt.x < cur.min) cur.min = pt.x;
        if (pt.x > cur.max) cur.max = pt.x;
      }
    }
    for (const [y, { min, max }] of rowBounds.entries()) {
      for (let x = min; x <= max; x++) {
        addPt(x, y);
      }
    }
  }

  return points;
}

/**
 * Pixel Diamond rasterizer
 */
export function getPixelDiamond(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  filled: boolean = false
): Point[] {
  if (
    !Number.isFinite(x0) ||
    !Number.isFinite(y0) ||
    !Number.isFinite(x1) ||
    !Number.isFinite(y1)
  ) {
    return [];
  }
  const ix0 = Math.round(x0);
  const iy0 = Math.round(y0);
  const ix1 = Math.round(x1);
  const iy1 = Math.round(y1);
  const minX = Math.min(ix0, ix1);
  const maxX = Math.max(ix0, ix1);
  const minY = Math.min(iy0, iy1);
  const maxY = Math.max(iy0, iy1);
  const cx = Math.round((minX + maxX) / 2);
  const cy = Math.round((minY + maxY) / 2);

  const top: Point = { x: cx, y: minY };
  const right: Point = { x: maxX, y: cy };
  const bottom: Point = { x: cx, y: maxY };
  const left: Point = { x: minX, y: cy };

  const points: Point[] = [];
  const visited = new Set<string>();
  const addPt = (x: number, y: number) => {
    const key = `${x},${y}`;
    if (!visited.has(key)) {
      visited.add(key);
      points.push({ x, y });
    }
  };

  for (const [a, b] of [[top, right], [right, bottom], [bottom, left], [left, top]] as const) {
    for (const pt of getBresenhamLine(a.x, a.y, b.x, b.y)) {
      addPt(pt.x, pt.y);
    }
  }

  if (filled && maxY > minY && maxX > minX) {
    const rowBounds = new Map<number, { min: number; max: number }>();
    for (const pt of points) {
      const cur = rowBounds.get(pt.y);
      if (!cur) {
        rowBounds.set(pt.y, { min: pt.x, max: pt.x });
      } else {
        if (pt.x < cur.min) cur.min = pt.x;
        if (pt.x > cur.max) cur.max = pt.x;
      }
    }
    for (const [y, { min, max }] of rowBounds.entries()) {
      for (let x = min; x <= max; x++) {
        addPt(x, y);
      }
    }
  }

  return points;
}

/**
 * Flood fill algorithm for bucket tool
 */
export function floodFill(
  grid: Uint8Array,
  width: number,
  height: number,
  startX: number,
  startY: number,
  targetVal: number,
  fillVal: number
): void {
  if (targetVal === fillVal) return;
  if (startX < 0 || startX >= width || startY < 0 || startY >= height) return;

  const startIndex = startY * width + startX;
  if (grid[startIndex] !== targetVal) return;

  const queue: [number, number][] = [[startX, startY]];
  grid[startIndex] = fillVal;

  while (queue.length > 0) {
    const [cx, cy] = queue.pop()!;
    const neighbors: [number, number][] = [
      [cx + 1, cy],
      [cx - 1, cy],
      [cx, cy + 1],
      [cx, cy - 1],
    ];

    for (const [nx, ny] of neighbors) {
      if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
        const nIndex = ny * width + nx;
        if (grid[nIndex] === targetVal) {
          grid[nIndex] = fillVal;
          queue.push([nx, ny]);
        }
      }
    }
  }
}
