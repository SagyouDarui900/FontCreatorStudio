import { PathContour, Point } from '../../types';
import { subtractEraserStrokeVector } from '../vectorBoolean';
import { isPointNearContour, isContourContained, distToSegment } from './bounds';
import {
  ERASER_MAX_CANVAS_AREA,
  ERASER_MAX_CANVAS_EDGE,
  computeEraserBitmapScale,
  subtractEraserFromClosedContours,
  subtractEraserStrokeFromClosedContours,
} from './eraserBitmapCarve';
import { sliceOpenContourWithEraser } from './eraserOpenSlice';

export {
  ERASER_MAX_CANVAS_EDGE,
  ERASER_MAX_CANVAS_AREA,
  computeEraserBitmapScale,
  subtractEraserStrokeFromClosedContours,
  subtractEraserFromClosedContours,
  sliceOpenContourWithEraser,
};

/**
 * Erase / carve a full stroke of points across contours (for 'cut' mode on mouse up or sweep)
 */
export function subtractEraserStrokeFromContours(
  contours: PathContour[],
  strokePoints: Point[],
  radius: number,
  capStyle: 'round' | 'butt' = 'round'
): PathContour[] {
  if (!contours || contours.length === 0 || !strokePoints || strokePoints.length === 0) {
    return contours || [];
  }

  const hitClosedContours: PathContour[] = [];
  const nonHitContours: PathContour[] = [];
  const hitOpenContours: PathContour[] = [];

  for (const contour of contours) {
    let hit = false;
    for (let i = 0; i < strokePoints.length; i++) {
      const pt = strokePoints[i];
      const prev = i > 0 ? strokePoints[i - 1] : null;
      if (isPointNearContour(pt, contour, radius, prev)) {
        hit = true;
        break;
      }
    }

    if (!hit) {
      nonHitContours.push(contour);
      continue;
    }

    if (contour.closed) {
      hitClosedContours.push(contour);
    } else {
      hitOpenContours.push(contour);
    }
  }

  if (hitClosedContours.length === 0 && hitOpenContours.length === 0) {
    return contours;
  }

  let newClosed: PathContour[] = [];
  if (hitClosedContours.length > 0) {
    try {
      newClosed = subtractEraserStrokeVector(hitClosedContours, strokePoints, radius, capStyle);
    } catch (err) {
      console.warn('Vector eraser subtraction encountered an error, falling back to bitmap carve:', err);
      newClosed = subtractEraserStrokeFromClosedContours(hitClosedContours, strokePoints, radius, capStyle);
    }
  }

  let currentOpen = hitOpenContours;
  for (let i = 0; i < strokePoints.length; i++) {
    const pt = strokePoints[i];
    const prev = i > 0 ? strokePoints[i - 1] : null;
    const nextOpen: PathContour[] = [];
    for (const openC of currentOpen) {
      nextOpen.push(...sliceOpenContourWithEraser(openC, pt, radius, prev));
    }
    currentOpen = nextOpen;
  }

  return [...nonHitContours, ...newClosed, ...currentOpen];
}

/**
 * Erase contours at a given canvas point with specified radius and eraser mode.
 * - 'stroke': Deletes any contour that intersects with the eraser radius.
 *   Uses topological grouping so outer outlines and all counter-holes (e.g. O, A, 日, 国, あ)
 *   are erased together without leaving solid orphan hole artifacts!
 * - 'cut': Cuts/splits contours by carving out eraser areas from closed shapes (Boolean difference)
 *   or slicing open paths at eraser boundaries into separate segments.
 * - 'node': Removes individual anchor nodes falling within the eraser circle.
 */
export function eraseContoursAtPoint(
  contours: PathContour[],
  point: Point,
  radius: number,
  mode: 'all' | 'stroke' | 'cut' | 'node' = 'stroke',
  prevPoint?: Point | null
): PathContour[] {
  if (!contours || contours.length === 0) return [];

  if (mode === 'all') {
    return [];
  }

  if (mode === 'cut') {
    const strokePts = prevPoint ? [prevPoint, point] : [point];
    return subtractEraserStrokeFromContours(contours, strokePts, radius);
  }

  if (mode === 'stroke') {
    let hasChanged = false;
    const erasedIds = new Set<string>();

    // 1. Direct hit test on each individual contour
    for (const contour of contours) {
      if (isPointNearContour(point, contour, radius, prevPoint)) {
        erasedIds.add(contour.id);
        hasChanged = true;
      }
    }

    if (!hasChanged) {
      return contours;
    }

    // 2. When an even-depth outer contour is erased, remove only its direct
    // depth-1 counter-holes (so orphan holes don't invert to solid ink) while
    // preserving nested depth-2+ islands (e.g. inner 口 inside 回) and their holes.
    const closedContours = contours.filter((c) => c.closed);
    const getDepth = (target: PathContour): number => {
      let d = 0;
      for (const container of closedContours) {
        if (container.id !== target.id && isContourContained(target, container)) {
          d++;
        }
      }
      return d;
    };
    const depthCache = new Map<string, number>();
    const cachedDepth = (c: PathContour): number => {
      let d = depthCache.get(c.id);
      if (d === undefined) {
        d = getDepth(c);
        depthCache.set(c.id, d);
      }
      return d;
    };

    const cascadeDeleteIds = new Set<string>();
    for (const contour of contours) {
      if (!erasedIds.has(contour.id) || !contour.closed) continue;
      const parentDepth = cachedDepth(contour);
      if (parentDepth % 2 !== 0) continue; // Only outer solids own counter-holes
      for (const other of contours) {
        if (
          erasedIds.has(other.id) ||
          cascadeDeleteIds.has(other.id) ||
          !other.closed ||
          other.id === contour.id
        ) {
          continue;
        }
        if (cachedDepth(other) === parentDepth + 1 && isContourContained(other, contour)) {
          cascadeDeleteIds.add(other.id);
        }
      }
    }
    for (const id of cascadeDeleteIds) {
      erasedIds.add(id);
    }

    return contours.filter((c) => !erasedIds.has(c.id));
  }

  if (mode === 'node') {
    let hasChanged = false;
    const result: PathContour[] = [];

    for (const contour of contours) {
      const remainingNodes = contour.nodes.filter(
        (n) => distToSegment(n, prevPoint || point, point) > radius
      );
      if (remainingNodes.length !== contour.nodes.length) {
        hasChanged = true;
        const minNodes = contour.closed ? 3 : 2;
        if (remainingNodes.length >= minNodes) {
          result.push({
            ...contour,
            spiroMeta: undefined,
            nodes: remainingNodes,
          });
        }
      } else {
        result.push(contour);
      }
    }

    if (!hasChanged) {
      return contours;
    }
    return result;
  }

  return contours;
}
