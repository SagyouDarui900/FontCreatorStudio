import { useState, useCallback, useEffect, useRef } from 'react';
import {
  ToolMode,
  BrushStyle,
  PressureCurveConfig,
  UserPenPreset,
} from '../types';
import {
  DEFAULT_PRESSURE_CURVES,
  DEFAULT_PEN_PRESETS,
  DEFAULT_BRUSH_CONFIGS,
  loadStickyBrushConfigs,
  saveStickyBrushConfig,
  loadUserPenPresets,
  clampBrushWidth,
  migrateAutoUnionBrushDefaultOff,
  sanitizeImportedPenPreset,
  isValidBrushStyle,
  isValidPressureSensitivity,
  isValidSmoothStrength,
} from '../utils/presetData';

// Run 1-time autoUnionBrush migration for existing users
if (typeof window !== 'undefined') {
  migrateAutoUnionBrushDefaultOff();
}
import {
  STORAGE_KEYS,
  getBooleanStorageItem,
  setBooleanStorageItem,
  getStorageItem,
  setStorageItem,
} from '../utils/storageKeys';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import {
  DEFAULT_USER_PREFERENCES,
  resolveActiveInputProfileConfig,
} from '../utils/userPreferences';

const ALL_BRUSH_STYLES: BrushStyle[] = [
  'brush', 'signpen', 'sumi', 'marumoji', 'fountain', 'mincho_nib',
  'reisho_chisel', 'g_pen', 'pixel_dot', 'marker', 'ballpoint',
  'calligraphy', 'highlighter', 'pencil', 'chalk', 'sharp',
  'sharp_round', 'wobbly', 'polygon', 'double_line', 'dotted',
  'bristle', 'reed', 'round_nib', 'fine_brush',
];

function loadSavedBrushStyle(): BrushStyle {
  const saved = getStorageItem(STORAGE_KEYS.BRUSH_STYLE);
  if (saved && (ALL_BRUSH_STYLES as string[]).includes(saved)) {
    return saved as BrushStyle;
  }
  return 'brush';
}

function loadSavedSmoothStrength(): 'mild' | 'standard' | 'strong' {
  const saved = getStorageItem(STORAGE_KEYS.SMOOTH_STRENGTH);
  if (saved === 'mild' || saved === 'standard' || saved === 'strong') return saved;
  return 'standard';
}

function loadSavedStabilizerStrength(): number {
  const raw = getStorageItem(STORAGE_KEYS.BRUSH_STABILIZER);
  if (raw === null) return 0;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.min(100, Math.round(parsed)));
}

function loadSavedActivePenPreset(): UserPenPreset | undefined {
  const raw = getStorageItem(STORAGE_KEYS.ACTIVE_PEN_PRESET);
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw);
    const sanitized = sanitizeImportedPenPreset(parsed);
    if (!sanitized) return undefined;
    if (!(ALL_BRUSH_STYLES as string[]).includes(sanitized.brushStyle)) {
      return undefined;
    }
    return sanitized;
  } catch {
    return undefined;
  }
}

export function useToolState() {
  const { preferences } = useUserPreferences();
  const prefsRef = useRef(preferences);
  prefsRef.current = preferences;
  const activeProfileConfig = resolveActiveInputProfileConfig(preferences);

  // Tool Modes & Canvas Options (Default tuned for smooth natural handwriting font creation)
  const [toolMode, setToolMode] = useState<ToolMode>('brush');
  const [brushStyle, setBrushStyle] = useState<BrushStyle>(() => loadSavedBrushStyle());
  const [brushWidth, setBrushWidth] = useState<number>(() => {
    const initialStyle = loadSavedBrushStyle();
    const saved = loadStickyBrushConfigs();
    const presetWidth =
      DEFAULT_PEN_PRESETS.find((preset) => preset.brushStyle === initialStyle)?.brushWidth ?? 38;
    const defaultWidth = preferences.defaultBrushWidth ?? presetWidth;
    return clampBrushWidth(saved[initialStyle]?.brushWidth ?? defaultWidth);
  });
  const [pressureSensitivity, setPressureSensitivity] = useState<'high' | 'normal' | 'low' | 'off'>(() => {
    const initialStyle = loadSavedBrushStyle();
    const saved = loadStickyBrushConfigs();
    return saved[initialStyle]?.pressureSensitivity ?? activeProfileConfig.pressureSensitivity;
  });
  const [pressureCurve, setPressureCurve] = useState<PressureCurveConfig>(() => {
    const initialStyle = loadSavedBrushStyle();
    const saved = loadStickyBrushConfigs();
    return saved[initialStyle]?.pressureCurve ?? DEFAULT_PRESSURE_CURVES.soft;
  });
  const [smoothingIntensity, setSmoothingIntensity] = useState<number>(() => {
    const initialStyle = loadSavedBrushStyle();
    const saved = loadStickyBrushConfigs();
    return saved[initialStyle]?.smoothingIntensity ?? activeProfileConfig.smoothingIntensity;
  });
  const [stabilizerStrength, setStabilizerStrength] = useState<number>(() => loadSavedStabilizerStrength());

  // Advanced Writing Feeling Parameters
  // These values are the source of truth. GlyphCanvas receives them through
  // App and passes them into useCanvasLocalPrefs, so the drawing path uses
  // the same values. They are persisted to localStorage so a preset or
  // style change is reflected in drawing after a restart.
  const [autoSmoothBrush, setAutoSmoothBrush] = useState<boolean>(() => {
    const stored = getStorageItem(STORAGE_KEYS.AUTO_SMOOTH_BRUSH);
    if (stored !== null) return stored === 'true';
    const initialStyle = loadSavedBrushStyle();
    const saved = loadStickyBrushConfigs();
    return saved[initialStyle]?.autoSmoothBrush ?? true;
  });
  const [smoothStrength, setSmoothStrength] = useState<'mild' | 'standard' | 'strong'>(() => {
    if (getStorageItem(STORAGE_KEYS.SMOOTH_STRENGTH) !== null) {
      return loadSavedSmoothStrength();
    }
    const initialStyle = loadSavedBrushStyle();
    const saved = loadStickyBrushConfigs();
    return saved[initialStyle]?.smoothStrength ?? 'standard';
  });
  const [smoothPreserveCorners, setSmoothPreserveCorners] = useState<boolean>(() => {
    const stored = getStorageItem(STORAGE_KEYS.SMOOTH_PRESERVE_CORNERS);
    if (stored !== null) return stored === 'true';
    const initialStyle = loadSavedBrushStyle();
    const saved = loadStickyBrushConfigs();
    return saved[initialStyle]?.smoothPreserveCorners ?? true;
  });
  const [autoUnionBrush, setAutoUnionBrush] = useState<boolean>(() => {
    const initialStyle = loadSavedBrushStyle();
    const saved = loadStickyBrushConfigs();
    return getBooleanStorageItem(
      STORAGE_KEYS.AUTO_UNION_BRUSH,
      saved[initialStyle]?.autoUnionBrush ?? false
    );
  });

  // Persist brush style and smoothing settings to localStorage on change.
  useEffect(() => {
    setStorageItem(STORAGE_KEYS.BRUSH_STYLE, brushStyle);
  }, [brushStyle]);
  useEffect(() => {
    setBooleanStorageItem(STORAGE_KEYS.AUTO_SMOOTH_BRUSH, autoSmoothBrush);
  }, [autoSmoothBrush]);
  useEffect(() => {
    setStorageItem(STORAGE_KEYS.SMOOTH_STRENGTH, smoothStrength);
  }, [smoothStrength]);
  useEffect(() => {
    setBooleanStorageItem(STORAGE_KEYS.SMOOTH_PRESERVE_CORNERS, smoothPreserveCorners);
  }, [smoothPreserveCorners]);
  useEffect(() => {
    setBooleanStorageItem(STORAGE_KEYS.AUTO_UNION_BRUSH, autoUnionBrush);
  }, [autoUnionBrush]);
  useEffect(() => {
    setStorageItem(STORAGE_KEYS.BRUSH_STABILIZER, String(stabilizerStrength));
  }, [stabilizerStrength]);

  // User Writing Presets
  const [penPresets, setPenPresets] = useState<UserPenPreset[]>(() => loadUserPenPresets());
  const [activePenPreset, setActivePenPreset] = useState<UserPenPreset | undefined>(() => {
    const loaded = loadUserPenPresets();
    const savedId = getStorageItem(STORAGE_KEYS.ACTIVE_PEN_PRESET_ID);
    const savedPreset = loadSavedActivePenPreset();
    if (savedId !== null) {
      if (!savedId) return undefined;
      if (savedPreset && savedPreset.id === savedId) {
        return savedPreset;
      }
      return loaded.find((preset) => preset.id === savedId);
    }
    if (savedPreset) {
      return savedPreset;
    }
    const initialStyle = loadSavedBrushStyle();
    return (
      loaded.find((preset) => preset.brushStyle === initialStyle) ||
      loaded[0] ||
      DEFAULT_PEN_PRESETS[0]
    );
  });

  useEffect(() => {
    setStorageItem(STORAGE_KEYS.ACTIVE_PEN_PRESET_ID, activePenPreset?.id ?? '');
    setStorageItem(
      STORAGE_KEYS.ACTIVE_PEN_PRESET,
      activePenPreset ? JSON.stringify(activePenPreset) : ''
    );
  }, [activePenPreset]);

  const brushStyleRef = useRef<BrushStyle>(brushStyle);
  const brushWidthRef = useRef<number>(brushWidth);
  useEffect(() => {
    brushStyleRef.current = brushStyle;
  }, [brushStyle]);
  useEffect(() => {
    brushWidthRef.current = brushWidth;
  }, [brushWidth]);

  // Sticky Brush Settings: Change style and automatically restore saved parameters,
  // falling back to active input profile & default brush width when sticky config lacks values.
  const handleChangeBrushStyle = useCallback((newStyle: BrushStyle) => {
    setActivePenPreset(undefined);
    brushStyleRef.current = newStyle;
    setBrushStyle(newStyle);
    const configs = loadStickyBrushConfigs();
    const targetConfig = configs[newStyle];
    const currentProfile = resolveActiveInputProfileConfig(prefsRef.current);
    const presetFallbackWidth =
      DEFAULT_PEN_PRESETS.find((preset) => preset.brushStyle === newStyle)?.brushWidth ?? 38;
    const nextWidth = clampBrushWidth(
      targetConfig?.brushWidth ?? prefsRef.current.defaultBrushWidth ?? presetFallbackWidth
    );
    brushWidthRef.current = nextWidth;
    setBrushWidth(nextWidth);
    setPressureSensitivity(targetConfig?.pressureSensitivity ?? currentProfile.pressureSensitivity);
    setSmoothingIntensity(
      typeof targetConfig?.smoothingIntensity === 'number'
        ? targetConfig.smoothingIntensity
        : currentProfile.smoothingIntensity
    );
    if (targetConfig) {
      if (targetConfig.pressureCurve) {
        setPressureCurve(targetConfig.pressureCurve);
      }
      if (typeof targetConfig.autoSmoothBrush === 'boolean') {
        setAutoSmoothBrush(targetConfig.autoSmoothBrush);
      }
      if (targetConfig.smoothStrength) {
        setSmoothStrength(targetConfig.smoothStrength);
      }
      if (typeof targetConfig.smoothPreserveCorners === 'boolean') {
        setSmoothPreserveCorners(targetConfig.smoothPreserveCorners);
      }
      if (typeof targetConfig.autoUnionBrush === 'boolean') {
        setAutoUnionBrush(targetConfig.autoUnionBrush);
      }
    }
  }, []);

  useEffect(() => {
    const relevantKeys: string[] = [
      STORAGE_KEYS.BRUSH_STYLE.primary,
      STORAGE_KEYS.AUTO_SMOOTH_BRUSH.primary,
      STORAGE_KEYS.SMOOTH_STRENGTH.primary,
      STORAGE_KEYS.SMOOTH_PRESERVE_CORNERS.primary,
      STORAGE_KEYS.AUTO_UNION_BRUSH.primary,
      STORAGE_KEYS.BRUSH_STABILIZER.primary,
      STORAGE_KEYS.ACTIVE_PEN_PRESET_ID.primary,
      STORAGE_KEYS.ACTIVE_PEN_PRESET.primary,
      STORAGE_KEYS.USER_PEN_PRESETS.primary,
      STORAGE_KEYS.STICKY_BRUSH_CONFIGS.primary,
    ];
    const handleToolPrefsSync = (ev: Event) => {
      const isResetAll =
        ev instanceof CustomEvent && Boolean((ev.detail as { resetAll?: boolean } | undefined)?.resetAll);
      const detail = (ev as CustomEvent<{ keys?: string[] }> | undefined)?.detail;
      if (
        !isResetAll &&
        detail?.keys &&
        !detail.keys.some((key) => relevantKeys.includes(key))
      ) {
        return;
      }
      if (isResetAll) {
        const fallbackProfile = resolveActiveInputProfileConfig(DEFAULT_USER_PREFERENCES);
        const nextStyle: BrushStyle = 'brush';
        const defaultWidth =
          DEFAULT_PEN_PRESETS.find((preset) => preset.brushStyle === nextStyle)?.brushWidth ?? 38;
        brushStyleRef.current = nextStyle;
        brushWidthRef.current = defaultWidth;
        setBrushStyle(nextStyle);
        setBrushWidth(defaultWidth);
        setPressureSensitivity(fallbackProfile.pressureSensitivity);
        setPressureCurve(DEFAULT_PRESSURE_CURVES.soft);
        setSmoothingIntensity(fallbackProfile.smoothingIntensity);
        setAutoSmoothBrush(true);
        setSmoothStrength('standard');
        setSmoothPreserveCorners(true);
        setAutoUnionBrush(false);
        setStabilizerStrength(0);
        setPenPresets(loadUserPenPresets());
        setActivePenPreset(DEFAULT_PEN_PRESETS[0]);
        return;
      }

      const nextStyle = loadSavedBrushStyle();
      const stickyConfigs = loadStickyBrushConfigs();
      const targetConfig = stickyConfigs[nextStyle];
      const fallbackProfile = resolveActiveInputProfileConfig(prefsRef.current);
      const presetFallbackWidth =
        DEFAULT_PEN_PRESETS.find((preset) => preset.brushStyle === nextStyle)?.brushWidth ?? 38;
      const nextWidth = clampBrushWidth(
        targetConfig?.brushWidth ?? prefsRef.current.defaultBrushWidth ?? presetFallbackWidth
      );
      brushStyleRef.current = nextStyle;
      brushWidthRef.current = nextWidth;
      setBrushStyle(nextStyle);
      setBrushWidth(nextWidth);
      setPressureSensitivity(targetConfig?.pressureSensitivity ?? fallbackProfile.pressureSensitivity);
      if (targetConfig?.pressureCurve) {
        setPressureCurve(targetConfig.pressureCurve);
      }
      setSmoothingIntensity(
        typeof targetConfig?.smoothingIntensity === 'number'
          ? targetConfig.smoothingIntensity
          : fallbackProfile.smoothingIntensity
      );
      const storedAutoSmooth = getStorageItem(STORAGE_KEYS.AUTO_SMOOTH_BRUSH);
      if (storedAutoSmooth !== null) {
        setAutoSmoothBrush(storedAutoSmooth === 'true');
      } else if (typeof targetConfig?.autoSmoothBrush === 'boolean') {
        setAutoSmoothBrush(targetConfig.autoSmoothBrush);
      }
      if (getStorageItem(STORAGE_KEYS.SMOOTH_STRENGTH) !== null) {
        setSmoothStrength(loadSavedSmoothStrength());
      } else if (targetConfig?.smoothStrength) {
        setSmoothStrength(targetConfig.smoothStrength);
      }
      const storedPreserve = getStorageItem(STORAGE_KEYS.SMOOTH_PRESERVE_CORNERS);
      if (storedPreserve !== null) {
        setSmoothPreserveCorners(storedPreserve === 'true');
      } else if (typeof targetConfig?.smoothPreserveCorners === 'boolean') {
        setSmoothPreserveCorners(targetConfig.smoothPreserveCorners);
      }
      setAutoUnionBrush(
        getBooleanStorageItem(STORAGE_KEYS.AUTO_UNION_BRUSH, targetConfig?.autoUnionBrush ?? false)
      );
      setStabilizerStrength(loadSavedStabilizerStrength());
      const loadedPresets = loadUserPenPresets();
      setPenPresets(loadedPresets);
      const savedId = getStorageItem(STORAGE_KEYS.ACTIVE_PEN_PRESET_ID);
      const savedPreset = loadSavedActivePenPreset();
      if (savedId !== null) {
        if (!savedId) {
          setActivePenPreset(undefined);
        } else if (savedPreset && savedPreset.id === savedId) {
          setActivePenPreset(savedPreset);
        } else {
          setActivePenPreset(loadedPresets.find((preset) => preset.id === savedId));
        }
      } else if (savedPreset) {
        setActivePenPreset(savedPreset);
      } else {
        setActivePenPreset(
          loadedPresets.find((preset) => preset.brushStyle === nextStyle) ||
            loadedPresets[0] ||
            DEFAULT_PEN_PRESETS[0]
        );
      }
    };
    window.addEventListener('fcs_local_prefs_changed', handleToolPrefsSync);
    return () => window.removeEventListener('fcs_local_prefs_changed', handleToolPrefsSync);
  }, []);

  const handleChangeBrushWidth = useCallback((newWidth: number) => {
    const clamped = clampBrushWidth(newWidth);
    brushWidthRef.current = clamped;
    setBrushWidth(clamped);
    saveStickyBrushConfig(brushStyleRef.current, { brushWidth: clamped });
  }, []);

  const handleChangePressureSensitivity = useCallback((newSensitivity: 'high' | 'normal' | 'low' | 'off') => {
    setPressureSensitivity(newSensitivity);
    saveStickyBrushConfig(brushStyleRef.current, { pressureSensitivity: newSensitivity });
  }, []);

  const handleChangePressureCurve = useCallback((newCurve: PressureCurveConfig) => {
    setPressureCurve(newCurve);
    saveStickyBrushConfig(brushStyleRef.current, { pressureCurve: newCurve });
  }, []);

  const handleChangeSmoothingIntensity = useCallback((newIntensity: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(newIntensity)));
    setSmoothingIntensity(clamped);
    saveStickyBrushConfig(brushStyleRef.current, { smoothingIntensity: clamped });
  }, []);

  const handleChangeStabilizerStrength = useCallback((strength: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(strength)));
    setStabilizerStrength(clamped);
  }, []);

  const handleChangeAutoSmoothBrush = useCallback((enabled: boolean) => {
    setAutoSmoothBrush(enabled);
    saveStickyBrushConfig(brushStyleRef.current, { autoSmoothBrush: enabled });
  }, []);

  const handleChangeSmoothStrength = useCallback((strength: 'mild' | 'standard' | 'strong') => {
    setSmoothStrength(strength);
    saveStickyBrushConfig(brushStyleRef.current, { smoothStrength: strength });
  }, []);

  const handleChangeSmoothPreserveCorners = useCallback((enabled: boolean) => {
    setSmoothPreserveCorners(enabled);
    saveStickyBrushConfig(brushStyleRef.current, { smoothPreserveCorners: enabled });
  }, []);

  const handleChangeAutoUnionBrush = useCallback((enabled: boolean) => {
    setAutoUnionBrush(enabled);
    saveStickyBrushConfig(brushStyleRef.current, { autoUnionBrush: enabled });
  }, []);

  // Adjust brush size via [ / ] keys (kept side-effect free inside state setter)
  const handleAdjustBrushSize = useCallback((delta: number) => {
    const next = clampBrushWidth(brushWidthRef.current + delta);
    brushWidthRef.current = next;
    setBrushWidth(next);
    saveStickyBrushConfig(brushStyleRef.current, { brushWidth: next });
  }, []);

  const handleApplyPenPreset = useCallback((preset: UserPenPreset) => {
    const safeStyle: BrushStyle = isValidBrushStyle(preset.brushStyle)
      ? preset.brushStyle
      : 'brush';
    const styleDefaults = DEFAULT_BRUSH_CONFIGS[safeStyle];
    const clampedWidth = clampBrushWidth(preset.brushWidth);
    const safePressureSensitivity = isValidPressureSensitivity(preset.pressureSensitivity)
      ? preset.pressureSensitivity
      : styleDefaults.pressureSensitivity;
    const safeSmoothingIntensity =
      typeof preset.smoothingIntensity === 'number' && Number.isFinite(preset.smoothingIntensity)
        ? Math.max(0, Math.min(100, Math.round(preset.smoothingIntensity)))
        : undefined;
    const safeAutoSmoothBrush =
      typeof preset.autoSmoothBrush === 'boolean'
        ? preset.autoSmoothBrush
        : (styleDefaults.autoSmoothBrush ?? true);
    const safeSmoothStrength = isValidSmoothStrength(preset.smoothStrength)
      ? preset.smoothStrength
      : (styleDefaults.smoothStrength ?? 'standard');
    const safeSmoothPreserveCorners =
      typeof preset.smoothPreserveCorners === 'boolean'
        ? preset.smoothPreserveCorners
        : (styleDefaults.smoothPreserveCorners ?? true);
    const safeAutoUnionBrush =
      typeof preset.autoUnionBrush === 'boolean'
        ? preset.autoUnionBrush
        : false;
    const normalizedPreset: UserPenPreset = {
      ...preset,
      brushStyle: safeStyle,
      brushWidth: clampedWidth,
      pressureSensitivity: safePressureSensitivity,
      ...(safeSmoothingIntensity !== undefined ? { smoothingIntensity: safeSmoothingIntensity } : {}),
      autoSmoothBrush: safeAutoSmoothBrush,
      smoothStrength: safeSmoothStrength,
      smoothPreserveCorners: safeSmoothPreserveCorners,
      autoUnionBrush: safeAutoUnionBrush,
    };
    setActivePenPreset(normalizedPreset);
    brushStyleRef.current = safeStyle;
    brushWidthRef.current = clampedWidth;
    setBrushStyle(safeStyle);
    setBrushWidth(clampedWidth);
    setPressureSensitivity(safePressureSensitivity);
    if (preset.pressureCurve) {
      setPressureCurve(preset.pressureCurve);
    }
    if (safeSmoothingIntensity !== undefined) {
      setSmoothingIntensity(safeSmoothingIntensity);
    }
    setAutoSmoothBrush(safeAutoSmoothBrush);
    setSmoothStrength(safeSmoothStrength);
    setSmoothPreserveCorners(safeSmoothPreserveCorners);
    setAutoUnionBrush(safeAutoUnionBrush);
    saveStickyBrushConfig(safeStyle, {
      brushWidth: clampedWidth,
      pressureSensitivity: safePressureSensitivity,
      pressureCurve: preset.pressureCurve,
      ...(safeSmoothingIntensity !== undefined ? { smoothingIntensity: safeSmoothingIntensity } : {}),
      autoSmoothBrush: safeAutoSmoothBrush,
      smoothStrength: safeSmoothStrength,
      smoothPreserveCorners: safeSmoothPreserveCorners,
      autoUnionBrush: safeAutoUnionBrush,
    });
  }, []);

  return {
    toolMode,
    setToolMode,
    brushStyle,
    setBrushStyle,
    brushWidth,
    setBrushWidth,
    pressureSensitivity,
    setPressureSensitivity,
    pressureCurve,
    setPressureCurve,
    smoothingIntensity,
    setSmoothingIntensity,
    stabilizerStrength,
    setStabilizerStrength,
    autoSmoothBrush,
    setAutoSmoothBrush,
    smoothStrength,
    setSmoothStrength,
    smoothPreserveCorners,
    setSmoothPreserveCorners,
    autoUnionBrush,
    setAutoUnionBrush,
    penPresets,
    setPenPresets,
    activePenPreset,
    setActivePenPreset,
    handleChangeBrushStyle,
    handleChangeBrushWidth,
    handleChangePressureSensitivity,
    handleChangePressureCurve,
    handleChangeSmoothingIntensity,
    handleChangeStabilizerStrength,
    handleChangeAutoSmoothBrush,
    handleChangeSmoothStrength,
    handleChangeSmoothPreserveCorners,
    handleChangeAutoUnionBrush,
    handleAdjustBrushSize,
    handleApplyPenPreset,
  };
}
