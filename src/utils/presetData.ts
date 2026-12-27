import { UserPenPreset, BrushStyle, PressureCurveConfig } from '../types';

export const DEFAULT_PRESSURE_CURVES: Record<string, PressureCurveConfig> = {
  linear: {
    enabled: true,
    p1: { x: 0.33, y: 0.33 },
    p2: { x: 0.67, y: 0.67 },
    minThreshold: 0.0,
    maxThreshold: 1.0,
    presetId: 'linear',
  },
  soft: {
    enabled: true,
    p1: { x: 0.22, y: 0.38 },
    p2: { x: 0.50, y: 0.85 },
    minThreshold: 0.0,
    maxThreshold: 0.95,
    presetId: 'soft',
  },
  hard: {
    enabled: true,
    p1: { x: 0.50, y: 0.10 },
    p2: { x: 0.85, y: 0.45 },
    minThreshold: 0.05,
    maxThreshold: 1.0,
    presetId: 'hard',
  },
  's-curve': {
    enabled: true,
    p1: { x: 0.40, y: 0.10 },
    p2: { x: 0.60, y: 0.90 },
    minThreshold: 0.0,
    maxThreshold: 1.0,
    presetId: 's-curve',
  },
  delicate: {
    enabled: true,
    p1: { x: 0.30, y: 0.15 },
    p2: { x: 0.75, y: 0.60 },
    minThreshold: 0.02,
    maxThreshold: 1.0,
    presetId: 'delicate',
  },
};

export const DEFAULT_PEN_PRESETS: UserPenPreset[] = [
  {
    id: 'preset-brush-standard',
    name: '毛筆・かな用（高感度・標準補正）',
    brushStyle: 'brush',
    brushWidth: 42,
    pressureSensitivity: 'high',
    pressureCurve: DEFAULT_PRESSURE_CURVES.soft,
    autoSmoothBrush: true,
    smoothStrength: 'standard',
    smoothPreserveCorners: true,
    autoUnionBrush: false,
    smoothingIntensity: 55,
  },
  {
    id: 'preset-fountain-nib',
    name: '高級万年筆（繊細・細字）',
    brushStyle: 'fountain',
    brushWidth: 26,
    pressureSensitivity: 'high',
    pressureCurve: DEFAULT_PRESSURE_CURVES.delicate,
    autoSmoothBrush: true,
    smoothStrength: 'mild',
    smoothPreserveCorners: true,
    autoUnionBrush: false,
    smoothingIntensity: 45,
  },
  {
    id: 'preset-calligraphy-chisel',
    name: '西洋カリグラフィー（固定45°）',
    brushStyle: 'calligraphy',
    brushWidth: 38,
    pressureSensitivity: 'normal',
    pressureCurve: DEFAULT_PRESSURE_CURVES.linear,
    autoSmoothBrush: true,
    smoothStrength: 'mild',
    smoothPreserveCorners: true,
    autoUnionBrush: false,
    smoothingIntensity: 40,
  },
  {
    id: 'preset-sumi-thick',
    name: '和風・墨だまり筆（力強い太字）',
    brushStyle: 'sumi',
    brushWidth: 54,
    pressureSensitivity: 'high',
    pressureCurve: DEFAULT_PRESSURE_CURVES['s-curve'],
    autoSmoothBrush: true,
    smoothStrength: 'standard',
    smoothPreserveCorners: true,
    autoUnionBrush: false,
    smoothingIntensity: 60,
  },
  {
    id: 'preset-signpen-uniform',
    name: '均一サインペン（筆圧OFF・強力補正）',
    brushStyle: 'signpen',
    brushWidth: 22,
    pressureSensitivity: 'off',
    pressureCurve: DEFAULT_PRESSURE_CURVES.linear,
    autoSmoothBrush: true,
    smoothStrength: 'strong',
    smoothPreserveCorners: false,
    autoUnionBrush: false,
    smoothingIntensity: 75,
  },
  {
    id: 'preset-marumoji-pop',
    name: '丸文字ポップペン（筆圧OFF・丸角）',
    brushStyle: 'marumoji',
    brushWidth: 36,
    pressureSensitivity: 'off',
    pressureCurve: DEFAULT_PRESSURE_CURVES.linear,
    autoSmoothBrush: true,
    smoothStrength: 'strong',
    smoothPreserveCorners: false,
    autoUnionBrush: false,
    smoothingIntensity: 80,
  },
  {
    id: 'preset-pencil-sketch',
    name: 'スケッチ鉛筆（高感度・ナチュラル）',
    brushStyle: 'pencil',
    brushWidth: 16,
    pressureSensitivity: 'high',
    pressureCurve: DEFAULT_PRESSURE_CURVES.soft,
    autoSmoothBrush: false,
    smoothStrength: 'mild',
    smoothPreserveCorners: true,
    autoUnionBrush: false,
    smoothingIntensity: 20,
  },
  {
    id: 'preset-sharp-angular',
    name: 'カクカク角筆（直線・幾何学ピクセル調）',
    brushStyle: 'sharp',
    brushWidth: 36,
    pressureSensitivity: 'off',
    pressureCurve: DEFAULT_PRESSURE_CURVES.linear,
    autoSmoothBrush: false,
    smoothStrength: 'mild',
    smoothPreserveCorners: true,
    autoUnionBrush: false,
    smoothingIntensity: 0,
  },
  {
    id: 'preset-sharp-round',
    name: 'カクカク角丸筆（幾何学骨格・モダン角丸）',
    brushStyle: 'sharp_round',
    brushWidth: 36,
    pressureSensitivity: 'off',
    pressureCurve: DEFAULT_PRESSURE_CURVES.linear,
    autoSmoothBrush: false,
    smoothStrength: 'mild',
    smoothPreserveCorners: true,
    autoUnionBrush: false,
    smoothingIntensity: 0,
  },
  {
    id: 'preset-mincho-nib',
    name: '明朝筆・縦太横細（高感度・繊細）',
    brushStyle: 'mincho_nib',
    brushWidth: 42,
    pressureSensitivity: 'high',
    pressureCurve: DEFAULT_PRESSURE_CURVES.delicate,
    autoSmoothBrush: true,
    smoothStrength: 'standard',
    smoothPreserveCorners: true,
    autoUnionBrush: false,
    smoothingIntensity: 50,
  },
  {
    id: 'preset-g-pen',
    name: 'Gペン・漫画用（高感度・鋭利）',
    brushStyle: 'g_pen',
    brushWidth: 32,
    pressureSensitivity: 'high',
    pressureCurve: DEFAULT_PRESSURE_CURVES['s-curve'],
    autoSmoothBrush: true,
    smoothStrength: 'mild',
    smoothPreserveCorners: true,
    autoUnionBrush: false,
    smoothingIntensity: 45,
  },
  {
    id: 'preset-reisho-chisel',
    name: '隷書筆・扁平15°（標準・波打ち）',
    brushStyle: 'reisho_chisel',
    brushWidth: 48,
    pressureSensitivity: 'normal',
    pressureCurve: DEFAULT_PRESSURE_CURVES.linear,
    autoSmoothBrush: true,
    smoothStrength: 'mild',
    smoothPreserveCorners: true,
    autoUnionBrush: false,
    smoothingIntensity: 40,
  },
  {
    id: 'preset-marker-uniform',
    name: '丸マーカー（筆圧OFF・均一）',
    brushStyle: 'marker',
    brushWidth: 38,
    pressureSensitivity: 'off',
    pressureCurve: DEFAULT_PRESSURE_CURVES.linear,
    autoSmoothBrush: true,
    smoothStrength: 'standard',
    smoothPreserveCorners: false,
    autoUnionBrush: false,
    smoothingIntensity: 50,
  },
  {
    id: 'preset-ballpoint-fine',
    name: 'ゲルペン・細字（標準・細字）',
    brushStyle: 'ballpoint',
    brushWidth: 24,
    pressureSensitivity: 'normal',
    pressureCurve: DEFAULT_PRESSURE_CURVES.linear,
    autoSmoothBrush: true,
    smoothStrength: 'mild',
    smoothPreserveCorners: true,
    autoUnionBrush: false,
    smoothingIntensity: 45,
  },
  {
    id: 'preset-chalk-thick',
    name: 'クレヨン・太筆（標準・ナチュラル）',
    brushStyle: 'chalk',
    brushWidth: 55,
    pressureSensitivity: 'normal',
    pressureCurve: DEFAULT_PRESSURE_CURVES.linear,
    autoSmoothBrush: false,
    smoothStrength: 'mild',
    smoothPreserveCorners: true,
    autoUnionBrush: false,
    smoothingIntensity: 30,
  },
  {
    id: 'preset-highlighter-flat',
    name: '平マーカー・リボン（筆圧OFF・平筆）',
    brushStyle: 'highlighter',
    brushWidth: 50,
    pressureSensitivity: 'off',
    pressureCurve: DEFAULT_PRESSURE_CURVES.linear,
    autoSmoothBrush: true,
    smoothStrength: 'mild',
    smoothPreserveCorners: true,
    autoUnionBrush: false,
    smoothingIntensity: 35,
  },
  {
    id: 'preset-pixel-dot',
    name: 'ピクセル筆（筆圧OFF・補正なし）',
    brushStyle: 'pixel_dot',
    brushWidth: 28,
    pressureSensitivity: 'off',
    pressureCurve: DEFAULT_PRESSURE_CURVES.linear,
    autoSmoothBrush: false,
    smoothStrength: 'mild',
    smoothPreserveCorners: true,
    autoUnionBrush: false,
    smoothingIntensity: 0,
  },
  {
    id: 'preset-polygon-solid',
    name: '多角形ペン（筆圧OFF・補正なし）',
    brushStyle: 'polygon',
    brushWidth: 32,
    pressureSensitivity: 'off',
    pressureCurve: DEFAULT_PRESSURE_CURVES.linear,
    autoSmoothBrush: false,
    smoothStrength: 'mild',
    smoothPreserveCorners: true,
    autoUnionBrush: false,
    smoothingIntensity: 0,
  },
  {
    id: 'preset-wobbly-hand',
    name: 'ゆらぎ手書き（標準・ナチュラル）',
    brushStyle: 'wobbly',
    brushWidth: 38,
    pressureSensitivity: 'normal',
    pressureCurve: DEFAULT_PRESSURE_CURVES.linear,
    autoSmoothBrush: false,
    smoothStrength: 'mild',
    smoothPreserveCorners: true,
    autoUnionBrush: false,
    smoothingIntensity: 15,
  },
  {
    id: 'preset-double_line',
    name: '二重線ペン（中空・間隔30）',
    brushStyle: 'double_line',
    brushWidth: 40,
    pressureSensitivity: 'off',
    pressureCurve: DEFAULT_PRESSURE_CURVES.linear,
    autoSmoothBrush: true,
    smoothStrength: 'standard',
    smoothPreserveCorners: true,
    autoUnionBrush: false,
    smoothingIntensity: 50,
    doubleLineGap: 30,
  },
  {
    id: 'preset-dotted',
    name: '点線ペン（間隔30）',
    brushStyle: 'dotted',
    brushWidth: 36,
    pressureSensitivity: 'off',
    pressureCurve: DEFAULT_PRESSURE_CURVES.linear,
    autoSmoothBrush: true,
    smoothStrength: 'mild',
    smoothPreserveCorners: true,
    autoUnionBrush: false,
    smoothingIntensity: 40,
    dottedSpacing: 30,
  },
  {
    id: 'preset-bristle',
    name: '刷毛・ブリストル（筋のある縁）',
    brushStyle: 'bristle',
    brushWidth: 48,
    pressureSensitivity: 'normal',
    pressureCurve: DEFAULT_PRESSURE_CURVES.linear,
    autoSmoothBrush: false,
    smoothStrength: 'mild',
    smoothPreserveCorners: true,
    autoUnionBrush: false,
    smoothingIntensity: 20,
  },
  {
    id: 'preset-reed',
    name: '葦ペン・竹ペン（かすれと荒れ）',
    brushStyle: 'reed',
    brushWidth: 36,
    pressureSensitivity: 'high',
    pressureCurve: DEFAULT_PRESSURE_CURVES.soft,
    autoSmoothBrush: false,
    smoothStrength: 'mild',
    smoothPreserveCorners: true,
    autoUnionBrush: false,
    smoothingIntensity: 15,
  },
  {
    id: 'preset-round_nib',
    name: '丸ペン・細字（標準・硬い先）',
    brushStyle: 'round_nib',
    brushWidth: 20,
    pressureSensitivity: 'normal',
    pressureCurve: DEFAULT_PRESSURE_CURVES.linear,
    autoSmoothBrush: true,
    smoothStrength: 'mild',
    smoothPreserveCorners: true,
    autoUnionBrush: false,
    smoothingIntensity: 45,
  },
  {
    id: 'preset-fine_brush',
    name: '面相筆・細筆（高感度・尖り）',
    brushStyle: 'fine_brush',
    brushWidth: 28,
    pressureSensitivity: 'high',
    pressureCurve: DEFAULT_PRESSURE_CURVES.delicate,
    autoSmoothBrush: true,
    smoothStrength: 'standard',
    smoothPreserveCorners: true,
    autoUnionBrush: false,
    smoothingIntensity: 50,
  },
];

const PRESETS_STORAGE_KEY = 'mojisaku_user_pen_presets';
const STICKY_BRUSH_MEMORY_KEY = 'mojisaku_sticky_brush_configs';

export interface StickyBrushConfig {
  brushWidth: number;
  pressureSensitivity: 'high' | 'normal' | 'low' | 'off';
  pressureCurve?: PressureCurveConfig;
  autoSmoothBrush?: boolean;
  smoothStrength?: 'mild' | 'standard' | 'strong';
  smoothPreserveCorners?: boolean;
  autoUnionBrush?: boolean;
  smoothingIntensity?: number;
}

export const DEFAULT_BRUSH_CONFIGS: Record<BrushStyle, StickyBrushConfig> = {
  brush: { brushWidth: 42, pressureSensitivity: 'high', pressureCurve: DEFAULT_PRESSURE_CURVES.soft, autoSmoothBrush: true, smoothStrength: 'standard', smoothPreserveCorners: true, autoUnionBrush: false, smoothingIntensity: 55 },
  fountain: { brushWidth: 26, pressureSensitivity: 'high', pressureCurve: DEFAULT_PRESSURE_CURVES.delicate, autoSmoothBrush: true, smoothStrength: 'mild', smoothPreserveCorners: true, autoUnionBrush: false, smoothingIntensity: 45 },
  calligraphy: { brushWidth: 38, pressureSensitivity: 'normal', pressureCurve: DEFAULT_PRESSURE_CURVES.linear, autoSmoothBrush: true, smoothStrength: 'mild', smoothPreserveCorners: true, autoUnionBrush: false, smoothingIntensity: 40 },
  sumi: { brushWidth: 54, pressureSensitivity: 'high', pressureCurve: DEFAULT_PRESSURE_CURVES['s-curve'], autoSmoothBrush: true, smoothStrength: 'standard', smoothPreserveCorners: true, autoUnionBrush: false, smoothingIntensity: 60 },
  signpen: { brushWidth: 22, pressureSensitivity: 'off', pressureCurve: DEFAULT_PRESSURE_CURVES.linear, autoSmoothBrush: true, smoothStrength: 'strong', smoothPreserveCorners: false, autoUnionBrush: false, smoothingIntensity: 75 },
  marumoji: { brushWidth: 36, pressureSensitivity: 'off', pressureCurve: DEFAULT_PRESSURE_CURVES.linear, autoSmoothBrush: true, smoothStrength: 'strong', smoothPreserveCorners: false, autoUnionBrush: false, smoothingIntensity: 80 },
  mincho_nib: { brushWidth: 42, pressureSensitivity: 'high', pressureCurve: DEFAULT_PRESSURE_CURVES.delicate, autoSmoothBrush: true, smoothStrength: 'standard', smoothPreserveCorners: true, autoUnionBrush: false, smoothingIntensity: 50 },
  reisho_chisel: { brushWidth: 48, pressureSensitivity: 'normal', pressureCurve: DEFAULT_PRESSURE_CURVES.linear, autoSmoothBrush: true, smoothStrength: 'mild', smoothPreserveCorners: true, autoUnionBrush: false, smoothingIntensity: 40 },
  g_pen: { brushWidth: 32, pressureSensitivity: 'high', pressureCurve: DEFAULT_PRESSURE_CURVES['s-curve'], autoSmoothBrush: true, smoothStrength: 'mild', smoothPreserveCorners: true, autoUnionBrush: false, smoothingIntensity: 45 },
  pixel_dot: { brushWidth: 28, pressureSensitivity: 'off', pressureCurve: DEFAULT_PRESSURE_CURVES.linear, autoSmoothBrush: false, smoothStrength: 'mild', smoothPreserveCorners: true, autoUnionBrush: false, smoothingIntensity: 0 },
  marker: { brushWidth: 32, pressureSensitivity: 'off', pressureCurve: DEFAULT_PRESSURE_CURVES.linear, autoSmoothBrush: true, smoothStrength: 'standard', smoothPreserveCorners: false, autoUnionBrush: false, smoothingIntensity: 50 },
  ballpoint: { brushWidth: 14, pressureSensitivity: 'normal', pressureCurve: DEFAULT_PRESSURE_CURVES.linear, autoSmoothBrush: true, smoothStrength: 'mild', smoothPreserveCorners: true, autoUnionBrush: false, smoothingIntensity: 45 },
  highlighter: { brushWidth: 40, pressureSensitivity: 'off', pressureCurve: DEFAULT_PRESSURE_CURVES.linear, autoSmoothBrush: true, smoothStrength: 'mild', smoothPreserveCorners: true, autoUnionBrush: false, smoothingIntensity: 35 },
  pencil: { brushWidth: 16, pressureSensitivity: 'high', pressureCurve: DEFAULT_PRESSURE_CURVES.soft, autoSmoothBrush: false, smoothStrength: 'mild', smoothPreserveCorners: true, autoUnionBrush: false, smoothingIntensity: 20 },
  chalk: { brushWidth: 28, pressureSensitivity: 'normal', pressureCurve: DEFAULT_PRESSURE_CURVES.linear, autoSmoothBrush: false, smoothStrength: 'mild', smoothPreserveCorners: true, autoUnionBrush: false, smoothingIntensity: 30 },
  sharp: { brushWidth: 36, pressureSensitivity: 'off', pressureCurve: DEFAULT_PRESSURE_CURVES.linear, autoSmoothBrush: false, smoothStrength: 'mild', smoothPreserveCorners: true, autoUnionBrush: false, smoothingIntensity: 0 },
  sharp_round: { brushWidth: 36, pressureSensitivity: 'off', pressureCurve: DEFAULT_PRESSURE_CURVES.linear, autoSmoothBrush: false, smoothStrength: 'mild', smoothPreserveCorners: true, autoUnionBrush: false, smoothingIntensity: 0 },
  wobbly: { brushWidth: 24, pressureSensitivity: 'normal', pressureCurve: DEFAULT_PRESSURE_CURVES.linear, autoSmoothBrush: false, smoothStrength: 'mild', smoothPreserveCorners: true, autoUnionBrush: false, smoothingIntensity: 15 },
  polygon: { brushWidth: 32, pressureSensitivity: 'off', pressureCurve: DEFAULT_PRESSURE_CURVES.linear, autoSmoothBrush: false, smoothStrength: 'mild', smoothPreserveCorners: true, autoUnionBrush: false, smoothingIntensity: 0 },
  double_line: { brushWidth: 40, pressureSensitivity: 'off', pressureCurve: DEFAULT_PRESSURE_CURVES.linear, autoSmoothBrush: true, smoothStrength: 'standard', smoothPreserveCorners: true, autoUnionBrush: false, smoothingIntensity: 50 },
  dotted: { brushWidth: 36, pressureSensitivity: 'off', pressureCurve: DEFAULT_PRESSURE_CURVES.linear, autoSmoothBrush: true, smoothStrength: 'mild', smoothPreserveCorners: true, autoUnionBrush: false, smoothingIntensity: 40 },
  bristle: { brushWidth: 48, pressureSensitivity: 'normal', pressureCurve: DEFAULT_PRESSURE_CURVES.linear, autoSmoothBrush: false, smoothStrength: 'mild', smoothPreserveCorners: true, autoUnionBrush: false, smoothingIntensity: 20 },
  reed: { brushWidth: 36, pressureSensitivity: 'high', pressureCurve: DEFAULT_PRESSURE_CURVES.soft, autoSmoothBrush: false, smoothStrength: 'mild', smoothPreserveCorners: true, autoUnionBrush: false, smoothingIntensity: 15 },
  round_nib: { brushWidth: 20, pressureSensitivity: 'normal', pressureCurve: DEFAULT_PRESSURE_CURVES.linear, autoSmoothBrush: true, smoothStrength: 'mild', smoothPreserveCorners: true, autoUnionBrush: false, smoothingIntensity: 45 },
  fine_brush: { brushWidth: 28, pressureSensitivity: 'high', pressureCurve: DEFAULT_PRESSURE_CURVES.delicate, autoSmoothBrush: true, smoothStrength: 'standard', smoothPreserveCorners: true, autoUnionBrush: false, smoothingIntensity: 50 },
};

const VALID_BRUSH_STYLES = new Set<string>(Object.keys(DEFAULT_BRUSH_CONFIGS));
const VALID_PRESSURE_SENSITIVITIES = new Set<string>(['high', 'normal', 'low', 'off']);
const VALID_SMOOTH_STRENGTHS = new Set<string>(['mild', 'standard', 'strong']);
const VALID_CURVE_PRESET_IDS = new Set<string>(['linear', 'soft', 'hard', 's-curve', 'delicate', 'custom']);

export function isValidBrushStyle(value: unknown): value is BrushStyle {
  return typeof value === 'string' && VALID_BRUSH_STYLES.has(value);
}

export function isValidPressureSensitivity(
  value: unknown
): value is 'high' | 'normal' | 'low' | 'off' {
  return typeof value === 'string' && VALID_PRESSURE_SENSITIVITIES.has(value);
}

export function isValidSmoothStrength(
  value: unknown
): value is 'mild' | 'standard' | 'strong' {
  return typeof value === 'string' && VALID_SMOOTH_STRENGTHS.has(value);
}

function sanitizePressureCurve(value: unknown): PressureCurveConfig | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const clamp01 = (v: unknown, fallback: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fallback;
  const sanitizePt = (pt: unknown, fallback: { x: number; y: number }): { x: number; y: number } => {
    if (!pt || typeof pt !== 'object' || Array.isArray(pt)) return fallback;
    const rec = pt as Record<string, unknown>;
    return { x: clamp01(rec.x, fallback.x), y: clamp01(rec.y, fallback.y) };
  };
  let minThreshold = clamp01(raw.minThreshold, 0);
  let maxThreshold = clamp01(raw.maxThreshold, 1);
  if (maxThreshold - minThreshold < 0.01) {
    if (minThreshold <= 0.99) {
      maxThreshold = Math.min(1, Number((minThreshold + 0.01).toFixed(4)));
    } else {
      minThreshold = Math.max(0, Number((maxThreshold - 0.01).toFixed(4)));
    }
  }
  const presetId =
    typeof raw.presetId === 'string' && VALID_CURVE_PRESET_IDS.has(raw.presetId)
      ? (raw.presetId as PressureCurveConfig['presetId'])
      : 'custom';
  return {
    enabled: raw.enabled !== false,
    p1: sanitizePt(raw.p1, { x: 0.33, y: 0.33 }),
    p2: sanitizePt(raw.p2, { x: 0.67, y: 0.67 }),
    minThreshold,
    maxThreshold,
    presetId,
  };
}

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

/**
 * Style default for the double-line gap and the dotted spacing
 * (percent of the stroke width). The drawing uses 30 when the field
 * is absent for these styles; a preset that stores an explicit 0
 * draws a single solid line.
 */
export const DOUBLE_LINE_DEFAULT_GAP = 30;
export const DOTTED_DEFAULT_SPACING = 30;

export function getStyleDefaultLineGap(style: BrushStyle): number {
  return style === 'double_line' ? DOUBLE_LINE_DEFAULT_GAP : 0;
}

export function getStyleDefaultDottedSpacing(style: BrushStyle): number {
  return style === 'dotted' ? DOTTED_DEFAULT_SPACING : 0;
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

/** ブラシ幅の範囲。モーダル、ツールバー、ステッパー、適用、インポートで統一する。 */
export const BRUSH_WIDTH_MIN = 4;
export const BRUSH_WIDTH_MAX = 150;

export function clampBrushWidth(width: number): number {
  if (typeof width !== 'number' || !isFinite(width)) return 38;
  return Math.max(BRUSH_WIDTH_MIN, Math.min(BRUSH_WIDTH_MAX, Math.round(width)));
}

/**
 * インポート要素の検証。要素がオブジェクトであること、id と name が
 * 文字列であることを確認する。brushWidth が数値の場合は範囲内に収める。
 * brushWidth が数値でない場合は既定値 38 を入れる。
 */
export function isValidPenPresetShape(value: unknown): value is UserPenPreset {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.id === 'string' && candidate.id.length > 0
    && typeof candidate.name === 'string' && candidate.name.length > 0;
}

export function sanitizeImportedPenPreset(value: unknown): UserPenPreset | null {
  if (!isValidPenPresetShape(value)) return null;
  const brushStyle: BrushStyle = isValidBrushStyle(value.brushStyle) ? value.brushStyle : 'brush';
  const styleDefaults = DEFAULT_BRUSH_CONFIGS[brushStyle];
  const brushWidth = typeof value.brushWidth === 'number'
    ? clampBrushWidth(value.brushWidth)
    : 38;
  const sanitized: UserPenPreset = {
    ...value,
    brushStyle,
    brushWidth,
    pressureSensitivity: isValidPressureSensitivity(value.pressureSensitivity)
      ? value.pressureSensitivity
      : styleDefaults.pressureSensitivity,
    autoSmoothBrush: typeof value.autoSmoothBrush === 'boolean'
      ? value.autoSmoothBrush
      : (styleDefaults.autoSmoothBrush ?? true),
    smoothStrength: isValidSmoothStrength(value.smoothStrength)
      ? value.smoothStrength
      : (styleDefaults.smoothStrength ?? 'standard'),
    smoothPreserveCorners: typeof value.smoothPreserveCorners === 'boolean'
      ? value.smoothPreserveCorners
      : (styleDefaults.smoothPreserveCorners ?? true),
    autoUnionBrush: typeof value.autoUnionBrush === 'boolean'
      ? value.autoUnionBrush
      : false,
  };
  if (value.pressureCurve !== undefined) {
    const cleanCurve = sanitizePressureCurve(value.pressureCurve);
    if (cleanCurve) sanitized.pressureCurve = cleanCurve;
    else delete sanitized.pressureCurve;
  }
  // Clamp a numeric field only when it is present in the import; an
  // absent field stays absent and falls back to the modal default.
  // A non-numeric value falls back to the same default.
  const clampField = (field: unknown, min: number, max: number, fallback: number): number | undefined =>
    field === undefined
      ? undefined
      : typeof field === 'number' && Number.isFinite(field)
        ? Math.max(min, Math.min(max, field))
        : fallback;
  const setClamped = <K extends keyof UserPenPreset>(
    key: K,
    min: number,
    max: number,
    fallback: number
  ) => {
    const clamped = clampField(value[key], min, max, fallback);
    if (clamped !== undefined) {
      (sanitized as unknown as Record<string, unknown>)[key as string] = clamped;
    }
  };
  // Base smoothing & taper fields
  setClamped('smoothingIntensity', 0, 100, styleDefaults.smoothingIntensity ?? 55);
  setClamped('taperStartLength', 0, 100, 0);
  setClamped('taperEndLength', 0, 100, 0);
  setClamped('taperStartWidth', 0, 100, 100);
  setClamped('taperEndWidth', 0, 100, 100);
  setClamped('taperStartOpacity', 0, 100, 100);
  setClamped('taperEndOpacity', 0, 100, 100);
  if (value.taperTipShape !== undefined) {
    sanitized.taperTipShape = value.taperTipShape === 'sharp' ? 'sharp' : 'round';
  }
  // Shape, random, dynamic, texture fields
  setClamped('nibAngle', 0, 180, 0);
  setClamped('nibAspectRatio', 0, 100, 0);
  setClamped('jitterPosition', 0, 100, 0);
  setClamped('jitterSize', 0, 100, 0);
  setClamped('jitterOpacity', 0, 100, 0);
  setClamped('jitterAngle', 0, 100, 0);
  setClamped('speedWidthFactor', -100, 100, 0);
  setClamped('speedFeatherFactor', 0, 100, 0);
  setClamped('pressureWidthFactor', 0, 100, 0);
  setClamped('pressureFeatherFactor', 0, 100, 0);
  setClamped('inkBleed', 0, 100, 0);
  setClamped('axisSlant', -45, 45, 0);
  setClamped('edgeRoughness', 0, 100, 0);
  setClamped('tipSharpness', 0, 100, 0);
  setClamped('pressureGamma', 0.5, 2.5, 1.0);
  // Boolean fields (only coerced when present)
  if (value.forceTaper !== undefined) sanitized.forceTaper = value.forceTaper === true;
  if (value.forceTaperEnd !== undefined) sanitized.forceTaperEnd = value.forceTaperEnd === true;
  if (value.nibFollowDirection !== undefined) sanitized.nibFollowDirection = value.nibFollowDirection === true;
  if (value.constantWidth !== undefined) sanitized.constantWidth = value.constantWidth === true;
  if (value.antiAlias !== undefined) sanitized.antiAlias = value.antiAlias === true;
  if (value.jitterConstrainPerp !== undefined) sanitized.jitterConstrainPerp = value.jitterConstrainPerp === true;
  // Round-C fields
  setClamped('taperStartTime', 0, 100, 100);
  setClamped('taperEndTime', 0, 100, 100);
  setClamped('nibSpacing', 1, 100, 1);
  setClamped('jitterSpacing', 0, 100, 0);
  setClamped('speedOpacityFactor', -100, 100, 0);
  setClamped('pressureOpacityFactor', 0, 100, 0);
  setClamped('speedStabilization', 0, 100, 0);
  if (value.stabilizationMethod !== undefined) {
    sanitized.stabilizationMethod = value.stabilizationMethod === 'post' ? 'post' : 'pre';
  }
  if (value.legacyStabilization !== undefined) {
    sanitized.legacyStabilization = value.legacyStabilization === true;
  }
  // Round-D fields. Enum fields fall back to the drawing default when
  // the imported value is not one of the allowed values; numeric
  // fields are clamped to their ranges (absent fields stay absent).
  if (value.lineCap !== undefined) {
    sanitized.lineCap =
      value.lineCap === 'square' || value.lineCap === 'butt' ? value.lineCap : 'round';
  }
  if (value.lineJoin !== undefined) {
    sanitized.lineJoin =
      value.lineJoin === 'round' || value.lineJoin === 'bevel' ? value.lineJoin : 'miter';
  }
  if (value.taperCurve !== undefined) {
    sanitized.taperCurve =
      value.taperCurve === 'gentle' || value.taperCurve === 'steep' ? value.taperCurve : 'linear';
  }
  setClamped('minWidth', 0, 150, 0);
  setClamped('maxWidth', 0, 150, 0);
  setClamped('inkPooling', 0, 100, 0);
  setClamped('roughnessScale', 0, 100, 50);
  setClamped('brushFlex', 0, 100, 0);
  setClamped('doubleLineGap', 0, 100, 0);
  setClamped('dottedSpacing', 0, 100, 0);
  return sanitized;
}

/**
 * インポートした配列を検証する。有効な要素だけを返し、既存の一覧や
 * インポート内での id の重複には新しい id を振り直す。
 * 戻り値は { valid, invalidCount, remappedCount }。
 */
export function validateImportedPenPresets(
  parsed: unknown,
  existingIds: Set<string>
): { valid: UserPenPreset[]; invalidCount: number; remappedCount: number } {
  const valid: UserPenPreset[] = [];
  let invalidCount = 0;
  let remappedCount = 0;
  if (!Array.isArray(parsed)) return { valid, invalidCount: 0, remappedCount: 0 };
  const defaultIds = new Set(DEFAULT_PEN_PRESETS.map((p) => p.id));
  const seen = new Set<string>(existingIds);
  parsed.forEach((item, index) => {
    const preset = sanitizeImportedPenPreset(item);
    if (!preset) {
      invalidCount += 1;
      return;
    }
    if (seen.has(preset.id)) {
      preset.id = `preset-imported-${Date.now()}-${index}`;
      remappedCount += 1;
    }
    // Ensure imported user presets are editable/deletable unless explicitly marked non-custom or matching a default id
    if (preset.isCustom === undefined && !defaultIds.has(preset.id)) {
      preset.isCustom = true;
    }
    seen.add(preset.id);
    valid.push(preset);
  });
  return { valid, invalidCount, remappedCount };
}

/** 名前の重複を避ける。重複する場合は「名前 2」「名前 3」のように番号を付ける。 */
export function makeUniquePresetName(name: string, existingNames: Set<string>, selfId?: string, presets?: UserPenPreset[]): string {
  const base = name.trim() || 'カスタムペン';
  const taken = new Set<string>();
  for (const n of existingNames) taken.add(n);
  if (presets && selfId) {
    const self = presets.find((p) => p.id === selfId);
    if (self) taken.delete(self.name);
  }
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base} ${n}`)) n += 1;
  return `${base} ${n}`;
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

