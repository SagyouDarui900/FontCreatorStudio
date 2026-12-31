import React from 'react';
import { BookOpen, ChevronDown, Minus, Plus, X } from 'lucide-react';
import { CustomPart } from '../../types';

interface RadicalWatermarkPickerPopoverProps {
  isLight: boolean;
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
}) => (
  <div
    className={`${containerClassName} ${
      isLight
        ? 'bg-[var(--fcs-surface-card)] border-emerald-300 text-stone-800 '
        : 'bg-[var(--fcs-surface)] border-emerald-700 text-emerald-100 '
    }`}
    onPointerDown={(e) => e.stopPropagation()}
  >
    <div className="flex items-center justify-between border-b pb-1.5 border-stone-200 dark:border-stone-800">
      <span className="text-xs font-bold flex items-center space-x-1 text-emerald-800 dark:text-emerald-300">
        <BookOpen className="w-3.5 h-3.5 text-emerald-600" />
        <span>参照下絵（透かし漢字）の調整</span>
      </span>
      <button
        type="button"
        onClick={() => setShowWatermarkPicker(false)}
        className="text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 p-0.5 rounded"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>

    <div>
      <label className="text-[10.5px] font-bold block mb-1 text-stone-600 dark:text-stone-300">
        「{activePart?.name || '部首'}」を主部首とする漢字から選択:
      </label>
      <div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto p-1.5 rounded-lg border bg-stone-50 dark:bg-[var(--fcs-surface-inset)] border-stone-200 dark:border-stone-800">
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
                ? 'bg-emerald-700 text-white ring-1 ring-emerald-400 font-extrabold'
                : isLight
                ? 'bg-[var(--fcs-surface-card)] border border-stone-200 text-stone-800 hover:border-emerald-400'
                : 'bg-[var(--fcs-surface-card)] border border-stone-800 text-stone-200 hover:border-emerald-600'
            }`}
            title={`「${kanji}」を下絵文字に設定`}
          >
            {kanji}
          </button>
        ))}
      </div>
    </div>

    <div className="grid grid-cols-2 gap-2 pt-1 border-t border-stone-200 dark:border-stone-800 text-[11px]">
      <div>
        <label className="block text-[10px] font-bold text-stone-500 dark:text-stone-400 mb-0.5">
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
        <label className="block text-[10px] font-bold text-stone-500 dark:text-stone-400 mb-0.5">
          倍率: <span className="font-mono tabular-nums">{Math.round(watermarkScale * 100)}%</span>
        </label>
        <div className="flex items-center space-x-1">
          <button
            type="button"
            onClick={() => setWatermarkScale((s) => Math.max(0.5, Number((s - 0.1).toFixed(1))))}
            className="px-1.5 py-0.5 rounded border text-[10px] font-bold bg-stone-100 dark:bg-[var(--fcs-surface-card)] hover:bg-emerald-100 dark:hover:bg-[var(--fcs-surface-hover)]"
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
            className="px-1.5 py-0.5 rounded border text-[10px] font-bold bg-stone-100 dark:bg-[var(--fcs-surface-card)] hover:bg-emerald-100 dark:hover:bg-[var(--fcs-surface-hover)]"
            title="倍率拡大 (+10%)"
          >
            <Plus className="w-2.5 h-2.5" />
          </button>
        </div>
      </div>
    </div>
  </div>
);

interface RadicalWatermarkToolbarGroupProps {
  isLight: boolean;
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
}) => (
  <div className="relative flex items-center space-x-1 shrink-0">
    <button
      onClick={() => setShowWatermark(!showWatermark)}
      className={`p-1 px-2 rounded text-[11px] font-bold border transition-colors shrink-0 flex items-center space-x-1 ${
        showWatermark
          ? isLight
            ? 'bg-emerald-100 border-emerald-400 text-emerald-950'
            : 'bg-emerald-950/80 border-emerald-600 text-emerald-200'
          : isLight
          ? 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-stone-500 hover:bg-stone-50'
          : 'bg-[var(--fcs-surface-card)] border-[var(--fcs-border)] text-stone-400 hover:bg-[var(--fcs-surface-hover)]'
      }`}
      title={showWatermark ? '下絵ガイドを非表示にする' : '下絵ガイド（背景透かし文字）を表示する'}
    >
      <BookOpen className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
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
          className={`w-6 h-6 text-center text-xs font-bold rounded border outline-hidden transition-colors ${
            isLight
              ? 'bg-[var(--fcs-surface-card)] border-emerald-300 text-emerald-950 focus:border-emerald-600 focus:ring-1 focus:ring-emerald-500'
              : 'bg-[var(--fcs-surface)] border-emerald-700 text-emerald-100 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-400'
          }`}
          title="透かし表示する参照文字を直接入力（例: 休）"
        />
        <button
          onClick={() => setShowWatermarkPicker(!showWatermarkPicker)}
          className={`px-1.5 py-0.5 rounded text-[11px] font-semibold border transition-colors flex items-center space-x-0.5 ${
            showWatermarkPicker
              ? 'bg-emerald-600 text-white border-emerald-600'
              : isLight
              ? 'bg-[var(--fcs-surface-card)] border-stone-300 text-stone-700 hover:bg-emerald-50'
              : 'bg-[var(--fcs-surface-card)] border-emerald-800 text-emerald-200 hover:bg-[var(--fcs-surface-hover)]'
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
