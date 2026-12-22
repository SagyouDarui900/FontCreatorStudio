export type UiComplexityMode = 'simple' | 'standard' | 'detailed';

export type InputDeviceProfile = 'mouse' | 'pentab' | 'ipad_pencil' | 'custom';

export type ShortcutPresetId = 'default' | 'illustrator' | 'clipstudio' | 'custom';

export type WheelBehaviorMode = 'pan' | 'zoom';

export type AnchorColorTheme = 'default' | 'high_contrast' | 'monochrome' | 'warm';

export type UiFontFamily = 'noto_sans' | 'noto_serif' | 'zen_maru' | 'kaisei' | 'system' | 'mono';

export type StartupGridDrawerMode = 'auto' | 'open' | 'closed';

export type StartupZoomMode = 'fit' | '100%' | 'width';

export type ToolbarButtonSize = 'compact' | 'standard' | 'large';

export type PrimaryToolId = 'select' | 'node' | 'pen' | 'brush' | 'eraser' | 'fill' | 'shape' | 'ruler' | 'hand';

export interface CustomInputProfileConfig {
  pressureSensitivity: 'high' | 'normal' | 'low' | 'off';
  smoothingIntensity: number;
  palmRejectionMode: 'auto' | 'strict_pen_only' | 'off';
  showTouchLoupe: boolean;
  wheelBehavior: WheelBehaviorMode;
  enableTwoFingerUndo: boolean;
  enableThreeFingerRedo: boolean;
}

export type ShortcutActionId =
  | 'tool_select'
  | 'tool_node'
  | 'tool_pen'
  | 'tool_brush'
  | 'tool_eraser'
  | 'tool_fill'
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
  | 'zoom_in'
  | 'zoom_out'
  | 'pan_hold'
  | 'prev_glyph'
  | 'next_glyph'
  | 'simplify_path'
  | 'auto_space'
  | 'smooth_stroke'
  | 'toggle_node_type'
  | 'brush_shrink'
  | 'brush_grow'
  | 'eraser_shrink'
  | 'eraser_grow'
  | 'delete_selected'
  | 'confirm_action'
  | 'cancel_action'
  | 'undo'
  | 'redo'
  | 'save_glyph'
  | 'copy_glyph'
  | 'paste_glyph'
  | 'open_help';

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
  useCustomAccentColor: boolean;
  customAccentColor: string;
  uiFontFamily: UiFontFamily;
  uiFontSizePx: number;
  allowMobileToolbarDock: boolean;
  toolbarButtonSize: ToolbarButtonSize;
  startupGridDrawer: StartupGridDrawerMode;
  startupMetricsDrawer: boolean;
  startupRadicalsDrawer: boolean;
  startupZoomMode: StartupZoomMode;

  // 2. Input & Shortcuts
  inputProfile: InputDeviceProfile;
  customInputProfile: CustomInputProfileConfig;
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
  defaultPenMode: 'bezier' | 'corner' | 'spiro';
  defaultShowNodes: boolean;
  defaultNodeStyle: 'clean' | 'full' | 'selected_only';
  canvasGridColor: string;
  canvasBgColor: string;
  canvasGlyphFillColor: string;
  canvasGlyphStrokeColor: string;
  zoomStepFactor: number; // 1.05 - 2.0 (default 1.25)
  minZoom: number; // 0.05 - 0.5 (default 0.1)
  maxZoom: number; // 4.0 - 64.0 (default 32.0)
  fitPaddingCompact: number; // 4 - 80 (default 20)
  fitPaddingWide: number; // 8 - 120 (default 44)
  defaultBrushWidth: number | null; // 4 - 150 or null (preset default)
  defaultEraserSize: number; // 8 - 160 (default 36)
  eraserSizeStep: number; // 1 - 20 (default 4)
  touchLoupeSize: number; // 80 - 200 (default 120)

  // 4. Workflow, Export & System Customization
  customCharSets: CustomCharSet[];
  batchPresets: BatchUserPreset[];
  hiddenTools: string[]; // IDs of hidden toolbar tools (includes 'grid')
  toolOrder: PrimaryToolId[];
  hiddenShapes: string[]; // ShapeType IDs hidden from shape menu
  exportFilenamePattern: string;
  toastDurationMs: number; // 1000 - 10000 (default 3200)
  toastMaxCount: number; // 1 - 6 (default 3)
  autoSaveEnabled: boolean; // default true
  autoSaveIntervalMs: number; // 500 - 30000 (default 2000)
  maxHistoryGlyphs: number; // 20 - 500 (default 150)
  maxHistoryBytesMb: number; // 8 - 128 (default 32)
  maxProjectHistoryEntries: number; // 10 - 200 (default 50)
}

export interface ExportedPreferencesBundle {
  format: 'fontcreator-preferences-v1';
  exportedAt: string;
  preferences: UserPreferences;
  localSettings?: Record<string, string>;
}
