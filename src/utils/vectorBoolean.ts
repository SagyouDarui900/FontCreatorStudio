import { PathContour } from '../types';
import {
  contoursToCompoundPath,
  getPaperScope,
  paperItemToContours,
} from './vectorBooleanPaperBridge';
import {
  booleanUnionContoursOrNull,
  type BooleanUnionOptions,
} from './vectorBooleanUnion';

export {
  sanitizeContourNodes,
  contourToPaperPath,
  paperItemToContours,
} from './vectorBooleanPaperBridge';

export {
  buildEraserRibbonPath,
  subtractEraserStrokeVector,
} from './vectorBooleanEraser';

export type { BooleanUnionOptions };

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
