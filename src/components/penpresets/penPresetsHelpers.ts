import { UserPenPreset } from '../../types';
import {
  DEFAULT_PEN_PRESETS,
  DEFAULT_PRESSURE_CURVES,
  clampBrushWidth,
  getStyleDefaultLineGap,
  getStyleDefaultDottedSpacing,
} from '../../utils/presetData';
import { PenPresetsModalProps } from './types';

export const DEFAULT_PEN_PRESET_IDS = new Set(DEFAULT_PEN_PRESETS.map((p) => p.id));

export const MAX_PEN_PRESET_IMPORT_BYTES = 10 * 1024 * 1024;

export function isBuiltInPreset(preset?: Pick<UserPenPreset, 'id' | 'isCustom'> | null): boolean {
  if (!preset) return false;
  return preset.isCustom === false || DEFAULT_PEN_PRESET_IDS.has(preset.id);
}

export function createCleanDefaultPreset(): UserPenPreset {
  const std = DEFAULT_PEN_PRESETS[0];
  return {
    id: std.id,
    name: std.name,
    isCustom: false,
    brushStyle: std.brushStyle,
    brushWidth: std.brushWidth,
    pressureSensitivity: std.pressureSensitivity,
    pressureCurve: std.pressureCurve || DEFAULT_PRESSURE_CURVES.soft,
    autoSmoothBrush: std.autoSmoothBrush,
    smoothStrength: std.smoothStrength,
    smoothPreserveCorners: std.smoothPreserveCorners,
    autoUnionBrush: std.autoUnionBrush,
    smoothingIntensity: std.smoothingIntensity ?? 55,
    taperStartLength: 0,
    taperEndLength: 0,
    taperStartWidth: 100,
    taperEndWidth: 100,
    taperStartOpacity: 100,
    taperEndOpacity: 100,
    taperStartTime: 100,
    taperEndTime: 100,
    forceTaper: false,
    forceTaperEnd: false,
    taperTipShape: 'round',
    nibAngle: 0,
    nibAspectRatio: 0,
    nibFollowDirection: false,
    nibSpacing: 1,
    constantWidth: false,
    antiAlias: true,
    jitterPosition: 0,
    jitterConstrainPerp: true,
    jitterSize: 0,
    jitterOpacity: 0,
    jitterAngle: 0,
    jitterSpacing: 0,
    speedWidthFactor: 0,
    speedOpacityFactor: 0,
    speedFeatherFactor: 0,
    pressureWidthFactor: 0,
    pressureOpacityFactor: 0,
    pressureFeatherFactor: 0,
    stabilizationMethod: 'pre',
    speedStabilization: 0,
    legacyStabilization: false,
    inkBleed: 0,
    axisSlant: 0,
    edgeRoughness: 0,
    tipSharpness: 0,
    pressureGamma: 1.0,
    minWidth: 0,
    maxWidth: 0,
    taperCurve: 'linear',
    lineCap: 'round',
    lineJoin: 'miter',
    doubleLineGap: 0,
    dottedSpacing: 0,
    brushFlex: 0,
    inkPooling: 0,
    roughnessScale: 50,
  };
}

export function buildWorkingPresetFromProps(
  currentParams: PenPresetsModalProps['currentParams'],
  activePenPreset?: UserPenPreset | null
): UserPenPreset {
  const clean = createCleanDefaultPreset();
  const baseId = activePenPreset?.id || `custom-pen-${Date.now()}`;
  const baseName = activePenPreset?.name?.trim() || 'デジタルペン';
  const baseIsCustom = activePenPreset
    ? !isBuiltInPreset(activePenPreset) && activePenPreset.isCustom === true
    : true;
  const brushStyle = currentParams.brushStyle ?? activePenPreset?.brushStyle ?? clean.brushStyle;

  return {
    ...clean,
    ...(activePenPreset ?? {}),
    id: baseId,
    name: baseName,
    isCustom: baseIsCustom,
    brushStyle,
    brushWidth: clampBrushWidth(currentParams.brushWidth ?? activePenPreset?.brushWidth ?? 36),
    pressureSensitivity: currentParams.pressureSensitivity ?? activePenPreset?.pressureSensitivity ?? clean.pressureSensitivity,
    pressureCurve: currentParams.pressureCurve || activePenPreset?.pressureCurve || clean.pressureCurve,
    autoSmoothBrush: currentParams.autoSmoothBrush ?? activePenPreset?.autoSmoothBrush ?? clean.autoSmoothBrush,
    smoothStrength: currentParams.smoothStrength ?? activePenPreset?.smoothStrength ?? clean.smoothStrength,
    smoothPreserveCorners: currentParams.smoothPreserveCorners ?? activePenPreset?.smoothPreserveCorners ?? clean.smoothPreserveCorners,
    autoUnionBrush: currentParams.autoUnionBrush ?? activePenPreset?.autoUnionBrush ?? clean.autoUnionBrush,
    smoothingIntensity: currentParams.smoothingIntensity ?? activePenPreset?.smoothingIntensity ?? clean.smoothingIntensity,
    taperStartLength: currentParams.taperStartLength ?? activePenPreset?.taperStartLength ?? clean.taperStartLength,
    taperEndLength: currentParams.taperEndLength ?? activePenPreset?.taperEndLength ?? clean.taperEndLength,
    taperStartWidth: currentParams.taperStartWidth ?? activePenPreset?.taperStartWidth ?? clean.taperStartWidth,
    taperEndWidth: currentParams.taperEndWidth ?? activePenPreset?.taperEndWidth ?? clean.taperEndWidth,
    taperStartOpacity: currentParams.taperStartOpacity ?? activePenPreset?.taperStartOpacity ?? clean.taperStartOpacity,
    taperEndOpacity: currentParams.taperEndOpacity ?? activePenPreset?.taperEndOpacity ?? clean.taperEndOpacity,
    taperStartTime: currentParams.taperStartTime ?? activePenPreset?.taperStartTime ?? clean.taperStartTime,
    taperEndTime: currentParams.taperEndTime ?? activePenPreset?.taperEndTime ?? clean.taperEndTime,
    forceTaper: currentParams.forceTaper ?? activePenPreset?.forceTaper ?? clean.forceTaper,
    forceTaperEnd: currentParams.forceTaperEnd ?? activePenPreset?.forceTaperEnd ?? clean.forceTaperEnd,
    taperTipShape: currentParams.taperTipShape ?? activePenPreset?.taperTipShape ?? clean.taperTipShape,
    taperCurve: currentParams.taperCurve ?? activePenPreset?.taperCurve ?? clean.taperCurve,
    nibAngle: currentParams.nibAngle ?? activePenPreset?.nibAngle ?? clean.nibAngle,
    nibAspectRatio: currentParams.nibAspectRatio ?? activePenPreset?.nibAspectRatio ?? clean.nibAspectRatio,
    nibFollowDirection: currentParams.nibFollowDirection ?? activePenPreset?.nibFollowDirection ?? clean.nibFollowDirection,
    nibSpacing: currentParams.nibSpacing ?? activePenPreset?.nibSpacing ?? clean.nibSpacing,
    constantWidth: currentParams.constantWidth ?? activePenPreset?.constantWidth ?? clean.constantWidth,
    antiAlias: currentParams.antiAlias ?? activePenPreset?.antiAlias ?? clean.antiAlias,
    lineCap: currentParams.lineCap ?? activePenPreset?.lineCap ?? clean.lineCap,
    lineJoin: currentParams.lineJoin ?? activePenPreset?.lineJoin ?? clean.lineJoin,
    doubleLineGap: currentParams.doubleLineGap ?? activePenPreset?.doubleLineGap ?? getStyleDefaultLineGap(brushStyle),
    dottedSpacing: currentParams.dottedSpacing ?? activePenPreset?.dottedSpacing ?? getStyleDefaultDottedSpacing(brushStyle),
    minWidth: currentParams.minWidth ?? activePenPreset?.minWidth ?? clean.minWidth,
    maxWidth: currentParams.maxWidth ?? activePenPreset?.maxWidth ?? clean.maxWidth,
    jitterPosition: currentParams.jitterPosition ?? activePenPreset?.jitterPosition ?? clean.jitterPosition,
    jitterConstrainPerp: currentParams.jitterConstrainPerp ?? activePenPreset?.jitterConstrainPerp ?? clean.jitterConstrainPerp,
    jitterSize: currentParams.jitterSize ?? activePenPreset?.jitterSize ?? clean.jitterSize,
    jitterOpacity: currentParams.jitterOpacity ?? activePenPreset?.jitterOpacity ?? clean.jitterOpacity,
    jitterAngle: currentParams.jitterAngle ?? activePenPreset?.jitterAngle ?? clean.jitterAngle,
    jitterSpacing: currentParams.jitterSpacing ?? activePenPreset?.jitterSpacing ?? clean.jitterSpacing,
    speedWidthFactor: currentParams.speedWidthFactor ?? activePenPreset?.speedWidthFactor ?? clean.speedWidthFactor,
    speedOpacityFactor: currentParams.speedOpacityFactor ?? activePenPreset?.speedOpacityFactor ?? clean.speedOpacityFactor,
    speedFeatherFactor: currentParams.speedFeatherFactor ?? activePenPreset?.speedFeatherFactor ?? clean.speedFeatherFactor,
    pressureWidthFactor: currentParams.pressureWidthFactor ?? activePenPreset?.pressureWidthFactor ?? clean.pressureWidthFactor,
    pressureOpacityFactor: currentParams.pressureOpacityFactor ?? activePenPreset?.pressureOpacityFactor ?? clean.pressureOpacityFactor,
    pressureFeatherFactor: currentParams.pressureFeatherFactor ?? activePenPreset?.pressureFeatherFactor ?? clean.pressureFeatherFactor,
    brushFlex: currentParams.brushFlex ?? activePenPreset?.brushFlex ?? clean.brushFlex,
    stabilizationMethod: currentParams.stabilizationMethod ?? activePenPreset?.stabilizationMethod ?? clean.stabilizationMethod,
    speedStabilization: currentParams.speedStabilization ?? activePenPreset?.speedStabilization ?? clean.speedStabilization,
    legacyStabilization: currentParams.legacyStabilization ?? activePenPreset?.legacyStabilization ?? clean.legacyStabilization,
    inkBleed: currentParams.inkBleed ?? activePenPreset?.inkBleed ?? clean.inkBleed,
    axisSlant: currentParams.axisSlant ?? activePenPreset?.axisSlant ?? clean.axisSlant,
    edgeRoughness: currentParams.edgeRoughness ?? activePenPreset?.edgeRoughness ?? clean.edgeRoughness,
    tipSharpness: currentParams.tipSharpness ?? activePenPreset?.tipSharpness ?? clean.tipSharpness,
    pressureGamma: currentParams.pressureGamma ?? activePenPreset?.pressureGamma ?? clean.pressureGamma,
    inkPooling: currentParams.inkPooling ?? activePenPreset?.inkPooling ?? clean.inkPooling,
    roughnessScale: currentParams.roughnessScale ?? activePenPreset?.roughnessScale ?? clean.roughnessScale,
  };
}

export function clearPenCanvasLocalStorage(): void {
  try {
    localStorage.removeItem('mojisaku_sticky_brush_configs');
    // Drawing-side smoothing keys and the pen stroke width are
    // reset through the canvas as well, so the reset is visible
    // in drawing immediately instead of only after a restart.
    localStorage.removeItem('fcs_auto_smooth_brush');
    localStorage.removeItem('fcs_smooth_strength');
    localStorage.removeItem('fcs_smooth_preserve_corners');
    localStorage.removeItem('fcs_auto_union_brush');
    localStorage.removeItem('fcs_auto_resolve_brush_overlap');
    localStorage.removeItem('glyph_pen_stroke_width');
    localStorage.removeItem('fcs_pen_stroke_width');
  } catch (_) {}
}
