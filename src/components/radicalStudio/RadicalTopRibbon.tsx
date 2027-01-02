import React from 'react';
import { ArrowRight, Scissors } from 'lucide-react';
import { CustomPart, RadicalPlacement } from '../../types';
import { ThemeClasses, getThemeClasses } from '../../utils/theme';

export interface RadicalTopRibbonProps {
  isLight: boolean;
  themeClasses?: ThemeClasses;
  selectedChar: string;
  activePart: CustomPart | null;
  handleQuickInsertPlacement: (placement: RadicalPlacement, closeAfter?: boolean) => void;
  handleExtractFromCurrentGlyph: () => void;
}

export const RadicalTopRibbon: React.FC<RadicalTopRibbonProps> = React.memo(({
  isLight,
  themeClasses,
  selectedChar,
  activePart,
  handleQuickInsertPlacement,
  handleExtractFromCurrentGlyph,
}) => {
  const tc = themeClasses ?? getThemeClasses(isLight ? 'light' : 'dark');
  const isPartDisabled = !activePart || (activePart.contours?.length ?? 0) === 0;
  const placementBtnClass = `px-2 py-1 rounded text-xs font-bold flex items-center space-x-1 transition-colors active:scale-95 disabled:opacity-40 bg-[var(--fcs-surface-card)] border ${tc.border} ${tc.textPrimary} ${tc.activeToolHover}`;

  return (
    <div
      className={`px-3 py-1.5 border-b flex items-center justify-between gap-2 shrink-0 overflow-x-auto no-scrollbar z-20 max-sm:flex-wrap ${tc.border} ${tc.textPrimary} ${
        isLight ? 'bg-[var(--fcs-surface-card)]' : 'bg-[var(--fcs-surface)]'
      }`}
    >
      {/* Placement Insertion Buttons */}
      <div className="flex items-center space-x-1 shrink-0">
        <span className={`text-[11px] font-bold shrink-0 mr-1 hidden sm:inline ${tc.textMuted}`}>
          文字「{selectedChar}」へ即時挿入:
        </span>
        <button
          onClick={() => handleQuickInsertPlacement('hen')}
          disabled={isPartDisabled}
          className={placementBtnClass}
          title="偏（左側・幅46%）の枠に合わせて文字に挿入"
        >
          <span>偏 (左)</span>
        </button>
        <button
          onClick={() => handleQuickInsertPlacement('tsukuri')}
          disabled={isPartDisabled}
          className={placementBtnClass}
          title="旁（右側・幅46%）の枠に合わせて文字に挿入"
        >
          <span>旁 (右)</span>
        </button>
        <button
          onClick={() => handleQuickInsertPlacement('kanmuri')}
          disabled={isPartDisabled}
          className={placementBtnClass}
          title="冠（上側・高さ36%）の枠に合わせて文字に挿入"
        >
          <span>冠 (上)</span>
        </button>
        <button
          onClick={() => handleQuickInsertPlacement('ashi')}
          disabled={isPartDisabled}
          className={placementBtnClass}
          title="脚（下側・高さ36%）の枠に合わせて文字に挿入"
        >
          <span>脚 (下)</span>
        </button>
        <button
          onClick={() => handleQuickInsertPlacement('original')}
          disabled={isPartDisabled}
          className={`px-2 py-1 rounded text-xs font-bold flex items-center space-x-1 transition-colors active:scale-95 disabled:opacity-40 ${tc.accentBtn}`}
          title="原寸位置のまま現在の文字に挿入"
        >
          <ArrowRight className="w-3 h-3" />
          <span>そのまま挿入</span>
        </button>
      </div>

      {/* Fast Extract from Current Glyph */}
      <div className="flex items-center space-x-1.5 shrink-0">
        <button
          onClick={handleExtractFromCurrentGlyph}
          className={`px-2.5 py-1 rounded-md text-xs font-bold flex items-center space-x-1.5 border transition-colors active:scale-95 shadow-2xs bg-[var(--fcs-surface-card)] ${tc.accentBorder} ${tc.accentText} ${tc.activeToolHover}`}
          title={`現在編集中の文字「${selectedChar}」の描画輪郭を作字パーツとして取り込みます`}
        >
          <Scissors className={`w-3.5 h-3.5 ${tc.accentText}`} />
          <span>「{selectedChar}」輪郭を取込</span>
        </button>
      </div>
    </div>
  );
});
RadicalTopRibbon.displayName = 'RadicalTopRibbon';
