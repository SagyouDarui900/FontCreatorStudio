import { PathContour, BezierNode } from '../../types';
import { generateId } from '../../utils/path';

// Helper to create a corner node
export function cNode(x: number, y: number): BezierNode {
  return { id: generateId(), x: Math.round(x), y: Math.round(y), type: 'corner' };
}

// Helper to create a smooth curved node with handles
export function sNode(
  x: number,
  y: number,
  hIn?: { x: number; y: number },
  hOut?: { x: number; y: number }
): BezierNode {
  return {
    id: generateId(),
    x: Math.round(x),
    y: Math.round(y),
    type: 'smooth',
    handleIn: hIn ? { x: Math.round(hIn.x), y: Math.round(hIn.y) } : null,
    handleOut: hOut ? { x: Math.round(hOut.x), y: Math.round(hOut.y) } : null,
  };
}

/**
 * Creates an authentic, typographically curved left-sweeping stroke (左払い / はらい)
 */
export function createLeftHarai(
  startX: number,
  startY: number,
  tipX: number,
  tipY: number,
  strokeW: number = 46,
  curvature: number = 0.38
): PathContour {
  const dx = tipX - startX;
  const dy = tipY - startY;

  // Outer curve control points
  const cpOutX = startX + dx * curvature - 10;
  const cpOutY = startY + dy * 0.65;

  // Inner curve control points
  const cpInX = startX + strokeW + dx * curvature + 5;
  const cpInY = startY + dy * 0.60;

  return {
    id: generateId(),
    closed: true,
    nodes: [
      cNode(startX, startY),
      cNode(startX + strokeW + 8, startY + 4),
      sNode(
        startX + strokeW + dx * 0.45,
        startY + dy * 0.52,
        { x: cpInX, y: cpInY - 30 },
        { x: cpInX, y: cpInY + 30 }
      ),
      cNode(tipX, tipY), // sharp tapered tip
      sNode(
        startX + dx * 0.40,
        startY + dy * 0.58,
        { x: cpOutX, y: cpOutY + 25 },
        { x: cpOutX, y: cpOutY - 25 }
      ),
    ],
  };
}

/**
 * Creates an authentic, typographically curved right-sweeping stroke (右払い)
 */
export function createRightHarai(
  startX: number,
  startY: number,
  tipX: number,
  tipY: number,
  maxW: number = 54
): PathContour {
  const midX = startX + (tipX - startX) * 0.6;
  const midY = startY + (tipY - startY) * 0.75;

  return {
    id: generateId(),
    closed: true,
    nodes: [
      cNode(startX, startY),
      sNode(midX + maxW * 0.5, midY, { x: midX + 10, y: midY - 35 }, { x: midX + 10, y: midY + 35 }),
      cNode(tipX, tipY),
      cNode(tipX - 10, tipY + 12),
      sNode(midX - maxW * 0.4, midY + 10, { x: midX - 25, y: midY + 35 }, { x: midX - 20, y: midY - 35 }),
    ],
  };
}

/**
 * Creates a clean vertical stroke with optical taper and optional bottom hook (跳ね・ハネ)
 */
export function createVerticalStroke(
  x: number,
  y: number,
  w: number,
  h: number,
  opts?: { hookLeft?: boolean; hookRight?: boolean; hookW?: number; hookH?: number }
): PathContour {
  if (opts?.hookLeft) {
    const hw = opts.hookW || 55;
    const hh = opts.hookH || 65;
    return {
      id: generateId(),
      closed: true,
      nodes: [
        cNode(x, y),
        cNode(x + w, y),
        cNode(x + w, y + h),
        cNode(x - hw, y + h - hh),
        cNode(x - hw + 8, y + h - hh - 12),
        cNode(x, y + h - 18),
      ],
    };
  }

  if (opts?.hookRight) {
    const hw = opts.hookW || 55;
    const hh = opts.hookH || 65;
    return {
      id: generateId(),
      closed: true,
      nodes: [
        cNode(x, y),
        cNode(x + w, y),
        cNode(x + w + hw, y + h - hh),
        cNode(x + w, y + h),
        cNode(x, y + h),
      ],
    };
  }

  return {
    id: generateId(),
    closed: true,
    nodes: [
      cNode(x, y),
      cNode(x + w, y),
      cNode(x + w, y + h),
      cNode(x, y + h),
    ],
  };
}

/**
 * Creates a clean horizontal stroke with optional slight upward angle and subtle terminal serif
 */
export function createHorizontalStroke(
  x: number,
  y: number,
  w: number,
  h: number,
  opts?: { slant?: number; serif?: boolean }
): PathContour {
  const slant = opts?.slant || 0;
  const y1 = y;
  const y2 = y - slant;

  if (opts?.serif) {
    return {
      id: generateId(),
      closed: true,
      nodes: [
        cNode(x, y1),
        cNode(x + w - 16, y2),
        cNode(x + w, y2 - 12),
        cNode(x + w, y2 + h + 8),
        cNode(x + w - 18, y2 + h),
        cNode(x, y1 + h),
      ],
    };
  }

  return {
    id: generateId(),
    closed: true,
    nodes: [
      cNode(x, y1),
      cNode(x + w, y2),
      cNode(x + w, y2 + h),
      cNode(x, y1 + h),
    ],
  };
}

/**
 * Creates an authentic teardrop dot (点・雨・さんずい)
 */
export function createDot(
  cx: number,
  cy: number,
  w: number = 52,
  h: number = 72,
  angleDeg: number = 30
): PathContour {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const rot = (px: number, py: number) => ({
    x: cx + px * cos - py * sin,
    y: cy + px * sin + py * cos,
  });

  const p0 = rot(0, -h / 2);
  const p1 = rot(w / 2, 0);
  const p2 = rot(w / 3, h / 2);
  const p3 = rot(-w / 3, h / 2);
  const p4 = rot(-w / 2, 0);

  return {
    id: generateId(),
    closed: true,
    nodes: [
      sNode(p0.x, p0.y, rot(-w / 4, -h / 2 + 5), rot(w / 4, -h / 2 + 5)),
      sNode(p1.x, p1.y, rot(w / 2, -h / 4), rot(w / 2, h / 4)),
      cNode(p2.x, p2.y),
      cNode(p3.x, p3.y),
      sNode(p4.x, p4.y, rot(-w / 2, h / 4), rot(-w / 2, -h / 4)),
    ],
  };
}

/**
 * Creates an authentic upward rising sweep (跳ね上げ / はねあげ)
 */
export function createRisingSweep(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  startW: number = 50,
  tipW: number = 6
): PathContour {
  return {
    id: generateId(),
    closed: true,
    nodes: [
      cNode(x1, y1),
      cNode(x1 + startW, y1 + 10),
      cNode(x2, y2),
      cNode(x2 - tipW, y2 - 6),
      cNode(x1 + 10, y1 + startW * 0.8),
    ],
  };
}

/**
 * Creates a traditional hollow box (口, 日, 目, 囗) with proper thickness & optical alignment
 */
export function createBoxContour(
  x: number,
  y: number,
  w: number,
  h: number,
  strokeW: number = 42,
  innerCrossbars: number = 0
): PathContour[] {
  const outer: PathContour = {
    id: generateId(),
    closed: true,
    nodes: [
      cNode(x, y),
      cNode(x + w, y),
      cNode(x + w, y + h),
      cNode(x, y + h),
    ],
  };

  const inner: PathContour = {
    id: generateId(),
    closed: true,
    nodes: [
      cNode(x + strokeW, y + strokeW),
      cNode(x + w - strokeW, y + strokeW),
      cNode(x + w - strokeW, y + h - strokeW),
      cNode(x + strokeW, y + h - strokeW),
    ],
  };

  const contours: PathContour[] = [outer, inner];

  if (innerCrossbars > 0) {
    const innerH = h - strokeW * 2;
    const step = innerH / (innerCrossbars + 1);
    for (let i = 1; i <= innerCrossbars; i++) {
      const barY = y + strokeW + step * i - (strokeW * 0.75) / 2;
      contours.push(
        createHorizontalStroke(x + strokeW, barY, w - strokeW * 2, strokeW * 0.75)
      );
    }
  }

  return contours;
}
