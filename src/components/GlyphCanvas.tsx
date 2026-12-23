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
  DraftLayer,
  GlyphAnchor,
  SpiroPointType,
} from '../types';
import { useBrushDrawing } from '../hooks/useBrushDrawing';
import { useUserPreferences } from '../contexts/UserPreferencesContext';

/** Long-press hold time for the canvas touch context menu (same as the glyph grid card). */
export const CANVAS_LONG_PRESS_MS = 480;
/** Finger movement that cancels a pending canvas long-press. 4 screen px,
 * the same threshold at which a drag becomes a marquee selection, so a
 * drag that starts a marquee can no longer leave the long-press timer
 * running to open the context menu over it. */
export const CANVAS_LONG_PRESS_CANCEL_PX = 4;

/** Pure check: has the finger moved far enough to cancel a pending long-press? */
export function isLongPressMoveCancelled(
  start: { x: number; y: number },
  current: { x: number; y: number }
): boolean {
  return (
    Math.abs(current.x - start.x) > CANVAS_LONG_PRESS_CANCEL_PX ||
    Math.abs(current.y - start.y) > CANVAS_LONG_PRESS_CANCEL_PX
  );
}
import { useNodeEditing } from '../hooks/useNodeEditing';
import { CanvasSubToolbar } from './canvas/overlays/CanvasSubToolbar';
import { CanvasFloatingOverlays } from './canvas/overlays/CanvasFloatingOverlays';
import { CanvasStatusBar } from './canvas/overlays/CanvasStatusBar';
import { CanvasSvgStage } from './canvas/CanvasSvgStage';
import { CanvasContextMenu } from './canvas/CanvasContextMenu';
import {
  useCanvasShortcuts,
  useContourTransforms,
  useTransformSession,
  useCanvasViewport,
  useShapeCreation,
  isShapeToolMode,
  useRulerMeasure,
  usePenTool,
  useCanvasEraser,
  useCanvasFill,
  useCustomGuidelines,
  useTraceTransform,
  useCanvasPointerDispatcher,
  useCanvasLocalPrefs,
  useCanvasNativeGestures,
  useToolModeCleanup,
  useCanvasContourActions,
} from './canvas/hooks';

const NOOP_CHANGE_GRID_SETTINGS: React.Dispatch<React.SetStateAction<import('../types').GridSettings>> = () => {};

import {
  HIGH_CONTRAST_GRAB_CURSOR,
  HIGH_CONTRAST_GRABBING_CURSOR,
  HIGH_CONTRAST_PEN_CURSOR,
  HIGH_CONTRAST_NODE_CURSOR,
  HIGH_CONTRAST_ANCHOR_ERASER_CURSOR,
  HIGH_CONTRAST_ERASER_CURSOR,
  HIGH_CONTRAST_FILL_CURSOR,
  HIGH_CONTRAST_CROSSHAIR_CURSOR,
} from './canvas/cursors';
import { GlyphCanvasProps } from './canvas/glyphCanvasTypes';
import { hitTestContours } from './canvas/canvasHitTest';
import { setPenMousePos, resetPenInteractionMeta } from './canvas/penMouseStore';
import { setHoverCanvasPos } from './canvas/hoverStore';
import { getInkColors } from './canvas/glyphCanvasConstants';
import { resolveCanvasMetrics } from '../utils/font/constants';
import { getImmutableCompletedUnicodeSet, isGlyphCompleted } from '../utils/glyphCompletion';
import { resolveOverlayReferenceGlyph } from '../utils/glyphOverlay';
import { previewSimplifyContours } from '../utils/path/stroke';
import { generateId, getContoursBoundingBox } from '../utils/path';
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

  // isLight / themeClasses come from props (resolvedTheme via AppMain);
  // see the prop comment in glyphCanvasTypes.ts.
  const selectionColor = themeClasses.selectionStroke || '#10b981';

  const { preferences } = useUserPreferences();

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

  // Dragging metrics guide lines + local 60fps metrics preview buffer
  const [draggingMetric, setDraggingMetric] = useState<'lsb' | 'rsb' | null>(null);
  const draggingMetricRef = useRef<'lsb' | 'rsb' | null>(null);
  const [dragPreviewMetrics, setDragPreviewMetrics] = useState<{
    lsb?: number;
    advanceWidth?: number;
  } | null>(null);
  const dragPreviewMetricsRef = useRef<{ lsb?: number; advanceWidth?: number } | null>(null);

  const handleSetDraggingMetric = useCallback(
    (next: React.SetStateAction<'lsb' | 'rsb' | null>) => {
      setDraggingMetric((prev) => {
        const resolved = typeof next === 'function' ? next(prev) : next;
        draggingMetricRef.current = resolved;
        return resolved;
      });
    },
    []
  );

  // Local 60fps drag preview buffer so live node/transform/eraser drags don't force
  // whole-app ProjectContext re-renders on every animation frame.
  const [dragPreviewContours, setDragPreviewContours] = useState<PathContour[] | null>(null);
  const dragPreviewContoursRef = useRef<PathContour[] | null>(null);
  const isTransformSessionActiveRef = useRef<boolean>(false);
  const activeNodeDragSessionRef = useRef<React.MutableRefObject<import('../hooks/useNodeEditing').NodeDragSession | null> | null>(null);
  const activeIsErasingRef = useRef<React.MutableRefObject<boolean> | null>(null);

  useEffect(() => {
    dragPreviewContoursRef.current = null;
    setDragPreviewContours(null);
    dragPreviewMetricsRef.current = null;
    setDragPreviewMetrics(null);
    draggingMetricRef.current = null;
    isTransformSessionActiveRef.current = false;
  }, [selectedUnicode, activeIvsKey]);

  const handleNodeDragChangeContours = useCallback(
    (nextContours: PathContour[], options?: { skipHistory?: boolean }) => {
      if (options?.skipHistory && activeNodeDragSessionRef.current?.current) {
        dragPreviewContoursRef.current = nextContours;
        contoursRef.current = nextContours;
        setDragPreviewContours(nextContours);
        return;
      }
      dragPreviewContoursRef.current = null;
      setDragPreviewContours(null);
      contoursRef.current = nextContours;
      onChangeContoursRef.current(nextContours, options);
    },
    []
  );

  const handleTransformChangeContours = useCallback(
    (nextContours: PathContour[], options?: { skipHistory?: boolean }) => {
      if (options?.skipHistory && isTransformSessionActiveRef.current) {
        dragPreviewContoursRef.current = nextContours;
        contoursRef.current = nextContours;
        setDragPreviewContours(nextContours);
        return;
      }
      dragPreviewContoursRef.current = null;
      setDragPreviewContours(null);
      contoursRef.current = nextContours;
      onChangeContoursRef.current(nextContours, options);
    },
    []
  );

  const handleEraserChangeContours = useCallback(
    (nextContours: PathContour[], options?: { skipHistory?: boolean }) => {
      if (options?.skipHistory && activeIsErasingRef.current?.current) {
        dragPreviewContoursRef.current = nextContours;
        contoursRef.current = nextContours;
        setDragPreviewContours(nextContours);
        return;
      }
      dragPreviewContoursRef.current = null;
      setDragPreviewContours(null);
      contoursRef.current = nextContours;
      onChangeContoursRef.current(nextContours, options);
    },
    []
  );

  const handleMetricsDragChangeLsb = useCallback(
    (val: number, options?: { skipHistory?: boolean }) => {
      if (options?.skipHistory && draggingMetricRef.current !== null) {
        const next = { ...dragPreviewMetricsRef.current, lsb: val };
        dragPreviewMetricsRef.current = next;
        setDragPreviewMetrics(next);
        return;
      }
      dragPreviewMetricsRef.current = null;
      setDragPreviewMetrics(null);
      onChangeLsbRef.current?.(val, options);
    },
    []
  );

  const handleMetricsDragChangeAdvanceWidth = useCallback(
    (val: number, options?: { skipHistory?: boolean }) => {
      if (options?.skipHistory && draggingMetricRef.current !== null) {
        const next = { ...dragPreviewMetricsRef.current, advanceWidth: val };
        dragPreviewMetricsRef.current = next;
        setDragPreviewMetrics(next);
        return;
      }
      dragPreviewMetricsRef.current = null;
      setDragPreviewMetrics(null);
      onChangeAdvanceWidthRef.current?.(val, options);
    },
    []
  );

  const handleCommitMetricsDrag = useCallback(() => {
    const pending = dragPreviewMetricsRef.current;
    dragPreviewMetricsRef.current = null;
    setDragPreviewMetrics(null);
    if (!pending) return;
    if (pending.lsb !== undefined) {
      onChangeLsbRef.current?.(pending.lsb, { skipHistory: true });
    }
    if (pending.advanceWidth !== undefined) {
      onChangeAdvanceWidthRef.current?.(pending.advanceWidth, { skipHistory: true });
    }
  }, []);

  const handleCancelMetricsDrag = useCallback((hadCommittedHistory: boolean) => {
    dragPreviewMetricsRef.current = null;
    setDragPreviewMetrics(null);
    if (hadCommittedHistory) {
      onDiscardLastHistoryRef.current?.(propsContoursRef.current);
    }
  }, []);

  const stageLsb = dragPreviewMetrics?.lsb ?? lsb;
  const stageAdvanceWidth = dragPreviewMetrics?.advanceWidth ?? advanceWidth;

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

  // Throttled RAF references for ultra-smooth 60fps canvas operations
  const generalCrosshairRef = useRef<SVGGElement | null>(null);
  const eraserReticleRef = useRef<SVGGElement | null>(null);
  const drawingReticleRef = useRef<SVGGElement | null>(null);
  const eraseRafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (eraseRafRef.current != null) cancelAnimationFrame(eraseRafRef.current);
    };
  }, []);

  // Active Smart Snap Guidelines
  const [activeSnapGuides, setActiveSnapGuides] = useState<SnapGuideLine[]>([]);
  const isShapeTool = isShapeToolMode(toolMode);

  // Dynamic snap metrics calculated from project metadata and font canvas UPM.
  // Computed before the guidelines hook: the drag-end snap (M6/L17) needs
  // the metrics, and the hook needs them at call time.
  const snapMetrics = useMemo(() => {
    const resolved = resolveCanvasMetrics(project?.metadata, upm);
    return {
      lsb: stageLsb,
      advanceWidth: stageAdvanceWidth,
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
    stageLsb,
    stageAdvanceWidth,
    upm,
    project?.metadata?.ascender,
    project?.metadata?.descender,
    project?.metadata?.capHeight,
    project?.metadata?.xHeight,
    preferences.kanjiFrameRatio,
    preferences.kanaFrameRatio,
  ]);

  // Custom Guidelines Hook. H1: when App passes the list, it owns the
  // per-project guidelines (persisted to localStorage); otherwise the
  // hook keeps them in local state.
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
  } = useCustomGuidelines({
    upm,
    toolMode,
    isShapeTool,
    showCanvasToast,
    customGuidelines: customGuidelinesProp,
    onCustomGuidelinesChange: onChangeCustomGuidelines,
    gridSettings,
    snapMetrics,
    zoom,
  });

  const traceEnabledRef = useRef<boolean>(Boolean(traceSettings.enabled));
  traceEnabledRef.current = Boolean(traceSettings.enabled);

  const {
    rulerMeasurement,
    setRulerMeasurement,
    brushStraightMode,
    setBrushStraightMode,
    handleRulerPointerDown,
    handleRulerPointerMove,
    handleRulerPointerUp,
    handleCreateGuidelineFromRuler,
  } = useRulerMeasure({
    contours,
    contoursRef,
    snapMetrics,
    customGuidelines,
    setCustomGuidelines,
    gridSettings,
    zoom,
    upm,
    setActiveSnapGuides,
    showCanvasToast,
  });
  const handleConvertRulerToGuideline = handleCreateGuidelineFromRuler;

  const handleDeleteSelectedRef = useRef<() => void>(() => {});

  const {
    brushStrokePointsRef,
    activeBrushPathRef,
    activeBrushSvgDRef,
    resetBrushDrawing,
    finalizeBrushDrawing,
    handleBrushPointerDown,
    handleBrushPointerMove,
    handleBrushPointerUp,
  } = useBrushDrawing({
    toolMode,
    brushWidth,
    brushStyle,
    pressureSensitivity,
    pressureCurve,
    smoothingIntensity,
    zoom,
    autoSmoothBrush,
    smoothStrength,
    autoUnionBrush,
    activePenPreset,
    brushStraightMode,
    customGuidelines,
    gridSettings,
    screenToCanvas,
    contoursRef,
    onChangeContours,
    onCommitHistory,
    setIsStylusActive,
    isStylusActive,
    onPressureUpdate: setLiveStylusPressure,
  });

  const handleNodeEditingDeleteContour = useCallback(() => {
    handleDeleteSelectedRef.current();
  }, []);

  const handleNodeEditingRegisterChildPointerDown = useCallback((e: React.PointerEvent) => {
    return registerChildPointerDownRef.current ? registerChildPointerDownRef.current(e) : true;
  }, []);

  const {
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
    handleNodeDragEnd: rawHandleNodeDragEnd,
    handleNodeDragCancel: rawHandleNodeDragCancel,
    handleToggleNodeType,
    handleCycleSpiroPointType,
    handleAddNodeToSelected,
    handleDeleteSelectedNode,
    handleNudgeSelectedNode,
  } = useNodeEditing({
    toolMode,
    zoom,
    zoomRef,
    contours,
    contoursRef,
    onChangeContours: handleNodeDragChangeContours,
    onCommitHistory,
    onDiscardLastHistory,
    screenToCanvas,
    gridSettings,
    snapMetrics,
    customGuidelines,
    showCanvasToast,
    onDeleteSelectedContour: handleNodeEditingDeleteContour,
    setActiveSnapGuides,
    isGlyphLocked,
    showTouchLoupe,
    nodeStyle,
    registerChildPointerDown: handleNodeEditingRegisterChildPointerDown,
  });

  activeNodeDragSessionRef.current = nodeDragSessionRef;

  const handleNodeDragEnd = useCallback((): boolean => {
    const ended = rawHandleNodeDragEnd();
    if (dragPreviewContoursRef.current) {
      const committed = dragPreviewContoursRef.current;
      dragPreviewContoursRef.current = null;
      setDragPreviewContours(null);
      contoursRef.current = committed;
      onChangeContoursRef.current(committed, { skipHistory: true });
    }
    return ended;
  }, [rawHandleNodeDragEnd]);

  const handleNodeDragCancel = useCallback((): boolean => {
    dragPreviewContoursRef.current = null;
    setDragPreviewContours(null);
    return rawHandleNodeDragCancel();
  }, [rawHandleNodeDragCancel]);

  const handleToggleTouchLoupe = useCallback(() => {
    setShowTouchLoupe((prev) => {
      const next = !prev;
      if (!next) {
        setTouchLoupeState((loupePrev) => (loupePrev.visible ? { ...loupePrev, visible: false } : loupePrev));
      }
      showCanvasToast(next ? '拡大鏡（ルーペ）をONにしました' : '拡大鏡（ルーペ）をOFFにしました');
      return next;
    });
  }, [setShowTouchLoupe, setTouchLoupeState, showCanvasToast]);

  // ---------------- PEN TOOL HOOK ----------------
  const {
    penStrokeWidth,
    handleSetPenStrokeWidth,
    handleResetPenStrokeWidth,
    penCapStyle,
    handleSetPenCapStyle,
    activePenContour,
    setActivePenContour,
    penHudPos,
    setPenHudPos,
    handleUndoPenNode,
    handleResetPenContour,
    handleFinishPenContour,
    handlePenHudPointerDown,
    handlePenHudPointerMove,
    handlePenHudPointerUp,
    penSvgPath,
  } = usePenTool({
    toolMode,
    contours,
    contoursRef,
    autoResolveBrushOverlap,
    containerRef,
    onChangeContours,
    onCommitHistory,
    showCanvasToast,
    setSelectedContourId,
    setSelectedContourIds,
    setSelectedNodeId,
    setSelectedHandleType,
    isGlyphLocked,
  });

  // Register the drawing-side reset (smoothing settings + pen stroke
  // width) so the pen presets modal can restore defaults through App.
  const resetCanvasPrefsRef = useRef<() => void>(() => {});
  resetCanvasPrefsRef.current = () => {
    resetCanvasLocalPrefs();
    handleResetPenStrokeWidth();
  };
  useEffect(() => {
    onRegisterResetCanvasPrefs?.(() => resetCanvasPrefsRef.current());
  }, [onRegisterResetCanvasPrefs]);

  const explicitlyReleasedPointersRef = useRef<Map<number, number>>(new Map());
  const registerChildPointerDownRef = useRef<((e: React.PointerEvent) => boolean) | null>(null);

  const handleEraserUndoOnCancel = useCallback(() => {
    dragPreviewContoursRef.current = null;
    setDragPreviewContours(null);
    contoursRef.current = propsContoursRef.current;
    if (!onDiscardLastHistoryRef.current?.(propsContoursRef.current)) {
      onUndoRef.current?.();
    }
  }, []);

  // ---------------- CANVAS ERASER HOOK ----------------
  const {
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
    handleEraserPointerUp: rawHandleEraserPointerUp,
    handleEraserPointerCancel: rawHandleEraserPointerCancel,
  } = useCanvasEraser({
    toolMode,
    contours,
    contoursRef,
    onChangeContours: handleEraserChangeContours,
    onCommitHistory,
    onUndo: handleEraserUndoOnCancel,
    showCanvasToast,
    selectedContourIds,
    selectedContourId,
    selectedNodeIds,
    selectedNodeId,
    setSelectedContourIds,
    setSelectedContourId,
    setSelectedNodeIds,
    setSelectedNodeId,
    explicitlyReleasedPointersRef,
  });

  activeIsErasingRef.current = isErasingRef;

  const handleEraserPointerUp = useCallback(
    (e?: React.PointerEvent<SVGSVGElement>) => {
      const ended = rawHandleEraserPointerUp(e);
      if (dragPreviewContoursRef.current && !isErasingRef.current) {
        const committed = dragPreviewContoursRef.current;
        dragPreviewContoursRef.current = null;
        setDragPreviewContours(null);
        contoursRef.current = committed;
        onChangeContoursRef.current(committed, { skipHistory: true });
      }
      return ended;
    },
    [rawHandleEraserPointerUp, isErasingRef]
  );

  const handleEraserPointerCancel = useCallback(
    (e?: React.PointerEvent<SVGSVGElement>) => {
      const cancelled = rawHandleEraserPointerCancel(e);
      if (dragPreviewContoursRef.current) {
        dragPreviewContoursRef.current = null;
        setDragPreviewContours(null);
        contoursRef.current = propsContoursRef.current;
      }
      return cancelled;
    },
    [rawHandleEraserPointerCancel]
  );

  // ---------------- FILL TOOL HOOK ----------------
  const { fillMode, setFillMode, handleFillPointerDown } = useCanvasFill({
    contours,
    contoursRef,
    onChangeContours,
    onCommitHistory,
    showCanvasToast,
  });

  // ---------------- SHAPE CREATION HOOK ----------------
  const {
    shapeStartPoint,
    setShapeStartPoint,
    setShapeCurrentPoint,
    handleShapePointerDown,
    handleShapePointerMove,
    handleShapePointerUp,
    activeShapeContours,
    isShiftLockRatio,
    setIsShiftLockRatio,
    isAltFromCenter,
    setIsAltFromCenter,
    reset: resetShapeCreation,
  } = useShapeCreation({
    toolMode,
    brushWidth,
    zoom,
    contours,
    contoursRef,
    snapMetrics,
    customGuidelines,
    gridSettings,
    onChangeContours,
    onCommitHistory,
    setActiveSnapGuides,
    setSelectedContourIds,
    setSelectedContourId,
  });

  // ---------------- TRANSFORMATION SESSION HOOK ----------------
  const {
    transformSession,
    setTransformSession,
    rotateDisplayAngle,
    handleTransformPointerDown: rawHandleTransformPointerDown,
    handleTransformPointerMove,
    handleTransformPointerUp: rawHandleTransformPointerUp,
    cancelTransformSession: rawCancelTransformSession,
    pendingTransformContoursRef,
  } = useTransformSession({
    contours,
    contoursRef,
    selectedContourIds,
    screenToCanvas,
    onChangeContours: handleTransformChangeContours,
    onCommitHistory,
    onDiscardLastHistory,
    gridSettings,
    snapMetrics,
    customGuidelines,
    zoom,
    zoomRef,
    setActiveSnapGuides,
    isGlyphLocked,
    showCanvasToast,
  });

  const handleTransformPointerDown = useCallback(
    (
      e: React.PointerEvent,
      handle: import('./canvas/hooks/useTransformSession').TransformHandleType,
      overrideTargetIds?: string[]
    ): boolean => {
      if (e.pointerType === 'mouse' && e.button !== 0) return false;
      if (registerChildPointerDownRef.current && !registerChildPointerDownRef.current(e)) {
        return false;
      }
      const started = rawHandleTransformPointerDown(e, handle, overrideTargetIds);
      isTransformSessionActiveRef.current = started;
      return started;
    },
    [rawHandleTransformPointerDown]
  );

  const handleTransformPointerUp = useCallback((): boolean => {
    isTransformSessionActiveRef.current = false;
    const ended = rawHandleTransformPointerUp();
    if (dragPreviewContoursRef.current) {
      const committed = dragPreviewContoursRef.current;
      dragPreviewContoursRef.current = null;
      setDragPreviewContours(null);
      contoursRef.current = committed;
      onChangeContoursRef.current(committed, { skipHistory: true });
    }
    return ended;
  }, [rawHandleTransformPointerUp]);

  const cancelTransformSession = useCallback(
    (options?: { skipRestore?: boolean }) => {
      isTransformSessionActiveRef.current = false;
      dragPreviewContoursRef.current = null;
      setDragPreviewContours(null);
      rawCancelTransformSession(options);
    },
    [rawCancelTransformSession]
  );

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
    containerRef,
    traceSettings,
    onChangeTraceSettings,
    activeChar,
    showCanvasToast,
  });

  // Keep selection state strictly in-sync with current contours
  useEffect(() => {
    if (!nodeDragSessionRef.current && !isTransformSessionActiveRef.current && !isErasingRef.current) {
      dragPreviewContoursRef.current = null;
      setDragPreviewContours(null);
    }
    contoursRef.current = dragPreviewContoursRef.current ?? contours;
    if (!contours || contours.length === 0) {
      if (activeBrushPathRef.current) {
        activeBrushPathRef.current.setAttribute('d', '');
      }
      activeBrushSvgDRef.current = '';
      resetEraserVisuals();
      brushStrokePointsRef.current = [];
      setSelectedContourIds((prev) => (prev.length === 0 ? prev : []));
      setSelectedNodeIds((prev) => (prev.length === 0 ? prev : []));
      setSelectedHandleType((prev) => (prev === null ? prev : null));
      return;
    }

    setSelectedContourIds((prev) => {
      if (prev.length === 0) return prev;
      const validContourIds = new Set(contours.map((c) => c.id));
      const next = prev.filter((id) => validContourIds.has(id));
      return next.length === prev.length ? prev : next;
    });
    setSelectedNodeIds((prev) => {
      if (prev.length === 0) return prev;
      const validNodeIds = new Set<string>();
      for (const c of contours) {
        for (const n of c.nodes) {
          validNodeIds.add(n.id);
        }
      }
      const next = prev.filter((id) => validNodeIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [contours, resetEraserVisuals, setSelectedContourIds, setSelectedHandleType, setSelectedNodeIds, activeBrushPathRef, activeBrushSvgDRef, brushStrokePointsRef]);



  const getCanvasCursor = useCallback(() => {
    const isReticleEnabled = gridSettings.showCursorCrosshair !== false;
    const isHighContrast = gridSettings.highContrastCursor !== false;

    if (isSpacePressed || toolMode === 'hand' || isPanning) {
      if (isReticleEnabled && isHighContrast) {
        return isPanning ? HIGH_CONTRAST_GRABBING_CURSOR : HIGH_CONTRAST_GRAB_CURSOR;
      }
      return isPanning ? 'grabbing' : 'grab';
    }

    if (!isReticleEnabled) {
      return 'default';
    }

    if (toolMode === 'pen' || toolMode === 'brush') {
      return isHighContrast ? HIGH_CONTRAST_PEN_CURSOR : 'crosshair';
    }
    if (toolMode === 'node') return isHighContrast ? HIGH_CONTRAST_NODE_CURSOR : 'default';
    if (toolMode === 'select') return isHighContrast ? HIGH_CONTRAST_NODE_CURSOR : 'default';
    if (toolMode === 'eraser') {
      if (eraserMode === 'node') {
        return isHighContrast ? HIGH_CONTRAST_ANCHOR_ERASER_CURSOR : 'crosshair';
      }
      return isHighContrast ? HIGH_CONTRAST_ERASER_CURSOR : 'crosshair';
    }
    if (toolMode === 'fill') {
      return isHighContrast ? HIGH_CONTRAST_FILL_CURSOR : 'crosshair';
    }
    if (toolMode === 'trace_adjust') {
      return 'move';
    }
    if (isShapeTool || toolMode === 'ruler') {
      return isHighContrast ? HIGH_CONTRAST_CROSSHAIR_CURSOR : 'crosshair';
    }
    return 'default';
  }, [gridSettings.highContrastCursor, gridSettings.showCursorCrosshair, toolMode, eraserMode, isPanning, isSpacePressed, isShapeTool]);

  // Canvas right-click context menu state
  const [contextMenuState, setContextMenuState] = useState<{ x: number; y: number } | null>(null);
  const canvasLongPressOpenedAtRef = useRef(0);

  // C2: right-click hit-tests the cursor position before opening the menu.
  // A hit contour becomes the selection; when several contours are already
  // selected, the selection is kept only when it contains the hit contour.
  // A blank area clears the selection so the no-selection menu opens.
  const handleCanvasContextMenu = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      if (
        e.nativeEvent instanceof Event &&
        canvasLongPressOpenedAtRef.current > 0 &&
        Date.now() - canvasLongPressOpenedAtRef.current < 1000
      ) {
        canvasLongPressOpenedAtRef.current = 0;
        return;
      }
      handleNodeDragCancel();
      cancelTransformSession();
      setMarqueeSelection(null);
      if (activePenContour) {
        if (activePenContour.nodes.length >= 2) {
          handleFinishPenContour(false);
        } else {
          handleResetPenContour();
        }
      }

      const pos = screenToCanvas(e.clientX, e.clientY);
      const liveZoom = zoomRef.current || zoom || 1;

      if (toolMode === 'node') {
        const nodeRadius = 16 / liveZoom;
        for (let ci = contours.length - 1; ci >= 0; ci--) {
          const contour = contours[ci];
          for (let ni = contour.nodes.length - 1; ni >= 0; ni--) {
            const node = contour.nodes[ni];
            if (Math.hypot(pos.x - node.x, pos.y - node.y) <= nodeRadius) {
              setSelectedContourId(contour.id);
              setSelectedContourIds((prev) =>
                prev.length > 1 && prev.includes(contour.id) ? prev : [contour.id]
              );
              setSelectedNodeId(node.id);
              setSelectedNodeIds((prev) =>
                prev.includes(node.id) ? prev : [node.id]
              );
              setSelectedHandleType(null);
              setContextMenuState({ x: e.clientX, y: e.clientY });
              return;
            }
          }
        }
      }

      const hitId = hitTestContours(contours, pos, Math.max(6, 10 / liveZoom));
      if (hitId) {
        const keptContourIds =
          selectedContourIds.length > 1 && selectedContourIds.includes(hitId)
            ? selectedContourIds
            : [hitId];
        setSelectedContourIds(keptContourIds);
        setSelectedContourId(hitId);
        const keptSet = new Set(keptContourIds);
        const validNodeIdsInSelection = new Set(
          contours.filter((c) => keptSet.has(c.id)).flatMap((c) => c.nodes.map((n) => n.id))
        );
        const nextNodeIds =
          toolMode === 'node' && selectedContourIds.includes(hitId)
            ? selectedNodeIds.filter((id) => validNodeIdsInSelection.has(id))
            : [];
        if (nextNodeIds.length === 0) {
          setSelectedNodeId(null);
          setSelectedNodeIds([]);
        } else {
          setSelectedNodeIds(nextNodeIds);
          if (selectedNodeId && !validNodeIdsInSelection.has(selectedNodeId)) {
            setSelectedNodeId(nextNodeIds[0]);
          }
        }
        setSelectedHandleType(null);
      } else {
        setSelectedContourIds([]);
        setSelectedContourId(null);
        setSelectedNodeId(null);
        setSelectedNodeIds([]);
        setSelectedHandleType(null);
      }
      setContextMenuState({ x: e.clientX, y: e.clientY });
    },
    [
      screenToCanvas,
      contours,
      zoom,
      toolMode,
      activePenContour,
      selectedContourIds,
      selectedNodeId,
      selectedNodeIds,
      handleNodeDragCancel,
      cancelTransformSession,
      handleResetPenContour,
      setMarqueeSelection,
      setSelectedContourIds,
      setSelectedContourId,
      setSelectedNodeId,
      setSelectedNodeIds,
      setSelectedHandleType,
    ]
  );

  const handleCloseContextMenu = useCallback(() => setContextMenuState(null), []);
  const handleTraceImageError = useCallback(
    () => showCanvasToast('下絵画像を読み込めませんでした', '画像ファイルを確認してください'),
    [showCanvasToast]
  );

  const handledNativePointerEventsRef = useRef<WeakSet<Event>>(new WeakSet());

  // ---------------- POINTER EVENT DISPATCHER ----------------
  const {
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel,
    handleMetricsPointerUp,
    handleMetricsPointerCancel,
    registerChildPointerDown,
    clearHoverPos,
    isPenDrawingRef,
    lastPenActiveTimeRef,
    touchPointersRef,
    pointerTypesRef,
    isTwoFingerGestureRef,
    twoFingerCooldownUntilRef,
    activeDrawingPointerIdRef,
    activePanPointerIdRef,
  } = useCanvasPointerDispatcher({
    zoom,
    pan,
    setZoom,
    setPan,
    zoomRef,
    panRef,
    screenToCanvas,
    resetView,
    containerRef,
    canvasGroupRef,
    getContainerRectFast,
    invalidateContainerRect,
    upm,
    clampPan,
    isSpacePressed,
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
    lsb: stageLsb,
    advanceWidth: stageAdvanceWidth,
    onChangeLsb: handleMetricsDragChangeLsb,
    onChangeAdvanceWidth: handleMetricsDragChangeAdvanceWidth,
    onCommitMetricsDrag: handleCommitMetricsDrag,
    onCancelMetricsDrag: handleCancelMetricsDrag,
    draggingMetric,
    setDraggingMetric: handleSetDraggingMetric,
    handleBrushPointerDown,
    handleBrushPointerMove,
    handleBrushPointerUp,
    resetBrushDrawing,
    brushStrokePointsRef,
    activeBrushPathRef,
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
    handleTransformPointerMove,
    handleTransformPointerUp,
    setTransformSession,
    cancelTransformSession,
    rulerMeasurement,
    handleRulerPointerDown,
    handleRulerPointerMove,
    handleRulerPointerUp,
    lockGuidelines,
    draggingGuidelineId,
    setDraggingGuidelineId,
    updateDraggingGuideline,
    finishDraggingGuideline,
    isDraggingTrace,
    isResizingTrace,
    handleTracePointerMove,
    handleTraceAdjustPointerDown: handlePointerDownTraceImage,
    resetTraceDragState,
    traceSettings,
    onChangeTraceSettings,
    gridSettings,
    snapMetrics,
    customGuidelines,
    setActiveSnapGuides,
    onChangeContours,
    onCommitHistory,
    onUndo,
    onRedo,
    showCanvasToast,
    isGlyphLocked,
    isContextMenuOpen: contextMenuState !== null,
    onCloseContextMenu: handleCloseContextMenu,
    handledNativePointerEventsRef,
    explicitlyReleasedPointersRef,
  });
  registerChildPointerDownRef.current = registerChildPointerDown;

  // Canvas long-press context menu (touch equivalent of right-click).
  // Mirrors the glyph grid card (GlyphGridCard): 480ms hold, cancelled
  // when the finger moves more than 10px, or when palm rejection / active
  // stylus / drag / modal is active.
  const canvasLongPressTimerRef = useRef<number | null>(null);
  const canvasTouchStartPosRef = useRef<{ x: number; y: number } | null>(null);

  const clearCanvasLongPress = useCallback(() => {
    if (canvasLongPressTimerRef.current !== null) {
      window.clearTimeout(canvasLongPressTimerRef.current);
      canvasLongPressTimerRef.current = null;
    }
    canvasTouchStartPosRef.current = null;
  }, []);

  useEffect(() => clearCanvasLongPress, [clearCanvasLongPress]);

  const handleCanvasTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (e.touches.length !== 1 || isAnyModalOpenRef.current) {
        clearCanvasLongPress();
        return;
      }
      if (toolMode !== 'select' && toolMode !== 'node') return;
      if (isTwoFingerGestureRef.current || nodeDragSessionRef.current) {
        clearCanvasLongPress();
        return;
      }
      const isPenRecentlyActive = Date.now() - lastPenActiveTimeRef.current < 1500;
      const isPalmBlocked =
        palmRejectionMode === 'strict_pen_only' ||
        (palmRejectionMode === 'auto' && (isPenDrawingRef.current || isPenRecentlyActive));
      if (isPalmBlocked) return;

      const targetEl = e.target as HTMLElement;
      if (targetEl.closest('button, a, input, select, textarea, [role="button"]')) return;
      const touch = e.touches[0] as Touch & { touchType?: string };
      if (touch.touchType === 'stylus') return;
      const clientX = touch.clientX;
      const clientY = touch.clientY;
      canvasLongPressOpenedAtRef.current = 0;
      canvasTouchStartPosRef.current = { x: clientX, y: clientY };
      clearCanvasLongPress();
      canvasLongPressTimerRef.current = window.setTimeout(() => {
        if (isTwoFingerGestureRef.current || nodeDragSessionRef.current || isAnyModalOpenRef.current) {
          return;
        }
        canvasLongPressOpenedAtRef.current = Date.now();
        const syntheticEvent = {
          preventDefault: () => {},
          stopPropagation: () => {},
          clientX,
          clientY,
        } as unknown as React.MouseEvent;
        handleCanvasContextMenu(syntheticEvent);
      }, preferences.longPressDelayMs ?? CANVAS_LONG_PRESS_MS);
    },
    [clearCanvasLongPress, toolMode, palmRejectionMode, handleCanvasContextMenu, isTwoFingerGestureRef, nodeDragSessionRef, isPenDrawingRef, lastPenActiveTimeRef, preferences.longPressDelayMs]
  );

  const handleCanvasTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (!canvasTouchStartPosRef.current || e.touches.length !== 1) return;
      const touch = e.touches[0];
      if (
        isLongPressMoveCancelled(canvasTouchStartPosRef.current, {
          x: touch.clientX,
          y: touch.clientY,
        })
      ) {
        clearCanvasLongPress();
      }
    },
    [clearCanvasLongPress]
  );

  // A marquee selection starts once its box exceeds 4 screen px. Stop a
  // pending long-press as soon as that happens, so the timer cannot fire
  // afterwards and open the context menu over (and discard) the marquee.
  // This covers drags whose touchmove did not go through
  // handleCanvasTouchMove above.
  useEffect(() => {
    if (!marqueeSelection) return;
    const boxW = Math.abs(marqueeSelection.current.x - marqueeSelection.start.x);
    const boxH = Math.abs(marqueeSelection.current.y - marqueeSelection.start.y);
    const marqueeThreshold = 4 / (zoom || 1);
    if (boxW > marqueeThreshold || boxH > marqueeThreshold) {
      clearCanvasLongPress();
    }
  }, [marqueeSelection, zoom, clearCanvasLongPress]);

  const handleCopySelectedContextMenu = useMemo(
    () =>
      onCopySelectedContours
        ? () => onCopySelectedContours(selectedContourIds)
        : undefined,
    [onCopySelectedContours, selectedContourIds]
  );

  const handlePointerLeave = useCallback(() => {
    if (generalCrosshairRef.current) generalCrosshairRef.current.style.display = 'none';
    if (eraserReticleRef.current) eraserReticleRef.current.style.display = 'none';
    if (drawingReticleRef.current) drawingReticleRef.current.style.display = 'none';
    clearHoverPos();
    setPenMousePos(null);
    resetPenInteractionMeta();
  }, [clearHoverPos]);

  // Consolidated Tool Switch & Pointer Loss Cleanup
  const { handleLostPointerCapture } = useToolModeCleanup({
    toolMode,
    selectedUnicode,
    activeIvsKey,
    gridSettingsShowRulers: gridSettings?.showRulers,
    setShowMobilePartSheet,
    setMarqueeSelection,
    resetShapeCreation,
    resetEraserVisuals,
    setRulerMeasurement,
    cancelTransformSession,
    setActiveSnapGuides,
    setTouchLoupeState,
    resetBrushDrawing,
    finalizeBrushDrawing,
    setActivePenContour,
    setShapeStartPoint,
    setShapeCurrentPoint,
    setTransformSession,
    setSelectedContourIds,
    setSelectedNodeId,
    setSelectedHandleType,
    setDraggingMetric: handleSetDraggingMetric,
    setDraggingGuidelineId,
    activeBrushPathRef,
    activeBrushSvgDRef,
    pendingTransformContoursRef,
    isPenDrawingRef,
    isTwoFingerGestureRef,
    setIsPanning,
    resetTraceDragState,
    nodeDragSessionRef,
    drawingReticleRef,
    isErasingRef,
    activeDrawingPointerIdRef,
    handleNodeDragEnd,
    handleNodeDragCancel,
    handleTransformPointerUp,
    handleEraserPointerUp,
    handleRulerPointerUp,
    handleMetricsPointerUp,
    handleMetricsPointerCancel,
    finishDraggingGuideline,
    cancelDraggingGuideline,
    // H9: the guide-eraser mode is reset when the tool or glyph changes.
    setIsGuideEraserActive,
    // L13: finalize the uncommitted pen path on tool switch instead of
    // discarding it.
    activePenContour,
    finalizePenContour: () => handleFinishPenContour(false),
    explicitlyReleasedPointersRef,
  });

  const handleWindowPointerEndRef = useRef<(() => void) | undefined>(undefined);
  handleWindowPointerEndRef.current = handleLostPointerCapture;
  const handleWindowPointerCancelRef = useRef<(() => void) | undefined>(undefined);
  handleWindowPointerCancelRef.current = () => {
    if (isTwoFingerGestureRef.current) return;
    activeDrawingPointerIdRef.current = null;
    handleNodeDragCancel();
    cancelTransformSession();
    resetBrushDrawing();
    if (activeBrushPathRef.current) {
      activeBrushPathRef.current.setAttribute('d', '');
    }
    if (drawingReticleRef.current) drawingReticleRef.current.style.display = 'none';
    if (!handleEraserPointerCancel()) {
      isErasingRef.current = false;
      lastErasePosRef.current = null;
      resetEraserVisuals();
    }
    if (eraserReticleRef.current) eraserReticleRef.current.style.display = 'none';
    if (generalCrosshairRef.current) generalCrosshairRef.current.style.display = 'none';
    resetShapeCreation();
    setRulerMeasurement(null);
    isPenDrawingRef.current = false;
    setIsPanning(false);
    resetTraceDragState();
    handleMetricsPointerCancel();
    cancelDraggingGuideline();
    setMarqueeSelection(null);
    setActiveSnapGuides((prev) => (prev.length === 0 ? prev : []));
    setTouchLoupeState((prev) => (prev.visible ? { ...prev, visible: false } : prev));
  };

  // Native wheel & touch gesture registration hook
  useCanvasNativeGestures({
    containerRef,
    canvasGroupRef,
    getContainerRectFast,
    upm,
    isAnyModalOpenRef,
    toolModeRef,
    traceEnabledRef,
    brushWidthRef,
    eraserSizeRef,
    onChangeBrushWidthRef,
    onChangeTraceSettingsRef,
    setEraserSize,
    setZoom,
    setPan,
    zoomRef,
    panRef,
    clampPan,
    showCanvasToast,
    setTouchLoupeState,
    isErasingRef,
    resetEraserVisuals,
    touchPointersRef,
    pointerTypesRef,
    isTwoFingerGestureRef,
    twoFingerCooldownUntilRef,
    isPenDrawingRef,
    lastPenActiveTimeRef,
    onWindowPointerEndRef: handleWindowPointerEndRef,
    onWindowPointerCancelRef: handleWindowPointerCancelRef,
    handledNativePointerEventsRef,
    activeDrawingPointerIdRef,
    activePanPointerIdRef,
  });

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

  // Canvas keyboard shortcuts & spacebar pan navigation
  useCanvasShortcuts({
    isAnyModalOpen: effectiveIsAnyModalOpen || contextMenuState !== null,
    toolMode,
    activePenContour,
    selectedContourIds,
    selectedNodeId,
    selectedNodeIds,
    selectedContourId,
    rulerMeasurement,
    gridSettings,
    onChangeGridSettings,
    resetView,
    handleZoomStep,
    onToggleZenMode,
    handleResetTracePosition,
    handleResetPenContour,
    handleUndoPenNode,
    handleFinishPenContour,
    handleDeleteSelectedNode,
    handleDeleteSelected,
    handleToggleNodeType,
    handleSmoothStrokeSelected,
    handleDrawRulerAsStroke,
    onSelectPrevGlyph,
    onSelectNextGlyph,
    setShowNodes,
    setOutlineOnly,
    setEraserSize,
    brushWidth,
    onChangeBrushWidth,
    onAdjustBrushSize,
    setRulerMeasurement,
    setSelectedContourIds,
    setSelectedNodeId,
    setSelectedHandleType,
    setIsSpacePressed,
    showCanvasToast,
    onNudgeSelection: handleNudgeSelection,
    isGlyphLocked,
    // L14: Escape cancels an in-progress marquee / node drag / transform
    // drag before falling through to clearing the selection.
    marqueeSelection,
    setMarqueeSelection,
    handleCancelNodeDrag: handleNodeDragCancel,
    cancelTransformSession,
    isTransformActive: Boolean(transformSession),
    isShapeDragging: Boolean(shapeStartPoint),
    handleCancelShapeCreation: resetShapeCreation,
    draggingGuidelineId,
    cancelGuidelineDrag: cancelDraggingGuideline,
    draggingMetric,
    handleCancelMetricsDrag: handleMetricsPointerCancel,
  });

  const lastNotifiedSelectionRef = useRef<{
    contourIds: string[];
    nodeId: string | null;
    handleType: 'node' | 'handleIn' | 'handleOut' | null;
  } | null>(null);

  useEffect(() => {
    if (!onSelectionChange) return;
    const prev = lastNotifiedSelectionRef.current;
    if (
      prev &&
      prev.nodeId === selectedNodeId &&
      prev.handleType === selectedHandleType &&
      prev.contourIds.length === selectedContourIds.length &&
      prev.contourIds.every((id, idx) => id === selectedContourIds[idx])
    ) {
      return;
    }
    const next = {
      contourIds: selectedContourIds,
      nodeId: selectedNodeId,
      handleType: selectedHandleType,
    };
    lastNotifiedSelectionRef.current = next;
    onSelectionChange(next);
  }, [selectedContourIds, selectedNodeId, selectedHandleType, onSelectionChange]);

  const [showDraftLayersDrawer, setShowDraftLayersDrawer] = useState(false);
  const [showAnchors, setShowAnchors] = useState<boolean>(() => Boolean(anchors && anchors.length > 0));
  const anchorsManualOverrideRef = useRef<boolean | null>(null);
  const [simplifyPreviewState, setSimplifyPreviewState] = useState<{
    open: boolean;
    tolerance: number;
    targetIds: string[];
  }>({ open: false, tolerance: 4, targetIds: [] });

  useEffect(() => {
    setSimplifyPreviewState((prev) => (prev.open ? { open: false, tolerance: 4, targetIds: [] } : prev));
  }, [selectedUnicode, activeIvsKey]);

  useEffect(() => {
    if (anchorsManualOverrideRef.current === null && anchors && anchors.length > 0) {
      setShowAnchors(true);
    }
  }, [selectedUnicode, activeIvsKey, anchors]);

  const simplifySummary = useMemo(() => {
    if (!simplifyPreviewState.open) return null;
    return previewSimplifyContours(
      contours,
      simplifyPreviewState.targetIds,
      simplifyPreviewState.tolerance
    );
  }, [simplifyPreviewState, contours]);

  const handleOpenSimplifyPreview = useCallback(() => {
    if (isGlyphLocked) {
      showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
      return;
    }
    if (contours.length === 0) {
      showCanvasToast('単純化する輪郭がありません');
      return;
    }
    setSimplifyPreviewState({
      open: true,
      tolerance: 4,
      targetIds: selectedContourIds.length > 0 ? [...selectedContourIds] : [],
    });
  }, [isGlyphLocked, contours.length, selectedContourIds, showCanvasToast]);

  const handleApplySimplifyPreview = useCallback(() => {
    if (!simplifySummary || isGlyphLocked) return;
    const { contours: nextContours, originalNodeCount, simplifiedNodeCount } = simplifySummary;
    if (simplifiedNodeCount < originalNodeCount) {
      onCommitHistory?.();
      onChangeContours(nextContours, { skipHistory: true });
      showCanvasToast(`パスを単純化しました (${originalNodeCount}点 → ${simplifiedNodeCount}点)`);
    } else {
      showCanvasToast('ノード削減はありませんでした');
    }
    setSimplifyPreviewState({ open: false, tolerance: 4, targetIds: [] });
  }, [simplifySummary, isGlyphLocked, onCommitHistory, onChangeContours, showCanvasToast]);

  const handleCancelSimplifyPreview = useCallback(() => {
    setSimplifyPreviewState({ open: false, tolerance: 4, targetIds: [] });
  }, []);

  const handleDraftDrawerChangeLayers = useCallback(
    (layers: DraftLayer[]) => {
      onChangeDraftLayers?.(layers);
    },
    [onChangeDraftLayers]
  );

  const handleDraftDrawerChangeMainContours = useCallback(
    (nextContours: PathContour[]) => {
      onCommitHistory?.();
      onChangeContours(nextContours, { skipHistory: true });
    },
    [onCommitHistory, onChangeContours]
  );

  const selectedSpiroPointType: SpiroPointType | null = useMemo(() => {
    const activeNodeId = selectedNodeIds[0] || selectedNodeId;
    if (!activeNodeId) return null;
    for (const c of contours) {
      if (!c.spiroMeta?.enabled || c.spiroMeta.points.length !== c.nodes.length) continue;
      const idx = c.nodes.findIndex((n) => n.id === activeNodeId);
      if (idx !== -1) {
        return c.spiroMeta.points[idx]?.type ?? null;
      }
    }
    return null;
  }, [contours, selectedNodeIds, selectedNodeId]);

  const handleQuickAddAnchor = useCallback(() => {
    if (isGlyphLocked || !onChangeAnchors) {
      showCanvasToast('編集ロック中です');
      return;
    }
    const existing = anchors || [];
    const bbox = getContoursBoundingBox(contours);
    const isCombiningOrMark =
      (selectedUnicode >= 0x0300 && selectedUnicode <= 0x036f) ||
      selectedUnicode === 0x3099 ||
      selectedUnicode === 0x309a ||
      selectedUnicode === 0x309b ||
      selectedUnicode === 0x309c;
    const isDakutenMark =
      selectedUnicode === 0x3099 ||
      selectedUnicode === 0x309a ||
      selectedUnicode === 0x309b ||
      selectedUnicode === 0x309c;
    const defaultName = isDakutenMark
      ? 'dakuten'
      : existing.some((a) => a.name === 'top')
      ? `anchor${existing.length + 1}`
      : 'top';
    const nextAnchor: GlyphAnchor = {
      id: generateId(),
      name: defaultName,
      role: isDakutenMark ? 'dakuten' : isCombiningOrMark ? 'mark' : 'base',
      x: bbox.width > 0 ? Math.round((bbox.minX + bbox.maxX) / 2) : Math.round(upm * 0.5),
      y: bbox.height > 0 ? Math.round(Math.max(40, bbox.minY - 20)) : Math.round(upm * 0.25),
    };
    onChangeAnchors([...existing, nextAnchor]);
    setShowAnchors(true);
    showCanvasToast(`アンカー「${nextAnchor.name}」を追加しました（ドラッグで位置調整）`);
  }, [anchors, contours, isGlyphLocked, onChangeAnchors, selectedUnicode, showCanvasToast, upm]);

  const handleToggleDraftLayersDrawer = useCallback(() => {
    setShowDraftLayersDrawer((v) => !v);
  }, []);
  const handleCloseDraftLayersDrawer = useCallback(() => {
    setShowDraftLayersDrawer(false);
  }, []);
  const handleToggleAnchors = useCallback(() => {
    setShowAnchors((v) => {
      const next = !v;
      anchorsManualOverrideRef.current = next;
      return next;
    });
  }, []);
  const handleChangeSimplifyTolerance = useCallback((tolerance: number) => {
    setSimplifyPreviewState((prev) => ({ ...prev, tolerance }));
  }, []);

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
        handleAlignSelected={handleAlignSelected}
        handleDistributeSelected={handleDistributeSelected}
      />

      <div className="relative flex-1 min-h-0 w-full overflow-hidden">
        <div
          ref={containerRef}
          className={`relative w-full h-full overflow-hidden select-none touch-none transition-colors ${
            isLight ? 'bg-[#f0f4f1]' : 'bg-[#0c120e]'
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
          activeEraserPathRef={activeEraserPathRef}
          activeEraserGuideRef={activeEraserGuideRef}
          eraserSize={eraserSize}
          activeShapeContours={activeShapeContours}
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
            brushWidth={brushWidth}
            activeSnapGuides={activeSnapGuides}
            isGlyphLocked={isGlyphLocked}
            registerChildPointerDown={registerChildPointerDown}
            draftLayers={draftLayers}
            simplifyPreviewContours={simplifyPreviewState.open ? simplifySummary?.contours : null}
            anchors={anchors}
            showAnchors={showAnchors}
            onChangeAnchors={onChangeAnchors}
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
          penMode={penMode}
          setPenMode={setPenMode}
          penStrokeWidth={penStrokeWidth}
          handleFinishPenContour={handleFinishPenContour}
          handleUndoPenNode={handleUndoPenNode}
          handleResetPenContour={handleResetPenContour}
          penHudPos={penHudPos}
          setPenHudPos={setPenHudPos}
          handlePenHudPointerDown={handlePenHudPointerDown}
          handlePenHudPointerMove={handlePenHudPointerMove}
          handlePenHudPointerUp={handlePenHudPointerUp}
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
},
(prev, next) => {
  if (prev.selectedUnicode !== next.selectedUnicode) return false;
  if (prev.contours !== next.contours) return false;
  if (prev.draftLayers !== next.draftLayers) return false;
  if (prev.onChangeDraftLayers !== next.onChangeDraftLayers) return false;
  if (prev.anchors !== next.anchors) return false;
  if (prev.onChangeAnchors !== next.onChangeAnchors) return false;
  if (prev.toolMode !== next.toolMode) return false;
  if (prev.advanceWidth !== next.advanceWidth) return false;
  if (prev.lsb !== next.lsb) return false;
  if (prev.brushWidth !== next.brushWidth) return false;
  if (prev.brushStyle !== next.brushStyle) return false;
  if (prev.pressureSensitivity !== next.pressureSensitivity) return false;
  if (prev.smoothingIntensity !== next.smoothingIntensity) return false;
  if (prev.theme !== next.theme) return false;
  // The raw theme stays 'system' when the OS flips light/dark, so the
  // resolved values must be compared too, or an OS theme change would
  // not re-render the canvas.
  if (prev.resolvedTheme !== next.resolvedTheme) return false;
  if (prev.isLight !== next.isLight) return false;
  if (prev.themeClasses !== next.themeClasses) return false;
  if (prev.activeChar !== next.activeChar) return false;
  if (prev.showGridDrawer !== next.showGridDrawer) return false;
  if (prev.showMetricsDrawer !== next.showMetricsDrawer) return false;
  if (prev.showRadicals !== next.showRadicals) return false;
  if (prev.activeIvsKey !== next.activeIvsKey) return false;
  if (prev.showSubToolbar !== next.showSubToolbar) return false;
  if (prev.onToggleSubToolbar !== next.onToggleSubToolbar) return false;
  if (prev.isZenMode !== next.isZenMode) return false;
  if (prev.canUndo !== next.canUndo) return false;
  if (prev.canRedo !== next.canRedo) return false;
  if (prev.isAnyModalOpen !== next.isAnyModalOpen) return false;
  if (prev.gridSettings !== next.gridSettings) return false;
  if (prev.traceSettings !== next.traceSettings) return false;
  if (prev.overlaySettings !== next.overlaySettings) return false;
  if (prev.outlineOnly !== next.outlineOnly) return false;
  if (prev.activePenPreset !== next.activePenPreset) return false;
  if (prev.pressureCurve !== next.pressureCurve) return false;
  if (prev.isGlyphLocked !== next.isGlyphLocked) return false;
  if (prev.hasClipboard !== next.hasClipboard) return false;
  if (prev.autoSmoothBrush !== next.autoSmoothBrush) return false;
  if (prev.smoothStrength !== next.smoothStrength) return false;
  if (prev.smoothPreserveCorners !== next.smoothPreserveCorners) return false;
  if (prev.autoUnionBrush !== next.autoUnionBrush) return false;
  if (prev.onChangeAutoSmoothBrush !== next.onChangeAutoSmoothBrush) return false;
  if (prev.onChangeSmoothStrength !== next.onChangeSmoothStrength) return false;
  if (prev.onChangeSmoothPreserveCorners !== next.onChangeSmoothPreserveCorners) return false;
  if (prev.onChangeAutoUnionBrush !== next.onChangeAutoUnionBrush) return false;
  if (prev.onRegisterResetCanvasPrefs !== next.onRegisterResetCanvasPrefs) return false;
  if (prev.onDiscardLastHistory !== next.onDiscardLastHistory) return false;
  if (prev.onCopyFromChar !== next.onCopyFromChar) return false;
  if (prev.onCopySelectedContours !== next.onCopySelectedContours) return false;
  if (prev.onPasteSelectedContours !== next.onPasteSelectedContours) return false;
  if (prev.onUndo !== next.onUndo) return false;
  if (prev.onRedo !== next.onRedo) return false;
  if (prev.onChangeContours !== next.onChangeContours) return false;
  if (prev.onCommitHistory !== next.onCommitHistory) return false;
  if (prev.onSetToolMode !== next.onSetToolMode) return false;
  if (prev.onSelectPrevGlyph !== next.onSelectPrevGlyph) return false;
  if (prev.onSelectNextGlyph !== next.onSelectNextGlyph) return false;
  if (prev.onSelectPrevUncompletedGlyph !== next.onSelectPrevUncompletedGlyph) return false;
  if (prev.onSelectNextUncompletedGlyph !== next.onSelectNextUncompletedGlyph) return false;
  if (prev.onGenerateDakutenTarget !== next.onGenerateDakutenTarget) return false;
  if (prev.onDuplicateAsSmallKana !== next.onDuplicateAsSmallKana) return false;
  if (prev.onOpenGlyphSynthesisModal !== next.onOpenGlyphSynthesisModal) return false;
  if (prev.onSelectionChange !== next.onSelectionChange) return false;
  if (prev.onChangeGridSettings !== next.onChangeGridSettings) return false;
  if (prev.onChangeTraceSettings !== next.onChangeTraceSettings) return false;
  if (prev.onToggleZenMode !== next.onToggleZenMode) return false;
  if (prev.onToggleGridDrawer !== next.onToggleGridDrawer) return false;
  if (prev.onToggleMetricsDrawer !== next.onToggleMetricsDrawer) return false;
  if (prev.onToggleRadicals !== next.onToggleRadicals) return false;
  if (prev.onOpenPenPresetsModal !== next.onOpenPenPresetsModal) return false;
  if (prev.onOpenGlyphCompareModal !== next.onOpenGlyphCompareModal) return false;
  if (prev.onDisableGlyphCompare !== next.onDisableGlyphCompare) return false;
  if (prev.onChangeBrushStyle !== next.onChangeBrushStyle) return false;
  if (prev.onChangeBrushWidth !== next.onChangeBrushWidth) return false;
  if (prev.onAdjustBrushSize !== next.onAdjustBrushSize) return false;
  if (prev.onChangePressureSensitivity !== next.onChangePressureSensitivity) return false;
  if (prev.onChangeSmoothingIntensity !== next.onChangeSmoothingIntensity) return false;
  if (prev.onChangeOutlineOnly !== next.onChangeOutlineOnly) return false;
  if (prev.onChangeAdvanceWidth !== next.onChangeAdvanceWidth) return false;
  if (prev.onChangeLsb !== next.onChangeLsb) return false;
  if (prev.project?.glyphs !== next.project?.glyphs) return false;
  if (prev.project?.metadata?.unitsPerEm !== next.project?.metadata?.unitsPerEm) return false;
  if (prev.project?.metadata?.ascender !== next.project?.metadata?.ascender) return false;
  if (prev.project?.metadata?.descender !== next.project?.metadata?.descender) return false;
  if (prev.project?.metadata?.capHeight !== next.project?.metadata?.capHeight) return false;
  if (prev.project?.metadata?.xHeight !== next.project?.metadata?.xHeight) return false;
  return true;
});
