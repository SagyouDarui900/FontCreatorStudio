import React, { useEffect, useCallback, useRef } from 'react';
import { useDialogFocusTrap } from './modals/ModalStackFrame';
import { BundledFontsModal } from './BundledFontsModal';
import { contoursToSvgPath } from '../utils/path';
import { isLightTheme, getThemeClasses } from '../utils/theme';
import { RadicalStudioModalProps } from './radicalStudio/types';
import {
  useRadicalStudioState,
  useRadicalOperations,
  useRadicalCanvas,
  RADICAL_MIN_ZOOM,
  RadicalLeftSidebar,
  RadicalRightSidebar,
  RadicalMobileDrawer,
  RadicalShortcutsHelpModal,
  RadicalExtractContoursModal,
  RadicalTopRibbon,
  RadicalCanvasToolbar,
  RadicalToolSettingsBar,
  RadicalCanvasArea,
} from './radicalStudio';
import { useRadicalStudioShortcuts } from './radicalStudio/hooks/useRadicalStudioShortcuts';
import { useRadicalStudioCatalog } from './radicalStudio/hooks/useRadicalStudioCatalog';
import { RadicalStudioHeader, RadicalDeletePartDialog } from './radicalStudio/RadicalStudioHeader';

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

  const {
    parts,
    setParts,
    selectedPartId,
    setSelectedPartId,
    activePart,
    leftSidebarTab,
    setLeftSidebarTab,
    activeCategory,
    setActiveCategory,
    searchQuery,
    setSearchQuery,
    kanjiDbCategory,
    setKanjiDbCategory,
    kanjiDbSearch,
    setKanjiDbSearch,
    selectedRadicalDbId,
    setSelectedRadicalDbId,
    selectedFontStyle,
    setSelectedFontStyle,
    isLoadingPreset,
    setIsLoadingPreset,
    isImportingAll,
    setIsImportingAll,
    isLicenseModalOpen,
    setIsLicenseModalOpen,
    toolMode,
    setToolMode,
    brushWidth,
    setBrushWidth,
    brushStyle,
    setBrushStyle,
    pressureSensitivity,
    setPressureSensitivity,
    pressureCurve,
    smoothingIntensity,
    autoSmoothBrush,
    smoothStrength,
    activePenPreset,
    isStraightMode,
    setIsStraightMode,
    isAutoUnionMode,
    setIsAutoUnionMode,
    showPenShortcutsHelp,
    setShowPenShortcutsHelp,
    zoom,
    setZoom,
    pan,
    setPan,
    showGrid,
    showKanjiGuides,
    setShowKanjiGuides,
    isWireframeMode,
    setIsWireframeMode,
    showNineBoxes,
    setShowNineBoxes,
    showMetrics,
    showWatermark,
    setShowWatermark,
    watermarkChar,
    setWatermarkChar,
    watermarkOpacity,
    setWatermarkOpacity,
    watermarkScale,
    setWatermarkScale,
    showWatermarkPicker,
    setShowWatermarkPicker,
    isSnapEnabled,
    setIsSnapEnabled,
    studioGridSize,
    activeSnapLines,
    setActiveSnapLines,
    insertMode,
    setInsertMode,
    batchCharsInput,
    setBatchCharsInput,
    selectedBatchChars,
    setSelectedBatchChars,
    insertingPresetId,
    setInsertingPresetId,
    selectedContourId,
    setSelectedContourId,
    selectedNodeId,
    setSelectedNodeId,
    isSpacePressed,
    setIsSpacePressed,
    undoStack,
    setUndoStack,
    redoStack,
    setRedoStack,
    eraserMode,
    setEraserMode,
    eraserRadius,
    setEraserRadius,
    isEraserStraightMode,
    setIsEraserStraightMode,
    linkAsComponent,
    setLinkAsComponent,
    insertPlacement,
    setInsertPlacement,
    showExtractModal,
    setShowExtractModal,
    isFullscreen,
    setIsFullscreen,
    isLeftSidebarOpen,
    setIsLeftSidebarOpen,
    isRightSidebarOpen,
    setIsRightSidebarOpen,
    rightTab,
    setRightTab,
    mobileSheetSnap,
    setMobileSheetSnap,
    mobileSheetTab,
    setMobileSheetTab,
    isMobileViewport,
    notify,
    commitPartChange,
    handleUndo,
    handleRedo,
    handleCreateNewPart,
    handleDuplicatePart,
    handleDeletePart,
    pendingDeletePart,
    confirmDeletePart,
    cancelDeletePart,
    flushSaveParts,
    initialLoadDone,
  } = useRadicalStudioState({
    selectedChar,
    onShowToast,
    brushSettings,
    onBrushSettingsChange,
    gridSettings,
    onGridSettingsChange,
  });

  // Close the studio, flushing any pending debounced save first so that
  // edits made just before closing are not lost.
  const handleCloseStudio = useCallback(() => {
    void flushSaveParts();
    onClose();
  }, [flushSaveParts, onClose]);

  const handleOpenBundledFontsModal = useCallback(() => setIsLicenseModalOpen(true), [setIsLicenseModalOpen]);
  const handleCloseBundledFontsModal = useCallback(() => setIsLicenseModalOpen(false), [setIsLicenseModalOpen]);
  const handleOpenExtractModal = useCallback(() => setShowExtractModal(true), [setShowExtractModal]);
  const handleCloseExtractModal = useCallback(() => setShowExtractModal(false), [setShowExtractModal]);
  const handleCloseShortcutsHelp = useCallback(() => setShowPenShortcutsHelp(false), [setShowPenShortcutsHelp]);

  const dialogRef = useRef<HTMLDivElement>(null);
  const deleteDialogRef = useRef<HTMLDivElement>(null);
  useDialogFocusTrap(
    dialogRef,
    isOpen && !showPenShortcutsHelp && !pendingDeletePart && !showExtractModal && !isLicenseModalOpen
  );
  useDialogFocusTrap(deleteDialogRef, Boolean(pendingDeletePart), cancelDeletePart);

  const {
    svgCanvasRef,
    canvasContainerRef,
    isPanning,
    isMoveAllPart,
    setIsMoveAllPart,
    activeBrushPathRef,
    activeEraserPathRef,
    activeEraserGuideRef,
    activePenContour,
    setActivePenContour,
    penMousePos,
    penHudPos,
    setPenHudPos,
    isPenNearFirstNode,
    isPenDraggingHandle,
    eraserHoverPos,
    setEraserHoverPos,
    shapeStartPoint,
    shapeCurrentPoint,
    activeShapeContours,
    cancelShapeCreation,
    isShapeShiftLockRatio,
    setIsShapeShiftLockRatio,
    isShapeAltFromCenter,
    setIsShapeAltFromCenter,
    activeShapeType,
    setActiveShapeType,
    showShapeMenu,
    setShowShapeMenu,
    penStrokeWidth,
    setPenStrokeWidth,
    showPenStrokeMenu,
    setShowPenStrokeMenu,
    brushSvgPath,
    penSvgPath,
    getShapeContours,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel,
    handleWheel,
    handleZoomStep,
    handleUndoPartPenNode,
    handleResetPartPenContour,
    handleFinishPartPenContour,
    handlePartPenHudPointerDown,
    handlePartPenHudPointerMove,
    handlePartPenHudPointerUp,
  } = useRadicalCanvas({
    activePart,
    commitPartChange,
    toolMode,
    setToolMode,
    brushStyle,
    brushWidth,
    isStraightMode,
    pressureSensitivity,
    pressureCurve,
    smoothingIntensity,
    autoSmoothBrush,
    smoothStrength,
    activePenPreset,
    eraserMode,
    eraserRadius,
    isEraserStraightMode,
    isAutoUnionMode,
    notify,
    zoom,
    setZoom,
    pan,
    setPan,
    isSpacePressed,
    selectedNodeId,
    setSelectedNodeId,
    selectedContourId,
    setSelectedContourId,
    activeSnapLines,
    setActiveSnapLines,
    setParts,
    isSnapEnabled,
    showGrid,
    gridSize: studioGridSize,
    setUndoStack,
    setRedoStack,
  });

  const {
    svgFileInputRef,
    jsonFileInputRef,
    handleDeleteSelectedNode,
    handleToggleSelectedNodeType,
    handleDeleteSelectedContour,
    handleDuplicateSelectedContour,
    handleFlipSelectedContour,
    handleSmoothSelectedContour,
    handleExtractFromGlyph,
    handleInsertToGlyph,
    handleBatchInsertToGlyphs,
    handleBatchInsertRadicalEntry,
    handleExtractFromCurrentGlyph,
    handleLoadPreset,
    handleInsertPresetDirectly,
    handleQuickInsertPlacement,
    handleUpgradeDefaultParts,
    handleImportDefaultRadicals,
    handleExportLibraryJson,
    handleImportLibraryJson,
    handleExportPartSvg,
    handleImportSvgFile,
    handleSlantPart,
    handleRotatePart,
    handleFlipHPart,
    handleFlipVPart,
    handleScalePart,
    handleFitToPlacement,
    handleUnionPart,
    handleNormalizeWinding,
    handleSimplifyPart,
    handleCenterPartInCanvas,
    handleClearCanvas,
    handleNudgePart,
  } = useRadicalOperations({
    activePart,
    parts,
    setParts,
    selectedPartId,
    setSelectedPartId,
    selectedContourId,
    setSelectedContourId,
    selectedNodeId,
    setSelectedNodeId,
    commitPartChange,
    notify,
    activeBrushPathRef,
    setActivePenContour,
    linkAsComponent,
    selectedChar,
    selectedUnicode,
    insertPlacement,
    batchCharsInput,
    selectedBatchChars,
    selectedFontStyle,
    insertingPresetId,
    setInsertingPresetId,
    setIsLoadingPreset,
    setIsImportingAll,
    setShowExtractModal,
    setLeftSidebarTab,
    onInsertToCurrentGlyph,
    onBatchInsertToGlyphs,
    onClose: handleCloseStudio,
    project,
  });

  const resetView = useCallback(() => {
    const el = canvasContainerRef.current;
    if (!el) {
      setZoom(0.55);
      setPan({ x: 180, y: 140 });
      return;
    }
    const rect = el.getBoundingClientRect();
    const fitZoom = Math.min(
      Math.max(RADICAL_MIN_ZOOM, (rect.width - 32) / 1000),
      Math.max(RADICAL_MIN_ZOOM, (rect.height - 32) / 1000)
    );
    const clampedZoom = Math.max(RADICAL_MIN_ZOOM, Math.min(1.5, Number(fitZoom.toFixed(2))));
    setZoom(clampedZoom);
    setPan({
      x: (rect.width - 1000 * clampedZoom) / 2,
      y: (rect.height - 1000 * clampedZoom) / 2,
    });
  }, [canvasContainerRef, setZoom, setPan]);

  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        resetView();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [isOpen, resetView]);

  useEffect(() => {
    setSelectedContourId((prev) => (prev === null ? prev : null));
    setSelectedNodeId((prev) => (prev === null ? prev : null));
    setActivePenContour((prev) => (prev === null ? prev : null));
    setIsMoveAllPart(false);
  }, [selectedPartId, setSelectedContourId, setSelectedNodeId, setActivePenContour, setIsMoveAllPart]);

  useRadicalStudioShortcuts({
    isOpen,
    activePenContour,
    isShapeDragging: Boolean(shapeStartPoint),
    cancelShapeCreation,
    selectedNodeId,
    selectedContourId,
    handleUndo,
    handleRedo,
    handleUndoPartPenNode,
    handleResetPartPenContour,
    handleFinishPartPenContour,
    handleDeleteSelectedNode,
    handleDeleteSelectedContour,
    handleClearCanvas,
    flushSaveParts,
    handleNudgePart,
    setIsMoveAllPart,
    isMoveAllPart,
    handleCloseStudio,
    setIsSpacePressed,
    setToolMode,
    setSelectedContourId,
    setSelectedNodeId,
    notify,
    pendingDeletePart,
    cancelDeletePart,
    showPenShortcutsHelp,
    showExtractModal,
    isLicenseModalOpen,
    isFullscreen,
    setIsFullscreen,
  });

  const { relatedKanjiList, filteredPresets, modifiedGlyphs } = useRadicalStudioCatalog({
    isOpen,
    initialLoadDone,
    parts,
    activePart,
    project,
    activeCategory,
    searchQuery,
    selectedFontStyle,
    showExtractModal,
    handleUpgradeDefaultParts,
  });

  const handleClickImportSvg = useCallback(() => {
    svgFileInputRef.current?.click();
  }, [svgFileInputRef]);

  const handleClickImportJson = useCallback(() => {
    jsonFileInputRef.current?.click();
  }, [jsonFileInputRef]);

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
        ref={svgFileInputRef}
        onChange={handleImportSvgFile}
        accept=".svg"
        className="hidden"
      />
      <input
        type="file"
        ref={jsonFileInputRef}
        onChange={handleImportLibraryJson}
        accept=".json"
        className="hidden"
      />

      <div
        className={`w-full h-full flex flex-col overflow-hidden ${
          isFullscreen
            ? `fixed inset-0 z-[60] w-screen h-[100dvh] ${themeClasses.modalBg}`
            : `w-full sm:w-[98vw] h-[100dvh] sm:h-[92dvh] sm:max-h-[92dvh] max-w-[1720px] rounded-none sm:rounded-2xl border-0 sm:border ${themeClasses.modalBg} ${themeClasses.border}`
        }`}
      >
        <RadicalStudioHeader
          themeClasses={themeClasses}
          partsCount={parts.length}
          isLeftSidebarOpen={isLeftSidebarOpen}
          setIsLeftSidebarOpen={setIsLeftSidebarOpen}
          isRightSidebarOpen={isRightSidebarOpen}
          setIsRightSidebarOpen={setIsRightSidebarOpen}
          isFullscreen={isFullscreen}
          setIsFullscreen={setIsFullscreen}
          handleExportLibraryJson={handleExportLibraryJson}
          onClickImportJson={handleClickImportJson}
          handleCloseStudio={handleCloseStudio}
        />

        {/* 3-COLUMN WORKSPACE */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {!isMobileViewport && (
            <RadicalLeftSidebar
              isLeftSidebarOpen={isLeftSidebarOpen}
              setIsLeftSidebarOpen={setIsLeftSidebarOpen}
              leftSidebarTab={leftSidebarTab}
              setLeftSidebarTab={setLeftSidebarTab}
              isLight={isLight}
              parts={parts}
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              activeCategory={activeCategory}
              setActiveCategory={setActiveCategory}
              selectedFontStyle={selectedFontStyle}
              setSelectedFontStyle={setSelectedFontStyle}
              onUpgradeDefaultParts={handleUpgradeDefaultParts}
              onImportDefaultRadicals={handleImportDefaultRadicals}
              onOpenBundledFontsModal={handleOpenBundledFontsModal}
              kanjiDbSearch={kanjiDbSearch}
              setKanjiDbSearch={setKanjiDbSearch}
              kanjiDbCategory={kanjiDbCategory}
              setKanjiDbCategory={setKanjiDbCategory}
              selectedRadicalDbId={selectedRadicalDbId}
              setSelectedRadicalDbId={setSelectedRadicalDbId}
              watermarkChar={watermarkChar}
              onSetWatermarkChar={setWatermarkChar}
              selectedChar={selectedChar}
              project={project}
              onBatchInsertRadicalEntry={handleBatchInsertRadicalEntry}
              onLoadPreset={handleLoadPreset}
              onInsertPresetDirectly={handleInsertPresetDirectly}
              insertPlacement={insertPlacement}
              activePart={activePart}
              selectedPartId={selectedPartId}
              setSelectedPartId={setSelectedPartId}
              onCreateNewPart={handleCreateNewPart}
              onExtractFromCurrentGlyph={handleExtractFromCurrentGlyph}
              onOpenExtractModal={handleOpenExtractModal}
              onDuplicatePart={handleDuplicatePart}
              onDeletePart={handleDeletePart}
              contoursToSvgPath={contoursToSvgPath}
              setShowWatermark={setShowWatermark}
              notify={notify}
              isLoadingPreset={isLoadingPreset}
              isImportingAll={isImportingAll}
            />
          )}

          <div className="flex-1 flex flex-col min-w-0 min-h-0 relative overflow-hidden pb-14 md:pb-0">
            {!isMobileViewport && (
              <div className="hidden md:flex flex-col shrink-0">
                <RadicalTopRibbon
                  isLight={isLight}
                  selectedChar={selectedChar}
                  activePart={activePart}
                  handleQuickInsertPlacement={handleQuickInsertPlacement}
                  handleExtractFromCurrentGlyph={handleExtractFromCurrentGlyph}
                />
              </div>
            )}

            <RadicalCanvasToolbar
              toolMode={toolMode}
              setToolMode={setToolMode}
              activeShapeType={activeShapeType}
              setActiveShapeType={setActiveShapeType}
              showShapeMenu={showShapeMenu}
              setShowShapeMenu={setShowShapeMenu}
              isLight={isLight}
              isAutoUnionMode={isAutoUnionMode}
              setIsAutoUnionMode={setIsAutoUnionMode}
              notify={notify}
              handleUnionPart={handleUnionPart}
              handleNormalizeWinding={handleNormalizeWinding}
              handleSimplifyPart={handleSimplifyPart}
              handleCenterPartInCanvas={handleCenterPartInCanvas}
              handleFlipHPart={handleFlipHPart}
              handleFlipVPart={handleFlipVPart}
              zoom={zoom}
              setZoom={setZoom}
              handleZoomStep={handleZoomStep}
              resetView={resetView}
              undoStack={undoStack}
              redoStack={redoStack}
              handleUndo={handleUndo}
              handleRedo={handleRedo}
              showKanjiGuides={showKanjiGuides}
              setShowKanjiGuides={setShowKanjiGuides}
              isWireframeMode={isWireframeMode}
              setIsWireframeMode={setIsWireframeMode}
              showNineBoxes={showNineBoxes}
              setShowNineBoxes={setShowNineBoxes}
              isSnapEnabled={isSnapEnabled}
              setIsSnapEnabled={setIsSnapEnabled}
              showWatermark={showWatermark}
              setShowWatermark={setShowWatermark}
              watermarkChar={watermarkChar}
              setWatermarkChar={setWatermarkChar}
              selectedChar={selectedChar}
              watermarkOpacity={watermarkOpacity}
              setWatermarkOpacity={setWatermarkOpacity}
              showWatermarkPicker={showWatermarkPicker}
              setShowWatermarkPicker={setShowWatermarkPicker}
              relatedKanjiList={relatedKanjiList}
              watermarkScale={watermarkScale}
              setWatermarkScale={setWatermarkScale}
              handleClearCanvas={handleClearCanvas}
              activePart={activePart}
            />

            {!isMobileViewport && (
              <div className="hidden md:flex flex-col shrink-0">
                <RadicalToolSettingsBar
                  toolMode={toolMode}
                  isLight={isLight}
                  brushStyle={brushStyle}
                  setBrushStyle={setBrushStyle}
                  isAutoUnionMode={isAutoUnionMode}
                  setIsAutoUnionMode={setIsAutoUnionMode}
                  brushWidth={brushWidth}
                  setBrushWidth={setBrushWidth}
                  pressureSensitivity={pressureSensitivity}
                  setPressureSensitivity={setPressureSensitivity}
                  isStraightMode={isStraightMode}
                  setIsStraightMode={setIsStraightMode}
                  showPenShortcutsHelp={showPenShortcutsHelp}
                  setShowPenShortcutsHelp={setShowPenShortcutsHelp}
                  eraserMode={eraserMode}
                  setEraserMode={setEraserMode}
                  eraserRadius={eraserRadius}
                  setEraserRadius={setEraserRadius}
                  isEraserStraightMode={isEraserStraightMode}
                  setIsEraserStraightMode={setIsEraserStraightMode}
                  selectedNodeId={selectedNodeId}
                  selectedContourId={selectedContourId}
                  handleToggleSelectedNodeType={handleToggleSelectedNodeType}
                  handleDeleteSelectedNode={handleDeleteSelectedNode}
                  handleDuplicateSelectedContour={handleDuplicateSelectedContour}
                  handleDeleteSelectedContour={handleDeleteSelectedContour}
                  activePart={activePart}
                  handleUnionPart={handleUnionPart}
                  activePenContour={activePenContour}
                  isPenNearFirstNode={isPenNearFirstNode}
                  isShapeShiftLockRatio={isShapeShiftLockRatio}
                  setIsShapeShiftLockRatio={setIsShapeShiftLockRatio}
                  isShapeAltFromCenter={isShapeAltFromCenter}
                  setIsShapeAltFromCenter={setIsShapeAltFromCenter}
                />
              </div>
            )}

            <RadicalCanvasArea
              canvasContainerRef={canvasContainerRef}
              svgCanvasRef={svgCanvasRef}
              isLight={isLight}
              toolMode={toolMode}
              activePart={activePart}
              activePenContour={activePenContour}
              penHudPos={penHudPos}
              setPenHudPos={setPenHudPos}
              handlePartPenHudPointerDown={handlePartPenHudPointerDown}
              handlePartPenHudPointerMove={handlePartPenHudPointerMove}
              handlePartPenHudPointerUp={handlePartPenHudPointerUp}
              handleUndoPartPenNode={handleUndoPartPenNode}
              handleFinishPartPenContour={handleFinishPartPenContour}
              showPenStrokeMenu={showPenStrokeMenu}
              setShowPenStrokeMenu={setShowPenStrokeMenu}
              penStrokeWidth={penStrokeWidth}
              setPenStrokeWidth={setPenStrokeWidth}
              handleResetPartPenContour={handleResetPartPenContour}
              selectedNodeId={selectedNodeId}
              selectedContourId={selectedContourId}
              handleToggleSelectedNodeType={handleToggleSelectedNodeType}
              handleDeleteSelectedNode={handleDeleteSelectedNode}
              handleDuplicateSelectedContour={handleDuplicateSelectedContour}
              handleFlipSelectedContour={handleFlipSelectedContour}
              handleSmoothSelectedContour={handleSmoothSelectedContour}
              handleDeleteSelectedContour={handleDeleteSelectedContour}
              isMoveAllPart={isMoveAllPart}
              isSpacePressed={isSpacePressed}
              isPanning={isPanning}
              handlePointerDown={handlePointerDown}
              handlePointerMove={handlePointerMove}
              handlePointerUp={handlePointerUp}
              handlePointerCancel={handlePointerCancel}
              setEraserHoverPos={setEraserHoverPos}
              handleWheel={handleWheel}
              pan={pan}
              zoom={zoom}
              setZoom={setZoom}
              handleZoomStep={handleZoomStep}
              resetView={resetView}
              showGrid={showGrid}
              gridSize={studioGridSize}
              showMetrics={showMetrics}
              showKanjiGuides={showKanjiGuides}
              showNineBoxes={showNineBoxes}
              showWatermark={showWatermark}
              watermarkChar={watermarkChar}
              watermarkOpacity={watermarkOpacity}
              watermarkScale={watermarkScale}
              project={project}
              isSnapEnabled={isSnapEnabled}
              activeSnapLines={activeSnapLines}
              isWireframeMode={isWireframeMode}
              eraserRadius={eraserRadius}
              eraserHoverPos={eraserHoverPos}
              activeBrushPathRef={activeBrushPathRef}
              brushSvgPath={brushSvgPath}
              activeEraserPathRef={activeEraserPathRef}
              activeEraserGuideRef={activeEraserGuideRef}
              isEraserStraightMode={isEraserStraightMode}
              penSvgPath={penSvgPath}
              penMousePos={penMousePos}
              isPenNearFirstNode={isPenNearFirstNode}
              isPenDraggingHandle={isPenDraggingHandle}
              shapeStartPoint={shapeStartPoint}
              shapeCurrentPoint={shapeCurrentPoint}
              activeShapeContours={activeShapeContours}
              getShapeContours={getShapeContours}
              handleUndo={handleUndo}
              handleRedo={handleRedo}
              undoStack={undoStack}
              redoStack={redoStack}
            />
          </div>

          {!isMobileViewport && (
            <RadicalRightSidebar
              isRightSidebarOpen={isRightSidebarOpen}
              setIsRightSidebarOpen={setIsRightSidebarOpen}
              rightTab={rightTab}
              setRightTab={setRightTab}
              isLight={isLight}
              activePart={activePart}
              setParts={setParts}
              handleUnionPart={handleUnionPart}
              handleNormalizeWinding={handleNormalizeWinding}
              handleScalePart={handleScalePart}
              handleNudgePart={handleNudgePart}
              handleCenterPartInCanvas={handleCenterPartInCanvas}
              handleFlipHPart={handleFlipHPart}
              handleFlipVPart={handleFlipVPart}
              handleRotatePart={handleRotatePart}
              handleSlantPart={handleSlantPart}
              handleFitToPlacement={handleFitToPlacement}
              handleExportPartSvg={handleExportPartSvg}
              svgFileInputRef={svgFileInputRef}
              handleDuplicatePart={handleDuplicatePart}
              handleDeletePart={handleDeletePart}
              insertMode={insertMode}
              setInsertMode={setInsertMode}
              insertPlacement={insertPlacement}
              setInsertPlacement={setInsertPlacement}
              handleInsertToGlyph={handleInsertToGlyph}
              selectedBatchChars={selectedBatchChars}
              setSelectedBatchChars={setSelectedBatchChars}
              batchCharsInput={batchCharsInput}
              setBatchCharsInput={setBatchCharsInput}
              handleBatchInsertToGlyphs={handleBatchInsertToGlyphs}
              project={project}
              selectedChar={selectedChar}
              selectedUnicode={selectedUnicode}
              notify={notify}
              linkAsComponent={linkAsComponent}
              setLinkAsComponent={setLinkAsComponent}
            />
          )}
        </div>

        {isMobileViewport && (
          <RadicalMobileDrawer
            mobileSheetSnap={mobileSheetSnap}
            setMobileSheetSnap={setMobileSheetSnap}
            mobileSheetTab={mobileSheetTab}
            setMobileSheetTab={setMobileSheetTab}
            isLight={isLight}
            leftSidebarTab={leftSidebarTab}
            setLeftSidebarTab={setLeftSidebarTab}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            activeCategory={activeCategory}
            filteredPresets={filteredPresets}
            parts={parts}
            activePart={activePart}
            selectedPartId={selectedPartId}
            setSelectedPartId={setSelectedPartId}
            handleLoadPreset={handleLoadPreset}
            selectedRadicalDbId={selectedRadicalDbId}
            setSelectedRadicalDbId={setSelectedRadicalDbId}
            handleCreateNewPart={handleCreateNewPart}
            handleDuplicatePart={handleDuplicatePart}
            handleDeletePart={handleDeletePart}
            handleCenterPartInCanvas={handleCenterPartInCanvas}
            handleScalePart={handleScalePart}
            handleRotatePart={handleRotatePart}
            handleSlantPart={handleSlantPart}
            handleFlipHPart={handleFlipHPart}
            handleFlipVPart={handleFlipVPart}
            handleQuickInsertPlacement={handleQuickInsertPlacement}
            selectedChar={selectedChar}
            contoursToSvgPath={contoursToSvgPath}
            setWatermarkChar={setWatermarkChar}
            setShowWatermark={setShowWatermark}
            notify={notify}
            commitPartChange={commitPartChange}
            selectedFontStyle={selectedFontStyle}
            setSelectedFontStyle={setSelectedFontStyle}
            handleUnionPart={handleUnionPart}
            handleExportPartSvg={handleExportPartSvg}
            onClickImportSvg={handleClickImportSvg}
            kanjiDbCategory={kanjiDbCategory}
            setKanjiDbCategory={setKanjiDbCategory}
            kanjiDbSearch={kanjiDbSearch}
            setKanjiDbSearch={setKanjiDbSearch}
            setActiveCategory={setActiveCategory}
            onBatchInsertRadicalEntry={handleBatchInsertRadicalEntry}
            insertPlacement={insertPlacement}
            setInsertPlacement={setInsertPlacement}
            linkAsComponent={linkAsComponent}
            setLinkAsComponent={setLinkAsComponent}
          />
        )}
      </div>

      <RadicalShortcutsHelpModal
        isOpen={showPenShortcutsHelp}
        onClose={handleCloseShortcutsHelp}
        isLight={isLight}
      />
      {pendingDeletePart && (
        <RadicalDeletePartDialog
          pendingDeletePart={pendingDeletePart}
          deleteDialogRef={deleteDialogRef}
          themeClasses={themeClasses}
          cancelDeletePart={cancelDeletePart}
          confirmDeletePart={confirmDeletePart}
        />
      )}
      <RadicalExtractContoursModal
        isOpen={showExtractModal}
        onClose={handleCloseExtractModal}
        isLight={isLight}
        glyphs={modifiedGlyphs}
        onExtractFromGlyph={handleExtractFromGlyph}
        contoursToSvgPath={contoursToSvgPath}
        unitsPerEm={project.metadata?.unitsPerEm}
      />
      <BundledFontsModal
        isOpen={isLicenseModalOpen}
        onClose={handleCloseBundledFontsModal}
        theme={theme}
      />
    </div>
  );
};
