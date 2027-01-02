import type { ExportedPreferencesBundle, UserPreferences } from '../types';
import { getStorageItem, setStorageItem, STORAGE_KEYS } from './storageKeys';
import { THEME_PRESETS } from './theme';
import { sanitizeCustomGuidelines } from './customGuidelinesStore';
import {
  isDangerousObjectKey,
  MAX_SETTINGS_JSON_FILE_BYTES,
  parseJsonSafe,
} from './jsonSafety';
import { DEFAULT_USER_PREFERENCES } from './userPreferencesDefaults';
import { sanitizeUserPreferences } from './userPreferencesSanitize';

export const CUSTOM_GUIDELINES_STORAGE_PREFIX = 'fcs_custom_guidelines:';

export const PORTABLE_LOCAL_KEY_LIST = [
  STORAGE_KEYS.THEME_MODE,
  STORAGE_KEYS.TOOLBAR_POSITION,
  STORAGE_KEYS.SHOW_SUBTOOLBAR,
  STORAGE_KEYS.SHOW_TOUCH_LOUPE,
  STORAGE_KEYS.PALM_REJECTION_MODE,
  STORAGE_KEYS.AUTO_SMOOTH_BRUSH,
  STORAGE_KEYS.SMOOTH_STRENGTH,
  STORAGE_KEYS.SMOOTH_PRESERVE_CORNERS,
  STORAGE_KEYS.AUTO_UNION_BRUSH,
  STORAGE_KEYS.AUTO_RESOLVE_BRUSH_OVERLAP,
  STORAGE_KEYS.BRUSH_STYLE,
  STORAGE_KEYS.ACTIVE_PEN_PRESET_ID,
  STORAGE_KEYS.ACTIVE_PEN_PRESET,
  STORAGE_KEYS.PEN_STROKE_WIDTH,
  STORAGE_KEYS.PEN_CAP_STYLE,
  STORAGE_KEYS.OUTLINE_MODE,
  STORAGE_KEYS.SIDEBAR_WIDTH,
  STORAGE_KEYS.RADICALS_WIDTH,
  STORAGE_KEYS.RADICALS_DENSITY,
  STORAGE_KEYS.GRID_SETTINGS,
  STORAGE_KEYS.GUIDE_ASSIST_OPEN,
  STORAGE_KEYS.BOTTOM_BAR_COLLAPSED,
  STORAGE_KEYS.GLYPH_OVERLAY,
  STORAGE_KEYS.PEN_MODE,
  STORAGE_KEYS.SHOW_NODES,
  STORAGE_KEYS.NODE_STYLE,
  STORAGE_KEYS.ERASER_SIZE,
  STORAGE_KEYS.BRUSH_STABILIZER,
  STORAGE_KEYS.SHOW_CENTROID,
  STORAGE_KEYS.RADICALS_FONT_STYLE_EXPANDED,
  STORAGE_KEYS.RADICALS_PLACEMENT_EXPANDED,
  STORAGE_KEYS.RADICALS_FILTERS_EXPANDED,
  STORAGE_KEYS.EXPORT_SETTINGS,
  STORAGE_KEYS.USER_PEN_PRESETS,
  STORAGE_KEYS.STICKY_BRUSH_CONFIGS,
] as const;

export const BRUSH_STICKY_STORAGE_PREFIX = 'fcs_brush_sticky_';

const VALID_PEN_MODES = new Set(['bezier', 'corner', 'spiro']);
const VALID_NODE_STYLES = new Set(['clean', 'full', 'selected_only']);
const VALID_BRUSH_STYLES = new Set([
  'brush',
  'signpen',
  'sumi',
  'marumoji',
  'fountain',
  'mincho_nib',
  'reisho_chisel',
  'g_pen',
  'pixel_dot',
  'marker',
  'ballpoint',
  'calligraphy',
  'highlighter',
  'pencil',
  'chalk',
  'sharp',
  'sharp_round',
  'wobbly',
  'polygon',
  'double_line',
  'dotted',
  'bristle',
  'reed',
  'round_nib',
  'fine_brush',
]);

export function buildPreferencesExportBundle(prefs: UserPreferences): ExportedPreferencesBundle {
  const localSettings: Record<string, string> = {};
  for (const keyDef of PORTABLE_LOCAL_KEY_LIST) {
    const val = getStorageItem(keyDef);
    if (val !== null) {
      localSettings[keyDef.primary] = val;
    }
  }
  // Include project-scoped custom guidelines (L13) and sticky per-brush configs
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (
        key &&
        (key.startsWith(CUSTOM_GUIDELINES_STORAGE_PREFIX) ||
          key.startsWith(BRUSH_STICKY_STORAGE_PREFIX))
      ) {
        const val = localStorage.getItem(key);
        if (val !== null) {
          localSettings[key] = val;
        }
      }
    }
  } catch {
    // localStorage not accessible
  }
  return {
    format: 'fontcreator-preferences-v1',
    exportedAt: new Date().toISOString(),
    preferences: prefs,
    localSettings,
  };
}

const KNOWN_PREFERENCE_KEYS: ReadonlySet<string> = new Set(Object.keys(DEFAULT_USER_PREFERENCES));

function isPlainJsonObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isValidPortableLocalSettingValue(key: string, value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length === 0) return false;
  switch (key) {
    case STORAGE_KEYS.THEME_MODE.primary:
      return THEME_PRESETS.some((p) => p.id === trimmed);
    case STORAGE_KEYS.TOOLBAR_POSITION.primary:
      return trimmed === 'top' || trimmed === 'bottom' || trimmed === 'left' || trimmed === 'right';
    case STORAGE_KEYS.PALM_REJECTION_MODE.primary:
      return trimmed === 'auto' || trimmed === 'strict_pen_only' || trimmed === 'off';
    case STORAGE_KEYS.SHOW_SUBTOOLBAR.primary:
    case STORAGE_KEYS.SHOW_TOUCH_LOUPE.primary:
    case STORAGE_KEYS.AUTO_SMOOTH_BRUSH.primary:
    case STORAGE_KEYS.SMOOTH_PRESERVE_CORNERS.primary:
    case STORAGE_KEYS.AUTO_UNION_BRUSH.primary:
    case STORAGE_KEYS.AUTO_RESOLVE_BRUSH_OVERLAP.primary:
    case STORAGE_KEYS.OUTLINE_MODE.primary:
    case STORAGE_KEYS.GUIDE_ASSIST_OPEN.primary:
    case STORAGE_KEYS.BOTTOM_BAR_COLLAPSED.primary:
    case STORAGE_KEYS.SHOW_NODES.primary:
    case STORAGE_KEYS.SHOW_CENTROID.primary:
    case STORAGE_KEYS.RADICALS_FONT_STYLE_EXPANDED.primary:
    case STORAGE_KEYS.RADICALS_PLACEMENT_EXPANDED.primary:
    case STORAGE_KEYS.RADICALS_FILTERS_EXPANDED.primary:
      return trimmed === 'true' || trimmed === 'false';
    case STORAGE_KEYS.SIDEBAR_WIDTH.primary:
    case STORAGE_KEYS.RADICALS_WIDTH.primary:
    case STORAGE_KEYS.SMOOTH_STRENGTH.primary:
    case STORAGE_KEYS.PEN_STROKE_WIDTH.primary:
    case STORAGE_KEYS.ERASER_SIZE.primary:
    case STORAGE_KEYS.BRUSH_STABILIZER.primary: {
      const n = Number(trimmed);
      return Number.isFinite(n) && n >= 0 && n <= 2000;
    }
    case STORAGE_KEYS.RADICALS_DENSITY.primary:
      return trimmed === 'compact' || trimmed === 'normal' || trimmed === 'comfortable';
    case STORAGE_KEYS.PEN_CAP_STYLE.primary:
      return trimmed === 'round' || trimmed === 'butt' || trimmed === 'square';
    case STORAGE_KEYS.PEN_MODE.primary:
      return VALID_PEN_MODES.has(trimmed);
    case STORAGE_KEYS.NODE_STYLE.primary:
      return VALID_NODE_STYLES.has(trimmed);
    case STORAGE_KEYS.BRUSH_STYLE.primary:
      return VALID_BRUSH_STYLES.has(trimmed);
    case STORAGE_KEYS.ACTIVE_PEN_PRESET_ID.primary:
      return trimmed.length <= 64 && !Array.from(trimmed).some((ch) => ch.charCodeAt(0) <= 0x1f);
    case STORAGE_KEYS.USER_PEN_PRESETS.primary: {
      try {
        const parsed = parseJsonSafe(trimmed);
        return Array.isArray(parsed);
      } catch {
        return false;
      }
    }
    case STORAGE_KEYS.ACTIVE_PEN_PRESET.primary:
    case STORAGE_KEYS.GRID_SETTINGS.primary:
    case STORAGE_KEYS.GLYPH_OVERLAY.primary:
    case STORAGE_KEYS.EXPORT_SETTINGS.primary:
    case STORAGE_KEYS.STICKY_BRUSH_CONFIGS.primary: {
      try {
        const parsed = parseJsonSafe(trimmed);
        return isPlainJsonObject(parsed);
      } catch {
        return false;
      }
    }
    default:
      return false;
  }
}

export function parsePreferencesImportBundle(jsonText: string): {
  preferences: UserPreferences;
  localSettings: Record<string, string>;
} {
  if (
    jsonText.length * 3 > MAX_SETTINGS_JSON_FILE_BYTES &&
    new Blob([jsonText]).size > MAX_SETTINGS_JSON_FILE_BYTES
  ) {
    throw new Error('設定ファイルのサイズが大きすぎます（上限 5MB）。');
  }

  let parsed: unknown;
  try {
    parsed = parseJsonSafe(jsonText);
  } catch {
    throw new Error('JSONの解析に失敗しました。正しい設定ファイルを選択してください。');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('設定ファイルの形式が正しくありません。');
  }
  const obj = parsed as Record<string, unknown>;
  const isTaggedBundle = obj.format === 'fontcreator-preferences-v1';

  if (obj.format !== undefined && !isTaggedBundle) {
    throw new Error('対応していない設定ファイル形式です。');
  }
  if (!isTaggedBundle && 'metadata' in obj && 'glyphs' in obj) {
    throw new Error('フォントプロジェクトファイルは環境設定として読み込めません。');
  }

  // Accept either tagged bundle or bare UserPreferences object containing at least one known key
  const rawPrefs = isTaggedBundle ? obj.preferences : obj.preferences ?? obj;

  if (!rawPrefs || typeof rawPrefs !== 'object' || Array.isArray(rawPrefs)) {
    throw new Error('設定データが見つかりませんでした。');
  }
  const rawPrefsObj = rawPrefs as Record<string, unknown>;
  const hasKnownPrefKey = Object.keys(rawPrefsObj).some((k) => KNOWN_PREFERENCE_KEYS.has(k));
  const hasLocalSettings =
    Boolean(obj.localSettings) &&
    typeof obj.localSettings === 'object' &&
    !Array.isArray(obj.localSettings) &&
    Object.keys(obj.localSettings as Record<string, unknown>).length > 0;
  if (!isTaggedBundle && !hasKnownPrefKey && !hasLocalSettings) {
    throw new Error('有効な設定項目が見つかりませんでした。正しい設定ファイルを選択してください。');
  }

  const allowedKeys = new Set<string>(PORTABLE_LOCAL_KEY_LIST.map((k) => k.primary));
  const localSettings: Record<string, string> = {};
  if (obj.localSettings && typeof obj.localSettings === 'object' && !Array.isArray(obj.localSettings)) {
    for (const [k, v] of Object.entries(obj.localSettings as Record<string, unknown>)) {
      if (isDangerousObjectKey(k)) continue;
      if (typeof v !== 'string') continue;
      if (allowedKeys.has(k)) {
        if (!isValidPortableLocalSettingValue(k, v)) continue;
        Object.defineProperty(localSettings, k, {
          value: v,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      } else if (k.startsWith(CUSTOM_GUIDELINES_STORAGE_PREFIX)) {
        try {
          const parsedGuides = parseJsonSafe(v);
          const sanitizedGuides = sanitizeCustomGuidelines(parsedGuides);
          Object.defineProperty(localSettings, k, {
            value: JSON.stringify(sanitizedGuides),
            enumerable: true,
            writable: true,
            configurable: true,
          });
        } catch {
          // Skip malformed custom guideline entries in imported bundles
        }
      } else if (k.startsWith(BRUSH_STICKY_STORAGE_PREFIX)) {
        try {
          const parsedSticky = parseJsonSafe(v);
          if (isPlainJsonObject(parsedSticky)) {
            Object.defineProperty(localSettings, k, {
              value: JSON.stringify(parsedSticky),
              enumerable: true,
              writable: true,
              configurable: true,
            });
          }
        } catch {
          // Skip malformed sticky brush entries in imported bundles
        }
      }
    }
  }

  return {
    preferences: sanitizeUserPreferences(rawPrefs),
    localSettings,
  };
}

export function applyPortableLocalSettings(localSettings: Record<string, string>): void {
  const keyMap = new Map<string, (typeof PORTABLE_LOCAL_KEY_LIST)[number]>(
    PORTABLE_LOCAL_KEY_LIST.map((k) => [k.primary, k])
  );
  for (const [k, v] of Object.entries(localSettings)) {
    if (typeof v !== 'string') continue;
    const def = keyMap.get(k);
    if (def) {
      if (!isValidPortableLocalSettingValue(k, v)) continue;
      setStorageItem(def, v);
    } else if (k.startsWith(CUSTOM_GUIDELINES_STORAGE_PREFIX)) {
      try {
        const sanitizedGuides = sanitizeCustomGuidelines(parseJsonSafe(v));
        localStorage.setItem(k, JSON.stringify(sanitizedGuides));
      } catch {
        // quota, private browsing, or invalid JSON
      }
    } else if (k.startsWith(BRUSH_STICKY_STORAGE_PREFIX)) {
      try {
        const parsedSticky = parseJsonSafe(v);
        if (isPlainJsonObject(parsedSticky)) {
          localStorage.setItem(k, JSON.stringify(parsedSticky));
        }
      } catch {
        // quota, private browsing, or invalid JSON
      }
    }
  }
}

export function clearPortableLocalSettings(): void {
  try {
    for (const def of PORTABLE_LOCAL_KEY_LIST) {
      localStorage.removeItem(def.primary);
      if ('legacy' in def && def.legacy) {
        for (const leg of def.legacy) {
          localStorage.removeItem(leg);
        }
      }
    }
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (
        k &&
        (k.startsWith(CUSTOM_GUIDELINES_STORAGE_PREFIX) ||
          k.startsWith('fcs_brush_sticky_') ||
          k.startsWith('fontforge_brush_sticky_'))
      ) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
    }
  } catch {
    // localStorage not accessible
  }
}
