export type UiComplexityMode = 'simple' | 'standard' | 'detailed';

export type InputDeviceProfile = 'mouse' | 'pentab' | 'ipad_pencil' | 'custom';

export type ShortcutPresetId = 'default' | 'illustrator' | 'clipstudio' | 'custom';

export type WheelBehaviorMode = 'pan' | 'zoom';

export type AnchorColorTheme = 'default' | 'high_contrast' | 'monochrome' | 'warm';

export type ShortcutActionId =
  | 'tool_select'
  | 'tool_node'
  | 'tool_pen'
  | 'tool_brush'
  | 'tool_eraser'
  | 'tool_rect'
  | 'tool_ellipse'
  | 'tool_ruler'
  | 'toggle_outline'
  | 'toggle_nodes'
  | 'toggle_grid'
  | 'toggle_crosshair'
  | 'toggle_full_canvas'
  | 'zoom_fit'
  | 'zoom_100'
  | 'zoom_width'
  | 'prev_glyph'
  | 'next_glyph'
  | 'simplify_path'
  | 'auto_space';

export type CustomShortcutMap = Partial<Record<ShortcutActionId, string>>;

export interface CustomCharSet {
  id: string;
  name: string;
  chars: string;
}

export interface BatchUserPresetConfig {
  scope?: 'all' | 'hiragana' | 'katakana' | 'kanji' | 'latin' | 'current';
  scaleMode: 'fitBox' | 'scalePercentage';
  sizePreset: 'standard' | 'large' | 'kana' | 'compact' | 'custom';
  targetWidth: number;
  targetHeight: number;
  scalePercentX: number;
  scalePercentY: number;
  lockScaleAspect: boolean;
  offsetX: number;
  offsetY: number;
  rotateDeg: number;
  slantDeg: number;
  alignH: 'center' | 'keep';
  alignV: 'center' | 'baseline' | 'keep';
  unifyAdvance: boolean;
  advanceWidth: number;
  optimizePoints: boolean;
  weightDelta: number;
  normalizeWinding: boolean;
  protectSmallKanaOrNarrow: boolean;
  proportionalProtect: boolean;
  includePixelGlyphs: boolean;
}

export interface BatchUserPreset {
  id: string;
  name: string;
  config: BatchUserPresetConfig;
}

export interface UserPreferences {
  // 1. UI & Layout
  uiComplexity: UiComplexityMode;
  swapSidebars: boolean;
  defaultGridDensity: 'large' | 'medium' | 'compact';

  // 2. Input & Shortcuts
  inputProfile: InputDeviceProfile;
  shortcutPreset: ShortcutPresetId;
  customShortcuts: CustomShortcutMap;
  wheelBehavior: WheelBehaviorMode;
  invertZoomDirection: boolean;
  zoomSensitivity: number; // 0.5 - 2.0
  enableTwoFingerUndo: boolean;
  enableThreeFingerRedo: boolean;
  nudgeStep: number; // default 1
  nudgeShiftStep: number; // default 10
  nudgeAltStep: number; // default 0.1
  longPressDelayMs: number; // 200 - 1500 (default 500)

  // 3. Canvas & Visual Tuning
  anchorScale: number; // 0.6 - 1.6 (default 1.0)
  anchorColorTheme: AnchorColorTheme;
  snapThresholdPx: number; // 4 - 24 (default 12)
  kanjiFrameRatio: number; // 0.70 - 0.95 (default 0.85)
  kanaFrameRatio: number; // 0.65 - 0.90 (default 0.78)
  outlineStrokeWidth: number; // 1.0 - 3.0 (default 1.5)

  // 4. Workflow Customization
  customCharSets: CustomCharSet[];
  batchPresets: BatchUserPreset[];
  hiddenTools: string[]; // IDs of hidden toolbar tools
}

export interface ExportedPreferencesBundle {
  format: 'fontcreator-preferences-v1';
  exportedAt: string;
  preferences: UserPreferences;
  localSettings?: Record<string, string>;
}
