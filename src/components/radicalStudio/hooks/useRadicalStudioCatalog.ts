import { useEffect, useMemo, useRef, useState } from 'react';
import type { CustomPart, FontProject, GlyphData } from '../../../types';
import { INITIAL_STUDIO_RADICAL_DEFS, type FontStyleOption } from '../../../utils/radicalExtractor';
import {
  getStudioRadicalPresets,
  loadStudioRadicalPresets,
  KANJI_PRESETS_BY_CATEGORY,
} from '../types';
import {
  getRadicalKanjiDatabase,
  isKangxiRadicalDatabaseLoaded,
  loadKangxiRadicalDatabase,
} from '../../../data/kanjiRadicalDatabase';

export function useRadicalStudioCatalog(params: {
  isOpen: boolean;
  initialLoadDone: boolean;
  parts: CustomPart[];
  activePart: CustomPart | null;
  project: FontProject;
  activeCategory: string;
  searchQuery: string;
  selectedFontStyle: FontStyleOption;
  showExtractModal: boolean;
  handleUpgradeDefaultParts: (fontStyle?: FontStyleOption, silent?: boolean) => Promise<void> | void;
}) {
  const {
    isOpen,
    initialLoadDone,
    parts,
    activePart,
    project,
    activeCategory,
    searchQuery,
    selectedFontStyle,
    showExtractModal,
    handleUpgradeDefaultParts,
  } = params;

  const activePartId = activePart?.id ?? '';
  const activePartName = activePart?.name ?? '';
  const activePartChar = activePart?.char ?? '';
  const activePartCategory = activePart?.category;

  const [kangxiDbLoaded, setKangxiDbLoaded] = useState<boolean>(() => isKangxiRadicalDatabaseLoaded());

  useEffect(() => {
    if (!isOpen || kangxiDbLoaded) return;
    let cancelled = false;
    void Promise.all([loadKangxiRadicalDatabase(), loadStudioRadicalPresets()])
      .then(() => {
        if (!cancelled) setKangxiDbLoaded(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen, kangxiDbLoaded]);

  const relatedKanjiList = useMemo(() => {
    if (!activePartId && !activePartName) return ['休', '体', '保', '信', '作', '使', '個', '倍', '値', '倶'];

    const matchEntry = kangxiDbLoaded
      ? getRadicalKanjiDatabase().find(
          (r) =>
            (activePartName && (activePartName.includes(r.name) || r.name.includes(activePartName))) ||
            (activePartChar && r.char === activePartChar) ||
            r.id === activePartId
        )
      : undefined;

    if (matchEntry && matchEntry.kanjiList.length > 0) {
      return matchEntry.kanjiList;
    }

    const categoryPresets = (activePartCategory ? KANJI_PRESETS_BY_CATEGORY[activePartCategory] : null) || KANJI_PRESETS_BY_CATEGORY.other;
    const projectChars = (Object.values(project.glyphs || {}) as GlyphData[]).map((g) => g.char);
    const combined = Array.from(new Set([...categoryPresets, ...projectChars])).filter(Boolean);
    return combined.length > 0 ? combined.slice(0, 20) : ['休', '体', '保', '信', '作', '使', '個', '倍'];
  }, [kangxiDbLoaded, activePartId, activePartName, activePartChar, activePartCategory, project.glyphs]);

  const hasUpgradedDefaultsRef = useRef(false);

  useEffect(() => {
    if (!isOpen || !initialLoadDone || hasUpgradedDefaultsRef.current) return;
    hasUpgradedDefaultsRef.current = true;

    const hasLowQualityDefaults = parts.some((p) => {
      if (typeof p.updatedAt === 'number' && p.updatedAt > 0) return false;
      const isInitialPart = INITIAL_STUDIO_RADICAL_DEFS.some(
        (d) => p.name === d.name || p.id === d.id
      );
      if (!isInitialPart || !p.contours || p.contours.length === 0) return false;
      const totalNodes = p.contours.reduce((acc, c) => acc + (c.nodes?.length || 0), 0);
      const hasSmooth = p.contours.some((c) =>
        c.nodes?.some((n) => n.type === 'smooth' && (n.handleIn || n.handleOut))
      );
      return totalNodes < 30 || !hasSmooth;
    });

    if (!hasLowQualityDefaults) return;

    // Defer heavy font vectorization until after the modal finishes opening and painting.
    const runUpgrade = () => {
      void handleUpgradeDefaultParts(selectedFontStyle, true);
    };
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      const idleId = window.requestIdleCallback(runUpgrade, { timeout: 1500 });
      return () => window.cancelIdleCallback(idleId);
    }
    const timer = setTimeout(runUpgrade, 800);
    return () => clearTimeout(timer);
  }, [isOpen, initialLoadDone, parts, selectedFontStyle, handleUpgradeDefaultParts]);

  const filteredPresets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const rawQ = searchQuery.trim();
    const presets = kangxiDbLoaded ? getStudioRadicalPresets() : getStudioRadicalPresets();
    return presets.filter((radical) => {
      const matchesCat = activeCategory === 'all' || radical.category === activeCategory;
      const matchesSearch =
        q === '' ||
        radical.name.toLowerCase().includes(q) ||
        (radical.char && radical.char.includes(rawQ)) ||
        (radical.description && radical.description.toLowerCase().includes(q));
      return matchesCat && matchesSearch;
    });
  }, [kangxiDbLoaded, activeCategory, searchQuery]);

  const modifiedGlyphs = useMemo(() => {
    if (!showExtractModal) return [];
    return (Object.values(project?.glyphs || {}) as GlyphData[]).filter(
      (g) => g && g.contours && g.contours.length > 0
    );
  }, [showExtractModal, project?.glyphs]);

  return {
    relatedKanjiList,
    filteredPresets,
    modifiedGlyphs,
  };
}
