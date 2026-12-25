// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { useNodeEditing } from './useNodeEditing';
import { PathContour, GridSettings } from '../types';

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
};

function node(id: string, x: number, y: number) {
  return { id, x, y, type: 'corner' as const };
}

function rectContour(): PathContour {
  return {
    id: 'c1',
    closed: true,
    nodes: [node('n1', 100, 100), node('n2', 200, 100), node('n3', 200, 200), node('n4', 100, 200)],
  };
}

function openContour(): PathContour {
  return {
    id: 'c1',
    closed: false,
    nodes: [node('n1', 100, 100), node('n2', 200, 100), node('n3', 300, 100)],
  };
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
    stopPropagation: vi.fn(),
    currentTarget: { closest: () => null },
    ...overrides,
  }) as any;

function NodeEditingHarness({
  store,
  initialContours,
  spies,
  zoomRef,
  registerChildPointerDown,
  showNodes,
}: {
  store: { current: any };
  initialContours: PathContour[];
  spies: { onCommitHistory: any; onDiscardLastHistory: any; onChangeContours?: any };
  zoomRef?: React.MutableRefObject<number>;
  registerChildPointerDown?: (e: React.PointerEvent) => boolean;
  showNodes?: boolean;
}) {
  const [contours, setContours] = React.useState<PathContour[]>(initialContours);
  const contoursRef = React.useRef<PathContour[]>(contours);
  React.useEffect(() => {
    contoursRef.current = contours;
  });
  const api = useNodeEditing({
    toolMode: 'node',
    zoom: 1,
    zoomRef,
    contours,
    contoursRef,
    onChangeContours: (next, opts) => {
      spies.onChangeContours?.(next, opts);
      setContours(next as PathContour[]);
    },
    onCommitHistory: spies.onCommitHistory,
    onDiscardLastHistory: spies.onDiscardLastHistory,
    screenToCanvas: (x, y) => ({ x, y }),
    gridSettings,
    snapMetrics,
    showCanvasToast: vi.fn(),
    registerChildPointerDown,
    showNodes,
  });
  store.current = api;
  (store as any).contours = contours;
  return null;
}

function renderNodeEditing(
  initialContours: PathContour[],
  zoomRef?: React.MutableRefObject<number>,
  registerChildPointerDown?: (e: React.PointerEvent) => boolean,
  options?: { showNodes?: boolean }
) {
  const store: { current: any; contours?: PathContour[] } = { current: null };
  const spies = {
    onCommitHistory: vi.fn(),
    onDiscardLastHistory: vi.fn(),
    onChangeContours: vi.fn(),
  };
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(
      <NodeEditingHarness
        store={store}
        initialContours={initialContours}
        spies={spies}
        zoomRef={zoomRef}
        registerChildPointerDown={registerChildPointerDown}
        showNodes={options?.showNodes}
      />
    );
  });
  const cleanup = () => {
    act(() => {
      root.unmount();
    });
    container.remove();
  };
  return { store, spies, cleanup };
}

const flushRaf = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
};

describe('useNodeEditing (Round 3)', () => {
  it('H6: cancelling a node drag restores the pre-drag contour and clears the handle', async () => {
    const { store, cleanup } = renderNodeEditing([rectContour()]);
    try {
      const contour = store.contours![0];
      act(() => {
        store.current.startNodeOrHandleDrag(
          fakePointerEvent({ clientX: 100, clientY: 100 }),
          contour,
          contour.nodes[0],
          'node'
        );
      });
      let moved: boolean;
      act(() => {
        moved = store.current.handleNodeDragMove(
          fakePointerEvent({ clientX: 150, clientY: 100, buttons: 1 }),
          { x: 150, y: 100 }
        );
      });
      expect(moved!).toBe(true);

      let cancelled: boolean;
      act(() => {
        cancelled = store.current.handleNodeDragCancel();
      });
      expect(cancelled!).toBe(true);
      await flushRaf();
      expect(store.contours![0].nodes[0].x).toBe(100);
      expect(store.contours![0].nodes[0].y).toBe(100);
      // The handle selection is cleared, so a later hover cannot drag.
      expect(store.current.selectedHandleType).toBeNull();
    } finally {
      cleanup();
    }
  });

  it('H6: a hover after pointercancel does not move the selected node', () => {
    const { store, cleanup } = renderNodeEditing([rectContour()]);
    try {
      // Simulate the post-pointercancel state: selection kept, no session.
      act(() => {
        store.current.setSelectedContourIds(['c1']);
        store.current.setSelectedNodeIds(['n1']);
        store.current.setSelectedHandleType('node');
      });
      let moved: boolean;
      act(() => {
        moved = store.current.handleNodeDragMove(
          fakePointerEvent({ clientX: 300, clientY: 300, buttons: 0 }),
          { x: 300, y: 300 }
        );
      });
      expect(moved!).toBe(false);
      expect(store.contours![0].nodes[0]).toEqual(
        expect.objectContaining({ x: 100, y: 100 })
      );
    } finally {
      cleanup();
    }
  });

  it('H6: cancelling after the drag RAF committed history drops the phantom entry', async () => {
    const { store, spies, cleanup } = renderNodeEditing([rectContour()]);
    try {
      const contour = store.contours![0];
      act(() => {
        store.current.startNodeOrHandleDrag(
          fakePointerEvent({ clientX: 100, clientY: 100 }),
          contour,
          contour.nodes[0],
          'node'
        );
      });
      act(() => {
        store.current.handleNodeDragMove(
          fakePointerEvent({ clientX: 150, clientY: 100, buttons: 1 }),
          { x: 150, y: 100 }
        );
      });
      await flushRaf();
      expect(spies.onCommitHistory).toHaveBeenCalledTimes(1);
      expect(store.contours![0].nodes[0].x).toBe(150);

      act(() => {
        store.current.handleNodeDragCancel();
      });
      expect(store.contours![0].nodes[0].x).toBe(100);
      expect(spies.onDiscardLastHistory).toHaveBeenCalledTimes(1);
      expect(spies.onDiscardLastHistory).toHaveBeenCalledWith([
        expect.objectContaining({ id: 'c1' }),
      ]);
    } finally {
      cleanup();
    }
  });

  it('M13: deleting one node of an open 3-node contour keeps a 2-node line', () => {
    const { store, cleanup } = renderNodeEditing([openContour()]);
    try {
      act(() => {
        store.current.setSelectedContourIds(['c1']);
        store.current.setSelectedNodeIds(['n2']);
      });
      act(() => {
        store.current.handleDeleteSelectedNode();
      });
      expect(store.contours).toHaveLength(1);
      expect(store.contours![0].closed).toBe(false);
      expect(store.contours![0].nodes.map((n: any) => n.id)).toEqual(['n1', 'n3']);
    } finally {
      cleanup();
    }
  });

  it('M13: deleting one node of a closed 3-node contour still removes the contour', () => {
    const closed3: PathContour = {
      id: 'c1',
      closed: true,
      nodes: [node('n1', 100, 100), node('n2', 200, 100), node('n3', 150, 200)],
    };
    const { store, cleanup } = renderNodeEditing([closed3]);
    try {
      act(() => {
        store.current.setSelectedContourIds(['c1']);
        store.current.setSelectedNodeIds(['n2']);
      });
      act(() => {
        store.current.handleDeleteSelectedNode();
      });
      expect(store.contours).toHaveLength(0);
    } finally {
      cleanup();
    }
  });

  it('M13: deleting one node of an open 2-node contour removes the contour', () => {
    const open2: PathContour = {
      id: 'c1',
      closed: false,
      nodes: [node('n1', 100, 100), node('n2', 200, 100)],
    };
    const { store, cleanup } = renderNodeEditing([open2]);
    try {
      act(() => {
        store.current.setSelectedContourIds(['c1']);
        store.current.setSelectedNodeIds(['n2']);
      });
      act(() => {
        store.current.handleDeleteSelectedNode();
      });
      expect(store.contours).toHaveLength(0);
    } finally {
      cleanup();
    }
  });

  it('avoids cumulative rounding drift across multi-frame node drags and ignores right-click pointerdown', async () => {
    const { store, cleanup } = renderNodeEditing([rectContour()]);
    try {
      const contour = store.contours![0];
      // Right-click must not start a drag session
      act(() => {
        store.current.startNodeOrHandleDrag(
          fakePointerEvent({ button: 2, buttons: 2, clientX: 100, clientY: 100 }),
          contour,
          contour.nodes[0],
          'node'
        );
      });
      expect(store.current.nodeDragSessionRef.current).toBeNull();

      act(() => {
        store.current.startNodeOrHandleDrag(
          fakePointerEvent({ button: 0, buttons: 1, clientX: 100, clientY: 100 }),
          contour,
          contour.nodes[0],
          'node'
        );
      });
      // Repeated small sub-pixel drags should always compute from initialNode (no cumulative drift)
      for (let i = 1; i <= 5; i++) {
        act(() => {
          store.current.handleNodeDragMove(
            fakePointerEvent({ clientX: 100 + i * 0.14, clientY: 100 + i * 0.14, buttons: 1, altKey: true }),
            { x: 100 + i * 0.14, y: 100 + i * 0.14 }
          );
        });
        await flushRaf();
      }
      // 5 * 0.14 = 0.7 -> 100.7 (not 100 + 5 * 0.1 = 100.5)
      expect(store.contours![0].nodes[0].x).toBe(100.7);
      expect(store.contours![0].nodes[0].y).toBe(100.7);

      act(() => {
        store.current.handleNodeDragEnd();
      });
    } finally {
      cleanup();
    }
  });

  it('preserves selectedHandleType after drag end in node mode so arrow nudge moves only the handle', async () => {
    const smoothContour: PathContour = {
      id: 'c1',
      closed: true,
      nodes: [
        {
          id: 'n1',
          x: 100,
          y: 100,
          type: 'corner',
          handleIn: { x: 80, y: 100 },
          handleOut: { x: 120, y: 100 },
        },
        node('n2', 200, 100),
        node('n3', 200, 200),
      ],
    };
    const { store, cleanup } = renderNodeEditing([smoothContour]);
    try {
      const contour = store.contours![0];
      act(() => {
        store.current.startNodeOrHandleDrag(
          fakePointerEvent({ clientX: 120, clientY: 100 }),
          contour,
          contour.nodes[0],
          'handleOut'
        );
      });
      act(() => {
        store.current.handleNodeDragMove(
          fakePointerEvent({ clientX: 140, clientY: 100, buttons: 1 }),
          { x: 140, y: 100 }
        );
      });
      await flushRaf();

      act(() => {
        store.current.handleNodeDragEnd();
      });

      expect(store.current.selectedHandleType).toBe('handleOut');

      // Bare pointermove after drag end must NOT move the handle
      let movedAfterUp: boolean;
      act(() => {
        movedAfterUp = store.current.handleNodeDragMove(
          fakePointerEvent({ clientX: 300, clientY: 300, buttons: 0 }),
          { x: 300, y: 300 }
        );
      });
      expect(movedAfterUp!).toBe(false);
      expect(store.contours![0].nodes[0].handleOut).toEqual({ x: 140, y: 100 });

      // Arrow nudge after drag end moves handleOut, leaving anchor node untouched
      act(() => {
        store.current.handleNudgeSelectedNode(10, -5);
      });
      expect(store.contours![0].nodes[0].x).toBe(100);
      expect(store.contours![0].nodes[0].y).toBe(100);
      expect(store.contours![0].nodes[0].handleOut).toEqual({ x: 150, y: 95 });
    } finally {
      cleanup();
    }
  });

  it('splits a curved Bezier segment accurately at t=0.5 in handleAddNodeToSelected without flattening the curve', () => {
    const curved: PathContour = {
      id: 'c1',
      closed: true,
      nodes: [
        { id: 'n1', x: 100, y: 100, handleOut: { x: 100, y: 200 }, type: 'smooth' },
        { id: 'n2', x: 200, y: 100, handleIn: { x: 200, y: 200 }, type: 'smooth' },
        node('n3', 200, 300),
      ],
    };
    const { store, cleanup } = renderNodeEditing([curved]);
    try {
      act(() => {
        store.current.setSelectedContourIds(['c1']);
        store.current.setSelectedNodeIds(['n1']);
      });
      act(() => {
        store.current.handleAddNodeToSelected();
      });

      const nodes = store.contours![0].nodes;
      expect(nodes).toHaveLength(4);
      // Cubic midpoint for (100,100)-(100,200)-(200,200)-(200,100) at t=0.5 is (150, 175)
      expect(nodes[1].x).toBe(150);
      expect(nodes[1].y).toBe(175);
      expect(nodes[1].handleIn).toEqual({ x: 125, y: 175 });
      expect(nodes[1].handleOut).toEqual({ x: 175, y: 175 });
      expect(nodes[0].handleOut).toEqual({ x: 100, y: 150 });
      expect(nodes[2].handleIn).toEqual({ x: 200, y: 150 });
    } finally {
      cleanup();
    }
  });

  it('uses zoomRef live zoom for node hit thresholds before React zoom prop updates', () => {
    const zoomRef = { current: 4 };
    const { store, cleanup } = renderNodeEditing([rectContour()], zoomRef);
    try {
      // At zoom=1 threshold is 18px, so clicking 10px away from (100,100) hits;
      // at live zoomRef=4 threshold is 18/4 = 4.5px, so clicking 10px away must miss.
      let hit = true;
      act(() => {
        hit = store.current.handleNodePointerDownOnCanvas(
          { x: 110, y: 100 },
          fakePointerEvent({ clientX: 110, clientY: 100 })
        );
      });
      expect(hit).toBe(false);
    } finally {
      cleanup();
    }
  });

  it('toggles a symmetric node to corner and mirrors single-sided handles when converting corner to smooth', () => {
    const symContour: PathContour = {
      id: 'c1',
      closed: true,
      nodes: [
        {
          id: 'n1',
          x: 100,
          y: 100,
          type: 'symmetric',
          handleIn: { x: 70, y: 100 },
          handleOut: { x: 130, y: 100 },
        },
        {
          id: 'n2',
          x: 200,
          y: 100,
          type: 'corner',
          handleOut: { x: 230, y: 120 },
        },
        node('n3', 200, 200),
      ],
    };
    const { store, cleanup } = renderNodeEditing([symContour]);
    try {
      act(() => {
        store.current.handleToggleNodeType('c1', 'n1');
      });
      expect(store.contours![0].nodes[0].type).toBe('corner');

      act(() => {
        store.current.handleToggleNodeType('c1', 'n2');
      });
      expect(store.contours![0].nodes[1].type).toBe('smooth');
      expect(store.contours![0].nodes[1].handleIn).toEqual({ x: 170, y: 80 });
      expect(store.contours![0].nodes[1].handleOut).toEqual({ x: 230, y: 120 });
    } finally {
      cleanup();
    }
  });

  it('selects and starts dragging an unselected contour anchor instead of duplicating it in handleInsertNodeOnContour', () => {
    const { store, spies, cleanup } = renderNodeEditing([rectContour()]);
    try {
      const contour = store.contours![0];
      let inserted = true;
      act(() => {
        inserted = store.current.handleInsertNodeOnContour(
          fakePointerEvent({ clientX: 102, clientY: 100 }),
          contour
        );
      });
      expect(inserted).toBe(false);
      expect(store.contours![0].nodes).toHaveLength(4);
      expect(spies.onCommitHistory).not.toHaveBeenCalled();
      expect(store.current.selectedContourIds).toEqual(['c1']);
      expect(store.current.selectedNodeIds).toEqual(['n1']);
      expect(store.current.nodeDragSessionRef.current?.nodeId).toBe('n1');
    } finally {
      cleanup();
    }
  });

  it('preserves multi-contour selection when dragging a node while nodes across 2 contours are selected', async () => {
    const c1 = rectContour();
    const c2: PathContour = {
      id: 'c2',
      closed: true,
      nodes: [node('m1', 300, 100), node('m2', 400, 100), node('m3', 400, 200), node('m4', 300, 200)],
    };
    const { store, cleanup } = renderNodeEditing([c1, c2]);
    try {
      act(() => {
        store.current.setSelectedContourIds(['c1', 'c2']);
        store.current.setSelectedNodeIds(['n1', 'm1']);
      });
      act(() => {
        store.current.startNodeOrHandleDrag(
          fakePointerEvent({ clientX: 100, clientY: 100 }),
          c1,
          c1.nodes[0],
          'node'
        );
      });
      expect(store.current.selectedContourIds).toEqual(['c1', 'c2']);
      expect(store.current.selectedNodeIds).toEqual(['n1', 'm1']);

      act(() => {
        store.current.handleNodeDragMove(
          fakePointerEvent({ clientX: 120, clientY: 130, buttons: 1 }),
          { x: 120, y: 130 }
        );
      });
      await flushRaf();
      expect(store.contours![0].nodes[0]).toEqual(expect.objectContaining({ x: 120, y: 130 }));
      expect(store.contours![1].nodes[0]).toEqual(expect.objectContaining({ x: 320, y: 130 }));

      act(() => {
        store.current.handleNodeDragEnd();
      });
    } finally {
      cleanup();
    }
  });

  it('keeps opposite handleIn length fixed from initialNode across multi-frame handleOut drags on smooth nodes', async () => {
    const smoothContour: PathContour = {
      id: 'c1',
      closed: true,
      nodes: [
        {
          id: 'n1',
          x: 200,
          y: 200,
          type: 'smooth',
          handleIn: { x: 170.3, y: 200 }, // exact initial length = 29.7
          handleOut: { x: 240, y: 200 },
        },
        node('n2', 400, 200),
        node('n3', 400, 400),
      ],
    };
    const { store, cleanup } = renderNodeEditing([smoothContour]);
    try {
      const contour = store.contours![0];
      act(() => {
        store.current.startNodeOrHandleDrag(
          fakePointerEvent({ clientX: 240, clientY: 200 }),
          contour,
          contour.nodes[0],
          'handleOut'
        );
      });
      const angles = [0.2, 0.45, 0.7, 1.05, 1.35, 0.9];
      for (const a of angles) {
        const hx = 200 + Math.cos(a) * 42;
        const hy = 200 + Math.sin(a) * 42;
        act(() => {
          store.current.handleNodeDragMove(
            fakePointerEvent({ clientX: hx, clientY: hy, buttons: 1, altKey: true }),
            { x: hx, y: hy }
          );
        });
        await flushRaf();
      }
      const n1 = store.contours![0].nodes[0];
      const finalInDist = Math.hypot(n1.handleIn!.x - n1.x, n1.handleIn!.y - n1.y);
      expect(Math.abs(finalInDist - 29.7)).toBeLessThan(0.15);

      act(() => {
        store.current.handleNodeDragEnd();
      });
    } finally {
      cleanup();
    }
  });

  it('suppresses startNodeOrHandleDrag and handleInsertNodeOnContour when registerChildPointerDown returns false', () => {
    const registerChildPointerDown = vi.fn(() => false);
    const { store, cleanup } = renderNodeEditing([rectContour()], undefined, registerChildPointerDown);
    try {
      const contour = store.contours![0];
      const stopPropagation1 = vi.fn();
      act(() => {
        store.current.startNodeOrHandleDrag(
          fakePointerEvent({ pointerType: 'touch', clientX: 100, clientY: 100, stopPropagation: stopPropagation1 }),
          contour,
          contour.nodes[0],
          'node'
        );
      });
      expect(registerChildPointerDown).toHaveBeenCalledTimes(1);
      expect(stopPropagation1).not.toHaveBeenCalled();
      expect(store.current.nodeDragSessionRef.current).toBeNull();

      const stopPropagation2 = vi.fn();
      let inserted = true;
      act(() => {
        inserted = store.current.handleInsertNodeOnContour(
          fakePointerEvent({ pointerType: 'touch', clientX: 150, clientY: 100, stopPropagation: stopPropagation2 }),
          contour
        );
      });
      expect(inserted).toBe(false);
      expect(registerChildPointerDown).toHaveBeenCalledTimes(2);
      expect(stopPropagation2).not.toHaveBeenCalled();
      expect(store.contours![0].nodes).toHaveLength(4);
    } finally {
      cleanup();
    }
  });

  it('snaps handleOut to 45 degrees with Shift and recovers smooth coupling when Alt is released mid-drag', async () => {
    const smoothContour: PathContour = {
      id: 'cs',
      closed: true,
      nodes: [
        {
          id: 'ns1',
          x: 200,
          y: 200,
          type: 'smooth',
          handleIn: { x: 160, y: 200 },
          handleOut: { x: 250, y: 200 },
        },
        node('ns2', 400, 200),
        node('ns3', 300, 400),
      ],
    };
    const { store, cleanup } = renderNodeEditing([smoothContour]);
    try {
      act(() => {
        store.current.startNodeOrHandleDrag(
          fakePointerEvent({ clientX: 250, clientY: 200 }),
          store.contours![0],
          store.contours![0].nodes[0],
          'handleOut'
        );
      });
      // Drag with Alt pressed -> temporarily corner (handleIn stays at 160, 200)
      act(() => {
        store.current.handleNodeDragMove(
          fakePointerEvent({ altKey: true }),
          { x: 200, y: 260 }
        );
      });
      await flushRaf();
      let n = store.contours![0].nodes[0];
      expect(n.type).toBe('corner');
      expect(n.handleIn).toEqual({ x: 160, y: 200 });

      // Release Alt and hold Shift -> recovers smooth type, snaps handleOut to 45° and aligns handleIn
      act(() => {
        store.current.handleNodeDragMove(
          fakePointerEvent({ altKey: false, shiftKey: true }),
          { x: 248, y: 250 }
        );
      });
      await flushRaf();
      n = store.contours![0].nodes[0];
      expect(n.type).toBe('smooth');
      expect(Math.abs(n.handleOut!.x - 200 - (n.handleOut!.y - 200))).toBeLessThan(0.5);
      const inAngle = Math.atan2(n.handleIn!.y - n.y, n.handleIn!.x - n.x);
      const outAngle = Math.atan2(n.handleOut!.y - n.y, n.handleOut!.x - n.x);
      const angleDiff = Math.abs(Math.abs(outAngle - inAngle) - Math.PI);
      expect(angleDiff).toBeLessThan(0.05);
    } finally {
      cleanup();
    }
  });

  it('preserves smooth/symmetric collinearity when nudging a handle with arrow keys', () => {
    const symContour: PathContour = {
      id: 'csym',
      closed: true,
      nodes: [
        {
          id: 'nsy1',
          x: 200,
          y: 200,
          type: 'symmetric',
          handleIn: { x: 150, y: 200 },
          handleOut: { x: 250, y: 200 },
        },
        node('nsy2', 400, 200),
        node('nsy3', 300, 400),
      ],
    };
    const { store, cleanup } = renderNodeEditing([symContour]);
    try {
      act(() => {
        store.current.setSelectedContourIds(['csym']);
        store.current.setSelectedNodeIds(['nsy1']);
        store.current.setSelectedHandleType('handleOut');
      });
      act(() => {
        store.current.handleNudgeSelectedNode(0, 20);
      });
      const n = store.contours![0].nodes[0];
      expect(n.handleOut).toEqual({ x: 250, y: 220 });
      expect(n.handleIn).toEqual({ x: 150, y: 180 });
    } finally {
      cleanup();
    }
  });

  it('does not start a drag session or move a node after Shift+clicking to deselect it', async () => {
    const { store, cleanup } = renderNodeEditing([rectContour()]);
    try {
      const contour = store.contours![0];
      act(() => {
        store.current.setSelectedContourIds(['c1']);
        store.current.setSelectedNodeIds(['n1', 'n2']);
      });

      // Shift+click n1 via startNodeOrHandleDrag -> deselects n1 without dragging it
      act(() => {
        store.current.startNodeOrHandleDrag(
          fakePointerEvent({ shiftKey: true, clientX: 100, clientY: 100 }),
          contour,
          contour.nodes[0],
          'node'
        );
      });
      expect(store.current.selectedNodeIds).toEqual(['n2']);
      expect(store.current.selectedHandleType).toBeNull();
      expect(store.current.nodeDragSessionRef.current).toBeNull();

      let moved = true;
      act(() => {
        moved = store.current.handleNodeDragMove(
          fakePointerEvent({ clientX: 150, clientY: 150, buttons: 1 }),
          { x: 150, y: 150 }
        );
      });
      await flushRaf();
      expect(moved).toBe(false);
      expect(store.contours![0].nodes[0]).toEqual(expect.objectContaining({ x: 100, y: 100 }));

      // Shift+click remaining selected node n2 via handleNodePointerDownOnCanvas -> deselects n2 cleanly
      act(() => {
        store.current.handleNodePointerDownOnCanvas(
          { x: 200, y: 100 },
          fakePointerEvent({ shiftKey: true, clientX: 200, clientY: 100 })
        );
      });
      expect(store.current.selectedNodeIds).toEqual([]);
      expect(store.current.selectedHandleType).toBeNull();
      expect(store.current.nodeDragSessionRef.current).toBeNull();
    } finally {
      cleanup();
    }
  });

  it('toggles node type via handleNodeDoubleClickOnCanvas and ignores faraway clicks without selecting', () => {
    const { store, cleanup } = renderNodeEditing([rectContour()]);
    try {
      expect(store.contours![0].nodes[0].type).toBe('corner');

      let toggled = false;
      act(() => {
        toggled = store.current.handleNodeDoubleClickOnCanvas({ x: 102, y: 101 });
      });
      expect(toggled).toBe(true);
      expect(store.contours![0].nodes[0].type).toBe('smooth');

      // Far away click outside contour bbox misses quickly without starting drag
      let hit = true;
      act(() => {
        hit = store.current.handleNodePointerDownOnCanvas(
          { x: 650, y: 650 },
          fakePointerEvent({ clientX: 650, clientY: 650 })
        );
      });
      expect(hit).toBe(false);
    } finally {
      cleanup();
    }
  });

  it('ignores invisible node/handle hits and double-click toggles when showNodes is false while still clearing selection on empty miss', () => {
    const cWithHandles: PathContour = {
      id: 'c1',
      closed: true,
      nodes: [
        { id: 'n1', x: 100, y: 100, type: 'smooth', handleIn: { x: 80, y: 100 }, handleOut: { x: 130, y: 100 } },
        node('n2', 200, 100),
        node('n3', 200, 200),
      ],
    };
    const { store, cleanup } = renderNodeEditing([cWithHandles], undefined, undefined, { showNodes: false });
    try {
      act(() => {
        store.current.setSelectedContourIds(['c1']);
        store.current.setSelectedNodeIds(['n1']);
      });

      // Double-click on hidden node must not toggle its type
      let toggled = true;
      act(() => {
        toggled = store.current.handleNodeDoubleClickOnCanvas({ x: 100, y: 100 });
      });
      expect(toggled).toBe(false);
      expect(store.contours![0].nodes[0].type).toBe('smooth');

      // Pointerdown on hidden handle with skipDeselectOnMiss keeps selection and does not start drag
      let hitHandle = true;
      act(() => {
        hitHandle = store.current.handleNodePointerDownOnCanvas(
          { x: 130, y: 100 },
          fakePointerEvent({ clientX: 130, clientY: 100 }),
          { skipDeselectOnMiss: true }
        );
      });
      expect(hitHandle).toBe(false);
      expect(store.current.nodeDragSessionRef.current).toBeNull();
      expect(store.current.selectedContourIds).toEqual(['c1']);

      // Pointerdown without skipDeselectOnMiss clears selection
      act(() => {
        store.current.handleNodePointerDownOnCanvas(
          { x: 100, y: 100 },
          fakePointerEvent({ clientX: 100, clientY: 100 })
        );
      });
      expect(store.current.selectedContourIds).toEqual([]);
      expect(store.current.selectedNodeIds).toEqual([]);
    } finally {
      cleanup();
    }
  });

  it('clears spiroMeta when editing Bezier handles or toggling Bezier node type, and re-solves nodes when adding to Spiro contour', async () => {
    const spiroContour: PathContour = {
      id: 'cs',
      closed: true,
      nodes: [
        { id: 'n1', x: 100, y: 100, type: 'smooth', handleIn: { x: 80, y: 100 }, handleOut: { x: 130, y: 100 } },
        { id: 'n2', x: 300, y: 100, type: 'smooth', handleIn: { x: 270, y: 100 }, handleOut: { x: 320, y: 120 } },
        { id: 'n3', x: 200, y: 300, type: 'corner', handleIn: null, handleOut: null },
      ],
      spiroMeta: {
        enabled: true,
        points: [
          { id: 'n1', x: 100, y: 100, type: 'g4' },
          { id: 'n2', x: 300, y: 100, type: 'g4' },
          { id: 'n3', x: 200, y: 300, type: 'corner' },
        ],
      },
    };

    // 1. handleAddNodeToSelected keeps spiroMeta and re-solves Bezier nodes cleanly
    const addHarness = renderNodeEditing([spiroContour]);
    try {
      act(() => {
        addHarness.store.current.setSelectedContourIds(['cs']);
        addHarness.store.current.setSelectedNodeIds(['n1']);
      });
      act(() => {
        addHarness.store.current.handleAddNodeToSelected();
      });
      const afterAdd = addHarness.store.contours![0];
      expect(afterAdd.spiroMeta?.enabled).toBe(true);
      expect(afterAdd.spiroMeta?.points).toHaveLength(4);
      expect(afterAdd.nodes).toHaveLength(4);
      expect(afterAdd.nodes[1].x).toBeCloseTo(afterAdd.spiroMeta!.points[1].x, 1);
    } finally {
      addHarness.cleanup();
    }

    // 2. Manual handle drag clears spiroMeta
    const dragHarness = renderNodeEditing([spiroContour]);
    try {
      const contour = dragHarness.store.contours![0];
      act(() => {
        dragHarness.store.current.startNodeOrHandleDrag(
          fakePointerEvent({ clientX: 130, clientY: 100 }),
          contour,
          contour.nodes[0],
          'handleOut'
        );
      });
      act(() => {
        dragHarness.store.current.handleNodeDragMove(
          fakePointerEvent({ clientX: 160, clientY: 120, buttons: 1 }),
          { x: 160, y: 120 }
        );
      });
      await flushRaf();
      act(() => {
        dragHarness.store.current.handleNodeDragEnd();
      });
      expect(dragHarness.store.contours![0].spiroMeta).toBeUndefined();
    } finally {
      dragHarness.cleanup();
    }

    // 3. Handle nudge clears spiroMeta
    const nudgeHarness = renderNodeEditing([spiroContour]);
    try {
      act(() => {
        nudgeHarness.store.current.setSelectedContourIds(['cs']);
        nudgeHarness.store.current.setSelectedNodeIds(['n1']);
        nudgeHarness.store.current.setSelectedHandleType('handleOut');
      });
      act(() => {
        nudgeHarness.store.current.handleNudgeSelectedNode(5, 0);
      });
      expect(nudgeHarness.store.contours![0].spiroMeta).toBeUndefined();
      expect(nudgeHarness.store.contours![0].nodes[0].handleOut).toEqual({ x: 135, y: 100 });
    } finally {
      nudgeHarness.cleanup();
    }

    // 4. handleToggleNodeType clears spiroMeta
    const toggleHarness = renderNodeEditing([spiroContour]);
    try {
      act(() => {
        toggleHarness.store.current.handleToggleNodeType('cs', 'n1');
      });
      expect(toggleHarness.store.contours![0].spiroMeta).toBeUndefined();
      expect(toggleHarness.store.contours![0].nodes[0].type).toBe('corner');
    } finally {
      toggleHarness.cleanup();
    }
  });

  it('inserts on the contour containing selectedNodeId in multi-contour selection and does not re-emit pendingContours on handleNodeDragEnd', async () => {
    const c1 = rectContour();
    const c2: PathContour = {
      id: 'c2',
      closed: true,
      nodes: [node('m1', 400, 100), node('m2', 500, 100), node('m3', 500, 200), node('m4', 400, 200)],
    };
    const { store, spies, cleanup } = renderNodeEditing([c1, c2]);
    try {
      act(() => {
        store.current.setSelectedContourIds(['c1', 'c2']);
        store.current.setSelectedNodeIds(['m1']);
      });
      act(() => {
        store.current.handleAddNodeToSelected();
      });
      expect(store.contours![0].nodes).toHaveLength(4);
      expect(store.contours![1].nodes).toHaveLength(5);
      expect(store.current.selectedContourIds).toEqual(['c2']);

      // Now drag a node through one RAF flush and verify handleNodeDragEnd does not duplicate onChangeContours
      spies.onChangeContours.mockClear();
      const contour1 = store.contours![0];
      act(() => {
        store.current.startNodeOrHandleDrag(
          fakePointerEvent({ clientX: 100, clientY: 100 }),
          contour1,
          contour1.nodes[0],
          'node'
        );
      });
      act(() => {
        store.current.handleNodeDragMove(
          fakePointerEvent({ clientX: 115, clientY: 105, buttons: 1 }),
          { x: 115, y: 105 }
        );
      });
      await flushRaf();
      expect(spies.onChangeContours).toHaveBeenCalledTimes(1);
      act(() => {
        store.current.handleNodeDragEnd();
      });
      expect(spies.onChangeContours).toHaveBeenCalledTimes(1);
    } finally {
      cleanup();
    }
  });
});
