import React, { useEffect, useMemo, useState } from 'react';
import { Layers, Search, X } from 'lucide-react';
import { GlyphPreviewSvg } from '../GlyphPreviewSvg';
import { PathContour, GlyphData } from '../../types';
import { RadicalsDensity } from './types';

const INITIAL_GLYPH_LIMIT = 60;

interface FromGlyphTabProps {
  isLight: boolean;
  availableGlyphs: GlyphData[];
  gridDensity?: RadicalsDensity;
  unitsPerEm?: number;
  onInsertWithPlacement: (
    contours: PathContour[],
    partName?: string,
    defaultCategory?: string,
    linkMeta?: { sourceType: 'customPart' | 'glyph'; sourceId: string }
  ) => void;
}

export const FromGlyphTab: React.FC<FromGlyphTabProps> = React.memo(({
  isLight,
  availableGlyphs,
  gridDensity = 'medium',
  unitsPerEm,
  onInsertWithPlacement,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [displayLimit, setDisplayLimit] = useState(INITIAL_GLYPH_LIMIT);

  useEffect(() => {
    setDisplayLimit(INITIAL_GLYPH_LIMIT);
  }, [searchQuery]);

  const filteredGlyphs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return availableGlyphs;
    return availableGlyphs.filter((g) => {
      const hex = g.unicode.toString(16).toLowerCase();
      return (
        g.char.toLowerCase().includes(q) ||
        (g.name && g.name.toLowerCase().includes(q)) ||
        hex.includes(q) ||
        `u+${hex}`.includes(q)
      );
    });
  }, [availableGlyphs, searchQuery]);

  const visibleGlyphs = useMemo(
    () => filteredGlyphs.slice(0, displayLimit),
    [filteredGlyphs, displayLimit]
  );

  return (
    <div className="flex-1 flex flex-col min-h-0 p-3 space-y-2">
      <div className="text-[11px] leading-relaxed text-stone-600 dark:text-stone-300 shrink-0">
        プロジェクト内で作成済みの別の文字を選択し、現在のグリフに偏や旁として合体できます。
      </div>

      {availableGlyphs.length > 0 && (
        <div className="space-y-1 shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-stone-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="文字・名前・Unicodeで検索 (例: 木, U+6728)..."
              aria-label="作成済み文字を検索"
              className={`w-full pl-8 pr-7 py-1.5 rounded-md border text-xs ${
                isLight
                  ? 'bg-white border-stone-300 text-stone-800 focus:border-emerald-600'
                  : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-emerald-100 focus:border-emerald-500'
              }`}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="検索をクリア"
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-stone-400 hover:text-stone-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="text-[10px] text-stone-500 dark:text-stone-400 tabular-nums px-0.5">
            表示 {visibleGlyphs.length} / {filteredGlyphs.length} 文字
            {filteredGlyphs.length !== availableGlyphs.length ? `（全 ${availableGlyphs.length} 文字）` : ''}
          </div>
        </div>
      )}

      {availableGlyphs.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-stone-500 space-y-2">
          <Layers className="w-8 h-8 opacity-40 text-emerald-600" />
          <p className="text-xs">まだ作成済みの文字がありません。</p>
          <p className="text-[10px]">文字を作図するとここに合成候補として現れます。</p>
        </div>
      ) : filteredGlyphs.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center p-6 text-stone-500 space-y-2">
          <Search className="w-7 h-7 opacity-40 text-emerald-600" />
          <p className="text-xs">一致する文字が見つかりません。</p>
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 underline cursor-pointer"
          >
            検索を解除
          </button>
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1 pb-28 sm:pb-8 space-y-2">
          <div
            className="grid gap-2 content-start"
            style={{
              gridTemplateColumns: `repeat(auto-fill, minmax(${
                gridDensity === 'large' ? 82 : gridDensity === 'compact' ? 56 : 66
              }px, 1fr))`,
            }}
          >
            {visibleGlyphs.map((glyph) => {
              return (
                <button
                  key={glyph.unicode}
                  type="button"
                  onClick={() =>
                    onInsertWithPlacement(glyph.contours, glyph.char, undefined, {
                      sourceType: 'glyph',
                      sourceId: String(glyph.unicode),
                    })
                  }
                  className={`min-w-0 overflow-hidden flex flex-col items-center p-1.5 rounded-md border group transition-colors cursor-pointer ${
                    isLight
                      ? 'bg-white border-[var(--fcs-border)] hover:border-emerald-700 hover:bg-emerald-50 shadow-xs'
                      : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] hover:border-emerald-500 hover:bg-[var(--fcs-surface-hover)]'
                  }`}
                  title={`文字「${glyph.char}」の輪郭を取り込む`}
                >
                  <div
                    className={`${
                      gridDensity === 'large'
                        ? 'w-12 h-12'
                        : gridDensity === 'compact'
                        ? 'w-8 h-8'
                        : 'w-10 h-10'
                    } flex items-center justify-center overflow-hidden`}
                  >
                    <GlyphPreviewSvg
                      contours={glyph.contours}
                      unitsPerEm={unitsPerEm}
                      fill={isLight ? '#1f2937' : '#ecfdf5'}
                      className="w-full h-full"
                    />
                  </div>
                  <span className="text-xs font-bold mt-1 text-emerald-950 dark:text-emerald-200 truncate w-full text-center leading-tight">
                    {glyph.char}
                  </span>
                </button>
              );
            })}
          </div>
          {filteredGlyphs.length > displayLimit && (
            <button
              type="button"
              onClick={() => setDisplayLimit((prev) => prev + INITIAL_GLYPH_LIMIT)}
              className={`w-full py-2 px-3 rounded-md border text-xs font-semibold transition-colors cursor-pointer ${
                isLight
                  ? 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-emerald-50 hover:border-emerald-300'
                  : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-stone-300 hover:bg-[var(--fcs-surface-hover)] hover:border-emerald-700'
              }`}
            >
              さらに表示（残り {filteredGlyphs.length - displayLimit} 文字）
            </button>
          )}
        </div>
      )}
    </div>
  );
});
FromGlyphTab.displayName = 'FromGlyphTab';
