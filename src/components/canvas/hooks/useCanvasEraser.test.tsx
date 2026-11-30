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
  const api = useCanvasEraser({
    toolMode: 'eraser',
    contours,
    contoursRef,
    onChangeContours: (next) => setContours(next as PathContour[]),
    onCommitHistory: vi.fn(),
    onUndo: vi.fn(),
    showCanvasToast: vi.fn(),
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
      expect(container.textContent).not.toContain('4px');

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
      expect(container.textContent).toContain('4px');
      expect(container.textContent).toContain('8px');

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
