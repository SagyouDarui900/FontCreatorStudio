import React from 'react';
import { BundledFontsModal } from './BundledFontsModal';
import { BatchRadicalModal } from './radicalStudio/BatchRadicalModal';
import { isLightTheme, getThemeClasses } from '../utils/theme';
import { resolveBaselineY } from '../utils/font/constants';
import {
  RadicalsDrawerProps,
  PlacementSelector,
  RadicalsDrawerHeader,
  RadicalsTopControls,
  DuplicatePartConfirmDialog,
} from './radicals';
import { useRadicalsDrawerController } from './radicals/useRadicalsDrawerController';
import { RadicalsDrawerTabBody } from './radicals/RadicalsDrawerTabBody';

export type { RadicalsDrawerProps };

export const RadicalsDrawer: React.FC<RadicalsDrawerProps> = ({
  isOpen,
  onClose,
  onInsertRadical,
  onBatchInsertRadical,
  currentContours,
  selectedChar,
  allGlyphs,
  theme,
  isOverlay,
  dockSide = 'right',
  onOpenRadicalStudio,
  ascender,
  unitsPerEm,
}) => {
  const baselineY = resolveBaselineY(ascender, unitsPerEm);
  const effectiveIsOverlay = isOverlay !== undefined ? isOverlay : true;
  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);

  const {
    resize,
    customPartsState,
    activeTab,
    setActiveTab,
    placement,
    setPlacement,
    linkAsComponent,
    setLinkAsComponent,
    preserveStrokeWidth,
    setPreserveStrokeWidth,
    selectedFontStyle,
    setSelectedFontStyle,
    presetSearch,
    setPresetSearch,
    batchModalTarget,
    setBatchModalTarget,
    categoryFilter,
    setCategoryFilter,
    shapeCategoryFilter,
    setShapeCategoryFilter,
    extractingKangxiNum,
    setExtractingKangxiNum,
    isLicenseModalOpen,
    setIsLicenseModalOpen,
    extractChar,
    setExtractChar,
    extractFontFamily,
    setExtractFontFamily,
    extractWeight,
    setExtractWeight,
    extractRegion,
    setExtractRegion,
    extractSmoothing,
    setExtractSmoothing,
    isExtracting,
    extractedContours,
    isFontStyleExpanded,
    toggleFontStyleExpanded,
    isPlacementExpanded,
    togglePlacementExpanded,
    isFiltersExpanded,
    toggleFiltersExpanded,
    hasExpandedTopOptions,
    toggleAllTopOptions,
    handleSelectFontStyle,
    kangxiSearch,
    setKangxiSearch,
    statusNotice,
    showNotice,
    performExtraction,
    handleInsertWithPlacement,
    handleInsertCustomPart,
    handleInsertPresetRadical,
    handleOpenBatchModalForPreset,
    handleOpenBatchModalForKangxi,
    handleOpenBatchModalForCustomPart,
    handleOpenBatchInsert,
    filteredRadicals,
    suggestedRadicals,
    availableGlyphs,
  } = useRadicalsDrawerController({
    isOpen,
    onClose,
    onInsertRadical,
    selectedChar,
    allGlyphs,
    baselineY,
    unitsPerEm,
    dockSide,
  });

  const {
    drawerWidth,
    isResizing,
    gridDensity,
    setDrawerWidth,
    setGridDensity,
    resetDrawerWidth,
    handleResizeStart,
  } = resize;

  const {
    customParts,
    setCustomParts,
    newPartName,
    setNewPartName,
    newPartCategory,
    setNewPartCategory,
    createOnlyFrame,
    setCreateOnlyFrame,
    showSaveInput,
    setShowSaveInput,
    pendingDuplicateSave,
    setPendingDuplicateSave,
    applySaveContoursAsPart,
    handleSaveContoursAsPart,
    handleCreateNameFrame,
    handleImportAllPresetRadicals,
  } = customPartsState;

  if (!isOpen) return null;

  return (
    <>
      {/* Overlay Click-Outside Dismiss */}
      {effectiveIsOverlay && (
        <div
          onClick={onClose}
          className="fixed top-[calc(2.5rem+env(safe-area-inset-top,0px))] inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px))] sm:bottom-0 bg-black/40 z-30"
        />
      )}

      <aside
        aria-label="部首・フォントパーツ"
        style={{
          '--radicals-width': `${drawerWidth}px`,
          order: dockSide === 'right' ? 3 : undefined,
        } as React.CSSProperties}
        className={`${
          effectiveIsOverlay
            ? `fixed top-[calc(2.5rem+env(safe-area-inset-top,0px))] bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px))] sm:bottom-0 ${
                dockSide === 'right'
                  ? 'right-0 anim-slide-right border-l pr-[env(safe-area-inset-right,0px)] max-sm:pl-[env(safe-area-inset-left,0px)]'
                  : 'left-0 anim-slide-left border-r pl-[env(safe-area-inset-left,0px)] max-sm:pr-[env(safe-area-inset-right,0px)]'
              } z-40 w-full sm:w-[var(--radicals-width)] sm:max-w-[85vw] shadow-2xl outline-none`
            : `relative z-10 shrink-0 h-full w-[var(--radicals-width)] ${
                dockSide === 'right' ? 'border-l' : 'border-r'
              }`
        } flex flex-col min-h-0 select-none ${themeClasses.sidebarBg} ${themeClasses.border}`}
      >
        {/* Left/Right Edge Drag Resizer Handle */}
        <div
          id="radicals-resizer-handle"
          onPointerDown={handleResizeStart}
          onDoubleClick={resetDrawerWidth}
          style={{ touchAction: 'none' }}
          className={`hidden sm:flex absolute top-0 ${dockSide === 'right' ? '-left-2' : '-right-2'} w-4 h-full cursor-col-resize z-30 items-center justify-center group select-none transition-colors ${
            isResizing ? 'bg-emerald-500/15' : 'hover:bg-emerald-500/10'
          }`}
          title={`左右にドラッグして部首パネル幅を調整 (${drawerWidth}px) / ダブルクリックで初期値にリセット`}
        >
          <div
            className={`w-1 h-14 rounded flex items-center justify-center ${
              isResizing
                ? 'bg-emerald-500'
                : 'bg-stone-300 dark:bg-stone-600 group-hover:bg-emerald-500'
            }`}
          >
            <div className="w-0.5 h-6 rounded bg-white/50 dark:bg-black/40" />
          </div>
        </div>

        <RadicalsDrawerHeader
          themeClasses={themeClasses}
          drawerWidth={drawerWidth}
          setDrawerWidth={setDrawerWidth}
          gridDensity={gridDensity}
          setGridDensity={setGridDensity}
          hasExpandedTopOptions={hasExpandedTopOptions}
          onToggleAllTopOptions={toggleAllTopOptions}
          onOpenRadicalStudio={onOpenRadicalStudio}
          onOpenBatchInsert={handleOpenBatchInsert}
          onClose={onClose}
        />

        {/* Status Toast */}
        {statusNotice && (
          <div className={`${themeClasses.accentBtn} ${themeClasses.accentBorder} text-[11px] font-bold py-1.5 px-3 text-center border-b anim-fade`}>
            {statusNotice}
          </div>
        )}

        <RadicalsTopControls
          isLight={isLight}
          themeClasses={themeClasses}
          selectedChar={selectedChar}
          suggestedRadicals={suggestedRadicals}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          selectedFontStyle={selectedFontStyle}
          extractFontFamily={extractFontFamily}
          extractWeight={extractWeight}
          isFontStyleExpanded={isFontStyleExpanded}
          onToggleFontStyleExpanded={toggleFontStyleExpanded}
          onSelectFontStyle={handleSelectFontStyle}
          onOpenLicenseModal={() => setIsLicenseModalOpen(true)}
          onInsertWithPlacement={handleInsertWithPlacement}
          showNotice={showNotice}
          baselineY={baselineY}
          unitsPerEm={unitsPerEm}
        />

        {/* Placement Selector */}
        <PlacementSelector
          placement={placement}
          setPlacement={setPlacement}
          isLight={isLight}
          linkAsComponent={linkAsComponent}
          onChangeLinkAsComponent={setLinkAsComponent}
          preserveStrokeWidth={preserveStrokeWidth}
          onChangePreserveStrokeWidth={setPreserveStrokeWidth}
          canLinkCurrentTab={activeTab === 'custom' || activeTab === 'from_glyph'}
          isExpanded={isPlacementExpanded}
          onToggleExpanded={togglePlacementExpanded}
        />

        <RadicalsDrawerTabBody
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          isLight={isLight}
          themeClasses={themeClasses}
          gridDensity={gridDensity}
          selectedFontStyle={selectedFontStyle}
          setSelectedFontStyle={setSelectedFontStyle}
          isFiltersExpanded={isFiltersExpanded}
          onToggleFiltersExpanded={toggleFiltersExpanded}
          presetSearch={presetSearch}
          setPresetSearch={setPresetSearch}
          categoryFilter={categoryFilter}
          setCategoryFilter={setCategoryFilter}
          filteredRadicals={filteredRadicals}
          onInsertPresetRadical={handleInsertPresetRadical}
          onImportAllPresetRadicals={handleImportAllPresetRadicals}
          onBatchInsertPresetRadical={handleOpenBatchModalForPreset}
          extractChar={extractChar}
          setExtractChar={setExtractChar}
          extractFontFamily={extractFontFamily}
          setExtractFontFamily={setExtractFontFamily}
          extractWeight={extractWeight}
          setExtractWeight={setExtractWeight}
          extractRegion={extractRegion}
          setExtractRegion={setExtractRegion}
          extractSmoothing={extractSmoothing}
          setExtractSmoothing={setExtractSmoothing}
          isExtracting={isExtracting}
          extractedContours={extractedContours}
          placement={placement}
          onPerformExtraction={performExtraction}
          onInsertWithPlacement={handleInsertWithPlacement}
          onSaveContoursAsPart={handleSaveContoursAsPart}
          kangxiSearch={kangxiSearch}
          setKangxiSearch={setKangxiSearch}
          extractingKangxiNum={extractingKangxiNum}
          setExtractingKangxiNum={setExtractingKangxiNum}
          onBatchInsertKangxi={handleOpenBatchModalForKangxi}
          shapeCategoryFilter={shapeCategoryFilter}
          setShapeCategoryFilter={setShapeCategoryFilter}
          availableGlyphs={availableGlyphs}
          selectedChar={selectedChar}
          currentContours={currentContours}
          allGlyphs={allGlyphs}
          customParts={customParts}
          setCustomParts={setCustomParts}
          showSaveInput={showSaveInput}
          setShowSaveInput={setShowSaveInput}
          createOnlyFrame={createOnlyFrame}
          setCreateOnlyFrame={setCreateOnlyFrame}
          newPartName={newPartName}
          setNewPartName={setNewPartName}
          newPartCategory={newPartCategory}
          setNewPartCategory={setNewPartCategory}
          handleCreateNameFrame={handleCreateNameFrame}
          handleInsertCustomPart={handleInsertCustomPart}
          onBatchInsertCustomPart={handleOpenBatchModalForCustomPart}
          showNotice={showNotice}
          baselineY={baselineY}
          unitsPerEm={unitsPerEm}
        />
      </aside>

      <BundledFontsModal
        isOpen={isLicenseModalOpen}
        onClose={() => setIsLicenseModalOpen(false)}
        theme={theme}
      />

      <DuplicatePartConfirmDialog
        pendingDuplicateSave={pendingDuplicateSave}
        onCancel={() => setPendingDuplicateSave(null)}
        onApplySave={applySaveContoursAsPart}
        customParts={customParts}
        themeClasses={themeClasses}
      />

      {batchModalTarget && (
        <BatchRadicalModal
          isOpen={true}
          onClose={() => setBatchModalTarget(null)}
          radicalName={batchModalTarget.radicalName}
          sourceContours={batchModalTarget.sourceContours}
          defaultKanjiList={batchModalTarget.defaultKanjiList}
          defaultPlacement={batchModalTarget.defaultPlacement}
          allGlyphs={allGlyphs}
          onBatchInsert={(contours, chars) => {
            onBatchInsertRadical?.(contours, chars);
          }}
          theme={theme}
          baselineY={baselineY}
          unitsPerEm={unitsPerEm}
        />
      )}
    </>
  );
};

export default RadicalsDrawer;
