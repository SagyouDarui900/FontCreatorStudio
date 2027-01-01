import React from 'react';
import { FontProject } from '../types';
import { ThemeMode, isLightTheme, getThemeClasses } from '../utils/theme';
import { ModalShell } from './modals/ModalShell';
import { ModalTabs } from './modals/ModalTabs';
import { WeightPresetKey } from './weightInterp/weightPresets';
import { FamilyWeightTab } from './weightInterp/FamilyWeightTab';
import { MasterMorphTab } from './weightInterp/MasterMorphTab';
import { MultiAxisVariableTab } from './weightInterp/MultiAxisVariableTab';
import { runWeightFamilyZipExport } from './weightInterp/weightFamilyZipExport';
import { useWeightInterpDerived } from './weightInterp/useWeightInterpDerived';
import { useWeightInterpolationState } from './weightInterp/useWeightInterpolationState';
import {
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
  const {
    upm,
    emScale,
    baselineY,
    activeTab,
    setActiveTab,
    varFontAxes,
    setVarFontAxes,
    varMasterProjects,
    setVarMasterProjects,
    isExportingMultiVf,
    setIsExportingMultiVf,
    setSelectedPreset,
    weightDelta,
    setWeightDelta,
    scope,
    setScope,
    showOriginalOverlay,
    setShowOriginalOverlay,
    previewSampleText,
    setPreviewSampleText,
    isExportingZip,
    setIsExportingZip,
    zipProgress,
    setZipProgress,
    isPixelProject,
    zipMergeOverlaps,
    setZipMergeOverlaps,
    zipBalanceSideBearings,
    setZipBalanceSideBearings,
    zipExportFormat,
    setZipExportFormat,
    adjustAdvanceWidth,
    setAdjustAdvanceWidth,
    pendingNewProject,
    setPendingNewProject,
    previewUnicode,
    setPreviewUnicode,
    useProportionalSampleWidth,
    setUseProportionalSampleWidth,
    masterSearchQuery,
    setMasterSearchQuery,
    showAllMasterThumbs,
    setShowAllMasterThumbs,
    thumbAssignTarget,
    setThumbAssignTarget,
    includePixelGlyphs,
    setIncludePixelGlyphs,
    isExportingVariableFont,
    setIsExportingVariableFont,
    abortZipRef,
    zipAbortControllerRef,
    vfAbortControllerRef,
    isFullscreen,
    setIsFullscreen,
    scaledWeightDelta,
    resolveGlyphContours,
    allGlyphs,
    nonEmptyGlyphs,
    masterAUnicode,
    setMasterAUnicode,
    masterBUnicode,
    setMasterBUnicode,
    interpFactor,
    setInterpFactor,
    selectedGlyph,
    activeIvsVariant,
    handlePresetSelect,
  } = useWeightInterpolationState({
    isOpen,
    onClose,
    project,
    selectedUnicode,
    activeIvsKey,
    initialTab,
  });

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
