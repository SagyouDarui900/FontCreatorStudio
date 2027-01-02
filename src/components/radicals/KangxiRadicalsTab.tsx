import React, { useState, useMemo, useEffect } from 'react';
import { Search, MousePointerClick, Layers, X, SlidersHorizontal, ChevronDown, ChevronUp } from 'lucide-react';
import { KANJI_RADICALS } from '../../data/kanjiRadicals';
import {
  getKangxi214Radicals,
  isKangxi214RadicalsLoaded,
  KangxiRadicalFullEntry,
  loadKangxi214Radicals,
} from '../../data/kangxi214Radicals';
import { toHiragana } from '../../utils/kana';
import {
  FontStyleOption,
  getOrExtractRadicalContours,
} from '../../utils/radicalExtractor';
import { PathContour } from '../../types';
import { scaleContoursBetweenUpm } from '../../utils/path';
import { RadicalsDensity } from './types';

interface KangxiRadicalsTabProps {
  isLight: boolean;
  kangxiSearch: string;
  setKangxiSearch: (s: string) => void;
  selectedFontStyle: FontStyleOption;
  gridDensity?: RadicalsDensity;
  isFiltersExpanded?: boolean;
  onToggleFiltersExpanded?: () => void;
  extractingKangxiNum: number | null;
  setExtractingKangxiNum: (n: number | null) => void;
  onInsertWithPlacement: (contours: PathContour[], name?: string, category?: string) => void;
  onBatchInsertKangxi?: (item: KangxiRadicalFullEntry) => void;
  setExtractChar: (c: string) => void;
  setActiveTab: (t: 'extract') => void;
  showNotice: (msg: string) => void;
  /** Baseline Y in screen coordinates. Extracted contours never extend below it. */
  baselineY?: number;
  /** Project unitsPerEm for scaling extracted contours. */
  unitsPerEm?: number;
}

/**
 * Does one Kangxi radical match a normalized (trimmed, lowercased)
 * search query? The radical character, its variant forms, name,
 * reading and kanji list are compared after hiragana normalization,
 * the same comparison the character list tab and the radical database
 * search use, so a hiragana query such as 'すい' finds the katakana
 * reading 'スイ' (M28).
 */
const KANGXI_PAGE_SIZE = 72;

interface KangxiSearchIndexItem {
  item: KangxiRadicalFullEntry;
  normalizedMeta: string;
  kanjiSet: Set<string>;
  kanjiJoined: string;
}

let cachedKangxiSearchIndex: KangxiSearchIndexItem[] | null = null;

function getKangxiSearchIndex(): KangxiSearchIndexItem[] {
  if (cachedKangxiSearchIndex) return cachedKangxiSearchIndex;
  if (!isKangxi214RadicalsLoaded()) return [];
  cachedKangxiSearchIndex = getKangxi214Radicals().map((item) => ({
    item,
    normalizedMeta: toHiragana(
      [item.char, item.displayChar, ...(item.altChars ?? []), item.name, item.reading]
        .join('\n')
        .toLowerCase()
    ),
    kanjiSet: new Set(item.kanjiList ?? []),
    kanjiJoined: (item.kanjiList ?? []).join(''),
  }));
  return cachedKangxiSearchIndex;
}

export function matchesKangxiRadical(
  item: Pick<
    KangxiRadicalFullEntry,
    'char' | 'displayChar' | 'altChars' | 'name' | 'reading' | 'kanjiList'
  >,
  normalizedQuery: string
): boolean {
  if (!normalizedQuery) return true;
  const q = toHiragana(normalizedQuery);
  const haystacks = [
    item.char,
    item.displayChar,
    ...(item.altChars ?? []),
    item.name,
    item.reading,
    ...(item.kanjiList ?? []),
  ];
  return haystacks.some((text) => toHiragana(text.toLowerCase()).includes(q));
}

const CATEGORY_ITEMS: { id: string; label: string }[] = [
  { id: 'all', label: '全分類' },
  { id: 'hen', label: '偏 (左)' },
  { id: 'tsukuri', label: '旁 (右)' },
  { id: 'kanmuri', label: '冠 (上)' },
  { id: 'ashi', label: '脚 (下)' },
  { id: 'tare', label: '垂 (左上)' },
  { id: 'nyo', label: '繞 (左下)' },
  { id: 'kamae', label: '構 (枠)' },
  { id: 'basic', label: '基本筆画' },
];

const STROKE_RANGES: { id: string; label: string; min: number; max: number }[] = [
  { id: 'all', label: '全画数', min: 1, max: 20 },
  { id: '1-2', label: '1~2画', min: 1, max: 2 },
  { id: '3-4', label: '3~4画', min: 3, max: 4 },
  { id: '5-6', label: '5~6画', min: 5, max: 6 },
  { id: '7-8', label: '7~8画', min: 7, max: 8 },
  { id: '9-10', label: '9~10画', min: 9, max: 10 },
  { id: '11+', label: '11画以上', min: 11, max: 20 },
];

export const KangxiRadicalsTab: React.FC<KangxiRadicalsTabProps> = React.memo(({
  isLight,
  kangxiSearch,
  setKangxiSearch,
  selectedFontStyle,
  gridDensity = 'medium',
  isFiltersExpanded: controlledFiltersExpanded,
  onToggleFiltersExpanded,
  extractingKangxiNum,
  setExtractingKangxiNum,
  onInsertWithPlacement,
  onBatchInsertKangxi,
  showNotice,
  baselineY,
  unitsPerEm,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedStrokeRange, setSelectedStrokeRange] = useState<string>('all');
  const [displayLimit, setDisplayLimit] = useState<number>(KANGXI_PAGE_SIZE);
  const [uncontrolledFiltersExpanded, setUncontrolledFiltersExpanded] = useState(true);
  const isFiltersExpanded = controlledFiltersExpanded ?? uncontrolledFiltersExpanded;
  const handleToggleFilters = () => {
    if (onToggleFiltersExpanded) {
      onToggleFiltersExpanded();
    } else {
      setUncontrolledFiltersExpanded((prev) => !prev);
    }
  };
  const hasActiveFilter = selectedCategory !== 'all' || selectedStrokeRange !== 'all';

  const [kangxiLoaded, setKangxiLoaded] = useState<boolean>(() => isKangxi214RadicalsLoaded());

  useEffect(() => {
    if (kangxiLoaded) return;
    let cancelled = false;
    void loadKangxi214Radicals()
      .then(() => {
        if (!cancelled) setKangxiLoaded(true);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [kangxiLoaded]);

  useEffect(() => {
    setDisplayLimit(KANGXI_PAGE_SIZE);
  }, [kangxiSearch, selectedCategory, selectedStrokeRange]);

  const filteredRadicals = useMemo(() => {
    if (!kangxiLoaded) return [];
    const index = getKangxiSearchIndex();
    const trimmed = kangxiSearch.trim();
    const q = trimmed ? toHiragana(trimmed.toLowerCase()) : '';
    const isSingleChar = trimmed ? Array.from(trimmed).length === 1 : false;
    const range = STROKE_RANGES.find((r) => r.id === selectedStrokeRange);

    const out: KangxiRadicalFullEntry[] = [];
    for (let i = 0; i < index.length; i++) {
      const { item, normalizedMeta, kanjiSet, kanjiJoined } = index[i];
      if (selectedCategory !== 'all' && item.category !== selectedCategory) continue;
      if (range && range.id !== 'all') {
        if (item.strokes < range.min || item.strokes > range.max) continue;
      }
      if (q) {
        const matched =
          normalizedMeta.includes(q) ||
          (isSingleChar ? kanjiSet.has(trimmed) : kanjiJoined.includes(trimmed));
        if (!matched) continue;
      }
      out.push(item);
    }
    return out;
  }, [kangxiLoaded, kangxiSearch, selectedCategory, selectedStrokeRange]);

  const visibleRadicals = useMemo(
    () => filteredRadicals.slice(0, displayLimit),
    [filteredRadicals, displayLimit]
  );

  const insertRadicalChar = async (
    charToInsert: string,
    radicalNumber: number,
    radicalName: string,
    category?: string
  ) => {
    const matchedPreset = KANJI_RADICALS.find(
      (r) => r.char === charToInsert || r.name.startsWith(radicalName)
    );

    // 1. Extract vector contours in the active font style first
    try {
      setExtractingKangxiNum(radicalNumber);
      const contours = await getOrExtractRadicalContours(
        charToInsert,
        'full',
        selectedFontStyle.fontFamily,
        selectedFontStyle.fontWeight,
        baselineY,
        unitsPerEm
      );
      if (contours && contours.length > 0) {
        onInsertWithPlacement(
          contours,
          `${radicalName} (${selectedFontStyle.label})`,
          category || matchedPreset?.category
        );
        showNotice(`「${charToInsert}」(${radicalName}) を抽出・挿入しました`);
        return;
      }
    } catch (err) {
      console.warn('Vector extraction fallback:', err);
    } finally {
      setExtractingKangxiNum(null);
    }

    // 2. Fallback to preset bezier contours when font extraction yields no contours
    if (matchedPreset && matchedPreset.contours.length > 0) {
      const scaledFallback = scaleContoursBetweenUpm(matchedPreset.contours, 1000, unitsPerEm);
      onInsertWithPlacement(scaledFallback, radicalName, category || matchedPreset.category);
      showNotice(`「${charToInsert}」(${radicalName}) を挿入しました`);
      return;
    }

    showNotice(`「${charToInsert}」の輪郭抽出に失敗しました`);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Search & Filter Controls */}
      <div
        className={`p-2 border-b space-y-1.5 shrink-0 ${
          isLight ? 'bg-[var(--fcs-surface-subtle)] border-[var(--fcs-border)]' : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)]'
        }`}
      >
        {/* Search Input + Filter Collapse Toggle */}
        <div className="flex items-center gap-1.5 min-w-0">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-stone-400" />
            <input
              type="text"
              value={kangxiSearch}
              onChange={(e) => setKangxiSearch(e.target.value)}
              placeholder="部首名・読み・漢字で瞬時検索 (例: さんずい, 氵, 海, 木)..."
              className={`w-full pl-8 pr-7 py-1.5 rounded-md border text-xs ${
                isLight
                  ? 'bg-white border-stone-300 text-stone-800 focus:border-emerald-600'
                  : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-emerald-100 focus:border-emerald-500'
              }`}
            />
            {kangxiSearch && (
              <button
                type="button"
                onClick={() => setKangxiSearch('')}
                aria-label="検索をクリア"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-stone-400 hover:text-stone-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={handleToggleFilters}
            aria-expanded={isFiltersExpanded}
            aria-controls="kangxi-radicals-filters"
            className={`shrink-0 px-2 py-1.5 rounded-md border text-[10.5px] font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
              hasActiveFilter
                ? isLight
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                  : 'bg-[var(--fcs-surface-card)] border-emerald-700 text-emerald-200'
                : isLight
                  ? 'bg-white border-stone-300 text-stone-700 hover:bg-emerald-50'
                  : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-stone-300 hover:bg-[var(--fcs-surface-hover)]'
            }`}
            title={isFiltersExpanded ? '分類・画数フィルターを折りたたむ' : '分類・画数フィルターを展開'}
          >
            <SlidersHorizontal className="w-3 h-3 shrink-0" />
            <span>絞り込み</span>
            {isFiltersExpanded ? (
              <ChevronUp className="w-3 h-3 shrink-0" />
            ) : (
              <ChevronDown className="w-3 h-3 shrink-0" />
            )}
          </button>
        </div>

        {isFiltersExpanded && (
          <div id="kangxi-radicals-filters" className="space-y-1.5">
            {/* Category Filter Pills */}
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar touch-scroll-x text-[10px] pb-0.5">
              {CATEGORY_ITEMS.map((cat) => {
                const isSelected = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`shrink-0 px-2 py-0.5 rounded whitespace-nowrap transition-colors cursor-pointer ${
                      isSelected
                        ? isLight
                          ? 'bg-emerald-800 text-white font-bold'
                          : 'bg-emerald-600 text-white font-bold'
                        : isLight
                        ? 'bg-white text-stone-700 border border-stone-200 hover:bg-emerald-50'
                        : 'bg-[var(--fcs-surface-card)] text-stone-300 border border-[var(--fcs-border)] hover:bg-[var(--fcs-surface-hover)]'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            {/* Stroke Count Range Filter */}
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar touch-scroll-x text-[10px]">
              {STROKE_RANGES.map((rng) => {
                const isSelected = selectedStrokeRange === rng.id;
                return (
                  <button
                    key={rng.id}
                    type="button"
                    onClick={() => setSelectedStrokeRange(rng.id)}
                    className={`shrink-0 px-2 py-0.5 rounded whitespace-nowrap transition-colors cursor-pointer ${
                      isSelected
                        ? isLight
                          ? 'bg-emerald-900 text-white font-bold'
                          : 'bg-emerald-500 text-stone-950 font-bold'
                        : isLight
                        ? 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-100'
                        : 'bg-[var(--fcs-surface-card)] text-stone-400 border border-[var(--fcs-border)] hover:bg-[var(--fcs-surface-hover)]'
                    }`}
                  >
                    {rng.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Count summary */}
        <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-stone-500 dark:text-stone-400 pt-0.5">
          <span>該当部首: {filteredRadicals.length} / 214部首</span>
          <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium whitespace-nowrap">
            <MousePointerClick className="w-3 h-3 shrink-0" />
            <span>タイルクリックで即時挿入</span>
          </span>
        </div>
      </div>

      {/* Responsive Visual Grid Matrix */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2 pb-28 sm:pb-8">
        {filteredRadicals.length === 0 ? (
          <div className="text-center py-10 text-stone-400 text-xs">
            条件に一致する部首が見つかりませんでした
          </div>
        ) : (
          <div
            className="grid gap-1.5"
            style={{
              gridTemplateColumns: `repeat(auto-fill, minmax(${
                gridDensity === 'large' ? 96 : gridDensity === 'compact' ? 64 : 78
              }px, 1fr))`,
            }}
          >
            {visibleRadicals.map((item) => {
              const isExtracting = extractingKangxiNum === item.number;
              const hasAlt = item.altChars && item.altChars.length > 0;

              return (
                <div
                  key={item.number}
                  className={`relative p-1.5 rounded-lg border flex flex-col items-center justify-between overflow-hidden min-w-0 transition-colors group ${
                    isLight
                      ? 'bg-white border-stone-200 hover:border-emerald-600 hover:shadow-xs'
                      : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] hover:border-emerald-500 hover:shadow-xs'
                  }`}
                >
                  {/* Top info badge */}
                  <div className="w-full flex items-center justify-between gap-0.5 text-[8px] text-stone-400 font-mono leading-none mb-1 min-w-0">
                    <span className="truncate">#{item.number}</span>
                    <div className="flex items-center gap-0.5 shrink-0">
                      {gridDensity !== 'compact' && <span>{item.strokes}画</span>}
                      {onBatchInsertKangxi && (
                        <button
                          type="button"
                          disabled={isExtracting}
                          onClick={(e) => {
                            e.stopPropagation();
                            onBatchInsertKangxi(item);
                          }}
                          className={`p-0.5 rounded text-[8px] font-sans font-bold border transition-colors cursor-pointer flex items-center justify-center ${
                            isLight
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-600 hover:text-white'
                              : 'bg-emerald-950/80 border-emerald-700 text-emerald-300 hover:bg-emerald-600 hover:text-white'
                          }`}
                          title={`「${item.name}」を複数漢字へ一括流し込み`}
                        >
                          <Layers className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Character Clickable Area for direct 1-click insertion */}
                  {(() => {
                    const primaryChar = item.displayChar || item.char;
                    return (
                      <button
                        type="button"
                        disabled={isExtracting}
                        onClick={() => insertRadicalChar(primaryChar, item.number, item.name, item.category)}
                        className="w-full flex flex-col items-center py-0.5 px-0.5 min-w-0 overflow-hidden cursor-pointer"
                        title={`「${primaryChar}」(${item.name}) を挿入`}
                      >
                        <div
                          className={`w-full ${
                            gridDensity === 'large'
                              ? 'py-1.5'
                              : gridDensity === 'compact'
                              ? 'py-0.5'
                              : 'py-1'
                          } flex items-center justify-center`}
                        >
                          <span
                            style={{
                              fontFamily: selectedFontStyle.fontFamily,
                              fontWeight: selectedFontStyle.fontWeight,
                            }}
                            className={`${
                              gridDensity === 'large'
                                ? 'text-3xl'
                                : gridDensity === 'compact'
                                ? 'text-xl'
                                : 'text-2xl'
                            } font-bold leading-[1.15] text-emerald-950 dark:text-emerald-100 select-none`}
                          >
                            {primaryChar}
                          </span>
                        </div>
                        <span className="text-[9px] font-bold text-stone-700 dark:text-stone-300 truncate w-full text-center mt-1 leading-tight">
                          {item.name.split(' ')[0]}
                        </span>
                      </button>
                    );
                  })()}

                  {/* Variant Buttons (altChars: 氵, 扌, 亻, etc.) */}
                  {hasAlt ? (
                    <div className="w-full flex flex-wrap items-center justify-center gap-0.5 pt-1 border-t border-stone-100 dark:border-[var(--fcs-border)] mt-1">
                      {item.altChars!.map((alt, altIdx) => (
                        <button
                          key={`${item.number}-${alt}-${altIdx}`}
                          type="button"
                          disabled={isExtracting}
                          onClick={(e) => {
                            e.stopPropagation();
                            insertRadicalChar(alt, item.number, `${item.name}変形`, item.category);
                          }}
                          className={`px-1 py-0.5 rounded text-[10px] leading-[1.15] font-bold border transition-colors cursor-pointer ${
                            isLight
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-900 hover:bg-emerald-100'
                              : 'bg-emerald-950/60 border-emerald-700 text-emerald-200 hover:bg-emerald-900'
                          }`}
                          title={`変形「${alt}」を挿入`}
                        >
                          {alt}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="w-full text-center text-[8px] text-stone-400 truncate pt-1 border-t border-stone-100 dark:border-[var(--fcs-border)] mt-1">
                      {item.reading.split('・')[0]}
                    </div>
                  )}

                  {/* Extracting overlay spinner */}
                  {isExtracting && (
                    <div className="absolute inset-0 bg-stone-900/80 rounded-lg flex items-center justify-center text-white text-[9px] font-bold">
                      抽出中…
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {filteredRadicals.length > displayLimit && (
          <button
            type="button"
            onClick={() => setDisplayLimit((prev) => prev + KANGXI_PAGE_SIZE)}
            className={`mt-2 w-full py-2 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
              isLight
                ? 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-emerald-50 hover:border-emerald-300'
                : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-stone-300 hover:bg-[var(--fcs-surface-hover)] hover:border-emerald-700'
            }`}
          >
            さらに表示（残り {filteredRadicals.length - displayLimit} 部首）
          </button>
        )}
      </div>
    </div>
  );
});
KangxiRadicalsTab.displayName = 'KangxiRadicalsTab';
