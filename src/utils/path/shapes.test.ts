import { describe, it, expect } from 'vitest';
import {
  createRectContour,
  createRingContours,
  createRoundedRectContour,
  createLineContour,
  createRegularPolygonContour,
  createParallelogramContour,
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

  it('createLineContour uses the same winding order as createRectContour and supports round caps', () => {
    const rectArea = getContourSignedArea(createRectContour(100, 100, 300, 140));
    const lineButt = createLineContour(100, 120, 300, 120, 40, 'butt');
    const lineRound = createLineContour(100, 120, 300, 120, 40, 'round');

    expect(getContourSignedArea(lineButt) * rectArea).toBeGreaterThan(0);
    expect(getContourSignedArea(lineRound) * rectArea).toBeGreaterThan(0);

    const buttBox = getContoursBoundingBox([lineButt]);
    const roundBox = getContoursBoundingBox([lineRound]);
    expect(buttBox.width).toBeCloseTo(200, 0);
    expect(buttBox.height).toBeCloseTo(40, 0);
    expect(roundBox.width).toBeCloseTo(240, 0);
    expect(roundBox.height).toBeCloseTo(40, 0);
    expect(lineRound.nodes.some((n) => n.handleIn || n.handleOut)).toBe(true);
  });

  it('keeps parallelogram strictly inside drag bounds when fitBounds is enabled', () => {
    const contours = createShapeContoursFromPoints(
      'parallelogram',
      { x: 100, y: 100 },
      { x: 300, y: 300 },
      { params: { parallelogramSlantDeg: 30 } }
    );
    const box = getContoursBoundingBox(contours);
    expect(box.minX).toBeGreaterThanOrEqual(99);
    expect(box.maxX).toBeLessThanOrEqual(301);
    expect(box.minY).toBeGreaterThanOrEqual(99);
    expect(box.maxY).toBeLessThanOrEqual(301);

    const directFit = createParallelogramContour(200, 200, 200, 200, -40, true);
    const directBox = getContoursBoundingBox([directFit]);
    expect(directBox.minX).toBeGreaterThanOrEqual(99);
    expect(directBox.maxX).toBeLessThanOrEqual(301);
    expect(directFit.nodes[0].x).toBeLessThan(directFit.nodes[3].x);
  });

  it('supports configurable polygonSides for polygon contour and tool builder', () => {
    const octagon = createRegularPolygonContour(500, 500, 120, 8);
    expect(octagon.nodes).toHaveLength(8);

    const pentagonFromDrag = createShapeContoursFromPoints(
      'polygon',
      { x: 200, y: 200 },
      { x: 400, y: 400 },
      { params: { polygonSides: 5 } }
    );
    expect(pentagonFromDrag[0].nodes).toHaveLength(5);
  });

  it('supports uniform px thickness for ring and px corner radius for rounded_rect', () => {
    const [outer, inner] = createShapeContoursFromPoints(
      'ring',
      { x: 100, y: 100 },
      { x: 500, y: 300 },
      { params: { ringThicknessMode: 'px', ringThicknessPx: 40 } }
    );
    const outerBox = getContoursBoundingBox([outer]);
    const innerBox = getContoursBoundingBox([inner]);
    expect((outerBox.width - innerBox.width) / 2).toBeCloseTo(40, 0);
    expect((outerBox.height - innerBox.height) / 2).toBeCloseTo(40, 0);
    expect(getContourSignedArea(outer) * getContourSignedArea(inner)).toBeLessThan(0);

    const roundedPx = createShapeContoursFromPoints(
      'rounded_rect',
      { x: 100, y: 100 },
      { x: 300, y: 200 },
      { params: { cornerRadiusMode: 'px', cornerRadiusPx: 30 } }
    );
    const firstNode = roundedPx[0].nodes[0];
    expect(firstNode.x).toBeCloseTo(270, 0);
    expect(firstNode.y).toBeCloseTo(100, 0);
  });

  it('supports orientations for triangle, semicircle, and right_triangle with consistent CW winding', () => {
    const rectArea = getContourSignedArea(createRectContour(0, 0, 100, 100));

    for (const dir of ['up', 'down', 'left', 'right'] as const) {
      const [c] = createShapeContoursFromPoints(
        'triangle',
        { x: 100, y: 100 },
        { x: 300, y: 300 },
        { params: { triangleDirection: dir } }
      );
      expect(getContourSignedArea(c) * rectArea).toBeGreaterThan(0);
    }

    for (const dir of ['top', 'bottom', 'left', 'right'] as const) {
      const [c] = createShapeContoursFromPoints(
        'semicircle',
        { x: 100, y: 100 },
        { x: 300, y: 300 },
        { params: { semicircleDirection: dir } }
      );
      expect(getContourSignedArea(c) * rectArea).toBeGreaterThan(0);
    }

    for (const corner of ['bl', 'br', 'tl', 'tr'] as const) {
      const [c] = createShapeContoursFromPoints(
        'right_triangle',
        { x: 100, y: 100 },
        { x: 300, y: 300 },
        { params: { rightTriangleCorner: corner } }
      );
      expect(c.nodes).toHaveLength(3);
      expect(getContourSignedArea(c) * rectArea).toBeGreaterThan(0);
    }
  });

  it('applies custom star, starburst, and sparkle parameters', () => {
    const [star] = createShapeContoursFromPoints(
      'star',
      { x: 100, y: 100 },
      { x: 300, y: 300 },
      { params: { starPoints: 7, starInnerRatio: 0.5 } }
    );
    expect(star.nodes).toHaveLength(14);

    const [starburst] = createShapeContoursFromPoints(
      'starburst',
      { x: 100, y: 100 },
      { x: 300, y: 300 },
      { params: { starburstPoints: 12, starburstInnerRatio: 0.6 } }
    );
    expect(starburst.nodes).toHaveLength(24);

    const [sparkleNarrow] = createShapeContoursFromPoints(
      'sparkle',
      { x: 100, y: 100 },
      { x: 300, y: 300 },
      { params: { sparkleInnerRatio: 0.1 } }
    );
    const [sparkleWide] = createShapeContoursFromPoints(
      'sparkle',
      { x: 100, y: 100 },
      { x: 300, y: 300 },
      { params: { sparkleInnerRatio: 0.4 } }
    );
    expect(Math.abs(getContourSignedArea(sparkleWide))).toBeGreaterThan(
      Math.abs(getContourSignedArea(sparkleNarrow))
    );
  });

  it('recognizes and builds all 11 newly added typography/structural shapes with consistent CW winding and bounds', () => {
    const rectArea = getContourSignedArea(createRectContour(0, 0, 100, 100));
    const singleContourNewModes = [
      'chamfer_rect',
      'trapezoid',
      'cross',
      'l_bracket',
      'quarter_arc',
      'arch',
      'teardrop',
      'arrow',
      'chevron',
      'flower',
    ] as const;

    for (const mode of [...singleContourNewModes, 'frame'] as const) {
      expect(isShapeToolMode(mode)).toBe(true);
    }

    for (const mode of singleContourNewModes) {
      const contours = createShapeContoursFromPoints(mode, { x: 100, y: 100 }, { x: 300, y: 300 });
      expect(contours).toHaveLength(1);
      expect(contours[0].closed).toBe(true);
      expect(getContourSignedArea(contours[0]) * rectArea).toBeGreaterThan(0);
      const box = getContoursBoundingBox(contours);
      expect(box.minX).toBeGreaterThanOrEqual(99);
      expect(box.maxX).toBeLessThanOrEqual(301);
      expect(box.minY).toBeGreaterThanOrEqual(99);
      expect(box.maxY).toBeLessThanOrEqual(301);
    }

    // Hollow frame has outer CW contour and inner CCW hole contour
    const frameContours = createShapeContoursFromPoints(
      'frame',
      { x: 100, y: 100 },
      { x: 500, y: 300 },
      { params: { frameThicknessMode: 'px', frameThicknessPx: 30 } }
    );
    expect(frameContours).toHaveLength(2);
    expect(getContourSignedArea(frameContours[0]) * getContourSignedArea(frameContours[1])).toBeLessThan(0);
    const frameOuterBox = getContoursBoundingBox([frameContours[0]]);
    const frameInnerBox = getContoursBoundingBox([frameContours[1]]);
    expect((frameOuterBox.width - frameInnerBox.width) / 2).toBeCloseTo(30, 0);
    expect((frameOuterBox.height - frameInnerBox.height) / 2).toBeCloseTo(30, 0);
  });

  it('supports orientations and hollow variants for trapezoid, l_bracket, quarter_arc, arch, teardrop, arrow, chevron, and flower', () => {
    const rectArea = getContourSignedArea(createRectContour(0, 0, 100, 100));

    for (const dir of ['up', 'down', 'left', 'right'] as const) {
      for (const mode of ['trapezoid', 'teardrop', 'arrow', 'chevron'] as const) {
        const [c] = createShapeContoursFromPoints(
          mode,
          { x: 100, y: 100 },
          { x: 300, y: 300 },
          {
            params: {
              trapezoidDirection: dir,
              teardropDirection: dir,
              arrowDirection: dir,
              chevronDirection: dir,
            },
          }
        );
        expect(getContourSignedArea(c) * rectArea).toBeGreaterThan(0);
      }

      for (const archHollow of [false, true]) {
        const [arch] = createShapeContoursFromPoints(
          'arch',
          { x: 100, y: 100 },
          { x: 300, y: 300 },
          { params: { archDirection: dir, archHollow } }
        );
        expect(getContourSignedArea(arch) * rectArea).toBeGreaterThan(0);
      }
    }

    for (const corner of ['bl', 'br', 'tl', 'tr'] as const) {
      const [lb] = createShapeContoursFromPoints(
        'l_bracket',
        { x: 100, y: 100 },
        { x: 300, y: 300 },
        { params: { lBracketCorner: corner } }
      );
      expect(lb.nodes).toHaveLength(6);
      expect(getContourSignedArea(lb) * rectArea).toBeGreaterThan(0);

      for (const quarterArcHollow of [false, true]) {
        const [qa] = createShapeContoursFromPoints(
          'quarter_arc',
          { x: 100, y: 100 },
          { x: 300, y: 300 },
          { params: { quarterArcCorner: corner, quarterArcHollow } }
        );
        expect(qa.nodes).toHaveLength(quarterArcHollow ? 4 : 3);
        expect(getContourSignedArea(qa) * rectArea).toBeGreaterThan(0);
      }
    }

    const [flower8] = createShapeContoursFromPoints(
      'flower',
      { x: 100, y: 100 },
      { x: 300, y: 300 },
      { params: { flowerPetals: 8 } }
    );
    expect(flower8.nodes).toHaveLength(16);

    const presetTypes = [
      'frame', 'chamfer_rect', 'trapezoid', 'cross', 'l_bracket',
      'quarter_arc', 'arch', 'teardrop', 'arrow', 'chevron', 'flower',
    ] as const;
    for (const t of presetTypes) {
      const generated = generateShapeByType(t, 500, 500, 400);
      expect(generated.length).toBeGreaterThanOrEqual(1);
      expect(generated.every((c) => c.closed && c.nodes.length >= 3)).toBe(true);
    }
  });
});
