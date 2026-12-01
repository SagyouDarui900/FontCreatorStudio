import { DEFAULT_GRID_SIZE } from '../../utils/gridDefaults';
import type { GridSettings } from '../../types';

/**
 * Mapping between the main canvas GridSettings and the radical studio's
 * guide/snap state (M22). The studio canvas is a fixed 1000x1000 EM box,
 * so only the settings that make sense in that space are mirrored:
 *
 * - showGrid / showMetrics map 1:1.
 * - showKanjiGuides maps to `japaneseGuide !== 'none'` (the studio's
 *   hen/tsukuri/kanmuri/ashi boxes and center cross are the kanji guides).
 * - showNineBoxes maps to `japaneseGuide === 'jiugong'`.
 * - isSnapEnabled maps to `snapToGuides === true || snapToGrid` (the
 *   studio has a single snap toggle for both guide and grid snapping).
 * - The studio grid/snap interval is the main canvas `gridSize`
 *   (default 50); the studio's old fixed 25 snap interval is gone.
 *
 * The studio has no counterparts for the remaining GridSettings fields
 * (japaneseGuide patterns other than cross/jiugong/none, verticalGuide,
 * body/kana frames, gridOpacity, cursor options), and the main canvas
 * has no kanji placement boxes, so those are intentionally not synced.
 * Custom guidelines are also not shown in the studio (out of scope).
 */

export function resolveStudioShowGrid(gridSettings?: GridSettings): boolean {
  return gridSettings ? gridSettings.showGrid : true;
}

export function resolveStudioShowMetrics(gridSettings?: GridSettings): boolean {
  return gridSettings ? gridSettings.showMetrics : true;
}

export function resolveStudioKanjiGuides(gridSettings?: GridSettings): boolean {
  return (gridSettings?.japaneseGuide ?? 'cross') !== 'none';
}

export function resolveStudioNineBoxes(gridSettings?: GridSettings): boolean {
  return gridSettings?.japaneseGuide === 'jiugong';
}

export function resolveStudioSnapEnabled(gridSettings?: GridSettings): boolean {
  if (!gridSettings) return true;
  return gridSettings.snapToGuides === true || gridSettings.snapToGrid;
}

export function resolveStudioGridSize(gridSettings?: GridSettings): number {
  const size = gridSettings?.gridSize;
  return typeof size === 'number' && Number.isFinite(size) && size > 0 ? size : DEFAULT_GRID_SIZE;
}

export type StudioGridToggleKey =
  | 'showGrid'
  | 'showMetrics'
  | 'showKanjiGuides'
  | 'showNineBoxes'
  | 'isSnapEnabled';

/**
 * Apply a studio guide/snap toggle to the shared GridSettings, so the
 * main canvas reflects the change as well (the reverse of the resolve*
 * functions above). Toggling kanji guides off sets japaneseGuide to
 * 'none'; toggling it back on restores 'cross' when the pattern was
 * 'none'. Toggling nine-boxes on sets 'jiugong'; toggling it off
 * restores 'cross' when the pattern was 'jiugong'. The single snap
 * toggle writes both snapToGuides and snapToGrid.
 */
export function applyStudioGridToggle(
  gridSettings: GridSettings,
  key: StudioGridToggleKey,
  value: boolean
): GridSettings {
  switch (key) {
    case 'showGrid':
      return { ...gridSettings, showGrid: value };
    case 'showMetrics':
      return { ...gridSettings, showMetrics: value };
    case 'showKanjiGuides': {
      const current = gridSettings.japaneseGuide ?? 'cross';
      return {
        ...gridSettings,
        japaneseGuide: value ? (current === 'none' ? 'cross' : current) : 'none',
      };
    }
    case 'showNineBoxes': {
      const current = gridSettings.japaneseGuide ?? 'cross';
      return {
        ...gridSettings,
        japaneseGuide: value ? 'jiugong' : current === 'jiugong' ? 'cross' : current,
      };
    }
    case 'isSnapEnabled':
      return { ...gridSettings, snapToGuides: value, snapToGrid: value };
  }
}
