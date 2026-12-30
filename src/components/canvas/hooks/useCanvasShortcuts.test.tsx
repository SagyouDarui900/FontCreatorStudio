// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { useCanvasShortcuts, UseCanvasShortcutsProps } from './useCanvasShortcuts';
import { GridSettings } from '../../../types';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const gridSettings = {
  showGrid: true,
  gridSize: 100,
  snapToGrid: false,
  snapToGuides: false,
  showMetrics: false,
} as GridSettings;

function baseProps(overrides: Partial<UseCanvasShortcutsProps> = {}): UseCanvasShortcutsProps {
  return {
    isAnyModalOpen: false,
    toolMode: 'select',
    activePenContour: null,
    selectedContourIds: [],
    selectedNodeId: null,
    selectedContourId: null,
    rulerMeasurement: null,
    gridSettings,
    resetView: vi.fn(),
    handleZoomStep: vi.fn(),
    handleResetTracePosition: vi.fn(),
    handleResetPenContour: vi.fn(),
    handleUndoPenNode: vi.fn(),
    handleFinishPenContour: vi.fn(),
    handleDeleteSelectedNode: vi.fn(),
    handleDeleteSelected: vi.fn(),
    handleSmoothStrokeSelected: vi.fn(),
    handleDrawRulerAsStroke: vi.fn(),
    setShowNodes: vi.fn(),
    setOutlineOnly: vi.fn(),
    setEraserSize: vi.fn(),
    brushWidth: 40,
    setRulerMeasurement: vi.fn(),
    setSelectedContourIds: vi.fn(),
    setSelectedNodeId: vi.fn(),
    setIsSpacePressed: vi.fn(),
    showCanvasToast: vi.fn(),
    ...overrides,
  };
}

function renderShortcuts(props: UseCanvasShortcutsProps) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  function Harness() {
    useCanvasShortcuts(props);
    return null;
  }
  act(() => {
    root.render(<Harness />);
  });
  const cleanup = () => {
    act(() => {
      root.unmount();
    });
    container.remove();
  };
  return { cleanup };
}

const pressEscape = () => {
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  });
};

describe('useCanvasShortcuts (Round 3, L14)', () => {
  it('Escape cancels the marquee selection instead of clearing the contour selection', () => {
    const setMarqueeSelection = vi.fn();
    const setSelectedContourIds = vi.fn();
    const { cleanup } = renderShortcuts(
      baseProps({
        selectedContourIds: ['c1'],
        marqueeSelection: { start: { x: 0, y: 0 }, current: { x: 10, y: 10 } },
        setMarqueeSelection,
        setSelectedContourIds,
      })
    );
    try {
      pressEscape();
      expect(setMarqueeSelection).toHaveBeenCalledWith(null);
      expect(setSelectedContourIds).not.toHaveBeenCalled();
    } finally {
      cleanup();
    }
  });

  it('Escape cancels an in-progress node drag and keeps the selection', () => {
    const handleCancelNodeDrag = vi.fn(() => true);
    const setSelectedContourIds = vi.fn();
    const { cleanup } = renderShortcuts(
      baseProps({
        selectedContourIds: ['c1'],
        handleCancelNodeDrag,
        setSelectedContourIds,
      })
    );
    try {
      pressEscape();
      expect(handleCancelNodeDrag).toHaveBeenCalledTimes(1);
      expect(setSelectedContourIds).not.toHaveBeenCalled();
    } finally {
      cleanup();
    }
  });

  it('Escape cancels an in-progress transform drag when no node drag is active', () => {
    const handleCancelNodeDrag = vi.fn(() => false);
    const cancelTransformSession = vi.fn();
    const setSelectedContourIds = vi.fn();
    const { cleanup } = renderShortcuts(
      baseProps({
        selectedContourIds: ['c1'],
        handleCancelNodeDrag,
        isTransformActive: true,
        cancelTransformSession,
        setSelectedContourIds,
      })
    );
    try {
      pressEscape();
      expect(handleCancelNodeDrag).toHaveBeenCalledTimes(1);
      expect(cancelTransformSession).toHaveBeenCalledTimes(1);
      expect(setSelectedContourIds).not.toHaveBeenCalled();
    } finally {
      cleanup();
    }
  });

  it('Escape with nothing in progress clears the contour selection', () => {
    const setSelectedContourIds = vi.fn();
    const setSelectedNodeId = vi.fn();
    const { cleanup } = renderShortcuts(
      baseProps({
        selectedContourIds: ['c1'],
        setSelectedContourIds,
        setSelectedNodeId,
      })
    );
    try {
      pressEscape();
      expect(setSelectedContourIds).toHaveBeenCalledWith([]);
      expect(setSelectedNodeId).toHaveBeenCalledWith(null);
    } finally {
      cleanup();
    }
  });

  it('handles JIS zoom out (Shift + Minus => =) without zooming in and ignores Shift+1 (!) for fit view', () => {
    const handleZoomStep = vi.fn();
    const resetView = vi.fn();
    const { cleanup } = renderShortcuts(
      baseProps({
        handleZoomStep,
        resetView,
      })
    );
    try {
      act(() => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: '=', code: 'Minus', shiftKey: true, bubbles: true, cancelable: true })
        );
      });
      expect(handleZoomStep).toHaveBeenCalledWith(1 / 1.25);

      act(() => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: '!', code: 'Digit1', shiftKey: true, bubbles: true, cancelable: true })
        );
      });
      expect(resetView).not.toHaveBeenCalled();
    } finally {
      cleanup();
    }
  });

  it('does not hijack Enter when an interactive button has focus, but navigates on canvas/body focus', () => {
    const onSelectNextGlyph = vi.fn();
    const onSelectPrevGlyph = vi.fn();
    const button = document.createElement('button');
    document.body.appendChild(button);
    button.focus();

    const { cleanup } = renderShortcuts(
      baseProps({
        onSelectNextGlyph,
        onSelectPrevGlyph,
      })
    );
    try {
      act(() => {
        button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      });
      expect(onSelectNextGlyph).not.toHaveBeenCalled();

      button.blur();
      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true })
        );
      });
      expect(onSelectNextGlyph).toHaveBeenCalledTimes(1);
      expect(onSelectPrevGlyph).toHaveBeenCalledTimes(1);
    } finally {
      button.remove();
      cleanup();
    }
  });

  it('H toggles only the crosshair, leaving highContrastCursor unchanged (L14)', () => {
    const onChangeGridSettings = vi.fn();
    const { cleanup } = renderShortcuts(
      baseProps({
        gridSettings: {
          ...gridSettings,
          showCursorCrosshair: false,
          highContrastCursor: true,
        },
        onChangeGridSettings,
      })
    );
    try {
      act(() => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'h', bubbles: true, cancelable: true })
        );
      });
      expect(onChangeGridSettings).toHaveBeenCalledTimes(1);
      const updater = onChangeGridSettings.mock.calls[0][0] as (
        prev: GridSettings
      ) => GridSettings;
      const next = updater({
        ...gridSettings,
        showCursorCrosshair: false,
        highContrastCursor: true,
      });
      expect(next.showCursorCrosshair).toBe(true);
      expect(next.highContrastCursor).toBe(true);
    } finally {
      cleanup();
    }
  });

  it('Alt+W toggles the outline-only display (L15)', () => {
    const setOutlineOnly = vi.fn();
    const { cleanup } = renderShortcuts(baseProps({ setOutlineOnly }));
    try {
      act(() => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'w', altKey: true, bubbles: true, cancelable: true })
        );
      });
      expect(setOutlineOnly).toHaveBeenCalledTimes(1);
      const updater = setOutlineOnly.mock.calls[0][0] as (prev: boolean) => boolean;
      expect(updater(false)).toBe(true);
    } finally {
      cleanup();
    }
  });
});

describe('useCanvasShortcuts: arrow-key nudge steps from preferences', () => {
  const pressArrow = (key: string, modifiers: { shiftKey?: boolean; altKey?: boolean } = {}) => {
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...modifiers })
      );
    });
  };

  it('uses the default steps 1 / 10 / 0.1 without a preferences provider', () => {
    const onNudgeSelection = vi.fn();
    const { cleanup } = renderShortcuts(
      baseProps({ selectedContourIds: ['c1'], onNudgeSelection })
    );
    try {
      pressArrow('ArrowRight');
      expect(onNudgeSelection).toHaveBeenCalledWith(1, 0);
      pressArrow('ArrowRight', { shiftKey: true });
      expect(onNudgeSelection).toHaveBeenCalledWith(10, 0);
      pressArrow('ArrowDown', { altKey: true });
      expect(onNudgeSelection).toHaveBeenCalledWith(0, 0.1);
    } finally {
      cleanup();
    }
  });

  it('uses the configured nudgeStep / nudgeShiftStep / nudgeAltStep', async () => {
    const { UserPreferencesProvider } = await import(
      '../../../contexts/UserPreferencesContext'
    );
    window.localStorage.setItem(
      'fcs_user_preferences_v1',
      JSON.stringify({ nudgeStep: 5, nudgeShiftStep: 25, nudgeAltStep: 0.5 })
    );
    const onNudgeSelection = vi.fn();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    function Harness() {
      useCanvasShortcuts(baseProps({ selectedContourIds: ['c1'], onNudgeSelection }));
      return null;
    }
    act(() => {
      root.render(
        <UserPreferencesProvider>
          <Harness />
        </UserPreferencesProvider>
      );
    });
    try {
      pressArrow('ArrowRight');
      expect(onNudgeSelection).toHaveBeenCalledWith(5, 0);
      pressArrow('ArrowUp', { shiftKey: true });
      expect(onNudgeSelection).toHaveBeenCalledWith(0, -25);
      pressArrow('ArrowLeft', { altKey: true });
      expect(onNudgeSelection).toHaveBeenCalledWith(-0.5, 0);
    } finally {
      act(() => {
        root.unmount();
      });
      container.remove();
      window.localStorage.removeItem('fcs_user_preferences_v1');
    }
  });
});

describe('useCanvasShortcuts: guideline/metric/ruler cancel and pen finish', () => {
  it('Escape cancels draggingGuidelineId before other actions', () => {
    const cancelGuidelineDrag = vi.fn();
    const handleCancelMetricsDrag = vi.fn();
    const setSelectedContourIds = vi.fn();
    const { cleanup } = renderShortcuts(
      baseProps({
        draggingGuidelineId: 'g1',
        cancelGuidelineDrag,
        draggingMetric: 'lsb',
        handleCancelMetricsDrag,
        selectedContourIds: ['c1'],
        setSelectedContourIds,
      })
    );
    try {
      pressEscape();
      expect(cancelGuidelineDrag).toHaveBeenCalledTimes(1);
      expect(handleCancelMetricsDrag).not.toHaveBeenCalled();
      expect(setSelectedContourIds).not.toHaveBeenCalled();
    } finally {
      cleanup();
    }
  });

  it('Escape cancels draggingMetric before clearing ruler or selection', () => {
    const handleCancelMetricsDrag = vi.fn();
    const setRulerMeasurement = vi.fn();
    const { cleanup } = renderShortcuts(
      baseProps({
        draggingMetric: 'rsb',
        handleCancelMetricsDrag,
        rulerMeasurement: { start: { x: 0, y: 0 }, end: { x: 100, y: 0 }, active: false },
        setRulerMeasurement,
      })
    );
    try {
      pressEscape();
      expect(handleCancelMetricsDrag).toHaveBeenCalledTimes(1);
      expect(setRulerMeasurement).not.toHaveBeenCalled();
    } finally {
      cleanup();
    }
  });

  it('Escape clears rulerMeasurement before clearing selection', () => {
    const setRulerMeasurement = vi.fn();
    const setSelectedContourIds = vi.fn();
    const { cleanup } = renderShortcuts(
      baseProps({
        rulerMeasurement: { start: { x: 0, y: 0 }, end: { x: 100, y: 0 }, active: false },
        setRulerMeasurement,
        selectedContourIds: ['c1'],
        setSelectedContourIds,
      })
    );
    try {
      pressEscape();
      expect(setRulerMeasurement).toHaveBeenCalledWith(null);
      expect(setSelectedContourIds).not.toHaveBeenCalled();
    } finally {
      cleanup();
    }
  });

  it('Escape cancels an active eraser drag before clearing selection', () => {
    const handleCancelEraser = vi.fn(() => true);
    const setSelectedContourIds = vi.fn();
    const { cleanup } = renderShortcuts(
      baseProps({
        toolMode: 'eraser',
        handleCancelEraser,
        selectedContourIds: ['c1'],
        setSelectedContourIds,
      })
    );
    try {
      pressEscape();
      expect(handleCancelEraser).toHaveBeenCalledTimes(1);
      expect(setSelectedContourIds).not.toHaveBeenCalled();
    } finally {
      cleanup();
    }
  });

  it('C key finishes a 2-node pen path as open instead of discarding it', () => {
    const handleFinishPenContour = vi.fn();
    const { cleanup } = renderShortcuts(
      baseProps({
        toolMode: 'pen',
        activePenContour: {
          id: 'pen1',
          closed: false,
          nodes: [
            { id: 'n1', x: 0, y: 0, type: 'corner' },
            { id: 'n2', x: 100, y: 0, type: 'corner' },
          ],
        },
        handleFinishPenContour,
      })
    );
    try {
      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }));
      });
      expect(handleFinishPenContour).toHaveBeenCalledWith(false);
    } finally {
      cleanup();
    }
  });
});

describe('useCanvasShortcuts: guideline/metric/ruler cancel and pen finish', () => {
  it('Escape cancels draggingGuidelineId before other actions', () => {
    const cancelGuidelineDrag = vi.fn();
    const handleCancelMetricsDrag = vi.fn();
    const setSelectedContourIds = vi.fn();
    const { cleanup } = renderShortcuts(
      baseProps({
        draggingGuidelineId: 'g1',
        cancelGuidelineDrag,
        draggingMetric: 'lsb',
        handleCancelMetricsDrag,
        selectedContourIds: ['c1'],
        setSelectedContourIds,
      })
    );
    try {
      pressEscape();
      expect(cancelGuidelineDrag).toHaveBeenCalledTimes(1);
      expect(handleCancelMetricsDrag).not.toHaveBeenCalled();
      expect(setSelectedContourIds).not.toHaveBeenCalled();
    } finally {
      cleanup();
    }
  });

  it('Escape cancels draggingMetric before clearing ruler or selection', () => {
    const handleCancelMetricsDrag = vi.fn();
    const setRulerMeasurement = vi.fn();
    const { cleanup } = renderShortcuts(
      baseProps({
        draggingMetric: 'rsb',
        handleCancelMetricsDrag,
        rulerMeasurement: { start: { x: 0, y: 0 }, end: { x: 100, y: 0 }, active: false },
        setRulerMeasurement,
      })
    );
    try {
      pressEscape();
      expect(handleCancelMetricsDrag).toHaveBeenCalledTimes(1);
      expect(setRulerMeasurement).not.toHaveBeenCalled();
    } finally {
      cleanup();
    }
  });

  it('Escape clears rulerMeasurement before clearing selection', () => {
    const setRulerMeasurement = vi.fn();
    const setSelectedContourIds = vi.fn();
    const { cleanup } = renderShortcuts(
      baseProps({
        rulerMeasurement: { start: { x: 0, y: 0 }, end: { x: 100, y: 0 }, active: false },
        setRulerMeasurement,
        selectedContourIds: ['c1'],
        setSelectedContourIds,
      })
    );
    try {
      pressEscape();
      expect(setRulerMeasurement).toHaveBeenCalledWith(null);
      expect(setSelectedContourIds).not.toHaveBeenCalled();
    } finally {
      cleanup();
    }
  });

  it('C key finishes a 2-node pen path as open instead of discarding it', () => {
    const handleFinishPenContour = vi.fn();
    const { cleanup } = renderShortcuts(
      baseProps({
        toolMode: 'pen',
        activePenContour: {
          id: 'pen1',
          closed: false,
          nodes: [
            { id: 'n1', x: 0, y: 0, type: 'corner' },
            { id: 'n2', x: 100, y: 0, type: 'corner' },
          ],
        },
        handleFinishPenContour,
      })
    );
    try {
      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true, cancelable: true }));
      });
      expect(handleFinishPenContour).toHaveBeenCalledWith(false);
    } finally {
      cleanup();
    }
  });
});
