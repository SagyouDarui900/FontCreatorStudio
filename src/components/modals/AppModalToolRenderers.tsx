import React from 'react';
import type { ModalId } from '../../contexts/ModalContext';
import type { AppModalContentRendererContext } from './AppModalContentRenderer';
import {
  ExportModal,
  FontMergeModal,
  GridFittingModal,
  HandwritingSheetModal,
  InkDensityModal,
  IvsVariantManagerModal,
  JisProgressDashboardModal,
  MojikumiStudioModal,
  OpenTypeFeaturesModal,
  PenPresetsModal,
  PixelFontStudioModal,
  PreferencesModal,
  RadicalStudioModal,
  ShortcutsHelpModal,
  StorageManagerModal,
} from './lazyModals';

export function renderToolModalContent(
  modalId: ModalId,
  ctx: AppModalContentRendererContext
): React.ReactNode {
  const {
    hostProps,
    openModal,
    closeModalById,
    closeAllModals,
    exportSettings,
    mojikumiPersisted,
    setMojikumiPersisted,
    gridFittingPersisted,
    setGridFittingPersisted,
    metricsStaleNotice,
    handleMetricsChanged,
    handleClearMetricsStale,
    setWeightModalInitialTab,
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
    resolvedTheme,
    themeClasses,
    isLight,
    changeTheme,
    showToast,
    commitHistory,
    commitBatchHistory,
    commitProjectHistory,
    commitAtomicBatch,
    activeIvsKey,
    onSelectIvsVariant,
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

  const effectiveTheme = resolvedTheme ?? theme;
  const closeThis = () => closeModalById(modalId);

  switch (modalId) {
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
          theme={effectiveTheme}
        />
      );

    case 'shortcuts':
      return (
        <ShortcutsHelpModal
          isOpen
          onClose={closeThis}
          theme={effectiveTheme}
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
          theme={effectiveTheme}
          onShowToast={showToast}
        />
      );

    case 'export':
      return (
        <ExportModal
          isOpen
          onClose={closeThis}
          project={project}
          theme={effectiveTheme}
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
          theme={effectiveTheme}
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
          theme={effectiveTheme}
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
          theme={effectiveTheme}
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
          theme={effectiveTheme}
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
          theme={effectiveTheme}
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
          theme={effectiveTheme}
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
          theme={effectiveTheme}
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
          resolvedTheme={resolvedTheme}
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
          theme={effectiveTheme}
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
          theme={effectiveTheme}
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
          theme={effectiveTheme}
          onShowToast={showToast}
          commitAtomicBatch={commitAtomicBatch}
          commitProjectHistory={commitProjectHistory}
          onMetricsChanged={handleMetricsChanged}
        />
      );

    default:
      return null;
  }
}
