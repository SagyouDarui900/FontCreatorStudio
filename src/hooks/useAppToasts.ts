import { useCallback, useEffect, useRef, useState } from 'react';
import type { ToastAction, ToastMessage } from '../components/Toast';
import type { UserPreferences } from '../types/preferences';
import { UI_FONT_FAMILY_STACKS } from '../utils/userPreferences';
import { computeAccentContrast, computeAccessibleAccentText } from '../utils/appPreferences';

/**
 * Sync UI font family, root font size, and custom accent CSS variables to `document.documentElement`.
 */
export function useApplyUiPreferences(preferences: UserPreferences): void {
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty(
      '--fcs-ui-font',
      UI_FONT_FAMILY_STACKS[preferences.uiFontFamily] || UI_FONT_FAMILY_STACKS.noto_sans
    );
    root.style.fontSize = `${preferences.uiFontSizePx || 16}px`;
    if (preferences.useCustomAccentColor && preferences.customAccentColor) {
      root.setAttribute('data-custom-accent', 'true');
      root.style.setProperty('--fcs-custom-accent', preferences.customAccentColor);
      root.style.setProperty(
        '--fcs-custom-accent-contrast',
        computeAccentContrast(preferences.customAccentColor)
      );
      root.style.setProperty(
        '--fcs-custom-accent-text-light',
        computeAccessibleAccentText(preferences.customAccentColor, 'light')
      );
      root.style.setProperty(
        '--fcs-custom-accent-text-dark',
        computeAccessibleAccentText(preferences.customAccentColor, 'dark')
      );
    } else {
      root.removeAttribute('data-custom-accent');
      root.style.removeProperty('--fcs-custom-accent');
      root.style.removeProperty('--fcs-custom-accent-contrast');
      root.style.removeProperty('--fcs-custom-accent-text-light');
      root.style.removeProperty('--fcs-custom-accent-text-dark');
    }
  }, [
    preferences.uiFontFamily,
    preferences.uiFontSizePx,
    preferences.useCustomAccentColor,
    preferences.customAccentColor,
  ]);
}

/**
 * Deduplicated, bounded toast notification queue honoring user duration and max-count preferences.
 */
export function useAppToasts(preferences: Pick<UserPreferences, 'toastDurationMs' | 'toastMaxCount'>) {
  const toastPrefsRef = useRef({
    durationMs: preferences.toastDurationMs,
    maxCount: preferences.toastMaxCount,
  });
  toastPrefsRef.current = {
    durationMs: preferences.toastDurationMs,
    maxCount: preferences.toastMaxCount,
  };

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const toastTextToIdRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    const timers = toastTimersRef.current;
    const textMap = toastTextToIdRef.current;
    return () => {
      timers.forEach((timerId) => clearTimeout(timerId));
      timers.clear();
      textMap.clear();
    };
  }, []);

  const showToast = useCallback(
    (
      text: string,
      type: 'success' | 'info' | 'warning' | 'error' = 'info',
      action?: ToastAction
    ) => {
      const id =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      const maxCount = Math.max(1, Math.min(6, Math.round(toastPrefsRef.current.maxCount || 3)));
      const durationMs = Math.max(
        1000,
        Math.min(10000, Math.round(toastPrefsRef.current.durationMs || 3200))
      );

      const existingId = toastTextToIdRef.current.get(text);
      if (existingId) {
        const existingTimer = toastTimersRef.current.get(existingId);
        if (existingTimer) {
          clearTimeout(existingTimer);
          toastTimersRef.current.delete(existingId);
        }
      }

      toastTextToIdRef.current.set(text, id);
      setToasts((prev) => {
        const exists = prev.some((t) => t.text === text);
        if (exists) {
          return prev.map((t) => (t.text === text ? { id, text, type, action } : t));
        }
        const trimmed = maxCount <= 1 ? [] : prev.slice(-(maxCount - 1));
        return [...trimmed, { id, text, type, action }];
      });

      const timerId = setTimeout(() => {
        toastTimersRef.current.delete(id);
        if (toastTextToIdRef.current.get(text) === id) {
          toastTextToIdRef.current.delete(text);
        }
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
      toastTimersRef.current.set(id, timerId);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    const timerId = toastTimersRef.current.get(id);
    if (timerId) {
      clearTimeout(timerId);
      toastTimersRef.current.delete(id);
    }
    for (const [text, mappedId] of toastTextToIdRef.current.entries()) {
      if (mappedId === id) {
        toastTextToIdRef.current.delete(text);
        break;
      }
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return { toasts, showToast, dismissToast };
}
