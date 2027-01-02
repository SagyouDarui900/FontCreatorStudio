import { describe, expect, it } from 'vitest';
import {
  computeStabilizerCatchUpPoints,
  getStabilizerRadiusCanvas,
  stepLazyStringStabilizer,
} from './brushStabilizer';
import type { StrokePoint } from '../../types';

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

  it('generates catch-up points terminating at targetPoint while preserving tangent and pressure', () => {
    const prevAnchor = { x: 80, y: 100 };
    const lastPt: StrokePoint = {
      x: 100,
      y: 100,
      pressure: 0.8,
      time: 1000,
      pointerType: 'pen',
    };
    const catchUp = computeStabilizerCatchUpPoints(lastPt, { x: 140, y: 110 }, prevAnchor, 5, 0.2);
    expect(catchUp.length).toBeGreaterThanOrEqual(4);
    const tail = catchUp[catchUp.length - 1];
    expect(tail.x).toBeCloseTo(140, 4);
    expect(tail.y).toBeCloseTo(110, 4);
    expect(tail.pressure).toBeCloseTo(0.2, 4);
    expect(tail.pointerType).toBe('pen');
    // Tangent-preserving quadratic Bézier keeps initial exit near y=100 before curving toward y=110
    expect(catchUp[0].y).toBeLessThan(102);
  });
});
