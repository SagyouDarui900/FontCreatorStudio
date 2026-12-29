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
import { generateId } from '../utils/path/id';
import {
  insertNodeOnContourAtPoint,
  splitCubicBezier,
  solveSpiroToBezierNodes,
  cycleSpiroPointType,
  getSpiroPointTypeLabel,
} from '../utils/path/stroke';
import { insertSpiroPointAt } from '../utils/path/stroke_modules/spiro';
import { createSnapTargetCache, type SnapTargetCache } from '../utils/snap';
import { getContourPrecompute } from '../utils/path/bounds';
import { getLiveViewport } from '../components/canvas/viewportStore';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import {
  computeNodeDragFrameAction,
  type NodeDragSession,
} from './nodeEditing/computeNodeDragFrame';
import { toggleNodeTypesInContours } from './nodeEditing/toggleNodeType';

export type { NodeDragSession };

const roundTenth = (v: number) => Math.round(v * 10) / 10;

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

function buildInitialContoursMap(
  sourceContours: PathContour[],
  targetNodeIds: string[],
  fallbackContour: PathContour
): Record<string, PathContour> {
  const map: Record<string, PathContour> = { [fallbackContour.id]: { ...fallbackContour } };
  for (const c of sourceContours) {
    if (c.nodes.some((n) => targetNodeIds.includes(n.id))) {
      map[c.id] = { ...c };
    }
  }
  return map;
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
    ): boolean => {
      if (toolMode !== 'select' && toolMode !== 'node' && toolMode !== 'pen') return false;
      if (e.pointerType === 'mouse' && e.button !== 0) return false;
      if (!showNodes) {
        if (!hitOptions?.skipDeselectOnMiss && toolMode !== 'pen') {
          if (!e.shiftKey) {
            setSelectedContourIds([]);
            setSelectedContourId(null);
            setSelectedNodeIds([]);
          }
          setSelectedHandleType(null);
        }
        return false;
      }

      let foundNode = false;
      let startedDrag = false;
      const isTouchMode = e.pointerType === 'touch';
      const liveZoom = zoomRef?.current || getLiveViewport()?.zoom || zoom || 1;
      const safeZoom = Math.max(0.1, liveZoom);
      // Keep hit targets consistent in screen pixels across zoom levels so high zoom
      // never bloats targets to 90-100px and swallows adjacent vertices.
      const handleHitDist = (isTouchMode ? 28 : 16) / safeZoom;
      const nodeHitDist = (isTouchMode ? 30 : 18) / safeZoom;

      const liveContours = contoursRef.current || contours;
      const selectedSet = new Set(selectedContourIdsRef.current);
      // Search topmost contour first to match visual stacking and canvasHitTest.
      for (let ci = liveContours.length - 1; ci >= 0; ci--) {
        const contour = liveContours[ci];
        if (contour.nodes.length === 0) continue;
        const isContourSelected = selectedSet.has(contour.id);
        // In selected_only mode, unselected contours hide handles and anchor circles;
        // do not let invisible handles intercept empty-space clicks.
        if (nodeStyle === 'selected_only' && !isContourSelected) continue;

        // Unselected contours do not render Bezier handles, so their node positions
        // are always bounded by the contour bbox. Skip faraway contours in O(1).
        if (!isContourSelected) {
          const bbox = getContourPrecompute(contour).bbox;
          if (
            pos.x < bbox.minX - nodeHitDist ||
            pos.x > bbox.maxX + nodeHitDist ||
            pos.y < bbox.minY - nodeHitDist ||
            pos.y > bbox.maxY + nodeHitDist
          ) {
            continue;
          }
        }

        for (const node of contour.nodes) {
          // Check handleOut (only shown / interactive on selected contours)
          if (
            isContourSelected &&
            node.handleOut &&
            Math.hypot(node.handleOut.x - pos.x, node.handleOut.y - pos.y) <= handleHitDist
          ) {
            setSelectedContourId(contour.id);
            setSelectedContourIds([contour.id]);
            setSelectedNodeIds([node.id]);
            if (isGlyphLocked) {
              setSelectedHandleType(null);
              nodeDragSessionRef.current = null;
              showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
            } else {
              setSelectedHandleType('handleOut');
              hasCommittedDragHistoryRef.current = false;
              nodeDragSessionRef.current = {
                contourId: contour.id,
                nodeId: node.id,
                selectedNodeIds: [node.id],
                handleType: 'handleOut',
                startPos: pos,
                initialNode: { ...node },
                initialContour: { ...contour },
                initialContoursById: { [contour.id]: { ...contour } },
                hasCommittedHistory: false,
              };
              startedDrag = true;
            }
            foundNode = true;
            break;
          }
          // Check handleIn (only shown / interactive on selected contours)
          if (
            isContourSelected &&
            node.handleIn &&
            Math.hypot(node.handleIn.x - pos.x, node.handleIn.y - pos.y) <= handleHitDist
          ) {
            setSelectedContourId(contour.id);
            setSelectedContourIds([contour.id]);
            setSelectedNodeIds([node.id]);
            if (isGlyphLocked) {
              setSelectedHandleType(null);
              nodeDragSessionRef.current = null;
              showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
            } else {
              setSelectedHandleType('handleIn');
              hasCommittedDragHistoryRef.current = false;
              nodeDragSessionRef.current = {
                contourId: contour.id,
                nodeId: node.id,
                selectedNodeIds: [node.id],
                handleType: 'handleIn',
                startPos: pos,
                initialNode: { ...node },
                initialContour: { ...contour },
                initialContoursById: { [contour.id]: { ...contour } },
                hasCommittedHistory: false,
              };
              startedDrag = true;
            }
            foundNode = true;
            break;
          }
          // Check node anchor (select / node modes only; pen mode grabs handles only)
          if (toolMode !== 'pen' && Math.hypot(node.x - pos.x, node.y - pos.y) <= nodeHitDist) {
            let nextSelectedIds: string[];
            let wasShiftDeselected = false;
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
            } else if (isGlyphLocked) {
              setSelectedHandleType(null);
              nodeDragSessionRef.current = null;
              showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
            } else {
              setSelectedHandleType('node');
              hasCommittedDragHistoryRef.current = false;
              nodeDragSessionRef.current = {
                contourId: contour.id,
                nodeId: node.id,
                selectedNodeIds: nextSelectedIds,
                handleType: 'node',
                startPos: pos,
                initialNode: { ...node },
                initialContour: { ...contour },
                initialContoursById: buildInitialContoursMap(liveContours, nextSelectedIds, contour),
                hasCommittedHistory: false,
              };
              startedDrag = true;
            }
            foundNode = true;
            break;
          }
        }
        if (foundNode) break;
      }

      if (foundNode) {
        if (startedDrag) {
          try {
            const el = e.currentTarget as Element;
            (el.closest?.('svg') || el).setPointerCapture?.(e.pointerId);
          } catch {
            // Ignored
          }
        }
        return true;
      }

      if (!hitOptions?.skipDeselectOnMiss && toolMode !== 'pen') {
        // Deselect if clicked empty canvas area (unless Shift is pressed)
        if (!e.shiftKey) {
          setSelectedContourIds([]);
          setSelectedContourId(null);
          setSelectedNodeIds([]);
        }
        setSelectedHandleType(null);
      }
      return false;
    },
    [toolMode, showNodes, zoom, zoomRef, contours, contoursRef, selectedNodeIds, setSelectedContourId, isGlyphLocked, showCanvasToast, nodeStyle]
  );

  // Insert node on contour at point (node tool click on stroke)
  const handleInsertNodeOnContour = useCallback(
    (e: React.PointerEvent, contour: PathContour): boolean => {
      if (toolMode !== 'node') return false;
      if (e.pointerType === 'mouse' && e.button !== 0) return false;
      if (registerChildPointerDown?.(e) === false) return false;
      e.stopPropagation();
      if (isGlyphLocked) {
        showCanvasToast('編集ロック中です', 'ヘッダーの鍵アイコンで解除できます');
        return false;
      }
      const clickPos = screenToCanvas(e.clientX, e.clientY);
      const liveContours = contoursRef.current || contours;
      const liveContour = liveContours.find((c) => c.id === contour.id) || contour;
      const liveZoom = zoomRef?.current || getLiveViewport()?.zoom || zoom || 1;

      // In selected_only node display mode, unselected contours hide their anchor
      // circles, so clicking near an existing anchor falls through to this stroke hit
      // layer. Select and start dragging that anchor instead of inserting a duplicate
      // vertex right next to it.
      if (showNodes && !selectedContourIdsRef.current.includes(contour.id)) {
        const safeZoom = Math.max(0.1, liveZoom);
        const anchorHitDist = (e.pointerType === 'touch' ? 24 : 12) / safeZoom;
        let closestNode: BezierNode | null = null;
        let closestDist = anchorHitDist;
        for (const n of liveContour.nodes) {
          const d = Math.hypot(n.x - clickPos.x, n.y - clickPos.y);
          if (d <= closestDist) {
            closestDist = d;
            closestNode = n;
          }
        }
        if (closestNode) {
          setSelectedContourId(contour.id);
          setSelectedContourIds([contour.id]);
          setSelectedNodeId(closestNode.id);
          setSelectedNodeIds([closestNode.id]);
          setSelectedHandleType('node');
          hasCommittedDragHistoryRef.current = false;
          nodeDragSessionRef.current = {
            contourId: contour.id,
            nodeId: closestNode.id,
            selectedNodeIds: [closestNode.id],
            handleType: 'node',
            startPos: clickPos,
            initialNode: { ...closestNode },
            initialContour: { ...liveContour },
            initialContoursById: { [contour.id]: { ...liveContour } },
            hasCommittedHistory: false,
          };
          try {
            const el = e.currentTarget as Element;
            (el.closest?.('svg') || el).setPointerCapture?.(e.pointerId);
          } catch {
            // Ignored
          }
          return false;
        }
      }

      const safeZoom = Math.max(0.1, liveZoom);
      const insertHitDist = (e.pointerType === 'touch' ? 26 : 16) / safeZoom;
      const insertResult = insertNodeOnContourAtPoint(liveContour, clickPos, insertHitDist);
      if (insertResult) {
        const newContours = liveContours.map((c) => (c.id === contour.id ? insertResult.updatedContour : c));
        onCommitHistory?.();
        contoursRef.current = newContours;
        onChangeContours(newContours, { skipHistory: true });
        setSelectedContourId(contour.id);
        setSelectedContourIds([contour.id]);
        setSelectedNodeId(insertResult.newNodeId);
        setSelectedNodeIds([insertResult.newNodeId]);
        setSelectedHandleType('node');
        const insertedNode = insertResult.updatedContour.nodes.find((n) => n.id === insertResult.newNodeId);
        if (insertedNode) {
          hasCommittedDragHistoryRef.current = true;
          nodeDragSessionRef.current = {
            contourId: contour.id,
            nodeId: insertResult.newNodeId,
            selectedNodeIds: [insertResult.newNodeId],
            handleType: 'node',
            startPos: clickPos,
            initialNode: { ...insertedNode },
            initialContour: { ...insertResult.updatedContour },
            initialContoursById: { [contour.id]: { ...insertResult.updatedContour } },
            hasCommittedHistory: true,
          };
          try {
            const el = e.currentTarget as Element;
            (el.closest?.('svg') || el).setPointerCapture?.(e.pointerId);
          } catch {
            // Ignored
          }
        }
        showCanvasToast('頂点を追加しました', 'ドラッグして位置を調整できます');
        return true;
      }
      setSelectedContourId(contour.id);
      setSelectedContourIds([contour.id]);
      return false;
    },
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
      let changed = false;
      let touchedCount = 0;
      let lastLabel = '';
      const updated = liveContours.map((c) => {
        if (contourId && c.id !== contourId && !c.nodes.some((n) => targetIds.includes(n.id))) {
          return c;
        }
        if (!c.spiroMeta?.enabled || c.spiroMeta.points.length !== c.nodes.length) {
          return c;
        }
        let touched = false;
        const nextPoints = c.spiroMeta.points.map((pt, idx) => {
          const nid = c.nodes[idx]?.id;
          if (!targetIds.includes(nid)) return pt;
          touched = true;
          touchedCount++;
          const nextType = cycleSpiroPointType(pt.type);
          lastLabel = getSpiroPointTypeLabel(nextType);
          return { ...pt, type: nextType };
        });
        if (!touched) return c;
        changed = true;
        return {
          ...c,
          nodes: solveSpiroToBezierNodes(nextPoints, c.closed),
          spiroMeta: {
            enabled: true,
            points: nextPoints,
          },
        };
      });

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
    const target =
      (selectedNodeId
        ? liveContours.find((c) => c.nodes.some((n) => n.id === selectedNodeId))
        : undefined) ??
      (selectedContourId ? liveContours.find((c) => c.id === selectedContourId) : undefined);
    if (!target || target.nodes.length < 2) return;
    let idx = target.nodes.findIndex((n) => n.id === selectedNodeId);
    if (idx === -1) idx = 0;
    // L8: on an open contour the last node has no following segment, so
    // there is nothing to split. Wrapping to the first node would insert
    // a node across the whole contour.
    if (!target.closed && idx === target.nodes.length - 1) {
      showCanvasToast('末端の頂点には追加できません', '開いたパスの端には次の区間がありません');
      return;
    }
    const nextIdx = target.closed ? (idx + 1) % target.nodes.length : idx + 1;
    const n1 = target.nodes[idx];
    const n2 = target.nodes[nextIdx];
    const newNodes = [...target.nodes];
    let newNode: BezierNode;

    if (n1.handleOut || n2.handleIn) {
      const p0 = { x: n1.x, y: n1.y };
      const p1 = n1.handleOut ? { x: n1.handleOut.x, y: n1.handleOut.y } : p0;
      const p3 = { x: n2.x, y: n2.y };
      const p2 = n2.handleIn ? { x: n2.handleIn.x, y: n2.handleIn.y } : p3;
      const split = splitCubicBezier(p0, p1, p2, p3, 0.5);

      newNodes[idx] = {
        ...n1,
        handleOut: { x: roundTenth(split.left.p1.x), y: roundTenth(split.left.p1.y) },
      };
      newNodes[nextIdx] = {
        ...n2,
        handleIn: { x: roundTenth(split.right.p2.x), y: roundTenth(split.right.p2.y) },
      };
      newNode = {
        id: generateId(),
        x: roundTenth(split.left.p3.x),
        y: roundTenth(split.left.p3.y),
        handleIn: { x: roundTenth(split.left.p2.x), y: roundTenth(split.left.p2.y) },
        handleOut: { x: roundTenth(split.right.p1.x), y: roundTenth(split.right.p1.y) },
        type: 'smooth',
      };
    } else {
      newNode = {
        id: generateId(),
        x: roundTenth((n1.x + n2.x) / 2),
        y: roundTenth((n1.y + n2.y) / 2),
        type: 'corner',
      };
    }

    newNodes.splice(idx + 1, 0, newNode);
    const nextSpiroMeta = target.spiroMeta?.enabled
      ? insertSpiroPointAt(target.spiroMeta, target.nodes.length, idx + 1, {
          id: newNode.id,
          x: newNode.x,
          y: newNode.y,
          type: newNode.type === 'corner' ? 'corner' : 'g4',
        })
      : undefined;
    const finalNodes =
      nextSpiroMeta?.enabled && nextSpiroMeta.points.length === newNodes.length
        ? solveSpiroToBezierNodes(nextSpiroMeta.points, target.closed)
        : newNodes;
    const updated = {
      ...target,
      nodes: finalNodes,
      ...(nextSpiroMeta ? { spiroMeta: nextSpiroMeta } : {}),
    };
    const nextContours = liveContours.map((c) => (c.id === target.id ? updated : c));
    onCommitHistory?.();
    contoursRef.current = nextContours;
    onChangeContours(nextContours, { skipHistory: true });
    setSelectedContourIds([target.id]);
    setSelectedNodeIds([newNode.id]);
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
    let anyContourCollapsed = false;
    const updated = liveContours
      .map((c) => {
        const keptIndices: number[] = [];
        const remaining = c.nodes.filter((n, idx) => {
          const keep = !targetIds.includes(n.id);
          if (keep) keptIndices.push(idx);
          return keep;
        });
        // M13: an open contour stays a valid line with 2 nodes; only a
        // closed contour needs 3. Previously an open 3-node contour lost
        // the whole contour when one node was deleted.
        const minNodes = c.closed ? 3 : 2;
        if (remaining.length < minNodes) {
          anyContourCollapsed = true;
          return null;
        }
        if (c.spiroMeta?.enabled && c.spiroMeta.points.length === c.nodes.length) {
          const nextSpiroPoints = keptIndices.map((idx) => c.spiroMeta!.points[idx]);
          return {
            ...c,
            nodes: solveSpiroToBezierNodes(nextSpiroPoints, c.closed),
            spiroMeta: { enabled: true, points: nextSpiroPoints },
          };
        }
        return { ...c, nodes: remaining };
      })
      .filter((c): c is PathContour => c !== null);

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
      let changed = false;
      const updated = liveContours.map((c) => {
        const hasSelected = c.nodes.some((n) => targetIds.includes(n.id));
        if (!hasSelected) return c;

        let contourHandleChanged = false;
        const nudgedNodes = c.nodes.map((n) => {
          if (!targetIds.includes(n.id)) return n;

          // Handle-specific nudge (preserve collinearity for smooth/symmetric nodes)
          if (selectedHandleType === 'handleIn' && n.handleIn) {
            changed = true;
            contourHandleChanged = true;
            const nextHandleIn = {
              x: roundTenth(n.handleIn.x + dx),
              y: roundTenth(n.handleIn.y + dy),
            };
            let nextHandleOut = n.handleOut;
            if ((n.type === 'smooth' || n.type === 'symmetric') && n.handleOut) {
              const hdx = nextHandleIn.x - n.x;
              const hdy = nextHandleIn.y - n.y;
              const lenIn = Math.hypot(hdx, hdy);
              if (lenIn > 0.01) {
                const lenOut =
                  n.type === 'symmetric'
                    ? lenIn
                    : Math.hypot(n.handleOut.x - n.x, n.handleOut.y - n.y);
                const angle = Math.atan2(hdy, hdx);
                nextHandleOut = {
                  x: roundTenth(n.x - Math.cos(angle) * lenOut),
                  y: roundTenth(n.y - Math.sin(angle) * lenOut),
                };
              }
            }
            return {
              ...n,
              handleIn: nextHandleIn,
              handleOut: nextHandleOut,
            };
          }
          if (selectedHandleType === 'handleOut' && n.handleOut) {
            changed = true;
            contourHandleChanged = true;
            const nextHandleOut = {
              x: roundTenth(n.handleOut.x + dx),
              y: roundTenth(n.handleOut.y + dy),
            };
            let nextHandleIn = n.handleIn;
            if ((n.type === 'smooth' || n.type === 'symmetric') && n.handleIn) {
              const hdx = nextHandleOut.x - n.x;
              const hdy = nextHandleOut.y - n.y;
              const lenOut = Math.hypot(hdx, hdy);
              if (lenOut > 0.01) {
                const lenIn =
                  n.type === 'symmetric'
                    ? lenOut
                    : Math.hypot(n.handleIn.x - n.x, n.handleIn.y - n.y);
                const angle = Math.atan2(hdy, hdx);
                nextHandleIn = {
                  x: roundTenth(n.x - Math.cos(angle) * lenIn),
                  y: roundTenth(n.y - Math.sin(angle) * lenIn),
                };
              }
            }
            return {
              ...n,
              handleOut: nextHandleOut,
              handleIn: nextHandleIn,
            };
          }

          if (selectedHandleType === 'handleIn' || selectedHandleType === 'handleOut') {
            return n;
          }

          changed = true;
          // Vertex + attached handles nudge
          return {
            ...n,
            x: Math.round((n.x + dx) * 10) / 10,
            y: Math.round((n.y + dy) * 10) / 10,
            handleIn: n.handleIn
              ? {
                  x: Math.round((n.handleIn.x + dx) * 10) / 10,
                  y: Math.round((n.handleIn.y + dy) * 10) / 10,
                }
              : null,
            handleOut: n.handleOut
              ? {
                  x: Math.round((n.handleOut.x + dx) * 10) / 10,
                  y: Math.round((n.handleOut.y + dy) * 10) / 10,
                }
              : null,
          };
        });

        if (
          c.spiroMeta?.enabled &&
          c.spiroMeta.points.length === nudgedNodes.length &&
          selectedHandleType !== 'handleIn' &&
          selectedHandleType !== 'handleOut'
        ) {
          const nextPoints = c.spiroMeta.points.map((pt, idx) => ({
            ...pt,
            x: nudgedNodes[idx].x,
            y: nudgedNodes[idx].y,
          }));
          return {
            ...c,
            nodes: solveSpiroToBezierNodes(nextPoints, c.closed),
            spiroMeta: { enabled: true, points: nextPoints },
          };
        }

        return {
          ...c,
          ...(contourHandleChanged && c.spiroMeta?.enabled ? { spiroMeta: undefined } : {}),
          nodes: nudgedNodes,
        };
      });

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
      if (!showNodes || toolMode !== 'node') return false;
      if (e && e.button !== 0) return false;
      const liveZoom = zoomRef?.current || getLiveViewport()?.zoom || zoom || 1;
      const safeZoom = Math.max(0.1, liveZoom);
      const nodeHitDist = 18 / safeZoom;

      const liveContours = contoursRef.current || contours;
      const selectedSet = new Set(selectedContourIdsRef.current);
      let bestContourId: string | null = null;
      let bestNodeId: string | null = null;
      let bestDist = nodeHitDist;

      for (let ci = liveContours.length - 1; ci >= 0; ci--) {
        const contour = liveContours[ci];
        if (contour.nodes.length === 0) continue;
        const isContourSelected = selectedSet.has(contour.id);
        if (nodeStyle === 'selected_only' && !isContourSelected) continue;
        const bbox = getContourPrecompute(contour).bbox;
        if (
          pos.x < bbox.minX - nodeHitDist ||
          pos.x > bbox.maxX + nodeHitDist ||
          pos.y < bbox.minY - nodeHitDist ||
          pos.y > bbox.maxY + nodeHitDist
        ) {
          continue;
        }
        for (const node of contour.nodes) {
          const dist = Math.hypot(node.x - pos.x, node.y - pos.y);
          if (dist <= bestDist) {
            bestDist = dist;
            bestContourId = contour.id;
            bestNodeId = node.id;
          }
        }
      }

      if (bestContourId && bestNodeId) {
        handleToggleNodeType(bestContourId, bestNodeId);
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
