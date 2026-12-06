// @vitest-environment jsdom
// Reproduction test for the ad88ecd zoom breakage (user report 2026-12-05):
// canvas zoom is badly broken for mouse wheel, touch pinch and the on-screen
// zoom buttons. This test mounts the real wiring: useCanvasViewport owns
// zoom/pan state + refs, the <g> transform is rendered from React state
// exactly like CanvasSvgStage does, and useCanvasNativeGestures drives the
// GPU transform. It checks the effective (displayed) transform, i.e. the
// composition of the <g> attribute and the svg CSS transform.
//
// Note: jsdom returns a 0x0 getBoundingClientRect, so the container rect is
// stubbed to 800x600 (like the existing wheel test does); otherwise the GPU
// path falls back to direct <g> updates and the test would not exercise it.
import React, { useCallback, useRef, useState } from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { useCanvasViewport } from './useCanvasViewport';
import { useCanvasNativeGestures } from './useCanvasNativeGestures';
import { ToolMode } from '../../../types';
import { clearLiveViewport, getLiveViewport, setLiveViewport } from '../viewportStore';
import {
  isDirectViewportGestureActive,
  isGpuCssTransformActive,
  isGpuGestureActive,
} from './gpuSvgTransform';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no ResizeObserver; useCanvasViewport creates one on mount.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as Record<string, unknown>).ResizeObserver = ResizeObserverStub;

// Effective zoom = <g> scale * svg CSS scale (the CSS transform composes
// with the <g> transform on screen).
function effectiveTransform(svg: SVGSVGElement, g: SVGGElement) {
  const gAttr = g.getAttribute('transform') || '';
  const gScale = Number(/scale\(([\d.]+)\)/.exec(gAttr)?.[1] ?? 1);
  const css = svg.style.transform || '';
  const cssScale = Number(/scale\(([\d.]+)\)/.exec(css)?.[1] ?? 1);
  return { gScale, cssScale, total: gScale * cssScale, css };
}

describe('zoom reproduction (ad88ecd)', () => {
  afterEach(() => {
    clearLiveViewport();
    vi.useRealTimers();
  });

  function setup() {
    vi.useFakeTimers();
    clearLiveViewport();
    setLiveViewport(1, { x: 0, y: 0 });

    const origRaf = window.requestAnimationFrame;
    const origCancelRaf = window.cancelAnimationFrame;
    let rafQueue: Array<{ id: number; cb: FrameRequestCallback }> = [];
    let nextRafId = 1;
    window.requestAnimationFrame = (cb: FrameRequestCallback) => {
      const id = nextRafId++;
      rafQueue.push({ id, cb });
      return id;
    };
    window.cancelAnimationFrame = vi.fn((id: number) => {
      rafQueue = rafQueue.filter((item) => item.id !== id);
    });
    const flushRaf = () => {
      const items = rafQueue;
      rafQueue = [];
      items.forEach((item) => item.cb(0));
    };

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    function Harness() {
      // canvasGroupRef first: useCanvasViewport needs it so zoom buttons and
      // fit/100% can commit any in-flight GPU gesture transform.
      const canvasGroupRef = useRef<SVGGElement | null>(null);
      const vp = useCanvasViewport({ upm: 1000, showRulers: false, canvasGroupRef });
      const [tick, setTick] = useState(0);
      // Stable mocks (the real GlyphCanvas passes stable setState/callbacks;
      // the gesture hook's effect must not re-run on every render).
      const setEraserSizeRef = useRef(vi.fn());
      const showCanvasToastRef = useRef(vi.fn());
      const setTouchLoupeStateRef = useRef(vi.fn());
      const resetEraserVisualsRef = useRef(vi.fn());
      const isAnyModalOpenRef = useRef(false);
      const toolModeRef = useRef<ToolMode>('select');
      const brushWidthRef = useRef(28);
      const eraserSizeRef = useRef(20);
      const onChangeBrushWidthRef = useRef<((w: number) => void) | undefined>(undefined);
      const onChangeTraceSettingsRef = useRef(undefined);
      const isErasingRef = useRef(false);
      const touchPointersRef = useRef(new Map<number, { x: number; y: number }>());
      const pointerTypesRef = useRef(new Map<number, string>());
      const isTwoFingerGestureRef = useRef(false);
      const twoFingerCooldownUntilRef = useRef(0);
      const isPenDrawingRef = useRef(false);
      const lastPenActiveTimeRef = useRef(0);
      // Fixed container rect (jsdom layout is 0x0).
      const getRect = useCallback(
        () => ({ left: 0, top: 0, width: 800, height: 600 }),
        []
      );

      useCanvasNativeGestures({
        containerRef: vp.containerRef,
        canvasGroupRef,
        getContainerRectFast: getRect,
        upm: 1000,
        isAnyModalOpenRef,
        toolModeRef,
        brushWidthRef,
        eraserSizeRef,
        onChangeBrushWidthRef,
        onChangeTraceSettingsRef,
        setEraserSize: setEraserSizeRef.current,
        setZoom: vp.setZoom,
        setPan: vp.setPan,
        zoomRef: vp.zoomRef,
        panRef: vp.panRef,
        clampPan: vp.clampPan,
        showCanvasToast: showCanvasToastRef.current,
        setTouchLoupeState: setTouchLoupeStateRef.current,
        isErasingRef,
        resetEraserVisuals: resetEraserVisualsRef.current,
        touchPointersRef,
        pointerTypesRef,
        isTwoFingerGestureRef,
        twoFingerCooldownUntilRef,
        isPenDrawingRef,
        lastPenActiveTimeRef,
      });

      return (
        <div ref={vp.containerRef}>
          <svg data-testid="stage-svg">
            <g
              ref={canvasGroupRef}
              transform={
                !isGpuCssTransformActive() &&
                isDirectViewportGestureActive() &&
                vp.panRef.current &&
                vp.zoomRef.current
                  ? `translate(${vp.panRef.current.x}, ${vp.panRef.current.y}) scale(${vp.zoomRef.current})`
                  : `translate(${vp.pan.x}, ${vp.pan.y}) scale(${vp.zoom})`
              }
            />
          </svg>
          <button data-testid="rerender" onClick={() => setTick((t) => t + 1)}>
            rerender {tick}
          </button>
          <button data-testid="zoom-in" onClick={() => vp.handleZoomStep(1.25)}>
            zoom in
          </button>
        </div>
      );
    }

    act(() => {
      root.render(<Harness />);
    });
    // Let the mount auto-fit settle (it uses rAF/timeouts).
    act(() => {
      vi.advanceTimersByTime(300);
      flushRaf();
    });

    const container = host.querySelector('div') as HTMLDivElement;
    const svg = host.querySelector('svg[data-testid="stage-svg"]') as SVGSVGElement;
    const g = svg.querySelector('g') as SVGGElement;
    const rerenderBtn = host.querySelector('[data-testid="rerender"]') as HTMLButtonElement;
    const zoomInBtn = host.querySelector('[data-testid="zoom-in"]') as HTMLButtonElement;

    return {
      host,
      root,
      container,
      svg,
      g,
      rerenderBtn,
      zoomInBtn,
      flushRaf,
      restoreRaf: () => {
        window.requestAnimationFrame = origRaf;
        window.cancelAnimationFrame = origCancelRaf;
      },
    };
  }

  function wheelZoomIn(t: ReturnType<typeof setup>) {
    act(() => {
      t.container.dispatchEvent(
        new WheelEvent('wheel', { deltaY: -100, ctrlKey: true, clientX: 400, clientY: 300, cancelable: true, bubbles: true })
      );
      t.flushRaf();
    });
  }

  function commitIdle(t: ReturnType<typeof setup>) {
    act(() => {
      vi.advanceTimersByTime(110);
    });
  }

  it('wheel zoom alone: effective zoom follows the wheel and commits', () => {
    const t = setup();
    const base = effectiveTransform(t.svg, t.g);
    wheelZoomIn(t);
    const during = effectiveTransform(t.svg, t.g);
    // During the gesture the <g> stays at base and the CSS delta shows the zoom.
    expect(during.gScale).toBeCloseTo(base.gScale, 5);
    expect(during.cssScale).toBeGreaterThan(1);
    expect(during.total).toBeGreaterThan(base.total);
    commitIdle(t);
    const after = effectiveTransform(t.svg, t.g);
    expect(after.css).toBe('');
    expect(after.total).toBeCloseTo(during.total, 5);
    expect(getLiveViewport()?.zoom).toBeCloseTo(during.total, 5);
    t.restoreRaf();
    act(() => t.root.unmount());
    t.host.remove();
  });

  it('a React re-render mid-gesture must not change the effective zoom or lose the gesture', () => {
    const t = setup();
    wheelZoomIn(t);
    const during = effectiveTransform(t.svg, t.g);
    // Simulate any parent state change (toast, hover, status bar) that
    // re-renders the canvas component mid-gesture.
    act(() => {
      t.rerenderBtn.click();
    });
    const afterRerender = effectiveTransform(t.svg, t.g);
    expect(afterRerender.total).toBeCloseTo(during.total, 5);
    commitIdle(t);
    const afterCommit = effectiveTransform(t.svg, t.g);
    expect(afterCommit.css).toBe('');
    expect(afterCommit.total).toBeCloseTo(during.total, 5);
    t.restoreRaf();
    act(() => t.root.unmount());
    t.host.remove();
  });

  it('a zoom-button click during a wheel gesture must show the button zoom, not a doubled one', () => {
    const t = setup();
    wheelZoomIn(t);
    const duringWheel = effectiveTransform(t.svg, t.g);
    act(() => {
      t.zoomInBtn.click();
    });
    const afterButton = effectiveTransform(t.svg, t.g);
    // The button multiplies the zoom by 1.25 from the wheel target.
    expect(afterButton.total).toBeCloseTo(duringWheel.total * 1.25, 4);
    commitIdle(t);
    const afterCommit = effectiveTransform(t.svg, t.g);
    expect(afterCommit.css).toBe('');
    expect(afterCommit.total).toBeCloseTo(duringWheel.total * 1.25, 4);
    t.restoreRaf();
    act(() => t.root.unmount());
    t.host.remove();
  });

  it('two wheel steps accumulate instead of resetting to the base', () => {
    const t = setup();
    wheelZoomIn(t);
    const afterFirst = effectiveTransform(t.svg, t.g);
    wheelZoomIn(t);
    const afterSecond = effectiveTransform(t.svg, t.g);
    expect(afterSecond.total).toBeGreaterThan(afterFirst.total);
    // Each wheel step multiplies by 1.12^(100/100) = 1.12.
    expect(afterSecond.total).toBeCloseTo(afterFirst.total * 1.12, 4);
    commitIdle(t);
    const afterCommit = effectiveTransform(t.svg, t.g);
    expect(afterCommit.css).toBe('');
    expect(afterCommit.total).toBeCloseTo(afterSecond.total, 5);
    t.restoreRaf();
    act(() => t.root.unmount());
    t.host.remove();
  });

  it('plain mouse wheel pan survives mid-gesture React re-renders without snapping back or toggling GPU overscan', () => {
    const t = setup();
    const initialTransform = t.g.getAttribute('transform') || '';
    const initialY = Number(/translate\([-\d.]+,\s*([-\d.]+)\)/.exec(initialTransform)?.[1] ?? 0);

    act(() => {
      t.container.dispatchEvent(
        new WheelEvent('wheel', { deltaY: 120, cancelable: true, bubbles: true })
      );
      t.flushRaf();
    });
    expect(t.svg.style.transform).toBe('');
    expect(t.svg.hasAttribute('viewBox')).toBe(false);
    expect(t.svg.getAttribute('data-gesturing')).toBeNull();
    const afterPanAttr = t.g.getAttribute('transform') || '';
    const pannedY = Number(/translate\([-\d.]+,\s*([-\d.]+)\)/.exec(afterPanAttr)?.[1] ?? 0);
    expect(pannedY).toBeCloseTo(initialY - 120, 4);

    // Trigger an unrelated React re-render mid-scroll before the 100ms commit timer
    act(() => {
      t.rerenderBtn.click();
    });
    const afterRerenderAttr = t.g.getAttribute('transform') || '';
    const afterRerenderY = Number(/translate\([-\d.]+,\s*([-\d.]+)\)/.exec(afterRerenderAttr)?.[1] ?? 0);
    expect(afterRerenderY).toBeCloseTo(initialY - 120, 4);

    commitIdle(t);
    const committedAttr = t.g.getAttribute('transform') || '';
    const committedY = Number(/translate\([-\d.]+,\s*([-\d.]+)\)/.exec(committedAttr)?.[1] ?? 0);
    expect(committedY).toBeCloseTo(initialY - 120, 4);
    expect(isGpuGestureActive()).toBe(false);

    t.restoreRaf();
    act(() => t.root.unmount());
    t.host.remove();
  });

  it('a React re-render between Ctrl+Wheel and rAF does not clobber pending zoomRef/panRef', () => {
    const t = setup();
    const base = effectiveTransform(t.svg, t.g);

    // Fire Ctrl+Wheel, then force a React re-render BEFORE rAF runs
    act(() => {
      t.container.dispatchEvent(
        new WheelEvent('wheel', { deltaY: -100, ctrlKey: true, clientX: 400, clientY: 300, cancelable: true, bubbles: true })
      );
    });
    expect(isGpuGestureActive()).toBe(true);
    act(() => {
      t.rerenderBtn.click();
    });
    act(() => {
      t.flushRaf();
    });

    const during = effectiveTransform(t.svg, t.g);
    expect(during.total).toBeCloseTo(base.total * 1.12, 4);

    commitIdle(t);
    const afterCommit = effectiveTransform(t.svg, t.g);
    expect(afterCommit.total).toBeCloseTo(base.total * 1.12, 4);
    expect(isGpuGestureActive()).toBe(false);

    t.restoreRaf();
    act(() => t.root.unmount());
    t.host.remove();
  });

  it('unmounting during an active wheel pan releases direct viewport gesture tracking cleanly', () => {
    const t = setup();
    act(() => {
      t.container.dispatchEvent(
        new WheelEvent('wheel', { deltaY: 100, cancelable: true, bubbles: true })
      );
    });
    expect(isGpuGestureActive()).toBe(true);
    t.restoreRaf();
    act(() => t.root.unmount());
    t.host.remove();
    expect(isGpuGestureActive()).toBe(false);
  });
});
