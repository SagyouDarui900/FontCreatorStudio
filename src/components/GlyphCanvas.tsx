/**
 * GlyphCanvas Component
 * State Ownership & Source of Truth:
 * - Contours: `props.contours` is the authoritative source of truth (controlled).
 *   `contoursRef.current` is synchronized via effects and commit handlers to eliminate stale closures.
 * - Outline Mode: `props.outlineOnly` is authoritative if provided.
 *   `internalOutlineOnly` acts as an uncontrolled fallback or local cache synchronized to storageKeys.
 * - Callbacks: `onChangeContours` and `onCommitHistory` are tracked via mutable refs to prevent stale closure bugs in long pointer sessions.
 */
import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  PathContour,
  Point,
  BrushStyle,
  SnapGuideLine,
  ToolMode,
} from '../types';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import { STORAGE_KEYS, getBooleanStorageItem, setBooleanStorageItem } from '../utils/storageKeys';

import {
  areGlyphCanvasPropsEqual,
  CANVAS_LONG_PRESS_MS,
  CANVAS_LONG_PRESS_CANCEL_PX,
  isLongPressMoveCancelled,
} from './canvas/glyphCanvasMemo';

export {
  CANVAS_LONG_PRESS_MS,
  CANVAS_LONG_PRESS_CANCEL_PX,
  isLongPressMoveCancelled,
};
import { CanvasSubToolbar } from './canvas/overlays/CanvasSubToolbar';
import { CanvasFloatingOverlays } from './canvas/overlays/CanvasFloatingOverlays';
import { CanvasStatusBar } from './canvas/overlays/CanvasStatusBar';
import { CanvasSvgStage } from './canvas/CanvasSvgStage';
import { CanvasContextMenu } from './canvas/CanvasContextMenu';
import {
  useContourTransforms,
  useCanvasViewport,
  isShapeToolMode,
  useTraceTransform,
  useCanvasLocalPrefs,
  useCanvasContourActions,
  useCanvasSimplifyAndAnchors,
  useCanvasSelectionSync,
} from './canvas/hooks';
import { useGlyphCanvasDragTools } from './canvas/hooks/useGlyphCanvasDragTools';
import { useGlyphCanvasInteractions } from './canvas/hooks/useGlyphCanvasInteractions';
import { useGlyphCanvasGuidesAndDrawing } from './canvas/hooks/useGlyphCanvasGuidesAndDrawing';

const NOOP_CHANGE_GRID_SETTINGS: React.Dispatch<React.SetStateAction<import('../types').GridSettings>> = () => {};

import { GlyphCanvasProps } from './canvas/glyphCanvasTypes';
import { setHoverCanvasPos } from './canvas/hoverStore';
import { getInkColors } from './canvas/glyphCanvasConstants';
import { resolveCanvasMetrics } from '../utils/font/constants';
import { getImmutableCompletedUnicodeSet, isGlyphCompleted } from '../utils/glyphCompletion';
import { resolveOverlayReferenceGlyph } from '../utils/glyphOverlay';
export type { GlyphCanvasProps };

export const GlyphCanvas: React.FC<GlyphCanvasProps> = React.memo(({
  contours,
  onChangeContours,
  draftLayers,
  onChangeDraftLayers,
  anchors,
  onChangeAnchors,
  advanceWidth,
  lsb,
  onChangeAdvanceWidth,
  onChangeLsb,
  toolMode,
  onSetToolMode,
  brushWidth,
  brushStyle = 'brush' as BrushStyle,
  onChangeBrushStyle,
  onChangeBrushWidth,
  onAdjustBrushSize,
  autoSmoothBrush: propAutoSmoothBrush,
  onChangeAutoSmoothBrush,
  smoothStrength: propSmoothStrength,
  onChangeSmoothStrength,
  smoothPreserveCorners: propSmoothPreserveCorners,
  onChangeSmoothPreserveCorners,
  autoUnionBrush: propAutoUnionBrush,
  onChangeAutoUnionBrush,
  onRegisterResetCanvasPrefs,
  pressureSensitivity = 'high' as 'high' | 'normal' | 'low' | 'off',
  onChangePressureSensitivity,
  pressureCurve,
  smoothingIntensity = 50,
  onChangeSmoothingIntensity,
  stabilizerStrength = 0,
  onChangeStabilizerStrength,
  traceSettings,
  onChangeTraceSettings,
  selectedUnicode,
  activeIvsKey = null,
  gridSettings,
  onChangeGridSettings,
  customGuidelines: customGuidelinesProp,
  onChangeCustomGuidelines,
  activeChar,
  onCommitHistory,
  onDiscardLastHistory,
  theme,
  // isLight / themeClasses are resolved values from useTheme, threaded
  // through AppMain (see glyphCanvasTypes.ts): deriving them here from
  // the raw theme ran window.matchMedia on every render while the theme
  // was 'system'. resolvedTheme is not destructured here; the memo
  // comparator below reads it from props.
  isLight,
  themeClasses,
  onSelectPrevGlyph,
  onSelectNextGlyph,
  onSelectPrevUncompletedGlyph,
  onSelectNextUncompletedGlyph,
  isGlyphLocked = false,
  onGenerateDakutenTarget,
  onDuplicateAsSmallKana,
  onOpenGlyphSynthesisModal,
  onCopySelectedContours,
  onPasteSelectedContours,
  hasClipboard = false,
  showSubToolbar: propShowSubToolbar,
  onToggleSubToolbar,
  onToggleZenMode,
  isZenMode = false,
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
  onOpenPenPresetsModal,
  activePenPreset,
  isAnyModalOpen = false,
  overlaySettings,
  project,
  onOpenGlyphCompareModal,
  onDisableGlyphCompare,
  outlineOnly: propOutlineOnly,
  onChangeOutlineOnly,
  onSelectionChange,
}) => {
  const onUndoRef = useRef(onUndo);
  onUndoRef.current = onUndo;
  const onRedoRef = useRef(onRedo);
  onRedoRef.current = onRedo;
  const onChangeContoursRef = useRef(onChangeContours);
  onChangeContoursRef.current = onChangeContours;
  const onCommitHistoryRef = useRef(onCommitHistory);
  onCommitHistoryRef.current = onCommitHistory;
  const onDiscardLastHistoryRef = useRef(onDiscardLastHistory);
  onDiscardLastHistoryRef.current = onDiscardLastHistory;
  const onChangeLsbRef = useRef(onChangeLsb);
  onChangeLsbRef.current = onChangeLsb;
  const onChangeAdvanceWidthRef = useRef(onChangeAdvanceWidth);
  onChangeAdvanceWidthRef.current = onChangeAdvanceWidth;

  const propsContoursRef = useRef<PathContour[]>(contours);
  propsContoursRef.current = contours;
  const contoursRef = useRef<PathContour[]>(contours);

  const { preferences } = useUserPreferences();

  // isLight / themeClasses come from props (resolvedTheme via AppMain);
  // see the prop comment in glyphCanvasTypes.ts.
  // When a custom accent color is enabled, apply it to canvas selection/pen highlights too.
  const customAccentColor = preferences.useCustomAccentColor
    ? preferences.customAccentColor?.trim()
    : '';
  const selectionColor = customAccentColor || themeClasses.selectionStroke || '#10b981';

  const { fill: inkFillColor } = useMemo(
    () =>
      getInkColors(theme, isLight, {
        fill: preferences.canvasGlyphFillColor,
        stroke: preferences.canvasGlyphStrokeColor,
      }),
    [theme, isLight, preferences.canvasGlyphFillColor, preferences.canvasGlyphStrokeColor]
  );

  const upm = project?.metadata?.unitsPerEm || 1000;

  // Local preferences hook
  const {
    penMode,
    setPenMode,
    spiroPointType,
    setSpiroPointType,
    showNodes,
    setShowNodes,
    nodeStyle,
    setNodeStyle,
    isOutlineMode,
    setOutlineOnly,
    showGuideAssist,
    handleToggleGuideAssist,
    showSubToolbar,
    handleToggleSubToolbar,
    showTouchLoupe,
    setShowTouchLoupe,
    autoSmoothBrush,
    setAutoSmoothBrush,
    autoUnionBrush,
    setAutoUnionBrush,
    autoResolveBrushOverlap,
    setAutoResolveBrushOverlap,
    smoothStrength,
    setSmoothStrength,
    smoothPreserveCorners,
    setSmoothPreserveCorners,
    resetCanvasLocalPrefs,
    palmRejectionMode,
    handleSetPalmRejectionMode,
    isMobileFocusMode,
    setIsMobileFocusMode,
    isMobileAuxMenuOpen,
    setIsMobileAuxMenuOpen,
    showMobilePartSheet,
    setShowMobilePartSheet,
    showMobileBrushSheet,
    setShowMobileBrushSheet,
    showMobileGuidesSheet,
    setShowMobileGuidesSheet,
  } = useCanvasLocalPrefs({
    propOutlineOnly,
    onChangeOutlineOnly,
    propAutoSmoothBrush,
    onChangeAutoSmoothBrush,
    propSmoothStrength,
    onChangeSmoothStrength,
    propSmoothPreserveCorners,
    onChangeSmoothPreserveCorners,
    propAutoUnionBrush,
    onChangeAutoUnionBrush,
    propShowSubToolbar,
    onToggleSubToolbar,
  });

  const completedGlyphCount = useMemo(
    () => getImmutableCompletedUnicodeSet(project?.glyphs).size,
    [project?.glyphs]
  );

  const compareOverlayInfo = useMemo(() => {
    if (!overlaySettings?.enabled || !project) {
      return { isRendered: false, isReferenceDrawn: false };
    }
    const refGlyph = resolveOverlayReferenceGlyph(overlaySettings, project);
    const isDrawn = Boolean(refGlyph && isGlyphCompleted(refGlyph));
    return { isRendered: isDrawn, isReferenceDrawn: isDrawn };
  }, [overlaySettings, project]);

  const effectiveIsAnyModalOpen = Boolean(
    isAnyModalOpen ||
      isMobileAuxMenuOpen ||
      showMobilePartSheet ||
      showMobileBrushSheet ||
      showMobileGuidesSheet
  );

  const lastNonTraceAdjustToolRef = useRef<ToolMode>(toolMode === 'trace_adjust' ? 'brush' : toolMode);
  if (toolMode !== 'trace_adjust') {
    lastNonTraceAdjustToolRef.current = toolMode;
  }

  const handleOpenGuidesSheet = useCallback(() => {
    setShowMobileGuidesSheet(true);
  }, [setShowMobileGuidesSheet]);

  // Zoom & Pan Viewport State
  // canvasGroupRef is defined before the viewport hook so zoom buttons and
  // fit/100% can commit any in-flight GPU gesture transform to the <g> first.
  const canvasGroupRef = useRef<SVGGElement | null>(null);

  const {
    containerRef,
    getContainerRectFast,
    invalidateContainerRect,
    zoom,
    setZoom,
    zoomRef,
    pan,
    setPan,
    panRef,
    panStartRef,
    isPanning,
    setIsPanning,
    clampPan,
    resetView,
    handleZoomStep,
    screenToCanvas,
  } = useCanvasViewport({ upm, showRulers: gridSettings.showRulers !== false, canvasGroupRef });

  const [isStylusActive, setIsStylusActive] = useState<boolean>(false);
  const [liveStylusPressure, setLiveStylusPressure] = useState<number | null>(null);
  const [marqueeSelection, setMarqueeSelection] = useState<{ start: Point; current: Point } | null>(null);
  const [showShapePickerDropdown, setShowShapePickerDropdown] = useState<boolean>(false);
  const shapePickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: PointerEvent) => {
      if (shapePickerRef.current && !shapePickerRef.current.contains(e.target as Node)) {
        setShowShapePickerDropdown(false);
      }
    };
    if (showShapePickerDropdown) {
      document.addEventListener('pointerdown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('pointerdown', handleClickOutside);
    };
  }, [showShapePickerDropdown]);

  useEffect(() => {
    const handleOpenGuidesSheet = () => {
      setShowMobileGuidesSheet(true);
    };
    window.addEventListener('fontcreator:open-guides-sheet', handleOpenGuidesSheet);
    return () => {
      window.removeEventListener('fontcreator:open-guides-sheet', handleOpenGuidesSheet);
    };
  }, [setShowMobileGuidesSheet]);

  const handleDeleteSelectedRef = useRef<() => void>(() => {});
  const explicitlyReleasedPointersRef = useRef<Map<number, number>>(new Map());
  const registerChildPointerDownRef = useRef<((e: React.PointerEvent) => boolean) | null>(null);

  const handleNodeEditingDeleteContour = useCallback(() => {
    handleDeleteSelectedRef.current();
  }, []);

  // Active Smart Snap Guidelines & Dynamic Metrics
  const [activeSnapGuides, setActiveSnapGuides] = useState<SnapGuideLine[]>([]);
  const isShapeTool = isShapeToolMode(toolMode);

  const snapMetricsBase = useMemo(() => {
    const resolved = resolveCanvasMetrics(project?.metadata, upm);
    return {
      baseline: resolved.baselineY,
      ascender: resolved.ascenderY,
      capHeight: resolved.capHeightY,
      xHeight: resolved.xHeightY,
      descender: resolved.descenderY,
      upm: resolved.upm,
      kanjiFrameRatio: preferences.kanjiFrameRatio,
      kanaFrameRatio: preferences.kanaFrameRatio,
    };
  }, [
    upm,
    project?.metadata,
    preferences.kanjiFrameRatio,
    preferences.kanaFrameRatio,
  ]);

  const snapMetricsRef = useRef({
    ...snapMetricsBase,
    lsb,
    advanceWidth,
  });

  // Spacebar Hand/Pan navigation state
  const [isSpacePressed, setIsSpacePressed] = useState<boolean>(false);

  const [canvasToast, setCanvasToast] = useState<{ message: string; subText?: string; id: number } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showCanvasToast = useCallback((message: string, subText?: string) => {
    const id = Date.now();
    setCanvasToast({ message, subText, id });
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setCanvasToast((curr) => (curr?.id === id ? null : curr));
      toastTimerRef.current = null;
    }, 3200);
  }, []);

  const dragTools = useGlyphCanvasDragTools({
    selectedUnicode,
    activeIvsKey,
    lsb,
    advanceWidth,
    contours,
    contoursRef,
    propsContoursRef,
    onChangeContoursRef,
    onCommitHistory,
    onChangeLsbRef,
    onChangeAdvanceWidthRef,
    onDiscardLastHistoryRef,
    onUndoRef,
    toolMode,
    zoom,
    zoomRef,
    screenToCanvas,
    gridSettings,
    snapMetrics: snapMetricsRef.current,
    customGuidelines: customGuidelinesProp || [],
    showCanvasToast,
    setActiveSnapGuides,
    isGlyphLocked,
    showTouchLoupe,
    setShowTouchLoupe,
    showNodes,
    nodeStyle,
    onDeleteSelectedContour: handleNodeEditingDeleteContour,
    registerChildPointerDownRef,
    explicitlyReleasedPointersRef,
  });

  const {
    draggingMetric,
    handleSetDraggingMetric,
    dragPreviewContours,
    setDragPreviewContours,
    dragPreviewContoursRef,
    isTransformSessionActiveRef,
    handleMetricsDragChangeLsb,
    handleMetricsDragChangeAdvanceWidth,
    handleCommitMetricsDrag,
    handleCancelMetricsDrag,
    stageLsb,
    stageAdvanceWidth,
    selectedContourIds,
    setSelectedContourIds,
    selectedContourId,
    setSelectedContourId,
    selectedNodeIds,
    setSelectedNodeIds,
    selectedNodeId,
    setSelectedNodeId,
    selectedHandleType,
    setSelectedHandleType,
    touchLoupeState,
    setTouchLoupeState,
    nodeDragSessionRef,
    startNodeOrHandleDrag,
    handleNodePointerDownOnCanvas,
    handleNodeDoubleClickOnCanvas,
    handleInsertNodeOnContour,
    handleNodeDragMove,
    handleNodeDragEnd,
    handleNodeDragCancel,
    handleToggleNodeType,
    handleCycleSpiroPointType,
    handleAddNodeToSelected,
    handleDeleteSelectedNode,
    handleNudgeSelectedNode,
    handleToggleTouchLoupe,
    eraserSize,
    setEraserSize,
    eraserMode,
    setEraserMode,
    eraserStraightMode,
    setEraserStraightMode,
    isEraserStraightDrag,
    isErasingRef,
    lastErasePosRef,
    activeEraserPathRef,
    activeEraserGuideRef,
    activeEraserSvgDRef,
    resetEraserVisuals,
    handleEraserPointerDown,
    handleEraserPointerMove,
    handleEraserPointerUp,
    handleEraserPointerCancel,
    transformSession,
    setTransformSession,
    rotateDisplayAngle,
    handleTransformPointerDown,
    handleTransformPointerMove,
    handleTransformPointerUp,
    cancelTransformSession,
    pendingTransformContoursRef,
  } = dragTools;

  // Throttled RAF references for ultra-smooth 60fps canvas operations
  const generalCrosshairRef = useRef<SVGGElement | null>(null);
  const eraserReticleRef = useRef<SVGGElement | null>(null);
  const drawingReticleRef = useRef<SVGGElement | null>(null);
  const eraseRafRef = useRef<number | null>(null);

  useEffect(() => {
    const rafRef = eraseRafRef;
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const snapMetrics = useMemo(
    () => ({
      ...snapMetricsBase,
      lsb: stageLsb,
      advanceWidth: stageAdvanceWidth,
    }),
    [snapMetricsBase, stageLsb, stageAdvanceWidth]
  );
  snapMetricsRef.current = snapMetrics;

  const traceEnabledRef = useRef<boolean>(Boolean(traceSettings.enabled));
  traceEnabledRef.current = Boolean(traceSettings.enabled);

  const {
    customGuidelines,
    setCustomGuidelines,
    lockGuidelines,
    setLockGuidelines,
    draggingGuidelineId,
    setDraggingGuidelineId,
    isGuideEraserActive,
    setIsGuideEraserActive,
    handleDeleteGuideline,
    handleClearAllGuidelines,
    handlePointerDownGuide,
    handleDoubleClickGuide,
    updateDraggingGuideline,
    finishDraggingGuideline,
    cancelDraggingGuideline,
    rulerMeasurement,
    setRulerMeasurement,
    brushStraightMode,
    setBrushStraightMode,
    handleRulerPointerDown,
    handleRulerPointerMove,
    handleRulerPointerUp,
    handleConvertRulerToGuideline,
    brushStrokePointsRef,
    activeBrushPathRef,
    activeBrushSvgDRef,
    stabilizerOverlayRef,
    resetBrushDrawing,
    finalizeBrushDrawing,
    handleBrushPointerDown,
    handleBrushPointerMove,
    handleBrushPointerUp,
    penStrokeWidth,
    handleSetPenStrokeWidth,
    penCapStyle,
    handleSetPenCapStyle,
    activePenContour,
    setActivePenContour,
    handleUndoPenNode,
    handleToggleActivePenLastNodeType,
    handleResetPenContour,
    handleFinishPenContour,
    penSvgPath,
    fillMode,
    setFillMode,
    handleFillPointerDown,
    shapeStartPoint,
    setShapeStartPoint,
    shapeCurrentPoint,
    setShapeCurrentPoint,
    handleShapePointerDown,
    handleShapePointerMove,
    handleShapePointerUp,
    activeShapeContours,
    isShiftLockRatio,
    setIsShiftLockRatio,
    isAltFromCenter,
    setIsAltFromCenter,
    shapeParams,
    setShapeParams,
    resetShapeCreation,
  } = useGlyphCanvasGuidesAndDrawing({
    upm,
    toolMode,
    isShapeTool,
    zoom,
    contours,
    contoursRef,
    customGuidelinesProp,
    onChangeCustomGuidelines,
    gridSettings,
    snapMetrics,
    screenToCanvas,
    containerRef,
    onChangeContours,
    onCommitHistory,
    showCanvasToast,
    setActiveSnapGuides,
    brushWidth,
    brushStyle,
    pressureSensitivity,
    pressureCurve,
    smoothingIntensity,
    stabilizerStrength,
    autoSmoothBrush,
    smoothStrength,
    autoUnionBrush,
    activePenPreset,
    setIsStylusActive,
    isStylusActive,
    setLiveStylusPressure,
    autoResolveBrushOverlap,
    setSelectedContourId,
    setSelectedContourIds,
    setSelectedNodeId,
    setSelectedHandleType,
    isGlyphLocked,
    resetCanvasLocalPrefs,
    onRegisterResetCanvasPrefs,
  });

  const {
    handleDrawRulerAsStroke,
    handleClearAllContours,
    handleNudgeSelection,
    handleConvertToQuadraticSelected,
    handleConvertToCubicSelected,
    handleRegisterSelectedAsCustomPart,
    handleSelectAllNodes,
  } = useCanvasContourActions({
    contours,
    contoursRef,
    onChangeContours,
    onCommitHistory,
    brushWidth,
    rulerMeasurement,
    setRulerMeasurement,
    showCanvasToast,
    resetBrushDrawing,
    resetEraserVisuals,
    setActivePenContour,
    setShapeStartPoint,
    setShapeCurrentPoint,
    setTransformSession,
    setMarqueeSelection,
    setSelectedContourIds,
    setSelectedContourId,
    setSelectedNodeId,
    setSelectedNodeIds,
    setSelectedHandleType,
    setTouchLoupeState,
    setEraserMode,
    selectedContourIds,
    activeChar,
    handleNudgeSelectedNode,
    onSetToolMode,
    isGlyphLocked,
    unitsPerEm: project?.metadata?.unitsPerEm,
  });
  const handleClearAll = handleClearAllContours;

  const isAnyModalOpenRef = useRef(effectiveIsAnyModalOpen);
  useEffect(() => {
    isAnyModalOpenRef.current = effectiveIsAnyModalOpen;
  }, [effectiveIsAnyModalOpen]);
  const toolModeRef = useRef(toolMode);
  useEffect(() => { toolModeRef.current = toolMode; }, [toolMode]);
  const brushWidthRef = useRef(brushWidth);
  useEffect(() => { brushWidthRef.current = brushWidth; }, [brushWidth]);
  const eraserSizeRef = useRef(eraserSize);
  useEffect(() => { eraserSizeRef.current = eraserSize; }, [eraserSize]);
  const eraserModeRef = useRef<'stroke' | 'cut' | 'node'>(eraserMode);
  useEffect(() => { eraserModeRef.current = eraserMode; }, [eraserMode]);
  const onChangeBrushWidthRef = useRef(onChangeBrushWidth);
  useEffect(() => { onChangeBrushWidthRef.current = onChangeBrushWidth; }, [onChangeBrushWidth]);
  const onChangeTraceSettingsRef = useRef(onChangeTraceSettings);
  useEffect(() => { onChangeTraceSettingsRef.current = onChangeTraceSettings; }, [onChangeTraceSettings]);

  // Synchronize reticle elements immediately when showCursorCrosshair is turned off
  useEffect(() => {
    if (!gridSettings.showCursorCrosshair) {
      if (generalCrosshairRef.current) generalCrosshairRef.current.style.display = 'none';
      if (eraserReticleRef.current) eraserReticleRef.current.style.display = 'none';
      if (drawingReticleRef.current) drawingReticleRef.current.style.display = 'none';
      // M7: also clear the hover position, or the ruler hover marker and
      // the status-bar coordinates stay visible while the crosshair is off.
      setHoverCanvasPos(null);
    }
  }, [gridSettings.showCursorCrosshair]);

  // Trace Transform Hook
  const {
    isDraggingTrace,
    isResizingTrace,
    handlePointerDownTraceImage,
    handlePointerDownTraceResize,
    handleResetTracePosition,
    handleResetTraceAll,
    handleTracePointerMove,
    resetTraceDragState,
  } = useTraceTransform({
    upm,
    zoom,
    pan,
    zoomRef,
    panRef,
    containerRef,
    traceSettings,
    onChangeTraceSettings,
    activeChar,
    showCanvasToast,
  });

  useCanvasSelectionSync({
    contours,
    contoursRef,
    nodeDragSessionRef,
    isTransformSessionActiveRef,
    isErasingRef,
    dragPreviewContoursRef,
    setDragPreviewContours,
    activeBrushPathRef,
    activeBrushSvgDRef,
    brushStrokePointsRef,
    resetEraserVisuals,
    selectedContourIds,
    selectedNodeId,
    selectedHandleType,
    setSelectedContourIds,
    setSelectedNodeIds,
    setSelectedHandleType,
    onSelectionChange,
  });



  const handleTraceImageError = useCallback(
    () => showCanvasToast('下絵画像を読み込めませんでした', '画像ファイルを確認してください'),
    [showCanvasToast]
  );

  // Transform operations for active selection
  const {
    handleSlantSelected,
    handleRotateSelected,
    handleScaleSelected,
    handleFlipHSelected,
    handleFlipVSelected,
    handleDuplicateSelected,
    handleDeleteSelected,
    handleMergeSelectedContours,
    handleSubtractSelectedContours,
    handleIntersectSelectedContours,
    handleExcludeSelectedContours,
    handleReverseWindingSelected,
    handleSmoothStrokeSelected,
    handleStraightenWobblySelected,
    handleSimplifySelected,
    handleConvertToCornersSelected,
    handleConvertToSmoothSelected,
    handleExpandStrokeSelected,
    handleAlignSelected,
    handleDistributeSelected,
  } = useContourTransforms({
    contours,
    contoursRef,
    selectedContourIds,
    onChangeContours,
    onCommitHistory,
    showCanvasToast,
    setSelectedContourIds,
    setSelectedContourId,
    setSelectedNodeId,
    setSelectedHandleType,
    smoothPreserveCorners,
    smoothStrength,
    penStrokeWidth,
    penCapStyle,
    activeBrushPathRef,
    activeBrushSvgDRef,
    activeEraserPathRef,
    activeEraserSvgDRef,
    brushStrokePointsRef,
    isGlyphLocked,
  });

  handleDeleteSelectedRef.current = handleDeleteSelected;

  const handleRotateSelectedWithDefault = useCallback(
    (deg?: number) => handleRotateSelected(deg ?? 90),
    [handleRotateSelected]
  );
  const handleRotateMenu90 = useCallback(() => handleRotateSelected(90), [handleRotateSelected]);

  const {
    contextMenuState,
    handleCloseContextMenu,
    registerChildPointerDown,
    handleMetricsPointerCancel,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel,
    handlePointerLeave,
    handleLostPointerCapture,
    getCanvasCursor,
    handleCanvasContextMenu,
    clearCanvasLongPress,
    handleCanvasTouchStart,
    handleCanvasTouchMove,
  } = useGlyphCanvasInteractions({
    zoom,
    pan,
    setZoom,
    setPan,
    zoomRef,
    panRef,
    screenToCanvas,
    resetView,
    handleZoomStep,
    containerRef,
    canvasGroupRef,
    getContainerRectFast,
    invalidateContainerRect,
    upm,
    clampPan,
    isSpacePressed,
    setIsSpacePressed,
    isPanning,
    setIsPanning,
    panStartRef,
    toolMode,
    isShapeTool,
    eraserMode,
    penMode,
    spiroPointType,
    palmRejectionMode,
    isStylusActive,
    setIsStylusActive,
    setLiveStylusPressure,
    selectedUnicode,
    activeIvsKey,
    effectiveIsAnyModalOpen,
    isAnyModalOpenRef,
    longPressDelayMs: preferences.longPressDelayMs,
    registerChildPointerDownRef,
    explicitlyReleasedPointersRef,
    toolModeRef,
    traceEnabledRef,
    brushWidth,
    brushWidthRef,
    eraserSizeRef,
    eraserModeRef,
    onChangeBrushWidth,
    onAdjustBrushSize,
    onChangeBrushWidthRef,
    onChangeTraceSettings,
    onChangeTraceSettingsRef,
    setEraserSize,
    contours,
    contoursRef,
    selectedContourIds,
    setSelectedContourIds,
    selectedContourId,
    setSelectedContourId,
    selectedNodeId,
    setSelectedNodeId,
    selectedNodeIds,
    setSelectedNodeIds,
    selectedHandleType,
    setSelectedHandleType,
    marqueeSelection,
    setMarqueeSelection,
    setTouchLoupeState,
    showTouchLoupe,
    showNodes,
    nodeStyle,
    stageLsb,
    stageAdvanceWidth,
    handleMetricsDragChangeLsb,
    handleMetricsDragChangeAdvanceWidth,
    handleCommitMetricsDrag,
    handleCancelMetricsDrag,
    draggingMetric,
    handleSetDraggingMetric,
    handleBrushPointerDown,
    handleBrushPointerMove,
    handleBrushPointerUp,
    resetBrushDrawing,
    finalizeBrushDrawing,
    brushStrokePointsRef,
    activeBrushPathRef,
    activeBrushSvgDRef,
    handleNodePointerDownOnCanvas,
    handleNodeDragMove,
    handleNodeDragEnd,
    handleNodeDragCancel,
    nodeDragSessionRef,
    shapeStartPoint,
    handleShapePointerDown,
    handleShapePointerMove,
    handleShapePointerUp,
    setShapeStartPoint,
    setShapeCurrentPoint,
    resetShapeCreation,
    isErasingRef,
    lastErasePosRef,
    handleEraserPointerDown,
    handleEraserPointerMove,
    handleEraserPointerUp,
    handleEraserPointerCancel,
    handleFillPointerDown,
    eraserReticleRef,
    drawingReticleRef,
    generalCrosshairRef,
    resetEraserVisuals,
    activePenContour,
    setActivePenContour,
    penStrokeWidth,
    penCapStyle,
    autoResolveBrushOverlap,
    handleFinishPenContour,
    handleResetPenContour,
    handleUndoPenNode,
    handleToggleActivePenLastNodeType,
    transformSession,
    handleTransformPointerMove,
    handleTransformPointerUp,
    setTransformSession,
    cancelTransformSession,
    pendingTransformContoursRef,
    rulerMeasurement,
    setRulerMeasurement,
    handleRulerPointerDown,
    handleRulerPointerMove,
    handleRulerPointerUp,
    handleDrawRulerAsStroke,
    lockGuidelines,
    draggingGuidelineId,
    setDraggingGuidelineId,
    updateDraggingGuideline,
    finishDraggingGuideline,
    cancelDraggingGuideline,
    setIsGuideEraserActive,
    isDraggingTrace,
    isResizingTrace,
    handleTracePointerMove,
    handlePointerDownTraceImage,
    handleResetTracePosition,
    resetTraceDragState,
    traceSettings,
    gridSettings,
    onChangeGridSettings,
    snapMetrics,
    customGuidelines,
    setActiveSnapGuides,
    onChangeContours,
    onCommitHistory,
    onUndo,
    onRedo,
    showCanvasToast,
    isGlyphLocked,
    setShowMobilePartSheet,
    onToggleZenMode,
    handleDeleteSelectedNode,
    handleDeleteSelected,
    handleToggleNodeType,
    handleSmoothStrokeSelected,
    onSelectPrevGlyph,
    onSelectNextGlyph,
    setShowNodes,
    setOutlineOnly,
    handleNudgeSelection,
  });

  const handleCopySelectedContextMenu = useMemo(
    () =>
      onCopySelectedContours
        ? () => onCopySelectedContours(selectedContourIds)
        : undefined,
    [onCopySelectedContours, selectedContourIds]
  );

  const handleFinishPenClosedMenu = useCallback(() => {
    handleFinishPenContour(true);
  }, [handleFinishPenContour]);

  const handleFinishPenStrokeMenu = useCallback(() => {
    handleFinishPenContour(false);
  }, [handleFinishPenContour]);

  // Sync ruler & cursor metrics drag cancellation for unused ref check cleanliness
  void handleMetricsPointerCancel;



  const {
    showDraftLayersDrawer,
    showAnchors,
    simplifyPreviewState,
    simplifySummary,
    selectedSpiroPointType,
    handleOpenSimplifyPreview,
    handleApplySimplifyPreview,
    handleCancelSimplifyPreview,
    handleDraftDrawerChangeLayers,
    handleDraftDrawerChangeMainContours,
    handleQuickAddAnchor,
    handleToggleDraftLayersDrawer,
    handleCloseDraftLayersDrawer,
    handleToggleAnchors,
    handleChangeSimplifyTolerance,
  } = useCanvasSimplifyAndAnchors({
    selectedUnicode,
    activeIvsKey,
    contours,
    selectedContourIds,
    selectedNodeId,
    selectedNodeIds,
    anchors,
    upm,
    isGlyphLocked,
    onCommitHistory,
    onChangeContours,
    onChangeDraftLayers,
    onChangeAnchors,
    showCanvasToast,
  });

  const [showCentroid, setShowCentroid] = useState<boolean>(() =>
    getBooleanStorageItem(STORAGE_KEYS.SHOW_CENTROID, false)
  );
  const handleToggleCentroid = useCallback(() => {
    setShowCentroid((prev) => {
      const next = !prev;
      setBooleanStorageItem(STORAGE_KEYS.SHOW_CENTROID, next);
      showCanvasToast(
        next ? '面積重心（視覚中心）マーカーを表示しました' : '面積重心マーカーを非表示にしました'
      );
      return next;
    });
  }, [showCanvasToast]);

  const stageContours = dragPreviewContours ?? contours;

  return (
    <div className={`w-full h-full flex flex-col min-h-0 relative overflow-hidden select-none ${themeClasses.canvasOuterBg} ${effectiveIsAnyModalOpen ? 'pointer-events-none' : ''}`}>
      {/* Universal Docked Sub-Toolbar */}
      <CanvasSubToolbar
        isMobileFocusMode={isMobileFocusMode}
        showSubToolbar={showSubToolbar}
        handleToggleSubToolbar={handleToggleSubToolbar}
        themeClasses={themeClasses}
        isLight={isLight}
        onSelectPrevGlyph={onSelectPrevGlyph}
        onSelectNextGlyph={onSelectNextGlyph}
        activeChar={activeChar}
        selectedUnicode={selectedUnicode}
        onGenerateDakutenTarget={onGenerateDakutenTarget}
        onDuplicateAsSmallKana={onDuplicateAsSmallKana}
        onOpenGlyphSynthesisModal={onOpenGlyphSynthesisModal}
        showCanvasToast={showCanvasToast}
        showNodes={showNodes}
        setShowNodes={setShowNodes}
        isOutlineMode={isOutlineMode}
        setOutlineOnly={setOutlineOnly}
        gridSettings={gridSettings}
        onChangeGridSettings={onChangeGridSettings}
        toolMode={toolMode}
        setShowMobileBrushSheet={setShowMobileBrushSheet}
        setShowMobileGuidesSheet={setShowMobileGuidesSheet}
        brushStyle={brushStyle}
        brushWidth={brushWidth}
        onChangeBrushStyle={onChangeBrushStyle}
        onChangeBrushWidth={onChangeBrushWidth}
        onOpenPenPresetsModal={onOpenPenPresetsModal}
        pressureSensitivity={pressureSensitivity}
        onChangePressureSensitivity={onChangePressureSensitivity}
        isStylusActive={isStylusActive}
        liveStylusPressure={liveStylusPressure}
        autoResolveBrushOverlap={autoResolveBrushOverlap}
        setAutoResolveBrushOverlap={setAutoResolveBrushOverlap}
        autoUnionBrush={autoUnionBrush}
        setAutoUnionBrush={setAutoUnionBrush}
        brushStraightMode={brushStraightMode}
        setBrushStraightMode={setBrushStraightMode}
        autoSmoothBrush={autoSmoothBrush}
        setAutoSmoothBrush={setAutoSmoothBrush}
        smoothStrength={smoothStrength}
        setSmoothStrength={setSmoothStrength}
        handleStraightenWobblySelected={handleStraightenWobblySelected}
        penMode={penMode}
        setPenMode={setPenMode}
        spiroPointType={spiroPointType}
        setSpiroPointType={setSpiroPointType}
        penStrokeWidth={penStrokeWidth}
        handleSetPenStrokeWidth={handleSetPenStrokeWidth}
        penCapStyle={penCapStyle}
        handleSetPenCapStyle={handleSetPenCapStyle}
        activePenContour={activePenContour}
        handleFinishPenContour={handleFinishPenContour}
        handleUndoPenNode={handleUndoPenNode}
        handleResetPenContour={handleResetPenContour}
        showTouchLoupe={showTouchLoupe}
        handleToggleTouchLoupe={handleToggleTouchLoupe}
        eraserMode={eraserMode}
        setEraserMode={setEraserMode}
        eraserStraightMode={eraserStraightMode}
        setEraserStraightMode={setEraserStraightMode}
        eraserSize={eraserSize}
        setEraserSize={setEraserSize}
        fillMode={fillMode}
        setFillMode={setFillMode}
        isShapeTool={isShapeTool}
        rulerMeasurement={rulerMeasurement}
        handleDrawRulerAsStroke={handleDrawRulerAsStroke}
        handleConvertRulerToGuideline={handleConvertRulerToGuideline}
        setRulerMeasurement={setRulerMeasurement}
        customGuidelines={customGuidelines}
        setCustomGuidelines={setCustomGuidelines}
        lockGuidelines={lockGuidelines}
        setLockGuidelines={setLockGuidelines}
        contours={contours}
        handleClearAll={handleClearAll}
        selectedContourIds={selectedContourIds}
        selectedContourId={selectedContourId}
        setSelectedContourIds={setSelectedContourIds}
        setSelectedContourId={setSelectedContourId}
        selectedNodeId={selectedNodeId}
        selectedNodeIds={selectedNodeIds}
        setSelectedNodeId={setSelectedNodeId}
        setSelectedHandleType={setSelectedHandleType}
        isGlyphLocked={isGlyphLocked}
        handleRotateSelected={handleRotateSelected}
        handleFlipHSelected={handleFlipHSelected}
        handleFlipVSelected={handleFlipVSelected}
        handleMergeSelectedContours={handleMergeSelectedContours}
        handleDuplicateSelected={handleDuplicateSelected}
        handleDeleteSelected={handleDeleteSelected}
        handleSmoothStrokeSelected={handleSmoothStrokeSelected}
        handleSimplifySelected={handleSimplifySelected}
        handleExpandStrokeSelected={handleExpandStrokeSelected}
        handleSubtractSelectedContours={handleSubtractSelectedContours}
        handleIntersectSelectedContours={handleIntersectSelectedContours}
        handleExcludeSelectedContours={handleExcludeSelectedContours}
        handleSlantSelected={handleSlantSelected}
        handleReverseWindingSelected={handleReverseWindingSelected}
        handleConvertToSmoothSelected={handleConvertToSmoothSelected}
        handleConvertToCornersSelected={handleConvertToCornersSelected}
        handleToggleNodeType={handleToggleNodeType}
        handleAddNodeToSelected={handleAddNodeToSelected}
        handleDeleteSelectedNode={handleDeleteSelectedNode}
        handleCycleSpiroPointType={handleCycleSpiroPointType}
        selectedSpiroPointType={selectedSpiroPointType}
        onOpenSimplifyPreview={handleOpenSimplifyPreview}
        draftLayersCount={draftLayers?.length ?? 0}
        showDraftLayersDrawer={showDraftLayersDrawer}
        onToggleDraftLayersDrawer={handleToggleDraftLayersDrawer}
        anchorsCount={anchors?.length ?? 0}
        showAnchors={showAnchors}
        onToggleAnchors={handleToggleAnchors}
        onQuickAddAnchor={handleQuickAddAnchor}
        showCentroid={showCentroid}
        onToggleCentroid={handleToggleCentroid}
        handleRegisterSelectedAsCustomPart={handleRegisterSelectedAsCustomPart}
        handleClearAllGuidelines={handleClearAllGuidelines}
        isGuideEraserActive={isGuideEraserActive}
        setIsGuideEraserActive={setIsGuideEraserActive}
        nodeStyle={nodeStyle}
        setNodeStyle={setNodeStyle}
        smoothPreserveCorners={smoothPreserveCorners}
        setSmoothPreserveCorners={setSmoothPreserveCorners}
        isShiftLockRatio={isShiftLockRatio}
        setIsShiftLockRatio={setIsShiftLockRatio}
        isAltFromCenter={isAltFromCenter}
        setIsAltFromCenter={setIsAltFromCenter}
        shapeParams={shapeParams}
        setShapeParams={setShapeParams}
        handleAlignSelected={handleAlignSelected}
        handleDistributeSelected={handleDistributeSelected}
      />

      <div className="relative flex-1 min-h-0 w-full overflow-hidden">
        <div
          ref={containerRef}
          className={`relative w-full h-full overflow-hidden select-none touch-none transition-colors ${
            'bg-[var(--fcs-canvas-outer)]'
          } ${effectiveIsAnyModalOpen ? 'pointer-events-none' : ''}`}
          style={{
            touchAction: 'none',
            WebkitTouchCallout: 'none',
            WebkitUserSelect: 'none',
            userSelect: 'none',
          }}
          onAuxClick={(e) => {
            if (e.button === 1) {
              e.preventDefault();
            }
          }}
          onContextMenu={handleCanvasContextMenu}
          onTouchStart={handleCanvasTouchStart}
          onTouchMove={handleCanvasTouchMove}
          onTouchEnd={clearCanvasLongPress}
          onTouchCancel={clearCanvasLongPress}
        >
          {/* SVG Canvas Stage */}
          <CanvasSvgStage
          canvasGroupRef={canvasGroupRef}
          pan={pan}
          zoom={zoom}
          panRef={panRef}
          zoomRef={zoomRef}
          upm={upm}
          theme={theme}
          isLight={isLight}
          selectionColor={selectionColor}
          inkFillColor={inkFillColor}
          getCanvasCursor={getCanvasCursor}
          handlePointerDown={handlePointerDown}
          handlePointerMove={handlePointerMove}
          handlePointerUp={handlePointerUp}
          handlePointerCancel={handlePointerCancel}
          handlePointerLeave={handlePointerLeave}
          handleLostPointerCapture={handleLostPointerCapture}
          isAnyModalOpen={effectiveIsAnyModalOpen}
          screenToCanvas={screenToCanvas}
          toolMode={toolMode}
          generalCrosshairRef={generalCrosshairRef}
          drawingReticleRef={drawingReticleRef}
          eraserReticleRef={eraserReticleRef}
          isSpacePressed={isSpacePressed}
          isPanning={isPanning}
          gridSettings={gridSettings}
          activeChar={activeChar}
          selectedUnicode={selectedUnicode}
          advanceWidth={stageAdvanceWidth}
          lsb={stageLsb}
          overlaySettings={overlaySettings}
          project={project}
          traceSettings={traceSettings}
          handlePointerDownTraceImage={handlePointerDownTraceImage}
          handlePointerDownTraceResize={handlePointerDownTraceResize}
          handleResetTracePosition={handleResetTracePosition}
          onTraceImageError={handleTraceImageError}
          isResizingTrace={isResizingTrace}
          customGuidelines={customGuidelines}
          // H9: the guide-eraser mode belongs to the ruler tool only.
          // Outside it, guides cannot be click-deleted even if the mode
          // was left on (it is also reset on tool switch).
          isGuideEraserActive={isGuideEraserActive && toolMode === 'ruler'}
          lockGuidelines={lockGuidelines}
          isShapeTool={isShapeTool}
          handlePointerDownGuide={handlePointerDownGuide}
          handleDoubleClickGuide={handleDoubleClickGuide}
          handleDeleteGuideline={handleDeleteGuideline}
          rulerMeasurement={rulerMeasurement}
          handleDrawRulerAsStroke={handleDrawRulerAsStroke}
          handleConvertRulerToGuideline={handleConvertRulerToGuideline}
          setRulerMeasurement={setRulerMeasurement}
          contours={stageContours}
          contoursRef={contoursRef}
          isOutlineMode={isOutlineMode}
          selectedContourIds={selectedContourIds}
          onChangeContours={onChangeContours}
          setSelectedContourId={setSelectedContourId}
          setSelectedContourIds={setSelectedContourIds}
          selectedContourId={selectedContourId}
          selectedNodeId={selectedNodeId}
          selectedNodeIds={selectedNodeIds}
          setSelectedNodeId={setSelectedNodeId}
          selectedHandleType={selectedHandleType}
          setSelectedHandleType={setSelectedHandleType}
          nodeDragSessionRef={nodeDragSessionRef}
          handleInsertNodeOnContour={handleInsertNodeOnContour}
          onCommitHistory={onCommitHistory}
          showCanvasToast={showCanvasToast}
          handleTransformPointerDown={handleTransformPointerDown}
          onSetToolMode={onSetToolMode}
          marqueeSelection={marqueeSelection}
          activeBrushPathRef={activeBrushPathRef}
          stabilizerOverlayRef={stabilizerOverlayRef}
          activeEraserPathRef={activeEraserPathRef}
          activeEraserGuideRef={activeEraserGuideRef}
          eraserSize={eraserSize}
          activeShapeContours={activeShapeContours}
          shapeStartPoint={shapeStartPoint}
          shapeCurrentPoint={shapeCurrentPoint}
          rotateDisplayAngle={rotateDisplayAngle}
          showNodes={showNodes}
          eraserMode={eraserMode}
          eraserStraightMode={eraserStraightMode}
          isEraserStraightDrag={isEraserStraightDrag}
          nodeStyle={nodeStyle}
          startNodeOrHandleDrag={startNodeOrHandleDrag}
          handleToggleNodeType={handleToggleNodeType}
          handleNodePointerDownOnCanvas={handleNodePointerDownOnCanvas}
          handleNodeDoubleClickOnCanvas={handleNodeDoubleClickOnCanvas}
          activePenContour={activePenContour}
          penSvgPath={penSvgPath}
          penStrokeWidth={penStrokeWidth}
          penCapStyle={penCapStyle}
          penMode={penMode}
            brushWidth={brushWidth}
            activeSnapGuides={activeSnapGuides}
            isGlyphLocked={isGlyphLocked}
            registerChildPointerDown={registerChildPointerDown}
            draftLayers={draftLayers}
            simplifyPreviewContours={simplifyPreviewState.open ? simplifySummary?.contours : null}
            anchors={anchors}
            showAnchors={showAnchors}
            onChangeAnchors={onChangeAnchors}
            showCentroid={showCentroid}
          />
        </div>

        {/* Floating Overlays & Mobile Sheets (outside containerRef so canvas touch-none / preventDefault never blocks scrolling) */}
        <CanvasFloatingOverlays
          isMobileFocusMode={isMobileFocusMode}
          setIsMobileFocusMode={setIsMobileFocusMode}
          isMobileAuxMenuOpen={isMobileAuxMenuOpen}
          setIsMobileAuxMenuOpen={setIsMobileAuxMenuOpen}
          onUndo={onUndo}
          onRedo={onRedo}
          canUndo={canUndo}
          canRedo={canRedo}
          toolMode={toolMode}
          isSpacePressed={isSpacePressed}
          isLight={isLight}
          theme={theme}
          themeClasses={themeClasses}
          upm={upm}
          traceSettings={traceSettings}
          onChangeTraceSettings={onChangeTraceSettings}
          handleResetTracePosition={handleResetTracePosition}
          handleResetTraceAll={handleResetTraceAll}
          onSetToolMode={onSetToolMode}
          returnToolMode={lastNonTraceAdjustToolRef.current}
          showCanvasToast={showCanvasToast}
          touchLoupeState={touchLoupeState}
          contours={touchLoupeState.visible ? stageContours : contours}
          isOutlineMode={isOutlineMode}
          canvasToast={canvasToast}
          selectedNodeId={selectedNodeId}
          selectedNodeIds={selectedNodeIds}
          selectedContourId={selectedContourId}
          handleDeleteSelectedNode={handleDeleteSelectedNode}
          handleToggleNodeType={handleToggleNodeType}
          isGlyphLocked={isGlyphLocked}
          resetView={resetView}
          handleZoomStep={handleZoomStep}
          zoom={zoom}
          onChangeGridSettings={onChangeGridSettings || NOOP_CHANGE_GRID_SETTINGS}
          gridSettings={gridSettings}
          palmRejectionMode={palmRejectionMode}
          handleSetPalmRejectionMode={handleSetPalmRejectionMode}
          pressureSensitivity={pressureSensitivity}
          onChangePressureSensitivity={onChangePressureSensitivity}
          handleClearAllContours={handleClearAllContours}
          setOutlineOnly={setOutlineOnly}
          onOpenGlyphCompareModal={onOpenGlyphCompareModal}
          onDisableGlyphCompare={onDisableGlyphCompare}
          hasRenderedCompareOverlay={compareOverlayInfo.isRendered}
          overlaySettings={overlaySettings}
          onToggleZenMode={onToggleZenMode}
          isZenMode={isZenMode}
          selectedContourIds={selectedContourIds}
          handleMergeSelectedContours={handleMergeSelectedContours}
          showMobilePartSheet={showMobilePartSheet}
          setShowMobilePartSheet={setShowMobilePartSheet}
          handleDuplicateSelected={handleDuplicateSelected}
          handleDeleteSelected={handleDeleteSelected}
          setSelectedContourIds={setSelectedContourIds}
          setSelectedContourId={setSelectedContourId}
          setSelectedNodeId={setSelectedNodeId}
          setSelectedHandleType={setSelectedHandleType}
          handleFlipHSelected={handleFlipHSelected}
          handleFlipVSelected={handleFlipVSelected}
          handleRotateSelected={handleRotateSelectedWithDefault}
          handleSlantSelected={handleSlantSelected}
          handleScaleSelected={handleScaleSelected}
          handleAlignSelected={handleAlignSelected}
          handleDistributeSelected={handleDistributeSelected}
          handleSmoothStrokeSelected={handleSmoothStrokeSelected}
          handleSimplifySelected={handleSimplifySelected}
          handleSubtractSelectedContours={handleSubtractSelectedContours}
          handleIntersectSelectedContours={handleIntersectSelectedContours}
          handleConvertToCornersSelected={handleConvertToCornersSelected}
          handleConvertToSmoothSelected={handleConvertToSmoothSelected}
          handleExpandStrokeSelected={handleExpandStrokeSelected}
          handleReverseWindingSelected={handleReverseWindingSelected}
          handleRegisterSelectedAsCustomPart={handleRegisterSelectedAsCustomPart}
          showMobileBrushSheet={showMobileBrushSheet}
          setShowMobileBrushSheet={setShowMobileBrushSheet}
          brushWidth={brushWidth}
          onChangeBrushWidth={onChangeBrushWidth}
          smoothingIntensity={smoothingIntensity}
          onChangeSmoothingIntensity={onChangeSmoothingIntensity}
          stabilizerStrength={stabilizerStrength}
          onChangeStabilizerStrength={onChangeStabilizerStrength}
          brushStraightMode={brushStraightMode}
          setBrushStraightMode={setBrushStraightMode}
          brushStyle={brushStyle}
          onChangeBrushStyle={onChangeBrushStyle}
          onOpenPenPresetsModal={onOpenPenPresetsModal}
          showMobileGuidesSheet={showMobileGuidesSheet}
          setShowMobileGuidesSheet={setShowMobileGuidesSheet}
          nodeStyle={nodeStyle}
          setNodeStyle={setNodeStyle}
          showNodes={showNodes}
          setShowNodes={setShowNodes}
          customGuidelines={customGuidelines}
          setCustomGuidelines={setCustomGuidelines}
          handleClearAllGuidelines={handleClearAllGuidelines}
          lockGuidelines={lockGuidelines}
          setLockGuidelines={setLockGuidelines}
          activeChar={activeChar}
          selectedUnicode={selectedUnicode}
          onGenerateDakutenTarget={onGenerateDakutenTarget}
          onDuplicateAsSmallKana={onDuplicateAsSmallKana}
          onOpenGlyphSynthesisModal={onOpenGlyphSynthesisModal}
          onSelectPrevUncompletedGlyph={onSelectPrevUncompletedGlyph}
          onSelectNextUncompletedGlyph={onSelectNextUncompletedGlyph}
          activePenContour={activePenContour}
          penSvgPath={penSvgPath}
          showTouchLoupe={showTouchLoupe}
          handleToggleTouchLoupe={handleToggleTouchLoupe}
          simplifyPreviewOpen={simplifyPreviewState.open}
          simplifyTolerance={simplifyPreviewState.tolerance}
          onChangeSimplifyTolerance={handleChangeSimplifyTolerance}
          simplifyOriginalNodeCount={simplifySummary?.originalNodeCount ?? 0}
          simplifyReducedNodeCount={simplifySummary?.simplifiedNodeCount ?? 0}
          simplifyTargetContourCount={simplifySummary?.targetContourCount ?? 0}
          onApplySimplifyPreview={handleApplySimplifyPreview}
          onCancelSimplifyPreview={handleCancelSimplifyPreview}
          showDraftLayersDrawer={showDraftLayersDrawer}
          onCloseDraftLayersDrawer={handleCloseDraftLayersDrawer}
          draftLayers={draftLayers}
          onChangeDraftLayers={handleDraftDrawerChangeLayers}
          onDraftChangeMainContours={handleDraftDrawerChangeMainContours}
          containerRef={containerRef}
        />

        {/* Canvas Right-Click Context Menu */}
        <CanvasContextMenu
          isOpen={contextMenuState !== null}
          x={contextMenuState?.x ?? 0}
          y={contextMenuState?.y ?? 0}
          onClose={handleCloseContextMenu}
          theme={theme}
          hasSelection={selectedContourIds.length > 0}
          selectedContourCount={selectedContourIds.length}
          contourCount={contours.length}
          isGlyphLocked={isGlyphLocked}
          hasClipboard={hasClipboard}
          onCopySelected={handleCopySelectedContextMenu}
          onPasteSelected={onPasteSelectedContours}
          onFlipH={handleFlipHSelected}
          onFlipV={handleFlipVSelected}
          onRotate={handleRotateMenu90}
          onDuplicate={handleDuplicateSelected}
          onDelete={handleDeleteSelected}
          onReverseWinding={handleReverseWindingSelected}
          onConvertToQuadratic={handleConvertToQuadraticSelected}
          onConvertToCubic={handleConvertToCubicSelected}
          onRegisterRadical={handleRegisterSelectedAsCustomPart}
          onSelectPrevGlyph={onSelectPrevGlyph}
          onSelectNextGlyph={onSelectNextGlyph}
          onSelectAllNodes={handleSelectAllNodes}
          toolMode={toolMode}
          selectedNodeCount={selectedNodeIds.length > 0 ? selectedNodeIds.length : selectedNodeId ? 1 : 0}
          onToggleNodeType={() => handleToggleNodeType()}
          onAddNode={handleAddNodeToSelected}
          onDeleteSelectedNode={handleDeleteSelectedNode}
          onSimplifyPreview={handleOpenSimplifyPreview}
          penInProgressNodeCount={activePenContour?.nodes.length ?? 0}
          onFinishPenClosed={handleFinishPenClosedMenu}
          onFinishPenStroke={handleFinishPenStrokeMenu}
          onUndoPenNode={handleUndoPenNode}
          onResetPenContour={handleResetPenContour}
          onToggleActivePenLastNodeType={handleToggleActivePenLastNodeType}
        />
      </div>

      {/* External Docked CAD Status Bar (never overlaps SVG stage) */}
      <CanvasStatusBar
        theme={theme}
        themeClasses={themeClasses}
        isLight={isLight}
        toolMode={toolMode}
        onSetToolMode={onSetToolMode}
        isSpacePressed={isSpacePressed}
        activeChar={activeChar}
        selectedUnicode={selectedUnicode}
        onSelectPrevGlyph={onSelectPrevGlyph}
        onSelectNextGlyph={onSelectNextGlyph}
        onSelectPrevUncompletedGlyph={onSelectPrevUncompletedGlyph}
        onSelectNextUncompletedGlyph={onSelectNextUncompletedGlyph}
        isGlyphLocked={isGlyphLocked}
        rulerMeasurement={rulerMeasurement}
        setRulerMeasurement={setRulerMeasurement}
        handleDrawRulerAsStroke={handleDrawRulerAsStroke}
        handleConvertRulerToGuideline={handleConvertRulerToGuideline}
        selectedNodeId={selectedNodeId}
        selectedNodeIds={selectedNodeIds}
        selectedContourId={selectedContourId}
        handleDeleteSelectedNode={handleDeleteSelectedNode}
        handleToggleNodeType={handleToggleNodeType}
        setIsMobileAuxMenuOpen={setIsMobileAuxMenuOpen}
        resetView={resetView}
        handleZoomStep={handleZoomStep}
        zoom={zoom}
        showCanvasToast={showCanvasToast}
        palmRejectionMode={palmRejectionMode}
        handleSetPalmRejectionMode={handleSetPalmRejectionMode}
        isStylusActive={isStylusActive}
        liveStylusPressure={liveStylusPressure}
        pressureSensitivity={pressureSensitivity}
        onChangePressureSensitivity={onChangePressureSensitivity}
        traceSettings={traceSettings}
        onChangeTraceSettings={onChangeTraceSettings}
        handleResetTracePosition={handleResetTracePosition}
        contours={contours}
        isOutlineMode={isOutlineMode}
        setOutlineOnly={setOutlineOnly}
        onOpenGlyphCompareModal={onOpenGlyphCompareModal}
        onDisableGlyphCompare={onDisableGlyphCompare}
        isCompareReferenceDrawn={compareOverlayInfo.isReferenceDrawn}
        overlaySettings={overlaySettings}
        onToggleZenMode={onToggleZenMode}
        isZenMode={isZenMode}
        showGuideAssist={showGuideAssist}
        handleToggleGuideAssist={handleToggleGuideAssist}
        completedGlyphCount={completedGlyphCount}
        gridSettings={gridSettings}
        onChangeGridSettings={onChangeGridSettings}
        onOpenGuidesSheet={handleOpenGuidesSheet}
        activePenContour={activePenContour}
        penStrokeWidth={penStrokeWidth}
        handleFinishPenContour={handleFinishPenContour}
        handleUndoPenNode={handleUndoPenNode}
        handleResetPenContour={handleResetPenContour}
        advanceWidth={stageAdvanceWidth}
        lsb={stageLsb}
        unitsPerEm={upm}
      />
    </div>
  );
}, areGlyphCanvasPropsEqual);
