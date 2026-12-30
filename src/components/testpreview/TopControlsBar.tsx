import React from 'react';
import { AlignLeft, AlignCenter, AlignRight, AlignJustify } from 'lucide-react';
import { SAMPLE_PRESETS } from './SamplePresets';
import { TestPreviewState } from './hooks/useTestPreviewState';
import { MIXED_LATIN_FONT_PRESETS } from './rubyAndMixedUtils';

interface TopControlsBarProps {
  state: TestPreviewState;
}

export const TopControlsBar: React.FC<TopControlsBarProps> = ({ state }) => {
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
    useTsume,
    setUseTsume,
    showSpaceMarkers,
    setShowSpaceMarkers,
    showGenkoGrid,
    setShowGenkoGrid,
    showCharBoxes,
    setShowCharBoxes,
    showNotebookGuides,
    setShowNotebookGuides,
    autoBalanceMargins,
    setAutoBalanceMargins,
    fontScaleMultiplier,
    setFontScaleMultiplier,
    isWaterfall,
    setIsWaterfall,
    isPixelProject,
    isShapedText,
    setIsShapedText,
    showRuby,
    setShowRuby,
    rubyScale,
    setRubyScale,
    enableMixedFont,
    setEnableMixedFont,
    mixedLatinFontFamily,
    setMixedLatinFontFamily,
    mixedLatinScale,
    setMixedLatinScale,
    mixedLatinBaselineOffset,
    setMixedLatinBaselineOffset,
    isTopControlsCollapsed,
    setIsTopControlsCollapsed,
    isLight,
  } = state;

  if (isTopControlsCollapsed) {
    return (
      <div
        className={`px-4 py-2 border-b flex items-center justify-between shrink-0 text-xs ${
          isLight ? 'bg-white border-[var(--fcs-border)]' : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)]'
        }`}
      >
        <div className="flex items-center space-x-4">
          <span className={`text-[11px] font-bold ${isLight ? 'text-emerald-950' : 'text-emerald-200'}`}>
            {writingMode === 'vertical' ? '縦組み' : '横組み'} ({fontSize}px)
          </span>
          <div className="flex items-center space-x-1.5">
            <span className="text-[11px] text-stone-500">サイズ:</span>
            <input
              type="range"
              min={12}
              max={96}
              aria-label="文字サイズ"
              value={fontSize}
              onChange={(e) => setFontSize(Number(e.target.value))}
              className="w-20 accent-emerald-600"
            />
          </div>
        </div>

        <div className="flex items-center space-x-2">
          <span className={`text-[11px] max-sm:hidden ${isLight ? 'text-stone-500' : 'text-emerald-400'}`}>
            （プレビュー拡大表示中）
          </span>
          <button
            type="button"
            onClick={() => setIsTopControlsCollapsed(false)}
            className="px-2 py-1 rounded border text-xs font-semibold bg-emerald-700 text-white cursor-pointer"
          >
            設定を展開
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {/* Presets selection */}
      <div
        className={`px-3 py-1.5 border-b flex items-center space-x-1.5 overflow-x-auto text-xs shrink-0 ${
          isLight ? 'bg-[var(--fcs-surface-subtle)] border-[var(--fcs-border)]' : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)]'
        }`}
      >
        <span className={`text-[11px] font-semibold shrink-0 ${isLight ? 'text-stone-500' : 'text-emerald-400'}`}>
          例文:
        </span>
        {SAMPLE_PRESETS.map((preset, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => {
              setTestText(preset.text);
              setWritingMode(preset.mode);
            }}
            className={`shrink-0 px-2 py-0.5 rounded text-[11px] whitespace-nowrap transition-colors border cursor-pointer ${
              testText === preset.text
                ? isLight
                  ? 'bg-emerald-800 text-white border-emerald-900 font-bold'
                  : 'bg-emerald-500 text-stone-950 border-emerald-400 font-bold'
                : isLight
                ? 'bg-white border-[var(--fcs-border)] text-stone-700 hover:bg-emerald-50'
                : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-300 hover:bg-[var(--fcs-surface-hover)]'
            }`}
          >
            {preset.name}
          </button>
        ))}
      </div>

      {/* Toolbar Parameters */}
      <div
        className={`p-2 border-b flex flex-wrap items-center justify-between gap-2.5 text-xs shrink-0 ${
          isLight ? 'bg-white border-[var(--fcs-border)]' : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)]'
        }`}
      >
        {/* Writing Mode Selector */}
        <div className="flex items-center space-x-1">
          <span className={`text-[11px] font-semibold ${isLight ? 'text-stone-600' : 'text-emerald-300'}`}>
            組方向:
          </span>
          <div
            className={`flex items-center p-0.5 rounded-md border ${
              isLight ? 'bg-[var(--fcs-surface-subtle)] border-[var(--fcs-border)]' : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)]'
            }`}
          >
            <button
              type="button"
              aria-pressed={writingMode === 'horizontal'}
              onClick={() => setWritingMode('horizontal')}
              className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                writingMode === 'horizontal'
                  ? isLight
                    ? 'bg-emerald-800 text-white'
                    : 'bg-emerald-500 text-stone-950'
                  : isLight
                  ? 'text-stone-600'
                  : 'text-emerald-400'
              }`}
            >
              横組み
            </button>
            <button
              type="button"
              aria-pressed={writingMode === 'vertical'}
              onClick={() => setWritingMode('vertical')}
              className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                writingMode === 'vertical'
                  ? isLight
                    ? 'bg-emerald-800 text-white'
                    : 'bg-emerald-500 text-stone-950'
                  : isLight
                  ? 'text-stone-600'
                  : 'text-emerald-400'
              }`}
            >
              縦組み
            </button>
          </div>
        </div>

        {/* Size, Line-height, Letter-spacing */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center space-x-1">
            <span className={`text-[11px] ${isLight ? 'text-stone-600' : 'text-emerald-400'}`}>サイズ:</span>
            <input
              type="range"
              min={12}
              max={96}
              aria-label="文字サイズ"
              value={fontSize}
              onChange={(e) => setFontSize(Number(e.target.value))}
              className="w-16 accent-emerald-600"
            />
            <span className="font-mono w-6 text-[11px]">{fontSize}</span>
          </div>

          <div className="flex items-center space-x-1">
            <span className={`text-[11px] ${isLight ? 'text-stone-600' : 'text-emerald-400'}`}>行送り:</span>
            <input
              type="range"
              min={1.0}
              max={3.5}
              step={0.1}
              aria-label="行送り"
              value={lineHeight}
              onChange={(e) => setLineHeight(Number(e.target.value))}
              className="w-14 accent-emerald-600"
            />
            <span className="font-mono w-6 text-[11px]">{lineHeight.toFixed(1)}</span>
          </div>

          <div className="flex items-center space-x-1">
            <span className={`text-[11px] ${isLight ? 'text-stone-600' : 'text-emerald-400'}`}>字間:</span>
            <input
              type="range"
              min={-0.1}
              max={0.8}
              step={0.02}
              aria-label="字間 (em)"
              value={letterSpacing}
              onChange={(e) => setLetterSpacing(Number(e.target.value))}
              className="w-14 accent-emerald-600"
            />
            <span className="font-mono w-8 text-[11px]">
              {letterSpacing >= 0 ? `+${letterSpacing.toFixed(2)}` : letterSpacing.toFixed(2)}
            </span>
          </div>
        </div>

        {/* Text Align */}
        <div
          className={`flex items-center p-0.5 rounded border ${
            isLight ? 'bg-[var(--fcs-surface-subtle)] border-[var(--fcs-border)]' : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)]'
          }`}
        >
          <button
            type="button"
            aria-label="左揃え / 天揃え"
            aria-pressed={textAlign === 'left'}
            title="左揃え / 天揃え"
            onClick={() => setTextAlign('left')}
            className={`p-1 rounded ${textAlign === 'left' ? (isLight ? 'bg-emerald-800 text-white' : 'bg-emerald-500 text-stone-950 font-bold') : ''}`}
          >
            <AlignLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="中央揃え"
            aria-pressed={textAlign === 'center'}
            title="中央揃え"
            onClick={() => setTextAlign('center')}
            className={`p-1 rounded ${textAlign === 'center' ? (isLight ? 'bg-emerald-800 text-white' : 'bg-emerald-500 text-stone-950 font-bold') : ''}`}
          >
            <AlignCenter className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="右揃え / 地揃え"
            aria-pressed={textAlign === 'right'}
            title="右揃え / 地揃え"
            onClick={() => setTextAlign('right')}
            className={`p-1 rounded ${textAlign === 'right' ? (isLight ? 'bg-emerald-800 text-white' : 'bg-emerald-500 text-stone-950 font-bold') : ''}`}
          >
            <AlignRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="均等割り付け"
            aria-pressed={textAlign === 'justify'}
            title="均等割り付け"
            onClick={() => setTextAlign('justify')}
            className={`p-1 rounded ${textAlign === 'justify' ? (isLight ? 'bg-emerald-800 text-white' : 'bg-emerald-500 text-stone-950 font-bold') : ''}`}
          >
            <AlignJustify className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Toggles */}
        {(() => {
          const inactiveToggleCls = isLight
            ? 'bg-white border-[var(--fcs-border)] text-stone-600 hover:bg-emerald-50'
            : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-300 hover:bg-[var(--fcs-surface-hover)]';
          return (
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                disabled={isPixelProject}
                onClick={() => setFontScaleMultiplier(fontScaleMultiplier === 1.35 ? 1.0 : 1.35)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold border transition-colors ${
                  isPixelProject
                    ? 'opacity-60 cursor-not-allowed'
                    : 'cursor-pointer'
                } ${
                  !isPixelProject && fontScaleMultiplier === 1.35
                    ? isLight
                      ? 'bg-emerald-800 text-white border-emerald-900'
                      : 'bg-emerald-500 text-stone-950 border-emerald-400'
                    : inactiveToggleCls
                }`}
                title={
                  isPixelProject
                    ? 'ピクセルプロジェクトではコンパイル時に100%に固定されます'
                    : '和文サイズ最適化 (135% / 100%)'
                }
              >
                最適化 {isPixelProject ? '100%固定' : fontScaleMultiplier === 1.35 ? '135%' : '100%'}
              </button>
              <button
                type="button"
                disabled={isPixelProject}
                onClick={() => setAutoBalanceMargins(!autoBalanceMargins)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold border transition-colors ${
                  isPixelProject
                    ? 'opacity-60 cursor-not-allowed'
                    : 'cursor-pointer'
                } ${
                  !isPixelProject && autoBalanceMargins
                    ? 'bg-amber-600 text-white border-amber-700'
                    : inactiveToggleCls
                }`}
                title={
                  isPixelProject
                    ? 'ピクセルプロジェクトではコンパイル時に配置補正なし（ガイド位置優先）に固定されます'
                    : '配置補正: 左右センタリング / ガイド位置優先'
                }
              >
                {isPixelProject ? '位置優先(固定)' : autoBalanceMargins ? 'センタリング' : '位置優先'}
              </button>
              <button
                type="button"
                aria-pressed={useTsume}
                onClick={() => setUseTsume(!useTsume)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                  useTsume
                    ? isLight
                      ? 'bg-emerald-800 text-white border-emerald-900'
                      : 'bg-emerald-500 text-stone-950 border-emerald-400'
                    : inactiveToggleCls
                }`}
                title="OpenType palt/pkna 機能による和文詰め組み切替"
              >
                {useTsume ? '詰め組み' : 'ベタ組'}
              </button>
              <button
                type="button"
                aria-pressed={showCharBoxes}
                onClick={() => setShowCharBoxes(!showCharBoxes)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border transition-colors cursor-pointer ${
                  showCharBoxes
                    ? isLight
                      ? 'bg-emerald-800 text-white border-emerald-900'
                      : 'bg-emerald-500 text-stone-950 border-emerald-400'
                    : inactiveToggleCls
                }`}
                title="1em仮想ボディ外枠・中心十字線"
              >
                仮想枠
              </button>
              <button
                type="button"
                aria-pressed={showNotebookGuides}
                onClick={() => setShowNotebookGuides(!showNotebookGuides)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border transition-colors cursor-pointer ${
                  showNotebookGuides
                    ? isLight
                      ? 'bg-emerald-800 text-white border-emerald-900'
                      : 'bg-emerald-500 text-stone-950 border-emerald-400'
                    : inactiveToggleCls
                }`}
                title="ノート風ガイド罫線"
              >
                ノートガイド
              </button>
              <button
                type="button"
                aria-pressed={showGenkoGrid}
                onClick={() => setShowGenkoGrid(!showGenkoGrid)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border transition-colors cursor-pointer ${
                  showGenkoGrid
                    ? isLight
                      ? 'bg-emerald-800 text-white border-emerald-900'
                      : 'bg-emerald-500 text-stone-950 border-emerald-400'
                    : inactiveToggleCls
                }`}
                title="背景に方眼ドットを表示"
              >
                原稿用紙
              </button>
              <button
                type="button"
                aria-pressed={showSpaceMarkers}
                onClick={() => setShowSpaceMarkers(!showSpaceMarkers)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border transition-colors cursor-pointer ${
                  showSpaceMarkers ? 'bg-amber-600 text-white border-amber-700' : inactiveToggleCls
                }`}
                title="空白記号ハイライト (全角/半角)"
              >
                空白
              </button>
              <button
                type="button"
                aria-pressed={isWaterfall}
                onClick={() => setIsWaterfall(!isWaterfall)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border transition-colors cursor-pointer ${
                  isWaterfall
                    ? isLight
                      ? 'bg-emerald-800 text-white border-emerald-900'
                      : 'bg-emerald-500 text-stone-950 border-emerald-400'
                    : inactiveToggleCls
                }`}
                title="段階サイズ比較 (16px〜80px)"
              >
                段階
              </button>
              <button
                type="button"
                aria-pressed={isShapedText}
                onClick={() => setIsShapedText(!isShapedText)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border transition-colors cursor-pointer ${
                  isShapedText
                    ? isLight
                      ? 'bg-emerald-800 text-white border-emerald-900'
                      : 'bg-emerald-500 text-stone-950 border-emerald-400'
                    : inactiveToggleCls
                }`}
                title="1行を1つのテキストとして表示し、カーニングと合字が反映されるか確認します。ONの間は文字のクリック選択とホバー表示はできません"
              >
                整形表示
              </button>
              <button
                type="button"
                aria-pressed={showRuby}
                onClick={() => setShowRuby(!showRuby)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border transition-colors cursor-pointer ${
                  showRuby
                    ? isLight
                      ? 'bg-emerald-800 text-white border-emerald-900'
                      : 'bg-emerald-500 text-stone-950 border-emerald-400'
                    : inactiveToggleCls
                }`}
                title="漢字(かんじ)・｜漢字《かんじ》・{漢字|かんじ} 記法をふりがな付きでプレビュー"
              >
                ルビ
              </button>
              <button
                type="button"
                aria-pressed={enableMixedFont}
                onClick={() => setEnableMixedFont(!enableMixedFont)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border transition-colors cursor-pointer ${
                  enableMixedFont
                    ? isLight
                      ? 'bg-emerald-800 text-white border-emerald-900'
                      : 'bg-emerald-500 text-stone-950 border-emerald-400'
                    : inactiveToggleCls
                }`}
                title="和欧混植シミュレーション (欧文フォント併用)"
              >
                和欧混植
              </button>
            </div>
          );
        })()}
      </div>

      {/* Ruby / Mixed-Font inline sub-controls when enabled */}
      {(showRuby || enableMixedFont) && (
        <div
          className={`px-3 py-1.5 border-b flex flex-wrap items-center gap-3 text-[11px] shrink-0 ${
            isLight ? 'bg-[var(--fcs-surface-subtle)] border-[var(--fcs-border)] text-stone-700' : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)] text-emerald-200'
          }`}
        >
          {showRuby && (
            <div className="flex items-center gap-1.5">
              <span className="font-bold">ルビ比率:</span>
              <input
                type="range"
                min={0.3}
                max={0.7}
                step={0.05}
                aria-label="ルビ文字サイズ比率"
                value={rubyScale}
                onChange={(e) => setRubyScale(Number(e.target.value))}
                className="w-16 accent-emerald-600"
              />
              <span className="font-mono w-8">{Math.round(rubyScale * 100)}%</span>
            </div>
          )}

          {enableMixedFont && (
            <>
              <div className="flex items-center gap-1.5">
                <span className="font-bold">欧文:</span>
                <select
                  value={mixedLatinFontFamily}
                  onChange={(e) => setMixedLatinFontFamily(e.target.value)}
                  aria-label="組み合わせ欧文フォント"
                  className={`text-[11px] px-1.5 py-0.5 rounded border ${
                    isLight ? 'bg-white border-[var(--fcs-border)] text-stone-800' : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)] text-emerald-100'
                  }`}
                >
                  {MIXED_LATIN_FONT_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-1.5">
                <span>欧文比率:</span>
                <input
                  type="range"
                  min={0.7}
                  max={1.4}
                  step={0.05}
                  aria-label="欧文サイズ比率"
                  value={mixedLatinScale}
                  onChange={(e) => setMixedLatinScale(Number(e.target.value))}
                  className="w-14 accent-emerald-600"
                />
                <span className="font-mono w-9">{Math.round(mixedLatinScale * 100)}%</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span>ベースライン:</span>
                <input
                  type="range"
                  min={-0.2}
                  max={0.2}
                  step={0.02}
                  aria-label="欧文ベースライン上下補正"
                  value={mixedLatinBaselineOffset}
                  onChange={(e) => setMixedLatinBaselineOffset(Number(e.target.value))}
                  className="w-14 accent-emerald-600"
                />
                <span className="font-mono w-12">
                  {mixedLatinBaselineOffset >= 0
                    ? `+${mixedLatinBaselineOffset.toFixed(2)}`
                    : mixedLatinBaselineOffset.toFixed(2)}em
                </span>
              </div>
            </>
          )}
        </div>
      )}

      {/* Text Input Area */}
      <div
        className={`p-2 border-b shrink-0 ${
          isLight ? 'bg-[var(--fcs-surface-subtle)] border-[var(--fcs-border)]' : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)]'
        }`}
      >
        <textarea
          rows={2}
          aria-label="テスト文章"
          value={testText}
          onChange={(e) => setTestText(e.target.value)}
          placeholder="ここにテストしたい文章を入力..."
          className={`w-full border rounded-md p-1.5 text-xs focus:outline-none select-text transition-colors ${
            isLight
              ? 'bg-white border-[var(--fcs-border)] text-stone-800 focus:border-emerald-700'
              : 'bg-[var(--fcs-surface)] border-[var(--fcs-border-strong)] text-emerald-100 focus:border-emerald-500'
          }`}
        />
      </div>
    </>
  );
};
