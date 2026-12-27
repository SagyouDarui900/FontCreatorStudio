import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  CustomGuideline,
  PathContour,
  ToolMode,
  TraceSettings,
  GridSettings,
  GlyphOverlaySettings,
  ThemeClasses,
  ToolbarPosition,
} from './types';
import { DEFAULT_PRESSURE_CURVES } from './utils/presetData';
import { Header } from './components/Header';
import { GlyphGrid } from './components/GlyphGrid';
import { ToolBar } from './components/ToolBar';
import { GlyphCanvas } from './components/GlyphCanvas';
import { MetricsPanel } from './components/MetricsPanel';
import { lazyWithRetry } from './utils/lazyWithRetry';
import { ModalErrorBoundary } from './components/modals/ModalErrorBoundary';
import {
  buildReverseGlyphReferencesMap,
  ReverseComponentReferenceEntry,
  detachSingleComponentRef,
  resyncSingleComponentRef,
} from './utils/componentRefs';
const RadicalsDrawer = lazyWithRetry(() => import('./components/RadicalsDrawer'));
import { OfflineIndicator } from './components/OfflineIndicator';
import { Toast, ToastMessage, ToastAction } from './components/Toast';
import { ResolvedThemeMode, ThemeMode } from './utils/theme';
import { useToolState } from './hooks/useToolState';
import { useTheme } from './hooks/useTheme';
import { useProjectStorage } from './hooks/useProjectStorage';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useAppLayout } from './hooks/useAppLayout';
import { useAppShortcuts } from './hooks/useAppShortcuts';
import { AppMobileNav } from './components/navigation';
import { ModalProvider, useModalContext } from './contexts/ModalContext';
import { ProjectProvider, useProjectContext } from './contexts/ProjectContext';
import { UserPreferencesProvider, useUserPreferences } from './contexts/UserPreferencesContext';
import { INPUT_PROFILE_CONFIGS, UI_FONT_FAMILY_STACKS } from './utils/userPreferences';
import {
  STORAGE_KEYS,
  getStorageItem,
  setStorageItem,
  getBooleanStorageItem,
  setBooleanStorageItem,
} from './utils/storageKeys';
import { DEFAULT_GRID_OPACITY, DEFAULT_GRID_SIZE } from './utils/gridDefaults';
import {
  getCustomGuidelinesStorageKey,
  loadCustomGuidelines,
  saveCustomGuidelines,
} from './utils/customGuidelinesStore';
import {
  scaleCustomGuidelinesForUpm,
  scaleGridSizeForUpm,
} from './utils/font/upmScaling';
import { contoursHaveFiniteCoordinates } from './utils/path';
import { AppModalsHost } from './components/modals/AppModalsHost';
import { toStoredTraceSettings, areStoredTraceSettingsEqual } from './utils/traceSettings';

const EMPTY_CONTOURS: PathContour[] = [];
const EMPTY_REVERSE_REFS: ReverseComponentReferenceEntry[] = [];
const EMPTY_REVERSE_REFS_MAP = new Map<number, ReverseComponentReferenceEntry[]>();

const DEFAULT_TRACE_SETTINGS: TraceSettings = {
  enabled: true,
  type: 'char',
  text: '',
  fontFamily: "'Noto Sans JP', sans-serif",
  fontSize: 1000,
  opacity: 0.18,
  scale: 1,
  offsetX: 0,
  offsetY: 0,
};

const DEFAULT_GRID_SETTINGS: GridSettings = {
  showGrid: true,
  gridSize: DEFAULT_GRID_SIZE,
  gridOpacity: DEFAULT_GRID_OPACITY,
  snapToGrid: false,
  snapToGuides: false,
  showMetrics: true,
  showRulers: true,
  showVerticalCenter: true,
  japaneseGuide: 'cross',
  showBodyFrame: true,
  showKanaFrame: true,
  highContrastCursor: true,
  showCursorCrosshair: false,
};

function loadPersistedGridSettings(): GridSettings {
  try {
    const saved = getStorageItem(STORAGE_KEYS.GRID_SETTINGS);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return { ...DEFAULT_GRID_SETTINGS, ...parsed };
      }
    }
  } catch {
    // ignore corrupt storage
  }
  return DEFAULT_GRID_SETTINGS;
}

/**
 * Shallow equality for flat persisted settings records (GridSettings,
 * GlyphOverlaySettings). 'fcs_local_prefs_changed' handlers re-read the
 * record from storage on every event; returning the previous object when
 * nothing changed keeps React from re-rendering the whole app for an
 * unrelated settings change.
 */
function shallowEqualSettingsRecord(
  a: Record<string, unknown>,
  b: Record<string, unknown>
): boolean {
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  for (const key of aKeys) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}

function computeAccentContrast(hexColor: string): string {
  const cleaned = hexColor.trim().replace(/^#/, '');
  const full = cleaned.length === 3
    ? cleaned.split('').map((c) => c + c).join('')
    : cleaned;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return '#ffffff';
  const r = Number.parseInt(full.slice(0, 2), 16);
  const g = Number.parseInt(full.slice(2, 4), 16);
  const b = Number.parseInt(full.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#111827' : '#ffffff';
}

const DEFAULT_OVERLAY_SETTINGS: GlyphOverlaySettings = {
  enabled: false,
  referenceChar: '日',
  referenceUnicode: 0x65e5,
  opacity: 0.45,
  color: '#0284c7',
  renderMode: 'outline',
  offsetX: 0,
  offsetY: 0,
  scale: 1.0,
  showMetrics: true,
};

function loadPersistedOverlaySettings(): GlyphOverlaySettings {
  try {
    const saved = getStorageItem(STORAGE_KEYS.GLYPH_OVERLAY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const record = parsed as Partial<Record<keyof GlyphOverlaySettings, unknown>>;
        return {
          ...DEFAULT_OVERLAY_SETTINGS,
          ...(typeof record.enabled === 'boolean' ? { enabled: record.enabled } : {}),
          ...(typeof record.referenceChar === 'string' ? { referenceChar: record.referenceChar } : {}),
          ...(typeof record.referenceUnicode === 'number' && Number.isFinite(record.referenceUnicode)
            ? { referenceUnicode: record.referenceUnicode }
            : {}),
          ...(typeof record.opacity === 'number' && Number.isFinite(record.opacity)
            ? { opacity: Math.max(0, Math.min(1, record.opacity)) }
            : {}),
          ...(typeof record.color === 'string' ? { color: record.color } : {}),
          ...(record.renderMode === 'outline' || record.renderMode === 'fill' || record.renderMode === 'difference'
            ? { renderMode: record.renderMode }
            : {}),
          ...(typeof record.referenceIvsKey === 'string'
            ? { referenceIvsKey: record.referenceIvsKey }
            : {}),
          ...(typeof record.offsetX === 'number' && Number.isFinite(record.offsetX)
            ? { offsetX: record.offsetX }
            : {}),
          ...(typeof record.offsetY === 'number' && Number.isFinite(record.offsetY)
            ? { offsetY: record.offsetY }
            : {}),
          ...(typeof record.scale === 'number' && Number.isFinite(record.scale)
            ? { scale: Math.max(0.05, Math.min(10, record.scale)) }
            : {}),
          ...(typeof record.showMetrics === 'boolean' ? { showMetrics: record.showMetrics } : {}),
        };
      }
    }
  } catch {
    // ignore corrupt storage
  }
  return DEFAULT_OVERLAY_SETTINGS;
}

function loadPersistedToolbarPosition(): ToolbarPosition {
  try {
    const saved = getStorageItem(STORAGE_KEYS.TOOLBAR_POSITION);
    if (saved === 'top' || saved === 'bottom' || saved === 'left' || saved === 'right') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'top';
}

interface AppMainProps {
  theme: ThemeMode;
  resolvedTheme: ResolvedThemeMode;
  themeClasses: ThemeClasses;
  isLight: boolean;
  changeTheme: (mode: ThemeMode) => void;
  toasts: ToastMessage[];
  showToast: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  dismissToast: (id: string) => void;
  setToolModeRef: React.MutableRefObject<(mode: ToolMode) => void>;
  onFlushSaveBeforeReload?: () => Promise<boolean>;
}

function AppMain({
  theme,
  resolvedTheme,
  themeClasses,
  isLight,
  changeTheme,
  toasts,
  showToast,
  dismissToast,
  setToolModeRef,
  onFlushSaveBeforeReload,
}: AppMainProps) {
  // Service Worker update notice: registerType 'prompt' では新しい
  // Service Worker は waiting 状態で止まり、自動で有効化も再読み込みも
  // されない。onNeedRefresh で needRefresh が true になり、下のバナーが
  // 表示される。バナーの「再読み込み」で updateServiceWorker(true) を呼ぶと
  // skipWaiting が送られ、新しい Service Worker が制御を取ってページが
  // 再読み込みされる。自動保存は 2000ms デバウンスのため、再読み込みは
  // ユーザーの選択に任せる。onRegisteredSW では 60 分ごとに更新を確認する。
  // prompt モードでは vite-plugin-pwa は skipWaiting / clientsClaim を
  // 生成しないため、ここでの指定は不要。
  // 定期更新確認の interval ID。再登録時に古い interval を止め、
  // アンマウント時に解放する。
  const swUpdateIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [isUpdatingSw, setIsUpdatingSw] = useState(false);

  useEffect(() => {
    return () => {
      if (swUpdateIntervalRef.current !== null) {
        clearInterval(swUpdateIntervalRef.current);
        swUpdateIntervalRef.current = null;
      }
    };
  }, []);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onNeedRefresh: () => {
      setNeedRefresh(true);
    },
    onRegisteredSW: (_swUrl, registration) => {
      if (registration) {
        if (swUpdateIntervalRef.current !== null) {
          clearInterval(swUpdateIntervalRef.current);
        }
        swUpdateIntervalRef.current = setInterval(() => {
          void Promise.resolve(registration.update()).catch(() => undefined);
        }, 60 * 60 * 1000);
      }
    },
  });

  const handleApplySwUpdate = useCallback(async () => {
    if (isUpdatingSw) return;
    setIsUpdatingSw(true);
    try {
      if (onFlushSaveBeforeReload) {
        const saved = await onFlushSaveBeforeReload();
        if (!saved) {
          showToast(
            '更新前の自動保存に失敗したため、再読み込みを中止しました。保存状態を確認してください。',
            'error'
          );
          return;
        }
      }
      await updateServiceWorker(true);
    } catch {
      showToast('アプリの更新に失敗しました。時間をおいて再度お試しください。', 'error');
    } finally {
      setIsUpdatingSw(false);
    }
  }, [isUpdatingSw, onFlushSaveBeforeReload, showToast, updateServiceWorker]);

  const {
    project,
    setProject,
    projectRef,
    selectedUnicode,
    selectedChar,
    activeIvsKey,
    activeIvsVariant,
    handleSelectIvsVariant,
    currentGlyph,
    handleSelectGlyph,
    handleSelectPrevGlyph,
    handleSelectNextGlyph,
    handleSelectPrevUncompletedGlyph,
    handleSelectNextUncompletedGlyph,
    handleUpdateContours,
    handleUpdateAdvanceWidth,
    handleUpdateLsb,
    handleUpdateContoursAndLsb,
    handleUpdateVerticalMetrics,
    handleUpdateAnchors,
    handleUpdateDraftLayers,
    handleUpdateGlyphMeta,
    handleToggleLockGlyph,
    isGlyphLocked,
    canUndo,
    canRedo,
    handleUndo,
    handleRedo,
    commitHistory,
    commitBatchHistory,
    commitAtomicBatch,
    commitProjectHistory,
    discardLastHistoryEntry,
    clearHistory,
    clipboardContours,
    hasClipboard,
    handleQuickSaveCurrentGlyph,
    handleExportCurrentGlyphJson,
    handleSimplifyCurrentGlyph,
    handleAutoSpaceCurrentGlyph,
    handleClearGlyph,
    handleOptimizeGlyph,
    handleCopyGlyph,
    handlePasteGlyph,
    handleCopySelectedContours,
    handlePasteClipboardContours,
    handleDuplicateAsSmallKana,
    handleGenerateDakutenTarget,
    handleInsertRadical,
    handleBatchInsertRadical,
    propagateComponentUpdates,
  } = useProjectContext();

  // Tool Modes, Brush and Pen Presets
  const {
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
    handleChangeAutoSmoothBrush,
    handleChangeSmoothStrength,
    handleChangeSmoothPreserveCorners,
    handleChangeAutoUnionBrush,
    handleAdjustBrushSize,
    handleApplyPenPreset,
  } = useToolState();

  useEffect(() => {
    setToolModeRef.current = setToolMode;
  }, [setToolMode, setToolModeRef]);

  const { preferences, updatePreferences } = useUserPreferences();

  // 入力プロファイル切替: プロファイルの筆圧感度と手ブレ補正を App の
  // ブラシ設定 state に反映する。既存の変更ハンドラ経由のため、現在の
  // ブラシスタイルの sticky 設定にも同じ値が保存される。
  const handleApplyInputDeviceProfile = useCallback(
    (config: Pick<(typeof INPUT_PROFILE_CONFIGS)[number], 'pressureSensitivity' | 'smoothingIntensity'>) => {
      handleChangePressureSensitivity(config.pressureSensitivity);
      handleChangeSmoothingIntensity(config.smoothingIntensity);
    },
    [handleChangePressureSensitivity, handleChangeSmoothingIntensity]
  );

  const [projectReplaceSeq, setProjectReplaceSeq] = useState(0);
  const projectReplaceSeqRef = useRef(projectReplaceSeq);
  projectReplaceSeqRef.current = projectReplaceSeq;

  const handleProjectReplaced = useCallback(() => {
    clearHistory();
    setProjectReplaceSeq((seq) => seq + 1);
  }, [clearHistory]);

  // Underdrawing images are large data URLs so they stay in session memory scoped to
  // the current project instance; persistent trace properties live directly on project.traceSettings.
  const traceScope = `${project.id}:${projectReplaceSeq}`;
  const [traceMedia, setTraceMedia] = useState<{
    scope: string;
    imageSrc?: string;
    charImages?: Record<number, string>;
  }>(() => ({ scope: traceScope }));

  const traceMediaRef = useRef(traceMedia);
  traceMediaRef.current = traceMedia;

  // The manually entered underdrawing display character is cleared when
  // switching glyphs, but that clearing must not touch the project: writing
  // it via setProject creates a new project object (and bumps updatedAt),
  // which triggers a full IndexedDB + LocalStorage auto-save for only
  // looking at another character. Keep the cleared text in local state
  // instead, scoped to the current project instance so a stale override
  // cannot leak into a newly loaded project.
  const [traceTextOverride, setTraceTextOverride] = useState<{
    scope: string;
    text: string;
  } | null>(null);
  const traceScopeRef = useRef(traceScope);
  traceScopeRef.current = traceScope;

  const traceSettings = useMemo<TraceSettings>(
    () => ({
      ...DEFAULT_TRACE_SETTINGS,
      ...(project.traceSettings || {}),
      ...(traceTextOverride && traceTextOverride.scope === traceScope
        ? { text: traceTextOverride.text }
        : {}),
      ...(traceMedia.scope === traceScope
        ? {
            ...(traceMedia.imageSrc !== undefined ? { imageSrc: traceMedia.imageSrc } : {}),
            ...(traceMedia.charImages !== undefined ? { charImages: traceMedia.charImages } : {}),
          }
        : {}),
    }),
    [project.traceSettings, traceMedia, traceScope, traceTextOverride]
  );

  const setTraceSettings: React.Dispatch<React.SetStateAction<TraceSettings>> = useCallback(
    (action) => {
      const scope = `${projectRef.current.id}:${projectReplaceSeqRef.current}`;
      const currentMedia =
        traceMediaRef.current.scope === scope ? traceMediaRef.current : { scope };
      const currentSettings: TraceSettings = {
        ...DEFAULT_TRACE_SETTINGS,
        ...(projectRef.current.traceSettings || {}),
        ...(currentMedia.imageSrc !== undefined ? { imageSrc: currentMedia.imageSrc } : {}),
        ...(currentMedia.charImages !== undefined
          ? { charImages: currentMedia.charImages }
          : {}),
      };
      const next = typeof action === 'function' ? action(currentSettings) : action;

      // The caller set the display character explicitly (for example by
      // typing in the trace settings modal), so drop the glyph-switch
      // override and let the stored text take effect again.
      if (next.text !== currentSettings.text) {
        setTraceTextOverride(null);
      }

      if (
        next.imageSrc !== currentMedia.imageSrc ||
        next.charImages !== currentMedia.charImages ||
        traceMediaRef.current.scope !== scope
      ) {
        const nextMedia = {
          scope,
          imageSrc: next.imageSrc,
          charImages: next.charImages,
        };
        traceMediaRef.current = nextMedia;
        setTraceMedia(nextMedia);
      }

      const stored = toStoredTraceSettings(next);
      const defaultStored = toStoredTraceSettings(DEFAULT_TRACE_SETTINGS);
      setProject((prev) => {
        if (!prev.traceSettings && areStoredTraceSettingsEqual(stored, defaultStored)) {
          return prev;
        }
        if (areStoredTraceSettingsEqual(prev.traceSettings ?? null, stored)) {
          return prev;
        }
        return { ...prev, traceSettings: stored, updatedAt: Date.now() };
      });
    },
    [projectRef, setProject]
  );

  // Clear any manually entered display character when switching glyphs so the
  // reference layer tracks the newly selected character. This only updates
  // local state: it must not call setProject, otherwise the new project
  // object triggers a full auto-save for only looking at another character.
  // The effect is keyed on selectedUnicode only (via traceScopeRef) so
  // loading another project does not clear its stored display character.
  useEffect(() => {
    setTraceTextOverride({ scope: traceScopeRef.current, text: '' });
  }, [selectedUnicode]);

  // Grid & Guideline Settings (persisted to localStorage)
  const [gridSettings, setGridSettings] = useState<GridSettings>(loadPersistedGridSettings);

  useEffect(() => {
    try {
      setStorageItem(STORAGE_KEYS.GRID_SETTINGS, JSON.stringify(gridSettings));
    } catch {
      // ignore storage quota / private mode failures
    }
  }, [gridSettings]);

  useEffect(() => {
    const handleGridSync = (ev?: Event) => {
      const detail = (ev as CustomEvent<{ keys?: string[] }> | undefined)?.detail;
      if (detail?.keys && !detail.keys.includes(STORAGE_KEYS.GRID_SETTINGS.primary)) {
        return;
      }
      setGridSettings((prev) => {
        const next = loadPersistedGridSettings();
        return shallowEqualSettingsRecord(
          prev as unknown as Record<string, unknown>,
          next as unknown as Record<string, unknown>
        )
          ? prev
          : next;
      });
    };
    window.addEventListener('fcs_local_prefs_changed', handleGridSync);
    return () => window.removeEventListener('fcs_local_prefs_changed', handleGridSync);
  }, []);

  const handleApplyExtractedStyle = useCallback(
    (profile: {
      recommendedBrushWidth: number;
      recommendedKanaFrameRatio: number | null;
      recommendedKanjiFrameRatio: number | null;
      kanaFaceRatioPct: number | null;
      kanjiFaceRatioPct: number | null;
    }) => {
      handleChangeBrushWidth(profile.recommendedBrushWidth);
      const prefUpdates: Partial<{ kanaFrameRatio: number; kanjiFrameRatio: number }> = {};
      if (profile.recommendedKanaFrameRatio !== null) {
        prefUpdates.kanaFrameRatio = profile.recommendedKanaFrameRatio;
      }
      if (profile.recommendedKanjiFrameRatio !== null) {
        prefUpdates.kanjiFrameRatio = profile.recommendedKanjiFrameRatio;
      }
      if (Object.keys(prefUpdates).length > 0) {
        updatePreferences(prefUpdates);
      }
      setGridSettings((prev) => ({
        ...prev,
        ...(profile.recommendedKanaFrameRatio !== null ? { showKanaFrame: true } : {}),
        ...(profile.recommendedKanjiFrameRatio !== null ? { showBodyFrame: true } : {}),
      }));
      const parts = [`ペン太さ: ${profile.recommendedBrushWidth}unit`];
      if (profile.kanaFaceRatioPct !== null) parts.push(`かな枠: ${Math.round((profile.recommendedKanaFrameRatio ?? 0.78) * 100)}%`);
      if (profile.kanjiFaceRatioPct !== null) parts.push(`漢字枠: ${Math.round((profile.recommendedKanjiFrameRatio ?? 0.85) * 100)}%`);
      showToast(`抽出スタイルを反映しました（${parts.join(' / ')}）`, 'success');
    },
    [handleChangeBrushWidth, setGridSettings, showToast, updatePreferences]
  );

  // H1: custom guidelines are owned here, per project, and persisted to
  // localStorage under a per-project key (see customGuidelinesStore).
  // They are NOT part of the FontProject: JSON backup / IndexedDB
  // auto-save / LocalStorage project copies do not include them.
  // The list is swapped during render when the project id changes
  // (React's adjust-state-during-render pattern), so the save effect
  // below always writes the newly loaded project's own list, never the
  // previous project's list under the new id.
  const [customGuidelines, setCustomGuidelines] = useState<CustomGuideline[]>(() =>
    loadCustomGuidelines(project.id)
  );
  const [guidelinesProjectId, setGuidelinesProjectId] = useState(project.id);
  const skipNextGuidelineSaveRef = useRef(false);
  if (guidelinesProjectId !== project.id) {
    setGuidelinesProjectId(project.id);
    setCustomGuidelines(loadCustomGuidelines(project.id));
  }

  useEffect(() => {
    const handleGuidelinesSync = (ev?: Event) => {
      const isResetAll =
        ev instanceof CustomEvent && Boolean((ev.detail as { resetAll?: boolean } | undefined)?.resetAll);
      const detail = (ev as CustomEvent<{ keys?: string[] }> | undefined)?.detail;
      const projectKey = getCustomGuidelinesStorageKey(project.id);
      if (!isResetAll && detail?.keys && !detail.keys.includes(projectKey)) {
        return;
      }
      skipNextGuidelineSaveRef.current = true;
      setCustomGuidelines(loadCustomGuidelines(project.id));
    };
    window.addEventListener('fcs_local_prefs_changed', handleGuidelinesSync);
    return () => window.removeEventListener('fcs_local_prefs_changed', handleGuidelinesSync);
  }, [project.id]);

  useEffect(() => {
    if (skipNextGuidelineSaveRef.current) {
      skipNextGuidelineSaveRef.current = false;
      return;
    }
    saveCustomGuidelines(project.id, customGuidelines);
  }, [project.id, customGuidelines]);

  // H1/M5: scale the guidelines and the grid size when a UPM change
  // scales the glyphs. Called from FontInfoModal only when its
  // "scale glyphs on resize" path runs, so guides stay aligned with
  // the glyphs; when glyph scaling is off, guides and gridSize are
  // left alone for the same reason.
  const handleUpmScaled = useCallback((oldUpm: number, newUpm: number) => {
    if (!oldUpm || !newUpm || oldUpm === newUpm) return;
    const ratio = newUpm / oldUpm;
    setCustomGuidelines((prev) => scaleCustomGuidelinesForUpm(prev, ratio));
    setGridSettings((prev) => ({
      ...prev,
      gridSize: scaleGridSizeForUpm(prev.gridSize ?? DEFAULT_GRID_SIZE, ratio),
    }));
  }, []);

  // Quick profile for handwriting-optimized settings
  const handleApplyHandwritingPreset = useCallback(() => {
    setToolMode('brush');
    setBrushStyle('brush');
    setBrushWidth(38);
    setPressureSensitivity('high');
    setPressureCurve(DEFAULT_PRESSURE_CURVES.soft);
    setSmoothingIntensity(60);
    setAutoSmoothBrush(true);
    setSmoothStrength('standard');
    setSmoothPreserveCorners(true);
    setAutoUnionBrush(false);
    setGridSettings((prev) => ({
      ...prev,
      snapToGrid: false,
      japaneseGuide: 'cross',
      showBodyFrame: true,
      showKanaFrame: false,
      showMetrics: true,
      highContrastCursor: true,
    }));
    setTraceSettings((prev) => ({
      ...prev,
      enabled: true,
      opacity: 0.18,
      fontSize: 1000,
    }));
    showToast('手書きプリセットを適用しました', 'success');
  }, [
    setToolMode,
    setBrushStyle,
    setBrushWidth,
    setPressureSensitivity,
    setPressureCurve,
    setSmoothingIntensity,
    setAutoSmoothBrush,
    setSmoothStrength,
    setSmoothPreserveCorners,
    setAutoUnionBrush,
    setGridSettings,
    setTraceSettings,
    showToast,
  ]);

  // Modals & Drawers Visibility
  const {
    showRadicals,
    setShowRadicals,
    showGridDrawer,
    setShowGridDrawer,
    showMetricsDrawer,
    setShowMetricsDrawer,
    setIsTestModalOpen,
    setIsFontInfoModalOpen,
    setIsTraceModalOpen,
    setIsSvgModalOpen,
    setIsBatchNormalizeModalOpen,
    setIsQualityModalOpen,
    setIsSynthesisModalOpen,
    setIsKerningModalOpen,
    setIsWeightInterpModalOpen,
    setIsGlyphCompareModalOpen,
    setIsStorageManagerOpen,
    setIsShortcutsModalOpen,
    setIsExportModalOpen,
    setIsOpenTypeFeaturesModalOpen,
    setIsGridFittingModalOpen,
    setIsPixelStudioOpen,
    setIsMojikumiStudioOpen,
    setIsPenPresetsModalOpen,
    openModal,
    closeModal,
    isAnyModalOpen,
    activeModal,
  } = useModalContext();

  // Glyph Overlay Comparison Settings
  const [overlaySettings, setOverlaySettings] = useState<GlyphOverlaySettings>(loadPersistedOverlaySettings);

  useEffect(() => {
    try {
      setStorageItem(STORAGE_KEYS.GLYPH_OVERLAY, JSON.stringify(overlaySettings));
    } catch (e) {}
  }, [overlaySettings]);

  useEffect(() => {
    const handleOverlaySync = (ev?: Event) => {
      const detail = (ev as CustomEvent<{ keys?: string[] }> | undefined)?.detail;
      if (detail?.keys && !detail.keys.includes(STORAGE_KEYS.GLYPH_OVERLAY.primary)) {
        return;
      }
      setOverlaySettings((prev) => {
        const next = loadPersistedOverlaySettings();
        return shallowEqualSettingsRecord(
          prev as unknown as Record<string, unknown>,
          next as unknown as Record<string, unknown>
        )
          ? prev
          : next;
      });
    };
    window.addEventListener('fcs_local_prefs_changed', handleOverlaySync);
    return () => window.removeEventListener('fcs_local_prefs_changed', handleOverlaySync);
  }, []);

  // Warn once per glyph when a pixel-data glyph is opened on the normal
  // canvas: edits there are overwritten the next time the pixel studio
  // opens, because pixelData takes priority on load.
  const warnedPixelGlyphsRef = useRef<Set<string>>(new Set());
  const projectGlyphsRef = useRef(project.glyphs);
  projectGlyphsRef.current = project.glyphs;
  useEffect(() => {
    if (activeModal !== null) return;
    const g = projectGlyphsRef.current[selectedUnicode];
    if (!g?.pixelData) return;
    const key = `${project.id}:${selectedUnicode}`;
    if (warnedPixelGlyphsRef.current.has(key)) return;
    warnedPixelGlyphsRef.current.add(key);
    showToast(
      `「${g.char || ''}」はピクセルデータを編集中の文字です。通常キャンバスでの編集はピクセルスタジオで上書きされます`,
      'warning'
    );
  }, [activeModal, project.id, selectedUnicode, showToast]);

  // Responsive layout tracking & navigation state
  const {
    viewportWidth,
    isGridOverlay,
    isMetricsOverlay,
    isRadicalsOverlay,
    isZenMode,
    toggleZenMode,
    toggleGridDrawer,
    toggleMetricsDrawer,
    toggleRadicals,
    handleCloseGridDrawer,
    handleCloseMetricsDrawer,
    handleCloseRadicalsDrawer,
    mobileActiveTab,
    handleSwitchMobileTab,
  } = useAppLayout({
    showGridDrawer,
    setShowGridDrawer,
    showMetricsDrawer,
    setShowMetricsDrawer,
    showRadicals,
    setShowRadicals,
    showToast,
  });

  const [isGridPinned, setIsGridPinned] = useState(false);

  // Canvas selection state for precision inspector sync
  const [canvasSelection, setCanvasSelection] = useState<{
    contourIds: string[];
    nodeId: string | null;
    handleType: 'node' | 'handleIn' | 'handleOut' | null;
  }>({
    contourIds: [],
    nodeId: null,
    handleType: null,
  });

  const handleCanvasSelectionChange = useCallback(
    (next: {
      contourIds: string[];
      nodeId: string | null;
      handleType: 'node' | 'handleIn' | 'handleOut' | null;
    }) => {
      setCanvasSelection((prev) => {
        if (
          prev.nodeId === next.nodeId &&
          prev.handleType === next.handleType &&
          prev.contourIds.length === next.contourIds.length &&
          prev.contourIds.every((id, idx) => id === next.contourIds[idx])
        ) {
          return prev;
        }
        return next;
      });
    },
    []
  );

  // Toolbar Dock Position (top / bottom / left / right)
  const [toolbarPosition, setToolbarPosition] = useState<ToolbarPosition>(loadPersistedToolbarPosition);

  useEffect(() => {
    try {
      setStorageItem(STORAGE_KEYS.TOOLBAR_POSITION, toolbarPosition);
    } catch (e) {}
  }, [toolbarPosition]);

  const effectiveToolbarPosition: ToolbarPosition =
    viewportWidth >= 640 || preferences.allowMobileToolbarDock ? toolbarPosition : 'top';

  const [showSubToolbar, setShowSubToolbar] = useState<boolean>(() =>
    getBooleanStorageItem(STORAGE_KEYS.SHOW_SUBTOOLBAR, true)
  );
  const handleToggleSubToolbar = useCallback(() => {
    setShowSubToolbar((prev) => {
      const next = !prev;
      setBooleanStorageItem(STORAGE_KEYS.SHOW_SUBTOOLBAR, next);
      return next;
    });
  }, []);

  useEffect(() => {
    const handleToolbarSync = (ev?: Event) => {
      const detail = (ev as CustomEvent<{ keys?: string[] }> | undefined)?.detail;
      if (!detail?.keys || detail.keys.includes(STORAGE_KEYS.TOOLBAR_POSITION.primary)) {
        setToolbarPosition(loadPersistedToolbarPosition());
      }
      if (!detail?.keys || detail.keys.includes(STORAGE_KEYS.SHOW_SUBTOOLBAR.primary)) {
        setShowSubToolbar(getBooleanStorageItem(STORAGE_KEYS.SHOW_SUBTOOLBAR, true));
      }
    };
    window.addEventListener('fcs_local_prefs_changed', handleToolbarSync);
    window.addEventListener('storage', handleToolbarSync);
    return () => {
      window.removeEventListener('fcs_local_prefs_changed', handleToolbarSync);
      window.removeEventListener('storage', handleToolbarSync);
    };
  }, []);

  const openPenPresetsModal = useCallback(() => setIsPenPresetsModalOpen(true), [setIsPenPresetsModalOpen]);

  // Drawing-side reset (canvas smoothing settings + pen stroke width),
  // registered by GlyphCanvas and invoked from the pen presets modal.
  const canvasPrefsResetRef = useRef<(() => void) | null>(null);
  const handleRegisterResetCanvasPrefs = useCallback((reset: () => void) => {
    canvasPrefsResetRef.current = reset;
  }, []);
  const handleResetCanvasPrefs = useCallback(() => {
    canvasPrefsResetRef.current?.();
  }, []);
  const handleClearActivePenPreset = useCallback(() => {
    setActivePenPreset(undefined);
  }, [setActivePenPreset]);

  const handleOpenTestModal = useCallback(() => setIsTestModalOpen(true), [setIsTestModalOpen]);
  const handleOpenFontInfoModal = useCallback(() => setIsFontInfoModalOpen(true), [setIsFontInfoModalOpen]);
  const handleOpenTraceModal = useCallback(() => setIsTraceModalOpen(true), [setIsTraceModalOpen]);
  const handleOpenSvgModal = useCallback(() => setIsSvgModalOpen(true), [setIsSvgModalOpen]);
  const handleOpenBatchNormalizeModal = useCallback(() => setIsBatchNormalizeModalOpen(true), [setIsBatchNormalizeModalOpen]);
  const handleOpenQualityModal = useCallback(() => setIsQualityModalOpen(true), [setIsQualityModalOpen]);
  const handleOpenSynthesisModal = useCallback(() => setIsSynthesisModalOpen(true), [setIsSynthesisModalOpen]);
  const handleOpenKerningModal = useCallback(() => setIsKerningModalOpen(true), [setIsKerningModalOpen]);
  const handleOpenWeightInterpModal = useCallback(() => setIsWeightInterpModalOpen(true), [setIsWeightInterpModalOpen]);
  const handleOpenGlyphCompareModal = useCallback(() => setIsGlyphCompareModalOpen(true), [setIsGlyphCompareModalOpen]);
  const handleDisableGlyphCompare = useCallback(() => {
    setOverlaySettings((prev) => (prev.enabled ? { ...prev, enabled: false } : prev));
    showToast('重ね合わせ比較をOFFにしました', 'info');
  }, [showToast]);
  const handleOpenRadicalStudio = useCallback(() => {
    setShowMetricsDrawer(false);
    if (viewportWidth < 1280) {
      setShowGridDrawer(false);
    }
    // Header menu opens the studio modal directly (same as the drawer's
    // Studio button). Close the radicals drawer if it is open so it does
    // not stay behind the modal (z-60) and reappear when the modal closes.
    setShowRadicals(false);
    openModal('radicalStudio');
  }, [viewportWidth, setShowMetricsDrawer, setShowGridDrawer, setShowRadicals, openModal]);
  const handleOpenPixelStudio = useCallback(() => setIsPixelStudioOpen(true), [setIsPixelStudioOpen]);
  const handleOpenStorageManagerModal = useCallback(() => setIsStorageManagerOpen(true), [setIsStorageManagerOpen]);
  const handleOpenShortcutsModal = useCallback(() => setIsShortcutsModalOpen(true), [setIsShortcutsModalOpen]);
  const handleOpenShortcutsHelp = useCallback(() => openModal('shortcuts'), [openModal]);
  const handleOpenExportModal = useCallback(() => setIsExportModalOpen(true), [setIsExportModalOpen]);
  const handleOpenOpenTypeFeaturesModal = useCallback(
    () => setIsOpenTypeFeaturesModalOpen(true),
    [setIsOpenTypeFeaturesModalOpen]
  );
  const handleOpenGridFittingModal = useCallback(
    () => setIsGridFittingModalOpen(true),
    [setIsGridFittingModalOpen]
  );
  const handleOpenMojikumiStudio = useCallback(
    () => setIsMojikumiStudioOpen(true),
    [setIsMojikumiStudioOpen]
  );
  const handleToggleTheme = useCallback(
    () => changeTheme(isLight ? 'dark' : 'light'),
    [changeTheme, isLight]
  );
  const handleToggleGridPin = useCallback(() => setIsGridPinned((prev) => !prev), []);
  const handleGetProjectGlyphs = useCallback(() => projectGlyphsRef.current, []);
  const handleSelectGridGlyph = useCallback(
    (u: number, c: string) => {
      handleSelectGlyph(u, c);
      if (isGridOverlay && !(viewportWidth >= 640 && isGridPinned)) {
        handleCloseGridDrawer();
      }
    },
    [handleSelectGlyph, isGridOverlay, viewportWidth, isGridPinned, handleCloseGridDrawer]
  );
  const handleOpenIvsManagerModal = useCallback(() => openModal('ivsManager'), [openModal]);
  const handleReturnToBaseGlyph = useCallback(() => handleSelectIvsVariant(null), [handleSelectIvsVariant]);
  const handleInsertRadicalFromDrawer = useCallback(
    (contours: PathContour[], linkSource?: Parameters<typeof handleInsertRadical>[1]) => {
      handleInsertRadical(contours, linkSource);
      if (viewportWidth < 1024) handleCloseRadicalsDrawer();
    },
    [handleInsertRadical, viewportWidth, handleCloseRadicalsDrawer]
  );
  const handleSelectGlyphByUnicode = useCallback((u: number) => handleSelectGlyph(u), [handleSelectGlyph]);
  const handlePropagateCurrentGlyphUpdates = useCallback(() => {
    propagateComponentUpdates(
      'glyph',
      String(selectedUnicode),
      currentGlyph.contours || EMPTY_CONTOURS,
      selectedChar
    );
  }, [propagateComponentUpdates, selectedUnicode, currentGlyph.contours, selectedChar]);
  const handleDetachComponentRef = useCallback(
    (refId: string) => {
      if (isGlyphLocked) {
        showToast('編集ロック中の文字は解除できません', 'warning');
        return;
      }
      const nextRefs = detachSingleComponentRef(currentGlyph.componentRefs, refId);
      commitHistory();
      handleUpdateContours(currentGlyph.contours || EMPTY_CONTOURS, {
        skipHistory: true,
        componentRefs: nextRefs ?? [],
      });
      showToast('部品リンクを解除し独立化しました', 'info');
    },
    [isGlyphLocked, showToast, currentGlyph.componentRefs, currentGlyph.contours, commitHistory, handleUpdateContours]
  );
  const handleResyncComponentRef = useCallback(
    (refId: string) => {
      if (isGlyphLocked) {
        showToast('編集ロック中の文字は更新できません', 'warning');
        return;
      }
      const target = currentGlyph.componentRefs?.find((r) => r.id === refId);
      if (!target || target.sourceType !== 'glyph') return;
      const srcGlyph = projectRef.current.glyphs?.[Number(target.sourceId)];
      if (!srcGlyph?.contours?.length) {
        showToast('参照元の文字に輪郭がありません', 'warning');
        return;
      }
      const synced = resyncSingleComponentRef(
        currentGlyph.contours || EMPTY_CONTOURS,
        currentGlyph.componentRefs,
        refId,
        srcGlyph.contours,
        { unitsPerEm: projectRef.current.metadata?.unitsPerEm }
      );
      if (!synced) return;
      commitHistory();
      handleUpdateContours(synced.contours, {
        skipHistory: true,
        componentRefs: synced.componentRefs ?? [],
      });
      showToast(`「${srcGlyph.char || target.sourceId}」の最新形状に再同期しました`, 'success');
    },
    [isGlyphLocked, showToast, currentGlyph.componentRefs, currentGlyph.contours, projectRef, commitHistory, handleUpdateContours]
  );

  // 2-2: ExportModal's new-project button. The confirmation dialog lives in
  // Header (useProjectFileIO), so Header registers its opener in this ref.
  // Close the export modal first: it and the confirmation dialog both use
  // z-60, and the export modal is later in the DOM, so the dialog would
  // otherwise be hidden behind it.
  const requestNewProjectRef = useRef<(() => void) | null>(null);
  const registerRequestNewProject = useCallback((request: () => void) => {
    requestNewProjectRef.current = request;
  }, []);
  const handleRequestNewProject = useCallback(() => {
    closeModal();
    requestNewProjectRef.current?.();
  }, [closeModal]);
  const handleOpenRadicalStudioFromDrawer = useCallback(() => {
    setShowMetricsDrawer(false);
    if (viewportWidth < 1280) {
      setShowGridDrawer(false);
    }
    openModal('radicalStudio');
  }, [viewportWidth, setShowMetricsDrawer, setShowGridDrawer, openModal]);

  // Apply SVG vector contours to current glyph
  const handleApplySvgContours = useCallback(
    (svgContours: PathContour[], append: boolean = false) => {
      if (isGlyphLocked) {
        showToast('この文字は編集ロックされています', 'warning');
        return;
      }
      if (svgContours.length === 0) return;
      if (!contoursHaveFiniteCoordinates(svgContours)) {
        showToast('非有限の座標（Infinity / NaN）を含むため適用しませんでした', 'error');
        return;
      }
      commitHistory();
      if (append) {
        const existing = currentGlyph.contours || [];
        handleUpdateContours([...existing, ...svgContours], { skipHistory: true });
        showToast(`SVGベクトル輪郭 (${svgContours.length}パス) を追加統合しました`, 'success');
      } else {
        handleUpdateContours(svgContours, { skipHistory: true });
        showToast(`SVGベクトル輪郭 (${svgContours.length}パス) に置換しました`, 'success');
      }
    },
    [isGlyphLocked, currentGlyph, commitHistory, handleUpdateContours, showToast]
  );

  const handleDiscardLastHistory = useCallback(
    (initialContours: PathContour[]) => {
      discardLastHistoryEntry(initialContours);
    },
    [discardLastHistoryEntry]
  );

  const handleCopyFromChar = useCallback(
    (char: string) => {
      const code = char.codePointAt(0);
      if (code) handleCopyGlyph(code);
    },
    [handleCopyGlyph]
  );

  const reverseGlyphRefsMap = useMemo(() => {
    if (!showMetricsDrawer) return EMPTY_REVERSE_REFS_MAP;
    return buildReverseGlyphReferencesMap(project.glyphs, project.ivsVariants);
  }, [showMetricsDrawer, project.glyphs, project.ivsVariants]);

  const reverseComponentRefs = useMemo(() => {
    if (!showMetricsDrawer || activeIvsKey) return EMPTY_REVERSE_REFS;
    return reverseGlyphRefsMap.get(selectedUnicode) ?? EMPTY_REVERSE_REFS;
  }, [showMetricsDrawer, activeIvsKey, reverseGlyphRefsMap, selectedUnicode]);

  const dependentComponentCount = reverseComponentRefs.length;

  // Global Keyboard Shortcuts
  useAppShortcuts({
    isAnyModalOpen,
    handleUndo,
    handleRedo,
    handleQuickSaveCurrentGlyph,
    handleCopyGlyph,
    handlePasteGlyph,
    selectedUnicode,
    currentGlyph,
    clipboardContours,
    hasClipboard,
    handleSelectPrevGlyph,
    handleSelectNextGlyph,
    toggleZenMode,
    setToolMode,
    handleAutoSpaceCurrentGlyph,
    handleSimplifyCurrentGlyph,
    onOpenShortcutsHelp: handleOpenShortcutsHelp,
  });

  return (
    <div className={`h-full w-full max-h-full max-w-full flex flex-col font-sans select-none overflow-hidden pb-[calc(3.5rem+env(safe-area-inset-bottom,0px))] sm:pb-0 ${themeClasses.appBg} ${themeClasses.textPrimary}`}>
      {/* Top Main Navigation Header */}
      <Header
        project={project}
        setProject={setProject}
        onProjectReplaced={handleProjectReplaced}
        commitHistory={commitHistory}
        commitAtomicBatch={commitAtomicBatch}
        commitProjectHistory={commitProjectHistory}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={handleUndo}
        onRedo={handleRedo}
        selectedUnicode={selectedUnicode}
        selectedChar={selectedChar}
        isGlyphLocked={isGlyphLocked}
        onToggleLockGlyph={handleToggleLockGlyph}
        onOpenTestModal={handleOpenTestModal}
        onOpenFontInfoModal={handleOpenFontInfoModal}
        onOpenTraceModal={handleOpenTraceModal}
        onOpenSvgModal={handleOpenSvgModal}
        onOpenBatchNormalizeModal={handleOpenBatchNormalizeModal}
        onOpenQualityModal={handleOpenQualityModal}
        onOpenGlyphSynthesisModal={handleOpenSynthesisModal}
        onOpenKerningModal={handleOpenKerningModal}
        onOpenWeightInterpolationModal={handleOpenWeightInterpModal}
        onOpenGlyphCompareModal={handleOpenGlyphCompareModal}
        onOpenRadicalStudio={handleOpenRadicalStudio}
        onOpenPixelStudio={handleOpenPixelStudio}
        onOpenStorageManagerModal={handleOpenStorageManagerModal}
        onOpenShortcutsModal={handleOpenShortcutsModal}
        onOpenExportModal={handleOpenExportModal}
        onRegisterRequestNewProject={registerRequestNewProject}
        onOpenOpenTypeFeaturesModal={handleOpenOpenTypeFeaturesModal}
        onOpenGridFittingModal={handleOpenGridFittingModal}
        onOpenMojikumiStudio={handleOpenMojikumiStudio}
        onToggleRadicals={toggleRadicals}
        showRadicals={showRadicals}
        showGridDrawer={showGridDrawer}
        onToggleGridDrawer={toggleGridDrawer}
        showMetricsDrawer={showMetricsDrawer}
        onToggleMetricsDrawer={toggleMetricsDrawer}
        showSubToolbar={showSubToolbar}
        onToggleSubToolbar={handleToggleSubToolbar}
        isZenMode={isZenMode}
        onToggleZenMode={toggleZenMode}
        onApplyHandwritingPreset={handleApplyHandwritingPreset}
        onOpenPenPresetsModal={openPenPresetsModal}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onChangeTheme={changeTheme}
        onShowToast={showToast}
      />

      {/* Main Workspace Workspace area */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* Left Side: Glyph Select Matrix */}
        {showGridDrawer && (
          <GlyphGrid
            project={project}
            selectedUnicode={selectedUnicode}
            onSelectGlyph={handleSelectGridGlyph}
            onClearGlyph={handleClearGlyph}
            onOptimizeGlyph={handleOptimizeGlyph}
            onCopyGlyph={handleCopyGlyph}
            onPasteGlyph={handlePasteGlyph}
            onDuplicateAsSmallKana={handleDuplicateAsSmallKana}
            onGenerateDakutenTarget={handleGenerateDakutenTarget}
            onOpenGlyphSynthesisModal={handleOpenSynthesisModal}
            onOpenKerningModal={handleOpenKerningModal}
            onOpenQualityModal={handleOpenQualityModal}
            hasClipboard={hasClipboard}
            isOpen={showGridDrawer}
            onClose={handleCloseGridDrawer}
            theme={theme}
            isOverlay={isGridOverlay}
            isPinned={isGridPinned}
            onTogglePin={handleToggleGridPin}
            dockSide={preferences.swapSidebars ? 'right' : 'left'}
          />
        )}

        {/* Center Canvas Workspace Area */}
        <div
          className={`flex-1 min-h-0 w-full flex ${
            effectiveToolbarPosition === 'top'
              ? 'flex-col'
              : effectiveToolbarPosition === 'bottom'
              ? 'flex-col-reverse'
              : effectiveToolbarPosition === 'left'
              ? 'flex-row'
              : 'flex-row-reverse'
          } overflow-hidden relative`}
        >
          <ToolBar
            position={effectiveToolbarPosition}
            onPositionChange={setToolbarPosition}
            toolMode={toolMode}
            setToolMode={setToolMode}
            brushStyle={brushStyle}
            setBrushStyle={handleChangeBrushStyle}
            brushWidth={brushWidth}
            setBrushWidth={handleChangeBrushWidth}
            pressureSensitivity={pressureSensitivity}
            onChangePressureSensitivity={handleChangePressureSensitivity}
            smoothingIntensity={smoothingIntensity}
            onChangeSmoothingIntensity={handleChangeSmoothingIntensity}
            gridSettings={gridSettings}
            setGridSettings={setGridSettings}
            onOpenTraceModal={handleOpenTraceModal}
            onOpenPenPresetsModal={openPenPresetsModal}
            onOpenPixelStudio={handleOpenPixelStudio}
            onQuickSaveGlyph={handleExportCurrentGlyphJson}
            onOpenExportModal={handleOpenExportModal}
            traceEnabled={traceSettings.enabled}
            theme={theme}
            activePenPreset={activePenPreset}
            userPresets={penPresets}
            onApplyPreset={handleApplyPenPreset}
            showSubToolbar={showSubToolbar}
            onToggleSubToolbar={handleToggleSubToolbar}
            onGetProjectGlyphs={handleGetProjectGlyphs}
            unitsPerEm={project.metadata?.unitsPerEm || 1000}
            onApplyExtractedStyle={handleApplyExtractedStyle}
          />

          <div className="flex-1 min-h-0 h-full w-full relative overflow-hidden">
            {activeIvsVariant && (
              <div
                className={`absolute top-2 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100%-1rem)] flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs ${themeClasses.modalBg} ${themeClasses.accentBorder}`}
              >
                <span className={`font-bold truncate ${themeClasses.accentText}`}>
                  IVS異体字編集中: 「{selectedChar}」+ U+{activeIvsVariant.selectorCode.toString(16).toUpperCase().padStart(4, '0')}
                </span>
                <button
                  type="button"
                  onClick={handleOpenIvsManagerModal}
                  className={`px-2 py-0.5 rounded-lg border text-[11px] font-semibold shrink-0 cursor-pointer transition-colors ${themeClasses.cardBg} ${themeClasses.activeToolHover}`}
                >
                  IVS管理
                </button>
                <button
                  type="button"
                  onClick={handleReturnToBaseGlyph}
                  className={`px-2 py-0.5 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer transition-colors ${themeClasses.accentBtn}`}
                >
                  基底文字に戻る
                </button>
              </div>
            )}
            <GlyphCanvas
              contours={currentGlyph.contours || EMPTY_CONTOURS}
              onChangeContours={handleUpdateContours}
              draftLayers={currentGlyph.draftLayers}
              onChangeDraftLayers={handleUpdateDraftLayers}
              anchors={currentGlyph.anchors}
              onChangeAnchors={handleUpdateAnchors}
              advanceWidth={currentGlyph.advanceWidth ?? (project.metadata?.unitsPerEm || 1000)}
              lsb={currentGlyph.lsb ?? 50}
              onChangeAdvanceWidth={handleUpdateAdvanceWidth}
              onChangeLsb={handleUpdateLsb}
              toolMode={toolMode}
              onSetToolMode={setToolMode}
              brushWidth={brushWidth}
              brushStyle={brushStyle}
              onChangeBrushStyle={handleChangeBrushStyle}
              onChangeBrushWidth={handleChangeBrushWidth}
              onAdjustBrushSize={handleAdjustBrushSize}
              autoSmoothBrush={autoSmoothBrush}
              onChangeAutoSmoothBrush={handleChangeAutoSmoothBrush}
              smoothStrength={smoothStrength}
              onChangeSmoothStrength={handleChangeSmoothStrength}
              smoothPreserveCorners={smoothPreserveCorners}
              onChangeSmoothPreserveCorners={handleChangeSmoothPreserveCorners}
              autoUnionBrush={autoUnionBrush}
              onChangeAutoUnionBrush={handleChangeAutoUnionBrush}
              onRegisterResetCanvasPrefs={handleRegisterResetCanvasPrefs}
              pressureSensitivity={pressureSensitivity}
              onChangePressureSensitivity={handleChangePressureSensitivity}
              pressureCurve={pressureCurve}
              smoothingIntensity={smoothingIntensity}
              onChangeSmoothingIntensity={handleChangeSmoothingIntensity}
              traceSettings={traceSettings}
              onChangeTraceSettings={setTraceSettings}
              selectedUnicode={selectedUnicode}
              activeIvsKey={activeIvsKey}
              activeChar={selectedChar}
              gridSettings={gridSettings}
              onChangeGridSettings={setGridSettings}
              customGuidelines={customGuidelines}
              onChangeCustomGuidelines={setCustomGuidelines}
              overlaySettings={overlaySettings}
              theme={theme}
              resolvedTheme={resolvedTheme}
              isLight={isLight}
              themeClasses={themeClasses}
              project={project}
              onSelectPrevGlyph={handleSelectPrevGlyph}
              onSelectNextGlyph={handleSelectNextGlyph}
              onSelectPrevUncompletedGlyph={handleSelectPrevUncompletedGlyph}
              onSelectNextUncompletedGlyph={handleSelectNextUncompletedGlyph}
              isGlyphLocked={isGlyphLocked}
              onCommitHistory={commitHistory}
              onDiscardLastHistory={handleDiscardLastHistory}
              onCopyFromChar={handleCopyFromChar}
              onGenerateDakutenTarget={handleGenerateDakutenTarget}
              onDuplicateAsSmallKana={handleDuplicateAsSmallKana}
              onOpenGlyphSynthesisModal={handleOpenSynthesisModal}
              onCopySelectedContours={handleCopySelectedContours}
              onPasteSelectedContours={handlePasteClipboardContours}
              hasClipboard={hasClipboard}
              onToggleGridDrawer={toggleGridDrawer}
              showGridDrawer={showGridDrawer}
              onToggleMetricsDrawer={toggleMetricsDrawer}
              showMetricsDrawer={showMetricsDrawer}
              onToggleRadicals={toggleRadicals}
              showRadicals={showRadicals}
              onToggleZenMode={toggleZenMode}
              isZenMode={isZenMode}
              onUndo={handleUndo}
              onRedo={handleRedo}
              canUndo={canUndo}
              canRedo={canRedo}
              onOpenPenPresetsModal={openPenPresetsModal}
              activePenPreset={activePenPreset}
              isAnyModalOpen={isAnyModalOpen}
              onOpenGlyphCompareModal={handleOpenGlyphCompareModal}
              onDisableGlyphCompare={handleDisableGlyphCompare}
              showSubToolbar={showSubToolbar}
              onToggleSubToolbar={handleToggleSubToolbar}
              onSelectionChange={handleCanvasSelectionChange}
            />
          </div>
        </div>

        {/* Right Side: Radical Library & Kanji Composition Parts Drawer (Lazy) */}
        <ModalErrorBoundary
          compact
          themeClasses={themeClasses}
          onClose={handleCloseRadicalsDrawer}
          resetKey={showRadicals ? 'open' : 'closed'}
        >
          <React.Suspense fallback={null}>
            {showRadicals && (
              <RadicalsDrawer
                isOpen={showRadicals}
                onClose={handleCloseRadicalsDrawer}
                onInsertRadical={handleInsertRadicalFromDrawer}
                onBatchInsertRadical={handleBatchInsertRadical}
                currentContours={currentGlyph.contours || EMPTY_CONTOURS}
                selectedChar={selectedChar}
                allGlyphs={project.glyphs || {}}
                theme={theme}
                isOverlay={isRadicalsOverlay}
                dockSide={preferences.swapSidebars ? 'left' : 'right'}
                ascender={project.metadata?.ascender}
                unitsPerEm={project.metadata?.unitsPerEm}
                onOpenRadicalStudio={handleOpenRadicalStudioFromDrawer}
              />
            )}
          </React.Suspense>
        </ModalErrorBoundary>

        {/* Right Side: Metrics & Font Metrics Control Sidebar */}
        {showMetricsDrawer && (
          <div
            className={`${
              isMetricsOverlay
                ? `fixed top-[calc(2.5rem+env(safe-area-inset-top,0px))] bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px))] sm:bottom-0 ${
                    preferences.swapSidebars ? 'left-0 anim-slide-left border-r' : 'right-0 anim-slide-right border-l'
                  } z-40 w-full sm:w-80 sm:max-w-[85vw] flex flex-col min-h-0 shadow-2xl outline-none`
                : `w-64 ${
                    preferences.swapSidebars ? 'border-r order-first' : 'border-l'
                  } flex flex-col shrink-0 min-h-0`
            } ${themeClasses.sidebarBg} ${themeClasses.border}`}
          >
            <MetricsPanel
              advanceWidth={currentGlyph.advanceWidth ?? (project.metadata?.unitsPerEm || 1000)}
              lsb={currentGlyph.lsb ?? 50}
              onChangeAdvanceWidth={handleUpdateAdvanceWidth}
              onChangeLsb={handleUpdateLsb}
              onChangeContoursAndLsb={handleUpdateContoursAndLsb}
              contours={currentGlyph.contours || EMPTY_CONTOURS}
              onChangeContours={handleUpdateContours}
              onCommitHistory={commitHistory}
              selectedChar={selectedChar}
              selectedUnicode={selectedUnicode}
              isOpen={showMetricsDrawer}
              onClose={handleCloseMetricsDrawer}
              theme={theme}
              isOverlay={isMetricsOverlay}
              unitsPerEm={project.metadata?.unitsPerEm || 1000}
              onSelectPrevGlyph={handleSelectPrevGlyph}
              onSelectNextGlyph={handleSelectNextGlyph}
              onSelectPrevUncompletedGlyph={handleSelectPrevUncompletedGlyph}
              onSelectNextUncompletedGlyph={handleSelectNextUncompletedGlyph}
              onAutoSpaceGlyph={handleAutoSpaceCurrentGlyph}
              onSimplifyGlyph={handleSimplifyCurrentGlyph}
              onShowToast={showToast}
              selectedContourIds={canvasSelection.contourIds}
              selectedNodeId={canvasSelection.nodeId}
              selectedHandleType={canvasSelection.handleType}
              isGlyphLocked={isGlyphLocked}
              projectGlyphs={project.glyphs}
              onApplyExtractedStyle={handleApplyExtractedStyle}
              componentRefs={currentGlyph.componentRefs}
              dependentComponentCount={dependentComponentCount}
              onPropagateComponentUpdates={handlePropagateCurrentGlyphUpdates}
              ascender={project.metadata?.ascender}
              defaultVertAdvance={project.openTypeFeatures?.verticalWriting?.defaultVertAdvance}
              defaultVertOriginY={project.openTypeFeatures?.verticalWriting?.vertOriginY}
              vertAdvanceHeight={currentGlyph.vertAdvanceHeight}
              vertTopSideBearing={currentGlyph.vertTopSideBearing}
              vertOriginY={currentGlyph.vertOriginY}
              anchors={currentGlyph.anchors}
              onChangeVerticalMetrics={handleUpdateVerticalMetrics}
              onChangeAnchors={handleUpdateAnchors}
              status={currentGlyph.status}
              colorLabel={currentGlyph.colorLabel}
              notes={currentGlyph.notes}
              tags={currentGlyph.tags}
              onChangeGlyphMeta={handleUpdateGlyphMeta}
              reverseComponentRefs={reverseComponentRefs}
              allGlyphs={project.glyphs}
              allIvsVariants={project.ivsVariants}
              onSelectGlyphByUnicode={handleSelectGlyphByUnicode}
              onDetachComponentRef={handleDetachComponentRef}
              onResyncComponentRef={handleResyncComponentRef}
            />
          </div>
        )}

        {/* BackDrop for Right Drawer when in overlay mode */}
        {showMetricsDrawer && isMetricsOverlay && (
          <div
            className="fixed top-[calc(2.5rem+env(safe-area-inset-top,0px))] inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px))] sm:bottom-0 bg-black/40 z-30"
            onClick={handleCloseMetricsDrawer}
          />
        )}
      </div>

      {/* Accessible Mobile Bottom Navigation Bar (UI-10) */}
      <AppMobileNav
        mobileActiveTab={mobileActiveTab}
        handleSwitchMobileTab={handleSwitchMobileTab}
        themeClasses={themeClasses}
      />

      {/* Centralized Modal Manager Host */}
      <AppModalsHost
        project={project}
        setProject={setProject}
        onProjectReplaced={handleProjectReplaced}
        selectedChar={selectedChar}
        selectedUnicode={selectedUnicode}
        onSelectGlyph={handleSelectGlyph}
        theme={theme}
        themeClasses={themeClasses}
        isLight={isLight}
        changeTheme={changeTheme}
        showToast={showToast}
        commitHistory={commitHistory}
        commitBatchHistory={commitBatchHistory}
        commitAtomicBatch={commitAtomicBatch}
        commitProjectHistory={commitProjectHistory}
        onUpmScaled={handleUpmScaled}
        activeIvsKey={activeIvsKey}
        onSelectIvsVariant={handleSelectIvsVariant}
        traceSettings={traceSettings}
        setTraceSettings={setTraceSettings}
        overlaySettings={overlaySettings}
        setOverlaySettings={setOverlaySettings}
        onApplySvgContours={handleApplySvgContours}
        onInsertRadical={handleInsertRadical}
        onBatchInsertRadical={handleBatchInsertRadical}
        brushStyle={brushStyle}
        brushWidth={brushWidth}
        pressureSensitivity={pressureSensitivity}
        pressureCurve={pressureCurve}
        smoothingIntensity={smoothingIntensity}
        autoSmoothBrush={autoSmoothBrush}
        smoothStrength={smoothStrength}
        smoothPreserveCorners={smoothPreserveCorners}
        autoUnionBrush={autoUnionBrush}
        activePenPreset={activePenPreset}
        penPresets={penPresets}
        setPenPresets={setPenPresets}
        onApplyPenPreset={handleApplyPenPreset}
        onChangePressureCurve={handleChangePressureCurve}
        onClearActivePenPreset={handleClearActivePenPreset}
        onResetCanvasPrefs={handleResetCanvasPrefs}
        onChangeBrushStyle={handleChangeBrushStyle}
        onChangeBrushWidth={handleChangeBrushWidth}
        onChangePressureSensitivity={handleChangePressureSensitivity}
        onChangeSmoothingIntensity={handleChangeSmoothingIntensity}
        onApplyInputDeviceProfile={handleApplyInputDeviceProfile}
        onChangeAutoSmoothBrush={handleChangeAutoSmoothBrush}
        onChangeSmoothStrength={handleChangeSmoothStrength}
        onChangeSmoothPreserveCorners={handleChangeSmoothPreserveCorners}
        onChangeAutoUnionBrush={handleChangeAutoUnionBrush}
        gridSettings={gridSettings}
        onChangeGridSettings={setGridSettings}
        onRequestNewProject={handleRequestNewProject}
        toolbarPosition={toolbarPosition}
        onChangeToolbarPosition={setToolbarPosition}
        showSubToolbar={showSubToolbar}
        onToggleSubToolbar={handleToggleSubToolbar}
      />

      {/* Floating Toast Notification System */}
      <Toast toasts={toasts} onDismiss={dismissToast} theme={theme} />

      {/* Offline Connectivity Status Indicator */}
      <OfflineIndicator theme={theme} />

      {/* Service Worker update notice: a new version is ready, reload to use it */}
      {needRefresh && (
        <div
          role="alert"
          className={`fixed bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] sm:bottom-4 right-4 z-[70] flex items-center gap-2 max-sm:left-4 max-sm:max-w-[calc(100vw-32px)] max-sm:flex-wrap rounded-lg border px-3 py-2 text-xs font-medium ${themeClasses.modalBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
        >
          <span>新しいバージョンが利用できます。再読み込みすると更新が反映されます。</span>
          <button
            type="button"
            disabled={isUpdatingSw}
            onClick={() => void handleApplySwUpdate()}
            className={`px-2 py-1 rounded font-bold shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${themeClasses.accentBtn}`}
          >
            {isUpdatingSw ? '保存中...' : '再読み込み'}
          </button>
          <button
            type="button"
            onClick={() => setNeedRefresh(false)}
            className={`px-2 py-1 rounded shrink-0 cursor-pointer transition-colors ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
          >
            後で
          </button>
        </div>
      )}
    </div>
  );
}

function AppContent() {
  const { preferences } = useUserPreferences();

  // Apply UI font, base size, and optional custom accent color to documentElement
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty(
      '--fcs-ui-font',
      UI_FONT_FAMILY_STACKS[preferences.uiFontFamily] || UI_FONT_FAMILY_STACKS.noto_sans
    );
    root.style.fontSize = `${preferences.uiFontSizePx || 16}px`;
    if (preferences.useCustomAccentColor && preferences.customAccentColor) {
      root.setAttribute('data-custom-accent', 'true');
      root.style.setProperty('--fcs-custom-accent', preferences.customAccentColor);
      root.style.setProperty(
        '--fcs-custom-accent-contrast',
        computeAccentContrast(preferences.customAccentColor)
      );
    } else {
      root.removeAttribute('data-custom-accent');
      root.style.removeProperty('--fcs-custom-accent');
      root.style.removeProperty('--fcs-custom-accent-contrast');
    }
  }, [
    preferences.uiFontFamily,
    preferences.uiFontSizePx,
    preferences.useCustomAccentColor,
    preferences.customAccentColor,
  ]);

  const toastPrefsRef = useRef({
    durationMs: preferences.toastDurationMs,
    maxCount: preferences.toastMaxCount,
  });
  toastPrefsRef.current = {
    durationMs: preferences.toastDurationMs,
    maxCount: preferences.toastMaxCount,
  };

  // Toasts System
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const toastTextToIdRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    const timers = toastTimersRef.current;
    const textMap = toastTextToIdRef.current;
    return () => {
      timers.forEach((timerId) => clearTimeout(timerId));
      timers.clear();
      textMap.clear();
    };
  }, []);

  const showToast = useCallback((text: string, type: 'success' | 'info' | 'warning' | 'error' = 'info', action?: ToastAction) => {
    const id = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const maxCount = Math.max(1, Math.min(6, Math.round(toastPrefsRef.current.maxCount || 3)));
    const durationMs = Math.max(1000, Math.min(10000, Math.round(toastPrefsRef.current.durationMs || 3200)));

    const existingId = toastTextToIdRef.current.get(text);
    if (existingId) {
      const existingTimer = toastTimersRef.current.get(existingId);
      if (existingTimer) {
        clearTimeout(existingTimer);
        toastTimersRef.current.delete(existingId);
      }
    }

    toastTextToIdRef.current.set(text, id);
    setToasts((prev) => {
      const exists = prev.some((t) => t.text === text);
      if (exists) {
        return prev.map((t) => (t.text === text ? { id, text, type, action } : t));
      }
      const trimmed = maxCount <= 1 ? [] : prev.slice(-(maxCount - 1));
      return [...trimmed, { id, text, type, action }];
    });

    const timerId = setTimeout(() => {
      toastTimersRef.current.delete(id);
      if (toastTextToIdRef.current.get(text) === id) {
        toastTextToIdRef.current.delete(text);
      }
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, durationMs);
    toastTimersRef.current.set(id, timerId);
  }, []);

  const dismissToast = useCallback((id: string) => {
    const timerId = toastTimersRef.current.get(id);
    if (timerId) {
      clearTimeout(timerId);
      toastTimersRef.current.delete(id);
    }
    for (const [text, mappedId] of toastTextToIdRef.current.entries()) {
      if (mappedId === id) {
        toastTextToIdRef.current.delete(text);
        break;
      }
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Theme Mode
  const handleThemeSaveError = useCallback(
    () => showToast('テーマ設定の保存に失敗しました', 'error'),
    [showToast]
  );
  const { theme, resolvedTheme, changeTheme, isLight, themeClasses } = useTheme({
    onSaveError: handleThemeSaveError,
  });

  // Project Storage Manager
  const { project, setProject, projectRef, saveProjectToIndexedDbWhenIdle, isStorageLoading, restoreFailed, restoreError, retryRestore, discardCorruptDataAndStartFresh, autoSaveFailed, autoSaveError, retryAutoSave } = useProjectStorage({
    onShowToast: showToast,
    autoSaveEnabled: preferences.autoSaveEnabled,
    autoSaveIntervalMs: preferences.autoSaveIntervalMs,
  });

  const setToolModeRef = useRef<(mode: ToolMode) => void>(() => {});
  const proxySetToolMode = useCallback((mode: ToolMode) => {
    setToolModeRef.current(mode);
  }, []);

  if (isStorageLoading) {
    return (
      <div className={`w-screen h-[100dvh] flex flex-col items-center justify-center ${themeClasses.canvasOuterBg}`}>
        <div className="flex flex-col items-center gap-3">
          <div
            className="w-8 h-8 border-3 rounded-full animate-spin"
            style={{ borderColor: themeClasses.accentHex, borderTopColor: 'transparent' }}
          />
          <span className={`text-xs font-mono font-medium ${themeClasses.textMuted}`}>
            プロジェクトを読み込み中...
          </span>
        </div>
      </div>
    );
  }

  return (
    <ProjectProvider
      project={project}
      setProject={setProject}
      projectRef={projectRef}
      saveProjectToIndexedDbWhenIdle={saveProjectToIndexedDbWhenIdle}
      showToast={showToast}
      setToolMode={proxySetToolMode}
      restoreFailed={restoreFailed}
    >
      <AppMain
        theme={theme}
        resolvedTheme={resolvedTheme}
        themeClasses={themeClasses}
        isLight={isLight}
        changeTheme={changeTheme}
        toasts={toasts}
        showToast={showToast}
        dismissToast={dismissToast}
        setToolModeRef={setToolModeRef}
        onFlushSaveBeforeReload={async () => {
          if (restoreFailed || !preferences.autoSaveEnabled) return true;
          return saveProjectToIndexedDbWhenIdle(projectRef.current);
        }}
      />
      {(restoreFailed || autoSaveFailed) && (
        <div
          role="alert"
          className="fixed left-1/2 top-3 z-[80] w-[min(92vw,560px)] -translate-x-1/2 rounded-none border border-red-300 bg-red-50 p-3 text-xs text-red-900 shadow-lg dark:border-red-800 dark:bg-red-950 dark:text-red-100"
        >
          <div className="font-bold">
            {restoreFailed ? '保存データの復元に失敗しました' : '自動保存に失敗しました'}
          </div>
          <div className="mt-1">
            {restoreFailed ? restoreError || '保存されたプロジェクトを読み込めませんでした。' : autoSaveError || '自動保存に失敗しました。'}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {restoreFailed ? (
              <>
                <button type="button" onClick={retryRestore} className="rounded-none bg-red-600 px-3 py-2 font-bold text-white">
                  復元を再試行する
                </button>
                <button type="button" onClick={discardCorruptDataAndStartFresh} className="rounded-none border border-red-300 bg-white px-3 py-2 font-bold dark:bg-red-900">
                  破損データを破棄して新規開始する
                </button>
              </>
            ) : (
              <button type="button" onClick={retryAutoSave} className="rounded-none bg-red-600 px-3 py-2 font-bold text-white">
                自動保存を再試行する
              </button>
            )}
          </div>
          {restoreFailed && (
            <div className="mt-1">自動保存は止まっています。選択するまで保存データは上書きされません。</div>
          )}
        </div>
      )}
    </ProjectProvider>
  );
}

export default function App() {
  return (
    <UserPreferencesProvider>
      <ModalProvider>
        <AppContent />
      </ModalProvider>
    </UserPreferencesProvider>
  );
}
