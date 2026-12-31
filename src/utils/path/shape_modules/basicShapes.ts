import { PathContour, Point } from "../../../types";
import { generateId } from "../id";

export function createRectContour(x1: number, y1: number, x2: number, y2: number): PathContour {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);

  return {
    id: generateId(),
    closed: true,
    nodes: [
      { id: generateId(), x: minX, y: minY, type: 'corner' },
      { id: generateId(), x: maxX, y: minY, type: 'corner' },
      { id: generateId(), x: maxX, y: maxY, type: 'corner' },
      { id: generateId(), x: minX, y: maxY, type: 'corner' },
    ],
  };
}

/**
 * Create an ellipse contour with 4 cubic bezier nodes
 */
export function createEllipseContour(cx: number, cy: number, rx: number, ry: number): PathContour {
  const kappa = 0.5522847498;
  const ox = rx * kappa;
  const oy = ry * kappa;

  return {
    id: generateId(),
    closed: true,
    nodes: [
      {
        id: generateId(),
        x: cx,
        y: cy - ry,
        handleIn: { x: cx - ox, y: cy - ry },
        handleOut: { x: cx + ox, y: cy - ry },
        type: 'symmetric',
      },
      {
        id: generateId(),
        x: cx + rx,
        y: cy,
        handleIn: { x: cx + rx, y: cy - oy },
        handleOut: { x: cx + rx, y: cy + oy },
        type: 'symmetric',
      },
      {
        id: generateId(),
        x: cx,
        y: cy + ry,
        handleIn: { x: cx + ox, y: cy + ry },
        handleOut: { x: cx - ox, y: cy + ry },
        type: 'symmetric',
      },
      {
        id: generateId(),
        x: cx - rx,
        y: cy,
        handleIn: { x: cx - rx, y: cy + oy },
        handleOut: { x: cx - rx, y: cy - oy },
        type: 'symmetric',
      },
    ],
  };
}

/**
 * Create a perfect circle contour
 */
export function createCircleContour(cx: number, cy: number, r: number): PathContour {
  return createEllipseContour(cx, cy, r, r);
}

/**
 * Create a square contour
 */
export function createSquareContour(cx: number, cy: number, size: number): PathContour {
  const half = size / 2;
  return createRectContour(cx - half, cy - half, cx + half, cy + half);
}

/**
 * Create a rounded rectangle contour (8 nodes)
 */
export function createRoundedRectContour(
  cx: number,
  cy: number,
  width: number,
  height: number,
  radius: number = 60
): PathContour {
  const w2 = width / 2;
  const h2 = height / 2;
  const r = Math.max(0, Math.min(radius, w2, h2));
  const kappa = 0.5522847498;
  const kr = r * kappa;

  const minX = cx - w2;
  const maxX = cx + w2;
  const minY = cy - h2;
  const maxY = cy + h2;

  if (r <= 2) {
    return createRectContour(minX, minY, maxX, maxY);
  }

  return {
    id: generateId(),
    closed: true,
    nodes: [
      // Top edge right
      {
        id: generateId(),
        x: maxX - r,
        y: minY,
        handleIn: null,
        handleOut: { x: maxX - r + kr, y: minY },
        type: 'corner',
      },
      // Right edge top
      {
        id: generateId(),
        x: maxX,
        y: minY + r,
        handleIn: { x: maxX, y: minY + r - kr },
        handleOut: null,
        type: 'corner',
      },
      // Right edge bottom
      {
        id: generateId(),
        x: maxX,
        y: maxY - r,
        handleIn: null,
        handleOut: { x: maxX, y: maxY - r + kr },
        type: 'corner',
      },
      // Bottom edge right
      {
        id: generateId(),
        x: maxX - r,
        y: maxY,
        handleIn: { x: maxX - r + kr, y: maxY },
        handleOut: null,
        type: 'corner',
      },
      // Bottom edge left
      {
        id: generateId(),
        x: minX + r,
        y: maxY,
        handleIn: null,
        handleOut: { x: minX + r - kr, y: maxY },
        type: 'corner',
      },
      // Left edge bottom
      {
        id: generateId(),
        x: minX,
        y: maxY - r,
        handleIn: { x: minX, y: maxY - r + kr },
        handleOut: null,
        type: 'corner',
      },
      // Left edge top
      {
        id: generateId(),
        x: minX,
        y: minY + r,
        handleIn: null,
        handleOut: { x: minX, y: minY + r - kr },
        type: 'corner',
      },
      // Top edge left
      {
        id: generateId(),
        x: minX + r,
        y: minY,
        handleIn: { x: minX + r - kr, y: minY },
        handleOut: null,
        type: 'corner',
      },
    ],
  };
}

/**
 * Create a triangle contour
 */
export function createTriangleContour(
  cx: number,
  cy: number,
  width: number,
  height: number,
  direction: 'up' | 'down' | 'left' | 'right' = 'up'
): PathContour {
  const w2 = width / 2;
  const h2 = height / 2;

  let pts: Point[];
  if (direction === 'up') {
    pts = [
      { x: cx, y: cy - h2 },
      { x: cx + w2, y: cy + h2 },
      { x: cx - w2, y: cy + h2 },
    ];
  } else if (direction === 'down') {
    pts = [
      { x: cx - w2, y: cy - h2 },
      { x: cx + w2, y: cy - h2 },
      { x: cx, y: cy + h2 },
    ];
  } else if (direction === 'right') {
    pts = [
      { x: cx - w2, y: cy - h2 },
      { x: cx + w2, y: cy },
      { x: cx - w2, y: cy + h2 },
    ];
  } else {
    pts = [
      { x: cx + w2, y: cy - h2 },
      { x: cx + w2, y: cy + h2 },
      { x: cx - w2, y: cy },
    ];
  }

  return {
    id: generateId(),
    closed: true,
    nodes: pts.map((p) => ({
      id: generateId(),
      x: Math.round(p.x),
      y: Math.round(p.y),
      type: 'corner',
    })),
  };
}

/**
 * Create a right-angle triangle contour
 */
export function createRightTriangleContour(
  cx: number,
  cy: number,
  width: number,
  height: number,
  corner: 'bl' | 'br' | 'tl' | 'tr' = 'bl'
): PathContour {
  const w2 = width / 2;
  const h2 = height / 2;
  const left = Math.round(cx - w2);
  const right = Math.round(cx + w2);
  const top = Math.round(cy - h2);
  const bottom = Math.round(cy + h2);
  // All 4 orientations keep clockwise winding in SVG y-down coordinates.
  let pts: Point[];
  switch (corner) {
    case 'br':
      pts = [
        { x: right, y: top },
        { x: right, y: bottom },
        { x: left, y: bottom },
      ];
      break;
    case 'tl':
      pts = [
        { x: left, y: top },
        { x: right, y: top },
        { x: left, y: bottom },
      ];
      break;
    case 'tr':
      pts = [
        { x: left, y: top },
        { x: right, y: top },
        { x: right, y: bottom },
      ];
      break;
    case 'bl':
    default:
      pts = [
        { x: left, y: top },
        { x: right, y: bottom },
        { x: left, y: bottom },
      ];
      break;
  }
  return {
    id: generateId(),
    closed: true,
    nodes: pts.map((p) => ({ id: generateId(), x: p.x, y: p.y, type: 'corner' })),
  };
}

/**
 * Convert an open path (stroke) to an outlined geometric closed ribbon or path
 * Useful for geometric & design font creation
 */
export function createLineContour(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  strokeWidth: number = 32,
  lineCap: 'butt' | 'round' = 'butt'
): PathContour {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  const safeStroke = Math.max(2, strokeWidth);
  const halfW = safeStroke / 2;

  if (dist < 1e-6) {
    if (lineCap === 'round') {
      return createCircleContour(Math.round(x1), Math.round(y1), halfW);
    }
    const halfL = Math.max(2, halfW);
    return createRectContour(
      Math.round(x1 - halfL),
      Math.round(y1 - halfW),
      Math.round(x1 + halfL),
      Math.round(y1 + halfW)
    );
  }

  // Unit tangent (ux, uy) and right-hand normal (nx, ny) pointing toward "top"
  // so (p1-n) -> (p2-n) -> (p2+n) -> (p1+n) winds clockwise in SVG y-down coords,
  // matching createRectContour and every other shape primitive.
  const ux = dx / dist;
  const uy = dy / dist;
  const nx = (-dy / dist) * halfW;
  const ny = (dx / dist) * halfW;

  if (lineCap === 'round') {
    const kappa = 0.5522847498;
    const capX = ux * halfW;
    const capY = uy * halfW;
    const tx = ux * halfW * kappa;
    const ty = uy * halfW * kappa;
    const kx = nx * kappa;
    const ky = ny * kappa;
    return {
      id: generateId(),
      closed: true,
      nodes: [
        {
          id: generateId(),
          x: Math.round(x1 - nx),
          y: Math.round(y1 - ny),
          handleIn: { x: Math.round(x1 - nx - tx), y: Math.round(y1 - ny - ty) },
          handleOut: null,
          type: 'corner',
        },
        {
          id: generateId(),
          x: Math.round(x2 - nx),
          y: Math.round(y2 - ny),
          handleIn: null,
          handleOut: { x: Math.round(x2 - nx + tx), y: Math.round(y2 - ny + ty) },
          type: 'corner',
        },
        {
          id: generateId(),
          x: Math.round(x2 + capX),
          y: Math.round(y2 + capY),
          handleIn: { x: Math.round(x2 + capX - kx), y: Math.round(y2 + capY - ky) },
          handleOut: { x: Math.round(x2 + capX + kx), y: Math.round(y2 + capY + ky) },
          type: 'smooth',
        },
        {
          id: generateId(),
          x: Math.round(x2 + nx),
          y: Math.round(y2 + ny),
          handleIn: { x: Math.round(x2 + nx + tx), y: Math.round(y2 + ny + ty) },
          handleOut: null,
          type: 'corner',
        },
        {
          id: generateId(),
          x: Math.round(x1 + nx),
          y: Math.round(y1 + ny),
          handleIn: null,
          handleOut: { x: Math.round(x1 + nx - tx), y: Math.round(y1 + ny - ty) },
          type: 'corner',
        },
        {
          id: generateId(),
          x: Math.round(x1 - capX),
          y: Math.round(y1 - capY),
          handleIn: { x: Math.round(x1 - capX + kx), y: Math.round(y1 - capY + ky) },
          handleOut: { x: Math.round(x1 - capX - kx), y: Math.round(y1 - capY - ky) },
          type: 'smooth',
        },
      ],
    };
  }

  return {
    id: generateId(),
    closed: true,
    nodes: [
      { id: generateId(), x: Math.round(x1 - nx), y: Math.round(y1 - ny), type: 'corner' },
      { id: generateId(), x: Math.round(x2 - nx), y: Math.round(y2 - ny), type: 'corner' },
      { id: generateId(), x: Math.round(x2 + nx), y: Math.round(y2 + ny), type: 'corner' },
      { id: generateId(), x: Math.round(x1 + nx), y: Math.round(y1 + ny), type: 'corner' },
    ],
  };
}
