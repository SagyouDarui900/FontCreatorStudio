import {
  AnchorColorTheme,
  BatchUserPreset,
  CustomCharSet,
  CustomInputProfileConfig,
  CustomShortcutMap,
  ExportedPreferencesBundle,
  InputDeviceProfile,
  PrimaryToolId,
  ShortcutActionId,
  ShortcutPresetId,
  StartupGridDrawerMode,
  StartupZoomMode,
  ToolbarButtonSize,
  UiComplexityMode,
  UiFontFamily,
  UserPreferences,
  WheelBehaviorMode,
} from '../types';
import { getStorageItem, setStorageItem, STORAGE_KEYS } from './storageKeys';
import { THEME_PRESETS } from './theme';
import { sanitizeCustomGuidelines } from './customGuidelinesStore';
import {
  isDangerousObjectKey,
  MAX_SETTINGS_JSON_FILE_BYTES,
  parseJsonSafe,
} from './jsonSafety';

export const DEFAULT_TOOL_ORDER: PrimaryToolId[] = [
  'select',
  'node',
  'pen',
  'brush',
  'eraser',
  'fill',
  'shape',
  'ruler',
  'hand',
];

export const DEFAULT_CUSTOM_INPUT_PROFILE: CustomInputProfileConfig = {
  pressureSensitivity: 'high',
  smoothingIntensity: 50,
  palmRejectionMode: 'auto',
  showTouchLoupe: true,
  wheelBehavior: 'pan',
  enableTwoFingerUndo: true,
  enableThreeFingerRedo: true,
};

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  uiComplexity: 'standard',
  swapSidebars: false,
  defaultGridDensity: 'medium',
  useCustomAccentColor: false,
  customAccentColor: '#059669',
  uiFontFamily: 'noto_sans',
  uiFontSizePx: 16,
  allowMobileToolbarDock: false,
  toolbarButtonSize: 'standard',
  startupGridDrawer: 'auto',
  startupMetricsDrawer: false,
  startupRadicalsDrawer: false,
  startupZoomMode: 'fit',

  inputProfile: 'pentab',
  customInputProfile: { ...DEFAULT_CUSTOM_INPUT_PROFILE },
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
  defaultPenMode: 'bezier',
  defaultShowNodes: true,
  defaultNodeStyle: 'clean',
  canvasGridColor: '',
  canvasBgColor: '',
  canvasGlyphFillColor: '',
  canvasGlyphStrokeColor: '',
  zoomStepFactor: 1.25,
  minZoom: 0.1,
  maxZoom: 32.0,
  fitPaddingCompact: 20,
  fitPaddingWide: 44,
  defaultBrushWidth: null,
  defaultEraserSize: 36,
  eraserSizeStep: 4,
  touchLoupeSize: 120,

  customCharSets: [],
  batchPresets: [],
  hiddenTools: [],
  toolOrder: [...DEFAULT_TOOL_ORDER],
  hiddenShapes: [],
  exportFilenamePattern: '{family}-{style}',
  toastDurationMs: 3200,
  toastMaxCount: 3,
  autoSaveEnabled: true,
  autoSaveIntervalMs: 2000,
  maxHistoryGlyphs: 150,
  maxHistoryBytesMb: 32,
  maxProjectHistoryEntries: 50,
};

export interface ShortcutActionMeta {
  id: ShortcutActionId;
  label: string;
  category: 'tools' | 'view' | 'drawing' | 'nav' | 'edit';
  defaultCombo: string;
}

export const SHORTCUT_ACTION_META: ShortcutActionMeta[] = [
  { id: 'tool_select', label: '選択ツール', category: 'tools', defaultCombo: 'v' },
  { id: 'tool_node', label: 'ノード編集ツール', category: 'tools', defaultCombo: 'a' },
  { id: 'tool_pen', label: 'ペンツール', category: 'tools', defaultCombo: 'p' },
  { id: 'tool_brush', label: '筆ブラシツール', category: 'tools', defaultCombo: 'b' },
  { id: 'tool_eraser', label: '消しゴムツール', category: 'tools', defaultCombo: 'e' },
  { id: 'tool_fill', label: '塗りつぶしツール', category: 'tools', defaultCombo: 'k' },
  { id: 'tool_rect', label: '長方形ツール', category: 'tools', defaultCombo: 'r' },
  { id: 'tool_ellipse', label: '楕円ツール', category: 'tools', defaultCombo: 'o' },
  { id: 'tool_ruler', label: '定規ツール', category: 'tools', defaultCombo: 'm' },

  { id: 'undo', label: '元に戻す', category: 'edit', defaultCombo: 'ctrl+z' },
  { id: 'redo', label: 'やり直す', category: 'edit', defaultCombo: 'ctrl+shift+z' },
  { id: 'save_glyph', label: '作業をブラウザ保存', category: 'edit', defaultCombo: 'ctrl+s' },
  { id: 'copy_glyph', label: '輪郭をコピー', category: 'edit', defaultCombo: 'ctrl+c' },
  { id: 'paste_glyph', label: '輪郭を貼り付け', category: 'edit', defaultCombo: 'ctrl+v' },
  { id: 'cancel_action', label: '操作中止 / 選択解除', category: 'edit', defaultCombo: 'escape' },

  { id: 'simplify_path', label: 'パスの単純化', category: 'drawing', defaultCombo: 'alt+s' },
  { id: 'auto_space', label: '左右余白・送り幅を自動設定', category: 'drawing', defaultCombo: 'shift+alt+s' },
  { id: 'smooth_stroke', label: '選択ストロークを平滑化', category: 'drawing', defaultCombo: 'shift+s' },
  { id: 'toggle_node_type', label: '角・スムーズ切替 / パス閉じ確定', category: 'drawing', defaultCombo: 'c' },
  { id: 'brush_shrink', label: 'ブラシサイズ縮小', category: 'drawing', defaultCombo: '[' },
  { id: 'brush_grow', label: 'ブラシサイズ拡大', category: 'drawing', defaultCombo: ']' },
  { id: 'eraser_shrink', label: '消しゴムサイズ縮小', category: 'drawing', defaultCombo: 'shift+[' },
  { id: 'eraser_grow', label: '消しゴムサイズ拡大', category: 'drawing', defaultCombo: 'shift+]' },
  { id: 'delete_selected', label: '選択要素 / ペン直前点の削除', category: 'drawing', defaultCombo: 'delete' },
  { id: 'confirm_action', label: 'ペン・定規確定 / 次の文字へ', category: 'drawing', defaultCombo: 'enter' },

  { id: 'toggle_outline', label: '輪郭表示 / 塗りつぶし切替', category: 'view', defaultCombo: 'shift+o' },
  { id: 'toggle_nodes', label: 'ノード・ハンドル表示切替', category: 'view', defaultCombo: 'n' },
  { id: 'toggle_grid', label: '方眼グリッド表示切替', category: 'view', defaultCombo: 'g' },
  { id: 'toggle_crosshair', label: '照準・十字線表示切替', category: 'view', defaultCombo: 'h' },
  { id: 'toggle_full_canvas', label: '全面表示切替（パネル収納）', category: 'view', defaultCombo: 'f' },
  { id: 'pan_hold', label: '一時パン移動（長押し）', category: 'view', defaultCombo: 'space' },
  { id: 'zoom_fit', label: '画面にフィット', category: 'view', defaultCombo: '0' },
  { id: 'zoom_100', label: '等倍表示 (100%)', category: 'view', defaultCombo: '1' },
  { id: 'zoom_width', label: '幅いっぱいに拡大', category: 'view', defaultCombo: 'w' },
  { id: 'zoom_in', label: 'ズームイン', category: 'view', defaultCombo: '=' },
  { id: 'zoom_out', label: 'ズームアウト', category: 'view', defaultCombo: '-' },

  { id: 'prev_glyph', label: '前の文字へ移動', category: 'nav', defaultCombo: 'alt+arrowleft' },
  { id: 'next_glyph', label: '次の文字へ移動', category: 'nav', defaultCombo: 'alt+arrowright' },
  { id: 'open_help', label: '操作ガイド・ショートカット表示', category: 'nav', defaultCombo: '?' },
];

/** actionId -> meta, built once at module load so resolving a combo is a Map lookup, not a linear find per keydown. */
export const SHORTCUT_ACTION_META_BY_ID: ReadonlyMap<ShortcutActionId, ShortcutActionMeta> = new Map(
  SHORTCUT_ACTION_META.map((m) => [m.id, m])
);

export const SHORTCUT_PRESET_MAPS: Record<Exclude<ShortcutPresetId, 'custom'>, CustomShortcutMap> = {
  default: {},
  illustrator: {
    tool_select: 'v',
    tool_node: 'a',
    tool_pen: 'p',
    tool_brush: 'b',
    tool_eraser: 'shift+e',
    tool_fill: 'shift+k',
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
    tool_fill: 'shift+g',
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

export function resolveActiveInputProfileConfig(
  prefs: Pick<UserPreferences, 'inputProfile' | 'customInputProfile'>
): CustomInputProfileConfig {
  if (prefs.inputProfile === 'custom') {
    return prefs.customInputProfile;
  }
  const preset = INPUT_PROFILE_CONFIGS.find((p) => p.id === prefs.inputProfile);
  if (preset) {
    return {
      pressureSensitivity: preset.pressureSensitivity,
      smoothingIntensity: preset.smoothingIntensity,
      palmRejectionMode: preset.palmRejectionMode,
      showTouchLoupe: preset.showTouchLoupe,
      wheelBehavior: preset.wheelBehavior,
      enableTwoFingerUndo: preset.enableTwoFingerUndo,
      enableThreeFingerRedo: preset.enableThreeFingerRedo,
    };
  }
  return { ...DEFAULT_CUSTOM_INPUT_PROFILE };
}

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

export const UI_FONT_FAMILY_STACKS: Record<UiFontFamily, string> = {
  noto_sans: "'Noto Sans JP', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  noto_serif: "'Noto Serif JP', 'Yu Mincho', 'Hiragino Mincho ProN', serif",
  zen_maru: "'Zen Maru Gothic', 'Hiragino Maru Gothic ProN', 'Noto Sans JP', sans-serif",
  kaisei: "'Kaisei Tokumin', 'Noto Serif JP', serif",
  system: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Hiragino Sans', 'Yu Gothic UI', sans-serif",
  mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
};

export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

export function normalizeShortcutCombo(raw: string): string {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return '';
  if (cleaned === '+') return '+';
  let key: string;
  let modSlice: string[];
  if (cleaned.endsWith('++')) {
    key = '+';
    modSlice = cleaned
      .slice(0, -2)
      .split('+')
      .map((p) => p.trim())
      .filter(Boolean);
  } else {
    const parts = cleaned.split('+').map((p) => p.trim()).filter(Boolean);
    if (parts.length === 0) return '';
    key = parts[parts.length - 1];
    modSlice = parts.slice(0, -1);
  }
  const mods = new Set(modSlice);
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
  // Shifted punctuation characters whose glyph already encodes Shift (?, +)
  // are kept cleanly without duplicating shift+ unless another modifier is held.
  const isIntrinsicShiftPunct = (rawKey === '?' || rawKey === '+') && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey;
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('ctrl');
  if (e.shiftKey && !isIntrinsicShiftPunct) parts.push('shift');
  if (e.altKey) parts.push('alt');
  parts.push(rawKey);
  return parts.join('+');
}

export function resolveShortcutCombo(
  prefs: Pick<UserPreferences, 'shortcutPreset' | 'customShortcuts'>,
  actionId: ShortcutActionId
): string {
  const meta = SHORTCUT_ACTION_META_BY_ID.get(actionId);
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

const shortcutComboMapCache = new WeakMap<
  Pick<UserPreferences, 'shortcutPreset' | 'customShortcuts'>,
  ReadonlyMap<ShortcutActionId, string>
>();

/**
 * All actionId -> resolved combo pairs for one preferences object,
 * cached by the preferences object identity so a keydown handler can
 * look combos up without re-resolving (and re-normalizing) every
 * action on every key press. A new preferences object (settings
 * change) builds a fresh map once and reuses it until the next change.
 */
export function getShortcutComboMap(
  prefs: Pick<UserPreferences, 'shortcutPreset' | 'customShortcuts'>
): ReadonlyMap<ShortcutActionId, string> {
  let map = shortcutComboMapCache.get(prefs);
  if (!map) {
    map = new Map(SHORTCUT_ACTION_META.map((m) => [m.id, resolveShortcutCombo(prefs, m.id)]));
    shortcutComboMapCache.set(prefs, map);
  }
  return map;
}

export function matchesShortcutAction(
  e: KeyboardEvent,
  prefs: Pick<UserPreferences, 'shortcutPreset' | 'customShortcuts'>,
  actionId: ShortcutActionId
): boolean {
  return matchesShortcutCombo(e, keyboardEventToCombo(e), resolveShortcutCombo(prefs, actionId));
}

/**
 * Test one key event against a pre-resolved target combo, with the
 * same JIS / US keyboard alias handling as matchesShortcutAction.
 * Keydown handlers resolve the event combo once and look the target
 * combos up in getShortcutComboMap, then call this per action instead
 * of matchesShortcutAction, so one keydown costs one
 * keyboardEventToCombo call and no per-action meta find.
 */
export function matchesShortcutCombo(
  e: KeyboardEvent,
  eventCombo: string,
  targetCombo: string
): boolean {
  if (!targetCombo) return false;
  if (!eventCombo) return false;
  if (eventCombo === targetCombo) return true;

  const noCtrlOrAlt = !e.ctrlKey && !e.metaKey && !e.altKey;
  // Support JIS / US keyboard variations on built-in punctuation defaults:
  // '=' (default zoom_in) accepts '+' as well
  if (targetCombo === '=' && noCtrlOrAlt && e.key === '+') {
    return true;
  }
  // '-' (default zoom_out) accepts '_' and Shift+Minus on JIS layouts
  if (targetCombo === '-' && noCtrlOrAlt && (e.key === '_' || (e.shiftKey && e.code === 'Minus'))) {
    return true;
  }
  // 'shift+[' / 'shift+]' (default eraser shrink/grow) accepts '{', '}', '「', '」', or BracketLeft/BracketRight
  if (
    targetCombo === 'shift+[' &&
    e.shiftKey &&
    noCtrlOrAlt &&
    (e.key === '{' || e.key === '「' || e.code === 'BracketLeft')
  ) {
    return true;
  }
  if (
    targetCombo === 'shift+]' &&
    e.shiftKey &&
    noCtrlOrAlt &&
    (e.key === '}' || e.key === '」' || e.code === 'BracketRight')
  ) {
    return true;
  }
  // '[' / ']' (brush shrink/grow) on JIS where '[' / ']' can differ by code
  if (targetCombo === '[' && !e.shiftKey && noCtrlOrAlt && e.key === '「') {
    return true;
  }
  if (targetCombo === ']' && !e.shiftKey && noCtrlOrAlt && e.key === '」') {
    return true;
  }
  // '?' even if reported as 'shift+/' or 'shift+?'
  if (targetCombo === '?' && noCtrlOrAlt && e.key === '?') {
    return true;
  }
  // Default Backspace alias for Delete when delete_selected is at its default 'delete'
  if (targetCombo === 'delete' && noCtrlOrAlt && !e.shiftKey && e.key === 'Backspace') {
    return true;
  }
  // Default Ctrl+Y alias for Redo when redo is at its default 'ctrl+shift+z'
  if (targetCombo === 'ctrl+shift+z' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'y') {
    return true;
  }
  // Default Alt+O / Alt+W aliases for toggle_outline when at its default 'shift+o'
  if (
    targetCombo === 'shift+o' &&
    !e.ctrlKey &&
    !e.metaKey &&
    e.altKey &&
    !e.shiftKey &&
    (e.key.toLowerCase() === 'o' || e.key.toLowerCase() === 'w' || e.code === 'KeyO' || e.code === 'KeyW')
  ) {
    return true;
  }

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

const BUILTIN_SHORTCUT_ALIASES: Readonly<Record<string, readonly string[]>> = {
  '=': ['+'],
  '-': ['_'],
  'shift+[': ['{', 'shift+「'],
  'shift+]': ['}', 'shift+」'],
  '[': ['「'],
  ']': ['」'],
  delete: ['backspace'],
  'ctrl+shift+z': ['ctrl+y'],
  'shift+o': ['alt+o', 'alt+w'],
};

function getEquivalentShortcutCombos(combo: string): string[] {
  const aliases = BUILTIN_SHORTCUT_ALIASES[combo];
  return aliases ? [combo, ...aliases] : [combo];
}

export function findShortcutConflict(
  prefs: Pick<UserPreferences, 'shortcutPreset' | 'customShortcuts'>,
  candidateCombo: string,
  excludingActionId?: ShortcutActionId
): ShortcutActionMeta | null {
  const normalized = normalizeShortcutCombo(candidateCombo);
  if (!normalized) return null;
  const candidateEquivalents = new Set(getEquivalentShortcutCombos(normalized));
  for (const meta of SHORTCUT_ACTION_META) {
    if (meta.id === excludingActionId) continue;
    const resolved = resolveShortcutCombo(prefs, meta.id);
    if (!resolved) continue;
    const resolvedEquivalents = getEquivalentShortcutCombos(resolved);
    if (resolvedEquivalents.some((eq) => candidateEquivalents.has(eq))) {
      return meta;
    }
  }
  return null;
}

export function formatShortcutComboTokens(combo: string): string[] {
  if (!combo) return [];
  const normalized = normalizeShortcutCombo(combo);
  let parts: string[];
  if (normalized === '+') {
    parts = ['+'];
  } else if (normalized.endsWith('++')) {
    parts = [...normalized.slice(0, -2).split('+').filter(Boolean), '+'];
  } else {
    parts = normalized.split('+').filter(Boolean);
  }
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
    else if (part === 'escape') tokens.push('Esc');
    else if (part === 'delete') tokens.push('Delete');
    else if (part === 'enter') tokens.push('Enter');
    else if (part === '=') tokens.push('+');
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

function sanitizeToolOrder(raw: unknown): PrimaryToolId[] {
  const validSet = new Set<PrimaryToolId>(DEFAULT_TOOL_ORDER);
  const seen = new Set<PrimaryToolId>();
  const out: PrimaryToolId[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string' && validSet.has(item as PrimaryToolId) && !seen.has(item as PrimaryToolId)) {
        seen.add(item as PrimaryToolId);
        out.push(item as PrimaryToolId);
      }
    }
  }
  for (const tool of DEFAULT_TOOL_ORDER) {
    if (!seen.has(tool)) {
      out.push(tool);
    }
  }
  return out;
}

function sanitizeOptionalCssColor(raw: unknown, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed) || /^rgba?\([^)]{1,40}\)$/.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

function sanitizeCustomInputProfile(raw: unknown): CustomInputProfileConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_CUSTOM_INPUT_PROFILE };
  const obj = raw as Record<string, unknown>;
  const pressureSensitivity =
    obj.pressureSensitivity === 'high' ||
    obj.pressureSensitivity === 'normal' ||
    obj.pressureSensitivity === 'low' ||
    obj.pressureSensitivity === 'off'
      ? obj.pressureSensitivity
      : DEFAULT_CUSTOM_INPUT_PROFILE.pressureSensitivity;
  const palmRejectionMode =
    obj.palmRejectionMode === 'auto' ||
    obj.palmRejectionMode === 'strict_pen_only' ||
    obj.palmRejectionMode === 'off'
      ? obj.palmRejectionMode
      : DEFAULT_CUSTOM_INPUT_PROFILE.palmRejectionMode;
  const wheelBehavior: WheelBehaviorMode = obj.wheelBehavior === 'zoom' ? 'zoom' : 'pan';
  return {
    pressureSensitivity,
    smoothingIntensity: Math.round(clampNumber(obj.smoothingIntensity, 0, 100, DEFAULT_CUSTOM_INPUT_PROFILE.smoothingIntensity)),
    palmRejectionMode,
    showTouchLoupe: obj.showTouchLoupe !== false,
    wheelBehavior,
    enableTwoFingerUndo: obj.enableTwoFingerUndo !== false,
    enableThreeFingerRedo: obj.enableThreeFingerRedo !== false,
  };
}

export function sanitizeUserPreferences(raw: unknown): UserPreferences {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_USER_PREFERENCES,
      customInputProfile: { ...DEFAULT_CUSTOM_INPUT_PROFILE },
      toolOrder: [...DEFAULT_TOOL_ORDER],
    };
  }
  const obj = raw as Record<string, unknown>;
  const uiComplexity: UiComplexityMode =
    obj.uiComplexity === 'simple' || obj.uiComplexity === 'detailed' ? obj.uiComplexity : 'standard';
  const defaultGridDensity =
    obj.defaultGridDensity === 'large' || obj.defaultGridDensity === 'compact'
      ? obj.defaultGridDensity
      : 'medium';
  const uiFontFamily: UiFontFamily =
    obj.uiFontFamily === 'noto_serif' ||
    obj.uiFontFamily === 'zen_maru' ||
    obj.uiFontFamily === 'kaisei' ||
    obj.uiFontFamily === 'system' ||
    obj.uiFontFamily === 'mono'
      ? obj.uiFontFamily
      : 'noto_sans';
  const toolbarButtonSize: ToolbarButtonSize =
    obj.toolbarButtonSize === 'compact' || obj.toolbarButtonSize === 'large'
      ? obj.toolbarButtonSize
      : 'standard';
  const startupGridDrawer: StartupGridDrawerMode =
    obj.startupGridDrawer === 'open' || obj.startupGridDrawer === 'closed'
      ? obj.startupGridDrawer
      : 'auto';
  const startupZoomMode: StartupZoomMode =
    obj.startupZoomMode === '100%' || obj.startupZoomMode === 'width'
      ? obj.startupZoomMode
      : 'fit';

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
  const defaultPenMode: 'bezier' | 'corner' | 'spiro' =
    obj.defaultPenMode === 'spiro'
      ? 'spiro'
      : obj.defaultPenMode === 'corner' || obj.defaultPenMode === 'poly' || obj.defaultPenMode === 'straight'
      ? 'corner'
      : 'bezier';
  const defaultNodeStyle =
    obj.defaultNodeStyle === 'full' || obj.defaultNodeStyle === 'selected_only'
      ? obj.defaultNodeStyle
      : 'clean';

  const customAccentRaw = typeof obj.customAccentColor === 'string' ? obj.customAccentColor.trim() : '';
  const customAccentColor = /^#[0-9a-fA-F]{6}$/.test(customAccentRaw)
    ? customAccentRaw
    : DEFAULT_USER_PREFERENCES.customAccentColor;

  const minZoom = Math.round(clampNumber(obj.minZoom, 0.05, 0.5, DEFAULT_USER_PREFERENCES.minZoom) * 100) / 100;
  const maxZoomRaw = Math.round(clampNumber(obj.maxZoom, 4.0, 64.0, DEFAULT_USER_PREFERENCES.maxZoom) * 10) / 10;
  const maxZoom = Math.max(minZoom + 1, maxZoomRaw);

  const exportFilenamePatternRaw =
    typeof obj.exportFilenamePattern === 'string' && obj.exportFilenamePattern.trim()
      ? obj.exportFilenamePattern.trim().slice(0, 80)
      : DEFAULT_USER_PREFERENCES.exportFilenamePattern;

  const defaultBrushWidth =
    obj.defaultBrushWidth === null || obj.defaultBrushWidth === undefined || obj.defaultBrushWidth === ''
      ? null
      : Math.round(clampNumber(obj.defaultBrushWidth, 4, 150, 38));

  return {
    uiComplexity,
    swapSidebars: Boolean(obj.swapSidebars),
    defaultGridDensity,
    useCustomAccentColor: Boolean(obj.useCustomAccentColor),
    customAccentColor,
    uiFontFamily,
    uiFontSizePx: Math.round(clampNumber(obj.uiFontSizePx, 12, 20, 16)),
    allowMobileToolbarDock: Boolean(obj.allowMobileToolbarDock),
    toolbarButtonSize,
    startupGridDrawer,
    startupMetricsDrawer: Boolean(obj.startupMetricsDrawer),
    startupRadicalsDrawer: Boolean(obj.startupRadicalsDrawer),
    startupZoomMode,

    inputProfile,
    customInputProfile: sanitizeCustomInputProfile(obj.customInputProfile),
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
    defaultPenMode,
    defaultShowNodes: obj.defaultShowNodes !== false,
    defaultNodeStyle,
    canvasGridColor: sanitizeOptionalCssColor(obj.canvasGridColor),
    canvasBgColor: sanitizeOptionalCssColor(obj.canvasBgColor),
    canvasGlyphFillColor: sanitizeOptionalCssColor(obj.canvasGlyphFillColor),
    canvasGlyphStrokeColor: sanitizeOptionalCssColor(obj.canvasGlyphStrokeColor),
    zoomStepFactor: Math.round(clampNumber(obj.zoomStepFactor, 1.05, 2.0, 1.25) * 100) / 100,
    minZoom,
    maxZoom,
    fitPaddingCompact: Math.round(clampNumber(obj.fitPaddingCompact, 4, 80, 20)),
    fitPaddingWide: Math.round(clampNumber(obj.fitPaddingWide, 8, 120, 44)),
    defaultBrushWidth,
    defaultEraserSize: Math.round(clampNumber(obj.defaultEraserSize, 8, 160, 36)),
    eraserSizeStep: Math.round(clampNumber(obj.eraserSizeStep, 1, 20, 4)),
    touchLoupeSize: Math.round(clampNumber(obj.touchLoupeSize, 80, 200, 120)),

    customCharSets: sanitizeCustomCharSets(obj.customCharSets),
    batchPresets: sanitizeBatchPresets(obj.batchPresets),
    hiddenTools: Array.isArray(obj.hiddenTools)
      ? obj.hiddenTools.filter((t): t is string => typeof t === 'string').slice(0, 30)
      : [],
    toolOrder: sanitizeToolOrder(obj.toolOrder),
    hiddenShapes: Array.isArray(obj.hiddenShapes)
      ? obj.hiddenShapes.filter((s): s is string => typeof s === 'string').slice(0, 30)
      : [],
    exportFilenamePattern: exportFilenamePatternRaw,
    toastDurationMs: Math.round(clampNumber(obj.toastDurationMs, 1000, 10000, 3200)),
    toastMaxCount: Math.round(clampNumber(obj.toastMaxCount, 1, 6, 3)),
    autoSaveEnabled: obj.autoSaveEnabled !== false,
    autoSaveIntervalMs: Math.round(clampNumber(obj.autoSaveIntervalMs, 500, 30000, 2000)),
    maxHistoryGlyphs: Math.round(clampNumber(obj.maxHistoryGlyphs, 20, 500, 150)),
    maxHistoryBytesMb: Math.round(clampNumber(obj.maxHistoryBytesMb, 8, 128, 32)),
    maxProjectHistoryEntries: Math.round(clampNumber(obj.maxProjectHistoryEntries, 10, 200, 50)),
  };
}

function cloneDefaultUserPreferences(): UserPreferences {
  return {
    ...DEFAULT_USER_PREFERENCES,
    customInputProfile: { ...DEFAULT_CUSTOM_INPUT_PROFILE },
    customShortcuts: {},
    customCharSets: [],
    batchPresets: [],
    hiddenTools: [],
    toolOrder: [...DEFAULT_TOOL_ORDER],
    hiddenShapes: [],
  };
}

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
      return trimmed === 'true' || trimmed === 'false';
    case STORAGE_KEYS.SIDEBAR_WIDTH.primary:
    case STORAGE_KEYS.RADICALS_WIDTH.primary:
    case STORAGE_KEYS.SMOOTH_STRENGTH.primary:
    case STORAGE_KEYS.PEN_STROKE_WIDTH.primary:
    case STORAGE_KEYS.ERASER_SIZE.primary: {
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
