import { Point } from '../../../types';

export interface GpuSvgTransformState {
  baseZoom: number;
  basePan: Point;
  overscanX: number;
  overscanY: number;
  vw: number;
  vh: number;
  generation: number;
}

const OVERSCAN_RATIO = 0.3;
const NO_OVERSCAN_CLIP_PAD = 2;
const MAX_REL_SCALE = 1.75;
const MIN_REL_SCALE = 0.62;

// Number of GPU gesture transforms currently in flight (wheel and/or pinch).
// The viewport refs are mutated imperatively during a gesture and only synced
// back to React state at commit time, so a React re-render mid-gesture must
// not reset them to the (stale) React state. useCanvasViewport reads this
// flag to skip its render-time ref sync while a gesture is active. The count
// is balanced: begin increments only when a new gesture state is created,
// commit decrements only when a gesture state existed.
let activeGpuGestureCount = 0;

// Number of direct-DOM <g> viewport gestures (e.g. plain mouse wheel scroll,
// hand pan) currently in flight. Keeps useCanvasViewport from clobbering
// panRef while CanvasSvgStage renders <g> from panRef/zoomRef instead of
// stale React state.
let activeDirectViewportCount = 0;

// Generation counter for in-flight GPU transforms. A React-driven viewport
// change (zoom button, fit/100%) commits any pending GPU transform to the
// <g> and then invalidates the gesture state, so a later apply/commit from
// the gesture hook must not resurrect the stale base.
let gpuTransformGeneration = 0;

// Cancel callbacks for the in-flight viewport rAFs owned by different hooks
// (wheel in useCanvasNativeGestures, pinch/hand-pan in
// useCanvasPointerDispatcher). The hooks run in separate effects and cannot
// call each other, so a React-driven viewport change (commitPendingGpuTransform)
// or the start of the other gesture cancels the pending rAFs through this
// registry instead of letting a stale frame rewrite <g> from an old target.
type ViewportRafCanceller = () => void;
const viewportRafCancellers = new Map<string, ViewportRafCanceller>();

type GpuCssEndListener = () => void;
const gpuCssEndListeners = new Set<GpuCssEndListener>();

export function subscribeGpuCssTransformEnd(listener: GpuCssEndListener): () => void {
  gpuCssEndListeners.add(listener);
  return () => {
    gpuCssEndListeners.delete(listener);
  };
}

function notifyGpuCssTransformEnded(): void {
  gpuCssEndListeners.forEach((listener) => listener());
}

export function registerViewportRafCanceller(key: string, cancel: ViewportRafCanceller): void {
  viewportRafCancellers.set(key, cancel);
}

export function unregisterViewportRafCanceller(key: string, cancel: ViewportRafCanceller): void {
  if (viewportRafCancellers.get(key) === cancel) {
    viewportRafCancellers.delete(key);
  }
}

/** Cancels one registered viewport rAF (and its pending update, if any). */
export function cancelViewportRaf(key: string): void {
  viewportRafCancellers.get(key)?.();
}

/** Cancels every registered viewport rAF (and their pending updates). */
export function cancelAllViewportRafs(): void {
  viewportRafCancellers.forEach((cancel) => cancel());
}

export function isGpuGestureActive(): boolean {
  return activeGpuGestureCount > 0 || activeDirectViewportCount > 0;
}

export function isGpuCssTransformActive(): boolean {
  return activeGpuGestureCount > 0;
}

export function isDirectViewportGestureActive(): boolean {
  return activeDirectViewportCount > 0;
}

export function getGpuTransformGeneration(): number {
  return gpuTransformGeneration;
}

export function beginDirectViewportGesture(): void {
  activeDirectViewportCount++;
}

export function endDirectViewportGesture(): void {
  if (activeDirectViewportCount > 0) {
    activeDirectViewportCount--;
  }
}

/** Ends all in-flight GPU gestures (called after a React-driven viewport change commits the pending transform to the <g>). */
export function invalidateGpuTransforms(): void {
  const wasCssActive = activeGpuGestureCount > 0;
  gpuTransformGeneration++;
  activeGpuGestureCount = 0;
  activeDirectViewportCount = 0;
  if (wasCssActive) {
    notifyGpuCssTransformEnded();
  }
}

/**
 * Ends only the in-flight GPU CSS gesture (pinch). A React-driven viewport
 * change that only has to settle a direct <g> gesture (wheel / hand pan)
 * must not bump the generation or clear the pinch count, or a concurrently
 * running pinch loses its state (finding 29).
 */
export function invalidateGpuCssGesture(): void {
  const wasCssActive = activeGpuGestureCount > 0;
  gpuTransformGeneration++;
  activeGpuGestureCount = 0;
  if (wasCssActive) {
    notifyGpuCssTransformEnded();
  }
}

/**
 * Ends only the in-flight direct <g> gestures (wheel / hand pan). Does not
 * bump the generation: a concurrently running pinch keeps its state and
 * its count (finding 29).
 */
export function invalidateDirectViewportGesture(): void {
  activeDirectViewportCount = 0;
}

/** Ends one in-flight GPU gesture (used by the window pointerup fallback, which clears the DOM transform without going through commit). */
export function endGpuGesture(): void {
  if (activeGpuGestureCount > 0) {
    activeGpuGestureCount--;
    if (activeGpuGestureCount === 0) {
      notifyGpuCssTransformEnded();
    }
  }
}

export function setSvgGesturingAttr(svgEl: SVGSVGElement | null | undefined, active: boolean): void {
  if (!svgEl) return;
  if (active) {
    if (svgEl.getAttribute('data-gesturing') !== 'true') {
      svgEl.setAttribute('data-gesturing', 'true');
    }
  } else {
    svgEl.removeAttribute('data-gesturing');
  }
}

export function clearSvgOverscan(svgEl: SVGSVGElement | null | undefined): void {
  if (!svgEl) return;
  if (
    !svgEl.hasAttribute('viewBox') &&
    !svgEl.style.left &&
    !svgEl.style.top &&
    !svgEl.style.width &&
    !svgEl.style.height
  ) {
    return;
  }
  svgEl.style.left = '';
  svgEl.style.top = '';
  svgEl.style.right = '';
  svgEl.style.bottom = '';
  svgEl.style.width = '';
  svgEl.style.height = '';
  svgEl.style.transformOrigin = '0 0';
  svgEl.removeAttribute('viewBox');
}

function applySvgOverscan(
  svgEl: SVGSVGElement,
  vw: number,
  vh: number,
  overscanX: number,
  overscanY: number
): void {
  svgEl.style.left = `${-overscanX}px`;
  svgEl.style.top = `${-overscanY}px`;
  svgEl.style.right = 'auto';
  svgEl.style.bottom = 'auto';
  svgEl.style.width = `${vw + overscanX * 2}px`;
  svgEl.style.height = `${vh + overscanY * 2}px`;
  svgEl.style.transformOrigin = `${overscanX}px ${overscanY}px`;
  svgEl.setAttribute(
    'viewBox',
    `${-overscanX} ${-overscanY} ${vw + overscanX * 2} ${vh + overscanY * 2}`
  );
}

/** Creates a gesture state without a <g> element (pinch start when the canvas is not mounted). Counts as an in-flight gesture, like begin does. */
export function createGpuSvgTransformState(
  baseZoom: number,
  basePan: Point,
  vw: number,
  vh: number
): GpuSvgTransformState {
  activeGpuGestureCount++;
  return {
    baseZoom,
    basePan: { x: basePan.x, y: basePan.y },
    overscanX: 0,
    overscanY: 0,
    vw,
    vh,
    generation: gpuTransformGeneration,
  };
}

export function beginGpuSvgGestureTransform(
  g: SVGGElement,
  baseZoom: number,
  basePan: Point,
  vw: number,
  vh: number,
  stateRef: { current: GpuSvgTransformState | null }
): void {
  const svgEl = g.ownerSVGElement;
  if (svgEl) {
    if (svgEl.style.transform) {
      svgEl.style.transform = '';
    }
    clearSvgOverscan(svgEl);
    setSvgGesturingAttr(svgEl, true);
  }
  // A state left over from a gesture whose count was already ended
  // (e.g. the window pointerup fallback ending a pinch that finished
  // outside the canvas, or invalidateGpuTransforms() resetting the count
  // after a React-driven viewport change) must count again on the next
  // begin, or isGpuGestureActive() stays false for the whole next gesture
  // and a re-render resets the viewport refs to the pre-gesture values.
  // A live gesture always has a count > 0, so count === 0 with a
  // non-null state can only mean the stale state above.
  if (stateRef.current === null || activeGpuGestureCount === 0) {
    activeGpuGestureCount++;
  }
  g.setAttribute('transform', `translate(${basePan.x}, ${basePan.y}) scale(${baseZoom})`);
  stateRef.current = {
    baseZoom,
    basePan: { x: basePan.x, y: basePan.y },
    overscanX: 0,
    overscanY: 0,
    vw,
    vh,
    generation: gpuTransformGeneration,
  };
}

export function applyGpuSvgGestureTransform({
  g,
  targetZoom,
  targetPan,
  vw,
  vh,
  stateRef,
}: {
  g: SVGGElement;
  targetZoom: number;
  targetPan: Point;
  vw: number;
  vh: number;
  stateRef: { current: GpuSvgTransformState | null };
}): void {
  const svgEl = g.ownerSVGElement;

  // A React-driven viewport change (zoom button, fit/100%) commits the
  // pending transform and invalidates this state. Drop the queued target
  // instead of re-basing from it: the committed viewport is already the
  // current one, and re-basing would rewrite <g> with the pre-reset
  // target and resurrect the old gesture on the next frame. Checked
  // before marking the svg as gesturing, so a dropped frame leaves no
  // stale data-gesturing attribute behind.
  if (stateRef.current && stateRef.current.generation !== gpuTransformGeneration) {
    stateRef.current = null;
    return;
  }

  setSvgGesturingAttr(svgEl, true);

  let base = stateRef.current;
  if (!base) {
    base = {
      baseZoom: targetZoom,
      basePan: { x: targetPan.x, y: targetPan.y },
      overscanX: 0,
      overscanY: 0,
      vw,
      vh,
      generation: gpuTransformGeneration,
    };
    stateRef.current = base;
    activeGpuGestureCount++;
    if (svgEl && svgEl.style.transform) {
      svgEl.style.transform = '';
    }
    g.setAttribute('transform', `translate(${targetPan.x}, ${targetPan.y}) scale(${targetZoom})`);
    return;
  }

  const effectiveVw = vw > 0 ? vw : base.vw;
  const effectiveVh = vh > 0 ? vh : base.vh;
  if (!svgEl || effectiveVw <= 0 || effectiveVh <= 0 || base.baseZoom <= 0) {
    // Direct <g> fallback: no CSS delta is applied, so a stale CSS transform
    // from an earlier frame must not stay composed on top of it. The state
    // base is moved to the target as well, so a later frame does not compute
    // a delta from the stale base while <g> already shows the target.
    if (svgEl && svgEl.style.transform) {
      svgEl.style.transform = '';
    }
    g.setAttribute('transform', `translate(${targetPan.x}, ${targetPan.y}) scale(${targetZoom})`);
    stateRef.current = {
      ...base,
      baseZoom: targetZoom,
      basePan: { x: targetPan.x, y: targetPan.y },
      vw: effectiveVw,
      vh: effectiveVh,
    };
    return;
  }

  const relScale = targetZoom / base.baseZoom;
  const tx = targetPan.x - relScale * base.basePan.x;
  const ty = targetPan.y - relScale * base.basePan.y;
  const visMinX = -tx / relScale;
  const visMaxX = (effectiveVw - tx) / relScale;
  const visMinY = -ty / relScale;
  const visMaxY = (effectiveVh - ty) / relScale;

  const viewportChanged =
    (base.overscanX > 0 || base.overscanY > 0) &&
    (effectiveVw !== base.vw || effectiveVh !== base.vh);
  const needsRebaseForScale = relScale > MAX_REL_SCALE || relScale < MIN_REL_SCALE;

  // Lazy overscan activation:
  // Zoom-in stays inside [0, vw] x [0, vh] with zero overscan overhead.
  // Zoom-out (or panning past edges) expands SVG bounds with overscan once so
  // subsequent zoom-out frames remain pure GPU CSS transforms without re-rasterization.
  const clipPadX = base.overscanX > 0 ? base.overscanX : NO_OVERSCAN_CLIP_PAD;
  const clipPadY = base.overscanY > 0 ? base.overscanY : NO_OVERSCAN_CLIP_PAD;
  const exceedsCurrentClip =
    visMinX < -clipPadX ||
    visMaxX > effectiveVw + clipPadX ||
    visMinY < -clipPadY ||
    visMaxY > effectiveVh + clipPadY;

  if (exceedsCurrentClip && base.overscanX === 0 && base.overscanY === 0) {
    const ox = Math.ceil(effectiveVw * OVERSCAN_RATIO);
    const oy = Math.ceil(effectiveVh * OVERSCAN_RATIO);
    applySvgOverscan(svgEl, effectiveVw, effectiveVh, ox, oy);
    base.overscanX = ox;
    base.overscanY = oy;
    base.vw = effectiveVw;
    base.vh = effectiveVh;

    if (
      !needsRebaseForScale &&
      visMinX >= -ox &&
      visMaxX <= effectiveVw + ox &&
      visMinY >= -oy &&
      visMaxY <= effectiveVh + oy
    ) {
      svgEl.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${relScale})`;
      return;
    }
  }

  const activePadX = base.overscanX > 0 ? base.overscanX : NO_OVERSCAN_CLIP_PAD;
  const activePadY = base.overscanY > 0 ? base.overscanY : NO_OVERSCAN_CLIP_PAD;
  const needsRebaseForClip =
    visMinX < -activePadX ||
    visMaxX > effectiveVw + activePadX ||
    visMinY < -activePadY ||
    visMaxY > effectiveVh + activePadY;

  if (!viewportChanged && !needsRebaseForClip && !needsRebaseForScale) {
    svgEl.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${relScale})`;
    return;
  }

  // Rebase SVG <g> while preserving (or updating) overscan margin for continued zoom-out.
  svgEl.style.transform = '';
  let nextOx = base.overscanX;
  let nextOy = base.overscanY;
  if (viewportChanged) {
    nextOx = Math.ceil(effectiveVw * OVERSCAN_RATIO);
    nextOy = Math.ceil(effectiveVh * OVERSCAN_RATIO);
    applySvgOverscan(svgEl, effectiveVw, effectiveVh, nextOx, nextOy);
  }
  g.setAttribute('transform', `translate(${targetPan.x}, ${targetPan.y}) scale(${targetZoom})`);
  stateRef.current = {
    baseZoom: targetZoom,
    basePan: { x: targetPan.x, y: targetPan.y },
    overscanX: nextOx,
    overscanY: nextOy,
    vw: effectiveVw,
    vh: effectiveVh,
    // A rebase continues the same gesture; the generation is preserved so
    // the next frame does not treat this state as invalidated.
    generation: base.generation,
  };
}

export function commitGpuSvgGestureTransform(
  g: SVGGElement | null | undefined,
  finalZoom: number,
  finalPan: Point,
  stateRef: { current: GpuSvgTransformState | null }
): void {
  // A state invalidated by a React-driven viewport change was already
  // accounted for (invalidateGpuTransforms reset the count); only a current
  // generation decrements it.
  let endedCssGesture = false;
  if (stateRef.current !== null && stateRef.current.generation === gpuTransformGeneration) {
    const prevCount = activeGpuGestureCount;
    activeGpuGestureCount = Math.max(0, activeGpuGestureCount - 1);
    endedCssGesture = prevCount > 0 && activeGpuGestureCount === 0;
  }
  if (g) {
    const svgEl = g.ownerSVGElement;
    if (svgEl) {
      if (svgEl.style.transform) {
        svgEl.style.transform = '';
      }
      clearSvgOverscan(svgEl);
      setSvgGesturingAttr(svgEl, false);
    }
    g.setAttribute('transform', `translate(${finalPan.x}, ${finalPan.y}) scale(${finalZoom})`);
  }
  stateRef.current = null;
  if (endedCssGesture) {
    notifyGpuCssTransformEnded();
  }
}
