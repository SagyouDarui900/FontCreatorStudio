// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { getThemePreset } from './theme';

function installMatchMedia(matches: boolean) {
  const matchMedia = vi.fn().mockImplementation(() => ({
    matches,
    media: '(prefers-color-scheme: dark)',
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: matchMedia,
  });
  return matchMedia;
}

describe('getThemePreset with an already-resolved system value', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('resolves the system preset from the passed systemDark value without calling matchMedia', () => {
    const matchMedia = installMatchMedia(true);

    const darkPreset = getThemePreset('system', true);
    expect(darkPreset.id).toBe('system');
    expect(darkPreset.base).toBe('dark');
    expect(darkPreset.previewBg).toBe(getThemePreset('dark').previewBg);

    const lightPreset = getThemePreset('system', false);
    expect(lightPreset.id).toBe('system');
    expect(lightPreset.base).toBe('light');
    expect(lightPreset.previewBg).toBe(getThemePreset('light').previewBg);

    expect(matchMedia).not.toHaveBeenCalled();
  });

  it('falls back to matchMedia when no systemDark value is passed', () => {
    const matchMedia = installMatchMedia(false);

    const preset = getThemePreset('system');
    expect(preset.id).toBe('system');
    expect(preset.base).toBe('light');
    expect(matchMedia).toHaveBeenCalled();
  });
});
