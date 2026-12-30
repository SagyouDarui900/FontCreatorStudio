import type { BezierNode, PathContour } from '../../types';
import { generateId } from '../../utils/path/id';
import {
  cycleSpiroPointType,
  getSpiroPointTypeLabel,
  solveSpiroToBezierNodes,
  splitCubicBezier,
} from '../../utils/path/stroke';
import { insertSpiroPointAt } from '../../utils/path/stroke_modules/spiro';

const roundTenth = (v: number) => Math.round(v * 10) / 10;

export function cycleSpiroPointTypeInContours(
  liveContours: PathContour[],
  targetIds: string[],
  contourId?: string
): {
  updated: PathContour[];
  changed: boolean;
  touchedCount: number;
  lastLabel: string;
} {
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

  return { updated, changed, touchedCount, lastLabel };
}

export type AddNodeToSelectedResult =
  | { status: 'none' }
  | { status: 'open_end' }
  | { status: 'ok'; nextContours: PathContour[]; contourId: string; newNodeId: string };

export function addNodeNextToSelectedInContours(
  liveContours: PathContour[],
  selectedNodeId: string | null,
  selectedContourId: string | null
): AddNodeToSelectedResult {
  const target =
    (selectedNodeId
      ? liveContours.find((c) => c.nodes.some((n) => n.id === selectedNodeId))
      : undefined) ??
    (selectedContourId ? liveContours.find((c) => c.id === selectedContourId) : undefined);
  if (!target || target.nodes.length < 2) return { status: 'none' };
  let idx = target.nodes.findIndex((n) => n.id === selectedNodeId);
  if (idx === -1) idx = 0;
  // L8: on an open contour the last node has no following segment, so
  // there is nothing to split. Wrapping to the first node would insert
  // a node across the whole contour.
  if (!target.closed && idx === target.nodes.length - 1) {
    return { status: 'open_end' };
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
  return { status: 'ok', nextContours, contourId: target.id, newNodeId: newNode.id };
}

export function deleteSelectedNodesInContours(
  liveContours: PathContour[],
  targetIds: string[]
): {
  updated: PathContour[];
  anyContourCollapsed: boolean;
} {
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

  return { updated, anyContourCollapsed };
}

export function nudgeSelectedNodesInContours(
  liveContours: PathContour[],
  targetIds: string[],
  selectedHandleType: 'node' | 'handleIn' | 'handleOut' | null,
  dx: number,
  dy: number
): {
  updated: PathContour[];
  changed: boolean;
} {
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

  return { updated, changed };
}
