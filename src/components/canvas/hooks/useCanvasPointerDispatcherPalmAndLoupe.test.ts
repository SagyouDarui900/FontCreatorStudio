// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { useCanvasPointerDispatcher } from './useCanvasPointerDispatcher';
import { clearLiveViewport, setLiveViewport } from '../viewportStore';
import { getHoverCanvasPos, setHoverCanvasPos } from '../hoverStore';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe('useCanvasPointerDispatcher palm rejection and touch loupe', () => {
  it('allows two-finger pinch and two-finger tap Undo even when palmRejectionMode is strict_pen_only', () => {
    clearLiveViewport();
    setLiveViewport(1, { x: 0, y: 0 });
    setHoverCanvasPos(null);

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

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const handleBrushPointerDown = vi.fn();
    const handleBrushPointerMove = vi.fn(() => false);
    const onUndo = vi.fn();
    const setZoom = vi.fn();
    const setPan = vi.fn();
    let api!: ReturnType<typeof useCanvasPointerDispatcher>;

    function StrictPalmHarness() {
      const zoomRef = React.useRef(1);
      const panRef = React.useRef({ x: 0, y: 0 });
      const panStartRef = React.useRef({ x: 0, y: 0 });
      const containerRef = React.useRef<HTMLDivElement | null>(null);
      const canvasGroupRef = React.useRef<SVGGElement | null>(null);
      const emptyRef = React.useRef<any>(null);
      const emptyArrRef = React.useRef<any[]>([]);
      const falseRef = React.useRef(false);

      api = useCanvasPointerDispatcher({
        zoom: 1,
        pan: { x: 0, y: 0 },
        setZoom,
        setPan,
        zoomRef,
        panRef,
        screenToCanvas: (x, y) => ({ x, y }),
        resetView: vi.fn(),
        containerRef,
        canvasGroupRef,
        getContainerRectFast: () => ({ left: 0, top: 0, width: 400, height: 600 }),
        isSpacePressed: false,
        isPanning: false,
        setIsPanning: vi.fn(),
        panStartRef,
        toolMode: 'brush',
        isShapeTool: false,
        eraserMode: 'stroke',
        palmRejectionMode: 'strict_pen_only',
        isStylusActive: false,
        setIsStylusActive: vi.fn(),
        setLiveStylusPressure: vi.fn(),
        contours: [],
        contoursRef: emptyArrRef,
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
        handleBrushPointerMove,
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
          showGrid: true,
          gridSize: 50,
          snapToGrid: false,
          showMetrics: true,
        },
        snapMetrics: { ascender: 800, capHeight: 700, xHeight: 500, baseline: 800, descender: 1000, advanceWidth: 1000, lsb: 50 },
        customGuidelines: [],
        setActiveSnapGuides: vi.fn(),
        onChangeContours: vi.fn(),
        onUndo,
        showCanvasToast: vi.fn(),
      });

      return React.createElement(
        'div',
        { ref: containerRef },
        React.createElement(
          'svg',
          { 'data-testid': 'stage-svg' },
          React.createElement('g', { ref: canvasGroupRef, transform: 'translate(0, 0) scale(1)' })
        )
      );
    }

    act(() => {
      root.render(React.createElement(StrictPalmHarness));
    });

    const svgEl = container.querySelector('svg[data-testid="stage-svg"]') as SVGSVGElement;
    const makeTouchEvent = (pointerId: number, clientX: number, clientY: number) =>
      ({
        pointerId,
        pointerType: 'touch',
        button: 0,
        clientX,
        clientY,
        currentTarget: svgEl,
      }) as unknown as React.PointerEvent<SVGSVGElement>;

    let fakeNow = 10000;
    const dateNowSpy = vi.spyOn(Date, 'now').mockImplementation(() => fakeNow);

    // Single finger down + move in strict_pen_only is blocked from drawing & hover
    act(() => {
      api.handlePointerDown(makeTouchEvent(1, 150, 300));
      api.handlePointerMove(makeTouchEvent(1, 155, 305));
    });
    expect(handleBrushPointerDown).not.toHaveBeenCalled();
    expect(handleBrushPointerMove).not.toHaveBeenCalled();
    expect(getHoverCanvasPos()).toBeNull();

    // Second finger lands -> transitions cleanly into two-finger pinch/pan gesture!
    act(() => {
      api.handlePointerDown(makeTouchEvent(2, 250, 300));
    });
    expect(svgEl.getAttribute('data-gesturing')).toBe('true');

    // Pinch zoom works in strict_pen_only
    act(() => {
      api.handlePointerMove(makeTouchEvent(1, 130, 300));
      api.handlePointerMove(makeTouchEvent(2, 270, 300));
      flushRaf();
      api.handlePointerUp(makeTouchEvent(2, 270, 300));
      api.handlePointerUp(makeTouchEvent(1, 130, 300));
    });
    expect(setZoom).toHaveBeenCalledTimes(1);

    // Wait past the 150ms post-pinch two-finger cooldown, then test quick two-finger tap Undo
    fakeNow += 200;
    act(() => {
      api.handlePointerDown(makeTouchEvent(3, 180, 300));
      api.handlePointerDown(makeTouchEvent(4, 240, 300));
      fakeNow += 50;
      api.handlePointerUp(makeTouchEvent(4, 240, 300));
      api.handlePointerUp(makeTouchEvent(3, 180, 300));
    });
    expect(onUndo).toHaveBeenCalledTimes(1);

    dateNowSpy.mockRestore();
    window.requestAnimationFrame = origRaf;
    window.cancelAnimationFrame = origCancelRaf;
    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    setHoverCanvasPos(null);
    container.remove();
  });

  it('activates touch loupe during touch interactions in pen tool mode', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const setTouchLoupeState = vi.fn();
    let api!: ReturnType<typeof useCanvasPointerDispatcher>;

    function PenLoupeHarness() {
      const zoomRef = React.useRef(1);
      const panRef = React.useRef({ x: 0, y: 0 });
      const panStartRef = React.useRef({ x: 0, y: 0 });
      const containerRef = React.useRef<HTMLDivElement | null>(null);
      const canvasGroupRef = React.useRef<SVGGElement | null>(null);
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
        getContainerRectFast: () => ({ left: 0, top: 0, width: 400, height: 600 }),
        isSpacePressed: false,
        isPanning: false,
        setIsPanning: vi.fn(),
        panStartRef,
        toolMode: 'pen',
        isShapeTool: false,
        eraserMode: 'stroke',
        palmRejectionMode: 'off',
        isStylusActive: false,
        setIsStylusActive: vi.fn(),
        setLiveStylusPressure: vi.fn(),
        contours: [],
        contoursRef: emptyArrRef,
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
        setTouchLoupeState,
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
          showGrid: true,
          gridSize: 50,
          snapToGrid: false,
          showMetrics: true,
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
        React.createElement(
          'svg',
          { 'data-testid': 'stage-svg' },
          React.createElement('g', { ref: canvasGroupRef, transform: 'translate(0, 0) scale(1)' })
        )
      );
    }

    act(() => {
      root.render(React.createElement(PenLoupeHarness));
    });

    const svgEl = container.querySelector('svg[data-testid="stage-svg"]') as SVGSVGElement;
    act(() => {
      api.handlePointerDown({
        pointerId: 10,
        pointerType: 'touch',
        button: 0,
        clientX: 120,
        clientY: 220,
        currentTarget: svgEl,
      } as unknown as React.PointerEvent<SVGSVGElement>);
    });

    expect(setTouchLoupeState).toHaveBeenCalledWith(
      expect.objectContaining({ visible: true, screenX: 120, screenY: 220 })
    );

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('does not activate touch loupe in pen tool mode when showTouchLoupe is false', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const setTouchLoupeState = vi.fn();
    let api!: ReturnType<typeof useCanvasPointerDispatcher>;

    function PenLoupeDisabledHarness() {
      const zoomRef = React.useRef(1);
      const panRef = React.useRef({ x: 0, y: 0 });
      const panStartRef = React.useRef({ x: 0, y: 0 });
      const containerRef = React.useRef<HTMLDivElement | null>(null);
      const canvasGroupRef = React.useRef<SVGGElement | null>(null);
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
        getContainerRectFast: () => ({ left: 0, top: 0, width: 400, height: 600 }),
        isSpacePressed: false,
        isPanning: false,
        setIsPanning: vi.fn(),
        panStartRef,
        toolMode: 'pen',
        isShapeTool: false,
        eraserMode: 'stroke',
        palmRejectionMode: 'off',
        isStylusActive: false,
        setIsStylusActive: vi.fn(),
        setLiveStylusPressure: vi.fn(),
        contours: [],
        contoursRef: emptyArrRef,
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
        setTouchLoupeState,
        showTouchLoupe: false,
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
          showGrid: true,
          gridSize: 50,
          snapToGrid: false,
          showMetrics: true,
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
        React.createElement(
          'svg',
          { 'data-testid': 'stage-svg' },
          React.createElement('g', { ref: canvasGroupRef, transform: 'translate(0, 0) scale(1)' })
        )
      );
    }

    act(() => {
      root.render(React.createElement(PenLoupeDisabledHarness));
    });

    const svgEl = container.querySelector('svg[data-testid="stage-svg"]') as SVGSVGElement;
    act(() => {
      api.handlePointerDown({
        pointerId: 10,
        pointerType: 'touch',
        button: 0,
        clientX: 120,
        clientY: 220,
        currentTarget: svgEl,
      } as unknown as React.PointerEvent<SVGSVGElement>);
      api.handlePointerMove({
        pointerId: 10,
        pointerType: 'touch',
        button: 0,
        clientX: 145,
        clientY: 245,
        currentTarget: svgEl,
      } as unknown as React.PointerEvent<SVGSVGElement>);
    });

    expect(setTouchLoupeState).not.toHaveBeenCalled();

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});
