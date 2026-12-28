// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { useToolModeCleanup } from './hooks/useToolModeCleanup';
import { useCanvasEraser } from './hooks/useCanvasEraser';
import { useCanvasContourActions } from './hooks/useCanvasContourActions';
import { SmartSnapGuidesLayer } from './SmartSnapGuidesLayer';
import { AnchorsLayer } from './AnchorsLayer';
import { useCanvasPointerDispatcher } from './hooks/useCanvasPointerDispatcher';
import { useNodeEditing } from '../../hooks/useNodeEditing';
import { useTransformSession } from './hooks/useTransformSession';
import { useShapeCreation, isShapeToolMode } from './hooks/useShapeCreation';
import { getHoverCanvasPos, setHoverCanvasPos } from './hoverStore';
import { getPenMousePos, setPenMousePos } from './penMouseStore';
import { clearLiveViewport, setLiveViewport, useLiveViewportZoom } from './viewportStore';
import { CanvasBackgroundLayer } from './CanvasBackgroundLayer';
import { AdjacentGlyphsLayer } from './AdjacentGlyphsLayer';
import { DEFAULT_GRID_OPACITY, DEFAULT_GRID_SIZE } from '../../utils/gridDefaults';
import { CanvasRulersLayer } from './CanvasRulersLayer';
import { MetricsGuidesLayer } from './MetricsGuidesLayer';
import { JapaneseGuidesLayer } from './JapaneseGuidesLayer';
import { InteractiveContourHitLayer } from './InteractiveContourHitLayer';
import { BezierNodeControlsLayer } from './BezierNodeControlsLayer';
import { CanvasContextMenu } from './CanvasContextMenu';
import { GlyphComparisonLayer } from './GlyphComparisonLayer';
import { TraceReferenceLayer } from './TraceReferenceLayer';
import { useContourTransforms } from './hooks/useContourTransforms';
import { useCanvasNativeGestures } from './hooks/useCanvasNativeGestures';
import {
  getLineSegmentIntersection,
  findContourIntersections,
  unionContours,
} from '../../utils/path/booleanOperations';
import {
  sliceOpenContourWithEraser,
  subtractEraserStrokeFromClosedContours,
} from '../../utils/path/eraser';
import { useBrushDrawing } from '../../hooks/useBrushDrawing';
import {
  groupContoursWithHoles,
  normalizeGlyphContoursWinding,
  getContourSignedArea,
} from '../../utils/path/bounds';
import * as vectorBoolean from '../../utils/vectorBoolean';
import { PathContour, ToolMode } from '../../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;


describe('Selection, Transform, Node & ContextMenu remediation tests', () => {
  it('InteractiveContourHitLayer keeps wide transparent hit stroke for selected contours in node mode and ignores right-click', () => {
    clearLiveViewport();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const handleInsertNodeOnContour = vi.fn(() => true);
    const contour: PathContour = {
      id: 'c1',
      closed: true,
      nodes: [
        { id: 'n1', x: 100, y: 100, type: 'corner', handleIn: null, handleOut: null },
        { id: 'n2', x: 300, y: 100, type: 'corner', handleIn: null, handleOut: null },
        { id: 'n3', x: 300, y: 300, type: 'corner', handleIn: null, handleOut: null },
      ],
    };
    const svgMap = new Map([['c1', 'M 100 100 L 300 100 L 300 300 Z']]);

    act(() => {
      root.render(
        <svg>
          <InteractiveContourHitLayer
            contours={[contour]}
            selectedContourIds={['c1']}
            contourSvgMap={svgMap}
            selectionColor="#10b981"
            toolMode="node"
            screenToCanvas={(x, y) => ({ x, y })}
            onChangeContours={vi.fn()}
            setSelectedContourId={vi.fn()}
            setSelectedContourIds={vi.fn()}
            setSelectedNodeId={vi.fn()}
            setSelectedHandleType={vi.fn()}
            nodeDragSessionRef={{ current: null }}
            handleInsertNodeOnContour={handleInsertNodeOnContour}
            showCanvasToast={vi.fn()}
            handleTransformPointerDown={vi.fn()}
          />
        </svg>
      );
    });

    const paths = Array.from(container.querySelectorAll('path'));
    expect(paths.length).toBe(2);
    const visualPath = paths[0];
    const hitPath = paths[1];
    expect(visualPath.getAttribute('pointer-events')).toBe('none');
    expect(hitPath.getAttribute('stroke')).toBe('transparent');
    // The hit stroke is max(20px, 22 / zoom) as a CSS calc on the live-zoom
    // variable now, not a stroke-width attribute, so it tracks gestures
    // without re-rendering. At zoom 1 it is 22px, never below 20px.
    expect(hitPath.getAttribute('stroke-width')).toBeNull();
    expect(hitPath.style.strokeWidth).toContain('max(20px,');
    expect(hitPath.style.strokeWidth).toContain('var(--fcs-live-inv-zoom, 1)');

    // Right-click pointerdown must be ignored
    act(() => {
      hitPath.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse', button: 2 }));
    });
    expect(handleInsertNodeOnContour).not.toHaveBeenCalled();

    // Left-click triggers node insertion handler
    act(() => {
      hitPath.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse', button: 0 }));
    });
    expect(handleInsertNodeOnContour).toHaveBeenCalledTimes(1);

    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    container.remove();
  });

  it('BezierNodeControlsLayer activates all contours in selectedContourIds and renders symmetric nodes as circles', () => {
    clearLiveViewport();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const c1: PathContour = {
      id: 'c1',
      closed: true,
      nodes: [
        {
          id: 'n1',
          x: 100,
          y: 100,
          type: 'symmetric',
          handleIn: { x: 80, y: 100 },
          handleOut: { x: 120, y: 100 },
        },
        { id: 'n2', x: 200, y: 100, type: 'corner', handleIn: null, handleOut: null },
      ],
    };
    const c2: PathContour = {
      id: 'c2',
      closed: true,
      nodes: [
        {
          id: 'n3',
          x: 300,
          y: 300,
          type: 'smooth',
          handleIn: { x: 280, y: 300 },
          handleOut: { x: 320, y: 300 },
        },
      ],
    };
    const svgMap = new Map([
      ['c1', 'M 100 100 L 200 100 Z'],
      ['c2', 'M 300 300 Z'],
    ]);

    act(() => {
      root.render(
        <svg>
          <BezierNodeControlsLayer
            showNodes
            contours={[c1, c2]}
            contourSvgMap={svgMap}
            toolMode="node"
            eraserMode="stroke"
            eraserSize={20}
            selectedContourId="c1"
            selectedContourIds={['c1', 'c2']}
            selectedNodeId="n3"
            selectedNodeIds={['n1', 'n3']}
            nodeStyle="clean"
            isLight
            startNodeOrHandleDrag={vi.fn()}
            handleToggleNodeType={vi.fn()}
          />
        </svg>
      );
    });

    // Both c1 and c2 are active: handle lines rendered for n1 and n3
    const lines = container.querySelectorAll('line');
    expect(lines.length).toBe(4);
    // Symmetric node n1 has a dashed red selection <circle>, not a <rect>
    const dashedSelectionCircles = Array.from(container.querySelectorAll('circle')).filter(
      (el) => el.getAttribute('stroke') === '#ef4444'
    );
    expect(dashedSelectionCircles.length).toBe(2);

    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    container.remove();
  });

  it('useTransformSession supports inward proportional Shift corner shrink and clears snap guides on cancel', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const rect: PathContour = {
      id: 'c1',
      closed: true,
      nodes: [
        { id: 'n1', x: 100, y: 100, type: 'corner' },
        { id: 'n2', x: 300, y: 100, type: 'corner' },
        { id: 'n3', x: 300, y: 300, type: 'corner' },
        { id: 'n4', x: 100, y: 300, type: 'corner' },
      ],
    };
    const contoursRef = { current: [rect] } as React.MutableRefObject<PathContour[]>;
    const setActiveSnapGuides = vi.fn();
    let api!: ReturnType<typeof useTransformSession>;

    function Harness() {
      api = useTransformSession({
        contours: [rect],
        contoursRef,
        selectedContourIds: ['c1'],
        screenToCanvas: (x, y) => ({ x, y }),
        onChangeContours: (next) => {
          contoursRef.current = next;
        },
        onCommitHistory: vi.fn(),
        gridSettings: {
          showGrid: false,
          gridSize: 50,
          snapToGrid: false,
          snapToGuides: false,
          showMetrics: true,
        },
        snapMetrics: {
          lsb: 50,
          advanceWidth: 1000,
          baseline: 800,
          ascender: 800,
          capHeight: 700,
          xHeight: 500,
          descender: 1000,
        },
        customGuidelines: [],
        zoom: 1,
        setActiveSnapGuides,
      });
      return null;
    }

    act(() => {
      root.render(<Harness />);
    });

    const downEv = {
      pointerType: 'mouse',
      button: 0,
      clientX: 300,
      clientY: 300,
      pointerId: 1,
      stopPropagation: vi.fn(),
      currentTarget: { setPointerCapture: vi.fn() },
    } as unknown as React.PointerEvent;
    // Shrink SE corner proportionally inward: X moved -100px (0.5x), Y moved -40px (0.8x)
    const moveEv = { shiftKey: true, altKey: false } as unknown as React.PointerEvent<SVGSVGElement>;

    act(() => {
      api.handleTransformPointerDown(downEv, 'se', ['c1']);
      api.handleTransformPointerMove({ x: 200, y: 260 }, moveEv);
    });
    // Dominant deviation from 1 is 0.5x, so height must shrink to 100 (from 200) -> maxY = 200
    const xs = contoursRef.current[0].nodes.map((n) => n.x);
    const ys = contoursRef.current[0].nodes.map((n) => n.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(100, 1);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(100, 1);

    setActiveSnapGuides.mockClear();
    act(() => {
      api.cancelTransformSession();
    });
    expect(setActiveSnapGuides).toHaveBeenCalledWith([]);

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('CanvasContextMenu displays node operations and keeps Select All Nodes visible even with selection', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const onToggleNodeType = vi.fn();
    const onAddNode = vi.fn();
    const onDeleteSelectedNode = vi.fn();
    const onSelectAllNodes = vi.fn();

    act(() => {
      root.render(
        <CanvasContextMenu
          isOpen
          x={100}
          y={100}
          onClose={vi.fn()}
          theme="light"
          hasSelection
          selectedContourCount={1}
          contourCount={2}
          toolMode="node"
          selectedNodeCount={1}
          onToggleNodeType={onToggleNodeType}
          onAddNode={onAddNode}
          onDeleteSelectedNode={onDeleteSelectedNode}
          onSelectAllNodes={onSelectAllNodes}
        />
      );
    });

    const buttons = Array.from(document.body.querySelectorAll('button'));
    const findBtn = (txt: string) => buttons.find((b) => b.textContent?.includes(txt));
    expect(findBtn('角 ⇄ スムーズ切替')).toBeDefined();
    expect(findBtn('中間頂点を追加')).toBeDefined();
    expect(findBtn('選択頂点を削除')).toBeDefined();
    expect(findBtn('すべてのノードを選択')).toBeDefined();

    act(() => {
      findBtn('中間頂点を追加')?.click();
    });
    expect(onAddNode).toHaveBeenCalledTimes(1);

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('GlyphComparisonLayer toggles overlaySettings.enabled false -> true -> false without Hooks order mismatch', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const project = {
      metadata: {
        name: 'Test',
        unitsPerEm: 1000,
        ascender: 800,
        descender: -200,
        capHeight: 700,
        xHeight: 500,
      },
      glyphs: {
        65: {
          unicode: 65,
          char: 'A',
          name: 'A',
          advanceWidth: 1000,
          lsb: 0,
          contours: [
            {
              id: 'ref-c1',
              closed: true,
              nodes: [
                { id: 'r1', x: 100, y: 100, type: 'corner' as const, handleIn: null, handleOut: null },
                { id: 'r2', x: 200, y: 100, type: 'corner' as const, handleIn: null, handleOut: null },
                { id: 'r3', x: 200, y: 200, type: 'corner' as const, handleIn: null, handleOut: null },
              ],
            },
          ],
        },
      },
    } as any;

    const renderWithEnabled = (enabled: boolean) => {
      act(() => {
        root.render(
          <svg>
            <GlyphComparisonLayer
              overlaySettings={{
                enabled,
                referenceChar: 'A',
                referenceUnicode: 65,
                opacity: 0.4,
                offsetX: 0,
                offsetY: 0,
                scale: 1,
                color: '#38bdf8',
                renderMode: 'outline',
                showMetrics: false,
              }}
              project={project}
              isLight
              unitsPerEm={1000}
            />
          </svg>
        );
      });
    };

    renderWithEnabled(false);
    expect(container.querySelector('.glyph-comparison-layer')).toBeNull();

    renderWithEnabled(true);
    expect(container.querySelector('.glyph-comparison-layer')).not.toBeNull();

    renderWithEnabled(false);
    expect(container.querySelector('.glyph-comparison-layer')).toBeNull();

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('TraceReferenceLayer applies SVG center-pivot translate-scale-translate transform for flipH and flipV', () => {
    clearLiveViewport();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(
        <svg>
          <TraceReferenceLayer
            traceSettings={{
              enabled: true,
              type: 'image',
              imageSrc: 'data:image/png;base64,AAAA',
              text: 'あ',
              fontFamily: 'sans-serif',
              fontSize: 800,
              opacity: 0.35,
              scale: 1,
              offsetX: 0,
              offsetY: 0,
              rotation: 0,
              flipH: true,
              flipV: true,
            }}
            isLight
            activeChar="あ"
            toolMode="select"
            unitsPerEm={1000}
          />
        </svg>
      );
    });

    const flippedGroup = container.querySelector('.trace-reference-layer g[transform*="scale(-1, -1)"]');
    expect(flippedGroup).not.toBeNull();
    expect(flippedGroup?.getAttribute('transform')).toBe(
      'rotate(0, 500, 500) translate(500, 500) scale(-1, -1) translate(-500, -500)'
    );

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('useContourTransforms reads latest contoursRef, commits history once, and clears node selection on boolean merge', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const rect1: PathContour = {
      id: 'c1',
      closed: true,
      nodes: [
        { id: 'n1', x: 100, y: 100, type: 'corner', handleIn: null, handleOut: null },
        { id: 'n2', x: 300, y: 100, type: 'corner', handleIn: null, handleOut: null },
        { id: 'n3', x: 300, y: 300, type: 'corner', handleIn: null, handleOut: null },
        { id: 'n4', x: 100, y: 300, type: 'corner', handleIn: null, handleOut: null },
      ],
    };
    const rect2: PathContour = {
      id: 'c2',
      closed: true,
      nodes: [
        { id: 'n5', x: 200, y: 150, type: 'corner', handleIn: null, handleOut: null },
        { id: 'n6', x: 400, y: 150, type: 'corner', handleIn: null, handleOut: null },
        { id: 'n7', x: 400, y: 350, type: 'corner', handleIn: null, handleOut: null },
        { id: 'n8', x: 200, y: 350, type: 'corner', handleIn: null, handleOut: null },
      ],
    };

    const contoursRef = { current: [rect1, rect2] };
    const onChangeContours = vi.fn();
    const onCommitHistory = vi.fn();
    const setSelectedContourIds = vi.fn();
    const setSelectedContourId = vi.fn();
    const setSelectedNodeId = vi.fn();
    const setSelectedHandleType = vi.fn();
    const strRef = { current: '' };
    const arrRef = { current: [] as any[] };
    const domRef = { current: null };

    let api: ReturnType<typeof useContourTransforms>;
    function Harness() {
      api = useContourTransforms({
        // Pass stale empty array via prop to prove contoursRef.current is used
        contours: [],
        contoursRef,
        selectedContourIds: ['c1', 'c2'],
        setSelectedContourIds,
        setSelectedContourId,
        setSelectedNodeId,
        setSelectedHandleType,
        onChangeContours,
        onCommitHistory,
        showCanvasToast: vi.fn(),
        smoothStrength: 'standard',
        smoothPreserveCorners: false,
        penStrokeWidth: 28,
        penCapStyle: 'round',
        activeBrushPathRef: domRef,
        activeBrushSvgDRef: strRef,
        activeEraserPathRef: domRef,
        activeEraserSvgDRef: strRef,
        brushStrokePointsRef: arrRef,
      });
      return null;
    }

    act(() => {
      root.render(<Harness />);
    });

    act(() => {
      api.handleMergeSelectedContours();
    });

    expect(onCommitHistory).toHaveBeenCalledTimes(1);
    expect(onChangeContours).toHaveBeenCalledWith(expect.any(Array), { skipHistory: true });
    expect(setSelectedNodeId).toHaveBeenCalledWith(null);
    expect(setSelectedHandleType).toHaveBeenCalledWith(null);
    expect(contoursRef.current).toBe(onChangeContours.mock.calls[0][0]);

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('useCanvasNativeGestures suppresses duplicate window pointerup when handledNativePointerEventsRef already marks the event', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const canvasHost = document.createElement('div');
    container.appendChild(canvasHost);

    const onWindowPointerEnd = vi.fn();
    const onWindowPointerCancel = vi.fn();
    const handledNativePointerEventsRef = { current: new WeakSet<Event>() };

    function Harness() {
      const containerRef = React.useRef<HTMLDivElement | null>(canvasHost);
      const canvasGroupRef = React.useRef<SVGGElement | null>(null);
      const isAnyModalOpenRef = React.useRef(false);
      const toolModeRef = React.useRef<ToolMode>('brush');
      const brushWidthRef = React.useRef(28);
      const eraserSizeRef = React.useRef(20);
      const onChangeBrushWidthRef = React.useRef(undefined);
      const onChangeTraceSettingsRef = React.useRef(undefined);
      const zoomRef = React.useRef(1);
      const panRef = React.useRef({ x: 0, y: 0 });
      const isErasingRef = React.useRef(false);
      const touchPointersRef = React.useRef(new Map());
      const pointerTypesRef = React.useRef(new Map());
      const isTwoFingerGestureRef = React.useRef(false);
      const twoFingerCooldownUntilRef = React.useRef(0);
      const isPenDrawingRef = React.useRef(false);
      const lastPenActiveTimeRef = React.useRef(0);
      const onWindowPointerEndRef = React.useRef(onWindowPointerEnd);
      const onWindowPointerCancelRef = React.useRef(onWindowPointerCancel);

      useCanvasNativeGestures({
        containerRef,
        canvasGroupRef,
        getContainerRectFast: () => ({ left: 0, top: 0, width: 500, height: 500 }),
        upm: 1000,
        isAnyModalOpenRef,
        toolModeRef,
        brushWidthRef,
        eraserSizeRef,
        onChangeBrushWidthRef,
        onChangeTraceSettingsRef,
        setEraserSize: vi.fn(),
        setZoom: vi.fn(),
        setPan: vi.fn(),
        zoomRef,
        panRef,
        clampPan: (p) => p,
        showCanvasToast: vi.fn(),
        setTouchLoupeState: vi.fn(),
        isErasingRef,
        resetEraserVisuals: vi.fn(),
        touchPointersRef,
        pointerTypesRef,
        isTwoFingerGestureRef,
        twoFingerCooldownUntilRef,
        isPenDrawingRef,
        lastPenActiveTimeRef,
        onWindowPointerEndRef,
        onWindowPointerCancelRef,
        handledNativePointerEventsRef,
      });
      return null;
    }

    act(() => {
      root.render(<Harness />);
    });

    // Event already handled by SVG onPointerUp must not re-fire window end fallback
    const handledEv = new Event('pointerup') as PointerEvent;
    Object.defineProperty(handledEv, 'pointerType', { value: 'mouse' });
    Object.defineProperty(handledEv, 'pointerId', { value: 1 });
    handledNativePointerEventsRef.current.add(handledEv);
    act(() => {
      window.dispatchEvent(handledEv);
    });
    expect(onWindowPointerEnd).not.toHaveBeenCalled();

    // Unhandled window pointerup still fires fallback end
    const unhandledUp = new Event('pointerup') as PointerEvent;
    Object.defineProperty(unhandledUp, 'pointerType', { value: 'mouse' });
    Object.defineProperty(unhandledUp, 'pointerId', { value: 2 });
    act(() => {
      window.dispatchEvent(unhandledUp);
    });
    expect(onWindowPointerEnd).toHaveBeenCalledTimes(1);

    // Unhandled window pointercancel routes to cancel callback instead of finalizing
    const unhandledCancel = new Event('pointercancel') as PointerEvent;
    Object.defineProperty(unhandledCancel, 'pointerType', { value: 'mouse' });
    Object.defineProperty(unhandledCancel, 'pointerId', { value: 3 });
    act(() => {
      window.dispatchEvent(unhandledCancel);
    });
    expect(onWindowPointerCancel).toHaveBeenCalledTimes(1);
    expect(onWindowPointerEnd).toHaveBeenCalledTimes(1);

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('InteractiveContourHitLayer and BezierNodeControlsLayer omit invisible hit elements during non-interactive drawing tools', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const contour: PathContour = {
      id: 'c1',
      closed: true,
      nodes: [
        {
          id: 'n1',
          x: 100,
          y: 100,
          type: 'smooth',
          handleIn: { x: 80, y: 100 },
          handleOut: { x: 120, y: 100 },
        },
        { id: 'n2', x: 200, y: 100, type: 'corner' },
        { id: 'n3', x: 200, y: 200, type: 'corner' },
      ],
    };
    const svgMap = new Map([['c1', 'M 100 100 L 200 100 L 200 200 Z']]);

    act(() => {
      root.render(
        <svg>
          <InteractiveContourHitLayer
            contours={[contour]}
            selectedContourIds={[]}
            contourSvgMap={svgMap}
            selectionColor="#10b981"
            toolMode="brush"
            screenToCanvas={(x, y) => ({ x, y })}
            onChangeContours={vi.fn()}
            setSelectedContourId={vi.fn()}
            setSelectedContourIds={vi.fn()}
            setSelectedNodeId={vi.fn()}
            setSelectedHandleType={vi.fn()}
            nodeDragSessionRef={{ current: null }}
            showCanvasToast={vi.fn()}
            handleTransformPointerDown={vi.fn()}
          />
          <BezierNodeControlsLayer
            showNodes={true}
            contours={[contour]}
            contourSvgMap={svgMap}
            toolMode="brush"
            eraserMode="stroke"
            eraserSize={20}
            selectedContourId="c1"
            selectedContourIds={['c1']}
            selectedNodeId={null}
            nodeStyle="clean"
            isLight={true}
            startNodeOrHandleDrag={vi.fn()}
            handleToggleNodeType={vi.fn()}
          />
        </svg>
      );
    });

    expect(container.querySelectorAll('path[stroke="transparent"]')).toHaveLength(0);
    expect(container.querySelectorAll('circle[fill="transparent"]')).toHaveLength(0);

    // Switching back to node tool restores interactive hit circles and hit path
    act(() => {
      root.render(
        <svg>
          <InteractiveContourHitLayer
            contours={[contour]}
            selectedContourIds={['c1']}
            contourSvgMap={svgMap}
            selectionColor="#10b981"
            toolMode="node"
            screenToCanvas={(x, y) => ({ x, y })}
            onChangeContours={vi.fn()}
            setSelectedContourId={vi.fn()}
            setSelectedContourIds={vi.fn()}
            setSelectedNodeId={vi.fn()}
            setSelectedHandleType={vi.fn()}
            nodeDragSessionRef={{ current: null }}
            showCanvasToast={vi.fn()}
            handleTransformPointerDown={vi.fn()}
          />
          <BezierNodeControlsLayer
            showNodes={true}
            contours={[contour]}
            contourSvgMap={svgMap}
            toolMode="node"
            eraserMode="stroke"
            eraserSize={20}
            selectedContourId="c1"
            selectedContourIds={['c1']}
            selectedNodeId={null}
            nodeStyle="clean"
            isLight={true}
            startNodeOrHandleDrag={vi.fn()}
            handleToggleNodeType={vi.fn()}
          />
        </svg>
      );
    });

    expect(container.querySelectorAll('path[stroke="transparent"]')).toHaveLength(1);
    expect(container.querySelectorAll('circle[fill="transparent"]').length).toBeGreaterThan(0);

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('useNodeEditing and useTransformSession coalesce multiple same-frame pointermoves and flush latest coordinates on rAF/end', () => {
    const origRaf = window.requestAnimationFrame;
    const origCancelRaf = window.cancelAnimationFrame;
    const rafQueue: Array<{ id: number; cb: FrameRequestCallback }> = [];
    let nextRafId = 1;
    window.requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
      const id = nextRafId++;
      rafQueue.push({ id, cb });
      return id;
    });
    window.cancelAnimationFrame = vi.fn((id: number) => {
      const idx = rafQueue.findIndex((item) => item.id === id);
      if (idx !== -1) rafQueue.splice(idx, 1);
    });

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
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
      const onChangeContours = vi.fn((next: PathContour[]) => {
        contoursRef.current = next;
      });
      const onCommitHistory = vi.fn();
      let nodeApi!: ReturnType<typeof useNodeEditing>;
      let transformApi!: ReturnType<typeof useTransformSession>;

      function Harness() {
        nodeApi = useNodeEditing({
          toolMode: 'node',
          zoom: 1,
          contours: [rect],
          contoursRef,
          onChangeContours,
          onCommitHistory,
          screenToCanvas: (x, y) => ({ x, y }),
          gridSettings: {
            showGrid: false,
            gridSize: 50,
            snapToGrid: false,
            snapToGuides: false,
            showMetrics: false,
          },
          snapMetrics: {
            lsb: 50,
            advanceWidth: 1000,
            baseline: 800,
            ascender: 800,
            capHeight: 700,
            xHeight: 500,
            descender: 1000,
          },
          customGuidelines: [],
          showCanvasToast: vi.fn(),
        });
        transformApi = useTransformSession({
          contours: [rect],
          contoursRef,
          selectedContourIds: ['c1'],
          screenToCanvas: (x, y) => ({ x, y }),
          onChangeContours,
          onCommitHistory,
          gridSettings: {
            showGrid: false,
            gridSize: 50,
            snapToGrid: false,
            snapToGuides: false,
            showMetrics: false,
          },
          snapMetrics: {
            lsb: 50,
            advanceWidth: 1000,
            baseline: 800,
            ascender: 800,
            capHeight: 700,
            xHeight: 500,
            descender: 1000,
          },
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
        clientX: 100,
        clientY: 100,
        pointerId: 1,
        stopPropagation: vi.fn(),
        currentTarget: { setPointerCapture: vi.fn() },
      } as unknown as React.PointerEvent;
      const moveEv = {
        pointerType: 'mouse',
        buttons: 1,
        pointerId: 1,
        altKey: true,
        shiftKey: false,
      } as unknown as React.PointerEvent<SVGSVGElement>;

      // 3 same-frame node moves should schedule only 1 rAF and commit the final (3rd) coordinate
      act(() => {
        nodeApi.startNodeOrHandleDrag(downEv, rect, rect.nodes[0], 'node');
        nodeApi.handleNodeDragMove(moveEv, { x: 110, y: 100 });
        nodeApi.handleNodeDragMove(moveEv, { x: 125, y: 100 });
        nodeApi.handleNodeDragMove(moveEv, { x: 160, y: 140 });
      });
      expect(rafQueue).toHaveLength(1);
      expect(onChangeContours).not.toHaveBeenCalled();

      act(() => {
        const frame = rafQueue.shift()!;
        frame.cb(16);
      });
      expect(onChangeContours).toHaveBeenCalledTimes(1);
      expect(contoursRef.current[0].nodes[0].x).toBe(160);
      expect(contoursRef.current[0].nodes[0].y).toBe(140);

      // Additional coalesced move immediately followed by pointerup flushes final position synchronously
      act(() => {
        nodeApi.handleNodeDragMove(moveEv, { x: 175, y: 155 });
        nodeApi.handleNodeDragMove(moveEv, { x: 185, y: 165 });
        nodeApi.handleNodeDragEnd();
      });
      expect(contoursRef.current[0].nodes[0].x).toBe(185);
      expect(contoursRef.current[0].nodes[0].y).toBe(165);

      // Same-frame transform move coalescing + pointerup flush
      onChangeContours.mockClear();
      contoursRef.current = [rect];
      act(() => {
        transformApi.handleTransformPointerDown(downEv, 'move', ['c1']);
        transformApi.handleTransformPointerMove({ x: 110, y: 100 }, moveEv);
        transformApi.handleTransformPointerMove({ x: 125, y: 115 }, moveEv);
        transformApi.handleTransformPointerMove({ x: 150, y: 130 }, moveEv);
      });
      expect(rafQueue).toHaveLength(1);
      act(() => {
        transformApi.handleTransformPointerUp();
      });
      expect(onChangeContours).toHaveBeenCalledTimes(1);
      expect(contoursRef.current[0].nodes[0].x).toBe(150);
      expect(contoursRef.current[0].nodes[0].y).toBe(130);
    } finally {
      window.requestAnimationFrame = origRaf;
      window.cancelAnimationFrame = origCancelRaf;
      act(() => {
        root.unmount();
      });
      container.remove();
    }
  });

  it('batches cut-mode eraser SVG preview DOM updates to once per frame while preserving all cut points', () => {
    const origRaf = window.requestAnimationFrame;
    const origCancelRaf = window.cancelAnimationFrame;
    const rafQueue: Array<{ id: number; cb: FrameRequestCallback }> = [];
    let nextRafId = 1;
    window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      const id = nextRafId++;
      rafQueue.push({ id, cb });
      return id;
    }) as typeof window.requestAnimationFrame;
    window.cancelAnimationFrame = ((id: number) => {
      const idx = rafQueue.findIndex((item) => item.id === id);
      if (idx !== -1) rafQueue.splice(idx, 1);
    }) as typeof window.cancelAnimationFrame;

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
    const setAttrSpy = vi.fn();
    let eraserApi!: ReturnType<typeof useCanvasEraser>;

    function Harness() {
      eraserApi = useCanvasEraser({
        toolMode: 'eraser',
        contours: contoursRef.current,
        contoursRef,
        onChangeContours: (next) => {
          contoursRef.current = next;
        },
        onCommitHistory: vi.fn(),
        onUndo: vi.fn(),
        showCanvasToast: vi.fn(),
        selectedContourIds: [],
        selectedContourId: null,
        selectedNodeId: null,
        setSelectedContourIds: vi.fn(),
        setSelectedContourId: vi.fn(),
        setSelectedNodeId: vi.fn(),
      });
      return null;
    }

    try {
      act(() => {
        root.render(<Harness />);
      });
      eraserApi.activeEraserPathRef.current = {
        setAttribute: setAttrSpy,
      } as unknown as SVGPathElement;

      act(() => {
        eraserApi.setEraserMode('cut');
      });

      const downEv = {
        pointerType: 'mouse',
        pointerId: 1,
        button: 0,
        buttons: 1,
        shiftKey: false,
        currentTarget: {},
      } as unknown as React.PointerEvent<SVGSVGElement>;

      act(() => {
        eraserApi.handleEraserPointerDown({ x: 150, y: 80 }, downEv);
      });
      setAttrSpy.mockClear();

      // Leading move writes DOM synchronously; burst moves before next rAF coalesce
      act(() => {
        eraserApi.handleEraserPointerMove({ x: 150, y: 110 }, downEv);
        eraserApi.handleEraserPointerMove({ x: 150, y: 150 }, downEv);
        eraserApi.handleEraserPointerMove({ x: 150, y: 220 }, downEv);
      });
      expect(setAttrSpy).toHaveBeenCalledTimes(1);
      expect(rafQueue).toHaveLength(1);
      expect(eraserApi.eraserStrokePointsRef.current).toHaveLength(4);

      act(() => {
        const frame = rafQueue.shift()!;
        frame.cb(16);
      });
      expect(setAttrSpy).toHaveBeenCalledTimes(2);
      expect(setAttrSpy).toHaveBeenLastCalledWith('d', 'M 150 80 L 150 110 L 150 150 L 150 220');

      act(() => {
        eraserApi.handleEraserPointerUp(downEv);
      });
      expect(contoursRef.current.length).toBe(2);
    } finally {
      window.requestAnimationFrame = origRaf;
      window.cancelAnimationFrame = origCancelRaf;
      act(() => {
        root.unmount();
      });
      container.remove();
    }
  });

  it('AnchorsLayer commits moved anchor cleanly on pointerup and cancels active drag if hidden or switched', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const onChangeAnchors = vi.fn();
    const onCommitHistory = vi.fn();
    const anchors = [{ id: 'a1', name: 'top', x: 100, y: 200, role: 'base' as const }];

    act(() => {
      root.render(
        <svg>
          <AnchorsLayer
            anchors={anchors}
            showAnchors={true}
            isLight={true}
            screenToCanvas={(x, y) => ({ x, y })}
            onChangeAnchors={onChangeAnchors}
            onCommitHistory={onCommitHistory}
          />
        </svg>
      );
    });

    const anchorGroup = container.querySelector('#glyph-anchors-layer > g') as SVGGElement;
    expect(anchorGroup).not.toBeNull();

    const downEv = new Event('pointerdown', { bubbles: true }) as unknown as PointerEvent;
    Object.defineProperty(downEv, 'pointerType', { value: 'mouse' });
    Object.defineProperty(downEv, 'button', { value: 0 });
    Object.defineProperty(downEv, 'pointerId', { value: 1 });
    Object.defineProperty(downEv, 'clientX', { value: 100 });
    Object.defineProperty(downEv, 'clientY', { value: 200 });
    act(() => {
      anchorGroup.dispatchEvent(downEv);
    });

    const moveEv = new Event('pointermove') as unknown as PointerEvent;
    Object.defineProperty(moveEv, 'pointerId', { value: 1 });
    Object.defineProperty(moveEv, 'clientX', { value: 130 });
    Object.defineProperty(moveEv, 'clientY', { value: 215 });
    act(() => {
      window.dispatchEvent(moveEv);
    });
    expect(onCommitHistory).toHaveBeenCalledTimes(1);

    const upEv = new Event('pointerup') as unknown as PointerEvent;
    Object.defineProperty(upEv, 'pointerId', { value: 1 });
    act(() => {
      window.dispatchEvent(upEv);
    });
    expect(onChangeAnchors).toHaveBeenCalledWith(
      [{ id: 'a1', name: 'top', x: 130, y: 215, role: 'base' }],
      { skipHistory: true }
    );

    // Start second drag then hide anchors (glyph switch / toggle off) -> active session cancels without leaking commit
    onChangeAnchors.mockClear();
    act(() => {
      anchorGroup.dispatchEvent(downEv);
      window.dispatchEvent(moveEv);
    });
    act(() => {
      root.render(
        <svg>
          <AnchorsLayer
            anchors={anchors}
            showAnchors={false}
            isLight={true}
            screenToCanvas={(x, y) => ({ x, y })}
            onChangeAnchors={onChangeAnchors}
            onCommitHistory={onCommitHistory}
          />
        </svg>
      );
    });
    act(() => {
      window.dispatchEvent(upEv);
    });
    expect(onChangeAnchors).not.toHaveBeenCalled();

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('useCanvasEraser preserves surviving multi-contour and multi-node selection when erasing a third contour', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const c1: PathContour = {
      id: 'c1',
      closed: true,
      nodes: [
        { id: 'c1n1', x: 100, y: 100, type: 'corner' },
        { id: 'c1n2', x: 150, y: 100, type: 'corner' },
        { id: 'c1n3', x: 150, y: 150, type: 'corner' },
      ],
    };
    const c2: PathContour = {
      id: 'c2',
      closed: true,
      nodes: [
        { id: 'c2n1', x: 300, y: 100, type: 'corner' },
        { id: 'c2n2', x: 350, y: 100, type: 'corner' },
        { id: 'c2n3', x: 350, y: 150, type: 'corner' },
      ],
    };
    const c3: PathContour = {
      id: 'c3',
      closed: true,
      nodes: [
        { id: 'c3n1', x: 500, y: 500, type: 'corner' },
        { id: 'c3n2', x: 550, y: 500, type: 'corner' },
        { id: 'c3n3', x: 550, y: 550, type: 'corner' },
      ],
    };

    let selectedContourIdsState = ['c1', 'c2', 'c3'];
    let selectedNodeIdsState = ['c1n1', 'c2n1', 'c3n1'];
    const contoursRef = { current: [c1, c2, c3] } as React.MutableRefObject<PathContour[]>;
    let eraserApi!: ReturnType<typeof useCanvasEraser>;

    function Harness() {
      const [selectedContourIds, setSelectedContourIds] = React.useState(selectedContourIdsState);
      const [selectedNodeIds, setSelectedNodeIds] = React.useState(selectedNodeIdsState);
      selectedContourIdsState = selectedContourIds;
      selectedNodeIdsState = selectedNodeIds;
      const setSelectedContourId = React.useCallback((idOrUpdater: React.SetStateAction<string | null>) => {
        setSelectedContourIds((prev) => {
          const cur = prev[0] ?? null;
          const next = typeof idOrUpdater === 'function' ? idOrUpdater(cur) : idOrUpdater;
          return next ? [next] : [];
        });
      }, []);
      const setSelectedNodeId = React.useCallback((idOrUpdater: React.SetStateAction<string | null>) => {
        setSelectedNodeIds((prev) => {
          const cur = prev[prev.length - 1] ?? null;
          const next = typeof idOrUpdater === 'function' ? idOrUpdater(cur) : idOrUpdater;
          return next ? [next] : [];
        });
      }, []);
      eraserApi = useCanvasEraser({
        toolMode: 'eraser',
        contours: contoursRef.current,
        contoursRef,
        onChangeContours: (next) => {
          contoursRef.current = next;
        },
        onCommitHistory: vi.fn(),
        showCanvasToast: vi.fn(),
        selectedContourIds,
        selectedContourId: selectedContourIds[0] ?? null,
        selectedNodeIds,
        selectedNodeId: selectedNodeIds[selectedNodeIds.length - 1] ?? null,
        setSelectedContourIds,
        setSelectedContourId,
        setSelectedNodeIds,
        setSelectedNodeId,
      });
      return null;
    }

    act(() => {
      root.render(<Harness />);
    });
    const downEv = {
      pointerType: 'mouse',
      pointerId: 1,
      button: 0,
      buttons: 1,
      currentTarget: {},
    } as unknown as React.PointerEvent<SVGSVGElement>;

    act(() => {
      eraserApi.handleEraserPointerDown({ x: 525, y: 525 }, downEv);
      eraserApi.handleEraserPointerUp(downEv);
    });

    expect(selectedContourIdsState).toEqual(['c1', 'c2']);
    expect(selectedNodeIdsState).toEqual(['c1n1', 'c2n1']);

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});

