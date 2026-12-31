import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { KANJI_RADICALS } from '../../data/kanjiRadicals';
import type { KangxiRadicalFullEntry } from '../../data/kangxi214Radicals';
import {
  findKangxiRadicalByChar,
  getSuggestedKangxiRadicalsForChar,
  isKangxiRadicalDatabaseLoaded,
  loadKangxiRadicalDatabase,
} from '../../data/kanjiRadicalDatabase';
import { PathContour, CustomPart, RadicalPlacement, GlyphData } from '../../types';
import {
  generateId,
  transformContoursForPlacement,
  scaleContoursBetweenUpm,
  compensateAnisotropicStrokeWidth,
} from '../../utils/path';
import { computeComponentRefTransform } from '../../utils/componentRefs';
import {
  extractRadicalFromFont,
  getOrExtractRadicalContours,
  RADICAL_FONT_OPTIONS,
  FontStyleOption,
} from '../../utils/radicalExtractor';
import { useModalContext } from '../../contexts/ModalContext';
import {
  STORAGE_KEYS,
  getBooleanStorageItem,
  setBooleanStorageItem,
} from '../../utils/storageKeys';
import {
  DrawerTab,
  RadicalsDrawerProps,
  useRadicalsResize,
  useCustomPartsPersistence,
} from './index';

export interface BatchModalTarget {
  radicalName: string;
  sourceContours: PathContour[];
  defaultKanjiList?: string[];
  defaultPlacement?: RadicalPlacement;
}

type UseRadicalsDrawerControllerParams = Pick<
  RadicalsDrawerProps,
  'isOpen' | 'onClose' | 'onInsertRadical' | 'selectedChar' | 'allGlyphs' | 'unitsPerEm'
> & {
  baselineY: number;
};

export function useRadicalsDrawerController({
  isOpen,
  onClose,
  onInsertRadical,
  selectedChar,
  allGlyphs,
  baselineY,
  unitsPerEm,
}: UseRadicalsDrawerControllerParams) {
  const resize = useRadicalsResize();
  const [activeTab, setActiveTab] = useState<DrawerTab>('preset');
  const [placement, setPlacement] = useState<RadicalPlacement>('auto');
  const [linkAsComponent, setLinkAsComponent] = useState<boolean>(false);
  const [preserveStrokeWidth, setPreserveStrokeWidth] = useState<boolean>(false);
  const [selectedFontStyle, setSelectedFontStyle] = useState<FontStyleOption>(RADICAL_FONT_OPTIONS[0]);
  const [presetSearch, setPresetSearch] = useState<string>('');
  const [batchModalTarget, setBatchModalTarget] = useState<BatchModalTarget | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [shapeCategoryFilter, setShapeCategoryFilter] = useState<string>('all');
  const [extractingKangxiNum, setExtractingKangxiNum] = useState<number | null>(null);
  const [isLicenseModalOpen, setIsLicenseModalOpen] = useState<boolean>(false);

  // Font Extraction Tool State
  const [extractChar, setExtractChar] = useState<string>('氵');
  const [extractFontFamily, setExtractFontFamily] = useState<string>(RADICAL_FONT_OPTIONS[0].fontFamily);
  const [extractWeight, setExtractWeight] = useState<number>(RADICAL_FONT_OPTIONS[0].fontWeight);
  const [extractRegion, setExtractRegion] = useState<'full' | 'hen' | 'tsukuri' | 'kanmuri' | 'ashi'>('full');
  const [extractSmoothing, setExtractSmoothing] = useState<number>(0.5);
  const [isExtracting, setIsExtracting] = useState<boolean>(false);
  const [extractedContours, setExtractedContours] = useState<PathContour[]>([]);

  const [isFontStyleExpanded, setIsFontStyleExpanded] = useState<boolean>(() =>
    getBooleanStorageItem(STORAGE_KEYS.RADICALS_FONT_STYLE_EXPANDED, true)
  );
  const [isPlacementExpanded, setIsPlacementExpanded] = useState<boolean>(() =>
    getBooleanStorageItem(STORAGE_KEYS.RADICALS_PLACEMENT_EXPANDED, true)
  );
  const [isFiltersExpanded, setIsFiltersExpanded] = useState<boolean>(() =>
    getBooleanStorageItem(STORAGE_KEYS.RADICALS_FILTERS_EXPANDED, true)
  );

  const toggleFontStyleExpanded = useCallback(() => {
    setIsFontStyleExpanded((prev) => {
      const next = !prev;
      setBooleanStorageItem(STORAGE_KEYS.RADICALS_FONT_STYLE_EXPANDED, next);
      return next;
    });
  }, []);

  const togglePlacementExpanded = useCallback(() => {
    setIsPlacementExpanded((prev) => {
      const next = !prev;
      setBooleanStorageItem(STORAGE_KEYS.RADICALS_PLACEMENT_EXPANDED, next);
      return next;
    });
  }, []);

  const toggleFiltersExpanded = useCallback(() => {
    setIsFiltersExpanded((prev) => {
      const next = !prev;
      setBooleanStorageItem(STORAGE_KEYS.RADICALS_FILTERS_EXPANDED, next);
      return next;
    });
  }, []);

  const hasExpandedTopOptions = isFontStyleExpanded || isPlacementExpanded;
  const toggleAllTopOptions = useCallback(() => {
    const next = !(isFontStyleExpanded || isPlacementExpanded);
    setIsFontStyleExpanded(next);
    setIsPlacementExpanded(next);
    setBooleanStorageItem(STORAGE_KEYS.RADICALS_FONT_STYLE_EXPANDED, next);
    setBooleanStorageItem(STORAGE_KEYS.RADICALS_PLACEMENT_EXPANDED, next);
  }, [isFontStyleExpanded, isPlacementExpanded]);

  const handleSelectFontStyle = (opt: FontStyleOption) => {
    setSelectedFontStyle(opt);
    setExtractFontFamily(opt.fontFamily);
    setExtractWeight(opt.fontWeight);
  };

  // Kangxi Radicals Catalog State
  const [kangxiSearch, setKangxiSearch] = useState<string>('');
  const [kangxiDbLoaded, setKangxiDbLoaded] = useState<boolean>(() => isKangxiRadicalDatabaseLoaded());

  useEffect(() => {
    if (!isOpen || kangxiDbLoaded) return;
    let cancelled = false;
    void loadKangxiRadicalDatabase()
      .then(() => {
        if (!cancelled) setKangxiDbLoaded(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen, kangxiDbLoaded]);

  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // ModalContext のモーダルスタック。ドロワーの上に AppModalsHost の
  // モーダルが開いている間は、Escape でドロワーを閉じない。
  // ドロワー自体はスタックに入らないため、長さの確認で十分である。
  const { modalStack } = useModalContext();
  const modalStackRef = useRef(modalStack);
  modalStackRef.current = modalStack;
  const escapeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
    if (noticeTimerRef.current !== null) {
      clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = setTimeout(() => {
      setStatusNotice(null);
      noticeTimerRef.current = null;
    }, 2500);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = null;
      }
    };
  }, []);

  const customPartsState = useCustomPartsPersistence({
    isOpen,
    baselineY,
    unitsPerEm,
    selectedFontStyle,
    showNotice,
  });

  const { customParts, pendingDuplicateSave } = customPartsState;

  useEffect(() => {
    if (!isOpen || isLicenseModalOpen || batchModalTarget || pendingDuplicateSave) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (e.defaultPrevented) return;
      if (modalStackRef.current.length > 0) return;
      escapeTimerRef.current = setTimeout(() => {
        escapeTimerRef.current = null;
        if (e.defaultPrevented) return;
        onClose();
      }, 0);
    };
    window.addEventListener('keydown', handleEscape);
    return () => {
      window.removeEventListener('keydown', handleEscape);
      if (escapeTimerRef.current !== null) {
        clearTimeout(escapeTimerRef.current);
        escapeTimerRef.current = null;
      }
    };
  }, [isOpen, isLicenseModalOpen, batchModalTarget, pendingDuplicateSave, onClose]);

  // Latest extraction request id. Results from older requests are discarded
  // so a slow earlier extraction cannot overwrite a newer one.
  const extractionRequestIdRef = useRef(0);

  // Perform font extraction
  const performExtraction = useCallback(
    async (charToExtract: string, regionToExtract: 'full' | 'hen' | 'tsukuri' | 'kanmuri' | 'ashi') => {
      const firstChar = Array.from(charToExtract.trim())[0] || '';
      if (!firstChar) return;
      const requestId = ++extractionRequestIdRef.current;
      setIsExtracting(true);
      try {
        const contours = await extractRadicalFromFont({
          char: firstChar,
          fontFamily: extractFontFamily,
          fontWeight: extractWeight,
          region: regionToExtract,
          smoothing: extractSmoothing,
          fitMargin: 70,
          baselineY,
          unitsPerEm,
        });
        if (requestId !== extractionRequestIdRef.current) return;
        setExtractedContours(contours);
        if (contours.length === 0) {
          showNotice('輪郭が見つかりませんでした');
        }
      } catch (err) {
        if (requestId !== extractionRequestIdRef.current) return;
        console.error('Extraction failed:', err);
        setExtractedContours([]);
        showNotice('抽出に失敗しました。フォントまたは文字を確認してください');
      } finally {
        if (requestId === extractionRequestIdRef.current) {
          setIsExtracting(false);
        }
      }
    },
    [extractFontFamily, extractWeight, extractSmoothing, showNotice, baselineY, unitsPerEm]
  );

  // Trigger extraction when options change in extract tab (debounced)
  useEffect(() => {
    if (isOpen && activeTab === 'extract') {
      const timer = setTimeout(() => {
        performExtraction(extractChar, extractRegion);
      }, 200);
      return () => clearTimeout(timer);
    }
  }, [isOpen, activeTab, extractChar, extractFontFamily, extractWeight, extractRegion, extractSmoothing, performExtraction]);

  // Insert helper with placement
  const handleInsertWithPlacement = useCallback(
    (
      rawContours: PathContour[],
      partName?: string,
      defaultCategory?: string,
      linkMeta?: { sourceType: 'customPart' | 'glyph'; sourceId: string },
      options?: { sourceSpace?: 'studio' | 'project' }
    ) => {
      if (!rawContours || rawContours.length === 0) {
        showNotice('挿入する輪郭データがありません');
        return;
      }
      const clonedContours: PathContour[] = rawContours.map((c) => ({
        ...c,
        id: generateId(),
        nodes: c.nodes.map((n) => ({
          ...n,
          id: generateId(),
          handleIn: n.handleIn ? { ...n.handleIn } : null,
          handleOut: n.handleOut ? { ...n.handleOut } : null,
        })),
      }));

      const workingContours =
        options?.sourceSpace === 'studio'
          ? scaleContoursBetweenUpm(clonedContours, 1000, unitsPerEm)
          : clonedContours;

      const shouldLink = Boolean(linkAsComponent && linkMeta);
      let positioned: PathContour[];
      let initialTransform:
        | { offset: { x: number; y: number }; scale: { x: number; y: number } }
        | undefined;

      if (preserveStrokeWidth && shouldLink) {
        const fittedUncompensated = transformContoursForPlacement(
          workingContours,
          placement,
          defaultCategory,
          { baselineY, unitsPerEm, fitPlacementBox: true }
        );
        initialTransform = computeComponentRefTransform(rawContours, fittedUncompensated);
        positioned = compensateAnisotropicStrokeWidth(
          fittedUncompensated,
          initialTransform.scale.x,
          initialTransform.scale.y,
          {
            referenceHalfStroke:
              32 *
              (options?.sourceSpace === 'studio'
                ? 1
                : (unitsPerEm && unitsPerEm > 0 ? unitsPerEm : 1000) / 1000),
          }
        );
      } else {
        positioned = transformContoursForPlacement(workingContours, placement, defaultCategory, {
          baselineY,
          unitsPerEm,
          preserveStrokeWidth,
        });
      }

      const linkSource = shouldLink && linkMeta
        ? {
            sourceType: linkMeta.sourceType,
            sourceId: linkMeta.sourceId,
            sourceContours: rawContours,
            name: partName,
            ...(preserveStrokeWidth ? { preserveStrokeWidth: true } : {}),
            ...(initialTransform ? { initialTransform } : {}),
          }
        : undefined;
      onInsertRadical(positioned, linkSource);
      showNotice(
        linkSource
          ? `「${partName || '部品'}」をリンク配置しました`
          : partName
            ? `「${partName}」をキャンバスに挿入しました`
            : '部首をキャンバスに挿入しました'
      );
    },
    [unitsPerEm, placement, baselineY, linkAsComponent, preserveStrokeWidth, onInsertRadical, showNotice]
  );

  const handleInsertCustomPart = useCallback(
    (
      contours: PathContour[],
      name?: string,
      category?: string,
      linkMeta?: { sourceType: 'customPart' | 'glyph'; sourceId: string }
    ) => {
      handleInsertWithPlacement(contours, name, category, linkMeta, { sourceSpace: 'studio' });
    },
    [handleInsertWithPlacement]
  );

  const resolveBatchPlacement = useCallback(
    (category?: string): RadicalPlacement => {
      if (placement !== 'auto') return placement;
      if (
        category === 'hen' ||
        category === 'tsukuri' ||
        category === 'kanmuri' ||
        category === 'ashi' ||
        category === 'tare' ||
        category === 'nyo' ||
        category === 'kamae'
      ) {
        return category;
      }
      return 'hen';
    },
    [placement]
  );

  // High-fidelity insertion for preset radicals using vector cache
  const handleInsertPresetRadical = async (radical: (typeof KANJI_RADICALS)[0]) => {
    try {
      const contours = await getOrExtractRadicalContours(
        radical.char || radical.name,
        'full',
        selectedFontStyle.fontFamily,
        selectedFontStyle.fontWeight,
        baselineY,
        unitsPerEm
      );
      if (contours && contours.length > 0) {
        handleInsertWithPlacement(contours, `${radical.name} (${selectedFontStyle.label})`, radical.category);
        return;
      }
    } catch (e) {
      console.error('Preset extraction error:', e);
    }
    handleInsertWithPlacement(
      scaleContoursBetweenUpm(radical.contours, 1000, unitsPerEm),
      radical.name,
      radical.category
    );
  };

  const handleOpenBatchModalForPreset = useCallback(
    async (radical: (typeof KANJI_RADICALS)[0]) => {
      let contours = scaleContoursBetweenUpm(radical.contours, 1000, unitsPerEm);
      try {
        const extracted = await getOrExtractRadicalContours(
          radical.char || radical.name,
          'full',
          selectedFontStyle.fontFamily,
          selectedFontStyle.fontWeight,
          baselineY,
          unitsPerEm
        );
        if (extracted && extracted.length > 0) {
          contours = extracted;
        }
      } catch {
        // fallback to preset contours
      }
      const kangxiMatch = findKangxiRadicalByChar(radical.char);
      const kanjiList = kangxiMatch?.kanjiList || [];
      setBatchModalTarget({
        radicalName: radical.name,
        sourceContours: contours,
        defaultKanjiList: kanjiList,
        defaultPlacement: resolveBatchPlacement(radical.category),
      });
    },
    [selectedFontStyle, baselineY, unitsPerEm, resolveBatchPlacement]
  );

  const handleOpenBatchModalForKangxi = useCallback(
    async (item: KangxiRadicalFullEntry) => {
      const charToUse = item.altChars?.[0] || item.char;
      const matchedPreset = KANJI_RADICALS.find(
        (r) => r.char === charToUse || r.char === item.char || r.name.startsWith(item.name)
      );
      let contours: PathContour[] = [];
      try {
        setExtractingKangxiNum(item.number);
        const extracted = await getOrExtractRadicalContours(
          charToUse,
          'full',
          selectedFontStyle.fontFamily,
          selectedFontStyle.fontWeight,
          baselineY,
          unitsPerEm
        );
        if (extracted && extracted.length > 0) {
          contours = extracted;
        }
      } catch {
        // fallback below
      } finally {
        setExtractingKangxiNum(null);
      }
      if (contours.length === 0 && matchedPreset && matchedPreset.contours.length > 0) {
        contours = scaleContoursBetweenUpm(matchedPreset.contours, 1000, unitsPerEm);
      }
      if (!contours || contours.length === 0) {
        showNotice(`「${item.char}」の輪郭を取得できませんでした`);
        return;
      }
      setBatchModalTarget({
        radicalName: item.name,
        sourceContours: contours,
        defaultKanjiList: item.kanjiList || [],
        defaultPlacement: resolveBatchPlacement(item.category),
      });
    },
    [selectedFontStyle, baselineY, unitsPerEm, resolveBatchPlacement, showNotice]
  );

  const handleOpenBatchModalForCustomPart = useCallback(
    (part: CustomPart) => {
      if (!part.contours || part.contours.length === 0) {
        showNotice(`「${part.name}」には輪郭が未登録です`);
        return;
      }
      setBatchModalTarget({
        radicalName: part.name,
        sourceContours: scaleContoursBetweenUpm(part.contours, 1000, unitsPerEm),
        defaultKanjiList: [],
        defaultPlacement: resolveBatchPlacement(part.category),
      });
    },
    [resolveBatchPlacement, showNotice, unitsPerEm]
  );

  const handleOpenBatchInsert = useCallback(() => {
    if (activeTab === 'custom') {
      const customTarget = customParts.find((p) => p.contours && p.contours.length > 0);
      if (customTarget) {
        handleOpenBatchModalForCustomPart(customTarget);
        return;
      }
    }
    const firstRad = KANJI_RADICALS.find((r) => r.id === 'rad_kihen') || KANJI_RADICALS[0];
    handleOpenBatchModalForPreset(firstRad);
  }, [activeTab, customParts, handleOpenBatchModalForCustomPart, handleOpenBatchModalForPreset]);

  // Filter preset radicals (memoized)
  const filteredRadicals = useMemo(() => {
    const q = presetSearch.trim();
    const qLower = q.toLowerCase();
    return KANJI_RADICALS.filter((r) => {
      const matchCategory = categoryFilter === 'all' || r.category === categoryFilter;
      const matchSearch =
        !q || r.name.toLowerCase().includes(qLower) || r.char.includes(q);
      return matchCategory && matchSearch;
    });
  }, [categoryFilter, presetSearch]);

  // Smart constituent radical recommendations based on currently selected character
  const suggestedRadicals = useMemo(
    () => (kangxiDbLoaded ? getSuggestedKangxiRadicalsForChar(selectedChar, 6) : []),
    [kangxiDbLoaded, selectedChar]
  );

  // Filter modified glyphs for synthesis
  const availableGlyphs = useMemo(
    () =>
      (Object.values(allGlyphs) as GlyphData[]).filter(
        (g) => g && g.contours && g.contours.length > 0
      ),
    [allGlyphs]
  );

  return {
    resize,
    customPartsState,
    activeTab,
    setActiveTab,
    placement,
    setPlacement,
    linkAsComponent,
    setLinkAsComponent,
    preserveStrokeWidth,
    setPreserveStrokeWidth,
    selectedFontStyle,
    setSelectedFontStyle,
    presetSearch,
    setPresetSearch,
    batchModalTarget,
    setBatchModalTarget,
    categoryFilter,
    setCategoryFilter,
    shapeCategoryFilter,
    setShapeCategoryFilter,
    extractingKangxiNum,
    setExtractingKangxiNum,
    isLicenseModalOpen,
    setIsLicenseModalOpen,
    extractChar,
    setExtractChar,
    extractFontFamily,
    setExtractFontFamily,
    extractWeight,
    setExtractWeight,
    extractRegion,
    setExtractRegion,
    extractSmoothing,
    setExtractSmoothing,
    isExtracting,
    extractedContours,
    isFontStyleExpanded,
    toggleFontStyleExpanded,
    isPlacementExpanded,
    togglePlacementExpanded,
    isFiltersExpanded,
    toggleFiltersExpanded,
    hasExpandedTopOptions,
    toggleAllTopOptions,
    handleSelectFontStyle,
    kangxiSearch,
    setKangxiSearch,
    statusNotice,
    showNotice,
    performExtraction,
    handleInsertWithPlacement,
    handleInsertCustomPart,
    handleInsertPresetRadical,
    handleOpenBatchModalForPreset,
    handleOpenBatchModalForKangxi,
    handleOpenBatchModalForCustomPart,
    handleOpenBatchInsert,
    filteredRadicals,
    suggestedRadicals,
    availableGlyphs,
  };
}
