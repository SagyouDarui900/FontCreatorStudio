import { useEffect, useCallback, useRef } from 'react';
import { useDialogFocusTrap } from '../modals/ModalStackFrame';
import type { RadicalStudioModalProps } from './types';
import {
  useRadicalStudioState,
  useRadicalOperations,
  useRadicalCanvas,
  RADICAL_MIN_ZOOM,
} from './index';
import { useRadicalStudioShortcuts } from './hooks/useRadicalStudioShortcuts';
import { useRadicalStudioCatalog } from './hooks/useRadicalStudioCatalog';

type RadicalStudioControllerParams = Omit<RadicalStudioModalProps, 'theme'>;

export function useRadicalStudioController({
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
}: RadicalStudioControllerParams) {
  const studioState = useRadicalStudioState({
    selectedChar,
    onShowToast,
    brushSettings,
    onBrushSettingsChange,
    gridSettings,
    onGridSettingsChange,
  });

  const {
    parts,
    setParts,
    selectedPartId,
    setSelectedPartId,
    activePart,
    selectedFontStyle,
    setIsLoadingPreset,
    setIsImportingAll,
    isLicenseModalOpen,
    setIsLicenseModalOpen,
    toolMode,
    setToolMode,
    brushWidth,
    brushStyle,
    pressureSensitivity,
    pressureCurve,
    smoothingIntensity,
    autoSmoothBrush,
    smoothStrength,
    activePenPreset,
    isStraightMode,
    isAutoUnionMode,
    showPenShortcutsHelp,
    setShowPenShortcutsHelp,
    zoom,
    setZoom,
    pan,
    setPan,
    showGrid,
    activeCategory,
    searchQuery,
    activeSnapLines,
    setActiveSnapLines,
    isSnapEnabled,
    studioGridSize,
    batchCharsInput,
    selectedBatchChars,
    insertingPresetId,
    setInsertingPresetId,
    selectedContourId,
    setSelectedContourId,
    selectedNodeId,
    setSelectedNodeId,
    isSpacePressed,
    setIsSpacePressed,
    setUndoStack,
    setRedoStack,
    eraserMode,
    eraserRadius,
    isEraserStraightMode,
    linkAsComponent,
    insertPlacement,
    showExtractModal,
    setShowExtractModal,
    isFullscreen,
    setIsFullscreen,
    setLeftSidebarTab,
    notify,
    commitPartChange,
    handleUndo,
    handleRedo,
    pendingDeletePart,
    cancelDeletePart,
    flushSaveParts,
    initialLoadDone,
  } = studioState;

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

  const canvasState = useRadicalCanvas({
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
    canvasContainerRef,
    isMoveAllPart,
    setIsMoveAllPart,
    activeBrushPathRef,
    activePenContour,
    setActivePenContour,
    shapeStartPoint,
    cancelShapeCreation,
    handleUndoPartPenNode,
    handleResetPartPenContour,
    handleFinishPartPenContour,
  } = canvasState;

  const operations = useRadicalOperations({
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

  const {
    svgFileInputRef,
    jsonFileInputRef,
    handleDeleteSelectedNode,
    handleDeleteSelectedContour,
    handleUpgradeDefaultParts,
    handleClearCanvas,
    handleNudgePart,
  } = operations;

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

  return {
    studioState,
    canvasState,
    operations,
    dialogRef,
    deleteDialogRef,
    resetView,
    relatedKanjiList,
    filteredPresets,
    modifiedGlyphs,
    handleCloseStudio,
    handleOpenBundledFontsModal,
    handleCloseBundledFontsModal,
    handleOpenExtractModal,
    handleCloseExtractModal,
    handleCloseShortcutsHelp,
    handleClickImportSvg,
    handleClickImportJson,
  };
}
