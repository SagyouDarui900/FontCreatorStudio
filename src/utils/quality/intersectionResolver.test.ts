import { describe, it, expect } from 'vitest';
import { findContourIntersections as findResolverIntersections } from './intersectionResolver';
import {
  findContourIntersections as findBooleanIntersections,
  hasContourIntersections,
} from '../path/booleanOperations';
import type { PathContour } from '../../types';

function makeDenseCircle(
  id: string,
  cx: number,
  cy: number,
  radius: number,
  nodeCount: number,
  dentIndex?: number,
  dentOffset?: { dx: number; dy: number }
): PathContour {
  const nodes = Array.from({ length: nodeCount }, (_, i) => {
    const angle = (i / nodeCount) * Math.PI * 2;
    let x = Math.round((cx + Math.cos(angle) * radius) * 100) / 100;
    let y = Math.round((cy + Math.sin(angle) * radius) * 100) / 100;
    if (dentIndex !== undefined && i === dentIndex && dentOffset) {
      x += dentOffset.dx;
      y += dentOffset.dy;
    }
    return {
      id: `${id}-n${i}`,
      x,
      y,
      type: 'corner' as const,
      handleIn: null,
      handleOut: null,
    };
  });
  return { id, closed: true, nodes };
}

describe('1D sweep-line contour intersection detection (>400 segments zero-skip)', () => {
  it('detects a localized small self-intersection near segment 410 on a 460-segment contour', () => {
    // Create a 460-node ring where two neighboring vertices swap angular order locally around index 410
    const ring = makeDenseCircle('dense-ring', 500, 500, 320, 460);
    const iA = 410;
    const iB = 411;
    const a = { ...ring.nodes[iA] };
    const b = { ...ring.nodes[iB] };
    ring.nodes[iA] = { ...b, id: a.id };
    ring.nodes[iB] = { ...a, id: b.id };

    expect(hasContourIntersections([ring])).toBe(true);
    expect(findResolverIntersections([ring]).length).toBeGreaterThan(0);
    expect(findBooleanIntersections([ring]).length).toBeGreaterThan(0);
  });

  it('detects a tiny localized spike crossing between two >450-segment contours', () => {
    const c1 = makeDenseCircle('c1', 500, 500, 300, 260);
    // c2 sits safely outside (radius 330) except for vertex 0 (x=830, y=500) pushed inward by -95 past radius 300 (x=800)
    const c2 = makeDenseCircle('c2', 500, 500, 330, 260, 0, { dx: -95, dy: 0 });

    expect(hasContourIntersections([c1, c2])).toBe(true);
    const ptsResolver = findResolverIntersections([c1, c2]);
    const ptsBool = findBooleanIntersections([c1, c2]);
    expect(ptsResolver.length).toBeGreaterThan(0);
    expect(ptsBool.length).toBeGreaterThan(0);
  });

  it('reports zero intersections on clean concentric >450-segment contours', () => {
    const outer = makeDenseCircle('outer', 500, 500, 340, 260);
    const inner = makeDenseCircle('inner', 500, 500, 180, 240);

    expect(hasContourIntersections([outer, inner])).toBe(false);
    expect(findResolverIntersections([outer, inner])).toEqual([]);
    expect(findBooleanIntersections([outer, inner])).toEqual([]);
  });
});
