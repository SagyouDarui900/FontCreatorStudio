import React, { useState, useMemo, useEffect, useRef, useDeferredValue } from 'react';
import { FontProject, GlyphColorLabel, GlyphData, GlyphStatus } from '../../types';
import { UNICODE_CATEGORIES, getCategoryCharList } from '../../data/unicodeTables';
import { getImmutableCompletedUnicodeSet, isGlyphCompleted } from '../../utils/glyphCompletion';
import { resolveGlyphStatusForFilter } from '../../utils/glyphStatus';
import { STORAGE_KEYS, getStorageItem, setStorageItem } from '../../utils/storageKeys';
import { isKanjiDictionaryLoaded, loadKanjiDictionary, matchesKanjiDictionaryQuery } from '../../data/kanjiDictionary';
import { JIS_AJ1_DUAL_VARIANTS, KYUJITAI_TO_SHINJITAI, SHINJITAI_TO_KYUJITAI, getRelatedVariantChars } from '../../data/kanjiVariants';
import { GridDensity } from './types';
import { useUserPreferences } from '../../contexts/UserPreferencesContext';

export interface UseGlyphGridFilterProps {
  project: FontProject;
  onSelectGlyph: (unicode: number, char: string) => void;
  onClose: () => void;
  isOverlay?: boolean;
  isPinned?: boolean;
  dockSide?: 'left' | 'right';
}

const CATEGORY_COUNT_MAP: Record<string, number> = (() => {
  const map: Record<string, number> = {};
  for (const cat of UNICODE_CATEGORIES) {
    map[cat.id] = getCategoryCharList(cat).length;
  }
  return map;
})();

const EMPTY_CATEGORY_ITEMS: Array<{ char: string; code: number; name: string }> = [];
const JA_COLLATOR = new Intl.Collator('ja');
const HEX_QUERY_PATTERN = /^[0-9a-fx+]+$/i;

const formatCategoryCount = (id: string): string =>
  `${(CATEGORY_COUNT_MAP[id] ?? 0).toLocaleString()}字`;

/**
 * Category groups for the creation grid sidebar, as pure data so the
 * ligature category (and every other category) can be tested without
 * rendering the hook.
 */
export function buildCategoryGroups(modifiedCount: number) {
  return [
    {
      groupName: '作成状況',
      items: [
        { id: 'modified', name: '作成済み文字', count: `${modifiedCount.toLocaleString()}字` },
      ],
    },
    {
      groupName: 'かな',
      items: [
        { id: 'hiragana', name: 'ひらがな', count: formatCategoryCount('hiragana') },
        { id: 'katakana', name: 'カタカナ', count: formatCategoryCount('katakana') },
        { id: 'hentaigana', name: '変体仮名', count: formatCategoryCount('hentaigana') },
      ],
    },
    {
      groupName: '英数・記号',
      items: [
        { id: 'basic_latin_alnum', name: '半角英数', count: formatCategoryCount('basic_latin_alnum') },
        { id: 'ascii_symbols', name: '半角記号', count: formatCategoryCount('ascii_symbols') },
        { id: 'fullwidth_alnum', name: '全角英数', count: formatCategoryCount('fullwidth_alnum') },
        { id: 'symbols', name: '記号1：和文約物・全角記号', count: formatCategoryCount('symbols') },
        { id: 'symbols_2', name: '記号2：拡張約物・数学・矢印・単位', count: formatCategoryCount('symbols_2') },
        { id: 'symbols_3', name: '記号3：囲み・ローマ・ギリシャ・キリル', count: formatCategoryCount('symbols_3') },
        { id: 'symbols_4', name: '記号4：罫線・ブロック・分数・上下付き', count: formatCategoryCount('symbols_4') },
        { id: 'vertical_forms', name: '縦書き約物・記号', count: formatCategoryCount('vertical_forms') },
        { id: 'ligature_forms', name: '合字・リガチャー', count: formatCategoryCount('ligature_forms') },
      ],
    },
    {
      groupName: '小学校配当漢字 (教育漢字)',
      items: [
        { id: 'grade1', name: '小学1年漢字', count: formatCategoryCount('grade1') },
        { id: 'grade2', name: '小学2年漢字', count: formatCategoryCount('grade2') },
        { id: 'grade3', name: '小学3年漢字', count: formatCategoryCount('grade3') },
        { id: 'grade4', name: '小学4年漢字', count: formatCategoryCount('grade4') },
        { id: 'grade5', name: '小学5年漢字', count: formatCategoryCount('grade5') },
        { id: 'grade6', name: '小学6年漢字', count: formatCategoryCount('grade6') },
      ],
    },
    {
      groupName: '常用・JIS水準漢字',
      items: [
        { id: 'jouyou', name: '常用漢字', count: formatCategoryCount('jouyou') },
        { id: 'jinmeiyo', name: '人名用漢字', count: formatCategoryCount('jinmeiyo') },
        { id: 'jis_1', name: 'JIS第1水準漢字', count: formatCategoryCount('jis_1') },
        { id: 'jis_2', name: 'JIS第2水準漢字', count: formatCategoryCount('jis_2') },
        { id: 'jis_3', name: 'JIS第3水準漢字', count: formatCategoryCount('jis_3') },
        { id: 'jis_4', name: 'JIS第4水準漢字', count: formatCategoryCount('jis_4') },
      ],
    },
    {
      groupName: 'その他',
      items: [
        { id: 'halfwidth', name: '半角カタカナ', count: formatCategoryCount('halfwidth') },
        { id: 'gaiji', name: '外字 (私用領域)', count: formatCategoryCount('gaiji') },
      ],
    },
  ];
}

/** Quick category tabs shown above the creation grid. */
export function buildQuickCategoryTabs(modifiedCount: number) {
  return [
    { id: 'modified', label: `作成済 (${modifiedCount})` },
    { id: 'hiragana', label: 'ひらがな' },
    { id: 'katakana', label: 'カタカナ' },
    { id: 'hentaigana', label: '変体仮名' },
    { id: 'basic_latin_alnum', label: '半角英数' },
    { id: 'symbols', label: '記号1' },
    { id: 'symbols_2', label: '記号2' },
    { id: 'symbols_3', label: '記号3' },
    { id: 'symbols_4', label: '記号4' },
    { id: 'vertical_forms', label: '縦書記号' },
    { id: 'ligature_forms', label: '合字' },
    { id: 'grade1', label: '小1' },
    { id: 'grade2', label: '小2' },
    { id: 'grade3', label: '小3' },
    { id: 'grade4', label: '小4' },
    { id: 'grade5', label: '小5' },
    { id: 'grade6', label: '小6' },
    { id: 'jouyou', label: '常用' },
    { id: 'jinmeiyo', label: '人名用' },
    { id: 'jis_1', label: 'JIS第1' },
    { id: 'jis_2', label: 'JIS第2' },
    { id: 'jis_3', label: 'JIS第3' },
    { id: 'jis_4', label: 'JIS第4' },
    { id: 'halfwidth', label: '半角カナ' },
    { id: 'gaiji', label: '外字' },
  ];
}

const getDefaultSidebarWidth = () => {
  return 264;
};

const clampSidebarWidth = (width: number) => {
  const maxW =
    typeof window !== 'undefined'
      ? Math.max(320, Math.min(window.innerWidth * 0.65, 760))
      : 760;
  return Math.max(232, Math.min(maxW, Math.round(width)));
};

export function useGlyphGridFilter({
  project,
  onSelectGlyph,
  onClose,
  isOverlay = false,
  isPinned = false,
  dockSide = 'left',
}: UseGlyphGridFilterProps) {
  const [activeCategoryId, setActiveCategoryId] = useState<string>('hiragana');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'pending'>('all');
  const [workflowStatusFilter, setWorkflowStatusFilter] = useState<'all' | GlyphStatus>('all');
  const [colorLabelFilter, setColorLabelFilter] = useState<'all' | GlyphColorLabel>('all');
  const [tagFilter, setTagFilter] = useState<string>('all');
  const [customCharInput, setCustomCharInput] = useState<string>('');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const { preferences } = useUserPreferences();
  // Initial grid density comes from the preferences (default 'medium').
  // The toolbar can still change it for the session; the preference only
  // decides the starting value.
  const [gridDensity, setGridDensity] = useState<GridDensity>(() => preferences.defaultGridDensity);
  useEffect(() => {
    setGridDensity(preferences.defaultGridDensity);
  }, [preferences.defaultGridDensity]);
  const [isCategoryDropdownOpen, setIsCategoryDropdownOpen] = useState<boolean>(false);
  const [kanjiDictLoaded, setKanjiDictLoaded] = useState<boolean>(() => isKanjiDictionaryLoaded());
  const categoryDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (kanjiDictLoaded || searchQuery.trim() === '') return;
    let cancelled = false;
    void loadKanjiDictionary()
      .then(() => {
        if (!cancelled) setKanjiDictLoaded(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [searchQuery, kanjiDictLoaded]);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeCategoryId, searchQuery, statusFilter, workflowStatusFilter, colorLabelFilter, tagFilter, gridDensity]);

  // Close custom category dropdown on outside pointerdown or Escape
  useEffect(() => {
    const handleCategoryClickOutside = (e: PointerEvent) => {
      if (
        categoryDropdownRef.current &&
        (!(e.target instanceof Node) || !categoryDropdownRef.current.contains(e.target))
      ) {
        setIsCategoryDropdownOpen(false);
      }
    };
    const handleDropdownKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setIsCategoryDropdownOpen(false);
      }
    };
    if (isCategoryDropdownOpen) {
      document.addEventListener('pointerdown', handleCategoryClickOutside);
      window.addEventListener('keydown', handleDropdownKeyDown);
      return () => {
        document.removeEventListener('pointerdown', handleCategoryClickOutside);
        window.removeEventListener('keydown', handleDropdownKeyDown);
      };
    }
  }, [isCategoryDropdownOpen]);

  // Resizable sidebar width with LocalStorage persistence
  const readPersistedSidebarWidth = () => {
    const saved = getStorageItem(STORAGE_KEYS.SIDEBAR_WIDTH);
    if (saved) {
      const val = Number.parseInt(saved, 10);
      if (Number.isFinite(val) && val >= 220 && val <= 800) {
        return clampSidebarWidth(val);
      }
    }
    return getDefaultSidebarWidth();
  };
  const [sidebarWidth, setSidebarWidth] = useState<number>(readPersistedSidebarWidth);

  useEffect(() => {
    const handleSync = (ev?: Event) => {
      const detail = (ev as CustomEvent<{ keys?: string[] }> | undefined)?.detail;
      if (detail?.keys && !detail.keys.includes(STORAGE_KEYS.SIDEBAR_WIDTH.primary)) {
        return;
      }
      setSidebarWidth(readPersistedSidebarWidth());
    };
    window.addEventListener('fcs_local_prefs_changed', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener('fcs_local_prefs_changed', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);
  const [isResizing, setIsResizing] = useState<boolean>(false);
  const [isFilterExpanded, setIsFilterExpanded] = useState<boolean>(false);
  const [isSearchHeaderExpanded, setIsSearchHeaderExpanded] = useState<boolean>(true);
  const cleanupDragRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupDragRef.current?.();
      cleanupDragRef.current = null;
    };
  }, []);

  // Drag resizer handler for left sidebar
  const handleResizeStart = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();

    cleanupDragRef.current?.();

    const target = e.currentTarget as HTMLElement;
    const pointerId = e.pointerId;
    try {
      target.setPointerCapture?.(pointerId);
    } catch {
      // ignore unsupported pointer capture
    }

    setIsResizing(true);
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const startX = e.clientX;
    const startWidth = sidebarWidth;
    const deltaMultiplier = dockSide === 'right' ? -1 : 1;
    let rafId: number | null = null;
    let latestClientX = startX;

    const finishDrag = (persist: boolean) => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      setIsResizing(false);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';

      try {
        if (target.hasPointerCapture?.(pointerId)) {
          target.releasePointerCapture(pointerId);
        }
      } catch {
        // ignore
      }

      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
      cleanupDragRef.current = null;

      if (persist) {
        const finalWidth = clampSidebarWidth(startWidth + (latestClientX - startX) * deltaMultiplier);
        setSidebarWidth(finalWidth);
        setStorageItem(STORAGE_KEYS.SIDEBAR_WIDTH, String(finalWidth));
      }
    };

    const handlePointerMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      moveEvent.preventDefault();
      latestClientX = moveEvent.clientX;
      const newWidth = clampSidebarWidth(startWidth + (latestClientX - startX) * deltaMultiplier);

      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        setSidebarWidth(newWidth);
      });
    };

    const handlePointerUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== pointerId) return;
      latestClientX = upEvent.clientX;
      finishDrag(true);
    };

    const handlePointerCancel = (cancelEvent: PointerEvent) => {
      if (cancelEvent.pointerId !== pointerId) return;
      finishDrag(true);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);

    cleanupDragRef.current = () => finishDrag(false);
  };

  const activeCategory = useMemo(() => {
    return UNICODE_CATEGORIES.find((c) => c.id === activeCategoryId) || UNICODE_CATEGORIES[0];
  }, [activeCategoryId]);

  const deferredGlyphs = useDeferredValue(project.glyphs);

  const modifiedCategoryList = useMemo(() => {
    if (activeCategoryId !== 'modified') {
      return EMPTY_CATEGORY_ITEMS;
    }
    const glyphs = (Object.values(project.glyphs) as GlyphData[])
      .filter((g) => isGlyphCompleted(g))
      .sort((a, b) => a.unicode - b.unicode);
    return glyphs.map((g) => {
      let displayChar = g.char;
      if (!displayChar) {
        try {
          displayChar = g.unicode > 0 && g.unicode <= 0x10ffff ? String.fromCodePoint(g.unicode) : '';
        } catch {
          displayChar = '';
        }
      }
      return {
        char: displayChar,
        code: g.unicode,
        name: `U+${g.unicode.toString(16).toUpperCase().padStart(4, '0')}`,
      };
    });
  }, [activeCategoryId, project.glyphs]);

  // Compute character list for current category without invalidating static Unicode categories on glyph edits
  const rawCategoryList = useMemo(() => {
    if (activeCategoryId === 'modified') {
      return modifiedCategoryList;
    }
    return getCategoryCharList(activeCategory);
  }, [activeCategory, activeCategoryId, modifiedCategoryList]);

  // Stable Set representing which glyphs are completed (shared cache across canvas, grid, and progress pill)
  const completedSet = useMemo(
    () => getImmutableCompletedUnicodeSet(project.glyphs),
    [project.glyphs]
  );

  // Category completion statistics
  const categoryStats = useMemo(() => {
    const total = rawCategoryList.length;
    let completed = 0;
    for (const item of rawCategoryList) {
      if (completedSet.has(item.code)) {
        completed++;
      }
    }
    const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, percent };
  }, [rawCategoryList, completedSet]);

  const workflowStatusCounts = useMemo(() => {
    const counts: Record<GlyphStatus, number> = { todo: 0, draft: 0, review: 0, done: 0 };
    for (const item of rawCategoryList) {
      const g = deferredGlyphs[item.code];
      if (!g) {
        counts.todo++;
      } else {
        counts[resolveGlyphStatusForFilter(g)]++;
      }
    }
    return counts;
  }, [rawCategoryList, deferredGlyphs]);

  const availableTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const key in deferredGlyphs) {
      const g = deferredGlyphs[key as unknown as number];
      if (!g?.tags?.length) continue;
      for (const tag of g.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    if (counts.size === 0) return [];
    return Array.from(counts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || JA_COLLATOR.compare(a.tag, b.tag));
  }, [deferredGlyphs]);

  useEffect(() => {
    if (tagFilter !== 'all' && !availableTags.some((t) => t.tag === tagFilter)) {
      setTagFilter('all');
    }
  }, [tagFilter, availableTags]);

  // Filtered by search, completion, workflow status, color label & tag
  const charList = useMemo(() => {
    let list = rawCategoryList;

    if (statusFilter === 'completed') {
      list = list.filter((item) => completedSet.has(item.code));
    } else if (statusFilter === 'pending') {
      list = list.filter((item) => !completedSet.has(item.code));
    }

    if (workflowStatusFilter !== 'all') {
      list = list.filter(
        (item) => resolveGlyphStatusForFilter(project.glyphs[item.code]) === workflowStatusFilter
      );
    }

    if (colorLabelFilter !== 'all') {
      list = list.filter((item) => project.glyphs[item.code]?.colorLabel === colorLabelFilter);
    }

    if (tagFilter !== 'all') {
      list = list.filter((item) => project.glyphs[item.code]?.tags?.includes(tagFilter));
    }

    const trimmedQuery = searchQuery.trim();
    if (!trimmedQuery) {
      return list;
    }

    const query = trimmedQuery.toLowerCase();
    const tagQuery = query.startsWith('#') ? query.slice(1) : query;
    const mightMatchHex = HEX_QUERY_PATTERN.test(query);
    const isFullwidthQuery = query === '全角';
    const isSpaceQuery = query === '空白' || query === 'スペース';

    return list.filter((item) => {
      if (item.char.toLowerCase().includes(query)) return true;
      if (item.name && item.name.toLowerCase().includes(query)) return true;

      if (mightMatchHex) {
        const hex = item.code.toString(16);
        const hexPadded = hex.length < 4 ? hex.padStart(4, '0') : hex;
        if (
          hex.includes(query) ||
          hexPadded.includes(query) ||
          `u+${hex}`.includes(query) ||
          `u+${hexPadded}`.includes(query) ||
          `0x${hex}`.includes(query) ||
          `0x${hexPadded}`.includes(query)
        ) {
          return true;
        }
      }

      if (isFullwidthQuery && (item.code === 0x3000 || (item.code >= 0xff01 && item.code <= 0xff5e))) {
        return true;
      }
      if (
        isSpaceQuery &&
        (item.code === 0x3000 ||
          item.code === 0x0020 ||
          item.code === 0x00a0 ||
          item.code === 0x2002 ||
          item.code === 0x2003)
      ) {
        return true;
      }

      if (item.code >= 0x3400) {
        if ((kanjiDictLoaded || isKanjiDictionaryLoaded()) && matchesKanjiDictionaryQuery(item.char, query)) return true;
        if ((query === '旧字' || query === '旧字体') && Boolean(KYUJITAI_TO_SHINJITAI[item.char])) {
          return true;
        }
        if ((query === '新字' || query === '新字体') && Boolean(SHINJITAI_TO_KYUJITAI[item.char])) {
          return true;
        }
        if ((query === 'jis90' || query === 'jis2004' || query === 'ivs') && Boolean(JIS_AJ1_DUAL_VARIANTS[item.char])) {
          return true;
        }
        if (query.startsWith('異体:') || query.startsWith('異体：')) {
          const target = query.slice(3).trim();
          if (target && (item.char === target || getRelatedVariantChars(item.char).includes(target))) {
            return true;
          }
        }
      }

      const glyph = project.glyphs[item.code];
      if (!glyph) return false;
      if (glyph.notes && glyph.notes.toLowerCase().includes(query)) return true;
      if (
        tagQuery.length > 0 &&
        glyph.tags?.some((t) => t.toLowerCase().includes(tagQuery))
      ) {
        return true;
      }
      return false;
    });
  }, [rawCategoryList, statusFilter, workflowStatusFilter, colorLabelFilter, tagFilter, searchQuery, completedSet, project.glyphs, kanjiDictLoaded]);

  const pageSize = useMemo(() => {
    if (charList.length <= 120) {
      return 150;
    }
    return gridDensity === 'large' ? 90 : gridDensity === 'medium' ? 120 : 150;
  }, [charList.length, gridDensity]);

  const totalPages = Math.max(1, Math.ceil(charList.length / pageSize));
  const validPage = Math.max(1, Math.min(currentPage, totalPages));

  // Automatically keep currentPage synchronized when filtered list or totalPages shrinks
  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    } else if (currentPage < 1) {
      setCurrentPage(1);
    }
  }, [currentPage, totalPages]);

  const paginatedList = useMemo(() => {
    const start = (validPage - 1) * pageSize;
    return charList.slice(start, start + pageSize);
  }, [charList, validPage, pageSize]);

  const handleAddCustomChar = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customCharInput.trim();
    if (!trimmed) return;
    const char = [...trimmed][0];
    const code = char ? (char.codePointAt(0) ?? 0) : 0;
    if (code > 0) {
      onSelectGlyph(code, char);
    }
    setCustomCharInput('');
    if ((isOverlay && !isPinned) || window.innerWidth < 640) {
      onClose();
    }
  };

  const modifiedCount = completedSet.size;

  const categoryGroups = useMemo(
    () => buildCategoryGroups(modifiedCount),
    [modifiedCount]
  );

  const activeCategoryDisplayName = useMemo(() => {
    if (activeCategoryId === 'modified') {
      return `作成済み (${modifiedCount.toLocaleString()}字)`;
    }
    const found = UNICODE_CATEGORIES.find((c) => c.id === activeCategoryId);
    if (!found) return `ひらがな (${formatCategoryCount('hiragana')})`;
    if (found.id === 'hiragana') return `ひらがな (${formatCategoryCount('hiragana')})`;
    if (found.id === 'katakana') return `カタカナ (${formatCategoryCount('katakana')})`;
    if (found.id === 'hentaigana') return `変体仮名 (${formatCategoryCount('hentaigana')})`;
    if (found.id === 'basic_latin_alnum') return `半角英数 (${formatCategoryCount('basic_latin_alnum')})`;
    if (found.id === 'ascii_symbols') return `半角記号 (${formatCategoryCount('ascii_symbols')})`;
    if (found.id === 'fullwidth_alnum') return `全角英数 (${formatCategoryCount('fullwidth_alnum')})`;
    if (found.id === 'symbols') return `記号1：和文約物・記号 (${formatCategoryCount('symbols')})`;
    if (found.id === 'symbols_2') return `記号2：拡張記号 (${formatCategoryCount('symbols_2')})`;
    if (found.id === 'symbols_3') return `記号3：囲み・欧文拡張 (${formatCategoryCount('symbols_3')})`;
    if (found.id === 'symbols_4') return `記号4：罫線・分数等 (${formatCategoryCount('symbols_4')})`;
    if (found.id === 'vertical_forms') return `縦書き約物 (${formatCategoryCount('vertical_forms')})`;
    if (found.id === 'ligature_forms') return `合字・リガチャー (${formatCategoryCount('ligature_forms')})`;
    if (found.id === 'grade1') return `小学1年漢字 (${formatCategoryCount('grade1')})`;
    if (found.id === 'grade2') return `小学2年漢字 (${formatCategoryCount('grade2')})`;
    if (found.id === 'grade3') return `小学3年漢字 (${formatCategoryCount('grade3')})`;
    if (found.id === 'grade4') return `小学4年漢字 (${formatCategoryCount('grade4')})`;
    if (found.id === 'grade5') return `小学5年漢字 (${formatCategoryCount('grade5')})`;
    if (found.id === 'grade6') return `小学6年漢字 (${formatCategoryCount('grade6')})`;
    if (found.id === 'jouyou') return `常用漢字 (${formatCategoryCount('jouyou')})`;
    if (found.id === 'jinmeiyo') return `人名用漢字 (${formatCategoryCount('jinmeiyo')})`;
    if (found.id === 'jis_1') return `JIS第1水準 (${formatCategoryCount('jis_1')})`;
    if (found.id === 'jis_2') return `JIS第2水準 (${formatCategoryCount('jis_2')})`;
    if (found.id === 'jis_3') return `JIS第3水準 (${formatCategoryCount('jis_3')})`;
    if (found.id === 'jis_4') return `JIS第4水準 (${formatCategoryCount('jis_4')})`;
    if (found.id === 'halfwidth') return `半角カタカナ (${formatCategoryCount('halfwidth')})`;
    if (found.id === 'gaiji') return `外字・私用領域 (${formatCategoryCount('gaiji')})`;
    return found.name;
  }, [activeCategoryId, modifiedCount]);

  const quickCategoryTabs = useMemo(
    () => buildQuickCategoryTabs(modifiedCount),
    [modifiedCount]
  );

  return {
    activeCategoryId,
    setActiveCategoryId,
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    workflowStatusFilter,
    setWorkflowStatusFilter,
    colorLabelFilter,
    setColorLabelFilter,
    tagFilter,
    setTagFilter,
    availableTags,
    workflowStatusCounts,
    customCharInput,
    setCustomCharInput,
    currentPage,
    setCurrentPage,
    gridDensity,
    setGridDensity,
    isCategoryDropdownOpen,
    setIsCategoryDropdownOpen,
    categoryDropdownRef,
    sidebarWidth,
    setSidebarWidth,
    isResizing,
    isFilterExpanded,
    setIsFilterExpanded,
    isSearchHeaderExpanded,
    setIsSearchHeaderExpanded,
    handleResizeStart,
    handleAddCustomChar,
    rawCategoryList,
    completedSet,
    categoryStats,
    charList,
    pageSize,
    totalPages,
    validPage,
    paginatedList,
    modifiedCount,
    categoryGroups,
    activeCategoryDisplayName,
    quickCategoryTabs,
  };
}
