import { describe, expect, it } from 'vitest';
import {
  solveSpiroToBezierNodes,
  convertToSpiroContour,
  syncContourFromSpiro,
  cycleSpiroPointType,
  getSpiroPointTypeLabel,
} from './spiro';
import { reverseContour } from '../bounds';
import {
  duplicateContour,
  flipSingleContourH,
  rotateSingleContour,
  scaleSingleContour,
  slantSingleContour,
} from '../transform';
import { insertNodeOnContourAtPoint } from './nodeOptimization';
import { alignContours } from '../../geometry/alignment';
import type { PathContour, SpiroControlPoint } from '../../../types';

describe('spiro spline solver', () => {
  it('solves closed G4 circle-like diamond into smooth symmetric cubic Bezier handles without NaN', () => {
    const points: SpiroControlPoint[] = [
      { id: 'p1', x: 500, y: 100, type: 'g4' },
      { id: 'p2', x: 900, y: 500, type: 'g4' },
      { id: 'p3', x: 500, y: 900, type: 'g4' },
      { id: 'p4', x: 100, y: 500, type: 'g4' },
    ];
    const nodes = solveSpiroToBezierNodes(points, true);
    expect(nodes).toHaveLength(4);
    for (const node of nodes) {
      expect(node.type).toBe('smooth');
      expect(Number.isFinite(node.x)).toBe(true);
      expect(Number.isFinite(node.y)).toBe(true);
      expect(node.handleIn).not.toBeNull();
      expect(node.handleOut).not.toBeNull();
      expect(Number.isFinite(node.handleIn!.x)).toBe(true);
      expect(Number.isFinite(node.handleIn!.y)).toBe(true);
      expect(Number.isFinite(node.handleOut!.x)).toBe(true);
      expect(Number.isFinite(node.handleOut!.y)).toBe(true);
    }
  });

  it('produces straight line segments between corner points and left->right pairs', () => {
    const points: SpiroControlPoint[] = [
      { id: 'c1', x: 100, y: 100, type: 'corner' },
      { id: 'c2', x: 400, y: 100, type: 'corner' },
      { id: 'l1', x: 600, y: 300, type: 'left' },
      { id: 'r1', x: 800, y: 500, type: 'right' },
      { id: 'g1', x: 900, y: 700, type: 'g2' },
    ];
    const nodes = solveSpiroToBezierNodes(points, false);
    expect(nodes).toHaveLength(5);
    // corner-corner segment has null handles
    expect(nodes[0].handleOut).toBeNull();
    expect(nodes[1].handleIn).toBeNull();
    // left->right segment is forced straight
    expect(nodes[2].handleOut).toBeNull();
    expect(nodes[3].handleIn).toBeNull();
  });

  it('converts and re-syncs contour spiroMeta cleanly', () => {
    const contour: PathContour = {
      id: 'c-1',
      closed: true,
      nodes: [
        { id: 'n1', x: 200, y: 200, type: 'smooth', handleIn: null, handleOut: null },
        { id: 'n2', x: 800, y: 200, type: 'smooth', handleIn: null, handleOut: null },
        { id: 'n3', x: 500, y: 800, type: 'corner', handleIn: null, handleOut: null },
      ],
    };
    const spiroContour = convertToSpiroContour(contour, 0.5, 'g4');
    expect(spiroContour.spiroMeta?.enabled).toBe(true);
    expect(spiroContour.spiroMeta?.points).toHaveLength(3);
    expect(spiroContour.spiroMeta?.points[2].type).toBe('corner');

    const resynced = syncContourFromSpiro({
      ...spiroContour,
      spiroMeta: {
        enabled: true,
        points: spiroContour.spiroMeta!.points.map((pt, i) =>
          i === 0 ? { ...pt, x: pt.x + 40 } : pt
        ),
      },
    });
    expect(resynced.nodes[0].x).toBe(240);
  });

  it('cycles Spiro constraint types and returns localized labels', () => {
    expect(cycleSpiroPointType('g4')).toBe('g2');
    expect(cycleSpiroPointType('g2')).toBe('corner');
    expect(cycleSpiroPointType('corner')).toBe('left');
    expect(cycleSpiroPointType('left')).toBe('right');
    expect(cycleSpiroPointType('right')).toBe('g4');
    expect(getSpiroPointTypeLabel('g4')).toContain('G4');
    expect(getSpiroPointTypeLabel('corner')).toContain('Corner');
  });

  it('keeps spiroMeta synchronized across reverse, duplicate, flip, rotate, scale, slant, align, and insert', () => {
    const contour: PathContour = {
      id: 's-1',
      closed: true,
      nodes: [
        { id: 'n1', x: 100, y: 100, type: 'smooth', handleIn: null, handleOut: null },
        { id: 'n2', x: 400, y: 100, type: 'smooth', handleIn: null, handleOut: null },
        { id: 'n3', x: 400, y: 400, type: 'corner', handleIn: null, handleOut: null },
        { id: 'n4', x: 100, y: 400, type: 'smooth', handleIn: null, handleOut: null },
      ],
      spiroMeta: {
        enabled: true,
        points: [
          { id: 'n1', x: 100, y: 100, type: 'left' },
          { id: 'n2', x: 400, y: 100, type: 'right' },
          { id: 'n3', x: 400, y: 400, type: 'corner' },
          { id: 'n4', x: 100, y: 400, type: 'g4' },
        ],
      },
    };

    const reversed = reverseContour(contour);
    expect(reversed.spiroMeta!.points.map((p) => p.type)).toEqual(['g4', 'corner', 'left', 'right']);
    expect(reversed.spiroMeta!.points[0].id).toBe(reversed.nodes[0].id);

    const dup = duplicateContour(contour, 50, 60);
    expect(dup.spiroMeta!.points.map((p) => p.id)).toEqual(dup.nodes.map((n) => n.id));
    expect(dup.spiroMeta!.points[0].x).toBe(150);
    expect(dup.spiroMeta!.points[0].y).toBe(160);

    const flipped = flipSingleContourH(contour);
    expect(flipped.spiroMeta!.points.length).toBe(flipped.nodes.length);
    expect(flipped.spiroMeta!.points.map((p) => p.id)).toEqual(flipped.nodes.map((n) => n.id));

    const rotated = rotateSingleContour(contour, 90);
    expect(rotated.spiroMeta!.points[0].x).toBeCloseTo(rotated.nodes[0].x, 1);
    expect(rotated.spiroMeta!.points[0].y).toBeCloseTo(rotated.nodes[0].y, 1);

    const scaled = scaleSingleContour(contour, 1.5, 0.5);
    expect(scaled.spiroMeta!.points[0].x).toBeCloseTo(scaled.nodes[0].x, 1);
    expect(scaled.spiroMeta!.points[0].y).toBeCloseTo(scaled.nodes[0].y, 1);

    const slanted = slantSingleContour(contour, 10);
    expect(slanted.spiroMeta!.points[0].x).toBeCloseTo(slanted.nodes[0].x, 1);

    const aligned = alignContours([contour], [contour.id], 'emBoxCenterH', {
      width: 1000,
      height: 1000,
    });
    expect(aligned[0].spiroMeta!.points[0].x).toBeCloseTo(aligned[0].nodes[0].x, 1);

    const inserted = insertNodeOnContourAtPoint(contour, { x: 250, y: 100 }, 20);
    expect(inserted).not.toBeNull();
    expect(inserted!.updatedContour.spiroMeta!.points).toHaveLength(
      inserted!.updatedContour.nodes.length
    );
    expect(inserted!.updatedContour.spiroMeta!.points[1].id).toBe(inserted!.newNodeId);
  });
});
