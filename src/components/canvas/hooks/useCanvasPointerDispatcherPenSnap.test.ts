// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { useCanvasPointerDispatcher } from './useCanvasPointerDispatcher';
import {
  getPenMousePos,
  setPenMousePos,
  getPenInteractionMeta,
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

describe('useCanvasPointerDispatcher pen snap and closing workflow', () => {
  it('previews grid snap during pen pointermove, toggles handle-drag meta, flattens handleOut on last-node click, and supports drag-to-close curves', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    setPenMousePos(null);
    resetPenInteractionMeta();
    const setActiveSnapGuides = vi.fn();
    const onChangeContours = vi.fn();
    const latestActivePen: { current: PathContour | null } = { current: null };
    let api!: ReturnType<typeof useCanvasPointerDispatcher>;

    function PenWorkflowHarness() {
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
          showGrid: true,
          gridSize: 100,
          snapToGrid: true,
          showMetrics: false,
        },
        snapMetrics: { ascender: 800, capHeight: 700, xHeight: 500, baseline: 800, descender: 1000, advanceWidth: 1000, lsb: 50 },
        customGuidelines: [],
        setActiveSnapGuides,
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
      root.render(React.createElement(PenWorkflowHarness));
    });

    const svgEl = container.querySelector('svg[data-testid="stage-svg"]') as SVGSVGElement;
    const makeMouse = (x: number, y: number) =>
      ({
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
        clientX: x,
        clientY: y,
        shiftKey: false,
        altKey: false,
        currentTarget: svgEl,
      }) as unknown as React.PointerEvent<SVGSVGElement>;

    // 1. Live grid snap preview on pointermove (near 100, 100)
    act(() => {
      api.handlePointerMove(makeMouse(104, 97));
    });
    // B-new-5: the preview write is batched into the next animation frame.
    await flushPenPreviewFrame();
    expect(getPenMousePos()).toEqual({ x: 100, y: 100 });
    expect(setActiveSnapGuides).toHaveBeenCalled();

    // 2. Click node 1 at (100, 100)
    act(() => {
      api.handlePointerDown(makeMouse(104, 97));
      api.handlePointerUp(makeMouse(104, 97));
    });
    expect(latestActivePen.current?.nodes).toHaveLength(1);

    // 3. Place node 2 at (300, 100) and drag handles out to (350, 140)
    act(() => {
      api.handlePointerDown(makeMouse(300, 100));
      api.handlePointerMove(makeMouse(350, 140));
    });
    expect(getPenInteractionMeta().isDraggingHandle).toBe(true);
    expect(latestActivePen.current?.nodes[1].handleOut).toEqual({ x: 350, y: 140 });
    expect(latestActivePen.current?.nodes[1].handleIn).toEqual({ x: 250, y: 60 });

    act(() => {
      api.handlePointerUp(makeMouse(350, 140));
    });
    expect(getPenInteractionMeta().isDraggingHandle).toBe(false);

    // 4. Click on last node (300, 100) -> collapses handleOut instead of duplicating node
    act(() => {
      api.handlePointerDown(makeMouse(302, 101));
      api.handlePointerUp(makeMouse(302, 101));
    });
    expect(latestActivePen.current?.nodes).toHaveLength(2);
    expect(latestActivePen.current?.nodes[1].handleOut).toBeNull();
    expect(latestActivePen.current?.nodes[1].handleIn).toEqual({ x: 250, y: 60 });

    // 5. Place node 3 at (200, 300)
    act(() => {
      api.handlePointerDown(makeMouse(200, 300));
      api.handlePointerUp(makeMouse(200, 300));
    });
    expect(latestActivePen.current?.nodes).toHaveLength(3);

    // 6. Click near firstNode (100, 100) at 20px distance -> within unified 22px threshold -> drag to pull closing curve
    act(() => {
      api.handlePointerDown(makeMouse(120, 100));
      api.handlePointerMove(makeMouse(130, 80));
    });
    expect(getPenInteractionMeta().isClosingPath).toBe(true);
    expect(getPenInteractionMeta().isDraggingHandle).toBe(true);
    act(() => {
      api.handlePointerUp(makeMouse(130, 80));
    });

    expect(onChangeContours).toHaveBeenCalledTimes(1);
    const committed = onChangeContours.mock.calls[0][0] as PathContour[];
    expect(committed).toHaveLength(1);
    expect(committed[0].closed).toBe(true);
    expect(committed[0].nodes[0].handleIn).toEqual({ x: 70, y: 120 });
    expect(committed[0].nodes[0].handleOut).toEqual({ x: 130, y: 80 });
    expect(latestActivePen.current).toBeNull();

    act(() => {
      root.unmount();
    });
    setPenMousePos(null);
    resetPenInteractionMeta();
    container.remove();
  });

  it('M15: pen preview snaps to the in-progress path vertices (same-path alignment)', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    setPenMousePos(null);
    resetPenInteractionMeta();
    const setActiveSnapGuides = vi.fn();
    const onChangeContours = vi.fn();
    const latestActivePen: { current: PathContour | null } = { current: null };
    let api!: ReturnType<typeof useCanvasPointerDispatcher>;

    function PenSamePathHarness() {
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
        // Grid size 128 puts the nearest grid lines at 116/244, so
        // (200, 103) is out of grid range: only the same-path
        // vertices at y=100 can snap the preview.
        gridSettings: {
          showGrid: true,
          gridSize: 128,
          snapToGrid: true,
          snapToGuides: true,
          showMetrics: false,
          showBodyFrame: false,
          showKanaFrame: false,
        },
        snapMetrics: { ascender: 800, capHeight: 700, xHeight: 500, baseline: 800, descender: 1000, advanceWidth: 1000, lsb: 50 },
        customGuidelines: [],
        setActiveSnapGuides,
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
      root.render(React.createElement(PenSamePathHarness));
    });

    const svgEl = container.querySelector('svg[data-testid="stage-svg"]') as SVGSVGElement;
    const makeMouse = (x: number, y: number) =>
      ({
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
        clientX: x,
        clientY: y,
        shiftKey: false,
        altKey: false,
        currentTarget: svgEl,
      }) as unknown as React.PointerEvent<SVGSVGElement>;

    // No path yet: no same-path vertices, so (200, 103) does not snap.
    act(() => {
      api.handlePointerMove(makeMouse(200, 103));
    });
    // B-new-5: the preview write is batched into the next animation frame.
    await flushPenPreviewFrame();
    expect(getPenMousePos()).toEqual({ x: 200, y: 103 });

    // Place two nodes on y=100.
    act(() => {
      api.handlePointerDown(makeMouse(100, 100));
      api.handlePointerUp(makeMouse(100, 100));
    });
    act(() => {
      api.handlePointerDown(makeMouse(300, 100));
      api.handlePointerUp(makeMouse(300, 100));
    });
    expect(latestActivePen.current?.nodes).toHaveLength(2);

    // Previewing the third node near (200, 103) now aligns to y=100
    // from the in-progress path's vertices.
    act(() => {
      api.handlePointerMove(makeMouse(200, 103));
    });
    // B-new-5: the preview write is batched into the next animation frame.
    await flushPenPreviewFrame();
    expect(getPenMousePos()).toEqual({ x: 200, y: 100 });

    act(() => {
      root.unmount();
    });
    setPenMousePos(null);
    resetPenInteractionMeta();
    container.remove();
  });

  it('does not close a 2-node pen path (H2) and still closes a 3-node path', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    setPenMousePos(null);
    resetPenInteractionMeta();
    const setActiveSnapGuides = vi.fn();
    const onChangeContours = vi.fn();
    const showCanvasToast = vi.fn();
    const latestActivePen: { current: PathContour | null } = { current: null };
    let api!: ReturnType<typeof useCanvasPointerDispatcher>;

    function PenCloseHarness() {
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
          showGrid: true,
          gridSize: 100,
          snapToGrid: true,
          showMetrics: false,
        },
        snapMetrics: { ascender: 800, capHeight: 700, xHeight: 500, baseline: 800, descender: 1000, advanceWidth: 1000, lsb: 50 },
        customGuidelines: [],
        setActiveSnapGuides,
        onChangeContours,
        showCanvasToast,
      });

      return React.createElement(
        'div',
        { ref: containerRef },
        React.createElement('svg', { 'data-testid': 'stage-svg' })
      );
    }

    act(() => {
      root.render(React.createElement(PenCloseHarness));
    });

    const svgEl = container.querySelector('svg[data-testid="stage-svg"]') as SVGSVGElement;
    const makeMouse = (x: number, y: number) =>
      ({
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
        clientX: x,
        clientY: y,
        shiftKey: false,
        altKey: false,
        currentTarget: svgEl,
      }) as unknown as React.PointerEvent<SVGSVGElement>;

    // 1. Click node 1 at (100, 100)
    act(() => {
      api.handlePointerDown(makeMouse(104, 97));
      api.handlePointerUp(makeMouse(104, 97));
    });
    expect(latestActivePen.current?.nodes).toHaveLength(1);

    // 2. Click node 2 at (300, 100)
    act(() => {
      api.handlePointerDown(makeMouse(300, 100));
      api.handlePointerUp(makeMouse(300, 100));
    });
    expect(latestActivePen.current?.nodes).toHaveLength(2);

    // 3. Hover near the first node with only 2 nodes: preview must NOT snap to firstNode yet.
    act(() => {
      api.handlePointerMove(makeMouse(120, 100));
    });
    await flushPenPreviewFrame();
    expect(getPenMousePos()).toEqual({ x: 120, y: 100 });

    // Click near the first node with only 2 nodes: must not close.
    act(() => {
      api.handlePointerDown(makeMouse(120, 100));
      api.handlePointerUp(makeMouse(120, 100));
    });
    expect(onChangeContours).not.toHaveBeenCalled();
    expect(showCanvasToast).toHaveBeenCalledWith(
      'パスを閉じるには3点以上が必要です',
      '2点のパスのまま続けられます'
    );
    expect(getPenInteractionMeta().isClosingPath).toBe(false);
    expect(latestActivePen.current?.closed).toBe(false);
    expect(latestActivePen.current?.nodes).toHaveLength(2);

    // 4. Place node 3 at (200, 300)
    act(() => {
      api.handlePointerDown(makeMouse(200, 300));
      api.handlePointerUp(makeMouse(200, 300));
    });
    expect(latestActivePen.current?.nodes).toHaveLength(3);

    // 5. Click near the first node with 3 nodes: closes as before.
    act(() => {
      api.handlePointerDown(makeMouse(120, 100));
      api.handlePointerMove(makeMouse(130, 80));
    });
    expect(getPenInteractionMeta().isClosingPath).toBe(true);
    act(() => {
      api.handlePointerUp(makeMouse(130, 80));
    });

    expect(onChangeContours).toHaveBeenCalledTimes(1);
    const committed = onChangeContours.mock.calls[0][0] as PathContour[];
    expect(committed).toHaveLength(1);
    expect(committed[0].closed).toBe(true);
    expect(committed[0].nodes).toHaveLength(3);
    expect(latestActivePen.current).toBeNull();

    act(() => {
      root.unmount();
    });
    setPenMousePos(null);
    resetPenInteractionMeta();
    container.remove();
  });

  it('rolls back just-placed pen node on 2-finger pinch or pointercancel, places point 8px from corner lastNode, and aligns Shift horizontal drag to grid', async () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    setPenMousePos(null);
    resetPenInteractionMeta();
    const setActiveSnapGuides = vi.fn();
    const onChangeContours = vi.fn();
    const latestActivePen: { current: PathContour | null } = { current: null };
    let api!: ReturnType<typeof useCanvasPointerDispatcher>;

    function PenRollbackHarness() {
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
          showGrid: true,
          gridSize: 100,
          snapToGrid: true,
          showMetrics: false,
        },
        snapMetrics: { ascender: 800, capHeight: 700, xHeight: 500, baseline: 800, descender: 1000, advanceWidth: 1000, lsb: 50 },
        customGuidelines: [],
        setActiveSnapGuides,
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
      root.render(React.createElement(PenRollbackHarness));
    });

    const svgEl = container.querySelector('svg[data-testid="stage-svg"]') as SVGSVGElement;
    const makePointer = (
      pointerType: 'mouse' | 'touch',
      pointerId: number,
      x: number,
      y: number,
      opts: { shiftKey?: boolean; altKey?: boolean } = {}
    ) =>
      ({
        pointerId,
        pointerType,
        button: 0,
        clientX: x,
        clientY: y,
        shiftKey: opts.shiftKey ?? false,
        altKey: opts.altKey ?? false,
        currentTarget: svgEl,
      }) as unknown as React.PointerEvent<SVGSVGElement>;

    // 1. Place node 0 at (100, 100)
    act(() => {
      api.handlePointerDown(makePointer('mouse', 1, 100, 100));
      api.handlePointerUp(makePointer('mouse', 1, 100, 100));
    });
    expect(latestActivePen.current?.nodes).toHaveLength(1);

    // 2. Clicking 8px away from corner node 0 (without handleOut) places node 1 instead of swallowing click
    act(() => {
      api.handlePointerDown(makePointer('mouse', 1, 108, 100, { altKey: true }));
      api.handlePointerUp(makePointer('mouse', 1, 108, 100, { altKey: true }));
    });
    expect(latestActivePen.current?.nodes).toHaveLength(2);

    // 3. Touch down places a tentative 3rd node, then 2nd finger enters pinch -> rolls back to 2 nodes
    act(() => {
      api.handlePointerDown(makePointer('touch', 10, 250, 250));
    });
    expect(latestActivePen.current?.nodes).toHaveLength(3);
    act(() => {
      api.handlePointerDown(makePointer('touch', 11, 350, 250));
    });
    expect(latestActivePen.current?.nodes).toHaveLength(2);
    act(() => {
      api.handlePointerUp(makePointer('touch', 10, 250, 250));
      api.handlePointerUp(makePointer('touch', 11, 350, 250));
    });
    expect(latestActivePen.current?.nodes).toHaveLength(2);

    // 4. Mouse down + pointercancel rolls back tentative 3rd node cleanly
    act(() => {
      api.handlePointerDown(makePointer('mouse', 1, 250, 300));
    });
    expect(latestActivePen.current?.nodes).toHaveLength(3);
    act(() => {
      api.handlePointerCancel(makePointer('mouse', 1, 250, 300));
    });
    expect(latestActivePen.current?.nodes).toHaveLength(2);

    // 5. Holding Shift horizontally snaps X axis to nearest grid line (200)
    act(() => {
      api.handlePointerMove(makePointer('mouse', 1, 197, 106, { shiftKey: true }));
    });
    await flushPenPreviewFrame();
    expect(getPenMousePos()).toEqual({ x: 200, y: 100 });

    act(() => {
      root.unmount();
    });
    setPenMousePos(null);
    resetPenInteractionMeta();
    container.remove();
  });
});
