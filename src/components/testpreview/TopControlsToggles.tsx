import React from 'react';
import { TestPreviewState } from './hooks/useTestPreviewState';

interface TopControlsTogglesProps {
  state: TestPreviewState;
}

export const TopControlsToggles: React.FC<TopControlsTogglesProps> = ({ state }) => {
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
    enableMixedFont,
    setEnableMixedFont,
    isLight,
  } = state;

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
};
