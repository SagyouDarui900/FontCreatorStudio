import { describe, expect, it } from 'vitest';
import {
  MAX_CUSTOM_GUIDELINES,
  RULER_MIN_MEASUREMENT,
  ORTHOGONAL_GUIDE_ANGLE_DEGREES,
  clampCustomGuidePosition,
  classifyRulerDirection,
  gridGuideOpacityScale,
  isGridPurposePresetActive,
  isKanaChar,
  stepGridSize,
  GridPurposePresetSettings,
} from './gridGuideHelpers';
import { GridSettings } from '../types';

const PRESET: GridPurposePresetSettings = {
  showGrid: true,
  gridSize: 50,
  gridOpacity: 30,
  japaneseGuide: 'cross',
  verticalGuide: 'none',
  showBodyFrame: true,
  showKanaFrame: true,
  showMetrics: true,
  showVerticalCenter: true,
};

const BASE: GridSettings = {
  showGrid: true,
  gridSize: 50,
  gridOpacity: 30,
  snapToGrid: false,
  showMetrics: true,
  japaneseGuide: 'cross',
  verticalGuide: 'none',
  showBodyFrame: true,
  showKanaFrame: true,
  showVerticalCenter: true,
};

describe('isGridPurposePresetActive (M1/L20c)', () => {
  it('matches when all 9 fields agree', () => {
    expect(isGridPurposePresetActive(BASE, PRESET)).toBe(true);
  });

  it('does not match when gridSize differs', () => {
    expect(isGridPurposePresetActive({ ...BASE, gridSize: 100 }, PRESET)).toBe(false);
  });

  it('does not match when showGrid is off', () => {
    expect(isGridPurposePresetActive({ ...BASE, showGrid: false }, PRESET)).toBe(false);
  });

  it('does not match when gridOpacity differs', () => {
    expect(isGridPurposePresetActive({ ...BASE, gridOpacity: 35 }, PRESET)).toBe(false);
  });

  it('does not match when showVerticalCenter is off', () => {
    expect(isGridPurposePresetActive({ ...BASE, showVerticalCenter: false }, PRESET)).toBe(false);
  });

  it('treats undefined frame flags as ON', () => {
    const settings: GridSettings = { ...BASE, showBodyFrame: undefined, showKanaFrame: undefined };
    expect(isGridPurposePresetActive(settings, PRESET)).toBe(true);
    expect(isGridPurposePresetActive(settings, { ...PRESET, showKanaFrame: false })).toBe(false);
  });
});

describe('stepGridSize (L11)', () => {
  it('round-trips on the step grid', () => {
    expect(stepGridSize(25, 'down')).toBe(20);
    expect(stepGridSize(20, 'up')).toBe(25);
    expect(stepGridSize(100, 'down')).toBe(95);
    expect(stepGridSize(95, 'up')).toBe(100);
    expect(stepGridSize(18, 'up')).toBe(20);
    expect(stepGridSize(20, 'down')).toBe(18);
    expect(stepGridSize(50, 'down')).toBe(45);
    expect(stepGridSize(45, 'up')).toBe(50);
  });

  it('clamps at the 5..250 bounds', () => {
    expect(stepGridSize(5, 'down')).toBe(5);
    expect(stepGridSize(250, 'up')).toBe(250);
  });
});

describe('gridGuideOpacityScale (L10)', () => {
  it('is linear in gridOpacity', () => {
    expect(gridGuideOpacityScale(30)).toBeCloseTo(0.3);
    expect(gridGuideOpacityScale(50)).toBeCloseTo(0.5);
    expect(gridGuideOpacityScale(100)).toBe(1);
  });
});

describe('isKanaChar (L20d)', () => {
  it('includes ゕ and ゖ', () => {
    expect(isKanaChar('ゕ')).toBe(true);
    expect(isKanaChar('ゖ')).toBe(true);
  });

  it('classifies ordinary kana and non-kana', () => {
    expect(isKanaChar('あ')).toBe(true);
    expect(isKanaChar('ア')).toBe(true);
    expect(isKanaChar('愛')).toBe(false);
    expect(isKanaChar('A')).toBe(false);
  });
});

describe('classifyRulerDirection (M21)', () => {
  it('treats a near-horizontal drag as horizontal', () => {
    expect(classifyRulerDirection(100, 3)).toBe('h');
    expect(classifyRulerDirection(100, 8)).toBe('h');
  });

  it('treats a near-vertical drag as vertical', () => {
    expect(classifyRulerDirection(3, 100)).toBe('v');
  });

  it('treats a clearly tilted drag as diagonal', () => {
    expect(classifyRulerDirection(100, 10)).toBe('diagonal');
    expect(classifyRulerDirection(100, 100)).toBe('diagonal');
  });

  it('uses a 5 degree threshold', () => {
    expect(ORTHOGONAL_GUIDE_ANGLE_DEGREES).toBe(5);
  });
});

describe('clampCustomGuidePosition (L2)', () => {
  it('clamps to [-300, upm+300] and rounds', () => {
    expect(clampCustomGuidePosition(500, 1000)).toBe(500);
    expect(clampCustomGuidePosition(-500, 1000)).toBe(-300);
    expect(clampCustomGuidePosition(2000, 1000)).toBe(1300);
    expect(clampCustomGuidePosition(100.6, 1000)).toBe(101);
  });
});

describe('guide limits', () => {
  it('caps custom guidelines at 100 and keeps short measurements at 4 units', () => {
    expect(MAX_CUSTOM_GUIDELINES).toBe(100);
    expect(RULER_MIN_MEASUREMENT).toBe(4);
  });
});
