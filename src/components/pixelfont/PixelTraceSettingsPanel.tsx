import React from 'react';
import {
  X,
  ImageIcon,
  Type,
  Upload,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { ThemeClasses } from '../../utils/theme';

export interface PixelTraceSettingsPanelProps {
  isLight: boolean;
  themeClasses: ThemeClasses;
  showTrace: boolean;
  setShowTrace: (value: boolean) => void;
  traceSource: 'font' | 'image';
  setTraceSource: (source: 'font' | 'image') => void;
  traceChar: string;
  setTraceChar: (value: string) => void;
  traceFontFamily: string;
  setTraceFontFamily: (value: string) => void;
  traceImageSrc: string | null;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  onClearTraceImage: () => void;
  traceOpacity: number;
  setTraceOpacity: (value: number) => void;
  traceScale: number;
  setTraceScale: (value: number) => void;
  traceOffsetX: number;
  setTraceOffsetX: React.Dispatch<React.SetStateAction<number>>;
  traceOffsetY: number;
  setTraceOffsetY: React.Dispatch<React.SetStateAction<number>>;
  traceThreshold: number;
  setTraceThreshold: (value: number) => void;
  isCurrentGlyphLocked: boolean;
  onAutoBinarizeTrace: () => void;
  onClose: () => void;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const PixelTraceSettingsPanel: React.FC<PixelTraceSettingsPanelProps> = ({
  isLight,
  themeClasses,
  showTrace,
  setShowTrace,
  traceSource,
  setTraceSource,
  traceChar,
  setTraceChar,
  traceFontFamily,
  setTraceFontFamily,
  traceImageSrc,
  fileInputRef,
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
  isCurrentGlyphLocked,
  onAutoBinarizeTrace,
  onClose,
  onShowToast,
}) => (
  <div
    className={`hidden md:flex w-64 border-l-2 p-3 flex-col gap-3 shrink-0 overflow-y-auto ${
      isLight ? 'bg-stone-50 border-stone-300 text-stone-900' : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border-strong)] text-emerald-100'
    }`}
  >
    <div className="flex items-center justify-between border-b border-stone-300 dark:border-stone-800 pb-2">
      <span className={`flex items-center gap-1.5 text-xs font-extrabold ${themeClasses.accentText}`}>
        <ImageIcon className="w-4 h-4" />
        <span>下絵・トレース設定</span>
      </span>
      <button
        onClick={onClose}
        className="p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
        title="下絵設定を閉じる"
      >
        <X className="w-4 h-4" />
      </button>
    </div>

    <label className="flex items-center justify-between p-2 border border-stone-300 dark:border-stone-800 bg-white dark:bg-[var(--fcs-surface)] text-xs font-bold cursor-pointer">
      <span>キャンバスに下絵を表示</span>
      <input
        type="checkbox"
        checked={showTrace}
        onChange={(e) => setShowTrace(e.target.checked)}
        className="accent-emerald-600 cursor-pointer w-4 h-4"
      />
    </label>

    <div className="flex gap-1.5">
      <button
        onClick={() => setTraceSource('font')}
        className={`flex-1 py-1.5 px-2 text-xs font-bold border flex items-center justify-center gap-1 cursor-pointer ${
          traceSource === 'font'
            ? themeClasses.activeTool
            : isLight
            ? 'bg-white border-stone-300 text-stone-700 hover:bg-stone-100'
            : 'bg-[var(--fcs-surface)] border-stone-700 text-stone-300 hover:bg-[var(--fcs-surface-hover)]'
        }`}
      >
        <Type className="w-3.5 h-3.5" />
        <span>システム文字</span>
      </button>
      <button
        onClick={() => {
          setTraceSource('image');
          if (!traceImageSrc) {
            fileInputRef.current?.click();
          }
        }}
        className={`flex-1 py-1.5 px-2 text-xs font-bold border flex items-center justify-center gap-1 cursor-pointer ${
          traceSource === 'image'
            ? themeClasses.activeTool
            : isLight
            ? 'bg-white border-stone-300 text-stone-700 hover:bg-stone-100'
            : 'bg-[var(--fcs-surface)] border-stone-700 text-stone-300 hover:bg-[var(--fcs-surface-hover)]'
        }`}
      >
        <Upload className="w-3.5 h-3.5" />
        <span>画像読込</span>
      </button>
    </div>

    {traceSource === 'font' ? (
      <div className="space-y-2 p-2 border border-stone-300 dark:border-stone-800 bg-white dark:bg-[var(--fcs-surface)]">
        <div className="text-[11px] font-bold opacity-75">参照文字・書体:</div>
        <div className="flex gap-1.5">
          <input
            type="text"
            value={traceChar}
            onChange={(e) => setTraceChar(e.target.value)}
            placeholder="文字"
            className="w-12 text-center font-bold text-sm py-1 border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900"
          />
          <select
            value={traceFontFamily}
            onChange={(e) => setTraceFontFamily(e.target.value)}
            className="flex-1 text-xs py-1 px-1.5 border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900"
          >
            <option value="sans-serif">ゴシック体</option>
            <option value="serif">明朝体</option>
            <option value="monospace">等幅</option>
            <option value="cursive">手書き風</option>
          </select>
        </div>
      </div>
    ) : (
      <div className="space-y-2 p-2 border border-stone-300 dark:border-stone-800 bg-white dark:bg-[var(--fcs-surface)]">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-bold opacity-75">画像ファイル:</span>
          <span className={`font-bold ${themeClasses.accentText}`}>
            {traceImageSrc ? '読込済み' : '未選択'}
          </span>
        </div>
        <div className="flex gap-1.5">
          <button
            onClick={() => fileInputRef.current?.click()}
            className={`flex-1 py-1.5 px-2 text-xs font-bold border flex items-center justify-center gap-1 cursor-pointer ${themeClasses.accentBtn} ${themeClasses.accentBorder}`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>画像選択</span>
          </button>
          {traceImageSrc && (
            <button
              onClick={() => {
                onClearTraceImage();
                onShowToast('下絵画像をクリアしました', 'info');
              }}
              className="px-2 py-1.5 text-xs font-bold border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 cursor-pointer"
            >
              クリア
            </button>
          )}
        </div>
      </div>
    )}

    <div className="space-y-1 text-xs">
      <div className="flex justify-between">
        <span className="font-bold opacity-75">透明度:</span>
        <span className={`font-mono font-bold ${themeClasses.accentText}`}>{traceOpacity}%</span>
      </div>
      <input
        type="range"
        min="10"
        max="100"
        value={traceOpacity}
        onChange={(e) => setTraceOpacity(parseInt(e.target.value, 10))}
        className="w-full accent-emerald-600 cursor-pointer"
      />
    </div>

    <div className="space-y-1 text-xs">
      <div className="flex justify-between">
        <span className="font-bold opacity-75">拡大率:</span>
        <span className={`font-mono font-bold ${themeClasses.accentText}`}>{traceScale}%</span>
      </div>
      <input
        type="range"
        min="50"
        max="150"
        value={traceScale}
        onChange={(e) => setTraceScale(parseInt(e.target.value, 10))}
        className="w-full accent-emerald-600 cursor-pointer"
      />
    </div>

    <div className="space-y-1.5 p-2 border border-stone-300 dark:border-stone-800 bg-white dark:bg-[var(--fcs-surface)] text-xs">
      <div className="flex justify-between">
        <span className="font-bold opacity-75">位置調整 (X/Y):</span>
        <span className="font-mono text-[11px]">
          {traceOffsetX}, {traceOffsetY}
        </span>
      </div>
      <div className="flex items-center justify-between gap-1">
        <div className="flex items-center gap-1">
          <button
            onClick={() => setTraceOffsetX((v) => v - 1)}
            className="p-1.5 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            title="左へ"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setTraceOffsetX((v) => v + 1)}
            className="p-1.5 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            title="右へ"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setTraceOffsetY((v) => v - 1)}
            className="p-1.5 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            title="上へ"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setTraceOffsetY((v) => v + 1)}
            className="p-1.5 border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            title="下へ"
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
            className="px-2 py-1 text-[11px] font-bold border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>戻す</span>
          </button>
        )}
      </div>
    </div>

    <div className="space-y-1 text-xs">
      <div className="flex justify-between">
        <span className="font-bold opacity-75">抽出感度 (閾値):</span>
        <span className={`font-mono font-bold ${themeClasses.accentText}`}>
          {traceThreshold} / 255
        </span>
      </div>
      <input
        type="range"
        min="10"
        max="245"
        value={traceThreshold}
        onChange={(e) => setTraceThreshold(parseInt(e.target.value, 10))}
        className="w-full accent-emerald-600 cursor-pointer"
      />
    </div>

    <button
      onClick={onAutoBinarizeTrace}
      disabled={isCurrentGlyphLocked}
      className={`w-full py-2 px-3 font-black text-xs flex items-center justify-center gap-1.5 border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${themeClasses.accentBtn} ${themeClasses.accentBorder}`}
    >
      <Sparkles className="w-4 h-4 shrink-0" />
      <span>下絵から自動ドット化</span>
    </button>
  </div>
);
