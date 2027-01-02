import React from 'react';
import type { ModalId } from '../../contexts/ModalContext';
import type { AppModalContentRendererContext } from './AppModalContentRenderer';
import { MobileThemeSheet } from './MobileThemeSheet';
import {
  BatchNormalizeModal,
  FontInfoModal,
  FontQualityModal,
  GlyphCompareModal,
  GlyphSynthesisModal,
  KerningModal,
  MetricsWindowModal,
  SvgVectorizerModal,
  TestPreviewModal,
  TraceSettingsModal,
  WeightInterpolationModal,
} from './lazyModals';

export function renderCoreModalContent(
  modalId: ModalId,
  ctx: AppModalContentRendererContext
): React.ReactNode | undefined {
  const {
    hostProps,
    openModal,
    closeModalById,
    closeAllModals,
    testPreviewPersisted,
    setTestPreviewPersisted,
    glyphSynthesisPersisted,
    setGlyphSynthesisPersisted,
    batchNormalizePersisted,
    setBatchNormalizePersisted,
    metricsStaleNotice,
    handleMetricsChanged,
    weightModalInitialTab,
    setWeightModalInitialTab,
    compareTargetOverride,
    setCompareTargetOverride,
  } = ctx;

  const {
    project,
    setProject,
    selectedChar,
    selectedUnicode,
    onSelectGlyph,
    theme,
    resolvedTheme,
    themeClasses,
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
  } = hostProps;

  const effectiveTheme = resolvedTheme ?? theme;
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
          theme={effectiveTheme}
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
          theme={effectiveTheme}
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
          theme={effectiveTheme}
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
          theme={effectiveTheme}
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
          theme={effectiveTheme}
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
          theme={effectiveTheme}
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
          theme={effectiveTheme}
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
          theme={effectiveTheme}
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
          theme={effectiveTheme}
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
          theme={effectiveTheme}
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
          theme={effectiveTheme}
          onShowToast={showToast}
          initialReferenceChar={compareTargetOverride?.char}
          initialReferenceUnicode={compareTargetOverride?.unicode}
          initialReferenceIvsKey={compareTargetOverride?.ivsKey}
        />
      );

    default:
      return undefined;
  }
}
