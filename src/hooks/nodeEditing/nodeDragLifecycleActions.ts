import React from 'react';
import { BezierNode, PathContour, Point, SnapGuideLine, ToolMode } from '../../types';
import { type NodeDragSession } from './computeNodeDragFrame';
import { buildInitialContoursMap } from './nodeCanvasHitActions';
import {
  areSnapGuidesEqual,
  type PendingDragMovePayload,
  type TouchLoupeState,
} from './nodeEditingTypes';

export interface StartNodeOrHandleDragParams {
  e: React.PointerEvent;
  contour: PathContour;
  node: BezierNode;
  handleType: 'node' | 'handleIn' | 'handleOut';
  registerChildPointerDown?: (e: React.PointerEvent) => boolean;
  screenToCanvas: (clientX: number, clientY: number) => Point;
  selectedNodeIds: string[];
  contours: PathContour[];
  contoursRef: React.MutableRefObject<PathContour[]>;
  isGlyphLocked: boolean;
  showCanvasToast: (message: string, subText?: string) => void;
  setSelectedContourIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedNodeIds: React.Dispatch<React.SetStateAction<string[]>>;
  setSelectedHandleType: React.Dispatch<React.SetStateAction<'node' | 'handleIn' | 'handleOut' | null>>;
  hasCommittedDragHistoryRef: React.MutableRefObject<boolean>;
  nodeDragSessionRef: React.MutableRefObject<NodeDragSession | null>;
}

export function startNodeOrHandleDragAction({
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
}: StartNodeOrHandleDragParams): void {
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
}

export interface HandleNodeDragMoveParams {
  e: React.PointerEvent;
  pos: Point;
  isGlyphLocked: boolean;
  nodeDragSessionRef: React.MutableRefObject<NodeDragSession | null>;
  nodeDragRafRef: React.MutableRefObject<number | null>;
  pendingDragMoveRef: React.MutableRefObject<PendingDragMovePayload | null>;
  pendingLoupeStateRef: React.MutableRefObject<TouchLoupeState | null>;
  pendingSnapGuidesRef: React.MutableRefObject<SnapGuideLine[] | null>;
  pendingContoursRef: React.MutableRefObject<PathContour[] | null>;
  hasCommittedDragHistoryRef: React.MutableRefObject<boolean>;
  computeNodeDragFrame: (move: PendingDragMovePayload, activeSession: NodeDragSession) => void;
  setTouchLoupeState: React.Dispatch<React.SetStateAction<TouchLoupeState>>;
  setActiveSnapGuides?: React.Dispatch<React.SetStateAction<SnapGuideLine[]>>;
  onCommitHistory?: () => void;
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
}

export function handleNodeDragMoveAction({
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
}: HandleNodeDragMoveParams): boolean {
  if (isGlyphLocked) return false;
  const activeSession = nodeDragSessionRef.current;
  if (!activeSession) return false;

  // H6: without a pressed mouse button, a move must not drag the node.
  if (e.pointerType === 'mouse' && typeof e.buttons === 'number' && (e.buttons & 1) === 0) {
    return false;
  }

  const movePayload: PendingDragMovePayload = {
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
}

export interface HandleNodeDragEndParams {
  toolMode: ToolMode;
  nodeDragSessionRef: React.MutableRefObject<NodeDragSession | null>;
  nodeDragRafRef: React.MutableRefObject<number | null>;
  pendingDragMoveRef: React.MutableRefObject<PendingDragMovePayload | null>;
  pendingLoupeStateRef: React.MutableRefObject<TouchLoupeState | null>;
  pendingSnapGuidesRef: React.MutableRefObject<SnapGuideLine[] | null>;
  pendingContoursRef: React.MutableRefObject<PathContour[] | null>;
  hasCommittedDragHistoryRef: React.MutableRefObject<boolean>;
  computeNodeDragFrame: (move: PendingDragMovePayload, activeSession: NodeDragSession) => void;
  onCommitHistory?: () => void;
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  setSelectedHandleType: React.Dispatch<React.SetStateAction<'node' | 'handleIn' | 'handleOut' | null>>;
  setActiveSnapGuides?: React.Dispatch<React.SetStateAction<SnapGuideLine[]>>;
}

export function handleNodeDragEndAction({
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
}: HandleNodeDragEndParams): boolean {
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
}

export interface HandleNodeDragCancelParams {
  contours: PathContour[];
  contoursRef: React.MutableRefObject<PathContour[]>;
  nodeDragSessionRef: React.MutableRefObject<NodeDragSession | null>;
  nodeDragRafRef: React.MutableRefObject<number | null>;
  pendingDragMoveRef: React.MutableRefObject<PendingDragMovePayload | null>;
  pendingLoupeStateRef: React.MutableRefObject<TouchLoupeState | null>;
  pendingSnapGuidesRef: React.MutableRefObject<SnapGuideLine[] | null>;
  pendingContoursRef: React.MutableRefObject<PathContour[] | null>;
  hasCommittedDragHistoryRef: React.MutableRefObject<boolean>;
  onChangeContours: (contours: PathContour[], options?: { skipHistory?: boolean }) => void;
  onDiscardLastHistory?: (initialContours: PathContour[]) => void;
  setSelectedHandleType: React.Dispatch<React.SetStateAction<'node' | 'handleIn' | 'handleOut' | null>>;
  setActiveSnapGuides?: React.Dispatch<React.SetStateAction<SnapGuideLine[]>>;
}

export function handleNodeDragCancelAction({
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
}: HandleNodeDragCancelParams): boolean {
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
}
