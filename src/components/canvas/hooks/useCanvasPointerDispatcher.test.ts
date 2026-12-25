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
