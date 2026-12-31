import { UserPenPreset, BrushStyle, PressureCurveConfig } from '../types';
import {
  DEFAULT_PEN_PRESETS,
  DEFAULT_BRUSH_CONFIGS,
  clampBrushWidth,
} from './presetDefaults';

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

export function sanitizePressureCurve(value: unknown): PressureCurveConfig | undefined {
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
