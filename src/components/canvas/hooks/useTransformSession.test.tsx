// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PathContour } from '../../../types';
import { TransformBoundingBoxLayer } from '../TransformBoundingBoxLayer';
import { clearLiveViewport, setLiveViewport } from '../viewportStore';
import { useTransformSession } from './useTransformSession';
import { useCanvasPointerDispatcher } from './useCanvasPointerDispatcher';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const BASE_SNAP_METRICS = {
  lsb: 50,
  advanceWidth: 1000,
  baseline: 800,
  ascender: 800,
  capHeight: 700,
  xHeight: 500,
  descender: 1000,
};

describe('horizontal stretch regressions: TransformBoundingBoxLayer & useTransformSession', () => {
  let origRaf: typeof window.requestAnimationFrame;
  let origCancelRaf: typeof window.cancelAnimationFrame;

  beforeEach(() => {
    clearLiveViewport();
    origRaf = window.requestAnimationFrame;
    origCancelRaf = window.cancelAnimationFrame;
    window.requestAnimationFrame = (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    };
    window.cancelAnimationFrame = vi.fn();
  });

  afterEach(() => {
    window.requestAnimationFrame = origRaf;
    window.cancelAnimationFrame = origCancelRaf;
    clearLiveViewport();
  });

  it('prevents w/e resize hitboxes from overlapping center move or contour interior when zoomed out or narrow', () => {
    setLiveViewport(0.4, { x: 0, y: 0 });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const handleTransformPointerDown = vi.fn();

    act(() => {
      root.render(
        <svg>
          <TransformBoundingBoxLayer
            toolMode="select"
            selectedContourIds={['c1']}
            selContoursBBox={{
              minX: 100,
              minY: 100,
              width: 48,
              height: 300,
              centerX: 124,
              centerY: 250,
            }}
            selectionColor="#10b981"
            selectedContoursSvgPath="M 100 100 L 148 100 L 148 400 L 100 400 Z"
            rotateDisplayAngle={null}
            handleTransformPointerDown={handleTransformPointerDown}
          />
        </svg>
      );
    });

    const wGroup = container.querySelector('[data-transform-handle="w"]') as SVGGElement | null;
    const eGroup = container.querySelector('[data-transform-handle="e"]') as SVGGElement | null;
    const moveGroup = container.querySelector('[data-transform-handle="move"]') as SVGGElement | null;
    expect(wGroup).not.toBeNull();
    expect(eGroup).not.toBeNull();
    expect(moveGroup).not.toBeNull();

    // w/e hit rects must stay on their respective outer halves and never cross centerX = 124
    const wHitRect = wGroup!.querySelector('rect')!;
    const eHitRect = eGroup!.querySelector('rect')!;
    const wRight = Number(wHitRect.getAttribute('x')) + Number(wHitRect.getAttribute('width'));
    const eLeft = Number(eHitRect.getAttribute('x'));
    expect(wRight).toBeLessThan(124);
    expect(eLeft).toBeGreaterThan(124);

    // Center move crosshair must be rendered AFTER w/e in DOM order and own a hit circle
    const handles = Array.from(container.querySelectorAll('[data-transform-handle]'));
    expect(handles.indexOf(moveGroup!)).toBeGreaterThan(handles.indexOf(wGroup!));
    expect(handles.indexOf(moveGroup!)).toBeGreaterThan(handles.indexOf(eGroup!));
    const moveHitCircle = moveGroup!.querySelector('circle[fill="transparent"]');
    expect(moveHitCircle).not.toBeNull();

    act(() => {
      moveHitCircle!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse', button: 0 }));
    });
    expect(handleTransformPointerDown).toHaveBeenCalledWith(expect.anything(), 'move');

    // Very narrow/small box at zoomed-out scale hides middle edge handles to avoid crowding
    act(() => {
      root.render(
        <svg>
          <TransformBoundingBoxLayer
            toolMode="select"
            selectedContourIds={['c1']}
            selContoursBBox={{
              minX: 100,
              minY: 100,
              width: 12,
              height: 12,
              centerX: 106,
              centerY: 106,
            }}
            selectionColor="#10b981"
            selectedContoursSvgPath="M 100 100 L 112 100 L 112 112 L 100 112 Z"
            rotateDisplayAngle={null}
            handleTransformPointerDown={handleTransformPointerDown}
          />
        </svg>
      );
    });
    expect(container.querySelector('[data-transform-handle="w"]')).toBeNull();
    expect(container.querySelector('[data-transform-handle="e"]')).toBeNull();
    expect(container.querySelector('[data-transform-handle="n"]')).toBeNull();
    expect(container.querySelector('[data-transform-handle="s"]')).toBeNull();

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('ignores sub-threshold micro-jitter near snap guides and avoids off-center edge handle width jumps', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const rect: PathContour = {
      id: 'c1',
      closed: true,
      nodes: [
        { id: 'n1', x: 100, y: 100, type: 'corner' },
        { id: 'n2', x: 200, y: 100, type: 'corner' },
        { id: 'n3', x: 200, y: 300, type: 'corner' },
        { id: 'n4', x: 100, y: 300, type: 'corner' },
      ],
    };
    const contoursRef = { current: [rect] } as React.MutableRefObject<PathContour[]>;
    const onCommitHistory = vi.fn();
    const onChangeContours = vi.fn((next: PathContour[]) => {
      contoursRef.current = next;
    });
    let api!: ReturnType<typeof useTransformSession>;

    function Harness() {
      api = useTransformSession({
        contours: contoursRef.current,
        contoursRef,
        selectedContourIds: ['c1'],
        screenToCanvas: (x, y) => ({ x, y }),
        onChangeContours,
        onCommitHistory,
        gridSettings: {
          showGrid: true,
          gridSize: 50,
          snapToGrid: true,
          snapToGuides: true,
          showMetrics: true,
        },
        snapMetrics: BASE_SNAP_METRICS,
        customGuidelines: [{ id: 'g1', type: 'v', position: 215 }],
        zoom: 1,
        setActiveSnapGuides: vi.fn(),
      });
      return null;
    }

    act(() => {
      root.render(<Harness />);
    });

    // Click inside outer part of padded 'e' handle (x = 212) near vertical guide x = 215
    const downEv = {
      pointerType: 'mouse',
      button: 0,
      buttons: 1,
      clientX: 212,
      clientY: 200,
      pointerId: 1,
      stopPropagation: vi.fn(),
      currentTarget: { setPointerCapture: vi.fn() },
    } as unknown as React.PointerEvent;
    const microMoveEv = {
      pointerType: 'mouse',
      buttons: 1,
      pointerId: 1,
      altKey: false,
    } as unknown as React.PointerEvent<SVGSVGElement>;

    act(() => {
      api.handleTransformPointerDown(downEv, 'e', ['c1']);
      // Sub-3px jitter must NOT snap onto x=215 or stretch the glyph
      api.handleTransformPointerMove({ x: 213, y: 201 }, microMoveEv);
    });
    expect(onChangeContours).not.toHaveBeenCalled();
    expect(onCommitHistory).not.toHaveBeenCalled();
    expect(contoursRef.current[0].nodes[1].x).toBe(200);

    // Dragging +20px horizontally from the off-center click should expand edge from 200 to 220 (not 232)
    act(() => {
      api.handleTransformPointerMove({ x: 232, y: 200 }, { ...microMoveEv, altKey: true } as unknown as React.PointerEvent<SVGSVGElement>);
      api.handleTransformPointerUp();
    });
    expect(contoursRef.current[0].nodes[1].x).toBe(220);
    expect(contoursRef.current[0].nodes[0].x).toBe(100);

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('does not blow up sub-8-UPM thin contours horizontally and stops transforming when mouse button is released or pointerId differs', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    // Thin vertical hairline stroke (width = 2 UPM)
    const thinStroke: PathContour = {
      id: 'c1',
      closed: true,
      nodes: [
        { id: 'n1', x: 100, y: 100, type: 'corner' },
        { id: 'n2', x: 102, y: 100, type: 'corner' },
        { id: 'n3', x: 102, y: 300, type: 'corner' },
        { id: 'n4', x: 100, y: 300, type: 'corner' },
      ],
    };
    const contoursRef = { current: [thinStroke] } as React.MutableRefObject<PathContour[]>;
    const onChangeContours = vi.fn((next: PathContour[]) => {
      contoursRef.current = next;
    });
    let api!: ReturnType<typeof useTransformSession>;

    function Harness() {
      api = useTransformSession({
        contours: contoursRef.current,
        contoursRef,
        selectedContourIds: ['c1'],
        screenToCanvas: (x, y) => ({ x, y }),
        onChangeContours,
        onCommitHistory: vi.fn(),
        gridSettings: {
          showGrid: false,
          gridSize: 50,
          snapToGrid: false,
          snapToGuides: false,
          showMetrics: true,
        },
        snapMetrics: BASE_SNAP_METRICS,
        customGuidelines: [],
        zoom: 1,
        setActiveSnapGuides: vi.fn(),
      });
      return null;
    }

    act(() => {
      root.render(<Harness />);
    });

    const downEv = {
      pointerType: 'mouse',
      button: 0,
      buttons: 1,
      clientX: 102,
      clientY: 300,
      pointerId: 7,
      stopPropagation: vi.fn(),
      currentTarget: { setPointerCapture: vi.fn() },
    } as unknown as React.PointerEvent;

    act(() => {
      api.handleTransformPointerDown(downEv, 'se', ['c1']);
      // Pure vertical drag (+40px down) on 'se' corner must preserve 2-UPM width (never jump to 8 UPM)
      api.handleTransformPointerMove(
        { x: 102, y: 340 },
        { pointerType: 'mouse', buttons: 1, pointerId: 7, altKey: true } as unknown as React.PointerEvent<SVGSVGElement>
      );
    });
    expect(contoursRef.current[0].nodes[1].x - contoursRef.current[0].nodes[0].x).toBe(2);
    expect(contoursRef.current[0].nodes[2].y).toBe(340);

    // Mismatched pointerId must be ignored
    act(() => {
      const handled = api.handleTransformPointerMove(
        { x: 400, y: 340 },
        { pointerType: 'mouse', buttons: 1, pointerId: 99, altKey: true } as unknown as React.PointerEvent<SVGSVGElement>
      );
      expect(handled).toBe(false);
    });
    expect(contoursRef.current[0].nodes[1].x).toBe(102);

    // Released mouse button (buttons === 0) ends the stale transform so hovering cannot stretch horizontally
    act(() => {
      const handled = api.handleTransformPointerMove(
        { x: 500, y: 340 },
        { pointerType: 'mouse', buttons: 0, pointerId: 7, altKey: true } as unknown as React.PointerEvent<SVGSVGElement>
      );
      expect(handled).toBe(false);
    });
    expect(contoursRef.current[0].nodes[1].x).toBe(102);

    // Subsequent moves stay ignored
    act(() => {
      const handled = api.handleTransformPointerMove(
        { x: 600, y: 340 },
        { pointerType: 'mouse', buttons: 0, pointerId: 7, altKey: true } as unknown as React.PointerEvent<SVGSVGElement>
      );
      expect(handled).toBe(false);
    });
    expect(contoursRef.current[0].nodes[1].x).toBe(102);

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('rejects palm touch on bounding-box handles in strict_pen_only while preserving 2-finger pinch transition', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    let api!: ReturnType<typeof useCanvasPointerDispatcher>;
    function Harness() {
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
        toolMode: 'select',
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
        snapMetrics: BASE_SNAP_METRICS,
        customGuidelines: [],
        setActiveSnapGuides: vi.fn(),
        onChangeContours: vi.fn(),
        showCanvasToast: vi.fn(),
      });

      return (
        <div ref={containerRef}>
          <svg data-testid="stage-svg">
            <g ref={canvasGroupRef} transform="translate(0, 0) scale(1)" />
          </svg>
        </div>
      );
    }

    act(() => {
      root.render(<Harness />);
    });

    const svgEl = container.querySelector('svg[data-testid="stage-svg"]') as SVGSVGElement;
    const stopPropagation = vi.fn();

    // Touch 1 lands on a resize handle while strict_pen_only is enabled -> rejected, tracked in touchPointersRef
    let accepted = true;
    act(() => {
      accepted = api.registerChildPointerDown({
        pointerId: 1,
        pointerType: 'touch',
        button: 0,
        clientX: 150,
        clientY: 200,
        stopPropagation,
        currentTarget: svgEl,
      } as unknown as React.PointerEvent);
    });
    expect(accepted).toBe(false);
    expect(stopPropagation).toHaveBeenCalledTimes(1);
    expect(api.touchPointersRef.current.size).toBe(1);

    // Touch 2 lands on the stage -> transitions cleanly into two-finger gesture!
    act(() => {
      api.handlePointerDown({
        pointerId: 2,
        pointerType: 'touch',
        button: 0,
        clientX: 250,
        clientY: 200,
        currentTarget: svgEl,
      } as unknown as React.PointerEvent<SVGSVGElement>);
    });
    expect(svgEl.getAttribute('data-gesturing')).toBe('true');

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('returns false from handleTransformPointerDown when locked or empty, and true when a session starts', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const rect: PathContour = {
      id: 'c1',
      closed: true,
      nodes: [
        { id: 'n1', x: 100, y: 100, type: 'corner' },
        { id: 'n2', x: 200, y: 100, type: 'corner' },
        { id: 'n3', x: 200, y: 200, type: 'corner' },
        { id: 'n4', x: 100, y: 200, type: 'corner' },
      ],
    };
    const contoursRef = { current: [rect] } as React.MutableRefObject<PathContour[]>;
    const showCanvasToast = vi.fn();
    let api!: ReturnType<typeof useTransformSession>;

    function Harness({ isGlyphLocked, selectedIds }: { isGlyphLocked: boolean; selectedIds: string[] }) {
      api = useTransformSession({
        contours: contoursRef.current,
        contoursRef,
        selectedContourIds: selectedIds,
        screenToCanvas: (x, y) => ({ x, y }),
        onChangeContours: vi.fn(),
        gridSettings: { showGrid: false, gridSize: 50, snapToGrid: false, showMetrics: true },
        snapMetrics: BASE_SNAP_METRICS,
        customGuidelines: [],
        zoom: 1,
        setActiveSnapGuides: vi.fn(),
        isGlyphLocked,
        showCanvasToast,
      });
      return null;
    }

    const downEv = {
      pointerType: 'mouse',
      button: 0,
      buttons: 1,
      clientX: 200,
      clientY: 200,
      pointerId: 3,
      stopPropagation: vi.fn(),
      currentTarget: { setPointerCapture: vi.fn() },
    } as unknown as React.PointerEvent;

    act(() => {
      root.render(<Harness isGlyphLocked={true} selectedIds={['c1']} />);
    });
    let started = true;
    act(() => {
      started = api.handleTransformPointerDown(downEv, 'se', ['c1']);
    });
    expect(started).toBe(false);
    expect(showCanvasToast).toHaveBeenCalledTimes(1);

    act(() => {
      root.render(<Harness isGlyphLocked={false} selectedIds={[]} />);
    });
    act(() => {
      started = api.handleTransformPointerDown(downEv, 'se', []);
    });
    expect(started).toBe(false);

    act(() => {
      root.render(<Harness isGlyphLocked={false} selectedIds={['c1']} />);
    });
    act(() => {
      started = api.handleTransformPointerDown(downEv, 'se', ['c1']);
    });
    expect(started).toBe(true);

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('filters Shift aspect-lock corner snap guides to the governing axis, guards 0-width axes, and reads live zoomRef', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const square: PathContour = {
      id: 'sq',
      closed: true,
      nodes: [
        { id: 's1', x: 100, y: 100, type: 'corner' },
        { id: 's2', x: 200, y: 100, type: 'corner' },
        { id: 's3', x: 200, y: 200, type: 'corner' },
        { id: 's4', x: 100, y: 200, type: 'corner' },
      ],
    };
    const verticalLine: PathContour = {
      id: 'vl',
      closed: false,
      nodes: [
        { id: 'v1', x: 300, y: 100, type: 'corner' },
        { id: 'v2', x: 300, y: 200, type: 'corner' },
      ],
    };
    const contoursRef = { current: [square, verticalLine] } as React.MutableRefObject<PathContour[]>;
    let activeGuides: Array<{ type: string; id: string; position: number }> = [];
    const setActiveSnapGuides = vi.fn((updater) => {
      activeGuides = typeof updater === 'function' ? updater(activeGuides) : updater;
    });
    const zoomRef = { current: 4 };
    let api!: ReturnType<typeof useTransformSession>;

    function Harness() {
      api = useTransformSession({
        contours: contoursRef.current,
        contoursRef,
        selectedContourIds: ['sq'],
        screenToCanvas: (x, y) => ({ x, y }),
        onChangeContours: (next) => {
          contoursRef.current = next;
        },
        gridSettings: { showGrid: false, gridSize: 50, snapToGrid: false, snapToGuides: true, showMetrics: true },
        snapMetrics: BASE_SNAP_METRICS,
        customGuidelines: [
          { id: 'gv', type: 'v', position: 260 },
          { id: 'gh', type: 'h', position: 215 },
        ],
        zoom: 1,
        zoomRef,
        setActiveSnapGuides: setActiveSnapGuides as any,
      });
      return null;
    }

    act(() => {
      root.render(<Harness />);
    });

    // At zoomRef = 4 (vs stale prop zoom = 1), dragThreshold is 3 / 4 = 0.75px,
    // so a 1.5px move activates immediately, and Shift+corner drag dominated by X
    // keeps only the vertical snap guide instead of both 'v' and 'h'.
    const downEv = {
      pointerType: 'mouse',
      button: 0,
      buttons: 1,
      clientX: 200,
      clientY: 200,
      pointerId: 10,
      stopPropagation: vi.fn(),
      currentTarget: { setPointerCapture: vi.fn() },
    } as unknown as React.PointerEvent;

    act(() => {
      api.handleTransformPointerDown(downEv, 'se', ['sq']);
      api.handleTransformPointerMove(
        { x: 201.5, y: 200 },
        { pointerType: 'mouse', buttons: 1, pointerId: 10, shiftKey: true, altKey: false } as unknown as React.PointerEvent<SVGSVGElement>
      );
    });
    expect(contoursRef.current[0].nodes[2].x).toBe(202);

    act(() => {
      api.handleTransformPointerMove(
        { x: 258, y: 214 },
        { pointerType: 'mouse', buttons: 1, pointerId: 10, shiftKey: true, altKey: false } as unknown as React.PointerEvent<SVGSVGElement>
      );
    });
    expect(activeGuides.map((g) => g.type)).toEqual(['v']);
    act(() => {
      api.handleTransformPointerUp();
    });

    // Zero-width vertical line resize should not emit horizontal ('v') snap guides
    setActiveSnapGuides.mockClear();
    activeGuides = [];
    act(() => {
      api.handleTransformPointerDown(
        { ...downEv, clientX: 300, clientY: 200, pointerId: 11 } as unknown as React.PointerEvent,
        'se',
        ['vl']
      );
      api.handleTransformPointerMove(
        { x: 260, y: 215 },
        { pointerType: 'mouse', buttons: 1, pointerId: 11, shiftKey: false, altKey: false } as unknown as React.PointerEvent<SVGSVGElement>
      );
    });
    expect(activeGuides.some((g) => g.type === 'v')).toBe(false);
    act(() => {
      api.handleTransformPointerUp();
    });

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});
