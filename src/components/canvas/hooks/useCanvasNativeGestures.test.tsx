// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { useCanvasNativeGestures } from './useCanvasNativeGestures';
import { UserPreferencesProvider } from '../../../contexts/UserPreferencesContext';
import { ToolMode } from '../../../types';
import { clearLiveViewport, getLiveViewport, setLiveViewport, useLiveViewportZoom } from '../viewportStore';
import { registerViewportRafCanceller, unregisterViewportRafCanceller } from './gpuSvgTransform';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe('useCanvasNativeGestures Alt+wheel size changes (M19/M20)', () => {
  it('clamps the brush width toast to 4-150px at the upper limit', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const onChangeBrushWidth = vi.fn();
    const showCanvasToast = vi.fn();
    const containerRef: React.RefObject<HTMLDivElement | null> = { current: null };

    function Harness() {
      useCanvasNativeGestures({
        containerRef,
        canvasGroupRef: { current: null },
        getContainerRectFast: () => ({ left: 0, top: 0, width: 800, height: 600 }),
        upm: 1000,
        isAnyModalOpenRef: { current: false },
        toolModeRef: { current: 'brush' as ToolMode },
        brushWidthRef: { current: 150 },
        eraserSizeRef: { current: 20 },
        onChangeBrushWidthRef: { current: onChangeBrushWidth },
        onChangeTraceSettingsRef: { current: undefined },
        setEraserSize: vi.fn(),
        setZoom: vi.fn(),
        setPan: vi.fn(),
        zoomRef: { current: 1 } as React.MutableRefObject<number>,
        panRef: { current: { x: 0, y: 0 } } as React.MutableRefObject<{ x: number; y: number }>,
        clampPan: (p: { x: number; y: number }) => p,
        showCanvasToast,
        setTouchLoupeState: vi.fn(),
        isErasingRef: { current: false } as React.MutableRefObject<boolean>,
        resetEraserVisuals: vi.fn(),
        touchPointersRef: { current: new Map() } as React.MutableRefObject<Map<number, { x: number; y: number }>>,
        pointerTypesRef: { current: new Map() } as React.MutableRefObject<Map<number, string>>,
        isTwoFingerGestureRef: { current: false } as React.MutableRefObject<boolean>,
        twoFingerCooldownUntilRef: { current: 0 } as React.MutableRefObject<number>,
        isPenDrawingRef: { current: false } as React.MutableRefObject<boolean>,
        lastPenActiveTimeRef: { current: 0 } as React.MutableRefObject<number>,
      });
      return null;
    }

    act(() => {
      root.render(
        <div
          ref={(el) => {
            containerRef.current = el;
          }}
        >
          <Harness />
        </div>
      );
    });

    const target = containerRef.current as HTMLDivElement;
    act(() => {
      target.dispatchEvent(
        new WheelEvent('wheel', { deltaY: -100, altKey: true, cancelable: true, bubbles: true })
      );
    });

    expect(onChangeBrushWidth).toHaveBeenCalledWith(150);
    expect(showCanvasToast).toHaveBeenCalledWith('筆太さ: 150px');

    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it('clamps the brush width toast to 4-150px at the lower limit', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const onChangeBrushWidth = vi.fn();
    const showCanvasToast = vi.fn();
    const containerRef: React.RefObject<HTMLDivElement | null> = { current: null };

    function Harness() {
      useCanvasNativeGestures({
        containerRef,
        canvasGroupRef: { current: null },
        getContainerRectFast: () => ({ left: 0, top: 0, width: 800, height: 600 }),
        upm: 1000,
        isAnyModalOpenRef: { current: false },
        toolModeRef: { current: 'brush' as ToolMode },
        brushWidthRef: { current: 4 },
        eraserSizeRef: { current: 20 },
        onChangeBrushWidthRef: { current: onChangeBrushWidth },
        onChangeTraceSettingsRef: { current: undefined },
        setEraserSize: vi.fn(),
        setZoom: vi.fn(),
        setPan: vi.fn(),
        zoomRef: { current: 1 } as React.MutableRefObject<number>,
        panRef: { current: { x: 0, y: 0 } } as React.MutableRefObject<{ x: number; y: number }>,
        clampPan: (p: { x: number; y: number }) => p,
        showCanvasToast,
        setTouchLoupeState: vi.fn(),
        isErasingRef: { current: false } as React.MutableRefObject<boolean>,
        resetEraserVisuals: vi.fn(),
        touchPointersRef: { current: new Map() } as React.MutableRefObject<Map<number, { x: number; y: number }>>,
        pointerTypesRef: { current: new Map() } as React.MutableRefObject<Map<number, string>>,
        isTwoFingerGestureRef: { current: false } as React.MutableRefObject<boolean>,
        twoFingerCooldownUntilRef: { current: 0 } as React.MutableRefObject<number>,
        isPenDrawingRef: { current: false } as React.MutableRefObject<boolean>,
        lastPenActiveTimeRef: { current: 0 } as React.MutableRefObject<number>,
      });
      return null;
    }

    act(() => {
      root.render(
        <div
          ref={(el) => {
            containerRef.current = el;
          }}
        >
          <Harness />
        </div>
      );
    });

    const target = containerRef.current as HTMLDivElement;
    act(() => {
      target.dispatchEvent(
        new WheelEvent('wheel', { deltaY: 100, altKey: true, cancelable: true, bubbles: true })
      );
    });

    expect(onChangeBrushWidth).toHaveBeenCalledWith(4);
    expect(showCanvasToast).toHaveBeenCalledWith('筆太さ: 4px');

    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it('keeps the eraser size at 8px or above with Alt+wheel', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const setEraserSize = vi.fn();
    const showCanvasToast = vi.fn();
    const containerRef: React.RefObject<HTMLDivElement | null> = { current: null };

    function Harness() {
      useCanvasNativeGestures({
        containerRef,
        canvasGroupRef: { current: null },
        getContainerRectFast: () => ({ left: 0, top: 0, width: 800, height: 600 }),
        upm: 1000,
        isAnyModalOpenRef: { current: false },
        toolModeRef: { current: 'eraser' as ToolMode },
        brushWidthRef: { current: 40 },
        eraserSizeRef: { current: 4 },
        onChangeBrushWidthRef: { current: undefined },
        onChangeTraceSettingsRef: { current: undefined },
        setEraserSize,
        setZoom: vi.fn(),
        setPan: vi.fn(),
        zoomRef: { current: 1 } as React.MutableRefObject<number>,
        panRef: { current: { x: 0, y: 0 } } as React.MutableRefObject<{ x: number; y: number }>,
        clampPan: (p: { x: number; y: number }) => p,
        showCanvasToast,
        setTouchLoupeState: vi.fn(),
        isErasingRef: { current: false } as React.MutableRefObject<boolean>,
        resetEraserVisuals: vi.fn(),
        touchPointersRef: { current: new Map() } as React.MutableRefObject<Map<number, { x: number; y: number }>>,
        pointerTypesRef: { current: new Map() } as React.MutableRefObject<Map<number, string>>,
        isTwoFingerGestureRef: { current: false } as React.MutableRefObject<boolean>,
        twoFingerCooldownUntilRef: { current: 0 } as React.MutableRefObject<number>,
        isPenDrawingRef: { current: false } as React.MutableRefObject<boolean>,
        lastPenActiveTimeRef: { current: 0 } as React.MutableRefObject<number>,
      });
      return null;
    }

    act(() => {
      root.render(
        <div
          ref={(el) => {
            containerRef.current = el;
          }}
        >
          <Harness />
        </div>
      );
    });

    const target = containerRef.current as HTMLDivElement;
    act(() => {
      target.dispatchEvent(
        new WheelEvent('wheel', { deltaY: 100, altKey: true, cancelable: true, bubbles: true })
      );
    });

    expect(setEraserSize).toHaveBeenCalledTimes(1);
    const updater = setEraserSize.mock.calls[0][0] as (prev: number) => number;
    expect(updater(4)).toBe(8);
    expect(showCanvasToast).toHaveBeenCalledWith('消しゴムサイズ: 8px');

    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it('accumulates small trackpad Alt+wheel deltas until threshold before stepping brush width', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const onChangeBrushWidth = vi.fn();
    const showCanvasToast = vi.fn();
    const containerRef: React.RefObject<HTMLDivElement | null> = { current: null };

    function Harness() {
      useCanvasNativeGestures({
        containerRef,
        canvasGroupRef: { current: null },
        getContainerRectFast: () => ({ left: 0, top: 0, width: 800, height: 600 }),
        upm: 1000,
        isAnyModalOpenRef: { current: false },
        toolModeRef: { current: 'brush' as ToolMode },
        brushWidthRef: { current: 40 },
        eraserSizeRef: { current: 20 },
        onChangeBrushWidthRef: { current: onChangeBrushWidth },
        onChangeTraceSettingsRef: { current: undefined },
        setEraserSize: vi.fn(),
        setZoom: vi.fn(),
        setPan: vi.fn(),
        zoomRef: { current: 1 } as React.MutableRefObject<number>,
        panRef: { current: { x: 0, y: 0 } } as React.MutableRefObject<{ x: number; y: number }>,
        clampPan: (p: { x: number; y: number }) => p,
        showCanvasToast,
        setTouchLoupeState: vi.fn(),
        isErasingRef: { current: false } as React.MutableRefObject<boolean>,
        resetEraserVisuals: vi.fn(),
        touchPointersRef: { current: new Map() } as React.MutableRefObject<Map<number, { x: number; y: number }>>,
        pointerTypesRef: { current: new Map() } as React.MutableRefObject<Map<number, string>>,
        isTwoFingerGestureRef: { current: false } as React.MutableRefObject<boolean>,
        twoFingerCooldownUntilRef: { current: 0 } as React.MutableRefObject<number>,
        isPenDrawingRef: { current: false } as React.MutableRefObject<boolean>,
        lastPenActiveTimeRef: { current: 0 } as React.MutableRefObject<number>,
      });
      return null;
    }

    act(() => {
      root.render(
        <div
          ref={(el) => {
            containerRef.current = el;
          }}
        >
          <Harness />
        </div>
      );
    });

    const target = containerRef.current as HTMLDivElement;
    // Four micro-events of -6 (-24 total < 25 threshold) should NOT fire yet
    act(() => {
      for (let i = 0; i < 4; i++) {
        target.dispatchEvent(
          new WheelEvent('wheel', { deltaY: -6, altKey: true, cancelable: true, bubbles: true })
        );
      }
    });
    expect(onChangeBrushWidth).not.toHaveBeenCalled();

    // Fifth micro-event crosses -25 threshold -> increments 40 + 2 = 42
    act(() => {
      target.dispatchEvent(
        new WheelEvent('wheel', { deltaY: -6, altKey: true, cancelable: true, bubbles: true })
      );
    });
    expect(onChangeBrushWidth).toHaveBeenCalledTimes(1);
    expect(onChangeBrushWidth).toHaveBeenCalledWith(42);

    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it('skips wheel scaling in trace_adjust when traceEnabledRef is false', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const onChangeTraceSettings = vi.fn();
    const setPan = vi.fn();
    const containerRef: React.RefObject<HTMLDivElement | null> = { current: null };

    function Harness() {
      useCanvasNativeGestures({
        containerRef,
        canvasGroupRef: { current: null },
        getContainerRectFast: () => ({ left: 0, top: 0, width: 800, height: 600 }),
        upm: 1000,
        isAnyModalOpenRef: { current: false },
        toolModeRef: { current: 'trace_adjust' as ToolMode },
        traceEnabledRef: { current: false },
        brushWidthRef: { current: 40 },
        eraserSizeRef: { current: 20 },
        onChangeBrushWidthRef: { current: undefined },
        onChangeTraceSettingsRef: { current: onChangeTraceSettings },
        setEraserSize: vi.fn(),
        setZoom: vi.fn(),
        setPan,
        zoomRef: { current: 1 },
        panRef: { current: { x: 0, y: 0 } },
        clampPan: (p) => p,
        showCanvasToast: vi.fn(),
        setTouchLoupeState: vi.fn(),
        isErasingRef: { current: false },
        resetEraserVisuals: vi.fn(),
        touchPointersRef: { current: new Map() },
        pointerTypesRef: { current: new Map() },
        isTwoFingerGestureRef: { current: false },
        twoFingerCooldownUntilRef: { current: 0 },
        isPenDrawingRef: { current: false },
        lastPenActiveTimeRef: { current: 0 },
      });
      return React.createElement('div', {
        ref: (el: HTMLDivElement | null) => {
          containerRef.current = el;
        },
      });
    }

    act(() => {
      root.render(React.createElement(Harness));
    });

    const target = containerRef.current as HTMLDivElement;
    act(() => {
      target.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, cancelable: true, bubbles: true }));
    });
    expect(onChangeTraceSettings).not.toHaveBeenCalled();

    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it('clears 2-finger gesture state on outside touch release without firing fallback end for a stale foreign pointerId', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const onWindowPointerEnd = vi.fn();
    const containerRef: React.RefObject<HTMLDivElement | null> = { current: null };
    const touchPointersRef = { current: new Map<number, { x: number; y: number }>([[1, { x: 50, y: 50 }]]) };
    const pointerTypesRef = { current: new Map<number, string>([[1, 'touch']]) };
    const isTwoFingerGestureRef = { current: true };
    const activeDrawingPointerIdRef = { current: 99 as number | null };

    function Harness() {
      useCanvasNativeGestures({
        containerRef,
        canvasGroupRef: { current: null },
        getContainerRectFast: () => ({ left: 0, top: 0, width: 800, height: 600 }),
        upm: 1000,
        isAnyModalOpenRef: { current: false },
        toolModeRef: { current: 'select' as ToolMode },
        brushWidthRef: { current: 40 },
        eraserSizeRef: { current: 20 },
        onChangeBrushWidthRef: { current: undefined },
        onChangeTraceSettingsRef: { current: undefined },
        setEraserSize: vi.fn(),
        setZoom: vi.fn(),
        setPan: vi.fn(),
        zoomRef: { current: 1 },
        panRef: { current: { x: 0, y: 0 } },
        clampPan: (p) => p,
        showCanvasToast: vi.fn(),
        setTouchLoupeState: vi.fn(),
        isErasingRef: { current: false },
        resetEraserVisuals: vi.fn(),
        touchPointersRef,
        pointerTypesRef,
        isTwoFingerGestureRef,
        twoFingerCooldownUntilRef: { current: 0 },
        isPenDrawingRef: { current: false },
        lastPenActiveTimeRef: { current: 0 },
        onWindowPointerEndRef: { current: onWindowPointerEnd },
        activeDrawingPointerIdRef,
      });
      return React.createElement('div', {
        ref: (el: HTMLDivElement | null) => {
          containerRef.current = el;
        },
      });
    }

    act(() => {
      root.render(React.createElement(Harness));
    });

    const touchUp = new Event('pointerup', { bubbles: true }) as unknown as PointerEvent;
    Object.defineProperty(touchUp, 'pointerType', { value: 'touch' });
    Object.defineProperty(touchUp, 'pointerId', { value: 1 });
    act(() => {
      window.dispatchEvent(touchUp);
    });

    expect(isTwoFingerGestureRef.current).toBe(false);
    expect(touchPointersRef.current.size).toBe(0);
    expect(onWindowPointerEnd).not.toHaveBeenCalled();

    act(() => {
      root.unmount();
    });
    host.remove();
  });
});

describe('useCanvasNativeGestures Ctrl+Wheel zoom flicker-free direct <g transform> updates', () => {
  it('updates <g> directly on ctrl+wheel zoom without svg overscan, viewBox, style.transform, or flickering', async () => {
    vi.useFakeTimers();
    clearLiveViewport();
    setLiveViewport(1, { x: 0, y: 0 });
    const { isGpuGestureActive } = await import('./gpuSvgTransform');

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
    const setZoom = vi.fn();
    const setPan = vi.fn();
    const containerRef: React.RefObject<HTMLDivElement | null> = { current: null };
    const canvasGroupRef: React.RefObject<SVGGElement | null> = { current: null };

    function Harness() {
      const zoomRef = React.useRef(1);
      const panRef = React.useRef({ x: 0, y: 0 });

      useCanvasNativeGestures({
        containerRef,
        canvasGroupRef,
        getContainerRectFast: () => ({ left: 0, top: 0, width: 800, height: 600 }),
        upm: 1000,
        isAnyModalOpenRef: { current: false },
        toolModeRef: { current: 'select' as ToolMode },
        brushWidthRef: { current: 28 },
        eraserSizeRef: { current: 20 },
        onChangeBrushWidthRef: { current: undefined },
        onChangeTraceSettingsRef: { current: undefined },
        setEraserSize: vi.fn(),
        setZoom,
        setPan,
        zoomRef,
        panRef,
        clampPan: (p) => p,
        showCanvasToast: vi.fn(),
        setTouchLoupeState: vi.fn(),
        isErasingRef: { current: false },
        resetEraserVisuals: vi.fn(),
        touchPointersRef: { current: new Map() },
        pointerTypesRef: { current: new Map() },
        isTwoFingerGestureRef: { current: false },
        twoFingerCooldownUntilRef: { current: 0 },
        isPenDrawingRef: { current: false },
        lastPenActiveTimeRef: { current: 0 },
      });

      return (
        <div
          ref={(el) => {
            containerRef.current = el;
          }}
        >
          <svg data-testid="wheel-zoom-svg">
            <g ref={canvasGroupRef} transform="translate(0, 0) scale(1)" />
          </svg>
        </div>
      );
    }

    act(() => {
      root.render(<Harness />);
    });

    const target = containerRef.current as HTMLDivElement;
    const svgEl = host.querySelector('svg[data-testid="wheel-zoom-svg"]') as SVGSVGElement;
    const gEl = svgEl.querySelector('g') as SVGGElement;

    // Simulate Ctrl+Wheel zoom events
    act(() => {
      target.dispatchEvent(
        new WheelEvent('wheel', {
          deltaY: 40,
          ctrlKey: true,
          clientX: 400,
          clientY: 300,
          cancelable: true,
          bubbles: true,
        })
      );
      flushRaf();
    });

    expect(isGpuGestureActive()).toBe(true);
    expect(svgEl.hasAttribute('viewBox')).toBe(false);
    expect(svgEl.style.transform).toBe('');
    expect(svgEl.getAttribute('data-gesturing')).toBeNull();
    expect(gEl.getAttribute('transform')).not.toBe('translate(0, 0) scale(1)');

    // Advance past 100ms idle commit timeout
    act(() => {
      vi.advanceTimersByTime(110);
    });

    expect(isGpuGestureActive()).toBe(false);
    expect(setZoom).toHaveBeenCalledTimes(1);
    expect(setPan).toHaveBeenCalledTimes(1);

    window.requestAnimationFrame = origRaf;
    window.cancelAnimationFrame = origCancelRaf;
    vi.useRealTimers();
    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    host.remove();
  });
});

describe('useCanvasNativeGestures mouse wheel pan stability (no overscan or data-gesturing blink)', () => {
  it('updates <g> directly on plain wheel scroll without svg overscan, viewBox, style.transform, or data-gesturing', async () => {
    vi.useFakeTimers();
    clearLiveViewport();
    setLiveViewport(1, { x: 0, y: 0 });
    const { isGpuGestureActive } = await import('./gpuSvgTransform');
    const { useLiveRulerViewport } = await import('../viewportStore');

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
    const setZoom = vi.fn();
    const setPan = vi.fn();
    let zoomSubscriberRenders = 0;
    let lastRulerPan = { x: 0, y: 0 };
    const containerRef: React.RefObject<HTMLDivElement | null> = { current: null };
    const canvasGroupRef: React.RefObject<SVGGElement | null> = { current: null };

    function ZoomWatcher() {
      zoomSubscriberRenders++;
      useLiveViewportZoom();
      return null;
    }

    function RulerWatcher() {
      lastRulerPan = useLiveRulerViewport().pan;
      return null;
    }

    function Harness() {
      const zoomRef = React.useRef(1);
      const panRef = React.useRef({ x: 0, y: 0 });

      useCanvasNativeGestures({
        containerRef,
        canvasGroupRef,
        getContainerRectFast: () => ({ left: 0, top: 0, width: 800, height: 600 }),
        upm: 1000,
        isAnyModalOpenRef: { current: false },
        toolModeRef: { current: 'select' as ToolMode },
        brushWidthRef: { current: 28 },
        eraserSizeRef: { current: 20 },
        onChangeBrushWidthRef: { current: undefined },
        onChangeTraceSettingsRef: { current: undefined },
        setEraserSize: vi.fn(),
        setZoom,
        setPan,
        zoomRef,
        panRef,
        clampPan: (p) => p,
        showCanvasToast: vi.fn(),
        setTouchLoupeState: vi.fn(),
        isErasingRef: { current: false },
        resetEraserVisuals: vi.fn(),
        touchPointersRef: { current: new Map() },
        pointerTypesRef: { current: new Map() },
        isTwoFingerGestureRef: { current: false },
        twoFingerCooldownUntilRef: { current: 0 },
        isPenDrawingRef: { current: false },
        lastPenActiveTimeRef: { current: 0 },
      });

      return (
        <div
          ref={(el) => {
            containerRef.current = el;
          }}
        >
          <ZoomWatcher />
          <RulerWatcher />
          <svg data-testid="wheel-pan-svg">
            <g ref={canvasGroupRef} transform="translate(0, 0) scale(1)" />
          </svg>
        </div>
      );
    }

    act(() => {
      root.render(<Harness />);
    });

    const target = containerRef.current as HTMLDivElement;
    const svgEl = host.querySelector('svg[data-testid="wheel-pan-svg"]') as SVGSVGElement;
    const gEl = svgEl.querySelector('g') as SVGGElement;
    const rendersBeforeScroll = zoomSubscriberRenders;

    // Simulate notched mouse wheel vertical scroll ticks (no ctrlKey)
    for (let i = 1; i <= 3; i++) {
      act(() => {
        target.dispatchEvent(
          new WheelEvent('wheel', {
            deltaY: 120,
            ctrlKey: false,
            clientX: 400,
            clientY: 300,
            cancelable: true,
            bubbles: true,
          })
        );
        flushRaf();
      });

      expect(isGpuGestureActive()).toBe(true);
      expect(gEl.getAttribute('transform')).toBe(`translate(0, ${-120 * i}) scale(1)`);
      expect(lastRulerPan).toEqual({ x: 0, y: -120 * i });
      expect(svgEl.hasAttribute('viewBox')).toBe(false);
      expect(svgEl.style.transform).toBe('');
      expect(svgEl.style.left).toBe('');
      expect(svgEl.style.width).toBe('');
      expect(svgEl.getAttribute('data-gesturing')).toBeNull();
      expect(zoomSubscriberRenders).toBe(rendersBeforeScroll);
      expect(setPan).not.toHaveBeenCalled();
    }

    // Shift+Wheel horizontal scroll
    act(() => {
      target.dispatchEvent(
        new WheelEvent('wheel', {
          deltaY: 80,
          shiftKey: true,
          cancelable: true,
          bubbles: true,
        })
      );
      flushRaf();
    });
    expect(gEl.getAttribute('transform')).toBe('translate(-80, -360) scale(1)');
    expect(svgEl.hasAttribute('viewBox')).toBe(false);
    expect(svgEl.getAttribute('data-gesturing')).toBeNull();

    // Advance past 100ms idle commit timeout
    act(() => {
      vi.advanceTimersByTime(110);
    });

    expect(isGpuGestureActive()).toBe(false);
    expect(setPan).toHaveBeenCalledWith({ x: -80, y: -360 });
    expect(getLiveViewport()?.pan).toEqual({ x: -80, y: -360 });
    expect(zoomSubscriberRenders).toBe(rendersBeforeScroll);

    window.requestAnimationFrame = origRaf;
    window.cancelAnimationFrame = origCancelRaf;
    vi.useRealTimers();
    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    host.remove();
  });

  it('transitions cleanly between Ctrl+Wheel GPU zoom and plain wheel pan without leaking gesture counts', async () => {
    vi.useFakeTimers();
    clearLiveViewport();
    setLiveViewport(1, { x: 0, y: 0 });
    const { isGpuGestureActive } = await import('./gpuSvgTransform');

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
    const setZoom = vi.fn();
    const setPan = vi.fn();
    const containerRef: React.RefObject<HTMLDivElement | null> = { current: null };
    const canvasGroupRef: React.RefObject<SVGGElement | null> = { current: null };

    function Harness() {
      const zoomRef = React.useRef(1);
      const panRef = React.useRef({ x: 0, y: 0 });

      useCanvasNativeGestures({
        containerRef,
        canvasGroupRef,
        getContainerRectFast: () => ({ left: 0, top: 0, width: 800, height: 600 }),
        upm: 1000,
        isAnyModalOpenRef: { current: false },
        toolModeRef: { current: 'select' as ToolMode },
        brushWidthRef: { current: 28 },
        eraserSizeRef: { current: 20 },
        onChangeBrushWidthRef: { current: undefined },
        onChangeTraceSettingsRef: { current: undefined },
        setEraserSize: vi.fn(),
        setZoom,
        setPan,
        zoomRef,
        panRef,
        clampPan: (p) => p,
        showCanvasToast: vi.fn(),
        setTouchLoupeState: vi.fn(),
        isErasingRef: { current: false },
        resetEraserVisuals: vi.fn(),
        touchPointersRef: { current: new Map() },
        pointerTypesRef: { current: new Map() },
        isTwoFingerGestureRef: { current: false },
        twoFingerCooldownUntilRef: { current: 0 },
        isPenDrawingRef: { current: false },
        lastPenActiveTimeRef: { current: 0 },
      });

      return (
        <div
          ref={(el) => {
            containerRef.current = el;
          }}
        >
          <svg data-testid="transition-svg">
            <g ref={canvasGroupRef} transform="translate(0, 0) scale(1)" />
          </svg>
        </div>
      );
    }

    act(() => {
      root.render(<Harness />);
    });

    const target = containerRef.current as HTMLDivElement;
    const svgEl = host.querySelector('svg[data-testid="transition-svg"]') as SVGSVGElement;

    const gEl = svgEl.querySelector('g') as SVGGElement;

    // 1. Start Ctrl+Wheel zoom out (direct <g transform> update, flicker-free)
    act(() => {
      target.dispatchEvent(
        new WheelEvent('wheel', {
          deltaY: 60,
          ctrlKey: true,
          clientX: 400,
          clientY: 300,
          cancelable: true,
          bubbles: true,
        })
      );
      flushRaf();
    });
    expect(svgEl.getAttribute('data-gesturing')).toBeNull();
    expect(svgEl.style.transform).toBe('');
    expect(svgEl.hasAttribute('viewBox')).toBe(false);

    // 2. Immediately switch to plain wheel pan
    act(() => {
      target.dispatchEvent(
        new WheelEvent('wheel', {
          deltaY: 50,
          ctrlKey: false,
          cancelable: true,
          bubbles: true,
        })
      );
      flushRaf();
    });
    expect(svgEl.style.transform).toBe('');
    expect(svgEl.hasAttribute('viewBox')).toBe(false);
    expect(isGpuGestureActive()).toBe(true);

    // 3. Switch back to Ctrl+Wheel zoom in without committing pan first
    act(() => {
      target.dispatchEvent(
        new WheelEvent('wheel', {
          deltaY: -60,
          ctrlKey: true,
          clientX: 400,
          clientY: 300,
          cancelable: true,
          bubbles: true,
        })
      );
      flushRaf();
    });
    expect(svgEl.style.transform).toBe('');
    expect(svgEl.hasAttribute('viewBox')).toBe(false);
    expect(isGpuGestureActive()).toBe(true);

    // 4. Let idle timer settle
    act(() => {
      vi.advanceTimersByTime(110);
    });
    expect(svgEl.style.transform).toBe('');
    expect(svgEl.hasAttribute('viewBox')).toBe(false);
    expect(isGpuGestureActive()).toBe(false);

    window.requestAnimationFrame = origRaf;
    window.cancelAnimationFrame = origCancelRaf;
    vi.useRealTimers();
    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    host.remove();
  });
});


describe('useCanvasNativeGestures wheel preferences (wheelBehavior / invertZoomDirection / zoomSensitivity)', () => {
  const renderWheelHarness = (prefs: Record<string, unknown>) => {
    localStorage.setItem('fcs_user_preferences_v1', JSON.stringify(prefs));
    clearLiveViewport();
    setLiveViewport(1, { x: 0, y: 0 });
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const setZoom = vi.fn();
    const setPan = vi.fn();
    const containerRef: React.RefObject<HTMLDivElement | null> = { current: null };
    const canvasGroupRef: React.RefObject<SVGGElement | null> = { current: null };
    const zoomRef = { current: 1 };
    const panRef = { current: { x: 0, y: 0 } };

    function Harness() {
      return React.createElement(
        UserPreferencesProvider,
        null,
        React.createElement(WheelInner)
      );
      function WheelInner() {
        useCanvasNativeGestures({
          containerRef,
          canvasGroupRef,
          getContainerRectFast: () => ({ left: 0, top: 0, width: 800, height: 600 }),
          upm: 1000,
          isAnyModalOpenRef: { current: false },
          toolModeRef: { current: 'select' as ToolMode },
          brushWidthRef: { current: 28 },
          eraserSizeRef: { current: 20 },
          onChangeBrushWidthRef: { current: undefined },
          onChangeTraceSettingsRef: { current: undefined },
          setEraserSize: vi.fn(),
          setZoom,
          setPan,
          zoomRef: zoomRef as React.MutableRefObject<number>,
          panRef: panRef as React.MutableRefObject<{ x: number; y: number }>,
          clampPan: (p: { x: number; y: number }) => p,
          showCanvasToast: vi.fn(),
          setTouchLoupeState: vi.fn(),
          isErasingRef: { current: false },
          resetEraserVisuals: vi.fn(),
          touchPointersRef: { current: new Map() },
          pointerTypesRef: { current: new Map() },
          isTwoFingerGestureRef: { current: false },
          twoFingerCooldownUntilRef: { current: 0 },
          isPenDrawingRef: { current: false },
          lastPenActiveTimeRef: { current: 0 },
        });
        return React.createElement(
          'div',
          {
            ref: (el: HTMLDivElement | null) => {
              containerRef.current = el;
            },
          },
          React.createElement(
            'svg',
            { 'data-testid': 'wheel-prefs-svg' },
            React.createElement('g', { ref: canvasGroupRef, transform: 'translate(0, 0) scale(1)' })
          )
        );
      }
    }

    act(() => {
      root.render(React.createElement(Harness));
    });
    return {
      host,
      root,
      target: containerRef.current as HTMLDivElement,
      zoomRef,
      panRef,
      cleanup: () => {
        act(() => {
          root.unmount();
        });
        clearLiveViewport();
        localStorage.removeItem('fcs_user_preferences_v1');
        host.remove();
      },
    };
  };

  const dispatchWheel = (target: HTMLDivElement, deltaY: number, ctrlKey = false) => {
    act(() => {
      target.dispatchEvent(
        new WheelEvent('wheel', {
          deltaY,
          ctrlKey,
          clientX: 400,
          clientY: 300,
          cancelable: true,
          bubbles: true,
        })
      );
    });
  };

  it('zooms on plain wheel and pans on Ctrl+wheel when wheelBehavior is zoom', () => {
    const h = renderWheelHarness({ wheelBehavior: 'zoom', invertZoomDirection: false, zoomSensitivity: 1 });
    dispatchWheel(h.target, -100);
    expect(h.zoomRef.current).toBeGreaterThan(1);
    const zoomAfterPlain = h.zoomRef.current;
    const panYAfterPlain = h.panRef.current.y;
    dispatchWheel(h.target, -100, true);
    expect(h.zoomRef.current).toBe(zoomAfterPlain);
    expect(h.panRef.current.y).not.toBe(panYAfterPlain);
    h.cleanup();
  });

  it('reverses the zoom direction when invertZoomDirection is on', () => {
    const h = renderWheelHarness({ wheelBehavior: 'zoom', invertZoomDirection: true, zoomSensitivity: 1 });
    dispatchWheel(h.target, -100);
    expect(h.zoomRef.current).toBeLessThan(1);
    h.cleanup();
  });

  it('scales the zoom step with zoomSensitivity', () => {
    const low = renderWheelHarness({ wheelBehavior: 'zoom', invertZoomDirection: false, zoomSensitivity: 0.5 });
    dispatchWheel(low.target, -100);
    const lowZoom = low.zoomRef.current;
    low.cleanup();
    const high = renderWheelHarness({ wheelBehavior: 'zoom', invertZoomDirection: false, zoomSensitivity: 2 });
    dispatchWheel(high.target, -100);
    expect(high.zoomRef.current).toBeGreaterThan(lowZoom);
    high.cleanup();
  });

  it('ignores zero-deltaY Ctrl+wheel events and cancels dispatcher rAF on window-level pinch release', () => {
    const h = renderWheelHarness({ wheelBehavior: 'pan', invertZoomDirection: false, zoomSensitivity: 1 });
    const initialZoom = h.zoomRef.current;
    const initialPan = { ...h.panRef.current };

    // Zero deltaY while holding Ctrl (e.g. horizontal trackpad scroll) must not mutate zoom/pan
    act(() => {
      h.target.dispatchEvent(
        new WheelEvent('wheel', {
          deltaX: 80,
          deltaY: 0,
          ctrlKey: true,
          clientX: 400,
          clientY: 300,
          cancelable: true,
          bubbles: true,
        })
      );
    });
    expect(h.zoomRef.current).toBe(initialZoom);
    expect(h.panRef.current).toEqual(initialPan);
    h.cleanup();

    // Window pointerup fallback during 2-finger pinch must cancel any queued dispatcher pinch rAF
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const containerRef: React.RefObject<HTMLDivElement | null> = { current: null };
    const canvasGroupRef: React.RefObject<SVGGElement | null> = { current: null };
    const touchPointersRef = { current: new Map<number, { x: number; y: number }>([[1, { x: 100, y: 100 }]]) };
    const pointerTypesRef = { current: new Map<number, string>([[1, 'touch']]) };
    const isTwoFingerGestureRef = { current: true };
    const cancelDispatcherSpy = vi.fn();
    registerViewportRafCanceller('dispatcher', cancelDispatcherSpy);

    function FallbackHarness() {
      useCanvasNativeGestures({
        containerRef,
        canvasGroupRef,
        getContainerRectFast: () => ({ left: 0, top: 0, width: 800, height: 600 }),
        upm: 1000,
        isAnyModalOpenRef: { current: false },
        toolModeRef: { current: 'select' as ToolMode },
        brushWidthRef: { current: 28 },
        eraserSizeRef: { current: 20 },
        onChangeBrushWidthRef: { current: undefined },
        onChangeTraceSettingsRef: { current: undefined },
        setEraserSize: vi.fn(),
        setZoom: vi.fn(),
        setPan: vi.fn(),
        zoomRef: { current: 1.5 },
        panRef: { current: { x: 20, y: 30 } },
        clampPan: (p) => p,
        showCanvasToast: vi.fn(),
        setTouchLoupeState: vi.fn(),
        isErasingRef: { current: false },
        resetEraserVisuals: vi.fn(),
        touchPointersRef,
        pointerTypesRef,
        isTwoFingerGestureRef,
        twoFingerCooldownUntilRef: { current: 0 },
        isPenDrawingRef: { current: false },
        lastPenActiveTimeRef: { current: 0 },
      });
      return React.createElement(
        'div',
        { ref: (el: HTMLDivElement | null) => { containerRef.current = el; } },
        React.createElement(
          'svg',
          null,
          React.createElement('g', { ref: canvasGroupRef, transform: 'translate(0, 0) scale(1)' })
        )
      );
    }

    act(() => {
      root.render(React.createElement(FallbackHarness));
    });

    const pointerUpEv = new Event('pointerup', { bubbles: true }) as unknown as PointerEvent;
    Object.defineProperty(pointerUpEv, 'pointerType', { value: 'touch' });
    Object.defineProperty(pointerUpEv, 'pointerId', { value: 1 });
    act(() => {
      window.dispatchEvent(pointerUpEv);
    });

    expect(cancelDispatcherSpy).toHaveBeenCalledTimes(1);
    expect(isTwoFingerGestureRef.current).toBe(false);

    unregisterViewportRafCanceller('dispatcher', cancelDispatcherSpy);
    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    host.remove();
  });

  it('accumulates consecutive rapid Alt+wheel brush width steps and ignores unrelated window pointerups outside containerRef', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const onChangeBrushWidth = vi.fn();
    const onWindowPointerEnd = vi.fn();
    const containerRef: React.RefObject<HTMLDivElement | null> = { current: null };
    const activeDrawingPointerIdRef = { current: 7 as number | null };
    const activePanPointerIdRef = { current: null as number | null };

    function Harness() {
      useCanvasNativeGestures({
        containerRef,
        canvasGroupRef: { current: null },
        getContainerRectFast: () => ({ left: 0, top: 0, width: 800, height: 600 }),
        upm: 1000,
        isAnyModalOpenRef: { current: false },
        toolModeRef: { current: 'brush' as ToolMode },
        brushWidthRef: { current: 40 },
        eraserSizeRef: { current: 20 },
        onChangeBrushWidthRef: { current: onChangeBrushWidth },
        onChangeTraceSettingsRef: { current: undefined },
        setEraserSize: vi.fn(),
        setZoom: vi.fn(),
        setPan: vi.fn(),
        zoomRef: { current: 1 },
        panRef: { current: { x: 0, y: 0 } },
        clampPan: (p) => p,
        showCanvasToast: vi.fn(),
        setTouchLoupeState: vi.fn(),
        isErasingRef: { current: false },
        resetEraserVisuals: vi.fn(),
        touchPointersRef: { current: new Map() },
        pointerTypesRef: { current: new Map() },
        isTwoFingerGestureRef: { current: false },
        twoFingerCooldownUntilRef: { current: 0 },
        isPenDrawingRef: { current: false },
        lastPenActiveTimeRef: { current: 0 },
        onWindowPointerEndRef: { current: onWindowPointerEnd },
        activeDrawingPointerIdRef,
        activePanPointerIdRef,
      });
      return React.createElement('div', {
        ref: (el: HTMLDivElement | null) => {
          containerRef.current = el;
        },
      });
    }

    act(() => {
      root.render(React.createElement(Harness));
    });

    const target = containerRef.current as HTMLDivElement;
    // Rapid consecutive Alt+wheel ticks before React commits should step 40 -> 42 -> 44
    act(() => {
      target.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, altKey: true, cancelable: true, bubbles: true }));
      target.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, altKey: true, cancelable: true, bubbles: true }));
    });
    expect(onChangeBrushWidth.mock.calls.map((c) => c[0])).toEqual([42, 44]);

    // Register canvas pointerdown for pointerId = 7
    const canvasDown = new Event('pointerdown', { bubbles: true }) as unknown as PointerEvent;
    Object.defineProperty(canvasDown, 'pointerId', { value: 7 });
    act(() => {
      target.dispatchEvent(canvasDown);
    });

    // Unrelated UI pointerup (pointerId = 99) must NOT trigger window fallback end while pointer 7 is active
    const unrelatedUp = new Event('pointerup', { bubbles: true }) as unknown as PointerEvent;
    Object.defineProperty(unrelatedUp, 'pointerType', { value: 'mouse' });
    Object.defineProperty(unrelatedUp, 'pointerId', { value: 99 });
    act(() => {
      window.dispatchEvent(unrelatedUp);
    });
    expect(onWindowPointerEnd).not.toHaveBeenCalled();

    // Outside release of pointerId = 7 DOES trigger fallback end
    const activeUp = new Event('pointerup', { bubbles: true }) as unknown as PointerEvent;
    Object.defineProperty(activeUp, 'pointerType', { value: 'mouse' });
    Object.defineProperty(activeUp, 'pointerId', { value: 7 });
    act(() => {
      window.dispatchEvent(activeUp);
    });
    expect(onWindowPointerEnd).toHaveBeenCalledTimes(1);

    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it('skips wheel scaling in trace_adjust when traceEnabledRef is false', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const onChangeTraceSettings = vi.fn();
    const setPan = vi.fn();
    const containerRef: React.RefObject<HTMLDivElement | null> = { current: null };

    function Harness() {
      useCanvasNativeGestures({
        containerRef,
        canvasGroupRef: { current: null },
        getContainerRectFast: () => ({ left: 0, top: 0, width: 800, height: 600 }),
        upm: 1000,
        isAnyModalOpenRef: { current: false },
        toolModeRef: { current: 'trace_adjust' as ToolMode },
        traceEnabledRef: { current: false },
        brushWidthRef: { current: 40 },
        eraserSizeRef: { current: 20 },
        onChangeBrushWidthRef: { current: undefined },
        onChangeTraceSettingsRef: { current: onChangeTraceSettings },
        setEraserSize: vi.fn(),
        setZoom: vi.fn(),
        setPan,
        zoomRef: { current: 1 },
        panRef: { current: { x: 0, y: 0 } },
        clampPan: (p) => p,
        showCanvasToast: vi.fn(),
        setTouchLoupeState: vi.fn(),
        isErasingRef: { current: false },
        resetEraserVisuals: vi.fn(),
        touchPointersRef: { current: new Map() },
        pointerTypesRef: { current: new Map() },
        isTwoFingerGestureRef: { current: false },
        twoFingerCooldownUntilRef: { current: 0 },
        isPenDrawingRef: { current: false },
        lastPenActiveTimeRef: { current: 0 },
      });
      return React.createElement('div', {
        ref: (el: HTMLDivElement | null) => {
          containerRef.current = el;
        },
      });
    }

    act(() => {
      root.render(React.createElement(Harness));
    });

    const target = containerRef.current as HTMLDivElement;
    act(() => {
      target.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, cancelable: true, bubbles: true }));
    });
    expect(onChangeTraceSettings).not.toHaveBeenCalled();

    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it('clears 2-finger gesture state on outside touch release without firing fallback end for a stale foreign pointerId', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const onWindowPointerEnd = vi.fn();
    const containerRef: React.RefObject<HTMLDivElement | null> = { current: null };
    const touchPointersRef = { current: new Map<number, { x: number; y: number }>([[1, { x: 50, y: 50 }]]) };
    const pointerTypesRef = { current: new Map<number, string>([[1, 'touch']]) };
    const isTwoFingerGestureRef = { current: true };
    const activeDrawingPointerIdRef = { current: 99 as number | null };

    function Harness() {
      useCanvasNativeGestures({
        containerRef,
        canvasGroupRef: { current: null },
        getContainerRectFast: () => ({ left: 0, top: 0, width: 800, height: 600 }),
        upm: 1000,
        isAnyModalOpenRef: { current: false },
        toolModeRef: { current: 'select' as ToolMode },
        brushWidthRef: { current: 40 },
        eraserSizeRef: { current: 20 },
        onChangeBrushWidthRef: { current: undefined },
        onChangeTraceSettingsRef: { current: undefined },
        setEraserSize: vi.fn(),
        setZoom: vi.fn(),
        setPan: vi.fn(),
        zoomRef: { current: 1 },
        panRef: { current: { x: 0, y: 0 } },
        clampPan: (p) => p,
        showCanvasToast: vi.fn(),
        setTouchLoupeState: vi.fn(),
        isErasingRef: { current: false },
        resetEraserVisuals: vi.fn(),
        touchPointersRef,
        pointerTypesRef,
        isTwoFingerGestureRef,
        twoFingerCooldownUntilRef: { current: 0 },
        isPenDrawingRef: { current: false },
        lastPenActiveTimeRef: { current: 0 },
        onWindowPointerEndRef: { current: onWindowPointerEnd },
        activeDrawingPointerIdRef,
      });
      return React.createElement('div', {
        ref: (el: HTMLDivElement | null) => {
          containerRef.current = el;
        },
      });
    }

    act(() => {
      root.render(React.createElement(Harness));
    });

    const touchUp = new Event('pointerup', { bubbles: true }) as unknown as PointerEvent;
    Object.defineProperty(touchUp, 'pointerType', { value: 'touch' });
    Object.defineProperty(touchUp, 'pointerId', { value: 1 });
    act(() => {
      window.dispatchEvent(touchUp);
    });

    expect(isTwoFingerGestureRef.current).toBe(false);
    expect(touchPointersRef.current.size).toBe(0);
    expect(onWindowPointerEnd).not.toHaveBeenCalled();

    act(() => {
      root.unmount();
    });
    host.remove();
  });
});
