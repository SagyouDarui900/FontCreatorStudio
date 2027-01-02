import React from 'react';
import { contoursToSvgPath } from '../utils/path';
import { isLightTheme, getThemeClasses } from '../utils/theme';
import { RadicalStudioModalProps } from './radicalStudio/types';
import { RadicalStudioHeader } from './radicalStudio/RadicalStudioHeader';
import { RadicalStudioWorkspace } from './radicalStudio/RadicalStudioWorkspace';
import { useRadicalStudioController } from './radicalStudio/useRadicalStudioController';
import { RadicalStudioAuxModals } from './radicalStudio/RadicalStudioAuxModals';

export type { RadicalStudioModalProps };

export const RadicalStudioModal: React.FC<RadicalStudioModalProps> = ({
  isOpen,
  onClose,
  project,
  selectedChar,
  selectedUnicode,
  onInsertToCurrentGlyph,
  onBatchInsertToGlyphs,
  theme,
  onShowToast,
  brushSettings,
  onBrushSettingsChange,
  gridSettings,
  onGridSettingsChange,
}) => {
  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);

  const controller = useRadicalStudioController({
    isOpen,
    onClose,
    project,
    selectedChar,
    selectedUnicode,
    onInsertToCurrentGlyph,
    onBatchInsertToGlyphs,
    onShowToast,
    brushSettings,
    onBrushSettingsChange,
    gridSettings,
    onGridSettingsChange,
  });

  const {
    studioState,
    operations,
    dialogRef,
    deleteDialogRef,
    modifiedGlyphs,
    handleCloseStudio,
    handleCloseBundledFontsModal,
    handleCloseExtractModal,
    handleCloseShortcutsHelp,
    handleClickImportJson,
  } = controller;

  if (!isOpen) return null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="部首スタジオ"
      className="fixed inset-0 z-[60] flex flex-col sm:items-center sm:justify-center p-0 sm:p-4 bg-black/75 select-none"
    >
      <input
        type="file"
        ref={operations.svgFileInputRef}
        onChange={operations.handleImportSvgFile}
        accept=".svg"
        className="hidden"
      />
      <input
        type="file"
        ref={operations.jsonFileInputRef}
        onChange={operations.handleImportLibraryJson}
        accept=".json"
        className="hidden"
      />

      <div
        className={`w-full h-full flex flex-col overflow-hidden ${
          studioState.isFullscreen
            ? `fixed inset-0 z-[60] w-screen h-[100dvh] ${themeClasses.modalBg}`
            : `w-full sm:w-[98vw] h-[100dvh] sm:h-[92dvh] sm:max-h-[92dvh] max-w-[1720px] rounded-none sm:rounded-2xl border-0 sm:border ${themeClasses.modalBg} ${themeClasses.border}`
        }`}
      >
        <RadicalStudioHeader
          themeClasses={themeClasses}
          partsCount={studioState.parts.length}
          isLeftSidebarOpen={studioState.isLeftSidebarOpen}
          setIsLeftSidebarOpen={studioState.setIsLeftSidebarOpen}
          isRightSidebarOpen={studioState.isRightSidebarOpen}
          setIsRightSidebarOpen={studioState.setIsRightSidebarOpen}
          isFullscreen={studioState.isFullscreen}
          setIsFullscreen={studioState.setIsFullscreen}
          handleExportLibraryJson={operations.handleExportLibraryJson}
          onClickImportJson={handleClickImportJson}
          handleCloseStudio={handleCloseStudio}
        />

        <RadicalStudioWorkspace
          isLight={isLight}
          themeClasses={themeClasses}
          project={project}
          selectedChar={selectedChar}
          selectedUnicode={selectedUnicode}
          controller={controller}
        />
      </div>

      <RadicalStudioAuxModals
        showPenShortcutsHelp={studioState.showPenShortcutsHelp}
        onCloseShortcutsHelp={handleCloseShortcutsHelp}
        isLight={isLight}
        pendingDeletePart={studioState.pendingDeletePart}
        deleteDialogRef={deleteDialogRef}
        themeClasses={themeClasses}
        cancelDeletePart={studioState.cancelDeletePart}
        confirmDeletePart={studioState.confirmDeletePart}
        showExtractModal={studioState.showExtractModal}
        onCloseExtractModal={handleCloseExtractModal}
        modifiedGlyphs={modifiedGlyphs}
        onExtractFromGlyph={operations.handleExtractFromGlyph}
        contoursToSvgPath={contoursToSvgPath}
        unitsPerEm={project.metadata?.unitsPerEm}
        isLicenseModalOpen={studioState.isLicenseModalOpen}
        onCloseBundledFontsModal={handleCloseBundledFontsModal}
        theme={theme}
      />
    </div>
  );
};
