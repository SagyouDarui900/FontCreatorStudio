import React, { useEffect, useMemo, useRef } from 'react';
import { PathContour, Point, ToolMode } from '../../types';
import { getContourPrecompute } from '../../utils/path/bounds';
import { useUserPreferences } from '../../contexts/UserPreferencesContext';
import { getAnchorColorPalette } from '../../utils/userPreferences';
import { getHoverCanvasPos, subscribeHoverCanvasPos } from './hoverStore';
import { getLiveViewport, INITIAL_LIVE_ZOOM, subscribeLiveViewport } from './viewportStore';

export const HIGH_DENSITY_NODE_THRESHOLD = 120;

export function countVisibleBezierNodes(
  contours: PathContour[],
  options: {
    showNodes: boolean;
    toolMode: ToolMode;
    eraserMode: string;
    nodeStyle: 'clean' | 'full' | 'selected_only';
    selectedContourId: string | null;
    selectedContourIds?: string[];
  }
): number {
  const isEraserNodeMode = options.toolMode === 'eraser' && options.eraserMode === 'node';
  if (!options.showNodes && !isEraserNodeMode) return 0;

  if (options.nodeStyle === 'selected_only' && !isEraserNodeMode) {
    const hasMulti = options.selectedContourIds && options.selectedContourIds.length > 0;
    const activeSet = hasMulti ? new Set(options.selectedContourIds) : null;
    let count = 0;
    for (let i = 0; i < contours.length; i++) {
      const c = contours[i];
      const active = activeSet ? activeSet.has(c.id) : c.id === options.selectedContourId;
      if (active) count += c.nodes.length;
    }
    return count;
  }

  let count = 0;
  for (let i = 0; i < contours.length; i++) {
    count += contours[i].nodes.length;
  }
  return count;
}

export interface BezierNodeCanvasOverlayProps {
  enabled: boolean;
  width: number;
  height: number;
  zoom: number;
  pan: Point;
  contours: PathContour[];
  toolMode: ToolMode;
  eraserMode: 'stroke' | 'cut' | 'all' | 'node' | 'point';
  eraserSize: number;
  selectedContourId: string | null;
  selectedContourIds?: string[];
  selectedNodeId: string | null;
  selectedNodeIds?: string[];
  nodeStyle: 'clean' | 'full' | 'selected_only';
  isLight: boolean;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export const BezierNodeCanvasOverlay: React.FC<BezierNodeCanvasOverlayProps> = React.memo(
  ({
    enabled,
    width,
    height,
    zoom,
    pan,
    contours,
    toolMode,
    eraserMode,
    eraserSize,
    selectedContourId,
    selectedContourIds,
    selectedNodeId,
    selectedNodeIds,
    nodeStyle,
    isLight,
  }) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const { preferences } = useUserPreferences();

    const palette = useMemo(
      () => getAnchorColorPalette(preferences.anchorColorTheme, nodeStyle === 'clean', isLight),
      [preferences.anchorColorTheme, nodeStyle, isLight]
    );

    const isEraserNodeMode = toolMode === 'eraser' && eraserMode === 'node';
    const showHandles =
      toolMode === 'select' || toolMode === 'node' || toolMode === 'pen';

    const stateRef = useRef({
      enabled,
      width,
      height,
      zoom,
      pan,
      contours,
      toolMode,
      eraserMode,
      eraserSize,
      selectedContourId,
      selectedContourIds,
      selectedNodeId,
      selectedNodeIds,
      nodeStyle,
      isEraserNodeMode,
      showHandles,
      palette,
      anchorScale: preferences.anchorScale || 1,
    });
    stateRef.current = {
      enabled,
      width,
      height,
      zoom,
      pan,
      contours,
      toolMode,
      eraserMode,
      eraserSize,
      selectedContourId,
      selectedContourIds,
      selectedNodeId,
      selectedNodeIds,
      nodeStyle,
      isEraserNodeMode,
      showHandles,
      palette,
      anchorScale: preferences.anchorScale || 1,
    };

    const drawOverlay = useRef<() => void>(() => {});
    drawOverlay.current = () => {
      const s = stateRef.current;
      const canvas = canvasRef.current;
      if (!canvas || !s.enabled) return;

      const cssW = s.width > 0 ? s.width : canvas.parentElement?.clientWidth || 0;
      const cssH = s.height > 0 ? s.height : canvas.parentElement?.clientHeight || 0;
      if (cssW <= 0 || cssH <= 0) return;

      let ctx: CanvasRenderingContext2D | null = null;
      try {
        ctx = canvas.getContext('2d');
      } catch {
        ctx = null;
      }
      if (!ctx) return;

      const rawDpr = typeof window !== 'undefined' && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
      const dpr = Math.min(rawDpr, 2);
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, targetW, targetH);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const liveView = getLiveViewport();
      const vZoom = liveView?.zoom && Number.isFinite(liveView.zoom) && liveView.zoom > 0
        ? liveView.zoom
        : s.zoom > 0 && Number.isFinite(s.zoom)
        ? s.zoom
        : INITIAL_LIVE_ZOOM;
      const vPan = liveView?.pan ?? s.pan;
      const panX = vPan.x;
      const panY = vPan.y;
      const scale = Math.max(0.5, s.anchorScale);
      const isClean = s.nodeStyle === 'clean';
      const activeSet =
        s.selectedContourIds && s.selectedContourIds.length > 0 ? new Set(s.selectedContourIds) : null;
      const selectedNodeSet =
        s.selectedNodeIds && s.selectedNodeIds.length > 0 ? new Set(s.selectedNodeIds) : null;

      const margin = 28;
      const eraserRadius = Math.max(2, s.eraserSize / 2);
      const hoverPos = s.isEraserNodeMode ? getHoverCanvasPos() : null;

      const unselectedDotRadius = (s.nodeStyle === 'full' ? 2.2 : 1.6) * scale;
      const unselectedMinDist = 2.2;
      const handleDotRadius = (isClean ? 2.1 : 2.8) * scale;

      for (let ci = 0; ci < s.contours.length; ci++) {
        const contour = s.contours[ci];
        if (!contour.nodes || contour.nodes.length === 0) continue;

        const isContourActive = activeSet
          ? activeSet.has(contour.id)
          : contour.id === s.selectedContourId;

        if (s.nodeStyle === 'selected_only' && !isContourActive && !s.isEraserNodeMode) {
          continue;
        }

        // Viewport bbox cull for unselected contours (active contours may have handles extending slightly past bbox,
        // so we pad active contours more generously).
        const bbox = getContourPrecompute(contour).bbox;
        const pad = isContourActive ? margin + 120 : margin;
        const bMinX = bbox.minX * vZoom + panX;
        const bMaxX = bbox.maxX * vZoom + panX;
        const bMinY = bbox.minY * vZoom + panY;
        const bMaxY = bbox.maxY * vZoom + panY;
        if (bMaxX < -pad || bMinX > cssW + pad || bMaxY < -pad || bMinY > cssH + pad) {
          continue;
        }

        if (s.isEraserNodeMode) {
          const checkHover =
            hoverPos !== null &&
            hoverPos.x >= bbox.minX - eraserRadius &&
            hoverPos.x <= bbox.maxX + eraserRadius &&
            hoverPos.y >= bbox.minY - eraserRadius &&
            hoverPos.y <= bbox.maxY + eraserRadius;

          let lastX = -1e9;
          let lastY = -1e9;
          for (let ni = 0; ni < contour.nodes.length; ni++) {
            const node = contour.nodes[ni];
            const sx = node.x * vZoom + panX;
            const sy = node.y * vZoom + panY;
            if (sx < -margin || sx > cssW + margin || sy < -margin || sy > cssH + margin) continue;

            const isInside =
              checkHover &&
              hoverPos !== null &&
              Math.hypot(node.x - hoverPos.x, node.y - hoverPos.y) <= eraserRadius;

            if (!isInside && Math.abs(sx - lastX) < unselectedMinDist && Math.abs(sy - lastY) < unselectedMinDist) {
              continue;
            }
            lastX = sx;
            lastY = sy;

            if (isInside) {
              ctx.save();
              ctx.beginPath();
              ctx.arc(sx, sy, 8.5 * scale, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(244, 63, 94, 0.25)';
              ctx.fill();
              ctx.setLineDash([3 * scale, 1.8 * scale]);
              ctx.strokeStyle = '#f43f5e';
              ctx.lineWidth = 1.5 * scale;
              ctx.stroke();
              ctx.setLineDash([]);

              const arm = 2.8 * scale;
              ctx.beginPath();
              ctx.moveTo(sx - arm, sy - arm);
              ctx.lineTo(sx + arm, sy + arm);
              ctx.moveTo(sx + arm, sy - arm);
              ctx.lineTo(sx - arm, sy + arm);
              ctx.lineCap = 'round';
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = 1.6 * scale;
              ctx.stroke();
              ctx.strokeStyle = '#e11d48';
              ctx.lineWidth = 1.0 * scale;
              ctx.stroke();
              ctx.restore();
            }

            ctx.beginPath();
            ctx.arc(sx, sy, (isInside ? 4.5 : 2.5) * scale, 0, Math.PI * 2);
            ctx.fillStyle = isInside ? '#e11d48' : s.palette.cleanFill;
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.1 * scale;
            ctx.stroke();
          }
          continue;
        }

        if (!isContourActive) {
          ctx.save();
          ctx.globalAlpha = 0.65;
          ctx.fillStyle = s.palette.unselectedDotFill;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 0.8 * scale;
          let lastX = -1e9;
          let lastY = -1e9;
          for (let ni = 0; ni < contour.nodes.length; ni++) {
            const node = contour.nodes[ni];
            const sx = node.x * vZoom + panX;
            const sy = node.y * vZoom + panY;
            if (sx < -margin || sx > cssW + margin || sy < -margin || sy > cssH + margin) continue;
            if (Math.abs(sx - lastX) < unselectedMinDist && Math.abs(sy - lastY) < unselectedMinDist) {
              continue;
            }
            lastX = sx;
            lastY = sy;
            ctx.beginPath();
            ctx.arc(sx, sy, unselectedDotRadius, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
          ctx.restore();
          continue;
        }

        const hasSpiro =
          Boolean(contour.spiroMeta?.enabled) &&
          contour.spiroMeta!.points.length === contour.nodes.length;
        const denseContour = contour.nodes.length > 250;
        let lastActiveX = -1e9;
        let lastActiveY = -1e9;

        for (let ni = 0; ni < contour.nodes.length; ni++) {
          const node = contour.nodes[ni];
          const isSelected = selectedNodeSet
            ? selectedNodeSet.has(node.id)
            : s.selectedNodeId === node.id;

          const sx = node.x * vZoom + panX;
          const sy = node.y * vZoom + panY;

          // Cull offscreen unselected nodes (selected nodes still draw handles if visible)
          if (
            !isSelected &&
            (sx < -margin || sx > cssW + margin || sy < -margin || sy > cssH + margin)
          ) {
            continue;
          }

          // Sub-pixel culling when an active contour has hundreds of tightly packed nodes
          if (
            denseContour &&
            !isSelected &&
            Math.abs(sx - lastActiveX) < 1.8 &&
            Math.abs(sy - lastActiveY) < 1.8
          ) {
            continue;
          }
          lastActiveX = sx;
          lastActiveY = sy;

          // 1. Control handles
          if (s.showHandles && (node.handleIn || node.handleOut)) {
            const drawHandle = (hxRaw: number, hyRaw: number) => {
              const hx = hxRaw * vZoom + panX;
              const hy = hyRaw * vZoom + panY;
              if (denseContour && !isSelected && Math.hypot(hx - sx, hy - sy) < 3) {
                return;
              }
              ctx!.save();
              ctx!.beginPath();
              ctx!.moveTo(sx, sy);
              ctx!.lineTo(hx, hy);
              ctx!.strokeStyle = isSelected ? s.palette.handleLineSelected : s.palette.handleLine;
              ctx!.globalAlpha = isSelected ? 0.9 : 0.6;
              ctx!.lineWidth = 1.0 * scale;
              if (isClean) {
                ctx!.setLineDash([3 * scale, 2 * scale]);
              }
              ctx!.stroke();
              ctx!.setLineDash([]);
              ctx!.globalAlpha = 1;

              ctx!.beginPath();
              ctx!.arc(hx, hy, handleDotRadius, 0, Math.PI * 2);
              ctx!.fillStyle = s.palette.handleFill;
              ctx!.fill();
              ctx!.strokeStyle = '#ffffff';
              ctx!.lineWidth = 1.0 * scale;
              ctx!.stroke();
              ctx!.restore();
            };

            if (node.handleIn) drawHandle(node.handleIn.x, node.handleIn.y);
            if (node.handleOut) drawHandle(node.handleOut.x, node.handleOut.y);
          }

          // 2. Anchor point dot & selection ring
          const isSmooth = node.type === 'smooth' || node.type === 'symmetric';
          const anchorRadius = (isSelected ? (isClean ? 3.2 : 3.8) : isClean ? 2.3 : 3.0) * scale;
          const ringRadius = anchorRadius + (isClean ? 2.0 : 2.2) * scale;
          const anchorStrokeWidth = (isClean ? 1.0 : 1.2) * scale;
          const spiroType = hasSpiro ? contour.spiroMeta!.points[ni]?.type : undefined;

          if (isSelected) {
            ctx.save();
            ctx.strokeStyle = s.palette.selectedRing;
            ctx.lineWidth = (isClean ? 1.3 : 1.4) * scale;
            ctx.setLineDash([2.5 * scale, 1.8 * scale]);
            if (isSmooth) {
              ctx.beginPath();
              ctx.arc(sx, sy, ringRadius, 0, Math.PI * 2);
              ctx.stroke();
            } else {
              drawRoundedRect(ctx, sx - ringRadius, sy - ringRadius, ringRadius * 2, ringRadius * 2, 1.2 * scale);
              ctx.stroke();
            }
            ctx.restore();
          }

          ctx.save();
          ctx.strokeStyle = s.palette.stroke;
          ctx.lineWidth = anchorStrokeWidth;
          if (spiroType === 'corner') {
            ctx.fillStyle = isSelected ? s.palette.selectedFill : '#f59e0b';
            ctx.beginPath();
            ctx.rect(sx - anchorRadius, sy - anchorRadius, anchorRadius * 2, anchorRadius * 2);
            ctx.fill();
            ctx.stroke();
          } else if (spiroType === 'g2') {
            const d = anchorRadius + 1 * scale;
            ctx.fillStyle = isSelected ? s.palette.selectedFill : '#8b5cf6';
            ctx.beginPath();
            ctx.moveTo(sx, sy - d);
            ctx.lineTo(sx + d, sy);
            ctx.lineTo(sx, sy + d);
            ctx.lineTo(sx - d, sy);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          } else if (spiroType === 'left') {
            ctx.fillStyle = isSelected ? s.palette.selectedFill : '#10b981';
            ctx.beginPath();
            ctx.moveTo(sx - (anchorRadius + 1.2 * scale), sy);
            ctx.lineTo(sx + (anchorRadius + 0.8 * scale), sy - (anchorRadius + 0.6 * scale));
            ctx.lineTo(sx + (anchorRadius + 0.8 * scale), sy + (anchorRadius + 0.6 * scale));
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          } else if (spiroType === 'right') {
            ctx.fillStyle = isSelected ? s.palette.selectedFill : '#ec4899';
            ctx.beginPath();
            ctx.moveTo(sx + (anchorRadius + 1.2 * scale), sy);
            ctx.lineTo(sx - (anchorRadius + 0.8 * scale), sy - (anchorRadius + 0.6 * scale));
            ctx.lineTo(sx - (anchorRadius + 0.8 * scale), sy + (anchorRadius + 0.6 * scale));
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          } else if (spiroType) {
            ctx.beginPath();
            ctx.arc(sx, sy, anchorRadius + 1.4 * scale, 0, Math.PI * 2);
            ctx.strokeStyle = '#06b6d4';
            ctx.lineWidth = 0.9 * scale;
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(sx, sy, anchorRadius, 0, Math.PI * 2);
            ctx.fillStyle = isSelected ? s.palette.selectedFill : '#06b6d4';
            ctx.fill();
            ctx.strokeStyle = s.palette.stroke;
            ctx.lineWidth = anchorStrokeWidth;
            ctx.stroke();
          } else if (isSmooth) {
            ctx.beginPath();
            ctx.arc(sx, sy, anchorRadius, 0, Math.PI * 2);
            ctx.fillStyle = isSelected
              ? s.palette.selectedFill
              : isClean
              ? s.palette.cleanFill
              : s.palette.smoothFill;
            ctx.fill();
            ctx.stroke();
          } else {
            ctx.fillStyle = isSelected ? s.palette.selectedFill : s.palette.cornerFill;
            drawRoundedRect(ctx, sx - anchorRadius, sy - anchorRadius, anchorRadius * 2, anchorRadius * 2, 0.6 * scale);
            ctx.fill();
            ctx.stroke();
          }
          ctx.restore();
        }
      }
    };

    useEffect(() => {
      if (!enabled) return;
      drawOverlay.current();

      // Live viewport & hover updates are already rAF-batched at the gesture
      // source right alongside <g>/<svg> DOM mutations; drawing synchronously
      // here keeps the 2D canvas overlay locked to the exact same frame.
      const handleLiveUpdate = () => {
        drawOverlay.current();
      };

      const unsubViewport = subscribeLiveViewport(handleLiveUpdate);
      const unsubHover = isEraserNodeMode ? subscribeHoverCanvasPos(handleLiveUpdate) : undefined;
      return () => {
        unsubViewport();
        unsubHover?.();
      };
    }, [
      enabled,
      width,
      height,
      zoom,
      pan,
      contours,
      toolMode,
      eraserMode,
      eraserSize,
      selectedContourId,
      selectedContourIds,
      selectedNodeId,
      selectedNodeIds,
      nodeStyle,
      isLight,
      isEraserNodeMode,
      palette,
      preferences.anchorScale,
    ]);

    if (!enabled) return null;

    return (
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 w-full h-full block"
        aria-hidden="true"
        data-testid="bezier-node-canvas-overlay"
      />
    );
  }
);
