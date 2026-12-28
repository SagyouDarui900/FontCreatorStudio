// @vitest-environment jsdom
// Reproduction test for flicker-free direct <g transform> updates on Ctrl+Wheel zoom and mouse wheel pan.
import React, { useCallback, useRef, useState } from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { useCanvasViewport } from './useCanvasViewport';
import { useCanvasNativeGestures } from './useCanvasNativeGestures';
import { ToolMode } from '../../../types';
import { clearLiveViewport, getLiveViewport, setLiveViewport } from '../viewportStore';
import { isGpuGestureActive } from './gpuSvgTransform';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as Record<string, unknown>).ResizeObserver = ResizeObserverStub;

function getTransformScale(g: SVGGElement) {
  const gAttr = g.getAttribute('transform') || '';
  const match = /scale\(([\d.]+)\)/.exec(gAttr);
  return match ? Number(match[1]) : 1;
}

describe('zoom reproduction (flicker-free direct <g transform>)', () => {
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
      const canvasGroupRef = useRef<SVGGElement | null>(null);
      const vp = useCanvasViewport({ upm: 1000, showRulers: false, canvasGroupRef });
      const [tick, setTick] = useState(0);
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
      const getRect = useCallback(() => ({ left: 0, top: 0, width: 800, height: 600 }), []);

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
              transform={`translate(${vp.pan.x}, ${vp.pan.y}) scale(${vp.zoom})`}
            />
          </svg>
          <button data-testid="rerender" onClick={() => setTick((t) => t + 1)}>
            rerender {tick}
          </button>
        </div>
      );
    }

    act(() => {
      root.render(<Harness />);
    });
    act(() => {
      vi.advanceTimersByTime(300);
      flushRaf();
    });

    const container = host.querySelector('div') as HTMLDivElement;
    const svg = host.querySelector('svg[data-testid="stage-svg"]') as SVGSVGElement;
    const g = svg.querySelector('g') as SVGGElement;
    const rerenderBtn = host.querySelector('[data-testid="rerender"]') as HTMLButtonElement;

    return {
      host,
      root,
      container,
      svg,
      g,
      rerenderBtn,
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

  function commitIdle(_t: ReturnType<typeof setup>) {
    act(() => {
      vi.advanceTimersByTime(110);
    });
  }

  it('wheel zoom alone updates <g> directly without svg overscan or viewBox, and commits after idle', () => {
    const t = setup();
    const baseScale = getTransformScale(t.g);
    wheelZoomIn(t);

    expect(t.svg.style.transform).toBe('');
    expect(t.svg.hasAttribute('viewBox')).toBe(false);
    expect(t.svg.getAttribute('data-gesturing')).toBeNull();

    const duringScale = getTransformScale(t.g);
    expect(duringScale).toBeGreaterThan(baseScale);

    commitIdle(t);
    const afterScale = getTransformScale(t.g);
    expect(afterScale).toBeCloseTo(duringScale, 5);
    expect(getLiveViewport()?.zoom).toBeCloseTo(duringScale, 5);

    t.restoreRaf();
    act(() => t.root.unmount());
    t.host.remove();
  });

  it('plain mouse wheel pan updates <g> directly without svg overscan or viewBox', () => {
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

    commitIdle(t);
    expect(isGpuGestureActive()).toBe(false);

    t.restoreRaf();
    act(() => t.root.unmount());
    t.host.remove();
  });
});
