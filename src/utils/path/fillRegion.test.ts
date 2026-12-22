// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import type { BezierNode, PathContour } from '../../types';
import { fillEnclosedRegionAtPoint } from './fillRegion';
import { createRectContour } from './shapes';
import {
  getContourPrecompute,
  isPointInContour,
  reverseContour,
} from './bounds';

function makeNode(
  id: string,
  x: number,
  y: number,
  handleIn: { x: number; y: number } | null = null,
  handleOut: { x: number; y: number } | null = null
): BezierNode {
  return {
    id,
    x,
    y,
    type: handleIn || handleOut ? 'smooth' : 'corner',
    handleIn,
    handleOut,
  };
}

function makeOpenLine(id: string, pts: Array<[number, number]>): PathContour {
  return {
    id,
    closed: false,
    nodes: pts.map(([x, y], idx) => makeNode(`${id}-n${idx}`, x, y)),
  };
}

function isEvenOddFilled(contours: PathContour[], x: number, y: number): boolean {
  let hits = 0;
  for (const c of contours) {
    if (!c.closed || c.nodes.length < 3) continue;
    if (isPointInContour({ x, y }, c)) {
      hits++;
    }
  }
  return hits % 2 === 1;
}

describe('fillEnclosedRegionAtPoint', () => {
  it('returns empty on empty canvas', () => {
    const res = fillEnclosedRegionAtPoint([], { x: 250, y: 250 });
    expect(res).toEqual({ ok: false, reason: 'empty' });
  });

  it('fills strictly enclosed center cell formed by 4 intersecting open lines (# grid) and rejects exterior', () => {
    // Vertical lines at x=200, x=400 (y: 100..500)
    // Horizontal lines at y=200, y=400 (x: 100..500)
    const grid = [
      makeOpenLine('v1', [
        [200, 100],
        [200, 500],
      ]),
      makeOpenLine('v2', [
        [400, 100],
        [400, 500],
      ]),
      makeOpenLine('h1', [
        [100, 200],
        [500, 200],
      ]),
      makeOpenLine('h2', [
        [100, 400],
        [500, 400],
      ]),
    ];

    const centerRes = fillEnclosedRegionAtPoint(grid, { x: 300, y: 300 }, { mode: 'separate' });
    expect(centerRes.ok).toBe(true);
    if (!centerRes.ok) return;
    expect(centerRes.method).toBe('closed_region');
    expect(centerRes.addedContours).toHaveLength(1);
    const created = centerRes.addedContours[0];
    expect(created.closed).toBe(true);
    expect(created.nodes).toHaveLength(4);
    expect(Math.round(getContourPrecompute(created).absArea)).toBe(40000); // 200 x 200
    expect(isPointInContour({ x: 300, y: 300 }, created)).toBe(true);
    expect(isPointInContour({ x: 150, y: 300 }, created)).toBe(false);

    // Exterior corner arm is open (not enclosed)
    const openArm = fillEnclosedRegionAtPoint(grid, { x: 150, y: 150 }, { mode: 'separate' });
    expect(openArm).toEqual({ ok: false, reason: 'not_closed' });
  });

  it('strictly refuses to fill a near-closed shape with a real gap (1.5 UPM)', () => {
    const almostRect: PathContour = {
      id: 'gap-path',
      closed: false,
      nodes: [
        makeNode('g0', 100, 100),
        makeNode('g1', 300, 100),
        makeNode('g2', 300, 300),
        makeNode('g3', 100, 300),
        makeNode('g4', 100, 101.5), // 1.5 UPM gap from (100, 100)
      ],
    };

    const res = fillEnclosedRegionAtPoint([almostRect], { x: 200, y: 200 });
    expect(res).toEqual({ ok: false, reason: 'not_closed' });
  });

  it('fills a curved closed lens formed by two intersecting cubic Bezier arcs and preserves handles', () => {
    // Upper arc from (100, 240) to (500, 240) bowing DOWN (y=480)
    const upperArc: PathContour = {
      id: 'arc-top',
      closed: false,
      nodes: [
        makeNode('ut0', 100, 240, null, { x: 220, y: 480 }),
        makeNode('ut1', 500, 240, { x: 380, y: 480 }, null),
      ],
    };
    // Lower arc from (100, 360) to (500, 360) bowing UP (y=120), crossing upperArc twice to form a lens around (300, 300)
    const lowerArc: PathContour = {
      id: 'arc-bot',
      closed: false,
      nodes: [
        makeNode('lb0', 100, 360, null, { x: 220, y: 120 }),
        makeNode('lb1', 500, 360, { x: 380, y: 120 }, null),
      ],
    };

    const res = fillEnclosedRegionAtPoint([upperArc, lowerArc], { x: 300, y: 300 }, { mode: 'separate' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.method).toBe('closed_region');
    expect(res.addedContours).toHaveLength(1);
    const lens = res.addedContours[0];
    expect(lens.closed).toBe(true);
    expect(lens.nodes.some((n) => n.handleIn !== null || n.handleOut !== null)).toBe(true);
    expect(isPointInContour({ x: 300, y: 300 }, lens)).toBe(true);
    expect(isPointInContour({ x: 300, y: 100 }, lens)).toBe(false);
  });

  it('fills an existing counter hole in merge mode by removing the hole contour, and in separate mode by adding a positive contour', () => {
    const outer = createRectContour(100, 100, 500, 500);
    const hole = reverseContour(createRectContour(200, 200, 400, 400));

    // Clicking on solid ink between outer & hole returns already_filled
    const solidRes = fillEnclosedRegionAtPoint([outer, hole], { x: 150, y: 150 });
    expect(solidRes).toEqual({ ok: false, reason: 'already_filled' });

    // Merge mode: removes hole
    const mergeRes = fillEnclosedRegionAtPoint([outer, hole], { x: 300, y: 300 }, { mode: 'merge' });
    expect(mergeRes.ok).toBe(true);
    if (mergeRes.ok) {
      expect(mergeRes.method).toBe('existing_hole');
      expect(mergeRes.removedHoleCount).toBe(1);
      expect(mergeRes.contours).toHaveLength(1);
      expect(mergeRes.contours[0].id).toBe(outer.id);
      expect(isEvenOddFilled(mergeRes.contours, 300, 300)).toBe(true);
    }

    // Separate mode: keeps outer & hole, adds a third positive contour over the hole
    const sepRes = fillEnclosedRegionAtPoint([outer, hole], { x: 300, y: 300 }, { mode: 'separate' });
    expect(sepRes.ok).toBe(true);
    if (sepRes.ok) {
      expect(sepRes.method).toBe('existing_hole');
      expect(sepRes.contours).toHaveLength(3);
      expect(sepRes.addedContours).toHaveLength(1);
      expect(getContourPrecompute(sepRes.addedContours[0]).signedArea).toBeGreaterThan(0);
      expect(isEvenOddFilled(sepRes.contours, 300, 300)).toBe(true);
    }
  });

  it('splits an existing hole cleanly when an open line crosses through the hole', () => {
    const outer = createRectContour(100, 100, 500, 500);
    const hole = reverseContour(createRectContour(200, 200, 400, 400));
    const divider = makeOpenLine('divider', [
      [300, 180],
      [300, 420],
    ]);

    // Click left half of the split hole (x=250, y=300)
    const sepLeft = fillEnclosedRegionAtPoint([outer, hole, divider], { x: 250, y: 300 }, { mode: 'separate' });
    expect(sepLeft.ok).toBe(true);
    if (sepLeft.ok) {
      expect(sepLeft.method).toBe('closed_region');
      expect(sepLeft.addedContours).toHaveLength(1);
      const half = sepLeft.addedContours[0];
      expect(isPointInContour({ x: 250, y: 300 }, half)).toBe(true);
      expect(isPointInContour({ x: 350, y: 300 }, half)).toBe(false);
    }

    // In merge mode, left half gets filled & merged with outer, while right half remains an empty hole
    const mergeLeft = fillEnclosedRegionAtPoint([outer, hole, divider], { x: 250, y: 300 }, { mode: 'merge' });
    expect(mergeLeft.ok).toBe(true);
    if (mergeLeft.ok) {
      const closedResult = mergeLeft.contours.filter((c) => c.closed);
      expect(isEvenOddFilled(closedResult, 250, 300)).toBe(true);
      expect(isEvenOddFilled(closedResult, 350, 300)).toBe(false);
      // Open line remains untouched
      expect(mergeLeft.contours.some((c) => c.id === 'divider' && !c.closed)).toBe(true);
    }
  });

  it('preserves a floating hollow island inside a filled region (punches island hole)', () => {
    const outerFrame = makeOpenLine('frame', [
      [100, 100],
      [500, 100],
      [500, 500],
      [100, 500],
      [100, 100],
    ]);
    // Floating closed ring inside frame: outer [200..400], inner hole [250..350]
    const islandOuter = createRectContour(200, 200, 400, 400);
    const islandHole = reverseContour(createRectContour(250, 250, 350, 350));

    // Click in the white gap between outerFrame (100..500) and islandOuter (200..400)
    const res = fillEnclosedRegionAtPoint(
      [outerFrame, islandOuter, islandHole],
      { x: 150, y: 150 },
      { mode: 'separate' }
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    // Should create outer contour [100..500] and a hole [200..400] for the island
    expect(res.addedContours).toHaveLength(2);
    expect(isEvenOddFilled(res.addedContours, 150, 150)).toBe(true);
    expect(isEvenOddFilled(res.addedContours, 300, 300)).toBe(false);
  });

  it('merges a newly filled adjacent closed cell cleanly with existing solid contours in merge mode', () => {
    const solidLeft = createRectContour(100, 100, 300, 400);
    const rightWall = makeOpenLine('right-wall', [
      [300, 100],
      [500, 100],
      [500, 400],
      [300, 400],
    ]);

    const res = fillEnclosedRegionAtPoint([solidLeft, rightWall], { x: 400, y: 250 }, { mode: 'merge' });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const closedResult = res.contours.filter((c) => c.closed);
    expect(closedResult).toHaveLength(1);
    expect(Math.round(getContourPrecompute(closedResult[0]).absArea)).toBe(120000); // 400 x 300
    expect(isEvenOddFilled(closedResult, 200, 250)).toBe(true);
    expect(isEvenOddFilled(closedResult, 400, 250)).toBe(true);
  });
});
