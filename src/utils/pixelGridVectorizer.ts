import type { PathContour, BezierNode, PixelDotShape } from '../types';
import { normalizePixelGrid } from './pixelGridOperations';

export interface PixelGridMapping {
  /** Usable area margins (screen coordinates). */
  marginX: number;
  marginY: number;
  /** Usable area size (screen coordinates). */
  usableWidth: number;
  usableHeight: number;
  /** Square cell size: one grid cell is cell x cell screen units. */
  cell: number;
  /** Screen coordinate of the top-left corner of grid cell (0, 0). */
  originX: number;
  topY: number;
}

/**
 * M15: the single shared mapping between a pixel grid and screen
 * coordinates, used by both pixelGridToContours and
 * rasterizeGlyphToPixelGrid. Both directions use square cells and
 * centre the grid in the usable area: the grid is scaled by one
 * cell size on both axes, so a dot stays square regardless of
 * advanceWidth, and a grid -> contours -> grid round trip returns
 * the same pixels.
 */
export function computePixelGridMapping(
  width: number,
  height: number,
  advanceWidth: number,
  ascender: number,
  descender: number,
  marginPercent: number = 0.08
): PixelGridMapping {
  const effectiveEm = Math.max(10, ascender - descender);
  const marginY = effectiveEm * marginPercent;
  const marginX = Math.max(10, advanceWidth) * marginPercent;

  const usableWidth = Math.max(10, advanceWidth - 2 * marginX);
  const usableHeight = Math.max(10, effectiveEm - 2 * marginY);

  // Square cells: use one cell size for both axes so a dot stays square
  // regardless of advanceWidth. The grid is centered in the usable area.
  const cell = Math.min(usableWidth / width, usableHeight / height);

  const originX = marginX + (usableWidth - cell * width) / 2;
  const topY = marginY + (usableHeight - cell * height) / 2;

  return { marginX, marginY, usableWidth, usableHeight, cell, originX, topY };
}

/**
 * Convert 2D Pixel Grid into Vector Path Contours (in editor Screen Coordinates: Y=0 top, Y=effectiveEm bottom).
 * Uses integer grid-vertex edge marching to merge adjacent pixels into optimal clockwise outer / CCW hole polygons.
 */
export function pixelGridToContours(
  grid: Uint8Array,
  width: number,
  height: number,
  _unitsPerEm: number = 1000,
  ascender: number = 800,
  descender: number = -200,
  advanceWidth: number = 1000,
  shape: PixelDotShape = 'square',
  mergeOptimized: boolean = true,
  marginPercent: number = 0.08
): PathContour[] {
  const contours: PathContour[] = [];

  if (width <= 0 || height <= 0 || !grid || grid.length === 0) return [];

  // Normalize 0/1 here so merged and individual-dot paths agree on
  // what counts as filled (any non-zero value is filled).
  grid = normalizePixelGrid(grid);

  // Square cells, centred in the usable area (see
  // computePixelGridMapping): one cell size for both axes so a dot
  // stays square regardless of advanceWidth.
  const { cell, originX, topY } = computePixelGridMapping(
    width,
    height,
    advanceWidth,
    ascender,
    descender,
    marginPercent
  );
  const cellW = cell;
  const cellH = cell;

  // Screen coordinates: y0 < y1 (top to bottom)
  const getCellBounds = (gx: number, gy: number) => {
    const x0 = originX + gx * cellW;
    const x1 = originX + (gx + 1) * cellW;
    const y0 = topY + gy * cellH;
    const y1 = topY + (gy + 1) * cellH;
    return { x0, x1, y0, y1 };
  };

  // If shape is round/squircle/diamond or merge is disabled, generate individual clockwise dot contours
  if (shape !== 'square' || !mergeOptimized) {
    let dotId = 0;
    for (let gy = 0; gy < height; gy++) {
      for (let gx = 0; gx < width; gx++) {
        if (grid[gy * width + gx] === 1) {
          const { x0, x1, y0, y1 } = getCellBounds(gx, gy);
          const cx = (x0 + x1) / 2;
          const cy = (y0 + y1) / 2;
          const r = Math.min(cellW, cellH) / 2;

          if (shape === 'round') {
            const kappa = 0.5522847498;
            const o = r * kappa;
            const id = dotId++;
            contours.push({
              id: `dot_${id}`,
              closed: true,
              nodes: [
                {
                  id: `d_${id}_0`,
                  x: cx,
                  y: cy - r,
                  type: 'smooth',
                  handleIn: { x: cx - o, y: cy - r },
                  handleOut: { x: cx + o, y: cy - r },
                },
                {
                  id: `d_${id}_1`,
                  x: cx + r,
                  y: cy,
                  type: 'smooth',
                  handleIn: { x: cx + r, y: cy - o },
                  handleOut: { x: cx + r, y: cy + o },
                },
                {
                  id: `d_${id}_2`,
                  x: cx,
                  y: cy + r,
                  type: 'smooth',
                  handleIn: { x: cx + o, y: cy + r },
                  handleOut: { x: cx - o, y: cy + r },
                },
                {
                  id: `d_${id}_3`,
                  x: cx - r,
                  y: cy,
                  type: 'smooth',
                  handleIn: { x: cx - r, y: cy + o },
                  handleOut: { x: cx - r, y: cy - o },
                },
              ],
            });
          } else if (shape === 'squircle') {
            const inset = Math.min(cellW, cellH) * 0.04;
            const sx0 = x0 + inset;
            const sx1 = x1 - inset;
            const sy0 = y0 + inset;
            const sy1 = y1 - inset;
            const cr = Math.min(sx1 - sx0, sy1 - sy0) * 0.28;
            const k = cr * 0.5522847498;
            const id = dotId++;
            contours.push({
              id: `dot_${id}`,
              closed: true,
              nodes: [
                { id: `d_${id}_0`, x: sx0 + cr, y: sy0, type: 'smooth', handleIn: { x: sx0 + cr - k, y: sy0 }, handleOut: null },
                { id: `d_${id}_1`, x: sx1 - cr, y: sy0, type: 'smooth', handleIn: null, handleOut: { x: sx1 - cr + k, y: sy0 } },
                { id: `d_${id}_2`, x: sx1, y: sy0 + cr, type: 'smooth', handleIn: { x: sx1, y: sy0 + cr - k }, handleOut: null },
                { id: `d_${id}_3`, x: sx1, y: sy1 - cr, type: 'smooth', handleIn: null, handleOut: { x: sx1, y: sy1 - cr + k } },
                { id: `d_${id}_4`, x: sx1 - cr, y: sy1, type: 'smooth', handleIn: { x: sx1 - cr + k, y: sy1 }, handleOut: null },
                { id: `d_${id}_5`, x: sx0 + cr, y: sy1, type: 'smooth', handleIn: null, handleOut: { x: sx0 + cr - k, y: sy1 } },
                { id: `d_${id}_6`, x: sx0, y: sy1 - cr, type: 'smooth', handleIn: { x: sx0, y: sy1 - cr + k }, handleOut: null },
                { id: `d_${id}_7`, x: sx0, y: sy0 + cr, type: 'smooth', handleIn: null, handleOut: { x: sx0, y: sy0 + cr - k } },
              ],
            });
          } else if (shape === 'diamond') {
            const id = dotId++;
            contours.push({
              id: `dot_${id}`,
              closed: true,
              nodes: [
                { id: `d_${id}_0`, x: cx, y: y0, type: 'corner' },
                { id: `d_${id}_1`, x: x1, y: cy, type: 'corner' },
                { id: `d_${id}_2`, x: cx, y: y1, type: 'corner' },
                { id: `d_${id}_3`, x: x0, y: cy, type: 'corner' },
              ],
            });
          } else {
            // Square (individual, clockwise in screen space)
            const id = dotId++;
            const rx0 = Math.round(x0);
            const rx1 = Math.round(x1);
            const ry0 = Math.round(y0);
            const ry1 = Math.round(y1);
            contours.push({
              id: `dot_${id}`,
              closed: true,
              nodes: [
                { id: `d_${id}_0`, x: rx0, y: ry0, type: 'corner' },
                { id: `d_${id}_1`, x: rx1, y: ry0, type: 'corner' },
                { id: `d_${id}_2`, x: rx1, y: ry1, type: 'corner' },
                { id: `d_${id}_3`, x: rx0, y: ry1, type: 'corner' },
              ],
            });
          }
        }
      }
    }
    return contours;
  }

  // Merged Square Contours using exact integer Grid-Vertex Edge Marching.
  // In screen coordinates (Y-down), keeping the filled pixel on the RIGHT side of each directed edge
  // produces Clockwise outer contours (signed area > 0) and Counter-Clockwise holes (signed area < 0).
  interface GridEdge {
    gx0: number;
    gy0: number;
    gx1: number;
    gy1: number;
  }
  const edges: GridEdge[] = [];

  const getPixel = (gx: number, gy: number) => {
    if (gx < 0 || gx >= width || gy < 0 || gy >= height) return 0;
    return grid[gy * width + gx] ? 1 : 0;
  };

  for (let gy = 0; gy < height; gy++) {
    for (let gx = 0; gx < width; gx++) {
      if (getPixel(gx, gy) === 1) {
        // Top edge: (gx, gy) -> (gx+1, gy)
        if (getPixel(gx, gy - 1) === 0) {
          edges.push({ gx0: gx, gy0: gy, gx1: gx + 1, gy1: gy });
        }
        // Right edge: (gx+1, gy) -> (gx+1, gy+1)
        if (getPixel(gx + 1, gy) === 0) {
          edges.push({ gx0: gx + 1, gy0: gy, gx1: gx + 1, gy1: gy + 1 });
        }
        // Bottom edge: (gx+1, gy+1) -> (gx, gy+1)
        if (getPixel(gx, gy + 1) === 0) {
          edges.push({ gx0: gx + 1, gy0: gy + 1, gx1: gx, gy1: gy + 1 });
        }
        // Left edge: (gx, gy+1) -> (gx, gy)
        if (getPixel(gx - 1, gy) === 0) {
          edges.push({ gx0: gx, gy0: gy + 1, gx1: gx, gy1: gy });
        }
      }
    }
  }

  if (edges.length === 0) return [];

  const edgeMap = new Map<string, GridEdge[]>();
  const vertexKey = (gx: number, gy: number) => `${gx},${gy}`;

  for (const e of edges) {
    const k = vertexKey(e.gx0, e.gy0);
    let list = edgeMap.get(k);
    if (!list) {
      list = [];
      edgeMap.set(k, list);
    }
    list.push(e);
  }

  const used = new Set<GridEdge>();
  let contourId = 0;

  for (const startEdge of edges) {
    if (used.has(startEdge)) continue;

    const startKey = vertexKey(startEdge.gx0, startEdge.gy0);
    const loopVertices: { gx: number; gy: number }[] = [{ gx: startEdge.gx0, gy: startEdge.gy0 }];
    used.add(startEdge);
    let curr = startEdge;

    while (true) {
      const nextKey = vertexKey(curr.gx1, curr.gy1);
      const candidates = edgeMap.get(nextKey) || [];
      const available = candidates.filter((cand) => !used.has(cand));

      // Include startEdge when back at startKey so we know whether the loop closes onto startEdge
      const turnChoices = nextKey === startKey ? [...available, startEdge] : available;

      if (turnChoices.length === 0) {
        break;
      }

      let nextEdge: GridEdge;
      if (turnChoices.length === 1) {
        nextEdge = turnChoices[0];
      } else {
        // At 4-way diagonal checkerboard vertices, turn as sharply RIGHT (clockwise in screen space)
        // as possible to hug the filled pixel on the right and prevent figure-8 crossings.
        const curDx = curr.gx1 - curr.gx0;
        const curDy = curr.gy1 - curr.gy0;
        let bestEdge = turnChoices[0];
        let maxTurn = -Infinity;

        for (const cand of turnChoices) {
          const candDx = cand.gx1 - cand.gx0;
          const candDy = cand.gy1 - cand.gy0;
          const cross = curDx * candDy - curDy * candDx;
          const dot = curDx * candDx + curDy * candDy;
          const angle = Math.atan2(cross, dot);
          if (angle > maxTurn) {
            maxTurn = angle;
            bestEdge = cand;
          }
        }
        nextEdge = bestEdge;
      }

      if (nextEdge === startEdge) {
        // Closed cleanly back onto startEdge without duplicating the starting vertex
        break;
      }

      loopVertices.push({ gx: curr.gx1, gy: curr.gy1 });
      used.add(nextEdge);
      curr = nextEdge;
    }

    if (loopVertices.length >= 3) {
      // Remove collinear intermediate vertices in exact integer grid space
      const simplified: { gx: number; gy: number }[] = [];
      const numPts = loopVertices.length;

      for (let j = 0; j < numPts; j++) {
        const prev = loopVertices[(j - 1 + numPts) % numPts];
        const v = loopVertices[j];
        const next = loopVertices[(j + 1) % numPts];

        const isHorizontal = prev.gy === v.gy && v.gy === next.gy;
        const isVertical = prev.gx === v.gx && v.gx === next.gx;

        if (!isHorizontal && !isVertical) {
          simplified.push(v);
        }
      }

      if (simplified.length >= 3) {
        const cId = contourId++;
        const nodes: BezierNode[] = simplified.map((v, idx) => ({
          id: `node_px_${cId}_${idx}`,
          x: Math.round(originX + v.gx * cellW),
          y: Math.round(topY + v.gy * cellH),
          type: 'corner',
        }));
        contours.push({
          id: `contour_px_${cId}`,
          nodes,
          closed: true,
        });
      }
    }
  }

  return contours;
}
