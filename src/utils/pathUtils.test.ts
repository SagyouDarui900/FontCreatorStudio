import { describe, it, expect } from 'vitest';
import {
  generateId,
  getContoursBoundingBox,
  createRectContour,
  createCircleContour,
  flipContoursHorizontal,
  flipContoursVertical,
  scaleContours,
  simplifyContour,
  groupContoursForRendering,
  getSafeGlyphViewBox,
} from './pathUtils';import { PathContour } from '../types';
import {
  buildLiveBrushPreviewSvgPath,
  type BrushStrokeConfig,
} from '../hooks/useBrushDrawing';

describe('pathUtils - Vector Path and Geometry Engine', () => {
  describe('generateId', () => {
    it('generates non-empty string IDs', () => {
      const id1 = generateId();
      const id2 = generateId();
      expect(typeof id1).toBe('string');
      expect(id1.length).toBeGreaterThan(4);
      expect(id1).not.toBe(id2);
    });

    it('generates unique IDs in sequence without collisions', () => {
      const set = new Set<string>();
      for (let i = 0; i < 100; i++) {
        set.add(generateId());
      }
      expect(set.size).toBe(100);
    });
  });

  describe('createRectContour', () => {
    it('creates a closed 4-node rectangular contour matching coordinates', () => {
      const rect = createRectContour(100, 200, 500, 600);
      expect(rect.closed).toBe(true);
      expect(rect.nodes.length).toBe(4);

      // Verify corner points exist
      const xs = rect.nodes.map((n) => n.x);
      const ys = rect.nodes.map((n) => n.y);
      expect(Math.min(...xs)).toBe(100);
      expect(Math.max(...xs)).toBe(500);
      expect(Math.min(...ys)).toBe(200);
      expect(Math.max(...ys)).toBe(600);
    });
  });

  describe('createCircleContour', () => {
    it('creates a smooth 4-node Bezier circle contour with control handles', () => {
      const circle = createCircleContour(500, 500, 200);
      expect(circle.closed).toBe(true);
      expect(circle.nodes.length).toBe(4);

      // Verify nodes have Bezier handles
      circle.nodes.forEach((n) => {
        expect(n.handleIn).not.toBeNull();
        expect(n.handleOut).not.toBeNull();
      });
    });
  });

  describe('getContoursBoundingBox', () => {
    it('calculates correct bounds for rectangular contour', () => {
      const rect = createRectContour(120, 150, 480, 750);
      const bbox = getContoursBoundingBox([rect]);

      expect(bbox).not.toBeNull();
      if (bbox) {
        expect(bbox.minX).toBe(120);
        expect(bbox.minY).toBe(150);
        expect(bbox.maxX).toBe(480);
        expect(bbox.maxY).toBe(750);
        expect(bbox.width).toBe(360);
        expect(bbox.height).toBe(600);
      }
    });

    it('returns null or empty fallback for empty contour array', () => {
      const bbox = getContoursBoundingBox([]);
      expect(bbox === null || (bbox.width === 0 && bbox.height === 0)).toBe(true);
    });
  });

  describe('flipContoursHorizontal and flipContoursVertical', () => {
    it('flips contour horizontally around its center', () => {
      // Triangle pointing to the left
      const triangle: PathContour = {
        id: 'tri_1',
        closed: true,
        nodes: [
          { id: 'n1', x: 100, y: 500, type: 'corner' },
          { id: 'n2', x: 400, y: 200, type: 'corner' },
          { id: 'n3', x: 400, y: 800, type: 'corner' },
        ],
      };

      const flipped = flipContoursHorizontal([triangle]);
      expect(flipped.length).toBe(1);

      // Point at x=100 should now be at x=400, and points at x=400 should now be at x=100
      const newX0 = flipped[0].nodes[0].x;
      expect(newX0).toBe(400);
    });

    it('flips contour vertically around its center', () => {
      const rect = createRectContour(200, 100, 600, 500);
      const flipped = flipContoursVertical([rect]);
      expect(flipped.length).toBe(1);
      const bbox = getContoursBoundingBox(flipped);
      expect(bbox?.minY).toBe(100);
      expect(bbox?.maxY).toBe(500);
    });
  });

  describe('scaleContours', () => {
    it('scales contour coordinates by given factor', () => {
      const rect = createRectContour(100, 100, 300, 300);
      const scaled = scaleContours([rect], 2.0);
      const bbox = getContoursBoundingBox(scaled);
      expect(bbox?.width).toBe(400); // 200 * 2.0
      expect(bbox?.height).toBe(400);
    });
  });

  describe('simplifyContour', () => {
    it('preserves essential corner topology while reducing collinear points', () => {
      // A straight line segment with unnecessary intermediate collinear points
      const collinearContour: PathContour = {
        id: 'c_test',
        closed: false,
        nodes: [
          { id: 'n1', x: 0, y: 0, type: 'corner' },
          { id: 'n2', x: 25, y: 0, type: 'corner' },
          { id: 'n3', x: 50, y: 0, type: 'corner' },
          { id: 'n4', x: 75, y: 0, type: 'corner' },
          { id: 'n5', x: 100, y: 0, type: 'corner' },
          { id: 'n6', x: 100, y: 100, type: 'corner' },
        ],
      };

      const simplified = simplifyContour(collinearContour, 5);
      expect(simplified.nodes.length).toBeLessThan(collinearContour.nodes.length);
      expect(simplified.nodes[0].x).toBe(0);
      expect(simplified.nodes[0].y).toBe(0);
      expect(simplified.nodes[simplified.nodes.length - 1].x).toBe(100);
      expect(simplified.nodes[simplified.nodes.length - 1].y).toBe(100);
    });
  });

  describe('buildLiveBrushPreviewSvgPath (live preview uses the finalize outline)', () => {
    const cfg: BrushStrokeConfig = {
      brushWidth: 40,
      brushStyle: 'brush',
      pressureSensitivity: 'normal',
      pressureCurve: null,
      smoothingIntensity: 50,
    };

    it('returns empty string for empty points array', () => {
      expect(buildLiveBrushPreviewSvgPath([], cfg)).toBe('');
    });

    it('generates valid closed SVG path string for single tap point', () => {
      const d = buildLiveBrushPreviewSvgPath([{ x: 200, y: 300, pressure: 0.5 }], cfg);
      expect(d.startsWith('M ')).toBe(true);
      expect(d.endsWith('Z')).toBe(true);
    });

    it('generates smooth closed ribbon SVG path string for stroke movement', () => {
      const pts = [
        { x: 100, y: 100, pressure: 0.3 },
        { x: 200, y: 150, pressure: 0.5 },
        { x: 300, y: 300, pressure: 0.8 },
        { x: 400, y: 500, pressure: 0.4 },
      ];
      const d = buildLiveBrushPreviewSvgPath(pts, cfg);
      expect(d.startsWith('M ')).toBe(true);
      expect(d.endsWith('Z')).toBe(true);
      expect(d).toContain('C '); // Bezier outline from the finalize path
    });
  });

  describe('groupContoursForRendering (WeakMap Caching)', () => {
    it('returns cached reference for identical contour arrays', () => {
      const rect = createRectContour(100, 100, 300, 300);
      const contours = [rect];

      const res1 = groupContoursForRendering(contours);
      const res2 = groupContoursForRendering(contours);
      expect(res1).toBe(res2); // Exactly identical object reference from WeakMap cache
      expect(res1.length).toBe(1);
      expect(res1[0].fillRule).toBe('nonzero');
    });

    it('uses evenodd fillRule for outer+hole groups and nonzero for separate non-nested strokes', () => {
      const outer = createRectContour(100, 100, 500, 500);
      const hole = createRectContour(200, 200, 400, 400);
      const separate = createRectContour(600, 100, 800, 300);

      const groups = groupContoursForRendering([outer, hole, separate]);
      expect(groups.length).toBe(2);
      const holeGroup = groups.find((g) => g.id.includes(outer.id));
      const separateGroup = groups.find((g) => g.id === separate.id);
      expect(holeGroup?.fillRule).toBe('evenodd');
      expect(separateGroup?.fillRule).toBe('nonzero');
    });
  });

  describe('getSafeGlyphViewBox', () => {
    it('returns standard 0 0 upm upm viewBox when contours fit within EM square', () => {
      const rect = createRectContour(100, 100, 900, 900);
      expect(getSafeGlyphViewBox([rect], 1000)).toBe('0 0 1000 1000');
      expect(getSafeGlyphViewBox([], 1000)).toBe('0 0 1000 1000');
    });

    it('expands viewBox cleanly when glyph contours extend outside 0..unitsPerEm', () => {
      const overflowing = createRectContour(-50, -80, 1040, 1020);
      expect(getSafeGlyphViewBox([overflowing], 1000, 20)).toBe('-70 -100 1130 1140');
    });
  });
});
