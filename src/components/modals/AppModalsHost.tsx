import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  FontProject,
  GridSettings,
  PathContour,
  TraceSettings,
  UserPenPreset,
  GlyphOverlaySettings,
  BrushStyle,
  PressureCurveConfig,
  ThemeClasses,
  ToolbarPosition,
  CustomInputProfileConfig,
  RadicalLinkSource,
} from '../../types';
import { ThemeMode } from '../../utils/theme';
import { ModalId, useModalContext } from '../../contexts/ModalContext';
import { Palette, X } from 'lucide-react';
import { ThemePresetList } from '../header/ThemePresetList';
import { ModalStackFrame } from './ModalStackFrame';
import { ModalErrorBoundary } from './ModalErrorBoundary';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { parseJsonSafe } from '../../utils/jsonSafety';
import { STORAGE_KEYS, getStorageItem, setStorageItem } from '../../utils/storageKeys';
// [group d] Lifted Test Preview / Mojikumi Studio editing state (3-A1).
// Imported from the small persistedState files (no compileFont dependency)
// so this host does not pull opentype.js into the startup bundle.
import {
  createDefaultTestPreviewPersistedState,
  type TestPreviewPersistedState,
} from '../testpreview/persistedState';
import {
  createDefaultMojikumiPersistedState,
  readMojikumiConfig,
  type MojikumiPersistedState,
} from '../mojikumi/persistedState';
import type { GlyphSynthesisPersistedState } from '../glyphSynthesis/types';
import type { BatchNormalizePersistedState } from '../batch/types';
import type { GridFittingPersistedState } from '../gridFitting/types';
import type { ExportOutputFormat, FontSubsetMode } from '../../utils/font/io';
import { isEffectivePixelFontProject } from '../../utils/glyphCompletion';

const TestPreviewModal = lazyWithRetry(() =>
  import('../testpreview').then((module) => ({ default: module.TestPreviewModal }))
);
const SvgVectorizerModal = lazyWithRetry(() =>
  import('../SvgVectorizerModal').then((module) => ({ default: module.SvgVectorizerModal }))
);
const FontQualityModal = lazyWithRetry(() =>
  import('../quality').then((module) => ({ default: module.FontQualityModal }))
);
const WeightInterpolationModal = lazyWithRetry(() =>
  import('../WeightInterpolationModal').then((module) => ({ default: module.WeightInterpolationModal }))
);
const GlyphCompareModal = lazyWithRetry(() =>
  import('../GlyphCompareModal').then((module) => ({ default: module.GlyphCompareModal }))
);
const PixelFontStudioModal = lazyWithRetry(() =>
  import('../pixelfont').then((module) => ({ default: module.PixelFontStudioModal }))
);
const MojikumiStudioModal = lazyWithRetry(() =>
  import('../MojikumiStudioModal').then((module) => ({ default: module.MojikumiStudioModal }))
);
const FontInfoModal = lazyWithRetry(() =>
  import('../FontInfoModal').then((module) => ({ default: module.FontInfoModal }))
);
const TraceSettingsModal = lazyWithRetry(() =>
  import('../TraceSettingsModal').then((module) => ({ default: module.TraceSettingsModal }))
);
const BatchNormalizeModal = lazyWithRetry(() =>
  import('../BatchNormalizeModal').then((module) => ({ default: module.BatchNormalizeModal }))
);
const GlyphSynthesisModal = lazyWithRetry(() =>
  import('../GlyphSynthesisModal').then((module) => ({ default: module.GlyphSynthesisModal }))
);
const KerningModal = lazyWithRetry(() =>
  import('../KerningModal').then((module) => ({ default: module.KerningModal }))
);
const StorageManagerModal = lazyWithRetry(() =>
  import('../StorageManagerModal').then((module) => ({ default: module.StorageManagerModal }))
);
const PenPresetsModal = lazyWithRetry(() =>
  import('../penpresets').then((module) => ({ default: module.PenPresetsModal }))
);
const ShortcutsHelpModal = lazyWithRetry(() =>
  import('../ShortcutsHelpModal').then((module) => ({ default: module.ShortcutsHelpModal }))
);
const ExportModal = lazyWithRetry(() =>
  import('../ExportModal').then((module) => ({ default: module.ExportModal }))
);
const OpenTypeFeaturesModal = lazyWithRetry(() =>
  import('../OpenTypeFeaturesModal').then((module) => ({ default: module.OpenTypeFeaturesModal }))
);
const GridFittingModal = lazyWithRetry(() =>
  import('../GridFittingModal').then((module) => ({ default: module.GridFittingModal }))
);
const JisProgressDashboardModal = lazyWithRetry(() =>
  import('../progress/JisProgressDashboardModal').then((module) => ({ default: module.JisProgressDashboardModal }))
);
const IvsVariantManagerModal = lazyWithRetry(() =>
  import('../ivs/IvsVariantManagerModal').then((module) => ({ default: module.IvsVariantManagerModal }))
);
const RadicalStudioModal = lazyWithRetry(() =>
  import('../RadicalStudioModal').then((module) => ({ default: module.RadicalStudioModal }))
);
const PreferencesModal = lazyWithRetry(() =>
  import('../PreferencesModal').then((module) => ({ default: module.PreferencesModal }))
);
const MetricsWindowModal = lazyWithRetry(() =>
  import('../MetricsWindowModal').then((module) => ({ default: module.MetricsWindowModal }))
);
const HandwritingSheetModal = lazyWithRetry(() =>
  import('../HandwritingSheetModal').then((module) => ({ default: module.HandwritingSheetModal }))
);
const InkDensityModal = lazyWithRetry(() =>
  import('../InkDensityModal').then((module) => ({ default: module.InkDensityModal }))
);
const FontMergeModal = lazyWithRetry(() =>
  import('../FontMergeModal').then((module) => ({ default: module.FontMergeModal }))
);

export interface AppModalsHostProps {
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  onProjectReplaced?: () => void;
  selectedChar: string;
  selectedUnicode: number;
  onSelectGlyph: (unicode: number, char?: string) => void;
  theme: ThemeMode;
  themeClasses: ThemeClasses;
  isLight: boolean;
  changeTheme: (mode: ThemeMode) => void;
  showToast: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  commitHistory: (targetUnicode?: number) => void;
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  commitProjectHistory?: () => void;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  /**
   * H1/M5: called by FontInfoModal when a UPM change scales the glyphs,
   * so App can scale the guidelines and grid size with the same ratio
   * and timing. Not called when glyph scaling is off.
   */
  onUpmScaled?: (oldUpm: number, newUpm: number) => void;
  activeIvsKey?: string | null;
  onSelectIvsVariant?: (ivsKey: string | null) => void;
  traceSettings: TraceSettings;
  setTraceSettings: React.Dispatch<React.SetStateAction<TraceSettings>>;
  onClearTraceTextOverride?: () => void;
  overlaySettings: GlyphOverlaySettings;
  setOverlaySettings: React.Dispatch<React.SetStateAction<GlyphOverlaySettings>>;
  onApplySvgContours: (contours: PathContour[], append: boolean) => void;
  onInsertRadical: (radicalContours: PathContour[], linkSource?: RadicalLinkSource) => void;
  onBatchInsertRadical: (radicalContours: PathContour[], targetChars: string[], linkSource?: RadicalLinkSource) => void;

  // Pen preset parameters
  brushStyle: BrushStyle;
  brushWidth: number;
  pressureSensitivity: 'off' | 'low' | 'normal' | 'high';
  pressureCurve: PressureCurveConfig;
  smoothingIntensity: number;
  autoSmoothBrush: boolean;
  smoothStrength: 'mild' | 'standard' | 'strong';
  smoothPreserveCorners: boolean;
  autoUnionBrush: boolean;
  activePenPreset?: UserPenPreset | null;
  penPresets: UserPenPreset[];
  setPenPresets: React.Dispatch<React.SetStateAction<UserPenPreset[]>>;
  onApplyPenPreset: (preset: UserPenPreset) => void;
  onChangePressureCurve: (curve: PressureCurveConfig) => void;
  onClearActivePenPreset?: () => void;
  onResetCanvasPrefs?: () => void;
  // Brush change handlers shared with the radical studio (M1). When
  // provided, the studio reports brush changes back to the main canvas
  // through these. Optional so existing callers keep working.
  onChangeBrushStyle?: (style: BrushStyle) => void;
  onChangeBrushWidth?: (width: number) => void;
  onChangePressureSensitivity?: (sensitivity: 'high' | 'normal' | 'low' | 'off') => void;
  onChangeSmoothingIntensity?: (value: number) => void;
  onChangeAutoSmoothBrush?: (enabled: boolean) => void;
  onChangeSmoothStrength?: (strength: 'mild' | 'standard' | 'strong') => void;
  onChangeSmoothPreserveCorners?: (enabled: boolean) => void;
  onChangeAutoUnionBrush?: (enabled: boolean) => void;
  // Grid/guide settings shared with the radical studio (M22).
  // Optional so existing callers keep working.
  gridSettings?: GridSettings;
  onChangeGridSettings?: (settings: GridSettings) => void;
  // Passed through to ExportModal. Optional: when omitted, ExportModal hides
  // its new-project button. AppModalsHost does not define a handler itself;
  // the caller (App) must supply the existing new-project handler.
  onRequestNewProject?: () => void;
  toolbarPosition?: ToolbarPosition;
  onChangeToolbarPosition?: (pos: ToolbarPosition) => void;
  showSubToolbar?: boolean;
  onToggleSubToolbar?: () => void;
  onApplyInputDeviceProfile?: (config: CustomInputProfileConfig) => void;
}

export const AppModalsHost: React.FC<AppModalsHostProps> = ({
  project,
  setProject,
  onProjectReplaced,
  selectedChar,
  selectedUnicode,
  onSelectGlyph,
  theme,
  themeClasses,
  isLight,
  changeTheme,
  showToast,
  commitHistory,
  commitBatchHistory,
  commitProjectHistory,
  commitAtomicBatch,
  onUpmScaled,
  activeIvsKey,
  onSelectIvsVariant,
  traceSettings,
  setTraceSettings,
  onClearTraceTextOverride,
  overlaySettings,
  setOverlaySettings,
  onApplySvgContours,
  onInsertRadical,
  onBatchInsertRadical,
  brushStyle,
  brushWidth,
  pressureSensitivity,
  pressureCurve,
  smoothingIntensity,
  autoSmoothBrush,
  smoothStrength,
  smoothPreserveCorners,
  autoUnionBrush,
  activePenPreset,
  penPresets,
  setPenPresets,
  onApplyPenPreset,
  onChangePressureCurve,
  onClearActivePenPreset,
  onResetCanvasPrefs,
  onChangeBrushStyle,
  onChangeBrushWidth,
  onChangePressureSensitivity,
  onChangeSmoothingIntensity,
  onChangeAutoSmoothBrush,
  onChangeSmoothStrength,
  onChangeSmoothPreserveCorners,
  onChangeAutoUnionBrush,
  gridSettings,
  onChangeGridSettings,
  onRequestNewProject,
  toolbarPosition,
  onChangeToolbarPosition,
  showSubToolbar,
  onToggleSubToolbar,
  onApplyInputDeviceProfile,
}) => {
  const { modalStack, openModal, closeModal, closeModalById, closeAllModals } = useModalContext();

  // Export modal settings kept here AND persisted to localStorage (M7)
  // so they survive closing/reopening the modal and browser restarts.
  const [initialExportSettings] = useState<{
    format?: ExportOutputFormat;
    subsetMode?: FontSubsetMode;
    subsetCustomText?: string;
    sizePreset?: 'raw' | 'standard_jp' | 'custom';
    customScale?: number;
    previewText?: string;
    previewFontSize?: number;
    mergeOverlaps?: boolean;
    balanceSideBearings?: boolean;
    webKitFallbackFormat?: 'otf' | 'ttf';
    ttfTolerance?: number;
    includeLegacyKern?: boolean;
  }>(() => {
    try {
      const raw = getStorageItem(STORAGE_KEYS.EXPORT_SETTINGS);
      if (!raw) return {};
      const parsed = parseJsonSafe(raw) as Record<string, unknown> | null;
      if (!parsed || typeof parsed !== 'object') return {};
      return parsed;
    } catch {
      return {};
    }
  });
  const [exportFormat, setExportFormat] = useState<ExportOutputFormat>(() =>
    initialExportSettings.format === 'ttf' ||
    initialExportSettings.format === 'woff2' ||
    initialExportSettings.format === 'web_kit_zip'
      ? initialExportSettings.format
      : 'otf'
  );
  const isValidSubsetMode = (v: unknown): v is FontSubsetMode =>
    v === 'all' ||
    v === 'kana_alnum' ||
    v === 'joyo' ||
    v === 'jis1' ||
    v === 'jis2' ||
    v === 'custom_text';
  const [exportSubsetMode, setExportSubsetMode] = useState<FontSubsetMode>(() =>
    isValidSubsetMode(initialExportSettings.subsetMode)
      ? initialExportSettings.subsetMode
      : 'all'
  );
  const [exportSubsetCustomText, setExportSubsetCustomText] = useState<string>(() =>
    typeof initialExportSettings.subsetCustomText === 'string'
      ? initialExportSettings.subsetCustomText
      : ''
  );
  const [exportSizePreset, setExportSizePreset] = useState<'raw' | 'standard_jp' | 'custom'>(() =>
    initialExportSettings.sizePreset === 'standard_jp' || initialExportSettings.sizePreset === 'custom'
      ? initialExportSettings.sizePreset
      : 'raw'
  );
  const [exportCustomScale, setExportCustomScale] = useState<number>(() =>
    typeof initialExportSettings.customScale === 'number' &&
    Number.isFinite(initialExportSettings.customScale)
      ? Math.max(0.5, Math.min(3.0, initialExportSettings.customScale))
      : 1.0
  );
  const [exportPreviewText, setExportPreviewText] = useState<string>(() =>
    typeof initialExportSettings.previewText === 'string'
      ? initialExportSettings.previewText
      : 'あいう 色は匂へど 漢字 123 ABC'
  );
  const [exportPreviewFontSize, setExportPreviewFontSize] = useState<number>(() =>
    typeof initialExportSettings.previewFontSize === 'number' &&
    Number.isFinite(initialExportSettings.previewFontSize)
      ? Math.max(10, Math.min(96, initialExportSettings.previewFontSize))
      : 28
  );
  const isEffectivePixelProject = isEffectivePixelFontProject(project);
  const [exportMergeOverlaps, setExportMergeOverlaps] = useState<boolean>(() =>
    typeof initialExportSettings.mergeOverlaps === 'boolean'
      ? initialExportSettings.mergeOverlaps
      : !isEffectivePixelProject
  );
  const [exportBalanceSideBearings, setExportBalanceSideBearings] = useState<boolean>(() =>
    typeof initialExportSettings.balanceSideBearings === 'boolean'
      ? initialExportSettings.balanceSideBearings
      : !isEffectivePixelProject
  );
  const [exportWebKitFallbackFormat, setExportWebKitFallbackFormat] = useState<'otf' | 'ttf'>(() =>
    initialExportSettings.webKitFallbackFormat === 'otf' ? 'otf' : 'ttf'
  );
  const [exportTtfTolerance, setExportTtfTolerance] = useState<number>(() =>
    typeof initialExportSettings.ttfTolerance === 'number' &&
    Number.isFinite(initialExportSettings.ttfTolerance)
      ? Math.max(0.1, Math.min(2.5, initialExportSettings.ttfTolerance))
      : 0.5
  );
  const [exportIncludeLegacyKern, setExportIncludeLegacyKern] = useState<boolean>(() =>
    typeof initialExportSettings.includeLegacyKern === 'boolean'
      ? initialExportSettings.includeLegacyKern
      : true
  );

  useEffect(() => {
    try {
      setStorageItem(
        STORAGE_KEYS.EXPORT_SETTINGS,
        JSON.stringify({
          format: exportFormat,
          subsetMode: exportSubsetMode,
          subsetCustomText: exportSubsetCustomText,
          sizePreset: exportSizePreset,
          customScale: exportCustomScale,
          previewText: exportPreviewText,
          previewFontSize: exportPreviewFontSize,
          mergeOverlaps: exportMergeOverlaps,
          balanceSideBearings: exportBalanceSideBearings,
          webKitFallbackFormat: exportWebKitFallbackFormat,
          ttfTolerance: exportTtfTolerance,
          includeLegacyKern: exportIncludeLegacyKern,
        })
      );
    } catch {
      // ignore quota errors
    }
  }, [
    exportFormat,
    exportSubsetMode,
    exportSubsetCustomText,
    exportSizePreset,
    exportCustomScale,
    exportPreviewText,
    exportPreviewFontSize,
    exportMergeOverlaps,
    exportBalanceSideBearings,
    exportWebKitFallbackFormat,
    exportTtfTolerance,
    exportIncludeLegacyKern,
  ]);

  useEffect(() => {
    const syncExportSettings = (ev?: Event) => {
      const isResetAll =
        ev instanceof CustomEvent && Boolean((ev.detail as { resetAll?: boolean } | undefined)?.resetAll);
      const detail = (ev as CustomEvent<{ keys?: string[] }> | undefined)?.detail;
      if (!isResetAll && detail?.keys && !detail.keys.includes(STORAGE_KEYS.EXPORT_SETTINGS.primary)) {
        return;
      }
      try {
        const raw = getStorageItem(STORAGE_KEYS.EXPORT_SETTINGS);
        if (!raw) {
          if (isResetAll) {
            const isPixel = isEffectivePixelProject;
            setExportFormat('otf');
            setExportSubsetMode('all');
            setExportSubsetCustomText('');
            setExportSizePreset('raw');
            setExportCustomScale(1.0);
            setExportPreviewText('あいう 色は匂へど 漢字 123 ABC');
            setExportPreviewFontSize(28);
            setExportMergeOverlaps(!isPixel);
            setExportBalanceSideBearings(!isPixel);
            setExportWebKitFallbackFormat('ttf');
            setExportTtfTolerance(0.5);
            setExportIncludeLegacyKern(true);
          }
          return;
        }
        const parsed = parseJsonSafe(raw) as Record<string, unknown> | null;
        if (!parsed || typeof parsed !== 'object') return;
        if (
          parsed.format === 'ttf' ||
          parsed.format === 'otf' ||
          parsed.format === 'woff2' ||
          parsed.format === 'web_kit_zip'
        ) {
          setExportFormat(parsed.format);
        }
        if (
          parsed.subsetMode === 'all' ||
          parsed.subsetMode === 'kana_alnum' ||
          parsed.subsetMode === 'joyo' ||
          parsed.subsetMode === 'jis1' ||
          parsed.subsetMode === 'jis2' ||
          parsed.subsetMode === 'custom_text'
        ) {
          setExportSubsetMode(parsed.subsetMode);
        }
        if (typeof parsed.subsetCustomText === 'string') {
          setExportSubsetCustomText(parsed.subsetCustomText);
        }
        if (parsed.sizePreset === 'raw' || parsed.sizePreset === 'standard_jp' || parsed.sizePreset === 'custom') {
          setExportSizePreset(parsed.sizePreset);
        }
        if (typeof parsed.customScale === 'number' && Number.isFinite(parsed.customScale)) {
          setExportCustomScale(Math.max(0.5, Math.min(3.0, parsed.customScale)));
        }
        if (typeof parsed.previewText === 'string') setExportPreviewText(parsed.previewText);
        if (typeof parsed.previewFontSize === 'number' && Number.isFinite(parsed.previewFontSize)) {
          setExportPreviewFontSize(Math.max(10, Math.min(96, parsed.previewFontSize)));
        }
        if (typeof parsed.mergeOverlaps === 'boolean') setExportMergeOverlaps(parsed.mergeOverlaps);
        if (typeof parsed.balanceSideBearings === 'boolean') setExportBalanceSideBearings(parsed.balanceSideBearings);
        if (parsed.webKitFallbackFormat === 'otf' || parsed.webKitFallbackFormat === 'ttf') {
          setExportWebKitFallbackFormat(parsed.webKitFallbackFormat);
        }
        if (typeof parsed.ttfTolerance === 'number' && Number.isFinite(parsed.ttfTolerance)) {
          setExportTtfTolerance(Math.max(0.1, Math.min(2.5, parsed.ttfTolerance)));
        }
        if (typeof parsed.includeLegacyKern === 'boolean') {
          setExportIncludeLegacyKern(parsed.includeLegacyKern);
        }
      } catch {
        // ignore invalid json
      }
    };
    window.addEventListener('fcs_local_prefs_changed', syncExportSettings);
    return () => window.removeEventListener('fcs_local_prefs_changed', syncExportSettings);
  }, [isEffectivePixelProject]);
  // The effective export scale (same logic as ExportModal): the
  // OpenType panel displays palt/vpal values scaled by it, so the
  // shown tightening matches the written GPOS values.
  const exportScaleFactor = isEffectivePixelProject
    ? 1.0
    : exportSizePreset === 'standard_jp'
      ? 1.35
      : exportSizePreset === 'raw'
        ? 1.0
        : exportCustomScale;

  // [group d] Test Preview / Mojikumi Studio editing state kept here so it
  // survives switching between the two modals (each modal unmounts when
  // activeModal changes, which previously reset its useState to defaults).
  const [testPreviewPersisted, setTestPreviewPersisted] = useState<TestPreviewPersistedState>(
    () => createDefaultTestPreviewPersistedState()
  );
  const [mojikumiPersisted, setMojikumiPersisted] = useState<MojikumiPersistedState>(() =>
    createDefaultMojikumiPersistedState(project)
  );
  const [glyphSynthesisPersisted, setGlyphSynthesisPersisted] = useState<
    Partial<GlyphSynthesisPersistedState>
  >({});
  const [batchNormalizePersisted, setBatchNormalizePersisted] = useState<
    Partial<BatchNormalizePersistedState>
  >({});
  const [gridFittingPersisted, setGridFittingPersisted] = useState<
    GridFittingPersistedState | undefined
  >(undefined);
  const [metricsStaleNotice, setMetricsStaleNotice] = useState<boolean>(false);
  const [weightModalInitialTab, setWeightModalInitialTab] = useState<'family' | 'master' | 'varfont' | undefined>(undefined);
  const [compareTargetOverride, setCompareTargetOverride] = useState<{
    unicode?: number;
    char?: string;
    ivsKey?: string;
  } | null>(null);

  const handleMetricsChanged = useCallback((_reason?: string) => {
    setMetricsStaleNotice(true);
  }, []);
  const handleClearMetricsStale = useCallback(() => {
    setMetricsStaleNotice(false);
  }, []);

  // [group d] A different project starts from defaults again, and Undo /
  // same-ID project reload syncs the effective mojikumi config (L8:
  // openTypeFeatures.mojikumi, with mojikumiSettings as a read-only
  // fallback) into currentConfig.
  const prevProjectIdRef = useRef(project.id);
  const prevMojikumiConfigRef = useRef(readMojikumiConfig(project));
  useEffect(() => {
    if (prevProjectIdRef.current !== project.id) {
      prevProjectIdRef.current = project.id;
      prevMojikumiConfigRef.current = readMojikumiConfig(project);
      setTestPreviewPersisted(createDefaultTestPreviewPersistedState());
      setMojikumiPersisted(createDefaultMojikumiPersistedState(project));
      setGlyphSynthesisPersisted({});
      setBatchNormalizePersisted({});
      setGridFittingPersisted(undefined);
      setMetricsStaleNotice(false);
      setCompareTargetOverride(null);
      // Export settings also restart from the new project's defaults:
      // pixel projects export raw (1.0x, no centering, no overlap merge),
      // other projects use the standard defaults.
      const isPixel = isEffectivePixelProject;
      setExportSizePreset('raw');
      setExportCustomScale(1.0);
      setExportMergeOverlaps(!isPixel);
      setExportBalanceSideBearings(!isPixel);
    } else if (prevMojikumiConfigRef.current !== readMojikumiConfig(project)) {
      prevMojikumiConfigRef.current = readMojikumiConfig(project);
      const nextConfig =
        readMojikumiConfig(project) ?? createDefaultMojikumiPersistedState(project).currentConfig;
      setMojikumiPersisted((prev) =>
        prev.currentConfig === nextConfig ? prev : { ...prev, currentConfig: nextConfig }
      );
    }
  }, [project, isEffectivePixelProject]);

  const renderModalContent = (modalId: ModalId) => {
    const closeThis = () => closeModalById(modalId);
    switch (modalId) {
      case 'mobileTheme':
        return (
          <div className="sm:hidden fixed inset-0 z-[60] flex flex-col justify-end">
            <div
              className="fixed inset-0 bg-black/60"
              onClick={closeThis}
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label="カラーテーマ設定"
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              className={`relative z-10 w-full rounded-t-2xl p-4 border-t max-h-[85dvh] flex flex-col pb-[calc(1rem+env(safe-area-inset-bottom,0px))] ${themeClasses.modalBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
            >
              <div className={`w-10 h-1 mx-auto mb-2.5 bg-current opacity-20`} />
              <div className={`flex items-center justify-between pb-2.5 border-b mb-3 shrink-0 ${themeClasses.border}`}>
                <div className="flex items-center space-x-2">
                  <Palette className={`w-5 h-5 ${themeClasses.accentText}`} />
                  <span className="font-extrabold text-sm">カラーテーマ・目の保護設定</span>
                </div>
                <button
                  type="button"
                  onClick={closeThis}
                  aria-label="閉じる"
                  className={`min-w-[44px] min-h-[44px] p-1.5 flex items-center justify-center rounded-lg cursor-pointer transition-colors ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
                  title="閉じる"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="overflow-y-auto overscroll-contain pr-0.5 flex-1 min-h-0 custom-scrollbar">
                <ThemePresetList
                  theme={theme}
                  themeClasses={themeClasses}
                  onSelectPreset={(presetId, presetName) => {
                    changeTheme(presetId);
                    showToast(`テーマを「${presetName}」に変更しました`, 'info');
                    closeThis();
                  }}
                />
              </div>
            </div>
          </div>
        );

      case 'test':
        return (
          <TestPreviewModal
            isOpen
            onClose={closeThis}
            project={project}
            setProject={setProject}
            onSelectGlyphForEdit={(unicode) => {
              const g = project.glyphs?.[unicode];
              const char = g?.char || String.fromCodePoint(unicode);
              onSelectGlyph(unicode, char);
              closeAllModals();
            }}
            commitHistory={commitHistory}
            theme={theme}
            onShowToast={showToast}
            onOpenMojikumiStudio={() => openModal('mojikumi')}
            persistedState={testPreviewPersisted}
            onPersistedStateChange={setTestPreviewPersisted}
          />
        );

      case 'fontInfo':
        return (
          <FontInfoModal
            isOpen
            onClose={closeThis}
            project={project}
            setProject={setProject}
            theme={theme}
            onShowToast={showToast}
            commitHistory={commitHistory}
            commitBatchHistory={commitBatchHistory}
            commitProjectHistory={commitProjectHistory}
            onUpmScaled={onUpmScaled}
          />
        );

      case 'trace':
        return (
          <TraceSettingsModal
            isOpen
            onClose={closeThis}
            traceSettings={traceSettings}
            setTraceSettings={setTraceSettings}
            onClearTraceTextOverride={onClearTraceTextOverride}
            activeChar={selectedChar}
            selectedUnicode={selectedUnicode}
            theme={theme}
            onShowToast={showToast}
          />
        );

      case 'svg':
        return (
          <SvgVectorizerModal
            isOpen
            onClose={closeThis}
            onApplyContours={onApplySvgContours}
            selectedChar={selectedChar}
            theme={theme}
            onShowToast={showToast}
            unitsPerEm={project.metadata?.unitsPerEm || 1000}
          />
        );

      case 'batchNormalize':
        return (
          <BatchNormalizeModal
            isOpen
            onClose={closeThis}
            project={project}
            setProject={setProject}
            selectedUnicode={selectedUnicode}
            commitBatchHistory={commitBatchHistory}
            commitAtomicBatch={commitAtomicBatch}
            persistedState={batchNormalizePersisted}
            onPersistedStateChange={setBatchNormalizePersisted}
            onMetricsChanged={handleMetricsChanged}
            theme={theme}
            onShowToast={showToast}
          />
        );

      case 'quality':
        return (
          <FontQualityModal
            isOpen
            onClose={closeThis}
            project={project}
            setProject={setProject}
            onSelectGlyph={(unicode) => {
              const g = project.glyphs?.[unicode];
              const char = g?.char || String.fromCodePoint(unicode);
              onSelectGlyph(unicode, char);
            }}
            onSelectIvsVariant={onSelectIvsVariant}
            theme={theme}
            onShowToast={showToast}
            commitHistory={commitHistory}
            commitBatchHistory={commitBatchHistory}
            commitAtomicBatch={commitAtomicBatch}
            onMetricsChanged={handleMetricsChanged}
            onCompareGlyph={(targetUnicode, compareWithUnicode, ivsKey) => {
              const targetGlyph = ivsKey
                ? project.ivsVariants?.[ivsKey]?.glyph
                : project.glyphs?.[targetUnicode];
              const targetChar = targetGlyph?.char || String.fromCodePoint(targetUnicode);
              const compareGlyph = project.glyphs?.[compareWithUnicode];
              const compareChar = compareGlyph?.char || String.fromCodePoint(compareWithUnicode);
              if (ivsKey && onSelectIvsVariant) {
                onSelectIvsVariant(ivsKey);
              } else {
                onSelectGlyph(targetUnicode, targetChar);
              }
              setCompareTargetOverride({ unicode: compareWithUnicode, char: compareChar });
              openModal('glyphCompare');
            }}
          />
        );

      case 'synthesis':
        return (
          <GlyphSynthesisModal
            isOpen
            onClose={closeThis}
            project={project}
            setProject={setProject}
            onUpdateProject={setProject}
            commitHistory={commitHistory}
            commitBatchHistory={commitBatchHistory}
            commitAtomicBatch={commitAtomicBatch}
            commitProjectHistory={commitProjectHistory}
            persistedState={glyphSynthesisPersisted}
            onPersistedStateChange={setGlyphSynthesisPersisted}
            onMetricsChanged={handleMetricsChanged}
            theme={theme}
            onShowToast={showToast}
            showToast={showToast}
          />
        );

      case 'metricsWindow':
        return (
          <MetricsWindowModal
            isOpen
            onClose={closeThis}
            project={project}
            setProject={setProject}
            theme={theme}
            onShowToast={showToast}
            onCommitHistory={commitHistory}
            onCommitAtomicBatch={commitAtomicBatch}
            onCommitProjectHistory={commitProjectHistory}
            onMetricsChanged={handleMetricsChanged}
            onSelectGlyphForEdit={(unicode) => {
              const g = project.glyphs?.[unicode];
              const char = g?.char || String.fromCodePoint(unicode);
              onSelectGlyph(unicode, char);
              closeAllModals();
            }}
          />
        );

      case 'kerning':
        return (
          <KerningModal
            isOpen
            onClose={closeThis}
            project={project}
            setProject={setProject}
            onUpdateProject={setProject}
            theme={theme}
            onShowToast={showToast}
            showToast={showToast}
            commitHistory={commitHistory}
            commitBatchHistory={commitBatchHistory}
            commitAtomicBatch={commitAtomicBatch}
            commitProjectHistory={commitProjectHistory}
            onMetricsChanged={handleMetricsChanged}
            metricsStaleNotice={metricsStaleNotice}
            onOpenOpenTypeFeatures={() => openModal('openTypeFeatures')}
            onOpenMojikumiStudio={() => openModal('mojikumi')}
            onOpenMetricsWindow={() => openModal('metricsWindow')}
          />
        );

      case 'weightInterp':
        return (
          <WeightInterpolationModal
            isOpen
            onClose={() => {
              setWeightModalInitialTab(undefined);
              closeThis();
            }}
            project={project}
            setProject={setProject}
            selectedUnicode={selectedUnicode}
            activeIvsKey={activeIvsKey}
            initialTab={weightModalInitialTab}
            theme={theme}
            onShowToast={showToast}
            onCommitHistory={commitHistory}
            onCommitBatchHistory={commitBatchHistory}
            onCommitAtomicBatch={commitAtomicBatch}
            onCommitProjectHistory={commitProjectHistory}
            onMetricsChanged={handleMetricsChanged}
            onSelectGlyphForEdit={(unicode) => {
              const g = project.glyphs?.[unicode];
              const char = g?.char || String.fromCodePoint(unicode);
              onSelectGlyph(unicode, char);
              closeAllModals();
            }}
          />
        );

      case 'glyphCompare':
        return (
          <GlyphCompareModal
            isOpen
            onClose={() => {
              setCompareTargetOverride(null);
              closeThis();
            }}
            project={project}
            activeChar={selectedChar}
            activeUnicode={selectedUnicode}
            activeIvsKey={activeIvsKey}
            overlaySettings={overlaySettings}
            onChangeOverlaySettings={setOverlaySettings}
            theme={theme}
            onShowToast={showToast}
            initialReferenceChar={compareTargetOverride?.char}
            initialReferenceUnicode={compareTargetOverride?.unicode}
            initialReferenceIvsKey={compareTargetOverride?.ivsKey}
          />
        );

      case 'penPresets':
        return (
          <PenPresetsModal
            isOpen
            onClose={closeThis}
            currentParams={{
              brushStyle,
              brushWidth,
              pressureSensitivity,
              pressureCurve,
              smoothingIntensity,
              autoSmoothBrush,
              smoothStrength,
              smoothPreserveCorners,
              autoUnionBrush,
              taperStartLength: activePenPreset?.taperStartLength,
              taperEndLength: activePenPreset?.taperEndLength,
              taperStartWidth: activePenPreset?.taperStartWidth,
              taperEndWidth: activePenPreset?.taperEndWidth,
              taperStartOpacity: activePenPreset?.taperStartOpacity,
              taperEndOpacity: activePenPreset?.taperEndOpacity,
              taperStartTime: activePenPreset?.taperStartTime,
              taperEndTime: activePenPreset?.taperEndTime,
              forceTaper: activePenPreset?.forceTaper,
              forceTaperEnd: activePenPreset?.forceTaperEnd,
              taperTipShape: activePenPreset?.taperTipShape,
              nibAngle: activePenPreset?.nibAngle,
              nibAspectRatio: activePenPreset?.nibAspectRatio,
              nibFollowDirection: activePenPreset?.nibFollowDirection,
              nibSpacing: activePenPreset?.nibSpacing,
              constantWidth: activePenPreset?.constantWidth,
              antiAlias: activePenPreset?.antiAlias,
              jitterPosition: activePenPreset?.jitterPosition,
              jitterConstrainPerp: activePenPreset?.jitterConstrainPerp,
              jitterSize: activePenPreset?.jitterSize,
              jitterOpacity: activePenPreset?.jitterOpacity,
              jitterAngle: activePenPreset?.jitterAngle,
              jitterSpacing: activePenPreset?.jitterSpacing,
              speedWidthFactor: activePenPreset?.speedWidthFactor,
              speedOpacityFactor: activePenPreset?.speedOpacityFactor,
              speedFeatherFactor: activePenPreset?.speedFeatherFactor,
              pressureWidthFactor: activePenPreset?.pressureWidthFactor,
              pressureOpacityFactor: activePenPreset?.pressureOpacityFactor,
              pressureFeatherFactor: activePenPreset?.pressureFeatherFactor,
              stabilizationMethod: activePenPreset?.stabilizationMethod,
              speedStabilization: activePenPreset?.speedStabilization,
              legacyStabilization: activePenPreset?.legacyStabilization,
              inkBleed: activePenPreset?.inkBleed,
              axisSlant: activePenPreset?.axisSlant,
              edgeRoughness: activePenPreset?.edgeRoughness,
              tipSharpness: activePenPreset?.tipSharpness,
              pressureGamma: activePenPreset?.pressureGamma,
              minWidth: activePenPreset?.minWidth,
              maxWidth: activePenPreset?.maxWidth,
              taperCurve: activePenPreset?.taperCurve,
              lineCap: activePenPreset?.lineCap,
              lineJoin: activePenPreset?.lineJoin,
              doubleLineGap: activePenPreset?.doubleLineGap,
              dottedSpacing: activePenPreset?.dottedSpacing,
              brushFlex: activePenPreset?.brushFlex,
              inkPooling: activePenPreset?.inkPooling,
              roughnessScale: activePenPreset?.roughnessScale,
            }}
            onApplyPreset={onApplyPenPreset}
            onChangePressureCurve={onChangePressureCurve}
            presets={penPresets}
            onUpdatePresets={setPenPresets}
            activePenPreset={activePenPreset}
            onClearActivePenPreset={onClearActivePenPreset}
            onResetCanvasPrefs={onResetCanvasPrefs}
            theme={theme}
          />
        );

      case 'shortcuts':
        return (
          <ShortcutsHelpModal
            isOpen
            onClose={closeThis}
            theme={theme}
          />
        );

      case 'storageManager':
        return (
          <StorageManagerModal
            isOpen
            onClose={closeThis}
            project={project}
            setProject={setProject}
            onProjectReplaced={onProjectReplaced}
            commitBatchHistory={commitBatchHistory}
            theme={theme}
            onShowToast={showToast}
          />
        );

      case 'export':
        return (
          <ExportModal
            isOpen
            onClose={closeThis}
            project={project}
            theme={theme}
            onShowToast={showToast}
            onRequestNewProject={onRequestNewProject}
            onOpenQualityModal={() => openModal('quality')}
            onOpenVariableFontModal={() => {
              setWeightModalInitialTab('varfont');
              openModal('weightInterp');
            }}
            onSelectGlyph={onSelectGlyph}
            onOpenAuditModal={(id) => openModal(id)}
            format={exportFormat}
            onFormatChange={setExportFormat}
            subsetMode={exportSubsetMode}
            onSubsetModeChange={setExportSubsetMode}
            subsetCustomText={exportSubsetCustomText}
            onSubsetCustomTextChange={setExportSubsetCustomText}
            sizePreset={exportSizePreset}
            onSizePresetChange={setExportSizePreset}
            customScale={exportCustomScale}
            onCustomScaleChange={setExportCustomScale}
            previewText={exportPreviewText}
            onPreviewTextChange={setExportPreviewText}
            previewFontSize={exportPreviewFontSize}
            onPreviewFontSizeChange={setExportPreviewFontSize}
            mergeOverlaps={exportMergeOverlaps}
            onMergeOverlapsChange={setExportMergeOverlaps}
            balanceSideBearings={exportBalanceSideBearings}
            onBalanceSideBearingsChange={setExportBalanceSideBearings}
            webKitFallbackFormat={exportWebKitFallbackFormat}
            onWebKitFallbackFormatChange={setExportWebKitFallbackFormat}
            ttfTolerance={exportTtfTolerance}
            onTtfToleranceChange={setExportTtfTolerance}
            includeLegacyKern={exportIncludeLegacyKern}
            onIncludeLegacyKernChange={setExportIncludeLegacyKern}
          />
        );

      case 'openTypeFeatures':
        return (
          <OpenTypeFeaturesModal
            isOpen
            onClose={closeThis}
            project={project}
            setProject={setProject}
            isLight={isLight}
            theme={theme}
            onShowToast={showToast}
            commitProjectHistory={commitProjectHistory}
            commitHistory={commitHistory}
            commitBatchHistory={commitBatchHistory}
            commitAtomicBatch={commitAtomicBatch}
            exportScaleFactor={exportScaleFactor}
            onOpenKerning={() => openModal('kerning')}
            metricsStaleNotice={metricsStaleNotice}
            onClearMetricsStale={handleClearMetricsStale}
          />
        );

      case 'gridFitting':
        return (
          <GridFittingModal
            isOpen
            onClose={closeThis}
            selectedUnicode={selectedUnicode}
            project={project}
            setProject={setProject}
            isLight={isLight}
            theme={theme}
            onShowToast={showToast}
            commitHistory={commitHistory}
            commitBatchHistory={commitBatchHistory}
            commitAtomicBatch={commitAtomicBatch}
            commitProjectHistory={commitProjectHistory}
            persistedState={gridFittingPersisted}
            onPersistedStateChange={setGridFittingPersisted}
            onMetricsChanged={handleMetricsChanged}
          />
        );

      case 'pixelStudio':
        return (
          <PixelFontStudioModal
            project={project}
            setProject={setProject}
            isOpen
            onClose={closeThis}
            isLight={isLight}
            theme={theme}
            selectedUnicode={selectedUnicode}
            activeIvsKey={activeIvsKey}
            onSelectGlyph={(u) => onSelectGlyph(u)}
            onShowToast={showToast}
            commitHistory={commitHistory}
            commitProjectHistory={commitProjectHistory}
            onOpenExportModal={() => openModal('export')}
          />
        );

      case 'mojikumi':
        return (
          <MojikumiStudioModal
            isOpen
            onClose={closeThis}
            project={project}
            setProject={setProject}
            theme={theme}
            onShowToast={showToast}
            exportScaleFactor={exportScaleFactor}
            metricsStaleNotice={metricsStaleNotice}
            onOpenOpenTypeModal={() => openModal('openTypeFeatures')}
            onOpenTestPreview={() => openModal('test')}
            persistedState={mojikumiPersisted}
            onPersistedStateChange={setMojikumiPersisted}
            commitProjectHistory={commitProjectHistory}
          />
        );

      case 'jisProgress':
        return (
          <JisProgressDashboardModal
            isOpen
            onClose={closeThis}
            project={project}
            theme={theme}
            onSelectGlyph={(u) => onSelectGlyph(u)}
            onShowToast={showToast}
            onOpenQualityModal={() => openModal('quality')}
            onOpenIvsManager={() => openModal('ivsManager')}
          />
        );

      case 'ivsManager':
        return (
          <IvsVariantManagerModal
            isOpen
            onClose={closeThis}
            selectedUnicode={selectedUnicode}
            selectedChar={selectedChar}
            glyphs={project.glyphs || {}}
            project={project}
            setProject={setProject}
            activeIvsKey={activeIvsKey}
            onSelectIvsVariant={onSelectIvsVariant}
            onSelectGlyph={(u) => onSelectGlyph(u)}
            onShowToast={showToast}
            theme={theme}
            commitAtomicBatch={commitAtomicBatch}
            onCompareWithBase={(baseUnicode, ivsKey) => {
              const baseGlyph = project.glyphs?.[baseUnicode];
              let baseChar = baseGlyph?.char || '';
              if (!baseChar) {
                try {
                  baseChar = String.fromCodePoint(baseUnicode);
                } catch {
                  baseChar = '';
                }
              }
              if (onSelectIvsVariant) {
                onSelectIvsVariant(ivsKey);
              }
              setCompareTargetOverride({ unicode: baseUnicode, char: baseChar });
              openModal('glyphCompare');
            }}
          />
        );

      case 'radicalStudio':
        return (
          <RadicalStudioModal
            isOpen
            onClose={closeThis}
            project={project}
            selectedChar={selectedChar}
            selectedUnicode={selectedUnicode}
            onInsertToCurrentGlyph={onInsertRadical}
            onBatchInsertToGlyphs={onBatchInsertRadical}
            theme={theme}
            onShowToast={showToast}
            brushSettings={{
              brushStyle,
              brushWidth,
              pressureSensitivity,
              pressureCurve,
              smoothingIntensity,
              autoSmoothBrush,
              smoothStrength,
              smoothPreserveCorners,
              autoUnionBrush,
              activePenPreset,
              penPresets,
            }}
            onBrushSettingsChange={
              onChangeBrushStyle &&
              onChangeBrushWidth &&
              onChangePressureSensitivity &&
              onChangeSmoothingIntensity &&
              onChangeAutoSmoothBrush &&
              onChangeSmoothStrength &&
              onChangeSmoothPreserveCorners &&
              onChangeAutoUnionBrush
                ? {
                    onChangeBrushStyle,
                    onChangeBrushWidth,
                    onChangePressureSensitivity,
                    onChangePressureCurve,
                    onChangeSmoothingIntensity,
                    onChangeAutoSmoothBrush,
                    onChangeSmoothStrength,
                    onChangeSmoothPreserveCorners,
                    onChangeAutoUnionBrush,
                    onApplyPenPreset,
                  }
                : undefined
            }
            gridSettings={gridSettings}
            onGridSettingsChange={
              onChangeGridSettings
                ? { onChangeGridSettings }
                : undefined
            }
          />
        );

      case 'preferences':
        return (
          <PreferencesModal
            isOpen
            onClose={closeThis}
            theme={theme}
            isLight={isLight}
            themeClasses={themeClasses}
            onChangeTheme={changeTheme}
            onShowToast={showToast}
            toolbarPosition={toolbarPosition}
            onChangeToolbarPosition={onChangeToolbarPosition}
            showSubToolbar={showSubToolbar}
            onToggleSubToolbar={onToggleSubToolbar}
            onApplyInputDeviceProfile={onApplyInputDeviceProfile}
            onOpenShortcutsModal={() => openModal('shortcuts')}
          />
        );

      case 'handwritingSheet':
        return (
          <HandwritingSheetModal
            isOpen
            onClose={closeThis}
            project={project}
            setProject={setProject}
            commitAtomicBatch={commitAtomicBatch}
            theme={theme}
            onShowToast={showToast}
          />
        );

      case 'inkDensity':
        return (
          <InkDensityModal
            isOpen
            onClose={closeThis}
            project={project}
            setProject={setProject}
            theme={theme}
            onShowToast={showToast}
            commitHistory={commitHistory}
            commitAtomicBatch={commitAtomicBatch}
            onMetricsChanged={handleMetricsChanged}
            onSelectGlyphForEdit={(unicode) => {
              const g = project.glyphs?.[unicode];
              const char = g?.char || String.fromCodePoint(unicode);
              onSelectGlyph(unicode, char);
              closeAllModals();
            }}
          />
        );

      case 'fontMerge':
        return (
          <FontMergeModal
            isOpen
            onClose={closeThis}
            project={project}
            setProject={setProject}
            theme={theme}
            onShowToast={showToast}
            commitAtomicBatch={commitAtomicBatch}
            commitProjectHistory={commitProjectHistory}
            onMetricsChanged={handleMetricsChanged}
          />
        );
    }
  };

  if (modalStack.length === 0) return null;

  return (
    <Suspense
      fallback={
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60" role="status" aria-label="読み込み中">
          <div className={`relative flex items-center gap-3 px-4 py-3 rounded-xl border ${themeClasses.modalBg} ${themeClasses.border}`}>
            <div
              className="w-4 h-4 border-2 rounded-full shrink-0"
              style={{ borderColor: themeClasses.accentHex, borderTopColor: 'transparent' }}
            />
            <span className="text-xs font-medium">読み込み中...</span>
            <button
              type="button"
              onClick={closeModal}
              className={`p-1 rounded-lg cursor-pointer transition-colors ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
              title="読み込みを中止して閉じる"
              aria-label="閉じる"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      }
    >
      {modalStack.map((modalId, index) => (
        <ModalStackFrame
          key={modalId}
          stackIndex={index}
          isTop={index === modalStack.length - 1}
          onRequestClose={() => closeModalById(modalId)}
        >
          <ModalErrorBoundary
            themeClasses={themeClasses}
            onClose={() => closeModalById(modalId)}
            resetKey={modalId}
          >
            {renderModalContent(modalId)}
          </ModalErrorBoundary>
        </ModalStackFrame>
      ))}
    </Suspense>
  );
};
