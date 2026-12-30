import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { FontProject, GlyphData, PathContour } from '../types';
import { ThemeMode, isLightTheme, getThemeClasses } from '../utils/theme';
import {
  MultiAxisConfigItem,
  DEFAULT_UPM,
  resolveBaselineY,
} from '../utils/font';
import { isEffectivePixelFontProject, resolveGlyphContoursForTools } from '../utils/glyphCompletion';
import { useIsTopModal } from './modals/ModalStackFrame';
import { ModalShell } from './modals/ModalShell';
import { ModalTabs } from './modals/ModalTabs';
import {
  WeightPreset,
  WeightPresetKey,
  WeightScope,
} from './weightInterp/weightPresets';
import { FamilyWeightTab } from './weightInterp/FamilyWeightTab';
import { MasterMorphTab } from './weightInterp/MasterMorphTab';
import { MultiAxisVariableTab, ExternalMasterSlot } from './weightInterp/MultiAxisVariableTab';
import { runWeightFamilyZipExport } from './weightInterp/weightFamilyZipExport';
import { useWeightInterpDerived } from './weightInterp/useWeightInterpDerived';
import {
  PendingNewWeightProject,
  buildNewWeightProjectDraft,
  executeApplyMasterInterp,
  executeApplyWeightToProject,
  executeAutoAlignMasterB,
  executeConfirmNewWeightProject,
  executeExportMultiAxisVariableFont,
  executeExportVariableFontPrototype,
} from './weightInterp/weightApplyActions';
import {
  FamilyWeightFooter,
  MasterMorphFooter,
  VarFontFooter,
} from './weightInterp/WeightInterpolationFooters';

export type { WeightPresetKey };

interface WeightInterpolationModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  selectedUnicode: number;
  theme: ThemeMode;
  onShowToast?: (text: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  onCommitHistory?: (targetUnicode?: number) => void;
  onCommitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  onCommitProjectHistory?: () => void;
  onCommitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  onMetricsChanged?: (reason: string) => void;
  onSelectGlyphForEdit?: (unicode: number) => void;
  activeIvsKey?: string | null;
  initialTab?: 'family' | 'master' | 'varfont';
}

export const WeightInterpolationModal: React.FC<WeightInterpolationModalProps> = ({
  isOpen,
  onClose,
  project,
  setProject,
  selectedUnicode,
  theme,
  onShowToast,
  onCommitHistory,
  onCommitBatchHistory,
  onCommitProjectHistory,
  onCommitAtomicBatch,
  onMetricsChanged,
  onSelectGlyphForEdit,
  activeIvsKey,
  initialTab,
}) => {
  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);
  const upm =
    project.metadata?.unitsPerEm && project.metadata.unitsPerEm > 0
      ? project.metadata.unitsPerEm
      : DEFAULT_UPM;
  const emScale = upm / 1000;
  const baselineY = resolveBaselineY(project.metadata?.ascender, upm);

  // Mode: 'family', 'master', or 'varfont'
  const [activeTab, setActiveTab] = useState<'family' | 'master' | 'varfont'>(initialTab ?? 'family');
  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);
  const [varFontAxes, setVarFontAxes] = useState<MultiAxisConfigItem[]>([
    { tag: 'wght', enabled: true, minValue: 300, defaultValue: 400, maxValue: 700, weightDelta: 65 },
    { tag: 'wdth', enabled: true, minValue: 75, defaultValue: 100, maxValue: 125 },
    { tag: 'slnt', enabled: false, minValue: -12, defaultValue: 0, maxValue: 0 },
    { tag: 'opsz', enabled: false, minValue: 8, defaultValue: 14, maxValue: 36 },
  ]);
  const [varMasterProjects, setVarMasterProjects] = useState<
    Partial<Record<ExternalMasterSlot, FontProject>>
  >({});
  const [isExportingMultiVf, setIsExportingMultiVf] = useState(false);

  // Family settings
  const [, setSelectedPreset] = useState<WeightPresetKey>('bold');
  const [weightDelta, setWeightDelta] = useState<number>(70);
  const [scope, setScope] = useState<WeightScope>('all');
  const [showOriginalOverlay, setShowOriginalOverlay] = useState<boolean>(true);
  const [previewSampleText, setPreviewSampleText] = useState<string>('永青木あいうABC123');
  const [isExportingZip, setIsExportingZip] = useState<boolean>(false);
  const [zipProgress, setZipProgress] = useState<{
    current: number;
    total: number;
    label: string;
    percent: number;
    stage: string;
  } | null>(null);
  const isPixelProject = useMemo(() => isEffectivePixelFontProject(project), [project]);
  const [zipMergeOverlaps, setZipMergeOverlaps] = useState<boolean>(() => !isPixelProject);
  const [zipBalanceSideBearings, setZipBalanceSideBearings] = useState<boolean>(() => !isPixelProject);
  const [zipExportFormat, setZipExportFormat] = useState<'otf' | 'ttf'>('otf');
  const [adjustAdvanceWidth, setAdjustAdvanceWidth] = useState<boolean>(false);
  const [pendingNewProject, setPendingNewProject] = useState<PendingNewWeightProject | null>(null);
  const [previewUnicode, setPreviewUnicode] = useState<number>(selectedUnicode);
  const [useProportionalSampleWidth, setUseProportionalSampleWidth] = useState<boolean>(false);
  const [masterSearchQuery, setMasterSearchQuery] = useState<string>('');
  const [showAllMasterThumbs, setShowAllMasterThumbs] = useState<boolean>(false);
  const [thumbAssignTarget, setThumbAssignTarget] = useState<'A' | 'B'>('B');
  const [includePixelGlyphs, setIncludePixelGlyphs] = useState<boolean>(true);
  const [isExportingVariableFont, setIsExportingVariableFont] = useState(false);
  const abortZipRef = useRef<boolean>(false);
  const zipAbortControllerRef = useRef<AbortController | null>(null);
  const vfAbortControllerRef = useRef<AbortController | null>(null);

  // Fullscreen mode state
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  const scaledWeightDelta = weightDelta * emScale;

  // Helper to resolve vector contours for any glyph (including pixelData-only glyphs)
  const resolveGlyphContours = useCallback(
    (g?: GlyphData | null): PathContour[] =>
      resolveGlyphContoursForTools(g, project.metadata, project.pixelFontSettings),
    [project.metadata, project.pixelFontSettings]
  );

  const allGlyphs = useMemo(
    () => Object.values(project.glyphs || {}) as GlyphData[],
    [project.glyphs]
  );

  const nonEmptyGlyphs = useMemo(
    () =>
      allGlyphs.filter((g) => g && resolveGlyphContours(g).length > 0),
    [allGlyphs, resolveGlyphContours]
  );

  const nonEmptyGlyphsRef = useRef<GlyphData[]>(nonEmptyGlyphs);
  nonEmptyGlyphsRef.current = nonEmptyGlyphs;

  // Master interpolation settings
  const [masterAUnicode, setMasterAUnicode] = useState<number>(selectedUnicode);
  const [masterBUnicode, setMasterBUnicode] = useState<number>(() => {
    const other = nonEmptyGlyphs.find((g) => g.unicode !== selectedUnicode);
    return other ? other.unicode : selectedUnicode;
  });
  const [interpFactor, setInterpFactor] = useState<number>(0.5); // 0.0 to 1.0

  const wasOpenRef = React.useRef<boolean>(false);
  const lastSelectedUnicodeRef = React.useRef<number>(selectedUnicode);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      abortZipRef.current = true;
      zipAbortControllerRef.current?.abort();
      zipAbortControllerRef.current = null;
      vfAbortControllerRef.current?.abort();
      vfAbortControllerRef.current = null;
      setPendingNewProject(null);
      return;
    }
    const justOpened = !wasOpenRef.current;
    if (justOpened) {
      setZipMergeOverlaps(!isPixelProject);
      setZipBalanceSideBearings(!isPixelProject);
    }
    if (justOpened || lastSelectedUnicodeRef.current !== selectedUnicode) {
      setPreviewUnicode(selectedUnicode);
      setMasterAUnicode(selectedUnicode);
      const other = nonEmptyGlyphsRef.current.find((g) => g.unicode !== selectedUnicode);
      setMasterBUnicode(other ? other.unicode : selectedUnicode);
      lastSelectedUnicodeRef.current = selectedUnicode;
      wasOpenRef.current = true;
    }
  }, [isOpen, selectedUnicode, isPixelProject]);

  useEffect(() => {
    return () => {
      abortZipRef.current = true;
      zipAbortControllerRef.current?.abort();
      zipAbortControllerRef.current = null;
      vfAbortControllerRef.current?.abort();
      vfAbortControllerRef.current = null;
    };
  }, []);

  const isTopModal = useIsTopModal();

  // Keyboard shortcut listener: Escape and F
  useEffect(() => {
    if (!isOpen || !isTopModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      const activeTag = document.activeElement?.tagName.toLowerCase();
      const isInput = activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';
      if (e.key === 'Escape') {
        if (e.repeat) return;
        e.preventDefault();
        if (isFullscreen) {
          setIsFullscreen(false);
        } else {
          onClose();
        }
      } else if ((e.key === 'f' || e.key === 'F') && !isInput && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsFullscreen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isTopModal, isFullscreen, onClose]);

  // Active apply-target glyph (follows selectedUnicode, not preview chip switcher)
  const selectedGlyph = useMemo(() => {
    return project.glyphs[selectedUnicode] || null;
  }, [project.glyphs, selectedUnicode]);

  const activeIvsVariant = useMemo(
    () => (activeIvsKey && project.ivsVariants?.[activeIvsKey]) || null,
    [activeIvsKey, project.ivsVariants]
  );

  const {
    currentGlyph,
    targetGlyphs,
    targetIvsVariants,
    lockedTargetCount,
    openContourCount,
    pixelTargetCount,
    quickGlyphs,
    previewOriginalContours,
    previewModifiedContours,
    sampleTextGlyphPaths,
    glyphA,
    glyphB,
    glyphAContours,
    glyphBContours,
    masterCompatReport,
    masterCompatStatus,
    masterInterpContours,
  } = useWeightInterpDerived({
    project,
    allGlyphs,
    nonEmptyGlyphs,
    selectedUnicode,
    previewUnicode,
    scope,
    includePixelGlyphs,
    weightDelta,
    scaledWeightDelta,
    previewSampleText,
    adjustAdvanceWidth,
    upm,
    masterAUnicode,
    masterBUnicode,
    interpFactor,
    resolveGlyphContours,
  });

  // Handle Preset Change
  const handlePresetSelect = (preset: WeightPreset) => {
    setSelectedPreset(preset.key);
    setWeightDelta(preset.delta);
  };

  const handleAutoAlignMasterB = () =>
    executeAutoAlignMasterB({
      glyphAContours,
      glyphBContours,
      masterAUnicode,
      masterBUnicode,
      glyphB,
      setProject,
      onCommitHistory,
      onShowToast,
    });

  const handleApplyToProject = () =>
    executeApplyWeightToProject({
      project,
      setProject,
      weightDelta,
      scaledWeightDelta,
      scope,
      upm,
      adjustAdvanceWidth,
      targetGlyphs,
      targetIvsVariants,
      lockedTargetCount,
      resolveGlyphContours,
      onCommitHistory,
      onCommitBatchHistory,
      onCommitProjectHistory,
      onCommitAtomicBatch,
      onMetricsChanged,
      onShowToast,
      onClose,
    });

  const handleRequestNewWeightProject = () => {
    setPendingNewProject(buildNewWeightProjectDraft(project, weightDelta));
  };

  const handleConfirmNewWeightProject = () =>
    executeConfirmNewWeightProject({
      pendingNewProject,
      setPendingNewProject,
      project,
      setProject,
      weightDelta,
      scaledWeightDelta,
      upm,
      adjustAdvanceWidth,
      includePixelGlyphs,
      resolveGlyphContours,
      onShowToast,
      onClose,
    });

  const handleBatchExportWeightFamilyZip = () =>
    runWeightFamilyZipExport({
      project,
      zipExportFormat,
      zipMergeOverlaps,
      zipBalanceSideBearings,
      adjustAdvanceWidth,
      includePixelGlyphs,
      emScale,
      upm,
      abortZipRef,
      zipAbortControllerRef,
      setIsExportingZip,
      setZipProgress,
      resolveGlyphContours,
      onShowToast,
    });

  const handleExportVariableFontPrototype = () =>
    executeExportVariableFontPrototype({
      project,
      weightDelta,
      isExportingVariableFont,
      isExportingMultiVf,
      vfAbortControllerRef,
      setIsExportingVariableFont,
      onShowToast,
    });

  const handleExportMultiAxisVariableFont = () =>
    executeExportMultiAxisVariableFont({
      project,
      varFontAxes,
      varMasterProjects,
      isExportingMultiVf,
      isExportingVariableFont,
      vfAbortControllerRef,
      setIsExportingMultiVf,
      onShowToast,
    });

  const handleApplyMasterInterp = () =>
    executeApplyMasterInterp({
      project,
      setProject,
      selectedUnicode,
      selectedGlyph,
      activeIvsKey,
      activeIvsVariant,
      masterAUnicode,
      masterBUnicode,
      masterInterpContours,
      interpFactor,
      glyphA,
      glyphB,
      upm,
      onCommitHistory,
      onCommitBatchHistory,
      onCommitAtomicBatch,
      onMetricsChanged,
      onShowToast,
      onClose,
    });

  if (!isOpen) return null;

  const masterTargetLabel = activeIvsVariant
    ? `${activeIvsVariant.glyph.char || String.fromCodePoint(activeIvsVariant.baseUnicode)}(IVS)`
    : selectedGlyph?.char || String.fromCodePoint(selectedUnicode);

  const enabledVarAxisCount = varFontAxes.filter(
    (a) => a.enabled && a.minValue < a.maxValue && a.minValue <= a.defaultValue && a.defaultValue <= a.maxValue
  ).length;

  const modalFooter =
    activeTab === 'family' ? (
      <FamilyWeightFooter
        pendingNewProject={pendingNewProject}
        setPendingNewProject={setPendingNewProject}
        handleConfirmNewWeightProject={handleConfirmNewWeightProject}
        zipProgress={zipProgress}
        onAbortZip={() => {
          abortZipRef.current = true;
          zipAbortControllerRef.current?.abort();
        }}
        handleApplyToProject={handleApplyToProject}
        handleBatchExportWeightFamilyZip={handleBatchExportWeightFamilyZip}
        handleExportVariableFontPrototype={handleExportVariableFontPrototype}
        handleRequestNewWeightProject={handleRequestNewWeightProject}
        weightDelta={weightDelta}
        isExportingZip={isExportingZip}
        isExportingVariableFont={isExportingVariableFont}
        onClose={onClose}
        theme={theme}
        themeClasses={themeClasses}
      />
    ) : activeTab === 'master' ? (
      <MasterMorphFooter
        masterTargetLabel={masterTargetLabel}
        handleApplyMasterInterp={handleApplyMasterInterp}
        disabled={masterInterpContours.length === 0 || masterAUnicode === masterBUnicode}
        onClose={onClose}
        theme={theme}
        themeClasses={themeClasses}
      />
    ) : (
      <VarFontFooter
        isExportingMultiVf={isExportingMultiVf}
        enabledVarAxisCount={enabledVarAxisCount}
        varFontAxes={varFontAxes}
        handleExportMultiAxisVariableFont={handleExportMultiAxisVariableFont}
        onClose={onClose}
        theme={theme}
        themeClasses={themeClasses}
      />
    );

  return (
    <ModalShell
      title="ウェイト補間 & ファミリー生成"
      subtitle="線の太さの一括増減・ウェイトファミリー展開・2マスター間モーフィング補間"
      theme={theme}
      themeClasses={themeClasses}
      maxWidth="6xl"
      isFullscreen={isFullscreen}
      onToggleFullscreen={() => setIsFullscreen((v) => !v)}
      onClose={onClose}
      footer={modalFooter}
    >
      {/* Tab bar: sticky so it stays visible while the body scrolls.
          The negative margins cancel the ModalShell body padding (p-3.5
          sm:p-4) so the bar spans the full modal width like before. */}
      <div className="sticky top-0 z-10 -mx-3.5 -mt-3.5 sm:-mx-4 sm:-mt-4 mb-3.5 sm:mb-4">
        <ModalTabs
          tabs={[
            {
              id: 'family',
              label: 'ウェイトファミリー展開 (自動太さ補正)',
              shortLabel: 'ファミリー展開',
              count: targetGlyphs.length + targetIvsVariants.length,
            },
            {
              id: 'master',
              label: '2マスター間 線形補間 (Morphing)',
              shortLabel: '2マスター補間',
              count: nonEmptyGlyphs.length,
            },
            {
              id: 'varfont',
              label: '複数軸バリアブル (wght/wdth/slnt/opsz)',
              shortLabel: '複数軸VF',
              count: enabledVarAxisCount,
            },
          ]}
          activeId={activeTab}
          onChange={(id) => {
            if (id === 'family' || id === 'master' || id === 'varfont') setActiveTab(id);
          }}
          theme={theme}
          themeClasses={themeClasses}
          ariaLabel="ウェイト補間のタブ"
        />
      </div>

      {activeTab === 'family' ? (
        <FamilyWeightTab
          theme={theme}
          isLight={isLight}
          themeClasses={themeClasses}
          upm={upm}
          emScale={emScale}
          baselineY={baselineY}
          isPixelProject={isPixelProject}
          currentGlyph={currentGlyph}
          selectedGlyph={selectedGlyph}
          quickGlyphs={quickGlyphs}
          setPreviewUnicode={setPreviewUnicode}
          previewOriginalContours={previewOriginalContours}
          previewModifiedContours={previewModifiedContours}
          showOriginalOverlay={showOriginalOverlay}
          setShowOriginalOverlay={setShowOriginalOverlay}
          weightDelta={weightDelta}
          setWeightDelta={setWeightDelta}
          setSelectedPreset={setSelectedPreset}
          onPresetSelect={handlePresetSelect}
          useProportionalSampleWidth={useProportionalSampleWidth}
          setUseProportionalSampleWidth={setUseProportionalSampleWidth}
          previewSampleText={previewSampleText}
          setPreviewSampleText={setPreviewSampleText}
          sampleTextGlyphPaths={sampleTextGlyphPaths}
          onSelectGlyphForEdit={onSelectGlyphForEdit}
          scope={scope}
          setScope={setScope}
          targetGlyphs={targetGlyphs}
          targetIvsVariants={targetIvsVariants}
          lockedTargetCount={lockedTargetCount}
          openContourCount={openContourCount}
          pixelTargetCount={pixelTargetCount}
          adjustAdvanceWidth={adjustAdvanceWidth}
          setAdjustAdvanceWidth={setAdjustAdvanceWidth}
          includePixelGlyphs={includePixelGlyphs}
          setIncludePixelGlyphs={setIncludePixelGlyphs}
          zipMergeOverlaps={zipMergeOverlaps}
          setZipMergeOverlaps={setZipMergeOverlaps}
          zipBalanceSideBearings={zipBalanceSideBearings}
          setZipBalanceSideBearings={setZipBalanceSideBearings}
          zipExportFormat={zipExportFormat}
          setZipExportFormat={setZipExportFormat}
        />
      ) : activeTab === 'master' ? (
        <MasterMorphTab
          theme={theme}
          isLight={isLight}
          themeClasses={themeClasses}
          upm={upm}
          emScale={emScale}
          nonEmptyGlyphs={nonEmptyGlyphs}
          allGlyphs={project.glyphs}
          resolveGlyphContours={resolveGlyphContours}
          masterSearchQuery={masterSearchQuery}
          setMasterSearchQuery={setMasterSearchQuery}
          masterAUnicode={masterAUnicode}
          setMasterAUnicode={setMasterAUnicode}
          masterBUnicode={masterBUnicode}
          setMasterBUnicode={setMasterBUnicode}
          showAllMasterThumbs={showAllMasterThumbs}
          setShowAllMasterThumbs={setShowAllMasterThumbs}
          thumbAssignTarget={thumbAssignTarget}
          setThumbAssignTarget={setThumbAssignTarget}
          glyphA={glyphA}
          glyphB={glyphB}
          glyphAContours={glyphAContours}
          glyphBContours={glyphBContours}
          masterCompatReport={masterCompatReport}
          masterCompatStatus={masterCompatStatus}
          onAutoAlignMasterB={handleAutoAlignMasterB}
          interpFactor={interpFactor}
          setInterpFactor={setInterpFactor}
          masterInterpContours={masterInterpContours}
        />
      ) : (
        <MultiAxisVariableTab
          theme={theme}
          isLight={isLight}
          themeClasses={themeClasses}
          project={project}
          upm={upm}
          emScale={emScale}
          baselineY={baselineY}
          nonEmptyGlyphs={nonEmptyGlyphs}
          resolveGlyphContours={resolveGlyphContours}
          axes={varFontAxes}
          onChangeAxes={setVarFontAxes}
          masterProjects={varMasterProjects}
          onChangeMasterProjects={setVarMasterProjects}
          setProject={setProject}
          onShowToast={onShowToast}
        />
      )}
    </ModalShell>
  );
};
