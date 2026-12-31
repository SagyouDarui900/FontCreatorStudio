import type {
  AnchorColorTheme,
  CustomInputProfileConfig,
  InputDeviceProfile,
  PrimaryToolId,
  UiFontFamily,
  UserPreferences,
  WheelBehaviorMode,
} from '../types';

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

export function cloneDefaultUserPreferences(): UserPreferences {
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
