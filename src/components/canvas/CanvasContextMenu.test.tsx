// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CanvasContextMenu } from './CanvasContextMenu';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe('CanvasContextMenu accessibility & layout guards', () => {
  let host: HTMLDivElement;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
  });

  afterEach(() => {
    host.remove();
  });

  it('omits 文字送り section header when navigation handlers are absent and exposes role=menu/menuitem with arrow-key navigation', () => {
    const onClose = vi.fn();
    const onSelectAllNodes = vi.fn();
    const onPasteSelected = vi.fn();
    const root = createRoot(host);

    act(() => {
      root.render(
        <CanvasContextMenu
          x={100}
          y={100}
          isOpen={true}
          onClose={onClose}
          theme="light"
          hasSelection={false}
          selectedContourCount={0}
          contourCount={2}
          hasClipboard={true}
          onSelectAllNodes={onSelectAllNodes}
          onPasteSelected={onPasteSelected}
        />
      );
    });

    const menu = document.body.querySelector('[role="menu"][aria-label="キャンバス操作"]') as HTMLElement | null;
    expect(menu).not.toBeNull();
    expect(menu?.textContent).not.toContain('文字送り');

    const items = Array.from(menu?.querySelectorAll('[role="menuitem"]') || []) as HTMLButtonElement[];
    expect(items.length).toBe(2);

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    });
    expect(document.activeElement).toBe(items[0]);

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    });
    expect(document.activeElement).toBe(items[1]);

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);

    act(() => {
      root.unmount();
    });
  });

  it('renders 文字送り header when prev/next glyph handlers are provided', () => {
    const root = createRoot(host);
    const onSelectPrevGlyph = vi.fn();

    act(() => {
      root.render(
        <CanvasContextMenu
          x={50}
          y={50}
          isOpen={true}
          onClose={vi.fn()}
          theme="nord"
          hasSelection={false}
          selectedContourCount={0}
          onSelectPrevGlyph={onSelectPrevGlyph}
        />
      );
    });

    const menu = document.body.querySelector('[role="menu"]') as HTMLElement | null;
    expect(menu?.textContent).toContain('文字送り');
    expect(menu?.textContent).toContain('前のグリフへ');

    act(() => {
      root.unmount();
    });
  });
});

type MockVisualViewport = EventTarget & {
  width: number;
  height: number;
  offsetLeft: number;
  offsetTop: number;
};

function installVisualViewport(
  width: number,
  height: number,
  offsetLeft = 0,
  offsetTop = 0
): MockVisualViewport {
  const vv = Object.assign(new EventTarget(), { width, height, offsetLeft, offsetTop });
  Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true });
  return vv as MockVisualViewport;
}

function removeVisualViewport() {
  Object.defineProperty(window, 'visualViewport', { value: undefined, configurable: true });
}

describe('CanvasContextMenu visualViewport clamping', () => {
  let host: HTMLDivElement;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
  });

  afterEach(() => {
    host.remove();
    removeVisualViewport();
  });

  function renderMenu(x: number, y: number) {
    const root = createRoot(host);
    act(() => {
      root.render(
        <CanvasContextMenu
          x={x}
          y={y}
          isOpen={true}
          onClose={vi.fn()}
          theme="light"
          hasSelection={false}
          selectedContourCount={0}
          contourCount={2}
          hasClipboard={false}
        />
      );
    });
    const menu = document.body.querySelector('[role="menu"][aria-label="キャンバス操作"]') as HTMLElement | null;
    return {
      menu,
      unmount() {
        act(() => {
          root.unmount();
        });
      },
    };
  }

  it('clamps to the visual viewport instead of the layout viewport', () => {
    // jsdom reports offsetWidth/offsetHeight as 0, so the menu falls back
    // to 224x380. In a 300x400 visual viewport at (100, 100) it must end
    // up at left 8 (= pad) and top 12 (= 400 - 380 - 8).
    installVisualViewport(300, 400);
    const h = renderMenu(100, 100);
    try {
      expect(h.menu).not.toBeNull();
      expect(h.menu?.style.left).toBe('8px');
      expect(h.menu?.style.top).toBe('12px');
    } finally {
      h.unmount();
    }
  });

  it('adds the visual viewport offset to the clamp bounds', () => {
    // Visual viewport 300x400 offset by (50, 20); at x=300 the menu is
    // flipped left of the pointer: max(58, 300 - 224) = 76.
    // Top: 100 + 380 > 420 - 8, so it lands on maxTop = 420 - 380 - 8 = 32.
    installVisualViewport(300, 400, 50, 20);
    const h = renderMenu(300, 100);
    try {
      expect(h.menu).not.toBeNull();
      expect(h.menu?.style.left).toBe('76px');
      expect(h.menu?.style.top).toBe('32px');
    } finally {
      h.unmount();
    }
  });

  it('falls back to window.innerWidth/innerHeight without a visual viewport', () => {
    removeVisualViewport();
    const h = renderMenu(100, 100);
    try {
      expect(h.menu).not.toBeNull();
      expect(h.menu?.style.left).toBe('100px');
      expect(h.menu?.style.top).toBe('100px');
    } finally {
      h.unmount();
    }
  });

  it('recomputes the position on visualViewport resize', () => {
    const vv = installVisualViewport(800, 600);
    const h = renderMenu(100, 100);
    try {
      expect(h.menu?.style.left).toBe('100px');
      expect(h.menu?.style.top).toBe('100px');
      vv.width = 300;
      vv.height = 400;
      act(() => {
        vv.dispatchEvent(new Event('resize'));
      });
      expect(h.menu?.style.left).toBe('8px');
      expect(h.menu?.style.top).toBe('12px');
    } finally {
      h.unmount();
    }
  });
});
