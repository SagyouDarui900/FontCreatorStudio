import React from 'react';
import {
  FolderOpen,
  Search,
  Download,
  Plus,
  Scissors,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { PartCategory } from '../../../types';
import { CATEGORY_TABS } from '../types';
import { RADICAL_FONT_OPTIONS, FontStyleOption } from '../../../utils/radicalExtractor';
import { KANJI_RADICAL_CATEGORIES } from '../../../data/kanjiRadicalDatabase';

export interface RadicalSidebarControlsProps {
  leftSidebarTab: 'presets' | 'kanji_db' | 'custom';
  setLeftSidebarTab: (tab: 'presets' | 'kanji_db' | 'custom') => void;
  isLight: boolean;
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
  onSetWatermarkChar: (char: string) => void;
  setShowWatermark: (show: boolean) => void;
  selectedChar: string;
  onCreateNewPart: (category?: PartCategory) => void;
  onExtractFromCurrentGlyph: () => void;
  onOpenExtractModal: () => void;
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  isImportingAll: boolean;
  presetCountsByCategory: Map<PartCategory, number>;
  partCountsByCategory: Map<PartCategory, number>;
}

export const RadicalSidebarControls: React.FC<RadicalSidebarControlsProps> = ({
  leftSidebarTab,
  setLeftSidebarTab,
  isLight,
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
  onSetWatermarkChar,
  setShowWatermark,
  selectedChar,
  onCreateNewPart,
  onExtractFromCurrentGlyph,
  onOpenExtractModal,
  notify,
  isImportingAll,
  presetCountsByCategory,
  partCountsByCategory,
}) => {
  return (
    <>
      {/* Main Triple-Tab Switcher: Presets vs Kanji Database vs My Custom Parts */}
      <div className="p-1 border-b bg-stone-50/50 dark:bg-[var(--fcs-surface-inset)] shrink-0 border-stone-200/60 dark:border-stone-800/60">
        <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-md bg-stone-200/70 dark:bg-[var(--fcs-surface-card)]">
          <button
            type="button"
            onClick={() => setLeftSidebarTab('presets')}
            className={`py-1.5 px-1 rounded-md text-[11px] font-bold flex items-center justify-center space-x-1 transition-colors ${
              leftSidebarTab === 'presets'
                ? isLight
                  ? 'bg-[var(--fcs-surface-card)] text-emerald-950 ring-1 ring-emerald-700/20'
                  : 'bg-[var(--fcs-surface-hover)] text-emerald-200 ring-1 ring-emerald-400/20'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
            }`}
          >
            <span className="truncate">標準部首</span>
          </button>

          <button
            type="button"
            onClick={() => setLeftSidebarTab('kanji_db')}
            className={`py-1.5 px-1 rounded-md text-[11px] font-bold flex items-center justify-center space-x-1 transition-colors ${
              leftSidebarTab === 'kanji_db'
                ? isLight
                  ? 'bg-[var(--fcs-surface-card)] text-emerald-950 ring-1 ring-emerald-700/20'
                  : 'bg-[var(--fcs-surface-hover)] text-emerald-200 ring-1 ring-emerald-400/20'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
            }`}
            title="部首に紐づく常用・JIS漢字一覧データベース"
          >
            <span className="truncate">部首別漢字</span>
          </button>

          <button
            type="button"
            onClick={() => setLeftSidebarTab('custom')}
            className={`py-1.5 px-1 rounded-md text-[11px] font-bold flex items-center justify-center space-x-1 transition-colors ${
              leftSidebarTab === 'custom'
                ? isLight
                  ? 'bg-[var(--fcs-surface-card)] text-emerald-950 ring-1 ring-emerald-700/20'
                  : 'bg-[var(--fcs-surface-hover)] text-emerald-200 ring-1 ring-emerald-400/20'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
            }`}
          >
            <span className="truncate">マイパーツ</span>
          </button>
        </div>
      </div>

      {/* Top Action Controls for current tab */}
      <div className="p-2 border-b space-y-1.5 shrink-0 border-inherit">
        {leftSidebarTab === 'custom' ? (
          <div className="space-y-1.5">
            <div className="grid grid-cols-2 gap-1">
              <button
                onClick={() => onCreateNewPart(activeCategory)}
                className={`py-1.5 px-2 rounded-md font-bold text-xs flex items-center justify-center space-x-1 transition-colors ${
                  isLight
                    ? 'bg-emerald-800 text-white hover:bg-emerald-900'
                    : 'bg-emerald-600 text-white hover:bg-emerald-500'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>新規パーツ</span>
              </button>
              <button
                onClick={onExtractFromCurrentGlyph}
                className={`py-1.5 px-2 rounded-md font-bold text-[11px] flex items-center justify-center space-x-1 border transition-colors ${
                  isLight
                    ? 'bg-emerald-50/80 border-emerald-300 text-emerald-900 hover:bg-emerald-100'
                    : 'bg-[var(--fcs-surface-active)] border-emerald-800 text-emerald-300 hover:bg-[var(--fcs-surface-hover)]'
                }`}
                title={`現在編集中文字「${selectedChar}」の輪郭をパーツとして取り込みます`}
              >
                <Scissors className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>「{selectedChar}」取込</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1">
              <button
                onClick={() => onOpenExtractModal()}
                className={`py-1 px-2 rounded-md text-[11px] font-semibold flex items-center justify-center space-x-1 border transition-colors ${
                  isLight
                    ? 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-stone-700 hover:bg-emerald-50'
                    : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-stone-300 hover:bg-[var(--fcs-surface-hover)]'
                }`}
              >
                <FolderOpen className="w-3 h-3 text-stone-500" />
                <span>全文字から抽出</span>
              </button>
              <button
                onClick={() => onUpgradeDefaultParts(selectedFontStyle)}
                className={`py-1 px-2 rounded-md text-[11px] font-semibold flex items-center justify-center space-x-1 border transition-colors ${
                  isLight
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900 hover:bg-emerald-100'
                    : 'bg-[var(--fcs-surface-card)] border-emerald-700 text-emerald-300 hover:bg-[var(--fcs-surface-hover)]'
                }`}
                title="初期部首パーツを高精度ベクターに刷新・更新します"
              >
                <RefreshCw className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                <span>初期部首を高品質化</span>
              </button>
            </div>
          </div>
        ) : leftSidebarTab === 'kanji_db' ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold text-emerald-900 dark:text-emerald-300 flex items-center space-x-1">
                <span>部首別 漢字データベース</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  onSetWatermarkChar(selectedChar);
                  setShowWatermark(true);
                  notify(`下絵ガイドを「${selectedChar}」にリセットしました`, 'info');
                }}
                className="text-[10.5px] text-emerald-700 dark:text-emerald-400 hover:underline"
                title="下絵を現在編集中文字に戻す"
              >
                下絵「{selectedChar}」に戻す
              </button>
            </div>

            {/* Search Bar for Kanji DB */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-stone-400" />
              <input
                type="text"
                placeholder="部首名・読み・漢字で検索 (例: さんずい, 海, 艹)..."
                value={kanjiDbSearch}
                onChange={(e) => setKanjiDbSearch(e.target.value)}
                className={`w-full pl-8 pr-3 py-1.5 rounded-md text-xs border outline-hidden transition-colors ${
                  isLight
                    ? 'bg-[var(--fcs-surface)] border-[var(--fcs-border-strong)] focus:border-emerald-700'
                    : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)] focus:border-emerald-500 text-emerald-100'
                }`}
              />
            </div>
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="text-[11px] text-stone-500 dark:text-stone-400 flex items-center justify-between">
              <div className="flex items-center space-x-1.5">
                <span className="font-semibold">フォントスタイル選択</span>
                <button
                  type="button"
                  onClick={() => onOpenBundledFontsModal()}
                  className="inline-flex items-center gap-0.5 text-[10px] text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  <ShieldCheck className="w-3 h-3" />
                  <span>OFL</span>
                </button>
              </div>
              <button
                onClick={onImportDefaultRadicals}
                disabled={isImportingAll}
                className="text-emerald-700 dark:text-emerald-400 font-bold hover:underline text-[11px] disabled:opacity-50 flex items-center space-x-1"
              >
                <Download className="w-3 h-3" />
                <span>{isImportingAll ? '取込中…' : '全部首を一括取込'}</span>
              </button>
            </div>

            {/* Font Style Selector Pills */}
            <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg border text-center text-xs font-semibold bg-stone-100/70 dark:bg-[var(--fcs-surface-inset)] border-stone-200 dark:border-[var(--fcs-border)]">
              {RADICAL_FONT_OPTIONS.map((style) => (
                <button
                  key={style.id}
                  onClick={() => setSelectedFontStyle(style)}
                  className={`py-1 px-1.5 rounded-md transition-colors text-[11px] flex items-center justify-center space-x-1 ${
                    selectedFontStyle.id === style.id
                      ? isLight
                        ? 'bg-[var(--fcs-surface-card)] text-emerald-900 font-bold'
                        : 'bg-[var(--fcs-surface-active)] text-emerald-300 font-bold'
                      : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                  }`}
                >
                  <span style={{ fontFamily: style.fontFamily }}>{style.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Search Bar for presets or custom parts */}
        {leftSidebarTab !== 'kanji_db' && (
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-stone-400" />
            <input
              type="text"
              placeholder={
                leftSidebarTab === 'presets'
                  ? '部首名・文字で検索（例: さんずい, 木, 艹）...'
                  : 'パーツ名で検索...'
              }
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={`w-full pl-8 pr-3 py-1.5 rounded-md text-xs border outline-hidden transition-colors ${
                isLight
                  ? 'bg-[var(--fcs-surface)] border-[var(--fcs-border-strong)] focus:border-emerald-700'
                  : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)] focus:border-emerald-500 text-emerald-100'
              }`}
            />
          </div>
        )}
      </div>

      {/* Category Filter Pills */}
      <div
        className={`p-1 border-b flex space-x-1 overflow-x-auto custom-scrollbar touch-scroll-x min-w-0 text-[11px] shrink-0 ${
          isLight
            ? 'bg-[var(--fcs-surface)] border-[var(--fcs-border)]'
            : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)]'
        }`}
      >
        {leftSidebarTab === 'kanji_db'
          ? KANJI_RADICAL_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                onClick={() => setKanjiDbCategory(cat.id)}
                className={`px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 text-[10px] transition-colors ${
                  kanjiDbCategory === cat.id
                    ? isLight
                      ? 'bg-emerald-800 text-white font-bold'
                      : 'bg-emerald-600 text-white font-bold'
                    : isLight
                    ? 'bg-[var(--fcs-surface-card)] text-stone-700 hover:bg-emerald-100'
                    : 'bg-[var(--fcs-surface-card)] text-stone-300 hover:bg-[var(--fcs-surface-hover)]'
                }`}
              >
                {cat.label}
              </button>
            ))
          : CATEGORY_TABS.map((cat) => {
              const count =
                leftSidebarTab === 'presets'
                  ? presetCountsByCategory.get(cat.id) ?? 0
                  : partCountsByCategory.get(cat.id) ?? 0;
              return (
                <button
                  key={cat.id}
                  onClick={() => setActiveCategory(cat.id)}
                  className={`px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 text-[10px] transition-colors flex items-center space-x-1 ${
                    activeCategory === cat.id
                      ? isLight
                        ? 'bg-emerald-800 text-white font-bold'
                        : 'bg-emerald-600 text-white font-bold'
                      : isLight
                      ? 'bg-[var(--fcs-surface-card)] text-stone-700 hover:bg-emerald-100'
                      : 'bg-[var(--fcs-surface-card)] text-stone-300 hover:bg-[var(--fcs-surface-hover)]'
                  }`}
                >
                  <span>{cat.label}</span>
                  <span
                    className={`px-1 rounded-full text-[9px] font-mono ${
                      activeCategory === cat.id
                        ? 'bg-white/20 text-white'
                        : isLight
                        ? 'bg-stone-100 text-stone-600'
                        : 'bg-[var(--fcs-surface-hover)] text-emerald-300'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
      </div>
    </>
  );
};
