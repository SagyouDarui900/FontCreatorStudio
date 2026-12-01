import { DEFAULT_GRID_OPACITY, DEFAULT_GRID_SIZE } from './gridDefaults';
import { GridSettings, JapaneseGuidePattern, VerticalGuidePattern } from '../types';

/**
 * Shared logic for the grid / guide settings UIs and the ruler.
 * Extracted so the three settings UIs (GuidesAndGridModal,
 * DesktopGridMenuPopover, MobileGridMenuSheet) cannot drift apart again.
 */

/** Maximum number of custom guidelines (L1 cap; the modal add form uses it too). */
export const MAX_CUSTOM_GUIDELINES = 100;

/** Shortest ruler measurement that is kept (font units). Below this a drag
 * is neither shown nor kept on release (L20e). */
export const RULER_MIN_MEASUREMENT = 4;

/** A ruler line counts as horizontal/vertical when its angle to the nearest
 * axis is within this many degrees (M21). */
export const ORTHOGONAL_GUIDE_ANGLE_DEGREES = 5;

/** Drag clamp for a custom guideline position, matching useCustomGuidelines. */
export function clampCustomGuidePosition(position: number, upm: number): number {
  return Math.max(-300, Math.min(upm + 300, Math.round(position)));
}

export interface GridPurposePresetSettings {
  showGrid: boolean;
  gridSize: number;
  gridOpacity: number;
  japaneseGuide: JapaneseGuidePattern;
  verticalGuide: VerticalGuidePattern;
  showBodyFrame: boolean;
  showKanaFrame: boolean;
  showMetrics: boolean;
  showVerticalCenter: boolean;
}

/**
 * Whether the current settings match a purpose preset on all 9 fields (M1).
 * Undefined frame/center flags count as ON (L20c), matching the toggle
 * display and the DEFAULT_GRID_SETTINGS values.
 */
export function isGridPurposePresetActive(
  settings: GridSettings,
  preset: GridPurposePresetSettings
): boolean {
  return (
    settings.showGrid === preset.showGrid &&
    (settings.gridSize ?? DEFAULT_GRID_SIZE) === preset.gridSize &&
    (settings.gridOpacity ?? DEFAULT_GRID_OPACITY) === preset.gridOpacity &&
    (settings.japaneseGuide ?? 'cross') === preset.japaneseGuide &&
    (settings.verticalGuide ?? 'none') === preset.verticalGuide &&
    (settings.showBodyFrame !== false) === preset.showBodyFrame &&
    (settings.showKanaFrame !== false) === preset.showKanaFrame &&
    settings.showMetrics === preset.showMetrics &&
    (settings.showVerticalCenter !== false) === preset.showVerticalCenter
  );
}

function gridSizeStepSize(current: number): number {
  return current >= 100 ? 10 : current >= 20 ? 5 : 2;
}

/**
 * One +/- step for the grid size (L11). The step snaps to the step grid of
 * the range it moves into, so stepping down and then up returns to the
 * starting value for any value on the step grid (e.g. 25 -> 20 -> 25,
 * 100 -> 95 -> 100, 18 -> 20 -> 18). Values off the grid (e.g. preset 128)
 * land on the nearest grid value instead.
 */
export function stepGridSize(current: number, direction: 'up' | 'down'): number {
  if (direction === 'down') {
    const step = gridSizeStepSize(current - 1);
    return Math.max(5, Math.floor((current - 1) / step) * step);
  }
  const step = gridSizeStepSize(current);
  return Math.min(250, Math.floor(current / step) * step + step);
}

/**
 * Opacity scale for grid and guide lines (L10). Linear in gridOpacity, the
 * same mapping the grid background layer already used; the guide layers
 * previously used gridOpacity/45 clamped to [0.25, 1.1], which saturated
 * above 50%. Note the guide lines therefore look thinner than before at the
 * default 30% (0.30 instead of 0.67).
 */
export function gridGuideOpacityScale(gridOpacity?: number): number {
  return Math.min(1, Math.max(0.08, (gridOpacity ?? DEFAULT_GRID_OPACITY) / 100));
}

/** Whether a character is kana, including ゕ (U+3095) and ゖ (U+3096) (L20d). */
export function isKanaChar(char: string): boolean {
  return /[ぁ-んァ-ヶゕゖー]/.test(char);
}

/**
 * Classify a ruler drag as horizontal / vertical / diagonal by angle (M21).
 * Horizontal when within ORTHOGONAL_GUIDE_ANGLE_DEGREES of the X axis,
 * vertical when within that of the Y axis.
 */
export function classifyRulerDirection(dx: number, dy: number): 'h' | 'v' | 'diagonal' {
  const angle = (Math.atan2(Math.abs(dy), Math.abs(dx)) * 180) / Math.PI;
  if (angle <= ORTHOGONAL_GUIDE_ANGLE_DEGREES) return 'h';
  if (angle >= 90 - ORTHOGONAL_GUIDE_ANGLE_DEGREES) return 'v';
  return 'diagonal';
}
