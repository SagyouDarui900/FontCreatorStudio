import type { PathContour, Point } from '../../types';
import { generateId } from './id';
import { getContoursBoundingBox, reverseContour } from './bounds';
import { duplicateSpiroMeta, transformSpiroMeta } from './stroke_modules/spiro';
import { transformContours } from './transformCore';

/**
 * Rotate multiple contours around their shared bounding box center or custom anchor.
 */
export function rotateMultipleContours(
  contours: PathContour[],
  angleDeg: number,
  customCx?: number,
  customCy?: number
): PathContour[] {
  const bbox = getContoursBoundingBox(contours);
  const cx = customCx !== undefined ? customCx : bbox.centerX;
  const cy = customCy !== undefined ? customCy : bbox.centerY;

  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const rotPoint = (p: Point) => {
    const rx = p.x - cx;
    const ry = p.y - cy;
    return {
      x: Math.round(cx + rx * cos - ry * sin),
      y: Math.round(cy + rx * sin + ry * cos),
    };
  };

  return contours.map((contour) => ({
    ...contour,
    nodes: contour.nodes.map((n) => ({
      ...n,
      ...rotPoint({ x: n.x, y: n.y }),
      handleIn: n.handleIn ? rotPoint(n.handleIn) : null,
      handleOut: n.handleOut ? rotPoint(n.handleOut) : null,
    })),
    ...(contour.spiroMeta?.enabled
      ? { spiroMeta: transformSpiroMeta(contour.spiroMeta, rotPoint) }
      : {}),
  }));
}

/**
 * Scale multiple contours relative to their shared bounding box center or anchor.
 */
export function scaleMultipleContours(
  contours: PathContour[],
  scaleX: number,
  scaleY: number,
  originX?: number,
  originY?: number
): PathContour[] {
  const bbox = getContoursBoundingBox(contours);
  const ox = originX !== undefined ? originX : bbox.centerX;
  const oy = originY !== undefined ? originY : bbox.centerY;

  const scalePoint = (p: Point) => ({
    x: Math.round(ox + (p.x - ox) * scaleX),
    y: Math.round(oy + (p.y - oy) * scaleY),
  });

  return contours.map((contour) => ({
    ...contour,
    nodes: contour.nodes.map((n) => ({
      ...n,
      ...scalePoint({ x: n.x, y: n.y }),
      handleIn: n.handleIn ? scalePoint(n.handleIn) : null,
      handleOut: n.handleOut ? scalePoint(n.handleOut) : null,
    })),
    ...(contour.spiroMeta?.enabled
      ? { spiroMeta: transformSpiroMeta(contour.spiroMeta, scalePoint) }
      : {}),
  }));
}

/**
 * Flip multiple contours horizontally around their collective center.
 */
export function flipMultipleContoursH(contours: PathContour[], customCx?: number): PathContour[] {
  const bbox = getContoursBoundingBox(contours);
  const cx = customCx !== undefined ? customCx : bbox.centerX;
  const flipped = transformContours(contours, (p) => ({
    x: 2 * cx - p.x,
    y: p.y,
  }));
  // Mirroring flips polygon orientation (winding). Reverse to preserve original winding!
  return flipped.map(reverseContour);
}

/**
 * Flip multiple contours vertically around their collective center.
 */
export function flipMultipleContoursV(contours: PathContour[], customCy?: number): PathContour[] {
  const bbox = getContoursBoundingBox(contours);
  const cy = customCy !== undefined ? customCy : bbox.centerY;
  const flipped = transformContours(contours, (p) => ({
    x: p.x,
    y: 2 * cy - p.y,
  }));
  // Mirroring flips polygon orientation (winding). Reverse to preserve original winding!
  return flipped.map(reverseContour);
}

/**
 * Duplicate an array of contours with offset.
 */
export function duplicateMultipleContours(
  contours: PathContour[],
  offsetX: number = 30,
  offsetY: number = 30
): PathContour[] {
  return contours.map((c) => {
    const newNodes = c.nodes.map((n) => ({
      ...n,
      id: generateId(),
      x: n.x + offsetX,
      y: n.y + offsetY,
      handleIn: n.handleIn ? { x: n.handleIn.x + offsetX, y: n.handleIn.y + offsetY } : null,
      handleOut: n.handleOut ? { x: n.handleOut.x + offsetX, y: n.handleOut.y + offsetY } : null,
    }));
    return {
      ...c,
      id: generateId(),
      nodes: newNodes,
      ...(c.spiroMeta?.enabled
        ? { spiroMeta: duplicateSpiroMeta(c.spiroMeta, newNodes, offsetX, offsetY) }
        : {}),
    };
  });
}

/**
 * Resolve a valid positive UPM value, falling back to 1000 when omitted or invalid.
 */
export function resolveValidUpm(unitsPerEm?: number): number {
  return typeof unitsPerEm === 'number' && Number.isFinite(unitsPerEm) && unitsPerEm > 0
    ? unitsPerEm
    : 1000;
}

/**
 * Scale contours proportionally from one EM coordinate space to another (e.g. 1000 <-> 2048).
 */
export function scaleContoursBetweenUpm(
  contours: PathContour[],
  fromUpm?: number,
  toUpm?: number
): PathContour[] {
  if (!contours || contours.length === 0) return contours;
  const from = resolveValidUpm(fromUpm);
  const to = resolveValidUpm(toUpm);
  if (from === to) {
    return contours.map((c) => ({
      ...c,
      nodes: c.nodes.map((n) => ({
        ...n,
        handleIn: n.handleIn ? { ...n.handleIn } : null,
        handleOut: n.handleOut ? { ...n.handleOut } : null,
      })),
      ...(c.spiroMeta
        ? {
            spiroMeta: {
              ...c.spiroMeta,
              points: c.spiroMeta.points?.map((pt) => ({ ...pt })),
            },
          }
        : {}),
    }));
  }
  const factor = to / from;
  return transformContours(contours, (p) => ({
    x: p.x * factor,
    y: p.y * factor,
  }));
}
