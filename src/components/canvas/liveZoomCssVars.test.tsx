// @vitest-environment jsdom
import React, { Profiler } from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import {
  clearLiveViewport,
  setLiveViewport,
  useLiveViewportZoom,
  useLiveZoomCssVars,
  LIVE_INV_ZOOM_CSS_VAR,
  LIVE_ZOOM_CSS_VAR,
  INITIAL_LIVE_ZOOM,
} from './viewportStore';
import { ActivePenPreviewLayer } from './ActivePenPreviewLayer';
import { CanvasBackgroundLayer } from './CanvasBackgroundLayer';
import { JapaneseGuidesLayer } from './JapaneseGuidesLayer';
import { MetricsGuidesLayer } from './MetricsGuidesLayer';
import { RulerMeasurementLayer } from './RulerMeasurementLayer';
import { InteractiveContourHitLayer } from './InteractiveContourHitLayer';
import { TraceReferenceLayer } from './TraceReferenceLayer';
import { CursorReticleOverlay } from './overlays/CursorReticleOverlay';
import { SmartSnapGuidesLayer } from './SmartSnapGuidesLayer';
import { CustomGuidelinesLayer } from './CustomGuidelinesLayer';
import { AnchorsLayer } from './AnchorsLayer';
import { TransformBoundingBoxLayer } from './TransformBoundingBoxLayer';
import type { GridSettings, PathContour } from '../../types';

const LIVE_INV_ZOOM = 'var(--fcs-live-inv-zoom, 1)';
const LIVE_ZOOM = 'var(--fcs-live-zoom, 1)';

// A control subscriber outside the Profiler proves the zoom notification
// actually fired; the Profiler around the layer proves the layer itself
// did not re-render for it.
function renderLayerWithProfiler(children: React.ReactNode) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  let layerUpdates = 0;
  let controlRenders = 0;
  const Control = () => {
    controlRenders++;
    useLiveViewportZoom();
    return null;
  };
  act(() => {
    root.render(
      <svg>
        <Control />
        <Profiler
          id="layer"
          onRender={(_id, phase) => {
            if (phase === 'update') layerUpdates++;
          }}
        >
          {children}
        </Profiler>
      </svg>
    );
  });
  return {
    container,
    root,
    getLayerUpdates: () => layerUpdates,
    getControlRenders: () => controlRenders,
    cleanup: () => {
      act(() => {
        root.unmount();
      });
      clearLiveViewport();
      container.remove();
    },
  };
}

describe('live-zoom CSS variables (perf: zoom gesture re-renders)', () => {
  it('useLiveZoomCssVars writes --fcs-live-zoom/--fcs-live-inv-zoom to the svg and updates them on zoom change', () => {
    clearLiveViewport();
    setLiveViewport(1, { x: 0, y: 0 });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const svgRef = React.createRef<SVGSVGElement>();
    const Probe = () => {
      useLiveZoomCssVars(svgRef);
      return null;
    };
    act(() => {
      root.render(
        <svg ref={svgRef}>
          <Probe />
        </svg>
      );
    });
    const svg = svgRef.current as unknown as SVGSVGElement;
    expect(svg.style.getPropertyValue(LIVE_ZOOM_CSS_VAR)).toBe('1');
    expect(svg.style.getPropertyValue(LIVE_INV_ZOOM_CSS_VAR)).toBe('1');
    act(() => {
      setLiveViewport(2, { x: 0, y: 0 });
    });
    expect(svg.style.getPropertyValue(LIVE_ZOOM_CSS_VAR)).toBe('2');
    expect(svg.style.getPropertyValue(LIVE_INV_ZOOM_CSS_VAR)).toBe('0.5');
    act(() => {
      setLiveViewport(0.25, { x: 0, y: 0 });
    });
    expect(svg.style.getPropertyValue(LIVE_ZOOM_CSS_VAR)).toBe('0.25');
    expect(svg.style.getPropertyValue(LIVE_INV_ZOOM_CSS_VAR)).toBe('4');
    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    container.remove();
  });

  it('CanvasBackgroundLayer fades minor lines with a --fcs-live-zoom calc and does not re-render on zoom change', () => {
    clearLiveViewport();
    setLiveViewport(1, { x: 0, y: 0 });
    const t = renderLayerWithProfiler(
      <CanvasBackgroundLayer isLight={true} showGrid={true} gridSize={10} unitsPerEm={1000} />
    );
    const minor = t.container.querySelector('path[data-grid-tier="minor"]') as SVGPathElement;
    expect(minor).not.toBeNull();
    // The fade is a CSS calc on the live zoom, not a React-computed opacity.
    expect(minor.style.opacity).toContain(LIVE_ZOOM);
    expect(minor.style.opacity).toContain('clamp(0,');
    expect(minor.getAttribute('opacity')).toBeNull();
    // At gridSize 10 the fade reaches 0 when zoom <= 0.25 (2.5px cells):
    // (10 * 0.25 - 2.5) = 0, so the calc evaluates to 0.108 * 0 = 0.
    const fadeAt = (zoom: number) =>
      Math.max(0, Math.min(1, (10 * zoom - 2.5) / 3.5));
    expect(fadeAt(1)).toBe(1);
    expect(fadeAt(0.25)).toBe(0);

    const controlBefore = t.getControlRenders();
    act(() => {
      setLiveViewport(2, { x: 0, y: 0 });
    });
    expect(t.getControlRenders()).toBeGreaterThan(controlBefore);
    expect(t.getLayerUpdates()).toBe(0);
    t.cleanup();
  });

  it('JapaneseGuidesLayer labels and center dots use the live-zoom variable and do not re-render on zoom change', () => {
    clearLiveViewport();
    setLiveViewport(0.5, { x: 0, y: 0 });
    const t = renderLayerWithProfiler(
      <JapaneseGuidesLayer
        guideType="cross"
        verticalGuide="center"
        showBodyFrame={true}
        showKanaFrame={true}
        isLight={true}
        unitsPerEm={1000}
      />
    );
    // Center dots are centered scale groups, not zoom-divided radii.
    const scaleGroups = Array.from(t.container.querySelectorAll('g.fcs-live-scale'));
    expect(scaleGroups.length).toBeGreaterThanOrEqual(1);
    // Labels keep their screen offset/size through calc() on the variable.
    const texts = Array.from(t.container.querySelectorAll('text'));
    const centerLabel = texts.find((el) => (el.textContent || '').includes('X:500'));
    expect(centerLabel).toBeDefined();
    expect(centerLabel!.style.transform).toContain(LIVE_INV_ZOOM);
    expect(centerLabel!.style.fontSize).toContain(LIVE_INV_ZOOM);
    // The label anchor group keeps the fixed canvas translate only.
    expect(centerLabel!.parentElement?.getAttribute('transform')).toBe('translate(500, 1000)');

    const controlBefore = t.getControlRenders();
    act(() => {
      setLiveViewport(2, { x: 0, y: 0 });
    });
    expect(t.getControlRenders()).toBeGreaterThan(controlBefore);
    expect(t.getLayerUpdates()).toBe(0);
    t.cleanup();
  });

  it('MetricsGuidesLayer labels and baseline arrow use the live-zoom variable and do not re-render on zoom change', () => {
    clearLiveViewport();
    setLiveViewport(0.5, { x: 0, y: 0 });
    const t = renderLayerWithProfiler(
      <MetricsGuidesLayer showMetrics={true} lsb={50} advanceWidth={1000} unitsPerEm={1000} />
    );
    const texts = Array.from(t.container.querySelectorAll('text'));
    const ascender = texts.find((el) => (el.textContent || '').includes('Ascender'));
    expect(ascender).toBeDefined();
    expect(ascender!.style.transform).toContain(LIVE_INV_ZOOM);
    expect(ascender!.style.fontSize).toContain(LIVE_INV_ZOOM);
    expect(ascender!.parentElement?.getAttribute('transform')).toBe('translate(1000, 0)');
    const arrow = t.container.querySelector('polygon') as SVGPolygonElement;
    expect(arrow).not.toBeNull();
    expect(arrow.style.transform).toContain(`scale(${LIVE_INV_ZOOM})`);

    const controlBefore = t.getControlRenders();
    act(() => {
      setLiveViewport(2, { x: 0, y: 0 });
    });
    expect(t.getControlRenders()).toBeGreaterThan(controlBefore);
    expect(t.getLayerUpdates()).toBe(0);
    t.cleanup();
  });

  it('RulerMeasurementLayer keeps screen-constant strokes/labels with the live-zoom variable and does not re-render on zoom change', () => {
    clearLiveViewport();
    setLiveViewport(1, { x: 0, y: 0 });
    const t = renderLayerWithProfiler(
      <RulerMeasurementLayer rulerMeasurement={{ start: { x: 0, y: 0 }, end: { x: 100, y: 0 } }} />
    );
    const texts = Array.from(t.container.querySelectorAll('text'));
    const readout = texts.find((el) => (el.textContent || '').includes('100 unit 0°'));
    expect(readout).toBeDefined();
    // The readout text keeps the fixed 9.5 font size as an attribute; the
    // .fcs-live-scale group around it does the zoom compensation.
    expect(readout!.getAttribute('font-size')).toBe('9.5');
    // The readout badge scales about its own center via .fcs-live-scale.
    expect(readout!.closest('g.fcs-live-scale')).not.toBeNull();
    const deltaX = texts.find((el) => (el.textContent || '').includes('ΔX'));
    expect(deltaX).toBeDefined();
    expect(deltaX!.style.transform).toContain(LIVE_INV_ZOOM);
    expect(deltaX!.style.fontSize).toContain(LIVE_INV_ZOOM);

    const controlBefore = t.getControlRenders();
    act(() => {
      setLiveViewport(2, { x: 0, y: 0 });
    });
    expect(t.getControlRenders()).toBeGreaterThan(controlBefore);
    expect(t.getLayerUpdates()).toBe(0);
    t.cleanup();
  });

  it('InteractiveContourHitLayer keeps the wide hit stroke in a CSS max() and does not re-render on zoom change', () => {
    clearLiveViewport();
    setLiveViewport(1, { x: 0, y: 0 });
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
    const t = renderLayerWithProfiler(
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
    );
    const paths = Array.from(t.container.querySelectorAll('path'));
    expect(paths.length).toBe(2);
    const hitPath = paths[1];
    expect(hitPath.getAttribute('stroke')).toBe('transparent');
    // max(20px, 22 / zoom) as CSS; at zoom 1 this is 22px, never below 20px.
    expect(hitPath.style.strokeWidth).toContain('max(20px,');
    expect(hitPath.style.strokeWidth).toContain(LIVE_INV_ZOOM);
    expect(hitPath.getAttribute('stroke-width')).toBeNull();

    const controlBefore = t.getControlRenders();
    act(() => {
      setLiveViewport(2, { x: 0, y: 0 });
    });
    expect(t.getControlRenders()).toBeGreaterThan(controlBefore);
    expect(t.getLayerUpdates()).toBe(0);
    t.cleanup();
  });

  it('TraceReferenceLayer handles use .fcs-live-scale groups and do not re-render on zoom change', () => {
    clearLiveViewport();
    setLiveViewport(1, { x: 0, y: 0 });
    const t = renderLayerWithProfiler(
      <TraceReferenceLayer
        traceSettings={{
          enabled: true,
          type: 'char',
          text: 'あ',
          fontFamily: 'sans-serif',
          fontSize: 800,
          opacity: 1,
          scale: 1,
          offsetX: 0,
          offsetY: 0,
        }}
        isLight={true}
        activeChar="あ"
        toolMode="trace_adjust"
        unitsPerEm={1000}
      />
    );
    const handles = Array.from(t.container.querySelectorAll('g[data-trace-handle]'));
    expect(handles.length).toBe(4);
    handles.forEach((handle) => {
      expect(handle.querySelector('g.fcs-live-scale rect')).not.toBeNull();
    });

    const controlBefore = t.getControlRenders();
    act(() => {
      setLiveViewport(2, { x: 0, y: 0 });
    });
    expect(t.getControlRenders()).toBeGreaterThan(controlBefore);
    expect(t.getLayerUpdates()).toBe(0);
    t.cleanup();
  });
});

describe('ActivePenPreviewLayer live zoom without a zoom prop (cause 5)', () => {
  const penContour: PathContour = {
    id: 'pen1',
    closed: false,
    nodes: [
      { id: 'n1', x: 100, y: 100, type: 'corner', handleIn: null, handleOut: null },
      { id: 'n2', x: 300, y: 100, type: 'corner', handleIn: null, handleOut: null },
    ],
  };

  it('sizes the preview strokes from the live zoom and falls back to INITIAL_LIVE_ZOOM before the first sync', () => {
    clearLiveViewport();
    setLiveViewport(4, { x: 0, y: 0 });
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        <svg>
          <ActivePenPreviewLayer
            activePenContour={penContour}
            penSvgPath="M 100 100 L 300 100"
            penStrokeWidth={28}
            penCapStyle="round"
            selectionColor="#0284c7"
          />
        </svg>
      );
    });

    // Outer white stroke is 4 / zoom; at live zoom 4 it is 1.
    const whiteStroke = Array.from(container.querySelectorAll('path')).find(
      (p) => p.getAttribute('stroke') === '#ffffff'
    );
    expect(whiteStroke).toBeDefined();
    expect(Number(whiteStroke!.getAttribute('stroke-width'))).toBeCloseTo(1, 6);

    // With the store cleared, the layer falls back to INITIAL_LIVE_ZOOM
    // instead of needing a zoom prop from the parent.
    act(() => {
      clearLiveViewport();
    });
    const fallbackStroke = Array.from(container.querySelectorAll('path')).find(
      (p) => p.getAttribute('stroke') === '#ffffff'
    );
    expect(Number(fallbackStroke!.getAttribute('stroke-width'))).toBeCloseTo(
      4 / INITIAL_LIVE_ZOOM,
      6
    );

    act(() => {
      root.unmount();
    });
    clearLiveViewport();
    container.remove();
  });
});

  it('CursorReticleOverlay uses live-zoom calc styles and .fcs-live-scale groups and does not re-render on zoom change (B-new-1)', () => {
    clearLiveViewport();
    setLiveViewport(1, { x: 0, y: 0 });
    const drawingReticleRef = React.createRef<SVGGElement>();
    const eraserReticleRef = React.createRef<SVGGElement>();
    const gridSettings = { showCursorCrosshair: true } as GridSettings;
    const t = renderLayerWithProfiler(
      <CursorReticleOverlay
        gridSettings={gridSettings}
        toolMode="select"
        selectionColor="#059669"
        drawingReticleRef={drawingReticleRef}
        eraserReticleRef={eraserReticleRef}
        brushWidth={24}
        eraserMode="stroke"
        eraserSize={36}
      />
    );
    // No zoom-divided attributes remain: stroke widths are calc() on the
    // live-zoom variable and centered shapes sit in scale groups.
    const crosshair = t.container.querySelector('#live-general-crosshair');
    expect(crosshair).not.toBeNull();
    const lines = Array.from(crosshair!.querySelectorAll('line'));
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      expect(line.getAttribute('stroke-width')).toBeNull();
      expect(line.style.strokeWidth).toContain(LIVE_INV_ZOOM);
    }
    const dashed = lines.find((l) => (l.style.strokeDasharray || '').length > 0);
    expect(dashed).toBeDefined();
    expect(dashed!.style.strokeDasharray).toContain(LIVE_INV_ZOOM);
    const scaleGroups = Array.from(crosshair!.querySelectorAll('g.fcs-live-scale'));
    expect(scaleGroups.length).toBe(1);
    const ring = scaleGroups[0].querySelector('circle');
    expect(ring).not.toBeNull();
    expect(ring!.getAttribute('r')).toBe('12');

    const controlBefore = t.getControlRenders();
    act(() => {
      setLiveViewport(2, { x: 0, y: 0 });
    });
    expect(t.getControlRenders()).toBeGreaterThan(controlBefore);
    expect(t.getLayerUpdates()).toBe(0);
    t.cleanup();
  });

  it('CursorReticleOverlay brush reticle keeps tick length and badge offset on the live-zoom variable (B-new-1)', () => {
    clearLiveViewport();
    setLiveViewport(1, { x: 0, y: 0 });
    const drawingReticleRef = React.createRef<SVGGElement>();
    const eraserReticleRef = React.createRef<SVGGElement>();
    const gridSettings = { showCursorCrosshair: true } as GridSettings;
    const t = renderLayerWithProfiler(
      <CursorReticleOverlay
        gridSettings={gridSettings}
        toolMode="brush"
        selectionColor="#059669"
        drawingReticleRef={drawingReticleRef}
        eraserReticleRef={eraserReticleRef}
        brushWidth={24}
        eraserMode="stroke"
        eraserSize={36}
      />
    );
    const reticle = t.container.querySelector('#live-drawing-reticle');
    expect(reticle).not.toBeNull();
    // Brush circle radius stays in font units (brush size); only the
    // stroke width is a live-zoom calc.
    const ring = reticle!.querySelector('circle');
    expect(ring!.getAttribute('r')).toBe('12');
    expect(ring!.style.strokeWidth).toContain(LIVE_INV_ZOOM);
    // Ticks are 10-unit lines in .fcs-live-scale groups (10 screen px).
    const tickGroups = Array.from(reticle!.querySelectorAll('g.fcs-live-scale'));
    expect(tickGroups.length).toBeGreaterThanOrEqual(4);
    const badge = reticle!.querySelector('text');
    expect(badge).not.toBeNull();
    expect(badge!.textContent).toBe('24 unit');
    const badgeOffset = badge!.closest('g[style]') as SVGGElement | null;
    expect(badgeOffset).not.toBeNull();
    expect(badgeOffset!.style.transform).toContain(LIVE_INV_ZOOM);

    const controlBefore = t.getControlRenders();
    act(() => {
      setLiveViewport(0.5, { x: 0, y: 0 });
    });
    expect(t.getControlRenders()).toBeGreaterThan(controlBefore);
    expect(t.getLayerUpdates()).toBe(0);
    t.cleanup();
  });

  it('SmartSnapGuidesLayer, CustomGuidelinesLayer, AnchorsLayer, and idle TransformBoundingBoxLayer do not re-render on live zoom change', () => {
    clearLiveViewport();
    setLiveViewport(1, { x: 0, y: 0 });
    const t = renderLayerWithProfiler(
      <>
        <SmartSnapGuidesLayer
          selectionColor="#0284c7"
          activeSnapGuides={[
            {
              id: 'snap-h',
              type: 'h',
              position: 200,
              targetType: 'baseline',
              targetName: 'Baseline',
              snapPoint: { x: 300, y: 200 },
            },
          ]}
        />
        <CustomGuidelinesLayer
          customGuidelines={[{ id: 'g-v', type: 'v', position: 400 }]}
          interactive={true}
          locked={false}
          onPointerDownGuide={vi.fn()}
          onDoubleClickGuide={vi.fn()}
        />
        <AnchorsLayer
          anchors={[{ id: 'a1', name: 'top', role: 'base', x: 500, y: 120 }]}
          showAnchors={true}
          isLight={true}
          screenToCanvas={(x, y) => ({ x, y })}
        />
        <TransformBoundingBoxLayer
          toolMode="select"
          selectedContourIds={[]}
          selContoursBBox={null}
          selectionColor="#10b981"
          rotateDisplayAngle={null}
          handleTransformPointerDown={vi.fn()}
        />
      </>
    );

    const snapLines = Array.from(t.container.querySelectorAll<SVGLineElement>('.smart-snap-guidelines line'));
    expect(snapLines.length).toBeGreaterThan(0);
    expect(snapLines[0].style.strokeWidth).toContain(LIVE_INV_ZOOM);
    expect(t.container.querySelectorAll('.smart-snap-guidelines g.fcs-live-scale').length).toBeGreaterThanOrEqual(2);

    const guideLines = Array.from(t.container.querySelectorAll<SVGLineElement>('.custom-guidelines-layer line'));
    expect(guideLines.length).toBeGreaterThan(0);
    expect(guideLines[0].style.strokeWidth).toContain(LIVE_INV_ZOOM);
    expect(t.container.querySelectorAll('.custom-guidelines-layer g.fcs-live-scale').length).toBeGreaterThanOrEqual(1);

    expect(t.container.querySelectorAll('#glyph-anchors-layer g.fcs-live-scale').length).toBeGreaterThanOrEqual(2);

    const controlBefore = t.getControlRenders();
    act(() => {
      setLiveViewport(2.5, { x: 0, y: 0 });
    });
    expect(t.getControlRenders()).toBeGreaterThan(controlBefore);
    expect(t.getLayerUpdates()).toBe(0);
    t.cleanup();
  });

