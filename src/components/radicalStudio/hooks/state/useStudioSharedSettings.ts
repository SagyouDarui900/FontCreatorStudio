import React, { useState, useCallback } from 'react';
import {
  BrushStyle,
  GridSettings,
  PressureCurveConfig,
  UserPenPreset,
} from '../../../../types';
import { DEFAULT_PRESSURE_CURVES } from '../../../../utils/presetData';
import {
  RadicalStudioBrushSettings,
  RadicalStudioBrushSettingsChangeHandlers,
  RadicalStudioGridSettingsChangeHandlers,
} from '../../types';
import {
  applyStudioGridToggle,
  resolveStudioGridSize,
  resolveStudioKanjiGuides,
  resolveStudioNineBoxes,
  resolveStudioShowGrid,
  resolveStudioShowMetrics,
  resolveStudioSnapEnabled,
  type StudioGridToggleKey,
} from '../../studioGridSync';

export interface UseStudioSharedSettingsParams {
  brushSettings?: RadicalStudioBrushSettings;
  onBrushSettingsChange?: RadicalStudioBrushSettingsChangeHandlers;
  gridSettings?: GridSettings;
  onGridSettingsChange?: RadicalStudioGridSettingsChangeHandlers;
}

export function useStudioSharedSettings({
  brushSettings,
  onBrushSettingsChange,
  gridSettings,
  onGridSettingsChange,
}: UseStudioSharedSettingsParams) {
  // The shared settings only take effect as a pair: values without a
  // change handler would leave studio edits invisible (the shared value
  // would keep winning), so both must be present for sharing to apply.
  const sharedBrushSettings =
    brushSettings && onBrushSettingsChange ? brushSettings : undefined;
  const sharedBrushChange =
    brushSettings && onBrushSettingsChange ? onBrushSettingsChange : undefined;
  const sharedGridSettings =
    gridSettings && onGridSettingsChange ? gridSettings : undefined;
  const sharedGridChange =
    gridSettings && onGridSettingsChange ? onGridSettingsChange : undefined;

  // Brush settings (M1). When the main canvas shares its settings
  // (brushSettings), the shared value wins and changes are reported back
  // through sharedBrushChange, so the studio and the main canvas
  // stay in sync. Without shared settings the internal state is the
  // source of truth, as before. This mirrors the prop-over-internal
  // pattern of useCanvasLocalPrefs.
  const [internalBrushWidth, setInternalBrushWidth] = useState<number>(
    () => brushSettings?.brushWidth ?? 36
  );
  const brushWidth = sharedBrushSettings?.brushWidth ?? internalBrushWidth;
  const setBrushWidth: React.Dispatch<React.SetStateAction<number>> = useCallback(
    (value) => {
      const next = typeof value === 'function' ? value(brushWidth) : value;
      if (sharedBrushChange) {
        sharedBrushChange.onChangeBrushWidth(next);
      } else {
        setInternalBrushWidth(next);
      }
    },
    [brushWidth, sharedBrushChange]
  );

  const [internalBrushStyle, setInternalBrushStyle] = useState<BrushStyle>(
    () => brushSettings?.brushStyle ?? 'brush'
  );
  const brushStyle = sharedBrushSettings?.brushStyle ?? internalBrushStyle;
  const setBrushStyle = useCallback(
    (style: BrushStyle) => {
      if (sharedBrushChange) {
        sharedBrushChange.onChangeBrushStyle(style);
      } else {
        setInternalBrushStyle(style);
      }
    },
    [sharedBrushChange]
  );

  const [internalPressureSensitivity, setInternalPressureSensitivity] = useState<
    'high' | 'normal' | 'low' | 'off'
  >(() => brushSettings?.pressureSensitivity ?? 'normal');
  const pressureSensitivity = sharedBrushSettings?.pressureSensitivity ?? internalPressureSensitivity;
  const setPressureSensitivity = useCallback(
    (sensitivity: 'high' | 'normal' | 'low' | 'off') => {
      if (sharedBrushChange) {
        sharedBrushChange.onChangePressureSensitivity(sensitivity);
      } else {
        setInternalPressureSensitivity(sensitivity);
      }
    },
    [sharedBrushChange]
  );

  const [internalPressureCurve, setInternalPressureCurve] = useState<PressureCurveConfig>(
    () => brushSettings?.pressureCurve ?? DEFAULT_PRESSURE_CURVES.soft
  );
  const pressureCurve = sharedBrushSettings?.pressureCurve ?? internalPressureCurve;
  const setPressureCurve = useCallback(
    (curve: PressureCurveConfig) => {
      if (sharedBrushChange) {
        sharedBrushChange.onChangePressureCurve(curve);
      } else {
        setInternalPressureCurve(curve);
      }
    },
    [sharedBrushChange]
  );

  const [internalSmoothingIntensity, setInternalSmoothingIntensity] = useState<number>(
    () => brushSettings?.smoothingIntensity ?? 50
  );
  const smoothingIntensity = sharedBrushSettings?.smoothingIntensity ?? internalSmoothingIntensity;
  const setSmoothingIntensity = useCallback(
    (value: number) => {
      if (sharedBrushChange) {
        sharedBrushChange.onChangeSmoothingIntensity(value);
      } else {
        setInternalSmoothingIntensity(value);
      }
    },
    [sharedBrushChange]
  );

  const [internalAutoSmoothBrush, setInternalAutoSmoothBrush] = useState<boolean>(
    () => brushSettings?.autoSmoothBrush ?? true
  );
  const autoSmoothBrush = sharedBrushSettings?.autoSmoothBrush ?? internalAutoSmoothBrush;
  const setAutoSmoothBrush = useCallback(
    (enabled: boolean) => {
      if (sharedBrushChange) {
        sharedBrushChange.onChangeAutoSmoothBrush(enabled);
      } else {
        setInternalAutoSmoothBrush(enabled);
      }
    },
    [sharedBrushChange]
  );

  const [internalSmoothStrength, setInternalSmoothStrength] = useState<
    'mild' | 'standard' | 'strong'
  >(() => brushSettings?.smoothStrength ?? 'standard');
  const smoothStrength = sharedBrushSettings?.smoothStrength ?? internalSmoothStrength;
  const setSmoothStrength = useCallback(
    (strength: 'mild' | 'standard' | 'strong') => {
      if (sharedBrushChange) {
        sharedBrushChange.onChangeSmoothStrength(strength);
      } else {
        setInternalSmoothStrength(strength);
      }
    },
    [sharedBrushChange]
  );

  const [internalSmoothPreserveCorners, setInternalSmoothPreserveCorners] = useState<boolean>(
    () => brushSettings?.smoothPreserveCorners ?? true
  );
  const smoothPreserveCorners =
    sharedBrushSettings?.smoothPreserveCorners ?? internalSmoothPreserveCorners;
  const setSmoothPreserveCorners = useCallback(
    (enabled: boolean) => {
      if (sharedBrushChange) {
        sharedBrushChange.onChangeSmoothPreserveCorners(enabled);
      } else {
        setInternalSmoothPreserveCorners(enabled);
      }
    },
    [sharedBrushChange]
  );

  const [internalActivePenPreset, setInternalActivePenPreset] = useState<
    UserPenPreset | null | undefined
  >(() => brushSettings?.activePenPreset);
  const activePenPreset = sharedBrushSettings?.activePenPreset ?? internalActivePenPreset;
  const setActivePenPreset = useCallback(
    (preset: UserPenPreset | null | undefined) => {
      if (sharedBrushChange && preset) {
        sharedBrushChange.onApplyPenPreset(preset);
      } else {
        setInternalActivePenPreset(preset);
      }
    },
    [sharedBrushChange]
  );

  // The preset list is owned by the main canvas; the studio keeps it
  // available for preset application (via activePenPreset) but has no
  // preset picker UI of its own.
  const [internalPenPresets] = useState<UserPenPreset[]>(() => brushSettings?.penPresets ?? []);
  const penPresets = sharedBrushSettings?.penPresets ?? internalPenPresets;

  const [internalIsAutoUnionMode, setInternalIsAutoUnionMode] = useState<boolean>(
    () => brushSettings?.autoUnionBrush ?? false
  );
  const isAutoUnionMode = sharedBrushSettings?.autoUnionBrush ?? internalIsAutoUnionMode;
  const setIsAutoUnionMode = useCallback(
    (mode: boolean) => {
      if (sharedBrushChange) {
        sharedBrushChange.onChangeAutoUnionBrush(mode);
      } else {
        setInternalIsAutoUnionMode(mode);
      }
    },
    [sharedBrushChange]
  );

  // Guide Overlays (M22): when the main canvas GridSettings are shared,
  // these values come from them (see studioGridSync.ts) and studio
  // toggles report back through onGridSettingsChange, so the main
  // canvas reflects the change as well. Without shared settings the
  // local state below is used and reset on each open, as before.
  const [internalShowGrid, setInternalShowGrid] = useState<boolean>(() =>
    resolveStudioShowGrid(gridSettings)
  );
  const [internalShowKanjiGuides, setInternalShowKanjiGuides] = useState<boolean>(() =>
    resolveStudioKanjiGuides(gridSettings)
  );
  const [internalShowNineBoxes, setInternalShowNineBoxes] = useState<boolean>(() =>
    resolveStudioNineBoxes(gridSettings)
  );
  const [internalShowMetrics, setInternalShowMetrics] = useState<boolean>(() =>
    resolveStudioShowMetrics(gridSettings)
  );
  // Snapping (M22): same sharing rule as the guide overlays above.
  const [internalIsSnapEnabled, setInternalIsSnapEnabled] = useState<boolean>(() =>
    resolveStudioSnapEnabled(gridSettings)
  );

  const makeGridToggleSetter = (key: StudioGridToggleKey) => (value: boolean) => {
    if (sharedGridSettings && sharedGridChange) {
      sharedGridChange.onChangeGridSettings(applyStudioGridToggle(sharedGridSettings, key, value));
    } else {
      const setters = {
        showGrid: setInternalShowGrid,
        showKanjiGuides: setInternalShowKanjiGuides,
        showNineBoxes: setInternalShowNineBoxes,
        showMetrics: setInternalShowMetrics,
        isSnapEnabled: setInternalIsSnapEnabled,
      } as const;
      setters[key](value);
    }
  };

  const showGrid = sharedGridSettings
    ? resolveStudioShowGrid(sharedGridSettings)
    : internalShowGrid;
  const setShowGrid = makeGridToggleSetter('showGrid');
  const showKanjiGuides = sharedGridSettings
    ? resolveStudioKanjiGuides(sharedGridSettings)
    : internalShowKanjiGuides;
  const setShowKanjiGuides = makeGridToggleSetter('showKanjiGuides');
  const showNineBoxes = sharedGridSettings
    ? resolveStudioNineBoxes(sharedGridSettings)
    : internalShowNineBoxes;
  const setShowNineBoxes = makeGridToggleSetter('showNineBoxes');
  const showMetrics = sharedGridSettings
    ? resolveStudioShowMetrics(sharedGridSettings)
    : internalShowMetrics;
  const setShowMetrics = makeGridToggleSetter('showMetrics');
  const isSnapEnabled = sharedGridSettings
    ? resolveStudioSnapEnabled(sharedGridSettings)
    : internalIsSnapEnabled;
  const setIsSnapEnabled = makeGridToggleSetter('isSnapEnabled');

  // Grid interval used by the studio grid drawing and grid snapping
  // (M22): the main canvas gridSize, default 50.
  const studioGridSize = resolveStudioGridSize(sharedGridSettings);

  return {
    brushWidth,
    setBrushWidth,
    brushStyle,
    setBrushStyle,
    pressureSensitivity,
    setPressureSensitivity,
    pressureCurve,
    setPressureCurve,
    smoothingIntensity,
    setSmoothingIntensity,
    autoSmoothBrush,
    setAutoSmoothBrush,
    smoothStrength,
    setSmoothStrength,
    smoothPreserveCorners,
    setSmoothPreserveCorners,
    activePenPreset,
    setActivePenPreset,
    penPresets,
    isAutoUnionMode,
    setIsAutoUnionMode,
    showGrid,
    setShowGrid,
    showKanjiGuides,
    setShowKanjiGuides,
    showNineBoxes,
    setShowNineBoxes,
    showMetrics,
    setShowMetrics,
    isSnapEnabled,
    setIsSnapEnabled,
    studioGridSize,
  };
}
