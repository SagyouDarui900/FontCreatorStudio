import React, { useRef, useCallback, useEffect } from 'react';
import {
  BezierNode,
  PathContour,
  Point,
  SnapGuideLine,
} from '../types';
import { createSnapTargetCache, type SnapTargetCache } from '../utils/snap';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import {
  computeNodeDragFrameAction,
  type NodeDragSession,
} from './nodeEditing/computeNodeDragFrame';
import {
  findDoubleClickedNode,
  insertNodeOnContourAction,
  nodePointerDownOnCanvasAction,
} from './nodeEditing/nodeCanvasHitActions';
import {
  addNodeToSelectedAction,
  cycleSpiroPointTypeAction,
  deleteSelectedNodeAction,
  nudgeSelectedNodeAction,
  toggleNodeTypeAction,
} from './nodeEditing/nodeMutationCallbacks';
import {
  type PendingDragMovePayload,
  type TouchLoupeState,
  type UseNodeEditingOptions,
  type UseNodeEditingReturn,
} from './nodeEditing/nodeEditingTypes';
import {
  handleNodeDragCancelAction,
  handleNodeDragEndAction,
  handleNodeDragMoveAction,
  startNodeOrHandleDragAction,
} from './nodeEditing/nodeDragLifecycleActions';
import { useNodeSelectionState } from './nodeEditing/useNodeSelectionState';

export type { NodeDragSession, UseNodeEditingOptions, UseNodeEditingReturn };

export function useNodeEditing(options: UseNodeEditingOptions): UseNodeEditingReturn {
  const {
    toolMode,
    zoom,
    zoomRef,
    contours,
    contoursRef,
    onChangeContours,
    onCommitHistory,
    onDiscardLastHistory,
    screenToCanvas,
    gridSettings,
    snapMetrics,
    customGuidelines,
    showCanvasToast,
    onDeleteSelectedContour,
    setActiveSnapGuides,
    isGlyphLocked = false,
    showTouchLoupe = true,
    showNodes = true,
    nodeStyle = 'full',
    registerChildPointerDown,
  } = options;

  // snapThresholdPx is read through a ref so the pointer callbacks always
  // see the current value without re-creating them on every change.
  const { preferences } = useUserPreferences();
  const preferencesRef = useRef(preferences);
  preferencesRef.current = preferences;

  const {
    selectedContourIds,
    setSelectedContourIds,
    selectedContourIdsRef,
    selectedContourId,
    setSelectedContourId,
    selectedNodeIds,
    setSelectedNodeIds,
    selectedNodeIdsRef,
    selectedNodeId,
    setSelectedNodeId,
    selectedHandleType,
    setSelectedHandleType,
    touchLoupeState,
    setTouchLoupeState,
    clearNodeSelection,
  } = useNodeSelectionState(toolMode);

  // Drag Session Refs & Throttled RAF for 60fps dragging
  const nodeDragRafRef = useRef<number | null>(null);
  const pendingContoursRef = useRef<PathContour[] | null>(null);
  const pendingDragMoveRef = useRef<PendingDragMovePayload | null>(null);
  const baselineNodeMapsCacheRef = useRef<{
    session: NodeDragSession | null;
    maps: Map<string, Map<string, BezierNode>>;
  }>({ session: null, maps: new Map() });
  const pendingLoupeStateRef = useRef<TouchLoupeState | null>(null);
  const pendingSnapGuidesRef = useRef<SnapGuideLine[] | null>(null);
  const nodeDragSessionRef = useRef<NodeDragSession | null>(null);
  const hasCommittedDragHistoryRef = useRef<boolean>(false);
  // Session-scoped snap target cache (B-new-3): during a node drag the
  // other contours, metrics, guides and settings do not change, so the
  // snap target list is built once per session and reused on every
  // pointermove instead of rebuilt per call.
  const snapTargetCacheRef = useRef<SnapTargetCache | null>(null);
  if (snapTargetCacheRef.current === null) {
    snapTargetCacheRef.current = createSnapTargetCache();
  }
  // B9: coalesce rapid consecutive arrow-key nudges into one history entry.
  const lastNudgeTimeRef = useRef<number>(0);
  const lastNudgeTargetKeyRef = useRef<string>('');


  // Clean up RAF on unmount
  useEffect(() => {
    const rafRef = nodeDragRafRef;
    return () => {
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  // Direct handle or node drag start (e.g. clicked on SVG handle/node circle)
  const startNodeOrHandleDrag = useCallback(
    (
      e: React.PointerEvent,
      contour: PathContour,
      node: BezierNode,
      handleType: 'node' | 'handleIn' | 'handleOut'
    ) =>
      startNodeOrHandleDragAction({
        e,
        contour,
        node,
        handleType,
        registerChildPointerDown,
        screenToCanvas,
        selectedNodeIds,
        contours,
        contoursRef,
        isGlyphLocked,
        showCanvasToast,
        setSelectedContourIds,
        setSelectedNodeIds,
        setSelectedHandleType,
        hasCommittedDragHistoryRef,
        nodeDragSessionRef,
      }),
    [
      screenToCanvas,
      selectedNodeIds,
      isGlyphLocked,
      showCanvasToast,
      contours,
      contoursRef,
      registerChildPointerDown,
      setSelectedContourIds,
      setSelectedHandleType,
      setSelectedNodeIds,
    ]
  );

  // Check if clicking existing handle or node on main canvas pointer down
  const handleNodePointerDownOnCanvas = useCallback(
    (
      pos: Point,
      e: React.PointerEvent,
      hitOptions?: { skipDeselectOnMiss?: boolean }
    ): boolean =>
      nodePointerDownOnCanvasAction({
        pos,
        e,
        hitOptions,
        toolMode,
        showNodes,
        zoom,
        zoomRef,
        contours,
        contoursRef,
        selectedContourIdsRef,
        selectedNodeIds,
        nodeStyle,
        isGlyphLocked,
        hasCommittedDragHistoryRef,
        nodeDragSessionRef,
        setSelectedContourIds,
        setSelectedContourId,
        setSelectedNodeIds,
        setSelectedHandleType,
        showCanvasToast,
      }),
    [
      toolMode,
      showNodes,
      zoom,
      zoomRef,
      contours,
      contoursRef,
      selectedContourIdsRef,
      selectedNodeIds,
      setSelectedContourId,
      setSelectedContourIds,
      setSelectedHandleType,
      setSelectedNodeIds,
      isGlyphLocked,
      showCanvasToast,
      nodeStyle,
    ]
  );

  // Insert node on contour at point (node tool click on stroke)
  const handleInsertNodeOnContour = useCallback(
    (e: React.PointerEvent, contour: PathContour): boolean =>
      insertNodeOnContourAction({
        e,
        contour,
        toolMode,
        showNodes,
        isGlyphLocked,
        zoom,
        zoomRef,
        contours,
        contoursRef,
        selectedContourIdsRef,
        hasCommittedDragHistoryRef,
        nodeDragSessionRef,
        screenToCanvas,
        registerChildPointerDown,
        onCommitHistory,
        onChangeContours,
        setSelectedContourId,
        setSelectedContourIds,
        setSelectedNodeId,
        setSelectedNodeIds,
        setSelectedHandleType,
        showCanvasToast,
      }),
    [
      toolMode,
      showNodes,
      isGlyphLocked,
      screenToCanvas,
      zoom,
      zoomRef,
      contours,
      contoursRef,
      selectedContourIdsRef,
      onChangeContours,
      setSelectedContourId,
      setSelectedContourIds,
      setSelectedHandleType,
      setSelectedNodeId,
      setSelectedNodeIds,
      onCommitHistory,
      showCanvasToast,
      registerChildPointerDown,
    ]
  );

  const computeNodeDragFrame = useCallback(
    (move: PendingDragMovePayload, activeSession: NodeDragSession) => {
      computeNodeDragFrameAction({
        move,
        activeSession,
        currentContours: (contoursRef.current as PathContour[]) || contours,
        selectedNodeIds: selectedNodeIdsRef.current,
        gridSettings,
        zoom,
        zoomRef,
        snapThresholdPx: preferencesRef.current.snapThresholdPx,
        snapMetrics,
        customGuidelines,
        snapTargetCache: snapTargetCacheRef.current!,
        showTouchLoupe,
        hasSetActiveSnapGuides: Boolean(setActiveSnapGuides),
        pendingLoupeStateRef,
        pendingSnapGuidesRef,
        baselineNodeMapsCacheRef,
        contoursRef,
        pendingContoursRef,
      });
    },
    [
      gridSettings,
      contours,
      zoom,
      zoomRef,
      snapMetrics,
      customGuidelines,
      contoursRef,
      selectedNodeIdsRef,
      setActiveSnapGuides,
      showTouchLoupe,
    ]
  );

  // Leading-edge synchronous ref update + same-frame RAF coalescing for 60fps dragging
  const handleNodeDragMove = useCallback(
    (e: React.PointerEvent, pos: Point): boolean =>
      handleNodeDragMoveAction({
        e,
        pos,
        isGlyphLocked,
        nodeDragSessionRef,
        nodeDragRafRef,
        pendingDragMoveRef,
        pendingLoupeStateRef,
        pendingSnapGuidesRef,
        pendingContoursRef,
        hasCommittedDragHistoryRef,
        computeNodeDragFrame,
        setTouchLoupeState,
        setActiveSnapGuides,
        onCommitHistory,
        onChangeContours,
      }),
    [
      isGlyphLocked,
      computeNodeDragFrame,
      onChangeContours,
      onCommitHistory,
      setActiveSnapGuides,
      setTouchLoupeState,
    ]
  );

  // Finalize node/handle drag
  const handleNodeDragEnd = useCallback(
    (): boolean =>
      handleNodeDragEndAction({
        toolMode,
        nodeDragSessionRef,
        nodeDragRafRef,
        pendingDragMoveRef,
        pendingLoupeStateRef,
        pendingSnapGuidesRef,
        pendingContoursRef,
        hasCommittedDragHistoryRef,
        computeNodeDragFrame,
        onCommitHistory,
        onChangeContours,
        setSelectedHandleType,
        setActiveSnapGuides,
      }),
    [toolMode, computeNodeDragFrame, onChangeContours, onCommitHistory, setActiveSnapGuides, setSelectedHandleType]
  );

  // Cancel an in-progress node/handle drag (pointercancel, Escape, glyph switch)
  const handleNodeDragCancel = useCallback(
    (): boolean =>
      handleNodeDragCancelAction({
        contours,
        contoursRef,
        nodeDragSessionRef,
        nodeDragRafRef,
        pendingDragMoveRef,
        pendingLoupeStateRef,
        pendingSnapGuidesRef,
        pendingContoursRef,
        hasCommittedDragHistoryRef,
        onChangeContours,
        onDiscardLastHistory,
        setSelectedHandleType,
        setActiveSnapGuides,
      }),
    [contours, contoursRef, onChangeContours, onDiscardLastHistory, setActiveSnapGuides, setSelectedHandleType]
  );

  // Toggle smooth / corner node type (supports 'C' key toggle on selection or direct click)
  const handleToggleNodeType = useCallback(
    (_contourId?: string, nodeId?: string) =>
      toggleNodeTypeAction({
        isGlyphLocked,
        contours,
        contoursRef,
        nodeId,
        selectedNodeIds,
        selectedNodeId,
        onCommitHistory,
        onChangeContours,
        showCanvasToast,
      }),
    [isGlyphLocked, contours, contoursRef, selectedNodeIds, selectedNodeId, onChangeContours, onCommitHistory, showCanvasToast]
  );

  // Cycle Spiro constraint type on selected node(s) and re-solve curve
  const handleCycleSpiroPointType = useCallback(
    (contourId?: string, nodeId?: string) =>
      cycleSpiroPointTypeAction({
        isGlyphLocked,
        contours,
        contoursRef,
        contourId,
        nodeId,
        selectedNodeIds,
        selectedNodeId,
        onCommitHistory,
        onChangeContours,
        showCanvasToast,
      }),
    [isGlyphLocked, contours, contoursRef, selectedNodeIds, selectedNodeId, onChangeContours, onCommitHistory, showCanvasToast]
  );

  // Add node next to selected node in contour
  const handleAddNodeToSelected = useCallback(
    () =>
      addNodeToSelectedAction({
        isGlyphLocked,
        contours,
        contoursRef,
        selectedNodeId,
        selectedContourId,
        onCommitHistory,
        onChangeContours,
        setSelectedContourIds,
        setSelectedNodeIds,
        setSelectedHandleType,
        showCanvasToast,
      }),
    [
      isGlyphLocked,
      selectedContourId,
      selectedNodeId,
      contours,
      contoursRef,
      onChangeContours,
      onCommitHistory,
      setSelectedContourIds,
      setSelectedHandleType,
      setSelectedNodeIds,
      showCanvasToast,
    ]
  );

  const onDeleteSelectedContourRef = useRef(onDeleteSelectedContour);
  useEffect(() => {
    onDeleteSelectedContourRef.current = onDeleteSelectedContour;
  }, [onDeleteSelectedContour]);

  // Delete selected nodes (supports multi-selection)
  const handleDeleteSelectedNode = useCallback(
    () =>
      deleteSelectedNodeAction({
        isGlyphLocked,
        contours,
        contoursRef,
        selectedNodeIds,
        selectedNodeId,
        onCommitHistory,
        onChangeContours,
        setSelectedContourIds,
        setSelectedNodeIds,
        setSelectedHandleType,
        showCanvasToast,
      }),
    [
      isGlyphLocked,
      selectedNodeIds,
      selectedNodeId,
      contours,
      contoursRef,
      onChangeContours,
      onCommitHistory,
      setSelectedContourIds,
      setSelectedHandleType,
      setSelectedNodeIds,
      showCanvasToast,
    ]
  );

  // Keyboard arrow nudge for selected nodes and handles
  const handleNudgeSelectedNode = useCallback(
    (dx: number, dy: number): boolean =>
      nudgeSelectedNodeAction({
        isGlyphLocked,
        contours,
        contoursRef,
        dx,
        dy,
        selectedNodeIds,
        selectedNodeId,
        selectedHandleType,
        lastNudgeTimeRef,
        lastNudgeTargetKeyRef,
        onCommitHistory,
        onChangeContours,
        showCanvasToast,
      }),
    [isGlyphLocked, selectedNodeIds, selectedNodeId, selectedHandleType, contours, contoursRef, onChangeContours, onCommitHistory, showCanvasToast]
  );


  const handleNodeDoubleClickOnCanvas = useCallback(
    (pos: Point, e?: React.MouseEvent): boolean => {
      const hit = findDoubleClickedNode({
        pos,
        showNodes,
        toolMode,
        e,
        zoom,
        zoomRef,
        contours,
        contoursRef,
        selectedContourIdsRef,
        nodeStyle,
      });
      if (hit) {
        handleToggleNodeType(hit.contourId, hit.nodeId);
        return true;
      }
      return false;
    },
    [showNodes, toolMode, zoom, zoomRef, contours, contoursRef, selectedContourIdsRef, nodeStyle, handleToggleNodeType]
  );

  return {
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
    pendingContoursRef,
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
    clearNodeSelection,
  };
}
