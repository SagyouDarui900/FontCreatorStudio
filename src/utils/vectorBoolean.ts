import type paper from 'paper/dist/paper-core';
import { BezierNode, NodeType, PathContour, Point } from '../types';
import { generateId, getContoursBoundingBox, groupContoursWithHoles, isContourContained } from './pathUtils';
import { getLoadedPaperSync, preloadPaper } from './paperLoader';

// Initialize a shared, isolated PaperScope for headless vector operations
let paperScopeInstance: paper.PaperScope | null = null;

function getPaperScope(): paper.PaperScope | null {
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
 * Convert a single PathContour into a Paper.js Path
 */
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

/**
 * Build a CompoundPath from contours, preserving hole topology (H14):
 * contours contained inside another contour are added as holes
 * (counter-clockwise), exactly like the vector eraser does. Without
 * this, Paper.js nonzero filling treats a hole as solid fill, so a
 * subtraction/intersection through a counter (e.g. "O", "日") would cut
 * or keep the hole area as if it were ink.
 */
function computeContourDepthInGroup(group: PathContour[], targetIdx: number): number {
  const target = group[targetIdx];
  let depth = 0;
  for (let j = 0; j < group.length; j++) {
    if (j !== targetIdx && isContourContained(target, group[j])) {
      depth++;
    }
  }
  return depth;
}

function contoursToCompoundPath(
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
function collectPaperPaths(item: paper.Item): paper.Path[] {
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
 * Helper to build an exact 2D capsule (stadium) shape between two points with radius
 */
function createCapsulePath(
  scope: paper.PaperScope,
  p1: Point,
  p2: Point,
  radius: number
): paper.Path {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.001) {
    return new scope.Path.Circle(new scope.Point(p1.x, p1.y), radius);
  }

  const nx = (-dy / len) * radius;
  const ny = (dx / len) * radius;
  const tx = (dx / len) * radius;
  const ty = (dy / len) * radius;

  const path = new scope.Path();
  path.closed = true;

  // Arc around p1 (start cap)
  const p1Left = new scope.Point(p1.x + nx, p1.y + ny);
  const p1Back = new scope.Point(p1.x - tx, p1.y - ty);
  const p1Right = new scope.Point(p1.x - nx, p1.y - ny);

  // Arc around p2 (end cap)
  const p2Right = new scope.Point(p2.x - nx, p2.y - ny);
  const p2Front = new scope.Point(p2.x + tx, p2.y + ty);
  const p2Left = new scope.Point(p2.x + nx, p2.y + ny);

  path.add(p1Left);
  path.arcTo(p1Back, p1Right);
  path.lineTo(p2Right);
  path.arcTo(p2Front, p2Left);
  path.lineTo(p1Left);

  return path;
}

/**
 * Helper to build a crisp flat-capped rectangle cut blade between two points.
 * Used for straight-line eraser cuts so interior cuts have sharp 90-degree edges.
 */
function createFlatCutRectPath(
  scope: paper.PaperScope,
  p1: Point,
  p2: Point,
  radius: number
): paper.Path {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.001) {
    return new scope.Path.Circle(new scope.Point(p1.x, p1.y), radius);
  }

  const nx = (-dy / len) * radius;
  const ny = (dx / len) * radius;

  const path = new scope.Path();
  path.closed = true;
  path.add(new scope.Point(p1.x + nx, p1.y + ny));
  path.add(new scope.Point(p1.x - nx, p1.y - ny));
  path.add(new scope.Point(p2.x - nx, p2.y - ny));
  path.add(new scope.Point(p2.x + nx, p2.y + ny));
  return path;
}

/**
 * Divide-and-conquer union of multiple Paper.js PathItems to avoid accumulated boolean errors
 */
function unionPaperPathItems(scope: paper.PaperScope, items: paper.PathItem[]): paper.PathItem {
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

/**
 * Build a smooth closed vector ribbon / capsule shape from a sequence of stroke points and a radius.
 * Uses exact segment capsule unions to guarantee zero self-intersections and zero distortion!
 */
export function buildEraserRibbonPath(
  scope: paper.PaperScope,
  strokePoints: Point[],
  radius: number,
  capStyle: 'round' | 'butt' = 'round'
): paper.PathItem {
  if (strokePoints.length === 0) {
    return new scope.Path();
  }

  const rad = Math.max(2, radius);

  // Decimate points to avoid excessive clustering
  const minDist = Math.max(2, rad * 0.3);
  const cleanPts: Point[] = [strokePoints[0]];
  for (let i = 1; i < strokePoints.length; i++) {
    const prev = cleanPts[cleanPts.length - 1];
    const curr = strokePoints[i];
    if (Math.hypot(curr.x - prev.x, curr.y - prev.y) >= minDist) {
      cleanPts.push(curr);
    }
  }
  const lastInputPt = strokePoints[strokePoints.length - 1];
  const lastCleanPt = cleanPts[cleanPts.length - 1];
  if (
    strokePoints.length > 1 &&
    (lastCleanPt !== lastInputPt &&
      Math.hypot(lastInputPt.x - lastCleanPt.x, lastInputPt.y - lastCleanPt.y) > 0.1)
  ) {
    cleanPts.push(lastInputPt);
  }

  if (cleanPts.length === 1) {
    return new scope.Path.Circle(
      new scope.Point(cleanPts[0].x, cleanPts[0].y),
      rad
    );
  }

  if (capStyle === 'butt' && cleanPts.length === 2) {
    return createFlatCutRectPath(scope, cleanPts[0], cleanPts[1], rad);
  }

  const capsules: paper.PathItem[] = [];
  for (let i = 0; i < cleanPts.length - 1; i++) {
    capsules.push(createCapsulePath(scope, cleanPts[i], cleanPts[i + 1], rad));
  }

  return unionPaperPathItems(scope, capsules);
}

/**
 * Check if a point is near a contour bounding box
 */
function isContourNearStroke(contour: PathContour, strokePoints: Point[], radius: number): boolean {
  const bbox = getContoursBoundingBox([contour]);
  const margin = radius + 8;
  const cMinX = bbox.minX - margin;
  const cMaxX = bbox.maxX + margin;
  const cMinY = bbox.minY - margin;
  const cMaxY = bbox.maxY + margin;

  for (let i = 0; i < strokePoints.length; i++) {
    const pt = strokePoints[i];
    if (pt.x >= cMinX && pt.x <= cMaxX && pt.y >= cMinY && pt.y <= cMaxY) {
      return true;
    }
    if (i > 0) {
      const prev = strokePoints[i - 1];
      const sMinX = Math.min(prev.x, pt.x) - margin;
      const sMaxX = Math.max(prev.x, pt.x) + margin;
      const sMinY = Math.min(prev.y, pt.y) - margin;
      const sMaxY = Math.max(prev.y, pt.y) + margin;
      if (sMinX <= bbox.maxX && sMaxX >= bbox.minX && sMinY <= bbox.maxY && sMaxY >= bbox.minY) {
        return true;
      }
    }
  }
  return false;
}

/**
 * High-precision vector eraser: subtracts eraser stroke from closed contours using Paper.js.
 * Preserves topological groups (outer outline + child holes) as CompoundPaths with explicit
 * clockwise/counter-clockwise winding so counter-holes are carved cleanly without inverting
 * into solid artifacts or creating twisted paths!
 */
export function subtractEraserStrokeVector(
  contours: PathContour[],
  strokePoints: Point[],
  radius: number,
  capStyle: 'round' | 'butt' = 'round'
): PathContour[] {
  if (!contours || contours.length === 0 || !strokePoints || strokePoints.length === 0) {
    return contours || [];
  }

  const scope = getPaperScope();
  if (!scope) {
    throw new Error('Paper.js is not loaded yet');
  }

  // Separate contours into open (unsupported for vector subtraction) and closed
  const closedContours: PathContour[] = [];
  const openContours: PathContour[] = [];
  for (const c of contours) {
    if (c.closed && c.nodes && c.nodes.length >= 3) {
      closedContours.push(c);
    } else {
      openContours.push(c);
    }
  }

  if (closedContours.length === 0) {
    return contours;
  }

  // 1. Group ALL closed contours into topological units (parent outer shape + its enclosed holes)
  const allGroups = groupContoursWithHoles(closedContours);

  const untouchedContours: PathContour[] = [...openContours];
  const candidateGroups: PathContour[][] = [];

  for (const group of allGroups) {
    // If ANY contour in the group is touched by the eraser stroke, process the ENTIRE group together!
    const isHit = group.some((c) => isContourNearStroke(c, strokePoints, radius));
    if (isHit) {
      candidateGroups.push(group);
    } else {
      untouchedContours.push(...group);
    }
  }

  if (candidateGroups.length === 0) {
    return contours;
  }

  try {
    const cutter = buildEraserRibbonPath(scope, strokePoints, radius, capStyle);
    const resultingCarvedContours: PathContour[] = [];

    for (const group of candidateGroups) {
      if (group.length === 1) {
        const paperPath = contourToPaperPath(scope, group[0], false);
        let subtracted: paper.PathItem | null = null;
        try {
          subtracted = paperPath.subtract(cutter);
        } catch (subErr) {
          console.warn('Paper.js subtract failed for single contour:', subErr);
        }
        paperPath.remove();

        if (subtracted) {
          const converted = paperItemToContours(subtracted);
          subtracted.remove();
          if (converted.length > 0) {
            resultingCarvedContours.push(...converted);
          } else {
            // Completely erased
          }
        } else {
          // If subtract returned null or threw, keep original contour
          resultingCarvedContours.push(group[0]);
        }
      } else {
        // Compound glyph with holes (e.g. O, A, 日, 国, 回, あ):
        // Outer path is depth 0 (clockwise), odd depths are holes (CCW),
        // even depths >= 2 are nested islands (CW).
        // Any direct child hole whose entire subtree (itself + any nested
        // descendants) does NOT come near the eraser stroke can be excluded
        // from CompoundPath subtraction and restored bit-exact afterwards
        // provided its enclosing outer wall survives subtraction.
        const childContours = group.slice(1);
        const directChildHoles = childContours.filter(
          (child) => !childContours.some((other) => other !== child && isContourContained(child, other))
        );
        const untouchedHoleSubtrees: PathContour[][] = [];
        const excludedContours = new Set<PathContour>();

        for (const directHole of directChildHoles) {
          const descendants = childContours.filter(
            (other) => other !== directHole && isContourContained(other, directHole)
          );
          const subtree = [directHole, ...descendants];
          const subtreeHit = subtree.some((c) => isContourNearStroke(c, strokePoints, radius));
          if (!subtreeHit) {
            untouchedHoleSubtrees.push(subtree);
            for (const c of subtree) {
              excludedContours.add(c);
            }
          }
        }

        const hitChildren = childContours.filter((c) => !excludedContours.has(c));

        if (hitChildren.length === 0 && !isContourNearStroke(group[0], strokePoints, radius)) {
          resultingCarvedContours.push(...group);
          continue;
        }

        const compGroup = [group[0], ...hitChildren];
        const childPaths = compGroup.map((c, index) => {
          const isHole = computeContourDepthInGroup(compGroup, index) % 2 === 1;
          return contourToPaperPath(scope, c, isHole);
        });

        const compPath =
          childPaths.length === 1
            ? childPaths[0]
            : new scope.CompoundPath({
                children: childPaths,
              });

        let subtracted: paper.PathItem | null = null;
        try {
          subtracted = compPath.subtract(cutter);
        } catch (subErr) {
          console.warn('Paper.js subtract failed for compound path:', subErr);
        }
        compPath.remove();

        if (subtracted) {
          const converted = paperItemToContours(subtracted);
          subtracted.remove();
          if (converted.length > 0) {
            resultingCarvedContours.push(...converted);
            for (const subtree of untouchedHoleSubtrees) {
              const rootHole = subtree[0];
              let containingCount = 0;
              for (const resContour of converted) {
                if (isContourContained(rootHole, resContour)) {
                  containingCount++;
                }
              }
              if (containingCount % 2 === 1) {
                resultingCarvedContours.push(...subtree);
              }
            }
          }
        } else {
          // If failed, preserve original group
          resultingCarvedContours.push(...group);
        }
      }
    }

    cutter.remove();

    return [...untouchedContours, ...resultingCarvedContours];
  } catch (err) {
    console.warn('Vector eraser error:', err);
    throw err;
  } finally {
    try {
      scope.project?.clear();
    } catch {
      // ignore
    }
  }
}

/**
 * Options for booleanUnionContoursOrNull / tryBooleanUnionContours.
 *
 * `solidIds`: ids of contours that are solid ink and must never be
 * treated as holes, and must never count as containers when the
 * containment depth of other contours is computed. The brush finalize
 * step passes the id of the newly drawn stroke here: a stroke is ink
 * even when it lies fully inside the solid frame of a glyph (depth 1
 * by plain parity, which would otherwise subtract it), and a counter
 * fully covered by the stroke must not gain a depth of 2 (which would
 * otherwise fill it). Callers that do not pass options keep the
 * previous depth-parity behaviour exactly.
 */
export interface BooleanUnionOptions {
  solidIds?: Set<string>;
}

/** True when two Paper.js items overlap (cross, or one contains the other). */
function paperItemsOverlap(a: paper.PathItem, b: paper.PathItem): boolean {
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
function paperItemContainsItem(outer: paper.PathItem, inner: paper.PathItem): boolean {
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
function isPaperItemEmpty(item: paper.PathItem): boolean {
  // PathItem itself has no `area` in the Paper.js typings; both Path
  // and CompoundPath carry it at runtime.
  return Math.abs((item as paper.Path).area) < 1e-9;
}

/**
 * Subtract solid ink from a hole contour, returning the part of the hole
 * that stays empty. Returns the input `holeItem` itself when no solid
 * overlaps it, a fresh item when part of it was cut away, or null when
 * the hole is fully covered by solid ink. The input item is removed
 * exactly when a fresh item is returned or null is returned; the caller
 * owns the returned item (or the input, when it is returned as-is).
 */
function subtractSolidsFromHole(
  holeItem: paper.PathItem,
  solidItems: paper.PathItem[]
): paper.PathItem | null {
  let current: paper.PathItem = holeItem;
  for (const solid of solidItems) {
    if (!paperItemsOverlap(current, solid)) continue;
    if (paperItemContainsItem(solid, current)) {
      // The whole remaining hole is covered by this solid.
      current.remove();
      return null;
    }
    const next = current.subtract(solid);
    current.remove();
    current = next;
    if (isPaperItemEmpty(current)) {
      current.remove();
      return null;
    }
  }
  return current;
}

/**
 * High-precision vector Boolean Union (Join/Combine paths):
 * Merges overlapping closed contours using exact Bézier curve intersection.
 * Non-overlapping contours are left 100% bit-exact and untouched!
 * Returns null when the operation fails, so the caller can tell failure
 * apart from a successful result.
 */
function booleanUnionContoursOrNull(
  contours: PathContour[],
  options?: BooleanUnionOptions
): PathContour[] | null {
  if (!contours || contours.length === 0) return [];

  const scope = getPaperScope();
  if (!scope) return null;

  try {
    // Separate open and closed contours
    const openContours: PathContour[] = [];
    const closedContours: PathContour[] = [];

    for (const c of contours) {
      if (!c || !c.nodes) continue;
      if (!c.closed || c.nodes.length < 3) {
        openContours.push(c);
      } else {
        closedContours.push(c);
      }
    }

    if (closedContours.length === 0) return contours;

    // Single closed contour case:
    // Check if it has self-intersections (一筆書きストローク交差・自己ループ).
    if (closedContours.length === 1) {
      const single = closedContours[0];
      const paperPath = contourToPaperPath(scope, single);
      const crossings = paperPath.getCrossings(paperPath);

      // If no self-intersections, preserve original bit-exact contour without any alteration
      if (!crossings || crossings.length === 0) {
        paperPath.remove();
        return contours;
      }

      // Self-intersections present!
      // Unite with an empty path in Paper.js to dissolve self-overlapping regions into a solid polygon
      const empty = new scope.Path();
      const resolved = paperPath.unite(empty);
      empty.remove();
      paperPath.remove();

      if (!resolved) return contours;

      const result = paperItemToContours(resolved);
      resolved.remove();

      return [...openContours, ...(result.length > 0 ? result : closedContours)];
    }

    // Multiple closed contours case:
    // Convert to Paper paths
    const paperPaths: paper.Path[] = closedContours.map((c) => contourToPaperPath(scope, c));
    const n = paperPaths.length;
    const solidIds = options?.solidIds;

    // Determine containment depth for each path: the number of other
    // paths that strictly enclose it. A path is a hole exactly when
    // its depth is odd (even-odd / parity rule):
    //   depth 0: outer solid (e.g. the frame of "回")
    //   depth 1: hole cut out of the outer (the counter of "回")
    //   depth 2: island inside the hole (the inner "口" of "回") — solid again
    //   depth 3: hole inside the island — cut out again
    // The old single-layer test marked a path a hole as soon as ANY
    // larger path contained it, so a depth-2 island was subtracted
    // from the united outer and vanished (it lies inside the hole
    // void, so the subtraction was a no-op geometrically and the
    // island was never added back as solid).
    // Crucially: if path i crosses or intersects path j (crossings.length > 0), they are crossing/overlapping
    // strokes, NEVER an isolated hole! Crossing strokes MUST be united together, not subtracted.
    // (A merely touching boundary — e.g. an island sharing an edge
    // with the hole boundary — reports no crossings in Paper.js, so
    // it is still counted as contained; see the touching-island test.)
    // contains[i][j] is true when path j strictly encloses path i.
    const contains: boolean[][] = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
    for (let i = 0; i < n; i++) {
      const pi = paperPaths[i];
      const areaI = Math.abs(pi.area);
      const bI = pi.bounds;
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const pj = paperPaths[j];
        // A caller-marked solid (e.g. a newly drawn brush stroke) never
        // counts as a container: it is ink, not a hole boundary. Without
        // this, a counter fully covered by the stroke would gain a depth
        // of 2 and be united (filled) instead of subtracted.
        if (solidIds !== undefined && solidIds.has(closedContours[j].id)) continue;
        const areaJ = Math.abs(pj.area);
        // Candidate parent must have strictly larger area
        if (areaJ <= areaI * 1.0001) continue;

        // Bounding box of inner must be inside bounding box of outer (with 2px tolerance)
        if (
          bI.left < pj.bounds.left - 2 ||
          bI.right > pj.bounds.right + 2 ||
          bI.top < pj.bounds.top - 2 ||
          bI.bottom > pj.bounds.bottom + 2
        ) {
          continue;
        }

        // Boundary crossing test: if they cross each other, it is an overlapping/intersecting stroke, NOT a hole!
        const crossings = pi.getCrossings(pj);
        if (crossings && crossings.length > 0) {
          continue;
        }

        // Use topology-aware containment (supports concave/C-shaped counters as well as convex ones)
        if (isContourContained(closedContours[i], closedContours[j])) {
          contains[i][j] = true;
        }
      }
    }

    // Parity alone is not enough: the operations must also run in
    // depth order, per containment cluster. Uniting all even-depth
    // paths first would swallow a depth-2 island into its outer
    // (the island lies inside the outer's filled area), and the
    // later hole subtraction would then erase the island's region
    // for good. Instead, within each cluster (one root outer plus
    // everything nested in it) start from the root and alternate
    // subtract / unite as the depth grows: subtract depth-1 holes
    // first, then unite the depth-2 islands back into the emptied
    // hole, then subtract depth-3 holes, and so on. A hole is only
    // subtracted from its own cluster's accumulator, so it cannot
    // cut ink belonging to an overlapping stroke of another cluster.
    // Clusters are united with each other only at the end.
    // When the caller marks some contours as solid ink (solidIds), two
    // extra rules apply inside each cluster: a solid contour is always
    // united, never subtracted, whatever its depth is; and a hole is
    // subtracted only after the solid ink of the cluster has been cut
    // out of it, so a stroke drawn over a counter fills only the part
    // it covers and the rest of the counter stays empty.
    const cleanPaperPath = (p: paper.Path): paper.PathItem => {
      const crossings = p.getCrossings(p);
      if (!crossings || crossings.length === 0) {
        return p;
      }
      const empty = new scope.Path();
      const cleaned = p.unite(empty);
      empty.remove();
      p.remove();
      return cleaned;
    };

    const clusterAccs: paper.PathItem[] = [];
    for (const group of groupContoursWithHoles(closedContours, { solidIds })) {
      const members = group
        .map((c) => closedContours.indexOf(c))
        .filter((idx) => idx >= 0);
      if (members.length === 0) continue;
      const rootIdx = members[0];
      // Depth within this cluster only: a contour nested in an outer
      // of another cluster must not change its role here.
      const clusterDepth = (idx: number): number => {
        let d = 0;
        for (const j of members) {
          if (contains[idx][j]) d += 1;
        }
        // Any non-solid descendant grouped under rootIdx by
        // groupContoursWithHoles must not collapse to depth 0 due to
        // sub-pixel grazing; keep it at depth >= 1 so it is subtracted
        // as a hole rather than united solid.
        if (
          d === 0 &&
          idx !== rootIdx &&
          !(solidIds !== undefined && solidIds.has(closedContours[idx].id))
        ) {
          return 1;
        }
        return d;
      };
      members.sort((a, b) => {
        if (a === rootIdx) return -1;
        if (b === rootIdx) return 1;
        const dd = clusterDepth(a) - clusterDepth(b);
        if (dd !== 0) return dd;
        // Root first; among equal depths, larger area first.
        return Math.abs(paperPaths[b].area) - Math.abs(paperPaths[a].area);
      });

      // Clean all member paths upfront so the hole-reduction below can
      // use the same cleaned solid paths the accumulator loop uses.
      const cleanedItems = new Map<number, paper.PathItem>();
      for (const idx of members) {
        cleanedItems.set(idx, cleanPaperPath(paperPaths[idx]));
      }
      const solidItems = members
        .filter((idx) => solidIds !== undefined && solidIds.has(closedContours[idx].id))
        .map((idx) => cleanedItems.get(idx)!);

      let acc: paper.PathItem | null = null;
      for (const idx of members) {
        const cleaned = cleanedItems.get(idx)!;
        if (!acc) {
          // Depth-0 root of the cluster: the solid to start from.
          acc = cleaned;
        } else if (solidIds !== undefined && solidIds.has(closedContours[idx].id)) {
          // Caller-marked solid ink: always unite, never subtract.
          const next: paper.PathItem = acc.unite(cleaned);
          acc.remove();
          cleaned.remove();
          acc = next;
        } else if (clusterDepth(idx) % 2 === 1) {
          // Hole: subtract only the part not covered by solid ink of
          // this cluster, so a stroke over a counter fills only the
          // part it covers. A fully covered hole is skipped entirely.
          const remainder = subtractSolidsFromHole(cleaned, solidItems);
          if (remainder === null) continue;
          const next: paper.PathItem = acc.subtract(remainder);
          acc.remove();
          remainder.remove();
          acc = next;
        } else {
          const next: paper.PathItem = acc.unite(cleaned);
          acc.remove();
          cleaned.remove();
          acc = next;
        }
      }
      if (acc) clusterAccs.push(acc);
    }

    if (clusterAccs.length === 0) {
      // Fallback: clean all
      for (const p of paperPaths) p.remove();
      return contours;
    }

    const outerAcc = unionPaperPathItems(scope, clusterAccs);

    if (!outerAcc) {
      return contours;
    }

    const unitedContours = paperItemToContours(outerAcc);
    outerAcc.remove();

    return [...openContours, ...(unitedContours.length > 0 ? unitedContours : closedContours)];
  } catch (err) {
    console.error('Boolean union error:', err);
    return null;
  } finally {
    try {
      scope.project?.clear();
    } catch {
      // ignore
    }
  }
}

export interface BooleanOperationResult {
  ok: boolean;
  contours: PathContour[];
  /**
   * True when Paper.js returned the input contours unchanged (same contour
   * objects, same count): no closed contours, no self-intersections, or a
   * failed unite/subtract that bailed out silently. Callers must not treat
   * this as a successful union — the overlaps were not resolved.
   */
  unchanged?: boolean;
}

/**
 * Legacy wrapper: on failure returns the input unchanged, as before.
 * Use tryBooleanUnionContours when the caller needs to know whether
 * the operation succeeded.
 */
export function booleanUnionContours(
  contours: PathContour[],
  options?: BooleanUnionOptions
): PathContour[] {
  return booleanUnionContoursOrNull(contours, options) ?? contours;
}

export function tryBooleanUnionContours(
  contours: PathContour[],
  options?: BooleanUnionOptions
): BooleanOperationResult {
  const result = booleanUnionContoursOrNull(contours, options);
  if (result === null) return { ok: false, contours };
  // Paper.js bail-outs return the input contours themselves (or the same
  // contour objects regrouped). Detect that so callers can fall back to
  // the raster union instead of treating "nothing happened" as success.
  const unchanged =
    result.length === contours.length && result.every((c) => contours.includes(c));
  return { ok: true, contours: result, unchanged };
}

/**
 * High-precision vector Boolean Subtraction (Subtract cutter from subject)
 * Returns null when the operation fails.
 */
function booleanSubtractContoursOrNull(
  subjectContours: PathContour[],
  cutterContours: PathContour[]
): PathContour[] | null {
  if (!subjectContours || subjectContours.length === 0) return [];
  if (!cutterContours || cutterContours.length === 0) return subjectContours;

  const scope = getPaperScope();
  if (!scope) return null;

  try {
    const subjectItem = booleanUnionContoursOrNull(subjectContours);
    const cutterItem = booleanUnionContoursOrNull(cutterContours);
    if (subjectItem === null || cutterItem === null) return null;

    const paperSubject = contoursToCompoundPath(scope, subjectItem);
    const paperCutter = contoursToCompoundPath(scope, cutterItem);

    const result = paperSubject.subtract(paperCutter);
    paperSubject.remove();
    paperCutter.remove();

    const contours = paperItemToContours(result);
    if (result) result.remove();

    return contours;
  } catch (err) {
    console.error('Boolean subtract error:', err);
    return null;
  } finally {
    try {
      scope.project?.clear();
    } catch {
      // ignore
    }
  }
}

/**
 * Legacy wrapper: on failure returns the subject unchanged, as before.
 * Use tryBooleanSubtractContours when the caller needs to know whether
 * the operation succeeded.
 */
export function booleanSubtractContours(
  subjectContours: PathContour[],
  cutterContours: PathContour[]
): PathContour[] {
  return booleanSubtractContoursOrNull(subjectContours, cutterContours) ?? subjectContours;
}

export function tryBooleanSubtractContours(
  subjectContours: PathContour[],
  cutterContours: PathContour[]
): BooleanOperationResult {
  const result = booleanSubtractContoursOrNull(subjectContours, cutterContours);
  return result === null ? { ok: false, contours: subjectContours } : { ok: true, contours: result };
}

/**
 * High-precision vector Boolean Intersection (Keep only overlapping region)
 * Returns null when the operation fails. An empty array means the
 * operation succeeded but the contours do not overlap.
 */
function booleanIntersectContoursOrNull(
  subjectContours: PathContour[],
  cutterContours: PathContour[]
): PathContour[] | null {
  if (!subjectContours || subjectContours.length === 0 || !cutterContours || cutterContours.length === 0) {
    return [];
  }

  const scope = getPaperScope();
  if (!scope) return null;

  try {
    const paperSubject = contoursToCompoundPath(scope, subjectContours);
    const paperCutter = contoursToCompoundPath(scope, cutterContours);

    const result = paperSubject.intersect(paperCutter);
    paperSubject.remove();
    paperCutter.remove();

    const contours = paperItemToContours(result);
    if (result) result.remove();

    return contours;
  } catch (err) {
    console.error('Boolean intersect error:', err);
    return null;
  } finally {
    try {
      scope.project?.clear();
    } catch {
      // ignore
    }
  }
}

/**
 * Legacy wrapper: on failure returns an empty array, as before.
 * Use tryBooleanIntersectContours when the caller needs to know whether
 * the operation succeeded.
 */
export function booleanIntersectContours(
  subjectContours: PathContour[],
  cutterContours: PathContour[]
): PathContour[] {
  return booleanIntersectContoursOrNull(subjectContours, cutterContours) ?? [];
}

export function tryBooleanIntersectContours(
  subjectContours: PathContour[],
  cutterContours: PathContour[]
): BooleanOperationResult {
  const result = booleanIntersectContoursOrNull(subjectContours, cutterContours);
  return result === null ? { ok: false, contours: [] } : { ok: true, contours: result };
}

/**
 * High-precision vector Boolean Exclude (XOR: keep non-overlapping regions only)
 * Returns null when the operation fails.
 */
function booleanExcludeContoursOrNull(
  subjectContours: PathContour[],
  cutterContours: PathContour[]
): PathContour[] | null {
  if (!subjectContours || subjectContours.length === 0) return cutterContours || [];
  if (!cutterContours || cutterContours.length === 0) return subjectContours;

  const scope = getPaperScope();
  if (!scope) return null;

  try {
    const subjectItem = booleanUnionContoursOrNull(subjectContours);
    const cutterItem = booleanUnionContoursOrNull(cutterContours);
    if (subjectItem === null || cutterItem === null) return null;

    const paperSubject = contoursToCompoundPath(scope, subjectItem);
    const paperCutter = contoursToCompoundPath(scope, cutterItem);

    const result = paperSubject.exclude(paperCutter);
    paperSubject.remove();
    paperCutter.remove();

    const contours = paperItemToContours(result);
    if (result) result.remove();

    return contours;
  } catch (err) {
    console.error('Boolean exclude error:', err);
    return null;
  } finally {
    try {
      scope.project?.clear();
    } catch {
      // ignore
    }
  }
}

export function booleanExcludeContours(
  subjectContours: PathContour[],
  cutterContours: PathContour[]
): PathContour[] {
  return booleanExcludeContoursOrNull(subjectContours, cutterContours) ?? subjectContours;
}

export function tryBooleanExcludeContours(
  subjectContours: PathContour[],
  cutterContours: PathContour[]
): BooleanOperationResult {
  const result = booleanExcludeContoursOrNull(subjectContours, cutterContours);
  return result === null ? { ok: false, contours: subjectContours } : { ok: true, contours: result };
}

export type ContourBooleanOp = 'union' | 'subtract' | 'intersect' | 'exclude';

/**
 * Unified entry point for applying a boolean operation across a selection of contours.
 */
export function applyContourBooleanOp(
  op: ContourBooleanOp,
  selectedContours: PathContour[]
): BooleanOperationResult {
  if (!selectedContours || selectedContours.length === 0) {
    return { ok: false, contours: [] };
  }
  if (op === 'union') {
    return tryBooleanUnionContours(selectedContours);
  }
  if (selectedContours.length < 2) {
    return { ok: false, contours: selectedContours };
  }
  const base = [selectedContours[0]];
  const cutters = selectedContours.slice(1);
  switch (op) {
    case 'subtract':
      return tryBooleanSubtractContours(base, cutters);
    case 'intersect':
      return tryBooleanIntersectContours(base, cutters);
    case 'exclude':
      return tryBooleanExcludeContours(base, cutters);
  }
}

