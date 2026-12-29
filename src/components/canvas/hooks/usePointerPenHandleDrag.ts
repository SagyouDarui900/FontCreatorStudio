import { useCallback, useRef } from 'react';
import type { BezierNode, PathContour, Point } from '../../../types';
import {
  PEN_CLOSE_MIN_NODES,
  resetPenInteractionMeta,
  setPenInteractionMeta,
} from '../penMouseStore';

export interface PenDragHandleSession {
  startPos: Point;
  nodeId: string;
  nodeCountAtStart?: number;
  isDraggingHandle: boolean;
  isHandleCollapsed?: boolean;
  hasBrokenHandleSymmetry?: boolean;
  isClosingPath?: boolean;
  isReEditingLast?: boolean;
  lockedHandleIn?: Point | null;
  originalStartNode?: BezierNode;
  hadHandleOutBeforeReEdit?: boolean;
  preContourSnapshot?: PathContour | null;
}

export interface PendingPenHandleMove {
  pos: Point;
  shiftKey: boolean;
  altKey: boolean;
  pointerType: string;
  clientX: number;
  clientY: number;
}

interface UsePointerPenHandleDragOptions {
  activePenContour: PathContour | null;
  penMode?: string;
  showTouchLoupe: boolean;
  zoomRef: React.MutableRefObject<number>;
  setActivePenContour: (contour: PathContour | null) => void;
  setSelectedHandleType: (handleType: 'handleIn' | 'handleOut' | null) => void;
  setTouchLoupeState: (state: {
    visible: boolean;
    screenX: number;
    screenY: number;
    canvasPos: Point;
  }) => void;
}

/**
 * Pure helper computing the updated contour nodes when pulling a pen Bezier handle.
 * Extracted from useCanvasPointerDispatcher for clarity and isolated unit testing.
 */
export function computeUpdatedPenHandleNodes(
  nodes: BezierNode[],
  session: PenDragHandleSession,
  move: Pick<PendingPenHandleMove, 'pos' | 'shiftKey' | 'altKey'>,
  zoom: number
): { nodes: BezierNode[]; selectedHandle: 'handleIn' | 'handleOut' | null } | null {
  let dx = move.pos.x - session.startPos.x;
  let dy = move.pos.y - session.startPos.y;
  const dist = Math.hypot(dx, dy);

  // 3px drag threshold in screen pixels (3 / zoom)
  const threshold = 3 / Math.max(0.1, zoom);
  if (dist < threshold) {
    if (!session.isDraggingHandle) return null;
    if (session.isHandleCollapsed) return null;
    session.isHandleCollapsed = true;
    const retractedNodes = nodes.map((node) => {
      if (node.id !== session.nodeId) return node;
      if (session.isClosingPath) {
        return {
          ...node,
          type: session.originalStartNode?.type ?? ('corner' as const),
          handleIn: session.originalStartNode?.handleIn ?? null,
          handleOut: session.originalStartNode?.handleOut ?? null,
        };
      }
      if (session.isReEditingLast) {
        return {
          ...node,
          type: 'corner' as const,
          handleOut: null,
          handleIn: session.lockedHandleIn ?? null,
        };
      }
      const keepBrokenIn = Boolean(session.hasBrokenHandleSymmetry && session.lockedHandleIn);
      return {
        ...node,
        type: 'corner' as const,
        handleOut: null,
        handleIn: keepBrokenIn ? (session.lockedHandleIn ?? null) : null,
      };
    });
    return {
      nodes: retractedNodes,
      selectedHandle: null,
    };
  }

  session.isDraggingHandle = true;
  session.isHandleCollapsed = false;

  // Shift key: 45° angle snapping for handle pull
  if (move.shiftKey) {
    const angle = Math.atan2(dy, dx);
    const snappedAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
    dx = dist * Math.cos(snappedAngle);
    dy = dist * Math.sin(snappedAngle);
  }

  const handleOut: Point = {
    x: Number((session.startPos.x + dx).toFixed(2)),
    y: Number((session.startPos.y + dy).toFixed(2)),
  };

  const oppositeHandle: Point = {
    x: Number((session.startPos.x - dx).toFixed(2)),
    y: Number((session.startPos.y - dy).toFixed(2)),
  };

  const isAlt = move.altKey;

  const updatedNodes = nodes.map((node) => {
    if (node.id !== session.nodeId) return node;

    if (session.isClosingPath) {
      return {
        ...node,
        type: isAlt ? ('corner' as const) : ('smooth' as const),
        handleIn: oppositeHandle,
        handleOut: isAlt ? (session.originalStartNode?.handleOut ?? null) : handleOut,
      };
    }

    if (session.isReEditingLast) {
      return {
        ...node,
        // Preserving lockedHandleIn protects the incoming segment while pulling handleOut,
        // so the vertex has independent tangents (or only one outgoing handle) and is a corner cusp.
        type: 'corner' as const,
        handleOut,
        handleIn: session.lockedHandleIn ?? null,
      };
    }

    if (isAlt && session.lockedHandleIn) {
      session.hasBrokenHandleSymmetry = true;
    } else if (!isAlt) {
      session.hasBrokenHandleSymmetry = false;
      session.lockedHandleIn = oppositeHandle;
    }
    return {
      ...node,
      type: isAlt ? ('corner' as const) : ('smooth' as const),
      handleOut,
      handleIn: isAlt ? (session.lockedHandleIn ?? null) : oppositeHandle,
    };
  });

  return {
    nodes: updatedNodes,
    selectedHandle: session.isClosingPath ? 'handleIn' : 'handleOut',
  };
}

/**
 * Encapsulates pen tool Bezier handle-pull session state and rAF batching.
 */
export function usePointerPenHandleDrag({
  activePenContour,
  penMode,
  showTouchLoupe,
  zoomRef,
  setActivePenContour,
  setSelectedHandleType,
  setTouchLoupeState,
}: UsePointerPenHandleDragOptions) {
  const penDragHandleSessionRef = useRef<PenDragHandleSession | null>(null);
  const penSnapGuidesActiveRef = useRef<boolean>(false);
  const activePenContourRef = useRef<PathContour | null>(activePenContour);
  activePenContourRef.current = activePenContour;

  const pendingPenHandleMoveRef = useRef<PendingPenHandleMove | null>(null);
  const penHandleMoveRafRef = useRef<number | null>(null);

  const applyPenHandleMove = useCallback(
    (move: PendingPenHandleMove) => {
      const currentContour = activePenContourRef.current;
      const session = penDragHandleSessionRef.current;
      if (!session || !currentContour) return;
      const isSessionStale =
        (session.nodeCountAtStart !== undefined &&
          currentContour.nodes.length !== session.nodeCountAtStart) ||
        !currentContour.nodes.some((n) => n.id === session.nodeId) ||
        (session.isClosingPath && currentContour.nodes.length < PEN_CLOSE_MIN_NODES);
      if (isSessionStale) {
        penDragHandleSessionRef.current = null;
        resetPenInteractionMeta();
        return;
      }

      if (showTouchLoupe && move.pointerType === 'touch') {
        setTouchLoupeState({
          visible: true,
          screenX: move.clientX,
          screenY: move.clientY,
          canvasPos: move.pos,
        });
      }
      if (penMode === 'corner' || penMode === 'spiro') {
        return;
      }

      const result = computeUpdatedPenHandleNodes(
        currentContour.nodes,
        session,
        move,
        zoomRef.current
      );
      if (!result) return;

      const isDraggingOut = !session.isHandleCollapsed;
      setPenInteractionMeta({
        isDraggingHandle: isDraggingOut,
        isClosingPath: Boolean(session.isClosingPath),
        pointerType: move.pointerType || 'mouse',
        isShiftLocked: move.shiftKey,
      });

      const updatedContour: PathContour = {
        ...currentContour,
        ...(currentContour.spiroMeta?.enabled ? { spiroMeta: undefined } : {}),
        nodes: result.nodes,
      };
      activePenContourRef.current = updatedContour;
      setActivePenContour(updatedContour);
      setSelectedHandleType(result.selectedHandle);
    },
    [penMode, setActivePenContour, setSelectedHandleType, setTouchLoupeState, showTouchLoupe, zoomRef]
  );

  const flushPendingPenHandleMove = useCallback(() => {
    if (penHandleMoveRafRef.current !== null) {
      cancelAnimationFrame(penHandleMoveRafRef.current);
      penHandleMoveRafRef.current = null;
    }
    const pending = pendingPenHandleMoveRef.current;
    pendingPenHandleMoveRef.current = null;
    if (pending) {
      applyPenHandleMove(pending);
    }
  }, [applyPenHandleMove]);

  const cancelPendingPenHandleMove = useCallback(() => {
    if (penHandleMoveRafRef.current !== null) {
      cancelAnimationFrame(penHandleMoveRafRef.current);
      penHandleMoveRafRef.current = null;
    }
    pendingPenHandleMoveRef.current = null;
  }, []);

  return {
    penDragHandleSessionRef,
    penSnapGuidesActiveRef,
    activePenContourRef,
    pendingPenHandleMoveRef,
    penHandleMoveRafRef,
    applyPenHandleMove,
    flushPendingPenHandleMove,
    cancelPendingPenHandleMove,
  };
}
