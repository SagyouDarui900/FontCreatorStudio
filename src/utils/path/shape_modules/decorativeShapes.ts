import { PathContour } from "../../../types";
import { generateId } from "../id";
import { reverseContour } from "../bounds";
import { slantSingleContour } from "../transform";
import {
  createEllipseContour,
  createRectContour,
  createRoundedRectContour,
} from "./basicShapes";

/**
 * Create a Semicircle / 半円 contour
 */
export function createSemicircleContour(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  direction: 'top' | 'bottom' | 'left' | 'right' = 'top'
): PathContour {
  const kappa = 0.5522847498;
  const ox = rx * kappa;
  const oy = ry * kappa;

  if (direction === 'top') {
    return {
      id: generateId(),
      closed: true,
      nodes: [
        { id: generateId(), x: cx - rx, y: cy, type: 'corner' },
        {
          id: generateId(),
          x: cx,
          y: cy - ry,
          handleIn: { x: cx - ox, y: cy - ry },
          handleOut: { x: cx + ox, y: cy - ry },
          type: 'smooth',
        },
        { id: generateId(), x: cx + rx, y: cy, type: 'corner' },
      ],
    };
  } else if (direction === 'bottom') {
    return {
      id: generateId(),
      closed: true,
      nodes: [
        { id: generateId(), x: cx + rx, y: cy, type: 'corner' },
        {
          id: generateId(),
          x: cx,
          y: cy + ry,
          handleIn: { x: cx + ox, y: cy + ry },
          handleOut: { x: cx - ox, y: cy + ry },
          type: 'smooth',
        },
        { id: generateId(), x: cx - rx, y: cy, type: 'corner' },
      ],
    };
  } else if (direction === 'right') {
    return {
      id: generateId(),
      closed: true,
      nodes: [
        { id: generateId(), x: cx, y: cy - ry, type: 'corner' },
        {
          id: generateId(),
          x: cx + rx,
          y: cy,
          handleIn: { x: cx + rx, y: cy - oy },
          handleOut: { x: cx + rx, y: cy + oy },
          type: 'smooth',
        },
        { id: generateId(), x: cx, y: cy + ry, type: 'corner' },
      ],
    };
  } else {
    return {
      id: generateId(),
      closed: true,
      nodes: [
        { id: generateId(), x: cx, y: cy + ry, type: 'corner' },
        {
          id: generateId(),
          x: cx - rx,
          y: cy,
          handleIn: { x: cx - rx, y: cy + oy },
          handleOut: { x: cx - rx, y: cy - oy },
          type: 'smooth',
        },
        { id: generateId(), x: cx, y: cy - ry, type: 'corner' },
      ],
    };
  }
}

/**
 * Create a Ring / ドーナツ型 (2 concentric ellipses with opposite winding so nonzero & evenodd both stay hollow)
 */
export function createRingContours(
  cx: number,
  cy: number,
  outerRx: number,
  innerRx: number,
  outerRy: number = outerRx,
  innerRy: number = innerRx
): PathContour[] {
  const safeOuterRx = Math.max(4, Math.abs(outerRx));
  const safeOuterRy = Math.max(4, Math.abs(outerRy));
  const safeInnerRx = Math.max(1, Math.min(Math.abs(innerRx), safeOuterRx - 2));
  const safeInnerRy = Math.max(1, Math.min(Math.abs(innerRy), safeOuterRy - 2));
  const outer = createEllipseContour(cx, cy, safeOuterRx, safeOuterRy);
  const inner = reverseContour(createEllipseContour(cx, cy, safeInnerRx, safeInnerRy));
  return [outer, inner];
}

/**
 * Create a Pill / カプセル contour
 */
export function createPillContour(
  cx: number,
  cy: number,
  width: number,
  height: number
): PathContour {
  let w = width;
  let h = height;
  // If square or near-square aspect ratio (e.g. 1-click stamp or 1:1 box),
  // elongate to a 2:1 capsule aspect ratio so it never degenerates into a circle
  if (Math.abs(w - h) < Math.max(w, h) * 0.25) {
    if (w >= h) {
      h = w * 0.48;
    } else {
      w = h * 0.48;
    }
  }
  const isHorizontal = w >= h;
  const radius = isHorizontal ? h / 2 : w / 2;
  return createRoundedRectContour(cx, cy, w, h, radius);
}

/**
 * Create a Parallelogram / 平行四辺形 contour.
 * When fitBounds is true, the skewed vertices stay strictly inside [cx-w/2..cx+w/2].
 */
export function createParallelogramContour(
  cx: number,
  cy: number,
  width: number,
  height: number,
  slantDeg: number = 18,
  fitBounds: boolean = false
): PathContour {
  const clampedSlant = Math.max(-45, Math.min(45, slantDeg));
  if (!fitBounds) {
    const rect = createRectContour(cx - width / 2, cy - height / 2, cx + width / 2, cy + height / 2);
    return slantSingleContour(rect, clampedSlant, cy);
  }
  const w2 = width / 2;
  const h2 = height / 2;
  const rawOffset = Math.tan((clampedSlant * Math.PI) / 180) * height;
  const maxOffset = Math.max(0, width - 8);
  const offset = Math.max(-maxOffset, Math.min(maxOffset, rawOffset));
  const minX = cx - w2;
  const maxX = cx + w2;
  const minY = cy - h2;
  const maxY = cy + h2;
  // Positive slant shifts top edge right relative to bottom edge (matches slantSingleContour).
  const topLeftX = offset >= 0 ? minX + offset : minX;
  const topRightX = offset >= 0 ? maxX : maxX + offset;
  const botLeftX = offset >= 0 ? minX : minX - offset;
  const botRightX = offset >= 0 ? maxX - offset : maxX;
  return {
    id: generateId(),
    closed: true,
    nodes: [
      { id: generateId(), x: Math.round(topLeftX), y: Math.round(minY), type: 'corner' },
      { id: generateId(), x: Math.round(topRightX), y: Math.round(minY), type: 'corner' },
      { id: generateId(), x: Math.round(botRightX), y: Math.round(maxY), type: 'corner' },
      { id: generateId(), x: Math.round(botLeftX), y: Math.round(maxY), type: 'corner' },
    ],
  };
}

/**
 * Create a Crescent Moon / 三日月 contour
 */
export function createCrescentContour(cx: number, cy: number, radius: number): PathContour {
  const r = radius;
  const kappa = 0.5522847498;
  const ox = r * kappa;
  const oy = r * kappa;

  return {
    id: generateId(),
    closed: true,
    nodes: [
      // Top tip
      {
        id: generateId(),
        x: cx,
        y: cy - r,
        handleIn: { x: cx + ox * 0.4, y: cy - r * 0.4 },
        handleOut: { x: cx + ox, y: cy - r },
        type: 'corner',
      },
      // Outer right curve
      {
        id: generateId(),
        x: cx + r,
        y: cy,
        handleIn: { x: cx + r, y: cy - oy },
        handleOut: { x: cx + r, y: cy + oy },
        type: 'smooth',
      },
      // Bottom tip
      {
        id: generateId(),
        x: cx,
        y: cy + r,
        handleIn: { x: cx + ox, y: cy + r },
        handleOut: { x: cx + ox * 0.4, y: cy + r * 0.4 },
        type: 'corner',
      },
      // Inner scoop curve
      {
        id: generateId(),
        x: Math.round(cx + r * 0.35),
        y: cy,
        handleIn: { x: Math.round(cx + r * 0.35), y: Math.round(cy + oy * 0.5) },
        handleOut: { x: Math.round(cx + r * 0.35), y: Math.round(cy - oy * 0.5) },
        type: 'smooth',
      },
    ],
  };
}
