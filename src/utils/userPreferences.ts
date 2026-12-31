import type { UserPreferences } from '../types';
import { getStorageItem, setStorageItem, STORAGE_KEYS } from './storageKeys';
import { parseJsonSafe } from './jsonSafety';
import { cloneDefaultUserPreferences } from './userPreferencesDefaults';
import { sanitizeUserPreferences } from './userPreferencesSanitize';

export {
  DEFAULT_TOOL_ORDER,
  DEFAULT_CUSTOM_INPUT_PROFILE,
  DEFAULT_USER_PREFERENCES,
  INPUT_PROFILE_CONFIGS,
  resolveActiveInputProfileConfig,
  getAnchorColorPalette,
  UI_FONT_FAMILY_STACKS,
  type InputProfileConfig,
  type AnchorPalette,
} from './userPreferencesDefaults';

export {
  SHORTCUT_ACTION_META,
  SHORTCUT_ACTION_META_BY_ID,
  SHORTCUT_PRESET_MAPS,
  normalizeShortcutCombo,
  keyboardEventToCombo,
  resolveShortcutCombo,
  getShortcutComboMap,
  matchesShortcutAction,
  matchesShortcutCombo,
  findShortcutConflict,
  formatShortcutComboTokens,
  formatShortcutComboText,
  type ShortcutActionMeta,
} from './userPreferencesShortcuts';

export { clampNumber, sanitizeUserPreferences } from './userPreferencesSanitize';

export {
  CUSTOM_GUIDELINES_STORAGE_PREFIX,
  PORTABLE_LOCAL_KEY_LIST,
  BRUSH_STICKY_STORAGE_PREFIX,
  buildPreferencesExportBundle,
  parsePreferencesImportBundle,
  applyPortableLocalSettings,
  clearPortableLocalSettings,
} from './userPreferencesBundle';

export function loadUserPreferences(): UserPreferences {
  const saved = getStorageItem(STORAGE_KEYS.USER_PREFERENCES);
  if (!saved) return cloneDefaultUserPreferences();
  try {
    return sanitizeUserPreferences(parseJsonSafe(saved));
  } catch {
    return cloneDefaultUserPreferences();
  }
}

export function saveUserPreferences(prefs: UserPreferences): void {
  try {
    setStorageItem(STORAGE_KEYS.USER_PREFERENCES, JSON.stringify(prefs));
  } catch {
    // quota or private browsing
  }
}
