import type React from 'react';
import type {
  CustomGuideline,
  GridSettings,
  PathContour,
  Point,
  SnapGuideLine,
  SnapMetrics,
  ToolMode,
} from '../../../types';
import { getSnapThreshold, snapSinglePoint } from '../../../utils/snap';
import { getPenCloseThreshold, PEN_CLOSE_MIN_NODES } from '../penMouseStore';

function updateSvgReticle(el: SVGGElement | null | undefined, visible: boolean, pos: Point): void {
  if (!el) return;
  if (!visible) {
    if (el.style.display !== 'none') el.style.display = 'none';
    return;
  }
  el.setAttribute('transform', `translate(${pos.x}, ${pos.y})`);
  if (el.style.display !== '') el.style.display = '';
}

/**
 * Updates general crosshair, eraser reticle, and drawing reticle SVG transforms
 * directly in the DOM for zero-latency pointer tracking.
 */
export function syncCanvasReticles(params: {
  pos: Point;
  toolMode: ToolMode;
  showCursorCrosshair: boolean | undefined;
  isSpacePressed: boolean;
  isPanning: boolean;
  generalCrosshairRef?: React.RefObject<SVGGElement | null>;
  eraserReticleRef?: React.RefObject<SVGGElement | null>;
  drawingReticleRef?: React.RefObject<SVGGElement | null>;
}): void {
  const {
    pos,
    toolMode,
    showCursorCrosshair,
    isSpacePressed,
    isPanning,
    generalCrosshairRef,
    eraserReticleRef,
    drawingReticleRef,
  } = params;
  const canShow = Boolean(showCursorCrosshair) && !isSpacePressed && !isPanning;
  updateSvgReticle(
    generalCrosshairRef?.current,
    canShow &&
      toolMode !== 'brush' &&
      toolMode !== 'eraser' &&
      toolMode !== 'hand' &&
      toolMode !== 'trace_adjust',
    pos
  );
  if (toolMode === 'eraser') {
    updateSvgReticle(eraserReticleRef?.current, canShow, pos);
  }
  if (toolMode === 'brush') {
    updateSvgReticle(drawingReticleRef?.current, canShow, pos);
  }
}

export interface ResolvePenAimPointParams {
  pos: Point;
  shiftKey: boolean;
  altKey: boolean;
  pointerType: string;
  currentContour: PathContour | null;
  contours: PathContour[];
  snapMetrics: SnapMetrics;
  customGuidelines: CustomGuideline[];
  gridSettings: GridSettings;
  zoom: number;
  snapThresholdPx?: number;
}

/**
 * Resolves the live pen rubber-band target position applying Shift 45° lock,
 * grid/guide/same-path vertex snapping, and start-node close-snapping.
 */
export function resolvePenAimPoint({
  pos,
  shiftKey,
  altKey,
  pointerType,
  currentContour,
  contours,
  snapMetrics,
  customGuidelines,
  gridSettings,
  zoom,
  snapThresholdPx,
}: ResolvePenAimPointParams): { point: Point; guides: SnapGuideLine[] | null } {
  let resolvedPos = pos;
  let guides: SnapGuideLine[] | null = null;

  if (shiftKey && currentContour && currentContour.nodes.length > 0) {
    const prevNode = currentContour.nodes[currentContour.nodes.length - 1];
    const dx = pos.x - prevNode.x;
    const dy = pos.y - prevNode.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 0) {
      const angle = Math.atan2(dy, dx);
      const snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
      const cos = Math.cos(snapped);
      const sin = Math.sin(snapped);
      resolvedPos = {
        x: Number((prevNode.x + dist * cos).toFixed(2)),
        y: Number((prevNode.y + dist * sin).toFixed(2)),
      };

      // Allow horizontal/vertical Shift-locked segments to snap cleanly along their free axis
      if (!altKey && (gridSettings.snapToGuides === true || gridSettings.snapToGrid)) {
        const isHorizontal = Math.abs(sin) < 1e-6;
        const isVertical = Math.abs(cos) < 1e-6;
        if (isHorizontal || isVertical) {
          const snapRes = snapSinglePoint(
            resolvedPos,
            contours,
            snapMetrics,
            customGuidelines,
            getSnapThreshold(zoom, snapThresholdPx),
            gridSettings,
            currentContour.nodes
          );
          if (isHorizontal) {
            resolvedPos = { x: snapRes.point.x, y: prevNode.y };
            guides = snapRes.activeGuides.filter((g) => g.type === 'v');
          } else {
            resolvedPos = { x: prevNode.x, y: snapRes.point.y };
            guides = snapRes.activeGuides.filter((g) => g.type === 'h');
          }
        } else {
          guides = [];
        }
      } else {
        guides = [];
      }
    } else {
      guides = [];
    }
  } else if (!altKey && (gridSettings.snapToGuides === true || gridSettings.snapToGrid)) {
    const snapRes = snapSinglePoint(
      pos,
      contours,
      snapMetrics,
      customGuidelines,
      getSnapThreshold(zoom, snapThresholdPx),
      gridSettings,
      currentContour ? currentContour.nodes : undefined
    );
    resolvedPos = snapRes.point;
    guides = snapRes.activeGuides;
  }

  if (currentContour && currentContour.nodes.length >= PEN_CLOSE_MIN_NODES) {
    const firstNode = currentContour.nodes[0];
    const closeThreshold = getPenCloseThreshold(zoom, pointerType);
    const nearStart =
      shiftKey
        ? Math.hypot(resolvedPos.x - firstNode.x, resolvedPos.y - firstNode.y) <= closeThreshold
        : Math.hypot(pos.x - firstNode.x, pos.y - firstNode.y) <= closeThreshold ||
          Math.hypot(resolvedPos.x - firstNode.x, resolvedPos.y - firstNode.y) <= closeThreshold;
    if (nearStart) {
      resolvedPos = { x: firstNode.x, y: firstNode.y };
      guides = [];
    }
  }

  return { point: resolvedPos, guides };
}
