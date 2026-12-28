import type React from 'react';
import type { Point } from '../../../types';
import { setLiveViewport } from '../viewportStore';
import { getGpuTransformGeneration } from './gpuSvgTransform';

export interface ApplyHandPanMoveOptions {
  pointerId: number;
  clientX: number;
  clientY: number;
  activePanPointerIdRef: React.MutableRefObject<number | null>;
  lastHandPanPanRef: React.MutableRefObject<Point | null>;
  panRef: React.MutableRefObject<Point>;
  panStartRef: React.MutableRefObject<Point>;
  zoomRef: React.MutableRefObject<number>;
  clampPan?: (pan: Point, zoom: number) => Point;
  canvasGroupRef?: React.RefObject<SVGGElement | null>;
  pendingPinchUpdateRef: React.MutableRefObject<{ zoom: number; pan: Point } | null>;
  pendingViewportGenerationRef: React.MutableRefObject<number>;
  pinchRafIdRef: React.MutableRefObject<number | null>;
  setSvgGesturing: (active: boolean) => void;
  setPan: (pan: Point) => void;
}

/**
 * Apply one pointermove delta during Spacebar / Hand-tool panning, folding in
 * any concurrent wheel-pan delta and committing through the GPU `<g>` transform
 * batching rAF when available.
 */
export function applyHandPanMove({
  pointerId,
  clientX,
  clientY,
  activePanPointerIdRef,
  lastHandPanPanRef,
  panRef,
  panStartRef,
  zoomRef,
  clampPan,
  canvasGroupRef,
  pendingPinchUpdateRef,
  pendingViewportGenerationRef,
  pinchRafIdRef,
  setSvgGesturing,
  setPan,
}: ApplyHandPanMoveOptions): void {
  if (activePanPointerIdRef.current !== null && pointerId !== activePanPointerIdRef.current) {
    return;
  }
  // A wheel event may have moved panRef since this pan last wrote it.
  // Fold that delta into the anchor so the wheel's pan is kept
  // instead of being overwritten by the next move (finding 17).
  const lastWrittenPan = lastHandPanPanRef.current;
  if (lastWrittenPan) {
    const externalDx = (panRef.current as { x: number; y: number }).x - lastWrittenPan.x;
    const externalDy = (panRef.current as { x: number; y: number }).y - lastWrittenPan.y;
    if (externalDx !== 0 || externalDy !== 0) {
      panStartRef.current = {
        x: panStartRef.current.x - externalDx,
        y: panStartRef.current.y - externalDy,
      };
    }
  }
  const rawPan = {
    x: clientX - panStartRef.current.x,
    y: clientY - panStartRef.current.y,
  };
  const newPan = clampPan ? clampPan(rawPan, zoomRef.current) : rawPan;
  (panRef.current as { x: number; y: number }) = newPan;
  lastHandPanPanRef.current = { x: newPan.x, y: newPan.y };
  if (canvasGroupRef?.current) {
    pendingPinchUpdateRef.current = { zoom: zoomRef.current, pan: newPan };
    pendingViewportGenerationRef.current = getGpuTransformGeneration();
    if (pinchRafIdRef.current === null) {
      pinchRafIdRef.current = requestAnimationFrame(() => {
        pinchRafIdRef.current = null;
        const pending = pendingPinchUpdateRef.current;
        if (!pending) return;
        pendingPinchUpdateRef.current = null;
        // A React-driven viewport change since this frame was queued
        // already committed the new viewport; drop the stale pan
        // instead of rewriting <g> (and the live viewport) with it.
        if (pendingViewportGenerationRef.current !== getGpuTransformGeneration()) {
          return;
        }
        setLiveViewport(pending.zoom, pending.pan);
        const g = canvasGroupRef.current;
        if (g) {
          setSvgGesturing(true);
          g.setAttribute('transform', `translate(${pending.pan.x}, ${pending.pan.y}) scale(${pending.zoom})`);
        }
      });
    }
  } else {
    setLiveViewport(zoomRef.current, newPan);
    setPan(newPan);
  }
}
