import React, { useRef, useState, useMemo, useEffect } from 'react';
import {
  Shapes,
  Layers,
  Sliders,
  BookmarkPlus,
  ChevronLeft,
  ChevronDown,
} from 'lucide-react';
import { CustomPart, PartCategory, PathContour, RadicalPlacement } from '../../types';
import { StudioRadicalPresetItem } from './types';
import {
  isKangxiRadicalDatabaseLoaded,
  loadKangxiRadicalDatabase,
  RadicalEntry,
  searchRadicalDatabase,
} from '../../data/kanjiRadicalDatabase';
import { getContoursBoundingBox } from '../../utils/path';
import { FontStyleOption } from '../../utils/radicalExtractor';
import { RadicalMobileRadicalsTab } from './mobileDrawer/RadicalMobileRadicalsTab';
import {
  RadicalMobileComposeTab,
  RadicalMobilePartsTab,
  RadicalMobileTransformTab,
} from './mobileDrawer/RadicalMobileTabsContent';

export type MobileSheetSnap = 'peek' | 'half' | 'full';
export type MobileSheetTab = 'radicals' | 'parts' | 'transform' | 'compose';

export interface RadicalMobileDrawerProps {
  mobileSheetSnap: MobileSheetSnap;
  setMobileSheetSnap: (snap: MobileSheetSnap) => void;
  mobileSheetTab: MobileSheetTab;
  setMobileSheetTab: (tab: MobileSheetTab) => void;
  isLight: boolean;
  leftSidebarTab: 'presets' | 'kanji_db' | 'custom';
  setLeftSidebarTab: (tab: 'presets' | 'kanji_db' | 'custom') => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  activeCategory: PartCategory;
  filteredPresets: StudioRadicalPresetItem[];
  parts: CustomPart[];
  activePart: CustomPart | null;
  selectedPartId: string;
  setSelectedPartId: (id: string) => void;
  handleLoadPreset: (item: StudioRadicalPresetItem) => void | Promise<void>;
  selectedRadicalDbId: string;
  setSelectedRadicalDbId: React.Dispatch<React.SetStateAction<string>>;
  handleCreateNewPart: (category?: PartCategory) => void;
  handleDuplicatePart: (part: CustomPart, e?: React.MouseEvent) => void;
  handleDeletePart: (id: string, e?: React.MouseEvent) => void;
  handleCenterPartInCanvas: () => void;
  handleScalePart: (factor: number) => void;
  handleRotatePart: (deg: number) => void;
  handleSlantPart: (deg: number) => void;
  handleFlipHPart: () => void;
  handleFlipVPart: () => void;
  handleQuickInsertPlacement: (placement: RadicalPlacement, closeAfter?: boolean) => void;
  selectedChar: string;
  contoursToSvgPath: (contours: PathContour[]) => string;
  setWatermarkChar: (char: string) => void;
  setShowWatermark: (show: boolean) => void;
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  commitPartChange: (contours: PathContour[]) => void;
  selectedFontStyle?: FontStyleOption;
  setSelectedFontStyle?: (style: FontStyleOption) => void;
  handleUnionPart?: () => void;
  handleExportPartSvg?: () => void;
  onClickImportSvg?: () => void;
  kanjiDbCategory?: string;
  setKanjiDbCategory?: (cat: string) => void;
  kanjiDbSearch?: string;
  setKanjiDbSearch?: (search: string) => void;
  setActiveCategory?: (cat: PartCategory) => void;
  onBatchInsertRadicalEntry?: (radical: RadicalEntry) => void | Promise<void>;
  insertPlacement?: RadicalPlacement;
  setInsertPlacement?: (placement: RadicalPlacement) => void;
  linkAsComponent?: boolean;
  setLinkAsComponent?: (val: boolean) => void;
}

export const RadicalMobileDrawer: React.FC<RadicalMobileDrawerProps> = React.memo(({
  mobileSheetSnap,
  setMobileSheetSnap,
  mobileSheetTab,
  setMobileSheetTab,
  isLight,
  leftSidebarTab,
  setLeftSidebarTab,
  searchQuery,
  setSearchQuery,
  activeCategory,
  filteredPresets,
  parts,
  activePart,
  selectedPartId,
  setSelectedPartId,
  handleLoadPreset,
  selectedRadicalDbId,
  setSelectedRadicalDbId,
  handleCreateNewPart,
  handleDuplicatePart,
  handleDeletePart,
  handleCenterPartInCanvas,
  handleScalePart,
  handleRotatePart,
  handleSlantPart,
  handleFlipHPart,
  handleFlipVPart,
  handleQuickInsertPlacement,
  selectedChar,
  setWatermarkChar,
  setShowWatermark,
  notify,
  selectedFontStyle,
  setSelectedFontStyle,
  handleUnionPart,
  handleExportPartSvg,
  onClickImportSvg,
  kanjiDbCategory = 'all',
  setKanjiDbCategory,
  kanjiDbSearch,
  setKanjiDbSearch,
  setActiveCategory,
  onBatchInsertRadicalEntry,
  insertPlacement = 'original',
  setInsertPlacement,
  linkAsComponent,
  setLinkAsComponent,
}) => {
  const dragStartYRef = useRef<number | null>(null);
  const didSwipeRef = useRef(false);
  const [mobileDbLimit, setMobileDbLimit] = useState<number>(40);

  const effectiveDbQuery = setKanjiDbSearch ? (kanjiDbSearch ?? '') : searchQuery;

  const [kangxiDbLoaded, setKangxiDbLoaded] = useState<boolean>(() => isKangxiRadicalDatabaseLoaded());

  useEffect(() => {
    if (kangxiDbLoaded || mobileSheetSnap === 'peek' || mobileSheetTab !== 'radicals' || leftSidebarTab !== 'kanji_db') {
      return;
    }
    let cancelled = false;
    void loadKangxiRadicalDatabase()
      .then(() => {
        if (!cancelled) setKangxiDbLoaded(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [kangxiDbLoaded, mobileSheetSnap, mobileSheetTab, leftSidebarTab]);

  useEffect(() => {
    setMobileDbLimit(40);
  }, [effectiveDbQuery, kanjiDbCategory]);

  const filteredDbEntries = useMemo(() => {
    if (!kangxiDbLoaded || mobileSheetSnap === 'peek' || mobileSheetTab !== 'radicals' || leftSidebarTab !== 'kanji_db') {
      return [];
    }
    return searchRadicalDatabase(effectiveDbQuery, kanjiDbCategory || 'all');
  }, [kangxiDbLoaded, mobileSheetSnap, mobileSheetTab, leftSidebarTab, effectiveDbQuery, kanjiDbCategory]);

  const filteredCustomParts = useMemo(() => {
    if (mobileSheetSnap === 'peek' || mobileSheetTab !== 'radicals' || leftSidebarTab !== 'custom') {
      return [];
    }
    const q = searchQuery.trim().toLowerCase();
    return parts.filter((part) => {
      const matchesCat = activeCategory === 'all' || part.category === activeCategory;
      const matchesSearch =
        q === '' ||
        part.name.toLowerCase().includes(q) ||
        (part.description && part.description.toLowerCase().includes(q));
      return matchesCat && matchesSearch;
    });
  }, [mobileSheetSnap, mobileSheetTab, leftSidebarTab, parts, activeCategory, searchQuery]);

  const activePartBbox = useMemo(() => {
    if (mobileSheetSnap === 'peek' || mobileSheetTab !== 'transform') return null;
    return activePart?.contours?.length
      ? getContoursBoundingBox(activePart.contours)
      : null;
  }, [mobileSheetSnap, mobileSheetTab, activePart?.contours]);

  const handleGrabPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStartYRef.current = e.clientY;
    didSwipeRef.current = false;
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch (_) {}
  };

  const handleGrabLostPointerCapture = () => {
    dragStartYRef.current = null;
    didSwipeRef.current = false;
  };

  const handleGrabPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const startY = dragStartYRef.current;
    dragStartYRef.current = null;
    if (startY === null) return;
    const dy = e.clientY - startY;
    if (Math.abs(dy) >= 24) {
      didSwipeRef.current = true;
      if (dy < 0) {
        setMobileSheetSnap(mobileSheetSnap === 'peek' ? 'half' : 'full');
      } else {
        setMobileSheetSnap(mobileSheetSnap === 'full' ? 'half' : 'peek');
      }
    }
  };

  return (
    <div
      className={`flex md:hidden fixed bottom-0 inset-x-0 z-40 flex-col border-t select-none ${
        isLight
          ? 'bg-[var(--fcs-surface-card)] border-stone-300 text-stone-800'
          : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-100'
      }`}
      style={{
        height:
          mobileSheetSnap === 'peek'
            ? 'calc(54px + env(safe-area-inset-bottom, 0px))'
            : mobileSheetSnap === 'half'
              ? '48dvh'
              : '85dvh',
        paddingBottom: mobileSheetSnap === 'peek' ? 'max(env(safe-area-inset-bottom, 0px), 2px)' : '0px',
      }}
    >
      {/* Bottom Sheet Grab Handle & Mode Toggle */}
      <div
        className="w-full flex flex-col items-center pt-2 pb-1 cursor-grab active:cursor-grabbing select-none touch-none"
        onPointerDown={handleGrabPointerDown}
        onPointerUp={handleGrabPointerUp}
        onPointerCancel={() => {
          dragStartYRef.current = null;
        }}
        onLostPointerCapture={handleGrabLostPointerCapture}
        onClick={() => {
          if (didSwipeRef.current) {
            didSwipeRef.current = false;
            return;
          }
          if (mobileSheetSnap === 'peek') setMobileSheetSnap('half');
          else if (mobileSheetSnap === 'half') setMobileSheetSnap('full');
          else setMobileSheetSnap('peek');
        }}
      >
        <div className="w-10 h-1.5 bg-stone-300 dark:bg-stone-600 rounded-full" />
      </div>

      {/* Bottom Sheet 4-Tab Navigation Strip */}
      <div className="flex items-center justify-around px-1 pb-1 border-b border-inherit shrink-0">
        <button
          type="button"
          onClick={() => {
            setMobileSheetTab('radicals');
            if (mobileSheetSnap === 'peek') setMobileSheetSnap('half');
          }}
          className={`flex-1 min-h-[44px] flex flex-col items-center justify-center py-1 rounded-lg transition-colors ${
            mobileSheetTab === 'radicals' && mobileSheetSnap !== 'peek'
              ? 'text-emerald-700 dark:text-emerald-400 font-extrabold bg-emerald-50 dark:bg-emerald-950/40'
              : 'text-stone-500 hover:text-stone-900 dark:text-stone-400'
          }`}
        >
          <Shapes className="w-4 h-4" />
          <span className="text-[10px] mt-0.5">部首</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMobileSheetTab('parts');
            if (mobileSheetSnap === 'peek') setMobileSheetSnap('half');
          }}
          className={`flex-1 min-h-[44px] flex flex-col items-center justify-center py-1 rounded-lg transition-colors ${
            mobileSheetTab === 'parts' && mobileSheetSnap !== 'peek'
              ? 'text-emerald-700 dark:text-emerald-400 font-extrabold bg-emerald-50 dark:bg-emerald-950/40'
              : 'text-stone-500 hover:text-stone-900 dark:text-stone-400'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span className="text-[10px] mt-0.5">パーツ ({parts.length})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMobileSheetTab('transform');
            if (mobileSheetSnap === 'peek') setMobileSheetSnap('half');
          }}
          className={`flex-1 min-h-[44px] flex flex-col items-center justify-center py-1 rounded-lg transition-colors ${
            mobileSheetTab === 'transform' && mobileSheetSnap !== 'peek'
              ? 'text-emerald-700 dark:text-emerald-400 font-extrabold bg-emerald-50 dark:bg-emerald-950/40'
              : 'text-stone-500 hover:text-stone-900 dark:text-stone-400'
          }`}
        >
          <Sliders className="w-4 h-4" />
          <span className="text-[10px] mt-0.5">変形</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMobileSheetTab('compose');
            if (mobileSheetSnap === 'peek') setMobileSheetSnap('half');
          }}
          className={`flex-1 min-h-[44px] flex flex-col items-center justify-center py-1 rounded-lg transition-colors ${
            mobileSheetTab === 'compose' && mobileSheetSnap !== 'peek'
              ? 'text-emerald-700 dark:text-emerald-400 font-extrabold bg-emerald-50 dark:bg-emerald-950/40'
              : 'text-stone-500 hover:text-stone-900 dark:text-stone-400'
          }`}
        >
          <BookmarkPlus className="w-4 h-4" />
          <span className="text-[10px] mt-0.5">合成</span>
        </button>

        {/* Snap expand/collapse toggle button */}
        <button
          type="button"
          onClick={() => {
            if (mobileSheetSnap === 'peek') setMobileSheetSnap('half');
            else if (mobileSheetSnap === 'half') setMobileSheetSnap('peek');
            else setMobileSheetSnap('half');
          }}
          className="px-2 min-h-[44px] flex items-center justify-center text-stone-400 hover:text-stone-700 dark:hover:text-emerald-300"
          title="シートの展開/縮小"
        >
          {mobileSheetSnap === 'peek' ? (
            <ChevronLeft className="w-4 h-4 -rotate-90" />
          ) : (
            <ChevronDown className="w-4 h-4" />
          )}
        </button>
      </div>

      {/* Bottom Sheet Expandable Content */}
      {mobileSheetSnap !== 'peek' && (
        <div className="flex-1 min-h-0 overflow-y-auto p-3 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] overscroll-contain touch-pan-y">
          {mobileSheetTab === 'radicals' && (
            <RadicalMobileRadicalsTab
              isLight={isLight}
              leftSidebarTab={leftSidebarTab}
              setLeftSidebarTab={setLeftSidebarTab}
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              activeCategory={activeCategory}
              filteredPresets={filteredPresets}
              parts={parts}
              selectedPartId={selectedPartId}
              setSelectedPartId={setSelectedPartId}
              handleLoadPreset={handleLoadPreset}
              selectedRadicalDbId={selectedRadicalDbId}
              setSelectedRadicalDbId={setSelectedRadicalDbId}
              handleCreateNewPart={handleCreateNewPart}
              setWatermarkChar={setWatermarkChar}
              setShowWatermark={setShowWatermark}
              notify={notify}
              selectedFontStyle={selectedFontStyle}
              setSelectedFontStyle={setSelectedFontStyle}
              kanjiDbCategory={kanjiDbCategory}
              setKanjiDbCategory={setKanjiDbCategory}
              kanjiDbSearch={kanjiDbSearch}
              setKanjiDbSearch={setKanjiDbSearch}
              setActiveCategory={setActiveCategory}
              onBatchInsertRadicalEntry={onBatchInsertRadicalEntry}
              filteredDbEntries={filteredDbEntries}
              mobileDbLimit={mobileDbLimit}
              setMobileDbLimit={setMobileDbLimit}
              filteredCustomParts={filteredCustomParts}
            />
          )}

          {mobileSheetTab === 'parts' && (
            <RadicalMobilePartsTab
              isLight={isLight}
              activeCategory={activeCategory}
              parts={parts}
              selectedPartId={selectedPartId}
              setSelectedPartId={setSelectedPartId}
              handleCreateNewPart={handleCreateNewPart}
              handleDuplicatePart={handleDuplicatePart}
              handleDeletePart={handleDeletePart}
            />
          )}

          {mobileSheetTab === 'transform' && (
            <RadicalMobileTransformTab
              activePart={activePart}
              activePartBbox={activePartBbox}
              handleScalePart={handleScalePart}
              handleRotatePart={handleRotatePart}
              handleSlantPart={handleSlantPart}
              handleFlipHPart={handleFlipHPart}
              handleFlipVPart={handleFlipVPart}
              handleCenterPartInCanvas={handleCenterPartInCanvas}
              handleUnionPart={handleUnionPart}
              handleExportPartSvg={handleExportPartSvg}
              onClickImportSvg={onClickImportSvg}
            />
          )}

          {mobileSheetTab === 'compose' && (
            <RadicalMobileComposeTab
              isLight={isLight}
              selectedChar={selectedChar}
              activePart={activePart}
              insertPlacement={insertPlacement}
              setInsertPlacement={setInsertPlacement}
              linkAsComponent={linkAsComponent}
              setLinkAsComponent={setLinkAsComponent}
              handleQuickInsertPlacement={handleQuickInsertPlacement}
            />
          )}
        </div>
      )}
    </div>
  );
});
RadicalMobileDrawer.displayName = 'RadicalMobileDrawer';
