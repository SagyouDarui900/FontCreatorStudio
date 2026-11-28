// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { ViewToolButtons } from './ViewToolButtons';
import { GridSettings } from '../../types';
import { getThemeClasses } from '../../utils/theme';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const BASE_SETTINGS: GridSettings = {
  showGrid: true,
  gridSize: 50,
  snapToGrid: false,
  showMetrics: true,
  showCursorCrosshair: false,
  highContrastCursor: true,
};

function renderButtons(
  settings: GridSettings,
  onSet: React.Dispatch<React.SetStateAction<GridSettings>>
) {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => {
    root.render(
      <ViewToolButtons
        gridSettings={settings}
        setGridSettings={onSet}
        gridMenuRef={{ current: null }}
        showGridMenu={false}
        setShowGridMenu={vi.fn()}
        setShowBrushMenu={vi.fn()}
        setShowShapeMenu={vi.fn()}
        setGridAnchorTop={vi.fn()}
        themeClasses={getThemeClasses('light')}
      />
    );
  });
  return { host, root };
}

function findButtonByTitle(substring: string): HTMLButtonElement | undefined {
  return Array.from(document.body.querySelectorAll('button')).find((b) =>
    b.getAttribute('title')?.includes(substring)
  ) as HTMLButtonElement | undefined;
}

describe('ViewToolButtons high-contrast cursor toggle (L14)', () => {
  it('toggles highContrastCursor without changing showCursorCrosshair', () => {
    const onSet = vi.fn<(updater: React.SetStateAction<GridSettings>) => void>();
    const { host, root } = renderButtons(BASE_SETTINGS, onSet);

    const button = findButtonByTitle('高コントラストカーソル');
    expect(button).toBeDefined();
    act(() => {
      button?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onSet).toHaveBeenCalledTimes(1);
    const updater = onSet.mock.calls[0][0] as (prev: GridSettings) => GridSettings;
    const next = updater(BASE_SETTINGS);
    expect(next.highContrastCursor).toBe(false);
    expect(next.showCursorCrosshair).toBe(false);

    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it('toggles showCursorCrosshair without changing highContrastCursor', () => {
    const onSet = vi.fn<(updater: React.SetStateAction<GridSettings>) => void>();
    const { host, root } = renderButtons(BASE_SETTINGS, onSet);

    const button = findButtonByTitle('十字ポインター');
    expect(button).toBeDefined();
    act(() => {
      button?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onSet).toHaveBeenCalledTimes(1);
    const updater = onSet.mock.calls[0][0] as (prev: GridSettings) => GridSettings;
    const next = updater(BASE_SETTINGS);
    expect(next.showCursorCrosshair).toBe(true);
    expect(next.highContrastCursor).toBe(true);

    act(() => {
      root.unmount();
    });
    host.remove();
  });
});
