import React from 'react';
import { Check, Minus, Plus, Pencil } from 'lucide-react';
import { PixelGridPreset, PixelDotShape } from './types';
import { PRESET_SIZES } from './constants';
import { PixelCustomSizeInput } from './PixelCustomSizeInput';
import { PixelMobileTraceSection } from './PixelMobileTraceSection';

interface PixelPresetsMobileViewProps {
  preset: PixelGridPreset;
  onPresetSelect: (p: PixelGridPreset, options?: { notifyOnApply?: boolean }) => boolean | void;
  gridWidth: number;
  gridHeight: number;
  changeGridSize: (w: number, h: number) => void;
  sizeResetNonce: number;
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
  onReturnToCanvas?: () => void;
  showTrace: boolean;
  setShowTrace?: (val: boolean) => void;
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
  showGridLines: boolean;
  setShowGridLines?: (val: boolean) => void;
  showSubdivisions: boolean;
  setShowSubdivisions?: (val: boolean) => void;
  symmetryH: boolean;
  setSymmetryH?: (val: boolean) => void;
  symmetryV: boolean;
  setSymmetryV?: (val: boolean) => void;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const PixelPresetsMobileView: React.FC<PixelPresetsMobileViewProps> = ({
  preset,
  onPresetSelect,
  gridWidth,
  gridHeight,
  changeGridSize,
  sizeResetNonce,
  currentUnicode,
  dotShape,
  setDotShape,
  autoSaveGlyph,
  grid,
  isLight,
  onReturnToCanvas,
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
  showGridLines,
  setShowGridLines,
  showSubdivisions,
  setShowSubdivisions,
  symmetryH,
  setSymmetryH,
  symmetryV,
  setSymmetryV,
  onShowToast,
}) => (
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
                  <PixelCustomSizeInput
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
                  <PixelCustomSizeInput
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
        <PixelMobileTraceSection
          isLight={isLight}
          showTrace={showTrace}
          setShowTrace={setShowTrace}
          traceSource={traceSource}
          setTraceSource={setTraceSource}
          traceChar={traceChar}
          setTraceChar={setTraceChar}
          traceFontFamily={traceFontFamily}
          setTraceFontFamily={setTraceFontFamily}
          traceImageSrc={traceImageSrc}
          setTraceImageSrc={setTraceImageSrc}
          onClearTraceImage={onClearTraceImage}
          traceOpacity={traceOpacity}
          setTraceOpacity={setTraceOpacity}
          traceScale={traceScale}
          setTraceScale={setTraceScale}
          traceOffsetX={traceOffsetX}
          setTraceOffsetX={setTraceOffsetX}
          traceOffsetY={traceOffsetY}
          setTraceOffsetY={setTraceOffsetY}
          traceThreshold={traceThreshold}
          setTraceThreshold={setTraceThreshold}
          handleAutoBinarizeTrace={handleAutoBinarizeTrace}
          fileInputRef={fileInputRef}
          traceImageRef={traceImageRef}
          onReturnToCanvas={onReturnToCanvas}
          onShowToast={onShowToast}
        />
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
