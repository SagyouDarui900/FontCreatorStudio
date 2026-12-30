export type ThemeMode =
  | 'light'
  | 'gray-light'
  | 'cool-light'
  | 'dark'
  | 'sepia'
  | 'warm'
  | 'nord'
  | 'monochrome'
  | 'monochrome-dark'
  | 'navy'
  | 'slate'
  | 'system';
export type ResolvedThemeMode = Exclude<ThemeMode, 'system'>;

export interface ThemePreset {
  id: ThemeMode;
  name: string;
  badge: string;
  badgeClass: string;
  description: string;
  base: 'light' | 'dark';
  previewBg: string;
  previewBorder: string;
  previewCard: string;
  previewAccent: string;
}

export interface ThemeClasses {
  appBg: string;
  headerBg: string;
  sidebarBg: string;
  toolbarBg: string;
  cardBg: string;
  modalBg: string;
  subtoolbarBg: string;
  border: string;
  textPrimary: string;
  textMuted: string;
  accentBtn: string;
  activeTool: string;
  activeToolHover: string;
  accentText: string;
  accentBorder: string;
  accentBadge: string;
  canvasOuterBg: string;
  canvasBgHex: string;
  accentHex: string;
  selectionStroke: string;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'light',
    name: '標準ライト',
    badge: '標準',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-900/50 dark:text-emerald-300 dark:border-emerald-700',
    description: '白ベースの標準的な明るいテーマ',
    base: 'light',
    previewBg: '#f7faf8',
    previewBorder: '#d1fae5',
    previewCard: '#ffffff',
    previewAccent: '#059669',
  },
  {
    id: 'gray-light',
    name: 'ライトグレー',
    badge: '低刺激',
    badgeClass: 'bg-slate-200 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-600',
    description: 'まぶしさを抑えた落ち着いたグレー系ライトテーマ',
    base: 'light',
    previewBg: '#eaecf0',
    previewBorder: '#c9cdd4',
    previewCard: '#f9fafb',
    previewAccent: '#2563eb',
  },
  {
    id: 'cool-light',
    name: 'ライトブルー',
    badge: '青系',
    badgeClass: 'bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-800',
    description: '清潔感のある青系ライトテーマ',
    base: 'light',
    previewBg: '#f0f5fa',
    previewBorder: '#cbd5e1',
    previewCard: '#ffffff',
    previewAccent: '#0284c7',
  },
  {
    id: 'sepia',
    name: 'セピア',
    badge: 'セピア',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800',
    description: '温かみのある淡い茶褐色のテーマ',
    base: 'light',
    previewBg: '#f4ede2',
    previewBorder: '#d9caaf',
    previewCard: '#faf5eb',
    previewAccent: '#a16207',
  },
  {
    id: 'warm',
    name: 'ブルーライト低減',
    badge: '暖色',
    badgeClass: 'bg-orange-100 text-orange-900 border-orange-300 dark:bg-orange-950/60 dark:text-orange-200 dark:border-orange-800',
    description: '青色光を抑えた暖色系のテーマ',
    base: 'light',
    previewBg: '#fbf3e8',
    previewBorder: '#ebcfb2',
    previewCard: '#fffdf7',
    previewAccent: '#ea580c',
  },
  {
    id: 'monochrome',
    name: '高コントラスト・白黒',
    badge: '白黒',
    badgeClass: 'bg-stone-200 text-stone-900 border-stone-400 dark:bg-stone-800 dark:text-stone-100 dark:border-stone-600',
    description: '色味を省いた高コントラストな白黒テーマ',
    base: 'light',
    previewBg: '#f4f4f5',
    previewBorder: '#a1a1aa',
    previewCard: '#ffffff',
    previewAccent: '#18181b',
  },
  {
    id: 'dark',
    name: '夜間ダーク',
    badge: '夜間',
    badgeClass: 'bg-emerald-950 text-emerald-200 border-emerald-800',
    description: '暗い背景の夜間向けテーマ',
    base: 'dark',
    previewBg: '#0f1712',
    previewBorder: '#1f2d24',
    previewCard: '#16221a',
    previewAccent: '#10b981',
  },
  {
    id: 'slate',
    name: 'ダークグレー',
    badge: '低刺激',
    badgeClass: 'bg-zinc-800 text-zinc-200 border-zinc-600',
    description: '明度差を抑えた目に優しいグレー系ダークテーマ',
    base: 'dark',
    previewBg: '#1f2024',
    previewBorder: '#383b44',
    previewCard: '#26282e',
    previewAccent: '#93c5fd',
  },
  {
    id: 'navy',
    name: 'ダークブルー',
    badge: '濃紺',
    badgeClass: 'bg-slate-900 text-sky-200 border-slate-700',
    description: '視認性の高い濃紺ベースのダークテーマ',
    base: 'dark',
    previewBg: '#0f172a',
    previewBorder: '#2b3c5e',
    previewCard: '#16223b',
    previewAccent: '#38bdf8',
  },
  {
    id: 'nord',
    name: '北欧フロスト',
    badge: '北欧',
    badgeClass: 'bg-slate-800 text-cyan-200 border-slate-600',
    description: '青緑系の落ち着いたダークテーマ',
    base: 'dark',
    previewBg: '#2e3440',
    previewBorder: '#434c5e',
    previewCard: '#3b4252',
    previewAccent: '#88c0d0',
  },
  {
    id: 'monochrome-dark',
    name: '高コントラスト・黒',
    badge: '黒背景',
    badgeClass: 'bg-zinc-900 text-zinc-100 border-zinc-700',
    description: '黒背景に白文字の高コントラストな白黒テーマ',
    base: 'dark',
    previewBg: '#09090b',
    previewBorder: '#3f3f46',
    previewCard: '#18181b',
    previewAccent: '#fafafa',
  },
  {
    id: 'system',
    name: 'システム連動',
    badge: 'OS連動',
    badgeClass: 'bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-800',
    description: 'OSやブラウザの設定に合わせて自動で切り替える',
    base: 'light',
    previewBg: '#f7faf8',
    previewBorder: '#94a3b8',
    previewCard: '#16221a',
    previewAccent: '#059669',
  },
];

export function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

export function resolveThemeMode(mode: ThemeMode, systemDark?: boolean): ResolvedThemeMode {
  if (mode === 'system') {
    const prefersDark = systemDark ?? getSystemPrefersDark();
    return prefersDark ? 'dark' : 'light';
  }
  return THEME_PRESETS.some((p) => p.id === mode) ? mode : 'light';
}

export function getThemePreset(mode: ThemeMode, systemDark?: boolean): ThemePreset {
  if (mode === 'system') {
    const sys = THEME_PRESETS.find((p) => p.id === 'system')!;
    const resolved = resolveThemeMode('system', systemDark);
    const resolvedPreset = THEME_PRESETS.find((p) => p.id === resolved) || THEME_PRESETS[0];
    return {
      ...sys,
      base: resolvedPreset.base,
      previewBg: resolvedPreset.previewBg,
    };
  }
  return THEME_PRESETS.find((p) => p.id === mode) || THEME_PRESETS[0];
}

export function isLightTheme(mode: ThemeMode): boolean {
  const resolved = resolveThemeMode(mode);
  const preset = THEME_PRESETS.find((p) => p.id === resolved) || THEME_PRESETS[0];
  return preset.base === 'light';
}

/**
 * Per-mode cache of the objects returned by getThemeClasses(). The class
 * strings are constants, so returning the same object for the same resolved
 * mode keeps memoized children (e.g. CharacterCell) from re-rendering on every
 * parent render. Callers must treat the returned object as read-only.
 */
const themeClassesCache = new Map<ResolvedThemeMode, ThemeClasses>();

export function getThemeClasses(mode: ThemeMode = 'light'): ThemeClasses {
  const resolved = resolveThemeMode(mode);
  const cached = themeClassesCache.get(resolved);
  if (cached) return cached;
  const classes = buildThemeClasses(resolved);
  themeClassesCache.set(resolved, classes);
  return classes;
}

function buildThemeClasses(mode: ResolvedThemeMode = 'light'): ThemeClasses {
  switch (mode) {
    case 'gray-light':
      return {
        appBg: 'bg-[#eaecf0] text-[#18181b]',
        headerBg: 'bg-[#f4f5f7] text-[#18181b] border-[#c9cdd4] shadow-xs',
        sidebarBg: 'bg-[#f4f5f7] text-[#18181b] border-[#c9cdd4]',
        toolbarBg: 'bg-[#f4f5f7] text-[#18181b] border-[#c9cdd4]',
        cardBg: 'bg-[#f9fafb] text-[#18181b] border-[#c9cdd4]',
        modalBg: 'bg-[#f4f5f7] text-[#18181b] border-[#c9cdd4]',
        subtoolbarBg: 'bg-[#eceef2]/90 text-[#18181b] border-[#c9cdd4]',
        border: 'border-[#c9cdd4]',
        textPrimary: 'text-[#18181b]',
        textMuted: 'text-[#52525b]',
        accentBtn: 'fcs-accent-btn bg-[#2563eb] hover:bg-[#1d4ed8] text-white',
        activeTool: 'fcs-active-tool bg-[#2563eb] text-white shadow-sm font-bold ring-2 ring-[#2563eb]/30',
        activeToolHover: 'hover:bg-[#e1e4ea] text-[#18181b]',
        accentText: 'fcs-accent-text text-[#1d4ed8]',
        accentBorder: 'fcs-accent-border border-[#2563eb]',
        accentBadge: 'fcs-accent-badge bg-blue-100 text-blue-900 border-blue-300',
        canvasOuterBg: 'bg-[#dfe2e8]',
        canvasBgHex: '#dfe2e8',
        accentHex: '#2563eb',
        selectionStroke: '#2563eb',
      };
    case 'cool-light':
      return {
        appBg: 'bg-[#f0f5fa] text-[#0f172a]',
        headerBg: 'bg-[#f8fbff] text-[#0f172a] border-[#cbd5e1] shadow-xs',
        sidebarBg: 'bg-[#f8fbff] text-[#0f172a] border-[#cbd5e1]',
        toolbarBg: 'bg-[#f8fbff] text-[#0f172a] border-[#cbd5e1]',
        cardBg: 'bg-white text-[#0f172a] border-[#cbd5e1]',
        modalBg: 'bg-[#f8fbff] text-[#0f172a] border-[#cbd5e1]',
        subtoolbarBg: 'bg-[#edf3f9]/90 text-[#0f172a] border-[#cbd5e1]',
        border: 'border-[#cbd5e1]',
        textPrimary: 'text-[#0f172a]',
        textMuted: 'text-[#475569]',
        accentBtn: 'fcs-accent-btn bg-[#0284c7] hover:bg-[#0369a1] text-white',
        activeTool: 'fcs-active-tool bg-[#0284c7] text-white shadow-sm font-bold ring-2 ring-[#0284c7]/30',
        activeToolHover: 'hover:bg-[#e0eef9] text-[#0f172a]',
        accentText: 'fcs-accent-text text-[#0369a1]',
        accentBorder: 'fcs-accent-border border-[#0284c7]',
        accentBadge: 'fcs-accent-badge bg-sky-100 text-sky-900 border-sky-300',
        canvasOuterBg: 'bg-[#e2ebf5]',
        canvasBgHex: '#e2ebf5',
        accentHex: '#0284c7',
        selectionStroke: '#0284c7',
      };
    case 'sepia':
      return {
        appBg: 'bg-[#f4ede2] text-[#3d2b1f]',
        headerBg: 'bg-[#eae1d2] text-[#3d2b1f] border-[#d9caaf] shadow-xs',
        sidebarBg: 'bg-[#ede3d4] text-[#3d2b1f] border-[#d9caaf]',
        toolbarBg: 'bg-[#eae1d2] text-[#3d2b1f] border-[#d9caaf]',
        cardBg: 'bg-[#faf5eb] text-[#3d2b1f] border-[#d9caaf]',
        modalBg: 'bg-[#f7f0e4] text-[#3d2b1f] border-[#d9caaf]',
        subtoolbarBg: 'bg-[#eae1d2]/90 text-[#3d2b1f] border-[#d9caaf]',
        border: 'border-[#d9caaf]',
        textPrimary: 'text-[#3d2b1f]',
        textMuted: 'text-[#735641]',
        accentBtn: 'fcs-accent-btn bg-[#854d0e] hover:bg-[#713f12] text-amber-50',
        activeTool: 'fcs-active-tool bg-[#854d0e] text-amber-50 shadow-sm font-bold ring-2 ring-[#854d0e]/40',
        activeToolHover: 'hover:bg-[#f3e7d3] text-[#3d2b1f]',
        accentText: 'fcs-accent-text text-[#854d0e]',
        accentBorder: 'fcs-accent-border border-[#854d0e]',
        accentBadge: 'fcs-accent-badge bg-amber-100 text-amber-900 border-amber-300',
        canvasOuterBg: 'bg-[#e8ddcb]',
        canvasBgHex: '#e8ddcb',
        accentHex: '#854d0e',
        selectionStroke: '#b45309',
      };
    case 'warm':
      return {
        appBg: 'bg-[#fbf3e8] text-[#431407]',
        headerBg: 'bg-[#f5e7d5] text-[#431407] border-[#ebcfb2] shadow-xs',
        sidebarBg: 'bg-[#f7e8d6] text-[#431407] border-[#ebcfb2]',
        toolbarBg: 'bg-[#f5e7d5] text-[#431407] border-[#ebcfb2]',
        cardBg: 'bg-[#fffdf7] text-[#431407] border-[#ebcfb2]',
        modalBg: 'bg-[#faf0e1] text-[#431407] border-[#ebcfb2]',
        subtoolbarBg: 'bg-[#f5e7d5]/90 text-[#431407] border-[#ebcfb2]',
        border: 'border-[#ebcfb2]',
        textPrimary: 'text-[#431407]',
        textMuted: 'text-[#7c2d12]',
        accentBtn: 'fcs-accent-btn bg-[#c2410c] hover:bg-[#9a3412] text-orange-50',
        activeTool: 'fcs-active-tool bg-[#c2410c] text-orange-50 shadow-sm font-bold ring-2 ring-[#c2410c]/40',
        activeToolHover: 'hover:bg-[#fce7d0] text-[#431407]',
        accentText: 'fcs-accent-text text-[#c2410c]',
        accentBorder: 'fcs-accent-border border-[#c2410c]',
        accentBadge: 'fcs-accent-badge bg-orange-100 text-orange-900 border-orange-300',
        canvasOuterBg: 'bg-[#f3e3ce]',
        canvasBgHex: '#f3e3ce',
        accentHex: '#c2410c',
        selectionStroke: '#c2410c',
      };
    case 'nord':
      return {
        appBg: 'dark bg-[#2e3440] text-[#eceff4]',
        headerBg: 'bg-[#242933] text-[#eceff4] border-[#434c5e] shadow-xs',
        sidebarBg: 'bg-[#2e3440] text-[#eceff4] border-[#434c5e]',
        toolbarBg: 'bg-[#242933] text-[#eceff4] border-[#434c5e]',
        cardBg: 'bg-[#3b4252] text-[#eceff4] border-[#434c5e]',
        modalBg: 'bg-[#2e3440] text-[#eceff4] border-[#434c5e]',
        subtoolbarBg: 'bg-[#242933]/90 text-[#eceff4] border-[#434c5e]',
        border: 'border-[#434c5e]',
        textPrimary: 'text-[#eceff4]',
        textMuted: 'text-[#d8dee9]/80',
        accentBtn: 'fcs-accent-btn bg-[#4c6f99] hover:bg-[#5e81ac] text-white',
        activeTool: 'fcs-active-tool bg-[#88c0d0] text-[#2e3440] shadow-sm font-bold ring-2 ring-[#88c0d0]/40',
        activeToolHover: 'hover:bg-[#3b4252] text-[#eceff4]',
        accentText: 'fcs-accent-text text-[#88c0d0]',
        accentBorder: 'fcs-accent-border border-[#88c0d0]',
        accentBadge: 'fcs-accent-badge bg-[#3b4252] text-[#88c0d0] border-[#5e81ac]',
        canvasOuterBg: 'bg-[#1d212a]',
        canvasBgHex: '#1d212a',
        accentHex: '#88c0d0',
        selectionStroke: '#88c0d0',
      };
    case 'monochrome':
      return {
        appBg: 'bg-[#f4f4f5] text-[#09090b]',
        headerBg: 'bg-white text-[#09090b] border-[#a1a1aa] shadow-xs',
        sidebarBg: 'bg-white text-[#09090b] border-[#a1a1aa]',
        toolbarBg: 'bg-white text-[#09090b] border-[#a1a1aa]',
        cardBg: 'bg-white text-[#09090b] border-[#a1a1aa]',
        modalBg: 'bg-white text-[#09090b] border-[#a1a1aa]',
        subtoolbarBg: 'bg-stone-100/90 text-[#09090b] border-[#a1a1aa]',
        border: 'border-[#a1a1aa]',
        textPrimary: 'text-[#09090b]',
        textMuted: 'text-[#3f3f46]',
        accentBtn: 'fcs-accent-btn bg-[#18181b] hover:bg-black text-white',
        activeTool: 'fcs-active-tool bg-stone-900 text-white shadow-sm font-bold ring-2 ring-stone-900/30',
        activeToolHover: 'hover:bg-stone-200 text-stone-900',
        accentText: 'fcs-accent-text text-stone-900',
        accentBorder: 'fcs-accent-border border-stone-900',
        accentBadge: 'fcs-accent-badge bg-stone-200 text-stone-900 border-stone-400',
        canvasOuterBg: 'bg-[#e4e4e7]',
        canvasBgHex: '#e4e4e7',
        accentHex: '#18181b',
        selectionStroke: '#0284c7',
      };
    case 'monochrome-dark':
      return {
        appBg: 'dark bg-[#09090b] text-[#fafafa]',
        headerBg: 'bg-[#111113] text-[#fafafa] border-[#3f3f46] shadow-xs',
        sidebarBg: 'bg-[#111113] text-[#fafafa] border-[#3f3f46]',
        toolbarBg: 'bg-[#111113] text-[#fafafa] border-[#3f3f46]',
        cardBg: 'bg-[#18181b] text-[#fafafa] border-[#3f3f46]',
        modalBg: 'bg-[#111113] text-[#fafafa] border-[#3f3f46]',
        subtoolbarBg: 'bg-[#18181b]/90 text-[#fafafa] border-[#3f3f46]',
        border: 'border-[#3f3f46]',
        textPrimary: 'text-[#fafafa]',
        textMuted: 'text-[#a1a1aa]',
        accentBtn: 'fcs-accent-btn bg-[#fafafa] hover:bg-white text-[#09090b]',
        activeTool: 'fcs-active-tool bg-[#fafafa] text-[#09090b] shadow-sm font-bold ring-2 ring-white/35',
        activeToolHover: 'hover:bg-[#27272a] text-[#fafafa]',
        accentText: 'fcs-accent-text text-[#f4f4f5]',
        accentBorder: 'fcs-accent-border border-[#e4e4e7]',
        accentBadge: 'fcs-accent-badge bg-[#27272a] text-[#fafafa] border-[#52525b]',
        canvasOuterBg: 'bg-[#000000]',
        canvasBgHex: '#000000',
        accentHex: '#fafafa',
        selectionStroke: '#38bdf8',
      };
    case 'navy':
      return {
        appBg: 'dark bg-[#0f172a] text-[#f1f5f9]',
        headerBg: 'bg-[#0b1222] text-[#f1f5f9] border-[#2b3c5e] shadow-xs',
        sidebarBg: 'bg-[#111c33] text-[#f1f5f9] border-[#2b3c5e]',
        toolbarBg: 'bg-[#0b1222] text-[#f1f5f9] border-[#2b3c5e]',
        cardBg: 'bg-[#16223b] text-[#f1f5f9] border-[#2b3c5e]',
        modalBg: 'bg-[#111c33] text-[#f1f5f9] border-[#2b3c5e]',
        subtoolbarBg: 'bg-[#0b1222]/90 text-[#f1f5f9] border-[#2b3c5e]',
        border: 'border-[#2b3c5e]',
        textPrimary: 'text-[#f1f5f9]',
        textMuted: 'text-[#94a3b8]',
        accentBtn: 'fcs-accent-btn bg-[#0284c7] hover:bg-[#0369a1] text-white',
        activeTool: 'fcs-active-tool bg-[#38bdf8] text-[#090f1d] shadow-sm font-bold ring-2 ring-[#38bdf8]/40',
        activeToolHover: 'hover:bg-[#1e2d4d] text-[#f1f5f9]',
        accentText: 'fcs-accent-text text-[#38bdf8]',
        accentBorder: 'fcs-accent-border border-[#38bdf8]',
        accentBadge: 'fcs-accent-badge bg-[#16223b] text-[#7dd3fc] border-[#0284c7]',
        canvasOuterBg: 'bg-[#090f1d]',
        canvasBgHex: '#090f1d',
        accentHex: '#38bdf8',
        selectionStroke: '#38bdf8',
      };
    case 'slate':
      return {
        appBg: 'dark bg-[#1f2024] text-[#e4e4e7]',
        headerBg: 'bg-[#18191d] text-[#e4e4e7] border-[#383b44] shadow-xs',
        sidebarBg: 'bg-[#1e1f24] text-[#e4e4e7] border-[#383b44]',
        toolbarBg: 'bg-[#18191d] text-[#e4e4e7] border-[#383b44]',
        cardBg: 'bg-[#26282e] text-[#e4e4e7] border-[#383b44]',
        modalBg: 'bg-[#1e1f24] text-[#e4e4e7] border-[#383b44]',
        subtoolbarBg: 'bg-[#18191d]/90 text-[#e4e4e7] border-[#383b44]',
        border: 'border-[#383b44]',
        textPrimary: 'text-[#e4e4e7]',
        textMuted: 'text-[#a1a1aa]',
        accentBtn: 'fcs-accent-btn bg-[#3b82f6] hover:bg-[#2563eb] text-white',
        activeTool: 'fcs-active-tool bg-[#93c5fd] text-[#111827] shadow-sm font-bold ring-2 ring-[#93c5fd]/35',
        activeToolHover: 'hover:bg-[#2e3139] text-[#e4e4e7]',
        accentText: 'fcs-accent-text text-[#93c5fd]',
        accentBorder: 'fcs-accent-border border-[#93c5fd]',
        accentBadge: 'fcs-accent-badge bg-[#26282e] text-[#bfdbfe] border-[#3b82f6]/60',
        canvasOuterBg: 'bg-[#141519]',
        canvasBgHex: '#141519',
        accentHex: '#93c5fd',
        selectionStroke: '#93c5fd',
      };
    case 'dark':
      return {
        appBg: 'dark bg-[#0f1712] text-emerald-100',
        headerBg: 'bg-[#121914] text-emerald-100 border-[#222e25] shadow-xs',
        sidebarBg: 'bg-[#141d16] text-emerald-100 border-[#222e25]',
        toolbarBg: 'bg-[#121914] text-emerald-100 border-[#222e25]',
        cardBg: 'bg-[#16221a] text-emerald-100 border-[#222e25]',
        modalBg: 'bg-[#141d16] text-emerald-100 border-[#222e25]',
        subtoolbarBg: 'bg-[#121914]/90 text-emerald-100 border-[#222e25]',
        border: 'border-[#222e25]',
        textPrimary: 'text-emerald-100',
        textMuted: 'text-emerald-400/70',
        accentBtn: 'fcs-accent-btn bg-emerald-700 hover:bg-emerald-600 text-white',
        activeTool: 'fcs-active-tool bg-emerald-500 text-stone-950 shadow-sm font-bold ring-2 ring-emerald-400/30',
        activeToolHover: 'hover:bg-[#1d2720] text-emerald-200',
        accentText: 'fcs-accent-text text-emerald-400',
        accentBorder: 'fcs-accent-border border-emerald-500',
        accentBadge: 'fcs-accent-badge bg-emerald-950 text-emerald-200 border-emerald-800',
        canvasOuterBg: 'bg-[#0a110d]',
        canvasBgHex: '#0a110d',
        accentHex: '#10b981',
        selectionStroke: '#10b981',
      };
    case 'light':
    default:
      return {
        appBg: 'bg-[#f7faf8] text-stone-900',
        headerBg: 'bg-white text-stone-800 border-stone-200 shadow-xs',
        sidebarBg: 'bg-white text-stone-800 border-stone-200',
        toolbarBg: 'bg-white text-stone-800 border-stone-200',
        cardBg: 'bg-white text-stone-800 border-stone-200',
        modalBg: 'bg-white text-stone-900 border-stone-200',
        subtoolbarBg: 'bg-white/90 text-stone-800 border-stone-200',
        border: 'border-stone-200',
        textPrimary: 'text-stone-900',
        textMuted: 'text-stone-500',
        accentBtn: 'fcs-accent-btn bg-emerald-700 hover:bg-emerald-800 text-white',
        activeTool: 'fcs-active-tool bg-emerald-700 text-white shadow-sm font-bold ring-2 ring-emerald-600/30',
        activeToolHover: 'hover:bg-stone-200/80 text-stone-950',
        accentText: 'fcs-accent-text text-emerald-700',
        accentBorder: 'fcs-accent-border border-emerald-500',
        accentBadge: 'fcs-accent-badge bg-emerald-100 text-emerald-800 border-emerald-300',
        canvasOuterBg: 'bg-[#eef5f1]',
        canvasBgHex: '#eef5f1',
        accentHex: '#059669',
        selectionStroke: '#059669',
      };
  }
}
