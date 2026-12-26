import { useState, useEffect, useCallback } from 'react';
import {
  ThemeMode,
  isLightTheme,
  getThemeClasses,
  getThemePreset,
  getSystemPrefersDark,
  resolveThemeMode,
} from '../utils/theme';
import { STORAGE_KEYS, getStorageItem } from '../utils/storageKeys';

const VALID_THEMES: ThemeMode[] = ['light', 'dark', 'sepia', 'warm', 'nord', 'monochrome', 'system'];

export interface UseThemeOptions {
  // Called when saving the theme setting fails, so the caller can notify
  // the user. Load failure needs no notification: the light theme is used.
  onSaveError?: () => void;
}

export function useTheme(options?: UseThemeOptions) {
  const onSaveError = options?.onSaveError;
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = getStorageItem(STORAGE_KEYS.THEME_MODE);
    return saved && VALID_THEMES.includes(saved as ThemeMode) ? (saved as ThemeMode) : 'light';
  });
  const [systemDark, setSystemDark] = useState<boolean>(() => getSystemPrefersDark());

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (ev: MediaQueryListEvent) => {
      setSystemDark(ev.matches);
    };
    setSystemDark(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    const handleSync = (ev?: Event) => {
      const detail = (ev as CustomEvent<{ keys?: string[] }> | undefined)?.detail;
      if (detail?.keys && !detail.keys.includes(STORAGE_KEYS.THEME_MODE.primary)) {
        return;
      }
      const saved = getStorageItem(STORAGE_KEYS.THEME_MODE);
      const next: ThemeMode = saved && VALID_THEMES.includes(saved as ThemeMode) ? (saved as ThemeMode) : 'light';
      setTheme((prev) => (prev === next ? prev : next));
    };
    window.addEventListener('fcs_local_prefs_changed', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener('fcs_local_prefs_changed', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  useEffect(() => {
    try {
      if (localStorage.getItem(STORAGE_KEYS.THEME_MODE.primary) !== theme) {
        localStorage.setItem(STORAGE_KEYS.THEME_MODE.primary, theme);
      }
    } catch (e) {
      console.warn('Failed to save theme:', e);
      onSaveError?.();
    }
    const resolvedMode = resolveThemeMode(theme, systemDark);
    const preset = getThemePreset(resolvedMode);
    // Disable all CSS transitions during theme switch for instantaneous crisp swap
    document.documentElement.setAttribute('data-theme-switching', 'true');
    document.documentElement.setAttribute('data-theme', resolvedMode);
    document.documentElement.classList.toggle('dark', preset.base === 'dark');

    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', preset.previewBg);
    }

    // Force instantaneous style recalculation then remove switching guard on next frame
    let innerRafId: number | null = null;
    const outerRafId = requestAnimationFrame(() => {
      innerRafId = requestAnimationFrame(() => {
        innerRafId = null;
        document.documentElement.removeAttribute('data-theme-switching');
      });
    });
    return () => {
      cancelAnimationFrame(outerRafId);
      if (innerRafId !== null) {
        cancelAnimationFrame(innerRafId);
      }
    };
  }, [theme, systemDark, onSaveError]);

  const resolvedMode = resolveThemeMode(theme, systemDark);
  const isLight = isLightTheme(resolvedMode);
  const themeClasses = getThemeClasses(resolvedMode);
  // Pass the already-known systemDark value instead of the raw theme, so
  // resolving the 'system' preset does not call window.matchMedia again
  // on every render. The returned preset keeps id 'system': only its
  // base / previewBg come from the resolved mode.
  const currentPreset = getThemePreset(theme, systemDark);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (isLightTheme(resolveThemeMode(prev, systemDark)) ? 'dark' : 'light'));
  }, [systemDark]);

  return {
    theme,
    resolvedTheme: resolvedMode,
    setTheme,
    changeTheme: setTheme,
    toggleTheme,
    isLight,
    themeClasses,
    currentPreset,
  };
}
