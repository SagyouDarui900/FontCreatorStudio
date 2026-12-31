import React from 'react';
import type { FontProject } from '../../types';
import type { ThemeClasses } from '../../utils/theme';
import type { ExportOutputFormat } from '../../utils/font';
import { PixelToolbar } from './PixelToolbar';
import { PixelGlyphDrawer } from './PixelGlyphDrawer';
import { PixelPresetsPanel } from './PixelPresetsPanel';
import { PixelExportPanel } from './PixelExportPanel';
import { PixelDrawingCanvas } from './PixelDrawingCanvas';
import type { PixelMobileTab } from './PixelStudioHeader';
import { PixelTransformToolbar, PixelCanvasBottomBar } from './PixelCanvasToolbars';
import { PixelTraceSettingsPanel } from './PixelTraceSettingsPanel';
import type { PixelGlyphListItem } from './hooks/usePixelGlyphList';
import type { usePixelGridState } from './hooks/usePixelGridState';
import type { usePixelTrace } from './hooks/usePixelTrace';
import type { usePixelDrawing } from './hooks/usePixelDrawing';
import type { usePixelExport } from './hooks/usePixelExport';

interface PixelStudioWorkspaceProps {
  project: FontProject;
  themeClasses: ThemeClasses;
  isLight: boolean;
  isMobileViewport: boolean;
  mobileTab: PixelMobileTab;
  setMobileTab: React.Dispatch<React.SetStateAction<PixelMobileTab>>;
  showGlyphDrawer: boolean;
  displayedGlyphList: PixelGlyphListItem[];
  glyphSearchQuery: string;
  setGlyphSearchQuery: React.Dispatch<React.SetStateAction<string>>;
  activeCategory: string;
  setActiveCategory: React.Dispatch<React.SetStateAction<string>>;
  onSelectGlyphItem: (unicode: number) => void;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  onPointerLeaveCanvas: () => void;
  onReturnToCanvas: () => void;
  previewText: string;
  setPreviewText: React.Dispatch<React.SetStateAction<string>>;
  pngScale: number;
  setPngScale: React.Dispatch<React.SetStateAction<number>>;
  exportFormat: ExportOutputFormat;
  setExportFormat: React.Dispatch<React.SetStateAction<ExportOutputFormat>>;
  hasOnOpenExportModal: boolean;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  gridState: ReturnType<typeof usePixelGridState>;
  traceState: ReturnType<typeof usePixelTrace>;
  drawingState: ReturnType<typeof usePixelDrawing>;
  exportState: ReturnType<typeof usePixelExport>;
}

export const PixelStudioWorkspace: React.FC<PixelStudioWorkspaceProps> = ({
  project,
  themeClasses,
  isLight,
  isMobileViewport,
  mobileTab,
  setMobileTab,
  showGlyphDrawer,
  displayedGlyphList,
  glyphSearchQuery,
  setGlyphSearchQuery,
  activeCategory,
  setActiveCategory,
  onSelectGlyphItem,
  canvasRef,
  onPointerLeaveCanvas,
  onReturnToCanvas,
  previewText,
  setPreviewText,
  pngScale,
  setPngScale,
  exportFormat,
  setExportFormat,
  hasOnOpenExportModal,
  onShowToast,
  gridState,
  traceState,
  drawingState,
  exportState,
}) => {
  const {
    preset,
    gridWidth,
    setGridWidth,
    gridHeight,
    setGridHeight,
    currentUnicode,
    dotShape,
    setDotShape,
    mergeContours,
    setMergeContours,
    grid,
    currentGridRef,
    history,
    historyIdx,
    currentGlyph,
    activePixelCount,
    totalDrawnPixelGlyphs,
    handleUndo,
    handleRedo,
    handleShift,
    handlePresetSelect,
    handleClear,
    handleInvert,
    handleFlipH,
    handleFlipV,
    handleRotate90,
    handleAddOutline,
    handleAddShadow,
    autoSaveGlyph,
    requestGridSizeChange,
    sizeResetNonce,
    handleRestoreVectorContours,
    loadGlyphPixelGrid,
    isCurrentGlyphLocked,
    notifyLocked,
  } = gridState;

  const {
    showTrace,
    setShowTrace,
    showTracePanel,
    setShowTracePanel,
    traceSource,
    setTraceSource,
    traceChar,
    setTraceChar,
    traceFontFamily,
    setTraceFontFamily,
    traceOpacity,
    setTraceOpacity,
    traceScale,
    setTraceScale,
    traceOffsetX,
    setTraceOffsetX,
    traceOffsetY,
    setTraceOffsetY,
    traceThreshold,
    setTraceThreshold,
    traceImageSrc,
    setTraceImageSrc,
    traceImageVersion,
    traceImageRef,
    fileInputRef,
    clearTraceImage,
    handleAutoBinarizeTrace,
  } = traceState;

  const {
    tool,
    setTool,
    brushSize,
    setBrushSize,
    brushStamp,
    setBrushStamp,
    showGridLines,
    setShowGridLines,
    showSubdivisions,
    setShowSubdivisions,
    showMetricsGuides,
    setShowMetricsGuides,
    symmetryH,
    setSymmetryH,
    symmetryV,
    setSymmetryV,
    isDrawing,
    previewGrid,
    hoverPos,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel,
  } = drawingState;

  const {
    isExportingFont,
    exportProgress,
    handleCancelExport,
    handleOpenFullExportModal,
    handleExportFontFile,
    handleExportSinglePng,
    handleExportSpritesheet,
    handleExportCHeader,
  } = exportState;

  return (
    <div className="flex-1 flex overflow-hidden min-h-0 relative">
      {/* DESKTOP GLYPH DRAWER */}
      {!isMobileViewport && showGlyphDrawer && (
        <PixelGlyphDrawer
          displayedGlyphList={displayedGlyphList}
          currentUnicode={currentUnicode}
          glyphSearchQuery={glyphSearchQuery}
          setGlyphSearchQuery={setGlyphSearchQuery}
          activeCategory={activeCategory}
          setActiveCategory={setActiveCategory}
          onSelectGlyphItem={onSelectGlyphItem}
          isLight={isLight}
          isMobile={false}
        />
      )}

      {/* DESKTOP DRAWING TOOLS SIDEBAR */}
      {!isMobileViewport && (
        <PixelToolbar
          tool={tool}
          setTool={setTool}
          brushSize={brushSize}
          setBrushSize={setBrushSize}
          brushStamp={brushStamp}
          setBrushStamp={setBrushStamp}
          symmetryH={symmetryH}
          setSymmetryH={setSymmetryH}
          symmetryV={symmetryV}
          setSymmetryV={setSymmetryV}
          isLight={isLight}
          isMobile={false}
        />
      )}

      {/* CANVAS WORKSPACE (DESKTOP ALWAYS, MOBILE ON 'canvas' TAB) */}
      <div
        className={`${
          mobileTab === 'canvas' ? 'flex' : 'hidden md:flex'
        } flex-1 flex-col items-center justify-between p-1.5 sm:p-3 relative overflow-hidden bg-stone-200/70 dark:bg-[var(--fcs-surface-inset)]`}
      >
        {/* Top Transform & Quick FX Toolbar */}
        <PixelTransformToolbar
          isLight={isLight}
          isCurrentGlyphLocked={isCurrentGlyphLocked}
          historyIdx={historyIdx}
          historyLength={history.length}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onShift={handleShift}
          onFlipH={handleFlipH}
          onFlipV={handleFlipV}
          onRotate90={handleRotate90}
          onInvert={handleInvert}
          onAddOutline={handleAddOutline}
          onAddShadow={handleAddShadow}
          onClear={handleClear}
        />

        {/* Canvas Rendering */}
        <PixelDrawingCanvas
          canvasRef={canvasRef}
          grid={grid}
          previewGrid={previewGrid}
          gridWidth={gridWidth}
          gridHeight={gridHeight}
          isLight={isLight}
          dotShape={dotShape}
          showGridLines={showGridLines}
          showSubdivisions={showSubdivisions}
          showMetricsGuides={showMetricsGuides}
          showTrace={showTrace}
          traceSource={traceSource}
          traceChar={traceChar}
          currentGlyph={currentGlyph}
          traceFontFamily={traceFontFamily}
          traceOpacity={traceOpacity}
          traceScale={traceScale}
          traceOffsetX={traceOffsetX}
          traceOffsetY={traceOffsetY}
          traceImageVersion={traceImageVersion}
          traceImageRef={traceImageRef}
          hoverPos={hoverPos}
          isDrawing={isDrawing}
          brushSize={brushSize}
          brushStamp={brushStamp}
          project={project}
          handlePointerDown={handlePointerDown}
          handlePointerMove={handlePointerMove}
          handlePointerUp={handlePointerUp}
          handlePointerCancel={handlePointerCancel}
          onPointerLeave={onPointerLeaveCanvas}
        />

        {/* Mobile Bottom Floating Tool Dock */}
        {isMobileViewport && (
          <PixelToolbar
            tool={tool}
            setTool={setTool}
            brushSize={brushSize}
            setBrushSize={setBrushSize}
            brushStamp={brushStamp}
            setBrushStamp={setBrushStamp}
            symmetryH={symmetryH}
            setSymmetryH={setSymmetryH}
            symmetryV={symmetryV}
            setSymmetryV={setSymmetryV}
            isLight={isLight}
            isMobile={true}
            showTrace={showTrace}
            setShowTrace={setShowTrace}
          />
        )}

        {/* Desktop Bottom Controls Bar */}
        <PixelCanvasBottomBar
          showGridLines={showGridLines}
          setShowGridLines={setShowGridLines}
          showSubdivisions={showSubdivisions}
          setShowSubdivisions={setShowSubdivisions}
          showMetricsGuides={showMetricsGuides}
          setShowMetricsGuides={setShowMetricsGuides}
          showTrace={showTrace}
          setShowTrace={setShowTrace}
          dotShape={dotShape}
          mergeContours={mergeContours}
          isCurrentGlyphLocked={isCurrentGlyphLocked}
          onToggleMergeContours={(nextMerge) => {
            if (isCurrentGlyphLocked) {
              notifyLocked();
              return;
            }
            setMergeContours(nextMerge);
            autoSaveGlyph(
              currentGridRef.current,
              currentUnicode,
              undefined,
              undefined,
              undefined,
              nextMerge,
              { onlyIfPixelGlyph: true }
            );
          }}
          canRestoreVectorContours={Boolean(
            currentGlyph.pixelData &&
              currentGlyph.vectorContoursBackup &&
              currentGlyph.vectorContoursBackup.length > 0
          )}
          onRestoreVectorContours={handleRestoreVectorContours}
          pngScale={pngScale}
          setPngScale={setPngScale}
          onExportSinglePng={handleExportSinglePng}
        />
      </div>

      {/* DESKTOP TRACE SETTINGS PANEL */}
      {showTracePanel && (
        <PixelTraceSettingsPanel
          isLight={isLight}
          themeClasses={themeClasses}
          showTrace={showTrace}
          setShowTrace={setShowTrace}
          traceSource={traceSource}
          setTraceSource={setTraceSource}
          traceChar={traceChar}
          setTraceChar={setTraceChar}
          traceFontFamily={traceFontFamily}
          setTraceFontFamily={setTraceFontFamily}
          traceImageSrc={traceImageSrc}
          fileInputRef={fileInputRef}
          onClearTraceImage={clearTraceImage}
          traceOpacity={traceOpacity}
          setTraceOpacity={setTraceOpacity}
          traceScale={traceScale}
          setTraceScale={setTraceScale}
          traceOffsetX={traceOffsetX}
          setTraceOffsetX={setTraceOffsetX}
          traceOffsetY={traceOffsetY}
          setTraceOffsetY={setTraceOffsetY}
          traceThreshold={traceThreshold}
          setTraceThreshold={setTraceThreshold}
          isCurrentGlyphLocked={isCurrentGlyphLocked}
          onAutoBinarizeTrace={handleAutoBinarizeTrace}
          onClose={() => setShowTracePanel(false)}
          onShowToast={onShowToast}
        />
      )}

      {/* MOBILE GLYPHS TAB */}
      {isMobileViewport && mobileTab === 'glyphs' && (
        <PixelGlyphDrawer
          displayedGlyphList={displayedGlyphList}
          currentUnicode={currentUnicode}
          glyphSearchQuery={glyphSearchQuery}
          setGlyphSearchQuery={setGlyphSearchQuery}
          activeCategory={activeCategory}
          setActiveCategory={setActiveCategory}
          onSelectGlyphItem={(u) => {
            onSelectGlyphItem(u);
            setMobileTab('canvas');
          }}
          isLight={isLight}
          isMobile={true}
        />
      )}

      {/* MOBILE PRESETS TAB */}
      {isMobileViewport && mobileTab === 'presets' && (
        <PixelPresetsPanel
          preset={preset}
          onPresetSelect={handlePresetSelect}
          gridWidth={gridWidth}
          setGridWidth={setGridWidth}
          gridHeight={gridHeight}
          setGridHeight={setGridHeight}
          onRequestGridSizeChange={requestGridSizeChange}
          sizeResetNonce={sizeResetNonce}
          loadGlyphPixelGrid={loadGlyphPixelGrid}
          currentUnicode={currentUnicode}
          dotShape={dotShape}
          setDotShape={setDotShape}
          autoSaveGlyph={autoSaveGlyph}
          grid={grid}
          isLight={isLight}
          isMobile={true}
          onReturnToCanvas={onReturnToCanvas}
          showTrace={showTrace}
          setShowTrace={setShowTrace}
          traceSource={traceSource}
          setTraceSource={setTraceSource}
          traceChar={traceChar}
          setTraceChar={setTraceChar}
          traceFontFamily={traceFontFamily}
          setTraceFontFamily={setTraceFontFamily}
          traceImageSrc={traceImageSrc}
          setTraceImageSrc={setTraceImageSrc}
          onClearTraceImage={clearTraceImage}
          traceOpacity={traceOpacity}
          setTraceOpacity={setTraceOpacity}
          traceScale={traceScale}
          setTraceScale={setTraceScale}
          traceOffsetX={traceOffsetX}
          setTraceOffsetX={setTraceOffsetX}
          traceOffsetY={traceOffsetY}
          setTraceOffsetY={setTraceOffsetY}
          traceThreshold={traceThreshold}
          setTraceThreshold={setTraceThreshold}
          handleAutoBinarizeTrace={handleAutoBinarizeTrace}
          fileInputRef={fileInputRef}
          traceImageRef={traceImageRef}
          showGridLines={showGridLines}
          setShowGridLines={setShowGridLines}
          showSubdivisions={showSubdivisions}
          setShowSubdivisions={setShowSubdivisions}
          symmetryH={symmetryH}
          setSymmetryH={setSymmetryH}
          symmetryV={symmetryV}
          setSymmetryV={setSymmetryV}
          onShowToast={onShowToast}
        />
      )}

      {/* MOBILE EXPORT TAB */}
      {isMobileViewport && mobileTab === 'export' && (
        <PixelExportPanel
          previewText={previewText}
          setPreviewText={setPreviewText}
          handleExportFontFile={handleExportFontFile}
          exportFormat={exportFormat}
          setExportFormat={setExportFormat}
          isExporting={isExportingFont}
          exportProgress={exportProgress}
          onCancelExport={handleCancelExport}
          onOpenFullExportModal={hasOnOpenExportModal ? handleOpenFullExportModal : undefined}
          handleExportSpritesheet={handleExportSpritesheet}
          handleExportCHeader={handleExportCHeader}
          handleExportSinglePng={handleExportSinglePng}
          currentGlyph={currentGlyph}
          project={project}
          grid={grid}
          currentUnicode={currentUnicode}
          dotShape={dotShape}
          gridWidth={gridWidth}
          gridHeight={gridHeight}
          totalDrawnPixelGlyphs={totalDrawnPixelGlyphs}
          activePixelCount={activePixelCount}
          isLight={isLight}
          isMobile={true}
          pngScale={pngScale}
          onPngScaleChange={setPngScale}
        />
      )}

      {/* DESKTOP RIGHT PANEL */}
      {!isMobileViewport && (
        <PixelExportPanel
          previewText={previewText}
          setPreviewText={setPreviewText}
          handleExportFontFile={handleExportFontFile}
          exportFormat={exportFormat}
          setExportFormat={setExportFormat}
          isExporting={isExportingFont}
          exportProgress={exportProgress}
          onCancelExport={handleCancelExport}
          onOpenFullExportModal={hasOnOpenExportModal ? handleOpenFullExportModal : undefined}
          handleExportSpritesheet={handleExportSpritesheet}
          handleExportCHeader={handleExportCHeader}
          handleExportSinglePng={handleExportSinglePng}
          currentGlyph={currentGlyph}
          project={project}
          grid={grid}
          currentUnicode={currentUnicode}
          dotShape={dotShape}
          gridWidth={gridWidth}
          gridHeight={gridHeight}
          totalDrawnPixelGlyphs={totalDrawnPixelGlyphs}
          activePixelCount={activePixelCount}
          isLight={isLight}
          isMobile={false}
        />
      )}
    </div>
  );
};
