import React, { useEffect, useCallback, useMemo, useRef, useState } from 'react';
import { useDialogFocusTrap } from './modals/ModalStackFrame';
import {
  X,
  Shapes,
  Sliders,
  Download,
  Upload,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { BundledFontsModal } from './BundledFontsModal';
import { GlyphData } from '../types';
import { contoursToSvgPath } from '../utils/path';
import { isLightTheme, getThemeClasses } from '../utils/theme';
import { INITIAL_STUDIO_RADICAL_DEFS } from '../utils/radicalExtractor';
import {
  getStudioRadicalPresets,
  loadStudioRadicalPresets,
  RadicalStudioModalProps,
  KANJI_PRESETS_BY_CATEGORY,
} from './radicalStudio/types';
import {
  getRadicalKanjiDatabase,
  isKangxiRadicalDatabaseLoaded,
  loadKangxiRadicalDatabase,
} from '../data/kanjiRadicalDatabase';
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

  // Related Kanji list whose primary radical is the current radical,
  // for the watermark tracing guide picker
  const activePartId = activePart?.id ?? '';
  const activePartName = activePart?.name ?? '';
  const activePartChar = activePart?.char ?? '';
  const activePartCategory = activePart?.category;

  const [kangxiDbLoaded, setKangxiDbLoaded] = useState<boolean>(() => isKangxiRadicalDatabaseLoaded());

  useEffect(() => {
    if (!isOpen || kangxiDbLoaded) return;
    let cancelled = false;
    void Promise.all([loadKangxiRadicalDatabase(), loadStudioRadicalPresets()])
      .then(() => {
        if (!cancelled) setKangxiDbLoaded(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen, kangxiDbLoaded]);

  const relatedKanjiList = useMemo(() => {
    if (!activePartId && !activePartName) return ['休', '体', '保', '信', '作', '使', '個', '倍', '値', '倶'];

    const matchEntry = kangxiDbLoaded
      ? getRadicalKanjiDatabase().find(
          (r) =>
            (activePartName && (activePartName.includes(r.name) || r.name.includes(activePartName))) ||
            (activePartChar && r.char === activePartChar) ||
            r.id === activePartId
        )
      : undefined;

    if (matchEntry && matchEntry.kanjiList.length > 0) {
      return matchEntry.kanjiList;
    }

    const categoryPresets = (activePartCategory ? KANJI_PRESETS_BY_CATEGORY[activePartCategory] : null) || KANJI_PRESETS_BY_CATEGORY.other;
    const projectChars = (Object.values(project.glyphs || {}) as GlyphData[]).map((g) => g.char);
    const combined = Array.from(new Set([...categoryPresets, ...projectChars])).filter(Boolean);
    return combined.length > 0 ? combined.slice(0, 20) : ['休', '体', '保', '信', '作', '使', '個', '倍'];
  }, [kangxiDbLoaded, activePartId, activePartName, activePartChar, activePartCategory, project.glyphs]);

  // Global Keyboard Shortcuts within Studio Modal
  const shortcutsRef = useRef({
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
  shortcutsRef.current = {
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
  };

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      const {
        activePenContour: penContour,
        isShapeDragging,
        cancelShapeCreation: cancelShape,
        selectedNodeId: nodeId,
        selectedContourId: contourId,
        handleUndo: undo,
        handleRedo: redo,
        handleUndoPartPenNode: undoPenNode,
        handleResetPartPenContour: resetPenContour,
        handleFinishPartPenContour: finishPenContour,
        handleDeleteSelectedNode: deleteSelectedNode,
        handleDeleteSelectedContour: deleteSelectedContour,
        handleClearCanvas: clearCanvas,
        flushSaveParts: savePartsNow,
        handleNudgePart: nudgePart,
        setIsMoveAllPart: setMoveAllPart,
        isMoveAllPart: moveAllPart,
        handleCloseStudio: closeStudio,
        setIsSpacePressed: setSpacePressed,
        setToolMode: changeToolMode,
        setSelectedContourId: selectContourId,
        setSelectedNodeId: selectNodeId,
        notify: showNotice,
        pendingDeletePart: pendingDelete,
        cancelDeletePart: cancelPendingDelete,
        showPenShortcutsHelp: penHelpOpen,
        showExtractModal: extractModalOpen,
        isLicenseModalOpen: licenseModalOpen,
        isFullscreen: fullscreen,
        setIsFullscreen: setFullscreen,
      } = shortcutsRef.current;

      if (penHelpOpen || extractModalOpen || licenseModalOpen) return;

      const target = e.target as HTMLElement;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      // Undo / Redo
      const isZ = e.code === 'KeyZ' || e.key === 'z' || e.key === 'Z';
      const isY = e.code === 'KeyY' || e.key === 'y' || e.key === 'Y';
      if ((e.ctrlKey || e.metaKey) && !e.altKey && isZ) {
        e.preventDefault();
        if (e.shiftKey) {
          redo();
        } else if (penContour && penContour.nodes.length > 0) {
          undoPenNode();
        } else {
          undo();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && isY) {
        e.preventDefault();
        redo();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'KeyA' || e.key === 'a' || e.key === 'A')) {
        e.preventDefault();
        setMoveAllPart(true);
        selectContourId(null);
        selectNodeId(null);
        showNotice('部首の全ストロークを選択しました（全体移動可能）', 'info');
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'KeyS' || e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        void savePartsNow(true).then(() => {
          showNotice('カスタムパーツを保存しました', 'success');
        });
        return;
      }

      if (e.code === 'Space' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        let dx = 0;
        let dy = 0;
        if (e.key === 'ArrowLeft') dx = -step;
        if (e.key === 'ArrowRight') dx = step;
        if (e.key === 'ArrowUp') dy = -step;
        if (e.key === 'ArrowDown') dy = step;

        nudgePart(dx, dy);
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.code === 'KeyV' || e.key === 'v' || e.key === 'V') {
          e.preventDefault();
          changeToolMode('select');
        } else if (e.code === 'KeyP' || e.key === 'p' || e.key === 'P') {
          e.preventDefault();
          changeToolMode('pen');
        } else if (e.code === 'KeyB' || e.key === 'b' || e.key === 'B') {
          e.preventDefault();
          changeToolMode('brush');
        } else if (e.code === 'KeyE' || e.key === 'e' || e.key === 'E') {
          e.preventDefault();
          changeToolMode('eraser');
        } else if (e.code === 'KeyH' || e.key === 'h' || e.key === 'H') {
          e.preventDefault();
          changeToolMode('hand');
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          if (penContour) {
            undoPenNode();
          } else if (nodeId) {
            deleteSelectedNode();
          } else if (contourId) {
            deleteSelectedContour();
          } else if (moveAllPart) {
            clearCanvas();
            setMoveAllPart(false);
          }
        } else if (e.key === 'Enter') {
          if (penContour) {
            e.preventDefault();
            if (penContour.nodes.length >= 3) {
              finishPenContour(true);
            } else if (penContour.nodes.length === 2) {
              showNotice('パスを閉じるには3点以上が必要です（開いた線は「線で確定」を使用してください）', 'info');
            }
          }
        } else if (e.code === 'KeyF' || e.key === 'f' || e.key === 'F') {
          if (!e.repeat) {
            e.preventDefault();
            setFullscreen((prev) => !prev);
          }
        } else if (e.key === 'Escape') {
          e.preventDefault();
          if (pendingDelete) {
            cancelPendingDelete();
          } else if (isShapeDragging) {
            cancelShape();
          } else if (penContour) {
            resetPenContour();
          } else if (nodeId || contourId || moveAllPart) {
            selectNodeId(null);
            selectContourId(null);
            setMoveAllPart(false);
          } else if (fullscreen) {
            setFullscreen(false);
          } else {
            closeStudio();
          }
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        shortcutsRef.current.setIsSpacePressed(false);
      }
    };

    const handleWindowBlur = () => {
      shortcutsRef.current.setIsSpacePressed(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [isOpen]);

  const handleClickImportSvg = useCallback(() => {
    svgFileInputRef.current?.click();
  }, [svgFileInputRef]);

  const hasUpgradedDefaultsRef = useRef(false);

  useEffect(() => {
    if (!isOpen || !initialLoadDone || hasUpgradedDefaultsRef.current) return;
    hasUpgradedDefaultsRef.current = true;

    const hasLowQualityDefaults = parts.some((p) => {
      if (typeof p.updatedAt === 'number' && p.updatedAt > 0) return false;
      const isInitialPart = INITIAL_STUDIO_RADICAL_DEFS.some(
        (d) => p.name === d.name || p.id === d.id
      );
      if (!isInitialPart || !p.contours || p.contours.length === 0) return false;
      const totalNodes = p.contours.reduce((acc, c) => acc + (c.nodes?.length || 0), 0);
      const hasSmooth = p.contours.some((c) =>
        c.nodes?.some((n) => n.type === 'smooth' && (n.handleIn || n.handleOut))
      );
      return totalNodes < 30 || !hasSmooth;
    });

    if (!hasLowQualityDefaults) return;

    // Defer heavy font vectorization until after the modal finishes opening and painting.
    const runUpgrade = () => {
      void handleUpgradeDefaultParts(selectedFontStyle, true);
    };
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      const idleId = window.requestIdleCallback(runUpgrade, { timeout: 1500 });
      return () => window.cancelIdleCallback(idleId);
    }
    const timer = setTimeout(runUpgrade, 800);
    return () => clearTimeout(timer);
  }, [isOpen, initialLoadDone, parts, selectedFontStyle, handleUpgradeDefaultParts]);

  const filteredPresets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const rawQ = searchQuery.trim();
    const presets = kangxiDbLoaded ? getStudioRadicalPresets() : getStudioRadicalPresets();
    return presets.filter((radical) => {
      const matchesCat = activeCategory === 'all' || radical.category === activeCategory;
      const matchesSearch =
        q === '' ||
        radical.name.toLowerCase().includes(q) ||
        (radical.char && radical.char.includes(rawQ)) ||
        (radical.description && radical.description.toLowerCase().includes(q));
      return matchesCat && matchesSearch;
    });
  }, [kangxiDbLoaded, activeCategory, searchQuery]);

  const modifiedGlyphs = useMemo(() => {
    if (!showExtractModal) return [];
    return (Object.values(project?.glyphs || {}) as GlyphData[]).filter(
      (g) => g && g.contours && g.contours.length > 0
    );
  }, [showExtractModal, project?.glyphs]);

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
        {/* MODAL TOP HEADER */}
        <div
          className={`px-3.5 sm:px-5 py-2.5 pt-[calc(0.625rem+env(safe-area-inset-top,0px))] sm:py-2.5 border-b flex items-center justify-between shrink-0 gap-2 ${themeClasses.headerBg} ${themeClasses.border}`}
        >
          <div className="flex items-center space-x-2.5 min-w-0">
            <div className="min-w-0">
              <div className="flex items-center space-x-2">
                <h2 className="text-sm sm:text-base font-bold tracking-wide truncate">
                  部首スタジオ
                </h2>
                <span className={`text-xs font-mono font-medium truncate shrink-0 ${themeClasses.textMuted}`}>
                  パーツ数 {parts.length}
                </span>
              </div>
              <p className={`text-[11px] truncate hidden md:block ${themeClasses.textMuted}`}>
                偏旁・冠脚・筆画を設計し、漢字や文字へワンクリック合成
              </p>
            </div>
          </div>

          <div className="hidden md:flex items-center space-x-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsLeftSidebarOpen(!isLeftSidebarOpen)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer ${
                isLeftSidebarOpen
                  ? themeClasses.activeTool
                  : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
              }`}
              title={isLeftSidebarOpen ? 'ライブラリを収納' : 'ライブラリを展開'}
            >
              <Shapes className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">ライブラリ</span>
            </button>

            <button
              type="button"
              onClick={() => setIsRightSidebarOpen(!isRightSidebarOpen)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer ${
                isRightSidebarOpen
                  ? themeClasses.activeTool
                  : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
              }`}
              title={isRightSidebarOpen ? '詳細パネルを収納' : '詳細パネルを展開'}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">詳細・変形</span>
            </button>
          </div>

          <div className="flex items-center space-x-1.5 shrink-0">
            <button
              type="button"
              onClick={handleExportLibraryJson}
              className={`min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-1.5 px-2 rounded-md border text-xs font-semibold flex items-center justify-center space-x-1 transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.activeToolHover}`}
              title="全パーツライブラリをJSONセーブデータとして書き出し"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">保存</span>
            </button>
            <button
              type="button"
              onClick={() => jsonFileInputRef.current?.click()}
              className={`min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 p-1.5 px-2 rounded-md border text-xs font-semibold flex items-center justify-center space-x-1 transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.activeToolHover}`}
              title="JSONセーブデータからパーツライブラリを読み込み"
            >
              <Upload className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">読込</span>
            </button>

            <button
              type="button"
              onClick={() => setIsFullscreen(!isFullscreen)}
              className={`hidden sm:flex p-1.5 px-2.5 rounded-md border text-xs font-semibold items-center space-x-1 transition-colors cursor-pointer ${
                isFullscreen
                  ? themeClasses.activeTool
                  : `${themeClasses.cardBg} ${themeClasses.activeToolHover}`
              }`}
              title={isFullscreen ? '通常表示に戻す' : '工房を全画面で広々と使う'}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">縮小</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">全画面</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleCloseStudio}
              aria-label="工房を閉じる"
              className={`p-1.5 min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
              title="工房を閉じる"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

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
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4"
          onClick={cancelDeletePart}
        >
          <div
            ref={deleteDialogRef}
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-xs rounded-xl border p-4 ${themeClasses.modalBg} ${themeClasses.border}`}
            role="alertdialog"
            aria-modal="true"
            aria-label="パーツの削除確認"
          >
            <p className="text-sm font-bold">「{pendingDeletePart.name}」を削除しますか？</p>
            <p className={`mt-1 text-xs ${themeClasses.textMuted}`}>
              削除後はトーストの「取り消す」ボタンで復元できます。
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={cancelDeletePart}
                className={`min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
              >
                キャンセル
              </button>
              <button
                type="button"
                onClick={confirmDeletePart}
                className="min-h-[44px] sm:min-h-0 px-3 py-1.5 rounded-lg bg-rose-700 text-white text-xs font-bold hover:bg-rose-800 cursor-pointer"
              >
                削除する
              </button>
            </div>
          </div>
        </div>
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
