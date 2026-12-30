// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { useTheme } from './useTheme';
import { STORAGE_KEYS } from '../utils/storageKeys';
import { getThemePreset, ThemeMode } from '../utils/theme';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe('useTheme persistence and DOM synchronization', () => {
  let metaEl: HTMLMetaElement;

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.classList.remove('dark');
    metaEl = document.createElement('meta');
    metaEl.name = 'theme-color';
    metaEl.content = '#f4f7f5';
    document.head.appendChild(metaEl);
  });

  afterEach(() => {
    metaEl.remove();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('migrates legacy font_editor_theme_mode key and syncs html.dark + theme-color across all 6 fixed themes', () => {
    localStorage.setItem(STORAGE_KEYS.THEME_MODE.legacy![0], 'nord');

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    let api!: ReturnType<typeof useTheme>;
    function Harness() {
      api = useTheme();
      return null;
    }

    act(() => {
      root.render(<Harness />);
    });

    expect(api.theme).toBe('nord');
    expect(document.documentElement.getAttribute('data-theme')).toBe('nord');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem(STORAGE_KEYS.THEME_MODE.primary)).toBe('nord');
    expect(metaEl.getAttribute('content')).toBe(getThemePreset('nord').previewBg);

    const expectedDark: Record<Exclude<ThemeMode, 'system'>, boolean> = {
      light: false,
      'gray-light': false,
      'cool-light': false,
      sepia: false,
      warm: false,
      monochrome: false,
      'monochrome-dark': true,
      dark: true,
      nord: true,
      navy: true,
      slate: true,
    };

    for (const mode of Object.keys(expectedDark) as Exclude<ThemeMode, 'system'>[]) {
      act(() => {
        api.changeTheme(mode);
      });
      expect(document.documentElement.getAttribute('data-theme')).toBe(mode);
      expect(document.documentElement.classList.contains('dark')).toBe(expectedDark[mode]);
      expect(metaEl.getAttribute('content')).toBe(getThemePreset(mode).previewBg);
      expect(localStorage.getItem(STORAGE_KEYS.THEME_MODE.primary)).toBe(mode);
    }

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('resolves system theme using prefers-color-scheme and reacts to OS changes (L12)', () => {
    let listener: ((ev: MediaQueryListEvent) => void) | null = null;
    let matches = true;
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: vi.fn().mockImplementation(() => ({
        get matches() {
          return matches;
        },
        media: '(prefers-color-scheme: dark)',
        addEventListener: (_event: string, cb: (ev: MediaQueryListEvent) => void) => {
          listener = cb;
        },
        removeEventListener: vi.fn(),
      })),
    });

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    let api!: ReturnType<typeof useTheme>;
    function Harness() {
      api = useTheme();
      return null;
    }

    act(() => {
      root.render(<Harness />);
    });

    act(() => {
      api.changeTheme('system');
    });

    expect(api.theme).toBe('system');
    expect(api.resolvedTheme).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem(STORAGE_KEYS.THEME_MODE.primary)).toBe('system');

    act(() => {
      matches = false;
      listener?.({ matches: false } as MediaQueryListEvent);
    });

    expect(api.resolvedTheme).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('does not call matchMedia again on re-render while the theme is system (cause 3)', () => {
    let listener: ((ev: MediaQueryListEvent) => void) | null = null;
    let matches = true;
    const matchMedia = vi.fn().mockImplementation(() => ({
      get matches() {
        return matches;
      },
      media: '(prefers-color-scheme: dark)',
      addEventListener: (_event: string, cb: (ev: MediaQueryListEvent) => void) => {
        listener = cb;
      },
      removeEventListener: vi.fn(),
    }));
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: matchMedia,
    });

    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    let api!: ReturnType<typeof useTheme>;
    function Harness() {
      api = useTheme();
      return null;
    }

    act(() => {
      root.render(<Harness />);
    });
    const callsAfterMount = matchMedia.mock.calls.length;

    act(() => {
      api.changeTheme('system');
    });

    expect(api.theme).toBe('system');
    expect(api.resolvedTheme).toBe('dark');
    // currentPreset still describes the 'system' selection, resolved
    // against the OS value the hook already tracks.
    expect(api.currentPreset.id).toBe('system');
    expect(api.currentPreset.base).toBe('dark');
    expect(matchMedia.mock.calls.length).toBe(callsAfterMount);

    // A plain re-render (e.g. a parent render) must not re-query matchMedia.
    act(() => {
      root.render(<Harness />);
    });
    expect(matchMedia.mock.calls.length).toBe(callsAfterMount);

    // The OS listener still updates the resolved theme.
    act(() => {
      matches = false;
      listener?.({ matches: false } as MediaQueryListEvent);
    });

    expect(api.resolvedTheme).toBe('light');
    expect(api.currentPreset.id).toBe('system');
    expect(api.currentPreset.base).toBe('light');

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});
