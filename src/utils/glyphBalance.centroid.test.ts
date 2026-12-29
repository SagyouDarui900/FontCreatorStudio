import { describe, expect, it } from 'vitest';
import { PathContour } from '../types';
import { computeGlyphAreaCentroid } from './glyphBalance';

function rectContour(id: string, x: number, y: number, w: number, h: number): PathContour {
  return {
    id,
    closed: true,
    nodes: [
      { id: `${id}-0`, x, y, type: 'corner' },
      { id: `${id}-1`, x: x + w, y, type: 'corner' },
      { id: `${id}-2`, x: x + w, y: y + h, type: 'corner' },
      { id: `${id}-3`, x, y: y + h, type: 'corner' },
    ],
  };
}

describe('computeGlyphAreaCentroid', () => {
  it('returns null for empty contours', () => {
    expect(computeGlyphAreaCentroid([], 1000)).toBeNull();
  });

  it('computes exact center and EM-box delta for a rectangle', () => {
    const result = computeGlyphAreaCentroid([rectContour('r', 100, 200, 400, 400)], 1000);
    expect(result).not.toBeNull();
    expect(result!.x).toBeCloseTo(300, 2);
    expect(result!.y).toBeCloseTo(400, 2);
    expect(result!.area).toBeCloseTo(160000, 1);
    expect(result!.dx).toBeCloseTo(-200, 2);
    expect(result!.dy).toBeCloseTo(-100, 2);
  });

  it('subtracts nested hole area and shifts optical center away from off-center hole', () => {
    // Outer square [0, 200] x [0, 200] (area = 40000, center = (100, 100))
    // Hole [20, 100] x [20, 100] (area = 6400, center = (60, 60))
    const outer = rectContour('outer', 0, 0, 200, 200);
    const hole = rectContour('hole', 20, 20, 80, 80);

    const result = computeGlyphAreaCentroid([outer, hole], 1000);
    expect(result).not.toBeNull();
    expect(result!.area).toBeCloseTo(33600, 1);
    const expected = (40000 * 100 - 6400 * 60) / 33600;
    expect(result!.x).toBeCloseTo(expected, 1);
    expect(result!.y).toBeCloseTo(expected, 1);
    expect(result!.x).toBeGreaterThan(100);
    expect(result!.y).toBeGreaterThan(100);
  });
});
