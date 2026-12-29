// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import {
  isDoubleTap,
  DOUBLE_TAP_MAX_DISTANCE_PX,
  DOUBLE_TAP_MAX_INTERVAL_MS,
  useCanvasPointerDispatcher,
  type TapPoint,
} from './useCanvasPointerDispatcher';
import { clearLiveViewport, getLiveViewport, setLiveViewport, useLiveViewportZoom } from '../viewportStore';
import { getHoverCanvasPos, setHoverCanvasPos } from '../hoverStore';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe('isDoubleTap', () => {
  const first: TapPoint = { time: 1000, x: 200, y: 300 };

  it('accepts a second tap close in time and position', () => {
    expect(isDoubleTap(first, { time: 1000 + DOUBLE_TAP_MAX_INTERVAL_MS - 1, x: 200, y: 300 })).toBe(true);
    expect(
      isDoubleTap(first, { time: 1200, x: 200 + DOUBLE_TAP_MAX_DISTANCE_PX, y: 300 })
    ).toBe(true);
  });

  it('rejects taps too far apart in time', () => {
    expect(isDoubleTap(first, { time: 1000 + DOUBLE_TAP_MAX_INTERVAL_MS, x: 200, y: 300 })).toBe(false);
    expect(isDoubleTap(first, { time: 5000, x: 200, y: 300 })).toBe(false);
  });

  it('rejects a second tap at a different position (the reported bug)', () => {
    // Same time window, but the finger landed elsewhere on the canvas.
    expect(isDoubleTap(first, { time: 1100, x: 400, y: 300 })).toBe(false);
    expect(isDoubleTap(first, { time: 1100, x: 200, y: 500 })).toBe(false);
    // Just outside the distance threshold, diagonally.
    expect(
      isDoubleTap(first, { time: 1100, x: 200 + DOUBLE_TAP_MAX_DISTANCE_PX, y: 300 + 1 })
    ).toBe(false);
  });

  it('rejects a missing first tap and a backwards clock', () => {
    expect(isDoubleTap(null, { time: 1000, x: 200, y: 300 })).toBe(false);
    expect(isDoubleTap(first, { time: 999, x: 200, y: 300 })).toBe(false);
  });
});

describe('two-finger pinch GPU compositing & live-zoom fast path', () => {
  it('uses GPU CSS transform, updates live zoom during pinch without committing React state, then commits cleanly on release', () => {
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

    const setZoom = vi.fn();
    const setPan = vi.fn();
    const setMarqueeSelection = vi.fn();
    const setDraggingMetric = vi.fn();
    const setDraggingGuidelineId = vi.fn();
    let zoomSubscriberRenders = 0;
    let api!: ReturnType<typeof useCanvasPointerDispatcher>;

    function Harness() {
      zoomSubscriberRenders++;
      useLiveViewportZoom();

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
        toolMode: 'select',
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
        setMarqueeSelection,
        setTouchLoupeState: vi.fn(),
        lsb: 50,
        advanceWidth: 1000,
        onChangeLsb: vi.fn(),
        onChangeAdvanceWidth: vi.fn(),
        draggingMetric: null,
        setDraggingMetric,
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
        setDraggingGuidelineId,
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
      root.render(React.createElement(Harness));
    });

    const svgEl = container.querySelector('svg[data-testid="stage-svg"]') as SVGSVGElement;
    const gEl = svgEl.querySelector('g') as SVGGElement;
    const rendersBeforePinch = zoomSubscriberRenders;

    const makeTouchEvent = (pointerId: number, clientX: number, clientY: number) =>
      ({
        pointerId,
        pointerType: 'touch',
        button: 0,
        clientX,
        clientY,
        currentTarget: svgEl,
      }) as unknown as React.PointerEvent<SVGSVGElement>;

    // Touch 1 & Touch 2 start pinch at (150, 300) and (250, 300), center=(200,300), dist=100
    act(() => {
      api.handlePointerDown(makeTouchEvent(1, 150, 300));
      api.handlePointerDown(makeTouchEvent(2, 250, 300));
    });

    // Clear idle-state calls should NOT have fired at pinch start
    expect(setDraggingMetric).not.toHaveBeenCalled();
    expect(setDraggingGuidelineId).not.toHaveBeenCalled();
    expect(svgEl.getAttribute('data-gesturing')).toBe('true');

    // Pinch zoom IN from dist=100 to dist=125 (1.25x around center (200, 300))
    act(() => {
      api.handlePointerMove(makeTouchEvent(1, 137.5, 300));
      api.handlePointerMove(makeTouchEvent(2, 262.5, 300));
      flushRaf();
    });

    // Live-zoom layers track the pinch while it runs (the store's 0.2%
    // threshold lets the 25% zoom change through), but React state is
    // still untouched and hover does not churn.
    expect(zoomSubscriberRenders).toBe(rendersBeforePinch + 1);
    expect(getLiveViewport()?.zoom).toBeCloseTo(1.25, 3);
    expect(setZoom).not.toHaveBeenCalled();
    expect(setPan).not.toHaveBeenCalled();
    expect(getHoverCanvasPos()).toBeNull();

    // GPU CSS transform handles the visual zoom without mutating SVG <g> during in-bounds zoom-in
    expect(svgEl.style.transform).toContain('translate3d(');
    expect(svgEl.style.transform).toContain('scale(1.25)');
    expect(gEl.getAttribute('transform')).toBe('translate(0, 0) scale(1)');

    // Release one finger -> clears GPU CSS transform, commits exact final SVG <g>, liveViewport, setZoom & setPan
    act(() => {
      api.handlePointerUp(makeTouchEvent(2, 262.5, 300));
      api.handlePointerUp(makeTouchEvent(1, 137.5, 300));
    });

    expect(svgEl.style.transform).toBe('');
    expect(svgEl.getAttribute('data-gesturing')).toBeNull();
    expect(gEl.getAttribute('transform')).toContain('scale(1.25)');
    expect(getLiveViewport()?.zoom).toBeCloseTo(1.25, 3);
    expect(setZoom).toHaveBeenCalledTimes(1);
    expect(setPan).toHaveBeenCalledTimes(1);
    // The release commits the same live zoom already notified during the
    // frames, so no further zoom-subscriber render happens.
    expect(zoomSubscriberRenders).toBe(rendersBeforePinch + 1);

    window.requestAnimationFrame = origRaf;
    window.cancelAnimationFrame = origCancelRaf;
    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    setHoverCanvasPos(null);
    container.remove();
  });

  it('keeps SVG <g> unmutated via lazy overscan during two-finger pinch zoom-out', () => {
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

    const setZoom = vi.fn();
    const setPan = vi.fn();
    let zoomSubscriberRenders = 0;
    let api!: ReturnType<typeof useCanvasPointerDispatcher>;

    function Harness() {
      zoomSubscriberRenders++;
      useLiveViewportZoom();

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
        toolMode: 'select',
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
      root.render(React.createElement(Harness));
    });

    const svgEl = container.querySelector('svg[data-testid="stage-svg"]') as SVGSVGElement;
    const gEl = svgEl.querySelector('g') as SVGGElement;
    const rendersBeforePinch = zoomSubscriberRenders;

    const makeTouchEvent = (pointerId: number, clientX: number, clientY: number) =>
      ({
        pointerId,
        pointerType: 'touch',
        button: 0,
        clientX,
        clientY,
        currentTarget: svgEl,
      }) as unknown as React.PointerEvent<SVGSVGElement>;

    // Start pinch with finger distance 200px around (200, 300)
    act(() => {
      api.handlePointerDown(makeTouchEvent(1, 100, 300));
      api.handlePointerDown(makeTouchEvent(2, 300, 300));
    });

    // Zoom OUT smoothly across multiple frames: 0.95x -> 0.85x -> 0.72x
    let frameIndex = 0;
    for (const halfSpan of [95, 85, 72]) {
      act(() => {
        api.handlePointerMove(makeTouchEvent(1, 200 - halfSpan, 300));
        api.handlePointerMove(makeTouchEvent(2, 200 + halfSpan, 300));
        flushRaf();
      });
      frameIndex++;
      // Must NOT mutate SVG <g> during any zoom-out frame. Live-zoom
      // layers do re-render once per frame (each zoom step exceeds the
      // store's 0.2% notification threshold), but React state is untouched.
      expect(gEl.getAttribute('transform')).toBe('translate(0, 0) scale(1)');
      expect(zoomSubscriberRenders).toBe(rendersBeforePinch + frameIndex);
      expect(setZoom).not.toHaveBeenCalled();
    }

    expect(svgEl.hasAttribute('viewBox')).toBe(true);
    expect(svgEl.style.transform).toContain('scale(0.72)');

    // Release fingers -> clears overscan & commits crisp SVG <g> transform once
    act(() => {
      api.handlePointerUp(makeTouchEvent(2, 272, 300));
      api.handlePointerUp(makeTouchEvent(1, 128, 300));
    });

    expect(svgEl.hasAttribute('viewBox')).toBe(false);
    expect(svgEl.style.transform).toBe('');
    expect(svgEl.style.left).toBe('');
    expect(['0 0', '0px 0px']).toContain(svgEl.style.transformOrigin);
    expect(gEl.getAttribute('transform')).toContain('scale(0.72)');
    expect(setZoom).toHaveBeenCalledTimes(1);
    expect(setPan).toHaveBeenCalledTimes(1);
    // The release commits the same live zoom already notified during the
    // frames, so no further zoom-subscriber render happens.
    expect(zoomSubscriberRenders).toBe(rendersBeforePinch + frameIndex);

    window.requestAnimationFrame = origRaf;
    window.cancelAnimationFrame = origCancelRaf;
    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    setHoverCanvasPos(null);
    container.remove();
  });

  it('transitions cleanly from one-finger hand pan to two-finger pinch zoom in hand tool mode', () => {
    const origRaf = window.requestAnimationFrame;
    const origCancelRaf = window.cancelAnimationFrame;
    const rafQueue = new Map<number, FrameRequestCallback>();
    let nextRafId = 1;
    window.requestAnimationFrame = (cb) => {
      const id = nextRafId++;
      rafQueue.set(id, cb);
      return id;
    };
    window.cancelAnimationFrame = (id) => {
      rafQueue.delete(id);
    };
    const flushRaf = () => {
      const entries = Array.from(rafQueue.entries());
      rafQueue.clear();
      for (const [, cb] of entries) cb(performance.now());
    };

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const setZoom = vi.fn();
    const setPan = vi.fn();
    const setIsPanning = vi.fn();
    let api!: ReturnType<typeof useCanvasPointerDispatcher>;

    function HandHarness() {
      const containerRef = React.useRef<HTMLDivElement | null>(null);
      const canvasGroupRef = React.useRef<SVGGElement | null>(null);
      const zoomRef = React.useRef(1);
      const panRef = React.useRef({ x: 0, y: 0 });
      const panStartRef = React.useRef({ x: 0, y: 0 });
      const emptyArrRef = React.useRef<never[]>([]);
      const emptyRef = React.useRef(null);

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
        setIsPanning,
        panStartRef,
        toolMode: 'hand',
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
        setShapeStartPoint: vi.fn(),
        setShapeCurrentPoint: vi.fn(),
        handleShapePointerDown: vi.fn(),
        handleShapePointerMove: vi.fn(),
        handleShapePointerUp: vi.fn(),
        handleEraserPointerDown: vi.fn(),
        handleEraserPointerMove: vi.fn(() => false),
        handleEraserPointerUp: vi.fn(),
        isErasingRef: React.useRef(false),
        lastErasePosRef: React.useRef(null),
        eraserReticleRef: React.useRef<SVGGElement | null>(null),
        drawingReticleRef: React.useRef<SVGGElement | null>(null),
        resetEraserVisuals: vi.fn(),
        handleFillPointerDown: vi.fn(),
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
      root.render(React.createElement(HandHarness));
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

    // Finger 1 starts panning, then Finger 2 arrives to begin pinch zoom
    act(() => {
      api.handlePointerDown(makeTouchEvent(1, 150, 300));
      api.handlePointerMove(makeTouchEvent(1, 160, 300));
      api.handlePointerDown(makeTouchEvent(2, 260, 300));
    });

    expect(svgEl.getAttribute('data-gesturing')).toBe('true');
    expect(setIsPanning).toHaveBeenLastCalledWith(false);

    // Spread fingers apart from dist=100 to dist=150 (1.5x zoom)
    act(() => {
      api.handlePointerMove(makeTouchEvent(1, 135, 300));
      api.handlePointerMove(makeTouchEvent(2, 285, 300));
      flushRaf();
    });

    expect(getLiveViewport()?.zoom).toBeCloseTo(1.5, 2);

    act(() => {
      api.handlePointerUp(makeTouchEvent(2, 285, 300));
      api.handlePointerUp(makeTouchEvent(1, 135, 300));
    });

    expect(setZoom).toHaveBeenCalledTimes(1);
    expect(setZoom.mock.calls[0][0]).toBeCloseTo(1.5, 2);
    expect(setPan).toHaveBeenCalledTimes(1);

    window.requestAnimationFrame = origRaf;
    window.cancelAnimationFrame = origCancelRaf;
    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    setHoverCanvasPos(null);
    container.remove();
  });
});
