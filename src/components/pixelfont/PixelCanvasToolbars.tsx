import React from 'react';
import {
  Undo2,
  Redo2,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  FlipHorizontal,
  FlipVertical,
  RotateCw,
  Trash2,
  Lock,
  RotateCcw,
  Download,
} from 'lucide-react';
import type { PixelDotShape } from './types';

export interface PixelTransformToolbarProps {
  isLight: boolean;
  isCurrentGlyphLocked: boolean;
  historyIdx: number;
  historyLength: number;
  onUndo: () => void;
  onRedo: () => void;
  onShift: (dx: number, dy: number) => void;
  onFlipH: () => void;
  onFlipV: () => void;
  onRotate90: () => void;
  onInvert: () => void;
  onAddOutline: () => void;
  onAddShadow: () => void;
  onClear: () => void;
}

export const PixelTransformToolbar: React.FC<PixelTransformToolbarProps> = ({
  isLight,
  isCurrentGlyphLocked,
  historyIdx,
  historyLength,
  onUndo,
  onRedo,
  onShift,
  onFlipH,
  onFlipV,
  onRotate90,
  onInvert,
  onAddOutline,
  onAddShadow,
  onClear,
}) => (
  <div
    className={`w-full z-10 flex items-center justify-between p-1 sm:p-1.5 border overflow-x-auto no-scrollbar gap-1 max-sm:flex-wrap ${
      isLight ? 'bg-white/95 border-stone-300 text-stone-800' : 'bg-[var(--fcs-surface-inset)]/95 border-[var(--fcs-border-strong)] text-emerald-200'
    }`}
  >
    <div className="flex items-center space-x-1 shrink-0">
      <button
        onClick={onUndo}
        disabled={isCurrentGlyphLocked || historyIdx <= 0}
        className="p-1.5 border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 hover:bg-stone-200 disabled:opacity-30 transition-opacity cursor-pointer disabled:cursor-not-allowed"
        title="元に戻す (Undo)"
      >
        <Undo2 className="w-3.5 h-3.5" />
      </button>
      <button
        onClick={onRedo}
        disabled={isCurrentGlyphLocked || historyIdx >= historyLength - 1}
        className="p-1.5 border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 hover:bg-stone-200 disabled:opacity-30 transition-opacity cursor-pointer disabled:cursor-not-allowed"
        title="やり直し (Redo)"
      >
        <Redo2 className="w-3.5 h-3.5" />
      </button>

      <div className="h-4 w-[1px] bg-stone-300 dark:bg-stone-700 mx-0.5 sm:mx-1" />

      <button
        onClick={() => onShift(-1, 0)}
        disabled={isCurrentGlyphLocked}
        className="p-1.5 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        title="左に1px移動"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
      </button>
      <button
        onClick={() => onShift(0, -1)}
        disabled={isCurrentGlyphLocked}
        className="p-1.5 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        title="上に1px移動"
      >
        <ArrowUp className="w-3.5 h-3.5" />
      </button>
      <button
        onClick={() => onShift(0, 1)}
        disabled={isCurrentGlyphLocked}
        className="p-1.5 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        title="下に1px移動"
      >
        <ArrowDown className="w-3.5 h-3.5" />
      </button>
      <button
        onClick={() => onShift(1, 0)}
        disabled={isCurrentGlyphLocked}
        className="p-1.5 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        title="右に1px移動"
      >
        <ArrowRight className="w-3.5 h-3.5" />
      </button>
    </div>

    {isCurrentGlyphLocked && (
      <div className="flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 shrink-0">
        <Lock className="w-3 h-3" />
        <span>編集ロック中</span>
      </div>
    )}

    <div className="flex items-center space-x-1 shrink-0">
      <button
        onClick={onFlipH}
        disabled={isCurrentGlyphLocked}
        className="p-1.5 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        title="左右反転"
      >
        <FlipHorizontal className="w-3.5 h-3.5" />
      </button>
      <button
        onClick={onFlipV}
        disabled={isCurrentGlyphLocked}
        className="p-1.5 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        title="上下反転"
      >
        <FlipVertical className="w-3.5 h-3.5" />
      </button>
      <button
        onClick={onRotate90}
        disabled={isCurrentGlyphLocked}
        className="p-1.5 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        title="90度回転"
      >
        <RotateCw className="w-3.5 h-3.5" />
      </button>
      <button
        onClick={onInvert}
        disabled={isCurrentGlyphLocked}
        className="px-2 py-1 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-[11px] font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        title="階調反転"
      >
        反転
      </button>
      <button
        onClick={onAddOutline}
        disabled={isCurrentGlyphLocked}
        className="px-2 py-1 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-[11px] font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        title="1px 輪郭を太らせる"
      >
        輪郭+
      </button>
      <button
        onClick={onAddShadow}
        disabled={isCurrentGlyphLocked}
        className="px-2 py-1 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-[11px] font-bold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        title="右下に1px シャドウ"
      >
        影+
      </button>

      <div className="h-4 w-[1px] bg-stone-300 dark:bg-stone-700 mx-0.5 sm:mx-1" />

      <button
        onClick={onClear}
        disabled={isCurrentGlyphLocked}
        className="p-1.5 border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-600 hover:bg-red-100 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        title="全消去"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  </div>
);

export interface PixelCanvasBottomBarProps {
  showGridLines: boolean;
  setShowGridLines: (value: boolean) => void;
  showSubdivisions: boolean;
  setShowSubdivisions: (value: boolean) => void;
  showMetricsGuides: boolean;
  setShowMetricsGuides: (value: boolean) => void;
  showTrace: boolean;
  setShowTrace: (value: boolean) => void;
  dotShape: PixelDotShape;
  mergeContours: boolean;
  isCurrentGlyphLocked: boolean;
  onToggleMergeContours: (nextMerge: boolean) => void;
  canRestoreVectorContours: boolean;
  onRestoreVectorContours: () => void;
  pngScale: number;
  setPngScale: (scale: number) => void;
  onExportSinglePng: () => void;
}

export const PixelCanvasBottomBar: React.FC<PixelCanvasBottomBarProps> = ({
  showGridLines,
  setShowGridLines,
  showSubdivisions,
  setShowSubdivisions,
  showMetricsGuides,
  setShowMetricsGuides,
  showTrace,
  setShowTrace,
  dotShape,
  mergeContours,
  isCurrentGlyphLocked,
  onToggleMergeContours,
  canRestoreVectorContours,
  onRestoreVectorContours,
  pngScale,
  setPngScale,
  onExportSinglePng,
}) => (
  <div className="hidden md:flex w-full items-center justify-between pt-1">
    <div className="flex items-center space-x-2 bg-white/95 dark:bg-[var(--fcs-surface-inset)]/95 px-3 py-1 border border-stone-300 dark:border-stone-800 text-[11px] font-bold">
      <label className="flex items-center space-x-1 cursor-pointer">
        <input
          type="checkbox"
          checked={showGridLines}
          onChange={(e) => setShowGridLines(e.target.checked)}
          className="accent-emerald-600 cursor-pointer"
        />
        <span>方眼線</span>
      </label>
      <span className="opacity-40">|</span>
      <label className="flex items-center space-x-1 cursor-pointer">
        <input
          type="checkbox"
          checked={showSubdivisions}
          onChange={(e) => setShowSubdivisions(e.target.checked)}
          className="accent-emerald-600 cursor-pointer"
        />
        <span>中心線</span>
      </label>
      <span className="opacity-40">|</span>
      <label className="flex items-center space-x-1 cursor-pointer">
        <input
          type="checkbox"
          checked={showMetricsGuides}
          onChange={(e) => setShowMetricsGuides(e.target.checked)}
          className="accent-emerald-600 cursor-pointer"
        />
        <span>基準線 (Baseline)</span>
      </label>
      <span className="opacity-40">|</span>
      <label className="flex items-center space-x-1 cursor-pointer">
        <input
          type="checkbox"
          checked={showTrace}
          onChange={(e) => setShowTrace(e.target.checked)}
          className="accent-emerald-600 cursor-pointer"
        />
        <span className="text-emerald-600 dark:text-emerald-400">下絵表示</span>
      </label>
      {dotShape === 'square' && (
        <>
          <span className="opacity-40">|</span>
          <label
            className={`flex items-center space-x-1 ${isCurrentGlyphLocked ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
            title="隣接する正方形ドットを1つの輪郭パスに最適化結合します"
          >
            <input
              type="checkbox"
              checked={mergeContours}
              disabled={isCurrentGlyphLocked}
              onChange={(e) => onToggleMergeContours(e.target.checked)}
              className="accent-emerald-600 cursor-pointer disabled:cursor-not-allowed"
            />
            <span>輪郭結合</span>
          </label>
        </>
      )}
    </div>

    <div className="flex items-center space-x-1.5">
      {canRestoreVectorContours && (
        <button
          onClick={onRestoreVectorContours}
          disabled={isCurrentGlyphLocked}
          className="px-2.5 py-1 bg-stone-100 dark:bg-[var(--fcs-surface)] hover:bg-stone-200 dark:hover:bg-[var(--fcs-surface-hover)] text-xs font-bold flex items-center space-x-1 transition-colors border border-stone-300 dark:border-stone-700 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          title="ピクセル化する前のベクター輪郭に戻します"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>ベクター輪郭に戻す</span>
        </button>
      )}
      <label className="flex items-center space-x-1 text-xs font-bold">
        <span>PNG倍率</span>
        <select
          value={pngScale}
          onChange={(e) => setPngScale(parseInt(e.target.value, 10))}
          className="px-1 py-1 border border-stone-300 dark:border-stone-700 bg-white dark:bg-[var(--fcs-surface)] text-xs font-mono cursor-pointer"
          title="単体PNG出力の拡大倍率"
        >
          {[1, 2, 4, 8, 16, 32].map((s) => (
            <option key={s} value={s}>
              {s}倍
            </option>
          ))}
        </select>
      </label>
      <button
        onClick={onExportSinglePng}
        className="px-2.5 py-1 bg-stone-100 dark:bg-[var(--fcs-surface)] hover:bg-stone-200 dark:hover:bg-[var(--fcs-surface-hover)] text-xs font-bold flex items-center space-x-1 transition-colors border border-stone-300 dark:border-stone-700 cursor-pointer"
        title="ドット絵を単体PNGとして保存"
      >
        <Download className="w-3.5 h-3.5" />
        <span>単体PNG</span>
      </button>
    </div>
  </div>
);
