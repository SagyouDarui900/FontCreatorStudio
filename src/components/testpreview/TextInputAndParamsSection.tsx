import React from 'react';
import {
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
} from 'lucide-react';
import { SAMPLE_PRESETS } from './SamplePresets';
import { TestPreviewState } from './hooks/useTestPreviewState';

interface TextInputAndParamsSectionProps {
  state: TestPreviewState;
}

export const TextInputAndParamsSection: React.FC<TextInputAndParamsSectionProps> = ({ state }) => {
  const {
    testText,
    setTestText,
    writingMode,
    setWritingMode,
    fontSize,
    setFontSize,
    lineHeight,
    setLineHeight,
    letterSpacing,
    setLetterSpacing,
    textAlign,
    setTextAlign,
    isLight,
  } = state;

  return (
    <>
      {/* 1. Text Input & Presets */}
      <div className="p-3 sm:p-3.5 border-b border-inherit">
        <div className="flex items-center justify-between mb-1.5">
          <label className={`text-xs font-bold flex items-center space-x-1 ${isLight ? 'text-emerald-950' : 'text-emerald-200'}`}>
            <span>テスト文章</span>
          </label>
          <div className="flex items-center space-x-2">
            <span className={`text-[10px] font-mono ${isLight ? 'text-stone-500' : 'text-emerald-500'}`}>
              {testText.length} 文字
            </span>
            {testText && (
              <button
                type="button"
                onClick={() => setTestText('')}
                className="text-[10px] text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 underline cursor-pointer"
                title="テスト文章をすべて消去"
              >
                消去
              </button>
            )}
          </div>
        </div>

        {/* Preset Quick Horizontal Chips */}
        <div className="flex items-center space-x-1 overflow-x-auto no-scrollbar pb-1 mb-2">
          {SAMPLE_PRESETS.map((preset, idx) => (
            <button
              key={idx}
              type="button"
              title={preset.name}
              onClick={() => {
                setTestText(preset.text);
                setWritingMode(preset.mode);
              }}
              className={`px-2 py-1 rounded text-[10.5px] font-medium shrink-0 border transition-colors whitespace-nowrap cursor-pointer ${
                testText === preset.text
                  ? isLight
                    ? 'bg-emerald-700 text-white border-emerald-800 font-bold'
                    : 'bg-emerald-500 text-stone-950 border-emerald-400 font-bold'
                  : isLight
                  ? 'bg-white border-stone-200 text-stone-600 hover:bg-emerald-50'
                  : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-300 hover:bg-[var(--fcs-surface-hover)]'
              }`}
            >
              {preset.name.replace(/【.*?】/, '').split(' ')[0] || preset.name}
            </button>
          ))}
        </div>

        {/* Preset Quick Select Dropdown */}
        <div className="mb-2">
          <select
            aria-label="例文プリセット"
            onChange={(e) => {
              const idx = Number(e.target.value);
              if (!isNaN(idx) && SAMPLE_PRESETS[idx]) {
                setTestText(SAMPLE_PRESETS[idx].text);
                setWritingMode(SAMPLE_PRESETS[idx].mode);
              }
            }}
            value={SAMPLE_PRESETS.findIndex((p) => p.text === testText)}
            className={`w-full text-xs p-2 rounded-lg border ${
              isLight
                ? 'bg-white border-[var(--fcs-border)] text-stone-700'
                : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-200'
            }`}
          >
            <option value={-1}>-- 例文プリセットを選択 --</option>
            {SAMPLE_PRESETS.map((preset, idx) => (
              <option key={idx} value={idx}>
                {preset.name}
              </option>
            ))}
          </select>
        </div>

        <textarea
          rows={3}
          aria-label="テスト文章"
          value={testText}
          onChange={(e) => setTestText(e.target.value)}
          placeholder="ここにテストしたい文章を入力..."
          className={`w-full border rounded-lg p-2.5 text-xs focus:outline-none select-text transition-colors leading-relaxed ${
            isLight
              ? 'bg-white border-[var(--fcs-border)] text-stone-800 focus:border-emerald-700'
              : 'bg-[var(--fcs-surface)] border-[var(--fcs-border-strong)] text-emerald-100 focus:border-emerald-500'
          }`}
        />
      </div>

      {/* 2. Typesetting Parameters */}
      <div className="p-3 sm:p-3.5 border-b border-inherit flex flex-col space-y-3">
        <div className={`text-xs font-bold flex items-center space-x-1 ${isLight ? 'text-emerald-950' : 'text-emerald-200'}`}>
          <span>組版パラメータ</span>
        </div>

        {/* Writing Mode (横組み / 縦組み) */}
        <div>
          <span className={`block text-[11px] font-semibold mb-1 ${isLight ? 'text-stone-600' : 'text-emerald-300'}`}>
            組方向:
          </span>
          <div
            className={`grid grid-cols-2 p-0.5 rounded-lg border ${
              isLight ? 'bg-[var(--fcs-surface-subtle)] border-[var(--fcs-border)]' : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)]'
            }`}
          >
            <button
              type="button"
              aria-pressed={writingMode === 'horizontal'}
              onClick={() => setWritingMode('horizontal')}
              className={`py-1.5 rounded-md text-xs font-bold transition-colors text-center ${
                writingMode === 'horizontal'
                  ? isLight
                    ? 'bg-emerald-800 text-white'
                    : 'bg-emerald-500 text-stone-950'
                  : isLight
                  ? 'text-stone-600 hover:text-stone-900'
                  : 'text-emerald-400 hover:text-emerald-200'
              }`}
            >
              横組み (横書き)
            </button>
            <button
              type="button"
              aria-pressed={writingMode === 'vertical'}
              onClick={() => setWritingMode('vertical')}
              className={`py-1.5 rounded-md text-xs font-bold transition-colors text-center ${
                writingMode === 'vertical'
                  ? isLight
                    ? 'bg-emerald-800 text-white'
                    : 'bg-emerald-500 text-stone-950'
                  : isLight
                  ? 'text-stone-600 hover:text-stone-900'
                  : 'text-emerald-400 hover:text-emerald-200'
              }`}
            >
              縦組み (縦書き)
            </button>
          </div>
        </div>

        {/* Font Size */}
        <div>
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className={isLight ? 'text-stone-600' : 'text-emerald-400'}>サイズ:</span>
            <span className={`font-mono font-bold ${isLight ? 'text-emerald-950' : 'text-emerald-300'}`}>
              {fontSize} px
            </span>
          </div>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              aria-label="サイズを2px縮小"
              onClick={() => setFontSize((prev) => Math.max(12, prev - 2))}
              className="h-7 w-7 rounded border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs font-bold hover:bg-emerald-100 dark:hover:bg-emerald-950 shrink-0 inline-flex items-center justify-center"
            >
              -
            </button>
            <input
              type="range"
              min={12}
              max={96}
              aria-label="文字サイズ"
              value={fontSize}
              onChange={(e) => setFontSize(Number(e.target.value))}
              className="flex-1 accent-emerald-600 h-3 touch-none"
            />
            <button
              type="button"
              aria-label="サイズを2px拡大"
              onClick={() => setFontSize((prev) => Math.min(96, prev + 2))}
              className="h-7 w-7 rounded border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs font-bold hover:bg-emerald-100 dark:hover:bg-emerald-950 shrink-0 inline-flex items-center justify-center"
            >
              +
            </button>
          </div>
        </div>

        {/* Line Height */}
        <div>
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className={isLight ? 'text-stone-600' : 'text-emerald-400'}>行送り:</span>
            <span className={`font-mono font-bold ${isLight ? 'text-emerald-950' : 'text-emerald-300'}`}>
              {lineHeight.toFixed(1)}
            </span>
          </div>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              aria-label="行送りを0.1縮小"
              onClick={() => setLineHeight((prev) => Math.max(1.0, Math.round((prev - 0.1) * 10) / 10))}
              className="h-7 w-7 rounded border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs font-bold hover:bg-emerald-100 dark:hover:bg-emerald-950 shrink-0 inline-flex items-center justify-center"
            >
              -
            </button>
            <input
              type="range"
              min={1.0}
              max={3.5}
              step={0.1}
              aria-label="行送り"
              value={lineHeight}
              onChange={(e) => setLineHeight(Number(e.target.value))}
              className="flex-1 accent-emerald-600 h-3 touch-none"
            />
            <button
              type="button"
              aria-label="行送りを0.1拡大"
              onClick={() => setLineHeight((prev) => Math.min(3.5, Math.round((prev + 0.1) * 10) / 10))}
              className="h-7 w-7 rounded border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs font-bold hover:bg-emerald-100 dark:hover:bg-emerald-950 shrink-0 inline-flex items-center justify-center"
            >
              +
            </button>
          </div>
        </div>

        {/* Letter Spacing */}
        <div>
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className={isLight ? 'text-stone-600' : 'text-emerald-400'}>字間:</span>
            <span className={`font-mono font-bold ${isLight ? 'text-emerald-950' : 'text-emerald-300'}`}>
              {letterSpacing >= 0 ? `+${letterSpacing.toFixed(2)}` : letterSpacing.toFixed(2)} em
            </span>
          </div>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              aria-label="字間を0.02em詰める"
              onClick={() => setLetterSpacing((prev) => Math.max(-0.1, Math.round((prev - 0.02) * 100) / 100))}
              className="h-7 w-7 rounded border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs font-bold hover:bg-emerald-100 dark:hover:bg-emerald-950 shrink-0 inline-flex items-center justify-center"
            >
              -
            </button>
            <input
              type="range"
              min={-0.1}
              max={0.8}
              step={0.02}
              aria-label="字間 (em)"
              value={letterSpacing}
              onChange={(e) => setLetterSpacing(Number(e.target.value))}
              className="flex-1 accent-emerald-600 h-3 touch-none"
            />
            <button
              type="button"
              aria-label="字間を0.02em広げる"
              onClick={() => setLetterSpacing((prev) => Math.min(0.8, Math.round((prev + 0.02) * 100) / 100))}
              className="h-7 w-7 rounded border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-xs font-bold hover:bg-emerald-100 dark:hover:bg-emerald-950 shrink-0 inline-flex items-center justify-center"
            >
              +
            </button>
          </div>
        </div>

        {/* Text Align */}
        <div>
          <span className={`block text-[11px] font-semibold mb-1 ${isLight ? 'text-stone-600' : 'text-emerald-300'}`}>
            配置・揃え:
          </span>
          <div
            className={`grid grid-cols-4 p-0.5 rounded-lg border ${
              isLight ? 'bg-[var(--fcs-surface-subtle)] border-[var(--fcs-border)]' : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)]'
            }`}
          >
            <button
              type="button"
              aria-label="左揃え / 天揃え"
              aria-pressed={textAlign === 'left'}
              onClick={() => setTextAlign('left')}
              title="左揃え / 天揃え"
              className={`p-1.5 rounded-md flex justify-center transition-colors ${
                textAlign === 'left'
                  ? isLight
                    ? 'bg-emerald-800 text-white'
                    : 'bg-emerald-500 text-stone-950 font-bold'
                  : isLight
                  ? 'text-stone-600 hover:text-stone-900'
                  : 'text-emerald-400 hover:text-emerald-200'
              }`}
            >
              <AlignLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="中央揃え"
              aria-pressed={textAlign === 'center'}
              onClick={() => setTextAlign('center')}
              title="中央揃え"
              className={`p-1.5 rounded-md flex justify-center transition-colors ${
                textAlign === 'center'
                  ? isLight
                    ? 'bg-emerald-800 text-white'
                    : 'bg-emerald-500 text-stone-950 font-bold'
                  : isLight
                  ? 'text-stone-600 hover:text-stone-900'
                  : 'text-emerald-400 hover:text-emerald-200'
              }`}
            >
              <AlignCenter className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="右揃え / 地揃え"
              aria-pressed={textAlign === 'right'}
              onClick={() => setTextAlign('right')}
              title="右揃え / 地揃え"
              className={`p-1.5 rounded-md flex justify-center transition-colors ${
                textAlign === 'right'
                  ? isLight
                    ? 'bg-emerald-800 text-white'
                    : 'bg-emerald-500 text-stone-950 font-bold'
                  : isLight
                  ? 'text-stone-600 hover:text-stone-900'
                  : 'text-emerald-400 hover:text-emerald-200'
              }`}
            >
              <AlignRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="均等割り付け"
              aria-pressed={textAlign === 'justify'}
              onClick={() => setTextAlign('justify')}
              title="均等割り付け"
              className={`p-1.5 rounded-md flex justify-center transition-colors ${
                textAlign === 'justify'
                  ? isLight
                    ? 'bg-emerald-800 text-white'
                    : 'bg-emerald-500 text-stone-950 font-bold'
                  : isLight
                  ? 'text-stone-600 hover:text-stone-900'
                  : 'text-emerald-400 hover:text-emerald-200'
              }`}
            >
              <AlignJustify className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
