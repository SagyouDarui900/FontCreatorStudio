import type paper from 'paper/dist/paper-core';
import { BezierNode, NodeType, PathContour, Point } from '../types';
import { generateId, groupContoursWithHoles, isContourContained } from './pathUtils';
import { getLoadedPaperSync, preloadPaper } from './paperLoader';

// Initialize a shared, isolated PaperScope for headless vector operations
let paperScopeInstance: paper.PaperScope | null = null;

export function getPaperScope(): paper.PaperScope | null {
  const paperMod = getLoadedPaperSync();
  if (!paperMod) {
    preloadPaper();
    return null;
  }
  if (!paperScopeInstance) {
    paperScopeInstance = new paperMod.PaperScope();
    if (typeof document !== 'undefined') {
      // The canvas only exists so PaperScope has a view to set up; no
      // drawing ever happens on it and boolean ops are pure path
      // geometry, so 1x1 is enough. (A 3000x3000 canvas used to be
      // allocated here, wasting ~36MB of backing store.)
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      paperScopeInstance.setup(canvas);
    }
  }
  if (!paperScopeInstance.project) {
    paperScopeInstance.setup([1, 1]);
  }
  paperScopeInstance.activate();
  return paperScopeInstance;
}

/**
 * Sanitize bezier nodes from Paper.js to prevent wild runaway handles, spikes, and distortions.
 */
export function sanitizeContourNodes(nodes: BezierNode[], closed: boolean): BezierNode[] {
  if (!nodes || nodes.length < 2) return nodes || [];

  // Step 1: Merge redundant micro-distance adjacent nodes (< 0.5px)
  const deduped: BezierNode[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const curr = nodes[i];
    if (deduped.length === 0) {
      deduped.push({ ...curr });
      continue;
    }
    const prev = deduped[deduped.length - 1];
    const dist = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    if (dist < 0.5) {
      // Merge: retain outgoing handle of curr if exists, or incoming of prev
      if (curr.handleOut) {
        prev.handleOut = curr.handleOut;
      }
      prev.type = curr.type;
    } else {
      deduped.push({ ...curr });
    }
  }

  // Check end-to-start wrap if closed
  if (closed && deduped.length > 2) {
    const first = deduped[0];
    const last = deduped[deduped.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) < 0.5) {
      if (last.handleIn) first.handleIn = last.handleIn;
      deduped.pop();
    }
  }

  if (deduped.length < 2) return deduped;

  const N = deduped.length;
  const result: BezierNode[] = [];

  // Step 2: Clamp runaway handle vectors (anti-wild-loop guard)
  for (let i = 0; i < N; i++) {
    const node = { ...deduped[i] };
    // L8: on an open contour the end nodes have only one real neighbour.
    // Wrapping to the opposite end would clamp their handles against a
    // segment that does not exist, so reuse the single adjacent segment.
    const prevNode = closed
      ? deduped[(i - 1 + N) % N]
      : deduped[i - 1] ?? deduped[Math.min(i + 1, N - 1)];
    const nextNode = closed
      ? deduped[(i + 1) % N]
      : deduped[i + 1] ?? deduped[Math.max(i - 1, 0)];

    const dPrev = Math.hypot(node.x - prevNode.x, node.y - prevNode.y);
    const dNext = Math.hypot(node.x - nextNode.x, node.y - nextNode.y);

    // Max handle distance allowed: proportional to segment length, capped to prevent runaway loops
    const maxInLen = Math.max(12, dPrev * 1.5);
    const maxOutLen = Math.max(12, dNext * 1.5);

    if (node.handleIn) {
      const hInDist = Math.hypot(node.handleIn.x - node.x, node.handleIn.y - node.y);
      if (hInDist < 0.05) {
        node.handleIn = null;
      } else if (hInDist > maxInLen) {
        const ratio = maxInLen / hInDist;
        node.handleIn = {
          x: Math.round((node.x + (node.handleIn.x - node.x) * ratio) * 100) / 100,
          y: Math.round((node.y + (node.handleIn.y - node.y) * ratio) * 100) / 100,
        };
      }
    }

    if (node.handleOut) {
      const hOutDist = Math.hypot(node.handleOut.x - node.x, node.handleOut.y - node.y);
      if (hOutDist < 0.05) {
        node.handleOut = null;
      } else if (hOutDist > maxOutLen) {
        const ratio = maxOutLen / hOutDist;
        node.handleOut = {
          x: Math.round((node.x + (node.handleOut.x - node.x) * ratio) * 100) / 100,
          y: Math.round((node.y + (node.handleOut.y - node.y) * ratio) * 100) / 100,
        };
      }
    }

    result.push(node);
  }

  return result;
}

/**
 * Convert a single PathContour into a Paper.js Path with explicit clockwise orientation
 */
export function contourToPaperPath(
  scope: paper.PaperScope,
  contour: PathContour,
  isHole: boolean = false
): paper.Path {
  const path = new scope.Path();
  path.closed = contour.closed;

  for (const node of contour.nodes) {
    const pt = new scope.Point(node.x, node.y);
    const inPt = node.handleIn
      ? new scope.Point(node.handleIn.x - node.x, node.handleIn.y - node.y)
      : new scope.Point(0, 0);
    const outPt = node.handleOut
      ? new scope.Point(node.handleOut.x - node.x, node.handleOut.y - node.y)
      : new scope.Point(0, 0);

    path.add(new scope.Segment(pt, inPt, outPt));
  }

  if (contour.closed && path.segments.length >= 3) {
    // In Paper.js CompoundPath: outer path must be clockwise, inner holes counter-clockwise
    if (isHole) {
      if (path.clockwise) path.reverse();
    } else {
      if (!path.clockwise) path.reverse();
    }
  }

  return path;
}

export function computeContourDepthInGroup(group: PathContour[], targetIdx: number): number {
  const target = group[targetIdx];
  let depth = 0;
  for (let j = 0; j < group.length; j++) {
    if (j !== targetIdx && isContourContained(target, group[j])) {
      depth++;
    }
  }
  return depth;
}

/**
 * Build a CompoundPath from contours, preserving hole topology (H14):
 * contours contained inside another contour are added as holes
 * (counter-clockwise), exactly like the vector eraser does. Without
 * this, Paper.js nonzero filling treats a hole as solid fill, so a
 * subtraction/intersection through a counter (e.g. "O", "日") would cut
 * or keep the hole area as if it were ink.
 */
export function contoursToCompoundPath(
  scope: paper.PaperScope,
  contours: PathContour[]
): paper.CompoundPath {
  const compound = new scope.CompoundPath({});
  const closedContours = contours.filter((c) => c.closed && c.nodes && c.nodes.length >= 3);
  const openContours = contours.filter((c) => !(c.closed && c.nodes && c.nodes.length >= 3));
  for (const group of groupContoursWithHoles(closedContours)) {
    group.forEach((contour, index) => {
      const isHole = computeContourDepthInGroup(group, index) % 2 === 1;
      compound.addChild(contourToPaperPath(scope, contour, isHole));
    });
  }
  for (const contour of openContours) {
    compound.addChild(contourToPaperPath(scope, contour, false));
  }
  return compound;
}

/**
 * Recursively collect all paper.Path elements from an Item / CompoundPath / Group
 */
export function collectPaperPaths(item: paper.Item): paper.Path[] {
  const result: paper.Path[] = [];
  if (!item) return result;

  // Check if it's a direct Path
  if ('segments' in item && Array.isArray((item as paper.Path).segments)) {
    result.push(item as paper.Path);
    return result;
  }

  // Check if it has children (CompoundPath or Group)
  if (item.children && Array.isArray(item.children)) {
    for (const child of item.children) {
      result.push(...collectPaperPaths(child));
    }
  }

  return result;
}

/**
 * Convert any Paper.js Item (Path, CompoundPath, Group) back to PathContour[]
 * with rigorous handle clamping, micro-sliver filtering, and node stabilization.
 */
export function paperItemToContours(item: paper.Item | null): PathContour[] {
  if (!item) return [];

  const rawPaths = collectPaperPaths(item);
  const contours: PathContour[] = [];

  for (const p of rawPaths) {
    if (!p.segments || p.segments.length < 2) continue;

    // Filter out degenerate zero-area micro-loops and slivers
    if (p.closed) {
      const area = Math.abs(p.area);
      const perimeter = p.length;
      const bounds = p.bounds;
      if (area < 6.0 || perimeter < 12.0 || bounds.width < 1.0 || bounds.height < 1.0) {
        continue;
      }
    }

    const rawNodes: BezierNode[] = [];
    for (let i = 0; i < p.segments.length; i++) {
      const seg = p.segments[i];
      const x = Math.round(seg.point.x * 100) / 100;
      const y = Math.round(seg.point.y * 100) / 100;

      let handleIn: Point | null = null;
      let handleOut: Point | null = null;

      if (seg.handleIn && (Math.abs(seg.handleIn.x) > 0.05 || Math.abs(seg.handleIn.y) > 0.05)) {
        handleIn = {
          x: Math.round((seg.point.x + seg.handleIn.x) * 100) / 100,
          y: Math.round((seg.point.y + seg.handleIn.y) * 100) / 100,
        };
      }

      if (seg.handleOut && (Math.abs(seg.handleOut.x) > 0.05 || Math.abs(seg.handleOut.y) > 0.05)) {
        handleOut = {
          x: Math.round((seg.point.x + seg.handleOut.x) * 100) / 100,
          y: Math.round((seg.point.y + seg.handleOut.y) * 100) / 100,
        };
      }

      let nodeType: NodeType = 'corner';
      if (handleIn && handleOut) {
        const dIn = Math.hypot(handleIn.x - x, handleIn.y - y);
        const dOut = Math.hypot(handleOut.x - x, handleOut.y - y);
        if (dIn > 0.1 && dOut > 0.1) {
          const dot =
            (handleIn.x - x) * (handleOut.x - x) + (handleIn.y - y) * (handleOut.y - y);
          const cosAngle = dot / (dIn * dOut);
          if (cosAngle < -0.995) {
            nodeType = Math.abs(dIn - dOut) < 0.25 ? 'symmetric' : 'smooth';
          }
        }
      }

      rawNodes.push({
        id: generateId(),
        x,
        y,
        handleIn,
        handleOut,
        type: nodeType,
      });
    }

    const sanitizedNodes = sanitizeContourNodes(rawNodes, p.closed);

    if (sanitizedNodes.length >= 2) {
      contours.push({
        id: generateId(),
        nodes: sanitizedNodes,
        closed: p.closed,
      });
    }
  }

  return contours;
}

/**
 * Divide-and-conquer union of multiple Paper.js PathItems to avoid accumulated boolean errors
 */
export function unionPaperPathItems(scope: paper.PaperScope, items: paper.PathItem[]): paper.PathItem {
  if (items.length === 0) return new scope.Path();
  if (items.length === 1) return items[0];

  let currentLevel = items;
  while (currentLevel.length > 1) {
    const nextLevel: paper.PathItem[] = [];
    for (let i = 0; i < currentLevel.length; i += 2) {
      if (i + 1 < currentLevel.length) {
        try {
          const united = currentLevel[i].unite(currentLevel[i + 1]);
          currentLevel[i].remove();
          currentLevel[i + 1].remove();
          nextLevel.push(united);
        } catch {
          nextLevel.push(currentLevel[i]);
          currentLevel[i + 1].remove();
        }
      } else {
        nextLevel.push(currentLevel[i]);
      }
    }
    currentLevel = nextLevel;
  }
  return currentLevel[0];
}

/** True when two Paper.js items overlap (cross, or one contains the other). */
export function paperItemsOverlap(a: paper.PathItem, b: paper.PathItem): boolean {
  const ab = a.bounds;
  const bb = b.bounds;
  if (ab.right < bb.left || ab.left > bb.right || ab.bottom < bb.top || ab.top > bb.bottom) {
    return false;
  }
  const crossings = a.getCrossings(b);
  if (crossings && crossings.length > 0) return true;
  return a.contains(bb.center) || b.contains(ab.center);
}

/** True when `outer` strictly contains `inner` (zero margin slop, no crossings). */
export function paperItemContainsItem(outer: paper.PathItem, inner: paper.PathItem): boolean {
  const ob = outer.bounds;
  const ib = inner.bounds;
  if (
    ib.left < ob.left - 1e-4 ||
    ib.right > ob.right + 1e-4 ||
    ib.top < ob.top - 1e-4 ||
    ib.bottom > ob.bottom + 1e-4
  ) {
    return false;
  }
  const crossings = outer.getCrossings(inner);
  if (crossings && crossings.length > 0) return false;
  if (!outer.contains(ib.center)) return false;
  const innerPaths = collectPaperPaths(inner);
  for (const p of innerPaths) {
    for (const seg of p.segments) {
      if (!outer.contains(seg.point)) {
        const nearest = outer.getNearestLocation(seg.point);
        if (!nearest || nearest.distance > 1e-3) {
          return false;
        }
      }
    }
  }
  return true;
}

/** True when a Paper.js item carries no filled area (empty result of a subtraction). */
export function isPaperItemEmpty(item: paper.PathItem): boolean {
  // PathItem itself has no `area` in the Paper.js typings; both Path
  // and CompoundPath carry it at runtime.
  return Math.abs((item as paper.Path).area) < 1e-9;
}
