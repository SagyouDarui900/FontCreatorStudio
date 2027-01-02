import React from 'react';
import {
  AlignHorizontal,
  AlignVertical,
  BatchScaleMode,
  SizePreset,
  TargetScope,
} from './types';
import { getThemeClasses, ThemeClasses } from '../../utils/theme';
import { ModalSection } from '../modals/ModalSection';
import {
  BatchSizeAndScaleSection,
  BatchWeightSection,
} from './BatchSizeAndWeightSections';
import {
  BatchOptimizationAndFilterSections,
  BatchTransformAndAdvanceSection,
} from './BatchTransformAndFilterSections';

export interface BatchOptionsSectionProps {
  isLight: boolean;
  themeClasses?: ThemeClasses;
  unitsPerEm?: number;
  scope?: TargetScope;
  setScope?: (scope: TargetScope) => void;
  targetGlyphsCount?: number;
  previewChar?: string;
  scaleMode?: BatchScaleMode;
  setScaleMode?: (mode: BatchScaleMode) => void;
  sizePreset: SizePreset;
  setSizePreset: (preset: SizePreset) => void;
  handlePresetChange: (preset: SizePreset) => void;
  targetWidth: number;
  setTargetWidth: (w: number) => void;
  targetHeight: number;
  setTargetHeight: (h: number) => void;
  scalePercentX?: number;
  setScalePercentX?: (v: number) => void;
  scalePercentY?: number;
  setScalePercentY?: (v: number) => void;
  lockScaleAspect?: boolean;
  setLockScaleAspect?: (v: boolean) => void;
  offsetX?: number;
  setOffsetX?: (v: number) => void;
  offsetY?: number;
  setOffsetY?: (v: number) => void;
  rotateDeg?: number;
  setRotateDeg?: (v: number) => void;
  slantDeg?: number;
  setSlantDeg?: (v: number) => void;
  weightDelta: number;
  setWeightDelta: (d: number) => void;
  alignH: AlignHorizontal;
  setAlignH: (a: AlignHorizontal) => void;
  alignV: AlignVertical;
  setAlignV: (a: AlignVertical) => void;
  unifyAdvance: boolean;
  setUnifyAdvance: (u: boolean) => void;
  advanceWidth: number;
  setAdvanceWidth: (w: number) => void;
  optimizePoints: boolean;
  setOptimizePoints: (o: boolean) => void;
  normalizeWinding: boolean;
  setNormalizeWinding: (w: boolean) => void;
  protectSmallKanaOrNarrow?: boolean;
  setProtectSmallKanaOrNarrow?: (p: boolean) => void;
  proportionalProtect?: boolean;
  setProportionalProtect?: (p: boolean) => void;
  includePixelGlyphs?: boolean;
  setIncludePixelGlyphs?: (i: boolean) => void;
  pixelGlyphCount?: number;
  cornerRadius?: number;
  setCornerRadius?: (r: number) => void;
  outlineThickness?: number;
  setOutlineThickness?: (t: number) => void;
  roughenAmount?: number;
  setRoughenAmount?: (a: number) => void;
  roughenSeed?: number;
  setRoughenSeed?: (s: number) => void;
}

export const BatchOptionsSection: React.FC<BatchOptionsSectionProps> = React.memo(({
  isLight,
  themeClasses: propThemeClasses,
  unitsPerEm = 1000,
  scope = 'all',
  setScope,
  targetGlyphsCount = 0,
  previewChar = 'あ',
  scaleMode = 'fitBox',
  setScaleMode,
  sizePreset,
  setSizePreset,
  handlePresetChange,
  targetWidth,
  setTargetWidth,
  targetHeight,
  setTargetHeight,
  scalePercentX = 100,
  setScalePercentX,
  scalePercentY = 100,
  setScalePercentY,
  lockScaleAspect = true,
  setLockScaleAspect,
  offsetX = 0,
  setOffsetX,
  offsetY = 0,
  setOffsetY,
  rotateDeg = 0,
  setRotateDeg,
  slantDeg = 0,
  setSlantDeg,
  weightDelta,
  setWeightDelta,
  alignH,
  setAlignH,
  alignV,
  setAlignV,
  unifyAdvance,
  setUnifyAdvance,
  advanceWidth,
  setAdvanceWidth,
  optimizePoints,
  setOptimizePoints,
  normalizeWinding,
  setNormalizeWinding,
  protectSmallKanaOrNarrow = true,
  setProtectSmallKanaOrNarrow,
  proportionalProtect = false,
  setProportionalProtect,
  includePixelGlyphs = false,
  setIncludePixelGlyphs,
  pixelGlyphCount = 0,
  cornerRadius = 0,
  setCornerRadius,
  outlineThickness = 0,
  setOutlineThickness,
  roughenAmount = 0,
  setRoughenAmount,
  roughenSeed = 1,
  setRoughenSeed,
}) => {
  const themeClasses = propThemeClasses || getThemeClasses(isLight ? 'light' : 'dark');

  const SCOPE_ITEMS: { id: TargetScope; label: string; sub: string }[] = [
    { id: 'all', label: '全文字一括', sub: '全体均一' },
    { id: 'hiragana', label: 'ひらがな', sub: 'かな文字' },
    { id: 'katakana', label: 'カタカナ', sub: 'カナ文字' },
    { id: 'kanji', label: '漢字', sub: '漢字のみ' },
    { id: 'latin', label: '英数字', sub: 'ASCII英数' },
    { id: 'current', label: '現在の文字', sub: `「${previewChar}」のみ` },
  ];

  return (
    <div className="space-y-3">
      {/* 1. Target Scope Selection */}
      {setScope && (
        <ModalSection
          title="処理対象の文字グループ"
          step={1}
          themeClasses={themeClasses}
          badge={
            <span className={`text-[11px] font-mono tabular-nums font-bold px-2 py-0.5 rounded-md border ${themeClasses.accentBadge}`}>
              対象: {targetGlyphsCount} 文字
            </span>
          }
        >
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {SCOPE_ITEMS.map((s) => {
              const isSelected = scope === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setScope(s.id)}
                  className={`p-1.5 sm:px-2 sm:py-1.5 rounded-xl border text-left flex flex-col justify-between transition-colors cursor-pointer ${
                    isSelected
                      ? themeClasses.activeTool
                      : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                  }`}
                >
                  <div className="text-xs font-bold truncate w-full">{s.label}</div>
                  <div className={`text-[9.5px] truncate w-full opacity-75`}>
                    {s.sub}
                  </div>
                </button>
              );
            })}
          </div>
          {setIncludePixelGlyphs && pixelGlyphCount > 0 && (
            <label className={`mt-2 p-2 rounded-xl border flex items-center justify-between gap-2 text-xs cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
              <div className="min-w-0">
                <span className="font-semibold block">
                  ピクセル文字もベクター変換して対象に含める ({pixelGlyphCount}字
                  {!includePixelGlyphs ? '・現在は保護スキップ中' : ''})
                </span>
                <span className={`text-[10px] block ${themeClasses.textMuted}`}>
                  ※ ONにするとドットグリフをアウトライン化し、元のドットデータ編集は解除されます
                </span>
              </div>
              <input
                type="checkbox"
                checked={includePixelGlyphs}
                onChange={(e) => setIncludePixelGlyphs(e.target.checked)}
                className="rounded accent-[var(--fcs-selection-color)] w-4 h-4 shrink-0"
              />
            </label>
          )}
        </ModalSection>
      )}

      {/* 2. Size & Bounding Frame Presets or Relative Scaling */}
      <BatchSizeAndScaleSection
        themeClasses={themeClasses}
        unitsPerEm={unitsPerEm}
        scaleMode={scaleMode}
        setScaleMode={setScaleMode}
        sizePreset={sizePreset}
        setSizePreset={setSizePreset}
        handlePresetChange={handlePresetChange}
        targetWidth={targetWidth}
        setTargetWidth={setTargetWidth}
        targetHeight={targetHeight}
        setTargetHeight={setTargetHeight}
        scalePercentX={scalePercentX}
        setScalePercentX={setScalePercentX}
        scalePercentY={scalePercentY}
        setScalePercentY={setScalePercentY}
        lockScaleAspect={lockScaleAspect}
        setLockScaleAspect={setLockScaleAspect}
        protectSmallKanaOrNarrow={protectSmallKanaOrNarrow}
        setProtectSmallKanaOrNarrow={setProtectSmallKanaOrNarrow}
        proportionalProtect={proportionalProtect}
        setProportionalProtect={setProportionalProtect}
      />

      {/* 3. Stroke Weight Normalization Slider */}
      <BatchWeightSection
        themeClasses={themeClasses}
        unitsPerEm={unitsPerEm}
        weightDelta={weightDelta}
        setWeightDelta={setWeightDelta}
      />

      {/* 4. Alignment, Geometric Transforms & Advance Width */}
      <BatchTransformAndAdvanceSection
        themeClasses={themeClasses}
        unitsPerEm={unitsPerEm}
        alignH={alignH}
        setAlignH={setAlignH}
        alignV={alignV}
        setAlignV={setAlignV}
        offsetX={offsetX}
        setOffsetX={setOffsetX}
        offsetY={offsetY}
        setOffsetY={setOffsetY}
        rotateDeg={rotateDeg}
        setRotateDeg={setRotateDeg}
        slantDeg={slantDeg}
        setSlantDeg={setSlantDeg}
        unifyAdvance={unifyAdvance}
        setUnifyAdvance={setUnifyAdvance}
        advanceWidth={advanceWidth}
        setAdvanceWidth={setAdvanceWidth}
        setSizePreset={setSizePreset}
      />

      {/* 5. Quality & File Size Optimization + 6. Style Filter Effects */}
      <BatchOptimizationAndFilterSections
        themeClasses={themeClasses}
        optimizePoints={optimizePoints}
        setOptimizePoints={setOptimizePoints}
        normalizeWinding={normalizeWinding}
        setNormalizeWinding={setNormalizeWinding}
        cornerRadius={cornerRadius}
        setCornerRadius={setCornerRadius}
        outlineThickness={outlineThickness}
        setOutlineThickness={setOutlineThickness}
        roughenAmount={roughenAmount}
        setRoughenAmount={setRoughenAmount}
        roughenSeed={roughenSeed}
        setRoughenSeed={setRoughenSeed}
      />
    </div>
  );
});

BatchOptionsSection.displayName = 'BatchOptionsSection';
