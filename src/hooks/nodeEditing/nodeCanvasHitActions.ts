import type React from 'react';
import type { BezierNode, PathContour, Point, ToolMode } from '../../types';
import { insertNodeOnContourAtPoint } from '../../utils/path/stroke';
import { getContourPrecompute } from '../../utils/path/bounds';
import { getLiveViewport } from '../../components/canvas/viewportStore';
import type { NodeDragSession } from './computeNodeDragFrame';

export function buildInitialContoursMap(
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

export interface NodePointerDownActionParams {
  pos: Point;
  e: React.PointerEvent;
  hitOptions?: { skipDeselectOnMiss?: boolean };
  toolMode: ToolMode;
  showNodes: boolean;
  zoom: number;
  zoomRef?: React.MutableRefObject<number>;
  contours: PathContour[];
  contoursRef: React.MutableRefObject<PathContour[]>;
  selectedContourIdsRef: React.MutableRefObject<string[]>;
  selectedNodeIds: string[];
  nodeStyle: 'full' | 'clean' | 'selected_only';
  isGlyphLocked: boolean;
  hasCommittedDragHistoryRef: React.MutableRefObject<boolean>;
  nodeDragSessionRef: React.MutableRefObject<NodeDragSession | null>;
  setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedContourId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedNodeIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedHandleType: React.Dispatch<React.SetStateAction<'node' | 'handleIn' | 'handleOut' | null>>;
  showCanvasToast: (message: string, subText?: string) => void;
}

export function nodePointerDownOnCanvasAction({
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
}: NodePointerDownActionParams): boolean {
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
}

export interface InsertNodeOnContourActionParams {
  e: React.PointerEvent;
  contour: PathContour;
  toolMode: ToolMode;
  showNodes: boolean;
  isGlyphLocked: boolean;
  zoom: number;
  zoomRef?: React.MutableRefObject<number>;
  contours: PathContour[];
  contoursRef: React.MutableRefObject<PathContour[]>;
  selectedContourIdsRef: React.MutableRefObject<string[]>;
  hasCommittedDragHistoryRef: React.MutableRefObject<boolean>;
  nodeDragSessionRef: React.MutableRefObject<NodeDragSession | null>;
  screenToCanvas: (clientX: number, clientY: number) => Point;
  registerChildPointerDown?: (e: React.PointerEvent) => boolean;
  onCommitHistory?: () => void;
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  setSelectedContourId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedNodeId: React.Dispatch<React.SetStateAction<string | null>>;
  setSelectedNodeIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedHandleType: React.Dispatch<React.SetStateAction<'node' | 'handleIn' | 'handleOut' | null>>;
  showCanvasToast: (message: string, subText?: string) => void;
}

export function insertNodeOnContourAction({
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
}: InsertNodeOnContourActionParams): boolean {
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
}

export function findDoubleClickedNode(params: {
  pos: Point;
  showNodes: boolean;
  toolMode: ToolMode;
  e?: React.MouseEvent;
  zoom: number;
  zoomRef?: React.MutableRefObject<number>;
  contours: PathContour[];
  contoursRef: React.MutableRefObject<PathContour[]>;
  selectedContourIdsRef: React.MutableRefObject<string[]>;
  nodeStyle: 'full' | 'clean' | 'selected_only';
}): { contourId: string; nodeId: string } | null {
  const {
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
  } = params;
  if (!showNodes || toolMode !== 'node') return null;
  if (e && e.button !== 0) return null;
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

  return bestContourId && bestNodeId ? { contourId: bestContourId, nodeId: bestNodeId } : null;
}
