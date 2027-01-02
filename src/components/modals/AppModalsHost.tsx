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
import { ResolvedThemeMode, ThemeMode } from '../../utils/theme';
import { useModalContext } from '../../contexts/ModalContext';
import { X } from 'lucide-react';
import { ModalStackFrame } from './ModalStackFrame';
import { ModalErrorBoundary } from './ModalErrorBoundary';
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
import { isEffectivePixelFontProject } from '../../utils/glyphCompletion';
import { useExportModalSettings } from './useExportModalSettings';
import {
  renderAppModalContent,
  type CompareTargetOverride,
} from './AppModalContentRenderer';

export interface AppModalsHostProps {
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  onProjectReplaced?: () => void;
  selectedChar: string;
  selectedUnicode: number;
  onSelectGlyph: (unicode: number, char?: string) => void;
  theme: ThemeMode;
  resolvedTheme?: ResolvedThemeMode;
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

export const AppModalsHost: React.FC<AppModalsHostProps> = (props) => {
  const { project, themeClasses } = props;
  const { modalStack, openModal, closeModal, closeModalById, closeAllModals } = useModalContext();

  const isEffectivePixelProject = isEffectivePixelFontProject(project);
  const exportSettings = useExportModalSettings(isEffectivePixelProject);
  const { resetForProjectChange } = exportSettings;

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
  const [compareTargetOverride, setCompareTargetOverride] = useState<CompareTargetOverride | null>(null);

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
      resetForProjectChange(isEffectivePixelProject);
    } else if (prevMojikumiConfigRef.current !== readMojikumiConfig(project)) {
      prevMojikumiConfigRef.current = readMojikumiConfig(project);
      const nextConfig =
        readMojikumiConfig(project) ?? createDefaultMojikumiPersistedState(project).currentConfig;
      setMojikumiPersisted((prev) =>
        prev.currentConfig === nextConfig ? prev : { ...prev, currentConfig: nextConfig }
      );
    }
  }, [project, isEffectivePixelProject, resetForProjectChange]);

  if (modalStack.length === 0) return null;

  return (
    <Suspense
      fallback={
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60" role="status" aria-label="読み込み中">
          <div className={`relative flex items-center gap-3 px-4 py-3 rounded-xl border ${themeClasses.modalBg} ${themeClasses.border}`}>
            <div
              className="w-4 h-4 border-2 rounded-full shrink-0"
              style={{ borderColor: `var(--fcs-custom-accent, ${themeClasses.accentHex})`, borderTopColor: 'transparent' }}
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
            {renderAppModalContent(modalId, {
              hostProps: props,
              openModal,
              closeModalById,
              closeAllModals,
              exportSettings,
              testPreviewPersisted,
              setTestPreviewPersisted,
              mojikumiPersisted,
              setMojikumiPersisted,
              glyphSynthesisPersisted,
              setGlyphSynthesisPersisted,
              batchNormalizePersisted,
              setBatchNormalizePersisted,
              gridFittingPersisted,
              setGridFittingPersisted,
              metricsStaleNotice,
              handleMetricsChanged,
              handleClearMetricsStale,
              weightModalInitialTab,
              setWeightModalInitialTab,
              compareTargetOverride,
              setCompareTargetOverride,
            })}
          </ModalErrorBoundary>
        </ModalStackFrame>
      ))}
    </Suspense>
  );
};
