import React from 'react';
import {
  GripVertical,
  PenTool,
  RotateCcw,
  CornerDownLeft,
  ChevronDown,
  Check,
  Trash2,
  CircleDot,
  Copy,
  FlipHorizontal,
  FlipVertical,
  Wand2,
  Undo2,
  Redo2,
  ZoomOut,
  ZoomIn,
} from 'lucide-react';
import { CustomPart, NodeType, PathContour, Point, ToolMode } from '../../types';
import { RADICAL_MAX_ZOOM, RADICAL_MIN_ZOOM } from './useRadicalCanvas';

export const RadicalPenFloatingHud: React.FC<{
  isLight: boolean;
  activePenContour: PathContour;
  penHudPos: Point | null;
  setPenHudPos: (pos: Point | null) => void;
  handlePartPenHudPointerDown: (e: React.PointerEvent) => void;
  handlePartPenHudPointerMove: (e: React.PointerEvent) => void;
  handlePartPenHudPointerUp: (e: React.PointerEvent) => void;
  handleUndoPartPenNode: () => void;
  handleFinishPartPenContour: (closed?: boolean, customWidth?: number) => void;
  showPenStrokeMenu: boolean;
  setShowPenStrokeMenu: React.Dispatch<React.SetStateAction<boolean>>;
  penStrokeWidth: number;
  setPenStrokeWidth: React.Dispatch<React.SetStateAction<number>>;
  handleResetPartPenContour: () => void;
}> = ({
  isLight,
  activePenContour,
  penHudPos,
  setPenHudPos,
  handlePartPenHudPointerDown,
  handlePartPenHudPointerMove,
  handlePartPenHudPointerUp,
  handleUndoPartPenNode,
  handleFinishPartPenContour,
  showPenStrokeMenu,
  setShowPenStrokeMenu,
  penStrokeWidth,
  setPenStrokeWidth,
  handleResetPartPenContour,
}) => (
  <div
    style={
      penHudPos
        ? { left: `${penHudPos.x}px`, top: `${penHudPos.y}px` }
        : { left: '50%', transform: 'translateX(-50%)', top: '20px' }
    }
    className="absolute z-30 pointer-events-auto select-none max-sm:max-w-[calc(100%-16px)] max-sm:overflow-x-auto"
    onPointerDown={(e) => e.stopPropagation()}
  >
    <div
      className="px-2 py-1 rounded-full border flex items-center space-x-1.5 text-xs whitespace-nowrap bg-[var(--fcs-surface-card)]/95 border-[var(--fcs-border)] text-[var(--fcs-text)]"
    >
      {/* Drag Handle */}
      <div
        onPointerDown={handlePartPenHudPointerDown}
        onPointerMove={handlePartPenHudPointerMove}
        onPointerUp={handlePartPenHudPointerUp}
        onPointerCancel={handlePartPenHudPointerUp}
        className="flex items-center px-1.5 py-1 -ml-0.5 cursor-grab active:cursor-grabbing touch-none text-stone-400 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
        title="ドラッグして好きな場所に移動"
      >
        <GripVertical className="w-3.5 h-3.5" />
      </div>

      {/* Active Points Count */}
      <div className="flex items-center space-x-1 px-1.5 py-0.5 rounded-full bg-emerald-100/80 dark:bg-emerald-950 text-emerald-900 dark:text-emerald-300 font-bold font-mono text-[11px] shrink-0 whitespace-nowrap">
        <PenTool className="w-3 h-3 text-emerald-700 dark:text-emerald-400" />
        <span>{activePenContour.nodes.length}点</span>
      </div>

      <div className="h-3.5 w-[1px] bg-stone-200 dark:bg-emerald-800/80 shrink-0" />

      {/* Undo Last Point */}
      <button
        type="button"
        onClick={handleUndoPartPenNode}
        className="px-2 py-0.5 rounded-full text-[11px] font-semibold flex items-center space-x-1 transition-colors whitespace-nowrap bg-[var(--fcs-surface-subtle)] hover:bg-[var(--fcs-surface-hover)] text-[var(--fcs-text)]"
        title="直前の頂点を取り消す (Backspace)"
      >
        <RotateCcw className="w-3 h-3 text-stone-500 dark:text-stone-300 shrink-0" />
        <span>1点戻す</span>
      </button>

      {/* Finalize as open path / stroke with configurable line thickness */}
      <div className="relative flex items-center">
        <button
          type="button"
          onClick={() => handleFinishPartPenContour(false)}
          disabled={activePenContour.nodes.length < 2}
          className={`px-2 py-0.5 rounded-l-full text-[11px] font-semibold flex items-center space-x-1 transition-colors disabled:opacity-30 whitespace-nowrap ${
            isLight
              ? 'bg-sky-50 hover:bg-sky-100 text-sky-800 border-r border-sky-200'
              : 'bg-sky-950/70 hover:bg-sky-900/80 text-sky-200 border-r border-sky-800'
          }`}
          title={`開いた線を太さ ${penStrokeWidth}px で確定する`}
        >
          <CornerDownLeft className="w-3 h-3 text-sky-600 dark:text-sky-400 shrink-0" />
          <span>線で確定</span>
        </button>

        <button
          type="button"
          onClick={() => setShowPenStrokeMenu((prev) => !prev)}
          className={`px-1.5 py-0.5 rounded-r-full text-[10px] font-mono font-bold flex items-center space-x-0.5 transition-colors ${
            isLight
              ? 'bg-sky-100 hover:bg-sky-200 text-sky-900'
              : 'bg-sky-900/90 hover:bg-sky-800 text-sky-100'
          }`}
          title="線の太さを変更"
        >
          <span>{penStrokeWidth}px</span>
          <ChevronDown className="w-2.5 h-2.5 opacity-70" />
        </button>

        {showPenStrokeMenu && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-transparent pointer-events-auto"
            onClick={() => setShowPenStrokeMenu(false)}
          >
            <div
              className="p-3 rounded-xl border flex flex-col space-y-2.5 min-w-[240px] text-xs pointer-events-auto bg-[var(--fcs-surface-card)]/95 border-sky-300 dark:border-sky-800/80 text-[var(--fcs-text)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-1.5 border-b border-stone-200 dark:border-stone-800">
                <span className="font-bold flex items-center space-x-1.5 text-sky-700 dark:text-sky-300">
                  <PenTool className="w-3.5 h-3.5" />
                  <span>線の太さ設定</span>
                </span>
                <span className="font-mono font-bold px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300 text-xs">
                  {penStrokeWidth} px
                </span>
              </div>

              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => setPenStrokeWidth((prev) => Math.max(2, prev - 5))}
                  disabled={penStrokeWidth <= 2}
                  className="w-7 h-7 rounded-lg bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 font-bold text-sm flex items-center justify-center disabled:opacity-30 cursor-pointer"
                >
                  -
                </button>
                <input
                  type="range"
                  min={4}
                  max={160}
                  step={2}
                  value={penStrokeWidth}
                  onChange={(e) => setPenStrokeWidth(parseInt(e.target.value, 10))}
                  className="flex-1 h-2 accent-emerald-600 cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => setPenStrokeWidth((prev) => Math.min(300, prev + 5))}
                  disabled={penStrokeWidth >= 300}
                  className="w-7 h-7 rounded-lg bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 font-bold text-sm flex items-center justify-center disabled:opacity-30 cursor-pointer"
                >
                  +
                </button>
              </div>

              <div>
                <span className="text-[10px] text-stone-500 dark:text-stone-400 mb-1 block">クイック太さ:</span>
                <div className="grid grid-cols-5 gap-1 font-mono text-[11px]">
                  {[15, 25, 40, 60, 80].map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setPenStrokeWidth(w)}
                      className={`py-1 rounded text-center transition-colors cursor-pointer ${
                        penStrokeWidth === w
                          ? 'bg-sky-600 text-white font-bold ring-1 ring-sky-400'
                          : 'bg-stone-100 dark:bg-stone-800/80 hover:bg-sky-100 dark:hover:bg-sky-950 text-stone-700 dark:text-stone-300'
                      }`}
                    >
                      {w}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowPenStrokeMenu(false);
                  handleFinishPartPenContour(false);
                }}
                disabled={activePenContour.nodes.length < 2}
                className="mt-1 w-full py-1.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-30 text-white font-bold text-xs flex items-center justify-center space-x-1.5 transition-colors cursor-pointer"
              >
                <CornerDownLeft className="w-3.5 h-3.5" />
                <span>この太さ ({penStrokeWidth}px) で線確定</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Finalize as closed path */}
      <button
        type="button"
        onClick={() => handleFinishPartPenContour(true)}
        disabled={activePenContour.nodes.length < 3}
        className="px-2.5 py-0.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center space-x-1 transition-colors disabled:opacity-30 whitespace-nowrap"
        title="パスを閉じて輪郭として確定する (Enter)"
      >
        <Check className="w-3 h-3 shrink-0" />
        <span>閉じて確定</span>
      </button>

      {/* Discard / Reset Path */}
      <button
        type="button"
        onClick={handleResetPartPenContour}
        className="p-1 rounded-full hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-600 dark:text-rose-400 transition-colors"
        title="作図中のパスを破棄・リセットする (Esc)"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>

      {/* Reset Position (only if moved) */}
      {penHudPos && (
        <button
          type="button"
          onClick={() => setPenHudPos(null)}
          className="p-1 rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-400 hover:text-stone-600 dark:hover:text-stone-300 transition-colors"
          title="位置を上部中央にリセット"
        >
          <RotateCcw className="w-2.5 h-2.5" />
        </button>
      )}
    </div>
  </div>
);

export const RadicalSelectionFloatingToolbar: React.FC<{
  toolMode: ToolMode;
  activePart: CustomPart | null;
  selectedNodeId: string | null;
  selectedContourId: string | null;
  handleToggleSelectedNodeType: () => void;
  handleDeleteSelectedNode: () => void;
  handleDuplicateSelectedContour: () => void;
  handleFlipSelectedContour: (axis: 'h' | 'v') => void;
  handleSmoothSelectedContour: () => void;
  handleDeleteSelectedContour: () => void;
}> = ({
  toolMode,
  activePart,
  selectedNodeId,
  selectedContourId,
  handleToggleSelectedNodeType,
  handleDeleteSelectedNode,
  handleDuplicateSelectedContour,
  handleFlipSelectedContour,
  handleSmoothSelectedContour,
  handleDeleteSelectedContour,
}) => {
  if (toolMode !== 'select' || (!selectedContourId && !selectedNodeId) || !activePart) {
    return null;
  }

  const getSelectedNodeType = (): NodeType | null => {
    if (!selectedContourId || !selectedNodeId) return null;
    const contour = activePart.contours.find((c) => c.id === selectedContourId);
    const node = contour?.nodes.find((n) => n.id === selectedNodeId);
    return node?.type || null;
  };

  const getContourNodeCount = (): number => {
    if (!selectedContourId) return 0;
    const contour = activePart.contours.find((c) => c.id === selectedContourId);
    return contour?.nodes.length || 0;
  };

  return (
    <div
      className="absolute z-20 top-4 left-1/2 -translate-x-1/2 max-sm:left-2 max-sm:right-2 max-sm:translate-x-0 max-sm:overflow-x-auto pointer-events-auto select-none"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div
        className="px-2.5 py-1.5 rounded-full border flex items-center space-x-1.5 text-xs max-sm:w-max bg-[var(--fcs-surface-card)]/95 border-[var(--fcs-border)] text-[var(--fcs-text)]"
      >
        {selectedNodeId && (
          <>
            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold px-1.5 border-r border-stone-200 dark:border-stone-700">
              選択頂点
            </span>
            <button
              onClick={handleToggleSelectedNodeType}
              className="px-2 py-0.5 rounded-full bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/70 dark:hover:bg-emerald-900 text-emerald-900 dark:text-emerald-200 font-semibold flex items-center space-x-1 transition-colors"
              title="直線角 ↔ Smooth曲線を切り替え"
            >
              <CircleDot className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              <span>{getSelectedNodeType() === 'smooth' ? '角に変更' : '曲線に変更'}</span>
            </button>
            <button
              onClick={handleDeleteSelectedNode}
              className="px-2 py-0.5 rounded-full bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/60 dark:hover:bg-rose-900 text-rose-700 dark:text-rose-300 font-semibold flex items-center space-x-1 transition-colors"
              title="選択した頂点を削除 (Delete)"
            >
              <Trash2 className="w-3 h-3 text-rose-500" />
              <span>頂点削除</span>
            </button>
            <div className="w-px h-3.5 bg-stone-300 dark:bg-stone-700 mx-0.5" />
          </>
        )}

        {selectedContourId && (
          <>
            <span className="text-[10px] text-sky-600 dark:text-sky-400 font-bold px-1.5 border-r border-stone-200 dark:border-stone-700">
              輪郭 ({getContourNodeCount()}点)
            </span>
            <button
              onClick={handleDuplicateSelectedContour}
              className="px-2 py-0.5 rounded-full bg-[var(--fcs-surface-subtle)] hover:bg-[var(--fcs-surface-hover)] text-[var(--fcs-text)] font-semibold flex items-center space-x-1 transition-colors"
              title="選択した輪郭を複製"
            >
              <Copy className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              <span>複製</span>
            </button>
            <button
              onClick={() => handleFlipSelectedContour('h')}
              className="px-2 py-0.5 rounded-full bg-[var(--fcs-surface-subtle)] hover:bg-[var(--fcs-surface-hover)] text-[var(--fcs-text)] font-semibold flex items-center space-x-1 transition-colors"
              title="左右反転"
            >
              <FlipHorizontal className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              <span>左右反転</span>
            </button>
            <button
              onClick={() => handleFlipSelectedContour('v')}
              className="px-2 py-0.5 rounded-full bg-[var(--fcs-surface-subtle)] hover:bg-[var(--fcs-surface-hover)] text-[var(--fcs-text)] font-semibold flex items-center space-x-1 transition-colors"
              title="上下反転"
            >
              <FlipVertical className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              <span>上下反転</span>
            </button>
            <button
              onClick={handleSmoothSelectedContour}
              className="px-2 py-0.5 rounded-full bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/70 dark:hover:bg-amber-900 text-amber-900 dark:text-amber-200 font-semibold flex items-center space-x-1 transition-colors"
              title="パスの頂点数を減らしてなめらかにする"
            >
              <Wand2 className="w-3 h-3 text-stone-600 dark:text-stone-300" />
              <span>滑らか化</span>
            </button>
            <button
              onClick={handleDeleteSelectedContour}
              className="px-2 py-0.5 rounded-full bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/60 dark:hover:bg-rose-900 text-rose-700 dark:text-rose-300 font-semibold flex items-center space-x-1 transition-colors"
              title="選択した輪郭を削除 (Delete)"
            >
              <Trash2 className="w-3 h-3 text-rose-500" />
              <span>削除</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
};

export const RadicalMobileQuickControls: React.FC<{
  handleUndo: () => void;
  handleRedo: () => void;
  undoStack: PathContour[][];
  redoStack: PathContour[][];
  zoom: number;
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  handleZoomStep?: (factor: number) => void;
  resetView: () => void;
}> = ({
  handleUndo,
  handleRedo,
  undoStack,
  redoStack,
  zoom,
  setZoom,
  handleZoomStep,
  resetView,
}) => (
  <div className="md:hidden absolute top-3 right-3 z-30 flex items-center space-x-1 bg-[var(--fcs-surface-card)] px-2 py-1 rounded-full border border-[var(--fcs-border)] text-xs max-sm:top-16">
    <button
      type="button"
      onClick={handleUndo}
      disabled={undoStack.length === 0}
      className="p-1 rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-30 text-stone-700 dark:text-stone-300"
      title="元に戻す"
    >
      <Undo2 className="w-3.5 h-3.5" />
    </button>
    <button
      type="button"
      onClick={handleRedo}
      disabled={redoStack.length === 0}
      className="p-1 rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-30 text-stone-700 dark:text-stone-300"
      title="やり直す"
    >
      <Redo2 className="w-3.5 h-3.5" />
    </button>
    <div className="w-[1px] h-3 bg-stone-300 dark:bg-stone-700 mx-0.5" />
    <button
      type="button"
      onClick={() =>
        handleZoomStep
          ? handleZoomStep(0.8)
          : setZoom((z) => Math.max(RADICAL_MIN_ZOOM, Number((z * 0.8).toFixed(2))))
      }
      className="p-1 rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300"
      title="縮小"
    >
      <ZoomOut className="w-3.5 h-3.5" />
    </button>
    <button
      type="button"
      onClick={resetView}
      className="px-1 text-[10px] font-mono tabular-nums font-bold text-stone-700 dark:text-emerald-300"
      title="全体表示 (フィット)"
    >
      {Math.round(zoom * 100)}%
    </button>
    <button
      type="button"
      onClick={() =>
        handleZoomStep
          ? handleZoomStep(1.25)
          : setZoom((z) => Math.min(RADICAL_MAX_ZOOM, Number((z * 1.25).toFixed(2))))
      }
      className="p-1 rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300"
      title="拡大"
    >
      <ZoomIn className="w-3.5 h-3.5" />
    </button>
  </div>
);
