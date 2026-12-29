import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { X, Type, ShieldCheck, Layers, SlidersHorizontal, ChevronDown, ChevronUp } from 'lucide-react';
import { BundledFontsModal } from './BundledFontsModal';
import { BatchRadicalModal } from './radicalStudio/BatchRadicalModal';
import { KANJI_RADICALS } from '../data/kanjiRadicals';
import type { KangxiRadicalFullEntry } from '../data/kangxi214Radicals';
import {
  findKangxiRadicalByChar,
  getSuggestedKangxiRadicalsForChar,
  isKangxiRadicalDatabaseLoaded,
  loadKangxiRadicalDatabase,
} from '../data/kanjiRadicalDatabase';
import { PathContour, CustomPart, RadicalPlacement, GlyphData, PartCategory } from '../types';
import {
  generateId,
  transformContoursForPlacement,
  scaleContoursBetweenUpm,
  compensateAnisotropicStrokeWidth,
} from '../utils/path';
import { computeComponentRefTransform } from '../utils/componentRefs';
import { convertUpmYToStudioSpace } from './radicalStudio/RadicalCanvasArea';
import { dispatchComponentSourceUpdated } from '../utils/componentRefs';
import {
  extractRadicalFromFont,
  getOrExtractRadicalContours,
  RADICAL_FONT_OPTIONS,
  FontStyleOption,
} from '../utils/radicalExtractor';
import { isLightTheme, getThemeClasses } from '../utils/theme';
import { useModalContext, useExternalModalPresence } from '../contexts/ModalContext';
import { useDialogFocusTrap } from './modals/ModalStackFrame';
import {
  loadCustomParts,
  saveCustomParts,
  isCustomPartsInitialized,
  readInitialCustomParts,
  SaveCustomPartsResult,
} from '../utils/customPartsStorage';
import { resolveBaselineY } from '../utils/font/constants';
import { cloneContours, makeUniquePartName } from '../utils/customParts';
import {
  STORAGE_KEYS,
  getBooleanStorageItem,
  setBooleanStorageItem,
} from '../utils/storageKeys';
import {
  RadicalsDrawerProps,
  DrawerTab,
  CUSTOM_PARTS_STORAGE_KEY,
  PlacementSelector,
  PresetRadicalsTab,
  FontExtractionTab,
  KangxiRadicalsTab,
  ShapePresetsTab,
  FromGlyphTab,
  CustomPartsTab,
  useRadicalsResize,
} from './radicals';

export type { RadicalsDrawerProps };

export const RadicalsDrawer: React.FC<RadicalsDrawerProps> = ({
  isOpen,
  onClose,
  onInsertRadical,
  onBatchInsertRadical,
  currentContours,
  selectedChar,
  allGlyphs,
  theme,
  isOverlay,
  dockSide = 'right',
  onOpenRadicalStudio,
  ascender,
  unitsPerEm,
}) => {
  const baselineY = resolveBaselineY(ascender, unitsPerEm);
  const effectiveIsOverlay = isOverlay !== undefined ? isOverlay : true;
  const {
    drawerWidth,
    isResizing,
    gridDensity,
    setDrawerWidth,
    setGridDensity,
    resetDrawerWidth,
    handleResizeStart,
  } = useRadicalsResize();
  const [activeTab, setActiveTab] = useState<DrawerTab>('preset');
  const [placement, setPlacement] = useState<RadicalPlacement>('auto');
  const [linkAsComponent, setLinkAsComponent] = useState<boolean>(false);
  const [preserveStrokeWidth, setPreserveStrokeWidth] = useState<boolean>(false);
  const [selectedFontStyle, setSelectedFontStyle] = useState<FontStyleOption>(RADICAL_FONT_OPTIONS[0]);
  const [presetSearch, setPresetSearch] = useState<string>('');
  const [batchModalTarget, setBatchModalTarget] = useState<{
    radicalName: string;
    sourceContours: PathContour[];
    defaultKanjiList?: string[];
    defaultPlacement?: RadicalPlacement;
  } | null>(null);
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

  // Custom Parts
  const [customParts, setCustomParts] = useState<CustomPart[]>(() =>
    readInitialCustomParts(CUSTOM_PARTS_STORAGE_KEY)
  );
  const [newPartName, setNewPartName] = useState<string>('');
  const [newPartCategory, setNewPartCategory] = useState<PartCategory>('other');
  const [createOnlyFrame, setCreateOnlyFrame] = useState<boolean>(false);
  const [showSaveInput, setShowSaveInput] = useState<boolean>(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  // 同名パーツへの保存が要求された場合の確認待ち状態
  const [pendingDuplicateSave, setPendingDuplicateSave] = useState<{
    contours: PathContour[];
    name: string;
    category?: PartCategory;
  } | null>(null);

  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // ModalContext のモーダルスタック。ドロワーの上に AppModalsHost の
  // モーダルが開いている間は、Escape でドロワーを閉じない。
  // ドロワー自体はスタックに入らないため、長さの確認で十分である。
  const { modalStack } = useModalContext();
  const modalStackRef = useRef(modalStack);
  modalStackRef.current = modalStack;
  const escapeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const duplicateDialogRef = useRef<HTMLDivElement>(null);
  useExternalModalPresence(Boolean(pendingDuplicateSave));
  useDialogFocusTrap(
    duplicateDialogRef,
    Boolean(pendingDuplicateSave),
    () => setPendingDuplicateSave(null)
  );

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

  useEffect(() => {
    if (!isOpen || isLicenseModalOpen || batchModalTarget || pendingDuplicateSave) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // 既に他のハンドラがこのキーを処理済みの場合は何もしない。
      if (e.defaultPrevented) return;
      // ModalContext で管理されるモーダルがドロワーの上に開いている場合
      // は、ドロワーを閉じない。
      if (modalStackRef.current.length > 0) return;
      // このハンドラより後に登録されたハンドラ（ドロワーの上に開いた
      // モーダルやポップオーバー）は同じキー押下で後から動く。
      // そのハンドラが preventDefault でキーを取得できるよう、閉じる
      // 判断を次のタスクまで遅らせ、改めて確認してから閉じる。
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

  const lastSavedDrawerJsonRef = useRef<string>('');
  const lastSavedDrawerPartsRef = useRef<CustomPart[] | null>(null);
  const saveSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 初回読み込みが終わるまで同期 effect による保存を行わないためのフラグ。
  // 読み込み前に既定パーツで IndexedDB を上書きしないようにする。
  const initialLoadDoneRef = useRef<boolean>(false);
  const customPartsRef = useRef<CustomPart[]>(customParts);
  // 保存処理の実行中に外部変更の読み込みで編集中の内容を上書きしないためのフラグ
  const saveInFlightRef = useRef<boolean>(false);
  // 自身の保存で発火した font_custom_parts_updated による無駄な全件再読込を防ぐ
  const selfDispatchDepthRef = useRef<number>(0);

  useEffect(() => {
    customPartsRef.current = customParts;
  }, [customParts]);

  // 保存中の読み込み上書きを防ぐため、保存処理はこの経路に集約する
  const savePartsNow = useCallback(async (next: CustomPart[]) => {
    saveInFlightRef.current = true;
    selfDispatchDepthRef.current += 1;
    try {
      return await saveCustomParts(next);
    } finally {
      selfDispatchDepthRef.current = Math.max(0, selfDispatchDepthRef.current - 1);
      saveInFlightRef.current = false;
    }
  }, []);

  // Reload custom parts from IndexedDB
  const reloadCustomParts = useCallback(async () => {
    try {
      const loaded = await loadCustomParts();
      if (saveInFlightRef.current) {
        // 自身の保存が完了すれば保存成功時にイベントが届き、改めて読み込む
        return;
      }
      if (Array.isArray(loaded) && loaded.length > 0) {
        lastSavedDrawerPartsRef.current = loaded;
        lastSavedDrawerJsonRef.current = JSON.stringify(loaded);
        setCustomParts(loaded);
      } else if (isCustomPartsInitialized()) {
        // ユーザーが全件削除した状態。既定パーツを復元しない。
        const empty: CustomPart[] = [];
        lastSavedDrawerPartsRef.current = empty;
        lastSavedDrawerJsonRef.current = '[]';
        setCustomParts(empty);
      } else {
        // 初回起動。現在の表示内容（既定パーツ）を保存済みとみなし、
        // 読み込み直後の不要な書き戻しを行わない。
        lastSavedDrawerPartsRef.current = customPartsRef.current;
        lastSavedDrawerJsonRef.current = JSON.stringify(customPartsRef.current);
      }
    } catch {
      // ignore
    } finally {
      initialLoadDoneRef.current = true;
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      reloadCustomParts();
    }
  }, [isOpen, reloadCustomParts]);

  useEffect(() => {
    const handleSync = (event: Event) => {
      if (event.type === 'font_custom_parts_updated' && selfDispatchDepthRef.current > 0) {
        return;
      }
      reloadCustomParts();
    };
    window.addEventListener('font_custom_parts_updated', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener('font_custom_parts_updated', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, [reloadCustomParts]);

  // Sync custom parts to IndexedDB when customParts state updates.
  // id 一覧ではなく輪郭を含む内容全体を比較するため、同名パーツへの上書きも保存される。
  // 空の目録も保存し、全件削除を永続化する。
  useEffect(() => {
    if (!initialLoadDoneRef.current) return;
    if (customParts === lastSavedDrawerPartsRef.current) return;
    if (saveSyncTimerRef.current !== null) {
      clearTimeout(saveSyncTimerRef.current);
    }
    saveSyncTimerRef.current = setTimeout(() => {
      saveSyncTimerRef.current = null;
      const jsonStr = JSON.stringify(customParts);
      if (jsonStr === lastSavedDrawerJsonRef.current) {
        lastSavedDrawerPartsRef.current = customParts;
        return;
      }
      lastSavedDrawerPartsRef.current = customParts;
      lastSavedDrawerJsonRef.current = jsonStr;
      savePartsNow(customParts).then((result: SaveCustomPartsResult) => {
        if (!result.ok) {
          showNotice(`パーツの保存に失敗しました（${result.fallbackDroppedCount}件を保存できませんでした）`);
        } else if (result.fallbackSavedCount > 0) {
          showNotice('パーツをブラウザ保存に退避しました');
        }
      });
    }, 150);
    return () => {
      if (saveSyncTimerRef.current !== null) {
        clearTimeout(saveSyncTimerRef.current);
        saveSyncTimerRef.current = null;
      }
    };
  }, [customParts, showNotice, savePartsNow]);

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
        // Discard results from an older request that finished after a newer one started.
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

  // Trigger extraction when options change in extract tab (debounced so
  // rapid edits to char, font, weight, or region start only one extraction).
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

  // Save contours as custom part (applies the save once the name is decided)
  const applySaveContoursAsPart = async (
    contoursToSave: PathContour[],
    name: string,
    category?: PartCategory
  ) => {
    const normalizedContours = scaleContoursBetweenUpm(contoursToSave || [], unitsPerEm, 1000);
    // 保存前に IndexedDB から最新の一覧を読み、読み込み前に表示していた
    // 古い一覧で保存済みデータを上書きしないようにする。
    const stored = await loadCustomParts();
    const base =
      stored.length > 0 ? stored : isCustomPartsInitialized() ? [] : customParts;
    const existingIndex = base.findIndex((p) => p.name === name);
    let updated: CustomPart[];
    if (existingIndex >= 0) {
      updated = base.map((p, idx) =>
        idx === existingIndex
          ? {
              ...p,
              contours: cloneContours(normalizedContours),
              category: category ?? p.category ?? 'other',
              updatedAt: Date.now(),
            }
          : p
      );
    } else {
      const newPart: CustomPart = {
        id: generateId(),
        name,
        category: category ?? 'other',
        contours: cloneContours(normalizedContours),
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      updated = [newPart, ...base];
    }

    lastSavedDrawerPartsRef.current = updated;
    lastSavedDrawerJsonRef.current = JSON.stringify(updated);
    setCustomParts(updated);
    const result = await savePartsNow(updated);
    if (existingIndex >= 0 && updated[existingIndex]?.contours.length > 0) {
      dispatchComponentSourceUpdated({
        sourceType: 'customPart',
        sourceId: updated[existingIndex].id,
        contours: updated[existingIndex].contours,
        name: updated[existingIndex].name,
      });
    }
    setNewPartName('');
    setShowSaveInput(false);
    if (result.ok) {
      showNotice(
        result.fallbackSavedCount > 0
          ? `「${name}」を保存しました（ブラウザ保存に退避）`
          : `「${name}」を保存しました`
      );
    } else {
      showNotice(`「${name}」の保存に失敗しました（${result.fallbackDroppedCount}件を保存できませんでした）`);
    }
  };

  // Save contours as custom part. When a part with the same name already
  // exists, ask whether to overwrite it or save under a different name.
  // The `overwriteExisting` option skips the dialog for flows where the
  // target part is chosen explicitly (assigning contours to a name frame).
  const handleSaveContoursAsPart = (
    contoursToSave: PathContour[],
    defaultName: string,
    options?: { overwriteExisting?: boolean; category?: PartCategory }
  ) => {
    const name = newPartName.trim() || defaultName;
    if (!name) return;

    const existingIndex = customParts.findIndex((p) => p.name === name);
    if (existingIndex >= 0 && !options?.overwriteExisting) {
      setPendingDuplicateSave({ contours: contoursToSave, name, category: options?.category });
      return;
    }
    applySaveContoursAsPart(contoursToSave, name, options?.category);
  };

  // Create clean name-only frame without contours
  const handleCreateNameFrame = async (frameName?: string) => {
    const stored = await loadCustomParts();
    const base =
      stored.length > 0 ? stored : isCustomPartsInitialized() ? [] : customParts;
    const name = makeUniquePartName(
      (frameName || newPartName).trim() || '新規パーツ枠',
      base.map((p) => p.name)
    );
    const newPart: CustomPart = {
      id: generateId(),
      name,
      category: newPartCategory,
      contours: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const updated = [newPart, ...base];
    lastSavedDrawerPartsRef.current = updated;
    lastSavedDrawerJsonRef.current = JSON.stringify(updated);
    setCustomParts(updated);
    const result = await savePartsNow(updated);
    setNewPartName('');
    setShowSaveInput(false);
    if (result.ok) {
      showNotice(
        result.fallbackSavedCount > 0
          ? `名前枠「${name}」を作成しました（ブラウザ保存に退避）`
          : `名前枠「${name}」を作成しました`
      );
    } else {
      showNotice(`名前枠「${name}」の保存に失敗しました（${result.fallbackDroppedCount}件を保存できませんでした）`);
    }
  };

  // Import all high-quality standard radicals into custom parts
  const handleImportAllPresetRadicals = async () => {
    const stored = await loadCustomParts();
    const base =
      stored.length > 0 ? stored : isCustomPartsInitialized() ? [] : customParts;
    const existingNames = new Set(base.map((p) => p.name));
    const toAdd: CustomPart[] = [];

    showNotice('定番部首の高品質ベクターを取り込み中...');
    const studioBaselineY = convertUpmYToStudioSpace(baselineY, unitsPerEm);
    const pendingRads = KANJI_RADICALS.filter((rad) => !existingNames.has(rad.name));
    for (let i = 0; i < pendingRads.length; i++) {
      const rad = pendingRads[i];
      let contours: PathContour[] = rad.contours;
      try {
        const extracted = await getOrExtractRadicalContours(
          rad.char || rad.name,
          'full',
          selectedFontStyle.fontFamily,
          selectedFontStyle.fontWeight,
          studioBaselineY,
          1000
        );
        if (extracted && extracted.length > 0) {
          contours = extracted;
        }
      } catch {
        // fallback to rad.contours
      }

      const now = Date.now();
      toAdd.push({
        id: generateId(),
        name: rad.name,
        category: rad.category as CustomPart['category'],
        description: `定番部首: ${rad.name} (${rad.char})`,
        contours: cloneContours(contours),
        createdAt: now,
        updatedAt: now,
      });
      if ((i + 1) % 6 === 0 && i + 1 < pendingRads.length) {
        showNotice(`定番部首を取り込み中... (${i + 1} / ${pendingRads.length})`);
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }

    if (toAdd.length === 0) {
      showNotice('すべての定番部首は既に登録されています');
      return;
    }

    const merged = [...toAdd, ...base];
    lastSavedDrawerPartsRef.current = merged;
    lastSavedDrawerJsonRef.current = JSON.stringify(merged);
    setCustomParts(merged);
    const result = await savePartsNow(merged);
    if (result.ok) {
      showNotice(
        result.fallbackSavedCount > 0
          ? `${toAdd.length} 件の定番部首を高精度ベクターでマイパーツに取り込みました（ブラウザ保存に退避）`
          : `${toAdd.length} 件の定番部首を高精度ベクターでマイパーツに取り込みました`
      );
    } else {
      showNotice(
        `定番部首の取り込みを保存できませんでした（${result.fallbackDroppedCount}件を保存できませんでした）`
      );
    }
  };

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

  // Smart constituent radical recommendations based on currently selected character (O(1) lookup)
  const suggestedRadicals = useMemo(
    () => (kangxiDbLoaded ? getSuggestedKangxiRadicalsForChar(selectedChar, 6) : []),
    [kangxiDbLoaded, selectedChar]
  );

  // Filter modified glyphs for synthesis (memoized so resizing/filtering doesn't rescan all glyphs)
  const availableGlyphs = useMemo(
    () =>
      (Object.values(allGlyphs) as GlyphData[]).filter(
        (g) => g && g.contours && g.contours.length > 0
      ),
    [allGlyphs]
  );

  if (!isOpen) return null;

  return (
    <>
      {/* Overlay Click-Outside Dismiss */}
      {effectiveIsOverlay && (
        <div
          onClick={onClose}
          className="fixed top-[calc(2.5rem+env(safe-area-inset-top,0px))] inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px))] sm:bottom-0 bg-black/40 z-30"
        />
      )}

      <aside
        style={{
          '--radicals-width': `${drawerWidth}px`,
          order: dockSide === 'right' ? 3 : undefined,
        } as React.CSSProperties}
        className={`${
          effectiveIsOverlay
            ? `fixed top-[calc(2.5rem+env(safe-area-inset-top,0px))] bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px))] sm:bottom-0 ${
                dockSide === 'right'
                  ? 'right-0 anim-slide-right border-l pr-[env(safe-area-inset-right,0px)] max-sm:pl-[env(safe-area-inset-left,0px)]'
                  : 'left-0 anim-slide-left border-r pl-[env(safe-area-inset-left,0px)] max-sm:pr-[env(safe-area-inset-right,0px)]'
              } z-40 w-full sm:w-[var(--radicals-width)] sm:max-w-[85vw] shadow-2xl outline-none`
            : `relative z-10 shrink-0 h-full w-[var(--radicals-width)] ${
                dockSide === 'right' ? 'border-l' : 'border-r'
              }`
        } flex flex-col min-h-0 select-none ${themeClasses.sidebarBg} ${themeClasses.border}`}
      >
        {/* Left/Right Edge Drag Resizer Handle */}
        <div
          id="radicals-resizer-handle"
          onPointerDown={handleResizeStart}
          onDoubleClick={resetDrawerWidth}
          style={{ touchAction: 'none' }}
          className={`hidden sm:flex absolute top-0 ${dockSide === 'right' ? '-left-2' : '-right-2'} w-4 h-full cursor-col-resize z-30 items-center justify-center group select-none transition-colors ${
            isResizing ? 'bg-emerald-500/15' : 'hover:bg-emerald-500/10'
          }`}
          title={`左右にドラッグして部首パネル幅を調整 (${drawerWidth}px) / ダブルクリックで初期値にリセット`}
        >
          <div
            className={`w-1 h-14 rounded flex items-center justify-center ${
              isResizing
                ? 'bg-emerald-500'
                : 'bg-stone-300 dark:bg-stone-600 group-hover:bg-emerald-500'
            }`}
          >
            <div className="w-0.5 h-6 rounded bg-white/50 dark:bg-black/40" />
          </div>
        </div>

        {/* Header */}
        <div
          className={`px-2.5 py-2 border-b flex flex-col gap-1.5 shrink-0 ${themeClasses.headerBg} ${themeClasses.border}`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center space-x-2 min-w-0">
              <Type className={`w-4 h-4 shrink-0 ${themeClasses.accentText}`} />
              <div className="flex flex-col min-w-0">
                <span className={`text-xs font-bold tracking-wide truncate ${themeClasses.textPrimary}`}>
                  部首・フォントパーツ
                </span>
                <span className={`text-[10px] truncate ${themeClasses.textMuted}`}>
                  ベクター輪郭の登録・文字への挿入
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {onOpenRadicalStudio && (
                <button
                  type="button"
                  onClick={onOpenRadicalStudio}
                  className={`px-2 py-1 rounded text-[10.5px] font-bold border transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
                  title="カスタム部首・フォントパーツスタジオを開く"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">スタジオ</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (activeTab === 'custom') {
                    const customTarget = customParts.find((p) => p.contours && p.contours.length > 0);
                    if (customTarget) {
                      handleOpenBatchModalForCustomPart(customTarget);
                      return;
                    }
                  }
                  const firstRad = KANJI_RADICALS.find((r) => r.id === 'rad_kihen') || KANJI_RADICALS[0];
                  handleOpenBatchModalForPreset(firstRad);
                }}
                className={`px-2 py-1 rounded text-[10.5px] font-bold border transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap ${themeClasses.accentBadge} hover:opacity-90`}
                title="部首パーツを指定した複数の漢字へ一括自動配置・合成します"
              >
                <Layers className="w-3.5 h-3.5 shrink-0" />
                <span>一括流し込み</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="閉じる"
                className={`p-1 min-w-[40px] min-h-[40px] sm:min-w-0 sm:min-h-0 flex items-center justify-center rounded transition-colors cursor-pointer ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
                title="閉じる (Esc)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Width Presets (sm+) & Card Density Controls */}
          <div className="flex items-center justify-between gap-2 text-[10px]">
            <div
              className={`hidden sm:flex items-center p-0.5 rounded border ${themeClasses.cardBg} ${themeClasses.border}`}
              title="部首パネルの幅プリセット（左端をドラッグして自由調整も可）"
            >
              <button
                type="button"
                onClick={() => setDrawerWidth(288)}
                title="幅: 狭め (288px)"
                className={`px-1.5 py-0.5 rounded font-bold transition-colors cursor-pointer ${
                  drawerWidth <= 304
                    ? themeClasses.activeTool
                    : `${themeClasses.textMuted} hover:bg-black/5 dark:hover:bg-white/10`
                }`}
              >
                狭
              </button>
              <button
                type="button"
                onClick={() => setDrawerWidth(320)}
                title="幅: 標準 (320px)"
                className={`px-1.5 py-0.5 rounded font-bold transition-colors cursor-pointer ${
                  drawerWidth > 304 && drawerWidth < 400
                    ? themeClasses.activeTool
                    : `${themeClasses.textMuted} hover:bg-black/5 dark:hover:bg-white/10`
                }`}
              >
                標
              </button>
              <button
                type="button"
                onClick={() => setDrawerWidth(480)}
                title="幅: 広め (480px)"
                className={`px-1.5 py-0.5 rounded font-bold transition-colors cursor-pointer ${
                  drawerWidth >= 400
                    ? themeClasses.activeTool
                    : `${themeClasses.textMuted} hover:bg-black/5 dark:hover:bg-white/10`
                }`}
              >
                広
              </button>
            </div>

            <button
              type="button"
              onClick={toggleAllTopOptions}
              aria-expanded={hasExpandedTopOptions}
              className={`px-2 py-0.5 rounded border font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
                hasExpandedTopOptions
                  ? `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
                  : `${themeClasses.accentBadge}`
              }`}
              title={
                hasExpandedTopOptions
                  ? '書体・挿入配置パネルを折りたたんで部首一覧を広く表示'
                  : '書体・挿入配置パネルを展開'
              }
            >
              {hasExpandedTopOptions ? (
                <>
                  <ChevronUp className="w-3 h-3 shrink-0" />
                  <span className="truncate">書体・配置を畳む</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3 h-3 shrink-0" />
                  <span className="truncate">書体・配置を展開</span>
                </>
              )}
            </button>

            <div className="flex items-center gap-1.5 ml-auto shrink-0">
              <span className={`text-[10px] ${themeClasses.textMuted}`}>カード:</span>
              <div
                className={`flex items-center p-0.5 rounded border ${themeClasses.cardBg} ${themeClasses.border}`}
              >
                <button
                  type="button"
                  onClick={() => setGridDensity('large')}
                  title="大カード"
                  className={`px-1.5 py-0.5 rounded font-bold transition-colors cursor-pointer ${
                    gridDensity === 'large'
                      ? themeClasses.activeTool
                      : `${themeClasses.textMuted} hover:bg-black/5 dark:hover:bg-white/10`
                  }`}
                >
                  大
                </button>
                <button
                  type="button"
                  onClick={() => setGridDensity('medium')}
                  title="中カード（標準）"
                  className={`px-1.5 py-0.5 rounded font-bold transition-colors cursor-pointer ${
                    gridDensity === 'medium'
                      ? themeClasses.activeTool
                      : `${themeClasses.textMuted} hover:bg-black/5 dark:hover:bg-white/10`
                  }`}
                >
                  中
                </button>
                <button
                  type="button"
                  onClick={() => setGridDensity('compact')}
                  title="小カード（一覧性重視）"
                  className={`px-1.5 py-0.5 rounded font-bold transition-colors cursor-pointer ${
                    gridDensity === 'compact'
                      ? themeClasses.activeTool
                      : `${themeClasses.textMuted} hover:bg-black/5 dark:hover:bg-white/10`
                  }`}
                >
                  小
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Status Toast */}
        {statusNotice && (
          <div className="bg-emerald-800 text-white text-[11px] font-bold py-1.5 px-3 text-center border-b border-emerald-700 anim-fade">
            {statusNotice}
          </div>
        )}

        {/* Smart Suggestion Bar: Automatic constituent radicals for selected character */}
        {suggestedRadicals.length > 0 && (
          <div
            className={`px-2.5 py-1.5 border-b flex items-center justify-between gap-2 text-xs shrink-0 min-w-0 ${
              isLight
                ? 'bg-emerald-50/90 border-emerald-200 text-emerald-950'
                : 'bg-[#142319] border-[#223d2b] text-emerald-200'
            }`}
          >
            <div className="flex items-center gap-1 font-bold text-[11px] shrink-0">
              <Layers className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span className="whitespace-nowrap">「{selectedChar}」の推奨部首:</span>
            </div>
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar touch-scroll-x min-w-0">
              {suggestedRadicals.map((rad) => {
                const targetChar = rad.altChars?.[0] || rad.char;
                return (
                  <button
                    key={rad.number}
                    type="button"
                    onClick={() => {
                      const matched = KANJI_RADICALS.find(
                        (r) => r.char === targetChar || r.char === rad.char
                      );
                      getOrExtractRadicalContours(
                        targetChar,
                        'full',
                        selectedFontStyle.fontFamily,
                        selectedFontStyle.fontWeight,
                        baselineY,
                        unitsPerEm
                      )
                        .then((contours) => {
                          if (contours && contours.length > 0) {
                            handleInsertWithPlacement(
                              contours,
                              `${rad.name} (${selectedFontStyle.label})`,
                              rad.category
                            );
                          } else if (matched && matched.contours.length > 0) {
                            handleInsertWithPlacement(
                              scaleContoursBetweenUpm(matched.contours, 1000, unitsPerEm),
                              rad.name,
                              rad.category
                            );
                          } else {
                            showNotice('輪郭が見つかりませんでした');
                          }
                        })
                        .catch((err) => {
                          if (matched && matched.contours.length > 0) {
                            handleInsertWithPlacement(
                              scaleContoursBetweenUpm(matched.contours, 1000, unitsPerEm),
                              rad.name,
                              rad.category
                            );
                            return;
                          }
                          console.error('Suggested radical extraction failed:', err);
                          showNotice('抽出に失敗しました。フォントまたは文字を確認してください');
                        });
                    }}
                    className={`px-2 py-0.5 rounded text-[10.5px] font-bold border transition-colors flex items-center gap-1 shrink-0 cursor-pointer overflow-hidden ${
                      isLight
                        ? 'bg-white border-emerald-300 text-emerald-900 hover:bg-emerald-100 shadow-xs'
                        : 'bg-[#1a2d21] border-[#2f4d39] text-emerald-100 hover:bg-[#253f2e] shadow-xs'
                    }`}
                    title={`「${rad.char}」(${rad.name}) を挿入`}
                  >
                    <span className="text-xs font-bold shrink-0">{rad.displayChar || rad.char}</span>
                    {rad.altChars?.[0] && (
                      <span className="text-[9px] text-stone-500 font-normal shrink-0">({rad.altChars[0]})</span>
                    )}
                    <span className="text-[9px] truncate max-w-[55px]">{rad.name.split(' ')[0]}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab Navigation */}
        <div
          className={`flex items-center overflow-x-auto no-scrollbar touch-scroll-x p-1 gap-1 border-b text-[11px] font-semibold shrink-0 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
        >
          {[
            { id: 'preset', label: '定番部首' },
            { id: 'extract', label: 'フォント抽出' },
            { id: 'kangxi', label: '康熙214' },
            { id: 'shapes', label: '幾何図形' },
            { id: 'from_glyph', label: '文字合成' },
            { id: 'custom', label: 'マイパーツ' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as DrawerTab)}
              className={`shrink-0 min-h-[40px] px-3 py-1.5 rounded text-center whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? `${themeClasses.activeTool} border`
                  : `${themeClasses.textMuted} ${themeClasses.activeToolHover}`
              }`}
              title={tab.label}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Font Style Selector for Radicals */}
        <div
          className={`px-2.5 py-1.5 border-b shrink-0 ${
            isFontStyleExpanded ? 'space-y-1' : ''
          } ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
        >
          <div className="flex items-center justify-between gap-1.5 text-[11px] min-w-0">
            <button
              type="button"
              onClick={toggleFontStyleExpanded}
              aria-expanded={isFontStyleExpanded}
              aria-controls="radicals-font-style-panel"
              className={`flex-1 min-w-0 flex items-center justify-between gap-1.5 rounded py-0.5 -ml-1 px-1 text-left transition-colors cursor-pointer ${
                isLight ? 'hover:bg-emerald-50/70' : 'hover:bg-white/5'
              }`}
              title={
                isFontStyleExpanded
                  ? '部首書体スタイルを折りたたむ'
                  : '部首書体スタイルを展開'
              }
            >
              <span className={`font-bold flex items-center space-x-1 min-w-0 ${themeClasses.textPrimary}`}>
                <Type className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
                <span className="truncate">部首書体スタイル</span>
              </span>
              <span className="flex items-center gap-1 shrink-0">
                <span
                  className={`text-[10px] font-medium px-1.5 py-0.5 rounded border whitespace-nowrap ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted}`}
                >
                  {selectedFontStyle.label}
                </span>
                {isFontStyleExpanded ? (
                  <ChevronUp className={`w-3.5 h-3.5 shrink-0 ${themeClasses.textMuted}`} />
                ) : (
                  <ChevronDown className={`w-3.5 h-3.5 shrink-0 ${themeClasses.textMuted}`} />
                )}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setIsLicenseModalOpen(true)}
              className={`inline-flex items-center gap-1 text-[10px] font-medium hover:underline cursor-pointer whitespace-nowrap shrink-0 ${themeClasses.accentText}`}
            >
              <ShieldCheck className="w-3 h-3 shrink-0" />
              <span className="hidden sm:inline">OFL 1.1 ライセンス一覧</span>
              <span className="sm:hidden">ライセンス</span>
            </button>
          </div>
          {isFontStyleExpanded && (
            <div id="radicals-font-style-panel" className="grid grid-cols-3 gap-1.5 text-[10.5px] sm:text-[11px]">
              {RADICAL_FONT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectFontStyle(opt)}
                  className={`min-w-0 py-1 px-1 rounded border text-center transition-colors flex items-center justify-center overflow-hidden cursor-pointer ${
                    extractFontFamily === opt.fontFamily && extractWeight === opt.fontWeight
                      ? themeClasses.accentBtn
                      : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`
                  }`}
                  title={`${opt.label} (${opt.subLabel})`}
                >
                  <span
                    className="truncate w-full text-center whitespace-nowrap"
                    style={{ fontFamily: opt.fontFamily, fontWeight: opt.fontWeight }}
                  >
                    {opt.label}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Placement Selector */}
        <PlacementSelector
          placement={placement}
          setPlacement={setPlacement}
          isLight={isLight}
          linkAsComponent={linkAsComponent}
          onChangeLinkAsComponent={setLinkAsComponent}
          preserveStrokeWidth={preserveStrokeWidth}
          onChangePreserveStrokeWidth={setPreserveStrokeWidth}
          canLinkCurrentTab={activeTab === 'custom' || activeTab === 'from_glyph'}
          isExpanded={isPlacementExpanded}
          onToggleExpanded={togglePlacementExpanded}
        />

        {/* TAB 1: PRESET RADICALS */}
        {activeTab === 'preset' && (
          <PresetRadicalsTab
            isLight={isLight}
            presetSearch={presetSearch}
            setPresetSearch={setPresetSearch}
            categoryFilter={categoryFilter}
            setCategoryFilter={setCategoryFilter}
            filteredRadicals={filteredRadicals}
            selectedFontStyle={selectedFontStyle}
            gridDensity={gridDensity}
            isFiltersExpanded={isFiltersExpanded}
            onToggleFiltersExpanded={toggleFiltersExpanded}
            onInsertPresetRadical={handleInsertPresetRadical}
            onImportAllPresetRadicals={handleImportAllPresetRadicals}
            onBatchInsertPresetRadical={handleOpenBatchModalForPreset}
          />
        )}

        {/* TAB 2: FONT EXTRACTOR */}
        {activeTab === 'extract' && (
          <FontExtractionTab
            isLight={isLight}
            extractChar={extractChar}
            setExtractChar={setExtractChar}
            extractFontFamily={extractFontFamily}
            setExtractFontFamily={setExtractFontFamily}
            extractWeight={extractWeight}
            setExtractWeight={setExtractWeight}
            extractRegion={extractRegion}
            setExtractRegion={setExtractRegion}
            extractSmoothing={extractSmoothing}
            setExtractSmoothing={setExtractSmoothing}
            isExtracting={isExtracting}
            extractedContours={extractedContours}
            placement={placement}
            categoryFilter={categoryFilter}
            setSelectedFontStyle={setSelectedFontStyle}
            onPerformExtraction={performExtraction}
            onInsertWithPlacement={handleInsertWithPlacement}
            onSaveContoursAsPart={handleSaveContoursAsPart}
            baselineY={baselineY}
            unitsPerEm={unitsPerEm}
          />
        )}

        {/* TAB 3: KANGXI 214 RADICALS CATALOG */}
        {activeTab === 'kangxi' && (
          <KangxiRadicalsTab
            isLight={isLight}
            kangxiSearch={kangxiSearch}
            setKangxiSearch={setKangxiSearch}
            selectedFontStyle={selectedFontStyle}
            gridDensity={gridDensity}
            isFiltersExpanded={isFiltersExpanded}
            onToggleFiltersExpanded={toggleFiltersExpanded}
            extractingKangxiNum={extractingKangxiNum}
            setExtractingKangxiNum={setExtractingKangxiNum}
            onInsertWithPlacement={handleInsertWithPlacement}
            onBatchInsertKangxi={handleOpenBatchModalForKangxi}
            setExtractChar={setExtractChar}
            setActiveTab={setActiveTab}
            showNotice={showNotice}
            baselineY={baselineY}
            unitsPerEm={unitsPerEm}
          />
        )}

        {/* TAB 4: GEOMETRIC SHAPES */}
        {activeTab === 'shapes' && (
          <ShapePresetsTab
            isLight={isLight}
            shapeCategoryFilter={shapeCategoryFilter}
            setShapeCategoryFilter={setShapeCategoryFilter}
            gridDensity={gridDensity}
            onInsertWithPlacement={handleInsertWithPlacement}
            unitsPerEm={unitsPerEm}
          />
        )}

        {/* TAB 5: SYNTHESIZE FROM EXISTING GLYPHS */}
        {activeTab === 'from_glyph' && (
          <FromGlyphTab
            isLight={isLight}
            availableGlyphs={availableGlyphs}
            gridDensity={gridDensity}
            onInsertWithPlacement={handleInsertWithPlacement}
            unitsPerEm={unitsPerEm}
          />
        )}

        {/* TAB 6: CUSTOM PARTS */}
        {activeTab === 'custom' && (
          <CustomPartsTab
            isLight={isLight}
            gridDensity={gridDensity}
            showSaveInput={showSaveInput}
            setShowSaveInput={setShowSaveInput}
            createOnlyFrame={createOnlyFrame}
            setCreateOnlyFrame={setCreateOnlyFrame}
            newPartName={newPartName}
            setNewPartName={setNewPartName}
            newPartCategory={newPartCategory}
            setNewPartCategory={setNewPartCategory}
            selectedChar={selectedChar}
            currentContours={currentContours}
            customParts={customParts}
            setCustomParts={setCustomParts}
            handleCreateNameFrame={handleCreateNameFrame}
            handleSaveContoursAsPart={handleSaveContoursAsPart}
            handleInsertWithPlacement={handleInsertCustomPart}
            onBatchInsertCustomPart={handleOpenBatchModalForCustomPart}
            allGlyphs={allGlyphs}
            unitsPerEm={unitsPerEm}
            showNotice={showNotice}
          />
        )}
      </aside>

      <BundledFontsModal
        isOpen={isLicenseModalOpen}
        onClose={() => setIsLicenseModalOpen(false)}
        theme={theme}
      />

      {/* Duplicate name confirmation: overwrite or save under a different name */}
      {pendingDuplicateSave && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"
          onClick={() => setPendingDuplicateSave(null)}
        >
          <div
            ref={duplicateDialogRef}
            role="alertdialog"
            aria-modal="true"
            aria-label="同名パーツの保存確認"
            tabIndex={-1}
            className={`w-full max-w-xs rounded-lg border p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:pb-3 space-y-2 shadow-xl ${themeClasses.cardBg} ${themeClasses.border}`}
            onClick={(e) => e.stopPropagation()}
          >
            <p className={`text-xs font-bold ${themeClasses.textPrimary}`}>
              「{pendingDuplicateSave.name}」は既に存在します
            </p>
            <p className={`text-[11px] leading-relaxed ${themeClasses.textMuted}`}>
              上書きすると、既存のパーツの輪郭が置き換わります。別名で保存すると、末尾に番号を付けた新しいパーツとして保存します。
            </p>
            <div className="flex flex-col gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  applySaveContoursAsPart(
                    pendingDuplicateSave.contours,
                    pendingDuplicateSave.name,
                    pendingDuplicateSave.category
                  );
                  setPendingDuplicateSave(null);
                }}
                className="px-3 py-1.5 rounded text-[11px] bg-emerald-800 text-white font-bold hover:bg-emerald-900 cursor-pointer"
              >
                上書き保存する
              </button>
              <button
                type="button"
                onClick={() => {
                  const uniqueName = makeUniquePartName(
                    pendingDuplicateSave.name,
                    customParts.map((p) => p.name)
                  );
                  applySaveContoursAsPart(
                    pendingDuplicateSave.contours,
                    uniqueName,
                    pendingDuplicateSave.category
                  );
                  setPendingDuplicateSave(null);
                }}
                className={`px-3 py-1.5 rounded text-[11px] font-bold border cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
              >
                別名で保存する
              </button>
              <button
                type="button"
                onClick={() => setPendingDuplicateSave(null)}
                className={`px-3 py-1.5 rounded text-[11px] cursor-pointer ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
              >
                キャンセル
              </button>
            </div>
          </div>
        </div>
      )}

      {batchModalTarget && (
        <BatchRadicalModal
          isOpen={true}
          onClose={() => setBatchModalTarget(null)}
          radicalName={batchModalTarget.radicalName}
          sourceContours={batchModalTarget.sourceContours}
          defaultKanjiList={batchModalTarget.defaultKanjiList}
          defaultPlacement={batchModalTarget.defaultPlacement}
          allGlyphs={allGlyphs}
          onBatchInsert={(contours, chars) => {
            onBatchInsertRadical?.(contours, chars);
          }}
          theme={theme}
          baselineY={baselineY}
          unitsPerEm={unitsPerEm}
        />
      )}
    </>
  );
};

export default RadicalsDrawer;
