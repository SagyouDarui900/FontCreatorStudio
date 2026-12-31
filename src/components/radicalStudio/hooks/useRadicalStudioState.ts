import { useState, useMemo, useCallback } from 'react';
import {
  PartCategory,
  ToolMode,
  RadicalPlacement,
  GridSettings,
} from '../../../types';
import { useViewportWidth } from '../../../utils/viewportLayout';
import {
  RADICAL_FONT_OPTIONS,
  FontStyleOption,
} from '../../../utils/radicalExtractor';
import type { ToastAction } from '../../../components/Toast';
import {
  RadicalStudioBrushSettings,
  RadicalStudioBrushSettingsChangeHandlers,
  RadicalStudioGridSettingsChangeHandlers,
} from '../types';
import { MobileSheetTab, MobileSheetSnap } from '../RadicalMobileDrawer';
import { useCustomPartsSync } from './state/useCustomPartsSync';
import { useStudioSharedSettings } from './state/useStudioSharedSettings';
import { usePartCrudAndHistory } from './state/usePartCrudAndHistory';

interface UseRadicalStudioStateProps {
  selectedChar: string;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error', action?: ToastAction) => void;
  // Shared brush settings from the main canvas (M1). When provided, the
  // studio uses these values instead of its own defaults and reports
  // brush changes back through onBrushSettingsChange.
  brushSettings?: RadicalStudioBrushSettings;
  onBrushSettingsChange?: RadicalStudioBrushSettingsChangeHandlers;
  // Shared grid/guide settings from the main canvas (M22). Same
  // pair rule as the brush settings: both must be present for sharing
  // to apply, otherwise the studio uses its own local state.
  gridSettings?: GridSettings;
  onGridSettingsChange?: RadicalStudioGridSettingsChangeHandlers;
}

export function useRadicalStudioState({
  selectedChar,
  onShowToast,
  brushSettings,
  onBrushSettingsChange,
  gridSettings,
  onGridSettingsChange,
}: UseRadicalStudioStateProps) {
  // Notification helper
  const notify = useCallback(
    (text: string, type: 'success' | 'info' | 'warning' | 'error' = 'info', action?: ToastAction) => {
      onShowToast?.(text, type, action);
    },
    [onShowToast]
  );

  const {
    parts,
    setParts,
    selectedPartId,
    setSelectedPartId,
    partsRef,
    selectedPartIdRef,
    deletedPartsMapRef,
    flushSaveParts,
    initialLoadDone,
  } = useCustomPartsSync(notify);

  const activePart = useMemo(() => {
    const found = parts.find((p) => p && p.id === selectedPartId) || parts[0] || null;
    if (!found) return null;
    if (Array.isArray(found.contours)) return found;
    return {
      ...found,
      contours: [],
    };
  }, [parts, selectedPartId]);

  const hasActiveContours = Boolean(activePart && activePart.contours && activePart.contours.length > 0);

  // Tabs & Search
  const [leftSidebarTab, setLeftSidebarTab] = useState<'presets' | 'kanji_db' | 'custom'>('presets');
  const [activeCategory, setActiveCategory] = useState<PartCategory>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [kanjiDbCategory, setKanjiDbCategory] = useState<string>('all');
  const [kanjiDbSearch, setKanjiDbSearch] = useState<string>('');
  const [selectedRadicalDbId, setSelectedRadicalDbId] = useState<string>('kangxi_9');
  const [selectedFontStyle, setSelectedFontStyle] = useState<FontStyleOption>(RADICAL_FONT_OPTIONS[0]);
  const [isLoadingPreset, setIsLoadingPreset] = useState<boolean>(false);
  const [isImportingAll, setIsImportingAll] = useState<boolean>(false);
  const [isLicenseModalOpen, setIsLicenseModalOpen] = useState<boolean>(false);

  // Editor Tools & Viewport
  const [toolMode, setToolMode] = useState<ToolMode>('select');
  const shared = useStudioSharedSettings({
    brushSettings,
    onBrushSettingsChange,
    gridSettings,
    onGridSettingsChange,
  });

  const [isStraightMode, setIsStraightMode] = useState<boolean>(false);
  const [showPenShortcutsHelp, setShowPenShortcutsHelp] = useState<boolean>(false);
  const [zoom, setZoom] = useState<number>(0.55);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 200, y: 140 });
  const [isWireframeMode, setIsWireframeMode] = useState<boolean>(false);

  // Watermark
  const [showWatermark, setShowWatermark] = useState<boolean>(true);
  const [watermarkChar, setWatermarkChar] = useState<string>(selectedChar || '休');
  const [watermarkOpacity, setWatermarkOpacity] = useState<number>(0.18);
  const [watermarkScale, setWatermarkScale] = useState<number>(1.0);
  const [showWatermarkPicker, setShowWatermarkPicker] = useState<boolean>(false);
  const [activeSnapLines, setActiveSnapLines] = useState<{ x: number | null; y: number | null }>({ x: null, y: null });

  // Batch insertion states
  const [insertMode, setInsertMode] = useState<'single' | 'batch'>('single');
  const [batchCharsInput, setBatchCharsInput] = useState<string>('');
  const [selectedBatchChars, setSelectedBatchChars] = useState<string[]>([]);
  const [insertingPresetId, setInsertingPresetId] = useState<string | null>(null);

  // Active Drawing / Selection
  const [selectedContourId, setSelectedContourId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [isSpacePressed, setIsSpacePressed] = useState<boolean>(false);

  // Eraser tool settings
  const [eraserMode, setEraserMode] = useState<'stroke' | 'cut' | 'node'>('stroke');
  const [eraserRadius, setEraserRadius] = useState<number>(24);
  const [isEraserStraightMode, setIsEraserStraightMode] = useState<boolean>(false);

  // Insertion & Extraction
  const [linkAsComponent, setLinkAsComponent] = useState<boolean>(false);
  const [insertPlacement, setInsertPlacement] = useState<RadicalPlacement>('original');
  const [showExtractModal, setShowExtractModal] = useState<boolean>(false);
  const [extractSearch, setExtractSearch] = useState<string>('');

  // UI Panels
  const viewportWidth = useViewportWidth();
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isLeftSidebarOpen, setIsLeftSidebarOpen] = useState<boolean>(() => viewportWidth >= 1024);
  const [isRightSidebarOpen, setIsRightSidebarOpen] = useState<boolean>(() => viewportWidth >= 1024);
  const [rightTab, setRightTab] = useState<'transform' | 'compose'>('transform');
  const [mobileSheetSnap, setMobileSheetSnap] = useState<MobileSheetSnap>('peek');
  const [mobileSheetTab, setMobileSheetTab] = useState<MobileSheetTab>('radicals');

  const partCrud = usePartCrudAndHistory({
    activePart,
    selectedPartId,
    setParts,
    setSelectedPartId,
    partsRef,
    selectedPartIdRef,
    deletedPartsMapRef,
    setSelectedContourId,
    setSelectedNodeId,
    notify,
  });

  // NOTE (L19): the magnetic guide & grid snapping helper used to be
  // duplicated here and in useRadicalCanvas. The copy here was unused
  // (no caller), so it was deleted; useRadicalCanvas owns the single
  // implementation (snapStudioPointToGuides).

  return {
    parts,
    setParts,
    selectedPartId,
    setSelectedPartId,
    activePart,
    hasActiveContours,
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
    brushWidth: shared.brushWidth,
    setBrushWidth: shared.setBrushWidth,
    brushStyle: shared.brushStyle,
    setBrushStyle: shared.setBrushStyle,
    pressureSensitivity: shared.pressureSensitivity,
    setPressureSensitivity: shared.setPressureSensitivity,
    pressureCurve: shared.pressureCurve,
    setPressureCurve: shared.setPressureCurve,
    smoothingIntensity: shared.smoothingIntensity,
    setSmoothingIntensity: shared.setSmoothingIntensity,
    autoSmoothBrush: shared.autoSmoothBrush,
    setAutoSmoothBrush: shared.setAutoSmoothBrush,
    smoothStrength: shared.smoothStrength,
    setSmoothStrength: shared.setSmoothStrength,
    smoothPreserveCorners: shared.smoothPreserveCorners,
    setSmoothPreserveCorners: shared.setSmoothPreserveCorners,
    activePenPreset: shared.activePenPreset,
    setActivePenPreset: shared.setActivePenPreset,
    penPresets: shared.penPresets,
    isStraightMode,
    setIsStraightMode,
    isAutoUnionMode: shared.isAutoUnionMode,
    setIsAutoUnionMode: shared.setIsAutoUnionMode,
    showPenShortcutsHelp,
    setShowPenShortcutsHelp,
    zoom,
    setZoom,
    pan,
    setPan,
    showGrid: shared.showGrid,
    setShowGrid: shared.setShowGrid,
    showKanjiGuides: shared.showKanjiGuides,
    setShowKanjiGuides: shared.setShowKanjiGuides,
    isWireframeMode,
    setIsWireframeMode,
    showNineBoxes: shared.showNineBoxes,
    setShowNineBoxes: shared.setShowNineBoxes,
    showMetrics: shared.showMetrics,
    setShowMetrics: shared.setShowMetrics,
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
    isSnapEnabled: shared.isSnapEnabled,
    setIsSnapEnabled: shared.setIsSnapEnabled,
    studioGridSize: shared.studioGridSize,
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
    undoStack: partCrud.undoStack,
    setUndoStack: partCrud.setUndoStack,
    redoStack: partCrud.redoStack,
    setRedoStack: partCrud.setRedoStack,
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
    extractSearch,
    setExtractSearch,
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
    isMobileViewport: viewportWidth < 768,
    notify,
    commitPartChange: partCrud.commitPartChange,
    handleUndo: partCrud.handleUndo,
    handleRedo: partCrud.handleRedo,
    handleCreateNewPart: partCrud.handleCreateNewPart,
    handleDuplicatePart: partCrud.handleDuplicatePart,
    handleDeletePart: partCrud.handleDeletePart,
    pendingDeletePart: partCrud.pendingDeletePart,
    confirmDeletePart: partCrud.confirmDeletePart,
    cancelDeletePart: partCrud.cancelDeletePart,
    flushSaveParts,
    initialLoadDone,
  };
}
