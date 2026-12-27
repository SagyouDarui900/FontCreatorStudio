// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CanvasStatusBar } from './CanvasStatusBar';
import { PathContour } from '../../../types';
import { setHoverCanvasPos } from '../hoverStore';
import { clearLiveViewport, setLiveViewport } from '../viewportStore';
import { UserPreferencesProvider } from '../../../contexts/UserPreferencesContext';
import { DEFAULT_USER_PREFERENCES, saveUserPreferences } from '../../../utils/userPreferences';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe('CanvasStatusBar workspace controls & rightmost legend', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
    localStorage.clear();
  });

  const baseTraceSettings = {
    enabled: false,
    type: 'char' as const,
    text: '',
    fontFamily: 'sans-serif',
    fontSize: 800,
    opacity: 0.3,
    scale: 1,
    offsetX: 0,
    offsetY: 0,
  };

  it('renders prev/next glyph nav, completedGlyphCount, snap/grid/outline aria-pressed toggles, and keeps 凡例 rightmost', () => {
    const onSelectPrevGlyph = vi.fn();
    const onSelectNextGlyph = vi.fn();
    const onToggleOutline = vi.fn();
    const onChangeGridSettings = vi.fn();
    const root = createRoot(container);

    act(() => {
      root.render(
        <CanvasStatusBar
          isLight={true}
          toolMode="select"
          isSpacePressed={false}
          activeChar="あ"
          selectedUnicode={0x3042}
          onSelectPrevGlyph={onSelectPrevGlyph}
          onSelectNextGlyph={onSelectNextGlyph}
          setIsMobileAuxMenuOpen={vi.fn()}
          resetView={vi.fn()}
          handleZoomStep={vi.fn()}
          zoom={1}
          showCanvasToast={vi.fn()}
          palmRejectionMode="auto"
          handleSetPalmRejectionMode={vi.fn()}
          traceSettings={baseTraceSettings}
          handleResetTracePosition={vi.fn()}
          contours={[]}
          isOutlineMode={true}
          setOutlineOnly={onToggleOutline}
          showGuideAssist={false}
          handleToggleGuideAssist={vi.fn()}
          completedGlyphCount={42}
          gridSettings={{
            showGrid: true,
            gridSize: 100,
            gridOpacity: 0.5,
            snapToGrid: true,
            snapToGuides: false,
            showMetrics: true,
          }}
          onChangeGridSettings={onChangeGridSettings}
          onOpenGuidesSheet={vi.fn()}
        />
      );
    });

    expect(container.textContent).toContain('作成42字');

    const prevBtn = container.querySelector('button[aria-label="前の文字へ移動"]') as HTMLButtonElement | null;
    const nextBtn = container.querySelector('button[aria-label="次の文字へ移動"]') as HTMLButtonElement | null;
    expect(prevBtn).not.toBeNull();
    expect(nextBtn).not.toBeNull();

    const snapBtn = container.querySelector('button[title="グリッドに吸着: ON"]') as HTMLButtonElement | null;
    const outlineBtn = container.querySelector('button[title="輪郭表示: ON"]') as HTMLButtonElement | null;
    expect(snapBtn?.getAttribute('aria-pressed')).toBe('true');
    expect(outlineBtn?.getAttribute('aria-pressed')).toBe('true');

    // Legend button must be the last button in both desktop and mobile containers
    const desktopRow = container.querySelector('.hidden.sm\\:flex');
    const mobileRow = container.querySelector('.flex.sm\\:hidden');
    const desktopButtons = Array.from(desktopRow?.querySelectorAll('button') || []);
    const mobileButtons = Array.from(mobileRow?.querySelectorAll('button') || []);
    expect(desktopButtons[desktopButtons.length - 1]?.textContent).toContain('凡例');
    expect(mobileButtons[mobileButtons.length - 1]?.textContent).toContain('凡例');

    act(() => {
      prevBtn!.click();
      nextBtn!.click();
      outlineBtn!.click();
    });
    expect(onSelectPrevGlyph).toHaveBeenCalledTimes(1);
    expect(onSelectNextGlyph).toHaveBeenCalledTimes(1);
    expect(onToggleOutline).toHaveBeenCalledWith(false);

    act(() => {
      root.unmount();
    });
  });

  it('displays active Pen quick actions (node count, undo node, finish stroke/close, reset) inline', () => {
    const handleUndoPenNode = vi.fn();
    const handleFinishPenContour = vi.fn();
    const handleResetPenContour = vi.fn();
    const activePenContour: PathContour = {
      id: 'active-pen',
      closed: false,
      nodes: [
        { id: 'n1', x: 100, y: 100, type: 'corner' },
        { id: 'n2', x: 200, y: 100, type: 'corner' },
        { id: 'n3', x: 200, y: 200, type: 'corner' },
      ],
    };

    const root = createRoot(container);
    act(() => {
      root.render(
        <CanvasStatusBar
          isLight={true}
          toolMode="pen"
          isSpacePressed={false}
          setIsMobileAuxMenuOpen={vi.fn()}
          resetView={vi.fn()}
          handleZoomStep={vi.fn()}
          zoom={1}
          showCanvasToast={vi.fn()}
          palmRejectionMode="auto"
          handleSetPalmRejectionMode={vi.fn()}
          traceSettings={baseTraceSettings}
          handleResetTracePosition={vi.fn()}
          isOutlineMode={false}
          setOutlineOnly={vi.fn()}
          showGuideAssist={false}
          handleToggleGuideAssist={vi.fn()}
          activePenContour={activePenContour}
          penStrokeWidth={36}
          handleFinishPenContour={handleFinishPenContour}
          handleUndoPenNode={handleUndoPenNode}
          handleResetPenContour={handleResetPenContour}
        />
      );
    });

    expect(container.textContent).toContain('3点');
    const undoBtn = container.querySelector('button[title*="直前の1点を削除"]') as HTMLButtonElement | null;
    const strokeFinishBtn = container.querySelector('button[title*="線として確定"]') as HTMLButtonElement | null;
    const closeFinishBtn = container.querySelector('button[title*="閉じた塗り輪郭として確定"]') as HTMLButtonElement | null;
    const resetBtn = container.querySelector('button[title*="パスを破棄"]') as HTMLButtonElement | null;

    expect(undoBtn).not.toBeNull();
    expect(strokeFinishBtn).not.toBeNull();
    expect(closeFinishBtn).not.toBeNull();
    expect(resetBtn).not.toBeNull();

    act(() => {
      undoBtn!.click();
      strokeFinishBtn!.click();
      closeFinishBtn!.click();
      resetBtn!.click();
    });
    expect(handleUndoPenNode).toHaveBeenCalledTimes(1);
    expect(handleFinishPenContour).toHaveBeenCalledWith(false);
    expect(handleFinishPenContour).toHaveBeenCalledWith(true);
    expect(handleResetPenContour).toHaveBeenCalledTimes(1);

    act(() => {
      root.unmount();
    });
  });

  it('rounds hover coordinates cleanly and dismisses GuideAssistOverlay on Escape or outside pointerdown', () => {
    const handleToggleGuideAssist = vi.fn();
    const root = createRoot(container);

    act(() => {
      setHoverCanvasPos({ x: 412.74, y: 299.21 });
      root.render(
        <CanvasStatusBar
          isLight={true}
          toolMode="brush"
          isSpacePressed={false}
          activeChar="あ"
          setIsMobileAuxMenuOpen={vi.fn()}
          resetView={vi.fn()}
          handleZoomStep={vi.fn()}
          zoom={1}
          showCanvasToast={vi.fn()}
          palmRejectionMode="auto"
          handleSetPalmRejectionMode={vi.fn()}
          traceSettings={baseTraceSettings}
          handleResetTracePosition={vi.fn()}
          isOutlineMode={false}
          setOutlineOnly={vi.fn()}
          showGuideAssist={true}
          handleToggleGuideAssist={handleToggleGuideAssist}
        />
      );
    });

    expect(container.textContent).toContain('413');
    expect(container.textContent).toContain('299');
    expect(container.textContent).not.toContain('412.74');

    // Escape closes the guide legend popover
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(handleToggleGuideAssist).toHaveBeenCalledWith(false);

    // Clicking outside closes it, while clicking the toggle button itself is ignored by outside handler
    handleToggleGuideAssist.mockClear();
    const outsideDiv = document.createElement('div');
    document.body.appendChild(outsideDiv);
    act(() => {
      outsideDiv.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    });
    expect(handleToggleGuideAssist).toHaveBeenCalledWith(false);
    outsideDiv.remove();

    act(() => {
      setHoverCanvasPos(null);
      root.unmount();
    });
  });

  it('tracks live viewport zoom % updates during gestures and falls back to zoom prop when cleared', () => {
    clearLiveViewport();
    const root = createRoot(container);

    act(() => {
      root.render(
        <CanvasStatusBar
          isLight={true}
          toolMode="select"
          isSpacePressed={false}
          setIsMobileAuxMenuOpen={vi.fn()}
          resetView={vi.fn()}
          handleZoomStep={vi.fn()}
          zoom={0.75}
          showCanvasToast={vi.fn()}
          palmRejectionMode="auto"
          handleSetPalmRejectionMode={vi.fn()}
          traceSettings={baseTraceSettings}
          handleResetTracePosition={vi.fn()}
          isOutlineMode={false}
          setOutlineOnly={vi.fn()}
          showGuideAssist={false}
          handleToggleGuideAssist={vi.fn()}
        />
      );
    });

    expect(container.textContent).toContain('75%');

    act(() => {
      setLiveViewport(1.64, { x: 20, y: 30 });
    });
    expect(container.textContent).toContain('164%');

    act(() => {
      clearLiveViewport();
    });
    expect(container.textContent).toContain('75%');

    act(() => {
      root.unmount();
    });
  });

  it('ignores zero-node contours in detailed metrics bbox, exposes ruler clear aria-label, and keeps GuideAssistOverlay right-anchored even with swapSidebars', () => {
    saveUserPreferences({
      ...DEFAULT_USER_PREFERENCES,
      uiComplexity: 'detailed',
      swapSidebars: true,
    });
    const root = createRoot(container);

    act(() => {
      root.render(
        <UserPreferencesProvider>
          <CanvasStatusBar
            isLight={true}
            toolMode="ruler"
            isSpacePressed={false}
            activeChar="あ"
            setIsMobileAuxMenuOpen={vi.fn()}
            resetView={vi.fn()}
            handleZoomStep={vi.fn()}
            zoom={1}
            showCanvasToast={vi.fn()}
            palmRejectionMode="auto"
            handleSetPalmRejectionMode={vi.fn()}
            traceSettings={baseTraceSettings}
            handleResetTracePosition={vi.fn()}
            contours={[{ id: 'empty-c1', closed: true, nodes: [] }]}
            advanceWidth={1000}
            lsb={42}
            rulerMeasurement={{
              start: { x: 100, y: 100 },
              end: { x: 300, y: 100 },
              active: false,
            }}
            setRulerMeasurement={vi.fn()}
            isOutlineMode={false}
            setOutlineOnly={vi.fn()}
            showGuideAssist={true}
            handleToggleGuideAssist={vi.fn()}
          />
        </UserPreferencesProvider>
      );
    });

    // Empty-node contour array must fall back to provided LSB and not show bogus RSB / 0x0 bbox
    expect(container.textContent).toContain('LSB:42');
    expect(container.textContent).not.toContain('0×0');
    expect(container.textContent).not.toContain('RSB:1000');

    // Desktop row should scroll horizontally without collapsing center contextual controls
    const desktopRow = container.querySelector('.hidden.sm\\:flex');
    expect(desktopRow?.className).toContain('overflow-x-auto');
    expect(container.querySelector('.min-w-fit')).not.toBeNull();

    // Both desktop and mobile ruler clear buttons should expose accessible labels
    const clearButtons = container.querySelectorAll('button[aria-label="定規計測をクリア"]');
    expect(clearButtons.length).toBe(2);

    // GuideAssistOverlay stays right-anchored above rightmost 凡例 button even when swapSidebars is true
    const guideRegion = container.querySelector('[role="region"][aria-label="作図基準ガイド（凡例）"]');
    expect(guideRegion?.className).toContain('right-0');
    expect(guideRegion?.className).not.toContain('left-0');

    // Non-Element outside pointerdown targets do not throw
    expect(() => {
      act(() => {
        document.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      });
    }).not.toThrow();

    act(() => {
      root.unmount();
    });
  });
});
