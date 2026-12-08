// @vitest-environment jsdom
// Additional probe for the brush auto-union hole report (2026-12-08, HEAD f811886).
// Tests the case the first probe file did not cover: a stroke drawn fully
// inside the solid region of the letter (touching neither the outer wall
// nor the counter). Correct union behaviour keeps the stroke region filled.
// The union call passes the stroke id as solid ink, exactly as
// finalizeBrushDrawing does: without that role information a contour
// fully inside the outer is indistinguishable from a hole.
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

describe('brush auto-union stroke inside the solid region (repro probe)', () => {
  it('stroke fully inside the solid frame stays filled', () => {
    const outer = createRectContour(100, 100, 500, 500);
    const hole = createRectContour(200, 200, 400, 400);
    // Fully inside the solid frame (top-left corner region), touches nothing.
    const stroke = createRectContour(120, 120, 180, 180);
    const result = unionContours([outer, hole, stroke], 1.2, false, {
      solidIds: new Set([stroke.id]),
    });
    expect(isFilled(result, 150, 150)).toBe(true); // the stroke region
    expect(isFilled(result, 300, 300)).toBe(false); // counter centre
  });

  it('stroke fully inside the solid frame, larger patch', () => {
    const outer = createRectContour(100, 100, 500, 500);
    const hole = createRectContour(200, 200, 400, 400);
    // Wide patch inside the solid frame, still touches nothing.
    const stroke = createRectContour(110, 110, 190, 190);
    const result = unionContours([outer, hole, stroke], 1.2, false, {
      solidIds: new Set([stroke.id]),
    });
    expect(isFilled(result, 150, 150)).toBe(true);
    expect(isFilled(result, 300, 300)).toBe(false);
  });

  it('stroke fully covering the counter fills it (the stroke is ink)', () => {
    const outer = createRectContour(100, 100, 500, 500);
    const hole = createRectContour(200, 200, 400, 400);
    // Thick stroke covering the whole counter, inside the outer frame.
    // The counter region is filled because the stroke covers it; the
    // stroke must not be subtracted as a hole, and the counter must
    // not be added back as solid outside the stroke.
    const stroke = createRectContour(150, 150, 450, 450);
    const result = unionContours([outer, hole, stroke], 1.2, false, {
      solidIds: new Set([stroke.id]),
    });
    expect(isFilled(result, 300, 300)).toBe(true); // covered by the stroke
    expect(isFilled(result, 300, 170)).toBe(true); // stroke over the frame
    expect(isFilled(result, 120, 120)).toBe(true); // outer frame
  });
});
