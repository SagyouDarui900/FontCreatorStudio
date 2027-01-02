import { describe, it, expect } from 'vitest';
import { createCanvas, Path2D as CanvasPath2D } from '@napi-rs/canvas';
import {
  pixelGridToContours,
  rasterizeGlyphToPixelGrid,
  computePixelGridMapping,
  resamplePixelGrid,
  getBresenhamLine,
  getMidpointCircle,
  getPixelTriangle,
  getPixelDiamond,
  floodFill,
  normalizePixelDataValues,
  isPixelDataLengthValid,
  drawPixelDotShape,
  fitRectWithAspect,
} from './pixelFontUtils';
import { contoursToOpenTypePath } from './font/paths';

function signedAreaScreen(nodes: { x: number; y: number }[]): number {
  let area = 0;
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i];
    const b = nodes[(i + 1) % nodes.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
}

describe('pixelFontUtils', () => {
  it('converts top row (gy=0) to upper screen Y and higher OpenType font Y than bottom row', () => {
    const topGrid = new Uint8Array(4 * 4);
    topGrid[0] = 1; // top-left pixel (gy=0)

    const botGrid = new Uint8Array(4 * 4);
    botGrid[3 * 4 + 0] = 1; // bottom-left pixel (gy=3)

    const topContours = pixelGridToContours(topGrid, 4, 4, 1000, 800, -200, 1000, 'square', true);
    const botContours = pixelGridToContours(botGrid, 4, 4, 1000, 800, -200, 1000, 'square', true);

    expect(topContours).toHaveLength(1);
    expect(botContours).toHaveLength(1);

    const topScreenAvgY =
      topContours[0].nodes.reduce((sum, n) => sum + n.y, 0) / topContours[0].nodes.length;
    const botScreenAvgY =
      botContours[0].nodes.reduce((sum, n) => sum + n.y, 0) / botContours[0].nodes.length;

    // Screen coords: Y=0 is top, so top pixel has smaller screen Y
    expect(topScreenAvgY).toBeLessThan(botScreenAvgY);

    // OpenType font coords: FontY = baselineY - ScreenY, so top pixel has larger font Y
    const topPath = contoursToOpenTypePath(topContours, 800);
    const botPath = contoursToOpenTypePath(botContours, 800);
    const topBb = topPath.getBoundingBox();
    const botBb = botPath.getBoundingBox();

    expect(topBb.y1).toBeGreaterThan(botBb.y2);
  });

  it('produces exact 4-corner clockwise square contour for a single pixel without dropping start corner', () => {
    const grid = new Uint8Array(3 * 3);
    grid[1 * 3 + 1] = 1;

    const contours = pixelGridToContours(grid, 3, 3, 1000, 800, -200, 1000, 'square', true);
    expect(contours).toHaveLength(1);
    expect(contours[0].closed).toBe(true);
    expect(contours[0].nodes).toHaveLength(4);
    // In screen Y-down coordinates, clockwise outer loop has negative shoelace sum?
    // Wait: let's check signedAreaScreen((0,0)->(10,0)->(10,10)->(0,10)) = (0-0)+(100-0)+(0-0)+(0-0) > 0!
    expect(signedAreaScreen(contours[0].nodes)).toBeGreaterThan(0);
  });

  it('emits clockwise outer contour and counter-clockwise hole for a ring', () => {
    const grid = new Uint8Array([
      1, 1, 1,
      1, 0, 1,
      1, 1, 1,
    ]);

    const contours = pixelGridToContours(grid, 3, 3, 1000, 800, -200, 1000, 'square', true);
    expect(contours).toHaveLength(2);

    const areas = contours.map((c) => signedAreaScreen(c.nodes)).sort((a, b) => a - b);
    expect(areas[0]).toBeLessThan(0); // inner hole (CCW in screen space)
    expect(areas[1]).toBeGreaterThan(0); // outer loop (CW in screen space)
  });

  it('splits checkerboard diagonal pixels cleanly into 2 separate 4-node contours without figure-8 crossings', () => {
    const grid = new Uint8Array([
      1, 0,
      0, 1,
    ]);

    const contours = pixelGridToContours(grid, 2, 2, 1000, 800, -200, 1000, 'square', true);
    expect(contours).toHaveLength(2);
    for (const c of contours) {
      expect(c.nodes).toHaveLength(4);
      expect(signedAreaScreen(c.nodes)).toBeGreaterThan(0);
    }

    // Reverse diagonal (where outer loop visits saddle vertex before hole/corner)
    const gridRev = new Uint8Array([
      0, 1,
      1, 0,
    ]);
    const contoursRev = pixelGridToContours(gridRev, 2, 2, 1000, 800, -200, 1000, 'square', true);
    expect(contoursRev).toHaveLength(2);
    for (const c of contoursRev) {
      expect(c.nodes).toHaveLength(4);
      expect(signedAreaScreen(c.nodes)).toBeGreaterThan(0);
    }
  });

  it('generates closed clockwise contours for round, squircle, diamond, and unmerged square dot shapes', () => {
    const grid = new Uint8Array([1, 1, 0, 0]);

    for (const shape of ['round', 'squircle', 'diamond', 'square'] as const) {
      const contours = pixelGridToContours(grid, 2, 2, 1000, 800, -200, 1000, shape, false);
      expect(contours).toHaveLength(2);
      for (const c of contours) {
        expect(c.closed).toBe(true);
        expect(c.nodes.length).toBeGreaterThanOrEqual(4);
        expect(signedAreaScreen(c.nodes)).toBeGreaterThan(0);
      }
    }
  });

  it('resamples pixel grid cleanly with nearest-neighbor scaling', () => {
    const src = new Uint8Array([
      1, 0,
      0, 1,
    ]);
    const dst = resamplePixelGrid(src, 2, 2, 4, 4);
    expect(Array.from(dst)).toEqual([
      1, 1, 0, 0,
      1, 1, 0, 0,
      0, 0, 1, 1,
      0, 0, 1, 1,
    ]);
  });

  it('computes Bresenham line, Midpoint circle, and flood fill accurately', () => {
    const line = getBresenhamLine(0, 0, 3, 3);
    expect(line).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 2 },
      { x: 3, y: 3 },
    ]);

    const filledCircle = getMidpointCircle(5, 5, 2, true);
    expect(filledCircle.some((p) => p.x === 5 && p.y === 5)).toBe(true);

    const grid = new Uint8Array([
      0, 1, 0,
      1, 0, 1,
      0, 1, 0,
    ]);
    floodFill(grid, 3, 3, 1, 1, 0, 1);
    expect(grid[1 * 3 + 1]).toBe(1);
    expect(grid[0]).toBe(0);
  });

  it('keeps pixel cells square when advanceWidth differs from the em height', () => {
    const grid = new Uint8Array(2 * 2);
    grid[0] = 1;
    // advanceWidth 500 with em height 1000: cells must stay square.
    const contours = pixelGridToContours(grid, 2, 2, 1000, 800, -200, 500, 'square', true);
    expect(contours).toHaveLength(1);
    const xs = contours[0].nodes.map((n) => n.x);
    const ys = contours[0].nodes.map((n) => n.y);
    const w = Math.max(...xs) - Math.min(...xs);
    const h = Math.max(...ys) - Math.min(...ys);
    expect(w).toBe(h);
  });

  it('treats non-zero pixel values as filled in both merged and individual paths', () => {
    const grid = new Uint8Array([2, 0, 0, 0]);
    const merged = pixelGridToContours(grid, 2, 2, 1000, 800, -200, 1000, 'square', true);
    expect(merged).toHaveLength(1);
    const individual = pixelGridToContours(grid, 2, 2, 1000, 800, -200, 1000, 'round', false);
    expect(individual).toHaveLength(1);
  });

  it('normalizes pixel values to 0 or 1 and validates data length', () => {
    expect(normalizePixelDataValues([0, 1, 2, -1, NaN])).toEqual([0, 1, 1, 1, 0]);
    expect(isPixelDataLengthValid({ width: 2, height: 2, data: [1, 0, 0, 1] })).toBe(true);
    expect(isPixelDataLengthValid({ width: 2, height: 2, data: [1, 0, 0] })).toBe(false);
    expect(isPixelDataLengthValid({ width: 2, height: 2, data: [1, 0, 0, 1, 0] })).toBe(false);
  });
});

describe('M15 shared pixel grid mapping', () => {
  it('centres a square-cell grid for a narrow glyph', () => {
    // advanceWidth 500, em height 1000, 8x8 grid, 8% margins:
    // usableWidth 420, usableHeight 840, cell 52.5, originX 40, topY 290.
    const m = computePixelGridMapping(8, 8, 500, 800, -200);
    expect(m.cell).toBeCloseTo(52.5, 6);
    expect(m.originX).toBeCloseTo(40, 6);
    expect(m.topY).toBeCloseTo(290, 6);
    expect(m.usableWidth).toBeCloseTo(420, 6);
    expect(m.usableHeight).toBeCloseTo(840, 6);
  });

  it('pixelGridToContours places a cell exactly on the shared mapping', () => {
    const m = computePixelGridMapping(8, 8, 500, 800, -200);
    const grid = new Uint8Array(8 * 8);
    grid[3 * 8 + 2] = 1;
    const contours = pixelGridToContours(grid, 8, 8, 1000, 800, -200, 500, 'square', true);
    expect(contours).toHaveLength(1);
    const xs = contours[0].nodes.map((n) => n.x);
    const ys = contours[0].nodes.map((n) => n.y);
    // The edge-marching output rounds coordinates to integers, so
    // bounds agree with the mapping within 0.5 units.
    expect(Math.abs(Math.min(...xs) - (m.originX + 2 * m.cell))).toBeLessThanOrEqual(0.5);
    expect(Math.abs(Math.max(...xs) - (m.originX + 3 * m.cell))).toBeLessThanOrEqual(0.5);
    expect(Math.abs(Math.min(...ys) - (m.topY + 3 * m.cell))).toBeLessThanOrEqual(0.5);
    expect(Math.abs(Math.max(...ys) - (m.topY + 4 * m.cell))).toBeLessThanOrEqual(0.5);
  });

  it('grid -> contours -> grid round-trips the same pixels for a narrow glyph', () => {
    const prevDocument = (globalThis as Record<string, unknown>).document;
    const prevPath2D = (globalThis as Record<string, unknown>).Path2D;
    (globalThis as Record<string, unknown>).document = {
      createElement: (tag: string) => (tag === 'canvas' ? createCanvas(1, 1) : null),
    };
    (globalThis as Record<string, unknown>).Path2D = CanvasPath2D;
    try {
      const grid = new Uint8Array(8 * 8);
      // L shape plus an isolated pixel.
      for (let x = 1; x <= 4; x++) grid[1 * 8 + x] = 1;
      for (let y = 1; y <= 5; y++) grid[y * 8 + 1] = 1;
      grid[6 * 8 + 6] = 1;
      const contours = pixelGridToContours(grid, 8, 8, 1000, 800, -200, 500, 'square', true);
      const glyph = {
        unicode: 0x3042,
        char: 'あ',
        advanceWidth: 500,
        contours,
      } as Parameters<typeof rasterizeGlyphToPixelGrid>[0];
      const back = rasterizeGlyphToPixelGrid(glyph, 8, 8, 1000, 800, -200);
      expect(Array.from(back)).toEqual(Array.from(grid));
    } finally {
      if (prevDocument === undefined) delete (globalThis as Record<string, unknown>).document;
      else (globalThis as Record<string, unknown>).document = prevDocument;
      if (prevPath2D === undefined) delete (globalThis as Record<string, unknown>).Path2D;
      else (globalThis as Record<string, unknown>).Path2D = prevPath2D;
    }
  });
});

describe('Pixel font dotShape PNG helper & fitRectWithAspect', () => {
  it('draws distinct round and diamond dot shapes leaving outer corners transparent', () => {
    for (const shape of ['round', 'diamond', 'squircle'] as const) {
      const canvas = createCanvas(20, 20);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#000000';
      drawPixelDotShape(ctx as unknown as CanvasRenderingContext2D, 0, 0, 20, 20, shape);
      const data = ctx.getImageData(0, 0, 20, 20).data;
      // Top-left corner (0,0) must remain transparent, while center (10,10) is opaque
      expect(data[(0 * 20 + 0) * 4 + 3]).toBe(0);
      expect(data[(10 * 20 + 10) * 4 + 3]).toBeGreaterThan(200);
    }
  });

  it('fits non-square images inside a square container with centered aspect ratio', () => {
    const fitted = fitRectWithAspect(1000, 1000, 800, 400, 1);
    expect(fitted.w).toBeCloseTo(1000, 5);
    expect(fitted.h).toBeCloseTo(500, 5);
    expect(fitted.x).toBeCloseTo(0, 5);
    expect(fitted.y).toBeCloseTo(250, 5);
  });

  it('guards resamplePixelGrid against non-finite, negative, and fractional dimensions', () => {
    const src = new Uint8Array([1, 0, 0, 1]);
    expect(resamplePixelGrid(src, NaN, 2, 4, 4)).toHaveLength(0);
    expect(resamplePixelGrid(src, 2, 2, -2, 4)).toHaveLength(0);
    expect(resamplePixelGrid(src, 2, 2, Infinity, 4)).toHaveLength(0);
    const frac = resamplePixelGrid(src, 2.9, 2.1, 4.7, 4.2);
    expect(frac).toHaveLength(16);
    expect(Array.from(frac)).toEqual([
      1, 1, 0, 0,
      1, 1, 0, 0,
      0, 0, 1, 1,
      0, 0, 1, 1,
    ]);
  });

  it('guards getMidpointCircle against non-finite and fractional inputs', () => {
    expect(getMidpointCircle(NaN, 5, 2, true)).toEqual([]);
    expect(getMidpointCircle(5, Infinity, 2, false)).toEqual([]);
    expect(getMidpointCircle(5, 5, NaN, true)).toEqual([]);
    const pts = getMidpointCircle(5.4, 4.6, 2.2, true);
    expect(pts.length).toBeGreaterThan(0);
    expect(pts.every((p) => Number.isInteger(p.x) && Number.isInteger(p.y))).toBe(true);
    expect(pts.some((p) => p.x === 5 && p.y === 5)).toBe(true);
  });

  it('rasterizes pixel triangles and diamonds in outline, filled, and inverted forms', () => {
    expect(getPixelTriangle(NaN, 0, 4, 4, false)).toEqual([]);
    expect(getPixelDiamond(0, Infinity, 4, 4, false)).toEqual([]);

    const triOutline = getPixelTriangle(0, 0, 4, 4, false);
    const triFilled = getPixelTriangle(0, 0, 4, 4, true);
    expect(triFilled.length).toBeGreaterThan(triOutline.length);
    // Top apex (2, 0) and base corners (0, 4), (4, 4) are included
    expect(triOutline).toContainEqual({ x: 2, y: 0 });
    expect(triOutline).toContainEqual({ x: 0, y: 4 });
    expect(triOutline).toContainEqual({ x: 4, y: 4 });
    // Center point (2, 2) is inside filled triangle
    expect(triFilled).toContainEqual({ x: 2, y: 2 });

    // Upward drag produces inverted triangle with bottom apex (2, 4)
    const triInverted = getPixelTriangle(0, 4, 4, 0, false);
    expect(triInverted).toContainEqual({ x: 2, y: 4 });
    expect(triInverted).toContainEqual({ x: 0, y: 0 });
    expect(triInverted).toContainEqual({ x: 4, y: 0 });

    const diaOutline = getPixelDiamond(0, 0, 4, 4, false);
    const diaFilled = getPixelDiamond(0, 0, 4, 4, true);
    expect(diaFilled.length).toBeGreaterThan(diaOutline.length);
    expect(diaOutline).toContainEqual({ x: 2, y: 0 });
    expect(diaOutline).toContainEqual({ x: 4, y: 2 });
    expect(diaOutline).toContainEqual({ x: 2, y: 4 });
    expect(diaOutline).toContainEqual({ x: 0, y: 2 });
    expect(diaFilled).toContainEqual({ x: 2, y: 2 });
    expect(diaOutline).not.toContainEqual({ x: 2, y: 2 });
  });
});
