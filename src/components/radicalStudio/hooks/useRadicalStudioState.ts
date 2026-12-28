import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
  CustomPart,
  PartCategory,
  PathContour,
  ToolMode,
  BrushStyle,
  PressureCurveConfig,
  RadicalPlacement,
  UserPenPreset,
} from '../../../types';
import { generateId } from '../../../utils/path';
import { useViewportWidth } from '../../../utils/viewportLayout';
import { DEFAULT_PRESSURE_CURVES } from '../../../utils/presetData';
import { makeUniquePartName } from '../../../utils/customParts';
import {
  RADICAL_FONT_OPTIONS,
  FontStyleOption,
} from '../../../utils/radicalExtractor';
import {
  loadCustomParts,
  saveCustomParts,
  readInitialCustomParts,
  isCustomPartsInitialized,
} from '../../../utils/customPartsStorage';
import { dispatchComponentSourceUpdated } from '../../../utils/componentRefs';
import type { ToastAction } from '../../../components/Toast';
import {
  CUSTOM_PARTS_STORAGE_KEY,
  RadicalStudioBrushSettings,
  RadicalStudioBrushSettingsChangeHandlers,
  RadicalStudioGridSettingsChangeHandlers,
} from '../types';
import type { GridSettings } from '../../../types';
import {
  applyStudioGridToggle,
  resolveStudioGridSize,
  resolveStudioKanjiGuides,
  resolveStudioNineBoxes,
  resolveStudioShowGrid,
  resolveStudioShowMetrics,
  resolveStudioSnapEnabled,
  type StudioGridToggleKey,
} from '../studioGridSync';
import { MobileSheetTab, MobileSheetSnap } from '../RadicalMobileDrawer';

interface UseRadicalStudioStateProps {
  selectedChar: string;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error', action?: ToastAction) => void;
  // Shared brush settings from the main canvas (M1). When provided, the
  // studio uses these values instead of its own defaults and reports
  // brush changes back through onBrushSettingsChange.
  brushSettings?: RadicalStudioBrushSettings;
  onBrushSettingsChange?: RadicalStudioBrushSettingsChangeHandlers;
  // Shared grid/guide settings from the main canvas (M22). Same
  // pair rule as the brush settings: both must be present for sharing
  // to apply, otherwise the studio uses its own local state.
  gridSettings?: GridSettings;
  onGridSettingsChange?: RadicalStudioGridSettingsChangeHandlers;
}

export function useRadicalStudioState({
  selectedChar,
  onShowToast,
  brushSettings,
  onBrushSettingsChange,
  gridSettings,
  onGridSettingsChange,
}: UseRadicalStudioStateProps) {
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

  // Notification helper
  const notify = useCallback(
    (text: string, type: 'success' | 'info' | 'warning' | 'error' = 'info', action?: ToastAction) => {
      onShowToast?.(text, type, action);
    },
    [onShowToast]
  );

  // Custom parts library loaded from storage (IndexedDB, with migration from LocalStorage)
  const [parts, setParts] = useState<CustomPart[]>(() =>
    readInitialCustomParts(CUSTOM_PARTS_STORAGE_KEY)
  );

  const [selectedPartId, setSelectedPartId] = useState<string>(() => parts[0]?.id || '');
  const selectedPartIdRef = useRef<string>(selectedPartId);
  selectedPartIdRef.current = selectedPartId;

  // 最新の parts を常に参照するための ref（遅延保存と閉じる時の即時保存で使う）
  const partsRef = useRef<CustomPart[]>(parts);
  const lastSavedStudioJsonRef = useRef<string>('');
  // Track the JSON already queued/attempted by the debounce effect so a failed
  // save does not spin in a tight loop, while still letting manual flush retry.
  const lastScheduledJsonRef = useRef<string>('');
  const lastSavedPartsRef = useRef<CustomPart[] | null>(null);
  const lastScheduledPartsRef = useRef<CustomPart[] | null>(null);
  // 初回読み込みが終わるまで保存を行わないためのフラグ。
  // 読み込み前に既定パーツで IndexedDB を上書きしないようにする。
  const initialLoadDoneRef = useRef<boolean>(false);
  const [initialLoadDone, setInitialLoadDone] = useState<boolean>(false);
  const selfDispatchDepthRef = useRef<number>(0);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveInFlightRef = useRef<boolean>(false);
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const saveQueueDepthRef = useRef<number>(0);
  const pendingSaveRef = useRef<boolean>(false);
  const deletedPartsMapRef = useRef<
    Map<string, { part: CustomPart; index: number; timer: ReturnType<typeof setTimeout> }>
  >(new Map());

  useEffect(() => {
    partsRef.current = parts;
  }, [parts]);

  // Track contours signatures so edits persisted from RadicalStudioModal
  // notify dependent glyphs linked via GlyphComponentRef.
  // Cache serialized signatures per contours array reference to avoid re-stringifying unchanged parts.
  const lastEmittedContoursSigRef = useRef<Record<string, string>>({});
  const contoursSigCacheRef = useRef<WeakMap<PathContour[], string>>(new WeakMap());

  const getContoursSignature = useCallback((contours: PathContour[] | undefined): string => {
    if (!contours || contours.length === 0) return '[]';
    const cached = contoursSigCacheRef.current.get(contours);
    if (cached !== undefined) return cached;
    const sig = JSON.stringify(contours);
    contoursSigCacheRef.current.set(contours, sig);
    return sig;
  }, []);

  const seedContoursSignatures = useCallback(
    (list: CustomPart[]) => {
      const map: Record<string, string> = {};
      for (const p of list) {
        map[p.id] = getContoursSignature(p.contours);
      }
      lastEmittedContoursSigRef.current = map;
    },
    [getContoursSignature]
  );

  const emitChangedPartUpdates = useCallback(
    (nextParts: CustomPart[]) => {
      const prevMap = lastEmittedContoursSigRef.current;
      const nextMap: Record<string, string> = {};
      for (const part of nextParts) {
        const sig = getContoursSignature(part.contours);
        nextMap[part.id] = sig;
        const prevSig = prevMap[part.id];
        if (prevSig !== undefined && prevSig !== sig && part.contours && part.contours.length > 0) {
          dispatchComponentSourceUpdated({
            sourceType: 'customPart',
            sourceId: part.id,
            contours: part.contours,
            name: part.name,
          });
        }
      }
      lastEmittedContoursSigRef.current = nextMap;
    },
    [getContoursSignature]
  );

  // Load custom parts from IndexedDB (with migration from LocalStorage-only data)
  const loadPartsFromStorage = useCallback(async () => {
    try {
      const loaded = await loadCustomParts();
      if (saveTimerRef.current !== null || saveInFlightRef.current || pendingSaveRef.current) {
        // 未保存の編集がある場合は読み込みで上書きしない。
        // 遅延保存が完了すれば保存成功時にイベントが届き、改めて読み込む。
        return;
      }
      if (Array.isArray(loaded) && loaded.length > 0) {
        const loadedJson = JSON.stringify(loaded);
        lastSavedStudioJsonRef.current = loadedJson;
        lastScheduledJsonRef.current = loadedJson;
        lastSavedPartsRef.current = loaded;
        lastScheduledPartsRef.current = loaded;
        seedContoursSignatures(loaded);
        setParts(loaded);
        setSelectedPartId((curr) =>
          loaded.some((p) => p.id === curr) ? curr : loaded[0]?.id || ''
        );
      } else if (isCustomPartsInitialized()) {
        // ユーザーが全件削除した状態。既定パーツを復元しない。
        const emptyParts: CustomPart[] = [];
        lastSavedStudioJsonRef.current = '[]';
        lastScheduledJsonRef.current = '[]';
        lastSavedPartsRef.current = emptyParts;
        lastScheduledPartsRef.current = emptyParts;
        lastEmittedContoursSigRef.current = {};
        setParts(emptyParts);
        setSelectedPartId('');
      } else {
        // 初回起動。現在の表示内容（既定パーツ）を保存済みとみなし、
        // 読み込み直後の不要な書き戻しを行わない。
        const initialJson = JSON.stringify(partsRef.current);
        lastSavedStudioJsonRef.current = initialJson;
        lastScheduledJsonRef.current = initialJson;
        lastSavedPartsRef.current = partsRef.current;
        lastScheduledPartsRef.current = partsRef.current;
        seedContoursSignatures(partsRef.current);
      }
    } catch {
      // ignore
    } finally {
      initialLoadDoneRef.current = true;
      setInitialLoadDone(true);
    }
  }, [seedContoursSignatures]);

  useEffect(() => {
    loadPartsFromStorage();
  }, [loadPartsFromStorage]);

  // Reload when custom parts change elsewhere (drawer, canvas toolbar)
  useEffect(() => {
    const handleSync = (event: Event) => {
      if (event.type === 'font_custom_parts_updated' && selfDispatchDepthRef.current > 0) {
        return;
      }
      loadPartsFromStorage();
    };
    window.addEventListener('font_custom_parts_updated', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener('font_custom_parts_updated', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, [loadPartsFromStorage]);

  const persistParts = useCallback(
    async (nextParts: CustomPart[]) => {
      const nextJson = JSON.stringify(nextParts);
      saveQueueDepthRef.current += 1;
      saveInFlightRef.current = true;
      const run = async () => {
        try {
          selfDispatchDepthRef.current += 1;
          let result;
          try {
            result = await saveCustomParts(nextParts);
          } finally {
            selfDispatchDepthRef.current = Math.max(0, selfDispatchDepthRef.current - 1);
          }
          if (result.ok) {
            lastSavedStudioJsonRef.current = nextJson;
            lastScheduledJsonRef.current = nextJson;
            lastSavedPartsRef.current = nextParts;
            lastScheduledPartsRef.current = nextParts;
            emitChangedPartUpdates(nextParts);
            if (result.fallbackSavedCount > 0) {
              notify('カスタムパーツをブラウザ保存に退避しました', 'warning');
            }
          } else {
            // Keep pendingSaveRef true so closing or manual flush (Ctrl+S) retries.
            pendingSaveRef.current = true;
            notify(
              `カスタムパーツの保存に失敗しました（${result.fallbackDroppedCount}件を保存できませんでした）`,
              'error'
            );
          }
        } finally {
          saveQueueDepthRef.current = Math.max(0, saveQueueDepthRef.current - 1);
          if (saveQueueDepthRef.current === 0) {
            saveInFlightRef.current = false;
          }
        }
      };
      const queued = saveQueueRef.current.then(run, run);
      saveQueueRef.current = queued;
      await queued;
    },
    [notify, emitChangedPartUpdates]
  );

  // Persist parts to IndexedDB with debouncing to avoid disk I/O and synchronous JSON.stringify on rapid edits
  useEffect(() => {
    if (!initialLoadDoneRef.current) return;
    if (parts === lastSavedPartsRef.current || parts === lastScheduledPartsRef.current) return;
    pendingSaveRef.current = true;
    if (saveTimerRef.current !== null) {
      clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      const current = partsRef.current;
      if (current === lastSavedPartsRef.current || current === lastScheduledPartsRef.current) {
        pendingSaveRef.current = false;
        return;
      }
      const json = JSON.stringify(current);
      if (json === lastSavedStudioJsonRef.current || json === lastScheduledJsonRef.current) {
        lastSavedPartsRef.current = current;
        lastScheduledPartsRef.current = current;
        pendingSaveRef.current = false;
        return;
      }
      lastScheduledJsonRef.current = json;
      lastScheduledPartsRef.current = current;
      pendingSaveRef.current = false;
      void persistParts(current);
    }, 500);
    return () => {
      if (saveTimerRef.current !== null) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [parts, persistParts]);

  // Save immediately, cancelling any pending debounced save.
  // Called when the modal closes or on Ctrl+S.
  const flushSaveParts = useCallback(async (force: boolean = false) => {
    if (!initialLoadDoneRef.current) return;
    const current = partsRef.current;
    const currentJson = JSON.stringify(current);
    const hasPending =
      pendingSaveRef.current ||
      saveTimerRef.current !== null ||
      (force && currentJson !== lastSavedStudioJsonRef.current);
    if (saveTimerRef.current !== null) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (!hasPending) return;
    pendingSaveRef.current = false;
    lastScheduledJsonRef.current = currentJson;
    await persistParts(current);
  }, [persistParts]);

  useEffect(() => {
    const deletedPartsMap = deletedPartsMapRef.current;
    return () => {
      if (saveTimerRef.current !== null) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      deletedPartsMap.forEach((entry) => {
        clearTimeout(entry.timer);
      });
      deletedPartsMap.clear();
      // アンマウント時に未送信の変更が残っていれば即座に保存する
      if (initialLoadDoneRef.current && pendingSaveRef.current) {
        pendingSaveRef.current = false;
        const snapshot = partsRef.current;
        const runUnmountSave = async () => {
          try {
            const result = await saveCustomParts(snapshot);
            if (result.ok) {
              emitChangedPartUpdates(snapshot);
            }
          } catch {
            // ignore unmount save errors
          }
        };
        saveQueueRef.current = saveQueueRef.current.then(runUnmountSave, runUnmountSave);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activePart = useMemo(() => {
    const found = parts.find((p) => p && p.id === selectedPartId) || parts[0] || null;
    if (!found) return null;
    if (Array.isArray(found.contours)) return found;
    return {
      ...found,
      contours: [],
    };
  }, [parts, selectedPartId]);

  const hasActiveContours = Boolean(activePart && activePart.contours && activePart.contours.length > 0);

  // Tabs & Search
  const [leftSidebarTab, setLeftSidebarTab] = useState<'presets' | 'kanji_db' | 'custom'>('presets');
  const [activeCategory, setActiveCategory] = useState<PartCategory>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [kanjiDbCategory, setKanjiDbCategory] = useState<string>('all');
  const [kanjiDbSearch, setKanjiDbSearch] = useState<string>('');
  const [selectedRadicalDbId, setSelectedRadicalDbId] = useState<string>('kangxi_9');
  const [selectedFontStyle, setSelectedFontStyle] = useState<FontStyleOption>(RADICAL_FONT_OPTIONS[0]);
  const [isLoadingPreset, setIsLoadingPreset] = useState<boolean>(false);
  const [isImportingAll, setIsImportingAll] = useState<boolean>(false);
  const [isLicenseModalOpen, setIsLicenseModalOpen] = useState<boolean>(false);

  // Editor Tools & Viewport
  const [toolMode, setToolMode] = useState<ToolMode>('select');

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

  const [isStraightMode, setIsStraightMode] = useState<boolean>(false);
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
  const [showPenShortcutsHelp, setShowPenShortcutsHelp] = useState<boolean>(false);
  const [zoom, setZoom] = useState<number>(0.55);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 200, y: 140 });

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
  const [isWireframeMode, setIsWireframeMode] = useState<boolean>(false);
  const [internalShowNineBoxes, setInternalShowNineBoxes] = useState<boolean>(() =>
    resolveStudioNineBoxes(gridSettings)
  );
  const [internalShowMetrics, setInternalShowMetrics] = useState<boolean>(() =>
    resolveStudioShowMetrics(gridSettings)
  );
  const makeGridToggleSetter = (key: StudioGridToggleKey) =>
    (value: boolean) => {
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
  // Grid interval used by the studio grid drawing and grid snapping
  // (M22): the main canvas gridSize, default 50.
  const studioGridSize = resolveStudioGridSize(sharedGridSettings);
  const [showWatermark, setShowWatermark] = useState<boolean>(true);
  const [watermarkChar, setWatermarkChar] = useState<string>(selectedChar || '休');
  const [watermarkOpacity, setWatermarkOpacity] = useState<number>(0.18);
  const [watermarkScale, setWatermarkScale] = useState<number>(1.0);
  const [showWatermarkPicker, setShowWatermarkPicker] = useState<boolean>(false);

  // Snapping (M22): same sharing rule as the guide overlays above.
  const [internalIsSnapEnabled, setInternalIsSnapEnabled] = useState<boolean>(() =>
    resolveStudioSnapEnabled(gridSettings)
  );
  const isSnapEnabled = sharedGridSettings
    ? resolveStudioSnapEnabled(sharedGridSettings)
    : internalIsSnapEnabled;
  const setIsSnapEnabled = makeGridToggleSetter('isSnapEnabled');
  const [activeSnapLines, setActiveSnapLines] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });

  // Batch insertion states
  const [insertMode, setInsertMode] = useState<'single' | 'batch'>('single');
  const [batchCharsInput, setBatchCharsInput] = useState<string>('');
  const [selectedBatchChars, setSelectedBatchChars] = useState<string[]>([]);
  const [insertingPresetId, setInsertingPresetId] = useState<string | null>(null);

  // Active Drawing / Selection
  const [selectedContourId, setSelectedContourId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [isSpacePressed, setIsSpacePressed] = useState<boolean>(false);

  // Undo / Redo history stacks isolated per part ID
  const [partHistoryMap, setPartHistoryMap] = useState<
    Record<string, { undo: PathContour[][]; redo: PathContour[][] }>
  >({});

  const activeHistoryKey = activePart?.id || selectedPartId || '';
  const undoStack = useMemo(
    () => (activeHistoryKey ? partHistoryMap[activeHistoryKey]?.undo ?? [] : []),
    [partHistoryMap, activeHistoryKey]
  );
  const redoStack = useMemo(
    () => (activeHistoryKey ? partHistoryMap[activeHistoryKey]?.redo ?? [] : []),
    [partHistoryMap, activeHistoryKey]
  );

  const setUndoStack: React.Dispatch<React.SetStateAction<PathContour[][]>> = useCallback((action) => {
    const partId = selectedPartIdRef.current;
    if (!partId) return;
    setPartHistoryMap((prev) => {
      const currentEntry = prev[partId] ?? { undo: [], redo: [] };
      const nextUndo = typeof action === 'function' ? action(currentEntry.undo) : action;
      if (nextUndo === currentEntry.undo) return prev;
      return {
        ...prev,
        [partId]: { undo: nextUndo, redo: currentEntry.redo },
      };
    });
  }, []);

  const setRedoStack: React.Dispatch<React.SetStateAction<PathContour[][]>> = useCallback((action) => {
    const partId = selectedPartIdRef.current;
    if (!partId) return;
    setPartHistoryMap((prev) => {
      const currentEntry = prev[partId] ?? { undo: [], redo: [] };
      const nextRedo = typeof action === 'function' ? action(currentEntry.redo) : action;
      if (nextRedo === currentEntry.redo) return prev;
      return {
        ...prev,
        [partId]: { undo: currentEntry.undo, redo: nextRedo },
      };
    });
  }, []);

  // Eraser tool settings
  const [eraserMode, setEraserMode] = useState<'stroke' | 'cut' | 'node'>('stroke');
  const [eraserRadius, setEraserRadius] = useState<number>(24);
  const [isEraserStraightMode, setIsEraserStraightMode] = useState<boolean>(false);

  // Insertion & Extraction
  const [linkAsComponent, setLinkAsComponent] = useState<boolean>(false);
  const [insertPlacement, setInsertPlacement] = useState<RadicalPlacement>('original');
  const [showExtractModal, setShowExtractModal] = useState<boolean>(false);
  const [extractSearch, setExtractSearch] = useState<string>('');

  // UI Panels
  const viewportWidth = useViewportWidth();
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isLeftSidebarOpen, setIsLeftSidebarOpen] = useState<boolean>(() => viewportWidth >= 1024);
  const [isRightSidebarOpen, setIsRightSidebarOpen] = useState<boolean>(() => viewportWidth >= 1024);
  const [rightTab, setRightTab] = useState<'transform' | 'compose'>('transform');
  const [mobileSheetSnap, setMobileSheetSnap] = useState<MobileSheetSnap>('peek');
  const [mobileSheetTab, setMobileSheetTab] = useState<MobileSheetTab>('radicals');

  // Helper to clear dangling selection IDs after undo/redo restores contours
  const pruneSelectionForContours = useCallback((restoredContours: PathContour[]) => {
    setSelectedContourId((currContourId) => {
      if (!currContourId) return null;
      const found = restoredContours.find((c) => c.id === currContourId);
      if (!found) {
        setSelectedNodeId(null);
        return null;
      }
      setSelectedNodeId((currNodeId) =>
        currNodeId && found.nodes.some((n) => n.id === currNodeId) ? currNodeId : null
      );
      return currContourId;
    });
  }, []);

  // History management (isolated per part)
  const commitPartChange = useCallback(
    (newContours: PathContour[]) => {
      const currentParts = partsRef.current;
      const target =
        currentParts.find((p) => p && p.id === selectedPartIdRef.current) ||
        currentParts[0] ||
        null;
      if (!target) return;
      const partId = target.id;
      const prevSnapshot = Array.isArray(target.contours) ? target.contours : [];
      const nextParts = currentParts.map((p) =>
        p.id === partId
          ? { ...p, contours: newContours, updatedAt: Date.now() }
          : p
      );
      partsRef.current = nextParts;
      setPartHistoryMap((prev) => {
        const entry = prev[partId] ?? { undo: [], redo: [] };
        return {
          ...prev,
          [partId]: {
            undo: [...entry.undo.slice(-25), prevSnapshot],
            redo: [],
          },
        };
      });
      setParts(nextParts);
    },
    []
  );

  const handleUndo = useCallback(() => {
    if (!activePart || undoStack.length === 0) return;
    const partId = activePart.id;
    const prevContours = undoStack[undoStack.length - 1];
    const latestPart = partsRef.current.find((p) => p.id === partId) ?? activePart;
    const currentContours = Array.isArray(latestPart.contours) ? latestPart.contours : [];
    const nextParts = partsRef.current.map((p) =>
      p.id === partId
        ? { ...p, contours: prevContours, updatedAt: Date.now() }
        : p
    );
    partsRef.current = nextParts;
    setPartHistoryMap((prev) => {
      const entry = prev[partId] ?? { undo: [], redo: [] };
      if (entry.undo.length === 0) return prev;
      return {
        ...prev,
        [partId]: {
          undo: entry.undo.slice(0, entry.undo.length - 1),
          redo: [...entry.redo.slice(-25), currentContours],
        },
      };
    });
    setParts(nextParts);
    pruneSelectionForContours(prevContours);
  }, [activePart, undoStack, pruneSelectionForContours]);

  const handleRedo = useCallback(() => {
    if (!activePart || redoStack.length === 0) return;
    const partId = activePart.id;
    const nextContours = redoStack[redoStack.length - 1];
    const latestPart = partsRef.current.find((p) => p.id === partId) ?? activePart;
    const currentContours = Array.isArray(latestPart.contours) ? latestPart.contours : [];
    const nextParts = partsRef.current.map((p) =>
      p.id === partId
        ? { ...p, contours: nextContours, updatedAt: Date.now() }
        : p
    );
    partsRef.current = nextParts;
    setPartHistoryMap((prev) => {
      const entry = prev[partId] ?? { undo: [], redo: [] };
      if (entry.redo.length === 0) return prev;
      return {
        ...prev,
        [partId]: {
          undo: [...entry.undo.slice(-25), currentContours],
          redo: entry.redo.slice(0, entry.redo.length - 1),
        },
      };
    });
    setParts(nextParts);
    pruneSelectionForContours(nextContours);
  }, [activePart, redoStack, pruneSelectionForContours]);

  // Create New Part
  const handleCreateNewPart = useCallback((category: PartCategory = 'hen') => {
    const newId = generateId();
    setParts((prev) => {
      const newPart: CustomPart = {
        id: newId,
        name: makeUniquePartName('新規パーツ', prev.map((p) => p.name)),
        category: category === 'all' ? 'hen' : category,
        description: '',
        contours: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      return [newPart, ...prev];
    });
    setSelectedPartId(newId);
    notify('新しいパーツを作成しました', 'success');
  }, [notify]);

  // Duplicate Part
  const handleDuplicatePart = useCallback((part: CustomPart, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const newId = generateId();
    const clonedContours: PathContour[] = part.contours.map((c) => ({
      ...c,
      id: generateId(),
      nodes: c.nodes.map((n) => ({
        ...n,
        id: generateId(),
        handleIn: n.handleIn ? { ...n.handleIn } : null,
        handleOut: n.handleOut ? { ...n.handleOut } : null,
      })),
    }));

    const cloned: CustomPart = {
      ...part,
      id: newId,
      name: '',
      contours: clonedContours,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    setParts((prev) => {
      const named: CustomPart = {
        ...cloned,
        name: makeUniquePartName(`${part.name} (コピー)`, prev.map((p) => p.name)),
      };
      return [named, ...prev];
    });
    setSelectedPartId(newId);
    notify(`「${part.name}」を複製しました`, 'success');
  }, [notify]);

  // Part pending deletion confirmation (shown in a confirm dialog by the modal)
  const [pendingDeletePart, setPendingDeletePart] = useState<CustomPart | null>(null);

  const restoreDeletedPart = useCallback((partId: string) => {
    const deleted = deletedPartsMapRef.current.get(partId);
    if (!deleted) return;
    clearTimeout(deleted.timer);
    deletedPartsMapRef.current.delete(partId);
    setParts((prev) => {
      if (prev.some((p) => p.id === deleted.part.id)) return prev;
      const next = [...prev];
      next.splice(Math.min(deleted.index, next.length), 0, deleted.part);
      partsRef.current = next;
      return next;
    });
    setSelectedPartId(deleted.part.id);
    notify(`「${deleted.part.name}」を復元しました`, 'success');
  }, [notify]);

  // Request Part deletion: show a confirmation dialog instead of deleting immediately.
  const handleDeletePart = useCallback((id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const target = partsRef.current.find((p) => p.id === id);
    if (!target) return;
    setPendingDeletePart(target);
  }, []);

  const cancelDeletePart = useCallback(() => {
    setPendingDeletePart(null);
  }, []);

  // Confirm Part deletion. All side effects run outside the setParts updater.
  const confirmDeletePart = useCallback(() => {
    const target = pendingDeletePart;
    if (!target) return;
    setPendingDeletePart(null);
    const currentParts = partsRef.current;
    const index = currentParts.findIndex((p) => p.id === target.id);
    if (index < 0) return;
    const remaining = currentParts.filter((p) => p.id !== target.id);
    partsRef.current = remaining;
    setParts(remaining);
    if (selectedPartIdRef.current === target.id) {
      setSelectedPartId(remaining[0]?.id || '');
    }
    const existingEntry = deletedPartsMapRef.current.get(target.id);
    if (existingEntry) {
      clearTimeout(existingEntry.timer);
    }
    const timer = setTimeout(() => {
      deletedPartsMapRef.current.delete(target.id);
      setPartHistoryMap((prev) => {
        if (!(target.id in prev)) return prev;
        const next = { ...prev };
        delete next[target.id];
        return next;
      });
    }, 5000);
    deletedPartsMapRef.current.set(target.id, { part: target, index, timer });
    notify(`「${target.name}」を削除しました`, 'info', {
      label: '取り消す',
      onAction: () => restoreDeletedPart(target.id),
    });
  }, [pendingDeletePart, notify, restoreDeletedPart]);

  // NOTE (L19): the magnetic guide & grid snapping helper used to be
  // duplicated here and in useRadicalCanvas. The copy here was unused
  // (no caller), so it was deleted; useRadicalCanvas owns the single
  // implementation (snapStudioPointToGuides).

  return {
    parts,
    setParts,
    selectedPartId,
    setSelectedPartId,
    activePart,
    hasActiveContours,
    leftSidebarTab,
    setLeftSidebarTab,
    activeCategory,
    setActiveCategory,
    searchQuery,
    setSearchQuery,
    kanjiDbCategory,
    setKanjiDbCategory,
    kanjiDbSearch,
    setKanjiDbSearch,
    selectedRadicalDbId,
    setSelectedRadicalDbId,
    selectedFontStyle,
    setSelectedFontStyle,
    isLoadingPreset,
    setIsLoadingPreset,
    isImportingAll,
    setIsImportingAll,
    isLicenseModalOpen,
    setIsLicenseModalOpen,
    toolMode,
    setToolMode,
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
    isStraightMode,
    setIsStraightMode,
    isAutoUnionMode,
    setIsAutoUnionMode,
    showPenShortcutsHelp,
    setShowPenShortcutsHelp,
    zoom,
    setZoom,
    pan,
    setPan,
    showGrid,
    setShowGrid,
    showKanjiGuides,
    setShowKanjiGuides,
    isWireframeMode,
    setIsWireframeMode,
    showNineBoxes,
    setShowNineBoxes,
    showMetrics,
    setShowMetrics,
    showWatermark,
    setShowWatermark,
    watermarkChar,
    setWatermarkChar,
    watermarkOpacity,
    setWatermarkOpacity,
    watermarkScale,
    setWatermarkScale,
    showWatermarkPicker,
    setShowWatermarkPicker,
    isSnapEnabled,
    setIsSnapEnabled,
    studioGridSize,
    activeSnapLines,
    setActiveSnapLines,
    insertMode,
    setInsertMode,
    batchCharsInput,
    setBatchCharsInput,
    selectedBatchChars,
    setSelectedBatchChars,
    insertingPresetId,
    setInsertingPresetId,
    selectedContourId,
    setSelectedContourId,
    selectedNodeId,
    setSelectedNodeId,
    isSpacePressed,
    setIsSpacePressed,
    undoStack,
    setUndoStack,
    redoStack,
    setRedoStack,
    eraserMode,
    setEraserMode,
    eraserRadius,
    setEraserRadius,
    isEraserStraightMode,
    setIsEraserStraightMode,
    linkAsComponent,
    setLinkAsComponent,
    insertPlacement,
    setInsertPlacement,
    showExtractModal,
    setShowExtractModal,
    extractSearch,
    setExtractSearch,
    isFullscreen,
    setIsFullscreen,
    isLeftSidebarOpen,
    setIsLeftSidebarOpen,
    isRightSidebarOpen,
    setIsRightSidebarOpen,
    rightTab,
    setRightTab,
    mobileSheetSnap,
    setMobileSheetSnap,
    mobileSheetTab,
    setMobileSheetTab,
    isMobileViewport: viewportWidth < 768,
    notify,
    commitPartChange,
    handleUndo,
    handleRedo,
    handleCreateNewPart,
    handleDuplicatePart,
    handleDeletePart,
    pendingDeletePart,
    confirmDeletePart,
    cancelDeletePart,
    flushSaveParts,
    initialLoadDone,
  };
}
