import { describe, expect, it } from 'vitest';
import { getStabilizerRadiusCanvas, stepLazyStringStabilizer } from './brushStabilizer';

describe('brushStabilizer', () => {
  it('maps strength 0..100 inversely with zoom to keep screen feel consistent', () => {
    expect(getStabilizerRadiusCanvas(0, 1)).toBe(0);
    expect(getStabilizerRadiusCanvas(-10, 2)).toBe(0);
    expect(getStabilizerRadiusCanvas(50, 1)).toBeCloseTo(21, 4);
    expect(getStabilizerRadiusCanvas(50, 2)).toBeCloseTo(10.5, 4);
    expect(getStabilizerRadiusCanvas(100, 0.5)).toBeCloseTo(84, 4);
  });

  it('passes raw target through immediately when string length is 0', () => {
    const target = { x: 12, y: 34 };
    expect(stepLazyStringStabilizer({ x: 0, y: 0 }, target, 0)).toEqual(target);
  });

  it('holds anchor stationary inside the slack radius', () => {
    const anchor = { x: 100, y: 100 };
    expect(stepLazyStringStabilizer(anchor, { x: 110, y: 105 }, 20)).toBe(anchor);
  });

  it('pulls anchor smoothly along the taut vector once distance exceeds slack radius', () => {
    const anchor = { x: 0, y: 0 };
    const next = stepLazyStringStabilizer(anchor, { x: 50, y: 0 }, 20);
    expect(next.x).toBeCloseTo(30, 5);
    expect(next.y).toBeCloseTo(0, 5);

    const diag = stepLazyStringStabilizer(anchor, { x: 30, y: 40 }, 20);
    // distance is 50, slack is 20, so anchor travels 30 units along (0.6, 0.8)
    expect(diag.x).toBeCloseTo(18, 5);
    expect(diag.y).toBeCloseTo(24, 5);
  });
});
