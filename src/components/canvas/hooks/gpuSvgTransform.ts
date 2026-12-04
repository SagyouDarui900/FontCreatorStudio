import { Point } from '../../../types';

export interface GpuSvgTransformState {
  baseZoom: number;
  basePan: Point;
  overscanX: number;
  overscanY: number;
  vw: number;
  vh: number;
}

const OVERSCAN_RATIO = 0.65;
const NO_OVERSCAN_CLIP_PAD = 2;
const MAX_REL_SCALE = 1.75;
const MIN_REL_SCALE = 0.62;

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
  g.setAttribute('transform', `translate(${basePan.x}, ${basePan.y}) scale(${baseZoom})`);
  stateRef.current = {
    baseZoom,
    basePan: { x: basePan.x, y: basePan.y },
    overscanX: 0,
    overscanY: 0,
    vw,
    vh,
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
    };
    stateRef.current = base;
    g.setAttribute('transform', `translate(${targetPan.x}, ${targetPan.y}) scale(${targetZoom})`);
    return;
  }

  const effectiveVw = vw > 0 ? vw : base.vw;
  const effectiveVh = vh > 0 ? vh : base.vh;
  if (!svgEl || effectiveVw <= 0 || effectiveVh <= 0 || base.baseZoom <= 0) {
    g.setAttribute('transform', `translate(${targetPan.x}, ${targetPan.y}) scale(${targetZoom})`);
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
  };
}

export function commitGpuSvgGestureTransform(
  g: SVGGElement | null | undefined,
  finalZoom: number,
  finalPan: Point,
  stateRef: { current: GpuSvgTransformState | null }
): void {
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
}
