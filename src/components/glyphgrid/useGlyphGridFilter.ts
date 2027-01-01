import React, { useState, useMemo, useEffect, useRef, useDeferredValue } from 'react';
import { FontProject, GlyphColorLabel, GlyphData, GlyphStatus } from '../../types';
import { UNICODE_CATEGORIES, getCategoryCharList } from '../../data/unicodeTables';
import { getImmutableCompletedUnicodeSet, isGlyphCompleted } from '../../utils/glyphCompletion';
import { resolveGlyphStatusForFilter } from '../../utils/glyphStatus';
import { STORAGE_KEYS, getStorageItem, setStorageItem } from '../../utils/storageKeys';
import { isKanjiDictionaryLoaded, loadKanjiDictionary } from '../../data/kanjiDictionary';
import { GridDensity } from './types';
import { useUserPreferences } from '../../contexts/UserPreferencesContext';
import {
  EMPTY_CATEGORY_ITEMS,
  JA_COLLATOR,
  buildCategoryGroups,
  buildQuickCategoryTabs,
  filterGlyphCategoryItems,
  getActiveCategoryDisplayName,
} from './glyphGridCategories';

export { buildCategoryGroups, buildQuickCategoryTabs };

export interface UseGlyphGridFilterProps {
  project: FontProject;
  onSelectGlyph: (unicode: number, char: string) => void;
  onClose: () => void;
  isOverlay?: boolean;
  isPinned?: boolean;
  dockSide?: 'left' | 'right';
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
  const charList = useMemo(
    () =>
      filterGlyphCategoryItems({
        rawCategoryList,
        glyphs: project.glyphs,
        completedSet,
        statusFilter,
        workflowStatusFilter,
        colorLabelFilter,
        tagFilter,
        searchQuery,
        kanjiDictLoaded,
      }),
    [rawCategoryList, statusFilter, workflowStatusFilter, colorLabelFilter, tagFilter, searchQuery, completedSet, project.glyphs, kanjiDictLoaded]
  );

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

  const activeCategoryDisplayName = useMemo(
    () => getActiveCategoryDisplayName(activeCategoryId, modifiedCount),
    [activeCategoryId, modifiedCount]
  );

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
