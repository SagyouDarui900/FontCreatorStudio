import type paper from 'paper/dist/paper-core';
import { PathContour, Point } from '../types';
import { getContoursBoundingBox, groupContoursWithHoles, isContourContained } from './pathUtils';
import {
  computeContourDepthInGroup,
  contourToPaperPath,
  getPaperScope,
  paperItemToContours,
  unionPaperPathItems,
} from './vectorBooleanPaperBridge';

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
    lastCleanPt !== lastInputPt &&
    Math.hypot(lastInputPt.x - lastCleanPt.x, lastInputPt.y - lastCleanPt.y) > 0.1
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
