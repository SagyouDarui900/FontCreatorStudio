// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { useCanvasPointerDispatcher } from './useCanvasPointerDispatcher';
import {
  getPenMousePos,
  setPenMousePos,
  resetPenInteractionMeta,
} from '../penMouseStore';
import type { PathContour } from '../../../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

// B-new-5 batches pen preview position writes into one requestAnimationFrame
// per frame, so a test asserting the preview position must let the scheduled
// frame run first. The rAF scheduled by the pointermove runs before this one
// (FIFO), so awaiting one frame flushes the pending preview write.
const flushPenPreviewFrame = () =>
  act(async () => {
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => resolve());
    });
  });

describe('useCanvasPointerDispatcher drag priority, touch isolation, Alt+Drag, and marquee selection', () => {
  it('prioritizes existing handleNodeDragMove over pen rubber-band move when a handle drag session is active', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const handleNodeDragMove = vi.fn().mockReturnValue(true);
    const handleNodeDragEnd = vi.fn().mockReturnValue(true);
    let api!: ReturnType<typeof useCanvasPointerDispatcher>;

    function PenHandleDragHarness() {
      const containerRef = React.useRef<HTMLDivElement | null>(null);
      const canvasGroupRef = React.useRef<SVGGElement | null>(null);
      const zoomRef = React.useRef(1);
      const panRef = React.useRef({ x: 0, y: 0 });
      const panStartRef = React.useRef({ x: 0, y: 0 });
      const activePenContour: PathContour = {
        id: 'pen-active',
        closed: false,
        nodes: [{ id: 'p1', x: 100, y: 100, type: 'corner' }],
      };
      const contoursRef = React.useRef<PathContour[]>([]);
      const emptyRef = React.useRef<any>(null);
      const emptyArrRef = React.useRef<any[]>([]);
      const falseRef = React.useRef(false);

      api = useCanvasPointerDispatcher({
        zoom: 1,
        pan: { x: 0, y: 0 },
        setZoom: vi.fn(),
        setPan: vi.fn(),
        zoomRef,
        panRef,
        screenToCanvas: (x, y) => ({ x, y }),
        resetView: vi.fn(),
        containerRef,
        canvasGroupRef,
        getContainerRectFast: () => ({ left: 0, top: 0, width: 1000, height: 1000 }),
        isSpacePressed: false,
        isPanning: false,
        setIsPanning: vi.fn(),
        panStartRef,
        toolMode: 'pen',
        isShapeTool: false,
        eraserMode: 'node',
        penMode: 'bezier',
        palmRejectionMode: 'off',
        isStylusActive: false,
        setIsStylusActive: vi.fn(),
        setLiveStylusPressure: vi.fn(),
        contours: [],
        contoursRef,
        selectedContourIds: [],
        setSelectedContourIds: vi.fn(),
        selectedContourId: null,
        setSelectedContourId: vi.fn(),
        selectedNodeId: null,
        setSelectedNodeId: vi.fn(),
        selectedHandleType: null,
        setSelectedHandleType: vi.fn(),
        marqueeSelection: null,
        setMarqueeSelection: vi.fn(),
        setTouchLoupeState: vi.fn(),
        lsb: 50,
        advanceWidth: 1000,
        onChangeLsb: vi.fn(),
        onChangeAdvanceWidth: vi.fn(),
        draggingMetric: null,
        setDraggingMetric: vi.fn(),
        handleBrushPointerDown: vi.fn(),
        handleBrushPointerMove: vi.fn(() => false),
        handleBrushPointerUp: vi.fn(() => false),
        brushStrokePointsRef: emptyArrRef,
        activeBrushPathRef: React.useRef<SVGPathElement | null>(null),
        handleNodePointerDownOnCanvas: vi.fn(() => false),
        handleNodeDragMove,
        handleNodeDragEnd,
        nodeDragSessionRef: { current: { contourId: 'c1', nodeId: 'n1', handleType: 'handleOut' } },
        shapeStartPoint: null,
        handleShapePointerDown: vi.fn(),
        handleShapePointerMove: vi.fn(),
        handleShapePointerUp: vi.fn(),
        setShapeStartPoint: vi.fn(),
        setShapeCurrentPoint: vi.fn(),
        isErasingRef: falseRef,
        lastErasePosRef: emptyRef,
        handleEraserPointerDown: vi.fn(),
        handleEraserPointerMove: vi.fn(),
        handleEraserPointerUp: vi.fn(),
        eraserReticleRef: emptyRef,
        drawingReticleRef: emptyRef,
        resetEraserVisuals: vi.fn(),
        activePenContour,
        setActivePenContour: vi.fn(),
        penStrokeWidth: 20,
        penCapStyle: 'round',
        autoResolveBrushOverlap: false,
        handleTransformPointerMove: vi.fn(() => false),
        handleTransformPointerUp: vi.fn(() => false),
        setTransformSession: vi.fn(),
        rulerMeasurement: null,
        handleRulerPointerDown: vi.fn(),
        handleRulerPointerMove: vi.fn(() => false),
        handleRulerPointerUp: vi.fn(),
        lockGuidelines: false,
        draggingGuidelineId: null,
        setDraggingGuidelineId: vi.fn(),
        updateDraggingGuideline: vi.fn(() => false),
        isDraggingTrace: false,
        isResizingTrace: false,
        handleTracePointerMove: vi.fn(() => false),
        resetTraceDragState: vi.fn(),
        traceSettings: {
          enabled: false,
          type: 'char',
          text: '',
          fontFamily: 'sans-serif',
          fontSize: 1000,
          opacity: 0.2,
          scale: 1,
          offsetX: 0,
          offsetY: 0,
        },
        gridSettings: {
          showGrid: true,
          gridSize: 100,
          snapToGrid: false,
          showMetrics: false,
        },
        snapMetrics: { ascender: 800, capHeight: 700, xHeight: 500, baseline: 800, descender: 1000, advanceWidth: 1000, lsb: 50 },
        customGuidelines: [],
        setActiveSnapGuides: vi.fn(),
        onChangeContours: vi.fn(),
        showCanvasToast: vi.fn(),
      });

      return React.createElement(
        'div',
        { ref: containerRef },
        React.createElement('svg', { 'data-testid': 'stage-svg' })
      );
    }

    act(() => {
      root.render(React.createElement(PenHandleDragHarness));
    });

    setPenMousePos(null);
    act(() => {
      api.handlePointerMove({
        pointerId: 1,
        pointerType: 'mouse',
        buttons: 1,
        clientX: 250,
        clientY: 260,
        shiftKey: false,
        altKey: false,
      } as unknown as React.PointerEvent<SVGSVGElement>);
    });
    await flushPenPreviewFrame();

    expect(handleNodeDragMove).toHaveBeenCalledTimes(1);
    expect(getPenMousePos()).toBeNull();

    act(() => {
      root.unmount();
    });
    setPenMousePos(null);
    resetPenInteractionMeta();
    container.remove();
  });

  it('does not clear activeDrawingPointerIdRef for an active pen stroke when an unrelated touch pointer lifts', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const handleBrushPointerDown = vi.fn();
    const handleBrushPointerUp = vi.fn(() => false);
    const explicitlyReleased = new Map<number, number>();
    let api!: ReturnType<typeof useCanvasPointerDispatcher>;

    function PenWithTouchHarness() {
      const containerRef = React.useRef<HTMLDivElement | null>(null);
      const canvasGroupRef = React.useRef<SVGGElement | null>(null);
      const zoomRef = React.useRef(1);
      const panRef = React.useRef({ x: 0, y: 0 });
      const panStartRef = React.useRef({ x: 0, y: 0 });
      const contoursRef = React.useRef<PathContour[]>([]);
      const emptyRef = React.useRef<any>(null);
      const emptyArrRef = React.useRef<any[]>([]);
      const falseRef = React.useRef(false);
      const explicitlyReleasedRef = React.useRef(explicitlyReleased);

      api = useCanvasPointerDispatcher({
        zoom: 1,
        pan: { x: 0, y: 0 },
        setZoom: vi.fn(),
        setPan: vi.fn(),
        zoomRef,
        panRef,
        screenToCanvas: (x, y) => ({ x, y }),
        resetView: vi.fn(),
        containerRef,
        canvasGroupRef,
        getContainerRectFast: () => ({ left: 0, top: 0, width: 1000, height: 1000 }),
        isSpacePressed: false,
        isPanning: false,
        setIsPanning: vi.fn(),
        panStartRef,
        toolMode: 'brush',
        isShapeTool: false,
        eraserMode: 'node',
        palmRejectionMode: 'strict_pen_only',
        isStylusActive: false,
        setIsStylusActive: vi.fn(),
        setLiveStylusPressure: vi.fn(),
        contours: [],
        contoursRef,
        selectedContourIds: [],
        setSelectedContourIds: vi.fn(),
        selectedContourId: null,
        setSelectedContourId: vi.fn(),
        selectedNodeId: null,
        setSelectedNodeId: vi.fn(),
        selectedHandleType: null,
        setSelectedHandleType: vi.fn(),
        marqueeSelection: null,
        setMarqueeSelection: vi.fn(),
        setTouchLoupeState: vi.fn(),
        lsb: 50,
        advanceWidth: 1000,
        onChangeLsb: vi.fn(),
        onChangeAdvanceWidth: vi.fn(),
        draggingMetric: null,
        setDraggingMetric: vi.fn(),
        handleBrushPointerDown,
        handleBrushPointerMove: vi.fn(() => false),
        handleBrushPointerUp,
        brushStrokePointsRef: emptyArrRef,
        activeBrushPathRef: React.useRef<SVGPathElement | null>(null),
        handleNodePointerDownOnCanvas: vi.fn(() => false),
        handleNodeDragMove: vi.fn(() => false),
        handleNodeDragEnd: vi.fn(),
        nodeDragSessionRef: emptyRef,
        shapeStartPoint: null,
        handleShapePointerDown: vi.fn(),
        handleShapePointerMove: vi.fn(),
        handleShapePointerUp: vi.fn(),
        setShapeStartPoint: vi.fn(),
        setShapeCurrentPoint: vi.fn(),
        isErasingRef: falseRef,
        lastErasePosRef: emptyRef,
        handleEraserPointerDown: vi.fn(),
        handleEraserPointerMove: vi.fn(),
        handleEraserPointerUp: vi.fn(),
        eraserReticleRef: emptyRef,
        drawingReticleRef: emptyRef,
        resetEraserVisuals: vi.fn(),
        activePenContour: null,
        setActivePenContour: vi.fn(),
        penStrokeWidth: 20,
        penCapStyle: 'round',
        autoResolveBrushOverlap: false,
        handleTransformPointerMove: vi.fn(() => false),
        handleTransformPointerUp: vi.fn(() => false),
        setTransformSession: vi.fn(),
        rulerMeasurement: null,
        handleRulerPointerDown: vi.fn(),
        handleRulerPointerMove: vi.fn(() => false),
        handleRulerPointerUp: vi.fn(),
        lockGuidelines: false,
        draggingGuidelineId: null,
        setDraggingGuidelineId: vi.fn(),
        updateDraggingGuideline: vi.fn(() => false),
        isDraggingTrace: false,
        isResizingTrace: false,
        handleTracePointerMove: vi.fn(() => false),
        resetTraceDragState: vi.fn(),
        traceSettings: {
          enabled: false,
          type: 'char',
          text: '',
          fontFamily: 'sans-serif',
          fontSize: 1000,
          opacity: 0.2,
          scale: 1,
          offsetX: 0,
          offsetY: 0,
        },
        gridSettings: {
          showGrid: true,
          gridSize: 100,
          snapToGrid: false,
          showMetrics: false,
        },
        snapMetrics: { ascender: 800, capHeight: 700, xHeight: 500, baseline: 800, descender: 1000, advanceWidth: 1000, lsb: 50 },
        customGuidelines: [],
        setActiveSnapGuides: vi.fn(),
        onChangeContours: vi.fn(),
        showCanvasToast: vi.fn(),
        explicitlyReleasedPointersRef: explicitlyReleasedRef,
      });

      return React.createElement(
        'div',
        { ref: containerRef },
        React.createElement('svg', { 'data-testid': 'stage-svg' }, React.createElement('g', { ref: canvasGroupRef }))
      );
    }

    act(() => {
      root.render(React.createElement(PenWithTouchHarness));
    });

    const svgEl = container.querySelector('svg[data-testid="stage-svg"]') as SVGSVGElement;
    (svgEl as any).setPointerCapture = vi.fn();
    (svgEl as any).hasPointerCapture = vi.fn(() => true);
    (svgEl as any).releasePointerCapture = vi.fn();

    // 1. Stylus pointerId=42 starts drawing
    act(() => {
      api.handlePointerDown({
        pointerId: 42,
        pointerType: 'pen',
        button: 0,
        buttons: 1,
        pressure: 0.5,
        clientX: 200,
        clientY: 200,
        currentTarget: svgEl,
      } as unknown as React.PointerEvent<SVGSVGElement>);
    });
    expect(handleBrushPointerDown).toHaveBeenCalledTimes(1);
    expect(api.activeDrawingPointerIdRef.current).toBe(42);

    // 2. Palm/finger touch pointerId=99 touches down (rejected) and then lifts
    act(() => {
      api.handlePointerDown({
        pointerId: 99,
        pointerType: 'touch',
        button: 0,
        buttons: 1,
        clientX: 400,
        clientY: 400,
        currentTarget: svgEl,
      } as unknown as React.PointerEvent<SVGSVGElement>);
    });
    act(() => {
      api.handlePointerUp({
        pointerId: 99,
        pointerType: 'touch',
        button: 0,
        buttons: 0,
        clientX: 400,
        clientY: 400,
        currentTarget: svgEl,
      } as unknown as React.PointerEvent<SVGSVGElement>);
    });

    // Stylus drawing pointerId=42 must STILL be active!
    expect(api.activeDrawingPointerIdRef.current).toBe(42);
    expect(handleBrushPointerUp).not.toHaveBeenCalled();

    // 3. Stylus pointerId=42 lifts -> recorded in explicitlyReleasedPointersRef & cleared cleanly
    act(() => {
      api.handlePointerUp({
        pointerId: 42,
        pointerType: 'pen',
        button: 0,
        buttons: 0,
        clientX: 250,
        clientY: 250,
        currentTarget: svgEl,
      } as unknown as React.PointerEvent<SVGSVGElement>);
    });
    expect(api.activeDrawingPointerIdRef.current).toBeNull();
    expect(explicitlyReleased.has(42)).toBe(true);

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('preserves null handleOut on Alt+Drag while closing a corner start node and cancels stale drag session if Undo mutates activePenContour mid-drag', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    setPenMousePos(null);
    resetPenInteractionMeta();
    const onChangeContours = vi.fn();
    let setActivePenExternal!: React.Dispatch<React.SetStateAction<PathContour | null>>;
    const latestActivePen: { current: PathContour | null } = { current: null };
    let api!: ReturnType<typeof useCanvasPointerDispatcher>;

    function PenRegressionHarness() {
      const zoomRef = React.useRef(1);
      const panRef = React.useRef({ x: 0, y: 0 });
      const panStartRef = React.useRef({ x: 0, y: 0 });
      const containerRef = React.useRef<HTMLDivElement | null>(null);
      const canvasGroupRef = React.useRef<SVGGElement | null>(null);
      const contoursRef = React.useRef<PathContour[]>([]);
      const emptyRef = React.useRef<any>(null);
      const emptyArrRef = React.useRef<any[]>([]);
      const falseRef = React.useRef(false);
      const [activePenContour, setActivePenContour] = React.useState<PathContour | null>(null);
      setActivePenExternal = setActivePenContour;
      latestActivePen.current = activePenContour;

      api = useCanvasPointerDispatcher({
        zoom: 1,
        pan: { x: 0, y: 0 },
        setZoom: vi.fn(),
        setPan: vi.fn(),
        zoomRef,
        panRef,
        screenToCanvas: (x, y) => ({ x, y }),
        resetView: vi.fn(),
        containerRef,
        canvasGroupRef,
        getContainerRectFast: () => ({ left: 0, top: 0, width: 1000, height: 1000 }),
        isSpacePressed: false,
        isPanning: false,
        setIsPanning: vi.fn(),
        panStartRef,
        toolMode: 'pen',
        isShapeTool: false,
        eraserMode: 'stroke',
        penMode: 'bezier',
        palmRejectionMode: 'off',
        isStylusActive: false,
        setIsStylusActive: vi.fn(),
        setLiveStylusPressure: vi.fn(),
        contours: contoursRef.current,
        contoursRef,
        selectedContourIds: [],
        setSelectedContourIds: vi.fn(),
        selectedContourId: null,
        setSelectedContourId: vi.fn(),
        selectedNodeId: null,
        setSelectedNodeId: vi.fn(),
        selectedHandleType: null,
        setSelectedHandleType: vi.fn(),
        marqueeSelection: null,
        setMarqueeSelection: vi.fn(),
        setTouchLoupeState: vi.fn(),
        lsb: 50,
        advanceWidth: 1000,
        onChangeLsb: vi.fn(),
        onChangeAdvanceWidth: vi.fn(),
        draggingMetric: null,
        setDraggingMetric: vi.fn(),
        handleBrushPointerDown: vi.fn(),
        handleBrushPointerMove: vi.fn(() => false),
        handleBrushPointerUp: vi.fn(() => false),
        brushStrokePointsRef: emptyArrRef,
        activeBrushPathRef: React.useRef<SVGPathElement | null>(null),
        handleNodePointerDownOnCanvas: vi.fn(() => false),
        handleNodeDragMove: vi.fn(() => false),
        handleNodeDragEnd: vi.fn(),
        nodeDragSessionRef: emptyRef,
        shapeStartPoint: null,
        handleShapePointerDown: vi.fn(),
        handleShapePointerMove: vi.fn(),
        handleShapePointerUp: vi.fn(),
        setShapeStartPoint: vi.fn(),
        setShapeCurrentPoint: vi.fn(),
        isErasingRef: falseRef,
        lastErasePosRef: emptyRef,
        handleEraserPointerDown: vi.fn(),
        handleEraserPointerMove: vi.fn(),
        handleEraserPointerUp: vi.fn(),
        eraserReticleRef: emptyRef,
        drawingReticleRef: emptyRef,
        resetEraserVisuals: vi.fn(),
        activePenContour,
        setActivePenContour,
        penStrokeWidth: 20,
        penCapStyle: 'round',
        autoResolveBrushOverlap: false,
        handleTransformPointerMove: vi.fn(() => false),
        handleTransformPointerUp: vi.fn(() => false),
        setTransformSession: vi.fn(),
        rulerMeasurement: null,
        handleRulerPointerDown: vi.fn(),
        handleRulerPointerMove: vi.fn(() => false),
        handleRulerPointerUp: vi.fn(),
        lockGuidelines: false,
        draggingGuidelineId: null,
        setDraggingGuidelineId: vi.fn(),
        updateDraggingGuideline: vi.fn(() => false),
        isDraggingTrace: false,
        isResizingTrace: false,
        handleTracePointerMove: vi.fn(() => false),
        resetTraceDragState: vi.fn(),
        traceSettings: {
          enabled: false,
          type: 'char',
          text: '',
          fontFamily: 'sans-serif',
          fontSize: 1000,
          opacity: 0.2,
          scale: 1,
          offsetX: 0,
          offsetY: 0,
        },
        gridSettings: {
          showGrid: false,
          gridSize: 100,
          snapToGrid: false,
          showMetrics: false,
        },
        snapMetrics: { ascender: 800, capHeight: 700, xHeight: 500, baseline: 800, descender: 1000, advanceWidth: 1000, lsb: 50 },
        customGuidelines: [],
        setActiveSnapGuides: vi.fn(),
        onChangeContours,
        showCanvasToast: vi.fn(),
      });

      return React.createElement(
        'div',
        { ref: containerRef },
        React.createElement('svg', { 'data-testid': 'stage-svg' })
      );
    }

    act(() => {
      root.render(React.createElement(PenRegressionHarness));
    });

    const svgEl = container.querySelector('svg[data-testid="stage-svg"]') as SVGSVGElement;
    const makeMouse = (x: number, y: number, altKey = false) =>
      ({
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
        clientX: x,
        clientY: y,
        shiftKey: false,
        altKey,
        currentTarget: svgEl,
      }) as unknown as React.PointerEvent<SVGSVGElement>;

    // Place 3 corner nodes
    act(() => {
      api.handlePointerDown(makeMouse(100, 100));
      api.handlePointerUp(makeMouse(100, 100));
      api.handlePointerDown(makeMouse(300, 100));
      api.handlePointerUp(makeMouse(300, 100));
      api.handlePointerDown(makeMouse(200, 300));
      api.handlePointerUp(makeMouse(200, 300));
    });
    expect(latestActivePen.current?.nodes[0].handleOut ?? null).toBeNull();

    // Start closing on node 0, then Undo removes node 2 while pointer is down
    act(() => {
      api.handlePointerDown(makeMouse(102, 102));
      setActivePenExternal((prev) => (prev ? { ...prev, nodes: prev.nodes.slice(0, 2) } : prev));
    });
    act(() => {
      api.handlePointerMove(makeMouse(140, 80, true));
      api.handlePointerUp(makeMouse(140, 80, true));
    });
    // Must NOT have closed the 2-node contour
    expect(onChangeContours).not.toHaveBeenCalled();

    // Restore node 2, then close with Alt+Drag on corner start node
    act(() => {
      api.handlePointerDown(makeMouse(200, 300));
      api.handlePointerUp(makeMouse(200, 300));
      api.handlePointerDown(makeMouse(102, 102, true));
      api.handlePointerMove(makeMouse(140, 80, true));
    });
    expect(latestActivePen.current?.nodes[0].handleIn).toEqual({ x: 60, y: 120 });
    expect(latestActivePen.current?.nodes[0].handleOut ?? null).toBeNull();

    act(() => {
      api.handlePointerUp(makeMouse(140, 80, true));
    });
    expect(onChangeContours).toHaveBeenCalledTimes(1);
    const closedNodes = (onChangeContours.mock.calls[0][0] as PathContour[])[0].nodes;
    expect(closedNodes[0].type).toBe('corner');
    expect(closedNodes[0].handleIn).toEqual({ x: 60, y: 120 });
    expect(closedNodes[0].handleOut ?? null).toBeNull();

    act(() => {
      root.unmount();
    });
    setPenMousePos(null);
    resetPenInteractionMeta();
    container.remove();
  });

  it('preserves multi-contour selection on marquee release and respects showNodes and nodeStyle=selected_only in node mode', () => {
    const c1: PathContour = {
      id: 'c1',
      closed: true,
      nodes: [
        { id: 'c1n1', x: 50, y: 50, type: 'corner' },
        { id: 'c1n2', x: 100, y: 50, type: 'corner' },
        { id: 'c1n3', x: 100, y: 100, type: 'corner' },
      ],
    };
    const c2: PathContour = {
      id: 'c2',
      closed: true,
      nodes: [
        { id: 'c2n1', x: 150, y: 50, type: 'corner' },
        { id: 'c2n2', x: 200, y: 50, type: 'corner' },
        { id: 'c2n3', x: 200, y: 100, type: 'corner' },
      ],
    };

    const runMarquee = (opts: {
      toolMode: 'node' | 'select';
      showNodes?: boolean;
      nodeStyle?: 'full' | 'clean' | 'selected_only';
      initialContourIds?: string[];
      shiftKey?: boolean;
    }) => {
      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);
      let api!: ReturnType<typeof useCanvasPointerDispatcher>;
      let latestContourIds = opts.initialContourIds ?? [];
      let latestNodeIds: string[] = [];
      const setSelectedContourIdSpy = vi.fn();

      function MarqueeHarness() {
        const zoomRef = React.useRef(1);
        const panRef = React.useRef({ x: 0, y: 0 });
        const panStartRef = React.useRef({ x: 0, y: 0 });
        const containerRef = React.useRef<HTMLDivElement | null>(null);
        const canvasGroupRef = React.useRef<SVGGElement | null>(null);
        const contoursRef = React.useRef<PathContour[]>([c1, c2]);
        const emptyRef = React.useRef<any>(null);
        const emptyArrRef = React.useRef<any[]>([]);
        const falseRef = React.useRef(false);
        const [selectedContourIds, setSelectedContourIdsState] = React.useState<string[]>(latestContourIds);
        const [selectedNodeIds, setSelectedNodeIdsState] = React.useState<string[]>([]);
        const [marqueeSelection, setMarqueeSelection] = React.useState<{ start: { x: number; y: number }; current: { x: number; y: number } } | null>(null);
        latestContourIds = selectedContourIds;
        latestNodeIds = selectedNodeIds;
        const setSelectedContourId = React.useCallback((id: string | null) => {
          setSelectedContourIdSpy(id);
          setSelectedContourIdsState(id ? [id] : []);
        }, []);

        api = useCanvasPointerDispatcher({
          zoom: 1,
          pan: { x: 0, y: 0 },
          setZoom: vi.fn(),
          setPan: vi.fn(),
          zoomRef,
          panRef,
          screenToCanvas: (x, y) => ({ x, y }),
          resetView: vi.fn(),
          containerRef,
          canvasGroupRef,
          getContainerRectFast: () => ({ left: 0, top: 0, width: 1000, height: 1000 }),
          isSpacePressed: false,
          isPanning: false,
          setIsPanning: vi.fn(),
          panStartRef,
          toolMode: opts.toolMode,
          isShapeTool: false,
          eraserMode: 'stroke',
          palmRejectionMode: 'off',
          isStylusActive: false,
          setIsStylusActive: vi.fn(),
          setLiveStylusPressure: vi.fn(),
          contours: [c1, c2],
          contoursRef,
          selectedContourIds,
          setSelectedContourIds: setSelectedContourIdsState,
          selectedContourId: selectedContourIds[0] ?? null,
          setSelectedContourId,
          selectedNodeId: selectedNodeIds[0] ?? null,
          setSelectedNodeId: vi.fn(),
          selectedNodeIds,
          setSelectedNodeIds: setSelectedNodeIdsState,
          selectedHandleType: null,
          setSelectedHandleType: vi.fn(),
          marqueeSelection,
          setMarqueeSelection,
          setTouchLoupeState: vi.fn(),
          showNodes: opts.showNodes,
          nodeStyle: opts.nodeStyle,
          lsb: 50,
          advanceWidth: 1000,
          onChangeLsb: vi.fn(),
          onChangeAdvanceWidth: vi.fn(),
          draggingMetric: null,
          setDraggingMetric: vi.fn(),
          handleBrushPointerDown: vi.fn(),
          handleBrushPointerMove: vi.fn(() => false),
          handleBrushPointerUp: vi.fn(() => false),
          brushStrokePointsRef: emptyArrRef,
          activeBrushPathRef: React.useRef<SVGPathElement | null>(null),
          handleNodePointerDownOnCanvas: vi.fn(() => false),
          handleNodeDragMove: vi.fn(() => false),
          handleNodeDragEnd: vi.fn(),
          nodeDragSessionRef: emptyRef,
          shapeStartPoint: null,
          handleShapePointerDown: vi.fn(),
          handleShapePointerMove: vi.fn(),
          handleShapePointerUp: vi.fn(),
          setShapeStartPoint: vi.fn(),
          setShapeCurrentPoint: vi.fn(),
          isErasingRef: falseRef,
          lastErasePosRef: emptyRef,
          handleEraserPointerDown: vi.fn(),
          handleEraserPointerMove: vi.fn(),
          handleEraserPointerUp: vi.fn(),
          eraserReticleRef: emptyRef,
          drawingReticleRef: emptyRef,
          resetEraserVisuals: vi.fn(),
          activePenContour: null,
          setActivePenContour: vi.fn(),
          penStrokeWidth: 20,
          penCapStyle: 'round',
          autoResolveBrushOverlap: false,
          handleTransformPointerMove: vi.fn(() => false),
          handleTransformPointerUp: vi.fn(() => false),
          setTransformSession: vi.fn(),
          rulerMeasurement: null,
          handleRulerPointerDown: vi.fn(),
          handleRulerPointerMove: vi.fn(() => false),
          handleRulerPointerUp: vi.fn(),
          lockGuidelines: false,
          draggingGuidelineId: null,
          setDraggingGuidelineId: vi.fn(),
          updateDraggingGuideline: vi.fn(() => false),
          isDraggingTrace: false,
          isResizingTrace: false,
          handleTracePointerMove: vi.fn(() => false),
          resetTraceDragState: vi.fn(),
          traceSettings: {
            enabled: false,
            type: 'char',
            text: '',
            fontFamily: 'sans-serif',
            fontSize: 1000,
            opacity: 0.2,
            scale: 1,
            offsetX: 0,
            offsetY: 0,
          },
          gridSettings: {
            showGrid: false,
            gridSize: 100,
            snapToGrid: false,
            showMetrics: false,
          },
          snapMetrics: { ascender: 800, capHeight: 700, xHeight: 500, baseline: 800, descender: 1000, advanceWidth: 1000, lsb: 50 },
          customGuidelines: [],
          setActiveSnapGuides: vi.fn(),
          onChangeContours: vi.fn(),
          showCanvasToast: vi.fn(),
        });

        return React.createElement(
          'div',
          { ref: containerRef },
          React.createElement('svg', { 'data-testid': 'stage-svg' })
        );
      }

      act(() => {
        root.render(React.createElement(MarqueeHarness));
      });
      const svgEl = container.querySelector('svg[data-testid="stage-svg"]') as SVGSVGElement;
      const ev = (x: number, y: number) =>
        ({
          pointerId: 1,
          pointerType: 'mouse',
          button: 0,
          buttons: 1,
          clientX: x,
          clientY: y,
          shiftKey: Boolean(opts.shiftKey),
          altKey: false,
          currentTarget: svgEl,
        }) as unknown as React.PointerEvent<SVGSVGElement>;

      act(() => {
        api.handlePointerDown(ev(10, 10));
        api.handlePointerMove(ev(250, 150));
      });
      setSelectedContourIdSpy.mockClear();
      act(() => {
        api.handlePointerUp(ev(250, 150));
      });

      act(() => {
        root.unmount();
      });
      container.remove();
      return { latestContourIds, latestNodeIds, setSelectedContourId: setSelectedContourIdSpy };
    };

    const nodeFull = runMarquee({ toolMode: 'node', showNodes: true, nodeStyle: 'full' });
    expect(nodeFull.latestContourIds).toEqual(['c1', 'c2']);
    expect(nodeFull.latestNodeIds).toEqual(['c1n1', 'c1n2', 'c1n3', 'c2n1', 'c2n2', 'c2n3']);
    expect(nodeFull.setSelectedContourId).not.toHaveBeenCalled();

    const selectRes = runMarquee({ toolMode: 'select' });
    expect(selectRes.latestContourIds).toEqual(['c1', 'c2']);
    expect(selectRes.setSelectedContourId).not.toHaveBeenCalled();

    const hiddenNodes = runMarquee({ toolMode: 'node', showNodes: false, nodeStyle: 'full' });
    expect(hiddenNodes.latestNodeIds).toEqual([]);

    const selectedOnly = runMarquee({
      toolMode: 'node',
      showNodes: true,
      nodeStyle: 'selected_only',
      initialContourIds: ['c1'],
      shiftKey: true,
    });
    expect(selectedOnly.latestContourIds).toEqual(['c1']);
    expect(selectedOnly.latestNodeIds).toEqual(['c1n1', 'c1n2', 'c1n3']);
  });
});
