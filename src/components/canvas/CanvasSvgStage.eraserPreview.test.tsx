// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { CanvasSvgStage } from './CanvasSvgStage';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function renderStage(props: Record<string, unknown>) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const noop = vi.fn();
  const ref = { current: null };
  const baseProps: Record<string, unknown> = {
    canvasGroupRef: ref,
    pan: { x: 0, y: 0 },
    zoom: 1,
    panRef: { current: { x: 0, y: 0 } },
    zoomRef: { current: 1 },
    upm: 1000,
    theme: 'light',
    isLight: true,
    selectionColor: '#0284c7',
    inkFillColor: '#000000',
    getCanvasCursor: () => 'default',
    handlePointerDown: noop,
    handlePointerMove: noop,
    handlePointerUp: noop,
    handlePointerCancel: noop,
    handlePointerLeave: noop,
    handleLostPointerCapture: noop,
    isAnyModalOpen: false,
    screenToCanvas: (x: number, y: number) => ({ x, y }),
    toolMode: 'eraser',
    generalCrosshairRef: ref,
    drawingReticleRef: ref,
    eraserReticleRef: ref,
    isSpacePressed: false,
    isPanning: false,
    gridSettings: {
      showGrid: true,
      gridSize: 100,
      gridOpacity: 1,
      showRulers: false,
      showCursorCrosshair: false,
      showMetrics: false,
    },
    activeChar: 'あ',
    selectedUnicode: null,
    advanceWidth: 1000,
    lsb: 0,
    overlaySettings: {},
    project: { metadata: {} },
    traceSettings: null,
    handlePointerDownTraceImage: noop,
    handlePointerDownTraceResize: noop,
    handleResetTracePosition: noop,
    isResizingTrace: false,
    customGuidelines: [],
    isGuideEraserActive: false,
    lockGuidelines: false,
    isShapeTool: false,
    handlePointerDownGuide: noop,
    handleDoubleClickGuide: noop,
    handleDeleteGuideline: noop,
    rulerMeasurement: null,
    handleDrawRulerAsStroke: noop,
    handleConvertRulerToGuideline: noop,
    setRulerMeasurement: noop,
    contours: [],
    contoursRef: { current: [] },
    isOutlineMode: false,
    selectedContourIds: [],
    onChangeContours: noop,
    setSelectedContourId: noop,
    setSelectedContourIds: noop,
    selectedContourId: null,
    selectedNodeId: null,
    selectedNodeIds: [],
    setSelectedNodeId: noop,
    selectedHandleType: null,
    setSelectedHandleType: noop,
    nodeDragSessionRef: ref,
    onCommitHistory: noop,
    showCanvasToast: noop,
    handleTransformPointerDown: noop,
    marqueeSelection: null,
    activeBrushPathRef: ref,
    activeEraserPathRef: ref,
    activeEraserGuideRef: ref,
    eraserSize: 8,
    activeShapeContours: [],
    rotateDisplayAngle: null,
    showNodes: false,
    eraserMode: 'cut',
    eraserStraightMode: false,
    isEraserStraightDrag: false,
    nodeStyle: 'clean',
    startNodeOrHandleDrag: noop,
    handleToggleNodeType: noop,
    activePenContour: null,
    penSvgPath: '',
    penStrokeWidth: 2,
    penCapStyle: 'round',
    brushWidth: 10,
    activeSnapGuides: [],
    ...props,
  };
  act(() => {
    root.render(<CanvasSvgStage {...(baseProps as any)} />);
  });
  const cleanup = () => {
    act(() => {
      root.unmount();
    });
    container.remove();
  };
  return { container, cleanup };
}

function eraserPreviewLinecap(container: HTMLElement): string | null {
  const path = container.querySelector('path[stroke="#f43f5e"]');
  expect(path).toBeTruthy();
  return path!.getAttribute('stroke-linecap');
}

describe('CanvasSvgStage eraser cut preview (L1)', () => {
  it('shows flat line ends while a Shift straight drag is in progress', () => {
    const { container, cleanup } = renderStage({
      eraserMode: 'cut',
      eraserStraightMode: false,
      isEraserStraightDrag: true,
    });
    try {
      expect(eraserPreviewLinecap(container)).toBe('butt');
    } finally {
      cleanup();
    }
  });

  it('shows round line ends for a freehand cut drag', () => {
    const { container, cleanup } = renderStage({
      eraserMode: 'cut',
      eraserStraightMode: false,
      isEraserStraightDrag: false,
    });
    try {
      expect(eraserPreviewLinecap(container)).toBe('round');
    } finally {
      cleanup();
    }
  });

  it('shows flat line ends when the straight toggle is on', () => {
    const { container, cleanup } = renderStage({
      eraserMode: 'cut',
      eraserStraightMode: true,
      isEraserStraightDrag: false,
    });
    try {
      expect(eraserPreviewLinecap(container)).toBe('butt');
    } finally {
      cleanup();
    }
  });
});
