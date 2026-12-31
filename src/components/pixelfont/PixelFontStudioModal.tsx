import React, { useState, useRef, useCallback } from 'react';
import { useViewportWidth } from '../../utils/viewportLayout';
import { getThemeClasses } from '../../utils/theme';
import { ExportOutputFormat } from '../../utils/font';
import { PixelFontStudioModalProps } from './types';
import { usePixelGridState } from './hooks/usePixelGridState';
import { usePixelStudioKeyboard } from './hooks/usePixelStudioKeyboard';
import { useIsTopModal } from '../modals/ModalStackFrame';
import { ConfirmDialog } from '../modals/ConfirmDialog';
import { usePixelTrace } from './hooks/usePixelTrace';
import { usePixelDrawing } from './hooks/usePixelDrawing';
import { usePixelExport } from './hooks/usePixelExport';
import { usePixelGlyphList } from './hooks/usePixelGlyphList';
import { PixelPresetsPanel } from './PixelPresetsPanel';
import {
  PixelDesktopHeader,
  PixelMobileHeader,
  PixelMobileBottomNav,
  type PixelMobileTab,
} from './PixelStudioHeader';
import { PixelStudioWorkspace } from './PixelStudioWorkspace';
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

  const gridState = usePixelGridState({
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
    autoSaveGlyph,
    commitCurrentGlyphEdits,
    isCurrentGridDirty,
    requestGridSizeChange,
    pendingGridSizeChange,
    confirmGridSizeChange,
    cancelGridSizeChange,
    sizeResetNonce,
    loadGlyphPixelGrid,
    isCurrentGlyphLocked,
    isEditingIvs,
    notifyLocked,
  } = gridState;

  const traceState = usePixelTrace({
    currentGlyph,
    gridWidth,
    gridHeight,
    pushHistory,
    onShowToast,
  });

  const {
    showTrace,
    setShowTrace,
    showTracePanel,
    setShowTracePanel,
    setTraceChar,
    fileInputRef,
    handleImageUpload,
  } = traceState;

  const drawingState = usePixelDrawing({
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

  const { setTool, isDrawing, setHoverPos, commitCurrentStroke } = drawingState;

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

  const {
    displayedGlyphList,
    handleSelectGlyphItem,
    handlePrevGlyph,
    handleNextGlyph,
  } = usePixelGlyphList({
    project,
    activeCategory,
    glyphSearchQuery,
    currentUnicode,
    gridWidth,
    gridHeight,
    setCurrentUnicode,
    onSelectGlyph,
    commitCurrentGlyphEdits,
    loadGlyphPixelGrid,
    setTraceChar,
  });

  const exportState = usePixelExport({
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
            onExportOtf={() => exportState.handleExportFontFile('otf')}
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

        <PixelStudioWorkspace
          project={project}
          themeClasses={themeClasses}
          isLight={isLight}
          isMobileViewport={isMobileViewport}
          mobileTab={mobileTab}
          setMobileTab={setMobileTab}
          showGlyphDrawer={showGlyphDrawer}
          displayedGlyphList={displayedGlyphList}
          glyphSearchQuery={glyphSearchQuery}
          setGlyphSearchQuery={setGlyphSearchQuery}
          activeCategory={activeCategory}
          setActiveCategory={setActiveCategory}
          onSelectGlyphItem={handleSelectGlyphItem}
          canvasRef={canvasRef}
          onPointerLeaveCanvas={handlePointerLeaveCanvas}
          onReturnToCanvas={handleReturnToCanvas}
          previewText={previewText}
          setPreviewText={setPreviewText}
          pngScale={pngScale}
          setPngScale={setPngScale}
          exportFormat={exportFormat}
          setExportFormat={setExportFormat}
          hasOnOpenExportModal={Boolean(onOpenExportModal)}
          onShowToast={onShowToast}
          gridState={gridState}
          traceState={traceState}
          drawingState={drawingState}
          exportState={exportState}
        />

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
