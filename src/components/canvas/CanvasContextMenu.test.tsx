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
