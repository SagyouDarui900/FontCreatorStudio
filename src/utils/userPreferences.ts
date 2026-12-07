import {
  AnchorColorTheme,
  BatchUserPreset,
  CustomCharSet,
  CustomShortcutMap,
  ExportedPreferencesBundle,
  InputDeviceProfile,
  ShortcutActionId,
  ShortcutPresetId,
  UiComplexityMode,
  UserPreferences,
  WheelBehaviorMode,
} from '../types';
import { getStorageItem, setStorageItem, STORAGE_KEYS } from './storageKeys';

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  uiComplexity: 'standard',
  swapSidebars: false,
  defaultGridDensity: 'medium',

  inputProfile: 'pentab',
  shortcutPreset: 'default',
  customShortcuts: {},
  wheelBehavior: 'pan',
  invertZoomDirection: false,
  zoomSensitivity: 1.0,
  enableTwoFingerUndo: true,
  enableThreeFingerRedo: true,
  nudgeStep: 1,
  nudgeShiftStep: 10,
  nudgeAltStep: 0.1,
  longPressDelayMs: 500,

  anchorScale: 1.0,
  anchorColorTheme: 'default',
  snapThresholdPx: 12,
  kanjiFrameRatio: 0.85,
  kanaFrameRatio: 0.78,
  outlineStrokeWidth: 1.5,

  customCharSets: [],
  batchPresets: [],
  hiddenTools: [],
};

export interface ShortcutActionMeta {
  id: ShortcutActionId;
  label: string;
  category: 'tools' | 'view' | 'drawing' | 'nav';
  defaultCombo: string;
}

export const SHORTCUT_ACTION_META: ShortcutActionMeta[] = [
  { id: 'tool_select', label: '選択ツール', category: 'tools', defaultCombo: 'v' },
  { id: 'tool_node', label: 'ノード編集ツール', category: 'tools', defaultCombo: 'a' },
  { id: 'tool_pen', label: 'ペンツール', category: 'tools', defaultCombo: 'p' },
  { id: 'tool_brush', label: '筆ブラシツール', category: 'tools', defaultCombo: 'b' },
  { id: 'tool_eraser', label: '消しゴムツール', category: 'tools', defaultCombo: 'e' },
  { id: 'tool_rect', label: '長方形ツール', category: 'tools', defaultCombo: 'r' },
  { id: 'tool_ellipse', label: '楕円ツール', category: 'tools', defaultCombo: 'o' },
  { id: 'tool_ruler', label: '定規ツール', category: 'tools', defaultCombo: 'm' },
  { id: 'toggle_outline', label: '輪郭表示 / 塗りつぶし切替', category: 'view', defaultCombo: 'shift+o' },
  { id: 'toggle_nodes', label: 'ノード・ハンドル表示切替', category: 'view', defaultCombo: 'n' },
  { id: 'toggle_grid', label: '方眼グリッド表示切替', category: 'view', defaultCombo: 'g' },
  { id: 'toggle_crosshair', label: '照準・十字線表示切替', category: 'view', defaultCombo: 'h' },
  { id: 'toggle_full_canvas', label: '全面表示切替（パネル収納）', category: 'view', defaultCombo: 'f' },
  { id: 'zoom_fit', label: '画面にフィット', category: 'view', defaultCombo: '0' },
  { id: 'zoom_100', label: '等倍表示 (100%)', category: 'view', defaultCombo: '1' },
  { id: 'zoom_width', label: '幅いっぱいに拡大', category: 'view', defaultCombo: 'w' },
  { id: 'prev_glyph', label: '前の文字へ移動', category: 'nav', defaultCombo: 'alt+arrowleft' },
  { id: 'next_glyph', label: '次の文字へ移動', category: 'nav', defaultCombo: 'alt+arrowright' },
  { id: 'simplify_path', label: 'パスの単純化', category: 'drawing', defaultCombo: 'alt+s' },
  { id: 'auto_space', label: '左右余白・送り幅を自動設定', category: 'drawing', defaultCombo: 'shift+alt+s' },
];

export const SHORTCUT_PRESET_MAPS: Record<Exclude<ShortcutPresetId, 'custom'>, CustomShortcutMap> = {
  default: {},
  illustrator: {
    tool_select: 'v',
    tool_node: 'a',
    tool_pen: 'p',
    tool_brush: 'b',
    tool_eraser: 'shift+e',
    tool_rect: 'm',
    tool_ellipse: 'l',
    tool_ruler: 'k',
  },
  clipstudio: {
    tool_select: 'k',
    tool_node: 'y',
    tool_pen: 'p',
    tool_brush: 'b',
    tool_eraser: 'e',
    tool_rect: 'u',
    tool_ellipse: 'o',
    tool_ruler: 'm',
  },
};

export interface InputProfileConfig {
  id: Exclude<InputDeviceProfile, 'custom'>;
  label: string;
  description: string;
  pressureSensitivity: 'high' | 'normal' | 'low' | 'off';
  smoothingIntensity: number;
  palmRejectionMode: 'auto' | 'strict_pen_only' | 'off';
  showTouchLoupe: boolean;
  wheelBehavior: WheelBehaviorMode;
  enableTwoFingerUndo: boolean;
  enableThreeFingerRedo: boolean;
}

export const INPUT_PROFILE_CONFIGS: InputProfileConfig[] = [
  {
    id: 'mouse',
    label: 'マウス / トラックパッド',
    description: '筆圧OFF・強めの手ブレ補正・ホイール拡大縮小対応',
    pressureSensitivity: 'off',
    smoothingIntensity: 70,
    palmRejectionMode: 'off',
    showTouchLoupe: false,
    wheelBehavior: 'pan',
    enableTwoFingerUndo: false,
    enableThreeFingerRedo: false,
  },
  {
    id: 'pentab',
    label: '板タブ / 液タブ (PC)',
    description: '筆圧標準・自然な補正・パームリジェクション自動',
    pressureSensitivity: 'high',
    smoothingIntensity: 50,
    palmRejectionMode: 'auto',
    showTouchLoupe: true,
    wheelBehavior: 'pan',
    enableTwoFingerUndo: true,
    enableThreeFingerRedo: true,
  },
  {
    id: 'ipad_pencil',
    label: 'iPad / Apple Pencil',
    description: 'ペン専用誤描画防止・ルーペON・2本指/3本指ジェスチャー有効',
    pressureSensitivity: 'high',
    smoothingIntensity: 55,
    palmRejectionMode: 'strict_pen_only',
    showTouchLoupe: true,
    wheelBehavior: 'pan',
    enableTwoFingerUndo: true,
    enableThreeFingerRedo: true,
  },
];

export interface AnchorPalette {
  smoothFill: string;
  cleanFill: string;
  cornerFill: string;
  selectedFill: string;
  selectedRing: string;
  stroke: string;
  handleFill: string;
  handleLine: string;
  handleLineSelected: string;
  unselectedDotFill: string;
}

export function getAnchorColorPalette(
  themePreset: AnchorColorTheme,
  isClean: boolean,
  isLight: boolean
): AnchorPalette {
  switch (themePreset) {
    case 'high_contrast':
      return {
        smoothFill: '#2563eb',
        cleanFill: '#1d4ed8',
        cornerFill: '#ea580c',
        selectedFill: '#dc2626',
        selectedRing: '#facc15',
        stroke: isLight ? '#000000' : '#ffffff',
        handleFill: '#06b6d4',
        handleLine: '#0891b2',
        handleLineSelected: '#dc2626',
        unselectedDotFill: '#2563eb',
      };
    case 'monochrome':
      return {
        smoothFill: isLight ? '#334155' : '#cbd5e1',
        cleanFill: isLight ? '#1e293b' : '#e2e8f0',
        cornerFill: isLight ? '#64748b' : '#94a3b8',
        selectedFill: isLight ? '#000000' : '#ffffff',
        selectedRing: '#10b981',
        stroke: isLight ? '#ffffff' : '#0f172a',
        handleFill: isLight ? '#475569' : '#cbd5e1',
        handleLine: isLight ? '#64748b' : '#94a3b8',
        handleLineSelected: isLight ? '#0f172a' : '#ffffff',
        unselectedDotFill: isLight ? '#475569' : '#94a3b8',
      };
    case 'warm':
      return {
        smoothFill: '#0d9488',
        cleanFill: '#0f766e',
        cornerFill: '#c2410c',
        selectedFill: '#e11d48',
        selectedRing: '#e11d48',
        stroke: isClean ? '#ffffff' : isLight ? '#1c1917' : '#ffffff',
        handleFill: '#f59e0b',
        handleLine: '#d97706',
        handleLineSelected: '#b45309',
        unselectedDotFill: '#14b8a6',
      };
    case 'default':
    default:
      return {
        smoothFill: '#38bdf8',
        cleanFill: '#0284c7',
        cornerFill: '#d97706',
        selectedFill: '#ef4444',
        selectedRing: '#ef4444',
        stroke: isClean ? '#ffffff' : isLight ? '#0f172a' : '#ffffff',
        handleFill: '#38bdf8',
        handleLine: '#38bdf8',
        handleLineSelected: '#0284c7',
        unselectedDotFill: '#0ea5e9',
      };
  }
}

export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

export function normalizeShortcutCombo(raw: string): string {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return '';
  const parts = cleaned.split('+').map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return '';
  const key = parts[parts.length - 1];
  const mods = new Set(parts.slice(0, -1));
  const ordered: string[] = [];
  if (mods.has('ctrl') || mods.has('cmd') || mods.has('meta') || mods.has('mod')) {
    ordered.push('ctrl');
  }
  if (mods.has('shift')) ordered.push('shift');
  if (mods.has('alt') || mods.has('option')) ordered.push('alt');
  ordered.push(key);
  return ordered.join('+');
}

export function keyboardEventToCombo(e: KeyboardEvent): string {
  const rawKey = e.key === ' ' ? 'space' : e.key.toLowerCase();
  if (['control', 'shift', 'alt', 'meta'].includes(rawKey)) {
    return '';
  }
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('ctrl');
  if (e.shiftKey) parts.push('shift');
  if (e.altKey) parts.push('alt');
  parts.push(rawKey);
  return parts.join('+');
}

export function resolveShortcutCombo(
  prefs: Pick<UserPreferences, 'shortcutPreset' | 'customShortcuts'>,
  actionId: ShortcutActionId
): string {
  const meta = SHORTCUT_ACTION_META.find((m) => m.id === actionId);
  const base = meta?.defaultCombo ?? '';
  if (prefs.shortcutPreset === 'custom') {
    const customVal = prefs.customShortcuts?.[actionId];
    return customVal ? normalizeShortcutCombo(customVal) : base;
  }
  const presetMap = SHORTCUT_PRESET_MAPS[prefs.shortcutPreset] ?? {};
  const presetVal = presetMap[actionId];
  const customOverride = prefs.customShortcuts?.[actionId];
  if (customOverride) return normalizeShortcutCombo(customOverride);
  return presetVal ? normalizeShortcutCombo(presetVal) : base;
}

export function matchesShortcutAction(
  e: KeyboardEvent,
  prefs: Pick<UserPreferences, 'shortcutPreset' | 'customShortcuts'>,
  actionId: ShortcutActionId
): boolean {
  const targetCombo = resolveShortcutCombo(prefs, actionId);
  if (!targetCombo) return false;
  const eventCombo = keyboardEventToCombo(e);
  if (!eventCombo) return false;
  if (eventCombo === targetCombo) return true;
  // Support Alt+S matching Option+S on macOS where e.key may become 'ß' while e.code is 'KeyS'
  if (e.altKey && !e.ctrlKey && !e.metaKey && /^Key[A-Z]$/.test(e.code)) {
    const codeLetter = e.code.slice(3).toLowerCase();
    const fallbackCombo = [e.shiftKey ? 'shift' : null, 'alt', codeLetter]
      .filter(Boolean)
      .join('+');
    if (fallbackCombo === targetCombo) return true;
  }
  return false;
}

export function findShortcutConflict(
  prefs: Pick<UserPreferences, 'shortcutPreset' | 'customShortcuts'>,
  candidateCombo: string,
  excludingActionId?: ShortcutActionId
): ShortcutActionMeta | null {
  const normalized = normalizeShortcutCombo(candidateCombo);
  if (!normalized) return null;
  for (const meta of SHORTCUT_ACTION_META) {
    if (meta.id === excludingActionId) continue;
    if (resolveShortcutCombo(prefs, meta.id) === normalized) {
      return meta;
    }
  }
  return null;
}

export function formatShortcutComboTokens(combo: string): string[] {
  if (!combo) return [];
  const parts = normalizeShortcutCombo(combo).split('+');
  const tokens: string[] = [];
  parts.forEach((part, idx) => {
    if (idx > 0) tokens.push('+');
    if (part === 'ctrl') tokens.push('Ctrl / ⌘');
    else if (part === 'shift') tokens.push('Shift');
    else if (part === 'alt') tokens.push('Alt');
    else if (part === 'arrowleft') tokens.push('←');
    else if (part === 'arrowright') tokens.push('→');
    else if (part === 'arrowup') tokens.push('↑');
    else if (part === 'arrowdown') tokens.push('↓');
    else if (part === 'space') tokens.push('Space');
    else if (part.length === 1) tokens.push(part.toUpperCase());
    else tokens.push(part);
  });
  return tokens;
}

export function formatShortcutComboText(combo: string): string {
  return formatShortcutComboTokens(combo).join(' ');
}

function sanitizeCustomCharSets(raw: unknown): CustomCharSet[] {
  if (!Array.isArray(raw)) return [];
  const result: CustomCharSet[] = [];
  const seenIds = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `set_${result.length + 1}`;
    const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 40) : '';
    const chars = typeof obj.chars === 'string' ? obj.chars : '';
    if (!name || seenIds.has(id)) continue;
    seenIds.add(id);
    result.push({ id, name, chars: chars.slice(0, 5000) });
  }
  return result.slice(0, 40);
}

function sanitizeBatchPresets(raw: unknown): BatchUserPreset[] {
  if (!Array.isArray(raw)) return [];
  const result: BatchUserPreset[] = [];
  const seenIds = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `batch_${result.length + 1}`;
    const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 40) : '';
    if (!name || !obj.config || typeof obj.config !== 'object' || seenIds.has(id)) continue;
    seenIds.add(id);
    const cfg = obj.config as Record<string, unknown>;
    result.push({
      id,
      name,
      config: {
        scope:
          cfg.scope === 'all' ||
          cfg.scope === 'hiragana' ||
          cfg.scope === 'katakana' ||
          cfg.scope === 'kanji' ||
          cfg.scope === 'latin' ||
          cfg.scope === 'current'
            ? cfg.scope
            : undefined,
        scaleMode: cfg.scaleMode === 'scalePercentage' ? 'scalePercentage' : 'fitBox',
        sizePreset:
          cfg.sizePreset === 'large' ||
          cfg.sizePreset === 'kana' ||
          cfg.sizePreset === 'compact' ||
          cfg.sizePreset === 'custom'
            ? cfg.sizePreset
            : 'standard',
        targetWidth: clampNumber(cfg.targetWidth, 10, 4000, 820),
        targetHeight: clampNumber(cfg.targetHeight, 10, 4000, 820),
        scalePercentX: clampNumber(cfg.scalePercentX, 10, 500, 100),
        scalePercentY: clampNumber(cfg.scalePercentY, 10, 500, 100),
        lockScaleAspect: cfg.lockScaleAspect !== false,
        offsetX: clampNumber(cfg.offsetX, -2000, 2000, 0),
        offsetY: clampNumber(cfg.offsetY, -2000, 2000, 0),
        rotateDeg: clampNumber(cfg.rotateDeg, -180, 180, 0),
        slantDeg: clampNumber(cfg.slantDeg, -45, 45, 0),
        alignH: cfg.alignH === 'keep' ? 'keep' : 'center',
        alignV: cfg.alignV === 'baseline' || cfg.alignV === 'keep' ? cfg.alignV : 'center',
        unifyAdvance: cfg.unifyAdvance !== false,
        advanceWidth: clampNumber(cfg.advanceWidth, 50, 4000, 1000),
        optimizePoints: cfg.optimizePoints !== false,
        weightDelta: clampNumber(cfg.weightDelta, -100, 100, 0),
        normalizeWinding: cfg.normalizeWinding !== false,
        protectSmallKanaOrNarrow: cfg.protectSmallKanaOrNarrow !== false,
        proportionalProtect: Boolean(cfg.proportionalProtect),
        includePixelGlyphs: Boolean(cfg.includePixelGlyphs),
      },
    });
  }
  return result.slice(0, 30);
}

function sanitizeCustomShortcuts(raw: unknown): CustomShortcutMap {
  if (!raw || typeof raw !== 'object') return {};
  const validIds = new Set<string>(SHORTCUT_ACTION_META.map((m) => m.id));
  const out: CustomShortcutMap = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!validIds.has(key) || typeof val !== 'string') continue;
    const normalized = normalizeShortcutCombo(val);
    if (normalized) {
      out[key as ShortcutActionId] = normalized;
    }
  }
  return out;
}

export function sanitizeUserPreferences(raw: unknown): UserPreferences {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_USER_PREFERENCES };
  }
  const obj = raw as Record<string, unknown>;
  const uiComplexity: UiComplexityMode =
    obj.uiComplexity === 'simple' || obj.uiComplexity === 'detailed' ? obj.uiComplexity : 'standard';
  const defaultGridDensity =
    obj.defaultGridDensity === 'large' || obj.defaultGridDensity === 'compact'
      ? obj.defaultGridDensity
      : 'medium';
  const inputProfile: InputDeviceProfile =
    obj.inputProfile === 'mouse' ||
    obj.inputProfile === 'pentab' ||
    obj.inputProfile === 'ipad_pencil' ||
    obj.inputProfile === 'custom'
      ? obj.inputProfile
      : 'pentab';
  const shortcutPreset: ShortcutPresetId =
    obj.shortcutPreset === 'illustrator' ||
    obj.shortcutPreset === 'clipstudio' ||
    obj.shortcutPreset === 'custom'
      ? obj.shortcutPreset
      : 'default';
  const wheelBehavior: WheelBehaviorMode = obj.wheelBehavior === 'zoom' ? 'zoom' : 'pan';
  const anchorColorTheme: AnchorColorTheme =
    obj.anchorColorTheme === 'high_contrast' ||
    obj.anchorColorTheme === 'monochrome' ||
    obj.anchorColorTheme === 'warm'
      ? obj.anchorColorTheme
      : 'default';

  return {
    uiComplexity,
    swapSidebars: Boolean(obj.swapSidebars),
    defaultGridDensity,

    inputProfile,
    shortcutPreset,
    customShortcuts: sanitizeCustomShortcuts(obj.customShortcuts),
    wheelBehavior,
    invertZoomDirection: Boolean(obj.invertZoomDirection),
    zoomSensitivity: Math.round(clampNumber(obj.zoomSensitivity, 0.5, 2.0, 1.0) * 100) / 100,
    enableTwoFingerUndo: obj.enableTwoFingerUndo !== false,
    enableThreeFingerRedo: obj.enableThreeFingerRedo !== false,
    nudgeStep: Math.round(clampNumber(obj.nudgeStep, 0.1, 100, 1) * 10) / 10,
    nudgeShiftStep: Math.round(clampNumber(obj.nudgeShiftStep, 1, 200, 10) * 10) / 10,
    nudgeAltStep: Math.round(clampNumber(obj.nudgeAltStep, 0.05, 10, 0.1) * 100) / 100,
    longPressDelayMs: Math.round(clampNumber(obj.longPressDelayMs, 200, 1500, 500)),

    anchorScale: Math.round(clampNumber(obj.anchorScale, 0.6, 1.6, 1.0) * 100) / 100,
    anchorColorTheme,
    snapThresholdPx: Math.round(clampNumber(obj.snapThresholdPx, 4, 24, 12)),
    kanjiFrameRatio: Math.round(clampNumber(obj.kanjiFrameRatio, 0.7, 0.95, 0.85) * 100) / 100,
    kanaFrameRatio: Math.round(clampNumber(obj.kanaFrameRatio, 0.65, 0.9, 0.78) * 100) / 100,
    outlineStrokeWidth: Math.round(clampNumber(obj.outlineStrokeWidth, 1.0, 3.0, 1.5) * 10) / 10,

    customCharSets: sanitizeCustomCharSets(obj.customCharSets),
    batchPresets: sanitizeBatchPresets(obj.batchPresets),
    hiddenTools: Array.isArray(obj.hiddenTools)
      ? obj.hiddenTools.filter((t): t is string => typeof t === 'string').slice(0, 30)
      : [],
  };
}

export function loadUserPreferences(): UserPreferences {
  const saved = getStorageItem(STORAGE_KEYS.USER_PREFERENCES);
  if (!saved) return { ...DEFAULT_USER_PREFERENCES };
  try {
    return sanitizeUserPreferences(JSON.parse(saved));
  } catch {
    return { ...DEFAULT_USER_PREFERENCES };
  }
}

export function saveUserPreferences(prefs: UserPreferences): void {
  try {
    setStorageItem(STORAGE_KEYS.USER_PREFERENCES, JSON.stringify(prefs));
  } catch {
    // quota or private browsing
  }
}

const PORTABLE_LOCAL_KEY_LIST = [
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
  STORAGE_KEYS.PEN_STROKE_WIDTH,
  STORAGE_KEYS.PEN_CAP_STYLE,
  STORAGE_KEYS.OUTLINE_MODE,
  STORAGE_KEYS.SIDEBAR_WIDTH,
  STORAGE_KEYS.RADICALS_WIDTH,
  STORAGE_KEYS.RADICALS_DENSITY,
  STORAGE_KEYS.GRID_SETTINGS,
] as const;

export function buildPreferencesExportBundle(prefs: UserPreferences): ExportedPreferencesBundle {
  const localSettings: Record<string, string> = {};
  for (const keyDef of PORTABLE_LOCAL_KEY_LIST) {
    const val = getStorageItem(keyDef);
    if (val !== null) {
      localSettings[keyDef.primary] = val;
    }
  }
  return {
    format: 'fontcreator-preferences-v1',
    exportedAt: new Date().toISOString(),
    preferences: prefs,
    localSettings,
  };
}

export function parsePreferencesImportBundle(jsonText: string): {
  preferences: UserPreferences;
  localSettings: Record<string, string>;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('JSONの解析に失敗しました。正しい設定ファイルを選択してください。');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('設定ファイルの形式が正しくありません。');
  }
  const obj = parsed as Record<string, unknown>;
  // Accept either full bundle or bare UserPreferences object
  const rawPrefs =
    obj.format === 'fontcreator-preferences-v1' && obj.preferences
      ? obj.preferences
      : obj.preferences ?? obj;

  if (!rawPrefs || typeof rawPrefs !== 'object') {
    throw new Error('設定データが見つかりませんでした。');
  }

  const allowedKeys = new Set<string>(PORTABLE_LOCAL_KEY_LIST.map((k) => k.primary));
  const localSettings: Record<string, string> = {};
  if (obj.localSettings && typeof obj.localSettings === 'object') {
    for (const [k, v] of Object.entries(obj.localSettings as Record<string, unknown>)) {
      if (allowedKeys.has(k) && typeof v === 'string') {
        localSettings[k] = v;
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
    const def = keyMap.get(k);
    if (def) {
      setStorageItem(def, v);
    }
  }
}
