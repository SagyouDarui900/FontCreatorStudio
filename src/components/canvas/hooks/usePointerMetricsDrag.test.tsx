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
    showMetrics?: boolean;
    isGlyphLocked?: boolean;
    lsb?: number;
    advanceWidth?: number;
    showCanvasToast?: (msg: string, desc?: string) => void;
    onChangeLsb?: (val: number, opts?: { skipHistory?: boolean }) => void;
    onChangeAdvanceWidth?: (val: number, opts?: { skipHistory?: boolean }) => void;
    onCommitHistory?: () => void;
    onCommitMetricsDrag?: () => void;
    onCancelMetricsDrag?: (hadCommittedHistory: boolean) => void;
  }) {
    let hookApi!: ReturnType<typeof usePointerMetricsDrag>;
    let latestDraggingMetric: 'lsb' | 'rsb' | null = null;
    function Harness() {
      const [draggingMetric, setDraggingMetricState] = React.useState<'lsb' | 'rsb' | null>(null);
      latestDraggingMetric = draggingMetric;
      hookApi = usePointerMetricsDrag({
        zoom: 1,
        lsb: props.lsb ?? 50,
        advanceWidth: props.advanceWidth ?? 1000,
        onChangeLsb: props.onChangeLsb ?? vi.fn(),
        onChangeAdvanceWidth: props.onChangeAdvanceWidth ?? vi.fn(),
        onCommitHistory: props.onCommitHistory ?? vi.fn(),
        onCommitMetricsDrag: props.onCommitMetricsDrag,
        onCancelMetricsDrag: props.onCancelMetricsDrag,
        draggingMetric,
        setDraggingMetric: setDraggingMetricState,
        lockGuidelines: props.lockGuidelines,
        showMetrics: props.showMetrics,
        isGlyphLocked: props.isGlyphLocked,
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
      pointerMove: (x: number, y: number) =>
        hookApi.handleMetricsPointerMove({ x, y }),
      pointerUp: () => hookApi.handleMetricsPointerUp(),
      pointerCancel: () => hookApi.handleMetricsPointerCancel(),
      get draggingMetric() {
        return latestDraggingMetric;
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

  it('invokes onCommitMetricsDrag on pointerUp and onCancelMetricsDrag(true) on pointerCancel after move', () => {
    const onChangeLsb = vi.fn();
    const onCommitHistory = vi.fn();
    const onCommitMetricsDrag = vi.fn();
    const onCancelMetricsDrag = vi.fn();
    const h = renderHarness({
      toolMode: 'select',
      lockGuidelines: false,
      onChangeLsb,
      onCommitHistory,
      onCommitMetricsDrag,
      onCancelMetricsDrag,
    });

    act(() => {
      h.pointerDown(50, 500);
    });
    act(() => {
      h.pointerMove(90, 500);
    });
    act(() => {
      h.pointerUp();
    });
    expect(onCommitHistory).toHaveBeenCalledTimes(1);
    expect(onChangeLsb).toHaveBeenCalledWith(90, { skipHistory: true });
    expect(onCommitMetricsDrag).toHaveBeenCalledTimes(1);
    expect(onCancelMetricsDrag).not.toHaveBeenCalled();
    expect(h.draggingMetric).toBe(null);

    act(() => {
      h.pointerDown(50, 500);
    });
    act(() => {
      h.pointerMove(80, 500);
    });
    act(() => {
      h.pointerCancel();
    });
    expect(onCancelMetricsDrag).toHaveBeenCalledWith(true);
    expect(h.draggingMetric).toBe(null);
  });

  it('does not start dragging metrics when showMetrics is false', () => {
    const h = renderHarness({ toolMode: 'select', lockGuidelines: false, showMetrics: false });
    let started = false;
    act(() => {
      started = h.pointerDown(50, 500);
    });
    expect(started).toBe(false);
    expect(h.draggingMetric).toBe(null);
  });

  it('blocks dragging and shows lock toast when isGlyphLocked is true', () => {
    const showCanvasToast = vi.fn();
    const h = renderHarness({
      toolMode: 'select',
      lockGuidelines: false,
      isGlyphLocked: true,
      showCanvasToast,
    });
    let started = false;
    act(() => {
      started = h.pointerDown(50, 500);
    });
    expect(started).toBe(false);
    expect(h.draggingMetric).toBe(null);
    expect(showCanvasToast).toHaveBeenCalledWith(
      '編集ロック中です',
      'ヘッダーの鍵アイコンで解除できます'
    );
  });

  it('allows dragging advance width down to zero width (adv = lsb = 0)', () => {
    const onChangeAdvanceWidth = vi.fn();
    const h = renderHarness({
      toolMode: 'select',
      lockGuidelines: false,
      lsb: 0,
      advanceWidth: 50,
      onChangeAdvanceWidth,
    });
    act(() => {
      h.pointerDown(50, 500);
    });
    act(() => {
      h.pointerMove(0, 500);
    });
    expect(onChangeAdvanceWidth).toHaveBeenCalledWith(0, { skipHistory: true });
  });

  it('does nothing on idle pointerUp when no metric drag is active', () => {
    const onCommitMetricsDrag = vi.fn();
    const h = renderHarness({
      toolMode: 'select',
      lockGuidelines: false,
      onCommitMetricsDrag,
    });
    act(() => {
      h.pointerUp();
    });
    expect(onCommitMetricsDrag).not.toHaveBeenCalled();
  });
});
