import React from 'react';
import { PixelGridPreset, PixelDotShape } from './types';
import { PRESET_SIZES } from './constants';
import { PixelCustomSizeInput } from './PixelCustomSizeInput';
import { PixelPresetsMobileView } from './PixelPresetsMobileView';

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
      <PixelPresetsMobileView
        preset={preset}
        onPresetSelect={onPresetSelect}
        gridWidth={gridWidth}
        gridHeight={gridHeight}
        changeGridSize={changeGridSize}
        sizeResetNonce={sizeResetNonce}
        currentUnicode={currentUnicode}
        dotShape={dotShape}
        setDotShape={setDotShape}
        autoSaveGlyph={autoSaveGlyph}
        grid={grid}
        isLight={isLight}
        onReturnToCanvas={onReturnToCanvas}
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
        showGridLines={showGridLines}
        setShowGridLines={setShowGridLines}
        showSubdivisions={showSubdivisions}
        setShowSubdivisions={setShowSubdivisions}
        symmetryH={symmetryH}
        setSymmetryH={setSymmetryH}
        symmetryV={symmetryV}
        setSymmetryV={setSymmetryV}
        onShowToast={onShowToast}
      />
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
          <PixelCustomSizeInput
            value={gridWidth}
            onCommit={(val) => changeGridSize(val, gridHeight)}
            resetNonce={sizeResetNonce}
            className="w-10 text-center font-mono font-bold text-xs bg-transparent border-b border-emerald-500 focus:outline-hidden"
          />
          <span className="font-bold text-[10px] opacity-70">× H:</span>
          <PixelCustomSizeInput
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
