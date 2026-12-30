import React, { useRef, useState, useMemo, useEffect } from 'react';
import {
  Shapes,
  Layers,
  Sliders,
  BookmarkPlus,
  ChevronLeft,
  ChevronDown,
  Search,
  Plus,
  Copy,
  Trash2,
  RotateCcw,
  RotateCw,
  Italic,
  FlipHorizontal,
  FlipVertical,
  Maximize2,
  Check,
  X,
  FileCode,
  Upload,
} from 'lucide-react';
import { CustomPart, PartCategory, PathContour, RadicalPlacement } from '../../types';
import { StudioRadicalPresetItem, CATEGORY_TABS } from './types';
import {
  isKangxiRadicalDatabaseLoaded,
  KANJI_RADICAL_CATEGORIES,
  loadKangxiRadicalDatabase,
  RadicalEntry,
  searchRadicalDatabase,
} from '../../data/kanjiRadicalDatabase';
import { GlyphPreviewSvg } from '../GlyphPreviewSvg';
import { getContoursBoundingBox } from '../../utils/path';
import { RADICAL_FONT_OPTIONS, FontStyleOption } from '../../utils/radicalExtractor';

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
 <div className="space-y-3 pb-4">
 {/* Category switcher */}
 <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-stone-200/70 dark:bg-[var(--fcs-surface-card)]">
 <button
 type="button"
 onClick={() => setLeftSidebarTab('presets')}
 className={`py-1.5 text-xs font-bold rounded-lg ${
 leftSidebarTab === 'presets'
 ? 'bg-[var(--fcs-surface-card)] dark:bg-[var(--fcs-surface-hover)] text-emerald-900 dark:text-emerald-200 border border-stone-200 dark:border-stone-700'
 : 'text-stone-600 dark:text-stone-400'
 }`}
 >
 標準部首 214
 </button>
 <button
 type="button"
 onClick={() => setLeftSidebarTab('kanji_db')}
 className={`py-1.5 text-xs font-bold rounded-lg ${
 leftSidebarTab === 'kanji_db'
 ? 'bg-[var(--fcs-surface-card)] dark:bg-[var(--fcs-surface-hover)] text-emerald-900 dark:text-emerald-200 border border-stone-200 dark:border-stone-700'
 : 'text-stone-600 dark:text-stone-400'
 }`}
 >
 部首別漢字
 </button>
 <button
 type="button"
 onClick={() => setLeftSidebarTab('custom')}
 className={`py-1.5 text-xs font-bold rounded-lg ${
 leftSidebarTab === 'custom'
 ? 'bg-[var(--fcs-surface-card)] dark:bg-[var(--fcs-surface-hover)] text-emerald-900 dark:text-emerald-200 border border-stone-200 dark:border-stone-700'
 : 'text-stone-600 dark:text-stone-400'
 }`}
 >
 マイパーツ ({parts.length})
 </button>
 </div>

 {/* Font style picker for presets on mobile */}
 {leftSidebarTab === 'presets' && selectedFontStyle && setSelectedFontStyle && (
   <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
     <span className="text-[10px] font-bold text-stone-500 dark:text-stone-400 shrink-0">書体:</span>
     {RADICAL_FONT_OPTIONS.map((opt) => (
       <button
         key={opt.id}
         type="button"
         onClick={() => setSelectedFontStyle(opt)}
         className={`px-2 py-1 rounded-md text-[10.5px] font-bold border shrink-0 transition-colors ${
           selectedFontStyle.id === opt.id
             ? 'bg-emerald-700 text-white border-emerald-700'
             : isLight
               ? 'bg-stone-50 border-stone-200 text-stone-700'
               : 'bg-[var(--fcs-surface-card)] border-stone-700 text-emerald-200'
         }`}
       >
         {opt.label}
       </button>
     ))}
   </div>
 )}

 {/* Search box */}
 <div className="relative">
 <Search className="w-4 h-4 absolute left-3 top-2.5 text-stone-400" />
 <input
 type="text"
 value={leftSidebarTab === 'kanji_db' && setKanjiDbSearch ? (kanjiDbSearch ?? '') : searchQuery}
 onChange={(e) => {
   if (leftSidebarTab === 'kanji_db' && setKanjiDbSearch) {
     setKanjiDbSearch(e.target.value);
   } else {
     setSearchQuery(e.target.value);
   }
 }}
 placeholder={leftSidebarTab === 'kanji_db' ? '部首名・読み・漢字で検索...' : '部首名・パーツ名で検索...'}
 className={`w-full pl-9 pr-8 py-2 rounded-xl text-xs font-bold border outline-hidden ${
 isLight
 ? 'bg-stone-50 border-stone-300 text-stone-800'
 : 'bg-[var(--fcs-surface-card)] border-stone-700 text-emerald-100'
 }`}
 />
 {(leftSidebarTab === 'kanji_db' && setKanjiDbSearch ? (kanjiDbSearch ?? '') : searchQuery) && (
 <button
 type="button"
 onClick={() => {
   if (leftSidebarTab === 'kanji_db' && setKanjiDbSearch) {
     setKanjiDbSearch('');
   } else {
     setSearchQuery('');
   }
 }}
 className="absolute right-2.5 top-2.5 text-stone-400 hover:text-stone-600"
 >
 <X className="w-4 h-4" />
 </button>
 )}
 </div>

 {/* Dynamic Radical Content based on category sub-tab */}
 {leftSidebarTab === 'presets' && (
 <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
 {filteredPresets.map((item) => (
 <button
 type="button"
 key={`m_preset_${item.id}`}
 onClick={() => handleLoadPreset(item)}
 className={`p-2.5 rounded-xl border flex flex-col items-center justify-center gap-1 transition-colors min-h-[58px] ${
 isLight
 ? 'bg-stone-50/80 border-stone-200 hover:border-emerald-500 hover:bg-white text-stone-800'
 : 'bg-[var(--fcs-surface-card)] border-stone-800 hover:border-emerald-500 hover:bg-[var(--fcs-surface-hover)] text-emerald-100'
 }`}
 >
 <span className="text-xl font-bold leading-none">{item.char}</span>
 <span className="text-[10px] text-stone-500 dark:text-stone-400 truncate max-w-full">
 {item.name}
 </span>
 </button>
 ))}
 </div>
 )}

 {leftSidebarTab === 'kanji_db' && (
 <div className="space-y-2">
 {setKanjiDbCategory && (
 <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
 {KANJI_RADICAL_CATEGORIES.map((cat) => (
 <button
 key={`m_db_cat_${cat.id}`}
 type="button"
 onClick={() => setKanjiDbCategory(cat.id)}
 className={`px-2 py-1 rounded-md text-[10.5px] font-bold border shrink-0 transition-colors ${
 kanjiDbCategory === cat.id
 ? 'bg-emerald-700 text-white border-emerald-700'
 : isLight
 ? 'bg-stone-50 border-stone-200 text-stone-700'
 : 'bg-[var(--fcs-surface-card)] border-stone-700 text-emerald-200'
 }`}
 title={cat.description}
 >
 {cat.label}
 </button>
 ))}
 </div>
 )}
 {filteredDbEntries.slice(0, mobileDbLimit).map((radical) => {
 const isExpanded = selectedRadicalDbId === radical.id;
 return (
 <div
 key={`m_db_${radical.id}`}
 className={`rounded-xl border overflow-hidden ${
 isExpanded
 ? isLight ? 'bg-[var(--fcs-surface-card)] border-emerald-600' : 'bg-[var(--fcs-surface-card)] border-emerald-500'
 : isLight ? 'bg-stone-50/80 border-stone-200' : 'bg-[var(--fcs-surface-card)] border-stone-800'
 }`}
 >
 <button
 type="button"
 aria-expanded={isExpanded}
 onClick={() => setSelectedRadicalDbId(isExpanded ? '' : radical.id)}
 className="w-full p-2.5 flex items-center justify-between text-left cursor-pointer"
 >
 <div className="flex items-center space-x-2">
 <span className="flex items-center justify-center w-7 h-7 rounded-lg bg-emerald-700 text-white font-bold text-sm shrink-0 font-serif">
 {radical.char}
 </span>
 <div>
 <div className="text-xs font-bold text-stone-800 dark:text-emerald-100">
 {radical.name} ({radical.strokes}画)
 </div>
 <div className="text-[10px] text-stone-400">
 {radical.kanjiList.length}字収録
 </div>
 </div>
 </div>
 <ChevronDown className={`w-4 h-4 text-stone-400 transition-transform ${isExpanded ? 'rotate-180 text-emerald-600' : ''}`} />
 </button>

 {isExpanded && (
 <div className="p-2.5 pt-0 border-t border-inherit space-y-2">
 {onBatchInsertRadicalEntry && radical.kanjiList.length > 0 && (
 <button
 type="button"
 onClick={() => onBatchInsertRadicalEntry(radical)}
 className="w-full mt-2 py-2 px-3 rounded-lg text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white flex items-center justify-center space-x-1.5"
 >
 <BookmarkPlus className="w-3.5 h-3.5" />
 <span>全 {radical.kanjiList.length} 文字に部首を一括配置</span>
 </button>
 )}
 <div className="grid grid-cols-5 gap-1.5 pt-2 max-h-36 overflow-y-auto">
 {radical.kanjiList.map((kanji, kIdx) => (
 <button
 key={`m_k_${radical.id}_${kanji}_${kIdx}`}
 onClick={() => {
 setWatermarkChar(kanji);
 setShowWatermark(true);
 notify(`「${kanji}」を下絵ガイドに設定しました`, 'info');
 }}
 className="p-2 rounded-lg text-sm font-serif font-bold bg-white dark:bg-[var(--fcs-surface)] border border-stone-200 dark:border-stone-700 text-center"
 >
 {kanji}
 </button>
 ))}
 </div>
 </div>
 )}
 </div>
 );
 })}
 {filteredDbEntries.length > mobileDbLimit && (
 <button
 type="button"
 onClick={() => setMobileDbLimit((prev) => prev + 40)}
 className={`w-full py-2 rounded-xl border text-xs font-bold transition-colors ${
 isLight
 ? 'bg-stone-50 border-stone-300 text-stone-700 hover:bg-emerald-50'
 : 'bg-[var(--fcs-surface-card)] border-stone-700 text-emerald-200 hover:bg-[var(--fcs-surface-hover)]'
 }`}
 >
 さらに表示 ({filteredDbEntries.length - mobileDbLimit}件)
 </button>
 )}
 </div>
 )}

 {leftSidebarTab === 'custom' && (
 <div className="space-y-2">
 <button
 type="button"
 onClick={() => handleCreateNewPart(activeCategory)}
 className="w-full py-2.5 rounded-xl font-bold text-xs bg-emerald-700 hover:bg-emerald-800 text-white flex items-center justify-center space-x-1.5"
 >
 <Plus className="w-3.5 h-3.5" />
 <span>新規マイパーツを作成</span>
 </button>
 {setActiveCategory && (
 <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
 {CATEGORY_TABS.map((cat) => (
 <button
 key={`m_custom_cat_${cat.id}`}
 type="button"
 onClick={() => setActiveCategory(cat.id)}
 className={`px-2 py-1 rounded-md text-[10.5px] font-bold border shrink-0 transition-colors ${
 activeCategory === cat.id
 ? 'bg-emerald-700 text-white border-emerald-700'
 : isLight
 ? 'bg-stone-50 border-stone-200 text-stone-700'
 : 'bg-[var(--fcs-surface-card)] border-stone-700 text-emerald-200'
 }`}
 >
 {cat.label}
 </button>
 ))}
 </div>
 )}
 <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
 {filteredCustomParts.map((p) => (
 <button
 type="button"
 key={`m_custom_p_${p.id}`}
 onClick={() => setSelectedPartId(p.id)}
 className={`p-2 rounded-xl border flex flex-col items-center justify-center gap-1 ${
 p.id === selectedPartId
 ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-900 dark:text-emerald-200'
 : isLight ? 'bg-[var(--fcs-surface-card)] border-stone-200 text-stone-800' : 'bg-[var(--fcs-surface-card)] border-stone-800 text-emerald-100'
 }`}
 >
 <GlyphPreviewSvg
 contours={p.contours || []}
 fill="currentColor"
 className="w-6 h-6"
 />
 <span className="text-[10px] font-bold truncate max-w-full">{p.name}</span>
 </button>
 ))}
 </div>
 </div>
 )}
 </div>
 )}

 {mobileSheetTab === 'parts' && (
 <div className="space-y-3 pb-8">
 <div className="flex items-center justify-between">
 <span className="text-xs font-bold text-stone-600 dark:text-stone-400">
 パーツ構成 ({parts.length}個)
 </span>
 <button
 type="button"
 onClick={() => handleCreateNewPart(activeCategory)}
 className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white flex items-center space-x-1"
 >
 <Plus className="w-3.5 h-3.5" />
 <span>パーツ追加</span>
 </button>
 </div>

 <div className="space-y-2">
 {parts.map((part) => {
 const isSelected = part.id === selectedPartId;
 return (
 <div
 key={`m_part_${part.id}`}
 onClick={() => setSelectedPartId(part.id)}
 className={`p-3 rounded-xl border flex items-center justify-between gap-2 transition-colors cursor-pointer ${
 isSelected
 ? 'bg-emerald-50/90 dark:bg-emerald-950/50 border-emerald-500 ring-1 ring-emerald-500'
 : isLight
 ? 'bg-stone-50 border-stone-200 hover:bg-white'
 : 'bg-[var(--fcs-surface-card)] border-stone-800 hover:bg-[var(--fcs-surface-hover)]'
 }`}
 >
 <div className="flex items-center space-x-2.5 min-w-0">
 <div className="w-8 h-8 rounded-lg bg-white dark:bg-black/30 border border-stone-200 dark:border-stone-700 flex items-center justify-center shrink-0">
 <GlyphPreviewSvg
 contours={part.contours || []}
 fill={isLight ? '#047857' : '#34d399'}
 className="w-6 h-6"
 />
 </div>
 <div className="min-w-0">
 <div className="text-xs font-bold truncate">{part.name}</div>
 <div className="text-[10px] text-stone-400">
 輪郭 {part.contours?.length ?? 0}個
 </div>
 </div>
 </div>

 <div className="flex items-center space-x-1">
 <button
 type="button"
 onClick={(e) => {
 e.stopPropagation();
 handleDuplicatePart(part);
 }}
 className="p-2 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 min-h-[44px] min-w-[44px] flex items-center justify-center"
 title="複製"
 >
 <Copy className="w-4 h-4" />
 </button>
 <button
 type="button"
 onClick={(e) => {
 e.stopPropagation();
 handleDeletePart(part.id);
 }}
 className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 min-h-[44px] min-w-[44px] flex items-center justify-center"
 title="削除"
 >
 <Trash2 className="w-4 h-4" />
 </button>
 </div>
 </div>
 );
 })}
 </div>
 </div>
 )}

 {mobileSheetTab === 'transform' && (
 <div className="space-y-4 pb-8">
 <div className="text-xs font-bold text-stone-600 dark:text-stone-400">
 選択パーツの変形・配置調整
 </div>

 {activePart ? (
 <div className="space-y-3">
 {/* Scale */}
 <div className="p-3 rounded-xl border bg-stone-50 dark:bg-[var(--fcs-surface-card)] border-stone-200 dark:border-stone-800 space-y-1.5">
 <div className="flex justify-between text-xs font-bold">
 <span>拡大縮小 (Scale)</span>
 <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
 {activePartBbox && (activePartBbox.width > 0 || activePartBbox.height > 0)
   ? `${Math.round(activePartBbox.width)}×${Math.round(activePartBbox.height)}`
   : '空'}
 </span>
 </div>
              <div className="grid grid-cols-4 gap-2">
                {[0.7, 0.85, 1.15, 1.3].map((sc) => (
                  <button
                    key={`scale_btn_${sc}`}
                    type="button"
                    onClick={() => handleScalePart(sc)}
                    className="py-2 rounded-lg text-xs font-bold bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 transition-colors min-h-[44px]"
                  >
                    {sc > 1 ? `+${Math.round((sc - 1) * 100)}%` : `-${Math.round((1 - sc) * 100)}%`}
                  </button>
                ))}
              </div>
            </div>

            {/* Rotate & Slant */}
            <div className="p-3 rounded-xl border bg-stone-50 dark:bg-[var(--fcs-surface-card)] border-stone-200 dark:border-stone-800 space-y-1.5">
              <div className="text-xs font-bold">回転・傾斜 (Rotate / Slant)</div>
              <div className="grid grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => handleRotatePart(-15)}
                  className="py-2 rounded-lg text-xs font-bold bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex items-center justify-center space-x-1 min-h-[44px]"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>-15°</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRotatePart(15)}
                  className="py-2 rounded-lg text-xs font-bold bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex items-center justify-center space-x-1 min-h-[44px]"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>+15°</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSlantPart(-10)}
                  className="py-2 rounded-lg text-xs font-bold bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex items-center justify-center space-x-1 min-h-[44px]"
                >
                  <Italic className="w-3.5 h-3.5" />
                  <span>左斜</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSlantPart(10)}
                  className="py-2 rounded-lg text-xs font-bold bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex items-center justify-center space-x-1 min-h-[44px]"
                >
                  <Italic className="w-3.5 h-3.5" />
                  <span>右斜</span>
                </button>
              </div>
            </div>

            {/* Mirror / Flip */}
            <div className="p-3 rounded-xl border bg-stone-50 dark:bg-[var(--fcs-surface-card)] border-stone-200 dark:border-stone-800 space-y-1.5">
              <div className="text-xs font-bold">反転・配置 (Flip / Center)</div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={handleFlipHPart}
                  className="py-2 rounded-lg text-xs font-bold bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex items-center justify-center space-x-1 min-h-[44px]"
                >
                  <FlipHorizontal className="w-3.5 h-3.5" />
                  <span>左右反転</span>
                </button>
                <button
                  type="button"
                  onClick={handleFlipVPart}
                  className="py-2 rounded-lg text-xs font-bold bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex items-center justify-center space-x-1 min-h-[44px]"
                >
                  <FlipVertical className="w-3.5 h-3.5" />
                  <span>上下反転</span>
                </button>
 <button
 type="button"
 onClick={handleCenterPartInCanvas}
 className="py-2 rounded-lg text-xs font-bold bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex items-center justify-center space-x-1 min-h-[44px]"
 >
 <Maximize2 className="w-3.5 h-3.5" />
 <span>中央揃え</span>
 </button>
 </div>
 </div>

            {/* Union & SVG I/O */}
            {(handleUnionPart || handleExportPartSvg || onClickImportSvg) && (
              <div className="p-3 rounded-xl border bg-stone-50 dark:bg-[var(--fcs-surface-card)] border-stone-200 dark:border-stone-800 space-y-2">
                <div className="text-xs font-bold">合成・SVG入出力</div>
                {handleUnionPart && (
                  <button
                    type="button"
                    onClick={handleUnionPart}
                    disabled={!activePart.contours?.length}
                    className="w-full py-2.5 rounded-lg text-xs font-bold bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white flex items-center justify-center space-x-1.5 min-h-[44px]"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>重なりを合体（白抜け防止）</span>
                  </button>
                )}
                {(handleExportPartSvg || onClickImportSvg) && (
                  <div className="grid grid-cols-2 gap-2">
                    {handleExportPartSvg && (
                      <button
                        type="button"
                        onClick={handleExportPartSvg}
                        className="py-2 rounded-lg text-xs font-bold bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex items-center justify-center space-x-1 min-h-[44px]"
                      >
                        <FileCode className="w-3.5 h-3.5" />
                        <span>SVG出力</span>
                      </button>
                    )}
                    {onClickImportSvg && (
                      <button
                        type="button"
                        onClick={onClickImportSvg}
                        className="py-2 rounded-lg text-xs font-bold bg-white dark:bg-stone-800 border border-stone-200 dark:border-stone-700 flex items-center justify-center space-x-1 min-h-[44px]"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>SVG読込</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
 </div>
 ) : (
 <div className="text-stone-400 text-xs text-center py-6">
 パーツを選択してください
 </div>
 )}
 </div>
 )}

 {mobileSheetTab === 'compose' && (
 <div className="space-y-3 pb-8">
 <div className="text-xs font-bold text-stone-600 dark:text-stone-400">
 現在の文字「{selectedChar}」へ部首を適用
 </div>

 {setLinkAsComponent && (
 <label
 className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs cursor-pointer ${
 isLight
 ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
 : 'bg-[var(--fcs-surface-active)] border-emerald-800/70 text-emerald-100'
 }`}
 >
 <input
 type="checkbox"
 checked={Boolean(linkAsComponent)}
 onChange={(e) => setLinkAsComponent(e.target.checked)}
 className="accent-emerald-700 cursor-pointer"
 />
 <span className="font-bold">部品としてリンク配置（更新時に連動）</span>
 </label>
 )}

 <div className="grid grid-cols-3 gap-2">
 {(
 [
 { id: 'hen' as RadicalPlacement, label: '偏 (へん / 左側)' },
 { id: 'tsukuri' as RadicalPlacement, label: '旁 (つくり / 右側)' },
 { id: 'kanmuri' as RadicalPlacement, label: '冠 (かんむり / 上部)' },
 { id: 'ashi' as RadicalPlacement, label: '脚 (あし / 下部)' },
 { id: 'tare' as RadicalPlacement, label: '垂 (たれ / 左上)' },
 { id: 'nyo' as RadicalPlacement, label: '繞 (にょう / 左下)' },
 { id: 'kamae' as RadicalPlacement, label: '構 (かまえ / 外枠)' },
 { id: 'center_small' as RadicalPlacement, label: '中央 (縮小60%)' },
 { id: 'original' as RadicalPlacement, label: '全体 (等倍配置)' },
 ] as const
 ).map((plc) => (
 <button
 type="button"
 key={`m_plc_${plc.id}`}
 onClick={() => {
 setInsertPlacement?.(plc.id);
 handleQuickInsertPlacement(plc.id);
 }}
 disabled={!activePart || (activePart.contours?.length ?? 0) === 0}
 className={`p-2.5 rounded-xl border flex flex-col items-center justify-center gap-1 disabled:opacity-40 min-h-[54px] ${
 insertPlacement === plc.id
 ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-900 dark:text-emerald-200'
 : 'bg-white dark:bg-stone-800 border-stone-200 dark:border-stone-700'
 }`}
 >
 <span className="text-sm font-bold">{plc.label.split(' ')[0]}</span>
 <span className="text-[10px] text-stone-400">{plc.label.split(' ')[1]}</span>
 </button>
 ))}
 </div>

 <button
 type="button"
 onClick={() => handleQuickInsertPlacement(insertPlacement || 'original', true)}
 disabled={!activePart || (activePart.contours?.length ?? 0) === 0}
 className="w-full py-3 rounded-xl font-bold text-sm bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white flex items-center justify-center space-x-2 min-h-[48px]"
 >
 <Check className="w-4 h-4" />
 <span>「{selectedChar}」に挿入して閉じる</span>
 </button>
 </div>
 )}
 </div>
 )}
 </div>
  );
});
RadicalMobileDrawer.displayName = 'RadicalMobileDrawer';
