import React from 'react';
import { ChevronRight, ChevronUp, Lock, Unlock, X } from 'lucide-react';

export interface SubToolbarPinnedRightProps {
  subToolbarCanScrollRight: boolean;
  onScrollRight: () => void;
  customGuidelinesCount: number;
  setShowMobileGuidesSheet?: (show: boolean) => void;
  lockGuidelines: boolean;
  setLockGuidelines: (locked: boolean) => void;
  isLight: boolean;
  showCanvasToast: (msg: string) => void;
  handleClearAllGuidelines: () => void;
  handleToggleSubToolbar: () => void;
}

export const SubToolbarPinnedRight: React.FC<SubToolbarPinnedRightProps> = ({
  subToolbarCanScrollRight,
  onScrollRight,
  customGuidelinesCount,
  setShowMobileGuidesSheet,
  lockGuidelines,
  setLockGuidelines,
  isLight,
  showCanvasToast,
  handleClearAllGuidelines,
  handleToggleSubToolbar,
}) => (
  <div className="flex items-center space-x-1 shrink-0">
    <button
      type="button"
      onClick={onScrollRight}
      disabled={!subToolbarCanScrollRight}
      className="shrink-0 flex items-center justify-center w-6 h-7 rounded bg-stone-200/95 dark:bg-stone-800/95 hover:bg-emerald-100 dark:hover:bg-emerald-950/80 text-stone-700 dark:text-emerald-300 border border-stone-300/80 dark:border-stone-700/80 cursor-pointer disabled:opacity-30 disabled:cursor-default"
      title="ツールバーを右へスクロール"
      aria-label="ツールバーを右へスクロール"
    >
      <ChevronRight className="w-3.5 h-3.5" />
    </button>

    {/* Custom Guidelines Lock & Clear */}
    {customGuidelinesCount > 0 && (
      <>
        {setShowMobileGuidesSheet && (
          <button
            type="button"
            onClick={() => setShowMobileGuidesSheet(true)}
            className={`sm:hidden px-1.5 py-1 rounded border flex items-center space-x-1 text-[10px] font-bold cursor-pointer ${
              lockGuidelines
                ? isLight
                  ? 'bg-stone-100 border-stone-300 text-stone-600'
                  : 'bg-stone-800 border-stone-700 text-stone-300'
                : 'bg-amber-100 dark:bg-amber-950 border-amber-400 text-amber-900 dark:text-amber-200'
            }`}
            title="カスタムガイド線の固定・消去設定"
          >
            {lockGuidelines ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
            <span>ガイド({customGuidelinesCount})</span>
          </button>
        )}
        <div className="hidden sm:flex items-center space-x-1 pl-1 border-l border-stone-200 dark:border-stone-700">
          <button
            type="button"
            onClick={() => {
              const nextLocked = !lockGuidelines;
              setLockGuidelines(nextLocked);
              showCanvasToast(
                nextLocked ? 'ガイド線をロックしました' : 'ガイド線のロックを解除しました (移動可能)'
              );
            }}
            aria-pressed={lockGuidelines}
            className={`px-1.5 py-1 rounded border flex items-center space-x-1 text-xs font-bold cursor-pointer ${
              lockGuidelines
                ? isLight
                  ? 'bg-stone-100 border-stone-300 text-stone-600'
                  : 'bg-stone-800 border-stone-700 text-stone-300'
                : 'bg-amber-100 dark:bg-amber-950 border-amber-400 text-amber-900 dark:text-amber-200'
            }`}
            title={
              lockGuidelines
                ? 'ガイド線ロック中 (クリックで移動可能に解除)'
                : 'ガイド線移動可能 (クリックでロック)'
            }
          >
            {lockGuidelines ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            <span className="text-[10px]">{lockGuidelines ? 'ガイド固定' : '移動可能'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              handleClearAllGuidelines();
            }}
            className="p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-950 text-stone-400 hover:text-rose-600 cursor-pointer"
            title="カスタムガイド線を全消去（確認あり）"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </>
    )}

    {/* Collapse Subtoolbar button */}
    <button
      type="button"
      onClick={handleToggleSubToolbar}
      className="w-7 h-7 flex items-center justify-center rounded hover:bg-stone-200 dark:hover:bg-[var(--fcs-surface-hover)] text-stone-400 hover:text-stone-700 dark:hover:text-emerald-300 cursor-pointer"
      title="サブツールバーを折りたたむ (作図キャンバスを広く使う)"
      aria-label="サブツールバーを折りたたむ"
    >
      <ChevronUp className="w-3.5 h-3.5" />
    </button>
  </div>
);
