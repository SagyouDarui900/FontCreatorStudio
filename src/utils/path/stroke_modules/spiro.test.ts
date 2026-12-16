import { describe, expect, it } from 'vitest';
import {
  solveSpiroToBezierNodes,
  convertToSpiroContour,
  syncContourFromSpiro,
  cycleSpiroPointType,
  getSpiroPointTypeLabel,
} from './spiro';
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
});
