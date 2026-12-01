// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  RADICAL_PLACEMENT_GUIDE_BOXES,
  convertUpmYToStudioSpace,
} from './RadicalCanvasArea';
import { getRadicalPlacementTargetBox } from '../../utils/path/transform';

describe('studio baseline conversion to 1000 space (M19)', () => {
  it('leaves the baseline unchanged at UPM 1000', () => {
    expect(convertUpmYToStudioSpace(800, 1000)).toBe(800);
    expect(convertUpmYToStudioSpace(0, 1000)).toBe(0);
    expect(convertUpmYToStudioSpace(1000, 1000)).toBe(1000);
  });

  it('scales the UPM 2048 baseline into the 1000 box', () => {
    // Default baseline at UPM 2048 is 1638 (0.8 * 2048); in studio
    // space that is 1638 * 1000 / 2048 = 800.
    expect(convertUpmYToStudioSpace(1638, 2048)).toBe(800);
    expect(convertUpmYToStudioSpace(2048, 2048)).toBe(1000);
  });

  it('falls back to UPM 1000 for missing or invalid unitsPerEm', () => {
    expect(convertUpmYToStudioSpace(800, undefined)).toBe(800);
    expect(convertUpmYToStudioSpace(800, 0)).toBe(800);
    expect(convertUpmYToStudioSpace(800, NaN)).toBe(800);
  });
});

describe('studio placement guide boxes match the placement target boxes (M20)', () => {
  it.each(['hen', 'tsukuri', 'kanmuri', 'ashi'] as const)(
    'shows the %s placement box',
    (placement) => {
      const target = getRadicalPlacementTargetBox(placement);
      expect(RADICAL_PLACEMENT_GUIDE_BOXES[placement]).toEqual({
        x: target.x,
        y: target.y,
        w: target.w,
        h: target.h,
      });
    }
  );

  it('uses the placement target box values (not the old display values)', () => {
    expect(RADICAL_PLACEMENT_GUIDE_BOXES.hen).toEqual({ x: 80, y: 160, w: 380, h: 660 });
    expect(RADICAL_PLACEMENT_GUIDE_BOXES.tsukuri).toEqual({ x: 450, y: 160, w: 490, h: 660 });
    expect(RADICAL_PLACEMENT_GUIDE_BOXES.kanmuri).toEqual({ x: 100, y: 140, w: 800, h: 300 });
    expect(RADICAL_PLACEMENT_GUIDE_BOXES.ashi).toEqual({ x: 100, y: 520, w: 800, h: 340 });
  });
});
