import React from 'react';
import { FontProject, GlyphData } from '../../types';
import { getJisKuTenCode, getJisStandardInfo } from '../../data/jisKanjiSets';
import type { ThemeClasses } from '../../utils/theme';
import { GlyphPreviewSvg } from '../GlyphPreviewSvg';
import { resolveGlyphContoursForTools } from '../../utils/glyphCompletion';

interface JisProgressGlyphGridProps {
  themeClasses: ThemeClasses;
  project: FontProject;
  unitsPerEm: number;
  filteredCount: number;
  pagedList: string[];
  completedCharSet: Set<string>;
  needsReviewCharSet: Set<string>;
  glyphByChar: Map<string, GlyphData>;
  onJumpToChar: (char: string) => void;
}

export const JisProgressGlyphGrid: React.FC<JisProgressGlyphGridProps> = ({
  themeClasses,
  project,
  unitsPerEm,
  filteredCount,
  pagedList,
  completedCharSet,
  needsReviewCharSet,
  glyphByChar,
  onJumpToChar,
}) => {
  return (
    <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 sm:p-4">
      {filteredCount === 0 ? (
        <div className="h-48 flex flex-col items-center justify-center text-center">
          <p className={`text-sm ${themeClasses.textMuted}`}>該当する文字がありません</p>
        </div>
      ) : (
        <div className="grid grid-cols-5 sm:grid-cols-10 md:grid-cols-12 lg:grid-cols-15 xl:grid-cols-[repeat(18,minmax(0,1fr))] 2xl:grid-cols-[repeat(20,minmax(0,1fr))] gap-1.5">
          {pagedList.map((ch) => {
            const isCompleted = completedCharSet.has(ch);
            const needsReview = needsReviewCharSet.has(ch);
            const glyph = glyphByChar.get(ch);
            const previewContours =
              isCompleted && glyph
                ? resolveGlyphContoursForTools(
                    glyph,
                    project.metadata,
                    project.pixelFontSettings
                  )
                : [];
            const kuten = getJisKuTenCode(ch);
            const stdInfo = getJisStandardInfo(ch);
            const unicode = ch.codePointAt(0);
            const hexStr = unicode !== undefined ? unicode.toString(16).toUpperCase().padStart(4, '0') : '';

            return (
              <button
                key={ch}
                onClick={() => onJumpToChar(ch)}
                className={`p-1.5 sm:py-1.5 sm:px-1 rounded-lg border flex flex-col items-center justify-center transition-colors cursor-pointer group relative ${
                  needsReview
                    ? `${themeClasses.cardBg} border-amber-400 text-amber-800 dark:text-amber-300 hover:opacity-90`
                    : isCompleted
                    ? `${themeClasses.accentBadge} hover:opacity-90`
                    : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
                }`}
                title={`「${ch}」U+${hexStr}${
                  kuten ? ` (JIS区点 ${kuten.kuTenStr})` : stdInfo ? ` (${stdInfo.label})` : ''
                } - ${needsReview ? '要確認（低複雑度/未閉合）' : isCompleted ? '作成済み' : '未作成'}`}
              >
                {previewContours.length > 0 ? (
                  <div className="w-6 h-6 flex items-center justify-center mb-0.5">
                    <GlyphPreviewSvg
                      contours={previewContours}
                      unitsPerEm={unitsPerEm}
                      className="w-full h-full"
                    />
                  </div>
                ) : (
                  <span className="text-lg font-medium leading-tight mb-0.5">
                    {ch}
                  </span>
                )}
                <span className="text-[9px] font-mono tabular-nums leading-none opacity-65 truncate max-w-full">
                  {previewContours.length > 0 ? `${ch} ` : ''}
                  {kuten ? kuten.kuTenStr : hexStr ? `U+${hexStr}` : ''}
                </span>
                {isCompleted && (
                  <span
                    className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-xs ${
                      needsReview ? 'bg-amber-500' : 'bg-emerald-500'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
