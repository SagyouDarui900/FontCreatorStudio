// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { snapStudioPointToGuides } from './useRadicalCanvas';

describe('studio snap (M22 center-aligned grid, L19 single implementation)', () => {
  it('snaps to a fixed key line first', () => {
    const res = snapStudioPointToGuides(
      { x: 505, y: 505 },
      12,
      { isSnapEnabled: true, showGrid: true, gridSize: 50 }
    );
    expect(res.point).toEqual({ x: 500, y: 500 });
    expect(res.snapX).toBe(500);
    expect(res.snapY).toBe(500);
  });

  it('snaps to the center-aligned grid using the main gridSize', () => {
    const res = snapStudioPointToGuides(
      { x: 605, y: 605 },
      12,
      { isSnapEnabled: true, showGrid: true, gridSize: 50 }
    );
    expect(res.point).toEqual({ x: 600, y: 600 });
    expect(res.snapX).toBe(600);
    expect(res.snapY).toBe(600);
  });

  it('center-aligns instead of origin-aligning when gridSize does not divide 500', () => {
    // Center-aligned: round((600 - 500) / 128) * 128 + 500 = 628.
    // Origin-aligned would give round(600 / 128) * 128 = 640.
    const res = snapStudioPointToGuides(
      { x: 600, y: 500 },
      40,
      { isSnapEnabled: true, showGrid: true, gridSize: 128 }
    );
    expect(res.point.x).toBe(628);
    expect(res.snapX).toBe(628);
  });

  it('defaults the grid interval to 50 when gridSize is unset', () => {
    const res = snapStudioPointToGuides(
      { x: 605, y: 605 },
      12,
      { isSnapEnabled: true, showGrid: true }
    );
    expect(res.point).toEqual({ x: 600, y: 600 });
  });

  it('does not grid-snap when the grid is hidden', () => {
    const res = snapStudioPointToGuides(
      { x: 605, y: 605 },
      12,
      { isSnapEnabled: true, showGrid: false, gridSize: 50 }
    );
    expect(res.point).toEqual({ x: 605, y: 605 });
    expect(res.snapX).toBe(null);
    expect(res.snapY).toBe(null);
  });

  it('does not snap at all when snapping is disabled', () => {
    const res = snapStudioPointToGuides(
      { x: 505, y: 505 },
      12,
      { isSnapEnabled: false, showGrid: true, gridSize: 50 }
    );
    expect(res.point).toEqual({ x: 505, y: 505 });
    expect(res.snapX).toBe(null);
    expect(res.snapY).toBe(null);
  });

  it('leaves points outside the snap distance untouched', () => {
    const res = snapStudioPointToGuides(
      { x: 620, y: 620 },
      12,
      { isSnapEnabled: true, showGrid: true, gridSize: 50 }
    );
    expect(res.point).toEqual({ x: 620, y: 620 });
  });
});
