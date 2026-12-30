import React, { useState, useRef, useMemo, useCallback } from 'react';
import { useViewportWidth } from '../../utils/viewportLayout';
import { getThemeClasses } from '../../utils/theme';
import { ExportOutputFormat } from '../../utils/font';
import { UNICODE_CATEGORIES, getCategoryCharList } from '../../data/unicodeTables';
import { PixelFontStudioModalProps } from './types';
import { usePixelGridState } from './hooks/usePixelGridState';
import { usePixelStudioKeyboard } from './hooks/usePixelStudioKeyboard';
import { useIsTopModal } from '../modals/ModalStackFrame';
import { ConfirmDialog } from '../modals/ConfirmDialog';
import { usePixelTrace } from './hooks/usePixelTrace';
import { usePixelDrawing } from './hooks/usePixelDrawing';
import { usePixelExport } from './hooks/usePixelExport';
import { PixelToolbar } from './PixelToolbar';
import { PixelGlyphDrawer } from './PixelGlyphDrawer';
import { PixelPresetsPanel } from './PixelPresetsPanel';
import { PixelExportPanel } from './PixelExportPanel';
import { PixelDrawingCanvas } from './PixelDrawingCanvas';
import {
  PixelDesktopHeader,
  PixelMobileHeader,
  PixelMobileBottomNav,
  type PixelMobileTab,
} from './PixelStudioHeader';
import {
  PixelTransformToolbar,
  PixelCanvasBottomBar,
} from './PixelCanvasToolbars';
import { PixelTraceSettingsPanel } from './PixelTraceSettingsPanel';
import {
  isValidCodePoint,
  charFromCodePoint,
  codePointFallbackLabel,
} from './pixelCodePoints';

export {
  isValidCodePoint,
  charFromCodePoint,
  codePointFallbackLabel,
};

export const PixelFontStudioModal: React.FC<PixelFontStudioModalProps> = ({
  project,
  setProject,
  isOpen,
  onClose,
  isLight,
  theme = isLight ? 'light' : 'dark',
  selectedUnicode,
  activeIvsKey = null,
  onSelectGlyph,
  onShowToast,
  commitHistory,
  commitProjectHistory,
  onOpenExportModal,
}) => {
  const themeClasses = getThemeClasses(theme);
  const viewportWidth = useViewportWidth();
  const isMobileViewport = viewportWidth < 768;
  const [glyphSearchQuery, setGlyphSearchQuery] = useState<string>('');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [showGlyphDrawer, setShowGlyphDrawer] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [mobileTab, setMobileTab] = useState<PixelMobileTab>('canvas');
  const [previewText, setPreviewText] = useState<string>('あいうえお ABC 123');
  const [pngScale, setPngScale] = useState<number>(8);
  const [exportFormat, setExportFormat] = useState<ExportOutputFormat>('otf');

  const handleReturnToCanvas = useCallback(() => setMobileTab('canvas'), []);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const {
    preset,
    gridWidth,
    setGridWidth,
    gridHeight,
    setGridHeight,
    currentUnicode,
    setCurrentUnicode,
    dotShape,
    setDotShape,
    mergeContours,
    setMergeContours,
    grid,
    setGrid,
    currentGridRef,
    history,
    historyIdx,
    currentGlyph,
    activePixelCount,
    totalDrawnPixelGlyphs,
    pushHistory,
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
    commitCurrentGlyphEdits,
    isCurrentGridDirty,
    requestGridSizeChange,
    pendingGridSizeChange,
    confirmGridSizeChange,
    cancelGridSizeChange,
    sizeResetNonce,
    handleRestoreVectorContours,
    loadGlyphPixelGrid,
    isCurrentGlyphLocked,
    isEditingIvs,
    notifyLocked,
  } = usePixelGridState({
    project,
    setProject,
    isOpen,
    selectedUnicode,
    activeIvsKey,
    onShowToast,
    commitHistory,
    commitProjectHistory,
  });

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
    handleImageUpload,
    clearTraceImage,
    handleAutoBinarizeTrace,
  } = usePixelTrace({
    currentGlyph,
    gridWidth,
    gridHeight,
    pushHistory,
    onShowToast,
  });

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
    setHoverPos,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel,
    commitCurrentStroke,
  } = usePixelDrawing({
    gridWidth,
    gridHeight,
    grid,
    setGrid,
    currentGridRef,
    pushHistory,
    canvasRef,
    isLocked: isCurrentGlyphLocked,
    onLockedAttempt: notifyLocked,
  });

  const handlePointerLeaveCanvas = useCallback(() => setHoverPos(null), [setHoverPos]);

  const isTopModal = useIsTopModal();

  // Dedicated Keyboard Shortcuts
  usePixelStudioKeyboard({
    isOpen,
    isTopModal,
    hasPendingGridSizeChange: Boolean(pendingGridSizeChange),
    isFullscreen,
    setIsFullscreen,
    isDrawing,
    commitCurrentStroke,
    handleUndo,
    handleRedo,
    handleShift,
    setTool,
    onClose,
  });

  // Project Glyphs & Categories
  const projectGlyphUnicodes = useMemo(() => {
    return Object.keys(project.glyphs)
      .map((k) => parseInt(k, 10))
      .sort((a, b) => a - b);
  }, [project.glyphs]);

  const displayedGlyphList = useMemo(() => {
    let pool: { unicode: number; char: string; hasData: boolean }[] = [];

    if (activeCategory === 'all') {
      pool = projectGlyphUnicodes.map((u) => {
        const g = project.glyphs[u];
        const hasData = Boolean(
          (g?.pixelData && g.pixelData.data.some((d) => d === 1)) || (g?.contours && g.contours.length > 0)
        );
        return {
          unicode: u,
          char: g?.char || (u ? charFromCodePoint(u) : ''),
          hasData,
        };
      });

      if (pool.length === 0) {
        const defaultCat = UNICODE_CATEGORIES.find((c) => c.id === 'hiragana');
        if (defaultCat) {
          pool = getCategoryCharList(defaultCat).map((item) => {
            const g = project.glyphs[item.code];
            const hasData = Boolean(
              (g?.pixelData && g.pixelData.data.some((d) => d === 1)) || (g?.contours && g.contours.length > 0)
            );
            return {
              unicode: item.code,
              char: item.char,
              hasData,
            };
          });
        }
      }
    } else if (activeCategory === 'drawn') {
      pool = projectGlyphUnicodes
        .filter((u) => {
          const g = project.glyphs[u];
          return Boolean(
            (g?.pixelData && g.pixelData.data.some((d) => d === 1)) || (g?.contours && g.contours.length > 0)
          );
        })
        .map((u) => ({
          unicode: u,
          char: project.glyphs[u]?.char || charFromCodePoint(u),
          hasData: true,
        }));
    } else {
      const targetCatId = activeCategory === 'basic_latin' ? 'basic_latin_alnum' : activeCategory;
      const cat = UNICODE_CATEGORIES.find((c) => c.id === targetCatId || c.id === activeCategory);
      if (cat) {
        const charItems = getCategoryCharList(cat);
        pool = charItems.map((item) => {
          const u = item.code;
          const g = project.glyphs[u];
          const hasData = Boolean(
            (g?.pixelData && g.pixelData.data.some((d) => d === 1)) || (g?.contours && g.contours.length > 0)
          );
          return {
            unicode: u,
            char: item.char,
            hasData,
          };
        });
      }
    }

    if (glyphSearchQuery.trim()) {
      const query = glyphSearchQuery.trim().toLowerCase();
      pool = pool.filter((item) => {
        const hex = item.unicode.toString(16).toLowerCase();
        const hexPadded = hex.padStart(4, '0');
        return (
          item.char.toLowerCase().includes(query) ||
          hex.includes(query) ||
          hexPadded.includes(query) ||
          `u+${hex}`.includes(query) ||
          `u+${hexPadded}`.includes(query) ||
          `0x${hex}`.includes(query) ||
          `0x${hexPadded}`.includes(query)
        );
      });
    }

    return pool;
  }, [projectGlyphUnicodes, project.glyphs, activeCategory, glyphSearchQuery]);

  const handleSelectGlyphItem = (unicode: number) => {
    // Save only when the current glyph has unsaved edits. Switching
    // glyphs must not rewrite the stored pixelData or mark the project
    // as a pixel font project.
    commitCurrentGlyphEdits();
    setCurrentUnicode(unicode);
    onSelectGlyph?.(unicode);
    loadGlyphPixelGrid(unicode, gridWidth, gridHeight);
    const g = project.glyphs[unicode];
    const ch = g?.char || (unicode ? charFromCodePoint(unicode) : '');
    if (ch) {
      setTraceChar(ch);
    }
  };

  const handlePrevGlyph = () => {
    const list = displayedGlyphList.length > 0 ? displayedGlyphList.map((i) => i.unicode) : projectGlyphUnicodes;
    const idx = list.indexOf(currentUnicode);
    if (idx > 0) {
      handleSelectGlyphItem(list[idx - 1]);
    } else if (idx === -1 && list.length > 0) {
      handleSelectGlyphItem(list[0]);
    }
  };

  const handleNextGlyph = () => {
    const list = displayedGlyphList.length > 0 ? displayedGlyphList.map((i) => i.unicode) : projectGlyphUnicodes;
    const idx = list.indexOf(currentUnicode);
    if (idx >= 0 && idx < list.length - 1) {
      handleSelectGlyphItem(list[idx + 1]);
    } else if (idx === -1 && list.length > 0) {
      handleSelectGlyphItem(list[0]);
    }
  };

  const {
    isExportingFont,
    exportProgress,
    handleCancelExport,
    handleOpenFullExportModal,
    handleExportFontFile,
    handleExportSinglePng,
    handleExportSpritesheet,
    handleExportCHeader,
  } = usePixelExport({
    isOpen,
    project,
    grid,
    currentGridRef,
    gridWidth,
    gridHeight,
    currentUnicode,
    currentGlyph,
    dotShape,
    mergeContours,
    activeIvsKey,
    isEditingIvs,
    isCurrentGridDirty,
    commitCurrentGlyphEdits,
    onOpenExportModal,
    onShowToast,
    pngScale,
    exportFormat,
  });

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ピクセルフォント"
      className="fixed inset-0 z-[60] flex flex-col sm:items-center sm:justify-center p-0 sm:p-4 bg-black/75 pointer-events-auto"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onMouseMove={(e) => e.stopPropagation()}
      onMouseUp={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div
        className={`w-full ${
          isFullscreen
            ? 'h-[100dvh] max-h-none rounded-none border-0'
            : 'sm:max-w-7xl h-[100dvh] sm:h-[92dvh] sm:max-h-[92dvh] rounded-none border-0 sm:border'
        } flex flex-col overflow-hidden select-none ${themeClasses.modalBg} ${themeClasses.border}`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleImageUpload}
          className="hidden"
        />

        {/* DESKTOP TOP HEADER */}
        {!isMobileViewport && (
          <PixelDesktopHeader
            themeClasses={themeClasses}
            isLight={isLight}
            currentGlyphChar={currentGlyph.char}
            currentUnicode={currentUnicode}
            gridWidth={gridWidth}
            gridHeight={gridHeight}
            activePixelCount={activePixelCount}
            totalDrawnPixelGlyphs={totalDrawnPixelGlyphs}
            showGlyphDrawer={showGlyphDrawer}
            onToggleGlyphDrawer={() => setShowGlyphDrawer(!showGlyphDrawer)}
            showTracePanel={showTracePanel}
            onToggleTracePanel={() => {
              setShowTracePanel((prev) => {
                const next = !prev;
                if (next && !showTrace) setShowTrace(true);
                return next;
              });
            }}
            onExportOtf={() => handleExportFontFile('otf')}
            onPrevGlyph={handlePrevGlyph}
            onNextGlyph={handleNextGlyph}
            isFullscreen={isFullscreen}
            onToggleFullscreen={() => setIsFullscreen(!isFullscreen)}
            onClose={onClose}
          />
        )}

        {/* MOBILE TOP HEADER */}
        {isMobileViewport && (
          <PixelMobileHeader
            themeClasses={themeClasses}
            currentGlyphChar={currentGlyph.char}
            currentUnicode={currentUnicode}
            isCurrentGlyphLocked={isCurrentGlyphLocked}
            historyIdx={historyIdx}
            historyLength={history.length}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onPrevGlyph={handlePrevGlyph}
            onNextGlyph={handleNextGlyph}
            onOpenGlyphsTab={() => setMobileTab('glyphs')}
            onClose={onClose}
          />
        )}

        {/* DESKTOP RESOLUTION PRESET BAR */}
        {!isMobileViewport && (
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
          isMobile={false}
          onShowToast={onShowToast}
        />
        )}

        {/* MAIN WORKSPACE AREA */}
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
              onSelectGlyphItem={handleSelectGlyphItem}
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
              onPointerLeave={handlePointerLeaveCanvas}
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
                handleSelectGlyphItem(u);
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
              onReturnToCanvas={handleReturnToCanvas}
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
              onOpenFullExportModal={onOpenExportModal ? handleOpenFullExportModal : undefined}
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
            onOpenFullExportModal={onOpenExportModal ? handleOpenFullExportModal : undefined}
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

        {/* MOBILE BOTTOM NAVIGATION BAR */}
        {isMobileViewport && (
          <PixelMobileBottomNav
            themeClasses={themeClasses}
            mobileTab={mobileTab}
            onSelectTab={setMobileTab}
            totalDrawnPixelGlyphs={totalDrawnPixelGlyphs}
          />
        )}
      </div>
      {pendingGridSizeChange && (
        <ConfirmDialog
          title="グリッドサイズの変更"
          message={`グリッドサイズを ${pendingGridSizeChange.width}×${pendingGridSizeChange.height} に変更しますか？変更前の内容は Undo 履歴に残ります。`}
          confirmLabel="変更する"
          theme={theme}
          onConfirm={confirmGridSizeChange}
          onCancel={cancelGridSizeChange}
        />
      )}
    </div>
  );
};

export default PixelFontStudioModal;
