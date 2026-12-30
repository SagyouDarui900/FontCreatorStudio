import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  BezierNode,
  PathContour,
  Point,
  ToolMode,
  GridSettings,
  SnapGuideLine,
  CustomGuideline,
} from '../types';
import { createSnapTargetCache, type SnapTargetCache } from '../utils/snap';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import {
  computeNodeDragFrameAction,
  type NodeDragSession,
} from './nodeEditing/computeNodeDragFrame';
import { toggleNodeTypesInContours } from './nodeEditing/toggleNodeType';
import {
  buildInitialContoursMap,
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

export type { NodeDragSession };

function areSnapGuidesEqual(a: SnapGuideLine[], b: SnapGuideLine[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const ga = a[i];
    const gb = b[i];
    if (
      ga.id !== gb.id ||
      ga.type !== gb.type ||
      ga.position !== gb.position ||
      ga.targetType !== gb.targetType ||
      ga.targetName !== gb.targetName ||
      ga.snapPoint?.x !== gb.snapPoint?.x ||
      ga.snapPoint?.y !== gb.snapPoint?.y
    ) {
      return false;
    }
  }
  return true;
}

export interface UseNodeEditingOptions {
  toolMode: ToolMode;
  zoom: number;
  zoomRef?: React.MutableRefObject<number>;
  contours: PathContour[];
  contoursRef: React.MutableRefObject<PathContour[]>;
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  onCommitHistory?: () => void;
  // Drops the phantom undo entry a cancelled drag leaves behind, mirroring
  // cancelTransformSession. Only removes the top entry when it still
  // matches the restored contours.
  onDiscardLastHistory?: (initialContours: PathContour[]) => void;
  screenToCanvas: (clientX: number, clientY: number) => Point;
  gridSettings: GridSettings;
  snapMetrics: {
    lsb: number;
    advanceWidth: number;
    baseline: number;
    ascender: number;
    capHeight: number;
    xHeight: number;
    descender: number;
  };
  customGuidelines?: CustomGuideline[];
  showCanvasToast: (message: string, subText?: string) => void;
  onDeleteSelectedContour?: () => void;
  setActiveSnapGuides?: React.Dispatch<React.SetStateAction<SnapGuideLine[]>>;
  isGlyphLocked?: boolean;
  showTouchLoupe?: boolean;
  showNodes?: boolean;
  nodeStyle?: 'full' | 'clean' | 'selected_only';
  registerChildPointerDown?: (e: React.PointerEvent) => boolean;
}

export interface UseNodeEditingReturn {
  // Selection state
  selectedContourIds: string[];
  setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
  selectedContourId: string | null;
  setSelectedContourId: React.Dispatch<React.SetStateAction<string | null>>;
  selectedNodeIds: string[];
  setSelectedNodeIds: React.Dispatch<React.SetStateAction<string[]>>;
  selectedNodeId: string | null;
  setSelectedNodeId: React.Dispatch<React.SetStateAction<string | null>>;
  selectedHandleType: 'node' | 'handleIn' | 'handleOut' | null;
  setSelectedHandleType: React.Dispatch<React.SetStateAction<'node' | 'handleIn' | 'handleOut' | null>>;

  // Touch loupe magnifier state
  touchLoupeState: {
    visible: boolean;
    screenX: number;
    screenY: number;
    canvasPos: Point | null;
  };
  setTouchLoupeState: React.Dispatch<
    React.SetStateAction<{
      visible: boolean;
      screenX: number;
      screenY: number;
      canvasPos: Point | null;
    }>
  >;

  // Drag session ref and pending contours
  nodeDragSessionRef: React.MutableRefObject<NodeDragSession | null>;
  pendingContoursRef: React.MutableRefObject<PathContour[] | null>;

  // Node & handle interaction handlers
  startNodeOrHandleDrag: (
    e: React.PointerEvent,
    contour: PathContour,
    node: BezierNode,
    handleType: 'node' | 'handleIn' | 'handleOut'
  ) => void;
  handleNodePointerDownOnCanvas: (
    pos: Point,
    e: React.PointerEvent,
    options?: { skipDeselectOnMiss?: boolean }
  ) => boolean;
  handleNodeDoubleClickOnCanvas: (pos: Point, e?: React.MouseEvent) => boolean;
  handleInsertNodeOnContour: (e: React.PointerEvent, contour: PathContour) => boolean;
  handleNodeDragMove: (e: React.PointerEvent, pos: Point) => boolean;
  handleNodeDragEnd: () => boolean;
  // Cancels an in-progress node/handle drag and restores the pre-drag
  // contour. Returns true when a drag was actually cancelled.
  handleNodeDragCancel: () => boolean;
  handleToggleNodeType: (contourId?: string, nodeId?: string) => void;
  handleCycleSpiroPointType: (contourId?: string, nodeId?: string) => void;
  handleAddNodeToSelected: () => void;
  handleDeleteSelectedNode: () => void;
  handleNudgeSelectedNode: (dx: number, dy: number) => boolean;
  clearNodeSelection: () => void;
}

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
  const [touchLoupeState, setTouchLoupeState] = useState<{
    visible: boolean;
    screenX: number;
    screenY: number;
    canvasPos: Point | null;
  }>({
    visible: false,
    screenX: 0,
    screenY: 0,
    canvasPos: null,
  });

  // Drag Session Refs & Throttled RAF for 60fps dragging
  const nodeDragRafRef = useRef<number | null>(null);
  const pendingContoursRef = useRef<PathContour[] | null>(null);
  const pendingDragMoveRef = useRef<{
    pos: Point;
    shiftKey: boolean;
    altKey: boolean;
    pointerType: string;
    clientX: number;
    clientY: number;
  } | null>(null);
  const baselineNodeMapsCacheRef = useRef<{
    session: NodeDragSession | null;
    maps: Map<string, Map<string, BezierNode>>;
  }>({ session: null, maps: new Map() });
  const pendingLoupeStateRef = useRef<{
    visible: boolean;
    screenX: number;
    screenY: number;
    canvasPos: Point | null;
  } | null>(null);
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
    ) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (registerChildPointerDown?.(e) === false) return;
      e.stopPropagation();
      const canvasPos = screenToCanvas(e.clientX, e.clientY);
      let nextSelectedIds: string[];
      let wasShiftDeselected = false;
      if (handleType === 'node') {
        if (e.shiftKey) {
          if (selectedNodeIds.includes(node.id)) {
            nextSelectedIds = selectedNodeIds.filter((id) => id !== node.id);
            wasShiftDeselected = true;
          } else {
            nextSelectedIds = [...selectedNodeIds, node.id];
          }
        } else {
          if (selectedNodeIds.includes(node.id)) {
            nextSelectedIds = selectedNodeIds;
          } else {
            nextSelectedIds = [node.id];
          }
        }
      } else {
        nextSelectedIds = [node.id];
      }

      const liveContours = contoursRef.current || contours;
      const nextNodeIdSet = new Set(nextSelectedIds);
      const otherContourIds =
        nextSelectedIds.length > 0
          ? liveContours
              .filter((c) => c.id !== contour.id && c.nodes.some((n) => nextNodeIdSet.has(n.id)))
              .map((c) => c.id)
          : [];
      setSelectedContourIds([contour.id, ...otherContourIds]);
      setSelectedNodeIds(nextSelectedIds);
      if (wasShiftDeselected) {
        setSelectedHandleType(null);
        nodeDragSessionRef.current = null;
        return;
      }
      if (isGlyphLocked) {
        setSelectedHandleType(null);
        nodeDragSessionRef.current = null;
        showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
        return;
      }
      try {
        const el = e.currentTarget as Element;
        (el.closest?.('svg') || el).setPointerCapture?.(e.pointerId);
      } catch {
        // Ignored
      }
      setSelectedHandleType(handleType);
      hasCommittedDragHistoryRef.current = false;
      nodeDragSessionRef.current = {
        contourId: contour.id,
        nodeId: node.id,
        selectedNodeIds: nextSelectedIds,
        handleType,
        startPos: canvasPos,
        initialNode: { ...node },
        initialContour: { ...contour },
        initialContoursById: buildInitialContoursMap(liveContours, nextSelectedIds, contour),
        hasCommittedHistory: false,
      };
    },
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
    (
      move: {
        pos: Point;
        shiftKey: boolean;
        altKey: boolean;
        pointerType: string;
        clientX: number;
        clientY: number;
      },
      activeSession: NodeDragSession
    ) => {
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
    (e: React.PointerEvent, pos: Point): boolean => {
      if (isGlyphLocked) return false;
      const activeSession = nodeDragSessionRef.current;
      if (!activeSession) return false;

      // H6: without a pressed mouse button, a move must not drag the node.
      if (e.pointerType === 'mouse' && typeof e.buttons === 'number' && (e.buttons & 1) === 0) {
        return false;
      }

      const movePayload = {
        pos,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
        pointerType: e.pointerType,
        clientX: e.clientX,
        clientY: e.clientY,
      };

      if (nodeDragRafRef.current == null) {
        pendingDragMoveRef.current = null;
        computeNodeDragFrame(movePayload, activeSession);
        let didRunSync = false;
        const rafId = requestAnimationFrame(() => {
          didRunSync = true;
          nodeDragRafRef.current = null;
          const pendingMove = pendingDragMoveRef.current;
          const liveSession = nodeDragSessionRef.current;
          if (pendingMove && liveSession) {
            pendingDragMoveRef.current = null;
            computeNodeDragFrame(pendingMove, liveSession);
          }
          if (pendingLoupeStateRef.current) {
            setTouchLoupeState(pendingLoupeStateRef.current);
            pendingLoupeStateRef.current = null;
          }
          if (pendingSnapGuidesRef.current !== null && setActiveSnapGuides) {
            const guidesToApply = pendingSnapGuidesRef.current;
            pendingSnapGuidesRef.current = null;
            setActiveSnapGuides((prev) =>
              areSnapGuidesEqual(prev, guidesToApply) ? prev : guidesToApply
            );
          }
          if (pendingContoursRef.current) {
            if (!hasCommittedDragHistoryRef.current && !nodeDragSessionRef.current?.hasCommittedHistory) {
              onCommitHistory?.();
              hasCommittedDragHistoryRef.current = true;
              if (nodeDragSessionRef.current) {
                nodeDragSessionRef.current.hasCommittedHistory = true;
              }
            }
            onChangeContours(pendingContoursRef.current, { skipHistory: true });
            pendingContoursRef.current = null;
          }
        });
        if (!didRunSync) {
          nodeDragRafRef.current = rafId;
        }
      } else {
        // Additional pointermove events arriving before the scheduled rAF
        // coalesce here and skip redundant snap/contour/Spiro work.
        pendingDragMoveRef.current = movePayload;
      }
      return true;
    },
    [
      isGlyphLocked,
      computeNodeDragFrame,
      onChangeContours,
      onCommitHistory,
      setActiveSnapGuides,
    ]
  );

  // Finalize node/handle drag
  const handleNodeDragEnd = useCallback((): boolean => {
    const hadSession = Boolean(
      nodeDragSessionRef.current || pendingContoursRef.current || pendingDragMoveRef.current
    );
    if (hadSession) {
      if (nodeDragRafRef.current != null) {
        cancelAnimationFrame(nodeDragRafRef.current);
        nodeDragRafRef.current = null;
      }
      if (pendingDragMoveRef.current && nodeDragSessionRef.current) {
        const pendingMove = pendingDragMoveRef.current;
        pendingDragMoveRef.current = null;
        computeNodeDragFrame(pendingMove, nodeDragSessionRef.current);
      } else {
        pendingDragMoveRef.current = null;
      }
      pendingLoupeStateRef.current = null;
      pendingSnapGuidesRef.current = null;
      if (pendingContoursRef.current) {
        if (!hasCommittedDragHistoryRef.current && !nodeDragSessionRef.current?.hasCommittedHistory) {
          onCommitHistory?.();
          hasCommittedDragHistoryRef.current = true;
        }
        onChangeContours(pendingContoursRef.current, { skipHistory: true });
        pendingContoursRef.current = null;
      }
      hasCommittedDragHistoryRef.current = false;
      nodeDragSessionRef.current = null;
      if (toolMode !== 'select' && toolMode !== 'node') {
        setSelectedHandleType((prev) => (prev === null ? prev : null));
      }
      setActiveSnapGuides?.((prev) => (prev.length === 0 ? prev : []));
      return true;
    }
    pendingDragMoveRef.current = null;
    pendingLoupeStateRef.current = null;
    pendingSnapGuidesRef.current = null;
    hasCommittedDragHistoryRef.current = false;
    return false;
  }, [toolMode, computeNodeDragFrame, onChangeContours, onCommitHistory, setActiveSnapGuides]);

  // Cancel an in-progress node/handle drag (pointercancel, Escape, glyph
  // switch): drop the pending RAF update, restore the contour captured
  // at drag start, and clear the handle selection so a later hover cannot
  // move the node (H6). When the drag's RAF already committed history,
  // the top undo entry is a phantom for the restored state and is
  // discarded, mirroring cancelTransformSession.
  const handleNodeDragCancel = useCallback((): boolean => {
    const session = nodeDragSessionRef.current;
    const pending = pendingContoursRef.current;
    if (nodeDragRafRef.current != null) {
      cancelAnimationFrame(nodeDragRafRef.current);
      nodeDragRafRef.current = null;
    }
    pendingDragMoveRef.current = null;
    pendingLoupeStateRef.current = null;
    pendingSnapGuidesRef.current = null;
    pendingContoursRef.current = null;
    const hadCommittedHistory =
      hasCommittedDragHistoryRef.current || session?.hasCommittedHistory === true;
    hasCommittedDragHistoryRef.current = false;
    nodeDragSessionRef.current = null;
    if (session) {
      const currentContours: PathContour[] = contoursRef.current || contours;
      const restoreMap = session.initialContoursById ?? {
        [session.initialContour.id]: session.initialContour,
      };
      // Only restore when the dragged contour still belongs to the
      // current glyph: after a glyph switch its id is absent and the
      // restore is a no-op instead of touching the new glyph.
      const matchingInitials = Object.values(restoreMap).filter((ic) =>
        currentContours.some((c) => c.id === ic.id)
      );
      if (matchingInitials.length > 0) {
        const restored = currentContours.map((c) => restoreMap[c.id] ?? c);
        contoursRef.current = restored;
        onChangeContours(restored, { skipHistory: true });
        if (hadCommittedHistory) {
          onDiscardLastHistory?.(matchingInitials);
        }
      }
    } else if (pending) {
      // No session to restore from: flush the pending contours so the
      // ref and the React state do not diverge.
      contoursRef.current = pending;
      onChangeContours(pending, { skipHistory: true });
    }
    setSelectedHandleType((prev) => (prev === null ? prev : null));
    setActiveSnapGuides?.((prev) => (prev.length === 0 ? prev : []));
    return session !== null || pending !== null;
  }, [contours, contoursRef, onChangeContours, onDiscardLastHistory, setActiveSnapGuides]);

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
