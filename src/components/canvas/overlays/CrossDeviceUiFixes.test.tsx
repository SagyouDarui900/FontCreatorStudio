// @vitest-environment jsdom
import React, { useRef } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CanvasToastNotification } from './CanvasToastNotification';
import { CanvasTouchLoupe } from './CanvasTouchLoupe';
import { useCanvasCursorAndMenu } from '../hooks/useCanvasCursorAndMenu';
import { MobileShapeMenuSheet } from '../../toolbar/MobileShapeMenuSheet';
import { SHAPE_TOOLS } from '../../toolbar/toolbarConstants';
import { getThemeClasses } from '../../../utils/theme';
import { UserPreferencesProvider } from '../../../contexts/UserPreferencesContext';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function render(node: React.ReactElement) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  act(() => {
    root.render(node);
  });
  return {
    container,
    cleanup: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

describe('Cross-device UI & gesture regression checks', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('closes open mobile toolbar sheets when crossing into desktop breakpoint (>= 640px)', () => {
    let matchesDesktop = false;
    let changeHandler: ((ev: MediaQueryListEvent) => void) | null = null;
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 390,
    });
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
      matches: query.includes('640px') ? matchesDesktop : false,
      media: query,
      onchange: null,
      addEventListener: (_event: string, listener: EventListenerOrEventListenerObject) => {
        changeHandler = listener as (ev: MediaQueryListEvent) => void;
      },
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    const onClose = vi.fn();
    const sheetRef = React.createRef<HTMLDivElement | null>();

    const { cleanup } = render(
      <UserPreferencesProvider>
        <MobileShapeMenuSheet
          isOpen={true}
          onClose={onClose}
          sheetRef={sheetRef}
          themeClasses={getThemeClasses('light')}
          isLight={true}
          toolMode="circle"
          setToolMode={vi.fn()}
          setLastSelectedShape={vi.fn()}
          SHAPE_TOOLS={SHAPE_TOOLS}
        />
      </UserPreferencesProvider>
    );
    expect(onClose).not.toHaveBeenCalled();

    matchesDesktop = true;
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 844,
    });
    act(() => {
      changeHandler?.({ matches: true } as MediaQueryListEvent);
    });

    expect(onClose).toHaveBeenCalledTimes(1);
    cleanup();
  });

  it('suppresses touch long-press context menu when pen is active even with palmRejectionMode=off', () => {
    vi.useFakeTimers();
    const isPenDrawingRef = { current: true };
    const lastPenActiveTimeRef = { current: Date.now() };
    const isAnyModalOpenRef = { current: false };
    const isTwoFingerGestureRef = { current: false };
    const nodeDragSessionRef = { current: null };
    const zoomRef = { current: 1 };
    const setContextMenuState = vi.fn();

    let hookResult!: ReturnType<typeof useCanvasCursorAndMenu>;
    const Harness: React.FC = () => {
      hookResult = useCanvasCursorAndMenu({
        gridSettings: { showCursorCrosshair: true, highContrastCursor: false },
        toolMode: 'select',
        eraserMode: 'partial',
        isPanning: false,
        isSpacePressed: false,
        isShapeTool: false,
        screenToCanvas: (x, y) => ({ x, y }),
        contours: [],
        zoom: 1,
        zoomRef,
        activePenContour: null,
        selectedContourIds: [],
        selectedNodeIds: [],
        handleNodeDragCancel: () => false,
        cancelTransformSession: vi.fn(),
        handleFinishPenContour: vi.fn(),
        handleResetPenContour: vi.fn(),
        marqueeSelection: null,
        setMarqueeSelection: vi.fn(),
        setSelectedContourIds: vi.fn(),
        setSelectedContourId: vi.fn(),
        setSelectedNodeId: vi.fn(),
        setSelectedNodeIds: vi.fn(),
        setSelectedHandleType: vi.fn(),
        isAnyModalOpenRef,
        isTwoFingerGestureRef,
        nodeDragSessionRef,
        lastPenActiveTimeRef,
        isPenDrawingRef,
        palmRejectionMode: 'off',
        longPressDelayMs: 300,
        setContextMenuState,
      });
      return null;
    };

    const { cleanup } = render(<Harness />);
    const fakeTouchTarget = document.createElement('div');
    act(() => {
      hookResult.handleCanvasTouchStart({
        touches: [{ clientX: 120, clientY: 140 }],
        target: fakeTouchTarget,
      } as unknown as React.TouchEvent<HTMLDivElement>);
      vi.advanceTimersByTime(400);
    });

    expect(setContextMenuState).not.toHaveBeenCalled();
    cleanup();
  });

  it('offsets CanvasToastNotification above MobileSelectionActionBar when contours are selected', () => {
    const { container, cleanup } = render(
      <CanvasToastNotification
        canvasToast={{ message: '選択を複製しました' }}
        isLight={true}
        side="right"
        hasSelectionBar={true}
      />
    );
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.className).toContain('max-sm:bottom-16');
    cleanup();
  });

  it('clamps CanvasTouchLoupe within the canvas container top boundary', () => {
    const Harness: React.FC = () => {
      const containerRef = useRef<HTMLDivElement | null>({
        getBoundingClientRect: () => ({
          left: 16,
          top: 132,
          right: 380,
          bottom: 600,
          width: 364,
          height: 468,
          x: 16,
          y: 132,
          toJSON: () => ({}),
        }),
      } as unknown as HTMLDivElement);
      return (
        <UserPreferencesProvider>
          <CanvasTouchLoupe
            enabled={true}
            touchLoupeState={{
              visible: true,
              screenX: 100,
              screenY: 145,
              canvasPos: { x: 200, y: 200 },
            }}
            contours={[]}
            theme="light"
            isOutlineMode={false}
            containerRef={containerRef}
          />
        </UserPreferencesProvider>
      );
    };

    const { container, cleanup } = render(<Harness />);
    const loupe = container.querySelector('.rounded-full.border-2') as HTMLElement;
    expect(loupe).not.toBeNull();
    // 132 (container top) + 8 = 140px
    expect(parseInt(loupe.style.top, 10)).toBeGreaterThanOrEqual(140);
    cleanup();
  });
});
