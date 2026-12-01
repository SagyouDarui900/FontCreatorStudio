import { describe, expect, it } from 'vitest';
import type { GridSettings } from '../../types';
import {
  applyStudioGridToggle,
  resolveStudioGridSize,
  resolveStudioKanjiGuides,
  resolveStudioNineBoxes,
  resolveStudioShowGrid,
  resolveStudioShowMetrics,
  resolveStudioSnapEnabled,
} from './studioGridSync';

const baseGridSettings: GridSettings = {
  showGrid: true,
  gridSize: 50,
  snapToGrid: false,
  snapToGuides: false,
  showMetrics: true,
  japaneseGuide: 'cross',
  showBodyFrame: true,
  showKanaFrame: true,
};

describe('studio grid sync mapping (M22)', () => {
  it('maps showGrid / showMetrics 1:1, with studio defaults when unset', () => {
    expect(resolveStudioShowGrid(baseGridSettings)).toBe(true);
    expect(resolveStudioShowMetrics(baseGridSettings)).toBe(true);
    expect(resolveStudioShowGrid(undefined)).toBe(true);
    expect(resolveStudioShowMetrics(undefined)).toBe(true);
    expect(resolveStudioShowGrid({ ...baseGridSettings, showGrid: false })).toBe(false);
    expect(resolveStudioShowMetrics({ ...baseGridSettings, showMetrics: false })).toBe(false);
  });

  it('maps kanji guides to japaneseGuide !== none and nine-boxes to jiugong', () => {
    expect(resolveStudioKanjiGuides(baseGridSettings)).toBe(true);
    expect(resolveStudioNineBoxes(baseGridSettings)).toBe(false);
    expect(resolveStudioKanjiGuides({ ...baseGridSettings, japaneseGuide: 'none' })).toBe(false);
    expect(resolveStudioNineBoxes({ ...baseGridSettings, japaneseGuide: 'none' })).toBe(false);
    expect(resolveStudioKanjiGuides({ ...baseGridSettings, japaneseGuide: 'jiugong' })).toBe(true);
    expect(resolveStudioNineBoxes({ ...baseGridSettings, japaneseGuide: 'jiugong' })).toBe(true);
    expect(resolveStudioKanjiGuides(undefined)).toBe(true);
    expect(resolveStudioNineBoxes(undefined)).toBe(false);
  });

  it('maps the single studio snap toggle to snapToGuides OR snapToGrid', () => {
    expect(resolveStudioSnapEnabled(baseGridSettings)).toBe(false);
    expect(resolveStudioSnapEnabled({ ...baseGridSettings, snapToGuides: true })).toBe(true);
    expect(resolveStudioSnapEnabled({ ...baseGridSettings, snapToGrid: true })).toBe(true);
    expect(resolveStudioSnapEnabled(undefined)).toBe(true);
  });

  it('uses the main gridSize, defaulting to 50 when unset or invalid', () => {
    expect(resolveStudioGridSize(baseGridSettings)).toBe(50);
    expect(resolveStudioGridSize({ ...baseGridSettings, gridSize: 100 })).toBe(100);
    expect(resolveStudioGridSize(undefined)).toBe(50);
    expect(resolveStudioGridSize({ ...baseGridSettings, gridSize: 0 })).toBe(50);
    expect(resolveStudioGridSize({ ...baseGridSettings, gridSize: NaN })).toBe(50);
  });

  it('writes showGrid / showMetrics toggles back to the shared settings', () => {
    expect(applyStudioGridToggle(baseGridSettings, 'showGrid', false).showGrid).toBe(false);
    expect(applyStudioGridToggle(baseGridSettings, 'showMetrics', false).showMetrics).toBe(false);
    expect(applyStudioGridToggle(baseGridSettings, 'showGrid', false).gridSize).toBe(50);
  });

  it('writes kanji-guide toggles through japaneseGuide, restoring cross', () => {
    expect(
      applyStudioGridToggle(baseGridSettings, 'showKanjiGuides', false).japaneseGuide
    ).toBe('none');
    expect(
      applyStudioGridToggle(
        { ...baseGridSettings, japaneseGuide: 'none' },
        'showKanjiGuides',
        true
      ).japaneseGuide
    ).toBe('cross');
    // Turning kanji guides on keeps a non-none pattern as-is.
    expect(
      applyStudioGridToggle(
        { ...baseGridSettings, japaneseGuide: 'jiugong' },
        'showKanjiGuides',
        true
      ).japaneseGuide
    ).toBe('jiugong');
  });

  it('writes nine-box toggles through japaneseGuide, restoring cross', () => {
    expect(
      applyStudioGridToggle(baseGridSettings, 'showNineBoxes', true).japaneseGuide
    ).toBe('jiugong');
    expect(
      applyStudioGridToggle(
        { ...baseGridSettings, japaneseGuide: 'jiugong' },
        'showNineBoxes',
        false
      ).japaneseGuide
    ).toBe('cross');
  });

  it('writes the single snap toggle to both snapToGuides and snapToGrid', () => {
    const on = applyStudioGridToggle(baseGridSettings, 'isSnapEnabled', true);
    expect(on.snapToGuides).toBe(true);
    expect(on.snapToGrid).toBe(true);
    const off = applyStudioGridToggle(
      { ...baseGridSettings, snapToGuides: true, snapToGrid: true },
      'isSnapEnabled',
      false
    );
    expect(off.snapToGuides).toBe(false);
    expect(off.snapToGrid).toBe(false);
  });
});
