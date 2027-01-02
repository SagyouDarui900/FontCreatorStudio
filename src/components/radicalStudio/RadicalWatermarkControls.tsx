import React from 'react';
import { BookOpen, ChevronDown, Minus, Plus, X } from 'lucide-react';
import { CustomPart } from '../../types';
import { ThemeClasses, getThemeClasses } from '../../utils/theme';

interface RadicalWatermarkPickerPopoverProps {
  isLight: boolean;
  themeClasses?: ThemeClasses;
  activePart: CustomPart | null;
  relatedKanjiList: string[];
  watermarkChar: string;
  setWatermarkChar: (char: string) => void;
  setShowWatermark: (show: boolean) => void;
  watermarkOpacity: number;
  setWatermarkOpacity: (op: number) => void;
  watermarkScale: number;
  setWatermarkScale: React.Dispatch<React.SetStateAction<number>>;
  setShowWatermarkPicker: (show: boolean) => void;
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  containerClassName: string;
}

export const RadicalWatermarkPickerPopover: React.FC<RadicalWatermarkPickerPopoverProps> = ({
  isLight,
  themeClasses,
  activePart,
  relatedKanjiList,
  watermarkChar,
  setWatermarkChar,
  setShowWatermark,
  watermarkOpacity,
  setWatermarkOpacity,
  watermarkScale,
  setWatermarkScale,
  setShowWatermarkPicker,
  notify,
  containerClassName,
}) => {
  const tc = themeClasses ?? getThemeClasses(isLight ? 'light' : 'dark');

  return (
    <div
      className={`${containerClassName} ${tc.accentBorder} ${tc.textPrimary} ${
        isLight ? 'bg-[var(--fcs-surface-card)]' : 'bg-[var(--fcs-surface)]'
      }`}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className={`flex items-center justify-between border-b pb-1.5 ${tc.border}`}>
        <span className={`text-xs font-bold flex items-center space-x-1 ${tc.accentText}`}>
          <BookOpen className={`w-3.5 h-3.5 ${tc.accentText}`} />
          <span>参照下絵（透かし漢字）の調整</span>
        </span>
        <button
          type="button"
          onClick={() => setShowWatermarkPicker(false)}
          className={`${tc.textMuted} hover:opacity-100 opacity-80 p-0.5 rounded`}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div>
        <label className={`text-[10.5px] font-bold block mb-1 ${tc.textMuted}`}>
          「{activePart?.name || '部首'}」を主部首とする漢字から選択:
        </label>
        <div className={`flex flex-wrap gap-1 max-h-28 overflow-y-auto p-1.5 rounded-lg border ${tc.border} ${isLight ? 'bg-stone-50' : 'bg-[var(--fcs-surface-inset)]'}`}>
          {relatedKanjiList.map((kanji, idx) => (
            <button
              type="button"
              key={`wm_kanji_${kanji}_${idx}`}
              onClick={() => {
                setWatermarkChar(kanji);
                setShowWatermark(true);
                notify(`下絵ガイドを「${kanji}」に設定しました`, 'info');
              }}
              className={`w-7 h-7 rounded-md font-bold text-xs flex items-center justify-center transition-colors ${
                watermarkChar === kanji
                  ? tc.activeTool
                  : `bg-[var(--fcs-surface-card)] border ${tc.border} ${tc.textPrimary} ${tc.activeToolHover}`
              }`}
              title={`「${kanji}」を下絵文字に設定`}
            >
              {kanji}
            </button>
          ))}
        </div>
      </div>

      <div className={`grid grid-cols-2 gap-2 pt-1 border-t ${tc.border} text-[11px]`}>
        <div>
          <label className={`block text-[10px] font-bold mb-0.5 ${tc.textMuted}`}>
            下絵不透明度: <span className="font-mono tabular-nums">{Math.round(watermarkOpacity * 100)}%</span>
          </label>
          <input
            type="range"
            min={0.05}
            max={0.6}
            step={0.05}
            value={watermarkOpacity}
            onChange={(e) => setWatermarkOpacity(parseFloat(e.target.value))}
            className="w-full accent-emerald-600 h-1.5 cursor-pointer"
          />
        </div>
        <div>
          <label className={`block text-[10px] font-bold mb-0.5 ${tc.textMuted}`}>
            倍率: <span className="font-mono tabular-nums">{Math.round(watermarkScale * 100)}%</span>
          </label>
          <div className="flex items-center space-x-1">
            <button
              type="button"
              onClick={() => setWatermarkScale((s) => Math.max(0.5, Number((s - 0.1).toFixed(1))))}
              className={`px-1.5 py-0.5 rounded border text-[10px] font-bold bg-[var(--fcs-surface-card)] ${tc.border} ${tc.textPrimary} ${tc.activeToolHover}`}
              title="倍率縮小 (-10%)"
            >
              <Minus className="w-2.5 h-2.5" />
            </button>
            <span className="font-mono tabular-nums text-[11px] px-1 text-center font-bold min-w-[34px]">
              {Math.round(watermarkScale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setWatermarkScale((s) => Math.min(1.8, Number((s + 0.1).toFixed(1))))}
              className={`px-1.5 py-0.5 rounded border text-[10px] font-bold bg-[var(--fcs-surface-card)] ${tc.border} ${tc.textPrimary} ${tc.activeToolHover}`}
              title="倍率拡大 (+10%)"
            >
              <Plus className="w-2.5 h-2.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface RadicalWatermarkToolbarGroupProps {
  isLight: boolean;
  themeClasses?: ThemeClasses;
  showWatermark: boolean;
  setShowWatermark: (show: boolean) => void;
  watermarkChar: string;
  setWatermarkChar: (char: string) => void;
  selectedChar: string;
  watermarkOpacity: number;
  setWatermarkOpacity: (op: number) => void;
  showWatermarkPicker: boolean;
  setShowWatermarkPicker: (show: boolean) => void;
  relatedKanjiList: string[];
  watermarkScale: number;
  setWatermarkScale: React.Dispatch<React.SetStateAction<number>>;
  notify: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  activePart: CustomPart | null;
}

export const RadicalWatermarkToolbarGroup: React.FC<RadicalWatermarkToolbarGroupProps> = ({
  isLight,
  themeClasses,
  showWatermark,
  setShowWatermark,
  watermarkChar,
  setWatermarkChar,
  selectedChar,
  watermarkOpacity,
  setWatermarkOpacity,
  showWatermarkPicker,
  setShowWatermarkPicker,
  relatedKanjiList,
  watermarkScale,
  setWatermarkScale,
  notify,
  activePart,
}) => {
  const tc = themeClasses ?? getThemeClasses(isLight ? 'light' : 'dark');

  return (
    <div className="relative flex items-center space-x-1 shrink-0">
      <button
        onClick={() => setShowWatermark(!showWatermark)}
        className={`p-1 px-2 rounded text-[11px] font-bold border transition-colors shrink-0 flex items-center space-x-1 ${
          showWatermark
            ? tc.accentBadge
            : `bg-[var(--fcs-surface-card)] ${tc.border} ${tc.textMuted} ${tc.activeToolHover}`
        }`}
        title={showWatermark ? '下絵ガイドを非表示にする' : '下絵ガイド（背景透かし文字）を表示する'}
      >
        <BookOpen className={`w-3 h-3 ${tc.accentText}`} />
        <span>下絵: {showWatermark ? `「${watermarkChar || selectedChar}」` : 'OFF'}</span>
        {showWatermark && (
          <span className="font-mono text-[10px] opacity-75 tabular-nums">
            {Math.round(watermarkOpacity * 100)}%
          </span>
        )}
      </button>
      {showWatermark && (
        <>
          <input
            type="text"
            maxLength={1}
            value={watermarkChar || ''}
            onChange={(e) => setWatermarkChar(e.target.value.slice(-1) || selectedChar)}
            className={`w-6 h-6 text-center text-xs font-bold rounded border outline-hidden transition-colors bg-[var(--fcs-surface-card)] ${tc.accentBorder} ${tc.textPrimary}`}
            title="透かし表示する参照文字を直接入力（例: 休）"
          />
          <button
            onClick={() => setShowWatermarkPicker(!showWatermarkPicker)}
            className={`px-1.5 py-0.5 rounded text-[11px] font-semibold border transition-colors flex items-center space-x-0.5 ${
              showWatermarkPicker
                ? `${tc.activeTool} ${tc.accentBorder}`
                : `bg-[var(--fcs-surface-card)] ${tc.border} ${tc.textPrimary} ${tc.activeToolHover}`
            }`}
            title="この部首が含まれる漢字を選んで下絵に設定・濃さスケール調整"
          >
            <span>調整</span>
            <ChevronDown className="w-3 h-3" />
          </button>

          {/* Floating Watermark Related Kanji Picker Panel */}
          {showWatermarkPicker && (
            <RadicalWatermarkPickerPopover
              isLight={isLight}
              themeClasses={tc}
              activePart={activePart}
              relatedKanjiList={relatedKanjiList}
              watermarkChar={watermarkChar}
              setWatermarkChar={setWatermarkChar}
              setShowWatermark={setShowWatermark}
              watermarkOpacity={watermarkOpacity}
              setWatermarkOpacity={setWatermarkOpacity}
              watermarkScale={watermarkScale}
              setWatermarkScale={setWatermarkScale}
              setShowWatermarkPicker={setShowWatermarkPicker}
              notify={notify}
              containerClassName="absolute top-full right-0 mt-1.5 z-40 p-3 rounded-xl border w-72 sm:w-80 space-y-2.5 max-sm:hidden"
            />
          )}
        </>
      )}
    </div>
  );
};
