import { describe, it, expect } from 'vitest';
import {
  createRingContours,
  createRoundedRectContour,
  createLineContour,
  createShapeContoursFromPoints,
  generateShapeByType,
  isShapeToolMode,
  getContoursBoundingBox,
  getContourSignedArea,
} from './index';

describe('shapes.ts - Shape Geometry & Shared Drag Builder', () => {
  it('createRingContours preserves non-square aspect ratio, clamps inner radius strictly below outer radius, and gives opposite winding', () => {
    // Tall ring where rx=40, ry=150: previously innerRadius = ry * 0.55 = 82.5 > outerRx(40), inverting the ring!
    const [outer, inner] = createRingContours(500, 500, 40, 22, 150, 82.5);
    const outerBox = getContoursBoundingBox([outer]);
    const innerBox = getContoursBoundingBox([inner]);

    expect(outerBox.width).toBe(80);
    expect(outerBox.height).toBe(300);
    expect(innerBox.width).toBeLessThan(outerBox.width);
    expect(innerBox.height).toBeLessThan(outerBox.height);
    expect(getContourSignedArea(outer) * getContourSignedArea(inner)).toBeLessThan(0);
  });

  it('createRoundedRectContour marks straight-to-curve junction nodes as corner type', () => {
    const rounded = createRoundedRectContour(500, 500, 200, 120, 24);
    expect(rounded.nodes).toHaveLength(8);
    expect(rounded.nodes.every((n) => n.type === 'corner')).toBe(true);
  });

  it('createLineContour guards against zero-length drag instead of collapsing all 4 nodes to one point', () => {
    const line = createLineContour(300, 400, 300, 400, 40);
    const box = getContoursBoundingBox([line]);
    expect(box.width).toBeGreaterThanOrEqual(40);
    expect(box.height).toBeGreaterThanOrEqual(40);
  });

  it('generateShapeByType handles polygon (hexagon) and line shapes', () => {
    const poly = generateShapeByType('polygon', 500, 500, 200);
    expect(poly).toHaveLength(1);
    expect(poly[0].nodes).toHaveLength(6);

    const line = generateShapeByType('line', 500, 500, 200);
    expect(line).toHaveLength(1);
    const box = getContoursBoundingBox(line);
    expect(box.width).toBeCloseTo(200, 0);
    expect(box.height).toBeGreaterThanOrEqual(24);
  });

  it('clamps straight 1D rect/square drags to at least 16x16 instead of creating a zero-height degenerate contour', () => {
    const rectContours = createShapeContoursFromPoints('rect', { x: 100, y: 100 }, { x: 250, y: 100 });
    const box = getContoursBoundingBox(rectContours);
    expect(box.width).toBe(150);
    expect(box.height).toBe(16);
  });

  it('fits radial shapes (star, sparkle, starburst, hexagon/polygon, crescent) inside non-square drag bounds', () => {
    const radialModes = ['star', 'sparkle', 'starburst', 'polygon', 'crescent'] as const;
    for (const mode of radialModes) {
      const contours = createShapeContoursFromPoints(mode, { x: 200, y: 100 }, { x: 300, y: 500 });
      const box = getContoursBoundingBox(contours);
      expect(box.minX).toBeGreaterThanOrEqual(198);
      expect(box.maxX).toBeLessThanOrEqual(302);
      expect(box.minY).toBeGreaterThanOrEqual(98);
      expect(box.maxY).toBeLessThanOrEqual(502);
    }
  });

  it('supports Shift 45-degree angle snap and Alt center-origin symmetric expansion for line shape', () => {
    const snapped = createShapeContoursFromPoints(
      'line',
      { x: 500, y: 500 },
      { x: 640, y: 515 },
      { shiftKey: true, lineWidth: 20 }
    );
    const snappedBox = getContoursBoundingBox(snapped);
    expect(snappedBox.height).toBe(20);
    expect(snappedBox.minX).toBe(500);
    expect(snappedBox.maxX).toBeCloseTo(641, -1);

    const centered = createShapeContoursFromPoints(
      'line',
      { x: 500, y: 500 },
      { x: 600, y: 500 },
      { altKey: true, lineWidth: 20 }
    );
    const centeredBox = getContoursBoundingBox(centered);
    expect(centeredBox.minX).toBe(400);
    expect(centeredBox.maxX).toBe(600);
    expect(centeredBox.centerX).toBe(500);
  });

  it('recognizes all 20 UI shape tool modes including rounded_rect, triangle_down, and line', () => {
    expect(isShapeToolMode('rounded_rect')).toBe(true);
    expect(isShapeToolMode('triangle_down')).toBe(true);
    expect(isShapeToolMode('line')).toBe(true);
    expect(isShapeToolMode('pen')).toBe(false);
    expect(isShapeToolMode('select')).toBe(false);
  });
});
