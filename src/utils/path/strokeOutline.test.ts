import { describe, it, expect } from 'vitest';
import { strokePointsToOutline } from './stroke_modules/outlineSubdivided';
import type { StrokePoint, PathContour, UserPenPreset } from '../../types';

function makeLinePoints(): StrokePoint[] {
  const pts: StrokePoint[] = [];
  for (let i = 0; i <= 20; i++) {
    pts.push({
      x: 100 + i * 20,
      y: 500,
      pressure: 0.2 + (i / 20) * 0.8,
      time: i * 16,
      pointerType: 'pen',
    });
  }
  return pts;
}

function bboxHeight(contour: PathContour): number {
  const ys = contour.nodes.map((n) => n.y);
  return Math.max(...ys) - Math.min(...ys);
}

function basePreset(overrides: Partial<UserPenPreset>): UserPenPreset {
  return {
    id: 'test-preset',
    name: 'test',
    isCustom: true,
    brushStyle: 'brush',
    brushWidth: 40,
    pressureSensitivity: 'high',
    autoSmoothBrush: true,
    smoothStrength: 'standard',
    smoothPreserveCorners: true,
    autoUnionBrush: true,
    ...overrides,
  };
}

describe('strokePointsToOutline - extended preset fields', () => {
  it('inkBleed widens the outline', () => {
    const pts = makeLinePoints();
    const plain = strokePointsToOutline(pts, 40, 'brush', true, 'high', undefined, 50, {
      customPreset: basePreset({}),
    });
    const bled = strokePointsToOutline(pts, 40, 'brush', true, 'high', undefined, 50, {
      customPreset: basePreset({ inkBleed: 100 }),
    });
    expect(bboxHeight(bled)).toBeGreaterThan(bboxHeight(plain));
  });

  it('constantWidth keeps the outline width uniform despite pressure change', () => {
    const pts = makeLinePoints();
    const varied = strokePointsToOutline(pts, 40, 'brush', true, 'high', undefined, 50, {
      customPreset: basePreset({}),
    });
    const uniform = strokePointsToOutline(pts, 40, 'brush', true, 'high', undefined, 50, {
      customPreset: basePreset({ constantWidth: true }),
    });
    expect(bboxHeight(uniform)).toBeLessThan(bboxHeight(varied));
    expect(bboxHeight(uniform)).toBeGreaterThan(30);
  });

  it('axisSlant shears the outline', () => {
    const pts = makeLinePoints();
    const plain = strokePointsToOutline(pts, 40, 'brush', true, 'high', undefined, 50, {
      customPreset: basePreset({}),
    });
    const slanted = strokePointsToOutline(pts, 40, 'brush', true, 'high', undefined, 50, {
      customPreset: basePreset({ axisSlant: 30 }),
    });
    const plainXs = plain.nodes.map((n) => n.x);
    const slantedXs = slanted.nodes.map((n) => n.x);
    expect(Math.max(...slantedXs) - Math.min(...slantedXs)).not.toBeCloseTo(
      Math.max(...plainXs) - Math.min(...plainXs),
      0
    );
  });
});

describe('L10 start-cap sharp threshold matches the end cap (2.5)', () => {
  it('gives a preset-less stroke the same sharp start tip as a preset stroke when the start half-width is between 2.0 and 2.5', () => {
    // Slow horizontal stroke, width 7: the start half-width lands at
    // about 2.32 (with smoothed brush direction weight), inside the
    // (2.0, 2.5] band where the old preset-less threshold (2.0) produced
    // a round cap while the preset path (2.5) produced a sharp tip.
    const pts: StrokePoint[] = [0, 1, 2, 3].map((i) => ({
      x: 100 + i * 30,
      y: 100,
      pressure: 0.5,
      time: i * 500,
      pointerType: 'mouse' as const,
    }));
    const noPreset = strokePointsToOutline(pts, 7, 'brush', true, 'off', null, 0);
    const withPreset = strokePointsToOutline(pts, 7, 'brush', true, 'off', null, 0, {
      customPreset: {},
    });
    expect(noPreset.nodes.map((n) => [n.x, n.y])).toEqual(
      withPreset.nodes.map((n) => [n.x, n.y])
    );
    // Sharp tip: the leftmost point is the tip, about 2.67 past the
    // stroke start (startHalfW 2.32 * 1.15), not the round-cap edge.
    const minX = Math.min(...noPreset.nodes.map((n) => n.x));
    expect(minX).toBeCloseTo(97.33, 1);
    const tip = noPreset.nodes.find((n) => n.x === minX);
    expect(tip?.y).toBeCloseTo(100, 0);
  });
});

describe('corner preservation, hairpin safety, and geometric multi-segment snapping', () => {
  it('sharp / sharp_round snap intermediate near-orthogonal segments instead of only the last segment', () => {
    // 3-segment staircase with a slight 3-degree wobble on the FIRST horizontal segment
    const pts: StrokePoint[] = [];
    for (let i = 0; i <= 15; i++) {
      const t = i / 15;
      pts.push({ x: 100 + t * 200, y: 200 + t * 10, pressure: 0.5, pointerType: 'pen' });
    }
    for (let i = 1; i <= 15; i++) {
      const t = i / 15;
      pts.push({ x: 300, y: 210 + t * 200, pressure: 0.5, pointerType: 'pen' });
    }
    for (let i = 1; i <= 15; i++) {
      const t = i / 15;
      pts.push({ x: 300 + t * 150, y: 410 + t * 50, pressure: 0.5, pointerType: 'pen' });
    }
    const sharp = strokePointsToOutline(pts, 20, 'sharp', false, 'off', null, 0);
    // First horizontal leg (x 100..300) should snap flat near y=200 (upper y=190, lower y=210)
    const topLeft = sharp.nodes.filter((n) => n.x <= 115 && n.y < 200);
    const topCorner = sharp.nodes.filter((n) => n.x >= 285 && n.x <= 315 && n.y <= 210);
    expect(topLeft.length).toBeGreaterThan(0);
    expect(topCorner.length).toBeGreaterThan(0);
    expect(Math.abs(topLeft[0].y - 190)).toBeLessThanOrEqual(2);
    expect(Math.abs(topCorner[0].y - 190)).toBeLessThanOrEqual(2);
  });

  it('produces a clean non-bow-tie inner edge on sharp 90-deg bends with minWidth=40 and high smoothing', () => {
    const pts: StrokePoint[] = [];
    for (let i = 0; i <= 15; i++) {
      pts.push({ x: 200 + i * 10, y: 200, pressure: 0.5, pointerType: 'pen' });
    }
    for (let i = 1; i <= 15; i++) {
      pts.push({ x: 350, y: 200 + i * 10, pressure: 0.5, pointerType: 'pen' });
    }
    const contour = strokePointsToOutline(pts, 40, 'brush', true, 'off', null, 80, {
      customPreset: basePreset({ minWidth: 40, smoothPreserveCorners: true }),
    });
    expect(contour.closed).toBe(true);
    // Corner vertex area should retain crisp bend nodes near (350, 200) rather than rounding deep inward
    const cornerNodes = contour.nodes.filter((n) => n.x >= 325 && n.x <= 375 && n.y >= 175 && n.y <= 225);
    expect(cornerNodes.length).toBeGreaterThan(0);
    // Inner offset corner should stay cleanly around (330, 220) without shooting past x=350
    const overshotInner = contour.nodes.filter((n) => n.x > 335 && n.x < 350 && n.y > 215 && n.y < 230);
    expect(overshotInner.length).toBe(0);
  });

  it('handles tight 170-deg hairpin bends without degenerate or NaN coordinates', () => {
    const pts: StrokePoint[] = [];
    for (let i = 0; i <= 12; i++) {
      pts.push({ x: 200 + i * 15, y: 300, pressure: 0.6, time: i * 16, pointerType: 'pen' });
    }
    for (let i = 1; i <= 12; i++) {
      pts.push({ x: 380 - i * 15, y: 300 + i * 2, pressure: 0.6, time: (12 + i) * 16, pointerType: 'pen' });
    }
    const contour = strokePointsToOutline(pts, 36, 'brush', true, 'normal', null, 50);
    expect(contour.closed).toBe(true);
    expect(contour.nodes.length).toBeGreaterThan(6);
    for (const n of contour.nodes) {
      expect(Number.isFinite(n.x)).toBe(true);
      expect(Number.isFinite(n.y)).toBe(true);
    }
  });
});
