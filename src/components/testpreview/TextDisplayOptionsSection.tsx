import React from 'react';
import { TestPreviewState } from './hooks/useTestPreviewState';
import { MIXED_LATIN_FONT_PRESETS } from './rubyAndMixedUtils';

interface TextDisplayOptionsSectionProps {
  state: TestPreviewState;
}

export const TextDisplayOptionsSection: React.FC<TextDisplayOptionsSectionProps> = ({ state }) => {
  const {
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
    isLight,
  } = state;

  return (
    <div className="p-3 sm:p-3.5 flex flex-col space-y-2.5">
      <div className={`text-xs font-bold flex items-center justify-between ${isLight ? 'text-emerald-950' : 'text-emerald-200'}`}>
        <div className="flex items-center space-x-1">
          <span>表示・補正オプション</span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5 text-xs">
        {/* 和文拡大 135% */}
        <button
          type="button"
          disabled={isPixelProject}
          onClick={() => setFontScaleMultiplier(fontScaleMultiplier === 1.35 ? 1.0 : 1.35)}
          className={`p-2 h-14 rounded-lg border text-left transition-colors flex flex-col justify-between ${
            isPixelProject
              ? isLight
                ? 'bg-white border-[var(--fcs-border)] text-stone-400 opacity-60 cursor-not-allowed'
                : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-stone-500 opacity-60 cursor-not-allowed'
              : fontScaleMultiplier === 1.35
              ? isLight
                ? 'bg-emerald-100/90 text-emerald-950 border-emerald-400 font-bold cursor-pointer'
                : 'bg-emerald-950 text-emerald-200 border-emerald-600 font-bold cursor-pointer'
              : isLight
              ? 'bg-white border-[var(--fcs-border)] text-stone-600 hover:bg-emerald-50 cursor-pointer'
              : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-400 hover:bg-[var(--fcs-surface-hover)] cursor-pointer'
          }`}
          title={
            isPixelProject
              ? 'ピクセルプロジェクトではコンパイル時に100%に固定されます'
              : '和文（漢字・仮名）を標準的な135%に拡大表示、または100%原寸キャンバス比率で表示'
          }
        >
          <span className="text-[11px] truncate">和文サイズ最適化</span>
          <span className="text-[10px] font-mono mt-0.5 opacity-80">
            {isPixelProject ? '100% 固定' : fontScaleMultiplier === 1.35 ? '135% 拡大中' : '100% 原寸'}
          </span>
        </button>

        {/* 配置モード (センタリング / ガイド優先) */}
        <button
          type="button"
          disabled={isPixelProject}
          onClick={() => setAutoBalanceMargins(!autoBalanceMargins)}
          className={`p-2 h-14 rounded-lg border text-left transition-colors flex flex-col justify-between ${
            isPixelProject
              ? isLight
                ? 'bg-white border-[var(--fcs-border)] text-stone-400 opacity-60 cursor-not-allowed'
                : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-stone-500 opacity-60 cursor-not-allowed'
              : autoBalanceMargins
              ? isLight
                ? 'bg-amber-100 text-amber-950 border-amber-400 font-bold cursor-pointer'
                : 'bg-amber-950 text-amber-200 border-amber-600 font-bold cursor-pointer'
              : isLight
              ? 'bg-emerald-50 text-emerald-900 border-emerald-300 font-medium cursor-pointer'
              : 'bg-emerald-950/70 text-emerald-300 border-emerald-800 font-medium cursor-pointer'
          }`}
          title={
            isPixelProject
              ? 'ピクセルプロジェクトではコンパイル時に配置補正なし（ガイド位置優先）に固定されます'
              : '配置補正: ガイド位置優先（手書きした通りの自然な位置）または左右センタリング補正'
          }
        >
          <span className="text-[11px] truncate">配置補正</span>
          <span className="text-[10px] truncate mt-0.5 opacity-80">
            {isPixelProject ? '位置優先で固定' : autoBalanceMargins ? '左右センタリング' : 'ガイド位置優先'}
          </span>
        </button>

        {/* 和文詰め組 (OpenType palt/pkna) */}
        <button
          type="button"
          aria-pressed={useTsume}
          onClick={() => setUseTsume(!useTsume)}
          className={`p-2 h-14 rounded-lg border text-left transition-colors flex flex-col justify-between cursor-pointer ${
            useTsume
              ? isLight
                ? 'bg-emerald-800 text-white border-emerald-900 font-bold'
                : 'bg-emerald-500 text-stone-950 font-bold border-emerald-400'
              : isLight
              ? 'bg-white border-[var(--fcs-border)] text-stone-600 hover:bg-emerald-50'
              : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-400 hover:bg-[var(--fcs-surface-hover)]'
          }`}
          title="OpenType palt/pkna 機能によるプロポーショナル詰め組み（約物や仮名の字幅に応じた字詰め）をシミュレート"
        >
          <span className="text-[11px] truncate">和文詰め組 (palt)</span>
          <span className="text-[10px] font-mono mt-0.5 opacity-80">{useTsume ? 'ON (詰め組)' : 'OFF (ベタ組)'}</span>
        </button>

        {/* 仮想ボディ枠 */}
        <button
          type="button"
          aria-pressed={showCharBoxes}
          onClick={() => setShowCharBoxes(!showCharBoxes)}
          className={`p-2 h-14 rounded-lg border text-left transition-colors flex flex-col justify-between cursor-pointer ${
            showCharBoxes
              ? isLight
                ? 'bg-emerald-800 text-white border-emerald-900 font-bold'
                : 'bg-emerald-500 text-stone-950 font-bold border-emerald-400'
              : isLight
              ? 'bg-white border-[var(--fcs-border)] text-stone-600 hover:bg-emerald-50'
              : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-400 hover:bg-[var(--fcs-surface-hover)]'
          }`}
          title="各文字の1em仮想ボディ外枠と中心十字線を表示し、クリックで個別変形調整"
        >
          <span className="text-[11px] truncate">仮想ボディ枠</span>
          <span className="text-[10px] font-mono mt-0.5 opacity-80">{showCharBoxes ? 'ON (1em枠)' : 'OFF'}</span>
        </button>

        {/* ノートガイド */}
        <button
          type="button"
          aria-pressed={showNotebookGuides}
          onClick={() => setShowNotebookGuides(!showNotebookGuides)}
          className={`p-2 h-14 rounded-lg border text-left transition-colors flex flex-col justify-between cursor-pointer ${
            showNotebookGuides
              ? isLight
                ? 'bg-emerald-800 text-white border-emerald-900 font-bold'
                : 'bg-emerald-500 text-stone-950 font-bold border-emerald-400'
              : isLight
              ? 'bg-white border-[var(--fcs-border)] text-stone-600 hover:bg-emerald-50'
              : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-400 hover:bg-[var(--fcs-surface-hover)]'
          }`}
          title="ノート風のベースライン・中心軸・キャップライン・ディセンダーガイド罫線を表示"
        >
          <span className="text-[11px] truncate">ノートガイド線</span>
          <span className="text-[10px] font-mono mt-0.5 opacity-80">{showNotebookGuides ? 'ON (罫線)' : 'OFF'}</span>
        </button>

        {/* 原稿用紙 */}
        <button
          type="button"
          aria-pressed={showGenkoGrid}
          onClick={() => setShowGenkoGrid(!showGenkoGrid)}
          className={`p-2 h-14 rounded-lg border text-left transition-colors flex flex-col justify-between cursor-pointer ${
            showGenkoGrid
              ? isLight
                ? 'bg-emerald-800 text-white border-emerald-900 font-bold'
                : 'bg-emerald-500 text-stone-950 font-bold border-emerald-400'
              : isLight
              ? 'bg-white border-[var(--fcs-border)] text-stone-600 hover:bg-emerald-50'
              : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-400 hover:bg-[var(--fcs-surface-hover)]'
          }`}
          title="背景に方眼ドットを表示"
        >
          <span className="text-[11px] truncate">原稿用紙・方眼</span>
          <span className="text-[10px] font-mono mt-0.5 opacity-80">{showGenkoGrid ? 'ON' : 'OFF'}</span>
        </button>

        {/* 空白マーク */}
        <button
          type="button"
          aria-pressed={showSpaceMarkers}
          onClick={() => setShowSpaceMarkers(!showSpaceMarkers)}
          className={`p-2 h-14 rounded-lg border text-left transition-colors flex flex-col justify-between cursor-pointer ${
            showSpaceMarkers
              ? isLight
                ? 'bg-amber-100 border-amber-400 text-amber-900 font-bold'
                : 'bg-amber-950 border-amber-700 text-amber-300 font-bold'
              : isLight
              ? 'bg-white border-[var(--fcs-border)] text-stone-600 hover:bg-emerald-50'
              : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-400 hover:bg-[var(--fcs-surface-hover)]'
          }`}
          title="全角空白(□)と半角空白(␣)を可視化ハイライト"
        >
          <span className="text-[11px] truncate">空白マーク</span>
          <span className="text-[10px] font-mono mt-0.5 opacity-80">{showSpaceMarkers ? 'ON (全角/半角)' : 'OFF'}</span>
        </button>

        {/* 段階サイズ (ウォーターフォール) */}
        <button
          type="button"
          aria-pressed={isWaterfall}
          onClick={() => setIsWaterfall(!isWaterfall)}
          className={`p-2 h-14 rounded-lg border text-left transition-colors flex flex-col justify-between cursor-pointer ${
            isWaterfall
              ? isLight
                ? 'bg-emerald-800 text-white border-emerald-900 font-bold'
                : 'bg-emerald-500 text-stone-950 font-bold border-emerald-400'
              : isLight
              ? 'bg-white border-[var(--fcs-border)] text-stone-600 hover:bg-emerald-50'
              : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-400 hover:bg-[var(--fcs-surface-hover)]'
          }`}
          title="16pxから80pxまでの段階サイズ（ウォーターフォール）で可読性を一覧比較"
        >
          <span className="text-[11px] truncate">段階サイズ</span>
          <span className="text-[10px] font-mono mt-0.5 opacity-80">{isWaterfall ? 'ON (段別表示)' : 'OFF'}</span>
        </button>

        {/* 整形表示 (1行を1つのテキストノードで表示) */}
        <button
          type="button"
          aria-pressed={isShapedText}
          onClick={() => setIsShapedText(!isShapedText)}
          className={`p-2 h-14 rounded-lg border text-left transition-colors flex flex-col justify-between cursor-pointer ${
            isShapedText
              ? isLight
                ? 'bg-emerald-800 text-white border-emerald-900 font-bold'
                : 'bg-emerald-500 text-stone-950 font-bold border-emerald-400'
              : isLight
              ? 'bg-white border-[var(--fcs-border)] text-stone-600 hover:bg-emerald-50'
              : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-400 hover:bg-[var(--fcs-surface-hover)]'
          }`}
          title="1行を1つのテキストとして表示し、カーニングと合字が反映されるか確認します。ONの間は文字のクリック選択とホバー表示はできません"
        >
          <span className="text-[11px] truncate">整形表示</span>
          <span className="text-[10px] font-mono mt-0.5 opacity-80">{isShapedText ? 'ON (行単位)' : 'OFF (文字単位)'}</span>
        </button>

        {/* ルビ（ふりがな）表示 */}
        <button
          type="button"
          aria-pressed={showRuby}
          onClick={() => setShowRuby(!showRuby)}
          className={`p-2 h-14 rounded-lg border text-left transition-colors flex flex-col justify-between cursor-pointer ${
            showRuby
              ? isLight
                ? 'bg-emerald-800 text-white border-emerald-900 font-bold'
                : 'bg-emerald-500 text-stone-950 font-bold border-emerald-400'
              : isLight
              ? 'bg-white border-[var(--fcs-border)] text-stone-600 hover:bg-emerald-50'
              : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-400 hover:bg-[var(--fcs-surface-hover)]'
          }`}
          title="漢字(かんじ)・｜漢字《かんじ》・{漢字|かんじ} 記法をふりがな付きで組版プレビューします"
        >
          <span className="text-[11px] truncate">ルビ (ふりがな)</span>
          <span className="text-[10px] font-mono mt-0.5 opacity-80">
            {showRuby ? `ON (${Math.round(rubyScale * 100)}%)` : 'OFF'}
          </span>
        </button>

        {/* 和欧混植シミュレーション */}
        <button
          type="button"
          aria-pressed={enableMixedFont}
          onClick={() => setEnableMixedFont(!enableMixedFont)}
          className={`col-span-2 p-2 h-14 rounded-lg border text-left transition-colors flex flex-col justify-between cursor-pointer ${
            enableMixedFont
              ? isLight
                ? 'bg-emerald-800 text-white border-emerald-900 font-bold'
                : 'bg-emerald-500 text-stone-950 font-bold border-emerald-400'
              : isLight
              ? 'bg-white border-[var(--fcs-border)] text-stone-600 hover:bg-emerald-50'
              : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-400 hover:bg-[var(--fcs-surface-hover)]'
          }`}
          title="自作の和文フォントと欧文フォントを組み合わせて混植バランス（サイズ比率・ベースライン高さ）を検証します"
        >
          <span className="text-[11px] truncate">和欧混植シミュレーション (欧文フォント併用)</span>
          <span className="text-[10px] font-mono mt-0.5 opacity-80 truncate">
            {enableMixedFont
              ? `ON (${MIXED_LATIN_FONT_PRESETS.find((p) => p.id === mixedLatinFontFamily)?.label ?? mixedLatinFontFamily})`
              : 'OFF (全文字を自作/標準フォールバック)'}
          </span>
        </button>
      </div>

      {/* Ruby Sub-controls */}
      {showRuby && (
        <div
          className={`p-2.5 rounded-lg border space-y-1.5 text-[11px] ${
            isLight ? 'bg-white border-[var(--fcs-border)] text-stone-700' : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="font-bold">ルビ文字サイズ比率</span>
            <span className="font-mono font-bold">{Math.round(rubyScale * 100)}%</span>
          </div>
          <input
            type="range"
            min={0.3}
            max={0.7}
            step={0.05}
            value={rubyScale}
            onChange={(e) => setRubyScale(Number(e.target.value))}
            className="w-full accent-emerald-600 h-2.5 touch-none"
          />
          <div className="text-[10px] opacity-75 leading-snug">
            記法: <code>漢字(かな)</code> / <code>｜親《ルビ》</code> / <code>{'{親|ルビ}'}</code>
          </div>
        </div>
      )}

      {/* Mixed-Font Sub-controls */}
      {enableMixedFont && (
        <div
          className={`p-2.5 rounded-lg border space-y-2 text-[11px] ${
            isLight ? 'bg-white border-[var(--fcs-border)] text-stone-700' : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-200'
          }`}
        >
          <div className="space-y-1">
            <span className="font-bold block">組み合わせ欧文フォント</span>
            <select
              value={mixedLatinFontFamily}
              onChange={(e) => setMixedLatinFontFamily(e.target.value)}
              aria-label="組み合わせ欧文フォント"
              className={`w-full text-xs p-1.5 rounded border ${
                isLight ? 'bg-[var(--fcs-surface-subtle)] border-[var(--fcs-border)] text-stone-800' : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border)] text-emerald-100'
              }`}
            >
              {MIXED_LATIN_FONT_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-0.5">
            <div className="flex items-center justify-between">
              <span>欧文サイズ比率</span>
              <span className="font-mono font-bold">{Math.round(mixedLatinScale * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.7}
              max={1.4}
              step={0.05}
              value={mixedLatinScale}
              onChange={(e) => setMixedLatinScale(Number(e.target.value))}
              className="w-full accent-emerald-600 h-2.5 touch-none"
            />
          </div>

          <div className="space-y-0.5">
            <div className="flex items-center justify-between">
              <span>欧文ベースライン上下補正</span>
              <span className="font-mono font-bold">
                {mixedLatinBaselineOffset >= 0
                  ? `+${mixedLatinBaselineOffset.toFixed(2)}`
                  : mixedLatinBaselineOffset.toFixed(2)}em
              </span>
            </div>
            <input
              type="range"
              min={-0.2}
              max={0.2}
              step={0.02}
              value={mixedLatinBaselineOffset}
              onChange={(e) => setMixedLatinBaselineOffset(Number(e.target.value))}
              className="w-full accent-emerald-600 h-2.5 touch-none"
            />
          </div>
        </div>
      )}
    </div>
  );
};
