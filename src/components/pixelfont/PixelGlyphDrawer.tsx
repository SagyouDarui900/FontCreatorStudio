import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { PIXEL_STUDIO_CATEGORIES } from './constants';

interface PixelGlyphDrawerProps {
  displayedGlyphList: { unicode: number; char: string; hasData: boolean }[];
  currentUnicode: number;
  glyphSearchQuery: string;
  setGlyphSearchQuery: (q: string) => void;
  activeCategory: string;
  setActiveCategory: (cat: string) => void;
  onSelectGlyphItem: (unicode: number) => void;
  isLight: boolean;
  isMobile?: boolean;
}

const PIXEL_DRAWER_PAGE_SIZE = 150;

export const PixelGlyphDrawer: React.FC<PixelGlyphDrawerProps> = React.memo(({
  displayedGlyphList,
  currentUnicode,
  glyphSearchQuery,
  setGlyphSearchQuery,
  activeCategory,
  setActiveCategory,
  onSelectGlyphItem,
  isLight,
  isMobile = false,
}) => {
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [activeCategory, glyphSearchQuery]);

  const totalPages = Math.max(1, Math.ceil(displayedGlyphList.length / PIXEL_DRAWER_PAGE_SIZE));
  const validPage = Math.max(1, Math.min(page, totalPages));

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  const pagedGlyphList = useMemo(() => {
    if (displayedGlyphList.length <= PIXEL_DRAWER_PAGE_SIZE) {
      return displayedGlyphList;
    }
    const start = (validPage - 1) * PIXEL_DRAWER_PAGE_SIZE;
    return displayedGlyphList.slice(start, start + PIXEL_DRAWER_PAGE_SIZE);
  }, [displayedGlyphList, validPage]);

  if (isMobile) {
    return (
      <div
        className={`flex md:hidden flex-1 overflow-hidden flex-col ${
          isLight ? 'bg-stone-50 text-stone-900' : 'bg-[var(--fcs-surface-inset)] text-emerald-100'
        }`}
      >
        {/* Glyph Search Bar */}
        <div className="p-2 border-b border-stone-300 dark:border-stone-800">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={glyphSearchQuery}
              onChange={(e) => setGlyphSearchQuery(e.target.value)}
              placeholder="文字またはUnicode検索 (例: あ, A, 3042)"
              className="w-full pl-9 pr-8 py-2 text-sm border border-stone-300 dark:border-stone-700 bg-white dark:bg-[var(--fcs-surface-inset)] focus:outline-hidden focus:border-emerald-500 rounded-none"
            />
            {glyphSearchQuery && (
              <button
                onClick={() => setGlyphSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Category Filter Horizontal Scroll */}
        <div className="px-2 py-1.5 border-b border-stone-300 dark:border-stone-800 flex overflow-x-auto no-scrollbar gap-1.5 text-xs shrink-0">
          {PIXEL_STUDIO_CATEGORIES.map((c) => (
            <button
              key={c.id}
              onClick={() => setActiveCategory(c.id)}
              className={`px-2.5 py-1 min-h-[32px] border text-xs font-bold shrink-0 transition-colors cursor-pointer ${
                activeCategory === c.id
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : isLight
                  ? 'bg-white border-stone-300 text-stone-700'
                  : 'bg-[var(--fcs-surface)] border-stone-800 text-stone-300'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        {/* Glyph Cards Grid with Generous Touch Targets */}
        <div className="flex-1 overflow-y-auto p-2">
          <div className="grid grid-cols-5 sm:grid-cols-6 gap-2">
            {pagedGlyphList.map((item) => {
              const isSelected = item.unicode === currentUnicode;
              return (
                <button
                  key={item.unicode}
                  onClick={() => onSelectGlyphItem(item.unicode)}
                  className={`aspect-square min-h-[52px] flex flex-col items-center justify-center border relative transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-600 text-white border-emerald-400 font-extrabold shadow-md'
                      : isLight
                      ? 'bg-white border-stone-300 text-stone-800 hover:bg-stone-100'
                      : 'bg-[var(--fcs-surface-inset)] border-stone-800 text-emerald-100 hover:bg-[var(--fcs-surface-hover)]'
                  }`}
                >
                  <span className="text-xl font-bold leading-none select-none">
                    {item.char}
                  </span>
                  <span className="text-[9px] font-mono opacity-60 mt-0.5">
                    {item.unicode.toString(16).toUpperCase()}
                  </span>
                  {item.hasData && (
                    <div
                      className={`w-2 h-2 rounded-full absolute top-1 right-1 ${
                        isSelected ? 'bg-white' : 'bg-emerald-500'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {displayedGlyphList.length === 0 && (
            <div className="text-center py-12 text-stone-400 text-sm">
              一致する文字がありません
            </div>
          )}
        </div>

        {totalPages > 1 && (
          <div className="px-2 py-1.5 border-t border-stone-300 dark:border-stone-800 flex items-center justify-between text-xs shrink-0">
            <button
              type="button"
              disabled={validPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1 border border-stone-300 dark:border-stone-700 disabled:opacity-30 flex items-center gap-1 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>前へ</span>
            </button>
            <span className="font-mono font-bold">
              {validPage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={validPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-2.5 py-1 border border-stone-300 dark:border-stone-700 disabled:opacity-30 flex items-center gap-1 cursor-pointer"
            >
              <span>次へ</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`hidden md:flex w-52 lg:w-60 xl:w-64 border-r-2 flex-col shrink-0 z-20 overflow-hidden ${
        isLight ? 'bg-stone-50 border-stone-300' : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border-strong)]'
      }`}
    >
      {/* Glyph Search Bar */}
      <div className="p-2 border-b border-stone-300 dark:border-stone-800">
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400" />
          <input
            type="text"
            value={glyphSearchQuery}
            onChange={(e) => setGlyphSearchQuery(e.target.value)}
            placeholder="文字またはUnicode検索 (例: あ, A, 3042)"
            className="w-full pl-8 pr-2 py-1 text-xs border border-stone-300 dark:border-stone-700 bg-white dark:bg-[var(--fcs-surface-inset)] focus:outline-hidden focus:border-emerald-500 rounded-none"
          />
          {glyphSearchQuery && (
            <button
              onClick={() => setGlyphSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="px-2 py-1.5 border-b border-stone-300 dark:border-stone-800 flex flex-wrap gap-1 text-[10.5px]">
        {PIXEL_STUDIO_CATEGORIES.map((c) => (
          <button
            key={c.id}
            onClick={() => setActiveCategory(c.id)}
            className={`px-1.5 py-0.5 border text-[10.5px] font-bold transition-colors cursor-pointer ${
              activeCategory === c.id
                ? 'bg-emerald-600 text-white border-emerald-600'
                : isLight
                ? 'bg-white border-stone-200 text-stone-700 hover:bg-stone-100'
                : 'bg-[var(--fcs-surface)] border-stone-800 text-stone-300 hover:bg-[var(--fcs-surface-hover)]'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {/* Glyph Cards Grid */}
      <div className="flex-1 overflow-y-auto p-2">
        <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5">
          {pagedGlyphList.map((item) => {
            const isSelected = item.unicode === currentUnicode;
            return (
              <button
                key={item.unicode}
                onClick={() => onSelectGlyphItem(item.unicode)}
                className={`aspect-square flex flex-col items-center justify-center border relative transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-emerald-600 text-white border-emerald-400 font-extrabold'
                    : isLight
                    ? 'bg-white border-stone-300 text-stone-800 hover:bg-stone-100 hover:border-emerald-500'
                    : 'bg-[var(--fcs-surface-inset)] border-stone-800 text-emerald-100 hover:bg-[var(--fcs-surface-hover)] hover:border-emerald-600'
                }`}
                title={`U+${item.unicode.toString(16).toUpperCase().padStart(4, '0')} (${item.char})`}
              >
                <span className="text-base sm:text-lg leading-none font-bold select-none">
                  {item.char}
                </span>
                {item.hasData && (
                  <div
                    className={`w-1.5 h-1.5 rounded-full absolute bottom-0.5 right-0.5 ${
                      isSelected ? 'bg-white' : 'bg-emerald-500'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {displayedGlyphList.length === 0 && (
          <div className="text-center py-8 text-stone-400 text-xs">
            一致する文字がありません
          </div>
        )}
      </div>

      {/* Pagination when list exceeds page size */}
      {totalPages > 1 && (
        <div className="px-2 py-1 border-t border-stone-300 dark:border-stone-800 flex items-center justify-between text-[10.5px] shrink-0">
          <button
            type="button"
            disabled={validPage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="px-1.5 py-0.5 border border-stone-300 dark:border-stone-700 disabled:opacity-30 cursor-pointer"
          >
            前へ
          </button>
          <span className="font-mono font-bold">
            {validPage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={validPage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="px-1.5 py-0.5 border border-stone-300 dark:border-stone-700 disabled:opacity-30 cursor-pointer"
          >
            次へ
          </button>
        </div>
      )}

      {/* Bottom Summary */}
      <div className="p-2 border-t border-stone-300 dark:border-stone-800 text-[10.5px] flex items-center justify-between opacity-70">
        <span>{displayedGlyphList.length} 文字表示</span>
        <span className="font-mono">U+{currentUnicode.toString(16).toUpperCase()}</span>
      </div>
    </div>
  );
});
PixelGlyphDrawer.displayName = 'PixelGlyphDrawer';
