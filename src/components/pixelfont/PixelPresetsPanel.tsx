import React, { useState, useEffect } from 'react';
import {
  Check,
  Minus,
  Plus,
  Type,
  Upload,
  RotateCcw,
  Sparkles,
  Pencil,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { PixelGridPreset, PixelDotShape } from './types';
import { PRESET_SIZES } from './constants';

interface PixelPresetsPanelProps {
  preset: PixelGridPreset;
  onPresetSelect: (p: PixelGridPreset, options?: { notifyOnApply?: boolean }) => boolean | void;
  gridWidth: number;
  setGridWidth: (w: number) => void;
  gridHeight: number;
  setGridHeight: (h: number) => void;
  onRequestGridSizeChange?: (w: number, h: number) => boolean;
  sizeResetNonce?: number;
  loadGlyphPixelGrid: (u: number, w: number, h: number) => void;
  currentUnicode: number;
  dotShape: PixelDotShape;
  setDotShape: (s: PixelDotShape) => void;
  autoSaveGlyph: (
    g: Uint8Array,
    u?: number,
    customW?: number,
    customH?: number,
    customDotShape?: PixelDotShape,
    customMergeContours?: boolean,
    options?: { onlyIfPixelGlyph?: boolean }
  ) => void;
  grid: Uint8Array;
  isLight: boolean;
  isMobile?: boolean;
  onReturnToCanvas?: () => void;
  showTrace?: boolean;
  setShowTrace?: (val: boolean) => void;
  traceSource?: 'font' | 'image';
  setTraceSource?: (src: 'font' | 'image') => void;
  traceChar?: string;
  setTraceChar?: (c: string) => void;
  traceFontFamily?: string;
  setTraceFontFamily?: (f: string) => void;
  traceImageSrc?: string | null;
  setTraceImageSrc?: (s: string | null) => void;
  onClearTraceImage?: () => void;
  traceOpacity?: number;
  setTraceOpacity?: (val: number) => void;
  traceScale?: number;
  setTraceScale?: (val: number) => void;
  traceOffsetX?: number;
  setTraceOffsetX?: React.Dispatch<React.SetStateAction<number>>;
  traceOffsetY?: number;
  setTraceOffsetY?: React.Dispatch<React.SetStateAction<number>>;
  traceThreshold?: number;
  setTraceThreshold?: (val: number) => void;
  handleAutoBinarizeTrace?: () => void;
  fileInputRef?: React.RefObject<HTMLInputElement | null>;
  traceImageRef?: React.MutableRefObject<HTMLImageElement | null>;
  showGridLines?: boolean;
  setShowGridLines?: (val: boolean) => void;
  showSubdivisions?: boolean;
  setShowSubdivisions?: (val: boolean) => void;
  symmetryH?: boolean;
  setSymmetryH?: (val: boolean) => void;
  symmetryV?: boolean;
  setSymmetryV?: (val: boolean) => void;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

// Custom size input: typing never clamps the intermediate value. The
// value is clamped to 3..128 only when the input is committed (blur or
// Enter), so values such as "1" on the way to "16" stay editable.
function CustomSizeInput({
  value,
  onCommit,
  className,
  resetNonce = 0,
}: {
  value: number;
  onCommit: (value: number) => void;
  className?: string;
  resetNonce?: number;
}) {
  const safeValue = Number.isFinite(value) ? value : 16;
  const [text, setText] = useState(String(safeValue));
  useEffect(() => {
    setText(String(safeValue));
  }, [safeValue, resetNonce]);
  const commit = () => {
    const parsed = parseInt(text, 10);
    if (Number.isFinite(parsed)) {
      onCommit(Math.max(3, Math.min(128, parsed)));
    } else {
      setText(String(safeValue));
    }
  };
  return (
    <input
      type="number"
      min="3"
      max="128"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit();
        }
      }}
      className={className}
    />
  );
}

export const PixelPresetsPanel: React.FC<PixelPresetsPanelProps> = React.memo(({
  preset,
  onPresetSelect,
  gridWidth,
  setGridWidth,
  gridHeight,
  setGridHeight,
  onRequestGridSizeChange,
  sizeResetNonce = 0,
  currentUnicode,
  dotShape,
  setDotShape,
  autoSaveGlyph,
  grid,
  isLight,
  isMobile = false,
  onReturnToCanvas,
  showTrace = false,
  setShowTrace,
  traceSource = 'font',
  setTraceSource,
  traceChar = '',
  setTraceChar,
  traceFontFamily = 'sans-serif',
  setTraceFontFamily,
  traceImageSrc = null,
  setTraceImageSrc,
  onClearTraceImage,
  traceOpacity = 35,
  setTraceOpacity,
  traceScale = 100,
  setTraceScale,
  traceOffsetX = 0,
  setTraceOffsetX,
  traceOffsetY = 0,
  setTraceOffsetY,
  traceThreshold = 128,
  setTraceThreshold,
  handleAutoBinarizeTrace,
  fileInputRef,
  traceImageRef,
  showGridLines = true,
  setShowGridLines,
  showSubdivisions = true,
  setShowSubdivisions,
  symmetryH = false,
  setSymmetryH,
  symmetryV = false,
  setSymmetryV,
  onShowToast,
}) => {
  // Route size changes through the confirming handler when provided, so
  // a size change asks first and keeps the previous state in Undo history.
  const changeGridSize = (w: number, h: number) => {
    if (onRequestGridSizeChange) {
      onRequestGridSizeChange(w, h);
    } else {
      setGridWidth(w);
      setGridHeight(h);
    }
  };

  if (isMobile) {
    return (
      <div
        className={`flex md:hidden flex-1 flex-col overflow-y-auto overflow-x-auto p-3 sm:p-4 pb-24 touch-pan-x touch-pan-y ${
          isLight ? 'bg-stone-50 text-stone-900' : 'bg-[var(--fcs-surface-inset)] text-emerald-100'
        }`}
      >
        <div className="w-full min-w-[320px] max-sm:min-w-0 sm:min-w-[360px] max-w-2xl mx-auto space-y-3.5">
          {/* Top Quick Status & Return to Canvas Bar */}
          <div
            className={`p-2.5 rounded-none border flex items-center justify-between gap-2 shrink-0 ${
              isLight ? 'bg-white border-stone-200' : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)]'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-mono font-extrabold text-xs text-emerald-700 dark:text-emerald-400 shrink-0">
                {gridWidth}×{gridHeight}
              </span>
              <span className="text-[11px] opacity-60 shrink-0">|</span>
              <span className="text-[11px] font-bold truncate">
                {dotShape === 'square'
                  ? '■ 正方形'
                  : dotShape === 'round'
                  ? '● 円形'
                  : dotShape === 'squircle'
                  ? '▢ 角丸'
                  : '◆ 菱形'}
              </span>
              <span className="text-[11px] opacity-60 shrink-0">|</span>
              <span
                className={`text-[10px] font-bold px-1.5 py-0.5 shrink-0 ${
                  showTrace
                    ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                    : 'bg-stone-100 dark:bg-stone-800 text-stone-500'
                }`}
              >
                {showTrace ? '下絵ON' : '下絵OFF'}
              </span>
            </div>

            {onReturnToCanvas && (
              <button
                onClick={onReturnToCanvas}
                className="px-2.5 py-1 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>作図へ</span>
              </button>
            )}
          </div>

          {/* 1. Resolution Presets */}
          <div
            className={`p-3 border space-y-2.5 ${
              isLight ? 'bg-white border-stone-200 text-stone-900' : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-100'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-bold text-emerald-700 dark:text-emerald-400">
              <span className="flex items-center gap-1.5">
                <span>制作グリッド規格プリセット</span>
              </span>
              <span className="font-mono text-[11px] shrink-0 font-bold">
                現在: {gridWidth}×{gridHeight} ({gridWidth * gridHeight}px)
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {PRESET_SIZES.map((p) => {
                const isSelected = preset === p.id;
                return (
                  <button
                    key={p.id}
                    onClick={() => {
                      onPresetSelect(p.id, { notifyOnApply: true });
                    }}
                    className={`p-2.5 border text-left flex flex-col justify-between min-h-[58px] transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-600 text-white border-emerald-500 font-bold'
                        : isLight
                        ? 'bg-stone-50 hover:bg-stone-100 border-stone-200 text-stone-800'
                        : 'bg-[var(--fcs-surface-card)] hover:bg-[var(--fcs-surface-hover)] border-stone-800 text-emerald-200'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-black text-xs sm:text-sm">{p.label}</span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-white shrink-0" />}
                    </div>
                    <span className="text-[10px] opacity-75 truncate mt-1">{p.desc}</span>
                  </button>
                );
              })}
            </div>

            {/* Custom Resolution Controls */}
            {preset === 'custom' && (
              <div className="pt-2.5 border-t border-stone-200 dark:border-stone-800 space-y-2.5">
                <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                  カスタム寸法指定 (幅 × 高さ)
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="p-2 border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[var(--fcs-surface-inset)] space-y-1">
                    <span className="text-[10.5px] font-bold opacity-70">幅 (Width):</span>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => {
                          changeGridSize(Math.max(3, gridWidth - 1), gridHeight);
                        }}
                        className="w-7 h-7 flex items-center justify-center border border-stone-300 dark:border-stone-700 bg-stone-200 dark:bg-stone-800 hover:bg-stone-300 dark:hover:bg-stone-700 text-xs font-bold transition-colors cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <CustomSizeInput
                        value={gridWidth}
                        onCommit={(val) => changeGridSize(val, gridHeight)}
                        resetNonce={sizeResetNonce}
                        className="flex-1 text-center font-mono font-bold text-xs py-1 rounded-sm /* 入力のみ最大rounded-sm */ border border-stone-300 dark:border-stone-700 bg-white dark:bg-[var(--fcs-surface-card)]"
                      />
                      <button
                        onClick={() => {
                          changeGridSize(Math.min(128, gridWidth + 1), gridHeight);
                        }}
                        className="w-7 h-7 flex items-center justify-center border border-stone-300 dark:border-stone-700 bg-stone-200 dark:bg-stone-800 hover:bg-stone-300 dark:hover:bg-stone-700 text-xs font-bold transition-colors cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  <div className="p-2 border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[var(--fcs-surface-inset)] space-y-1">
                    <span className="text-[10.5px] font-bold opacity-70">高さ (Height):</span>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => {
                          changeGridSize(gridWidth, Math.max(3, gridHeight - 1));
                        }}
                        className="w-7 h-7 flex items-center justify-center border border-stone-300 dark:border-stone-700 bg-stone-200 dark:bg-stone-800 hover:bg-stone-300 dark:hover:bg-stone-700 text-xs font-bold transition-colors cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <CustomSizeInput
                        value={gridHeight}
                        onCommit={(val) => changeGridSize(gridWidth, val)}
                        resetNonce={sizeResetNonce}
                        className="flex-1 text-center font-mono font-bold text-xs py-1 rounded-sm /* 入力のみ最大rounded-sm */ border border-stone-300 dark:border-stone-700 bg-white dark:bg-[var(--fcs-surface-card)]"
                      />
                      <button
                        onClick={() => {
                          changeGridSize(gridWidth, Math.min(128, gridHeight + 1));
                        }}
                        className="w-7 h-7 flex items-center justify-center border border-stone-300 dark:border-stone-700 bg-stone-200 dark:bg-stone-800 hover:bg-stone-300 dark:hover:bg-stone-700 text-xs font-bold transition-colors cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[10.5px] opacity-70 font-bold mr-1">クイック正方形:</span>
                  {[8, 12, 16, 20, 24, 32, 48, 64].map((sz) => (
                    <button
                      key={sz}
                      onClick={() => {
                        changeGridSize(sz, sz);
                      }}
                      className={`px-2 py-0.5 rounded-none text-[10.5px] font-mono font-bold border transition-colors cursor-pointer ${
                        gridWidth === sz && gridHeight === sz
                          ? 'bg-emerald-600 text-white border-emerald-500'
                          : 'bg-white dark:bg-[var(--fcs-surface-card)] border-stone-300 dark:border-stone-700 hover:bg-emerald-50 dark:hover:bg-emerald-950'
                      }`}
                    >
                      {sz}×{sz}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 2. Dot Shape */}
          <div
            className={`p-3 rounded-none border space-y-2.5 ${
              isLight ? 'bg-white border-stone-200 text-stone-900' : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-100'
            }`}
          >
            <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
              ドット形状 (Pixel Dot Shape)
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'square', label: '正方形 (Classic)', icon: '■', desc: '標準的な矩形ドット' },
                { id: 'round', label: '円形 (LED Matrix)', icon: '●', desc: 'LED掲示板・丸ドット' },
                { id: 'squircle', label: '角丸 (Squircle)', icon: '▢', desc: '柔らかな角丸ドット' },
                { id: 'diamond', label: '菱形 (Diamond)', icon: '◆', desc: '幾何学・アーケード調' },
              ].map((shape) => (
                <button
                  key={shape.id}
                  onClick={() => {
                    const nextShape = shape.id as PixelDotShape;
                    setDotShape(nextShape);
                    autoSaveGlyph(grid, currentUnicode, undefined, undefined, nextShape, undefined, {
                      onlyIfPixelGlyph: true,
                    });
                    onShowToast(`ドット形状を「${shape.label}」に設定しました`, 'info');
                  }}
                  className={`p-2.5 border text-left rounded-none transition-colors active:scale-95 cursor-pointer ${
                    dotShape === shape.id
                      ? 'bg-emerald-600 text-white border-emerald-500 font-bold'
                      : isLight
                      ? 'bg-stone-50 hover:bg-stone-100 border-stone-200 text-stone-800'
                      : 'bg-[var(--fcs-surface-card)] hover:bg-[var(--fcs-surface-hover)] border-stone-800 text-emerald-200'
                  }`}
                >
                  <div className="flex items-center space-x-2">
                    <span className="text-base font-bold shrink-0">{shape.icon}</span>
                    <span className="font-bold text-xs truncate">{shape.label}</span>
                  </div>
                  <div className="text-[10px] opacity-75 mt-1 truncate">{shape.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* 3. Trace & Underlay Reference */}
          {setShowTrace && (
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
          )}

          {/* 4. Canvas Visual Guides */}
          {setShowGridLines && setShowSubdivisions && setSymmetryH && setSymmetryV && (
            <div
              className={`p-3 rounded-none border space-y-2.5 text-xs ${
                isLight ? 'bg-white border-stone-200 text-stone-900' : 'bg-[var(--fcs-surface)] border-[var(--fcs-border)] text-emerald-100'
              }`}
            >
              <div className="font-bold text-emerald-700 dark:text-emerald-400">
                ガイド線 & 対称描画設定
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex items-center space-x-2 p-2 rounded-none border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[var(--fcs-surface-inset)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showGridLines}
                    onChange={(e) => setShowGridLines(e.target.checked)}
                    className="accent-emerald-600 cursor-pointer w-4 h-4"
                  />
                  <span className="font-bold text-xs">方眼グリッド線</span>
                </label>

                <label className="flex items-center space-x-2 p-2 rounded-none border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[var(--fcs-surface-inset)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showSubdivisions}
                    onChange={(e) => setShowSubdivisions(e.target.checked)}
                    className="accent-emerald-600 cursor-pointer w-4 h-4"
                  />
                  <span className="font-bold text-xs">中心分割線</span>
                </label>

                <label className="flex items-center space-x-2 p-2 rounded-none border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[var(--fcs-surface-inset)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={symmetryH}
                    onChange={(e) => setSymmetryH(e.target.checked)}
                    className="accent-emerald-600 cursor-pointer w-4 h-4"
                  />
                  <span className="font-bold text-xs">左右対称描画</span>
                </label>

                <label className="flex items-center space-x-2 p-2 rounded-none border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[var(--fcs-surface-inset)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={symmetryV}
                    onChange={(e) => setSymmetryV(e.target.checked)}
                    className="accent-emerald-600 cursor-pointer w-4 h-4"
                  />
                  <span className="font-bold text-xs">上下対称描画</span>
                </label>
              </div>
            </div>
          )}

          {/* 5. Bottom Return Button */}
          {onReturnToCanvas && (
            <button
              onClick={onReturnToCanvas}
              className="w-full py-3 bg-stone-800 hover:bg-stone-900 text-white dark:bg-stone-700 dark:hover:bg-stone-600 font-bold text-xs rounded-none flex items-center justify-center space-x-2 active:scale-95 transition-colors cursor-pointer"
            >
              <Pencil className="w-4 h-4" />
              <span>作図キャンバスに戻る</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  // Desktop Resolution Preset Bar
  return (
    <div
      className={`hidden md:flex items-center justify-between px-3 sm:px-4 py-1.5 border-b text-xs overflow-x-auto no-scrollbar gap-2 shrink-0 ${
        isLight ? 'bg-stone-50 border-stone-300' : 'bg-[var(--fcs-surface-inset)] border-[var(--fcs-border-strong)]'
      }`}
    >
      <div className="flex items-center gap-1 shrink-0">
        <span className="font-bold text-[11px] opacity-70 mr-1 flex items-center gap-1">
          <span>制作グリッド規格:</span>
        </span>
        {PRESET_SIZES.map((p) => {
          const isSelected = preset === p.id;
          return (
            <button
              key={p.id}
              onClick={() => onPresetSelect(p.id)}
              className={`px-2 py-0.5 font-mono font-bold text-xs border transition-colors flex items-center space-x-1 cursor-pointer ${
                isSelected
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : isLight
                  ? 'bg-white text-stone-700 hover:bg-stone-100 border-stone-300'
                  : 'bg-[var(--fcs-surface)] text-emerald-200 hover:bg-[var(--fcs-surface-hover)] border-stone-800'
              }`}
              title={`${p.label} - ${p.desc}`}
            >
              <span>{p.label}</span>
            </button>
          );
        })}
      </div>

      {preset === 'custom' && (
        <div className="flex items-center gap-1.5 bg-white dark:bg-[var(--fcs-surface)] px-2 py-0.5 border border-stone-300 dark:border-stone-800 shrink-0">
          <span className="font-bold text-[10px] opacity-70">W:</span>
          <CustomSizeInput
            value={gridWidth}
            onCommit={(val) => changeGridSize(val, gridHeight)}
            resetNonce={sizeResetNonce}
            className="w-10 text-center font-mono font-bold text-xs bg-transparent border-b border-emerald-500 focus:outline-hidden"
          />
          <span className="font-bold text-[10px] opacity-70">× H:</span>
          <CustomSizeInput
            value={gridHeight}
            onCommit={(val) => changeGridSize(gridWidth, val)}
            resetNonce={sizeResetNonce}
            className="w-10 text-center font-mono font-bold text-xs bg-transparent border-b border-emerald-500 focus:outline-hidden"
          />
        </div>
      )}

      {/* Dot Shape Selector */}
      <div className="flex items-center gap-1 shrink-0 ml-auto">
        <span className="font-bold text-[11px] opacity-70 mr-1">ドット形状:</span>
        {[
          { id: 'square', label: '正方形', icon: '■' },
          { id: 'round', label: '円形(LED)', icon: '●' },
          { id: 'squircle', label: '角丸', icon: '▢' },
          { id: 'diamond', label: '菱形', icon: '◆' },
        ].map((shape) => (
          <button
            key={shape.id}
            onClick={() => {
              const nextShape = shape.id as PixelDotShape;
              setDotShape(nextShape);
              autoSaveGlyph(grid, currentUnicode, undefined, undefined, nextShape, undefined, {
                onlyIfPixelGlyph: true,
              });
            }}
            className={`px-1.5 py-0.5 text-[11px] font-bold border transition-colors cursor-pointer ${
              dotShape === shape.id
                ? 'bg-emerald-600 text-white border-emerald-600'
                : isLight
                ? 'bg-white border-stone-300 text-stone-700 hover:bg-stone-100'
                : 'bg-[var(--fcs-surface)] border-stone-800 text-emerald-200 hover:bg-[var(--fcs-surface-hover)]'
            }`}
          >
            <span>{shape.icon}</span>
            <span className="ml-1 hidden md:inline">{shape.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
});
PixelPresetsPanel.displayName = 'PixelPresetsPanel';
