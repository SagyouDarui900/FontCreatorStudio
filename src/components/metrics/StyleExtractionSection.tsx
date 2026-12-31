import React from 'react';
import { Sparkles, Check } from 'lucide-react';
import { GlyphData, ThemeClasses } from '../../types';
import {
  analyzeProjectWritingStyle,
  ExtractedFontStyleProfile,
} from '../../utils/font/styleProfiler';

export interface StyleExtractionSectionProps {
  projectGlyphs: Record<number, GlyphData>;
  upm: number;
  themeClasses: ThemeClasses;
  extractedStyle: ExtractedFontStyleProfile | null;
  setExtractedStyle: (profile: ExtractedFontStyleProfile | null) => void;
  onApplyExtractedStyle?: (profile: ExtractedFontStyleProfile) => void;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const StyleExtractionSection: React.FC<StyleExtractionSectionProps> = ({
  projectGlyphs,
  upm,
  themeClasses,
  extractedStyle,
  setExtractedStyle,
  onApplyExtractedStyle,
  onShowToast,
}) => {
  return (
    <div className={`rounded-xl border p-2.5 space-y-2 ${themeClasses.cardBg} ${themeClasses.border}`}>
      <div className="flex items-center justify-between gap-2">
        <span className={`text-xs font-bold ${themeClasses.textPrimary}`}>
          標準スタイル自動学習
        </span>
      </div>
      <button
        type="button"
        onClick={() => {
          const profile = analyzeProjectWritingStyle(projectGlyphs, upm);
          if (!profile) {
            onShowToast?.('解析できる作字済みグリフがまだありません', 'warning');
            setExtractedStyle(null);
            return;
          }
          setExtractedStyle(profile);
        }}
        className={`w-full py-1.5 px-2.5 rounded-lg border text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
      >
        <Sparkles className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
        <span>作字済みから標準スタイルを抽出</span>
      </button>

      {extractedStyle && (
        <div className={`p-2 rounded-lg border text-[11px] space-y-1.5 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
          <div className={`font-mono tabular-nums space-y-0.5 ${themeClasses.textPrimary}`}>
            <div>
              平均線幅: <strong>約 {extractedStyle.avgStrokeWidthPx}px</strong>
            </div>
            <div className={themeClasses.textMuted}>
              {extractedStyle.kanaFaceRatioPct !== null && (
                <span>かな字面: {extractedStyle.kanaFaceRatioPct}% · </span>
              )}
              {extractedStyle.kanjiFaceRatioPct !== null && (
                <span>漢字字面: {extractedStyle.kanjiFaceRatioPct}% · </span>
              )}
              <span>全体字面: {extractedStyle.overallFaceRatioPct}%</span>
            </div>
            <div className={`text-[10px] ${themeClasses.textMuted}`}>
              解析対象: {extractedStyle.analyzedGlyphCount}字 · 黒み率 {extractedStyle.avgInkDensityPct}%
            </div>
          </div>
          {onApplyExtractedStyle && (
            <button
              type="button"
              onClick={() => onApplyExtractedStyle(extractedStyle)}
              className={`w-full py-1.5 px-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${themeClasses.accentBtn}`}
            >
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>ペン太さ・ガイド枠に反映</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
