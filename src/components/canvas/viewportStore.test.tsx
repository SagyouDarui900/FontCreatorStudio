// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import {
  clearLiveViewport,
  getLiveViewport,
  setLiveViewport,
  setLiveRulerViewport,
  useLiveViewport,
  useLiveViewportZoom,
  useLiveRulerViewport,
  INITIAL_LIVE_ZOOM,
  INITIAL_LIVE_PAN,
} from './viewportStore';
import { BezierNodeControlsLayer, quantizeInverseZoom } from './BezierNodeControlsLayer';
import {
  BezierNodeCanvasOverlay,
  HIGH_DENSITY_NODE_THRESHOLD,
  countVisibleBezierNodes,
} from './BezierNodeCanvasOverlay';
import { InteractiveContourHitLayer } from './InteractiveContourHitLayer';
import {
  beginGpuSvgGestureTransform,
  commitGpuSvgGestureTransform,
  GpuSvgTransformState,
} from './hooks/gpuSvgTransform';
import type { PathContour } from '../../types';

function renderZoomCounters(container: HTMLDivElement) {
  const root = createRoot(container);
  let zoomRenderCount = 0;
  let fullRenderCount = 0;
  const ZoomCounter = () => {
    zoomRenderCount++;
    useLiveViewportZoom();
    return null;
  };
  const FullCounter = () => {
    fullRenderCount++;
    useLiveViewport();
    return null;
  };
  act(() => {
    root.render(
      <svg>
        <ZoomCounter />
        <FullCounter />
      </svg>
    );
  });
  return {
    root,
    getZoomRenders: () => zoomRenderCount,
    getFullRenders: () => fullRenderCount,
  };
}

describe('viewportStore zoom notification throttling', () => {
  it('does not notify zoom listeners for zoom changes below 0.2% but keeps the latest value', () => {
    clearLiveViewport();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const { root, getZoomRenders, getFullRenders } = renderZoomCounters(container);

    act(() => {
      setLiveViewport(1, { x: 0, y: 0 });
    });
    const afterFirst = getZoomRenders();
    expect(afterFirst).toBeGreaterThan(0);

    // 0.1% zoom change: zoom listeners stay quiet, full listeners still fire.
    act(() => {
      setLiveViewport(1.001, { x: 0, y: 0 });
    });
    expect(getZoomRenders()).toBe(afterFirst);
    expect(getFullRenders()).toBeGreaterThan(0);
    // The stored value is always the latest one, so the next React render
    // (e.g. the zoom commit) reads the exact zoom.
    expect(getLiveViewport()?.zoom).toBe(1.001);

    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    container.remove();
  });

  it('notifies zoom listeners once the cumulative change reaches 0.2%', () => {
    clearLiveViewport();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const { root, getZoomRenders } = renderZoomCounters(container);

    act(() => {
      setLiveViewport(1, { x: 0, y: 0 });
    });
    const baseline = getZoomRenders();

    act(() => {
      setLiveViewport(1.001, { x: 0, y: 0 });
    });
    expect(getZoomRenders()).toBe(baseline);

    // Another 0.1% step reaches 0.2% from the last notified zoom.
    act(() => {
      setLiveViewport(1.002, { x: 0, y: 0 });
    });
    expect(getZoomRenders()).toBe(baseline + 1);
    expect(getLiveViewport()?.zoom).toBe(1.002);

    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    container.remove();
  });

  it('notifies zoom listeners immediately for a large zoom change', () => {
    clearLiveViewport();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const { root, getZoomRenders } = renderZoomCounters(container);

    act(() => {
      setLiveViewport(0.5, { x: 0, y: 0 });
    });
    const baseline = getZoomRenders();

    act(() => {
      setLiveViewport(2, { x: 10, y: 20 });
    });
    expect(getZoomRenders()).toBe(baseline + 1);

    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    container.remove();
  });

  it('pan-only changes notify full listeners but not zoom listeners', () => {
    clearLiveViewport();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const { root, getZoomRenders, getFullRenders } = renderZoomCounters(container);

    act(() => {
      setLiveViewport(1, { x: 0, y: 0 });
    });
    const zoomBaseline = getZoomRenders();
    const fullBaseline = getFullRenders();

    act(() => {
      setLiveViewport(1, { x: 100, y: 200 });
    });
    expect(getZoomRenders()).toBe(zoomBaseline);
    expect(getFullRenders()).toBe(fullBaseline + 1);

    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    container.remove();
  });

  it('clearLiveViewport resets the throttle baseline', () => {
    clearLiveViewport();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const { root, getZoomRenders } = renderZoomCounters(container);

    act(() => {
      setLiveViewport(1, { x: 0, y: 0 });
    });
    const baseline = getZoomRenders();

    act(() => {
      clearLiveViewport();
    });
    // After a clear, the next set notifies zoom listeners even for a zoom
    // value close to the previous one (the baseline was reset).
    act(() => {
      setLiveViewport(1.001, { x: 0, y: 0 });
    });
    expect(getZoomRenders()).toBeGreaterThan(baseline);

    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    container.remove();
  });
});

describe('viewportStore initial fallback', () => {
  it('falls back to the initial canvas zoom/pan while the store is empty', () => {
    clearLiveViewport();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    let seenZoom = -1;
    let seenViewport: { zoom: number; pan: { x: number; y: number } } | null = null;
    const Reader = () => {
      seenZoom = useLiveViewportZoom();
      seenViewport = useLiveViewport();
      return null;
    };
    act(() => {
      root.render(
        <svg>
          <Reader />
        </svg>
      );
    });
    // The fallback is the canvas's initial React state, so the first paint
    // shows the same zoom/pan as before the zoom prop was removed.
    expect(seenZoom).toBe(INITIAL_LIVE_ZOOM);
    expect(seenViewport).toEqual({ zoom: INITIAL_LIVE_ZOOM, pan: INITIAL_LIVE_PAN });

    // Once the store is synced (e.g. by the initial fit), the hooks read
    // the store value instead of the fallback.
    act(() => {
      setLiveViewport(0.8, { x: 120, y: 90 });
    });
    expect(seenZoom).toBe(0.8);
    expect(seenViewport).toEqual({ zoom: 0.8, pan: { x: 120, y: 90 } });

    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    container.remove();
  });
});

describe('quantizeInverseZoom', () => {
  it('returns 1 for zoom 1 and stays within 1% of the exact inverse', () => {
    expect(quantizeInverseZoom(1)).toBe(1);
    for (const zoom of [0.05, 0.55, 1, 1.5, 2, 8, 32]) {
      const q = quantizeInverseZoom(zoom);
      expect(Math.abs(q / (1 / zoom) - 1)).toBeLessThanOrEqual(0.011);
    }
  });

  it('keeps nearby zooms in the same bucket and separates 2% steps', () => {
    expect(quantizeInverseZoom(1.001)).toBe(quantizeInverseZoom(1));
    expect(quantizeInverseZoom(1.02)).not.toBe(quantizeInverseZoom(1));
  });

  it('falls back to 1 for invalid zoom values', () => {
    expect(quantizeInverseZoom(0)).toBe(1);
    expect(quantizeInverseZoom(-2)).toBe(1);
    expect(quantizeInverseZoom(Number.NaN)).toBe(1);
  });
});

describe('viewportStore ruler-only channel', () => {
  it('updates useLiveRulerViewport during pinch without notifying useLiveViewportZoom or useLiveViewport', () => {
    clearLiveViewport();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    let zoomRenders = 0;
    let fullRenders = 0;
    let rulerRenders = 0;
    let seenRulerViewport = { zoom: 0, pan: { x: 0, y: 0 } };

    const Probe = () => {
      zoomRenders++;
      useLiveViewportZoom();
      return null;
    };
    const FullProbe = () => {
      fullRenders++;
      useLiveViewport();
      return null;
    };
    const RulerProbe = () => {
      rulerRenders++;
      seenRulerViewport = useLiveRulerViewport();
      return null;
    };

    act(() => {
      root.render(
        <svg>
          <Probe />
          <FullProbe />
          <RulerProbe />
        </svg>
      );
    });

    act(() => {
      setLiveViewport(1, { x: 10, y: 20 });
    });

    const zoomBeforePinch = zoomRenders;
    const fullBeforePinch = fullRenders;
    const rulerBeforePinch = rulerRenders;

    act(() => {
      setLiveRulerViewport(1.4, { x: 55, y: 65 });
    });

    expect(rulerRenders).toBe(rulerBeforePinch + 1);
    expect(seenRulerViewport).toEqual({ zoom: 1.4, pan: { x: 55, y: 65 } });
    expect(zoomRenders).toBe(zoomBeforePinch);
    expect(fullRenders).toBe(fullBeforePinch);

    // Committing via setLiveViewport clears ruler override and resyncs rulers
    act(() => {
      setLiveViewport(1.5, { x: 70, y: 80 });
    });
    expect(seenRulerViewport).toEqual({ zoom: 1.5, pan: { x: 70, y: 80 } });

    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    container.remove();
  });

  it('updates BezierNodeControlsLayer --bezier-node-scale in O(1) without replacing node DOM elements and renders compact anchor dots', () => {
    clearLiveViewport();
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
        { id: 'n2', x: 200, y: 100, type: 'corner', handleIn: null, handleOut: null },
      ],
    };
    const svgMap = new Map([['c1', 'M 100 100 L 200 100 Z']]);
    const noopDrag = () => {};
    const noopToggle = () => {};

    act(() => {
      setLiveViewport(1, { x: 0, y: 0 });
      root.render(
        <svg>
          <BezierNodeControlsLayer
            showNodes
            contours={[contour]}
            contourSvgMap={svgMap}
            toolMode="node"
            eraserMode="stroke"
            eraserSize={20}
            selectedContourId="c1"
            selectedContourIds={['c1']}
            selectedNodeId="n1"
            selectedNodeIds={['n1']}
            nodeStyle="clean"
            isLight
            startNodeOrHandleDrag={noopDrag}
            handleToggleNodeType={noopToggle}
          />
        </svg>
      );
    });

    const controlsGroup = container.querySelector('.bezier-controls') as SVGGElement | null;
    expect(controlsGroup).not.toBeNull();
    expect(controlsGroup?.style.getPropertyValue('--bezier-node-scale')).toBe('1');

    // Capture a node circle reference before zooming
    const anchorCircles = Array.from(container.querySelectorAll('circle')).filter(
      (el) => el.getAttribute('fill') === '#ef4444'
    );
    expect(anchorCircles.length).toBe(1);
    const selectedAnchorBefore = anchorCircles[0];
    expect(Number(selectedAnchorBefore.getAttribute('r'))).toBeLessThanOrEqual(3.5);

    // Hit targets remain generous (>= 12px radius)
    const hitCircles = Array.from(container.querySelectorAll('circle')).filter(
      (el) => el.getAttribute('fill') === 'transparent'
    );
    expect(hitCircles.some((el) => Number(el.getAttribute('r')) === 14)).toBe(true);
    expect(hitCircles.some((el) => Number(el.getAttribute('r')) === 12)).toBe(true);

    // Zoom changes update CSS scale variable directly without recreating node elements
    act(() => {
      setLiveViewport(2.5, { x: 40, y: 50 });
    });
    const expectedScale = String(quantizeInverseZoom(2.5));
    expect(controlsGroup?.style.getPropertyValue('--bezier-node-scale')).toBe(expectedScale);

    const anchorCirclesAfter = Array.from(container.querySelectorAll('circle')).filter(
      (el) => el.getAttribute('fill') === '#ef4444'
    );
    expect(anchorCirclesAfter[0]).toBe(selectedAnchorBefore);

    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    container.remove();
  });

  it('resyncs BezierNodeControlsLayer --bezier-node-scale after a GPU CSS pinch commits even when final zoom matches last pinch frame', () => {
    clearLiveViewport();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const contour: PathContour = {
      id: 'c1',
      closed: true,
      nodes: [{ id: 'n1', x: 100, y: 100, type: 'smooth', handleIn: null, handleOut: null }],
    };
    const svgMap = new Map([['c1', 'M 100 100 Z']]);

    act(() => {
      setLiveViewport(1, { x: 0, y: 0 });
      root.render(
        <svg>
          <g id="stage-group">
            <BezierNodeControlsLayer
              showNodes
              contours={[contour]}
              contourSvgMap={svgMap}
              toolMode="node"
              eraserMode="stroke"
              eraserSize={20}
              selectedContourId="c1"
              selectedContourIds={['c1']}
              selectedNodeId="n1"
              selectedNodeIds={['n1']}
              nodeStyle="clean"
              isLight
              startNodeOrHandleDrag={() => {}}
              handleToggleNodeType={() => {}}
            />
          </g>
        </svg>
      );
    });

    const g = container.querySelector('#stage-group') as SVGGElement;
    const controlsGroup = container.querySelector('.bezier-controls') as SVGGElement;
    expect(controlsGroup.style.getPropertyValue('--bezier-node-scale')).toBe('1');

    const pinchState: { current: GpuSvgTransformState | null } = { current: null };
    act(() => {
      beginGpuSvgGestureTransform(g, 1, { x: 0, y: 0 }, 800, 600, pinchState);
      // During active GPU gesture, setLiveViewport updates store while DOM scale stays locked.
      setLiveViewport(2.5, { x: -120, y: -90 });
    });
    expect(controlsGroup.style.getPropertyValue('--bezier-node-scale')).toBe('1');

    act(() => {
      commitGpuSvgGestureTransform(g, 2.5, { x: -120, y: -90 }, pinchState);
      // Calling setLiveViewport with the already-recorded zoom/pan must not leave --bezier-node-scale stale.
      setLiveViewport(2.5, { x: -120, y: -90 });
    });
    expect(controlsGroup.style.getPropertyValue('--bezier-node-scale')).toBe(String(quantizeInverseZoom(2.5)));

    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    container.remove();
  });

  it('falls back to selectedNodeId in BezierNodeControlsLayer when selectedNodeIds is empty', () => {
    clearLiveViewport();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const contour: PathContour = {
      id: 'c1',
      closed: true,
      nodes: [
        { id: 'n1', x: 100, y: 100, type: 'smooth', handleIn: null, handleOut: null },
        { id: 'n2', x: 200, y: 100, type: 'corner', handleIn: null, handleOut: null },
      ],
    };
    const svgMap = new Map([['c1', 'M 100 100 L 200 100 Z']]);

    act(() => {
      setLiveViewport(1, { x: 0, y: 0 });
      root.render(
        <svg>
          <BezierNodeControlsLayer
            showNodes
            contours={[contour]}
            contourSvgMap={svgMap}
            toolMode="node"
            eraserMode="stroke"
            eraserSize={20}
            selectedContourId="c1"
            selectedContourIds={['c1']}
            selectedNodeId="n1"
            selectedNodeIds={[]}
            nodeStyle="clean"
            isLight
            startNodeOrHandleDrag={() => {}}
            handleToggleNodeType={() => {}}
          />
        </svg>
      );
    });

    const selectedRings = Array.from(container.querySelectorAll('circle')).filter(
      (el) => el.getAttribute('stroke') === '#ef4444'
    );
    expect(selectedRings.length).toBe(1);

    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    container.remove();
  });

  it('switches BezierNodeControlsLayer to canvas mode when visible nodes exceed threshold and mounts BezierNodeCanvasOverlay', () => {
    clearLiveViewport();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const makeContour = (id: string, count: number): PathContour => ({
      id,
      closed: true,
      nodes: Array.from({ length: count }, (_, idx) => ({
        id: `${id}-n-${idx}`,
        x: 50 + idx * 4,
        y: 100 + (idx % 5) * 10,
        type: 'smooth' as const,
        handleIn: { x: 45 + idx * 4, y: 100 },
        handleOut: { x: 55 + idx * 4, y: 100 },
      })),
    });

    const normalContour = makeContour('c-normal', HIGH_DENSITY_NODE_THRESHOLD);
    const denseContour = makeContour('c-dense', HIGH_DENSITY_NODE_THRESHOLD + 25);
    expect(
      countVisibleBezierNodes([normalContour], {
        showNodes: true,
        toolMode: 'node',
        eraserMode: 'stroke',
        nodeStyle: 'full',
        selectedContourId: 'c-normal',
      })
    ).toBe(HIGH_DENSITY_NODE_THRESHOLD);

    const svgMap = new Map([
      ['c-normal', 'M 50 100 Z'],
      ['c-dense', 'M 50 100 Z'],
    ]);

    act(() => {
      root.render(
        <div style={{ position: 'relative', width: 800, height: 600 }}>
          <svg>
            <BezierNodeControlsLayer
              showNodes
              contours={[normalContour]}
              contourSvgMap={svgMap}
              toolMode="node"
              eraserMode="stroke"
              eraserSize={20}
              selectedContourId="c-normal"
              selectedContourIds={['c-normal']}
              selectedNodeId={null}
              nodeStyle="full"
              isLight
              startNodeOrHandleDrag={() => {}}
              handleToggleNodeType={() => {}}
            />
          </svg>
        </div>
      );
    });

    expect(container.querySelector('.bezier-controls')?.getAttribute('data-render-mode')).toBe('svg');
    expect(container.querySelectorAll('.bezier-controls circle').length).toBeGreaterThan(0);

    // Above threshold: SVG node DOM is omitted and canvas overlay renders
    act(() => {
      root.render(
        <div style={{ position: 'relative', width: 800, height: 600 }}>
          <svg>
            <BezierNodeControlsLayer
              showNodes
              contours={[denseContour]}
              contourSvgMap={svgMap}
              toolMode="node"
              eraserMode="stroke"
              eraserSize={20}
              selectedContourId="c-dense"
              selectedContourIds={['c-dense']}
              selectedNodeId={null}
              nodeStyle="full"
              isLight
              startNodeOrHandleDrag={() => {}}
              handleToggleNodeType={() => {}}
            />
          </svg>
          <BezierNodeCanvasOverlay
            enabled
            width={800}
            height={600}
            zoom={1}
            pan={{ x: 0, y: 0 }}
            contours={[denseContour]}
            toolMode="node"
            eraserMode="stroke"
            eraserSize={20}
            selectedContourId="c-dense"
            selectedContourIds={['c-dense']}
            selectedNodeId={null}
            nodeStyle="full"
            isLight
          />
        </div>
      );
    });

    expect(container.querySelector('.bezier-controls')?.getAttribute('data-render-mode')).toBe('canvas');
    expect(container.querySelectorAll('.bezier-controls circle')).toHaveLength(0);
    expect(container.querySelector('[data-testid="bezier-node-canvas-overlay"]')).not.toBeNull();

    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    container.remove();
  });

  it('routes high-density InteractiveContourHitLayer pointer/double-click through node hit callbacks before stroke insert', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const contour: PathContour = {
      id: 'c1',
      closed: true,
      nodes: [
        { id: 'n1', x: 100, y: 100, type: 'corner' },
        { id: 'n2', x: 200, y: 100, type: 'corner' },
        { id: 'n3', x: 200, y: 200, type: 'corner' },
      ],
    };
    const svgMap = new Map([['c1', 'M 100 100 L 200 100 L 200 200 Z']]);
    let insertCalls = 0;
    let tryDownCalls = 0;
    let tryDblCalls = 0;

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
            onChangeContours={() => {}}
            setSelectedContourId={() => {}}
            setSelectedContourIds={() => {}}
            setSelectedNodeId={() => {}}
            setSelectedHandleType={() => {}}
            nodeDragSessionRef={{ current: null }}
            handleInsertNodeOnContour={() => {
              insertCalls++;
              return true;
            }}
            showCanvasToast={() => {}}
            handleTransformPointerDown={() => {}}
            onTryNodePointerDown={() => {
              tryDownCalls++;
              return true;
            }}
            onTryNodeDoubleClick={() => {
              tryDblCalls++;
              return true;
            }}
          />
        </svg>
      );
    });

    const hitPath = container.querySelector('path[stroke="transparent"]') as SVGPathElement;
    expect(hitPath).not.toBeNull();

    act(() => {
      hitPath.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0, clientX: 100, clientY: 100 }));
      hitPath.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, button: 0, clientX: 100, clientY: 100 }));
    });

    expect(tryDownCalls).toBe(1);
    expect(insertCalls).toBe(0);
    expect(tryDblCalls).toBe(1);

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('redraws BezierNodeCanvasOverlay synchronously on setLiveViewport without a 1-frame rAF delay', () => {
    clearLiveViewport();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const drawCalls: Array<{ x: number; y: number }> = [];
    const mockCtx = {
      setTransform: () => {},
      clearRect: () => {},
      save: () => {},
      restore: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      quadraticCurveTo: () => {},
      closePath: () => {},
      arc: (x: number, y: number) => {
        drawCalls.push({ x, y });
      },
      rect: () => {},
      fill: () => {},
      stroke: () => {},
      setLineDash: () => {},
      globalAlpha: 1,
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
    } as unknown as CanvasRenderingContext2D;

    const origGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function () {
      return mockCtx;
    } as unknown as typeof HTMLCanvasElement.prototype.getContext;

    const contour: PathContour = {
      id: 'c-sync',
      closed: true,
      nodes: [{ id: 'n1', x: 100, y: 100, type: 'smooth', handleIn: null, handleOut: null }],
    };

    try {
      act(() => {
        setLiveViewport(1, { x: 0, y: 0 });
        root.render(
          <BezierNodeCanvasOverlay
            enabled
            width={800}
            height={600}
            zoom={1}
            pan={{ x: 0, y: 0 }}
            contours={[contour]}
            toolMode="node"
            eraserMode="stroke"
            eraserSize={20}
            selectedContourId="c-sync"
            selectedContourIds={['c-sync']}
            selectedNodeId={null}
            nodeStyle="full"
            isLight
          />
        );
      });

      expect(drawCalls.some((p) => p.x === 100 && p.y === 100)).toBe(true);
      drawCalls.length = 0;

      // Updating live viewport inside an existing animation frame must redraw
      // immediately in that same frame instead of deferring to a nested rAF.
      act(() => {
        setLiveViewport(2, { x: 50, y: 25 });
      });
      expect(drawCalls.some((p) => p.x === 250 && p.y === 225)).toBe(true);
    } finally {
      HTMLCanvasElement.prototype.getContext = origGetContext;
      act(() => {
        root.unmount();
      });
      clearLiveViewport();
      container.remove();
    }
  });

  it('caps BezierNodeCanvasOverlay backing store DPR at 2 on 4x mobile displays', () => {
    clearLiveViewport();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    const origDpr = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
    Object.defineProperty(window, 'devicePixelRatio', {
      configurable: true,
      value: 4,
    });

    const mockCtx = {
      setTransform: () => {},
      clearRect: () => {},
      save: () => {},
      restore: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      quadraticCurveTo: () => {},
      closePath: () => {},
      arc: () => {},
      rect: () => {},
      fill: () => {},
      stroke: () => {},
      setLineDash: () => {},
      globalAlpha: 1,
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
    } as unknown as CanvasRenderingContext2D;
    const origGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function () {
      return mockCtx;
    } as unknown as typeof HTMLCanvasElement.prototype.getContext;

    try {
      act(() => {
        root.render(
          <BezierNodeCanvasOverlay
            enabled
            width={400}
            height={300}
            zoom={1}
            pan={{ x: 0, y: 0 }}
            contours={[]}
            toolMode="node"
            eraserMode="stroke"
            eraserSize={20}
            selectedContourId={null}
            selectedNodeId={null}
            nodeStyle="clean"
            isLight
          />
        );
      });

      const canvas = container.querySelector('canvas[data-testid="bezier-node-canvas-overlay"]') as HTMLCanvasElement | null;
      expect(canvas).not.toBeNull();
      expect(canvas!.width).toBe(800);
      expect(canvas!.height).toBe(600);
    } finally {
      HTMLCanvasElement.prototype.getContext = origGetContext;
      if (origDpr) {
        Object.defineProperty(window, 'devicePixelRatio', origDpr);
      } else {
        delete (window as unknown as { devicePixelRatio?: number }).devicePixelRatio;
      }
      act(() => {
        root.unmount();
      });
      clearLiveViewport();
      container.remove();
    }
  });
});
