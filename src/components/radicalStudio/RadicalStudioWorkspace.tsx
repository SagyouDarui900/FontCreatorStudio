import React from 'react';
import { contoursToSvgPath } from '../../utils/path';
import type { FontProject } from '../../types';
import { getThemeClasses, type ThemeClasses } from '../../utils/theme';
import {
  RadicalLeftSidebar,
  RadicalRightSidebar,
  RadicalMobileDrawer,
  RadicalTopRibbon,
  RadicalCanvasToolbar,
  RadicalToolSettingsBar,
  RadicalCanvasArea,
} from './index';
import type { useRadicalStudioController } from './useRadicalStudioController';

type RadicalStudioControllerResult = ReturnType<typeof useRadicalStudioController>;

export interface RadicalStudioWorkspaceProps {
  isLight: boolean;
  themeClasses?: ThemeClasses;
  project: FontProject;
  selectedChar: string;
  selectedUnicode: number;
  controller: RadicalStudioControllerResult;
}

export const RadicalStudioWorkspace: React.FC<RadicalStudioWorkspaceProps> = ({
  isLight,
  themeClasses: propThemeClasses,
  project,
  selectedChar,
  selectedUnicode,
  controller,
}) => {
  const themeClasses = propThemeClasses ?? getThemeClasses(isLight ? 'light' : 'dark');
  const {
    studioState: s,
    canvasState: c,
    operations: op,
    resetView,
    relatedKanjiList,
    filteredPresets,
    handleOpenBundledFontsModal,
    handleOpenExtractModal,
    handleClickImportSvg,
  } = controller;

  return (
    <>
      {/* 3-COLUMN WORKSPACE */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {!s.isMobileViewport && (
          <RadicalLeftSidebar
            isLeftSidebarOpen={s.isLeftSidebarOpen}
            setIsLeftSidebarOpen={s.setIsLeftSidebarOpen}
            leftSidebarTab={s.leftSidebarTab}
            setLeftSidebarTab={s.setLeftSidebarTab}
            isLight={isLight}
            parts={s.parts}
            searchQuery={s.searchQuery}
            setSearchQuery={s.setSearchQuery}
            activeCategory={s.activeCategory}
            setActiveCategory={s.setActiveCategory}
            selectedFontStyle={s.selectedFontStyle}
            setSelectedFontStyle={s.setSelectedFontStyle}
            onUpgradeDefaultParts={op.handleUpgradeDefaultParts}
            onImportDefaultRadicals={op.handleImportDefaultRadicals}
            onOpenBundledFontsModal={handleOpenBundledFontsModal}
            kanjiDbSearch={s.kanjiDbSearch}
            setKanjiDbSearch={s.setKanjiDbSearch}
            kanjiDbCategory={s.kanjiDbCategory}
            setKanjiDbCategory={s.setKanjiDbCategory}
            selectedRadicalDbId={s.selectedRadicalDbId}
            setSelectedRadicalDbId={s.setSelectedRadicalDbId}
            watermarkChar={s.watermarkChar}
            onSetWatermarkChar={s.setWatermarkChar}
            selectedChar={selectedChar}
            project={project}
            onBatchInsertRadicalEntry={op.handleBatchInsertRadicalEntry}
            onLoadPreset={op.handleLoadPreset}
            onInsertPresetDirectly={op.handleInsertPresetDirectly}
            insertPlacement={s.insertPlacement}
            activePart={s.activePart}
            selectedPartId={s.selectedPartId}
            setSelectedPartId={s.setSelectedPartId}
            onCreateNewPart={s.handleCreateNewPart}
            onExtractFromCurrentGlyph={op.handleExtractFromCurrentGlyph}
            onOpenExtractModal={handleOpenExtractModal}
            onDuplicatePart={s.handleDuplicatePart}
            onDeletePart={s.handleDeletePart}
            contoursToSvgPath={contoursToSvgPath}
            setShowWatermark={s.setShowWatermark}
            notify={s.notify}
            isLoadingPreset={s.isLoadingPreset}
            isImportingAll={s.isImportingAll}
          />
        )}

        <div className="flex-1 flex flex-col min-w-0 min-h-0 relative overflow-hidden pb-14 md:pb-0">
          {!s.isMobileViewport && (
            <div className="hidden md:flex flex-col shrink-0">
              <RadicalTopRibbon
                isLight={isLight}
                themeClasses={themeClasses}
                selectedChar={selectedChar}
                activePart={s.activePart}
                handleQuickInsertPlacement={op.handleQuickInsertPlacement}
                handleExtractFromCurrentGlyph={op.handleExtractFromCurrentGlyph}
              />
            </div>
          )}

          <RadicalCanvasToolbar
            toolMode={s.toolMode}
            setToolMode={s.setToolMode}
            activeShapeType={c.activeShapeType}
            setActiveShapeType={c.setActiveShapeType}
            showShapeMenu={c.showShapeMenu}
            setShowShapeMenu={c.setShowShapeMenu}
            isLight={isLight}
            themeClasses={themeClasses}
            isAutoUnionMode={s.isAutoUnionMode}
            setIsAutoUnionMode={s.setIsAutoUnionMode}
            notify={s.notify}
            handleUnionPart={op.handleUnionPart}
            handleNormalizeWinding={op.handleNormalizeWinding}
            handleSimplifyPart={op.handleSimplifyPart}
            handleCenterPartInCanvas={op.handleCenterPartInCanvas}
            handleFlipHPart={op.handleFlipHPart}
            handleFlipVPart={op.handleFlipVPart}
            zoom={s.zoom}
            setZoom={s.setZoom}
            handleZoomStep={c.handleZoomStep}
            resetView={resetView}
            undoStack={s.undoStack}
            redoStack={s.redoStack}
            handleUndo={s.handleUndo}
            handleRedo={s.handleRedo}
            showKanjiGuides={s.showKanjiGuides}
            setShowKanjiGuides={s.setShowKanjiGuides}
            isWireframeMode={s.isWireframeMode}
            setIsWireframeMode={s.setIsWireframeMode}
            showNineBoxes={s.showNineBoxes}
            setShowNineBoxes={s.setShowNineBoxes}
            isSnapEnabled={s.isSnapEnabled}
            setIsSnapEnabled={s.setIsSnapEnabled}
            showWatermark={s.showWatermark}
            setShowWatermark={s.setShowWatermark}
            watermarkChar={s.watermarkChar}
            setWatermarkChar={s.setWatermarkChar}
            selectedChar={selectedChar}
            watermarkOpacity={s.watermarkOpacity}
            setWatermarkOpacity={s.setWatermarkOpacity}
            showWatermarkPicker={s.showWatermarkPicker}
            setShowWatermarkPicker={s.setShowWatermarkPicker}
            relatedKanjiList={relatedKanjiList}
            watermarkScale={s.watermarkScale}
            setWatermarkScale={s.setWatermarkScale}
            handleClearCanvas={op.handleClearCanvas}
            activePart={s.activePart}
          />

          {!s.isMobileViewport && (
            <div className="hidden md:flex flex-col shrink-0">
              <RadicalToolSettingsBar
                toolMode={s.toolMode}
                isLight={isLight}
                themeClasses={themeClasses}
                brushStyle={s.brushStyle}
                setBrushStyle={s.setBrushStyle}
                isAutoUnionMode={s.isAutoUnionMode}
                setIsAutoUnionMode={s.setIsAutoUnionMode}
                brushWidth={s.brushWidth}
                setBrushWidth={s.setBrushWidth}
                pressureSensitivity={s.pressureSensitivity}
                setPressureSensitivity={s.setPressureSensitivity}
                isStraightMode={s.isStraightMode}
                setIsStraightMode={s.setIsStraightMode}
                showPenShortcutsHelp={s.showPenShortcutsHelp}
                setShowPenShortcutsHelp={s.setShowPenShortcutsHelp}
                eraserMode={s.eraserMode}
                setEraserMode={s.setEraserMode}
                eraserRadius={s.eraserRadius}
                setEraserRadius={s.setEraserRadius}
                isEraserStraightMode={s.isEraserStraightMode}
                setIsEraserStraightMode={s.setIsEraserStraightMode}
                selectedNodeId={s.selectedNodeId}
                selectedContourId={s.selectedContourId}
                handleToggleSelectedNodeType={op.handleToggleSelectedNodeType}
                handleDeleteSelectedNode={op.handleDeleteSelectedNode}
                handleDuplicateSelectedContour={op.handleDuplicateSelectedContour}
                handleDeleteSelectedContour={op.handleDeleteSelectedContour}
                activePart={s.activePart}
                handleUnionPart={op.handleUnionPart}
                activePenContour={c.activePenContour}
                isPenNearFirstNode={c.isPenNearFirstNode}
                isShapeShiftLockRatio={c.isShapeShiftLockRatio}
                setIsShapeShiftLockRatio={c.setIsShapeShiftLockRatio}
                isShapeAltFromCenter={c.isShapeAltFromCenter}
                setIsShapeAltFromCenter={c.setIsShapeAltFromCenter}
              />
            </div>
          )}

          <RadicalCanvasArea
            canvasContainerRef={c.canvasContainerRef}
            svgCanvasRef={c.svgCanvasRef}
            isLight={isLight}
            toolMode={s.toolMode}
            activePart={s.activePart}
            activePenContour={c.activePenContour}
            penHudPos={c.penHudPos}
            setPenHudPos={c.setPenHudPos}
            handlePartPenHudPointerDown={c.handlePartPenHudPointerDown}
            handlePartPenHudPointerMove={c.handlePartPenHudPointerMove}
            handlePartPenHudPointerUp={c.handlePartPenHudPointerUp}
            handleUndoPartPenNode={c.handleUndoPartPenNode}
            handleFinishPartPenContour={c.handleFinishPartPenContour}
            showPenStrokeMenu={c.showPenStrokeMenu}
            setShowPenStrokeMenu={c.setShowPenStrokeMenu}
            penStrokeWidth={c.penStrokeWidth}
            setPenStrokeWidth={c.setPenStrokeWidth}
            handleResetPartPenContour={c.handleResetPartPenContour}
            selectedNodeId={s.selectedNodeId}
            selectedContourId={s.selectedContourId}
            handleToggleSelectedNodeType={op.handleToggleSelectedNodeType}
            handleDeleteSelectedNode={op.handleDeleteSelectedNode}
            handleDuplicateSelectedContour={op.handleDuplicateSelectedContour}
            handleFlipSelectedContour={op.handleFlipSelectedContour}
            handleSmoothSelectedContour={op.handleSmoothSelectedContour}
            handleDeleteSelectedContour={op.handleDeleteSelectedContour}
            isMoveAllPart={c.isMoveAllPart}
            isSpacePressed={s.isSpacePressed}
            isPanning={c.isPanning}
            handlePointerDown={c.handlePointerDown}
            handlePointerMove={c.handlePointerMove}
            handlePointerUp={c.handlePointerUp}
            handlePointerCancel={c.handlePointerCancel}
            setEraserHoverPos={c.setEraserHoverPos}
            handleWheel={c.handleWheel}
            pan={s.pan}
            zoom={s.zoom}
            setZoom={s.setZoom}
            handleZoomStep={c.handleZoomStep}
            resetView={resetView}
            showGrid={s.showGrid}
            gridSize={s.studioGridSize}
            showMetrics={s.showMetrics}
            showKanjiGuides={s.showKanjiGuides}
            showNineBoxes={s.showNineBoxes}
            showWatermark={s.showWatermark}
            watermarkChar={s.watermarkChar}
            watermarkOpacity={s.watermarkOpacity}
            watermarkScale={s.watermarkScale}
            project={project}
            isSnapEnabled={s.isSnapEnabled}
            activeSnapLines={s.activeSnapLines}
            isWireframeMode={s.isWireframeMode}
            eraserRadius={s.eraserRadius}
            eraserHoverPos={c.eraserHoverPos}
            activeBrushPathRef={c.activeBrushPathRef}
            brushSvgPath={c.brushSvgPath}
            activeEraserPathRef={c.activeEraserPathRef}
            activeEraserGuideRef={c.activeEraserGuideRef}
            isEraserStraightMode={s.isEraserStraightMode}
            penSvgPath={c.penSvgPath}
            penMousePos={c.penMousePos}
            isPenNearFirstNode={c.isPenNearFirstNode}
            isPenDraggingHandle={c.isPenDraggingHandle}
            shapeStartPoint={c.shapeStartPoint}
            shapeCurrentPoint={c.shapeCurrentPoint}
            activeShapeContours={c.activeShapeContours}
            getShapeContours={c.getShapeContours}
            handleUndo={s.handleUndo}
            handleRedo={s.handleRedo}
            undoStack={s.undoStack}
            redoStack={s.redoStack}
          />
        </div>

        {!s.isMobileViewport && (
          <RadicalRightSidebar
            isRightSidebarOpen={s.isRightSidebarOpen}
            setIsRightSidebarOpen={s.setIsRightSidebarOpen}
            rightTab={s.rightTab}
            setRightTab={s.setRightTab}
            isLight={isLight}
            activePart={s.activePart}
            setParts={s.setParts}
            handleUnionPart={op.handleUnionPart}
            handleNormalizeWinding={op.handleNormalizeWinding}
            handleScalePart={op.handleScalePart}
            handleNudgePart={op.handleNudgePart}
            handleCenterPartInCanvas={op.handleCenterPartInCanvas}
            handleFlipHPart={op.handleFlipHPart}
            handleFlipVPart={op.handleFlipVPart}
            handleRotatePart={op.handleRotatePart}
            handleSlantPart={op.handleSlantPart}
            handleFitToPlacement={op.handleFitToPlacement}
            handleExportPartSvg={op.handleExportPartSvg}
            svgFileInputRef={op.svgFileInputRef}
            handleDuplicatePart={s.handleDuplicatePart}
            handleDeletePart={s.handleDeletePart}
            insertMode={s.insertMode}
            setInsertMode={s.setInsertMode}
            insertPlacement={s.insertPlacement}
            setInsertPlacement={s.setInsertPlacement}
            handleInsertToGlyph={op.handleInsertToGlyph}
            selectedBatchChars={s.selectedBatchChars}
            setSelectedBatchChars={s.setSelectedBatchChars}
            batchCharsInput={s.batchCharsInput}
            setBatchCharsInput={s.setBatchCharsInput}
            handleBatchInsertToGlyphs={op.handleBatchInsertToGlyphs}
            project={project}
            selectedChar={selectedChar}
            selectedUnicode={selectedUnicode}
            notify={s.notify}
            linkAsComponent={s.linkAsComponent}
            setLinkAsComponent={s.setLinkAsComponent}
          />
        )}
      </div>

      {s.isMobileViewport && (
        <RadicalMobileDrawer
          mobileSheetSnap={s.mobileSheetSnap}
          setMobileSheetSnap={s.setMobileSheetSnap}
          mobileSheetTab={s.mobileSheetTab}
          setMobileSheetTab={s.setMobileSheetTab}
          isLight={isLight}
          leftSidebarTab={s.leftSidebarTab}
          setLeftSidebarTab={s.setLeftSidebarTab}
          searchQuery={s.searchQuery}
          setSearchQuery={s.setSearchQuery}
          activeCategory={s.activeCategory}
          filteredPresets={filteredPresets}
          parts={s.parts}
          activePart={s.activePart}
          selectedPartId={s.selectedPartId}
          setSelectedPartId={s.setSelectedPartId}
          handleLoadPreset={op.handleLoadPreset}
          selectedRadicalDbId={s.selectedRadicalDbId}
          setSelectedRadicalDbId={s.setSelectedRadicalDbId}
          handleCreateNewPart={s.handleCreateNewPart}
          handleDuplicatePart={s.handleDuplicatePart}
          handleDeletePart={s.handleDeletePart}
          handleCenterPartInCanvas={op.handleCenterPartInCanvas}
          handleScalePart={op.handleScalePart}
          handleRotatePart={op.handleRotatePart}
          handleSlantPart={op.handleSlantPart}
          handleFlipHPart={op.handleFlipHPart}
          handleFlipVPart={op.handleFlipVPart}
          handleQuickInsertPlacement={op.handleQuickInsertPlacement}
          selectedChar={selectedChar}
          contoursToSvgPath={contoursToSvgPath}
          setWatermarkChar={s.setWatermarkChar}
          setShowWatermark={s.setShowWatermark}
          notify={s.notify}
          commitPartChange={s.commitPartChange}
          selectedFontStyle={s.selectedFontStyle}
          setSelectedFontStyle={s.setSelectedFontStyle}
          handleUnionPart={op.handleUnionPart}
          handleExportPartSvg={op.handleExportPartSvg}
          onClickImportSvg={handleClickImportSvg}
          kanjiDbCategory={s.kanjiDbCategory}
          setKanjiDbCategory={s.setKanjiDbCategory}
          kanjiDbSearch={s.kanjiDbSearch}
          setKanjiDbSearch={s.setKanjiDbSearch}
          setActiveCategory={s.setActiveCategory}
          onBatchInsertRadicalEntry={op.handleBatchInsertRadicalEntry}
          insertPlacement={s.insertPlacement}
          setInsertPlacement={s.setInsertPlacement}
          linkAsComponent={s.linkAsComponent}
          setLinkAsComponent={s.setLinkAsComponent}
        />
      )}
    </>
  );
};
