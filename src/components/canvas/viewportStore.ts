import { useEffect, useSyncExternalStore } from 'react';
import type { RefObject } from 'react';
import type { Point } from '../../types';
import { isGpuCssTransformActive, subscribeGpuCssTransformEnd } from './hooks/gpuSvgTransform';

export interface LiveViewportState {
  zoom: number;
  pan: Point;
}

/**
 * Live viewport transform (zoom & pan), held outside React state.
 *
 * Zoom listeners are tracked separately from full (zoom + pan) listeners so
 * panning / scrolling never triggers re-renders in zoom-only layers.
 *
 * Zoom notifications are throttled: a zoom change smaller than
 * ZOOM_NOTIFY_THRESHOLD (relative) does not notify zoom-only listeners.
 * The stored value is always updated, so the next React render (e.g. the
 * zoom commit that follows a gesture) reads the exact latest zoom. This
 * keeps slow zooms from re-rendering every layer on every frame while the
 * visible error stays below ~0.2% (under 0.03 screen px for a 14px handle).
 *
 * Before the store is first synced, the hooks fall back to the canvas's
 * initial React state (INITIAL_LIVE_ZOOM / INITIAL_LIVE_PAN). Layers must
 * not receive zoom/pan as props for this: the prop would change on every
 * zoom commit and defeat their React.memo, re-rendering them a second time
 * right after the live subscription already updated them.
 */
export const INITIAL_LIVE_ZOOM = 0.55;
export const INITIAL_LIVE_PAN: Point = { x: 0, y: 0 };
let liveViewport: LiveViewportState | null = null;
let liveRulerViewport: LiveViewportState | null = null;
const viewportListeners = new Set<() => void>();
const zoomListeners = new Set<() => void>();
const rulerListeners = new Set<() => void>();

const DEFAULT_FALLBACK_VIEWPORT: LiveViewportState = {
  zoom: INITIAL_LIVE_ZOOM,
  pan: { ...INITIAL_LIVE_PAN },
};

const ZOOM_NOTIFY_THRESHOLD = 0.002;
let lastNotifiedZoom: number | null = null;

export function setLiveViewport(zoom: number, pan: Point): void {
  const prevZoom = liveViewport?.zoom;
  const unchanged =
    liveViewport &&
    liveViewport.zoom === zoom &&
    liveViewport.pan.x === pan.x &&
    liveViewport.pan.y === pan.y &&
    liveRulerViewport === null;
  if (unchanged) {
    return;
  }
  liveViewport = { zoom, pan: { x: pan.x, y: pan.y } };
  liveRulerViewport = null;
  viewportListeners.forEach((listener) => listener());
  rulerListeners.forEach((listener) => listener());
  if (prevZoom !== zoom) {
    if (
      lastNotifiedZoom === null ||
      lastNotifiedZoom <= 0 ||
      Math.abs(zoom / lastNotifiedZoom - 1) >= ZOOM_NOTIFY_THRESHOLD
    ) {
      lastNotifiedZoom = zoom;
      zoomListeners.forEach((listener) => listener());
    }
  }
}

export function setLiveRulerViewport(zoom: number, pan: Point): void {
  if (
    liveRulerViewport &&
    liveRulerViewport.zoom === zoom &&
    liveRulerViewport.pan.x === pan.x &&
    liveRulerViewport.pan.y === pan.y
  ) {
    return;
  }
  liveRulerViewport = { zoom, pan: { x: pan.x, y: pan.y } };
  rulerListeners.forEach((listener) => listener());
}

export function clearLiveViewport(): void {
  if (liveViewport === null && liveRulerViewport === null) return;
  liveViewport = null;
  liveRulerViewport = null;
  lastNotifiedZoom = null;
  viewportListeners.forEach((listener) => listener());
  zoomListeners.forEach((listener) => listener());
  rulerListeners.forEach((listener) => listener());
}

export function getLiveViewport(): LiveViewportState | null {
  return liveViewport;
}

function getLiveRulerViewportSnapshot(): LiveViewportState {
  return liveRulerViewport ?? liveViewport ?? DEFAULT_FALLBACK_VIEWPORT;
}

function getLiveZoomOnly(): number | null {
  return liveViewport ? liveViewport.zoom : null;
}

function subscribeViewport(listener: () => void): () => void {
  viewportListeners.add(listener);
  return () => {
    viewportListeners.delete(listener);
  };
}

function subscribeRulerViewport(listener: () => void): () => void {
  rulerListeners.add(listener);
  return () => {
    rulerListeners.delete(listener);
  };
}

function subscribeZoom(listener: () => void): () => void {
  zoomListeners.add(listener);
  return () => {
    zoomListeners.delete(listener);
  };
}

export function subscribeLiveZoom(listener: () => void): () => void {
  return subscribeZoom(listener);
}

export function subscribeLiveViewport(listener: () => void): () => void {
  return subscribeViewport(listener);
}

// During a 2-finger pinch (`isGpuCssTransformActive() === true`),
// setLiveViewport updates `liveViewport` and `lastNotifiedZoom` on every rAF
// frame while `--bezier-node-scale` and `--fcs-live-inv-zoom` intentionally skip
// DOM writes to avoid double-scaling with the <svg> CSS transform. When the
// pinch commits, `setLiveViewport` is often called with the exact same final
// zoom/pan and early-returns, leaving CSS variables at the pre-pinch scale.
// Re-notify zoom listeners as soon as the GPU CSS transform ends so memoized
// layers (like BezierNodeControlsLayer) resync immediately.
subscribeGpuCssTransformEnd(() => {
  if (liveViewport !== null) {
    lastNotifiedZoom = liveViewport.zoom;
    zoomListeners.forEach((listener) => listener());
  }
});

/**
 * Live zoom as CSS variables, written directly to the DOM.
 *
 * Layers that only need a constant screen size (stroke widths, dash
 * lengths, label sizes and offsets, handle radii) read these variables
 * with `calc()` instead of subscribing through `useLiveViewportZoom`, so
 * wheel/pinch gestures track the live zoom with zero React re-renders.
 * This mirrors the `--bezier-node-scale` mechanism in
 * BezierNodeControlsLayer. The variable is updated from the non-React
 * zoom subscription, so it follows gestures; the 0.2% notification
 * threshold already throttles the writes, and a stale value is off by
 * less than 0.2% (the same tolerance the store documents for the
 * subscribers). The fallback `1` in the `calc()` expressions means
 * "zoom 1" when the variable has not been written yet (first paint).
 */
export const LIVE_INV_ZOOM_CSS_VAR = '--fcs-live-inv-zoom';
export const LIVE_ZOOM_CSS_VAR = '--fcs-live-zoom';

/** `calc(var(--fcs-live-inv-zoom, 1) * Npx)`: N screen px at any zoom. */
export function liveInvZoomCalc(px: number): string {
  return `calc(var(${LIVE_INV_ZOOM_CSS_VAR}, 1) * ${px}px)`;
}

/** Dash lengths that stay constant on screen, e.g. `liveDashCalc(6, 4)`. */
export function liveDashCalc(...lengths: number[]): string {
  return lengths.map((n) => liveInvZoomCalc(n)).join(' ');
}

/**
 * Keeps the live-zoom CSS variables in sync on the given element.
 * The element is normally the canvas `<svg>` in CanvasSvgStage, so the
 * variables inherit to every layer inside it. The initial value is also
 * set inline from the render (see CanvasSvgStage) so the first paint
 * already has the right value; this effect only keeps it live afterwards.
 */
export function useLiveZoomCssVars(targetRef: RefObject<SVGSVGElement | null>): void {
  useEffect(() => {
    const sync = () => {
      if (isGpuCssTransformActive()) return;
      const el = targetRef.current;
      if (!el) return;
      const z = getLiveViewport()?.zoom ?? INITIAL_LIVE_ZOOM;
      const safeZ = z > 0 && Number.isFinite(z) ? z : 1;
      const inv = String(1 / safeZ);
      const fwd = String(safeZ);
      if (el.style.getPropertyValue(LIVE_INV_ZOOM_CSS_VAR) !== inv) {
        el.style.setProperty(LIVE_INV_ZOOM_CSS_VAR, inv);
      }
      if (el.style.getPropertyValue(LIVE_ZOOM_CSS_VAR) !== fwd) {
        el.style.setProperty(LIVE_ZOOM_CSS_VAR, fwd);
      }
    };
    sync();
    return subscribeLiveZoom(sync);
  }, [targetRef]);
}

export function useLiveViewport(): LiveViewportState {
  const storeValue = useSyncExternalStore(subscribeViewport, getLiveViewport);
  return storeValue ?? { zoom: INITIAL_LIVE_ZOOM, pan: { ...INITIAL_LIVE_PAN } };
}

export function useLiveRulerViewport(): LiveViewportState {
  const gesturing = isGpuCssTransformActive();
  const storeValue = useSyncExternalStore(
    subscribeRulerViewport,
    gesturing ? () => liveRulerViewport ?? liveViewport ?? DEFAULT_FALLBACK_VIEWPORT : getLiveRulerViewportSnapshot
  );
  return storeValue ?? { zoom: INITIAL_LIVE_ZOOM, pan: { ...INITIAL_LIVE_PAN } };
}

export function useLiveViewportZoom(): number {
  const storeZoom = useSyncExternalStore(subscribeZoom, getLiveZoomOnly);
  return storeZoom ?? INITIAL_LIVE_ZOOM;
}
