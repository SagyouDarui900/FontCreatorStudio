import React from 'react';
import { BookmarkPlus, ChevronDown, Plus, Search, X } from 'lucide-react';
import { CustomPart, PartCategory } from '../../../types';
import { CATEGORY_TABS, StudioRadicalPresetItem } from '../types';
import { KANJI_RADICAL_CATEGORIES, RadicalEntry } from '../../../data/kanjiRadicalDatabase';
import { GlyphPreviewSvg } from '../../GlyphPreviewSvg';
import { FontStyleOption, RADICAL_FONT_OPTIONS } from '../../../utils/radicalExtractor';

export interface RadicalMobileRadicalsTabProps {
  isLight: boolean;
  leftSidebarTab: 'presets' | 'kanji_db' | 'custom';
  setLeftSidebarTab: (tab: 'presets' | 'kanji_db' | 'custom') => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  activeCategory: PartCategory;
  filteredPresets: StudioRadicalPresetItem[];
  parts: CustomPart[];
  selectedPartId: string;
  setSelectedPartId: (id: string) => void;
  handleLoadPreset: (item: StudioRadicalPresetItem) => void | Promise<void>;
  selectedRadicalDbId: string;
  setSelectedRadicalDbId: React.Dispatch<React.SetStateAction<string>>;
  handleCreateNewPart: (category?: PartCategory) => void;
  setWatermarkChar: (char: string) => void;
  setShowWatermark: (show: boolean) => void;
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  selectedFontStyle?: FontStyleOption;
  setSelectedFontStyle?: (style: FontStyleOption) => void;
  kanjiDbCategory: string;
  setKanjiDbCategory?: (cat: string) => void;
  kanjiDbSearch?: string;
  setKanjiDbSearch?: (search: string) => void;
  setActiveCategory?: (cat: PartCategory) => void;
  onBatchInsertRadicalEntry?: (radical: RadicalEntry) => void | Promise<void>;
  filteredDbEntries: RadicalEntry[];
  mobileDbLimit: number;
  setMobileDbLimit: React.Dispatch<React.SetStateAction<number>>;
  filteredCustomParts: CustomPart[];
}

export const RadicalMobileRadicalsTab: React.FC<RadicalMobileRadicalsTabProps> = ({
  isLight,
  leftSidebarTab,
  setLeftSidebarTab,
  searchQuery,
  setSearchQuery,
  activeCategory,
  filteredPresets,
  parts,
  selectedPartId,
  setSelectedPartId,
  handleLoadPreset,
  selectedRadicalDbId,
  setSelectedRadicalDbId,
  handleCreateNewPart,
  setWatermarkChar,
  setShowWatermark,
  notify,
  selectedFontStyle,
  setSelectedFontStyle,
  kanjiDbCategory,
  setKanjiDbCategory,
  kanjiDbSearch,
  setKanjiDbSearch,
  setActiveCategory,
  onBatchInsertRadicalEntry,
  filteredDbEntries,
  mobileDbLimit,
  setMobileDbLimit,
  filteredCustomParts,
}) => (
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
);
