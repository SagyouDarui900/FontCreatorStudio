// @vitest-environment jsdom
// Regression tests for groupContoursWithHoles parent selection (direction 3,
// counter-fill investigation 2026-12-08): a contour whose boundary crosses
// the boundary of a larger containing contour must not become the parent
// of a hole it encloses. Otherwise a newly drawn stroke outline that
// encloses a counter steals the counter from the outer contour, the outer
// contour is rendered alone with nonzero, and the counter looks filled.
import { describe, it, expect } from 'vitest';
import {
  groupContoursWithHoles,
  groupContoursForRendering,
  getContoursBoundingBox,
  getContoursBoundingBoxAndNodeCount,
  isContourContained,
  normalizeGlyphContoursWinding,
} from './bounds';
import { contoursToSvgPath, getContourSvgPath } from './svg';
import { createRectContour } from './shapes';
import type { PathContour } from '../../types';

function rect(id: string, x1: number, y1: number, x2: number, y2: number): PathContour {
  const c = createRectContour(x1, y1, x2, y2);
  c.id = id;
  return c;
}

function groupOf(groups: PathContour[][], id: string): PathContour[] | undefined {
  return groups.find((g) => g.some((c) => c.id === id));
}

describe('groupContoursWithHoles crossing-parent exclusion', () => {
  it('a stroke outline crossing the counter and the outer wall does not steal the counter', () => {
    const outer = rect('outer', 100, 100, 600, 600);
    const hole = rect('hole', 200, 200, 400, 400);
    // Thick horizontal stroke outline: encloses the counter, is smaller
    // than the outer contour, and crosses both outer walls.
    const stroke = rect('stroke', 50, 150, 650, 450);

    const groups = groupContoursWithHoles([outer, hole, stroke]);
    expect(groups.length).toBe(2);
    expect(groupOf(groups, 'outer')?.map((c) => c.id).sort()).toEqual(['hole', 'outer']);
    expect(groupOf(groups, 'stroke')?.map((c) => c.id)).toEqual(['stroke']);

    // Rendering outcome: the outer+hole group stays evenodd (hole empty),
    // the stroke is its own nonzero group.
    const rendered = groupContoursForRendering([outer, hole, stroke]);
    expect(rendered.length).toBe(2);
    expect(rendered.find((g) => g.id.includes('outer'))?.fillRule).toBe('evenodd');
    expect(rendered.find((g) => g.id === 'stroke')?.fillRule).toBe('nonzero');
  });

  it('a loop around the counter that sticks out of the outer contour does not steal the counter', () => {
    const outer = rect('outer', 100, 100, 600, 600);
    const hole = rect('hole', 200, 200, 400, 400);
    // Closed loop around the counter, sticking out of the right wall.
    const loop = rect('loop', 150, 150, 650, 450);

    const groups = groupContoursWithHoles([outer, hole, loop]);
    expect(groups.length).toBe(2);
    expect(groupOf(groups, 'outer')?.map((c) => c.id).sort()).toEqual(['hole', 'outer']);
    expect(groupOf(groups, 'loop')?.map((c) => c.id)).toEqual(['loop']);
  });

  it('a 回-like outer/hole/island nesting stays one group', () => {
    const outer = rect('outer', 100, 100, 600, 600);
    const hole = rect('hole', 200, 200, 400, 400);
    const island = rect('island', 250, 250, 350, 350);

    const groups = groupContoursWithHoles([outer, hole, island]);
    expect(groups.length).toBe(1);
    expect(groups[0].map((c) => c.id).sort()).toEqual(['hole', 'island', 'outer']);

    const rendered = groupContoursForRendering([outer, hole, island]);
    expect(rendered.length).toBe(1);
    expect(rendered[0].fillRule).toBe('evenodd');
  });

  it('an independent overlapping stroke crossing the outer contour does not break the hole grouping', () => {
    const outer = rect('outer', 100, 100, 600, 600);
    const hole = rect('hole', 200, 200, 400, 400);
    // Overlaps the outer contour and crosses its boundary, but does not
    // contain the hole, so it must not disqualify the outer as parent.
    const stroke = rect('stroke', 450, 150, 850, 550);

    const groups = groupContoursWithHoles([outer, hole, stroke]);
    expect(groups.length).toBe(2);
    expect(groupOf(groups, 'outer')?.map((c) => c.id).sort()).toEqual(['hole', 'outer']);
    expect(groupOf(groups, 'stroke')?.map((c) => c.id)).toEqual(['stroke']);
  });

  it('mere boundary contact (collinear overlap) does not break the hole grouping', () => {
    const outer = rect('outer', 100, 100, 600, 600);
    const hole = rect('hole', 200, 200, 400, 400);
    // Touches the outer contour: its left edge lies on the outer right
    // edge (collinear overlap), but the boundaries do not cross.
    const touching = rect('touching', 600, 300, 700, 400);

    const groups = groupContoursWithHoles([outer, hole, touching]);
    expect(groups.length).toBe(2);
    expect(groupOf(groups, 'outer')?.map((c) => c.id).sort()).toEqual(['hole', 'outer']);
    expect(groupOf(groups, 'touching')?.map((c) => c.id)).toEqual(['touching']);
  });

  it('mere boundary contact (shared corner point) does not break the hole grouping', () => {
    const outer = rect('outer', 100, 100, 600, 600);
    const hole = rect('hole', 200, 200, 400, 400);
    // Touches the outer contour at exactly one corner point.
    const touching = rect('touching', 600, 600, 700, 700);

    const groups = groupContoursWithHoles([outer, hole, touching]);
    expect(groups.length).toBe(2);
    expect(groupOf(groups, 'outer')?.map((c) => c.id).sort()).toEqual(['hole', 'outer']);
    expect(groupOf(groups, 'touching')?.map((c) => c.id)).toEqual(['touching']);
  });
});

describe('getContoursBoundingBoxAndNodeCount (cause 7 single scan)', () => {
  it('returns the same bounding box as getContoursBoundingBox plus the total node count', () => {
    const outer = rect('outer', 100, 100, 600, 600);
    const hole = rect('hole', 200, 200, 400, 400);
    const contours = [outer, hole];
    const expectedNodes = outer.nodes.length + hole.nodes.length;

    const { bbox, totalNodes } = getContoursBoundingBoxAndNodeCount(contours);
    expect(totalNodes).toBe(expectedNodes);
    expect(bbox).toEqual(getContoursBoundingBox(contours));
  });

  it('counts nodes and bounds of a curve contour with handles', () => {
    const curve: PathContour = {
      id: 'curve',
      closed: true,
      nodes: [
        { id: 'n1', x: 0, y: 0, type: 'smooth', handleIn: null, handleOut: { x: 100, y: 0 } },
        { id: 'n2', x: 200, y: 0, type: 'smooth', handleIn: { x: 100, y: 200 }, handleOut: null },
        { id: 'n3', x: 100, y: 300, type: 'corner', handleIn: null, handleOut: null },
      ],
    };
    const { bbox, totalNodes } = getContoursBoundingBoxAndNodeCount([curve]);
    expect(totalNodes).toBe(3);
    expect(bbox.minX).toBe(0);
    expect(bbox.maxX).toBe(200);
    expect(bbox.minY).toBe(0);
    // The cubic bulge extends past the 300 anchor line.
    expect(bbox.maxY).toBeGreaterThanOrEqual(300);
  });
});

describe('per-contour caches across drag frames (B-new-2)', () => {
  it('getContourSvgPath returns the same string for the same object and formats a replaced object', () => {
    const c = rect('c', 100, 100, 600, 600);
    expect(getContourSvgPath(c)).toBe(contoursToSvgPath([c]));
    expect(getContourSvgPath(c)).toBe(getContourSvgPath(c));
    const moved = rect('c', 120, 100, 620, 600);
    expect(getContourSvgPath(moved)).not.toBe(getContourSvgPath(c));
    expect(getContourSvgPath(moved)).toBe(contoursToSvgPath([moved]));
  });

  it('fresh arrays sharing contour objects regroup identically with identical path strings', () => {
    const outer = rect('outer', 100, 100, 600, 600);
    const hole = rect('hole', 200, 200, 400, 400);
    const stroke = rect('stroke', 700, 100, 900, 300);
    const contours = [outer, hole, stroke];
    const first = groupContoursForRendering(contours);
    // A drag frame hands out a new array with the same contour objects.
    const second = groupContoursForRendering([...contours]);
    expect(second.map((g) => g.id).sort()).toEqual(first.map((g) => g.id).sort());
    for (const g of first) {
      expect(second.find((x) => x.id === g.id)?.d).toBe(g.d);
      expect(second.find((x) => x.id === g.id)?.fillRule).toBe(g.fillRule);
    }
  });

  it('replacing one contour (a drag frame) updates its group and path, others keep theirs', () => {
    const outer = rect('outer', 100, 100, 600, 600);
    const hole = rect('hole', 200, 200, 400, 400);
    const stroke = rect('stroke', 700, 100, 900, 300);
    const before = groupContoursForRendering([outer, hole, stroke]);
    expect(before.length).toBe(2);
    const strokeBefore = before.find((g) => g.id === 'stroke')!;
    // Drag the hole outside the outer contour: it becomes its own group.
    // Only the hole object is replaced; outer and stroke keep identity,
    // so their cached pair results must not leak the old grouping.
    const movedHole = rect('hole', 700, 400, 900, 600);
    const after = groupContoursForRendering([outer, movedHole, stroke]);
    expect(after.length).toBe(3);
    expect(after.find((g) => g.id === 'hole')?.fillRule).toBe('nonzero');
    expect(after.find((g) => g.id === 'hole')?.d).toBe(contoursToSvgPath([movedHole]));
    expect(after.find((g) => g.id === 'stroke')?.d).toBe(strokeBefore.d);
    expect(after.find((g) => g.id === 'outer')?.d).toBe(contoursToSvgPath([outer]));
  });
});

describe('auto-union hole & solidIds containment edge cases', () => {
  it('recognizes thin-wall counter holes (>95% area ratio) inside their outer contour', () => {
    const outer = rect('outer-thin', 100, 100, 900, 900);
    const hole = rect('hole-thin', 110, 110, 890, 890); // 780^2 / 800^2 = 0.9506
    expect(isContourContained(hole, outer)).toBe(true);
    const groups = groupContoursWithHoles([outer, hole]);
    expect(groups).toHaveLength(1);
    expect(groups[0].map((c) => c.id)).toEqual(['outer-thin', 'hole-thin']);
  });

  it('recognizes concave U-shaped counter holes whose bbox center lies outside the outer contour', () => {
    const outerU: PathContour = {
      id: 'outer-u',
      closed: true,
      nodes: [
        { id: '1', x: 100, y: 100, type: 'corner' },
        { id: '2', x: 180, y: 100, type: 'corner' },
        { id: '3', x: 180, y: 320, type: 'corner' },
        { id: '4', x: 320, y: 320, type: 'corner' },
        { id: '5', x: 320, y: 100, type: 'corner' },
        { id: '6', x: 400, y: 100, type: 'corner' },
        { id: '7', x: 400, y: 400, type: 'corner' },
        { id: '8', x: 100, y: 400, type: 'corner' },
      ],
    };
    const holeU: PathContour = {
      id: 'hole-u',
      closed: true,
      nodes: [
        { id: 'h1', x: 120, y: 120, type: 'corner' },
        { id: 'h2', x: 160, y: 120, type: 'corner' },
        { id: 'h3', x: 160, y: 340, type: 'corner' },
        { id: 'h4', x: 340, y: 340, type: 'corner' },
        { id: 'h5', x: 340, y: 120, type: 'corner' },
        { id: 'h6', x: 380, y: 120, type: 'corner' },
        { id: 'h7', x: 380, y: 380, type: 'corner' },
        { id: 'h8', x: 120, y: 380, type: 'corner' },
      ],
    };
    expect(isContourContained(holeU, outerU)).toBe(true);
    expect(groupContoursWithHoles([outerU, holeU])).toHaveLength(1);
  });

  it('prevents solidIds strokes from stealing holes or flipping solid ink to hole winding', () => {
    const outer = rect('outer', 200, 200, 350, 350);
    const hole = rect('hole', 240, 240, 300, 300);
    const bigStroke = rect('stroke', 100, 150, 302, 450);

    const groups = groupContoursWithHoles([outer, hole, bigStroke], {
      solidIds: new Set([bigStroke.id]),
    });
    expect(groups).toHaveLength(2);
    expect(groupOf(groups, 'outer')?.map((c) => c.id).sort()).toEqual(['hole', 'outer']);
    expect(groupOf(groups, 'stroke')?.map((c) => c.id)).toEqual(['stroke']);

    const innerSolid = rect('inner-solid', 210, 210, 230, 230);
    const normalized = normalizeGlyphContoursWinding(
      [outer, hole, innerSolid],
      new Set([innerSolid.id])
    );
    const signedArea = (c: PathContour) => {
      let a = 0;
      for (let i = 0; i < c.nodes.length; i++) {
        const p1 = c.nodes[i];
        const p2 = c.nodes[(i + 1) % c.nodes.length];
        a += p1.x * p2.y - p2.x * p1.y;
      }
      return a / 2;
    };
    expect(signedArea(normalized.find((c) => c.id === 'outer')!)).toBeGreaterThan(0);
    expect(signedArea(normalized.find((c) => c.id === 'hole')!)).toBeLessThan(0);
    expect(signedArea(normalized.find((c) => c.id === 'inner-solid')!)).toBeGreaterThan(0);
  });
});

