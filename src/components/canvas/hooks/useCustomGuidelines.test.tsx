// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { useCustomGuidelines } from './useCustomGuidelines';
import { CustomGuideline, GridSettings, SnapMetrics } from '../../../types';
import { MAX_CUSTOM_GUIDELINES } from '../../../utils/customGuidelinesStore';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

interface HarnessOptions {
  upm?: number;
  gridSettings?: GridSettings;
  snapMetrics?: SnapMetrics;
  zoom?: number;
  controlledGuidelines?: CustomGuideline[];
  onCustomGuidelinesChange?: React.Dispatch<React.SetStateAction<CustomGuideline[]>>;
  showCanvasToast?: (message: string, subText?: string) => void;
}

function GuidelinesHarness({ store, options }: { store: { current: any }; options?: HarnessOptions }) {
  const api = useCustomGuidelines({
    upm: options?.upm ?? 1000,
    toolMode: 'select',
    isShapeTool: false,
    showCanvasToast: options?.showCanvasToast ?? vi.fn(),
    gridSettings: options?.gridSettings,
    snapMetrics: options?.snapMetrics,
    zoom: options?.zoom,
    customGuidelines: options?.controlledGuidelines,
    onCustomGuidelinesChange: options?.onCustomGuidelinesChange,
  });
  store.current = api;
  return null;
}

function renderGuidelines(options?: HarnessOptions) {
  const store: { current: any; toast?: any } = { current: null };
  // One stable toast mock per render, so call assertions survive re-renders.
  const toast = vi.fn();
  store.toast = toast;
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(<GuidelinesHarness store={store} options={{ ...options, showCanvasToast: toast }} />);
  });
  const cleanup = () => {
    act(() => {
      root.unmount();
    });
    container.remove();
  };
  return { store, cleanup };
}

const diagonalGuide: CustomGuideline = {
  id: 'd1',
  type: 'diagonal',
  position: 0,
  p1: { x: 100, y: 100 },
  p2: { x: 200, y: 200 },
  angle: 45,
};

const hGuide: CustomGuideline = { id: 'h1', type: 'h', position: 300 };

const fullSnapMetrics: SnapMetrics = {
  lsb: 50,
  advanceWidth: 1000,
  baseline: 800,
  ascender: 200,
  capHeight: 300,
  xHeight: 500,
  descender: 1000,
  upm: 1000,
};

function startDrag(store: { current: any }, guideId: string) {
  act(() => {
    store.current.setLockGuidelines(false);
  });
  act(() => {
    store.current.handlePointerDownGuide({ stopPropagation: vi.fn() } as any, guideId);
  });
}

function dragTo(store: { current: any }, pos: { x: number; y: number }) {
  act(() => {
    store.current.updateDraggingGuideline(pos);
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useCustomGuidelines (Round 3)', () => {
  it('M5: dragging a diagonal guideline translates p1/p2 by the pointer delta', () => {
    const { store, cleanup } = renderGuidelines();
    try {
      act(() => {
        store.current.setCustomGuidelines([diagonalGuide]);
      });
      startDrag(store, 'd1');
      // First move only anchors the delta: the guide must not jump.
      dragTo(store, { x: 110, y: 110 });
      expect(store.current.customGuidelines[0].p1).toEqual({ x: 100, y: 100 });
      expect(store.current.customGuidelines[0].p2).toEqual({ x: 200, y: 200 });
      // Second move: delta (+20, +5) from the anchor.
      dragTo(store, { x: 130, y: 115 });
      expect(store.current.customGuidelines[0].p1).toEqual({ x: 120, y: 105 });
      expect(store.current.customGuidelines[0].p2).toEqual({ x: 220, y: 205 });
      // Angle is unchanged.
      expect(store.current.customGuidelines[0].angle).toBe(45);
    } finally {
      cleanup();
    }
  });

  it('M7: horizontal guidelines move by the pointer delta, not the absolute position', () => {
    const { store, cleanup } = renderGuidelines();
    try {
      act(() => {
        store.current.setCustomGuidelines([hGuide]);
      });
      startDrag(store, 'h1');
      // First move only anchors the delta.
      dragTo(store, { x: 0, y: 350 });
      expect(store.current.customGuidelines[0].position).toBe(300);
      // Second move: delta (+50) from the anchor, so 300 + 50 = 350.
      // (Before the M7 fix this jumped to the absolute 400.)
      dragTo(store, { x: 0, y: 400 });
      expect(store.current.customGuidelines[0].position).toBe(350);
    } finally {
      cleanup();
    }
  });

  it('M6: finishing a drag rounds the position (no snap when both snap flags are off)', () => {
    const { store, cleanup } = renderGuidelines();
    try {
      act(() => {
        store.current.setCustomGuidelines([hGuide]);
      });
      startDrag(store, 'h1');
      dragTo(store, { x: 0, y: 300 });
      dragTo(store, { x: 0, y: 350.6 });
      expect(store.current.customGuidelines[0].position).toBeCloseTo(350.6);
      let finished = false;
      act(() => {
        finished = store.current.finishDraggingGuideline();
      });
      expect(finished).toBe(true);
      expect(store.current.customGuidelines[0].position).toBe(351);
      expect(store.current.draggingGuidelineId).toBeNull();
      // A second finish without an active drag does nothing.
      act(() => {
        finished = store.current.finishDraggingGuideline();
      });
      expect(finished).toBe(false);
    } finally {
      cleanup();
    }
  });

  it('M6/L17: finishing a drag snaps a horizontal guide to the nearest grid line when showGrid is ON', () => {
    const { store, cleanup } = renderGuidelines({
      gridSettings: { showGrid: true, snapToGrid: true, gridSize: 50 } as GridSettings,
      zoom: 1,
    });
    try {
      act(() => {
        store.current.setCustomGuidelines([{ id: 'h1', type: 'h', position: 500 }]);
      });
      startDrag(store, 'h1');
      dragTo(store, { x: 0, y: 500 });
      dragTo(store, { x: 0, y: 548 });
      act(() => {
        store.current.finishDraggingGuideline();
      });
      // Grid lines are at 500 + k*50; 548 is 2 away from 550.
      expect(store.current.customGuidelines[0].position).toBe(550);
    } finally {
      cleanup();
    }
  });

  it('does not snap a dragged guide to the grid when showGrid is OFF', () => {
    const { store, cleanup } = renderGuidelines({
      gridSettings: { showGrid: false, snapToGrid: true, gridSize: 50 } as GridSettings,
      zoom: 1,
    });
    try {
      act(() => {
        store.current.setCustomGuidelines([{ id: 'h1', type: 'h', position: 500 }]);
      });
      startDrag(store, 'h1');
      dragTo(store, { x: 0, y: 500 });
      dragTo(store, { x: 0, y: 548 });
      act(() => {
        store.current.finishDraggingGuideline();
      });
      expect(store.current.customGuidelines[0].position).toBe(548);
    } finally {
      cleanup();
    }
  });

  it('M6/L17: finishing a drag snaps a horizontal guide to the baseline', () => {
    const { store, cleanup } = renderGuidelines({
      gridSettings: { snapToGuides: true } as GridSettings,
      snapMetrics: fullSnapMetrics,
      zoom: 1,
    });
    try {
      act(() => {
        store.current.setCustomGuidelines([{ id: 'h1', type: 'h', position: 700 }]);
      });
      startDrag(store, 'h1');
      dragTo(store, { x: 0, y: 700 });
      dragTo(store, { x: 0, y: 803 });
      act(() => {
        store.current.finishDraggingGuideline();
      });
      expect(store.current.customGuidelines[0].position).toBe(800);
    } finally {
      cleanup();
    }
  });

  it('does not snap a dragged guide to metrics when showMetrics is OFF', () => {
    const { store, cleanup } = renderGuidelines({
      gridSettings: { snapToGuides: true, showMetrics: false } as GridSettings,
      snapMetrics: fullSnapMetrics,
      zoom: 1,
    });
    try {
      act(() => {
        store.current.setCustomGuidelines([{ id: 'h1', type: 'h', position: 700 }]);
      });
      startDrag(store, 'h1');
      dragTo(store, { x: 0, y: 700 });
      dragTo(store, { x: 0, y: 803 });
      act(() => {
        store.current.finishDraggingGuideline();
      });
      expect(store.current.customGuidelines[0].position).toBe(803);
    } finally {
      cleanup();
    }
  });

  it('captures the pointer on the host SVG when dragging a guide starts', () => {
    const { store, cleanup } = renderGuidelines();
    try {
      act(() => {
        store.current.setLockGuidelines(false);
        store.current.setCustomGuidelines([hGuide]);
      });
      const setPointerCapture = vi.fn();
      const fakeSvg = { setPointerCapture };
      const fakeTarget = { closest: () => fakeSvg };
      act(() => {
        store.current.handlePointerDownGuide(
          {
            pointerId: 7,
            stopPropagation: vi.fn(),
            currentTarget: fakeTarget,
          } as unknown as React.PointerEvent,
          'h1'
        );
      });
      expect(setPointerCapture).toHaveBeenCalledWith(7);
    } finally {
      cleanup();
    }
  });

  it('uses upm / 2 as fallback origin for diagonal guides missing p1', () => {
    const { store, cleanup } = renderGuidelines({ upm: 2048 });
    try {
      act(() => {
        store.current.setCustomGuidelines([
          { id: 'd1', type: 'diagonal', position: 0 },
        ]);
      });
      startDrag(store, 'd1');
      dragTo(store, { x: 0, y: 0 });
      dragTo(store, { x: 10, y: -20 });
      expect(store.current.customGuidelines[0].p1).toEqual({ x: 1034, y: 1004 });
      expect(store.current.customGuidelines[0].p2).toEqual({ x: 1035, y: 1004 });
    } finally {
      cleanup();
    }
  });

  it('M6: finishing a drag rounds diagonal endpoints and recomputes the angle', () => {
    const { store, cleanup } = renderGuidelines();
    try {
      act(() => {
        store.current.setCustomGuidelines([
          {
            id: 'd1',
            type: 'diagonal',
            position: 0,
            p1: { x: 100.4, y: 100.6 },
            p2: { x: 200.4, y: 200.6 },
            angle: 45,
          },
        ]);
      });
      startDrag(store, 'd1');
      dragTo(store, { x: 0, y: 0 });
      dragTo(store, { x: 0.4, y: 0.6 });
      act(() => {
        store.current.finishDraggingGuideline();
      });
      expect(store.current.customGuidelines[0].p1).toEqual({ x: 101, y: 101 });
      expect(store.current.customGuidelines[0].p2).toEqual({ x: 201, y: 201 });
      expect(store.current.customGuidelines[0].angle).toBe(45);
    } finally {
      cleanup();
    }
  });

  it('L4: dragging a diagonal guide clamps both endpoints inside the span', () => {
    const { store, cleanup } = renderGuidelines();
    try {
      act(() => {
        store.current.setCustomGuidelines([diagonalGuide]);
      });
      startDrag(store, 'd1');
      dragTo(store, { x: 110, y: 110 });
      dragTo(store, { x: 2000, y: 2000 });
      const g = store.current.customGuidelines[0];
      // p1 clamped by p2's far edge: p1.x = 1200, p2.x = 1300 (= upm + 300).
      expect(g.p1.x).toBe(1200);
      expect(g.p2.x).toBe(1300);
      expect(g.p1.y).toBe(1200);
      expect(g.p2.y).toBe(1300);
    } finally {
      cleanup();
    }
  });

  it('L1: additions past MAX_CUSTOM_GUIDELINES are rejected with a toast', () => {
    const { store, cleanup } = renderGuidelines();
    try {
      const many: CustomGuideline[] = Array.from(
        { length: MAX_CUSTOM_GUIDELINES },
        (_, i) => ({ id: `g${i}`, type: 'h' as const, position: i })
      );
      act(() => {
        store.current.setCustomGuidelines(many);
      });
      expect(store.current.customGuidelines).toHaveLength(MAX_CUSTOM_GUIDELINES);
      act(() => {
        store.current.setCustomGuidelines((prev: CustomGuideline[]) => [
          ...prev,
          { id: 'extra', type: 'h', position: 999 },
        ]);
      });
      expect(store.current.customGuidelines).toHaveLength(MAX_CUSTOM_GUIDELINES);
      expect(store.current.customGuidelines.some((g: CustomGuideline) => g.id === 'extra')).toBe(false);
      expect(store.toast).toHaveBeenCalledWith(
        expect.stringContaining(String(MAX_CUSTOM_GUIDELINES)),
        expect.anything()
      );
      // Shortening updates still pass through.
      act(() => {
        store.current.setCustomGuidelines((prev: CustomGuideline[]) => prev.slice(0, 10));
      });
      expect(store.current.customGuidelines).toHaveLength(10);
    } finally {
      cleanup();
    }
  });

  it('H1: controlled mode reports drag moves through onCustomGuidelinesChange', () => {
    const onChange = vi.fn();
    const { store, cleanup } = renderGuidelines({
      controlledGuidelines: [hGuide],
      onCustomGuidelinesChange: onChange,
    });
    try {
      expect(store.current.customGuidelines).toEqual([hGuide]);
      startDrag(store, 'h1');
      dragTo(store, { x: 0, y: 350 });
      dragTo(store, { x: 0, y: 400 });
      expect(onChange).toHaveBeenCalledTimes(1);
      const next = onChange.mock.calls[0][0] as CustomGuideline[];
      expect(next[0].position).toBe(350);
    } finally {
      cleanup();
    }
  });

  it('M14: clear-all asks for confirmation via ConfirmDialog and reports whether it cleared', async () => {
    const { store, cleanup } = renderGuidelines();
    const findConfirmButton = (label: string) =>
      Array.from(document.querySelectorAll('button')).find(
        (b) => b.textContent === label
      ) as HTMLButtonElement | undefined;
    const flush = async () => {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });
    };

    try {
      act(() => {
        store.current.setCustomGuidelines([hGuide, diagonalGuide]);
      });

      let clearedPromise!: Promise<boolean>;
      act(() => {
        clearedPromise = store.current.handleClearAllGuidelines();
      });
      await flush();
      expect(document.body.textContent).toContain('カスタムガイド線を 2 本すべて消去しますか？');
      act(() => {
        findConfirmButton('キャンセル')!.click();
      });
      const cancelledResult = await clearedPromise;
      expect(cancelledResult).toBe(false);
      expect(store.current.customGuidelines).toHaveLength(2);

      act(() => {
        clearedPromise = store.current.handleClearAllGuidelines();
      });
      await flush();
      act(() => {
        findConfirmButton('OK')!.click();
      });
      const confirmedResult = await clearedPromise;
      await flush();
      expect(confirmedResult).toBe(true);
      expect(store.current.customGuidelines).toHaveLength(0);

      // Empty list: no confirm, no clear.
      let emptyResult!: boolean;
      await act(async () => {
        emptyResult = await store.current.handleClearAllGuidelines();
      });
      expect(emptyResult).toBe(false);
      expect(findConfirmButton('OK')).toBeUndefined();
    } finally {
      cleanup();
    }
  });

  it('H9: deleting a single guideline asks for confirmation via ConfirmDialog', async () => {
    const { store, cleanup } = renderGuidelines();
    const findConfirmButton = (label: string) =>
      Array.from(document.querySelectorAll('button')).find(
        (b) => b.textContent === label
      ) as HTMLButtonElement | undefined;
    const flush = async () => {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });
    };

    try {
      act(() => {
        store.current.setCustomGuidelines([hGuide]);
      });

      let delPromise!: Promise<void>;
      act(() => {
        delPromise = store.current.handleDeleteGuideline('h1');
      });
      await flush();
      expect(document.body.textContent).toContain('ガイド線を削除しますか？この操作は取り消せません。');
      act(() => {
        findConfirmButton('キャンセル')!.click();
      });
      await delPromise;
      await flush();
      expect(store.current.customGuidelines).toHaveLength(1);

      act(() => {
        delPromise = store.current.handleDeleteGuideline('h1');
      });
      await flush();
      act(() => {
        findConfirmButton('OK')!.click();
      });
      await delPromise;
      await flush();
      expect(store.current.customGuidelines).toHaveLength(0);
    } finally {
      cleanup();
    }
  });
});
