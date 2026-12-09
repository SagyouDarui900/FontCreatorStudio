// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  subtractEraserStrokeFromClosedContours,
  computeEraserBitmapScale,
  ERASER_MAX_CANVAS_EDGE,
  ERASER_MAX_CANVAS_AREA,
} from './eraser';
import { PathContour } from '../../types';

describe('computeEraserBitmapScale canvas limits (1-2)', () => {
  const canvasSize = (w: number, h: number) => {
    const scale = computeEraserBitmapScale(w, h);
    return {
      scale,
      canvasW: Math.max(32, Math.round(w * scale)),
      canvasH: Math.max(32, Math.round(h * scale)),
    };
  };

  it('keeps the old 2.0x scale for a normal 1000upm glyph (w ~= 1080)', () => {
    const { scale, canvasW, canvasH } = canvasSize(1080, 1080);
    expect(scale).toBe(2.0);
    expect(canvasW).toBe(2160);
    expect(canvasH).toBe(2160);
  });

  it('caps the scale for a 2048upm full-width glyph (w ~= 2128) so the canvas fits 4096px / 16,777,216px', () => {
    const { scale, canvasW, canvasH } = canvasSize(2128, 2128);
    expect(scale).toBeLessThan(2.0);
    expect(canvasW).toBeLessThanOrEqual(ERASER_MAX_CANVAS_EDGE);
    expect(canvasH).toBeLessThanOrEqual(ERASER_MAX_CANVAS_EDGE);
    expect(canvasW * canvasH).toBeLessThanOrEqual(ERASER_MAX_CANVAS_AREA);
  });

  it('keeps small glyphs at the old 4.0x supersampling', () => {
    expect(computeEraserBitmapScale(200, 200)).toBe(4.0);
  });

  it('caps wide and tall glyphs on the long edge', () => {
    const wide = canvasSize(5000, 500);
    expect(wide.canvasW).toBeLessThanOrEqual(ERASER_MAX_CANVAS_EDGE);
    expect(wide.canvasW * wide.canvasH).toBeLessThanOrEqual(ERASER_MAX_CANVAS_AREA);
    const tall = canvasSize(500, 5000);
    expect(tall.canvasH).toBeLessThanOrEqual(ERASER_MAX_CANVAS_EDGE);
    expect(tall.canvasW * tall.canvasH).toBeLessThanOrEqual(ERASER_MAX_CANVAS_AREA);
  });

  it('never exceeds the edge or area limit for a range of glyph sizes', () => {
    const sizes: Array<[number, number]> = [
      [32, 32],
      [100, 2000],
      [2000, 100],
      [2128, 2128],
      [3000, 3000],
      [5000, 5000],
      [10000, 100],
      [100, 10000],
      [4096, 4096],
      [8192, 2048],
    ];
    for (const [w, h] of sizes) {
      const { canvasW, canvasH } = canvasSize(w, h);
      expect(canvasW).toBeLessThanOrEqual(ERASER_MAX_CANVAS_EDGE);
      expect(canvasH).toBeLessThanOrEqual(ERASER_MAX_CANVAS_EDGE);
      expect(canvasW * canvasH).toBeLessThanOrEqual(ERASER_MAX_CANVAS_AREA);
    }
  });
});

describe('subtractEraserStrokeFromClosedContours blank-readback guard (1-2)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const rect: PathContour = {
    id: 'r1',
    closed: true,
    nodes: [
      { id: 'n1', x: 100, y: 100, type: 'corner' },
      { id: 'n2', x: 300, y: 100, type: 'corner' },
      { id: 'n3', x: 300, y: 300, type: 'corner' },
      { id: 'n4', x: 100, y: 300, type: 'corner' },
    ],
  };

  // Minimal mock 2D context: fill(Path2D) paints the [100,300]x[100,300]
  // black square, arc fills paint white circles. When `blankReadback`
  // is true, getImageData always returns all-white pixels, simulating
  // a canvas that failed to back its bitmap (e.g. over-limit Safari).
  const setupMockCanvas = (blankReadback: boolean) => {
    let currentWidth = 0;
    let currentHeight = 0;
    let scaleVal = 1;
    let translateX = 0;
    let translateY = 0;
    let fillColor = '#ffffff';
    let buffer = new Uint8ClampedArray(0);
    let currentArc: { x: number; y: number; r: number } | null = null;

    class MockPath2D {
      d: string;
      constructor(d: string = '') {
        this.d = d;
      }
    }
    vi.stubGlobal('Path2D', MockPath2D);

    const setPixel = (px: number, py: number, val: number) => {
      if (px < 0 || px >= currentWidth || py < 0 || py >= currentHeight) return;
      const idx = (py * currentWidth + px) * 4;
      buffer[idx] = val;
      buffer[idx + 1] = val;
      buffer[idx + 2] = val;
      buffer[idx + 3] = 255;
    };

    const mockCtx = {
      set fillStyle(v: string) {
        fillColor = v;
      },
      get fillStyle() {
        return fillColor;
      },
      strokeStyle: '#ffffff',
      lineWidth: 1,
      lineCap: 'round',
      lineJoin: 'round',
      fillRect(_x: number, _y: number, w: number, h: number) {
        buffer = new Uint8ClampedArray(w * h * 4);
        buffer.fill(255);
      },
      scale(sx: number) {
        scaleVal = sx;
      },
      translate(tx: number, ty: number) {
        translateX = tx;
        translateY = ty;
      },
      beginPath() {
        currentArc = null;
      },
      moveTo() {},
      lineTo() {},
      stroke() {},
      arc(cx: number, cy: number, r: number) {
        currentArc = { x: cx, y: cy, r };
      },
      fill(arg?: unknown) {
        if (arg instanceof MockPath2D) {
          const x0 = Math.round((100 + translateX) * scaleVal);
          const y0 = Math.round((100 + translateY) * scaleVal);
          const x1 = Math.round((300 + translateX) * scaleVal);
          const y1 = Math.round((300 + translateY) * scaleVal);
          for (let py = y0; py < y1; py++) {
            for (let px = x0; px < x1; px++) {
              setPixel(px, py, 0);
            }
          }
          return;
        }
        if (currentArc) {
          const cx = (currentArc.x + translateX) * scaleVal;
          const cy = (currentArc.y + translateY) * scaleVal;
          const r = currentArc.r * scaleVal;
          const minPx = Math.floor(cx - r);
          const maxPx = Math.ceil(cx + r);
          const minPy = Math.floor(cy - r);
          const maxPy = Math.ceil(cy + r);
          const color = fillColor === '#000000' ? 0 : 255;
          for (let py = minPy; py <= maxPy; py++) {
            for (let px = minPx; px <= maxPx; px++) {
              if ((px - cx) * (px - cx) + (py - cy) * (py - cy) <= r * r) {
                setPixel(px, py, color);
              }
            }
          }
        }
      },
      getImageData() {
        if (blankReadback) {
          return { data: new Uint8ClampedArray(currentWidth * currentHeight * 4).fill(255) };
        }
        return { data: buffer };
      },
    };

    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      if (tagName === 'canvas') {
        return {
          set width(w: number) {
            currentWidth = w;
          },
          get width() {
            return currentWidth;
          },
          set height(h: number) {
            currentHeight = h;
          },
          get height() {
            return currentHeight;
          },
          getContext: () => mockCtx,
        } as unknown as HTMLCanvasElement;
      }
      return origCreateElement(tagName);
    });
  };

  it('returns the original contours when the canvas reads back blank (failed canvas), instead of deleting the glyph', () => {
    setupMockCanvas(true);
    // The eraser covers the whole rectangle; with a blank readback the
    // old code returned [] and the glyph was lost.
    const result = subtractEraserStrokeFromClosedContours([rect], [{ x: 200, y: 200 }], 300);
    expect(result).toEqual([rect]);
  });

  it('still returns [] for a legitimate full erase when the canvas drew the glyph', () => {
    setupMockCanvas(false);
    const result = subtractEraserStrokeFromClosedContours([rect], [{ x: 200, y: 200 }], 300);
    expect(result).toEqual([]);
  });
});
