import React, { useState, useMemo } from 'react';
import { Search } from 'lucide-react';
import { FONT_GLOSSARY, GLOSSARY_CATEGORIES } from './FontGlossaryData';
import { ThemeClasses, getThemeClasses } from '../../utils/theme';

interface GlossaryTabProps {
  isLight: boolean;
  themeClasses?: ThemeClasses;
}

export const GlossaryTab: React.FC<GlossaryTabProps> = ({ isLight, themeClasses }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const tc = themeClasses ?? getThemeClasses(isLight ? 'light' : 'dark');

  const filteredTerms = useMemo(() => {
    return FONT_GLOSSARY.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          item.term.toLowerCase().includes(q) ||
          (item.reading && item.reading.includes(q)) ||
          (item.english && item.english.toLowerCase().includes(q)) ||
          item.shortSummary.toLowerCase().includes(q) ||
          item.easyExplanation.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [selectedCategory, searchQuery]);

  const dividerClass = tc.border;
  const headingText = tc.textPrimary;
  const mutedText = tc.textMuted;
  const subtleText = tc.textMuted;

  return (
    <div className="space-y-5">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
        <h3 className={`text-sm font-bold ${headingText}`}>
          フォント用語辞典
        </h3>
        <p className={`text-xs leading-relaxed ${mutedText}`}>
          作字やフォント書き出しで使う主な用語の意味と、アプリ内の対応箇所をまとめています。
        </p>
      </div>

      {/* Visual Diagram: Anatomy of a Font Glyph */}
      <section className={`pt-4 border-t ${dividerClass} space-y-2.5`}>
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
          <h4 className={`text-xs font-bold ${headingText}`}>
            グリフ枠と余白の構造
          </h4>
          <p className={`text-xs ${subtleText}`}>
            1文字の領域（1000 × 1000 単位）は、左右余白・字面・送り幅・ベースラインで構成されます。
          </p>
        </div>

        <div
          className={`p-3 rounded-lg border grid grid-cols-1 lg:grid-cols-12 gap-4 items-center ${tc.subtoolbarBg} ${dividerClass}`}
        >
          <div
            className={`lg:col-span-5 w-full max-w-md mx-auto aspect-[2/1] relative border-2 border-dashed ${tc.accentBorder} flex items-center justify-center p-2 sm:p-3 ${tc.cardBg}`}
          >
            {/* Advance Width Indicator */}
            <div className={`absolute top-1.5 inset-x-2 flex items-center justify-between text-[10px] font-mono tabular-nums ${tc.accentText}`}>
              <span>X = 0</span>
              <span className="font-bold">送り幅 (Advance Width: 1000)</span>
              <span>X = 1000</span>
            </div>

            {/* Left Bearing */}
            <div className={`absolute left-0 inset-y-0 w-8 sm:w-12 bg-amber-500/10 border-r border-amber-500/40 flex items-center justify-center`}>
              <span className="text-[9px] font-medium text-amber-600 dark:text-amber-300 -rotate-90 whitespace-nowrap">
                左余白 (LSB)
              </span>
            </div>

            {/* Right Bearing */}
            <div className={`absolute right-0 inset-y-0 w-8 sm:w-12 bg-amber-500/10 border-l border-amber-500/40 flex items-center justify-center`}>
              <span className="text-[9px] font-medium text-amber-600 dark:text-amber-300 rotate-90 whitespace-nowrap">
                右余白 (RSB)
              </span>
            </div>

            {/* Inner Glyph Area */}
            <div className={`border ${tc.accentBorder} px-4 py-2 text-center flex flex-col items-center justify-center z-10 ${tc.subtoolbarBg}`}>
              <span className={`text-3xl sm:text-4xl font-serif font-bold ${headingText}`}>
                あ
              </span>
              <span className={`text-[10px] font-medium mt-1 ${tc.accentText}`}>
                字面（描画範囲）
              </span>
            </div>

            {/* Baseline indicator */}
            <div className={`absolute bottom-5 inset-x-0 border-b ${dividerClass} flex items-center justify-between px-2 text-[9px] font-mono ${subtleText}`}>
              <span>ベースライン (Y = 200)</span>
              <span>英数字の下端基準</span>
            </div>
          </div>

          <dl className={`lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-2.5 w-full pt-3 lg:pt-0 lg:pl-4 border-t lg:border-t-0 lg:border-l ${dividerClass} text-[11px]`}>
            <div className="space-y-0.5">
              <dt className={`font-bold ${headingText}`}>
                仮想ボディ（外枠）
              </dt>
              <dd className={mutedText}>
                1文字分の正方形の基準枠（1000 × 1000 単位）です。
              </dd>
            </div>
            <div className="space-y-0.5">
              <dt className={`font-bold ${headingText}`}>
                サイドベアリング（左右余白）
              </dt>
              <dd className={mutedText}>
                文字同士が接触しないよう左右に設ける間隔（LSB / RSB）です。
              </dd>
            </div>
            <div className="space-y-0.5">
              <dt className={`font-bold ${headingText}`}>
                ベースライン
              </dt>
              <dd className={mutedText}>
                欧文の大文字や数字の下端を揃える水平基準線です。
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Search & Category Filter */}
      <section className={`pt-4 border-t ${dividerClass} space-y-3`}>
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${subtleText}`} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="用語を検索（例: グリフ, 余白, ベジェ, OTF, 単純化）"
              className={`w-full pl-9 pr-3 py-2 sm:py-1.5 rounded-md border text-xs outline-none transition-colors focus:ring-1 focus:ring-current/30 ${tc.cardBg} ${tc.border} ${tc.textPrimary}`}
            />
          </div>
          <span className={`text-xs font-mono tabular-nums shrink-0 ${subtleText}`}>
            {filteredTerms.length} 件
          </span>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto pb-1 text-xs no-scrollbar">
          {GLOSSARY_CATEGORIES.map((cat) => {
            const isActive = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-2.5 py-1.5 min-h-[44px] sm:min-h-0 rounded-md font-medium shrink-0 whitespace-nowrap transition-colors cursor-pointer ${
                  isActive
                    ? tc.activeTool
                    : `${tc.subtoolbarBg} ${tc.textMuted} ${tc.activeToolHover}`
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        {/* Terms List */}
        {filteredTerms.length > 0 ? (
          <div className={`grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-4 pt-3 border-t ${dividerClass}`}>
            {filteredTerms.map((t) => (
              <article key={t.id} className={`pb-3 border-b ${dividerClass} space-y-1`}>
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <h5 className={`text-xs font-bold ${headingText}`}>
                    {t.term}
                  </h5>
                  {t.reading && (
                    <span className={`text-[11px] ${subtleText}`}>{t.reading}</span>
                  )}
                  {t.english && (
                    <span className={`text-[11px] font-mono ${subtleText}`}>/ {t.english}</span>
                  )}
                </div>

                <p className={`text-xs font-semibold ${headingText}`}>
                  {t.shortSummary}
                </p>

                <p className={`text-xs leading-relaxed ${mutedText}`}>
                  {t.easyExplanation}
                </p>

                {t.appFeatureTip && (
                  <p className={`text-[11px] leading-relaxed pt-0.5 ${tc.accentText}`}>
                    操作箇所: {t.appFeatureTip}
                  </p>
                )}
              </article>
            ))}
          </div>
        ) : (
          <p className={`py-8 text-center text-xs ${subtleText}`}>
            条件に一致する用語はありません。
          </p>
        )}
      </section>
    </div>
  );
};
