// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { useBrushDrawing } from './useBrushDrawing';
import { PathContour, CustomGuideline, GridSettings } from '../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function BrushHarness({
  store,
  zoom,
  autoUnionBrush = false,
  options,
}: {
  store: { current: any };
  zoom: number;
  autoUnionBrush?: boolean;
  options?: {
    customGuidelines?: CustomGuideline[];
    gridSettings?: GridSettings;
    pressureSensitivity?: 'high' | 'normal' | 'low' | 'off';
    brushStyle?: 'brush' | 'signpen' | 'sumi' | 'marker';
    stabilizerStrength?: number;
  };
}) {
  const [contours, setContours] = React.useState<PathContour[]>([]);
  const contoursRef = React.useRef<PathContour[]>(contours);
  React.useEffect(() => {
    contoursRef.current = contours;
  });
  const api = useBrushDrawing({
    toolMode: 'brush',
    brushWidth: 40,
    brushStyle: options?.brushStyle ?? 'brush',
    pressureSensitivity: options?.pressureSensitivity ?? 'off',
    smoothingIntensity: 50,
    stabilizerStrength: options?.stabilizerStrength ?? 0,
    zoom,
    autoUnionBrush,
    customGuidelines: options?.customGuidelines,
    gridSettings: options?.gridSettings,
    screenToCanvas: (x, y) => ({ x, y }),
    contoursRef,
    onChangeContours: (next) => setContours(next as PathContour[]),
    onCommitHistory: vi.fn(),
  });
  store.current = api;
  (store as any).contours = contours;
  return null;
}

function renderBrush(
  zoom: number,
  autoUnionBrush: boolean = false,
  options?: {
    customGuidelines?: CustomGuideline[];
    gridSettings?: GridSettings;
    pressureSensitivity?: 'high' | 'normal' | 'low' | 'off';
    brushStyle?: 'brush' | 'signpen' | 'sumi' | 'marker';
    stabilizerStrength?: number;
  }
) {
  const store: { current: any; contours?: PathContour[] } = { current: null };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(<BrushHarness store={store} zoom={zoom} autoUnionBrush={autoUnionBrush} options={options} />);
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

const flushRaf = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
};

describe('useBrushDrawing (Round 3)', () => {
  it('M10: lifting the pen while Shift is held keeps the freehand curve plus the straight tail', async () => {
    const { store, cleanup } = renderBrush(1);
    try {
      act(() => {
        store.current.handleBrushPointerDown(
          fakePointerEvent({ clientX: 100, clientY: 100, timeStamp: 1000 }),
          { x: 100, y: 100 }
        );
      });
      // Freehand curve: (100,100) -> (120,100) -> (140,110) -> (160,100).
      act(() => {
        store.current.handleBrushPointerMove(fakePointerEvent({ clientX: 120, clientY: 100, timeStamp: 1016 }));
        store.current.handleBrushPointerMove(fakePointerEvent({ clientX: 140, clientY: 110, timeStamp: 1032 }));
        store.current.handleBrushPointerMove(fakePointerEvent({ clientX: 160, clientY: 100, timeStamp: 1048 }));
      });
      await flushRaf();
      const freehand = store.current.brushStrokePointsRef.current;
      expect(freehand.length).toBeGreaterThanOrEqual(4);
      // The mouse 0.75/0.25 blend pulls each point toward the previous
      // one, so the last freehand point lands near (153, 102), not
      // exactly on (160, 100) — but the curve is recorded.
      expect(freehand[freehand.length - 1].x).toBeGreaterThan(140);
      expect(Math.max(...freehand.map((p: any) => p.y))).toBeGreaterThan(100);

      // Hold Shift and drag a straight tail to (200,100), then lift
      // the pen while Shift is still held.
      act(() => {
        store.current.handleBrushPointerMove(
          fakePointerEvent({ clientX: 200, clientY: 100, timeStamp: 1064, shiftKey: true })
        );
      });
      const withTail = store.current.brushStrokePointsRef.current;
      expect(withTail[0].x).toBeCloseTo(100, 0);
      expect(withTail[withTail.length - 1].x).toBeCloseTo(200, 0);

      act(() => {
        store.current.handleBrushPointerUp(
          fakePointerEvent({ clientX: 200, clientY: 100, timeStamp: 1080, shiftKey: true })
        );
      });
      expect(store.contours).toHaveLength(1);
      const xs = store.contours![0].nodes.map((n: any) => n.x);
      // The committed outline spans the freehand start (100) to the
      // tail end (200). If the freehand part were lost, minX would be
      // around the tail start (160 minus half width).
      expect(Math.min(...xs)).toBeLessThan(110);
      expect(Math.max(...xs)).toBeGreaterThan(190);
    } finally {
      cleanup();
    }
  });

  it('M10: releasing Shift mid-stroke keeps the straight tail for later points', async () => {
    const { store, cleanup } = renderBrush(1);
    try {
      act(() => {
        store.current.handleBrushPointerDown(
          fakePointerEvent({ clientX: 100, clientY: 100, timeStamp: 1000 }),
          { x: 100, y: 100 }
        );
      });
      act(() => {
        store.current.handleBrushPointerMove(fakePointerEvent({ clientX: 120, clientY: 100, timeStamp: 1016 }));
      });
      await flushRaf();
      act(() => {
        store.current.handleBrushPointerMove(
          fakePointerEvent({ clientX: 160, clientY: 100, timeStamp: 1032, shiftKey: true })
        );
      });
      const withTail = [...store.current.brushStrokePointsRef.current];
      expect(withTail[withTail.length - 1].x).toBeCloseTo(160, 0);
      // Let the shift branch's preview RAF fire so the next freehand
      // move schedules its own ingest RAF.
      await flushRaf();
      // Release Shift and keep drawing freehand: the tail must survive.
      act(() => {
        store.current.handleBrushPointerMove(fakePointerEvent({ clientX: 170, clientY: 110, timeStamp: 1048 }));
      });
      await flushRaf();
      const pts = store.current.brushStrokePointsRef.current;
      expect(pts[0].x).toBeCloseTo(100, 0);
      expect(pts.some((p: any) => Math.abs(p.x - 160) < 3 && Math.abs(p.y - 100) < 3)).toBe(true);
      expect(pts[pts.length - 1].x).toBeGreaterThan(160);
    } finally {
      cleanup();
    }
  });

describe('useBrushDrawing (finger tap dots)', () => {
  it('stamps a minimum-size dot for a brief fingertip tap', async () => {
    const { store, cleanup } = renderBrush(1);
    try {
      act(() => {
        store.current.handleBrushPointerDown(
          fakePointerEvent({
            pointerType: 'touch',
            pointerId: 5,
            clientX: 100,
            clientY: 100,
            pressure: 0.5,
            width: 10,
            height: 10,
            timeStamp: 1000,
          }),
          { x: 100, y: 100 }
        );
      });
      act(() => {
        store.current.handleBrushPointerUp(
          fakePointerEvent({
            pointerType: 'touch',
            pointerId: 5,
            clientX: 100,
            clientY: 100,
            pressure: 0.5,
            timeStamp: 1100,
          })
        );
      });
      expect(store.contours).toHaveLength(1);
      const dot = store.contours![0];
      expect(dot.closed).toBe(true);
      // brushWidth 40 -> single-point dot branch: circle of radius
      // max(6, 40/2) = 20 around the tap position.
      const xs = dot.nodes.map((n: any) => n.x);
      const ys = dot.nodes.map((n: any) => n.y);
      expect(Math.min(...xs)).toBeCloseTo(80, 0);
      expect(Math.max(...xs)).toBeCloseTo(120, 0);
      expect(Math.min(...ys)).toBeCloseTo(80, 0);
      expect(Math.max(...ys)).toBeCloseTo(120, 0);
    } finally {
      cleanup();
    }
  });

  it('discards a brief palm-sized touch tap', async () => {
    const { store, cleanup } = renderBrush(1);
    try {
      act(() => {
        store.current.handleBrushPointerDown(
          fakePointerEvent({
            pointerType: 'touch',
            pointerId: 5,
            clientX: 100,
            clientY: 100,
            pressure: 0.5,
            width: 80,
            height: 80,
            timeStamp: 1000,
          }),
          { x: 100, y: 100 }
        );
      });
      act(() => {
        store.current.handleBrushPointerUp(
          fakePointerEvent({
            pointerType: 'touch',
            pointerId: 5,
            clientX: 100,
            clientY: 100,
            pressure: 0.5,
            timeStamp: 1100,
          })
        );
      });
      expect(store.contours).toHaveLength(0);
    } finally {
      cleanup();
    }
  });

  it('does not stamp a dot when a second finger interrupts the tap (pinch start)', async () => {
    const { store, cleanup } = renderBrush(1);
    try {
      act(() => {
        store.current.handleBrushPointerDown(
          fakePointerEvent({
            pointerType: 'touch',
            pointerId: 5,
            clientX: 100,
            clientY: 100,
            pressure: 0.5,
            width: 10,
            height: 10,
            timeStamp: 1000,
          }),
          { x: 100, y: 100 }
        );
      });
      // The dispatcher routes the second finger's pointerdown through
      // handleBrushPointerUp to finalize the stroke in progress; its
      // pointerId differs from the stroke pointer's.
      act(() => {
        store.current.handleBrushPointerUp(
          fakePointerEvent({
            pointerType: 'touch',
            pointerId: 9,
            clientX: 200,
            clientY: 200,
            pressure: 0.5,
            timeStamp: 1100,
          })
        );
      });
      expect(store.contours).toHaveLength(0);
    } finally {
      cleanup();
    }
  });

  it('still commits a real stroke when a second finger interrupts it', async () => {
    const { store, cleanup } = renderBrush(1);
    try {
      act(() => {
        store.current.handleBrushPointerDown(
          fakePointerEvent({
            pointerType: 'touch',
            pointerId: 5,
            clientX: 100,
            clientY: 100,
            pressure: 0.5,
            width: 10,
            height: 10,
            timeStamp: 1000,
          }),
          { x: 100, y: 100 }
        );
      });
      act(() => {
        store.current.handleBrushPointerMove(
          fakePointerEvent({ pointerType: 'touch', pointerId: 5, clientX: 120, clientY: 100, timeStamp: 1016 })
        );
        store.current.handleBrushPointerMove(
          fakePointerEvent({ pointerType: 'touch', pointerId: 5, clientX: 140, clientY: 110, timeStamp: 1032 })
        );
        store.current.handleBrushPointerMove(
          fakePointerEvent({ pointerType: 'touch', pointerId: 5, clientX: 160, clientY: 100, timeStamp: 1048 })
        );
      });
      await flushRaf();
      act(() => {
        store.current.handleBrushPointerUp(
          fakePointerEvent({
            pointerType: 'touch',
            pointerId: 9,
            clientX: 200,
            clientY: 200,
            pressure: 0.5,
            timeStamp: 1100,
          })
        );
      });
      expect(store.contours).toHaveLength(1);
    } finally {
      cleanup();
    }
  });

  it('keeps the existing mouse click dot', async () => {
    const { store, cleanup } = renderBrush(1);
    try {
      act(() => {
        store.current.handleBrushPointerDown(
          fakePointerEvent({ clientX: 100, clientY: 100, timeStamp: 1000 }),
          { x: 100, y: 100 }
        );
      });
      act(() => {
        store.current.handleBrushPointerUp(
          fakePointerEvent({ clientX: 100, clientY: 100, timeStamp: 1100 })
        );
      });
      expect(store.contours).toHaveLength(1);
      const dot = store.contours![0];
      const xs = dot.nodes.map((n: any) => n.x);
      expect(Math.min(...xs)).toBeCloseTo(80, 0);
      expect(Math.max(...xs)).toBeCloseTo(120, 0);
    } finally {
      cleanup();
    }
  });
});

  it('L11: micro-sampling distance is 1.5 screen px, not 1.5 canvas units', async () => {
    // zoom 2: 1.0-unit steps are 2 screen px apart, so all are kept.
    const hi = renderBrush(2);
    try {
      act(() => {
        hi.store.current.handleBrushPointerDown(
          fakePointerEvent({ clientX: 100, clientY: 100, timeStamp: 1000 }),
          { x: 100, y: 100 }
        );
      });
      act(() => {
        hi.store.current.handleBrushPointerMove(fakePointerEvent({ clientX: 102, clientY: 100, timeStamp: 1016 }));
        hi.store.current.handleBrushPointerMove(fakePointerEvent({ clientX: 104, clientY: 100, timeStamp: 1032 }));
        hi.store.current.handleBrushPointerMove(fakePointerEvent({ clientX: 106, clientY: 100, timeStamp: 1048 }));
      });
      await flushRaf();
      expect(hi.store.current.brushStrokePointsRef.current.length).toBe(4);
    } finally {
      hi.cleanup();
    }

    // zoom 0.5: the same 1.0-unit steps are 0.5 screen px apart, so
    // they are ignored as micro-sampling.
    const lo = renderBrush(0.5);
    try {
      act(() => {
        lo.store.current.handleBrushPointerDown(
          fakePointerEvent({ clientX: 100, clientY: 100, timeStamp: 1000 }),
          { x: 100, y: 100 }
        );
      });
      act(() => {
        lo.store.current.handleBrushPointerMove(fakePointerEvent({ clientX: 101, clientY: 100, timeStamp: 1016 }));
        lo.store.current.handleBrushPointerMove(fakePointerEvent({ clientX: 102, clientY: 100, timeStamp: 1032 }));
        lo.store.current.handleBrushPointerMove(fakePointerEvent({ clientX: 103, clientY: 100, timeStamp: 1048 }));
      });
      await flushRaf();
      expect(lo.store.current.brushStrokePointsRef.current.length).toBe(1);
    } finally {
      lo.cleanup();
    }
  });
});

describe('useBrushDrawing (M11 autoUnionBrush)', () => {
  const drawStroke = async (store: { current: any }, x0: number, x1: number, y: number, t0: number) => {
    act(() => {
      store.current.handleBrushPointerDown(
        fakePointerEvent({ clientX: x0, clientY: y, timeStamp: t0 }),
        { x: x0, y }
      );
    });
    act(() => {
      store.current.handleBrushPointerMove(fakePointerEvent({ clientX: (x0 + x1) / 2, clientY: y, timeStamp: t0 + 16 }));
      store.current.handleBrushPointerMove(fakePointerEvent({ clientX: x1, clientY: y, timeStamp: t0 + 32 }));
    });
    await flushRaf();
    act(() => {
      store.current.handleBrushPointerUp(
        fakePointerEvent({ clientX: x1, clientY: y, timeStamp: t0 + 48 })
      );
    });
  };

  it('merges a second overlapping stroke into one contour when autoUnionBrush is true', async () => {
    const { store, cleanup } = renderBrush(1, true);
    try {
      await drawStroke(store, 100, 200, 100, 1000);
      expect(store.contours).toHaveLength(1);
      await drawStroke(store, 150, 250, 100, 2000);
      expect(store.contours).toHaveLength(1);
      const xs = store.contours![0].nodes.map((n: any) => n.x);
      expect(Math.min(...xs)).toBeLessThan(100);
      // The mouse blend pulls the stroke end slightly short of 250,
      // but the merged outline must extend well past the first
      // stroke's end (200).
      expect(Math.max(...xs)).toBeGreaterThan(230);
    } finally {
      cleanup();
    }
  });

  it('keeps two overlapping strokes separate when autoUnionBrush is false (the default)', async () => {
    const { store, cleanup } = renderBrush(1);
    try {
      await drawStroke(store, 100, 200, 100, 1000);
      await drawStroke(store, 150, 250, 100, 2000);
      expect(store.contours).toHaveLength(2);
    } finally {
      cleanup();
    }
  });

  it('leaves non-overlapping strokes untouched when autoUnionBrush is true', async () => {
    const { store, cleanup } = renderBrush(1, true);
    try {
      await drawStroke(store, 100, 200, 100, 1000);
      expect(store.contours).toHaveLength(1);
      const first = store.contours![0];
      await drawStroke(store, 100, 200, 300, 2000);
      expect(store.contours).toHaveLength(2);
      expect(store.contours![0]).toBe(first);
    } finally {
      cleanup();
    }
  });
});

describe('useBrushDrawing (M11: straight-line guide snap)', () => {
  const guideSettings: GridSettings = {
    showGrid: true,
    gridSize: 100,
    snapToGrid: false,
    snapToGuides: true,
    showMetrics: false,
  };
  const hGuide = (position: number, id = 'g1'): CustomGuideline => ({ id, type: 'h', position });

  const drawStraight = (store: { current: any }, toX: number, toY: number, extra: Record<string, unknown> = {}) => {
    act(() => {
      store.current.handleBrushPointerDown(
        fakePointerEvent({ clientX: 100, clientY: 100, timeStamp: 1000 }),
        { x: 100, y: 100 }
      );
    });
    act(() => {
      store.current.handleBrushPointerMove(
        fakePointerEvent({ clientX: toX, clientY: toY, timeStamp: 1016, shiftKey: true, ...extra })
      );
    });
    const pts = store.current.brushStrokePointsRef.current as { x: number; y: number }[];
    return pts[pts.length - 1];
  };

  it('snaps the straight end to the nearest guide', () => {
    // End lands at (400, 100); guides at 97 (diff 3) and 104 (diff 4):
    // the nearest (97) wins, not the last in range.
    const { store, cleanup } = renderBrush(1, true, {
      customGuidelines: [hGuide(97, 'g1'), hGuide(104, 'g2')],
      gridSettings: guideSettings,
    });
    try {
      const end = drawStraight(store, 400, 100);
      expect(end.y).toBeCloseTo(97, 0);
    } finally {
      cleanup();
    }
  });

  it('does not snap when snapToGuides is OFF', () => {
    const { store, cleanup } = renderBrush(1, true, {
      customGuidelines: [hGuide(104)],
      gridSettings: { ...guideSettings, snapToGuides: false },
    });
    try {
      const end = drawStraight(store, 400, 100);
      expect(end.y).toBeCloseTo(100, 0);
    } finally {
      cleanup();
    }
  });

  it('Alt disables the straight-line guide snap', () => {
    const { store, cleanup } = renderBrush(1, true, {
      customGuidelines: [hGuide(104)],
      gridSettings: guideSettings,
    });
    try {
      const end = drawStraight(store, 400, 100, { altKey: true });
      expect(end.y).toBeCloseTo(100, 0);
    } finally {
      cleanup();
    }
  });

  it('uses the zoom-dependent threshold: a 4-unit gap snaps at zoom 1 but not at zoom 4', () => {
    const atZoom1 = renderBrush(1, true, {
      customGuidelines: [hGuide(104)],
      gridSettings: guideSettings,
    });
    try {
      expect(drawStraight(atZoom1.store, 400, 100).y).toBeCloseTo(104, 0);
    } finally {
      atZoom1.cleanup();
    }
    const atZoom4 = renderBrush(4, true, {
      customGuidelines: [hGuide(104)],
      gridSettings: guideSettings,
    });
    try {
      expect(drawStraight(atZoom4.store, 400, 100).y).toBeCloseTo(100, 0);
    } finally {
      atZoom4.cleanup();
    }
  });
});

describe('useBrushDrawing (mouse stroke width stability)', () => {
  it('uses a consistent event clock from pointerdown through pointermove', async () => {
    const { store, cleanup } = renderBrush(1, false, { pressureSensitivity: 'high', brushStyle: 'brush' });
    try {
      act(() => {
        store.current.handleBrushPointerDown(
          fakePointerEvent({ clientX: 100, clientY: 100, timeStamp: 1000 }),
          { x: 100, y: 100 }
        );
      });
      act(() => {
        store.current.handleBrushPointerMove(fakePointerEvent({ clientX: 120, clientY: 100, timeStamp: 1020 }));
        store.current.handleBrushPointerMove(fakePointerEvent({ clientX: 140, clientY: 100, timeStamp: 1040 }));
      });
      await flushRaf();
      const pts = store.current.brushStrokePointsRef.current;
      expect(pts.length).toBe(3);
      // Previously pointerdown stored Date.now() (~1.7e12) while move stored e.timeStamp (~1020),
      // causing pts[1].time < pts[0].time and bogus dt clamping.
      expect(pts[0].time).toBe(1000);
      expect(pts[1].time).toBe(1020);
      expect(pts[2].time).toBe(1040);
    } finally {
      cleanup();
    }
  });

  it('produces consistent mouse pressure across coalesced high-polling events and zoom levels', async () => {
    const drawCoalesced = async (zoom: number) => {
      const { store, cleanup } = renderBrush(zoom, false, { pressureSensitivity: 'high', brushStyle: 'sumi' });
      try {
        act(() => {
          store.current.handleBrushPointerDown(
            fakePointerEvent({ clientX: 100, clientY: 500, timeStamp: 1000 }),
            { x: 100, y: 500 }
          );
        });
        // Simulate 500Hz coalesced pointer events at constant screen speed (~0.5 px/ms)
        const coalesced = Array.from({ length: 20 }, (_, i) => ({
          clientX: 100 + (i + 1) * (2 / zoom),
          clientY: 500,
          pressure: 0.5,
          timeStamp: 1000 + (i + 1) * 4,
          pointerType: 'mouse',
        }));
        act(() => {
          store.current.handleBrushPointerMove(
            fakePointerEvent({
              clientX: 100 + 20 * (2 / zoom),
              clientY: 500,
              timeStamp: 1080,
              nativeEvent: { getCoalescedEvents: () => coalesced },
            })
          );
        });
        await flushRaf();
        const pressures = store.current.brushStrokePointsRef.current.map((p: any) => p.pressure as number);
        return {
          minP: Math.min(...pressures),
          maxP: Math.max(...pressures),
          endP: pressures[pressures.length - 1],
        };
      } finally {
        cleanup();
      }
    };

    const zoomLow = await drawCoalesced(0.5);
    const zoomHigh = await drawCoalesced(2.0);
    expect(zoomLow.maxP - zoomLow.minP).toBeLessThan(0.08);
    expect(zoomHigh.maxP - zoomHigh.minP).toBeLessThan(0.08);
    expect(Math.abs(zoomLow.endP - zoomHigh.endP)).toBeLessThan(0.05);
  });
});

describe('useBrushDrawing (straight-mode rAF race, pointerType, glyph reset, zoom tap scaling)', () => {
  it('flushes pending freehand rAF points before branching into Shift straight mode', async () => {
    const { store, cleanup } = renderBrush(1);
    try {
      act(() => {
        store.current.handleBrushPointerDown(
          fakePointerEvent({ clientX: 100, clientY: 100, timeStamp: 1000 }),
          { x: 100, y: 100 }
        );
      });
      // Queue freehand events WITHOUT waiting for rAF, then immediately hold Shift and drag right
      act(() => {
        store.current.handleBrushPointerMove(fakePointerEvent({ clientX: 120, clientY: 130, timeStamp: 1016 }));
        store.current.handleBrushPointerMove(
          fakePointerEvent({ clientX: 250, clientY: 130, timeStamp: 1032, shiftKey: true })
        );
      });
      await flushRaf();
      const pts = store.current.brushStrokePointsRef.current as { x: number; y: number }[];
      expect(pts.length).toBeGreaterThan(2);
      // Endpoint must stay at the straight tail end (~250), never overwritten by stale buffered freehand points (~120)
      expect(pts[pts.length - 1].x).toBeGreaterThan(240);
      // Intermediate freehand deflection (y > 100) is preserved before the horizontal tail
      expect(Math.max(...pts.map((p) => p.y))).toBeGreaterThan(110);
    } finally {
      cleanup();
    }
  });

  it('preserves pointerType along straight/Shift segments and does not discard short Shift-click mouse lines', async () => {
    const { store, cleanup } = renderBrush(1);
    try {
      // First stroke ends at (100, 100)
      act(() => {
        store.current.handleBrushPointerDown(
          fakePointerEvent({ pointerType: 'mouse', clientX: 50, clientY: 100, timeStamp: 1000 }),
          { x: 50, y: 100 }
        );
        store.current.handleBrushPointerMove(
          fakePointerEvent({ pointerType: 'mouse', clientX: 100, clientY: 100, timeStamp: 1016 })
        );
      });
      await flushRaf();
      act(() => {
        store.current.handleBrushPointerUp(
          fakePointerEvent({ pointerType: 'mouse', clientX: 100, clientY: 100, timeStamp: 1032 })
        );
      });
      expect(store.contours).toHaveLength(1);

      // Shift-click 4 units away (within accidental distance threshold if pointerType were lost)
      act(() => {
        store.current.handleBrushPointerDown(
          fakePointerEvent({ pointerType: 'mouse', clientX: 104, clientY: 100, timeStamp: 1100, shiftKey: true }),
          { x: 104, y: 100 }
        );
      });
      expect(store.current.brushStrokePointsRef.current[0].pointerType).toBe('mouse');
      act(() => {
        store.current.handleBrushPointerUp(
          fakePointerEvent({ pointerType: 'mouse', clientX: 104, clientY: 100, timeStamp: 1120, shiftKey: true })
        );
      });
      expect(store.contours).toHaveLength(2);
    } finally {
      cleanup();
    }
  });

  it('clears lastBrushPointRef when resetBrushDrawing({ clearLastPoint: true }) is called on glyph switch', async () => {
    const { store, cleanup } = renderBrush(1);
    try {
      act(() => {
        store.current.handleBrushPointerDown(
          fakePointerEvent({ clientX: 50, clientY: 100, timeStamp: 1000 }),
          { x: 50, y: 100 }
        );
        store.current.handleBrushPointerMove(
          fakePointerEvent({ clientX: 100, clientY: 100, timeStamp: 1016 })
        );
      });
      await flushRaf();
      act(() => {
        store.current.handleBrushPointerUp(
          fakePointerEvent({ clientX: 100, clientY: 100, timeStamp: 1032 })
        );
      });
      expect(store.contours).toHaveLength(1);

      act(() => {
        store.current.resetBrushDrawing({ clearLastPoint: true });
      });

      // Shift-click at (300, 300) after glyph reset should start a single dot, NOT connect from (100, 100)
      act(() => {
        store.current.handleBrushPointerDown(
          fakePointerEvent({ clientX: 300, clientY: 300, timeStamp: 1100, shiftKey: true }),
          { x: 300, y: 300 }
        );
      });
      expect(store.current.brushStrokePointsRef.current).toHaveLength(1);
      expect(store.current.brushStrokePointsRef.current[0].x).toBe(300);
    } finally {
      cleanup();
    }
  });

  it('scales terminal jitter and accidental tap thresholds by viewport zoom', async () => {
    // At zoom=4, a deliberate 4-canvas-unit (16 screen px) light pen stroke stays intact (not trimmed/discarded)
    const { store, cleanup } = renderBrush(4, false, { pressureSensitivity: 'normal' });
    try {
      act(() => {
        store.current.handleBrushPointerDown(
          fakePointerEvent({ pointerType: 'pen', clientX: 100, clientY: 100, pressure: 0.25, timeStamp: 1000 }),
          { x: 100, y: 100 }
        );
        store.current.handleBrushPointerMove(
          fakePointerEvent({ pointerType: 'pen', clientX: 101, clientY: 100, pressure: 0.25, timeStamp: 1016 })
        );
        store.current.handleBrushPointerMove(
          fakePointerEvent({ pointerType: 'pen', clientX: 102, clientY: 100, pressure: 0.25, timeStamp: 1032 })
        );
        store.current.handleBrushPointerMove(
          fakePointerEvent({ pointerType: 'pen', clientX: 103, clientY: 100, pressure: 0.25, timeStamp: 1048 })
        );
      });
      await flushRaf();
      act(() => {
        store.current.handleBrushPointerUp(
          fakePointerEvent({ pointerType: 'pen', clientX: 103, clientY: 100, pressure: 0.25, timeStamp: 1080 })
        );
      });
      expect(store.contours).toHaveLength(1);
    } finally {
      cleanup();
    }
  });

  it('ignores noisy capacitive touch pressure and keeps touch brush pressure smooth', async () => {
    const { store, cleanup } = renderBrush(1, false, { pressureSensitivity: 'high', brushStyle: 'brush' });
    try {
      const noisyPressures = [0.12, 0.95, 0.5, 0.08, 1.0, 0.15, 0.9, 0.5];
      act(() => {
        store.current.handleBrushPointerDown(
          fakePointerEvent({
            pointerType: 'touch',
            pointerId: 7,
            clientX: 100,
            clientY: 200,
            pressure: 0.95,
            timeStamp: 1000,
          }),
          { x: 100, y: 200 }
        );
        noisyPressures.forEach((p, idx) => {
          store.current.handleBrushPointerMove(
            fakePointerEvent({
              pointerType: 'touch',
              pointerId: 7,
              clientX: 100 + (idx + 1) * 12,
              clientY: 200,
              pressure: p,
              timeStamp: 1000 + (idx + 1) * 16,
            })
          );
        });
      });
      await flushRaf();
      const pressures = store.current.brushStrokePointsRef.current.map((pt: any) => pt.pressure as number);
      expect(pressures.length).toBeGreaterThanOrEqual(5);
      // Starts at neutral touch pseudo-pressure (0.55), not raw capacitive 0.95
      expect(pressures[0]).toBeCloseTo(0.55, 2);
      // Stays strictly within the smooth velocity-based pressure band without jumping
      expect(Math.max(...pressures) - Math.min(...pressures)).toBeLessThan(0.08);
      for (let i = 1; i < pressures.length; i++) {
        expect(Math.abs(pressures[i] - pressures[i - 1])).toBeLessThan(0.04);
      }
    } finally {
      cleanup();
    }
  });
});

describe('useBrushDrawing (stabilizer catch-up & pointerup accuracy)', () => {
  it('catches up to the actual pointerup location when stabilizerStrength > 0', async () => {
    const { store, cleanup } = renderBrush(1, false, {
      brushStyle: 'marker',
      stabilizerStrength: 100, // 42px lazy-string slack
    });
    try {
      act(() => {
        store.current.handleBrushPointerDown(
          fakePointerEvent({ pointerType: 'pen', clientX: 100, clientY: 300, timeStamp: 1000 }),
          { x: 100, y: 300 }
        );
        store.current.handleBrushPointerMove(
          fakePointerEvent({ pointerType: 'pen', clientX: 180, clientY: 300, timeStamp: 1016 })
        );
        store.current.handleBrushPointerMove(
          fakePointerEvent({ pointerType: 'pen', clientX: 250, clientY: 300, timeStamp: 1032 })
        );
      });
      await flushRaf();
      // Without catch-up, anchor stalled around x = 250 - 42 = 208
      const preUpTail = store.current.brushStrokePointsRef.current[
        store.current.brushStrokePointsRef.current.length - 1
      ];
      expect(preUpTail.x).toBeLessThan(215);

      act(() => {
        store.current.handleBrushPointerUp(
          fakePointerEvent({ pointerType: 'pen', clientX: 250, clientY: 300, timeStamp: 1048 })
        );
      });
      expect(store.contours).toHaveLength(1);
      // After catch-up + end round cap (~20px), outline must reach ~270 (well past 250)
      const maxX = Math.max(...store.contours![0].nodes.map((n: any) => n.x));
      expect(maxX).toBeGreaterThan(260);
    } finally {
      cleanup();
    }
  });

  it('commits a mouse stroke ending right at the pointerup coordinate instead of pulling 25% short', async () => {
    const { store, cleanup } = renderBrush(1, false, { brushStyle: 'marker' });
    try {
      act(() => {
        store.current.handleBrushPointerDown(
          fakePointerEvent({ pointerType: 'mouse', clientX: 100, clientY: 300, timeStamp: 1000 }),
          { x: 100, y: 300 }
        );
        store.current.handleBrushPointerMove(
          fakePointerEvent({ pointerType: 'mouse', clientX: 140, clientY: 300, timeStamp: 1016 })
        );
      });
      await flushRaf();
      act(() => {
        store.current.handleBrushPointerUp(
          fakePointerEvent({ pointerType: 'mouse', clientX: 200, clientY: 300, timeStamp: 1032 })
        );
      });
      expect(store.contours).toHaveLength(1);
      // Half-width is 20 -> exact endpoint 200 extends to ~220 (previously pulled to ~182 -> ~202)
      const maxX = Math.max(...store.contours![0].nodes.map((n: any) => n.x));
      expect(maxX).toBeGreaterThan(215);
    } finally {
      cleanup();
    }
  });

  it('resolves self-intersections on the first stroke too when autoUnionBrush is enabled', async () => {
    const { store, cleanup } = renderBrush(1, true, { brushStyle: 'marker' });
    try {
      // Draw a crossing figure-8 / loop in stroke #1
      const pathPts: Array<[number, number]> = [
        [200, 200],
        [300, 300],
        [350, 250],
        [300, 200],
        [200, 300],
      ];
      act(() => {
        store.current.handleBrushPointerDown(
          fakePointerEvent({ pointerType: 'pen', clientX: pathPts[0][0], clientY: pathPts[0][1], timeStamp: 1000 }),
          { x: pathPts[0][0], y: pathPts[0][1] }
        );
        for (let i = 1; i < pathPts.length; i++) {
          store.current.handleBrushPointerMove(
            fakePointerEvent({
              pointerType: 'pen',
              clientX: pathPts[i][0],
              clientY: pathPts[i][1],
              timeStamp: 1000 + i * 16,
            })
          );
        }
      });
      await flushRaf();
      act(() => {
        store.current.handleBrushPointerUp(
          fakePointerEvent({ pointerType: 'pen', clientX: 200, clientY: 300, timeStamp: 1100 })
        );
      });
      expect(store.contours).toHaveLength(2); // outer contour + counter hole
    } finally {
      cleanup();
    }
  });
});

