import React from 'react';
import { Sparkles, Check, X } from 'lucide-react';
import { ThemeClasses } from '../../../utils/theme';

interface SimplifyPreviewBarProps {
  isOpen: boolean;
  tolerance: number;
  onChangeTolerance: (val: number) => void;
  originalNodeCount: number;
  simplifiedNodeCount: number;
  targetContourCount: number;
  onApply: () => void;
  onCancel: () => void;
  themeClasses: ThemeClasses;
  showRulers?: boolean;
}

export const SimplifyPreviewBar: React.FC<SimplifyPreviewBarProps> = ({
  isOpen,
  tolerance,
  onChangeTolerance,
  originalNodeCount,
  simplifiedNodeCount,
  targetContourCount,
  onApply,
  onCancel,
  themeClasses,
  showRulers = true,
}) => {
  if (!isOpen) return null;

  const reduced = Math.max(0, originalNodeCount - simplifiedNodeCount);
  const pct = originalNodeCount > 0 ? Math.round((reduced / originalNodeCount) * 100) : 0;

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className={`absolute ${
        showRulers ? 'top-9' : 'top-2'
      } left-1/2 -translate-x-1/2 z-30 flex flex-wrap items-center gap-2.5 px-3 py-2 rounded-xl border shadow-xl select-none max-w-[calc(100vw-1rem)] ${themeClasses.modalBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
    >
      <div className="flex items-center gap-1.5 shrink-0">
        <Sparkles className={`w-3.5 h-3.5 ${themeClasses.accentText}`} />
        <span className="text-xs font-bold whitespace-nowrap">パス単純化</span>
        <span className={`text-[11px] font-mono tabular-nums ${themeClasses.textMuted} whitespace-nowrap`}>
          {targetContourCount}輪郭
        </span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <span className={`text-[11px] font-semibold ${themeClasses.textMuted} whitespace-nowrap`}>
          許容誤差
        </span>
        <input
          type="range"
          min={0.5}
          max={25}
          step={0.5}
          value={tolerance}
          onChange={(e) => onChangeTolerance(Number(e.target.value))}
          aria-label="単純化の許容誤差"
          className="w-28 sm:w-36 accent-emerald-500 cursor-pointer h-1.5"
        />
        <span className="text-xs font-mono tabular-nums font-bold w-10 text-right">
          {tolerance.toFixed(1)}
        </span>
      </div>

      <div className={`text-xs font-mono tabular-nums whitespace-nowrap flex items-center gap-1 ${themeClasses.textPrimary}`}>
        <span className={themeClasses.textMuted}>{originalNodeCount}</span>
        <span>→</span>
        <span className={`font-bold ${themeClasses.accentText}`}>{simplifiedNodeCount}</span>
        <span className={`text-[11px] ${themeClasses.textMuted}`}>(-{pct}%)</span>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={onApply}
          disabled={reduced === 0}
          className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${themeClasses.accentBtn}`}
        >
          <Check className="w-3.5 h-3.5" />
          <span>適用</span>
        </button>
        <button
          type="button"
          onClick={onCancel}
          className={`px-2 py-1 rounded-lg border text-xs font-semibold flex items-center gap-1 whitespace-nowrap cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
        >
          <X className="w-3.5 h-3.5" />
          <span>取消</span>
        </button>
      </div>
    </div>
  );
};
