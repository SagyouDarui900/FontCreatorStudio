import { BezierNode, PathContour, Point } from '../../../types';

/**
 * Approximate Spiro-like smooth spline through anchor points using tension smoothing.
 */
export function convertToSpiroContour(contour: PathContour, tension: number = 0.5): PathContour {
  if (!contour || !contour.nodes || contour.nodes.length < 3) return contour;

  const nodes = contour.nodes;
  const newNodes: BezierNode[] = [];
  const len = nodes.length;

  for (let i = 0; i < len; i++) {
    const prev = nodes[(i - 1 + len) % len];
    const curr = nodes[i];
    const next = nodes[(i + 1) % len];

    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const dist = Math.hypot(dx, dy) * 0.25 * tension;
    const angle = Math.atan2(dy, dx);

    const handleIn: Point = {
      x: Math.round(curr.x - Math.cos(angle) * dist),
      y: Math.round(curr.y - Math.sin(angle) * dist),
    };
    const handleOut: Point = {
      x: Math.round(curr.x + Math.cos(angle) * dist),
      y: Math.round(curr.y + Math.sin(angle) * dist),
    };

    newNodes.push({
      ...curr,
      type: 'smooth',
      handleIn,
      handleOut,
    });
  }

  return {
    ...contour,
    nodes: newNodes,
  };
}
