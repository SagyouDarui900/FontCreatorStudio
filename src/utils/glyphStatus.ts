import { GlyphColorLabel, GlyphData, GlyphStatus } from '../types';

export interface GlyphStatusMeta {
  id: GlyphStatus;
  label: string;
  shortLabel: string;
  barClass: string;
  textClass: string;
  lightBadgeClass: string;
  darkBadgeClass: string;
}

export const GLYPH_STATUS_OPTIONS: GlyphStatusMeta[] = [
  {
    id: 'todo',
    label: '未着手',
    shortLabel: '未',
    barClass: 'bg-stone-400',
    textClass: 'text-stone-500',
    lightBadgeClass: 'bg-stone-100 text-stone-700 border-stone-300',
    darkBadgeClass: 'bg-stone-800/80 text-stone-300 border-stone-600',
  },
  {
    id: 'draft',
    label: '下書き',
    shortLabel: '下',
    barClass: 'bg-sky-500',
    textClass: 'text-sky-600 dark:text-sky-400',
    lightBadgeClass: 'bg-sky-50 text-sky-800 border-sky-300',
    darkBadgeClass: 'bg-sky-950/60 text-sky-300 border-sky-700',
  },
  {
    id: 'review',
    label: '要調整',
    shortLabel: '調',
    barClass: 'bg-amber-500',
    textClass: 'text-amber-600 dark:text-amber-400',
    lightBadgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
    darkBadgeClass: 'bg-amber-950/60 text-amber-300 border-amber-700',
  },
  {
    id: 'done',
    label: '完成',
    shortLabel: '完',
    barClass: 'bg-emerald-500',
    textClass: 'text-emerald-600 dark:text-emerald-400',
    lightBadgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-300',
    darkBadgeClass: 'bg-emerald-950/60 text-emerald-300 border-emerald-700',
  },
];

export interface GlyphColorLabelMeta {
  id: GlyphColorLabel;
  label: string;
  swatchClass: string;
  borderClass: string;
}

export const GLYPH_COLOR_LABEL_OPTIONS: GlyphColorLabelMeta[] = [
  { id: 'red', label: '赤', swatchClass: 'bg-rose-500', borderClass: 'border-rose-500' },
  { id: 'orange', label: '橙', swatchClass: 'bg-orange-500', borderClass: 'border-orange-500' },
  { id: 'amber', label: '黄', swatchClass: 'bg-amber-400', borderClass: 'border-amber-400' },
  { id: 'green', label: '緑', swatchClass: 'bg-emerald-500', borderClass: 'border-emerald-500' },
  { id: 'blue', label: '青', swatchClass: 'bg-sky-500', borderClass: 'border-sky-500' },
  { id: 'purple', label: '紫', swatchClass: 'bg-violet-500', borderClass: 'border-violet-500' },
  { id: 'gray', label: '灰', swatchClass: 'bg-stone-500', borderClass: 'border-stone-500' },
];

export const GLYPH_STATUS_SET = new Set<string>(GLYPH_STATUS_OPTIONS.map((s) => s.id));
export const GLYPH_COLOR_LABEL_SET = new Set<string>(GLYPH_COLOR_LABEL_OPTIONS.map((c) => c.id));

export function getGlyphStatusMeta(status?: GlyphStatus): GlyphStatusMeta | undefined {
  if (!status) return undefined;
  return GLYPH_STATUS_OPTIONS.find((s) => s.id === status);
}

export function getGlyphColorLabelMeta(color?: GlyphColorLabel): GlyphColorLabelMeta | undefined {
  if (!color) return undefined;
  return GLYPH_COLOR_LABEL_OPTIONS.find((c) => c.id === color);
}

export function resolveGlyphStatusForFilter(glyph?: GlyphData | null): GlyphStatus {
  if (glyph?.status && GLYPH_STATUS_SET.has(glyph.status)) {
    return glyph.status;
  }
  return 'todo';
}

export function sanitizeGlyphStatus(raw: unknown): GlyphStatus | undefined {
  if (typeof raw === 'string' && GLYPH_STATUS_SET.has(raw)) {
    return raw as GlyphStatus;
  }
  return undefined;
}

export function sanitizeGlyphColorLabel(raw: unknown): GlyphColorLabel | undefined {
  if (typeof raw === 'string' && GLYPH_COLOR_LABEL_SET.has(raw)) {
    return raw as GlyphColorLabel;
  }
  return undefined;
}
