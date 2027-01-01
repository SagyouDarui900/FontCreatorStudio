import React from 'react';
import { PenTool, RotateCcw, Undo2 } from 'lucide-react';
import { UserPenPreset } from '../../types';
import { usePenScratchpad } from './usePenScratchpad';

interface PenScratchpadProps {
  workingPreset: UserPenPreset;
  isLight: boolean;
  mobileView: 'params' | 'scratchpad';
  showToast: (msg: string) => void;
}

export const PenScratchpad: React.FC<PenScratchpadProps> = ({
  workingPreset,
  isLight,
  mobileView,
  showToast,
}) => {
  const {
    containerRef,
    scratchpadCanvasRef,
    livePressure,
    strokeCount,
    handleScratchpadPointerDown,
    handleScratchpadPointerMove,
    handleScratchpadPointerUp,
    handleScratchpadPointerCancel,
    handleScratchpadLostPointerCapture,
    handleUndoScratchpad,
    handleClearScratchpad,
  } = usePenScratchpad({ workingPreset, isLight, mobileView, showToast });

  return (
    <div
      className={`w-full md:w-68 lg:w-72 border-t md:border-t-0 md:border-l border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-[var(--fcs-surface-inset)]/60 p-2 flex flex-col shrink-0 ${
        mobileView === 'params' ? 'hidden md:flex' : 'flex'
      }`}
    >
      <div className="flex items-center justify-between pb-1.5">
        <span className="text-xs font-bold text-stone-700 dark:text-stone-300 flex items-center space-x-1">
          <PenTool className="w-3.5 h-3.5 text-emerald-500" />
          <span>試し書きキャンバス</span>
        </span>
        <div className="flex items-center space-x-1">
          <button
            type="button"
            onClick={handleUndoScratchpad}
            disabled={strokeCount === 0}
            className="p-1 rounded hover:bg-stone-200 dark:hover:bg-stone-800 text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
            title="直前の1画を取り消す"
            aria-label="直前の1画を取り消す"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleClearScratchpad}
            disabled={strokeCount === 0}
            className="p-1 rounded hover:bg-stone-200 dark:hover:bg-stone-800 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
            title="試し書きを消去"
            aria-label="試し書きを消去"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Canvas Scratchpad Container */}
      <div
        ref={containerRef}
        className="relative flex-1 rounded-lg border border-stone-200 dark:border-stone-800 overflow-hidden bg-white dark:bg-stone-950 min-h-[180px]"
      >
        <canvas
          ref={scratchpadCanvasRef}
          width={320}
          height={400}
          onPointerDown={handleScratchpadPointerDown}
          onPointerMove={handleScratchpadPointerMove}
          onPointerUp={handleScratchpadPointerUp}
          onPointerCancel={handleScratchpadPointerCancel}
          onLostPointerCapture={handleScratchpadLostPointerCapture}
          className="w-full h-full cursor-crosshair touch-none block"
        />
        <div className="absolute bottom-1.5 right-2 text-[10px] text-stone-400 dark:text-stone-600 pointer-events-none">
          マウス・ペン・タッチ対応
        </div>
      </div>

      {/* Live Pressure Meter */}
      <div className="pt-1.5 flex items-center space-x-2 text-[10px] text-stone-500">
        <span>リアルタイム筆圧:</span>
        <div className="flex-1 h-1.5 bg-stone-200 dark:bg-stone-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-emerald-500"
            style={{ width: `${Math.round(livePressure * 100)}%` }}
          />
        </div>
        <span className="font-mono tabular-nums w-8 text-right font-bold text-emerald-600 dark:text-emerald-400">
          {Math.round(livePressure * 100)}%
        </span>
      </div>
    </div>
  );
};

