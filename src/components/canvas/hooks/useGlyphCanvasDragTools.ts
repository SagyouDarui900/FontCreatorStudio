import React, { useCallback } from 'react';
import type {
  CustomGuideline,
  GridSettings,
  PathContour,
  Point,
  SnapGuideLine,
  SnapMetrics,
  ToolMode,
} from '../../../types';
import { useNodeEditing } from '../../../hooks/useNodeEditing';
import { useCanvasDragPreview } from './useCanvasDragPreview';
import { useCanvasEraser } from './useCanvasEraser';
import { useTransformSession, type TransformHandleType } from './useTransformSession';

export interface UseGlyphCanvasDragToolsOptions {
  selectedUnicode: number;
  activeIvsKey: string | null;
  lsb: number;
  advanceWidth: number;
  contours: PathContour[];
  contoursRef: React.MutableRefObject<PathContour[]>;
  propsContoursRef: React.MutableRefObject<PathContour[]>;
  onChangeContoursRef: React.MutableRefObject<
    (contours: PathContour[], options?: { skipHistory?: boolean }) => void
  >;
  onCommitHistory?: () => void;
  onChangeLsbRef: React.MutableRefObject<
    ((val: number, options?: { skipHistory?: boolean }) => void) | undefined
  >;
  onChangeAdvanceWidthRef: React.MutableRefObject<
    ((val: number, options?: { skipHistory?: boolean }) => void) | undefined
  >;
  onDiscardLastHistoryRef: React.MutableRefObject<
    ((initialContours: PathContour[]) => boolean | void) | undefined
  >;
  onUndoRef: React.MutableRefObject<(() => void) | undefined>;
  toolMode: ToolMode;
  zoom: number;
  zoomRef: React.MutableRefObject<number>;
  screenToCanvas: (clientX: number, clientY: number) => Point;
  gridSettings: GridSettings;
  snapMetrics: SnapMetrics;
  customGuidelines: CustomGuideline[];
  showCanvasToast: (msg: string, desc?: string) => void;
  setActiveSnapGuides: React.Dispatch<React.SetStateAction<SnapGuideLine[]>>;
  isGlyphLocked: boolean;
  showTouchLoupe: boolean;
  setShowTouchLoupe: React.Dispatch<React.SetStateAction<boolean>>;
  showNodes: boolean;
  nodeStyle: 'full' | 'clean' | 'selected_only';
  onDeleteSelectedContour: () => void;
  registerChildPointerDownRef: React.MutableRefObject<((e: React.PointerEvent) => boolean) | null>;
  explicitlyReleasedPointersRef: React.MutableRefObject<Map<number, number>>;
}

/**
 * Coordinates the live 60fps drag preview buffer across node editing,
 * eraser sweeps, bounding-box transforms, and metrics dragging.
 */
export function useGlyphCanvasDragTools({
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
  snapMetrics,
  customGuidelines,
  showCanvasToast,
  setActiveSnapGuides,
  isGlyphLocked,
  showTouchLoupe,
  setShowTouchLoupe,
  showNodes,
  nodeStyle,
  onDeleteSelectedContour,
  registerChildPointerDownRef,
  explicitlyReleasedPointersRef,
}: UseGlyphCanvasDragToolsOptions) {
  const {
    draggingMetric,
    handleSetDraggingMetric,
    dragPreviewContours,
    setDragPreviewContours,
    dragPreviewContoursRef,
    isTransformSessionActiveRef,
    activeNodeDragSessionRef,
    activeIsErasingRef,
    handleNodeDragChangeContours,
    handleTransformChangeContours,
    handleEraserChangeContours,
    handleMetricsDragChangeLsb,
    handleMetricsDragChangeAdvanceWidth,
    handleCommitMetricsDrag,
    handleCancelMetricsDrag,
    stageLsb,
    stageAdvanceWidth,
  } = useCanvasDragPreview({
    selectedUnicode,
    activeIvsKey,
    lsb,
    advanceWidth,
    contoursRef,
    propsContoursRef,
    onChangeContoursRef,
    onChangeLsbRef,
    onChangeAdvanceWidthRef,
    onDiscardLastHistoryRef,
  });

  const handleNodeEditingRegisterChildPointerDown = useCallback(
    (e: React.PointerEvent) => {
      return registerChildPointerDownRef.current ? registerChildPointerDownRef.current(e) : true;
    },
    [registerChildPointerDownRef]
  );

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
    onDiscardLastHistory: onDiscardLastHistoryRef.current,
    screenToCanvas,
    gridSettings,
    snapMetrics,
    customGuidelines,
    showCanvasToast,
    onDeleteSelectedContour,
    setActiveSnapGuides,
    isGlyphLocked,
    showTouchLoupe,
    showNodes,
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
  }, [rawHandleNodeDragEnd, dragPreviewContoursRef, setDragPreviewContours, contoursRef, onChangeContoursRef]);

  const handleNodeDragCancel = useCallback((): boolean => {
    dragPreviewContoursRef.current = null;
    setDragPreviewContours(null);
    return rawHandleNodeDragCancel();
  }, [rawHandleNodeDragCancel, dragPreviewContoursRef, setDragPreviewContours]);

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

  const handleEraserUndoOnCancel = useCallback(() => {
    dragPreviewContoursRef.current = null;
    setDragPreviewContours(null);
    contoursRef.current = propsContoursRef.current;
    if (!onDiscardLastHistoryRef.current?.(propsContoursRef.current)) {
      onUndoRef.current?.();
    }
  }, [dragPreviewContoursRef, setDragPreviewContours, contoursRef, propsContoursRef, onDiscardLastHistoryRef, onUndoRef]);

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
    [rawHandleEraserPointerUp, isErasingRef, dragPreviewContoursRef, setDragPreviewContours, contoursRef, onChangeContoursRef]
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
    [rawHandleEraserPointerCancel, dragPreviewContoursRef, setDragPreviewContours, contoursRef, propsContoursRef]
  );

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
    onDiscardLastHistory: onDiscardLastHistoryRef.current,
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
      handle: TransformHandleType,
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
    [rawHandleTransformPointerDown, registerChildPointerDownRef, isTransformSessionActiveRef]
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
  }, [rawHandleTransformPointerUp, isTransformSessionActiveRef, dragPreviewContoursRef, setDragPreviewContours, contoursRef, onChangeContoursRef]);

  const cancelTransformSession = useCallback(
    (options?: { skipRestore?: boolean }) => {
      isTransformSessionActiveRef.current = false;
      dragPreviewContoursRef.current = null;
      setDragPreviewContours(null);
      rawCancelTransformSession(options);
    },
    [rawCancelTransformSession, isTransformSessionActiveRef, dragPreviewContoursRef, setDragPreviewContours]
  );

  return {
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
  };
}
