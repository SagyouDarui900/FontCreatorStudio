import React from 'react';
import type { ModalId } from '../../contexts/ModalContext';
import type { TestPreviewPersistedState } from '../testpreview/persistedState';
import type { MojikumiPersistedState } from '../mojikumi/persistedState';
import type { GlyphSynthesisPersistedState } from '../glyphSynthesis/types';
import type { BatchNormalizePersistedState } from '../batch/types';
import type { GridFittingPersistedState } from '../gridFitting/types';
import type { AppModalsHostProps } from './AppModalsHost';
import type { ExportModalSettingsState } from './useExportModalSettings';
import { MobileThemeSheet } from './MobileThemeSheet';
import {
  BatchNormalizeModal,
  ExportModal,
  FontInfoModal,
  FontMergeModal,
  FontQualityModal,
  GlyphCompareModal,
  GlyphSynthesisModal,
  GridFittingModal,
  HandwritingSheetModal,
  InkDensityModal,
  IvsVariantManagerModal,
  JisProgressDashboardModal,
  KerningModal,
  MetricsWindowModal,
  MojikumiStudioModal,
  OpenTypeFeaturesModal,
  PenPresetsModal,
  PixelFontStudioModal,
  PreferencesModal,
  RadicalStudioModal,
  ShortcutsHelpModal,
  StorageManagerModal,
  SvgVectorizerModal,
  TestPreviewModal,
  TraceSettingsModal,
  WeightInterpolationModal,
} from './lazyModals';

export interface CompareTargetOverride {
  unicode?: number;
  char?: string;
  ivsKey?: string;
}

export interface AppModalContentRendererContext {
  hostProps: AppModalsHostProps;
  openModal: (id: ModalId) => void;
  closeModalById: (id: ModalId) => void;
  closeAllModals: () => void;
  exportSettings: ExportModalSettingsState;
  testPreviewPersisted: TestPreviewPersistedState;
  setTestPreviewPersisted: React.Dispatch<React.SetStateAction<TestPreviewPersistedState>>;
  mojikumiPersisted: MojikumiPersistedState;
  setMojikumiPersisted: React.Dispatch<React.SetStateAction<MojikumiPersistedState>>;
  glyphSynthesisPersisted: Partial<GlyphSynthesisPersistedState>;
  setGlyphSynthesisPersisted: React.Dispatch<React.SetStateAction<Partial<GlyphSynthesisPersistedState>>>;
  batchNormalizePersisted: Partial<BatchNormalizePersistedState>;
  setBatchNormalizePersisted: React.Dispatch<React.SetStateAction<Partial<BatchNormalizePersistedState>>>;
  gridFittingPersisted: GridFittingPersistedState | undefined;
  setGridFittingPersisted: React.Dispatch<React.SetStateAction<GridFittingPersistedState | undefined>>;
  metricsStaleNotice: boolean;
  handleMetricsChanged: (reason?: string) => void;
  handleClearMetricsStale: () => void;
  weightModalInitialTab: 'family' | 'master' | 'varfont' | undefined;
  setWeightModalInitialTab: React.Dispatch<React.SetStateAction<'family' | 'master' | 'varfont' | undefined>>;
  compareTargetOverride: CompareTargetOverride | null;
  setCompareTargetOverride: React.Dispatch<React.SetStateAction<CompareTargetOverride | null>>;
}

export function renderAppModalContent(
  modalId: ModalId,
  ctx: AppModalContentRendererContext
): React.ReactNode {
  const {
    hostProps,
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
  } = ctx;

  const {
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
  } = hostProps;

  const closeThis = () => closeModalById(modalId);

  switch (modalId) {
    case 'mobileTheme':
      return (
        <MobileThemeSheet
          theme={theme}
          themeClasses={themeClasses}
          changeTheme={changeTheme}
          showToast={showToast}
          onClose={closeThis}
        />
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
          format={exportSettings.exportFormat}
          onFormatChange={exportSettings.setExportFormat}
          subsetMode={exportSettings.exportSubsetMode}
          onSubsetModeChange={exportSettings.setExportSubsetMode}
          subsetCustomText={exportSettings.exportSubsetCustomText}
          onSubsetCustomTextChange={exportSettings.setExportSubsetCustomText}
          sizePreset={exportSettings.exportSizePreset}
          onSizePresetChange={exportSettings.setExportSizePreset}
          customScale={exportSettings.exportCustomScale}
          onCustomScaleChange={exportSettings.setExportCustomScale}
          previewText={exportSettings.exportPreviewText}
          onPreviewTextChange={exportSettings.setExportPreviewText}
          previewFontSize={exportSettings.exportPreviewFontSize}
          onPreviewFontSizeChange={exportSettings.setExportPreviewFontSize}
          mergeOverlaps={exportSettings.exportMergeOverlaps}
          onMergeOverlapsChange={exportSettings.setExportMergeOverlaps}
          balanceSideBearings={exportSettings.exportBalanceSideBearings}
          onBalanceSideBearingsChange={exportSettings.setExportBalanceSideBearings}
          webKitFallbackFormat={exportSettings.exportWebKitFallbackFormat}
          onWebKitFallbackFormatChange={exportSettings.setExportWebKitFallbackFormat}
          ttfTolerance={exportSettings.exportTtfTolerance}
          onTtfToleranceChange={exportSettings.setExportTtfTolerance}
          includeLegacyKern={exportSettings.exportIncludeLegacyKern}
          onIncludeLegacyKernChange={exportSettings.setExportIncludeLegacyKern}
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
          exportScaleFactor={exportSettings.exportScaleFactor}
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
          exportScaleFactor={exportSettings.exportScaleFactor}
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
}
