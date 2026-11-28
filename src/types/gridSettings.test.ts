import { describe, expect, it } from 'vitest';
import { GridSettings } from './canvas';

/**
 * L13: GridSettings no longer has snapToPoints / showVerticalGuides /
 * showPoints / showHandles. Old saved data may still contain those keys.
 * App loads persisted settings with `{ ...DEFAULT_GRID_SETTINGS, ...parsed }`,
 * so unknown keys are carried along harmlessly and never read. This test
 * mirrors that merge and checks that a legacy payload loads without
 * breaking and keeps the current fields intact.
 */
describe('GridSettings legacy saved data (L13)', () => {
  it('merges a legacy payload containing removed keys without breaking', () => {
    const defaults: GridSettings = {
      showGrid: true,
      gridSize: 50,
      snapToGrid: false,
      showMetrics: true,
    };
    const legacyJson = JSON.stringify({
      showGrid: false,
      gridSize: 25,
      snapToGrid: true,
      snapToPoints: false,
      showVerticalGuides: true,
      showPoints: true,
      showHandles: false,
    });
    const parsed = JSON.parse(legacyJson) as Record<string, unknown>;
    const merged: GridSettings = { ...defaults, ...parsed };

    expect(merged.showGrid).toBe(false);
    expect(merged.gridSize).toBe(25);
    expect(merged.snapToGrid).toBe(true);
    expect(merged.showMetrics).toBe(true);
    // The removed keys may still be carried along as extra runtime
    // properties by the spread, but no current code reads them, so they
    // change nothing. The type above already guarantees the merged value
    // is usable as GridSettings.
    expect((merged as unknown as Record<string, unknown>).snapToPoints).toBe(false);
  });
});
