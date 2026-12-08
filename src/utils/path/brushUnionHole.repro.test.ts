// @vitest-environment jsdom
// Reproduction probe for the brush auto-union hole report (2026-12-08, HEAD f811886).
// Not a regression test for the shipped suite: rect contours stand in for
// the closed outline strokePointsToOutline produces for a brush stroke.
// unionContours is the function finalizeBrushDrawing calls when
// autoUnionBrush is true (src/hooks/useBrushDrawing.ts). The stroke id is
// passed as solid ink, exactly as finalizeBrushDrawing does.
import { describe, it, expect } from 'vitest';
import { unionContours } from './booleanOperations';
import { createRectContour } from './shapes';
import type { PathContour } from '../../types';

// Even-odd point-in-fill over the resulting contour polygons.
function isFilled(contours: PathContour[], x: number, y: number): boolean {
  let inside = false;
  for (const c of contours) {
    const pts = c.nodes;
    for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
      const xa = pts[a].x;
      const ya = pts[a].y;
      const xb = pts[b].x;
      const yb = pts[b].y;
      if (ya > y !== yb > y && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) {
        inside = !inside;
      }
    }
  }
  return inside;
}

describe('brush auto-union over a counter (repro probe)', () => {
  it('stroke touching only the outer wall keeps the counter empty', () => {
    const outer = createRectContour(100, 100, 500, 500);
    const hole = createRectContour(200, 200, 400, 400);
    // Bar overlapping the left wall only; it never reaches the hole.
    const stroke = createRectContour(50, 150, 200, 190);
    const result = unionContours([outer, hole, stroke], 1.2, false, {
      solidIds: new Set([stroke.id]),
    });
    expect(isFilled(result, 300, 300)).toBe(false); // counter centre
    expect(isFilled(result, 150, 170)).toBe(true); // the stroke itself
    expect(isFilled(result, 150, 150)).toBe(true); // outer frame
  });

  it('stroke crossing the counter fills only the strip it covers', () => {
    const outer = createRectContour(100, 100, 500, 500);
    const hole = createRectContour(200, 200, 400, 400);
    // Horizontal bar through the whole glyph, y 280-320.
    const stroke = createRectContour(150, 280, 550, 320);
    const result = unionContours([outer, hole, stroke], 1.2, false, {
      solidIds: new Set([stroke.id]),
    });
    expect(isFilled(result, 300, 300)).toBe(true); // inside the bar: filled, correct
    expect(isFilled(result, 250, 250)).toBe(false); // counter, outside the bar
    expect(isFilled(result, 350, 350)).toBe(false); // counter, outside the bar
    expect(isFilled(result, 250, 220)).toBe(false); // counter, above the bar
  });

  it('stroke fully inside the counter becomes an island, rest of counter stays empty', () => {
    const outer = createRectContour(100, 100, 500, 500);
    const hole = createRectContour(200, 200, 400, 400);
    const stroke = createRectContour(250, 250, 350, 350);
    const result = unionContours([outer, hole, stroke], 1.2, false, {
      solidIds: new Set([stroke.id]),
    });
    expect(isFilled(result, 300, 300)).toBe(true); // the island
    expect(isFilled(result, 220, 220)).toBe(false); // counter, outside the island
  });

  it('small counter (20x20, area 400) survives a stroke on the outer wall', () => {
    const outer = createRectContour(100, 100, 500, 500);
    const hole = createRectContour(290, 290, 310, 310);
    const stroke = createRectContour(50, 150, 200, 190);
    const result = unionContours([outer, hole, stroke], 1.2, false, {
      solidIds: new Set([stroke.id]),
    });
    expect(isFilled(result, 300, 300)).toBe(false);
  });
});
