// @vitest-environment jsdom
import React, { useRef } from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { ToolsMenuDropdown } from './ToolsMenuDropdown';
import { ModalProvider } from '../../contexts/ModalContext';
import { UserPreferencesProvider } from '../../contexts/UserPreferencesContext';
import { getThemeClasses } from '../../utils/theme';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function renderDropdown(props: {
  showMetricsDrawer: boolean;
  showRadicals: boolean;
  theme?: 'light' | 'dark' | 'nord' | 'sepia';
}) {
  const theme = props.theme ?? 'light';
  function Harness() {
    const menuRef = useRef<HTMLDivElement | null>(null);
    return (
      <UserPreferencesProvider>
        <ModalProvider>
          <ToolsMenuDropdown
            isOpen={true}
            onToggleOpen={vi.fn()}
            onClose={vi.fn()}
            menuRef={menuRef}
            isLight={theme === 'light' || theme === 'sepia'}
            theme={theme}
            showMetricsDrawer={props.showMetricsDrawer}
            onToggleMetricsDrawer={vi.fn()}
            showRadicals={props.showRadicals}
            onToggleRadicals={vi.fn()}
            onOpenRadicalStudio={vi.fn()}
            onOpenTraceModal={vi.fn()}
            onOpenSvgModal={vi.fn()}
            onOpenBatchNormalizeModal={vi.fn()}
            onTriggerImportTtf={vi.fn()}
            onTriggerLoadProjectJson={vi.fn()}
            onSaveProjectJson={vi.fn()}
            onOpenFontInfoModal={vi.fn()}
            onOpenThemeMenu={vi.fn()}
            onStartNewProject={vi.fn()}
          />
        </ModalProvider>
      </UserPreferencesProvider>
    );
  }

  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(<Harness />);
  });

  return {
    container,
    unmount: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

describe('ToolsMenuDropdown active drawer trigger contrast', () => {
  it('uses contrasting text-current instead of accentText or textMuted when metrics/radicals drawers are open', () => {
    const theme = 'light';
    const themeClasses = getThemeClasses(theme);
    const { unmount } = renderDropdown({
      showMetricsDrawer: true,
      showRadicals: true,
      theme,
    });

    const dialog = document.body.querySelector('[role="dialog"][aria-label="機能メニュー"]');
    expect(dialog).not.toBeNull();

    const metricsTitle = Array.from(dialog!.querySelectorAll('div')).find(
      (el) => el.textContent === 'メトリクスパネル'
    );
    const metricsButton = metricsTitle?.closest('button');
    expect(metricsButton).not.toBeNull();
    expect(metricsButton?.className).toContain(themeClasses.activeTool);

    const metricsSubtitle = Array.from(metricsButton!.querySelectorAll('div')).find(
      (el) => el.textContent === '表示中 (タップで閉じる)'
    );
    expect(metricsSubtitle?.className).toContain('text-current');
    expect(metricsSubtitle?.className).not.toContain(themeClasses.textMuted);

    const metricsCloseLabel = Array.from(metricsButton!.querySelectorAll('span')).find(
      (el) => el.textContent === '閉じる'
    );
    expect(metricsCloseLabel?.className).toContain('text-current');
    expect(metricsCloseLabel?.className).not.toContain(themeClasses.accentText);

    const metricsIcon = metricsButton!.querySelector('svg');
    expect(metricsIcon?.getAttribute('class')).toContain('text-current');
    expect(metricsIcon?.getAttribute('class')).not.toContain(themeClasses.accentText);

    const radicalsTitle = Array.from(dialog!.querySelectorAll('div')).find(
      (el) => el.textContent === '部首パレット'
    );
    const radicalsButton = radicalsTitle?.closest('button');
    expect(radicalsButton).not.toBeNull();
    expect(radicalsButton?.className).toContain(themeClasses.activeTool);

    const radicalsSubtitle = Array.from(radicalsButton!.querySelectorAll('div')).find(
      (el) => el.textContent === '表示中 (タップで閉じる)'
    );
    expect(radicalsSubtitle?.className).toContain('text-current');
    expect(radicalsSubtitle?.className).not.toContain(themeClasses.textMuted);

    const radicalsCloseLabel = Array.from(radicalsButton!.querySelectorAll('span')).find(
      (el) => el.textContent === '閉じる'
    );
    expect(radicalsCloseLabel?.className).toContain('text-current');
    expect(radicalsCloseLabel?.className).not.toContain(themeClasses.accentText);

    unmount();
  });

  it('places フォント情報・設定 alongside セーブ保存 above localSync banner to avoid half-row gaps', () => {
    function Harness() {
      const menuRef = useRef<HTMLDivElement | null>(null);
      return (
        <UserPreferencesProvider>
          <ModalProvider>
            <ToolsMenuDropdown
              isOpen={true}
              onToggleOpen={vi.fn()}
              onClose={vi.fn()}
              menuRef={menuRef}
              isLight={true}
              theme="light"
              localSyncSupported={true}
              onSaveToLocalFile={vi.fn()}
              onOpenRadicalStudio={vi.fn()}
              onOpenTraceModal={vi.fn()}
              onOpenSvgModal={vi.fn()}
              onOpenBatchNormalizeModal={vi.fn()}
              onTriggerImportTtf={vi.fn()}
              onTriggerLoadProjectJson={vi.fn()}
              onSaveProjectJson={vi.fn()}
              onOpenFontInfoModal={vi.fn()}
              onOpenThemeMenu={vi.fn()}
              onStartNewProject={vi.fn()}
            />
          </ModalProvider>
        </UserPreferencesProvider>
      );
    }

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(<Harness />);
    });

    const dialog = document.body.querySelector('[role="dialog"][aria-label="機能メニュー"]') as HTMLElement;
    expect(dialog.className).toContain('md:w-[560px]');

    const saveLabel = Array.from(dialog.querySelectorAll('span')).find(
      (el) => el.textContent === 'セーブ保存 (.fontproj.json)'
    );
    const fontInfoLabel = Array.from(dialog.querySelectorAll('span')).find(
      (el) => el.textContent === 'フォント情報・設定'
    );
    const saveBtn = saveLabel!.closest('button')!;
    const fontInfoBtn = fontInfoLabel!.closest('button')!;
    const section3Grid = saveBtn.parentElement!;
    const children = Array.from(section3Grid.children);

    expect(children.indexOf(fontInfoBtn)).toBe(children.indexOf(saveBtn) + 1);

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});
