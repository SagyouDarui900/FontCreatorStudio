// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { RADICAL_MAX_ZOOM, RADICAL_MIN_ZOOM, useRadicalCanvas } from './useRadicalCanvas';
import { CustomPart, PathContour, ToolMode } from '../../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function createRectPart(): CustomPart {
  return {
    id: 'part-1',
    name: 'テスト部品',
    category: 'other',
    contours: [
      {
        id: 'c1',
        closed: true,
        nodes: [
          { id: 'n1', x: 100, y: 100, type: 'corner', handleIn: null, handleOut: null },
          { id: 'n2', x: 300, y: 100, type: 'corner', handleIn: null, handleOut: null },
          { id: 'n3', x: 300, y: 300, type: 'corner', handleIn: null, handleOut: null },
          { id: 'n4', x: 100, y: 300, type: 'corner', handleIn: null, handleOut: null },
        ],
      },
    ],
    createdAt: 1000,
    updatedAt: 1000,
  };
}

function makePointerEvent(
  type: string,
  clientX: number,
  clientY: number,
  opts: Partial<{ pointerId: number; pointerType: string; button: number; shiftKey: boolean; altKey: boolean }> = {}
): React.PointerEvent<SVGSVGElement> {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  return {
    type,
    clientX,
    clientY,
    pointerId: opts.pointerId ?? 1,
    pointerType: opts.pointerType ?? 'mouse',
    button: opts.button ?? 0,
    pressure: 0.5,
    timeStamp: Date.now(),
    shiftKey: opts.shiftKey ?? false,
    altKey: opts.altKey ?? false,
    currentTarget: el,
    target: el,
    nativeEvent: {
      pointerType: opts.pointerType ?? 'mouse',
      pressure: 0.5,
      timeStamp: Date.now(),
      clientX,
      clientY,
    },
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  } as unknown as React.PointerEvent<SVGSVGElement>;
}

describe('useRadicalCanvas bug & leak fixes', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('prevents runaway double-add node drag deltas across same-frame pointermove events', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    let api!: ReturnType<typeof useRadicalCanvas>;
    let latestParts: CustomPart[] = [createRectPart()];
    const setUndoStack = vi.fn();

    function Harness() {
      const [parts, setParts] = React.useState<CustomPart[]>(latestParts);
      latestParts = parts;
      const [selectedNodeId, setSelectedNodeId] = React.useState<string | null>(null);
      const [selectedContourId, setSelectedContourId] = React.useState<string | null>(null);
      const [toolMode, setToolMode] = React.useState<ToolMode>('select');
      const [zoom, setZoom] = React.useState(1);
      const [pan, setPan] = React.useState({ x: 0, y: 0 });
      const [activeSnapLines, setActiveSnapLines] = React.useState<{ x: number | null; y: number | null }>({ x: null, y: null });

      api = useRadicalCanvas({
        activePart: parts[0],
        commitPartChange: (contours) => {
          setParts((prev) => prev.map((p) => ({ ...p, contours })));
        },
        toolMode,
        setToolMode,
        brushStyle: 'marumoji',
        brushWidth: 40,
        isStraightMode: false,
        pressureSensitivity: 'off',
        eraserMode: 'stroke',
        eraserRadius: 20,
        isAutoUnionMode: false,
        notify: vi.fn(),
        zoom,
        setZoom,
        pan,
        setPan,
        isSpacePressed: false,
        selectedNodeId,
        setSelectedNodeId,
        selectedContourId,
        setSelectedContourId,
        activeSnapLines,
        setActiveSnapLines,
        setParts,
        isSnapEnabled: false,
        showGrid: false,
        setUndoStack,
        setRedoStack: vi.fn(),
      });

      return <svg ref={api.svgCanvasRef} />;
    }

    act(() => {
      root.render(<Harness />);
    });

    vi.spyOn(api.svgCanvasRef.current!, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 1000,
      height: 1000,
      right: 1000,
      bottom: 1000,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    act(() => {
      // Grab node n1 at (100, 100), move synchronously in 3 steps to (130, 100)
      api.handlePointerDown(makePointerEvent('pointerdown', 100, 100));
      api.handlePointerMove(makePointerEvent('pointermove', 110, 100));
      api.handlePointerMove(makePointerEvent('pointermove', 120, 100));
      api.handlePointerMove(makePointerEvent('pointermove', 130, 100));
      api.handlePointerUp(makePointerEvent('pointerup', 130, 100));
    });

    const movedNode = latestParts[0].contours[0].nodes.find((n) => n.id === 'n1')!;
    expect(movedNode.x).toBe(130);
    expect(movedNode.y).toBe(100);
    expect(setUndoStack).toHaveBeenCalledTimes(1);

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('commits node eraser deletions even when the contour survives with fewer nodes', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    let api!: ReturnType<typeof useRadicalCanvas>;
    let latestParts: CustomPart[] = [createRectPart()];
    const setUndoStack = vi.fn();

    function Harness() {
      const [parts, setParts] = React.useState<CustomPart[]>(latestParts);
      latestParts = parts;
      const [selectedNodeId, setSelectedNodeId] = React.useState<string | null>(null);
      const [selectedContourId, setSelectedContourId] = React.useState<string | null>(null);
      const [toolMode, setToolMode] = React.useState<ToolMode>('eraser');
      const [zoom, setZoom] = React.useState(1);
      const [pan, setPan] = React.useState({ x: 0, y: 0 });
      const [activeSnapLines, setActiveSnapLines] = React.useState<{ x: number | null; y: number | null }>({ x: null, y: null });

      api = useRadicalCanvas({
        activePart: parts[0],
        commitPartChange: (contours) => {
          setParts((prev) => prev.map((p) => ({ ...p, contours })));
        },
        toolMode,
        setToolMode,
        brushStyle: 'marumoji',
        brushWidth: 40,
        isStraightMode: false,
        pressureSensitivity: 'off',
        eraserMode: 'node',
        eraserRadius: 20,
        isAutoUnionMode: false,
        notify: vi.fn(),
        zoom,
        setZoom,
        pan,
        setPan,
        isSpacePressed: false,
        selectedNodeId,
        setSelectedNodeId,
        selectedContourId,
        setSelectedContourId,
        activeSnapLines,
        setActiveSnapLines,
        setParts,
        isSnapEnabled: false,
        showGrid: false,
        setUndoStack,
        setRedoStack: vi.fn(),
      });

      return <svg ref={api.svgCanvasRef} />;
    }

    act(() => {
      root.render(<Harness />);
    });

    vi.spyOn(api.svgCanvasRef.current!, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 1000,
      height: 1000,
      right: 1000,
      bottom: 1000,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 100, 100));
      api.handlePointerUp(makePointerEvent('pointerup', 100, 100));
    });

    expect(latestParts[0].contours.length).toBe(1);
    expect(latestParts[0].contours[0].nodes.length).toBe(3);
    expect(setUndoStack).toHaveBeenCalledTimes(1);

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('clears touch pinch tracking on pointercancel so subsequent single-pointer strokes work, supports rounded_rect, and cancels rAF on unmount', () => {
    const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame');
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 4242);

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    let api!: ReturnType<typeof useRadicalCanvas>;
    let committedContours: PathContour[] = [];

    function Harness({ tool }: { tool: ToolMode }) {
      const [parts, setParts] = React.useState<CustomPart[]>([createRectPart()]);
      const [selectedNodeId, setSelectedNodeId] = React.useState<string | null>(null);
      const [selectedContourId, setSelectedContourId] = React.useState<string | null>(null);
      const [zoom, setZoom] = React.useState(1);
      const [pan, setPan] = React.useState({ x: 0, y: 0 });
      const [activeSnapLines, setActiveSnapLines] = React.useState<{ x: number | null; y: number | null }>({ x: null, y: null });

      api = useRadicalCanvas({
        activePart: parts[0],
        commitPartChange: (contours) => {
          committedContours = contours;
          setParts((prev) => prev.map((p) => ({ ...p, contours })));
        },
        toolMode: tool,
        setToolMode: vi.fn(),
        brushStyle: 'marumoji',
        brushWidth: 40,
        isStraightMode: false,
        pressureSensitivity: 'off',
        eraserMode: 'stroke',
        eraserRadius: 20,
        isAutoUnionMode: false,
        notify: vi.fn(),
        zoom,
        setZoom,
        pan,
        setPan,
        isSpacePressed: false,
        selectedNodeId,
        setSelectedNodeId,
        selectedContourId,
        setSelectedContourId,
        activeSnapLines,
        setActiveSnapLines,
        setParts,
        isSnapEnabled: false,
        showGrid: false,
        setUndoStack: vi.fn(),
        setRedoStack: vi.fn(),
      });

      return <svg ref={api.svgCanvasRef} />;
    }

    act(() => {
      root.render(<Harness tool="rounded_rect" />);
    });

    vi.spyOn(api.svgCanvasRef.current!, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 1000,
      height: 1000,
      right: 1000,
      bottom: 1000,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    // Verify rounded_rect generates smooth Bezier corner nodes (more than 4 rectangle corners)
    const roundedContours = api.getShapeContours('rounded_rect', { x: 100, y: 100 }, { x: 300, y: 300 });
    expect(roundedContours.length).toBe(1);
    expect(roundedContours[0].nodes.length).toBeGreaterThan(4);

    // Enter two-touch pinch then cancel both pointers via pointercancel
    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 100, 100, { pointerId: 10, pointerType: 'touch' }));
      api.handlePointerDown(makePointerEvent('pointerdown', 200, 200, { pointerId: 11, pointerType: 'touch' }));
      api.handlePointerCancel(makePointerEvent('pointercancel', 100, 100, { pointerId: 10, pointerType: 'touch' }));
      api.handlePointerCancel(makePointerEvent('pointercancel', 200, 200, { pointerId: 11, pointerType: 'touch' }));
    });

    // Single touch shape creation in same frame should commit properly without stuck pinch state
    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 150, 150, { pointerId: 12, pointerType: 'touch' }));
      api.handlePointerMove(makePointerEvent('pointermove', 350, 350, { pointerId: 12, pointerType: 'touch' }));
      api.handlePointerUp(makePointerEvent('pointerup', 350, 350, { pointerId: 12, pointerType: 'touch' }));
    });
    expect(committedContours.length).toBe(2);

    // Start brush stroke to schedule rAF, then unmount to verify cancelAnimationFrame
    act(() => {
      root.render(<Harness tool="brush" />);
    });
    vi.spyOn(api.svgCanvasRef.current!, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 1000,
      height: 1000,
      right: 1000,
      bottom: 1000,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 100, 100));
      api.handlePointerMove(makePointerEvent('pointermove', 150, 150));
    });

    act(() => {
      root.unmount();
    });
    expect(cancelSpy).toHaveBeenCalledWith(4242);
    container.remove();
  });

  it('ignores right-click pointerdown so it never draws or alters contours', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    let api!: ReturnType<typeof useRadicalCanvas>;
    const commitPartChange = vi.fn();

    function Harness() {
      const [parts] = React.useState<CustomPart[]>([createRectPart()]);
      const [selectedNodeId, setSelectedNodeId] = React.useState<string | null>(null);
      const [selectedContourId, setSelectedContourId] = React.useState<string | null>(null);
      const [zoom, setZoom] = React.useState(1);
      const [pan, setPan] = React.useState({ x: 0, y: 0 });
      const [activeSnapLines, setActiveSnapLines] = React.useState<{ x: number | null; y: number | null }>({ x: null, y: null });

      api = useRadicalCanvas({
        activePart: parts[0],
        commitPartChange,
        toolMode: 'brush',
        setToolMode: vi.fn(),
        brushStyle: 'marumoji',
        brushWidth: 40,
        isStraightMode: false,
        pressureSensitivity: 'off',
        eraserMode: 'stroke',
        eraserRadius: 20,
        isAutoUnionMode: false,
        notify: vi.fn(),
        zoom,
        setZoom,
        pan,
        setPan,
        isSpacePressed: false,
        selectedNodeId,
        setSelectedNodeId,
        selectedContourId,
        setSelectedContourId,
        activeSnapLines,
        setActiveSnapLines,
        setParts: vi.fn(),
        isSnapEnabled: false,
        showGrid: false,
        setUndoStack: vi.fn(),
        setRedoStack: vi.fn(),
      });

      return <svg ref={api.svgCanvasRef} />;
    }

    act(() => {
      root.render(<Harness />);
    });

    vi.spyOn(api.svgCanvasRef.current!, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 1000,
      height: 1000,
      right: 1000,
      bottom: 1000,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 150, 150, { button: 2 }));
      api.handlePointerMove(makePointerEvent('pointermove', 250, 250, { button: 2 }));
      api.handlePointerUp(makePointerEvent('pointerup', 250, 250, { button: 2 }));
    });

    expect(commitPartChange).not.toHaveBeenCalled();

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('supports drag-to-pull Bezier handles, flattening last-node handleOut on click, and drag-to-close curves in pen mode', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    let api!: ReturnType<typeof useRadicalCanvas>;
    let latestParts: CustomPart[] = [{
      ...createRectPart(),
      contours: [],
    }];
    const setToolMode = vi.fn();

    function Harness() {
      const [parts, setParts] = React.useState<CustomPart[]>(latestParts);
      latestParts = parts;
      const [selectedNodeId, setSelectedNodeId] = React.useState<string | null>(null);
      const [selectedContourId, setSelectedContourId] = React.useState<string | null>(null);
      const [zoom, setZoom] = React.useState(1);
      const [pan, setPan] = React.useState({ x: 0, y: 0 });
      const [activeSnapLines, setActiveSnapLines] = React.useState<{ x: number | null; y: number | null }>({ x: null, y: null });

      api = useRadicalCanvas({
        activePart: parts[0],
        commitPartChange: (contours) => {
          setParts((prev) => prev.map((p) => ({ ...p, contours })));
        },
        toolMode: 'pen',
        setToolMode,
        brushStyle: 'marumoji',
        brushWidth: 40,
        isStraightMode: false,
        pressureSensitivity: 'off',
        eraserMode: 'stroke',
        eraserRadius: 20,
        isAutoUnionMode: false,
        notify: vi.fn(),
        zoom,
        setZoom,
        pan,
        setPan,
        isSpacePressed: false,
        selectedNodeId,
        setSelectedNodeId,
        selectedContourId,
        setSelectedContourId,
        activeSnapLines,
        setActiveSnapLines,
        setParts,
        isSnapEnabled: false,
        showGrid: false,
        setUndoStack: vi.fn(),
        setRedoStack: vi.fn(),
      });

      return <svg ref={api.svgCanvasRef} />;
    }

    act(() => {
      root.render(<Harness />);
    });

    vi.spyOn(api.svgCanvasRef.current!, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 1000,
      height: 1000,
      right: 1000,
      bottom: 1000,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    // 1. Place node 0 at (100, 100)
    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 100, 100));
      api.handlePointerUp(makePointerEvent('pointerup', 100, 100));
    });
    // 2. Place node 1 at (300, 100) and drag to pull handles
    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 300, 100));
      api.handlePointerMove(makePointerEvent('pointermove', 340, 140));
    });
    expect(api.isPenDraggingHandle).toBe(true);
    act(() => {
      api.handlePointerUp(makePointerEvent('pointerup', 340, 140));
    });
    expect(api.isPenDraggingHandle).toBe(false);
    expect(api.activePenContour?.nodes[1].handleOut).toEqual({ x: 340, y: 140 });

    // 3. Click node 1 again to flatten handleOut without adding a duplicate node
    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 301, 101));
      api.handlePointerUp(makePointerEvent('pointerup', 301, 101));
    });
    expect(api.activePenContour?.nodes.length).toBe(2);
    expect(api.activePenContour?.nodes[1].handleOut).toBeNull();
    expect(api.activePenContour?.nodes[1].handleIn).toEqual({ x: 260, y: 60 });

    // 4. Place node 2 at (200, 300)
    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 200, 300));
      api.handlePointerUp(makePointerEvent('pointerup', 200, 300));
    });

    // 5. Drag on firstNode (100, 100) within threshold to close with curved handles
    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 104, 102));
      api.handlePointerMove(makePointerEvent('pointermove', 130, 80));
      api.handlePointerUp(makePointerEvent('pointerup', 130, 80));
    });

    expect(api.activePenContour).toBeNull();
    expect(latestParts[0].contours.length).toBe(1);
    expect(latestParts[0].contours[0].closed).toBe(true);
    expect(latestParts[0].contours[0].nodes[0].handleOut).toEqual({ x: 130, y: 80 });
    expect(latestParts[0].contours[0].nodes[0].handleIn).toEqual({ x: 70, y: 120 });
    expect(setToolMode).not.toHaveBeenCalledWith('select');

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('does not close a 2-node pen path in the radical studio (H2) and still closes a 3-node path', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    let api!: ReturnType<typeof useRadicalCanvas>;
    let latestParts: CustomPart[] = [{
      ...createRectPart(),
      contours: [],
    }];
    const setToolMode = vi.fn();
    const notify = vi.fn();

    function Harness() {
      const [parts, setParts] = React.useState<CustomPart[]>(latestParts);
      latestParts = parts;
      const [selectedNodeId, setSelectedNodeId] = React.useState<string | null>(null);
      const [selectedContourId, setSelectedContourId] = React.useState<string | null>(null);
      const [zoom, setZoom] = React.useState(1);
      const [pan, setPan] = React.useState({ x: 0, y: 0 });
      const [activeSnapLines, setActiveSnapLines] = React.useState<{ x: number | null; y: number | null }>({ x: null, y: null });

      api = useRadicalCanvas({
        activePart: parts[0],
        commitPartChange: (contours) => {
          setParts((prev) => prev.map((p) => ({ ...p, contours })));
        },
        toolMode: 'pen',
        setToolMode,
        brushStyle: 'marumoji',
        brushWidth: 40,
        isStraightMode: false,
        pressureSensitivity: 'off',
        eraserMode: 'stroke',
        eraserRadius: 20,
        isAutoUnionMode: false,
        notify,
        zoom,
        setZoom,
        pan,
        setPan,
        isSpacePressed: false,
        selectedNodeId,
        setSelectedNodeId,
        selectedContourId,
        setSelectedContourId,
        activeSnapLines,
        setActiveSnapLines,
        setParts,
        isSnapEnabled: false,
        showGrid: false,
        setUndoStack: vi.fn(),
        setRedoStack: vi.fn(),
      });

      return <svg ref={api.svgCanvasRef} />;
    }

    act(() => {
      root.render(<Harness />);
    });

    vi.spyOn(api.svgCanvasRef.current!, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 1000,
      height: 1000,
      right: 1000,
      bottom: 1000,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    // 1. Place node 0 at (100, 100)
    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 100, 100));
      api.handlePointerUp(makePointerEvent('pointerup', 100, 100));
    });
    // 2. Place node 1 at (300, 100)
    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 300, 100));
      api.handlePointerUp(makePointerEvent('pointerup', 300, 100));
    });
    expect(api.activePenContour?.nodes.length).toBe(2);

    // 3. Click near the first node with only 2 nodes: must not close.
    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 104, 102));
      api.handlePointerUp(makePointerEvent('pointerup', 104, 102));
    });
    expect(notify).toHaveBeenCalledWith('パスを閉じるには3点以上が必要です', 'info');
    expect(api.activePenContour?.closed).toBe(false);
    expect(api.activePenContour?.nodes.length).toBe(2);
    expect(latestParts[0].contours.length).toBe(0);

    // 4. Place node 2 at (200, 300)
    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 200, 300));
      api.handlePointerUp(makePointerEvent('pointerup', 200, 300));
    });
    expect(api.activePenContour?.nodes.length).toBe(3);

    // 5. Drag on firstNode (100, 100) within threshold to close with 3 nodes.
    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 104, 102));
      api.handlePointerMove(makePointerEvent('pointermove', 130, 80));
      api.handlePointerUp(makePointerEvent('pointerup', 130, 80));
    });

    expect(api.activePenContour).toBeNull();
    expect(latestParts[0].contours.length).toBe(1);
    expect(latestParts[0].contours[0].closed).toBe(true);
    expect(latestParts[0].contours[0].nodes.length).toBe(3);

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('supports Shift lock, Alt center-origin, zoom-adjusted click threshold, line tool, and Escape cancellation in shape mode', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    let api!: ReturnType<typeof useRadicalCanvas>;
    let latestParts: CustomPart[] = [{ ...createRectPart(), contours: [] }];
    let latestSelectedContourId: string | null = 'stale-contour';

    function Harness({ tool, currentZoom = 1 }: { tool: ToolMode; currentZoom?: number }) {
      const [parts, setParts] = React.useState<CustomPart[]>(latestParts);
      latestParts = parts;
      const [selectedNodeId, setSelectedNodeId] = React.useState<string | null>('stale-node');
      const [selectedContourId, setSelectedContourId] = React.useState<string | null>(latestSelectedContourId);
      latestSelectedContourId = selectedContourId;
      const [zoom, setZoom] = React.useState(currentZoom);
      const [pan, setPan] = React.useState({ x: 0, y: 0 });
      const [activeSnapLines, setActiveSnapLines] = React.useState<{ x: number | null; y: number | null }>({ x: null, y: null });

      React.useEffect(() => {
        setZoom(currentZoom);
      }, [currentZoom]);

      api = useRadicalCanvas({
        activePart: parts[0],
        commitPartChange: (contours) => {
          setParts((prev) => prev.map((p) => ({ ...p, contours })));
        },
        toolMode: tool,
        setToolMode: vi.fn(),
        brushStyle: 'marumoji',
        brushWidth: 28,
        isStraightMode: false,
        pressureSensitivity: 'off',
        eraserMode: 'stroke',
        eraserRadius: 20,
        isAutoUnionMode: false,
        notify: vi.fn(),
        zoom,
        setZoom,
        pan,
        setPan,
        isSpacePressed: false,
        selectedNodeId,
        setSelectedNodeId,
        selectedContourId,
        setSelectedContourId,
        activeSnapLines,
        setActiveSnapLines,
        setParts,
        isSnapEnabled: false,
        showGrid: false,
        setUndoStack: vi.fn(),
        setRedoStack: vi.fn(),
      });

      return <svg ref={api.svgCanvasRef} />;
    }

    act(() => {
      root.render(<Harness tool="rect" currentZoom={1} />);
    });

    const mockRect = () => {
      vi.spyOn(api.svgCanvasRef.current!, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        top: 0,
        width: 1000,
        height: 1000,
        right: 1000,
        bottom: 1000,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });
    };
    mockRect();

    // 1. PointerDown clears stale selection and Shift+Alt creates symmetric centered square
    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 500, 500, { shiftKey: true, altKey: true }));
    });
    expect(latestSelectedContourId).toBeNull();
    act(() => {
      api.handlePointerMove(makePointerEvent('pointermove', 560, 520, { shiftKey: true, altKey: true }));
    });
    expect(api.activeShapeContours).toHaveLength(1);
    act(() => {
      api.handlePointerUp(makePointerEvent('pointerup', 560, 520, { shiftKey: true, altKey: true }));
    });
    const rectNodes = latestParts[0].contours[0].nodes;
    expect(Math.min(...rectNodes.map((n) => n.x))).toBe(440);
    expect(Math.max(...rectNodes.map((n) => n.x))).toBe(560);
    expect(Math.min(...rectNodes.map((n) => n.y))).toBe(440);
    expect(Math.max(...rectNodes.map((n) => n.y))).toBe(560);

    // 2. Cancel mid-drag discards shape creation
    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 100, 100));
      api.handlePointerMove(makePointerEvent('pointermove', 250, 250));
      api.cancelShapeCreation();
    });
    expect(api.shapeStartPoint).toBeNull();
    expect(api.activeShapeContours).toHaveLength(0);
    expect(latestParts[0].contours).toHaveLength(1);

    // 3. Click-create with line tool at zoom=0.5 (6 canvas unit drag < 10 / 0.5 = 20 threshold) creates 240px horizontal bar
    act(() => {
      root.render(<Harness tool="line" currentZoom={0.5} />);
    });
    mockRect();
    act(() => {
      // clientX 200->203 at zoom=0.5 => canvasX 400->406 (distance = 6 < 20)
      api.handlePointerDown(makePointerEvent('pointerdown', 200, 200));
      api.handlePointerMove(makePointerEvent('pointermove', 203, 200));
      api.handlePointerUp(makePointerEvent('pointerup', 203, 200));
    });
    expect(latestParts[0].contours).toHaveLength(2);
    const lineNodes = latestParts[0].contours[1].nodes;
    expect(Math.max(...lineNodes.map((n) => n.x)) - Math.min(...lineNodes.map((n) => n.x))).toBeCloseTo(240, 0);
    expect(Math.max(...lineNodes.map((n) => n.y)) - Math.min(...lineNodes.map((n) => n.y))).toBeCloseTo(28, 0);

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('decides eraser straight cut from the drag, not Shift at pointerup (M3)', () => {
    const mount = () => {
      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);

      let api!: ReturnType<typeof useRadicalCanvas>;
      let latestParts: CustomPart[] = [createRectPart()];
      const notify = vi.fn();

      function Harness() {
        const [parts, setParts] = React.useState<CustomPart[]>(latestParts);
        latestParts = parts;
        const [selectedNodeId, setSelectedNodeId] = React.useState<string | null>(null);
        const [selectedContourId, setSelectedContourId] = React.useState<string | null>(null);
        const [toolMode, setToolMode] = React.useState<ToolMode>('eraser');
        const [zoom, setZoom] = React.useState(1);
        const [pan, setPan] = React.useState({ x: 0, y: 0 });
        const [activeSnapLines, setActiveSnapLines] = React.useState<{ x: number | null; y: number | null }>({ x: null, y: null });

        api = useRadicalCanvas({
          activePart: parts[0],
          commitPartChange: (contours) => {
            setParts((prev) => prev.map((p) => ({ ...p, contours })));
          },
          toolMode,
          setToolMode,
          brushStyle: 'marumoji',
          brushWidth: 40,
          isStraightMode: false,
          pressureSensitivity: 'off',
          eraserMode: 'cut',
          eraserRadius: 20,
          isAutoUnionMode: false,
          notify,
          zoom,
          setZoom,
          pan,
          setPan,
          isSpacePressed: false,
          selectedNodeId,
          setSelectedNodeId,
          selectedContourId,
          setSelectedContourId,
          activeSnapLines,
          setActiveSnapLines,
          setParts,
          isSnapEnabled: false,
          showGrid: false,
          setUndoStack: vi.fn(),
          setRedoStack: vi.fn(),
        });

        return <svg ref={api.svgCanvasRef} />;
      }

      act(() => {
        root.render(<Harness />);
      });

      vi.spyOn(api.svgCanvasRef.current!, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        top: 0,
        width: 1000,
        height: 1000,
        right: 1000,
        bottom: 1000,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });

      return {
        api,
        notify,
        cleanup: () => {
          act(() => {
            root.unmount();
          });
          container.remove();
        },
      };
    };

    // 自由描画でドラッグし、離す瞬間だけ Shift を押しても直線にならない
    const freehand = mount();
    act(() => {
      freehand.api.handlePointerDown(makePointerEvent('pointerdown', 50, 200));
      freehand.api.handlePointerMove(makePointerEvent('pointermove', 150, 190));
      freehand.api.handlePointerMove(makePointerEvent('pointermove', 250, 210));
      freehand.api.handlePointerMove(makePointerEvent('pointermove', 350, 200));
      freehand.api.handlePointerUp(makePointerEvent('pointerup', 350, 200, { shiftKey: true }));
    });
    expect(freehand.notify).toHaveBeenCalledWith('パスを削り・分割しました', 'info');
    expect(freehand.notify).not.toHaveBeenCalledWith('直線でパスを切断・削り取りました', 'info');
    freehand.cleanup();

    // Shift を押したまま直線ドラッグし、離す直前に Shift を離しても直線のまま確定される
    const straight = mount();
    act(() => {
      straight.api.handlePointerDown(makePointerEvent('pointerdown', 50, 200, { shiftKey: true }));
      straight.api.handlePointerMove(makePointerEvent('pointermove', 350, 200, { shiftKey: true }));
      straight.api.handlePointerUp(makePointerEvent('pointerup', 350, 200));
    });
    expect(straight.notify).toHaveBeenCalledWith('直線でパスを切断・削り取りました', 'info');
    straight.cleanup();
  });

  it('keeps Ctrl+Wheel zooming while Space is held, ignores zero deltaY, clamps touch pinch distance, and centers handleZoomStep', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    let api!: ReturnType<typeof useRadicalCanvas>;
    let latestZoom = 1;
    let latestPan = { x: 0, y: 0 };

    function Harness({ spaceHeld }: { spaceHeld: boolean }) {
      const [parts, setParts] = React.useState<CustomPart[]>([createRectPart()]);
      const [selectedNodeId, setSelectedNodeId] = React.useState<string | null>(null);
      const [selectedContourId, setSelectedContourId] = React.useState<string | null>(null);
      const [toolMode, setToolMode] = React.useState<ToolMode>('select');
      const [zoom, setZoom] = React.useState(1);
      const [pan, setPan] = React.useState({ x: 0, y: 0 });
      latestZoom = zoom;
      latestPan = pan;
      const [activeSnapLines, setActiveSnapLines] = React.useState<{ x: number | null; y: number | null }>({
        x: null,
        y: null,
      });

      api = useRadicalCanvas({
        activePart: parts[0],
        commitPartChange: (contours) => {
          setParts((prev) => prev.map((p) => ({ ...p, contours })));
        },
        toolMode,
        setToolMode,
        brushStyle: 'marumoji',
        brushWidth: 40,
        isStraightMode: false,
        pressureSensitivity: 'off',
        eraserMode: 'stroke',
        eraserRadius: 20,
        isAutoUnionMode: false,
        notify: vi.fn(),
        zoom,
        setZoom,
        pan,
        setPan,
        isSpacePressed: spaceHeld,
        selectedNodeId,
        setSelectedNodeId,
        selectedContourId,
        setSelectedContourId,
        activeSnapLines,
        setActiveSnapLines,
        setParts,
        isSnapEnabled: false,
        showGrid: false,
        setUndoStack: vi.fn(),
        setRedoStack: vi.fn(),
      });

      return <svg ref={api.svgCanvasRef} />;
    }

    act(() => {
      root.render(<Harness spaceHeld={true} />);
    });

    vi.spyOn(api.svgCanvasRef.current!, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 1000,
      height: 1000,
      right: 1000,
      bottom: 1000,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    // Zero deltaY Ctrl+Wheel must not zoom out
    act(() => {
      api.handleWheel({
        deltaX: 50,
        deltaY: 0,
        deltaMode: 0,
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        clientX: 500,
        clientY: 500,
        preventDefault: vi.fn(),
      } as unknown as React.WheelEvent<SVGSVGElement>);
    });
    expect(latestZoom).toBe(1);
    expect(latestPan).toEqual({ x: 0, y: 0 });

    // Space + Ctrl + Wheel zooms in anchored at cursor (500, 500) instead of panning
    act(() => {
      api.handleWheel({
        deltaX: 0,
        deltaY: -100,
        deltaMode: 0,
        ctrlKey: true,
        metaKey: false,
        shiftKey: false,
        clientX: 500,
        clientY: 500,
        preventDefault: vi.fn(),
      } as unknown as React.WheelEvent<SVGSVGElement>);
    });
    expect(latestZoom).toBeCloseTo(1.12, 6);
    expect(latestPan.x).toBeCloseTo(-60, 4);
    expect(latestPan.y).toBeCloseTo(-60, 4);

    // Center-anchored handleZoomStep updates both zoom and pan and clamps to [RADICAL_MIN_ZOOM, RADICAL_MAX_ZOOM]
    act(() => {
      api.handleZoomStep(100);
    });
    expect(latestZoom).toBe(RADICAL_MAX_ZOOM);
    // Viewport center (500, 500) should stay invariant relative to canvas coordinate
    expect(latestPan.x).toBeLessThan(0);

    act(() => {
      api.handleZoomStep(0.001);
    });
    expect(latestZoom).toBe(RADICAL_MIN_ZOOM);

    // Touch pinch starting with identical coordinates (0px apart) must clamp min distance to 10px instead of failing or spiking
    act(() => {
      api.handleZoomStep(1 / RADICAL_MIN_ZOOM); // back to 1.0
    });
    expect(latestZoom).toBeCloseTo(1, 3);
    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 500, 500, { pointerId: 1, pointerType: 'touch' }));
      api.handlePointerDown(makePointerEvent('pointerdown', 500, 500, { pointerId: 2, pointerType: 'touch' }));
      api.handlePointerMove(makePointerEvent('pointermove', 510, 500, { pointerId: 2, pointerType: 'touch' }));
    });
    // distance 0 -> clamped to 10, move to (510, 500) -> dist 10 => scale = 1.0 (no spike!)
    expect(latestZoom).toBeCloseTo(1, 3);

    act(() => {
      api.handlePointerMove(makePointerEvent('pointermove', 520, 500, { pointerId: 2, pointerType: 'touch' }));
    });
    // dist 20 / initial 10 => scale 2.0
    expect(latestZoom).toBeCloseTo(2, 3);

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('keeps freehand curve when Shift is held in Radical Studio brush, stamps single-click dots, ignores secondary pointerId, and unions safely inside counters', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    let api!: ReturnType<typeof useRadicalCanvas>;
    let latestParts: CustomPart[] = [{ ...createRectPart(), contours: [] }];

    function Harness({ autoUnion = false }: { autoUnion?: boolean }) {
      const [parts, setParts] = React.useState<CustomPart[]>(latestParts);
      latestParts = parts;
      const [selectedNodeId, setSelectedNodeId] = React.useState<string | null>(null);
      const [selectedContourId, setSelectedContourId] = React.useState<string | null>(null);
      const [zoom, setZoom] = React.useState(1);
      const [pan, setPan] = React.useState({ x: 0, y: 0 });
      const [activeSnapLines, setActiveSnapLines] = React.useState<{ x: number | null; y: number | null }>({
        x: null,
        y: null,
      });

      api = useRadicalCanvas({
        activePart: parts[0],
        commitPartChange: (contours) => {
          setParts((prev) => prev.map((p) => ({ ...p, contours })));
        },
        toolMode: 'brush',
        setToolMode: vi.fn(),
        brushStyle: 'brush',
        brushWidth: 40,
        isStraightMode: false,
        pressureSensitivity: 'off',
        eraserMode: 'stroke',
        eraserRadius: 20,
        isAutoUnionMode: autoUnion,
        notify: vi.fn(),
        zoom,
        setZoom,
        pan,
        setPan,
        isSpacePressed: false,
        selectedNodeId,
        setSelectedNodeId,
        selectedContourId,
        setSelectedContourId,
        activeSnapLines,
        setActiveSnapLines,
        setParts,
        isSnapEnabled: false,
        showGrid: false,
        setUndoStack: vi.fn(),
        setRedoStack: vi.fn(),
      });

      return <svg ref={api.svgCanvasRef} />;
    }

    act(() => {
      root.render(<Harness />);
    });
    const mockRect = () => {
      vi.spyOn(api.svgCanvasRef.current!, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        top: 0,
        width: 1000,
        height: 1000,
        right: 1000,
        bottom: 1000,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });
    };
    mockRect();

    // 1. Single mouse click stamps a brush dot
    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 200, 200, { pointerId: 1 }));
      api.handlePointerUp(makePointerEvent('pointerup', 200, 200, { pointerId: 1 }));
    });
    expect(latestParts[0].contours).toHaveLength(1);

    // 2. Freehand + Shift tail + ignore secondary pointerId (99)
    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 100, 500, { pointerId: 2 }));
      api.handlePointerMove(makePointerEvent('pointermove', 130, 500, { pointerId: 2 }));
      api.handlePointerMove(makePointerEvent('pointermove', 160, 530, { pointerId: 2 }));
      // Secondary pointer must be ignored
      api.handlePointerMove(makePointerEvent('pointermove', 900, 900, { pointerId: 99 }));
      api.handlePointerUp(makePointerEvent('pointerup', 900, 900, { pointerId: 99 }));
      // Hold Shift and extend horizontally
      api.handlePointerMove(makePointerEvent('pointermove', 260, 535, { pointerId: 2, shiftKey: true }));
      api.handlePointerUp(makePointerEvent('pointerup', 260, 535, { pointerId: 2, shiftKey: true }));
    });
    expect(latestParts[0].contours).toHaveLength(2);
    const tailContour = latestParts[0].contours[1];
    const xs = tailContour.nodes.map((n) => n.x);
    expect(Math.min(...xs)).toBeLessThan(110);
    expect(Math.max(...xs)).toBeGreaterThan(250);
    expect(Math.max(...xs)).toBeLessThan(350);

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('preserves null handleOut on Alt+Drag close and keeps undo/reset in sync via ref in Radical Studio pen mode', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    let api!: ReturnType<typeof useRadicalCanvas>;
    let latestParts: CustomPart[] = [{ ...createRectPart(), contours: [] }];

    function Harness() {
      const [parts, setParts] = React.useState<CustomPart[]>(latestParts);
      latestParts = parts;
      const [selectedNodeId, setSelectedNodeId] = React.useState<string | null>(null);
      const [selectedContourId, setSelectedContourId] = React.useState<string | null>(null);
      const [zoom, setZoom] = React.useState(1);
      const [pan, setPan] = React.useState({ x: 0, y: 0 });
      const [activeSnapLines, setActiveSnapLines] = React.useState<{ x: number | null; y: number | null }>({ x: null, y: null });

      api = useRadicalCanvas({
        activePart: parts[0],
        commitPartChange: (contours) => {
          setParts((prev) => prev.map((p) => ({ ...p, contours })));
        },
        toolMode: 'pen',
        setToolMode: vi.fn(),
        brushStyle: 'marumoji',
        brushWidth: 40,
        isStraightMode: false,
        pressureSensitivity: 'off',
        eraserMode: 'stroke',
        eraserRadius: 20,
        isAutoUnionMode: false,
        notify: vi.fn(),
        zoom,
        setZoom,
        pan,
        setPan,
        isSpacePressed: false,
        selectedNodeId,
        setSelectedNodeId,
        selectedContourId,
        setSelectedContourId,
        activeSnapLines,
        setActiveSnapLines,
        setParts,
        isSnapEnabled: false,
        showGrid: false,
        setUndoStack: vi.fn(),
        setRedoStack: vi.fn(),
      });

      return <svg ref={api.svgCanvasRef} />;
    }

    act(() => {
      root.render(<Harness />);
    });

    vi.spyOn(api.svgCanvasRef.current!, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 1000,
      height: 1000,
      right: 1000,
      bottom: 1000,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 100, 100));
      api.handlePointerUp(makePointerEvent('pointerup', 100, 100));
      api.handlePointerDown(makePointerEvent('pointerdown', 300, 100));
      api.handlePointerUp(makePointerEvent('pointerup', 300, 100));
      api.handlePointerDown(makePointerEvent('pointerdown', 200, 300));
      api.handlePointerUp(makePointerEvent('pointerup', 200, 300));
      // Undo last node then place a new node synchronously in same frame
      api.handleUndoPartPenNode();
      api.handlePointerDown(makePointerEvent('pointerdown', 220, 320));
      api.handlePointerUp(makePointerEvent('pointerup', 220, 320));
    });
    expect(api.activePenContour?.nodes).toHaveLength(3);
    expect(api.activePenContour?.nodes[2]).toMatchObject({ x: 220, y: 320 });

    // Alt+Drag while closing corner start node (100, 100) must keep handleOut null
    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 102, 102, { altKey: true }));
      api.handlePointerMove(makePointerEvent('pointermove', 140, 80, { altKey: true }));
      api.handlePointerUp(makePointerEvent('pointerup', 140, 80, { altKey: true }));
    });
    expect(latestParts[0].contours).toHaveLength(1);
    expect(latestParts[0].contours[0].nodes[0].type).toBe('corner');
    expect(latestParts[0].contours[0].nodes[0].handleIn).toEqual({ x: 60, y: 120 });
    expect(latestParts[0].contours[0].nodes[0].handleOut).toBeNull();

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('switches to any node handle on the selected contour, scales hit radius cleanly at high zoom, and supports Shift/Alt handle drags without drift or snap lines', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    let api!: ReturnType<typeof useRadicalCanvas>;
    let latestParts: CustomPart[] = [
      {
        ...createRectPart(),
        contours: [
          {
            id: 'c1',
            closed: true,
            nodes: [
              { id: 'n1', x: 100, y: 100, type: 'corner', handleIn: null, handleOut: null },
              {
                id: 'n2',
                x: 300,
                y: 200,
                type: 'smooth',
                handleIn: { x: 260, y: 200 },
                handleOut: { x: 340, y: 200 },
              },
              { id: 'n3', x: 100, y: 300, type: 'corner', handleIn: null, handleOut: null },
            ],
          },
        ],
      },
    ];
    let latestSelectedNodeId: string | null = 'n1';
    let latestSnapLines: { x: number | null; y: number | null } = { x: null, y: null };
    let currentZoom = 1;

    function Harness({ zoomProp }: { zoomProp: number }) {
      const [parts, setParts] = React.useState<CustomPart[]>(latestParts);
      latestParts = parts;
      const [selectedNodeId, setSelectedNodeId] = React.useState<string | null>('n1');
      const [selectedContourId, setSelectedContourId] = React.useState<string | null>('c1');
      latestSelectedNodeId = selectedNodeId;
      const [zoom, setZoom] = React.useState(zoomProp);
      const [pan, setPan] = React.useState({ x: 0, y: 0 });
      const [activeSnapLines, setActiveSnapLines] = React.useState<{ x: number | null; y: number | null }>({
        x: null,
        y: null,
      });
      latestSnapLines = activeSnapLines;

      React.useEffect(() => {
        setZoom(zoomProp);
      }, [zoomProp]);

      api = useRadicalCanvas({
        activePart: parts[0],
        commitPartChange: (contours) => {
          setParts((prev) => prev.map((p) => ({ ...p, contours })));
        },
        toolMode: 'select',
        setToolMode: vi.fn(),
        brushStyle: 'marumoji',
        brushWidth: 40,
        isStraightMode: false,
        pressureSensitivity: 'off',
        eraserMode: 'stroke',
        eraserRadius: 20,
        isAutoUnionMode: false,
        notify: vi.fn(),
        zoom,
        setZoom,
        pan,
        setPan,
        isSpacePressed: false,
        selectedNodeId,
        setSelectedNodeId,
        selectedContourId,
        setSelectedContourId,
        activeSnapLines,
        setActiveSnapLines,
        setParts,
        isSnapEnabled: true,
        showGrid: true,
        setUndoStack: vi.fn(),
        setRedoStack: vi.fn(),
      });

      return <svg ref={api.svgCanvasRef} />;
    }

    act(() => {
      root.render(<Harness zoomProp={currentZoom} />);
    });

    const mockRect = () => {
      vi.spyOn(api.svgCanvasRef.current!, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        top: 0,
        width: 1000,
        height: 1000,
        right: 1000,
        bottom: 1000,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });
    };
    mockRect();

    // 1. Grabbing handleOut of n2 (while n1 is initially selected) selects n2 and drags with Alt + Shift
    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 340, 200));
    });
    expect(latestSelectedNodeId).toBe('n2');

    // Alt breaks smooth coupling cleanly (handleIn stays at 260, 200)
    act(() => {
      api.handlePointerMove(makePointerEvent('pointermove', 300, 250, { altKey: true }));
    });
    let n2 = latestParts[0].contours[0].nodes[1];
    expect(n2.type).toBe('corner');
    expect(n2.handleOut).toEqual({ x: 300, y: 250 });
    expect(n2.handleIn).toEqual({ x: 260, y: 200 });
    expect(latestSnapLines).toEqual({ x: null, y: null });

    // Releasing Alt + holding Shift restores smooth coupling and snaps handleOut to 45 deg
    act(() => {
      api.handlePointerMove(makePointerEvent('pointermove', 348, 250, { altKey: false, shiftKey: true }));
      api.handlePointerUp(makePointerEvent('pointerup', 348, 250, { altKey: false, shiftKey: true }));
    });
    n2 = latestParts[0].contours[0].nodes[1];
    expect(n2.type).toBe('smooth');
    expect(Math.abs(n2.handleOut!.x - 300 - (n2.handleOut!.y - 200))).toBeLessThan(0.5);
    const lenIn = Math.hypot(n2.handleIn!.x - 300, n2.handleIn!.y - 200);
    expect(Math.abs(lenIn - 40)).toBeLessThan(0.5);

    // 2. At zoom = 4, hitRadius is 16 / 4 = 4 canvas units (not floored at 12): clicking 6 units from n1 misses
    currentZoom = 4;
    act(() => {
      root.render(<Harness zoomProp={4} />);
    });
    mockRect();
    act(() => {
      // clientX = 424 at zoom=4, pan=0 => canvasX = 106 (6 units from n1 at 100,100)
      api.handlePointerDown(makePointerEvent('pointerdown', 424, 400));
    });
    expect(latestSelectedNodeId).toBeNull();

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('retracts pen handles when pulled back within 3px and rolls back tentative pen nodes on two-finger pinch or pointercancel', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    let api!: ReturnType<typeof useRadicalCanvas>;
    let latestParts: CustomPart[] = [{ ...createRectPart(), contours: [] }];

    function Harness() {
      const [parts, setParts] = React.useState<CustomPart[]>(latestParts);
      latestParts = parts;
      const [selectedNodeId, setSelectedNodeId] = React.useState<string | null>(null);
      const [selectedContourId, setSelectedContourId] = React.useState<string | null>(null);
      const [zoom, setZoom] = React.useState(1);
      const [pan, setPan] = React.useState({ x: 0, y: 0 });
      const [activeSnapLines, setActiveSnapLines] = React.useState<{ x: number | null; y: number | null }>({ x: null, y: null });

      api = useRadicalCanvas({
        activePart: parts[0],
        commitPartChange: (contours) => {
          setParts((prev) => prev.map((p) => ({ ...p, contours })));
        },
        toolMode: 'pen',
        setToolMode: vi.fn(),
        brushStyle: 'marumoji',
        brushWidth: 40,
        isStraightMode: false,
        pressureSensitivity: 'off',
        eraserMode: 'stroke',
        eraserRadius: 20,
        isAutoUnionMode: false,
        notify: vi.fn(),
        zoom,
        setZoom,
        pan,
        setPan,
        isSpacePressed: false,
        selectedNodeId,
        setSelectedNodeId,
        selectedContourId,
        setSelectedContourId,
        activeSnapLines,
        setActiveSnapLines,
        setParts,
        isSnapEnabled: false,
        showGrid: false,
        setUndoStack: vi.fn(),
        setRedoStack: vi.fn(),
      });

      return <svg ref={api.svgCanvasRef} />;
    }

    act(() => {
      root.render(<Harness />);
    });

    vi.spyOn(api.svgCanvasRef.current!, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 1000,
      height: 1000,
      right: 1000,
      bottom: 1000,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    // 1. Pull handle out then retract back inside 3px -> collapses to corner with null handles
    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 100, 100));
      api.handlePointerMove(makePointerEvent('pointermove', 150, 100));
    });
    expect(api.isPenDraggingHandle).toBe(true);
    expect(api.activePenContour?.nodes[0].handleOut).toEqual({ x: 150, y: 100 });
    act(() => {
      api.handlePointerMove(makePointerEvent('pointermove', 101, 101));
      api.handlePointerUp(makePointerEvent('pointerup', 101, 101));
    });
    expect(api.isPenDraggingHandle).toBe(false);
    expect(api.activePenContour?.nodes[0].type).toBe('corner');
    expect(api.activePenContour?.nodes[0].handleOut).toBeNull();
    expect(api.activePenContour?.nodes[0].handleIn).toBeNull();

    // 2. Touch down adds node 1, then 2nd touch pinch rolls back to 1 node
    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 220, 150, { pointerId: 10, pointerType: 'touch' }));
    });
    expect(api.activePenContour?.nodes).toHaveLength(2);
    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 320, 150, { pointerId: 11, pointerType: 'touch' }));
    });
    expect(api.activePenContour?.nodes).toHaveLength(1);
    act(() => {
      api.handlePointerUp(makePointerEvent('pointerup', 220, 150, { pointerId: 10, pointerType: 'touch' }));
      api.handlePointerUp(makePointerEvent('pointerup', 320, 150, { pointerId: 11, pointerType: 'touch' }));
    });

    // 3. Mouse pointerdown + pointercancel rolls back tentative 2nd node cleanly
    act(() => {
      api.handlePointerDown(makePointerEvent('pointerdown', 250, 200));
    });
    expect(api.activePenContour?.nodes).toHaveLength(2);
    act(() => {
      api.handlePointerCancel(makePointerEvent('pointercancel', 250, 200));
    });
    expect(api.activePenContour?.nodes).toHaveLength(1);

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});
