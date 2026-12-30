import React from 'react';
import { Edit3 } from 'lucide-react';
import type { ThemeClasses } from '../../utils/theme';
import type { StripGlyphLayout } from './MetricsNumericalTable';

export interface MetricsInlineContextToolbarProps {
  activeLayout: StripGlyphLayout;
  upm: number;
  themeClasses: ThemeClasses;
  applyGlyphTranslate: (unicode: number, dx: number, dy: number, recordHistory: boolean) => void;
  applyGlyphScale: (unicode: number, scaleFactor: number) => void;
  applyGlyphWeightNudge: (unicode: number, delta: number) => void;
  onSelectGlyphForEdit?: (unicode: number) => void;
  onClose: () => void;
}

export const MetricsInlineContextToolbar: React.FC<MetricsInlineContextToolbarProps> = ({
  activeLayout,
  upm,
  themeClasses,
  applyGlyphTranslate,
  applyGlyphScale,
  applyGlyphWeightNudge,
  onSelectGlyphForEdit,
  onClose,
}) => (
  <div className={`px-3 py-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2.5 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="font-bold whitespace-nowrap">
        並置調整「{activeLayout.char}」
      </span>
      <div className="flex items-center gap-1">
        <span className={`text-[11px] ${themeClasses.textMuted}`}>位置</span>
        <button
          type="button"
          onClick={() => applyGlyphTranslate(activeLayout.unicode, -10, 0, true)}
          className={`px-2 py-1 rounded border text-[11px] font-mono cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
          title="左へ10単位移動"
        >
          ←
        </button>
        <button
          type="button"
          onClick={() => applyGlyphTranslate(activeLayout.unicode, 10, 0, true)}
          className={`px-2 py-1 rounded border text-[11px] font-mono cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
          title="右へ10単位移動"
        >
          →
        </button>
        <button
          type="button"
          onClick={() => applyGlyphTranslate(activeLayout.unicode, 0, -10, true)}
          className={`px-2 py-1 rounded border text-[11px] font-mono cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
          title="上へ10単位移動"
        >
          ↑
        </button>
        <button
          type="button"
          onClick={() => applyGlyphTranslate(activeLayout.unicode, 0, 10, true)}
          className={`px-2 py-1 rounded border text-[11px] font-mono cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
          title="下へ10単位移動"
        >
          ↓
        </button>
      </div>
      <div className="flex items-center gap-1">
        <span className={`text-[11px] ${themeClasses.textMuted}`}>拡大縮小</span>
        <button
          type="button"
          onClick={() => applyGlyphScale(activeLayout.unicode, 0.96)}
          className={`px-2 py-1 rounded border text-[11px] font-mono cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
        >
          -4%
        </button>
        <button
          type="button"
          onClick={() => applyGlyphScale(activeLayout.unicode, 1.04)}
          className={`px-2 py-1 rounded border text-[11px] font-mono cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
        >
          +4%
        </button>
      </div>
      <div className="flex items-center gap-1">
        <span className={`text-[11px] ${themeClasses.textMuted}`}>太さ</span>
        <button
          type="button"
          onClick={() => applyGlyphWeightNudge(activeLayout.unicode, -Math.max(4, Math.round(upm * 0.008)))}
          className={`px-2 py-1 rounded border text-[11px] font-mono cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
        >
          細く
        </button>
        <button
          type="button"
          onClick={() => applyGlyphWeightNudge(activeLayout.unicode, Math.max(4, Math.round(upm * 0.008)))}
          className={`px-2 py-1 rounded border text-[11px] font-mono cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
        >
          太く
        </button>
      </div>
    </div>
    {onSelectGlyphForEdit && (
      <button
        type="button"
        onClick={() => {
          onSelectGlyphForEdit(activeLayout.unicode);
          onClose();
        }}
        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${themeClasses.accentBtn}`}
      >
        <Edit3 className="w-3.5 h-3.5 shrink-0" />
        <span>キャンバスで編集</span>
      </button>
    )}
  </div>
);
