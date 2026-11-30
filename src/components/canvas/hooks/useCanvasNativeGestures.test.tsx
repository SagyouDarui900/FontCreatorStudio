// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { useCanvasNativeGestures } from './useCanvasNativeGestures';
import { ToolMode } from '../../../types';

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
});

