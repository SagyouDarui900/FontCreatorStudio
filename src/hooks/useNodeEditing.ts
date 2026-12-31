import React, { useState, useRef, useCallback, useEffect } from 'react';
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
import { toggleNodeTypesInContours } from './nodeEditing/toggleNodeType';
import {
  findDoubleClickedNode,
  insertNodeOnContourAction,
  nodePointerDownOnCanvasAction,
} from './nodeEditing/nodeCanvasHitActions';
import {
  addNodeNextToSelectedInContours,
  cycleSpiroPointTypeInContours,
  deleteSelectedNodesInContours,
  nudgeSelectedNodesInContours,
} from './nodeEditing/nodeTransformActions';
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

  // Selection & Node Editing State
  const [selectedContourIds, setSelectedContourIds] = useState<string[]>([]);
  const selectedContourIdsRef = useRef<string[]>(selectedContourIds);
  selectedContourIdsRef.current = selectedContourIds;
  const selectedContourId = selectedContourIds.length > 0 ? selectedContourIds[0] : null;
  const setSelectedContourId = useCallback((idOrUpdater: React.SetStateAction<string | null>) => {
    setSelectedContourIds((prev) => {
      const current = prev.length > 0 ? prev[0] : null;
      const next = typeof idOrUpdater === 'function' ? (idOrUpdater as (prev: string | null) => string | null)(current) : idOrUpdater;
      if (!next) {
        return prev.length === 0 ? prev : [];
      }
      if (prev.length === 1 && prev[0] === next) {
        return prev;
      }
      return [next];
    });
  }, []);

  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const selectedNodeIdsRef = useRef<string[]>(selectedNodeIds);
  selectedNodeIdsRef.current = selectedNodeIds;
  const selectedNodeId = selectedNodeIds.length > 0 ? selectedNodeIds[selectedNodeIds.length - 1] : null;
  const setSelectedNodeId = useCallback((idOrUpdater: React.SetStateAction<string | null>) => {
    setSelectedNodeIds((prev) => {
      const current = prev.length > 0 ? prev[prev.length - 1] : null;
      const next = typeof idOrUpdater === 'function' ? (idOrUpdater as (prev: string | null) => string | null)(current) : idOrUpdater;
      if (!next) {
        return prev.length === 0 ? prev : [];
      }
      if (prev.length === 1 && prev[0] === next) {
        return prev;
      }
      return [next];
    });
  }, []);
  const [selectedHandleType, setSelectedHandleType] = useState<'node' | 'handleIn' | 'handleOut' | null>(null);

  // Mobile / Tablet Touch Precision Magnifier Loupe state
  const [touchLoupeState, setTouchLoupeState] = useState<TouchLoupeState>({
    visible: false,
    screenX: 0,
    screenY: 0,
    canvasPos: null,
  });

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

  // External contour selection listener (e.g. from radical insertion)
  useEffect(() => {
    const handleExternalSelect = (e: Event) => {
      const customEvent = e as CustomEvent<{ ids?: string[] }>;
      if (customEvent.detail && Array.isArray(customEvent.detail.ids) && customEvent.detail.ids.length > 0) {
        setSelectedContourIds(customEvent.detail.ids);
        setSelectedNodeIds([]);
        setSelectedHandleType(null);
      }
    };
    const handleDeselectAll = () => {
      setSelectedContourIds((prev) => (prev.length === 0 ? prev : []));
      setSelectedNodeIds((prev) => (prev.length === 0 ? prev : []));
      setSelectedHandleType((prev) => (prev === null ? prev : null));
    };
    window.addEventListener('font_editor_select_contours', handleExternalSelect);
    window.addEventListener('font_editor_deselect_all', handleDeselectAll);
    return () => {
      window.removeEventListener('font_editor_select_contours', handleExternalSelect);
      window.removeEventListener('font_editor_deselect_all', handleDeselectAll);
    };
  }, []);

  // When switching tool modes away from selection / node / pen handle editing, automatically clear contour selections
  useEffect(() => {
    if (toolMode !== 'select' && toolMode !== 'node' && toolMode !== 'pen') {
      setSelectedContourIds((prev) => (prev.length === 0 ? prev : []));
      setSelectedNodeIds((prev) => (prev.length === 0 ? prev : []));
      setSelectedHandleType((prev) => (prev === null ? prev : null));
    }
  }, [toolMode]);

  // Clean up RAF on unmount
  useEffect(() => {
    return () => {
      if (nodeDragRafRef.current != null) {
        cancelAnimationFrame(nodeDragRafRef.current);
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
    [screenToCanvas, selectedNodeIds, isGlyphLocked, showCanvasToast, contours, contoursRef, registerChildPointerDown]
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
    [toolMode, showNodes, zoom, zoomRef, contours, contoursRef, selectedNodeIds, setSelectedContourId, isGlyphLocked, showCanvasToast, nodeStyle]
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
    [toolMode, showNodes, isGlyphLocked, screenToCanvas, zoom, zoomRef, contours, contoursRef, onChangeContours, setSelectedContourId, setSelectedNodeId, onCommitHistory, showCanvasToast, registerChildPointerDown]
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
    [toolMode, computeNodeDragFrame, onChangeContours, onCommitHistory, setActiveSnapGuides]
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
    [contours, contoursRef, onChangeContours, onDiscardLastHistory, setActiveSnapGuides]
  );

  // Toggle smooth / corner node type (supports 'C' key toggle on selection or direct click)
  const handleToggleNodeType = useCallback(
    (_contourId?: string, nodeId?: string) => {
      if (isGlyphLocked) {
        showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
        return;
      }
      const targetIds =
        nodeId && selectedNodeIds.length > 1 && selectedNodeIds.includes(nodeId)
          ? selectedNodeIds
          : nodeId
          ? [nodeId]
          : selectedNodeIds.length > 0
          ? selectedNodeIds
          : selectedNodeId
          ? [selectedNodeId]
          : [];
      if (targetIds.length === 0) return;

      const { updated, count, primaryIsCorner } = toggleNodeTypesInContours(
        contoursRef.current || contours,
        targetIds
      );

      if (count === 0) return;
      onCommitHistory?.();
      contoursRef.current = updated;
      onChangeContours(updated, { skipHistory: true });
      if (primaryIsCorner) {
        showCanvasToast('頂点をスムーズに変換', `${count} 個の頂点`);
      } else {
        showCanvasToast('頂点をコーナーに変換', `${count} 個の頂点`);
      }
    },
    [isGlyphLocked, contours, contoursRef, selectedNodeIds, selectedNodeId, onChangeContours, onCommitHistory, showCanvasToast]
  );

  // Cycle Spiro constraint type on selected node(s) and re-solve curve
  const handleCycleSpiroPointType = useCallback(
    (contourId?: string, nodeId?: string) => {
      if (isGlyphLocked) {
        showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
        return;
      }
      const targetIds =
        nodeId && selectedNodeIds.length > 1 && selectedNodeIds.includes(nodeId)
          ? selectedNodeIds
          : nodeId
          ? [nodeId]
          : selectedNodeIds.length > 0
          ? selectedNodeIds
          : selectedNodeId
          ? [selectedNodeId]
          : [];
      if (targetIds.length === 0) return;

      const liveContours = contoursRef.current || contours;
      const { updated, changed, touchedCount, lastLabel } = cycleSpiroPointTypeInContours(
        liveContours,
        targetIds,
        contourId
      );

      if (!changed) return;
      onCommitHistory?.();
      contoursRef.current = updated;
      onChangeContours(updated, { skipHistory: true });
      showCanvasToast(
        touchedCount > 1
          ? `Spiro拘束点 ${touchedCount}点を切替（末尾: ${lastLabel}）`
          : `Spiro拘束点を「${lastLabel}」に切替`
      );
    },
    [isGlyphLocked, contours, contoursRef, selectedNodeIds, selectedNodeId, onChangeContours, onCommitHistory, showCanvasToast]
  );

  // Add node next to selected node in contour
  const handleAddNodeToSelected = useCallback(() => {
    if (isGlyphLocked) {
      showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
      return;
    }
    const liveContours = contoursRef.current || contours;
    const result = addNodeNextToSelectedInContours(
      liveContours,
      selectedNodeId,
      selectedContourId
    );
    if (result.status === 'open_end') {
      showCanvasToast('末端の頂点には追加できません', '開いたパスの端には次の区間がありません');
      return;
    }
    if (result.status !== 'ok') return;

    onCommitHistory?.();
    contoursRef.current = result.nextContours;
    onChangeContours(result.nextContours, { skipHistory: true });
    setSelectedContourIds([result.contourId]);
    setSelectedNodeIds([result.newNodeId]);
    setSelectedHandleType('node');
    showCanvasToast('中間頂点を追加しました', 'ドラッグまたは矢印キーで位置を調整できます');
  }, [isGlyphLocked, selectedContourId, selectedNodeId, contours, contoursRef, onChangeContours, onCommitHistory, showCanvasToast]);

  const onDeleteSelectedContourRef = useRef(onDeleteSelectedContour);
  useEffect(() => {
    onDeleteSelectedContourRef.current = onDeleteSelectedContour;
  }, [onDeleteSelectedContour]);

  // Delete selected nodes (supports multi-selection)
  const handleDeleteSelectedNode = useCallback(() => {
    if (isGlyphLocked) {
      showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
      return;
    }
    const targetIds = selectedNodeIds.length > 0 ? selectedNodeIds : (selectedNodeId ? [selectedNodeId] : []);
    if (targetIds.length === 0) return;

    const liveContours = contoursRef.current || contours;
    const { updated, anyContourCollapsed } = deleteSelectedNodesInContours(liveContours, targetIds);

    if (anyContourCollapsed && updated.length < liveContours.length) {
      const deletedContours = liveContours.length - updated.length;
      const survivingIds = new Set(updated.map((c) => c.id));
      onCommitHistory?.();
      contoursRef.current = updated;
      onChangeContours(updated, { skipHistory: true });
      setSelectedContourIds((prev) => prev.filter((id) => survivingIds.has(id)));
      setSelectedNodeIds([]);
      setSelectedHandleType(null);
      showCanvasToast(
        deletedContours === 1 ? 'パスを削除しました' : `${deletedContours}個のパスを削除しました`
      );
      return;
    }

    onCommitHistory?.();
    contoursRef.current = updated;
    onChangeContours(updated, { skipHistory: true });
    setSelectedNodeIds([]);
    setSelectedHandleType(null);
    showCanvasToast('選択した頂点を削除しました', `${targetIds.length} 個`);
  }, [isGlyphLocked, selectedNodeIds, selectedNodeId, contours, contoursRef, onChangeContours, onCommitHistory, showCanvasToast]);

  // Keyboard arrow nudge for selected nodes and handles
  const handleNudgeSelectedNode = useCallback(
    (dx: number, dy: number): boolean => {
      if (isGlyphLocked) {
        showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
        return false;
      }
      const targetIds = selectedNodeIds.length > 0 ? selectedNodeIds : (selectedNodeId ? [selectedNodeId] : []);
      if (targetIds.length === 0 && !selectedHandleType) return false;

      const liveContours = contoursRef.current || contours;
      const { updated, changed } = nudgeSelectedNodesInContours(
        liveContours,
        targetIds,
        selectedHandleType,
        dx,
        dy
      );

      if (changed) {
        // B9: consecutive nudges of the same selection within 500 ms share
        // one history entry. Only the first nudge commits history before
        // updating contours with skipHistory; later nudges in the burst
        // move only with skipHistory and no extra commit.
        const now = Date.now();
        const targetKey = `${[...targetIds].sort().join(',')}|${selectedHandleType ?? 'none'}`;
        const isContinuation =
          now - lastNudgeTimeRef.current <= 500 && lastNudgeTargetKeyRef.current === targetKey;
        lastNudgeTimeRef.current = now;
        lastNudgeTargetKeyRef.current = targetKey;
        if (!isContinuation) {
          onCommitHistory?.();
        }
        contoursRef.current = updated;
        onChangeContours(updated, { skipHistory: true });
        return true;
      }
      return false;
    },
    [isGlyphLocked, selectedNodeIds, selectedNodeId, selectedHandleType, contours, contoursRef, onChangeContours, onCommitHistory, showCanvasToast]
  );

  // Clear all node & contour selection
  const clearNodeSelection = useCallback(() => {
    setSelectedContourIds((prev) => (prev.length === 0 ? prev : []));
    setSelectedNodeIds((prev) => (prev.length === 0 ? prev : []));
    setSelectedHandleType((prev) => (prev === null ? prev : null));
  }, []);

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
    [showNodes, toolMode, zoom, zoomRef, contours, contoursRef, nodeStyle, handleToggleNodeType]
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
