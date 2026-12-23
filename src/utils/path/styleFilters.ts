import { BezierNode, PathContour, Point } from '../../types';
import { generateId } from './id';
import { getContourSignedArea } from './bounds';
import { adjustContoursWeight } from './transform';

export interface StyleFilterConfig {
  /** Corner rounding radius in font units (0 = disabled). */
  cornerRadius: number;
  /** Outline/inline hollow stroke thickness in font units (0 = disabled). */
  outlineThickness: number;
  /** Deterministic roughen amplitude in font units (0 = disabled). */
  roughenAmount: number;
  /** Roughness segment spacing / seed variation. */
  roughenSeed?: number;
}

export const DEFAULT_STYLE_FILTER_CONFIG: StyleFilterConfig = {
  cornerRadius: 0,
  outlineThickness: 0,
  roughenAmount: 0,
  roughenSeed: 1,
};

export function hasActiveStyleFilter(cfg?: Partial<StyleFilterConfig> | null): boolean {
  if (!cfg) return false;
  return (
    (cfg.cornerRadius ?? 0) > 0 ||
    (cfg.outlineThickness ?? 0) > 0 ||
    (cfg.roughenAmount ?? 0) > 0
  );
}

function dist(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function seededNoise(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return (x - Math.floor(x)) * 2 - 1;
}

/**
 * Round sharp corner nodes by replacing each corner with two smooth points
 * pulled back along adjacent edges with cubic Bezier approximations.
 */
export function roundContourCorners(contours: PathContour[], radius: number): PathContour[] {
  if (!Number.isFinite(radius) || radius <= 0 || contours.length === 0) {
    return contours;
  }

  return contours.map((contour) => {
    const nodes = contour.nodes || [];
    const n = nodes.length;
    if (n < 3) return contour;

    const nextNodes: BezierNode[] = [];
    for (let i = 0; i < n; i++) {
      const curr = nodes[i];
      const isEndpoint = !contour.closed && (i === 0 || i === n - 1);
      const isSharp = !curr.handleIn && !curr.handleOut;

      if (isEndpoint || !isSharp) {
        nextNodes.push({
          ...curr,
          handleIn: curr.handleIn ? { ...curr.handleIn } : null,
          handleOut: curr.handleOut ? { ...curr.handleOut } : null,
        });
        continue;
      }

      const prev = nodes[(i - 1 + n) % n];
      const next = nodes[(i + 1) % n];
      const lenPrev = dist(curr, prev);
      const lenNext = dist(curr, next);

      if (lenPrev < 1e-3 || lenNext < 1e-3) {
        nextNodes.push({ ...curr, handleIn: null, handleOut: null });
        continue;
      }

      const ux1 = (prev.x - curr.x) / lenPrev;
      const uy1 = (prev.y - curr.y) / lenPrev;
      const ux2 = (next.x - curr.x) / lenNext;
      const uy2 = (next.y - curr.y) / lenNext;

      const dot = clamp(ux1 * ux2 + uy1 * uy2, -1, 1);
      // Skip nearly straight nodes (> 165 deg)
      if (dot < -0.966) {
        nextNodes.push({ ...curr, handleIn: null, handleOut: null });
        continue;
      }

      const maxR = Math.min(lenPrev, lenNext) * 0.42;
      const d = Math.min(radius, maxR);
      if (d < 0.5) {
        nextNodes.push({ ...curr, handleIn: null, handleOut: null });
        continue;
      }

      // Kappa factor for cubic approximation of circular fillet
      const k = 0.55228;
      const pStart = { x: curr.x + ux1 * d, y: curr.y + uy1 * d };
      const pEnd = { x: curr.x + ux2 * d, y: curr.y + uy2 * d };

      nextNodes.push({
        id: generateId(),
        x: Math.round(pStart.x * 100) / 100,
        y: Math.round(pStart.y * 100) / 100,
        type: 'corner',
        handleIn: null,
        handleOut: {
          x: Math.round((pStart.x + (curr.x - pStart.x) * k) * 100) / 100,
          y: Math.round((pStart.y + (curr.y - pStart.y) * k) * 100) / 100,
        },
      });
      nextNodes.push({
        id: generateId(),
        x: Math.round(pEnd.x * 100) / 100,
        y: Math.round(pEnd.y * 100) / 100,
        type: 'corner',
        handleIn: {
          x: Math.round((pEnd.x + (curr.x - pEnd.x) * k) * 100) / 100,
          y: Math.round((pEnd.y + (curr.y - pEnd.y) * k) * 100) / 100,
        },
        handleOut: null,
      });
    }

    return { ...contour, nodes: nextNodes };
  });
}

function reverseContour(contour: PathContour): PathContour {
  const nodes = contour.nodes || [];
  if (nodes.length === 0) return contour;
  const reversed = [...nodes].reverse().map((node) => ({
    ...node,
    id: generateId(),
    handleIn: node.handleOut ? { ...node.handleOut } : null,
    handleOut: node.handleIn ? { ...node.handleIn } : null,
  }));
  return { ...contour, id: generateId(), nodes: reversed };
}

/**
 * Create hollow outline (袋文字 / 縁取り) effect by pairing each contour with
 * a reversed inset inner contour.
 */
export function createHollowOutlineContours(
  contours: PathContour[],
  thickness: number
): PathContour[] {
  if (!Number.isFinite(thickness) || thickness <= 0 || contours.length === 0) {
    return contours;
  }

  const closedContours = contours.filter((c) => c.closed && (c.nodes?.length ?? 0) >= 3);
  if (closedContours.length === 0) return contours;

  const innerContours = adjustContoursWeight(closedContours, -thickness).map((c, idx) => {
    const outerMatch = closedContours[idx];
    const outerArea = outerMatch ? getContourSignedArea(outerMatch) : 0;
    const innerArea = getContourSignedArea(c);
    // Ensure paired contour winds opposite to its source contour for nonzero fill rule
    if (Math.abs(outerArea) > 1 && outerArea * innerArea > 0) {
      return reverseContour(c);
    }
    return { ...c, id: generateId() };
  });

  // Only keep inner contours whose area stayed non-degenerate
  const validInners = innerContours.filter((c) => Math.abs(getContourSignedArea(c)) > 25);
  return [
    ...contours.map((c) => ({
      ...c,
      id: generateId(),
      nodes: c.nodes.map((n) => ({
        ...n,
        id: generateId(),
        handleIn: n.handleIn ? { ...n.handleIn } : null,
        handleOut: n.handleOut ? { ...n.handleOut } : null,
      })),
    })),
    ...validInners,
  ];
}

/**
 * Apply deterministic normal perturbation along contours for hand-drawn / distressed texture.
 */
export function roughenContours(
  contours: PathContour[],
  amount: number,
  seed = 1
): PathContour[] {
  if (!Number.isFinite(amount) || amount <= 0 || contours.length === 0) {
    return contours;
  }

  return contours.map((contour, cIdx) => {
    const nodes = contour.nodes || [];
    const n = nodes.length;
    if (n < 2) return contour;

    const nextNodes: BezierNode[] = nodes.map((curr, i) => {
      const prev = contour.closed
        ? nodes[(i - 1 + n) % n]
        : nodes[Math.max(0, i - 1)];
      const next = contour.closed
        ? nodes[(i + 1) % n]
        : nodes[Math.min(n - 1, i + 1)];
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;

      const offset = seededNoise(seed * 97 + cIdx * 31 + i * 13.7 + curr.x * 0.013 + curr.y * 0.017) * amount;
      const ox = Math.round(nx * offset * 100) / 100;
      const oy = Math.round(ny * offset * 100) / 100;

      return {
        ...curr,
        x: Math.round((curr.x + ox) * 100) / 100,
        y: Math.round((curr.y + oy) * 100) / 100,
        handleIn: curr.handleIn
          ? {
              x: Math.round((curr.handleIn.x + ox) * 100) / 100,
              y: Math.round((curr.handleIn.y + oy) * 100) / 100,
            }
          : null,
        handleOut: curr.handleOut
          ? {
              x: Math.round((curr.handleOut.x + ox) * 100) / 100,
              y: Math.round((curr.handleOut.y + oy) * 100) / 100,
            }
          : null,
      };
    });

    return { ...contour, nodes: nextNodes };
  });
}

/**
 * Apply configured style filters sequentially (corner rounding -> roughen -> hollow outline).
 */
export function applyStyleFilters(
  contours: PathContour[],
  config: Partial<StyleFilterConfig> | undefined,
  upm = 1000
): PathContour[] {
  if (!config || contours.length === 0 || !hasActiveStyleFilter(config)) {
    return contours;
  }

  const emScale = upm > 0 ? upm / 1000 : 1;
  let result = contours;

  if ((config.cornerRadius ?? 0) > 0) {
    result = roundContourCorners(result, (config.cornerRadius as number) * emScale);
  }
  if ((config.roughenAmount ?? 0) > 0) {
    result = roughenContours(
      result,
      (config.roughenAmount as number) * emScale,
      config.roughenSeed ?? 1
    );
  }
  if ((config.outlineThickness ?? 0) > 0) {
    result = createHollowOutlineContours(result, (config.outlineThickness as number) * emScale);
  }

  return result;
}
