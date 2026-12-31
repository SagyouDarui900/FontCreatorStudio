import React, { useMemo, useState, useEffect } from 'react';
import { ChevronRight, ChevronLeft, Shapes, Search } from 'lucide-react';
import { CustomPart, PartCategory, PathContour, FontProject, RadicalPlacement } from '../../types';
import {
  StudioRadicalPresetItem,
  getStudioRadicalPresets,
  loadStudioRadicalPresets,
} from './types';
import { FontStyleOption } from '../../utils/radicalExtractor';
import {
  isKangxiRadicalDatabaseLoaded,
  loadKangxiRadicalDatabase,
  RadicalEntry,
  searchRadicalDatabase,
} from '../../data/kanjiRadicalDatabase';
import {
  findKanjiByIdsComponent,
  isKanjiIdsLoaded,
  loadKanjiIdsDatabase,
} from '../../data/kanjiIds';
import { PresetCard, CustomPartCard } from './leftSidebar/RadicalSidebarCards';
import { RadicalKanjiDbList } from './leftSidebar/RadicalKanjiDbList';
import { RadicalSidebarControls } from './leftSidebar/RadicalSidebarControls';

export interface RadicalLeftSidebarProps {
  isLeftSidebarOpen: boolean;
  setIsLeftSidebarOpen: (open: boolean) => void;
  leftSidebarTab: 'presets' | 'kanji_db' | 'custom';
  setLeftSidebarTab: (tab: 'presets' | 'kanji_db' | 'custom') => void;
  isLight: boolean;
  parts: CustomPart[];
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  activeCategory: PartCategory;
  setActiveCategory: (cat: PartCategory) => void;
  selectedFontStyle: FontStyleOption;
  setSelectedFontStyle: (style: FontStyleOption) => void;
  onUpgradeDefaultParts: (style: FontStyleOption) => void;
  onImportDefaultRadicals: () => void;
  onOpenBundledFontsModal: () => void;
  kanjiDbSearch: string;
  setKanjiDbSearch: (search: string) => void;
  kanjiDbCategory: string;
  setKanjiDbCategory: (cat: string) => void;
  selectedRadicalDbId: string;
  setSelectedRadicalDbId: React.Dispatch<React.SetStateAction<string>>;
  watermarkChar: string;
  onSetWatermarkChar: (char: string) => void;
  selectedChar: string;
  project: FontProject;
  onBatchInsertRadicalEntry: (radical: RadicalEntry) => void;
  onLoadPreset: (preset: StudioRadicalPresetItem) => void | Promise<void>;
  onInsertPresetDirectly: (
    preset: StudioRadicalPresetItem,
    placement?: RadicalPlacement,
    isBackground?: boolean
  ) => void | Promise<void>;
  insertPlacement: RadicalPlacement;
  activePart: CustomPart | null;
  selectedPartId: string;
  setSelectedPartId: (id: string) => void;
  onCreateNewPart: (category?: PartCategory) => void;
  onExtractFromCurrentGlyph: () => void;
  onOpenExtractModal: () => void;
  onDuplicatePart: (part: CustomPart, e: React.MouseEvent) => void;
  onDeletePart: (id: string, e: React.MouseEvent) => void;
  contoursToSvgPath: (contours: PathContour[]) => string;
  setShowWatermark: (show: boolean) => void;
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  isLoadingPreset: boolean;
  isImportingAll: boolean;
}

export const RadicalLeftSidebar: React.FC<RadicalLeftSidebarProps> = React.memo(({
  isLeftSidebarOpen,
  setIsLeftSidebarOpen,
  leftSidebarTab,
  setLeftSidebarTab,
  isLight,
  parts,
  searchQuery,
  setSearchQuery,
  activeCategory,
  setActiveCategory,
  selectedFontStyle,
  setSelectedFontStyle,
  onUpgradeDefaultParts,
  onImportDefaultRadicals,
  onOpenBundledFontsModal,
  kanjiDbSearch,
  setKanjiDbSearch,
  kanjiDbCategory,
  setKanjiDbCategory,
  selectedRadicalDbId,
  setSelectedRadicalDbId,
  watermarkChar,
  onSetWatermarkChar,
  selectedChar,
  project,
  onBatchInsertRadicalEntry,
  onLoadPreset,
  onInsertPresetDirectly,
  insertPlacement,
  activePart,
  selectedPartId: _selectedPartId,
  setSelectedPartId,
  onCreateNewPart,
  onExtractFromCurrentGlyph,
  onOpenExtractModal,
  onDuplicatePart,
  onDeletePart,
  contoursToSvgPath,
  setShowWatermark,
  notify,
  isLoadingPreset,
  isImportingAll,
}) => {
  const [presetDisplayLimit, setPresetDisplayLimit] = useState<number>(45);
  const [idsLoaded, setIdsLoaded] = useState<boolean>(() => isKanjiIdsLoaded());
  const [kangxiDbLoaded, setKangxiDbLoaded] = useState<boolean>(() => isKangxiRadicalDatabaseLoaded());

  useEffect(() => {
    setPresetDisplayLimit(45);
  }, [searchQuery, activeCategory]);

  useEffect(() => {
    if (kangxiDbLoaded) return;
    let cancelled = false;
    void Promise.all([loadKangxiRadicalDatabase(), loadStudioRadicalPresets()])
      .then(() => {
        if (!cancelled) setKangxiDbLoaded(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [kangxiDbLoaded]);

  useEffect(() => {
    if (idsLoaded || leftSidebarTab !== 'kanji_db') return;
    let cancelled = false;
    void loadKanjiIdsDatabase()
      .then(() => {
        if (!cancelled) setIdsLoaded(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [leftSidebarTab, idsLoaded]);

  const filteredParts = useMemo(() => {
    return parts.filter((part) => {
      const matchesCat = activeCategory === 'all' || part.category === activeCategory;
      const matchesSearch =
        searchQuery.trim() === '' ||
        part.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (part.description && part.description.toLowerCase().includes(searchQuery.toLowerCase()));
      return matchesCat && matchesSearch;
    });
  }, [parts, activeCategory, searchQuery]);

  const studioPresets = useMemo(
    () => (kangxiDbLoaded ? getStudioRadicalPresets() : getStudioRadicalPresets()),
    [kangxiDbLoaded]
  );

  const filteredPresets = useMemo(() => {
    return studioPresets.filter((radical) => {
      const matchesCat = activeCategory === 'all' || radical.category === activeCategory;
      const matchesSearch =
        searchQuery.trim() === '' ||
        radical.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (radical.char && radical.char.includes(searchQuery.trim())) ||
        (radical.description && radical.description.toLowerCase().includes(searchQuery.toLowerCase()));
      return matchesCat && matchesSearch;
    });
  }, [studioPresets, activeCategory, searchQuery]);

  const displayedPresets = useMemo(() => {
    return filteredPresets.slice(0, presetDisplayLimit);
  }, [filteredPresets, presetDisplayLimit]);

  const kanjiDbResults = useMemo(() => {
    if (leftSidebarTab !== 'kanji_db' || !kangxiDbLoaded) return [];
    return searchRadicalDatabase(kanjiDbSearch, kanjiDbCategory);
  }, [leftSidebarTab, kangxiDbLoaded, kanjiDbSearch, kanjiDbCategory]);

  const idsComponentMatches = useMemo(() => {
    if (leftSidebarTab !== 'kanji_db' || !idsLoaded) return [];
    const trimmed = kanjiDbSearch.trim();
    if (Array.from(trimmed).length !== 1) return [];
    const hits = findKanjiByIdsComponent(trimmed, {
      placementFilter:
        kanjiDbCategory === 'hen' ||
        kanjiDbCategory === 'tsukuri' ||
        kanjiDbCategory === 'kanmuri' ||
        kanjiDbCategory === 'ashi' ||
        kanjiDbCategory === 'tare' ||
        kanjiDbCategory === 'nyo' ||
        kanjiDbCategory === 'kamae'
          ? kanjiDbCategory
          : undefined,
      limit: 120,
    });
    return hits;
  }, [leftSidebarTab, idsLoaded, kanjiDbSearch, kanjiDbCategory]);

  const presetCountsByCategory = useMemo(() => {
    const counts = new Map<PartCategory, number>();
    counts.set('all', studioPresets.length);
    for (const p of studioPresets) {
      counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
    }
    return counts;
  }, [studioPresets]);

  const partCountsByCategory = useMemo(() => {
    const counts = new Map<PartCategory, number>();
    counts.set('all', parts.length);
    for (const p of parts) {
      if (p.category) {
        counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
      }
    }
    return counts;
  }, [parts]);

  return (
    <>
      {!isLeftSidebarOpen ? (
        <div
          className={`hidden md:flex w-9 sm:w-10 border-r flex-col items-center py-2.5 shrink-0 cursor-pointer select-none transition-colors group ${
            isLight
              ? 'bg-stone-50/80 border-stone-200/80 hover:bg-emerald-50/80 text-stone-600'
              : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] hover:bg-[var(--fcs-surface-card)] text-emerald-300'
          }`}
          onClick={() => setIsLeftSidebarOpen(true)}
          title="部首・パーツライブラリを展開 (クリックで開く)"
        >
          <button
            type="button"
            className="p-1.5 rounded-md hover:bg-emerald-100 dark:hover:bg-[var(--fcs-surface-hover)] text-emerald-700 dark:text-emerald-400 transition-colors shadow-2xs"
            title="ライブラリを展開"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <div className="mt-5 flex flex-col items-center space-y-2">
            <Shapes className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span className="text-[10px] font-bold [writing-mode:vertical-rl] tracking-wider opacity-85">
              {leftSidebarTab === 'presets'
                ? `標準部首 (${filteredPresets.length})`
                : leftSidebarTab === 'kanji_db'
                ? '部首別漢字'
                : `マイパーツ (${parts.length})`}
            </span>
          </div>
        </div>
      ) : (
        <div
          className={`hidden md:flex static inset-y-0 left-0 w-56 lg:w-64 xl:w-72 border-r flex-col shrink-0 min-h-0 relative overflow-hidden ${
            isLight
              ? 'bg-[var(--fcs-surface-card)] border-stone-200/60'
              : 'bg-[var(--fcs-surface-card)] border-stone-800/60'
          }`}
        >
          {/* Left Column Header with collapse button */}
          <div
            className={`p-2 px-3 border-b flex items-center justify-between shrink-0 ${
              isLight
                ? 'bg-stone-50/80 border-stone-200/60'
                : 'bg-[var(--fcs-surface)] border-stone-800/60'
            }`}
          >
            <div className="flex items-center space-x-1.5">
              <span className="text-xs font-bold">部首・パーツライブラリ</span>
            </div>
            <button
              type="button"
              onClick={() => setIsLeftSidebarOpen(false)}
              className="p-1 rounded text-stone-400 hover:text-stone-700 dark:hover:text-emerald-200"
              title="サイドバーを畳んでキャンバスを最大化"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>

          <RadicalSidebarControls
            leftSidebarTab={leftSidebarTab}
            setLeftSidebarTab={setLeftSidebarTab}
            isLight={isLight}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            activeCategory={activeCategory}
            setActiveCategory={setActiveCategory}
            selectedFontStyle={selectedFontStyle}
            setSelectedFontStyle={setSelectedFontStyle}
            onUpgradeDefaultParts={onUpgradeDefaultParts}
            onImportDefaultRadicals={onImportDefaultRadicals}
            onOpenBundledFontsModal={onOpenBundledFontsModal}
            kanjiDbSearch={kanjiDbSearch}
            setKanjiDbSearch={setKanjiDbSearch}
            kanjiDbCategory={kanjiDbCategory}
            setKanjiDbCategory={setKanjiDbCategory}
            onSetWatermarkChar={onSetWatermarkChar}
            setShowWatermark={setShowWatermark}
            selectedChar={selectedChar}
            onCreateNewPart={onCreateNewPart}
            onExtractFromCurrentGlyph={onExtractFromCurrentGlyph}
            onOpenExtractModal={onOpenExtractModal}
            notify={notify}
            isImportingAll={isImportingAll}
            presetCountsByCategory={presetCountsByCategory}
            partCountsByCategory={partCountsByCategory}
          />

          {/* Main List Area */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-1.5 space-y-1">
            {leftSidebarTab === 'kanji_db' ? (
              /* ================= KANJI RADICAL DATABASE VIEW ================= */
              <RadicalKanjiDbList
                isLight={isLight}
                kanjiDbResults={kanjiDbResults}
                idsComponentMatches={idsComponentMatches}
                kanjiDbSearch={kanjiDbSearch}
                setKanjiDbSearch={setKanjiDbSearch}
                setKanjiDbCategory={setKanjiDbCategory}
                selectedRadicalDbId={selectedRadicalDbId}
                setSelectedRadicalDbId={setSelectedRadicalDbId}
                watermarkChar={watermarkChar}
                onSetWatermarkChar={onSetWatermarkChar}
                setShowWatermark={setShowWatermark}
                project={project}
                idsLoaded={idsLoaded}
                onBatchInsertRadicalEntry={onBatchInsertRadicalEntry}
                onLoadPreset={onLoadPreset}
                onCreateNewPart={onCreateNewPart}
                notify={notify}
              />
            ) : leftSidebarTab === 'presets' ? (
              /* ================= RADICAL PRESETS VIEW ================= */
              filteredPresets.length === 0 ? (
                <div className="py-12 text-center text-xs text-stone-400 space-y-2">
                  <Search className="w-8 h-8 mx-auto opacity-40" />
                  <p>該当する部首プリセットがありません</p>
                  <button
                    onClick={() => {
                      setActiveCategory('all');
                      setSearchQuery('');
                    }}
                    className="text-emerald-700 dark:text-emerald-400 underline font-semibold text-[11px]"
                  >
                    フィルターをリセット
                  </button>
                </div>
              ) : (
                <>
                  {displayedPresets.map((radical) => {
                    const isLoadedInCanvas =
                      activePart?.name === radical.name ||
                      activePart?.name === `${radical.name} (${selectedFontStyle.label})`;

                    return (
                      <PresetCard
                        key={radical.id || radical.name}
                        radical={radical}
                        isLoadedInCanvas={isLoadedInCanvas}
                        isLight={isLight}
                        selectedFontStyle={selectedFontStyle}
                        selectedChar={selectedChar}
                        insertPlacement={insertPlacement}
                        isLoadingPreset={isLoadingPreset}
                        onLoadPreset={onLoadPreset}
                        onInsertPresetDirectly={onInsertPresetDirectly}
                      />
                    );
                  })}
                  {filteredPresets.length > presetDisplayLimit && (
                    <button
                      type="button"
                      onClick={() => setPresetDisplayLimit((prev) => prev + 45)}
                      className={`w-full py-2 px-3 rounded-lg text-xs font-semibold border transition-colors flex items-center justify-center space-x-1 ${
                        isLight
                          ? 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-emerald-50 hover:border-emerald-300'
                          : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-stone-300 hover:bg-[var(--fcs-surface-card)] hover:border-emerald-700'
                      }`}
                    >
                      <span>さらに表示 (残り {filteredPresets.length - presetDisplayLimit} 件)</span>
                    </button>
                  )}
                </>
              )
            ) : (
              /* ================= MY CUSTOM PARTS VIEW ================= */
              filteredParts.length === 0 ? (
                <div className="py-12 text-center text-xs text-stone-400 space-y-2">
                  <Shapes className="w-8 h-8 mx-auto opacity-40" />
                  <p>該当するパーツがありません</p>
                  <button
                    onClick={() => onCreateNewPart(activeCategory)}
                    className="text-emerald-700 dark:text-emerald-400 underline font-semibold text-[11px]"
                  >
                    このカテゴリで新規作成
                  </button>
                </div>
              ) : (
                filteredParts.map((part) => (
                  <CustomPartCard
                    key={part.id}
                    part={part}
                    isSelected={activePart?.id === part.id}
                    isLight={isLight}
                    onSelect={setSelectedPartId}
                    onDuplicate={onDuplicatePart}
                    onDelete={onDeletePart}
                    contoursToSvgPath={contoursToSvgPath}
                  />
                ))
              )
            )}
          </div>
        </div>
      )}
    </>
  );
});
RadicalLeftSidebar.displayName = 'RadicalLeftSidebar';
