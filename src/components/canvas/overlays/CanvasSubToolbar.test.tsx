// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CanvasSubToolbar } from './CanvasSubToolbar';
import { PenSubToolbar } from '../subtoolbars/PenSubToolbar';
import { CanvasTouchLoupe } from './CanvasTouchLoupe';
import * as viewportStore from '../viewportStore';
import { getThemeClasses } from '../../../utils/theme';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe('CanvasSubToolbar ResizeObserver scheduling', () => {
  let container: HTMLDivElement;
  let resizeCallback: ResizeObserverCallback | null = null;
  let disconnectSpy: ReturnType<typeof vi.fn<() => void>>;
  let rafQueue: Array<{ id: number; cb: FrameRequestCallback }>;
  let nextRafId: number;
  let cancelRafSpy: ReturnType<typeof vi.fn<(id: number) => void>>;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    resizeCallback = null;
    disconnectSpy = vi.fn<() => void>();
    rafQueue = [];
    nextRafId = 1;
    cancelRafSpy = vi.fn<(id: number) => void>((id: number) => {
      rafQueue = rafQueue.filter((item) => item.id !== id);
    });

    vi.stubGlobal(
      'ResizeObserver',
      class MockResizeObserver {
        constructor(cb: ResizeObserverCallback) {
          resizeCallback = cb;
        }
        observe() {}
        unobserve() {}
        disconnect() {
          disconnectSpy();
        }
      }
    );

    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      const id = nextRafId++;
      rafQueue.push({ id, cb });
      return id;
    });
    vi.stubGlobal('cancelAnimationFrame', cancelRafSpy);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    container.remove();
  });

  function flushRaf() {
    const items = [...rafQueue];
    rafQueue = [];
    for (const item of items) {
      item.cb(16);
    }
  }

  function renderSubToolbar() {
    const root = createRoot(container);
    act(() => {
      root.render(
        <CanvasSubToolbar
          isMobileFocusMode={false}
          showSubToolbar={true}
          handleToggleSubToolbar={vi.fn()}
          themeClasses={getThemeClasses('light')}
          isLight={true}
          activeChar="あ"
          selectedUnicode={0x3042}
          showCanvasToast={vi.fn()}
          showNodes={true}
          setShowNodes={vi.fn()}
          isOutlineMode={false}
          setOutlineOnly={vi.fn()}
          gridSettings={{
            showGrid: true,
            gridSize: 100,
            gridOpacity: 0.5,
            snapToGrid: false,
            snapToGuides: false,
            showMetrics: true,
          }}
          toolMode="brush"
          setShowMobileBrushSheet={vi.fn()}
          brushStyle="brush"
          brushWidth={48}
          pressureSensitivity="normal"
          isStylusActive={false}
          liveStylusPressure={null}
          autoResolveBrushOverlap={false}
          setAutoResolveBrushOverlap={vi.fn()}
          autoUnionBrush={false}
          setAutoUnionBrush={vi.fn()}
          brushStraightMode={false}
          setBrushStraightMode={vi.fn()}
          autoSmoothBrush={true}
          setAutoSmoothBrush={vi.fn()}
          smoothStrength="standard"
          setSmoothStrength={vi.fn()}
          handleStraightenWobblySelected={vi.fn()}
          penMode="bezier"
          penStrokeWidth={40}
          handleSetPenStrokeWidth={vi.fn()}
          penCapStyle="round"
          handleSetPenCapStyle={vi.fn()}
          eraserMode="stroke"
          setEraserMode={vi.fn()}
          eraserSize={40}
          setEraserSize={vi.fn()}
          isShapeTool={false}
          rulerMeasurement={null}
          handleDrawRulerAsStroke={vi.fn()}
          handleConvertRulerToGuideline={vi.fn()}
          setRulerMeasurement={vi.fn()}
          customGuidelines={[]}
          setCustomGuidelines={vi.fn()}
          lockGuidelines={false}
          setLockGuidelines={vi.fn()}
          contours={[]}
          handleClearAll={vi.fn()}
          selectedContourIds={[]}
          selectedContourId={null}
          setSelectedContourIds={vi.fn()}
          setSelectedContourId={vi.fn()}
          selectedNodeId={null}
          setSelectedNodeId={vi.fn()}
          setSelectedHandleType={vi.fn()}
          handleRotateSelected={vi.fn()}
          handleFlipHSelected={vi.fn()}
          handleFlipVSelected={vi.fn()}
          handleMergeSelectedContours={vi.fn()}
          handleDuplicateSelected={vi.fn()}
          handleDeleteSelected={vi.fn()}
          handleSmoothStrokeSelected={vi.fn()}
          handleSimplifySelected={vi.fn()}
          handleExpandStrokeSelected={vi.fn()}
          handleSubtractSelectedContours={vi.fn()}
          handleIntersectSelectedContours={vi.fn()}
          handleSlantSelected={vi.fn()}
          handleReverseWindingSelected={vi.fn()}
          handleConvertToSmoothSelected={vi.fn()}
          handleConvertToCornersSelected={vi.fn()}
          handleToggleNodeType={vi.fn()}
          handleDeleteSelectedNode={vi.fn()}
          handleClearAllGuidelines={vi.fn()}
          isGuideEraserActive={false}
          setIsGuideEraserActive={vi.fn()}
          nodeStyle="clean"
          setNodeStyle={vi.fn()}
          smoothPreserveCorners={true}
          setSmoothPreserveCorners={vi.fn()}
          isShiftLockRatio={false}
          setIsShiftLockRatio={vi.fn()}
          isAltFromCenter={false}
          setIsAltFromCenter={vi.fn()}
        />
      );
    });
    return root;
  }

  it('defers scroll-button state updates from ResizeObserver until requestAnimationFrame and cancels on unmount', () => {
    const root = renderSubToolbar();

    const track = container.querySelector('.overflow-x-auto') as HTMLElement | null;
    expect(track).not.toBeNull();

    Object.defineProperty(track!, 'clientWidth', { configurable: true, value: 400 });
    Object.defineProperty(track!, 'scrollWidth', { configurable: true, value: 800 });
    Object.defineProperty(track!, 'scrollLeft', { configurable: true, value: 0 });

    // Trigger ResizeObserver notifications multiple times before next animation frame
    act(() => {
      resizeCallback?.([], {} as ResizeObserver);
      resizeCallback?.([], {} as ResizeObserver);
    });

    // Should be deduplicated to a single rAF and NOT mutate scroll buttons synchronously
    expect(rafQueue).toHaveLength(1);
    const rightBtnBefore = container.querySelector(
      'button[title="ツールバーを右へスクロール"]'
    ) as HTMLButtonElement | null;
    expect(rightBtnBefore).not.toBeNull();
    expect(rightBtnBefore?.disabled).toBe(true);

    // Flushing rAF applies the updated scroll button state
    act(() => {
      flushRaf();
    });
    const rightBtnAfter = container.querySelector(
      'button[title="ツールバーを右へスクロール"]'
    ) as HTMLButtonElement | null;
    expect(rightBtnAfter).not.toBeNull();
    expect(rightBtnAfter?.disabled).toBe(false);

    // Queue another resize and unmount before rAF runs
    act(() => {
      resizeCallback?.([], {} as ResizeObserver);
    });
    expect(rafQueue).toHaveLength(1);

    act(() => {
      root.unmount();
    });
    expect(cancelRafSpy).toHaveBeenCalledTimes(1);
    expect(disconnectSpy).toHaveBeenCalledTimes(1);
  });

  it('collapses to 0px when showSubToolbar is false and shows fixed tool badge + single-row scroll track when visible', () => {
    const root = createRoot(container);
    act(() => {
      root.render(
        <CanvasSubToolbar
          isMobileFocusMode={false}
          showSubToolbar={false}
          handleToggleSubToolbar={vi.fn()}
          themeClasses={getThemeClasses('light')}
          isLight={true}
          activeChar="あ"
          selectedUnicode={0x3042}
          showCanvasToast={vi.fn()}
          showNodes={true}
          setShowNodes={vi.fn()}
          isOutlineMode={false}
          setOutlineOnly={vi.fn()}
          gridSettings={{
            showGrid: true,
            gridSize: 100,
            gridOpacity: 0.5,
            snapToGrid: false,
            snapToGuides: false,
            showMetrics: true,
          }}
          toolMode="pen"
          setShowMobileBrushSheet={vi.fn()}
          brushStyle="brush"
          brushWidth={48}
          pressureSensitivity="normal"
          isStylusActive={false}
          liveStylusPressure={null}
          autoResolveBrushOverlap={false}
          setAutoResolveBrushOverlap={vi.fn()}
          autoUnionBrush={false}
          setAutoUnionBrush={vi.fn()}
          brushStraightMode={false}
          setBrushStraightMode={vi.fn()}
          autoSmoothBrush={true}
          setAutoSmoothBrush={vi.fn()}
          smoothStrength="standard"
          setSmoothStrength={vi.fn()}
          handleStraightenWobblySelected={vi.fn()}
          penMode="bezier"
          penStrokeWidth={40}
          handleSetPenStrokeWidth={vi.fn()}
          penCapStyle="round"
          handleSetPenCapStyle={vi.fn()}
          eraserMode="stroke"
          setEraserMode={vi.fn()}
          eraserSize={40}
          setEraserSize={vi.fn()}
          isShapeTool={false}
          rulerMeasurement={null}
          handleDrawRulerAsStroke={vi.fn()}
          handleConvertRulerToGuideline={vi.fn()}
          setRulerMeasurement={vi.fn()}
          customGuidelines={[]}
          setCustomGuidelines={vi.fn()}
          lockGuidelines={false}
          setLockGuidelines={vi.fn()}
          contours={[]}
          handleClearAll={vi.fn()}
          selectedContourIds={[]}
          selectedContourId={null}
          setSelectedContourIds={vi.fn()}
          setSelectedContourId={vi.fn()}
          selectedNodeId={null}
          setSelectedNodeId={vi.fn()}
          setSelectedHandleType={vi.fn()}
          handleRotateSelected={vi.fn()}
          handleFlipHSelected={vi.fn()}
          handleFlipVSelected={vi.fn()}
          handleMergeSelectedContours={vi.fn()}
          handleDuplicateSelected={vi.fn()}
          handleDeleteSelected={vi.fn()}
          handleSmoothStrokeSelected={vi.fn()}
          handleSimplifySelected={vi.fn()}
          handleExpandStrokeSelected={vi.fn()}
          handleSubtractSelectedContours={vi.fn()}
          handleIntersectSelectedContours={vi.fn()}
          handleSlantSelected={vi.fn()}
          handleReverseWindingSelected={vi.fn()}
          handleConvertToSmoothSelected={vi.fn()}
          handleConvertToCornersSelected={vi.fn()}
          handleToggleNodeType={vi.fn()}
          handleDeleteSelectedNode={vi.fn()}
          handleClearAllGuidelines={vi.fn()}
          isGuideEraserActive={false}
          setIsGuideEraserActive={vi.fn()}
          nodeStyle="clean"
          setNodeStyle={vi.fn()}
          smoothPreserveCorners={true}
          setSmoothPreserveCorners={vi.fn()}
          isShiftLockRatio={false}
          setIsShiftLockRatio={vi.fn()}
          isAltFromCenter={false}
          setIsAltFromCenter={vi.fn()}
        />
      );
    });

    expect(container.innerHTML).toBe('');

    act(() => {
      root.render(
        <CanvasSubToolbar
          isMobileFocusMode={false}
          showSubToolbar={true}
          handleToggleSubToolbar={vi.fn()}
          themeClasses={getThemeClasses('light')}
          isLight={true}
          activeChar="あ"
          selectedUnicode={0x3042}
          showCanvasToast={vi.fn()}
          showNodes={true}
          setShowNodes={vi.fn()}
          isOutlineMode={false}
          setOutlineOnly={vi.fn()}
          gridSettings={{
            showGrid: true,
            gridSize: 100,
            gridOpacity: 0.5,
            snapToGrid: false,
            snapToGuides: false,
            showMetrics: true,
          }}
          toolMode="pen"
          setShowMobileBrushSheet={vi.fn()}
          brushStyle="brush"
          brushWidth={48}
          pressureSensitivity="normal"
          isStylusActive={false}
          liveStylusPressure={null}
          autoResolveBrushOverlap={false}
          setAutoResolveBrushOverlap={vi.fn()}
          autoUnionBrush={false}
          setAutoUnionBrush={vi.fn()}
          brushStraightMode={false}
          setBrushStraightMode={vi.fn()}
          autoSmoothBrush={true}
          setAutoSmoothBrush={vi.fn()}
          smoothStrength="standard"
          setSmoothStrength={vi.fn()}
          handleStraightenWobblySelected={vi.fn()}
          penMode="bezier"
          penStrokeWidth={40}
          handleSetPenStrokeWidth={vi.fn()}
          penCapStyle="round"
          handleSetPenCapStyle={vi.fn()}
          eraserMode="stroke"
          setEraserMode={vi.fn()}
          eraserSize={40}
          setEraserSize={vi.fn()}
          isShapeTool={false}
          rulerMeasurement={null}
          handleDrawRulerAsStroke={vi.fn()}
          handleConvertRulerToGuideline={vi.fn()}
          setRulerMeasurement={vi.fn()}
          customGuidelines={[]}
          setCustomGuidelines={vi.fn()}
          lockGuidelines={false}
          setLockGuidelines={vi.fn()}
          contours={[]}
          handleClearAll={vi.fn()}
          selectedContourIds={[]}
          selectedContourId={null}
          setSelectedContourIds={vi.fn()}
          setSelectedContourId={vi.fn()}
          selectedNodeId={null}
          setSelectedNodeId={vi.fn()}
          setSelectedHandleType={vi.fn()}
          handleRotateSelected={vi.fn()}
          handleFlipHSelected={vi.fn()}
          handleFlipVSelected={vi.fn()}
          handleMergeSelectedContours={vi.fn()}
          handleDuplicateSelected={vi.fn()}
          handleDeleteSelected={vi.fn()}
          handleSmoothStrokeSelected={vi.fn()}
          handleSimplifySelected={vi.fn()}
          handleExpandStrokeSelected={vi.fn()}
          handleSubtractSelectedContours={vi.fn()}
          handleIntersectSelectedContours={vi.fn()}
          handleSlantSelected={vi.fn()}
          handleReverseWindingSelected={vi.fn()}
          handleConvertToSmoothSelected={vi.fn()}
          handleConvertToCornersSelected={vi.fn()}
          handleToggleNodeType={vi.fn()}
          handleDeleteSelectedNode={vi.fn()}
          handleClearAllGuidelines={vi.fn()}
          isGuideEraserActive={false}
          setIsGuideEraserActive={vi.fn()}
          nodeStyle="clean"
          setNodeStyle={vi.fn()}
          smoothPreserveCorners={true}
          setSmoothPreserveCorners={vi.fn()}
          isShiftLockRatio={false}
          setIsShiftLockRatio={vi.fn()}
          isAltFromCenter={false}
          setIsAltFromCenter={vi.fn()}
        />
      );
    });

    const track = container.querySelector('.overflow-x-auto') as HTMLElement | null;
    expect(track).not.toBeNull();
    expect(track?.className).not.toContain('xl:flex-wrap');
    expect(container.textContent).toContain('ペン');
    expect(container.textContent).toContain('曲線');

    act(() => {
      root.unmount();
    });
  });

  it('toggles touch loupe ON/OFF from PenSubToolbar and respects enabled flag in CanvasTouchLoupe', () => {
    const root = createRoot(container);
    const onToggle = vi.fn();

    act(() => {
      root.render(
        <>
          <PenSubToolbar
            penMode="bezier"
            setPenMode={vi.fn()}
            penStrokeWidth={30}
            handleSetPenStrokeWidth={vi.fn()}
            penCapStyle="round"
            handleSetPenCapStyle={vi.fn()}
            showTouchLoupe={true}
            handleToggleTouchLoupe={onToggle}
          />
          <CanvasTouchLoupe
            enabled={false}
            touchLoupeState={{ visible: true, screenX: 120, screenY: 200, canvasPos: { x: 250, y: 250 } }}
            contours={[]}
            theme="light"
            isOutlineMode={false}
          />
        </>
      );
    });

    const btn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('拡大鏡: ON')
    );
    expect(btn).toBeTruthy();
    expect(btn?.getAttribute('aria-pressed')).toBe('true');
    expect(container.textContent).not.toContain('X:250 Y:250');

    act(() => {
      btn!.click();
    });
    expect(onToggle).toHaveBeenCalledTimes(1);

    act(() => {
      root.render(
        <>
          <PenSubToolbar
            penMode="bezier"
            setPenMode={vi.fn()}
            penStrokeWidth={30}
            handleSetPenStrokeWidth={vi.fn()}
            penCapStyle="round"
            handleSetPenCapStyle={vi.fn()}
            showTouchLoupe={false}
            handleToggleTouchLoupe={onToggle}
          />
          <CanvasTouchLoupe
            enabled={true}
            touchLoupeState={{ visible: true, screenX: 120, screenY: 200, canvasPos: { x: 250, y: 250 } }}
            contours={[]}
            theme="light"
            isOutlineMode={false}
          />
        </>
      );
    });

    const offBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('拡大鏡: OFF')
    );
    expect(offBtn).toBeTruthy();
    expect(offBtn?.getAttribute('aria-pressed')).toBe('false');
    expect(container.textContent).toContain('X:250 Y:250');

    act(() => {
      root.unmount();
    });
  });

  it('does not subscribe to live viewport updates while CanvasTouchLoupe is hidden', () => {
    const root = createRoot(container);
    const zoomHookSpy = vi.spyOn(viewportStore, 'useLiveViewportZoom');

    act(() => {
      root.render(
        <CanvasTouchLoupe
          enabled={true}
          touchLoupeState={{ visible: false, screenX: 0, screenY: 0, canvasPos: null }}
          contours={[]}
          theme="light"
          isOutlineMode={false}
        />
      );
    });
    expect(zoomHookSpy).not.toHaveBeenCalled();

    act(() => {
      root.render(
        <CanvasTouchLoupe
          enabled={true}
          touchLoupeState={{ visible: true, screenX: 120, screenY: 200, canvasPos: { x: 250, y: 250 } }}
          contours={[]}
          theme="light"
          isOutlineMode={false}
        />
      );
    });
    expect(zoomHookSpy).toHaveBeenCalledTimes(1);

    act(() => {
      root.unmount();
    });
  });
});
