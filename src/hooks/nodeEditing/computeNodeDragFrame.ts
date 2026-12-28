import type React from 'react';
import type {
  BezierNode,
  CustomGuideline,
  GridSettings,
  PathContour,
  Point,
  SnapGuideLine,
} from '../../types';
import { solveSpiroToBezierNodes } from '../../utils/path/stroke';
import { getSnapThreshold, snapSinglePoint, type SnapTargetCache } from '../../utils/snap';
import { getLiveViewport } from '../../components/canvas/viewportStore';

export interface NodeDragSession {
  contourId: string;
  nodeId: string;
  selectedNodeIds?: string[];
  handleType: 'node' | 'handleIn' | 'handleOut';
  startPos: Point;
  initialNode: BezierNode;
  initialContour: PathContour;
  initialContoursById?: Record<string, PathContour>;
  hasCommittedHistory?: boolean;
}

export interface NodeDragMoveInput {
  pos: Point;
  shiftKey: boolean;
  altKey: boolean;
  pointerType: string;
  clientX: number;
  clientY: number;
}

export interface ComputeNodeDragFrameParams {
  move: NodeDragMoveInput;
  activeSession: NodeDragSession;
  currentContours: PathContour[];
  selectedNodeIds: string[];
  gridSettings: GridSettings;
  zoom: number;
  zoomRef?: React.RefObject<number>;
  snapThresholdPx?: number;
  snapMetrics: Parameters<typeof snapSinglePoint>[2];
  customGuidelines?: CustomGuideline[];
  snapTargetCache: SnapTargetCache;
  showTouchLoupe: boolean;
  hasSetActiveSnapGuides: boolean;
  pendingLoupeStateRef: React.MutableRefObject<{
    visible: boolean;
    screenX: number;
    screenY: number;
    canvasPos: Point | null;
  } | null>;
  pendingSnapGuidesRef: React.MutableRefObject<SnapGuideLine[] | null>;
  baselineNodeMapsCacheRef: React.MutableRefObject<{
    session: NodeDragSession | null;
    maps: Map<string, Map<string, BezierNode>>;
  }>;
  contoursRef: React.MutableRefObject<PathContour[]>;
  pendingContoursRef: React.MutableRefObject<PathContour[] | null>;
}

const roundTenth = (v: number) => Math.round(v * 10) / 10;

function computeDraggedHandleNode(
  node: BezierNode,
  side: 'handleOut' | 'handleIn',
  roundedHandlePos: Point,
  activeSession: NodeDragSession,
  shiftKey: boolean,
  altKey: boolean
): BezierNode {
  const opposite: 'handleIn' | 'handleOut' = side === 'handleOut' ? 'handleIn' : 'handleOut';
  const baselineNode =
    activeSession?.initialNode?.id === node.id ? activeSession.initialNode : node;
  let nextHandle = roundedHandlePos;

  if (shiftKey) {
    const sdx = nextHandle.x - node.x;
    const sdy = nextHandle.y - node.y;
    const dist = Math.hypot(sdx, sdy);
    if (dist > 0.01) {
      const snapAngle = Math.round(Math.atan2(sdy, sdx) / (Math.PI / 4)) * (Math.PI / 4);
      nextHandle = {
        x: roundTenth(node.x + Math.cos(snapAngle) * dist),
        y: roundTenth(node.y + Math.sin(snapAngle) * dist),
      };
    }
  }

  if (altKey) {
    return {
      ...node,
      [side]: nextHandle,
      type: 'corner' as const,
    };
  }

  const effectiveType = baselineNode.type;
  if (effectiveType === 'smooth' || effectiveType === 'symmetric') {
    const hdx = nextHandle.x - node.x;
    const hdy = nextHandle.y - node.y;
    const lenPrimary = Math.hypot(hdx, hdy);
    let oppHandle = node[opposite];
    if (lenPrimary > 0.01 && oppHandle) {
      const refOpp = baselineNode[opposite] ?? oppHandle;
      const lenOpp =
        effectiveType === 'symmetric'
          ? lenPrimary
          : Math.hypot(refOpp.x - baselineNode.x, refOpp.y - baselineNode.y);
      const angle = Math.atan2(hdy, hdx);
      oppHandle = {
        x: roundTenth(node.x - Math.cos(angle) * lenOpp),
        y: roundTenth(node.y - Math.sin(angle) * lenOpp),
      };
    }
    return {
      ...node,
      type: effectiveType,
      [side]: nextHandle,
      [opposite]: oppHandle,
    };
  }

  return {
    ...node,
    [side]: nextHandle,
  };
}

/**
 * Compute and buffer one frame of node or handle dragging into refs without
 * triggering React state updates until the RAF flush.
 */
export function computeNodeDragFrameAction({
  move,
  activeSession,
  currentContours,
  selectedNodeIds,
  gridSettings,
  zoom,
  zoomRef,
  snapThresholdPx,
  snapMetrics,
  customGuidelines,
  snapTargetCache,
  showTouchLoupe,
  hasSetActiveSnapGuides,
  pendingLoupeStateRef,
  pendingSnapGuidesRef,
  baselineNodeMapsCacheRef,
  contoursRef,
  pendingContoursRef,
}: ComputeNodeDragFrameParams): void {
  const { pos, shiftKey, altKey, pointerType, clientX, clientY } = move;
  const activeContourId = activeSession.contourId;
  const activeNodeId = activeSession.nodeId;
  const activeHandleType = activeSession.handleType;
  const sessionNodeIds = activeSession.selectedNodeIds;
  if (sessionNodeIds && sessionNodeIds.length === 0) return;

  const multiNodeIds =
    sessionNodeIds && sessionNodeIds.length > 0 && sessionNodeIds.includes(activeNodeId)
      ? sessionNodeIds
      : selectedNodeIds.length > 0 && selectedNodeIds.includes(activeNodeId)
      ? selectedNodeIds
      : [activeNodeId];
  const multiNodeIdSet = new Set(multiNodeIds);

  let snapPos = pos;
  let nextSnapGuides: SnapGuideLine[] | null = null;
  if (
    activeHandleType === 'node' &&
    !altKey &&
    (Boolean(gridSettings.snapToGuides) || Boolean(gridSettings.snapToGrid))
  ) {
    const otherContours: PathContour[] = [];
    let activeContour: PathContour | undefined;
    for (const c of currentContours) {
      if (c.id === activeContourId) {
        activeContour = c;
      } else {
        otherContours.push(c);
      }
    }
    const currentContourNodes = activeContour ? activeContour.nodes : undefined;
    const liveZoom = zoomRef?.current || getLiveViewport()?.zoom || zoom || 1;
    const snapThreshold = getSnapThreshold(liveZoom, snapThresholdPx);
    const snapResult = snapSinglePoint(
      pos,
      otherContours,
      snapMetrics,
      customGuidelines,
      snapThreshold,
      gridSettings,
      currentContourNodes,
      activeNodeId,
      snapTargetCache
    );
    snapPos = snapResult.point;
    nextSnapGuides = snapResult.activeGuides;
  } else if (activeHandleType === 'node') {
    nextSnapGuides = [];
  }

  if (showTouchLoupe && pointerType === 'touch') {
    pendingLoupeStateRef.current = {
      visible: true,
      screenX: clientX,
      screenY: clientY,
      canvasPos: snapPos,
    };
  }
  if (nextSnapGuides !== null && hasSetActiveSnapGuides) {
    pendingSnapGuidesRef.current = nextSnapGuides;
  }

  // Compute total displacement from initialNode so multi-frame drags
  // never accumulate rounding drift across nodes or handles.
  let totalDx = 0;
  let totalDy = 0;
  if (activeSession?.initialNode) {
    totalDx = snapPos.x - activeSession.initialNode.x;
    totalDy = snapPos.y - activeSession.initialNode.y;
  } else {
    let primaryNode: BezierNode | undefined;
    for (const c of currentContours) {
      const found = c.nodes.find((n) => n.id === activeNodeId);
      if (found) {
        primaryNode = found;
        break;
      }
    }
    totalDx = primaryNode ? snapPos.x - primaryNode.x : 0;
    totalDy = primaryNode ? snapPos.y - primaryNode.y : 0;
  }

  if (baselineNodeMapsCacheRef.current.session !== activeSession) {
    baselineNodeMapsCacheRef.current = { session: activeSession, maps: new Map() };
  }
  const sessionBaselineMaps = baselineNodeMapsCacheRef.current.maps;
  const roundedHandlePos = { x: roundTenth(pos.x), y: roundTenth(pos.y) };

  const updatedContours = currentContours.map((contour: PathContour) => {
    if (activeHandleType !== 'node' && contour.id !== activeContourId) return contour;
    const hasMatchingNodes = contour.nodes.some((n) => multiNodeIdSet.has(n.id));
    if (activeHandleType === 'node' && !hasMatchingNodes) return contour;

    let baselineByNodeId: Map<string, BezierNode> | null = null;
    if (activeHandleType === 'node') {
      baselineByNodeId = sessionBaselineMaps.get(contour.id) ?? null;
      if (!baselineByNodeId) {
        const baselineContour =
          activeSession?.initialContoursById?.[contour.id] ??
          (contour.id === activeSession?.initialContour.id ? activeSession.initialContour : contour);
        baselineByNodeId = new Map(baselineContour.nodes.map((bn) => [bn.id, bn]));
        sessionBaselineMaps.set(contour.id, baselineByNodeId);
      }
    }

    const movedNodes = contour.nodes.map((node: BezierNode) => {
      if (activeHandleType === 'node') {
        if (!multiNodeIdSet.has(node.id)) return node;
        const baseNode = baselineByNodeId?.get(node.id) ?? node;
        return {
          ...node,
          x: roundTenth(baseNode.x + totalDx),
          y: roundTenth(baseNode.y + totalDy),
          handleIn: baseNode.handleIn
            ? {
                x: roundTenth(baseNode.handleIn.x + totalDx),
                y: roundTenth(baseNode.handleIn.y + totalDy),
              }
            : null,
          handleOut: baseNode.handleOut
            ? {
                x: roundTenth(baseNode.handleOut.x + totalDx),
                y: roundTenth(baseNode.handleOut.y + totalDy),
              }
            : null,
        };
      }
      if (node.id === activeNodeId && (activeHandleType === 'handleOut' || activeHandleType === 'handleIn')) {
        return computeDraggedHandleNode(
          node,
          activeHandleType,
          roundedHandlePos,
          activeSession,
          shiftKey,
          altKey
        );
      }
      return node;
    });

    if (
      activeHandleType === 'node' &&
      contour.spiroMeta?.enabled &&
      contour.spiroMeta.points.length === movedNodes.length
    ) {
      const updatedSpiroPoints = contour.spiroMeta.points.map((pt, idx) => ({
        ...pt,
        x: movedNodes[idx].x,
        y: movedNodes[idx].y,
      }));
      return {
        ...contour,
        nodes: solveSpiroToBezierNodes(updatedSpiroPoints, contour.closed),
        spiroMeta: {
          enabled: true,
          points: updatedSpiroPoints,
        },
      };
    }

    if (
      activeHandleType !== 'node' &&
      contour.spiroMeta?.enabled &&
      contour.id === activeContourId
    ) {
      return {
        ...contour,
        spiroMeta: undefined,
        nodes: movedNodes,
      };
    }

    return {
      ...contour,
      nodes: movedNodes,
    };
  });

  contoursRef.current = updatedContours;
  pendingContoursRef.current = updatedContours;
}
