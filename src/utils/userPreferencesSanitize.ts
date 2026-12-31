import type {
  AnchorColorTheme,
  BatchUserPreset,
  CustomCharSet,
  CustomInputProfileConfig,
  CustomShortcutMap,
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
import {
  DEFAULT_CUSTOM_INPUT_PROFILE,
  DEFAULT_TOOL_ORDER,
  DEFAULT_USER_PREFERENCES,
} from './userPreferencesDefaults';
import {
  normalizeShortcutCombo,
  SHORTCUT_ACTION_META,
} from './userPreferencesShortcuts';

export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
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
