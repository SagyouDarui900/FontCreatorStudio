import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { KANJI_RADICALS } from '../../data/kanjiRadicals';
import {
  getSuggestedKangxiRadicalsForChar,
  isKangxiRadicalDatabaseLoaded,
  loadKangxiRadicalDatabase,
} from '../../data/kanjiRadicalDatabase';
import { PathContour, RadicalPlacement, GlyphData } from '../../types';
import {
  extractRadicalFromFont,
  RADICAL_FONT_OPTIONS,
  FontStyleOption,
} from '../../utils/radicalExtractor';
import { useRadicalsPlacementActions } from './useRadicalsPlacementActions';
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
  'isOpen' | 'onClose' | 'onInsertRadical' | 'selectedChar' | 'allGlyphs' | 'unitsPerEm' | 'dockSide'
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
  dockSide = 'right',
}: UseRadicalsDrawerControllerParams) {
  const resize = useRadicalsResize({ dockSide });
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

  const {
    handleInsertWithPlacement,
    handleInsertCustomPart,
    handleInsertPresetRadical,
    handleOpenBatchModalForPreset,
    handleOpenBatchModalForKangxi,
    handleOpenBatchModalForCustomPart,
    handleOpenBatchInsert,
  } = useRadicalsPlacementActions({
    activeTab,
    customParts,
    placement,
    linkAsComponent,
    preserveStrokeWidth,
    selectedFontStyle,
    baselineY,
    unitsPerEm,
    onInsertRadical,
    showNotice,
    setBatchModalTarget,
    setExtractingKangxiNum,
  });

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
