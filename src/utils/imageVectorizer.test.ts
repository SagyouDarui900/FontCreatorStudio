import { describe, it, expect, vi, afterEach } from 'vitest';
import { traceClosedBoundaryLoops, pointsToBezierContourNodes, vectorizeImage } from './imageVectorizer';
import { Point } from '../types';

describe('traceClosedBoundaryLoops (M22)', () => {
  it('keeps loops that return to their start point and drops walks that dead-end', () => {
    const edgeMap = new Map<string, Point[]>();
    // Dead-end walk: (0,0) -> (1,0) -> (2,0), then no outgoing edge.
    // Before the fix this was adopted as a closed contour and its start
    // and end were joined by a spurious straight edge.
    edgeMap.set('0,0', [{ x: 1, y: 0 }]);
    edgeMap.set('1,0', [{ x: 2, y: 0 }]);
    // Closed square loop
    edgeMap.set('10,10', [{ x: 11, y: 10 }]);
    edgeMap.set('11,10', [{ x: 11, y: 11 }]);
    edgeMap.set('11,11', [{ x: 10, y: 11 }]);
    edgeMap.set('10,11', [{ x: 10, y: 10 }]);

    const loops = traceClosedBoundaryLoops(edgeMap, 20, 20, 2);
    expect(loops).toHaveLength(1);
    expect(loops[0][0]).toEqual({ x: 10, y: 10 });
    expect(loops[0][loops[0].length - 1]).toEqual({ x: 10, y: 10 });
  });

  it('drops short closed loops below minArea', () => {
    const edgeMap = new Map<string, Point[]>();
    edgeMap.set('5,5', [{ x: 6, y: 5 }]);
    edgeMap.set('6,5', [{ x: 5, y: 5 }]);

    const loops = traceClosedBoundaryLoops(edgeMap, 20, 20, 8);
    expect(loops).toHaveLength(0);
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
