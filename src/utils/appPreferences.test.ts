import { describe, expect, it, beforeEach } from 'vitest';
import {
  DEFAULT_GRID_SETTINGS,
  DEFAULT_OVERLAY_SETTINGS,
  computeAccentContrast,
  loadPersistedGridSettings,
  loadPersistedOverlaySettings,
  loadPersistedToolbarPosition,
  shallowEqualSettingsRecord,
} from './appPreferences';
import { STORAGE_KEYS } from './storageKeys';

describe('appPreferences', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    globalThis.localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, String(v)),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
      key: (i: number) => [...store.keys()][i] ?? null,
      get length() {
        return store.size;
      },
    } as Storage;
  });

  it('checks shallow equality of flat settings records', () => {
    expect(shallowEqualSettingsRecord({ a: 1, b: true }, { a: 1, b: true })).toBe(true);
    expect(shallowEqualSettingsRecord({ a: 1, b: true }, { a: 1, b: false })).toBe(false);
    expect(shallowEqualSettingsRecord({ a: 1 }, { a: 1, b: undefined })).toBe(false);
  });

  it('computes accessible accent foreground contrast', () => {
    expect(computeAccentContrast('#ffffff')).toBe('#111827');
    expect(computeAccentContrast('#000000')).toBe('#ffffff');
    expect(computeAccentContrast('#fff')).toBe('#111827');
    expect(computeAccentContrast('invalid')).toBe('#ffffff');
  });

  it('loads and validates persisted grid, overlay, and toolbar settings', () => {
    localStorage.setItem(STORAGE_KEYS.GRID_SETTINGS.primary, JSON.stringify({ gridSize: 80 }));
    expect(loadPersistedGridSettings()).toMatchObject({ ...DEFAULT_GRID_SETTINGS, gridSize: 80 });

    localStorage.setItem(
      STORAGE_KEYS.GLYPH_OVERLAY.primary,
      JSON.stringify({ enabled: true, opacity: 5, scale: 0.001, renderMode: 'invalid' })
    );
    const overlay = loadPersistedOverlaySettings();
    expect(overlay.enabled).toBe(true);
    expect(overlay.opacity).toBe(1);
    expect(overlay.scale).toBe(0.05);
    expect(overlay.renderMode).toBe(DEFAULT_OVERLAY_SETTINGS.renderMode);

    localStorage.setItem(STORAGE_KEYS.TOOLBAR_POSITION.primary, 'left');
    expect(loadPersistedToolbarPosition()).toBe('left');
    localStorage.setItem(STORAGE_KEYS.TOOLBAR_POSITION.primary, 'floating');
    expect(loadPersistedToolbarPosition()).toBe('top');
  });
});
