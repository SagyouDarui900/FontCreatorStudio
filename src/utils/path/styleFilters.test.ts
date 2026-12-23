import { describe, expect, it } from 'vitest';
import { PathContour } from '../../types';
import { getContourSignedArea } from './bounds';
import {
  applyStyleFilters,
  createHollowOutlineContours,
  hasActiveStyleFilter,
  roundContourCorners,
  roughenContours,
} from './styleFilters';

function makeSquare(size = 400, offset = 200): PathContour {
  return {
    id: 'sq',
    closed: true,
    nodes: [
      { id: 'n1', x: offset, y: offset, type: 'corner', handleIn: null, handleOut: null },
      { id: 'n2', x: offset + size, y: offset, type: 'corner', handleIn: null, handleOut: null },
      { id: 'n3', x: offset + size, y: offset + size, type: 'corner', handleIn: null, handleOut: null },
      { id: 'n4', x: offset, y: offset + size, type: 'corner', handleIn: null, handleOut: null },
    ],
  };
}

describe('styleFilters', () => {
  it('detects whether any style filter is active', () => {
    expect(hasActiveStyleFilter(undefined)).toBe(false);
    expect(hasActiveStyleFilter({ cornerRadius: 0, outlineThickness: 0, roughenAmount: 0 })).toBe(false);
    expect(hasActiveStyleFilter({ cornerRadius: 12 })).toBe(true);
    expect(hasActiveStyleFilter({ outlineThickness: 18 })).toBe(true);
    expect(hasActiveStyleFilter({ roughenAmount: 6 })).toBe(true);
  });

  it('rounds sharp corners into cubic bezier fillets', () => {
    const res = roundContourCorners([makeSquare()], 40);
    expect(res).toHaveLength(1);
    expect(res[0].nodes).toHaveLength(8);
    expect(res[0].nodes.some((n) => n.handleOut !== null)).toBe(true);
    expect(res[0].nodes.some((n) => n.handleIn !== null)).toBe(true);
  });

  it('creates opposite-winding inner contours for hollow outline mode', () => {
    const res = createHollowOutlineContours([makeSquare()], 30);
    expect(res).toHaveLength(2);
    const outerArea = getContourSignedArea(res[0]);
    const innerArea = getContourSignedArea(res[1]);
    expect(outerArea * innerArea).toBeLessThan(0);
  });

  it('deterministically perturbs coordinates for roughen filter based on seed', () => {
    const sq = [makeSquare()];
    const a1 = roughenContours(sq, 10, 1);
    const a2 = roughenContours(sq, 10, 1);
    const b = roughenContours(sq, 10, 2);

    expect(a1[0].nodes.map((n) => [n.x, n.y])).toEqual(a2[0].nodes.map((n) => [n.x, n.y]));
    expect(a1[0].nodes.map((n) => [n.x, n.y])).not.toEqual(b[0].nodes.map((n) => [n.x, n.y]));
  });

  it('preserves alternating winding when hollow glyph already has an inner hole with matching node count', () => {
    const outer = makeSquare(600, 100);
    const innerHole: PathContour = {
      id: 'hole',
      closed: true,
      nodes: [
        { id: 'h1', x: 250, y: 250, type: 'corner', handleIn: null, handleOut: null },
        { id: 'h2', x: 250, y: 550, type: 'corner', handleIn: null, handleOut: null },
        { id: 'h3', x: 550, y: 550, type: 'corner', handleIn: null, handleOut: null },
        { id: 'h4', x: 550, y: 250, type: 'corner', handleIn: null, handleOut: null },
      ],
    };
    const res = createHollowOutlineContours([outer, innerHole], 24);
    expect(res).toHaveLength(4);
    const areas = res.map((c) => getContourSignedArea(c));
    expect(areas[0] * areas[2]).toBeLessThan(0);
    expect(areas[1] * areas[3]).toBeLessThan(0);
  });

  it('perturbs open contour endpoints perpendicular to their actual segment rather than wrap-around', () => {
    const openLine: PathContour = {
      id: 'open',
      closed: false,
      nodes: [
        { id: 'o1', x: 100, y: 500, type: 'corner', handleIn: null, handleOut: null },
        { id: 'o2', x: 500, y: 500, type: 'corner', handleIn: null, handleOut: null },
        { id: 'o3', x: 500, y: 800, type: 'corner', handleIn: null, handleOut: null },
      ],
    };
    const res = roughenContours([openLine], 10, 1);
    // Start segment (o1 -> o2) is horizontal, so normal is strictly vertical (x unchanged)
    expect(res[0].nodes[0].x).toBe(100);
    // End segment (o2 -> o3) is vertical, so normal is strictly horizontal (y unchanged)
    expect(res[0].nodes[2].y).toBe(800);
  });

  it('chains corner rounding, roughen, and hollow outline in applyStyleFilters', () => {
    const res = applyStyleFilters(
      [makeSquare()],
      { cornerRadius: 30, roughenAmount: 4, roughenSeed: 3, outlineThickness: 24 },
      1000
    );
    expect(res).toHaveLength(2);
    expect(res[0].nodes.length).toBeGreaterThan(4);
  });
});
