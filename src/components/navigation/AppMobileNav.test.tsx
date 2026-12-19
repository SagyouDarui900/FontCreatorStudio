// @vitest-environment jsdom
import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppMobileNav } from './AppMobileNav';
import { useAppLayout } from '../../hooks/useAppLayout';
import { getThemeClasses } from '../../utils/theme';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function Harness({
  initialGrid = false,
  initialMetrics = false,
  initialRadicals = false,
}: {
  initialGrid?: boolean;
  initialMetrics?: boolean;
  initialRadicals?: boolean;
}) {
  const [showGridDrawer, setShowGridDrawer] = useState(initialGrid);
  const [showMetricsDrawer, setShowMetricsDrawer] = useState(initialMetrics);
  const [showRadicals, setShowRadicals] = useState(initialRadicals);

  const { mobileActiveTab, handleSwitchMobileTab } = useAppLayout({
    showGridDrawer,
    setShowGridDrawer,
    showMetricsDrawer,
    setShowMetricsDrawer,
    showRadicals,
    setShowRadicals,
  });

  return (
    <div>
      <div data-testid="state">
        {JSON.stringify({
          grid: showGridDrawer,
          metrics: showMetricsDrawer,
          radicals: showRadicals,
          tab: mobileActiveTab,
        })}
      </div>
      <AppMobileNav
        mobileActiveTab={mobileActiveTab}
        handleSwitchMobileTab={handleSwitchMobileTab}
        themeClasses={getThemeClasses('light')}
      />
    </div>
  );
}

describe('AppMobileNav', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 390,
    });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('renders mobile bottom navigation above z-40 drawers with touch-safe button attributes', () => {
    act(() => {
      root.render(<Harness />);
    });

    const nav = container.querySelector('nav[role="tablist"]');
    expect(nav).not.toBeNull();
    expect(nav?.className).toContain('z-[45]');
    expect(nav?.className).toContain('pointer-events-auto');
    expect(nav?.className).toContain('touch-manipulation');

    const tabs = Array.from(container.querySelectorAll('button[role="tab"]'));
    expect(tabs).toHaveLength(4);
    for (const tab of tabs) {
      expect(tab.getAttribute('type')).toBe('button');
      expect(tab.className).toContain('touch-manipulation');
      expect(tab.className).toContain('pointer-events-auto');
      expect(tab.className).toContain('cursor-pointer');
    }
  });

  it('switches cleanly between grid, metrics, radicals, and canvas tabs', () => {
    act(() => {
      root.render(<Harness initialGrid />);
    });

    const readState = () =>
      JSON.parse(container.querySelector('[data-testid="state"]')?.textContent || '{}');
    const getTab = (label: string) =>
      container.querySelector(`button[role="tab"][aria-label="${label}"]`) as HTMLButtonElement;

    const canvasTab = getTab('作図キャンバス画面に切り替え');
    const gridTab = getTab('文字一覧（グリッド）画面を開く');
    const metricsTab = getTab('メトリクス・文字ガイド設定を開く');
    const radicalsTab = getTab('部首・パーツライブラリを開く');

    expect(readState()).toEqual({ grid: true, metrics: false, radicals: false, tab: 'grid' });
    expect(gridTab.getAttribute('aria-selected')).toBe('true');

    act(() => {
      metricsTab.click();
    });
    expect(readState()).toEqual({ grid: false, metrics: true, radicals: false, tab: 'metrics' });
    expect(metricsTab.getAttribute('aria-selected')).toBe('true');

    act(() => {
      radicalsTab.click();
    });
    expect(readState()).toEqual({ grid: false, metrics: false, radicals: true, tab: 'radicals' });
    expect(radicalsTab.getAttribute('aria-selected')).toBe('true');

    act(() => {
      canvasTab.click();
    });
    expect(readState()).toEqual({ grid: false, metrics: false, radicals: false, tab: 'canvas' });
    expect(canvasTab.getAttribute('aria-selected')).toBe('true');
  });

  it('handles clicks targeting inner label spans inside each tab button', () => {
    act(() => {
      root.render(<Harness initialGrid />);
    });

    const readState = () =>
      JSON.parse(container.querySelector('[data-testid="state"]')?.textContent || '{}');
    const getSpan = (text: string) =>
      Array.from(container.querySelectorAll('button[role="tab"] span')).find(
        (el) => el.textContent === text
      ) as HTMLSpanElement;

    expect(getSpan('部首').className).toContain('pointer-events-none');

    act(() => {
      getSpan('部首').click();
    });
    expect(readState().tab).toBe('radicals');

    act(() => {
      getSpan('メトリクス').click();
    });
    expect(readState().tab).toBe('metrics');

    act(() => {
      getSpan('作図').click();
    });
    expect(readState().tab).toBe('canvas');
  });
});
