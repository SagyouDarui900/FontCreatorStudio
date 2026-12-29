import { describe, expect, it } from 'vitest';
import { PathContour } from '../../types';
import { roundSingleContourCorners, roundContoursCorners } from './cornerRound';

function makeSquare(id = 'sq', size = 200): PathContour {
  return {
    id,
    closed: true,
    nodes: [
      { id: `${id}-0`, x: 0, y: 0, type: 'corner' },
      { id: `${id}-1`, x: size, y: 0, type: 'corner' },
      { id: `${id}-2`, x: size, y: size, type: 'corner' },
      { id: `${id}-3`, x: 0, y: size, type: 'corner' },
    ],
  };
}

describe('roundSingleContourCorners', () => {
  it('rounds all 4 sharp corners of a closed square with exact arc tangent points', () => {
    const sq = makeSquare('sq', 200);
    const { contour, roundedCorners } = roundSingleContourCorners(sq, 30);

    expect(roundedCorners).toBe(4);
    expect(contour.closed).toBe(true);
    expect(contour.nodes).toHaveLength(8);

    // First corner (0,0) splits into (0, 30) -> (30, 0)
    const first = contour.nodes[0];
    const second = contour.nodes[1];
    expect(first.x).toBeCloseTo(0, 4);
    expect(first.y).toBeCloseTo(30, 4);
    expect(second.x).toBeCloseTo(30, 4);
    expect(second.y).toBeCloseTo(0, 4);

    // Quarter-circle cubic kappa = 4/3 * tan(pi/8) ≈ 0.5522847
    const expectedH = 30 * (4 / 3) * Math.tan(Math.PI / 8);
    expect(first.handleOut?.x).toBeCloseTo(0, 4);
    expect(first.handleOut?.y).toBeCloseTo(30 - expectedH, 3);
    expect(second.handleIn?.x).toBeCloseTo(30 - expectedH, 3);
    expect(second.handleIn?.y).toBeCloseTo(0, 4);

    // All generated IDs remain unique
    const ids = new Set(contour.nodes.map((n) => n.id));
    expect(ids.size).toBe(8);
  });

  it('safely clamps an oversized radius so adjacent arcs never cross', () => {
    const sq = makeSquare('sq', 100);
    const { contour, roundedCorners } = roundSingleContourCorners(sq, 999);

    expect(roundedCorners).toBe(4);
    // Max offset per corner on length 100 edge is 45 (<= 50 midpoint)
    expect(contour.nodes[0].y).toBeCloseTo(45, 4);
    expect(contour.nodes[1].x).toBeCloseTo(45, 4);
    expect(contour.nodes[2].x).toBeCloseTo(55, 4);
  });

  it('keeps open contour endpoints fixed while rounding interior sharp bends', () => {
    const lShape: PathContour = {
      id: 'open',
      closed: false,
      nodes: [
        { id: 'a', x: 0, y: 0, type: 'corner' },
        { id: 'b', x: 0, y: 100, type: 'corner' },
        { id: 'c', x: 100, y: 100, type: 'corner' },
      ],
    };
    const { contour, roundedCorners } = roundSingleContourCorners(lShape, 20);
    expect(roundedCorners).toBe(1);
    expect(contour.nodes).toHaveLength(4);
    expect(contour.nodes[0]).toMatchObject({ x: 0, y: 0 });
    expect(contour.nodes[3]).toMatchObject({ x: 100, y: 100 });
    expect(contour.nodes[1].x).toBeCloseTo(0, 4);
    expect(contour.nodes[1].y).toBeCloseTo(80, 4);
    expect(contour.nodes[2].x).toBeCloseTo(20, 4);
    expect(contour.nodes[2].y).toBeCloseTo(100, 4);
  });

  it('skips smooth vertices with existing handles and targets only selected contours', () => {
    const a = makeSquare('a', 100);
    const b = makeSquare('b', 100);
    const smooth: PathContour = {
      id: 'c',
      closed: true,
      nodes: [
        { id: 's0', x: 0, y: 0, type: 'smooth', handleIn: { x: -20, y: 0 }, handleOut: { x: 20, y: 0 } },
        { id: 's1', x: 100, y: 0, type: 'smooth', handleIn: { x: 80, y: 0 }, handleOut: { x: 120, y: 0 } },
        { id: 's2', x: 50, y: 100, type: 'smooth', handleIn: { x: 70, y: 100 }, handleOut: { x: 30, y: 100 } },
      ],
    };

    const result = roundContoursCorners([a, b, smooth], 15, ['b', 'c']);
    expect(result.roundedCorners).toBe(4);
    expect(result.contours[0]).toBe(a);
    expect(result.contours[1].nodes).toHaveLength(8);
    expect(result.contours[2]).toBe(smooth);
  });

  it('returns original contours reference when radius is zero or nothing qualifies', () => {
    const sq = makeSquare('sq', 100);
    const zero = roundContoursCorners([sq], 0);
    expect(zero.roundedCorners).toBe(0);
    expect(zero.contours[0]).toBe(sq);
  });
});
