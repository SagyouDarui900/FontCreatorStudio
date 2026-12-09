// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { buildRadicalBrushContour, useRadicalCanvas } from './useRadicalCanvas';
import { useRadicalStudioState } from './hooks/useRadicalStudioState';
import {
  RADICAL_BRUSH_STYLE_OPTIONS,
  RadicalToolSettingsBar,
} from './RadicalToolSettingsBar';
import { buildBrushContour, BrushStrokeConfig } from '../../hooks/useBrushDrawing';
import { strokePointsToOutline, PEN_PRESETS } from '../../utils/path';
import { DEFAULT_PRESSURE_CURVES, DEFAULT_PEN_PRESETS } from '../../utils/presetData';
import {
  CustomPart,
  PathContour,
  StrokePoint,
  ToolMode,
  BrushStyle,
} from '../../types';
import type {
  RadicalStudioBrushSettings,
  RadicalStudioBrushSettingsChangeHandlers,
} from './types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

// A wiggly stroke with varying pressure, so smoothing, pressure curve
// and preset taper all have a visible effect on the outline.
function makeWigglyPoints(): StrokePoint[] {
  const coords: [number, number, number][] = [
    [100, 100, 0.3],
    [130, 88, 0.5],
    [160, 112, 0.8],
    [190, 84, 1.0],
    [220, 108, 0.6],
    [250, 92, 0.4],
    [280, 104, 0.7],
  ];
  return coords.map(([x, y, pressure], i) => ({
    x,
    y,
    pressure,
    time: i * 16,
    pointerType: 'mouse',
  }));
}

// Node coordinates only: outline ids are generated randomly, so the
// full contour objects can never be equal across calls.
function contourShape(c: PathContour) {
  return {
    closed: c.closed,
    nodes: c.nodes.map((n) => [n.x, n.y, n.type]),
  };
}

// A preset that visibly changes the outline: maxWidth clamps the
// half-widths. (Taper lengths had no effect on a short constant
// pressure stroke, so they cannot demonstrate that the preset is
// applied.)
const WIDTH_CLAMP_PRESET = {
  ...DEFAULT_PEN_PRESETS.find((p) => p.brushStyle === 'brush')!,
  maxWidth: 10,
};

describe('H1: radical studio brush uses the main canvas contour builder', () => {
  it('builds the same outline as the main canvas for the same brush settings', () => {
    const pts = makeWigglyPoints();
    const cfg: BrushStrokeConfig = {
      brushWidth: 40,
      brushStyle: 'brush',
      pressureSensitivity: 'high',
      pressureCurve: DEFAULT_PRESSURE_CURVES.soft,
      smoothingIntensity: 20,
      autoSmoothBrush: true,
      smoothStrength: 'strong',
      activePenPreset: WIDTH_CLAMP_PRESET,
    };
    expect(contourShape(buildRadicalBrushContour(pts, cfg))).toEqual(
      contourShape(buildBrushContour(pts, cfg))
    );
  });

  it('no longer uses the old fixed call (smoothing 62, no curve, no preset)', () => {
    const pts = makeWigglyPoints();
    const cfg: BrushStrokeConfig = {
      brushWidth: 40,
      brushStyle: 'brush',
      pressureSensitivity: 'high',
      pressureCurve: DEFAULT_PRESSURE_CURVES.soft,
      smoothingIntensity: 20,
      autoSmoothBrush: true,
      smoothStrength: 'strong',
      activePenPreset: WIDTH_CLAMP_PRESET,
    };
    const oldContour = strokePointsToOutline(pts, 40, 'brush', true, 'high', undefined, 62, {
      density: 'high',
      subdivisionStep: 1.5,
      widthSmoothingPasses: 1,
    });
    expect(contourShape(buildRadicalBrushContour(pts, cfg))).not.toEqual(
      contourShape(oldContour)
    );
  });

  it('smoothing and preset change the studio outline (pixel_dot is no longer smoothed at 62)', () => {
    const pts = makeWigglyPoints();
    const base: BrushStrokeConfig = {
      brushWidth: 40,
      brushStyle: 'pixel_dot',
      pressureSensitivity: 'off',
      smoothingIntensity: 0,
      autoSmoothBrush: false,
    };
    const smoothed: BrushStrokeConfig = { ...base, smoothingIntensity: 100, autoSmoothBrush: true, smoothStrength: 'strong' };
    expect(contourShape(buildRadicalBrushContour(pts, base))).not.toEqual(
      contourShape(buildRadicalBrushContour(pts, smoothed))
    );
    const oldContour = strokePointsToOutline(pts, 40, 'pixel_dot', true, 'off', undefined, 62, {
      density: 'high',
      subdivisionStep: 1.5,
      widthSmoothingPasses: 1,
    });
    expect(contourShape(buildRadicalBrushContour(pts, base))).not.toEqual(
      contourShape(oldContour)
    );
  });
});

function createEmptyPart(): CustomPart {
  return {
    id: 'part-1',
    name: 'テスト部品',
    category: 'other',
    contours: [],
    createdAt: 1000,
    updatedAt: 1000,
  };
}

function makePointerEvent(
  type: string,
  clientX: number,
  clientY: number,
  opts: Partial<{ pointerId: number; pointerType: string; button: number; shiftKey: boolean; altKey: boolean; timeStamp: number }> = {}
): React.PointerEvent<SVGSVGElement> {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  // Fixed timestamps: the outline builder derives speed from point
  // times, so wall-clock timestamps would make identical pointer
  // sequences produce slightly different outlines.
  const timeStamp = opts.timeStamp ?? 1000;
  return {
    type,
    clientX,
    clientY,
    pointerId: opts.pointerId ?? 1,
    pointerType: opts.pointerType ?? 'mouse',
    button: opts.button ?? 0,
    pressure: 0.5,
    timeStamp,
    shiftKey: opts.shiftKey ?? false,
    altKey: opts.altKey ?? false,
    currentTarget: el,
    target: el,
    nativeEvent: {
      pointerType: opts.pointerType ?? 'mouse',
      pressure: 0.5,
      timeStamp,
      clientX,
      clientY,
    },
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  } as unknown as React.PointerEvent<SVGSVGElement>;
}

interface CanvasHarnessProps {
  brushStyle: BrushStyle;
  smoothingIntensity: number;
  autoSmoothBrush: boolean;
  smoothStrength: 'mild' | 'standard' | 'strong';
  activePenPreset?: BrushStrokeConfig['activePenPreset'];
}

function drawWigglyStroke(api: ReturnType<typeof useRadicalCanvas>) {
  act(() => {
    api.handlePointerDown(makePointerEvent('pointerdown', 100, 100, { timeStamp: 1000 }));
    api.handlePointerMove(makePointerEvent('pointermove', 130, 88, { timeStamp: 1016 }));
    api.handlePointerMove(makePointerEvent('pointermove', 160, 112, { timeStamp: 1032 }));
    api.handlePointerMove(makePointerEvent('pointermove', 190, 84, { timeStamp: 1048 }));
    api.handlePointerMove(makePointerEvent('pointermove', 220, 108, { timeStamp: 1064 }));
    api.handlePointerMove(makePointerEvent('pointermove', 250, 92, { timeStamp: 1080 }));
    api.handlePointerMove(makePointerEvent('pointermove', 280, 104, { timeStamp: 1096 }));
    api.handlePointerUp(makePointerEvent('pointerup', 280, 104, { timeStamp: 1096 }));
  });
}

function renderCanvasHarness(props: CanvasHarnessProps) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  let api!: ReturnType<typeof useRadicalCanvas>;
  let latestContours: PathContour[] = [];

  function Harness() {
    const [parts, setParts] = React.useState<CustomPart[]>([createEmptyPart()]);
    const [selectedNodeId, setSelectedNodeId] = React.useState<string | null>(null);
    const [selectedContourId, setSelectedContourId] = React.useState<string | null>(null);
    const [zoom, setZoom] = React.useState(1);
    const [pan, setPan] = React.useState({ x: 0, y: 0 });
    const [activeSnapLines, setActiveSnapLines] = React.useState<{ x: number | null; y: number | null }>({ x: null, y: null });

    api = useRadicalCanvas({
      activePart: parts[0],
      commitPartChange: (contours) => {
        latestContours = contours;
        setParts((prev) => prev.map((p) => ({ ...p, contours })));
      },
      toolMode: 'brush',
      setToolMode: vi.fn(),
      brushStyle: props.brushStyle,
      brushWidth: 40,
      isStraightMode: false,
      // 'off' keeps the pointermove pressure deterministic (1.0), so the
      // same pointer sequence produces the same stroke points.
      pressureSensitivity: 'off',
      smoothingIntensity: props.smoothingIntensity,
      autoSmoothBrush: props.autoSmoothBrush,
      smoothStrength: props.smoothStrength,
      activePenPreset: props.activePenPreset,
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

  return {
    api: () => api,
    committed: () => latestContours,
    cleanup: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

describe('H1: studio brush stroke honors smoothing and preset', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('the same stroke commits a different outline when smoothing changes', () => {
    const flat = renderCanvasHarness({
      brushStyle: 'brush',
      smoothingIntensity: 0,
      autoSmoothBrush: false,
      smoothStrength: 'standard',
    });
    const smooth = renderCanvasHarness({
      brushStyle: 'brush',
      smoothingIntensity: 100,
      autoSmoothBrush: true,
      smoothStrength: 'strong',
    });
    try {
      drawWigglyStroke(flat.api());
      drawWigglyStroke(smooth.api());
      expect(flat.committed()).toHaveLength(1);
      expect(smooth.committed()).toHaveLength(1);
      expect(contourShape(flat.committed()[0])).not.toEqual(
        contourShape(smooth.committed()[0])
      );
    } finally {
      flat.cleanup();
      smooth.cleanup();
    }
  });

  it('the same stroke commits a different outline when a width-clamping preset is active', () => {
    const plain = renderCanvasHarness({
      brushStyle: 'brush',
      smoothingIntensity: 50,
      autoSmoothBrush: true,
      smoothStrength: 'standard',
    });
    const tapered = renderCanvasHarness({
      brushStyle: 'brush',
      smoothingIntensity: 50,
      autoSmoothBrush: true,
      smoothStrength: 'standard',
      activePenPreset: WIDTH_CLAMP_PRESET,
    });
    try {
      drawWigglyStroke(plain.api());
      drawWigglyStroke(tapered.api());
      expect(plain.committed()).toHaveLength(1);
      expect(tapered.committed()).toHaveLength(1);
      expect(contourShape(plain.committed()[0])).not.toEqual(
        contourShape(tapered.committed()[0])
      );
    } finally {
      plain.cleanup();
      tapered.cleanup();
    }
  });

  it('the same stroke commits the same outline twice with the same settings', () => {
    const first = renderCanvasHarness({
      brushStyle: 'brush',
      smoothingIntensity: 50,
      autoSmoothBrush: true,
      smoothStrength: 'standard',
    });
    const second = renderCanvasHarness({
      brushStyle: 'brush',
      smoothingIntensity: 50,
      autoSmoothBrush: true,
      smoothStrength: 'standard',
    });
    try {
      drawWigglyStroke(first.api());
      drawWigglyStroke(second.api());
      expect(first.committed()).toHaveLength(1);
      expect(second.committed()).toHaveLength(1);
      expect(contourShape(first.committed()[0])).toEqual(
        contourShape(second.committed()[0])
      );
    } finally {
      first.cleanup();
      second.cleanup();
    }
  });
});

describe('M1: radical studio shares the main canvas brush settings', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function makeSharedSettings(
    overrides: Partial<RadicalStudioBrushSettings> = {}
  ): RadicalStudioBrushSettings {
    return {
      brushStyle: 'signpen',
      brushWidth: 22,
      pressureSensitivity: 'high',
      pressureCurve: DEFAULT_PRESSURE_CURVES.soft,
      smoothingIntensity: 30,
      autoSmoothBrush: false,
      smoothStrength: 'mild',
      smoothPreserveCorners: false,
      autoUnionBrush: false,
      activePenPreset: null,
      penPresets: [],
      ...overrides,
    };
  }

  function renderStateHarness(
    brushSettings?: RadicalStudioBrushSettings,
    onBrushSettingsChange?: RadicalStudioBrushSettingsChangeHandlers
  ) {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    let api!: ReturnType<typeof useRadicalStudioState>;

    function Harness() {
      api = useRadicalStudioState({
        selectedChar: 'あ',
        brushSettings,
        onBrushSettingsChange,
      });
      return null;
    }

    act(() => {
      root.render(<Harness />);
    });

    return {
      api: () => api,
      cleanup: () => {
        act(() => {
          root.unmount();
        });
        container.remove();
      },
    };
  }

  it('uses the shared settings as its initial values instead of the defaults', () => {
    const harness = renderStateHarness(makeSharedSettings());
    try {
      const api = harness.api();
      expect(api.brushStyle).toBe('signpen');
      expect(api.brushWidth).toBe(22);
      expect(api.pressureSensitivity).toBe('high');
      expect(api.pressureCurve).toBe(DEFAULT_PRESSURE_CURVES.soft);
      expect(api.smoothingIntensity).toBe(30);
      expect(api.autoSmoothBrush).toBe(false);
      expect(api.smoothStrength).toBe('mild');
      expect(api.smoothPreserveCorners).toBe(false);
      expect(api.isAutoUnionMode).toBe(false);
    } finally {
      harness.cleanup();
    }
  });

  it('reports studio brush changes back so the main canvas side sees them', () => {
    const initial = makeSharedSettings();
    let latest = initial;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    let api!: ReturnType<typeof useRadicalStudioState>;

    function Harness() {
      const [shared, setShared] = React.useState(latest);
      latest = shared;
      api = useRadicalStudioState({
        selectedChar: 'あ',
        brushSettings: shared,
        onBrushSettingsChange: {
          onChangeBrushStyle: (style) => setShared((p) => ({ ...p, brushStyle: style })),
          onChangeBrushWidth: (width) => setShared((p) => ({ ...p, brushWidth: width })),
          onChangePressureSensitivity: (s) => setShared((p) => ({ ...p, pressureSensitivity: s })),
          onChangePressureCurve: (c) => setShared((p) => ({ ...p, pressureCurve: c })),
          onChangeSmoothingIntensity: (v) => setShared((p) => ({ ...p, smoothingIntensity: v })),
          onChangeAutoSmoothBrush: (b) => setShared((p) => ({ ...p, autoSmoothBrush: b })),
          onChangeSmoothStrength: (s) => setShared((p) => ({ ...p, smoothStrength: s })),
          onChangeSmoothPreserveCorners: (b) => setShared((p) => ({ ...p, smoothPreserveCorners: b })),
          onChangeAutoUnionBrush: (b) => setShared((p) => ({ ...p, autoUnionBrush: b })),
          onApplyPenPreset: (preset) => setShared((p) => ({ ...p, activePenPreset: preset })),
        },
      });
      return null;
    }

    try {
      act(() => {
        root.render(<Harness />);
      });
      expect(api.brushStyle).toBe('signpen');

      act(() => {
        api.setBrushStyle('sumi');
      });
      expect(latest.brushStyle).toBe('sumi');
      expect(api.brushStyle).toBe('sumi');

      act(() => {
        api.setBrushWidth(48);
      });
      expect(latest.brushWidth).toBe(48);
      expect(api.brushWidth).toBe(48);

      act(() => {
        api.setPressureSensitivity('low');
      });
      expect(latest.pressureSensitivity).toBe('low');

      act(() => {
        api.setIsAutoUnionMode(true);
      });
      expect(latest.autoUnionBrush).toBe(true);
      expect(api.isAutoUnionMode).toBe(true);

      act(() => {
        api.setBrushWidth((w) => w + 2);
      });
      expect(latest.brushWidth).toBe(50);
    } finally {
      act(() => {
        root.unmount();
      });
      container.remove();
    }
  });

  it('falls back to the previous defaults when no shared settings are given', () => {
    const harness = renderStateHarness();
    try {
      const api = harness.api();
      expect(api.brushStyle).toBe('brush');
      expect(api.brushWidth).toBe(36);
      expect(api.pressureSensitivity).toBe('normal');
      expect(api.isAutoUnionMode).toBe(false);

      act(() => {
        api.setBrushStyle('sumi');
      });
      expect(harness.api().brushStyle).toBe('sumi');
    } finally {
      harness.cleanup();
    }
  });
});

describe('M2: radical studio brush style options are real brush styles', () => {
  it('every option is a real BrushStyle known to the main canvas presets', () => {
    const knownIds = new Set(PEN_PRESETS.map((p) => p.id));
    const ids = RADICAL_BRUSH_STYLE_OPTIONS.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(knownIds.has(id)).toBe(true);
    }
  });

  it('does not offer the nonexistent styles mincho, gothic or plain', () => {
    const ids = RADICAL_BRUSH_STYLE_OPTIONS.map((o) => o.id);
    expect(ids).not.toContain('mincho');
    expect(ids).not.toContain('gothic');
    expect(ids).not.toContain('plain');
  });

  it('offers the eight newer styles', () => {
    const ids = RADICAL_BRUSH_STYLE_OPTIONS.map((o) => o.id);
    for (const style of [
      'mincho_nib',
      'reisho_chisel',
      'g_pen',
      'pixel_dot',
      'bristle',
      'reed',
      'round_nib',
      'fine_brush',
    ] as const) {
      expect(ids).toContain(style);
    }
  });

  it('selecting a style changes the drawn outline', () => {
    const pts = makeWigglyPoints();
    const shapeFor = (style: BrushStyle) =>
      contourShape(strokePointsToOutline(pts, 40, style, true, 'normal', undefined, 50));
    const brushShape = shapeFor('brush');
    for (const style of ['mincho_nib', 'pixel_dot', 'g_pen', 'reisho_chisel'] as const) {
      expect(shapeFor(style)).not.toEqual(brushShape);
    }
    // Not every style draws the same line: the option list covers
    // several distinct outlines.
    const shapes = new Set(
      RADICAL_BRUSH_STYLE_OPTIONS.map((o) => JSON.stringify(shapeFor(o.id)))
    );
    expect(shapes.size).toBeGreaterThan(5);
  });

  it('clicking a style pill selects that style', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const setBrushStyle = vi.fn();

    try {
      act(() => {
        root.render(
          <RadicalToolSettingsBar
            toolMode="brush"
            isLight={true}
            brushStyle="brush"
            setBrushStyle={setBrushStyle}
            isAutoUnionMode={false}
            setIsAutoUnionMode={vi.fn()}
            brushWidth={36}
            setBrushWidth={vi.fn()}
            pressureSensitivity="normal"
            setPressureSensitivity={vi.fn()}
            isStraightMode={false}
            setIsStraightMode={vi.fn()}
            showPenShortcutsHelp={false}
            setShowPenShortcutsHelp={vi.fn()}
            eraserMode="stroke"
            setEraserMode={vi.fn()}
            eraserRadius={24}
            setEraserRadius={vi.fn()}
            selectedNodeId={null}
            selectedContourId={null}
            handleToggleSelectedNodeType={vi.fn()}
            handleDeleteSelectedNode={vi.fn()}
            handleDuplicateSelectedContour={vi.fn()}
            handleDeleteSelectedContour={vi.fn()}
            activePart={null}
            handleUnionPart={vi.fn()}
            activePenContour={null}
            isPenNearFirstNode={false}
          />
        );
      });

      const buttons = Array.from(container.querySelectorAll('button'));
      const minchoButton = buttons.find((b) => b.textContent === '明朝筆');
      expect(minchoButton).toBeDefined();
      act(() => {
        minchoButton!.click();
      });
      expect(setBrushStyle).toHaveBeenCalledWith('mincho_nib');

      const pixelButton = buttons.find((b) => b.textContent === 'ピクセル筆');
      expect(pixelButton).toBeDefined();
      act(() => {
        pixelButton!.click();
      });
      expect(setBrushStyle).toHaveBeenCalledWith('pixel_dot');
    } finally {
      act(() => {
        root.unmount();
      });
      container.remove();
    }
  });
});
