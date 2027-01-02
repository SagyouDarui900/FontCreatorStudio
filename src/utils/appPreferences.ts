import type {
  GlyphOverlaySettings,
  GridSettings,
  ToolbarPosition,
  TraceSettings,
} from '../types';
import { DEFAULT_GRID_OPACITY, DEFAULT_GRID_SIZE } from './gridDefaults';
import { getStorageItem, STORAGE_KEYS } from './storageKeys';

export const DEFAULT_TRACE_SETTINGS: TraceSettings = {
  enabled: true,
  type: 'char',
  text: '',
  fontFamily: "'Noto Sans JP', sans-serif",
  fontSize: 1000,
  opacity: 0.18,
  scale: 1,
  offsetX: 0,
  offsetY: 0,
};

export const DEFAULT_GRID_SETTINGS: GridSettings = {
  showGrid: true,
  gridSize: DEFAULT_GRID_SIZE,
  gridOpacity: DEFAULT_GRID_OPACITY,
  snapToGrid: false,
  snapToGuides: false,
  showMetrics: true,
  showRulers: true,
  showVerticalCenter: true,
  japaneseGuide: 'cross',
  showBodyFrame: true,
  showKanaFrame: true,
  highContrastCursor: true,
  showCursorCrosshair: false,
};

export function loadPersistedGridSettings(): GridSettings {
  try {
    const saved = getStorageItem(STORAGE_KEYS.GRID_SETTINGS);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return { ...DEFAULT_GRID_SETTINGS, ...parsed };
      }
    }
  } catch {
    // ignore corrupt storage
  }
  return DEFAULT_GRID_SETTINGS;
}

/**
 * Shallow equality for flat persisted settings records (GridSettings,
 * GlyphOverlaySettings). 'fcs_local_prefs_changed' handlers re-read the
 * record from storage on every event; returning the previous object when
 * nothing changed keeps React from re-rendering the whole app for an
 * unrelated settings change.
 */
export function shallowEqualSettingsRecord(
  a: Record<string, unknown>,
  b: Record<string, unknown>
): boolean {
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  for (const key of aKeys) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}

function parseHexRgb(hexColor: string): [number, number, number] | null {
  const cleaned = hexColor.trim().replace(/^#/, '');
  const full = cleaned.length === 3
    ? cleaned.split('').map((c) => c + c).join('')
    : cleaned;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  return [
    Number.parseInt(full.slice(0, 2), 16),
    Number.parseInt(full.slice(2, 4), 16),
    Number.parseInt(full.slice(4, 6), 16),
  ];
}

function channelToLinear(channel: number): number {
  const s = channel / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function relativeLuminance(rgb: [number, number, number]): number {
  return (
    0.2126 * channelToLinear(rgb[0]) +
    0.7152 * channelToLinear(rgb[1]) +
    0.0722 * channelToLinear(rgb[2])
  );
}

function contrastRatio(l1: number, l2: number): number {
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function toHex(rgb: [number, number, number]): string {
  return `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
}

export function computeAccentContrast(hexColor: string): string {
  const rgb = parseHexRgb(hexColor);
  if (!rgb) return '#ffffff';
  const luminance = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  return luminance > 0.62 ? '#111827' : '#ffffff';
}

/**
 * Adjusts a custom accent hex color only when needed so text/badges achieve
 * readable WCAG contrast (>= 4.5:1) against light or dark UI surfaces.
 */
export function computeAccessibleAccentText(
  hexColor: string,
  surface: 'light' | 'dark',
  minRatio = 4.5
): string {
  const rgb = parseHexRgb(hexColor);
  if (!rgb) return surface === 'dark' ? '#34d399' : '#047857';

  // Representative light (#f4f5f7) and dark (#1e2228) UI surfaces
  const bgLum = surface === 'dark' ? 0.016 : 0.91;
  if (contrastRatio(relativeLuminance(rgb), bgLum) >= minRatio) {
    return toHex(rgb);
  }

  const target: [number, number, number] = surface === 'dark' ? [255, 255, 255] : [17, 24, 39];
  let lo = 0;
  let hi = 1;
  let best = target;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    const candidate: [number, number, number] = [
      rgb[0] + (target[0] - rgb[0]) * mid,
      rgb[1] + (target[1] - rgb[1]) * mid,
      rgb[2] + (target[2] - rgb[2]) * mid,
    ];
    if (contrastRatio(relativeLuminance(candidate), bgLum) >= minRatio) {
      best = candidate;
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return toHex(best);
}

export const DEFAULT_OVERLAY_SETTINGS: GlyphOverlaySettings = {
  enabled: false,
  referenceChar: '日',
  referenceUnicode: 0x65e5,
  opacity: 0.45,
  color: '#0284c7',
  renderMode: 'outline',
  offsetX: 0,
  offsetY: 0,
  scale: 1.0,
  showMetrics: true,
};

export function loadPersistedOverlaySettings(): GlyphOverlaySettings {
  try {
    const saved = getStorageItem(STORAGE_KEYS.GLYPH_OVERLAY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const record = parsed as Partial<Record<keyof GlyphOverlaySettings, unknown>>;
        return {
          ...DEFAULT_OVERLAY_SETTINGS,
          ...(typeof record.enabled === 'boolean' ? { enabled: record.enabled } : {}),
          ...(typeof record.referenceChar === 'string' ? { referenceChar: record.referenceChar } : {}),
          ...(typeof record.referenceUnicode === 'number' && Number.isFinite(record.referenceUnicode)
            ? { referenceUnicode: record.referenceUnicode }
            : {}),
          ...(typeof record.opacity === 'number' && Number.isFinite(record.opacity)
            ? { opacity: Math.max(0, Math.min(1, record.opacity)) }
            : {}),
          ...(typeof record.color === 'string' ? { color: record.color } : {}),
          ...(record.renderMode === 'outline' || record.renderMode === 'fill' || record.renderMode === 'difference'
            ? { renderMode: record.renderMode }
            : {}),
          ...(typeof record.referenceIvsKey === 'string'
            ? { referenceIvsKey: record.referenceIvsKey }
            : {}),
          ...(typeof record.offsetX === 'number' && Number.isFinite(record.offsetX)
            ? { offsetX: record.offsetX }
            : {}),
          ...(typeof record.offsetY === 'number' && Number.isFinite(record.offsetY)
            ? { offsetY: record.offsetY }
            : {}),
          ...(typeof record.scale === 'number' && Number.isFinite(record.scale)
            ? { scale: Math.max(0.05, Math.min(10, record.scale)) }
            : {}),
          ...(typeof record.showMetrics === 'boolean' ? { showMetrics: record.showMetrics } : {}),
        };
      }
    }
  } catch {
    // ignore corrupt storage
  }
  return DEFAULT_OVERLAY_SETTINGS;
}

export function loadPersistedToolbarPosition(): ToolbarPosition {
  try {
    const saved = getStorageItem(STORAGE_KEYS.TOOLBAR_POSITION);
    if (saved === 'top' || saved === 'bottom' || saved === 'left' || saved === 'right') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'top';
}
