// @vitest-environment jsdom
// Second probe: a counter enclosed by several separate stroke ribbons
// (no single contour contains the hole), and a looping centreline outline.
// This matches a real kana glyph more closely than outer+hole rectangles.
import { describe, it, expect } from 'vitest';
import { unionContours } from './booleanOperations';
import { strokePointsToOutline } from './stroke_modules/outlineSubdivided';
import { createRectContour } from './shapes';
import type { PathContour, StrokePoint } from '../../types';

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

describe('counter enclosed by separate ribbons', () => {
  // Frame: top/bottom/left/right bars, hole [200,200]-[400,400] is a void
  // enclosed by four contours, contained in none of them.
  const frame = () => [
    createRectContour(100, 100, 500, 200),
    createRectContour(100, 400, 500, 500),
    createRectContour(100, 100, 200, 500),
    createRectContour(400, 100, 500, 500),
  ];

  it('frame alone keeps the void empty after union', () => {
    const result = unionContours(frame(), 1.2, false);
    expect(isFilled(result, 300, 300)).toBe(false);
    expect(isFilled(result, 150, 150)).toBe(true);
  });

  it('stroke on the outer wall keeps the void empty', () => {
    const stroke = createRectContour(50, 120, 200, 180);
    const result = unionContours([...frame(), stroke], 1.2, false, {
      solidIds: new Set([stroke.id]),
    });
    expect(isFilled(result, 300, 300)).toBe(false);
  });

  it('stroke crossing the void fills only its strip', () => {
    const stroke = createRectContour(150, 280, 550, 320);
    const result = unionContours([...frame(), stroke], 1.2, false, {
      solidIds: new Set([stroke.id]),
    });
    expect(isFilled(result, 300, 300)).toBe(true);
    expect(isFilled(result, 250, 250)).toBe(false);
    expect(isFilled(result, 350, 350)).toBe(false);
  });
});

describe('looping brush centreline outline', () => {
  it('a circular stroke outline is a ring, centre stays empty', () => {
    const pts: StrokePoint[] = [];
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      pts.push({ x: 300 + 100 * Math.cos(a), y: 300 + 100 * Math.sin(a), pressure: 0.5, time: i * 10, pointerType: 'pen' });
    }
    const outline = strokePointsToOutline(pts, 40, 'brush', true, 'off', null, 0);
    // Even-odd fill over the single outline contour.
    expect(isFilled([outline], 300, 300)).toBe(false);
    expect(isFilled([outline], 300, 200)).toBe(true);
  });
});
