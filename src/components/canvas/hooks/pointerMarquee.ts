import type { PathContour, Point, ToolMode } from '../../../types';
import { getContourBoundingBox } from '../../../utils/path';

export interface ResolveMarqueeCaptureInput {
  marquee: { start: Point; current: Point };
  zoom: number;
  toolMode: ToolMode;
  showNodes: boolean;
  nodeStyle?: string;
  contours: PathContour[];
  selectedContourIds: string[];
  selectedNodeIds: string[];
  shiftKey: boolean;
}

export type MarqueeCaptureResult =
  | {
      kind: 'nodes';
      nextNodeIds: string[];
      nextContourIds: string[];
      capturedCount: number;
    }
  | {
      kind: 'contours';
      nextContourIds: string[];
      capturedCount: number;
    }
  | null;

/**
 * Resolves nodes (in `node` tool mode) or contours (in `select` tool mode)
 * intersecting a released marquee selection rectangle.
 */
export function resolveMarqueeCapture({
  marquee,
  zoom,
  toolMode,
  showNodes,
  nodeStyle,
  contours,
  selectedContourIds,
  selectedNodeIds,
  shiftKey,
}: ResolveMarqueeCaptureInput): MarqueeCaptureResult {
  const minX = Math.min(marquee.start.x, marquee.current.x);
  const maxX = Math.max(marquee.start.x, marquee.current.x);
  const minY = Math.min(marquee.start.y, marquee.current.y);
  const maxY = Math.max(marquee.start.y, marquee.current.y);
  const marqueeThreshold = 4 / (zoom || 1);

  if (maxX - minX <= marqueeThreshold && maxY - minY <= marqueeThreshold) {
    return null;
  }

  if (toolMode === 'node') {
    if (!showNodes) return null;
    const capturedNodeIds: string[] = [];
    const capturedContourIds: string[] = [];
    const activeContourSet = new Set(selectedContourIds);
    for (const contour of contours) {
      if (nodeStyle === 'selected_only' && !activeContourSet.has(contour.id)) {
        continue;
      }
      let hasNode = false;
      for (const node of contour.nodes) {
        if (node.x >= minX && node.x <= maxX && node.y >= minY && node.y <= maxY) {
          capturedNodeIds.push(node.id);
          hasNode = true;
        }
      }
      if (hasNode) {
        capturedContourIds.push(contour.id);
      }
    }
    if (capturedNodeIds.length === 0) return null;
    return {
      kind: 'nodes',
      nextNodeIds: shiftKey
        ? Array.from(new Set([...selectedNodeIds, ...capturedNodeIds]))
        : capturedNodeIds,
      nextContourIds: shiftKey
        ? Array.from(new Set([...selectedContourIds, ...capturedContourIds]))
        : capturedContourIds,
      capturedCount: capturedNodeIds.length,
    };
  }

  if (toolMode === 'select') {
    const capturedContourIds: string[] = [];
    for (const contour of contours) {
      if (contour.nodes.length === 0) continue;
      const cBbox = getContourBoundingBox(contour);
      if (
        !Number.isFinite(cBbox.minX) ||
        !Number.isFinite(cBbox.maxX) ||
        !Number.isFinite(cBbox.minY) ||
        !Number.isFinite(cBbox.maxY)
      ) {
        continue;
      }
      const intersects = !(
        cBbox.maxX < minX ||
        cBbox.minX > maxX ||
        cBbox.maxY < minY ||
        cBbox.minY > maxY
      );
      if (intersects) {
        capturedContourIds.push(contour.id);
      }
    }
    if (capturedContourIds.length === 0) return null;
    return {
      kind: 'contours',
      nextContourIds: shiftKey
        ? Array.from(new Set([...selectedContourIds, ...capturedContourIds]))
        : capturedContourIds,
      capturedCount: capturedContourIds.length,
    };
  }

  return null;
}
