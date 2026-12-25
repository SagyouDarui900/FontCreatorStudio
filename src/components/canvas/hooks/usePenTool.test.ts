// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { applyClosingHandleSymmetry, usePenTool } from './usePenTool';
import { BezierNode, PathContour } from '../../../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe('applyClosingHandleSymmetry', () => {
  it('mirrors start handleOut -> handleIn and end handleIn -> handleOut for smooth nodes', () => {
    const nodes: BezierNode[] = [
      { id: 'n0', x: 100, y: 100, type: 'smooth', handleOut: { x: 140, y: 120 } },
      { id: 'n1', x: 300, y: 100, type: 'corner' },
      { id: 'n2', x: 200, y: 300, type: 'symmetric', handleIn: { x: 240, y: 260 } },
    ];

    const result = applyClosingHandleSymmetry(nodes, false);

    expect(result[0].handleIn).toEqual({ x: 60, y: 80 });
    expect(result[2].handleOut).toEqual({ x: 160, y: 340 });
    // Original objects remain unmutated
    expect(nodes[0].handleIn).toBeUndefined();
    expect(nodes[2].handleOut).toBeUndefined();
  });

  it('skips start node handle mirroring when skipStartMirror is true (user already dragged closing handle)', () => {
    const nodes: BezierNode[] = [
      { id: 'n0', x: 100, y: 100, type: 'smooth', handleOut: { x: 150, y: 100 } },
      { id: 'n1', x: 300, y: 100, type: 'corner' },
      { id: 'n2', x: 200, y: 300, type: 'smooth', handleIn: { x: 230, y: 280 } },
    ];

    const result = applyClosingHandleSymmetry(nodes, true);

    expect(result[0].handleIn).toBeUndefined();
    expect(result[2].handleOut).toEqual({ x: 170, y: 320 });
  });

  it('does not mirror handles for corner nodes or paths shorter than 3 nodes', () => {
    const shortPath: BezierNode[] = [
      { id: 'n0', x: 0, y: 0, type: 'smooth', handleOut: { x: 20, y: 20 } },
      { id: 'n1', x: 100, y: 0, type: 'smooth', handleIn: { x: 80, y: 20 } },
    ];
    expect(applyClosingHandleSymmetry(shortPath)).toEqual(shortPath);

    const cornerNodes: BezierNode[] = [
      { id: 'n0', x: 0, y: 0, type: 'corner', handleOut: { x: 20, y: 20 } },
      { id: 'n1', x: 100, y: 0, type: 'corner' },
      { id: 'n2', x: 50, y: 100, type: 'corner', handleIn: { x: 70, y: 80 } },
    ];
    const cornerResult = applyClosingHandleSymmetry(cornerNodes);
    expect(cornerResult[0].handleIn).toBeUndefined();
    expect(cornerResult[2].handleOut).toBeUndefined();
  });

  it('has clean default pen interaction metadata after reset', async () => {
    const { setPenInteractionMeta, resetPenInteractionMeta, getPenInteractionMeta } = await import('../penMouseStore');
    setPenInteractionMeta({
      isDraggingHandle: true,
      isClosingPath: true,
      pointerType: 'touch',
      isShiftLocked: true,
    });
    expect(getPenInteractionMeta().isClosingPath).toBe(true);
    resetPenInteractionMeta();
    expect(getPenInteractionMeta()).toEqual({
      isDraggingHandle: false,
      isClosingPath: false,
      pointerType: 'mouse',
      isShiftLocked: false,
    });
  });

  it('commits only once when handleFinishPenContour is invoked twice synchronously (StrictMode / rapid tool switch)', () => {
    const contoursRef = { current: [] as PathContour[] };
    const onChangeContours = vi.fn((next: PathContour[]) => {
      contoursRef.current = next;
    });
    const onCommitHistory = vi.fn();
    let api: ReturnType<typeof usePenTool> | null = null;

    function Harness() {
      const containerRef = React.useRef<HTMLDivElement | null>(null);
      api = usePenTool({
        contours: [],
        contoursRef,
        autoResolveBrushOverlap: false,
        containerRef,
        onChangeContours,
        onCommitHistory,
        showCanvasToast: vi.fn(),
        setSelectedContourId: vi.fn(),
        setSelectedContourIds: vi.fn(),
        setSelectedNodeId: vi.fn(),
        setSelectedHandleType: vi.fn(),
      });
      return null;
    }

    const container = document.createElement('div');
    const root = createRoot(container);
    act(() => {
      root.render(React.createElement(Harness));
    });

    act(() => {
      api!.setActivePenContour({
        id: 'pen-1',
        closed: false,
        nodes: [
          { id: 'n1', x: 100, y: 100, type: 'corner' },
          { id: 'n2', x: 300, y: 100, type: 'corner' },
        ],
      });
    });

    act(() => {
      api!.handleFinishPenContour(false);
      api!.handleFinishPenContour(false);
    });

    expect(onCommitHistory).toHaveBeenCalledTimes(1);
    expect(onChangeContours).toHaveBeenCalledTimes(1);
    expect(contoursRef.current.length).toBeGreaterThanOrEqual(1);
    expect(api!.activePenContour).toBeNull();

    act(() => {
      root.unmount();
    });
  });

  it('expandStrokeContours preserves uniform corner thickness via miter join and drops degenerate paths', async () => {
    const { expandStrokeContours } = await import('../../../utils/path');

    const cornerContour: PathContour = {
      id: 'l-corner',
      closed: false,
      nodes: [
        { id: 'a', x: 100, y: 100, type: 'corner' },
        { id: 'b', x: 300, y: 100, type: 'corner' },
        { id: 'c', x: 300, y: 300, type: 'corner' },
      ],
    };
    const expanded = expandStrokeContours([cornerContour], 40, 'butt');
    expect(expanded).toHaveLength(1);
    expect(expanded[0].closed).toBe(true);
    // Outer corner at (300, 100) must reach (320, 80) and inner corner (280, 120) — full 20px half-width in both axes
    const xs = expanded[0].nodes.map((n) => n.x);
    const ys = expanded[0].nodes.map((n) => n.y);
    expect(Math.max(...xs)).toBeGreaterThanOrEqual(319);
    expect(Math.min(...ys)).toBeLessThanOrEqual(81);

    const degenerate: PathContour = {
      id: 'zero-len',
      closed: false,
      nodes: [
        { id: 'z1', x: 150, y: 150, type: 'corner' },
        { id: 'z2', x: 150, y: 150, type: 'corner' },
      ],
    };
    expect(expandStrokeContours([degenerate], 40, 'round')).toEqual([]);
  });
});
