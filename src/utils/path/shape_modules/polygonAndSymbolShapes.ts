import { BezierNode, PathContour } from "../../../types";
import { generateId } from "../id";

/**
 * Create a 5-pointed (or N-pointed) star contour
 */
export function createStarContour(
  cx: number,
  cy: number,
  outerRadius: number,
  innerRadius?: number,
  points: number = 5
): PathContour {
  const inR = innerRadius ?? outerRadius * 0.42;
  const total = points * 2;
  const nodes: BezierNode[] = [];

  for (let i = 0; i < total; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / points;
    const r = i % 2 === 0 ? outerRadius : inR;
    nodes.push({
      id: generateId(),
      x: Math.round(cx + r * Math.cos(angle)),
      y: Math.round(cy + r * Math.sin(angle)),
      type: 'corner',
    });
  }

  return {
    id: generateId(),
    closed: true,
    nodes,
  };
}

/**
 * Create a smooth Heart contour
 */
export function createHeartContour(
  cx: number,
  cy: number,
  width: number,
  height: number
): PathContour {
  const w2 = width / 2;
  const h2 = height / 2;

  return {
    id: generateId(),
    closed: true,
    nodes: [
      // 0: Bottom tip (sharp cusp corner)
      {
        id: generateId(),
        x: cx,
        y: Math.round(cy + h2 * 0.95),
        handleIn: { x: Math.round(cx + w2 * 0.25), y: Math.round(cy + h2 * 0.3) },
        handleOut: { x: Math.round(cx - w2 * 0.25), y: Math.round(cy + h2 * 0.3) },
        type: 'corner',
      },
      // 1: Left lobe outer curve
      {
        id: generateId(),
        x: Math.round(cx - w2),
        y: Math.round(cy - h2 * 0.1),
        handleIn: { x: Math.round(cx - w2), y: Math.round(cy + h2 * 0.45) },
        handleOut: { x: Math.round(cx - w2), y: Math.round(cy - h2 * 0.55) },
        type: 'smooth',
      },
      // 2: Left lobe top peak
      {
        id: generateId(),
        x: Math.round(cx - w2 * 0.52),
        y: Math.round(cy - h2 * 0.95),
        handleIn: { x: Math.round(cx - w2 * 0.85), y: Math.round(cy - h2 * 0.95) },
        handleOut: { x: Math.round(cx - w2 * 0.2), y: Math.round(cy - h2 * 0.95) },
        type: 'smooth',
      },
      // 3: Center top notch (dip)
      {
        id: generateId(),
        x: cx,
        y: Math.round(cy - h2 * 0.38),
        handleIn: { x: Math.round(cx - w2 * 0.08), y: Math.round(cy - h2 * 0.65) },
        handleOut: { x: Math.round(cx + w2 * 0.08), y: Math.round(cy - h2 * 0.65) },
        type: 'corner',
      },
      // 4: Right lobe top peak
      {
        id: generateId(),
        x: Math.round(cx + w2 * 0.52),
        y: Math.round(cy - h2 * 0.95),
        handleIn: { x: Math.round(cx + w2 * 0.2), y: Math.round(cy - h2 * 0.95) },
        handleOut: { x: Math.round(cx + w2 * 0.85), y: Math.round(cy - h2 * 0.95) },
        type: 'smooth',
      },
      // 5: Right lobe outer curve
      {
        id: generateId(),
        x: Math.round(cx + w2),
        y: Math.round(cy - h2 * 0.1),
        handleIn: { x: Math.round(cx + w2), y: Math.round(cy - h2 * 0.55) },
        handleOut: { x: Math.round(cx + w2), y: Math.round(cy + h2 * 0.45) },
        type: 'smooth',
      },
    ],
  };
}

/**
 * Create a 4-point Sparkle / 星芒形 / 十字星 contour (Smooth 4-point star / diamond sparkle)
 */
export function createSparkleContour(
  cx: number,
  cy: number,
  outerRadius: number,
  innerRatio: number = 0.22
): PathContour {
  const R = outerRadius;
  const inR = Math.max(6, R * innerRatio);
  const nodes: BezierNode[] = [];

  // 8 points (4 sharp tips + 4 smooth inner concave valleys)
  for (let i = 0; i < 8; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 4;
    const isTip = i % 2 === 0;
    const r = isTip ? R : inR;
    const px = Math.round(cx + r * Math.cos(angle));
    const py = Math.round(cy + r * Math.sin(angle));

    if (isTip) {
      nodes.push({
        id: generateId(),
        x: px,
        y: py,
        type: 'corner',
      });
    } else {
      // Smooth valley curve
      const tangentAngle = angle + Math.PI / 2;
      const handleLen = inR * 0.55;
      const hx = Math.round(handleLen * Math.cos(tangentAngle));
      const hy = Math.round(handleLen * Math.sin(tangentAngle));
      nodes.push({
        id: generateId(),
        x: px,
        y: py,
        handleIn: { x: px - hx, y: py - hy },
        handleOut: { x: px + hx, y: py + hy },
        type: 'smooth',
      });
    }
  }

  return {
    id: generateId(),
    closed: true,
    nodes,
  };
}

/**
 * Create an 8-point Starburst / 8芒星 contour
 */
export function createStarburstContour(
  cx: number,
  cy: number,
  outerRadius: number,
  innerRatio: number = 0.45,
  points: number = 8
): PathContour {
  const inR = outerRadius * innerRatio;
  const total = points * 2;
  const nodes: BezierNode[] = [];

  for (let i = 0; i < total; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / points;
    const r = i % 2 === 0 ? outerRadius : inR;
    nodes.push({
      id: generateId(),
      x: Math.round(cx + r * Math.cos(angle)),
      y: Math.round(cy + r * Math.sin(angle)),
      type: 'corner',
    });
  }

  return {
    id: generateId(),
    closed: true,
    nodes,
  };
}

/**
 * Create a Diamond / 菱形 contour
 */
export function createDiamondContour(
  cx: number,
  cy: number,
  width: number,
  height: number
): PathContour {
  const w2 = width / 2;
  const h2 = height / 2;
  return {
    id: generateId(),
    closed: true,
    nodes: [
      { id: generateId(), x: cx, y: Math.round(cy - h2), type: 'corner' },
      { id: generateId(), x: Math.round(cx + w2), y: cy, type: 'corner' },
      { id: generateId(), x: cx, y: Math.round(cy + h2), type: 'corner' },
      { id: generateId(), x: Math.round(cx - w2), y: cy, type: 'corner' },
    ],
  };
}

/**
 * Create a regular N-sided Polygon contour
 */
export function createRegularPolygonContour(
  cx: number,
  cy: number,
  radius: number,
  sides: number = 6
): PathContour {
  const safeSides = Math.max(3, Math.min(24, Math.round(sides)));
  const nodes: BezierNode[] = [];
  for (let i = 0; i < safeSides; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI * 2) / safeSides;
    nodes.push({
      id: generateId(),
      x: Math.round(cx + radius * Math.cos(angle)),
      y: Math.round(cy + radius * Math.sin(angle)),
      type: 'corner',
    });
  }
  return {
    id: generateId(),
    closed: true,
    nodes,
  };
}

/**
 * Create a regular Hexagon / 六角形 contour
 */
export function createHexagonContour(cx: number, cy: number, radius: number): PathContour {
  return createRegularPolygonContour(cx, cy, radius, 6);
}
