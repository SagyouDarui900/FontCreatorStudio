import React from 'react';
import {
  Type,
  Upload,
  RotateCcw,
  Sparkles,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';

interface PixelMobileTraceSectionProps {
  isLight: boolean;
  showTrace: boolean;
  setShowTrace: (val: boolean) => void;
  traceSource: 'font' | 'image';
  setTraceSource?: (src: 'font' | 'image') => void;
  traceChar: string;
  setTraceChar?: (c: string) => void;
  traceFontFamily: string;
  setTraceFontFamily?: (f: string) => void;
  traceImageSrc: string | null;
  setTraceImageSrc?: (s: string | null) => void;
  onClearTraceImage?: () => void;
  traceOpacity: number;
  setTraceOpacity?: (val: number) => void;
  traceScale: number;
  setTraceScale?: (val: number) => void;
  traceOffsetX: number;
  setTraceOffsetX?: React.Dispatch<React.SetStateAction<number>>;
  traceOffsetY: number;
  setTraceOffsetY?: React.Dispatch<React.SetStateAction<number>>;
  traceThreshold: number;
  setTraceThreshold?: (val: number) => void;
  handleAutoBinarizeTrace?: () => void;
  fileInputRef?: React.RefObject<HTMLInputElement | null>;
  traceImageRef?: React.MutableRefObject<HTMLImageElement | null>;
  onReturnToCanvas?: () => void;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const PixelMobileTraceSection: React.FC<PixelMobileTraceSectionProps> = ({
  isLight,
  showTrace,
  setShowTrace,
  traceSource,
  setTraceSource,
  traceChar,
  setTraceChar,
  traceFontFamily,
  setTraceFontFamily,
  traceImageSrc,
  setTraceImageSrc,
  onClearTraceImage,
  traceOpacity,
  setTraceOpacity,
  traceScale,
  setTraceScale,
  traceOffsetX,
  setTraceOffsetX,
  traceOffsetY,
  setTraceOffsetY,
  traceThreshold,
  setTraceThreshold,
  handleAutoBinarizeTrace,
  fileInputRef,
  traceImageRef,
  onReturnToCanvas,
  onShowToast,
}) => (
  <div
    className={`p-3 rounded-none border space-y-3 ${
      isLight ? 'bg-white border-stone-200 text-stone-900' : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-100'
    }`}
  >
    <div className="flex items-center justify-between text-xs font-bold text-emerald-700 dark:text-emerald-400">
      <span className="flex items-center gap-1.5 min-w-0">
        <span className="truncate">下絵・トレース参照レイヤー</span>
      </span>
      <label className="flex items-center gap-1.5 cursor-pointer font-bold text-xs shrink-0 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-1 rounded-none border border-emerald-200 dark:border-emerald-800">
        <input
          type="checkbox"
          checked={showTrace}
          onChange={(e) => setShowTrace(e.target.checked)}
          className="accent-emerald-600 cursor-pointer w-4 h-4"
        />
        <span>下絵を表示</span>
      </label>
    </div>

    {setTraceSource && (
      <div className="flex gap-2">
        <button
          onClick={() => setTraceSource('font')}
          className={`flex-1 py-2 px-2 text-xs font-bold border rounded-none transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
            traceSource === 'font'
              ? 'bg-emerald-600 text-white border-emerald-600'
              : isLight
              ? 'bg-stone-50 border-stone-300 hover:bg-stone-100 text-stone-700'
              : 'bg-[var(--fcs-surface-card)] border-stone-700 hover:bg-[var(--fcs-surface-hover)] text-stone-300'
          }`}
        >
          <Type className="w-3.5 h-3.5" />
          <span>システム文字</span>
        </button>
        <button
          onClick={() => {
            setTraceSource('image');
            fileInputRef?.current?.click();
          }}
          className={`flex-1 py-2 px-2 text-xs font-bold border rounded-none transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
            traceSource === 'image'
              ? 'bg-emerald-600 text-white border-emerald-600'
              : isLight
              ? 'bg-stone-50 border-stone-300 hover:bg-stone-100 text-stone-700'
              : 'bg-[var(--fcs-surface-card)] border-stone-700 hover:bg-[var(--fcs-surface-hover)] text-stone-300'
          }`}
        >
          <Upload className="w-3.5 h-3.5" />
          <span>画像ファイル読込</span>
        </button>
      </div>
    )}

    {traceSource === 'font' ? (
      <div className="space-y-2 p-2.5 rounded-none border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[var(--fcs-surface-inset)]">
        <span className="text-[11px] font-bold opacity-75">参照文字 & フォント書体:</span>
        <div className="flex gap-2">
          <input
            type="text"
            value={traceChar}
            onChange={(e) => setTraceChar?.(e.target.value)}
            placeholder="文字"
            className="w-14 text-center font-bold text-sm py-1.5 rounded-none border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900"
          />
          <select
            value={traceFontFamily}
            onChange={(e) => setTraceFontFamily?.(e.target.value)}
            className="flex-1 text-xs py-1.5 px-2 rounded-none border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 font-medium"
          >
            <option value="sans-serif">ゴシック体 (Sans-serif)</option>
            <option value="serif">明朝体 (Serif)</option>
            <option value="monospace">等幅フォント (Monospace)</option>
            <option value="cursive">筆記・手書き風 (Cursive)</option>
          </select>
        </div>
      </div>
    ) : (
      <div className="p-2.5 rounded-none border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[var(--fcs-surface-inset)] space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold opacity-75">読み込み中の画像:</span>
          <span
            className={`text-[10.5px] font-bold px-2 py-0.5 rounded-none ${
              traceImageSrc
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
            }`}
          >
            {traceImageSrc ? '画像セット済み' : '未選択'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => fileInputRef?.current?.click()}
            className="flex-1 py-1.5 px-2.5 text-xs font-bold border border-emerald-600 bg-emerald-600 text-white rounded-none flex items-center justify-center gap-1 active:scale-95 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>画像を変更・再選択</span>
          </button>
          {traceImageSrc && (onClearTraceImage || setTraceImageSrc) && (
            <button
              onClick={() => {
                if (onClearTraceImage) {
                  onClearTraceImage();
                } else {
                  setTraceImageSrc?.(null);
                  if (traceImageRef) traceImageRef.current = null;
                }
                onShowToast('下絵画像をクリアしました', 'info');
              }}
              className="px-2.5 py-1.5 text-xs font-bold border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-none active:scale-95 cursor-pointer"
            >
              クリア
            </button>
          )}
        </div>
      </div>
    )}

    {/* Sliders */}
    {setTraceOpacity && setTraceScale && (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <div className="space-y-1 text-xs">
          <div className="flex justify-between items-center">
            <span className="font-bold opacity-75">下絵の透明度:</span>
            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
              {traceOpacity}%
            </span>
          </div>
          <input
            type="range"
            min="10"
            max="100"
            value={traceOpacity}
            onChange={(e) => setTraceOpacity(parseInt(e.target.value, 10))}
            className="w-full accent-emerald-600 cursor-pointer h-2"
          />
        </div>

        <div className="space-y-1 text-xs">
          <div className="flex justify-between items-center">
            <span className="font-bold opacity-75">下絵の拡大率:</span>
            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
              {traceScale}%
            </span>
          </div>
          <input
            type="range"
            min="50"
            max="150"
            value={traceScale}
            onChange={(e) => setTraceScale(parseInt(e.target.value, 10))}
            className="w-full accent-emerald-600 cursor-pointer h-2"
          />
        </div>
      </div>
    )}

    {/* Position Offset Controls */}
    {setTraceOffsetX && setTraceOffsetY && (
      <div className="p-2.5 rounded-none border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[var(--fcs-surface-inset)] space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold opacity-75">下絵位置の微調整 (X/Y):</span>
          <span className="font-mono text-[11px]">
            X: {traceOffsetX > 0 ? `+${traceOffsetX}` : traceOffsetX}, Y:{' '}
            {traceOffsetY > 0 ? `+${traceOffsetY}` : traceOffsetY}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              onClick={() => setTraceOffsetX((prev) => prev - 1)}
              className="w-8 h-8 rounded-none border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 flex items-center justify-center font-bold text-xs active:scale-95 cursor-pointer"
              title="左へ移動"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setTraceOffsetX((prev) => prev + 1)}
              className="w-8 h-8 rounded-none border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 flex items-center justify-center font-bold text-xs active:scale-95 cursor-pointer"
              title="右へ移動"
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setTraceOffsetY((prev) => prev - 1)}
              className="w-8 h-8 rounded-none border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 flex items-center justify-center font-bold text-xs active:scale-95 cursor-pointer"
              title="上へ移動"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setTraceOffsetY((prev) => prev + 1)}
              className="w-8 h-8 rounded-none border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 flex items-center justify-center font-bold text-xs active:scale-95 cursor-pointer"
              title="下へ移動"
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
          </div>

          {(traceOffsetX !== 0 || traceOffsetY !== 0) && (
            <button
              onClick={() => {
                setTraceOffsetX(0);
                setTraceOffsetY(0);
              }}
              className="px-2 py-1 text-xs font-bold border border-stone-300 dark:border-stone-700 rounded-none hover:bg-stone-200 dark:hover:bg-stone-800 flex items-center gap-1 active:scale-95 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>中央揃え</span>
            </button>
          )}
        </div>
      </div>
    )}

    {/* Binarization & Auto Convert */}
    {setTraceThreshold && handleAutoBinarizeTrace && (
      <div className="space-y-2 pt-1">
        <div className="space-y-1 text-xs">
          <div className="flex justify-between items-center">
            <span className="font-bold opacity-75">自動ドット化の抽出感度 (閾値):</span>
            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
              {traceThreshold} / 255
            </span>
          </div>
          <input
            type="range"
            min="10"
            max="245"
            value={traceThreshold}
            onChange={(e) => setTraceThreshold(parseInt(e.target.value, 10))}
            className="w-full accent-emerald-600 cursor-pointer h-2"
          />
        </div>

        <button
          onClick={() => {
            handleAutoBinarizeTrace();
            if (onReturnToCanvas && (traceSource !== 'image' || traceImageRef?.current)) {
              onReturnToCanvas();
            }
          }}
          className="w-full py-3 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs rounded-none flex items-center justify-center space-x-2 active:scale-95 cursor-pointer border border-emerald-500 transition-colors"
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>下絵から自動ドット化してキャンバスへ</span>
        </button>
      </div>
    )}
  </div>
);
