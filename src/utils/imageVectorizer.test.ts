import { describe, it, expect, vi, afterEach } from 'vitest';
import { traceClosedBoundaryLoops, pointsToBezierContourNodes, vectorizeImage } from './imageVectorizer';
import { Point } from '../types';

describe('traceClosedBoundaryLoops (M22)', () => {
  // Packed vertex ids: y * (canvasW + 1) + x, canvasW is 20 here.
  const v = (x: number, y: number) => y * 21 + x;

  it('keeps loops that return to their start point and drops walks that dead-end', () => {
    const edgeMap = new Map<number, number[]>();
    // Dead-end walk: (0,0) -> (1,0) -> (2,0), then no outgoing edge.
    // Before the fix this was adopted as a closed contour and its start
    // and end were joined by a spurious straight edge.
    edgeMap.set(v(0, 0), [v(1, 0)]);
    edgeMap.set(v(1, 0), [v(2, 0)]);
    // Closed square loop
    edgeMap.set(v(10, 10), [v(11, 10)]);
    edgeMap.set(v(11, 10), [v(11, 11)]);
    edgeMap.set(v(11, 11), [v(10, 11)]);
    edgeMap.set(v(10, 11), [v(10, 10)]);

    const loops = traceClosedBoundaryLoops(edgeMap, 20, 20, 2);
    expect(loops).toHaveLength(1);
    expect(loops[0][0]).toEqual({ x: 10, y: 10 });
    expect(loops[0][loops[0].length - 1]).toEqual({ x: 10, y: 10 });
  });

  it('drops short closed loops below minArea', () => {
    const edgeMap = new Map<number, number[]>();
    edgeMap.set(v(5, 5), [v(6, 5)]);
    edgeMap.set(v(6, 5), [v(5, 5)]);

    const loops = traceClosedBoundaryLoops(edgeMap, 20, 20, 8);
    expect(loops).toHaveLength(0);
  });

  it('traces a loop through the origin vertex id 0', () => {
    // Packed id 0 is a valid vertex (0,0); it must not be treated as
    // "no edge" by any falsy check on the id.
    const edgeMap = new Map<number, number[]>();
    edgeMap.set(v(0, 0), [v(1, 0)]);
    edgeMap.set(v(1, 0), [v(1, 1)]);
    edgeMap.set(v(1, 1), [v(0, 1)]);
    edgeMap.set(v(0, 1), [v(0, 0)]);

    const loops = traceClosedBoundaryLoops(edgeMap, 20, 20, 2);
    expect(loops).toHaveLength(1);
    expect(loops[0][0]).toEqual({ x: 0, y: 0 });
    expect(loops[0][loops[0].length - 1]).toEqual({ x: 0, y: 0 });
  });
});

describe('pointsToBezierContourNodes with open contours (M21)', () => {
  it('gives open contour ends a single handle along their one real segment', () => {
    // 9 points on a half-circle arc, 22.5 degrees apart
    const pts: Point[] = [];
    for (let k = 0; k <= 8; k++) {
      const a = Math.PI - (k * Math.PI) / 8;
      pts.push({ x: Math.round(100 + 100 * Math.cos(a)), y: Math.round(100 - 100 * Math.sin(a)) });
    }

    const nodes = pointsToBezierContourNodes(pts, false);
    expect(nodes).toHaveLength(9);
    // First node: only the outgoing segment exists
    expect(nodes[0].handleIn).toBeNull();
    expect(nodes[0].handleOut).not.toBeNull();
    // Last node: only the incoming segment exists
    expect(nodes[8].handleOut).toBeNull();
    expect(nodes[8].handleIn).not.toBeNull();
    // Interior nodes on the arc get smooth handles
    const smoothInterior = nodes.slice(1, 8).filter((n) => n.type === 'smooth');
    expect(smoothInterior.length).toBeGreaterThan(0);
  });

  it('keeps the closed default behaviour (wrap-around neighbours)', () => {
    const pts: Point[] = [];
    for (let k = 0; k <= 8; k++) {
      const a = Math.PI - (k * Math.PI) / 8;
      pts.push({ x: Math.round(100 + 100 * Math.cos(a)), y: Math.round(100 - 100 * Math.sin(a)) });
    }

    const nodes = pointsToBezierContourNodes(pts);
    expect(nodes).toHaveLength(9);
  });
});

describe('vectorizeImage viewBox follows unitsPerEm', () => {
  // The test environment is node, so document/canvas are stubbed: the
  // source canvas hands vectorizeImage a fixed 2D context whose
  // getImageData returns a dark square on a white background.
  const size = 20;
  const block = 8;
  const blockStart = 6;

  const makeImageData = (dark: boolean) => {
    const data = new Uint8ClampedArray(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const isDark =
          dark && x >= blockStart && x < blockStart + block && y >= blockStart && y < blockStart + block;
        const v = isDark ? 0 : 255;
        data[i] = v;
        data[i + 1] = v;
        data[i + 2] = v;
        data[i + 3] = 255;
      }
    }
    return { data, width: size, height: size };
  };

  const runWithImage = async (dark: boolean, options?: { unitsPerEm?: number }) => {
    const stubCtx = {
      drawImage: vi.fn(),
      getImageData: vi.fn(() => makeImageData(dark)),
    };
    const docCanvas = { width: 0, height: 0, getContext: () => stubCtx };
    vi.stubGlobal('document', { createElement: vi.fn(() => docCanvas) });
    const sourceCanvas = {
      width: size,
      height: size,
      getContext: () => stubCtx,
    } as unknown as HTMLCanvasElement;
    return vectorizeImage(sourceCanvas, options);
  };

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('uses viewBox 0 0 1000 1000 and fits contours into the 1000 EM box by default', async () => {
    const result = await runWithImage(true);
    expect(result.svgString).toContain('viewBox="0 0 1000 1000"');
    expect(result.contours.length).toBeGreaterThan(0);
    for (const contour of result.contours) {
      for (const node of contour.nodes) {
        expect(node.x).toBeGreaterThanOrEqual(0);
        expect(node.x).toBeLessThanOrEqual(1000);
        expect(node.y).toBeGreaterThanOrEqual(0);
        expect(node.y).toBeLessThanOrEqual(1000);
      }
    }
  });

  it('uses viewBox 0 0 2048 2048 and fits contours into the 2048 EM box for unitsPerEm 2048', async () => {
    const result = await runWithImage(true, { unitsPerEm: 2048 });
    expect(result.svgString).toContain('viewBox="0 0 2048 2048"');
    expect(result.contours.length).toBeGreaterThan(0);
    let maxCoord = 0;
    for (const contour of result.contours) {
      for (const node of contour.nodes) {
        expect(node.x).toBeGreaterThanOrEqual(0);
        expect(node.x).toBeLessThanOrEqual(2048);
        expect(node.y).toBeGreaterThanOrEqual(0);
        expect(node.y).toBeLessThanOrEqual(2048);
        maxCoord = Math.max(maxCoord, node.x, node.y);
      }
    }
    // The fit itself scales with unitsPerEm: coordinates extend past 1000
    // instead of staying inside the old 1000 box.
    expect(maxCoord).toBeGreaterThan(1000);
  });

  it('uses the unitsPerEm viewBox for the empty SVG when no contour is found', async () => {
    const result = await runWithImage(false, { unitsPerEm: 2048 });
    expect(result.contours).toHaveLength(0);
    expect(result.svgString).toBe(
      '<svg viewBox="0 0 2048 2048" xmlns="http://www.w3.org/2000/svg"></svg>'
    );
  });
});

describe('vectorizeImage input guards (3-1)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('throws instead of calling getImageData(0, 0, 0, 0) for a 0-size source canvas', async () => {
    const stubCtx = {
      drawImage: vi.fn(),
      getImageData: vi.fn(() => {
        throw new Error('IndexSizeError');
      }),
    };
    const docCanvas = { width: 0, height: 0, getContext: () => stubCtx };
    vi.stubGlobal('document', { createElement: vi.fn(() => docCanvas) });
    const sourceCanvas = {
      width: 0,
      height: 0,
      getContext: () => stubCtx,
    } as unknown as HTMLCanvasElement;
    await expect(vectorizeImage(sourceCanvas)).rejects.toThrow(/0/);
    expect(stubCtx.getImageData).not.toHaveBeenCalled();
  });

  it('throws for an HTMLImageElement that has not finished loading', async () => {
    const img = {
      complete: false,
      naturalWidth: 100,
      naturalHeight: 100,
    } as unknown as HTMLImageElement;
    await expect(vectorizeImage(img)).rejects.toThrow();
  });

  it('throws for a loaded HTMLImageElement with zero natural size (broken image)', async () => {
    const img = {
      complete: true,
      naturalWidth: 0,
      naturalHeight: 0,
    } as unknown as HTMLImageElement;
    await expect(vectorizeImage(img)).rejects.toThrow();
  });
});

describe('imageVectorizer regression fixes', () => {
  const v = (x: number, y: number) => y * 21 + x;

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('splits a 4-way diagonal checkerboard vertex into two 5-point loops instead of a figure-8', () => {
    const edgeMap = new Map<number, number[]>();
    // Square 1: (0,0)-(1,1)
    edgeMap.set(v(0, 0), [v(1, 0)]);
    edgeMap.set(v(1, 0), [v(1, 1)]);
    edgeMap.set(v(1, 1), [v(0, 1), v(2, 1)]);
    edgeMap.set(v(0, 1), [v(0, 0)]);
    // Square 2: (1,1)-(2,2)
    edgeMap.set(v(2, 1), [v(2, 2)]);
    edgeMap.set(v(2, 2), [v(1, 2)]);
    edgeMap.set(v(1, 2), [v(1, 1)]);

    const loops = traceClosedBoundaryLoops(edgeMap, 20, 20, 2);
    expect(loops).toHaveLength(2);
    for (const loop of loops) {
      expect(loop).toHaveLength(5);
      expect(loop[0]).toEqual(loop[loop.length - 1]);
    }
  });

  it('composites semi-transparent dark pixels onto white before thresholding', async () => {
    const size = 10;
    const data = new Uint8ClampedArray(size * size * 4);
    for (let i = 0; i < data.length; i += 4) {
      // rgba(0, 0, 0, 100) over white -> luminance ~155 > default threshold 128
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
      data[i + 3] = 100;
    }
    const stubCtx = {
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({ data, width: size, height: size })),
    };
    const docCanvas = { width: 0, height: 0, getContext: () => stubCtx };
    vi.stubGlobal('document', { createElement: vi.fn(() => docCanvas) });
    const sourceCanvas = {
      width: size,
      height: size,
      getContext: () => stubCtx,
    } as unknown as HTMLCanvasElement;

    const result = await vectorizeImage(sourceCanvas, { threshold: 128 });
    expect(result.contours).toHaveLength(0);
  });

  it('returns fitMapping matching the full source canvas rect mapped into EM coordinates', async () => {
    const size = 20;
    const data = new Uint8ClampedArray(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const isDark = x >= 6 && x < 14 && y >= 6 && y < 14;
        const c = isDark ? 0 : 255;
        data[i] = c;
        data[i + 1] = c;
        data[i + 2] = c;
        data[i + 3] = 255;
      }
    }
    const stubCtx = {
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({ data, width: size, height: size })),
    };
    const docCanvas = { width: 0, height: 0, getContext: () => stubCtx };
    vi.stubGlobal('document', { createElement: vi.fn(() => docCanvas) });
    const sourceCanvas = {
      width: size,
      height: size,
      getContext: () => stubCtx,
    } as unknown as HTMLCanvasElement;

    const tightResult = await vectorizeImage(sourceCanvas, { unitsPerEm: 1000 });
    expect(tightResult.fitMapping).toBeDefined();
    expect(tightResult.fitMapping!.imageWidth).toBeCloseTo(tightResult.fitMapping!.imageHeight, 3);
    expect(tightResult.fitMapping!.imageWidth).toBeGreaterThan(0);
    expect(tightResult.fitMapping!.imageX).toBeCloseTo(
      (1000 - tightResult.fitMapping!.imageWidth) / 2,
      1
    );
    expect(tightResult.fitMapping!.imageY).toBeCloseTo(
      (1000 - tightResult.fitMapping!.imageHeight) / 2,
      1
    );

    const rectResult = await vectorizeImage(sourceCanvas, {
      unitsPerEm: 1000,
      fitCanvasRect: { x: 100, y: 120, width: 800, height: 600 },
    });
    expect(rectResult.fitMapping).toEqual({
      imageX: 100,
      imageY: 120,
      imageWidth: 800,
      imageHeight: 600,
    });
  });

  it('rdpSimplify handles thousands of collinear/zigzag points iteratively without stack overflow', async () => {
    const { rdpSimplify } = await import('./imageVectorizer');
    const pts: Point[] = [];
    for (let i = 0; i < 6000; i++) {
      pts.push({ x: i, y: Math.sin(i * 0.05) * 50 });
    }
    const simplified = rdpSimplify(pts, 2);
    expect(simplified.length).toBeGreaterThan(2);
    expect(simplified.length).toBeLessThan(pts.length);
    expect(simplified[0]).toEqual(pts[0]);
    expect(simplified[simplified.length - 1]).toEqual(pts[pts.length - 1]);
  });
});


