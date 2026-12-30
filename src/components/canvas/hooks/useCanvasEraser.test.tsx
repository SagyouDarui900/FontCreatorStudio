// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { useCanvasEraser } from './useCanvasEraser';
import { EraserSubToolbar } from '../subtoolbars/EraserSubToolbar';
import { PathContour } from '../../../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function rectContour(): PathContour {
  return {
    id: 'c1',
    closed: true,
    nodes: [
      { id: 'n1', x: 100, y: 100, type: 'corner' },
      { id: 'n2', x: 200, y: 100, type: 'corner' },
      { id: 'n3', x: 200, y: 200, type: 'corner' },
      { id: 'n4', x: 100, y: 200, type: 'corner' },
    ],
  };
}

function EraserHarness({ store }: { store: { current: any } }) {
  const [contours, setContours] = React.useState<PathContour[]>([rectContour()]);
  const contoursRef = React.useRef<PathContour[]>(contours);
  React.useEffect(() => {
    contoursRef.current = contours;
  });
  const [selectedContourIds, setSelectedContourIds] = React.useState<string[]>(['c1']);
  const [selectedContourId, setSelectedContourId] = React.useState<string | null>('c1');
  const [selectedNodeId, setSelectedNodeId] = React.useState<string | null>('n2');
  const toastMock = React.useRef(vi.fn());
  const api = useCanvasEraser({
    toolMode: 'eraser',
    contours,
    contoursRef,
    onChangeContours: (next) => setContours(next as PathContour[]),
    onCommitHistory: vi.fn(),
    onUndo: vi.fn(),
    showCanvasToast: toastMock.current,
    selectedContourIds,
    selectedContourId,
    selectedNodeId,
    setSelectedContourIds,
    setSelectedContourId,
    setSelectedNodeId,
  });
  store.current = api;
  (store as any).contours = contours;
  (store as any).selectedContourIds = selectedContourIds;
  (store as any).selectedContourId = selectedContourId;
  (store as any).selectedNodeId = selectedNodeId;
  (store as any).showCanvasToast = toastMock.current;
  return null;
}

function renderEraser() {
  const store: { current: any } = { current: null };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(<EraserHarness store={store} />);
  });
  const cleanup = () => {
    act(() => {
      root.unmount();
    });
    container.remove();
  };
  return { store, cleanup };
}

const fakePointerEvent = (overrides: Record<string, unknown> = {}) =>
  ({
    pointerType: 'mouse',
    pointerId: 1,
    button: 0,
    buttons: 1,
    shiftKey: false,
    altKey: false,
    clientX: 0,
    clientY: 0,
    pressure: 0.5,
    timeStamp: 1000,
    stopPropagation: vi.fn(),
    currentTarget: {},
    ...overrides,
  }) as any;

describe('useCanvasEraser (Round 3, M12)', () => {
  it('cut mode clears the selection of a contour that no longer exists after the cut', () => {
    const { store, cleanup } = renderEraser();
    try {
      act(() => {
        store.current.setEraserMode('cut');
      });
      act(() => {
        store.current.handleEraserPointerDown({ x: 150, y: 90 }, fakePointerEvent({ clientX: 150, clientY: 90 }));
      });
      act(() => {
        store.current.handleEraserPointerMove({ x: 150, y: 210 }, fakePointerEvent({ clientX: 150, clientY: 210 }));
      });
      act(() => {
        store.current.handleEraserPointerUp(fakePointerEvent({ clientX: 150, clientY: 210 }));
      });
      // The rect is split into two new contours with new ids.
      expect((store as any).contours.length).toBe(2);
      expect((store as any).contours.map((c: PathContour) => c.id)).not.toContain('c1');
      // The old selection must not survive: 'c1' no longer exists.
      expect((store as any).selectedContourIds).toEqual([]);
      expect((store as any).selectedContourId).toBeNull();
      expect((store as any).selectedNodeId).toBeNull();
    } finally {
      cleanup();
    }
  });

  it('a cut that misses everything keeps the selection', () => {
    const { store, cleanup } = renderEraser();
    try {
      act(() => {
        store.current.setEraserMode('cut');
      });
      act(() => {
        store.current.handleEraserPointerDown({ x: 400, y: 400 }, fakePointerEvent({ clientX: 400, clientY: 400 }));
      });
      act(() => {
        store.current.handleEraserPointerMove({ x: 400, y: 500 }, fakePointerEvent({ clientX: 400, clientY: 500 }));
      });
      act(() => {
        store.current.handleEraserPointerUp(fakePointerEvent({ clientX: 400, clientY: 500 }));
      });
      expect((store as any).contours.length).toBe(1);
      expect((store as any).selectedContourIds).toEqual(['c1']);
    } finally {
      cleanup();
    }
  });

  it('straight cut mode collapses wobbly intermediate points to [start, end] and slices cleanly', () => {
    const { store, cleanup } = renderEraser();
    try {
      act(() => {
        store.current.setEraserMode('cut');
        store.current.setEraserStraightMode(true);
        store.current.setEraserSize(8);
      });
      // Drag diagonally from (90, 120) -> (210, 180) with erratic intermediate points
      // that would have carved the middle if freehand were active.
      act(() => {
        store.current.handleEraserPointerDown({ x: 90, y: 120 }, fakePointerEvent({ clientX: 90, clientY: 120 }));
      });
      act(() => {
        store.current.handleEraserPointerMove({ x: 140, y: 50 }, fakePointerEvent({ clientX: 140, clientY: 50 }));
      });
      act(() => {
        store.current.handleEraserPointerMove({ x: 210, y: 180 }, fakePointerEvent({ clientX: 210, clientY: 180 }));
      });

      // Straight mode must keep only [start, end] at the arbitrary drag angle
      expect(store.current.eraserStrokePointsRef.current).toEqual([
        { x: 90, y: 120 },
        { x: 210, y: 180 },
      ]);
      expect(store.current.activeEraserSvgDRef.current).toBe('M 90 120 L 210 180');

      act(() => {
        store.current.handleEraserPointerUp(fakePointerEvent({ clientX: 210, clientY: 180 }));
      });

      // Top-right and bottom-left pieces of [100..200]x[100..200] remain;
      // the top edge around x=140,y=100 was NOT touched because the wobbly middle point was ignored.
      expect((store as any).contours.length).toBe(2);
    } finally {
      cleanup();
    }
  });

  it('holding Shift in freehand cut mode snaps to a 45-degree straight cut line', () => {
    const { store, cleanup } = renderEraser();
    try {
      act(() => {
        store.current.setEraserMode('cut');
        store.current.setEraserStraightMode(false);
        store.current.setEraserSize(8);
      });
      act(() => {
        store.current.handleEraserPointerDown({ x: 150, y: 90 }, fakePointerEvent({ shiftKey: true }));
      });
      // Slight horizontal drift (x=156, y=210) snaps back to exact vertical (x=150, y=210)
      act(() => {
        store.current.handleEraserPointerMove({ x: 156, y: 210 }, fakePointerEvent({ shiftKey: true }));
      });

      expect(store.current.eraserStrokePointsRef.current).toEqual([
        { x: 150, y: 90 },
        { x: 150, y: 210 },
      ]);
      expect(store.current.activeEraserSvgDRef.current).toBe('M 150 90 L 150 210');

      act(() => {
        store.current.handleEraserPointerUp(fakePointerEvent({ shiftKey: true }));
      });
      expect((store as any).contours.length).toBe(2);
    } finally {
      cleanup();
    }
  });
});

describe('useCanvasEraser straight cut (M3, L1)', () => {
  it('pressing Shift only at pointerup does not turn a freehand cut into a straight cut', () => {
    const { store, cleanup } = renderEraser();
    try {
      act(() => {
        store.current.setEraserMode('cut');
        store.current.setEraserStraightMode(false);
        store.current.setEraserSize(8);
      });
      act(() => {
        store.current.handleEraserPointerDown({ x: 90, y: 150 }, fakePointerEvent());
      });
      act(() => {
        store.current.handleEraserPointerMove({ x: 140, y: 160 }, fakePointerEvent());
      });
      act(() => {
        store.current.handleEraserPointerMove({ x: 210, y: 150 }, fakePointerEvent());
      });
      // Freehand drag: 3+ points recorded.
      expect(store.current.eraserStrokePointsRef.current.length).toBeGreaterThan(2);
      act(() => {
        store.current.handleEraserPointerUp(fakePointerEvent({ shiftKey: true }));
      });
      // The cut happened (the rect is split) but as a freehand cut.
      expect((store as any).contours.length).toBe(2);
      expect((store as any).showCanvasToast).toHaveBeenCalledWith('パスを削り・分割しました');
      expect((store as any).showCanvasToast).not.toHaveBeenCalledWith(
        '直線でパスを切断・削り取りました'
      );
    } finally {
      cleanup();
    }
  });

  it('releasing Shift just before pointerup keeps a straight Shift drag straight', () => {
    const { store, cleanup } = renderEraser();
    try {
      act(() => {
        store.current.setEraserMode('cut');
        store.current.setEraserStraightMode(false);
        store.current.setEraserSize(8);
      });
      act(() => {
        store.current.handleEraserPointerDown({ x: 150, y: 90 }, fakePointerEvent({ shiftKey: true }));
      });
      act(() => {
        store.current.handleEraserPointerMove({ x: 156, y: 210 }, fakePointerEvent({ shiftKey: true }));
      });
      // Snapped to a vertical straight drag: only [start, end] recorded.
      expect(store.current.eraserStrokePointsRef.current).toEqual([
        { x: 150, y: 90 },
        { x: 150, y: 210 },
      ]);
      // Release Shift without moving the pointer, then release the pointer.
      act(() => {
        store.current.handleEraserPointerUp(fakePointerEvent({ shiftKey: false }));
      });
      expect((store as any).contours.length).toBe(2);
      expect((store as any).showCanvasToast).toHaveBeenCalledWith(
        '直線でパスを切断・削り取りました'
      );
    } finally {
      cleanup();
    }
  });

  it('a straight cut committed from 3+ freehand points collapses to [start, end]', () => {
    const { store, cleanup } = renderEraser();
    try {
      act(() => {
        store.current.setEraserMode('cut');
        store.current.setEraserStraightMode(false);
        store.current.setEraserSize(8);
      });
      act(() => {
        store.current.handleEraserPointerDown({ x: 150, y: 90 }, fakePointerEvent());
      });
      act(() => {
        store.current.handleEraserPointerMove({ x: 250, y: 150 }, fakePointerEvent());
      });
      act(() => {
        store.current.handleEraserPointerMove({ x: 150, y: 210 }, fakePointerEvent());
      });
      expect(store.current.eraserStrokePointsRef.current.length).toBe(3);
      // Turn the straight toggle on mid-drag without moving the pointer.
      act(() => {
        store.current.setEraserStraightMode(true);
      });
      act(() => {
        store.current.handleEraserPointerUp(fakePointerEvent());
      });
      expect((store as any).showCanvasToast).toHaveBeenCalledWith(
        '直線でパスを切断・削り取りました'
      );
      // Collapsed [start, end] is the vertical x=150 line, splitting the
      // rect into 2. The uncollapsed freehand path would carve through the
      // right side and leave 3 pieces (top-right and bottom-right corners).
      expect((store as any).contours.length).toBe(2);
    } finally {
      cleanup();
    }
  });

  it('reports a straight drag while Shift is held and freehand once Shift is released', () => {
    const { store, cleanup } = renderEraser();
    try {
      act(() => {
        store.current.setEraserMode('cut');
        store.current.setEraserStraightMode(false);
        store.current.setEraserSize(8);
      });
      act(() => {
        store.current.handleEraserPointerDown({ x: 150, y: 90 }, fakePointerEvent({ shiftKey: true }));
      });
      expect(store.current.isEraserStraightDrag).toBe(true);
      act(() => {
        store.current.handleEraserPointerMove({ x: 150, y: 210 }, fakePointerEvent({ shiftKey: true }));
      });
      expect(store.current.isEraserStraightDrag).toBe(true);
      // Release Shift and keep dragging: the drag becomes freehand.
      act(() => {
        store.current.handleEraserPointerMove({ x: 160, y: 220 }, fakePointerEvent({ shiftKey: false }));
      });
      expect(store.current.isEraserStraightDrag).toBe(false);
      act(() => {
        store.current.handleEraserPointerUp(fakePointerEvent());
      });
      expect(store.current.isEraserStraightDrag).toBe(false);
    } finally {
      cleanup();
    }
  });

  it('reports a straight drag when the toggle is on from pointerdown', () => {
    const { store, cleanup } = renderEraser();
    try {
      act(() => {
        store.current.setEraserMode('cut');
        store.current.setEraserStraightMode(true);
        store.current.setEraserSize(8);
      });
      expect(store.current.isEraserStraightDrag).toBe(false);
      act(() => {
        store.current.handleEraserPointerDown({ x: 90, y: 120 }, fakePointerEvent());
      });
      expect(store.current.isEraserStraightDrag).toBe(true);
      act(() => {
        store.current.handleEraserPointerMove({ x: 210, y: 180 }, fakePointerEvent());
      });
      expect(store.current.isEraserStraightDrag).toBe(true);
      act(() => {
        store.current.handleEraserPointerUp(fakePointerEvent());
      });
      expect(store.current.isEraserStraightDrag).toBe(false);
      expect((store as any).showCanvasToast).toHaveBeenCalledWith(
        '直線でパスを切断・削り取りました'
      );
    } finally {
      cleanup();
    }
  });
});

describe('EraserSubToolbar straight cut toggle', () => {
  it('renders 直線 toggle and 4px/8px presets only when eraserMode is cut', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    const setEraserStraightMode = vi.fn();

    try {
      act(() => {
        root.render(
          <EraserSubToolbar
            eraserMode="stroke"
            setEraserMode={vi.fn()}
            eraserStraightMode={false}
            setEraserStraightMode={setEraserStraightMode}
            eraserSize={36}
            setEraserSize={vi.fn()}
            handleClearAll={vi.fn()}
          />
        );
      });
      expect(container.textContent).not.toContain('直線');
      expect(container.textContent).not.toContain('4u');

      act(() => {
        root.render(
          <EraserSubToolbar
            eraserMode="cut"
            setEraserMode={vi.fn()}
            eraserStraightMode={false}
            setEraserStraightMode={setEraserStraightMode}
            eraserSize={8}
            setEraserSize={vi.fn()}
            handleClearAll={vi.fn()}
          />
        );
      });

      const straightBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('直線')
      );
      expect(straightBtn).toBeTruthy();
      expect(straightBtn?.getAttribute('aria-pressed')).toBe('false');
      expect(container.textContent).toContain('4u');
      expect(container.textContent).toContain('8u');

      act(() => {
        straightBtn!.click();
      });
      expect(setEraserStraightMode).toHaveBeenCalledWith(true);
    } finally {
      act(() => {
        root.unmount();
      });
      container.remove();
    }
  });
});

describe('useCanvasEraser stroke mode rAF batching (B-new-4)', () => {
  it('pointermoves do not erase synchronously; pointerup flushes the pending erase', () => {
    const { store, cleanup } = renderEraser();
    try {
      // Pin the eraser size: earlier tests in this file set it to 8,
      // and the sweep below needs the default 36 (radius 18).
      act(() => {
        store.current.setEraserSize(36);
      });
      // Default mode is stroke. Start outside the rect so pointerdown
      // itself erases nothing.
      act(() => {
        store.current.handleEraserPointerDown({ x: 400, y: 400 }, fakePointerEvent({ clientX: 400, clientY: 400 }));
      });
      expect((store as any).contours.length).toBe(1);
      // Move onto the rect: with rAF batching nothing is applied yet.
      act(() => {
        store.current.handleEraserPointerMove({ x: 150, y: 150 }, fakePointerEvent({ clientX: 150, clientY: 150 }));
      });
      expect((store as any).contours.length).toBe(1);
      expect((store as any).selectedContourId).toBe('c1');
      // Pointerup flushes the pending erase synchronously.
      act(() => {
        store.current.handleEraserPointerUp(fakePointerEvent({ clientX: 150, clientY: 150 }));
      });
      expect((store as any).contours.length).toBe(0);
      expect((store as any).selectedContourIds).toEqual([]);
      expect((store as any).selectedContourId).toBeNull();
      expect((store as any).selectedNodeId).toBeNull();
    } finally {
      cleanup();
    }
  });

  it('several moves within one frame coalesce into a single swept erase on pointerup', () => {
    const { store, cleanup } = renderEraser();
    try {
      // Pin the eraser size: earlier tests in this file set it to 8,
      // and the sweep below needs the default 36 (radius 18) to reach
      // the rect from 10 units away at its end point.
      act(() => {
        store.current.setEraserSize(36);
      });
      act(() => {
        store.current.handleEraserPointerDown({ x: 400, y: 400 }, fakePointerEvent({ clientX: 400, clientY: 400 }));
      });
      // Sweep across the rect without any frame boundary in between.
      for (const pos of [
        { x: 90, y: 150 },
        { x: 150, y: 150 },
        { x: 210, y: 150 },
      ]) {
        act(() => {
          store.current.handleEraserPointerMove(pos, fakePointerEvent({ clientX: pos.x, clientY: pos.y }));
        });
      }
      expect((store as any).contours.length).toBe(1);
      act(() => {
        store.current.handleEraserPointerUp(fakePointerEvent({ clientX: 210, clientY: 150 }));
      });
      expect((store as any).contours.length).toBe(0);
    } finally {
      cleanup();
    }
  });

  it('a stroke that misses everything leaves the contours untouched after pointerup', () => {
    const { store, cleanup } = renderEraser();
    try {
      act(() => {
        store.current.handleEraserPointerDown({ x: 400, y: 400 }, fakePointerEvent({ clientX: 400, clientY: 400 }));
      });
      act(() => {
        store.current.handleEraserPointerMove({ x: 400, y: 500 }, fakePointerEvent({ clientX: 400, clientY: 500 }));
      });
      act(() => {
        store.current.handleEraserPointerUp(fakePointerEvent({ clientX: 400, clientY: 500 }));
      });
      expect((store as any).contours.length).toBe(1);
      expect((store as any).selectedContourIds).toEqual(['c1']);
    } finally {
      cleanup();
    }
  });

  it('retains intermediate curved/zig-zag points within a single frame instead of skipping them', () => {
    const { store, cleanup } = renderEraser();
    try {
      act(() => {
        store.current.setEraserSize(36);
      });
      // Start far right (400, 400), dip into the rect at (150, 150), and return to (400, 400)
      // all within one frame: collapsing to (400,400)->(400,400) would miss the rect entirely.
      act(() => {
        store.current.handleEraserPointerDown({ x: 400, y: 400 }, fakePointerEvent({ clientX: 400, clientY: 400 }));
      });
      act(() => {
        store.current.handleEraserPointerMove({ x: 150, y: 150 }, fakePointerEvent({ clientX: 150, clientY: 150 }));
      });
      act(() => {
        store.current.handleEraserPointerMove({ x: 400, y: 400 }, fakePointerEvent({ clientX: 400, clientY: 400 }));
      });
      act(() => {
        store.current.handleEraserPointerUp(fakePointerEvent({ clientX: 400, clientY: 400 }));
      });
      expect((store as any).contours.length).toBe(0);
    } finally {
      cleanup();
    }
  });

  it('preserves cut mode 4-unit size when switching temporarily to stroke mode and back', () => {
    const { store, cleanup } = renderEraser();
    try {
      act(() => {
        store.current.setEraserMode('cut');
        store.current.setEraserSize(4);
      });
      expect(store.current.eraserSize).toBe(4);

      act(() => {
        store.current.setEraserMode('stroke');
      });
      // Effective size in stroke mode is clamped to 8
      expect(store.current.eraserSize).toBe(8);

      act(() => {
        store.current.setEraserMode('cut');
      });
      // Switching back restores the preserved 4-unit cut size
      expect(store.current.eraserSize).toBe(4);
    } finally {
      cleanup();
    }
  });

  it('updates cut preview and snapping immediately when Shift is toggled while stationary', () => {
    const { store, cleanup } = renderEraser();
    try {
      act(() => {
        store.current.setEraserMode('cut');
        store.current.setEraserStraightMode(false);
        store.current.setEraserSize(8);
      });
      act(() => {
        store.current.handleEraserPointerDown({ x: 150, y: 90 }, fakePointerEvent({ shiftKey: false }));
      });
      act(() => {
        store.current.handleEraserPointerMove({ x: 156, y: 210 }, fakePointerEvent({ shiftKey: false }));
      });
      expect(store.current.isEraserStraightDrag).toBe(false);

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', shiftKey: true }));
      });
      expect(store.current.isEraserStraightDrag).toBe(true);
      expect(store.current.activeEraserSvgDRef.current).toBe('M 150 90 L 150 210');

      act(() => {
        window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift', shiftKey: false }));
      });
      expect(store.current.isEraserStraightDrag).toBe(false);
      expect(store.current.activeEraserSvgDRef.current).toBe('M 150 90 L 156 210');
    } finally {
      cleanup();
    }
  });
});
