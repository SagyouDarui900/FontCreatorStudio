// @vitest-environment jsdom
// Regression tests for groupContoursWithHoles parent selection (direction 3,
// counter-fill investigation 2026-12-08): a contour whose boundary crosses
// the boundary of a larger containing contour must not become the parent
// of a hole it encloses. Otherwise a newly drawn stroke outline that
// encloses a counter steals the counter from the outer contour, the outer
// contour is rendered alone with nonzero, and the counter looks filled.
import { describe, it, expect } from 'vitest';
import { groupContoursWithHoles, groupContoursForRendering, getContoursBoundingBox, getContoursBoundingBoxAndNodeCount } from './bounds';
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
