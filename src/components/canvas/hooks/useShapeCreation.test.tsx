// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { useShapeCreation } from './useShapeCreation';
import { PathContour, GridSettings, SnapMetrics, CustomGuideline } from '../../../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const gridSettings = {
  showGrid: true,
  gridSize: 100,
  snapToGrid: false,
  snapToGuides: false,
  showMetrics: false,
} as GridSettings;

const snapMetrics = {
  lsb: 0,
  advanceWidth: 1000,
  baseline: 0,
  ascender: 800,
  capHeight: 700,
  xHeight: 500,
  descender: -200,
} as SnapMetrics;

function ShapeHarness({
  store,
  zoom,
  overrides,
}: {
  store: { current: any; created?: PathContour[] };
  zoom: number;
  overrides?: { gridSettings?: GridSettings; customGuidelines?: CustomGuideline[] };
}) {
  const [contours, setContours] = React.useState<PathContour[]>([]);
  const contoursRef = React.useRef<PathContour[]>(contours);
  React.useEffect(() => {
    contoursRef.current = contours;
  });
  const api = useShapeCreation({
    toolMode: 'rect',
    brushWidth: 32,
    zoom,
    contours,
    contoursRef,
    snapMetrics,
    customGuidelines: overrides?.customGuidelines ?? [],
    gridSettings: overrides?.gridSettings ?? gridSettings,
    onChangeContours: (next) => {
      store.created = next as PathContour[];
      setContours(next as PathContour[]);
    },
    onCommitHistory: vi.fn(),
    setActiveSnapGuides: vi.fn(),
    setSelectedContourIds: vi.fn(),
    setSelectedContourId: vi.fn(),
  });
  store.current = api;
  return null;
}

function renderShape(
  zoom: number,
  toolMode: 'rect' | 'line' = 'rect',
  overrides?: { gridSettings?: GridSettings; customGuidelines?: CustomGuideline[]; unitsPerEm?: number }
) {
  const store: { current: any; created?: PathContour[] } = { current: null };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);

  function ModeHarness() {
    const [contours, setContours] = React.useState<PathContour[]>([]);
    const contoursRef = React.useRef<PathContour[]>(contours);
    React.useEffect(() => {
      contoursRef.current = contours;
    });
    const api = useShapeCreation({
      toolMode,
      brushWidth: 24,
      zoom,
      unitsPerEm: overrides?.unitsPerEm,
      contours,
      contoursRef,
      snapMetrics,
      customGuidelines: overrides?.customGuidelines ?? [],
      gridSettings: overrides?.gridSettings ?? gridSettings,
      onChangeContours: (next) => {
        store.created = next as PathContour[];
        setContours(next as PathContour[]);
      },
      onCommitHistory: vi.fn(),
      setActiveSnapGuides: vi.fn(),
      setSelectedContourIds: vi.fn(),
      setSelectedContourId: vi.fn(),
    });
    store.current = api;
    return null;
  }

  act(() => {
    root.render(
      toolMode === 'rect' && overrides?.unitsPerEm === undefined ? (
        <ShapeHarness store={store} zoom={zoom} overrides={overrides} />
      ) : (
        <ModeHarness />
      )
    );
  });
  const cleanup = () => {
    act(() => {
      root.unmount();
    });
    container.remove();
  };
  return { store, cleanup };
}

const bboxWidth = (contours: PathContour[]) => {
  const xs = contours.flatMap((c) => c.nodes.map((n) => n.x));
  return Math.max(...xs) - Math.min(...xs);
};

const bboxHeight = (contours: PathContour[]) => {
  const ys = contours.flatMap((c) => c.nodes.map((n) => n.y));
  return Math.max(...ys) - Math.min(...ys);
};

describe('useShapeCreation (Round 3, L11)', () => {
  it('a 9-unit drag at zoom 3 is a drag shape, not a click-create', () => {
    const { store, cleanup } = renderShape(3);
    try {
      act(() => {
        store.current.handleShapePointerDown({ x: 100, y: 100 }, { shiftKey: false, altKey: false } as any);
      });
      act(() => {
        store.current.handleShapePointerMove({ x: 109, y: 100 }, { shiftKey: false, altKey: false } as any);
      });
      act(() => {
        store.current.handleShapePointerUp({ shiftKey: false, altKey: false } as any);
      });
      // Click-create makes a 180-unit square; a drag shape is the
      // dragged size (clamped to the 16-unit minimum).
      expect(store.created).toHaveLength(1);
      expect(bboxWidth(store.created!)).toBeLessThan(100);
      expect(bboxHeight(store.created!)).toBe(16);
    } finally {
      cleanup();
    }
  });

  it('the same 9-unit drag at zoom 0.55 is a click-create', () => {
    const { store, cleanup } = renderShape(0.55);
    try {
      act(() => {
        store.current.handleShapePointerDown({ x: 100, y: 100 }, { shiftKey: false, altKey: false } as any);
      });
      act(() => {
        store.current.handleShapePointerMove({ x: 109, y: 100 }, { shiftKey: false, altKey: false } as any);
      });
      act(() => {
        store.current.handleShapePointerUp({ shiftKey: false, altKey: false } as any);
      });
      // 9 units < 10 / 0.55 ≈ 18.2, so this is a click: 180-unit square.
      expect(store.created).toHaveLength(1);
      expect(bboxWidth(store.created!)).toBeCloseTo(180, 0);
    } finally {
      cleanup();
    }
  });

  it('updates live activeShapeContours preview when Shift/Alt keys are pressed or released while stationary', () => {
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0);
      return 1;
    });
    const { store, cleanup } = renderShape(1);
    try {
      act(() => {
        store.current.handleShapePointerDown({ x: 200, y: 200 }, { shiftKey: false, altKey: false } as any);
      });
      act(() => {
        store.current.handleShapePointerMove({ x: 320, y: 240 }, { shiftKey: false, altKey: false } as any);
      });
      expect(bboxWidth(store.current.activeShapeContours)).toBe(120);
      expect(bboxHeight(store.current.activeShapeContours)).toBe(40);

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', shiftKey: true, altKey: false }));
      });
      expect(bboxWidth(store.current.activeShapeContours)).toBe(120);
      expect(bboxHeight(store.current.activeShapeContours)).toBe(120);

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt', shiftKey: true, altKey: true }));
      });
      expect(bboxWidth(store.current.activeShapeContours)).toBe(240);
      expect(bboxHeight(store.current.activeShapeContours)).toBe(240);

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Alt', shiftKey: false, altKey: false }));
      });
      expect(bboxWidth(store.current.activeShapeContours)).toBe(120);
      expect(bboxHeight(store.current.activeShapeContours)).toBe(40);
    } finally {
      rafSpy.mockRestore();
      cleanup();
    }
  });

  it('click-create for line tool uses dedicated shapeParams.lineWidth decoupled from brushWidth', () => {
    const { store, cleanup } = renderShape(1, 'line');
    try {
      // brushWidth is 24, but line tool should use shapeParams.lineWidth (default 32)
      act(() => {
        store.current.handleShapePointerDown({ x: 400, y: 500 }, { shiftKey: false, altKey: false } as any);
      });
      act(() => {
        store.current.handleShapePointerUp({ shiftKey: false, altKey: false } as any);
      });
      expect(store.created).toHaveLength(1);
      expect(bboxWidth(store.created!)).toBeCloseTo(180, 0);
      expect(bboxHeight(store.created!)).toBeCloseTo(32, 0);

      // Updating shapeParams.lineWidth changes subsequent line thickness independently
      act(() => {
        store.current.setShapeParams((prev: any) => ({ ...prev, lineWidth: 50, lineCap: 'round' }));
      });
      act(() => {
        store.current.handleShapePointerDown({ x: 400, y: 500 }, { shiftKey: false, altKey: false } as any);
      });
      act(() => {
        store.current.handleShapePointerUp({ shiftKey: false, altKey: false } as any);
      });
      expect(bboxHeight(store.created!)).toBeCloseTo(50, 0);
      expect(bboxWidth(store.created!)).toBeCloseTo(230, 0);
    } finally {
      cleanup();
    }
  });

  it('scales click-create default shape size proportionally to unitsPerEm', () => {
    const { store, cleanup } = renderShape(1, 'rect', { unitsPerEm: 2048 });
    try {
      act(() => {
        store.current.handleShapePointerDown({ x: 1000, y: 1000 }, { shiftKey: false, altKey: false } as any);
      });
      act(() => {
        store.current.handleShapePointerUp({ shiftKey: false, altKey: false } as any);
      });
      expect(store.created).toHaveLength(1);
      // halfSize = Math.round(2048 * 0.09) = 184 -> total width/height = 368
      expect(bboxWidth(store.created!)).toBeCloseTo(368, 0);
      expect(bboxHeight(store.created!)).toBeCloseTo(368, 0);
    } finally {
      cleanup();
    }
  });
});

describe('useShapeCreation (M12/M13: start-point snap and Alt)', () => {
  const snapGridSettings: GridSettings = {
    showGrid: true,
    gridSize: 100,
    snapToGrid: false,
    snapToGuides: true,
    showMetrics: false,
    showBodyFrame: false,
    showKanaFrame: false,
  };
  const hGuide100: CustomGuideline[] = [{ id: 'g1', type: 'h', position: 100 }];

  it('M12: the start point snaps to a guide, and a click-create centers on the snapped point', () => {
    const { store, cleanup } = renderShape(1, 'rect', {
      gridSettings: snapGridSettings,
      customGuidelines: hGuide100,
    });
    try {
      act(() => {
        store.current.handleShapePointerDown({ x: 103, y: 98 }, { shiftKey: false, altKey: false } as any);
      });
      expect(store.current.shapeStartPoint).toEqual({ x: 103, y: 100 });
      act(() => {
        store.current.handleShapePointerUp({ shiftKey: false, altKey: false } as any);
      });
      expect(store.created).toHaveLength(1);
      const xs = store.created!.flatMap((c) => c.nodes.map((n) => n.x));
      const ys = store.created!.flatMap((c) => c.nodes.map((n) => n.y));
      expect((Math.min(...xs) + Math.max(...xs)) / 2).toBe(103);
      expect((Math.min(...ys) + Math.max(...ys)) / 2).toBe(100);
    } finally {
      cleanup();
    }
  });

  it('M12: a dragged shape starts on the snapped point', () => {
    const { store, cleanup } = renderShape(1, 'rect', {
      gridSettings: snapGridSettings,
      customGuidelines: hGuide100,
    });
    try {
      act(() => {
        store.current.handleShapePointerDown({ x: 103, y: 98 }, { shiftKey: false, altKey: false } as any);
      });
      act(() => {
        store.current.handleShapePointerMove({ x: 200, y: 200 }, { shiftKey: false, altKey: false } as any);
      });
      act(() => {
        store.current.handleShapePointerUp({ shiftKey: false, altKey: false } as any);
      });
      expect(store.created).toHaveLength(1);
      const xs = store.created!.flatMap((c) => c.nodes.map((n) => n.x));
      const ys = store.created!.flatMap((c) => c.nodes.map((n) => n.y));
      expect(Math.min(...xs)).toBe(103);
      expect(Math.min(...ys)).toBe(100);
    } finally {
      cleanup();
    }
  });

  it('M13: Alt disables snapping for both the start point and the drag', () => {
    // The mock runs the callback synchronously and must return a
    // nullish id: the hook assigns the return value to shapeRafRef,
    // so a non-null id would block the next move from scheduling.
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0);
      return undefined as unknown as number;
    });
    const { store, cleanup } = renderShape(1, 'rect', {
      gridSettings: snapGridSettings,
      customGuidelines: hGuide100,
    });
    try {
      act(() => {
        store.current.handleShapePointerDown({ x: 103, y: 98 }, { shiftKey: false, altKey: true } as any);
      });
      expect(store.current.shapeStartPoint).toEqual({ x: 103, y: 98 });
      // Drag the end near the guide: with Alt it stays at 102 instead
      // of snapping to 100; without Alt the same move snaps to 100.
      // (The preview rect itself uses Alt for center mode, so the
      // end point is asserted via shapeCurrentPoint, not the preview.)
      act(() => {
        store.current.handleShapePointerDown({ x: 103, y: 200 }, { shiftKey: false, altKey: false } as any);
      });
      act(() => {
        store.current.handleShapePointerMove({ x: 200, y: 102 }, { shiftKey: false, altKey: true } as any);
      });
      expect(store.current.shapeCurrentPoint).toEqual({ x: 200, y: 102 });
      act(() => {
        store.current.handleShapePointerMove({ x: 200, y: 102 }, { shiftKey: false, altKey: false } as any);
      });
      expect(store.current.shapeCurrentPoint).toEqual({ x: 200, y: 100 });
    } finally {
      rafSpy.mockRestore();
      cleanup();
    }
  });

  it('uses latest tracked key modifiers on pointerup instead of stale pointerup event flags', () => {
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      cb(0);
      return undefined as unknown as number;
    });
    const { store, cleanup } = renderShape(1, 'rect');
    try {
      act(() => {
        store.current.handleShapePointerDown({ x: 200, y: 200 }, { shiftKey: false, altKey: false } as any);
      });
      act(() => {
        store.current.handleShapePointerMove({ x: 320, y: 240 }, { shiftKey: true, altKey: false } as any);
      });
      act(() => {
        // Stale pointerup modifiers (false/false) must not drop the Shift constraint tracked during move
        store.current.handleShapePointerUp({ shiftKey: false, altKey: false } as any);
      });
      expect(store.created).toHaveLength(1);
      expect(bboxWidth(store.created!)).toBe(120);
      expect(bboxHeight(store.created!)).toBe(120);
    } finally {
      rafSpy.mockRestore();
      cleanup();
    }
  });
});
