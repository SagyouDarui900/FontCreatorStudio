import { describe, expect, it } from 'vitest';
import { getThemeClasses, resolveThemeMode, THEME_PRESETS } from './theme';

describe('getThemeClasses', () => {
  it('returns the same object reference for the same mode', () => {
    for (const preset of THEME_PRESETS) {
      expect(getThemeClasses(preset.id)).toBe(getThemeClasses(preset.id));
    }
    expect(getThemeClasses()).toBe(getThemeClasses('light'));
  });

  it('returns different references for different modes', () => {
    expect(getThemeClasses('light')).not.toBe(getThemeClasses('dark'));
    expect(getThemeClasses('sepia')).not.toBe(getThemeClasses('warm'));
    expect(getThemeClasses('nord')).not.toBe(getThemeClasses('monochrome'));
    expect(getThemeClasses('monochrome')).not.toBe(getThemeClasses('monochrome-dark'));
    expect(getThemeClasses('navy')).not.toBe(getThemeClasses('slate'));
    expect(getThemeClasses('gray-light')).not.toBe(getThemeClasses('cool-light'));
  });

  it('keeps the documented class values and selection contrast', () => {
    expect(getThemeClasses('light').accentHex).toBe('#059669');
    expect(getThemeClasses('light').canvasBgHex).toBe('#eef5f1');
    expect(getThemeClasses('gray-light').accentHex).toBe('#2563eb');
    expect(getThemeClasses('gray-light').canvasBgHex).toBe('#dfe2e8');
    expect(getThemeClasses('cool-light').accentHex).toBe('#0284c7');
    expect(getThemeClasses('cool-light').canvasBgHex).toBe('#e2ebf5');
    expect(getThemeClasses('dark').accentHex).toBe('#10b981');
    expect(getThemeClasses('dark').canvasBgHex).toBe('#0a110d');
    expect(getThemeClasses('sepia').accentHex).toBe('#854d0e');
    expect(getThemeClasses('warm').accentHex).toBe('#c2410c');
    expect(getThemeClasses('nord').accentHex).toBe('#88c0d0');
    expect(getThemeClasses('nord').activeToolHover).toContain('text-[#eceff4]');
    expect(getThemeClasses('monochrome').accentHex).toBe('#18181b');
    expect(getThemeClasses('monochrome').selectionStroke).not.toBe('#000000');
    expect(getThemeClasses('monochrome').selectionStroke).not.toBe('#18181b');
    expect(getThemeClasses('monochrome-dark').accentHex).toBe('#fafafa');
    expect(getThemeClasses('monochrome-dark').selectionStroke).toBe('#38bdf8');
    expect(getThemeClasses('navy').accentHex).toBe('#38bdf8');
    expect(getThemeClasses('slate').accentHex).toBe('#93c5fd');
  });

  it('resolves system theme against OS preference', () => {
    expect(resolveThemeMode('system', true)).toBe('dark');
    expect(resolveThemeMode('system', false)).toBe('light');
  });

  it('falls back to the light theme for an unknown mode', () => {
    expect(getThemeClasses('unknown' as never)).toBe(getThemeClasses('light'));
    expect(getThemeClasses('unknown' as never).accentHex).toBe('#059669');
  });
});
