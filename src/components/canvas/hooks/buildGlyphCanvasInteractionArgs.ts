import React from 'react';
import type { useCanvasPointerDispatcher } from './useCanvasPointerDispatcher';
import type { useCanvasCursorAndMenu } from './useCanvasCursorAndMenu';
import type { useToolModeCleanup } from './useToolModeCleanup';
import type { useCanvasNativeGestures } from './useCanvasNativeGestures';
import type { useCanvasShortcuts } from './useCanvasShortcuts';
import type { UseGlyphCanvasInteractionsOptions } from './useGlyphCanvasInteractionsTypes';

type PointerDispatcherOptions = Parameters<typeof useCanvasPointerDispatcher>[0];
type CursorAndMenuOptions = Parameters<typeof useCanvasCursorAndMenu>[0];
type ToolModeCleanupOptions = Parameters<typeof useToolModeCleanup>[0];
type NativeGesturesOptions = Parameters<typeof useCanvasNativeGestures>[0];
type CanvasShortcutsOptions = Parameters<typeof useCanvasShortcuts>[0];

export function buildPointerDispatcherOptions(
  opts: UseGlyphCanvasInteractionsOptions,
  extras: {
    contextMenuState: { x: number; y: number } | null;
    handleCloseContextMenu: () => void;
    handledNativePointerEventsRef: React.MutableRefObject<WeakSet<Event>>;
  }
): PointerDispatcherOptions {
  return {
    zoom: opts.zoom,
    pan: opts.pan,
    setZoom: opts.setZoom,
    setPan: opts.setPan,
    zoomRef: opts.zoomRef,
    panRef: opts.panRef,
    screenToCanvas: opts.screenToCanvas,
    resetView: opts.resetView,
    containerRef: opts.containerRef,
    canvasGroupRef: opts.canvasGroupRef,
    getContainerRectFast: opts.getContainerRectFast,
    invalidateContainerRect: opts.invalidateContainerRect,
    upm: opts.upm,
    clampPan: opts.clampPan,
    isSpacePressed: opts.isSpacePressed,
    isPanning: opts.isPanning,
    setIsPanning: opts.setIsPanning,
    panStartRef: opts.panStartRef,
    toolMode: opts.toolMode,
    isShapeTool: opts.isShapeTool,
    eraserMode: opts.eraserMode,
    penMode: opts.penMode,
    spiroPointType: opts.spiroPointType,
    palmRejectionMode: opts.palmRejectionMode,
    isStylusActive: opts.isStylusActive,
    setIsStylusActive: opts.setIsStylusActive,
    setLiveStylusPressure: opts.setLiveStylusPressure,
    contours: opts.contours,
    contoursRef: opts.contoursRef,
    selectedContourIds: opts.selectedContourIds,
    setSelectedContourIds: opts.setSelectedContourIds,
    selectedContourId: opts.selectedContourId,
    setSelectedContourId: opts.setSelectedContourId,
    selectedNodeId: opts.selectedNodeId,
    setSelectedNodeId: opts.setSelectedNodeId,
    selectedNodeIds: opts.selectedNodeIds,
    setSelectedNodeIds: opts.setSelectedNodeIds,
    selectedHandleType: opts.selectedHandleType,
    setSelectedHandleType: opts.setSelectedHandleType,
    marqueeSelection: opts.marqueeSelection,
    setMarqueeSelection: opts.setMarqueeSelection,
    setTouchLoupeState: opts.setTouchLoupeState,
    showTouchLoupe: opts.showTouchLoupe,
    showNodes: opts.showNodes,
    nodeStyle: opts.nodeStyle,
    lsb: opts.stageLsb,
    advanceWidth: opts.stageAdvanceWidth,
    onChangeLsb: opts.handleMetricsDragChangeLsb,
    onChangeAdvanceWidth: opts.handleMetricsDragChangeAdvanceWidth,
    onCommitMetricsDrag: opts.handleCommitMetricsDrag,
    onCancelMetricsDrag: opts.handleCancelMetricsDrag,
    draggingMetric: opts.draggingMetric,
    setDraggingMetric: opts.handleSetDraggingMetric,
    handleBrushPointerDown: opts.handleBrushPointerDown,
    handleBrushPointerMove: opts.handleBrushPointerMove,
    handleBrushPointerUp: opts.handleBrushPointerUp,
    resetBrushDrawing: opts.resetBrushDrawing,
    brushStrokePointsRef: opts.brushStrokePointsRef,
    activeBrushPathRef: opts.activeBrushPathRef,
    handleNodePointerDownOnCanvas: opts.handleNodePointerDownOnCanvas,
    handleNodeDragMove: opts.handleNodeDragMove,
    handleNodeDragEnd: opts.handleNodeDragEnd,
    handleNodeDragCancel: opts.handleNodeDragCancel,
    nodeDragSessionRef: opts.nodeDragSessionRef,
    shapeStartPoint: opts.shapeStartPoint,
    handleShapePointerDown: opts.handleShapePointerDown,
    handleShapePointerMove: opts.handleShapePointerMove,
    handleShapePointerUp: opts.handleShapePointerUp,
    setShapeStartPoint: opts.setShapeStartPoint,
    setShapeCurrentPoint: opts.setShapeCurrentPoint,
    isErasingRef: opts.isErasingRef,
    lastErasePosRef: opts.lastErasePosRef,
    handleEraserPointerDown: opts.handleEraserPointerDown,
    handleEraserPointerMove: opts.handleEraserPointerMove,
    handleEraserPointerUp: opts.handleEraserPointerUp,
    handleEraserPointerCancel: opts.handleEraserPointerCancel,
    handleFillPointerDown: opts.handleFillPointerDown,
    eraserReticleRef: opts.eraserReticleRef,
    drawingReticleRef: opts.drawingReticleRef,
    generalCrosshairRef: opts.generalCrosshairRef,
    resetEraserVisuals: opts.resetEraserVisuals,
    activePenContour: opts.activePenContour,
    setActivePenContour: opts.setActivePenContour,
    penStrokeWidth: opts.penStrokeWidth,
    penCapStyle: opts.penCapStyle,
    autoResolveBrushOverlap: opts.autoResolveBrushOverlap,
    handleTransformPointerMove: opts.handleTransformPointerMove,
    handleTransformPointerUp: opts.handleTransformPointerUp,
    setTransformSession: opts.setTransformSession,
    cancelTransformSession: opts.cancelTransformSession,
    rulerMeasurement: opts.rulerMeasurement,
    handleRulerPointerDown: opts.handleRulerPointerDown,
    handleRulerPointerMove: opts.handleRulerPointerMove,
    handleRulerPointerUp: opts.handleRulerPointerUp,
    lockGuidelines: opts.lockGuidelines,
    draggingGuidelineId: opts.draggingGuidelineId,
    setDraggingGuidelineId: opts.setDraggingGuidelineId,
    updateDraggingGuideline: opts.updateDraggingGuideline,
    finishDraggingGuideline: opts.finishDraggingGuideline,
    isDraggingTrace: opts.isDraggingTrace,
    isResizingTrace: opts.isResizingTrace,
    handleTracePointerMove: opts.handleTracePointerMove,
    handleTraceAdjustPointerDown: opts.handlePointerDownTraceImage,
    resetTraceDragState: opts.resetTraceDragState,
    traceSettings: opts.traceSettings,
    onChangeTraceSettings: opts.onChangeTraceSettings,
    gridSettings: opts.gridSettings,
    snapMetrics: opts.snapMetrics,
    customGuidelines: opts.customGuidelines,
    setActiveSnapGuides: opts.setActiveSnapGuides,
    onChangeContours: opts.onChangeContours,
    onCommitHistory: opts.onCommitHistory,
    onUndo: opts.onUndo,
    onRedo: opts.onRedo,
    showCanvasToast: opts.showCanvasToast,
    isGlyphLocked: opts.isGlyphLocked,
    isContextMenuOpen: extras.contextMenuState !== null,
    onCloseContextMenu: extras.handleCloseContextMenu,
    handledNativePointerEventsRef: extras.handledNativePointerEventsRef,
    explicitlyReleasedPointersRef: opts.explicitlyReleasedPointersRef,
  };
}

export function buildCursorAndMenuOptions(
  opts: UseGlyphCanvasInteractionsOptions,
  extras: {
    isTwoFingerGestureRef: CursorAndMenuOptions['isTwoFingerGestureRef'];
    lastPenActiveTimeRef: CursorAndMenuOptions['lastPenActiveTimeRef'];
    isPenDrawingRef: CursorAndMenuOptions['isPenDrawingRef'];
    contextMenuState: { x: number; y: number } | null;
    setContextMenuState: React.Dispatch<React.SetStateAction<{ x: number; y: number } | null>>;
  }
): CursorAndMenuOptions {
  return {
    gridSettings: opts.gridSettings,
    toolMode: opts.toolMode,
    eraserMode: opts.eraserMode,
    isPanning: opts.isPanning,
    isSpacePressed: opts.isSpacePressed,
    isShapeTool: opts.isShapeTool,
    screenToCanvas: opts.screenToCanvas,
    contours: opts.contours,
    zoom: opts.zoom,
    zoomRef: opts.zoomRef,
    activePenContour: opts.activePenContour,
    selectedContourIds: opts.selectedContourIds,
    selectedNodeIds: opts.selectedNodeIds,
    handleNodeDragCancel: opts.handleNodeDragCancel,
    cancelTransformSession: opts.cancelTransformSession,
    handleFinishPenContour: opts.handleFinishPenContour,
    handleResetPenContour: opts.handleResetPenContour,
    marqueeSelection: opts.marqueeSelection,
    setMarqueeSelection: opts.setMarqueeSelection,
    setSelectedContourIds: opts.setSelectedContourIds,
    setSelectedContourId: opts.setSelectedContourId,
    setSelectedNodeId: opts.setSelectedNodeId,
    setSelectedNodeIds: opts.setSelectedNodeIds,
    setSelectedHandleType: opts.setSelectedHandleType,
    isAnyModalOpenRef: opts.isAnyModalOpenRef,
    isTwoFingerGestureRef: extras.isTwoFingerGestureRef,
    nodeDragSessionRef: opts.nodeDragSessionRef,
    lastPenActiveTimeRef: extras.lastPenActiveTimeRef,
    isPenDrawingRef: extras.isPenDrawingRef,
    palmRejectionMode: opts.palmRejectionMode,
    longPressDelayMs: opts.longPressDelayMs,
    contextMenuState: extras.contextMenuState,
    setContextMenuState: extras.setContextMenuState,
  };
}

export function buildToolModeCleanupOptions(
  opts: UseGlyphCanvasInteractionsOptions,
  extras: {
    isPenDrawingRef: ToolModeCleanupOptions['isPenDrawingRef'];
    isTwoFingerGestureRef: ToolModeCleanupOptions['isTwoFingerGestureRef'];
    activeDrawingPointerIdRef: ToolModeCleanupOptions['activeDrawingPointerIdRef'];
    handleMetricsPointerUp: ToolModeCleanupOptions['handleMetricsPointerUp'];
    handleMetricsPointerCancel: ToolModeCleanupOptions['handleMetricsPointerCancel'];
  }
): ToolModeCleanupOptions {
  return {
    toolMode: opts.toolMode,
    selectedUnicode: opts.selectedUnicode,
    activeIvsKey: opts.activeIvsKey,
    gridSettingsShowRulers: opts.gridSettings?.showRulers,
    setShowMobilePartSheet: opts.setShowMobilePartSheet,
    setMarqueeSelection: opts.setMarqueeSelection,
    resetShapeCreation: opts.resetShapeCreation,
    resetEraserVisuals: opts.resetEraserVisuals,
    setRulerMeasurement: opts.setRulerMeasurement,
    cancelTransformSession: opts.cancelTransformSession,
    setActiveSnapGuides: opts.setActiveSnapGuides,
    setTouchLoupeState: opts.setTouchLoupeState,
    resetBrushDrawing: opts.resetBrushDrawing,
    finalizeBrushDrawing: opts.finalizeBrushDrawing,
    setActivePenContour: opts.setActivePenContour,
    setShapeStartPoint: opts.setShapeStartPoint,
    setShapeCurrentPoint: opts.setShapeCurrentPoint,
    setTransformSession: opts.setTransformSession,
    setSelectedContourIds: opts.setSelectedContourIds,
    setSelectedNodeId: opts.setSelectedNodeId,
    setSelectedHandleType: opts.setSelectedHandleType,
    setDraggingMetric: opts.handleSetDraggingMetric,
    setDraggingGuidelineId: opts.setDraggingGuidelineId,
    activeBrushPathRef: opts.activeBrushPathRef,
    activeBrushSvgDRef: opts.activeBrushSvgDRef,
    pendingTransformContoursRef: opts.pendingTransformContoursRef,
    isPenDrawingRef: extras.isPenDrawingRef,
    isTwoFingerGestureRef: extras.isTwoFingerGestureRef,
    setIsPanning: opts.setIsPanning,
    resetTraceDragState: opts.resetTraceDragState,
    nodeDragSessionRef: opts.nodeDragSessionRef,
    drawingReticleRef: opts.drawingReticleRef,
    isErasingRef: opts.isErasingRef,
    activeDrawingPointerIdRef: extras.activeDrawingPointerIdRef,
    handleNodeDragEnd: opts.handleNodeDragEnd,
    handleNodeDragCancel: opts.handleNodeDragCancel,
    handleTransformPointerUp: opts.handleTransformPointerUp,
    handleEraserPointerUp: opts.handleEraserPointerUp,
    handleRulerPointerUp: opts.handleRulerPointerUp,
    handleMetricsPointerUp: extras.handleMetricsPointerUp,
    handleMetricsPointerCancel: extras.handleMetricsPointerCancel,
    finishDraggingGuideline: opts.finishDraggingGuideline,
    cancelDraggingGuideline: opts.cancelDraggingGuideline,
    setIsGuideEraserActive: opts.setIsGuideEraserActive,
    activePenContour: opts.activePenContour,
    finalizePenContour: () => opts.handleFinishPenContour(false),
    explicitlyReleasedPointersRef: opts.explicitlyReleasedPointersRef,
  };
}

export function buildNativeGesturesOptions(
  opts: UseGlyphCanvasInteractionsOptions,
  extras: {
    touchPointersRef: NativeGesturesOptions['touchPointersRef'];
    pointerTypesRef: NativeGesturesOptions['pointerTypesRef'];
    isTwoFingerGestureRef: NativeGesturesOptions['isTwoFingerGestureRef'];
    twoFingerCooldownUntilRef: NativeGesturesOptions['twoFingerCooldownUntilRef'];
    isPenDrawingRef: NativeGesturesOptions['isPenDrawingRef'];
    lastPenActiveTimeRef: NativeGesturesOptions['lastPenActiveTimeRef'];
    onWindowPointerEndRef: NativeGesturesOptions['onWindowPointerEndRef'];
    onWindowPointerCancelRef: NativeGesturesOptions['onWindowPointerCancelRef'];
    handledNativePointerEventsRef: NativeGesturesOptions['handledNativePointerEventsRef'];
    activeDrawingPointerIdRef: NativeGesturesOptions['activeDrawingPointerIdRef'];
    activePanPointerIdRef: NativeGesturesOptions['activePanPointerIdRef'];
  }
): NativeGesturesOptions {
  return {
    containerRef: opts.containerRef,
    canvasGroupRef: opts.canvasGroupRef,
    getContainerRectFast: opts.getContainerRectFast,
    upm: opts.upm,
    isAnyModalOpenRef: opts.isAnyModalOpenRef,
    toolModeRef: opts.toolModeRef,
    traceEnabledRef: opts.traceEnabledRef,
    brushWidthRef: opts.brushWidthRef,
    eraserSizeRef: opts.eraserSizeRef,
    eraserModeRef: opts.eraserModeRef,
    onChangeBrushWidthRef: opts.onChangeBrushWidthRef,
    onChangeTraceSettingsRef: opts.onChangeTraceSettingsRef,
    setEraserSize: opts.setEraserSize,
    setZoom: opts.setZoom,
    setPan: opts.setPan,
    zoomRef: opts.zoomRef,
    panRef: opts.panRef,
    clampPan: opts.clampPan,
    showCanvasToast: opts.showCanvasToast,
    setTouchLoupeState: opts.setTouchLoupeState,
    isErasingRef: opts.isErasingRef,
    resetEraserVisuals: opts.resetEraserVisuals,
    touchPointersRef: extras.touchPointersRef,
    pointerTypesRef: extras.pointerTypesRef,
    isTwoFingerGestureRef: extras.isTwoFingerGestureRef,
    twoFingerCooldownUntilRef: extras.twoFingerCooldownUntilRef,
    isPenDrawingRef: extras.isPenDrawingRef,
    lastPenActiveTimeRef: extras.lastPenActiveTimeRef,
    onWindowPointerEndRef: extras.onWindowPointerEndRef,
    onWindowPointerCancelRef: extras.onWindowPointerCancelRef,
    handledNativePointerEventsRef: extras.handledNativePointerEventsRef,
    activeDrawingPointerIdRef: extras.activeDrawingPointerIdRef,
    activePanPointerIdRef: extras.activePanPointerIdRef,
  };
}

export function buildCanvasShortcutsOptions(
  opts: UseGlyphCanvasInteractionsOptions,
  extras: {
    isContextMenuOpen: boolean;
    handleMetricsPointerCancel: CanvasShortcutsOptions['handleCancelMetricsDrag'];
  }
): CanvasShortcutsOptions {
  return {
    isAnyModalOpen: opts.effectiveIsAnyModalOpen || extras.isContextMenuOpen,
    toolMode: opts.toolMode,
    activePenContour: opts.activePenContour,
    selectedContourIds: opts.selectedContourIds,
    selectedNodeId: opts.selectedNodeId,
    selectedNodeIds: opts.selectedNodeIds,
    selectedContourId: opts.selectedContourId,
    rulerMeasurement: opts.rulerMeasurement,
    gridSettings: opts.gridSettings,
    onChangeGridSettings: opts.onChangeGridSettings,
    resetView: opts.resetView,
    handleZoomStep: opts.handleZoomStep,
    onToggleZenMode: opts.onToggleZenMode,
    handleResetTracePosition: opts.handleResetTracePosition,
    handleResetPenContour: opts.handleResetPenContour,
    handleUndoPenNode: opts.handleUndoPenNode,
    handleFinishPenContour: opts.handleFinishPenContour,
    handleToggleActivePenLastNodeType: opts.handleToggleActivePenLastNodeType,
    handleDeleteSelectedNode: opts.handleDeleteSelectedNode,
    handleDeleteSelected: opts.handleDeleteSelected,
    handleToggleNodeType: opts.handleToggleNodeType,
    handleSmoothStrokeSelected: opts.handleSmoothStrokeSelected,
    handleDrawRulerAsStroke: opts.handleDrawRulerAsStroke,
    onSelectPrevGlyph: opts.onSelectPrevGlyph,
    onSelectNextGlyph: opts.onSelectNextGlyph,
    setShowNodes: opts.setShowNodes,
    setOutlineOnly: opts.setOutlineOnly,
    setEraserSize: opts.setEraserSize,
    brushWidth: opts.brushWidth,
    onChangeBrushWidth: opts.onChangeBrushWidth,
    onAdjustBrushSize: opts.onAdjustBrushSize,
    setRulerMeasurement: opts.setRulerMeasurement,
    setSelectedContourIds: opts.setSelectedContourIds,
    setSelectedNodeId: opts.setSelectedNodeId,
    setSelectedHandleType: opts.setSelectedHandleType,
    setIsSpacePressed: opts.setIsSpacePressed,
    showCanvasToast: opts.showCanvasToast,
    onNudgeSelection: opts.handleNudgeSelection,
    isGlyphLocked: opts.isGlyphLocked,
    marqueeSelection: opts.marqueeSelection,
    setMarqueeSelection: opts.setMarqueeSelection,
    handleCancelNodeDrag: opts.handleNodeDragCancel,
    cancelTransformSession: opts.cancelTransformSession,
    isTransformActive: Boolean(opts.transformSession),
    isShapeDragging: Boolean(opts.shapeStartPoint),
    handleCancelShapeCreation: opts.resetShapeCreation,
    draggingGuidelineId: opts.draggingGuidelineId,
    cancelGuidelineDrag: opts.cancelDraggingGuideline,
    draggingMetric: opts.draggingMetric,
    handleCancelMetricsDrag: extras.handleMetricsPointerCancel,
    handleCancelEraser: opts.handleEraserPointerCancel,
  };
}
