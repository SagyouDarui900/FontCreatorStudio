// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { usePointerMetricsDrag } from './usePointerMetricsDrag';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function fakePointerEvent(
  pointerType: string
): React.PointerEvent<SVGSVGElement> {
  return { pointerType } as React.PointerEvent<SVGSVGElement>;
}

describe('usePointerMetricsDrag hit-test Y range and ruler mode (M18)', () => {
  let container: HTMLDivElement | null = null;
  let root: ReturnType<typeof createRoot> | null = null;

  afterEach(() => {
    act(() => root?.unmount());
    container?.remove();
    container = null;
    root = null;
  });

  function renderHarness(props: {
    toolMode: 'select' | 'ruler';
    lockGuidelines: boolean;
    showCanvasToast?: (msg: string, desc?: string) => void;
  }) {
    let hookApi!: ReturnType<typeof usePointerMetricsDrag>;
    let draggingMetric: 'lsb' | 'rsb' | null = null;
    const setDraggingMetric = vi.fn((m: 'lsb' | 'rsb' | null) => {
      draggingMetric = m;
    });
    function Harness() {
      hookApi = usePointerMetricsDrag({
        zoom: 1,
        lsb: 50,
        advanceWidth: 1000,
        onChangeLsb: vi.fn(),
        onChangeAdvanceWidth: vi.fn(),
        onCommitHistory: vi.fn(),
        draggingMetric,
        setDraggingMetric,
        lockGuidelines: props.lockGuidelines,
        toolMode: props.toolMode,
        isDrawingTool: false,
        upm: 1000,
        showCanvasToast: props.showCanvasToast ?? vi.fn(),
      });
      return null;
    }
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root!.render(<Harness />);
    });
    return {
      pointerDown: (x: number, y: number) =>
        hookApi.handleMetricsPointerDown({ x, y }, fakePointerEvent('mouse')),
      get draggingMetric() {
        return draggingMetric;
      },
    };
  }

  it('starts an LSB drag when the pointer is on the line within its Y range', () => {
    const h = renderHarness({ toolMode: 'select', lockGuidelines: false });
    let started = false;
    act(() => {
      started = h.pointerDown(50, 500);
    });
    expect(started).toBe(true);
    expect(h.draggingMetric).toBe('lsb');
  });

  it('does not start a drag far above the drawn line (Y range, M18)', () => {
    const h = renderHarness({ toolMode: 'select', lockGuidelines: false });
    let started = false;
    act(() => {
      started = h.pointerDown(50, -100);
    });
    expect(started).toBe(false);
    expect(h.draggingMetric).toBe(null);
  });

  it('does not start a drag far below the EM box (Y range, M18)', () => {
    const h = renderHarness({ toolMode: 'select', lockGuidelines: false });
    let started = false;
    act(() => {
      started = h.pointerDown(50, 2000);
    });
    expect(started).toBe(false);
    expect(h.draggingMetric).toBe(null);
  });

  it('still starts a drag just below the EM box, inside the descender margin', () => {
    const h = renderHarness({ toolMode: 'select', lockGuidelines: false });
    let started = false;
    act(() => {
      started = h.pointerDown(1000, 1200);
    });
    expect(started).toBe(true);
    expect(h.draggingMetric).toBe('rsb');
  });

  it('does not start a metric drag in ruler mode, so the ruler measurement wins (M18)', () => {
    const h = renderHarness({ toolMode: 'ruler', lockGuidelines: false });
    let started = false;
    act(() => {
      started = h.pointerDown(50, 500);
    });
    expect(started).toBe(false);
    expect(h.draggingMetric).toBe(null);
  });

  it('does not show the lock toast for a locked click outside the Y range', () => {
    const showCanvasToast = vi.fn();
    const h = renderHarness({ toolMode: 'select', lockGuidelines: true, showCanvasToast });
    let started = false;
    act(() => {
      started = h.pointerDown(50, -100);
    });
    expect(started).toBe(false);
    expect(showCanvasToast).not.toHaveBeenCalled();
  });

  it('shows the lock toast for a locked click on the line within the Y range', () => {
    const showCanvasToast = vi.fn();
    const h = renderHarness({ toolMode: 'select', lockGuidelines: true, showCanvasToast });
    let started = false;
    act(() => {
      started = h.pointerDown(50, 500);
    });
    expect(started).toBe(false);
    expect(showCanvasToast).toHaveBeenCalledTimes(1);
  });
});
