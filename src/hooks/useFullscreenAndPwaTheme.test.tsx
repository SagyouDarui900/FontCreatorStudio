// @vitest-environment jsdom
import React, { act, createRef } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModalProvider } from '../contexts/ModalContext';
import {
  __resetPWAInstallStoreForTest,
  usePWAInstall,
} from '../hooks/usePWAInstall';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { ThemeMenuDropdown } from '../components/header/ThemeMenuDropdown';
import { useFullscreen } from '../hooks/useFullscreen';
import { THEME_PRESETS } from '../utils/theme';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function setupMatchMedia(matchesStandalone = false) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('display-mode: standalone') ? matchesStandalone : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe('PWA install singleton, iOS/iframe fallback & ThemeMenuDropdown', () => {
  const originalTopDescriptor = Object.getOwnPropertyDescriptor(window, 'top');
  const originalInnerWidth = window.innerWidth;

  beforeEach(() => {
    setupMatchMedia(false);
    __resetPWAInstallStoreForTest();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalTopDescriptor) {
      Object.defineProperty(window, 'top', originalTopDescriptor);
    }
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: originalInnerWidth,
    });
    document.body.innerHTML = '';
  });

  it('captures beforeinstallprompt fired before mount and triggers prompt on menuRow click', async () => {
    const promptSpy = vi.fn().mockResolvedValue(undefined);
    const earlyEvent = Object.assign(new Event('beforeinstallprompt'), {
      preventDefault: vi.fn(),
      prompt: promptSpy,
      userChoice: Promise.resolve({ outcome: 'accepted' as const, platform: 'web' }),
    });
    window.dispatchEvent(earlyEvent);

    let capturedHook!: ReturnType<typeof usePWAInstall>;
    function Probe() {
      capturedHook = usePWAInstall();
      return <PWAInstallButton theme="light" variant="menuRow" />;
    }

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    act(() => {
      root.render(
        <ModalProvider>
          <Probe />
        </ModalProvider>
      );
    });

    expect(capturedHook.isInstallable).toBe(true);
    const rowBtn = host.querySelector('button') as HTMLButtonElement;
    expect(rowBtn.textContent).toContain('アプリとしてインストール');
    expect(rowBtn.textContent).toContain('インストール');

    await act(async () => {
      rowBtn.click();
    });
    expect(promptSpy).toHaveBeenCalledTimes(1);

    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it('shows iframe fallback guidance when embedded inside an iframe', () => {
    Object.defineProperty(window, 'top', {
      configurable: true,
      get: () => ({} as Window),
    });

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    act(() => {
      root.render(
        <ModalProvider>
          <PWAInstallButton theme="nord" variant="menuRow" />
        </ModalProvider>
      );
    });

    const triggerBtn = host.querySelector('button') as HTMLButtonElement;
    expect(triggerBtn.textContent).toContain('手順');

    act(() => {
      triggerBtn.click();
    });

    const dialog = document.body.querySelector('[role="dialog"]') as HTMLElement | null;
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain('別タブで開いてインストール');
    expect(dialog?.textContent).toContain('URLコピー');

    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it('routes ThemeMenuDropdown trigger to mobile sheet below 640px and renders dialog on desktop', () => {
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 390,
    });
    const onToggleOpen = vi.fn();
    const onClose = vi.fn();
    const onOpenMobileTheme = vi.fn();
    const menuRef = createRef<HTMLDivElement>();

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    act(() => {
      root.render(
        <ModalProvider>
          <ThemeMenuDropdown
            theme="sepia"
            isLight={true}
            cardBgClass="bg-white"
            isOpen={false}
            onToggleOpen={onToggleOpen}
            onClose={onClose}
            onOpenMobileTheme={onOpenMobileTheme}
            onToggleTheme={vi.fn()}
            onChangeTheme={vi.fn()}
            notify={vi.fn()}
            menuRef={menuRef}
          />
        </ModalProvider>
      );
    });

    const trigger = host.querySelector('button') as HTMLButtonElement;
    act(() => {
      trigger.click();
    });
    expect(onOpenMobileTheme).toHaveBeenCalledTimes(1);
    expect(onToggleOpen).not.toHaveBeenCalled();

    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 1280,
    });

    const onChangeTheme = vi.fn();
    act(() => {
      root.render(
        <ModalProvider>
          <ThemeMenuDropdown
            theme="sepia"
            isLight={true}
            cardBgClass="bg-white"
            isOpen={true}
            onToggleOpen={onToggleOpen}
            onClose={onClose}
            onOpenMobileTheme={onOpenMobileTheme}
            onToggleTheme={vi.fn()}
            onChangeTheme={onChangeTheme}
            notify={vi.fn()}
            menuRef={menuRef}
          />
        </ModalProvider>
      );
    });

    const dialog = document.body.querySelector('[role="dialog"][aria-label="テーマ・目への優しさ設定"]');
    expect(dialog).not.toBeNull();
    const radiogroup = dialog?.querySelector('[role="radiogroup"]');
    expect(radiogroup).not.toBeNull();

    const radios = dialog?.querySelectorAll('[role="radio"]') || [];
    expect(radios.length).toBe(THEME_PRESETS.length);

    act(() => {
      root.unmount();
    });
    host.remove();
  });
});

describe('useFullscreen desktop sync and mobile/iframe fallback', () => {
  const originalInnerWidth = window.innerWidth;
  const originalTopDescriptor = Object.getOwnPropertyDescriptor(window, 'top');

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: originalInnerWidth,
    });
    if (originalTopDescriptor) {
      Object.defineProperty(window, 'top', originalTopDescriptor);
    }
    delete (document.documentElement as unknown as Record<string, unknown>).requestFullscreen;
    delete (document as unknown as Record<string, unknown>).fullscreenElement;
  });

  it('toggles Zen mode + shows fallback notification on desktop when fullscreen API is unavailable', () => {
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 1280,
    });
    delete (document.documentElement as unknown as Record<string, unknown>).requestFullscreen;

    const onToggleZenMode = vi.fn();
    const onFallbackNotify = vi.fn();
    let fsHook!: ReturnType<typeof useFullscreen>;

    function Harness({ zen }: { zen: boolean }) {
      fsHook = useFullscreen(onToggleZenMode, zen, onFallbackNotify);
      return null;
    }

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    act(() => {
      root.render(<Harness zen={false} />);
    });

    act(() => {
      fsHook.toggleFullscreen();
    });

    expect(onToggleZenMode).toHaveBeenCalledTimes(1);
    expect(onFallbackNotify).toHaveBeenCalledWith(expect.stringContaining('全面表示に切り替え'));

    act(() => {
      root.unmount();
    });
    host.remove();
  });

  it('does NOT toggle Zen mode on mobile when fullscreen API is unavailable (avoids opening drawer)', () => {
    Object.defineProperty(window, 'innerWidth', {
      writable: true,
      configurable: true,
      value: 390,
    });
    delete (document.documentElement as unknown as Record<string, unknown>).requestFullscreen;

    const onToggleZenMode = vi.fn();
    const onFallbackNotify = vi.fn();
    let fsHook!: ReturnType<typeof useFullscreen>;

    function Harness() {
      fsHook = useFullscreen(onToggleZenMode, true, onFallbackNotify);
      return null;
    }

    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);

    act(() => {
      root.render(<Harness />);
    });

    act(() => {
      fsHook.toggleFullscreen();
    });

    expect(onToggleZenMode).not.toHaveBeenCalled();
    expect(onFallbackNotify).toHaveBeenCalledWith(expect.stringContaining('全画面'));

    act(() => {
      root.unmount();
    });
    host.remove();
  });
});
