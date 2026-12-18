// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Header } from './Header';
import { ModalProvider } from '../contexts/ModalContext';
import { createDefaultProject } from '../utils/font/projectDefaults';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe('Header workspace toggles & save button', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    container.remove();
  });

  it('renders subtoolbar toggle with aria-pressed, direct JSON save button, and drawer aria-pressed states', () => {
    const onToggleSubToolbar = vi.fn();
    const onToggleGridDrawer = vi.fn();
    const onToggleRadicals = vi.fn();
    const onToggleMetricsDrawer = vi.fn();
    const onToggleLockGlyph = vi.fn();
    const onShowToast = vi.fn();
    const project = createDefaultProject();

    const createObjectUrlSpy = vi.fn(() => 'blob:mock-url');
    const revokeObjectUrlSpy = vi.fn();
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: createObjectUrlSpy,
      revokeObjectURL: revokeObjectUrlSpy,
    });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const root = createRoot(container);
    act(() => {
      root.render(
        <ModalProvider>
          <Header
            project={project}
            setProject={vi.fn()}
            canUndo={false}
            canRedo={false}
            onUndo={vi.fn()}
            onRedo={vi.fn()}
            onOpenTestModal={vi.fn()}
            onOpenFontInfoModal={vi.fn()}
            onOpenTraceModal={vi.fn()}
            onOpenSvgModal={vi.fn()}
            onOpenBatchNormalizeModal={vi.fn()}
            onOpenRadicalStudio={vi.fn()}
            onToggleRadicals={onToggleRadicals}
            showRadicals={true}
            onToggleGridDrawer={onToggleGridDrawer}
            showGridDrawer={false}
            onToggleMetricsDrawer={onToggleMetricsDrawer}
            showMetricsDrawer={true}
            showSubToolbar={false}
            onToggleSubToolbar={onToggleSubToolbar}
            selectedChar="あ"
            selectedUnicode={0x3042}
            isGlyphLocked={true}
            onToggleLockGlyph={onToggleLockGlyph}
            theme="light"
            onToggleTheme={vi.fn()}
            onShowToast={onShowToast}
          />
        </ModalProvider>
      );
    });

    const subToolbarBtn = container.querySelector('#btn-header-subtoolbar') as HTMLButtonElement | null;
    const saveJsonBtn = container.querySelector('#btn-header-save-json') as HTMLButtonElement | null;
    const lockBtn = container.querySelector('#btn-header-lock-glyph') as HTMLButtonElement | null;
    const radicalsBtn = container.querySelector('#btn-header-radicals') as HTMLButtonElement | null;
    const metricsBtn = container.querySelector('#btn-header-metrics') as HTMLButtonElement | null;
    const gridBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('文字一覧')
    );

    expect(subToolbarBtn).not.toBeNull();
    expect(subToolbarBtn?.getAttribute('aria-pressed')).toBe('false');
    expect(saveJsonBtn).not.toBeNull();
    expect(lockBtn?.getAttribute('aria-pressed')).toBe('true');
    expect(radicalsBtn?.getAttribute('aria-pressed')).toBe('true');
    expect(metricsBtn?.getAttribute('aria-pressed')).toBe('true');
    expect(gridBtn?.getAttribute('aria-pressed')).toBe('false');

    act(() => {
      subToolbarBtn!.click();
      saveJsonBtn!.click();
    });
    expect(onToggleSubToolbar).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);

    act(() => {
      root.unmount();
    });
    vi.unstubAllGlobals();
  });

  it('hides secondary header panels below lg/xl to prevent overflow on narrow tablets (640px-850px)', () => {
    const project = createDefaultProject();
    const root = createRoot(container);

    act(() => {
      root.render(
        <ModalProvider>
          <Header
            project={project}
            setProject={vi.fn()}
            canUndo={false}
            canRedo={false}
            onUndo={vi.fn()}
            onRedo={vi.fn()}
            onOpenTestModal={vi.fn()}
            onOpenFontInfoModal={vi.fn()}
            onOpenTraceModal={vi.fn()}
            onOpenSvgModal={vi.fn()}
            onOpenBatchNormalizeModal={vi.fn()}
            onOpenRadicalStudio={vi.fn()}
            onToggleRadicals={vi.fn()}
            showRadicals={false}
            onToggleGridDrawer={vi.fn()}
            showGridDrawer={false}
            onToggleMetricsDrawer={vi.fn()}
            showMetricsDrawer={false}
            showSubToolbar={false}
            onToggleSubToolbar={vi.fn()}
            selectedChar="あ"
            selectedUnicode={0x3042}
            isGlyphLocked={false}
            onToggleLockGlyph={vi.fn()}
            theme="light"
            onToggleTheme={vi.fn()}
            onShowToast={vi.fn()}
          />
        </ModalProvider>
      );
    });

    const radicalsBtn = container.querySelector('#btn-header-radicals') as HTMLButtonElement | null;
    const metricsBtn = container.querySelector('#btn-header-metrics') as HTMLButtonElement | null;
    const subToolbarBtn = container.querySelector('#btn-header-subtoolbar') as HTMLButtonElement | null;
    const saveJsonBtn = container.querySelector('#btn-header-save-json') as HTMLButtonElement | null;
    const progressBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('進捗')
    );

    expect(radicalsBtn?.className).toContain('hidden lg:inline-flex');
    expect(metricsBtn?.className).toContain('hidden lg:inline-flex');
    expect(progressBtn?.parentElement?.className).toContain('hidden lg:flex');
    expect(subToolbarBtn?.querySelector('span')?.className).toContain('hidden xl:inline');
    expect(saveJsonBtn?.querySelector('span')?.className).toContain('hidden xl:inline');

    act(() => {
      root.unmount();
    });
  });

  it('exits desktop Zen mode without requesting native fullscreen when only Zen mode is active', () => {
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 1280,
    });
    const requestFullscreenMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      configurable: true,
      writable: true,
      value: requestFullscreenMock,
    });
    Object.defineProperty(document, 'fullscreenEnabled', {
      configurable: true,
      writable: true,
      value: true,
    });
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      writable: true,
      value: null,
    });

    const onToggleZenMode = vi.fn();
    const project = createDefaultProject();
    const root = createRoot(container);

    act(() => {
      root.render(
        <ModalProvider>
          <Header
            project={project}
            setProject={vi.fn()}
            canUndo={false}
            canRedo={false}
            onUndo={vi.fn()}
            onRedo={vi.fn()}
            onOpenTestModal={vi.fn()}
            onOpenFontInfoModal={vi.fn()}
            onOpenTraceModal={vi.fn()}
            onOpenSvgModal={vi.fn()}
            onOpenBatchNormalizeModal={vi.fn()}
            onOpenRadicalStudio={vi.fn()}
            onToggleRadicals={vi.fn()}
            showRadicals={false}
            onToggleGridDrawer={vi.fn()}
            showGridDrawer={false}
            isZenMode={true}
            onToggleZenMode={onToggleZenMode}
            selectedChar="あ"
            selectedUnicode={0x3042}
            isGlyphLocked={false}
            onToggleLockGlyph={vi.fn()}
            theme="light"
            onToggleTheme={vi.fn()}
            onShowToast={vi.fn()}
          />
        </ModalProvider>
      );
    });

    const toolsBtn = container.querySelector('button[aria-label="機能メニュー"]') as HTMLButtonElement;
    expect(toolsBtn).not.toBeNull();

    act(() => {
      toolsBtn.click();
    });

    const dialog = document.body.querySelector('[role="dialog"][aria-label="機能メニュー"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain('SVGパス取り込み・画像のベクター変換');
    expect(dialog?.textContent).toContain('全面表示を解除 (F)');
    expect(dialog?.textContent).not.toContain('全画面表示を解除 (Esc)');

    const exitZenBtn = Array.from(dialog?.querySelectorAll('button') || []).find((b) =>
      b.textContent?.includes('全面表示を解除 (F)')
    ) as HTMLButtonElement | undefined;
    expect(exitZenBtn).toBeDefined();

    act(() => {
      exitZenBtn!.click();
    });

    expect(onToggleZenMode).toHaveBeenCalledTimes(1);
    expect(requestFullscreenMock).not.toHaveBeenCalled();
    expect(document.body.querySelector('[role="dialog"][aria-label="機能メニュー"]')).toBeNull();

    act(() => {
      root.unmount();
    });
    delete (document.documentElement as unknown as Record<string, unknown>).requestFullscreen;
    delete (document as unknown as Record<string, unknown>).fullscreenEnabled;
    delete (document as unknown as Record<string, unknown>).fullscreenElement;
  });

  it('closes Tools and Theme menus on Escape via useDialogFocusTrap and restores focus to the trigger button', () => {
    const project = createDefaultProject();
    const root = createRoot(container);

    act(() => {
      root.render(
        <ModalProvider>
          <Header
            project={project}
            setProject={vi.fn()}
            canUndo={false}
            canRedo={false}
            onUndo={vi.fn()}
            onRedo={vi.fn()}
            onOpenTestModal={vi.fn()}
            onOpenFontInfoModal={vi.fn()}
            onOpenTraceModal={vi.fn()}
            onOpenSvgModal={vi.fn()}
            onOpenBatchNormalizeModal={vi.fn()}
            onOpenRadicalStudio={vi.fn()}
            onToggleRadicals={vi.fn()}
            showRadicals={false}
            onToggleGridDrawer={vi.fn()}
            showGridDrawer={false}
            selectedChar="あ"
            selectedUnicode={0x3042}
            isGlyphLocked={false}
            onToggleLockGlyph={vi.fn()}
            theme="light"
            onToggleTheme={vi.fn()}
            onShowToast={vi.fn()}
          />
        </ModalProvider>
      );
    });

    const toolsBtn = container.querySelector('button[aria-label="機能メニュー"]') as HTMLButtonElement;
    act(() => {
      toolsBtn.focus();
      toolsBtn.click();
    });
    expect(document.body.querySelector('[role="dialog"][aria-label="機能メニュー"]')).not.toBeNull();

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    expect(document.body.querySelector('[role="dialog"][aria-label="機能メニュー"]')).toBeNull();
    expect(document.activeElement).toBe(toolsBtn);

    const themeBtn = container.querySelector(
      'button[aria-label="カラーテーマ・目の保護の切り替え"]'
    ) as HTMLButtonElement;
    act(() => {
      themeBtn.focus();
      themeBtn.click();
    });
    expect(document.body.querySelector('[role="dialog"][aria-label="テーマ・目への優しさ設定"]')).not.toBeNull();

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    expect(document.body.querySelector('[role="dialog"][aria-label="テーマ・目への優しさ設定"]')).toBeNull();
    expect(document.activeElement).toBe(themeBtn);

    act(() => {
      root.unmount();
    });
  });
});
