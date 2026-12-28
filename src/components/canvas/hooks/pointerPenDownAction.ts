import type React from 'react';
import type {
  BezierNode,
  PathContour,
  Point,
  SpiroControlPoint,
  SpiroPointType,
} from '../../../types';
import { generateId, solveSpiroToBezierNodes } from '../../../utils/path';
import {
  PEN_CLOSE_MIN_NODES,
  getPenCloseThreshold,
  getPenReEditThreshold,
} from '../penMouseStore';
import { applyPenDownFeedback } from './pointerPenDown';
import type { PenDragHandleSession } from './usePointerPenHandleDrag';
export type { PenDragHandleSession };

export interface HandlePenToolPointerDownOptions {
  currentContour: PathContour | null;
  pos: Point;
  penPos: Point;
  clientX: number;
  clientY: number;
  pointerType: string;
  shiftKey: boolean;
  zoom: number;
  penMode?: string;
  spiroPointType?: SpiroPointType;
  showTouchLoupe: boolean;
  activePenContourRef: React.MutableRefObject<PathContour | null>;
  penDragHandleSessionRef: React.MutableRefObject<PenDragHandleSession | null>;
  hoverCanvasPosRef: React.MutableRefObject<Point | null>;
  pendingHoverPosRef: React.MutableRefObject<Point | null>;
  setActivePenContour: (contour: PathContour | null) => void;
  setSelectedContourId: (id: string | null) => void;
  setSelectedNodeId: (id: string | null) => void;
  setSelectedHandleType: (type: 'node' | 'handleIn' | 'handleOut' | null) => void;
  setTouchLoupeState: (state: {
    visible: boolean;
    screenX: number;
    screenY: number;
    canvasPos: Point;
  }) => void;
  showCanvasToast: (message: string, subText?: string) => void;
}

/**
 * Execute the pen tool pointerdown decision tree: start a new contour,
 * initiate path closing when clicking the first node, re-edit the last node's
 * handle, append a Spiro control point, or append a standard Bezier node.
 */
export function handlePenToolPointerDown({
  currentContour,
  pos,
  penPos,
  clientX,
  clientY,
  pointerType,
  shiftKey,
  zoom,
  penMode,
  spiroPointType,
  showTouchLoupe,
  activePenContourRef,
  penDragHandleSessionRef,
  hoverCanvasPosRef,
  pendingHoverPosRef,
  setActivePenContour,
  setSelectedContourId,
  setSelectedNodeId,
  setSelectedHandleType,
  setTouchLoupeState,
  showCanvasToast,
}: HandlePenToolPointerDownOptions): void {
  const feedbackBase = {
    clientX,
    clientY,
    pointerType,
    shiftKey,
    penDragHandleSessionRef,
    hoverCanvasPosRef,
    pendingHoverPosRef,
    showTouchLoupe,
    setTouchLoupeState,
  };

  if (!currentContour || currentContour.nodes.length === 0) {
    const firstId = generateId();
    const isSpiro = penMode === 'spiro';
    const firstSpiroType: SpiroPointType = spiroPointType ?? 'g4';
    const firstSpiroPt: SpiroControlPoint = {
      id: firstId,
      x: penPos.x,
      y: penPos.y,
      type: firstSpiroType,
    };
    const firstNode: BezierNode = isSpiro
      ? solveSpiroToBezierNodes([firstSpiroPt], false)[0]
      : {
          id: firstId,
          x: penPos.x,
          y: penPos.y,
          type: 'corner',
        };
    const newContour: PathContour = {
      id: generateId(),
      closed: false,
      nodes: [firstNode],
      ...(isSpiro
        ? {
            spiroMeta: {
              enabled: true,
              points: [firstSpiroPt],
            },
          }
        : {}),
    };
    activePenContourRef.current = newContour;
    setActivePenContour(newContour);
    setSelectedContourId(newContour.id);
    setSelectedNodeId(firstNode.id);
    setSelectedHandleType(null);

    applyPenDownFeedback({
      ...feedbackBase,
      anchorPos: penPos,
      isClosingPath: false,
      session: {
        startPos: penPos,
        nodeId: firstNode.id,
        nodeCountAtStart: 1,
        isDraggingHandle: false,
        lockedHandleIn: null,
      },
    });
    return;
  }

  const firstNode = currentContour.nodes[0];
  const distToStart = Math.min(
    Math.hypot(penPos.x - firstNode.x, penPos.y - firstNode.y),
    Math.hypot(pos.x - firstNode.x, pos.y - firstNode.y)
  );
  const closeThreshold = getPenCloseThreshold(zoom, pointerType);

  if (currentContour.nodes.length >= 2 && distToStart <= closeThreshold) {
    if (currentContour.nodes.length < PEN_CLOSE_MIN_NODES) {
      showCanvasToast('パスを閉じるには3点以上が必要です', '2点のパスのまま続けられます');
      return;
    }
    const startAnchor = { x: firstNode.x, y: firstNode.y };
    setSelectedNodeId(firstNode.id);
    setSelectedHandleType(null);
    applyPenDownFeedback({
      ...feedbackBase,
      anchorPos: startAnchor,
      isClosingPath: true,
      session: {
        startPos: startAnchor,
        nodeId: firstNode.id,
        nodeCountAtStart: currentContour.nodes.length,
        isDraggingHandle: false,
        isClosingPath: true,
        lockedHandleIn: firstNode.handleIn ?? null,
        originalStartNode: firstNode,
      },
    });
    return;
  }

  const lastNode = currentContour.nodes[currentContour.nodes.length - 1];
  const reEditThreshold = getPenReEditThreshold(zoom, pointerType);
  const distToLast = Math.min(
    Math.hypot(penPos.x - lastNode.x, penPos.y - lastNode.y),
    Math.hypot(pos.x - lastNode.x, pos.y - lastNode.y)
  );
  if (distToLast <= reEditThreshold) {
    const lastAnchor = { x: lastNode.x, y: lastNode.y };
    setSelectedNodeId(lastNode.id);
    setSelectedHandleType(null);
    applyPenDownFeedback({
      ...feedbackBase,
      anchorPos: lastAnchor,
      isClosingPath: false,
      session: {
        startPos: lastAnchor,
        nodeId: lastNode.id,
        nodeCountAtStart: currentContour.nodes.length,
        isDraggingHandle: false,
        isReEditingLast: true,
        lockedHandleIn: lastNode.handleIn ?? null,
        hadHandleOutBeforeReEdit: Boolean(lastNode.handleOut),
      },
    });
    return;
  }

  const nextId = generateId();
  const isSpiroActive = penMode === 'spiro' || Boolean(currentContour.spiroMeta?.enabled);
  if (isSpiroActive) {
    const existingPoints: SpiroControlPoint[] =
      currentContour.spiroMeta?.points ??
      currentContour.nodes.map((n) => ({
        id: n.id,
        x: n.x,
        y: n.y,
        type: n.type === 'corner' ? 'corner' : 'g4',
      }));
    const nextSpiroPoints: SpiroControlPoint[] = [
      ...existingPoints,
      {
        id: nextId,
        x: penPos.x,
        y: penPos.y,
        type: spiroPointType ?? 'g4',
      },
    ];
    const solvedNodes = solveSpiroToBezierNodes(nextSpiroPoints, false);
    const updatedContour: PathContour = {
      ...currentContour,
      nodes: solvedNodes,
      spiroMeta: {
        enabled: true,
        points: nextSpiroPoints,
      },
    };
    activePenContourRef.current = updatedContour;
    setActivePenContour(updatedContour);
    setSelectedNodeId(nextId);
    setSelectedHandleType(null);

    applyPenDownFeedback({
      ...feedbackBase,
      anchorPos: penPos,
      isClosingPath: false,
      session: {
        startPos: penPos,
        nodeId: nextId,
        nodeCountAtStart: nextSpiroPoints.length,
        isDraggingHandle: false,
        lockedHandleIn: null,
      },
    });
    return;
  }

  const nextNode: BezierNode = {
    id: nextId,
    x: penPos.x,
    y: penPos.y,
    type: 'corner',
  };
  const updatedContour = {
    ...currentContour,
    nodes: [...currentContour.nodes, nextNode],
  };
  activePenContourRef.current = updatedContour;
  setActivePenContour(updatedContour);
  setSelectedNodeId(nextNode.id);
  setSelectedHandleType(null);

  applyPenDownFeedback({
    ...feedbackBase,
    anchorPos: penPos,
    isClosingPath: false,
    session: {
      startPos: penPos,
      nodeId: nextNode.id,
      nodeCountAtStart: updatedContour.nodes.length,
      isDraggingHandle: false,
      lockedHandleIn: null,
    },
  });
}
