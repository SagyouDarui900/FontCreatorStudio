import React from 'react';
import { Merge, Layers } from 'lucide-react';
import type { FillRegionMode } from '../../../utils/path';

interface FillSubToolbarProps {
  fillMode: FillRegionMode;
  setFillMode: (mode: FillRegionMode) => void;
  showCanvasToast?: (msg: string, sub?: string) => void;
}

export const FillSubToolbar: React.FC<FillSubToolbarProps> = ({
  fillMode,
  setFillMode,
  showCanvasToast,
}) => {
  return (
    <div className="flex items-center space-x-1.5 ml-1 pl-1.5 border-l border-stone-200 dark:border-stone-700 shrink-0">
      <div className="flex items-center bg-stone-100 dark:bg-stone-800 p-0.5 rounded border border-stone-300/80 dark:border-stone-700">
        <button
          type="button"
          onClick={() => {
            setFillMode('merge');
            showCanvasToast?.(
              '塗りつぶし: 自動結合モード',
              '閉鎖領域を周囲の輪郭と合体し、穴クリック時は中抜きを埋めます'
            );
          }}
          aria-pressed={fillMode === 'merge'}
          className={`px-2.5 py-0.5 rounded text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
            fillMode === 'merge'
              ? 'bg-emerald-600 text-white'
              : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white'
          }`}
          title="塗りつぶした領域を周囲の輪郭と自動結合し、既存の穴は中抜きを埋めます"
        >
          <Merge className="w-3 h-3 shrink-0" />
          <span>結合して塗る</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setFillMode('separate');
            showCanvasToast?.(
              '塗りつぶし: 新規輪郭モード',
              '既存の線や輪郭を残したまま独立した新しい閉輪郭を追加します'
            );
          }}
          aria-pressed={fillMode === 'separate'}
          className={`px-2.5 py-0.5 rounded text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
            fillMode === 'separate'
              ? 'bg-emerald-600 text-white'
              : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white'
          }`}
          title="既存の輪郭を残したまま独立した新しい閉じた輪郭として追加します"
        >
          <Layers className="w-3 h-3 shrink-0" />
          <span>新規輪郭</span>
        </button>
      </div>
      <span className="hidden lg:inline text-[11px] text-stone-500 dark:text-stone-400 whitespace-nowrap">
        厳密に閉じた領域・穴をクリックして塗りつぶし
      </span>
    </div>
  );
};
