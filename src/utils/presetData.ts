import { UserPenPreset, BrushStyle } from '../types';
import {
  DEFAULT_PEN_PRESETS,
  DEFAULT_BRUSH_CONFIGS,
  clampBrushWidth,
  type StickyBrushConfig,
} from './presetDefaults';
import {
  isValidPressureSensitivity,
  isValidSmoothStrength,
  sanitizePressureCurve,
  sanitizeImportedPenPreset,
} from './presetSanitize';

export {
  DEFAULT_PRESSURE_CURVES,
  DEFAULT_PEN_PRESETS,
  DEFAULT_BRUSH_CONFIGS,
  DOUBLE_LINE_DEFAULT_GAP,
  DOTTED_DEFAULT_SPACING,
  BRUSH_WIDTH_MIN,
  BRUSH_WIDTH_MAX,
  getStyleDefaultLineGap,
  getStyleDefaultDottedSpacing,
  clampBrushWidth,
} from './presetDefaults';
export type { StickyBrushConfig } from './presetDefaults';
export {
  isValidBrushStyle,
  isValidPressureSensitivity,
  isValidSmoothStrength,
  isValidPenPresetShape,
  sanitizeImportedPenPreset,
  validateImportedPenPresets,
  makeUniquePresetName,
} from './presetSanitize';

const PRESETS_STORAGE_KEY = 'mojisaku_user_pen_presets';
const STICKY_BRUSH_MEMORY_KEY = 'mojisaku_sticky_brush_configs';

export function loadStickyBrushConfigs(): Record<BrushStyle, StickyBrushConfig> {
  try {
    const stored = localStorage.getItem(STICKY_BRUSH_MEMORY_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const merged = { ...DEFAULT_BRUSH_CONFIGS } as Record<BrushStyle, StickyBrushConfig>;
        for (const style of Object.keys(DEFAULT_BRUSH_CONFIGS) as BrushStyle[]) {
          const entry = parsed[style];
          if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
            const def = DEFAULT_BRUSH_CONFIGS[style];
            const sanitizedCurve = sanitizePressureCurve(entry.pressureCurve);
            merged[style] = {
              ...def,
              brushWidth: clampBrushWidth(entry.brushWidth ?? def.brushWidth),
              pressureSensitivity: isValidPressureSensitivity(entry.pressureSensitivity)
                ? entry.pressureSensitivity
                : def.pressureSensitivity,
              pressureCurve: sanitizedCurve ?? def.pressureCurve,
              autoSmoothBrush: typeof entry.autoSmoothBrush === 'boolean'
                ? entry.autoSmoothBrush
                : def.autoSmoothBrush,
              smoothStrength: isValidSmoothStrength(entry.smoothStrength)
                ? entry.smoothStrength
                : def.smoothStrength,
              smoothPreserveCorners: typeof entry.smoothPreserveCorners === 'boolean'
                ? entry.smoothPreserveCorners
                : def.smoothPreserveCorners,
              autoUnionBrush: typeof entry.autoUnionBrush === 'boolean'
                ? entry.autoUnionBrush
                : def.autoUnionBrush,
              smoothingIntensity: typeof entry.smoothingIntensity === 'number' && Number.isFinite(entry.smoothingIntensity)
                ? Math.max(0, Math.min(100, Math.round(entry.smoothingIntensity)))
                : def.smoothingIntensity,
            };
          }
        }
        return merged;
      }
    }
  } catch (e) {
    console.warn('Failed to load sticky brush configs from localStorage', e);
  }
  return { ...DEFAULT_BRUSH_CONFIGS };
}

/**
 * Width the brush menu shows for a style, and the width selecting the
 * style actually applies: the sticky width saved for that style
 * (handleChangeBrushStyle restores exactly this value). It falls back
 * to the style's built-in default when nothing was saved, so the
 * displayed width never comes from PEN_PRESETS.defaultWidth, which
 * is a separate, unrelated value.
 */
export function getBrushMenuDisplayWidth(style: BrushStyle): number {
  return loadStickyBrushConfigs()[style]?.brushWidth ?? DEFAULT_BRUSH_CONFIGS[style]?.brushWidth ?? 38;
}

export function saveStickyBrushConfig(style: BrushStyle, config: Partial<StickyBrushConfig>): boolean {
  try {
    const current = loadStickyBrushConfigs();
    current[style] = {
      ...(current[style] || DEFAULT_BRUSH_CONFIGS[style] || { brushWidth: 30, pressureSensitivity: 'normal' }),
      ...config,
    };
    localStorage.setItem(STICKY_BRUSH_MEMORY_KEY, JSON.stringify(current));
    return true;
  } catch (e) {
    console.warn('Failed to save sticky brush config', e);
    return false;
  }
}

export function loadUserPenPresets(): UserPenPreset[] {
  try {
    const stored = localStorage.getItem(PRESETS_STORAGE_KEY);
    if (stored === null) {
      return DEFAULT_PEN_PRESETS;
    }
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed)) {
      return DEFAULT_PEN_PRESETS;
    }
    // 保存された空配列は空の一覧として維持する。キーが存在しない場合だけ
    // 既定プリセットを返す。
    return parsed
      .map((item) => sanitizeImportedPenPreset(item))
      .filter((item): item is UserPenPreset => item !== null);
  } catch (e) {
    console.warn('Failed to load pen presets from localStorage', e);
  }
  return DEFAULT_PEN_PRESETS;
}

export function saveUserPenPresets(presets: UserPenPreset[]): boolean {
  try {
    localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));
    return true;
  } catch (e) {
    console.warn('Failed to save pen presets to localStorage', e);
    return false;
  }
}

export const AUTO_UNION_MIGRATION_FLAG_KEY = 'fcs_auto_union_default_off_v1';

export function migrateAutoUnionBrushDefaultOff(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (localStorage.getItem(AUTO_UNION_MIGRATION_FLAG_KEY) === 'true') return;

    // 1. Sticky brush memory (all styles)
    const storedSticky = localStorage.getItem(STICKY_BRUSH_MEMORY_KEY);
    if (storedSticky) {
      const parsed = JSON.parse(storedSticky);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        let changed = false;
        for (const style of Object.keys(parsed)) {
          if (parsed[style] && typeof parsed[style] === 'object' && parsed[style].autoUnionBrush === true) {
            parsed[style].autoUnionBrush = false;
            changed = true;
          }
        }
        if (changed) {
          localStorage.setItem(STICKY_BRUSH_MEMORY_KEY, JSON.stringify(parsed));
        }
      }
    }

    // 2. User pen presets (default presets matching DEFAULT_PEN_PRESETS IDs)
    const storedPresets = localStorage.getItem(PRESETS_STORAGE_KEY);
    if (storedPresets) {
      const parsed = JSON.parse(storedPresets);
      if (Array.isArray(parsed)) {
        const defaultIds = new Set(DEFAULT_PEN_PRESETS.map((p) => p.id));
        let changed = false;
        const updated = parsed.map((p) => {
          if (p && typeof p === 'object' && defaultIds.has(p.id) && p.autoUnionBrush === true) {
            changed = true;
            return { ...p, autoUnionBrush: false };
          }
          return p;
        });
        if (changed) {
          localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(updated));
        }
      }
    }

    // 3. STORAGE_KEYS.AUTO_UNION_BRUSH
    if (localStorage.getItem('fcs_auto_union_brush') === 'true') {
      localStorage.setItem('fcs_auto_union_brush', 'false');
    }

    localStorage.setItem(AUTO_UNION_MIGRATION_FLAG_KEY, 'true');
  } catch (e) {
    console.warn('Failed to run autoUnionBrush default-off migration', e);
  }
}
