// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  GpuSvgTransformState,
  beginGpuSvgGestureTransform,
  applyGpuSvgGestureTransform,
  commitGpuSvgGestureTransform,
  endGpuGesture,
  invalidateGpuTransforms,
  invalidateGpuCssGesture,
  invalidateDirectViewportGesture,
  isGpuGestureActive,
  isGpuCssTransformActive,
  isDirectViewportGestureActive,
  beginDirectViewportGesture,
  endDirectViewportGesture,
  getGpuTransformGeneration,
  clearSvgOverscan,
  setSvgGesturingAttr,
} from './gpuSvgTransform';

function createSvgRig() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  svg.appendChild(g);
  document.body.appendChild(svg);
  return {
    svg,
    g,
    cleanup: () => svg.remove(),
  };
}

describe('gpuSvgTransform', () => {
  it('keeps zero overscan overhead during in-bounds zoom-in', () => {
    const { svg, g, cleanup } = createSvgRig();
    const stateRef: { current: GpuSvgTransformState | null } = { current: null };

    beginGpuSvgGestureTransform(g, 1, { x: 0, y: 0 }, 800, 600, stateRef);
    applyGpuSvgGestureTransform({
      g,
      targetZoom: 1.25,
      targetPan: { x: -100, y: -75 },
      vw: 800,
      vh: 600,
      stateRef,
    });

    expect(svg.hasAttribute('viewBox')).toBe(false);
    expect(svg.style.left).toBe('');
    expect(svg.style.transform).toContain('translate3d(-100px, -75px, 0');
    expect(svg.style.transform).toContain('scale(1.25)');
    expect(g.getAttribute('transform')).toBe('translate(0, 0) scale(1)');

    commitGpuSvgGestureTransform(g, 1.25, { x: -100, y: -75 }, stateRef);
    expect(svg.style.transform).toBe('');
    expect(svg.getAttribute('data-gesturing')).toBeNull();
    expect(g.getAttribute('transform')).toBe('translate(-100, -75) scale(1.25)');
    expect(stateRef.current).toBeNull();
    cleanup();
  });

  it('activates lazy overscan once on zoom-out and keeps <g> unmutated across frames', () => {
    const { svg, g, cleanup } = createSvgRig();
    const stateRef: { current: GpuSvgTransformState | null } = { current: null };

    beginGpuSvgGestureTransform(g, 1, { x: 0, y: 0 }, 800, 600, stateRef);

    // Zoom out around viewport center (400, 300) across multiple frames
    for (const scale of [0.98, 0.92, 0.85, 0.74, 0.65]) {
      const pan = { x: 400 * (1 - scale), y: 300 * (1 - scale) };
      applyGpuSvgGestureTransform({
        g,
        targetZoom: scale,
        targetPan: pan,
        vw: 800,
        vh: 600,
        stateRef,
      });
      expect(g.getAttribute('transform')).toBe('translate(0, 0) scale(1)');
      expect(svg.style.transform).toContain(`scale(${scale})`);
    }

    // Overscan covers [-520, 1320] x [-390, 990] (65% of 800x600)
    expect(svg.getAttribute('viewBox')).toBe('-520 -390 1840 1380');
    expect(svg.style.left).toBe('-520px');
    expect(svg.style.top).toBe('-390px');
    expect(svg.style.width).toBe('1840px');
    expect(svg.style.height).toBe('1380px');
    expect(svg.style.transformOrigin).toBe('520px 390px');

    commitGpuSvgGestureTransform(g, 0.65, { x: 140, y: 105 }, stateRef);
    expect(svg.hasAttribute('viewBox')).toBe(false);
    expect(svg.style.left).toBe('');
    expect(svg.style.top).toBe('');
    expect(svg.style.width).toBe('');
    expect(svg.style.height).toBe('');
    expect(['0 0', '0px 0px']).toContain(svg.style.transformOrigin);
    expect(svg.style.transform).toBe('');
    expect(g.getAttribute('transform')).toBe('translate(140, 105) scale(0.65)');
    cleanup();
  });

  it('handles edge-anchored zoom-out up to 0.63x without intermediate <g> rebasing, then preserves overscan across 0.62x rebase', () => {
    const { svg, g, cleanup } = createSvgRig();
    const stateRef: { current: GpuSvgTransformState | null } = { current: null };

    beginGpuSvgGestureTransform(g, 1, { x: 0, y: 0 }, 1000, 800, stateRef);

    // Zoom out anchored at top-left (0,0) and bottom-right (1000,800) at 0.63x
    applyGpuSvgGestureTransform({
      g,
      targetZoom: 0.63,
      targetPan: { x: 0, y: 0 },
      vw: 1000,
      vh: 800,
      stateRef,
    });
    expect(g.getAttribute('transform')).toBe('translate(0, 0) scale(1)');
    expect(svg.style.transform).toContain('translate3d(0px, 0px, 0');
    expect(svg.style.transform).toContain('scale(0.63)');

    // Crossing below MIN_REL_SCALE (0.62) rebases <g> once while keeping overscan active
    applyGpuSvgGestureTransform({
      g,
      targetZoom: 0.55,
      targetPan: { x: 0, y: 0 },
      vw: 1000,
      vh: 800,
      stateRef,
    });
    expect(g.getAttribute('transform')).toBe('translate(0, 0) scale(0.55)');
    expect(svg.style.transform).toBe('');
    expect(svg.getAttribute('viewBox')).toBe('-650 -520 2300 1840');

    // Subsequent zoom-out frame runs on GPU relative to the new 0.55 base
    applyGpuSvgGestureTransform({
      g,
      targetZoom: 0.45,
      targetPan: { x: 0, y: 0 },
      vw: 1000,
      vh: 800,
      stateRef,
    });
    expect(g.getAttribute('transform')).toBe('translate(0, 0) scale(0.55)');
    expect(svg.style.transform).toContain('scale(');

    commitGpuSvgGestureTransform(g, 0.45, { x: 0, y: 0 }, stateRef);
    expect(svg.hasAttribute('viewBox')).toBe(false);
    cleanup();
  });

  it('re-counts a pinch begun after the window pointerup fallback ended the previous one', () => {
    const { g, cleanup } = createSvgRig();
    const stateRef: { current: GpuSvgTransformState | null } = { current: null };

    beginGpuSvgGestureTransform(g, 1, { x: 0, y: 0 }, 800, 600, stateRef);
    expect(isGpuGestureActive()).toBe(true);

    // The window pointerup fallback ends the count but cannot clear the
    // dispatcher's pinch state, so the state stays non-null here.
    endGpuGesture();
    expect(isGpuGestureActive()).toBe(false);
    expect(stateRef.current).not.toBeNull();

    // The next pinch must count again, or the gesture runs with the
    // guard down and a re-render resets the viewport refs.
    beginGpuSvgGestureTransform(g, 1.25, { x: -100, y: -75 }, 800, 600, stateRef);
    expect(isGpuGestureActive()).toBe(true);

    commitGpuSvgGestureTransform(g, 1.25, { x: -100, y: -75 }, stateRef);
    expect(isGpuGestureActive()).toBe(false);
    expect(stateRef.current).toBeNull();
    cleanup();
  });

  it('drops a queued pinch frame after a React-driven viewport change invalidated the gesture', () => {
    const { svg, g, cleanup } = createSvgRig();
    const stateRef: { current: GpuSvgTransformState | null } = { current: null };

    beginGpuSvgGestureTransform(g, 1, { x: 0, y: 0 }, 800, 600, stateRef);
    // Simulate resetView / fit committing the pending transform to the
    // DOM (as commitPendingGpuTransform does), then invalidating the
    // gesture state.
    svg.style.transform = '';
    clearSvgOverscan(svg);
    setSvgGesturingAttr(svg, false);
    g.setAttribute('transform', 'translate(50, 50) scale(2)');
    invalidateGpuTransforms();
    expect(isGpuGestureActive()).toBe(false);

    applyGpuSvgGestureTransform({
      g,
      targetZoom: 1.25,
      targetPan: { x: -100, y: -75 },
      vw: 800,
      vh: 600,
      stateRef,
    });

    // The stale pre-reset target must not be written back to <g>, re-based,
    // or counted as a live gesture.
    expect(g.getAttribute('transform')).toBe('translate(50, 50) scale(2)');
    expect(stateRef.current).toBeNull();
    expect(isGpuGestureActive()).toBe(false);
    expect(svg.getAttribute('data-gesturing')).toBeNull();
    cleanup();
  });

  it('invalidateGpuCssGesture ends only the pinch, leaving a direct gesture counted', () => {
    const { g, cleanup } = createSvgRig();
    const stateRef: { current: GpuSvgTransformState | null } = { current: null };

    beginGpuSvgGestureTransform(g, 1, { x: 0, y: 0 }, 800, 600, stateRef);
    beginDirectViewportGesture();
    expect(isGpuCssTransformActive()).toBe(true);
    expect(isDirectViewportGestureActive()).toBe(true);
    const generationBefore = getGpuTransformGeneration();

    invalidateGpuCssGesture();

    expect(getGpuTransformGeneration()).toBe(generationBefore + 1);
    expect(isGpuCssTransformActive()).toBe(false);
    expect(isDirectViewportGestureActive()).toBe(true);
    expect(isGpuGestureActive()).toBe(true);
    // The pinch commit after a targeted invalidation must not underflow
    // the (already ended) CSS count.
    commitGpuSvgGestureTransform(g, 1, { x: 0, y: 0 }, stateRef);
    expect(isGpuCssTransformActive()).toBe(false);
    endDirectViewportGesture();
    expect(isGpuGestureActive()).toBe(false);
    cleanup();
  });

  it('invalidateDirectViewportGesture ends only the wheel, leaving the pinch counted and its generation intact', () => {
    const { g, cleanup } = createSvgRig();
    const stateRef: { current: GpuSvgTransformState | null } = { current: null };

    beginGpuSvgGestureTransform(g, 1, { x: 0, y: 0 }, 800, 600, stateRef);
    beginDirectViewportGesture();
    const generationBefore = getGpuTransformGeneration();

    invalidateDirectViewportGesture();

    expect(getGpuTransformGeneration()).toBe(generationBefore);
    expect(isDirectViewportGestureActive()).toBe(false);
    expect(isGpuCssTransformActive()).toBe(true);
    expect(isGpuGestureActive()).toBe(true);
    // The pinch is still live, so its queued frame must still apply.
    applyGpuSvgGestureTransform({
      g,
      targetZoom: 1.25,
      targetPan: { x: -100, y: -75 },
      vw: 800,
      vh: 600,
      stateRef,
    });
    expect(stateRef.current).not.toBeNull();
    commitGpuSvgGestureTransform(g, 1.25, { x: -100, y: -75 }, stateRef);
    expect(isGpuGestureActive()).toBe(false);
    cleanup();
  });
});
