import React from 'react';
import {
  AlignHorizontal,
  AlignVertical,
  BatchScaleMode,
  SizePreset,
  TargetScope,
  isSizePreset,
} from './types';
import { getThemeClasses, ThemeClasses } from '../../utils/theme';
import { ModalSection } from '../modals/ModalSection';
import { SliderRow } from '../modals/SliderRow';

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
  const maxOffsetAbs = Math.max(250, Math.round(unitsPerEm * 0.5));
  const offsetStep = Math.max(1, Math.round(unitsPerEm / 200));
  const handleScalePercentXChange = (nextX: number) => {
    setScalePercentX?.(nextX);
    if (lockScaleAspect) {
      setScalePercentY?.(nextX);
    }
  };
  const handleScalePercentYChange = (nextY: number) => {
    setScalePercentY?.(nextY);
    if (lockScaleAspect) {
      setScalePercentX?.(nextY);
    }
  };
  const [advanceInput, setAdvanceInput] = React.useState<string>(() => String(advanceWidth));

  React.useEffect(() => {
    setAdvanceInput(String(advanceWidth));
  }, [advanceWidth]);

  const SCOPE_ITEMS: { id: TargetScope; label: string; sub: string }[] = [
    { id: 'all', label: '全文字一括', sub: '全体均一' },
    { id: 'hiragana', label: 'ひらがな', sub: 'かな文字' },
    { id: 'katakana', label: 'カタカナ', sub: 'カナ文字' },
    { id: 'kanji', label: '漢字', sub: '漢字のみ' },
    { id: 'latin', label: '英数字', sub: 'ASCII英数' },
    { id: 'current', label: '現在の文字', sub: `「${previewChar}」のみ` },
  ];

  const minBoxSize = Math.max(50, Math.round(unitsPerEm * 0.1));
  const maxBoxSize = Math.max(minBoxSize + 100, Math.round(unitsPerEm * 0.96));
  const sizeStep = Math.max(10, Math.round(unitsPerEm / 100));

  const PRESET_ITEMS: { id: SizePreset; label: string; size: string; desc: string }[] = [
    { id: 'standard', label: '標準', size: `${Math.round(unitsPerEm * 0.82)}px`, desc: '推奨バランス' },
    { id: 'large', label: '大振り', size: `${Math.round(unitsPerEm * 0.89)}px`, desc: '見出し・漢字' },
    { id: 'kana', label: 'かな', size: `${Math.round(unitsPerEm * 0.78)}px`, desc: '自然な字間' },
    { id: 'compact', label: '小振り', size: `${Math.round(unitsPerEm * 0.74)}px`, desc: '長文・本文' },
    { id: 'custom', label: 'カスタム', size: '自由設定', desc: 'スライダー指定' },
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
                className="rounded accent-emerald-600 w-4 h-4 shrink-0"
              />
            </label>
          )}
        </ModalSection>
      )}

      {/* 2. Size & Bounding Frame Presets or Relative Scaling */}
      <ModalSection
        title="字面枠サイズ・拡大縮小設定"
        step={2}
        themeClasses={themeClasses}
        badge={
          <span className={`text-[11px] font-mono tabular-nums ${themeClasses.textMuted}`}>
            UPM: {unitsPerEm}基準
          </span>
        }
      >
        <div className="space-y-2.5">
          {setScaleMode && (
            <div className={`grid grid-cols-2 gap-1.5 p-1 rounded-xl border ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
              <button
                type="button"
                onClick={() => setScaleMode('fitBox')}
                className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  scaleMode === 'fitBox'
                    ? themeClasses.activeTool
                    : `${themeClasses.textMuted} hover:opacity-85`
                }`}
              >
                字面枠に揃える (px指定)
              </button>
              <button
                type="button"
                onClick={() => setScaleMode('scalePercentage')}
                className={`py-1.5 px-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  scaleMode === 'scalePercentage'
                    ? themeClasses.activeTool
                    : `${themeClasses.textMuted} hover:opacity-85`
                }`}
              >
                元の形から相対変倍 (%)
              </button>
            </div>
          )}

          {scaleMode === 'scalePercentage' ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  {[80, 90, 100, 110, 120].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => {
                        setScalePercentX?.(pct);
                        setScalePercentY?.(pct);
                      }}
                      className={`px-2 py-1 rounded-lg border text-[11px] font-mono font-bold transition-colors cursor-pointer ${
                        scalePercentX === pct && scalePercentY === pct
                          ? themeClasses.activeTool
                          : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
                {setLockScaleAspect && (
                  <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={lockScaleAspect}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setLockScaleAspect(checked);
                        if (checked) {
                          setScalePercentY?.(scalePercentX);
                        }
                      }}
                      className="rounded accent-emerald-600 w-4 h-4"
                    />
                    <span>縦横比を固定</span>
                  </label>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className={`p-2 rounded-xl border ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                  <SliderRow
                    label="横倍率 (Scale X)"
                    value={scalePercentX}
                    min={25}
                    max={200}
                    step={1}
                    unit="%"
                    showNumberInput
                    onChange={handleScalePercentXChange}
                    themeClasses={themeClasses}
                  />
                </div>
                <div className={`p-2 rounded-xl border ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                  <SliderRow
                    label="縦倍率 (Scale Y)"
                    value={scalePercentY}
                    min={25}
                    max={200}
                    step={1}
                    unit="%"
                    showNumberInput
                    onChange={handleScalePercentYChange}
                    themeClasses={themeClasses}
                  />
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Preset Pills */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                {PRESET_ITEMS.map((p) => {
                  const isSelected = sizePreset === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        if (isSizePreset(p.id)) {
                          handlePresetChange(p.id);
                        }
                      }}
                      className={`p-1.5 rounded-xl border text-center flex flex-col items-center justify-center transition-colors cursor-pointer last:max-sm:col-span-2 ${
                        isSelected
                          ? themeClasses.activeTool
                          : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                      }`}
                    >
                      <div className="text-xs font-bold truncate w-full">{p.label}</div>
                      <div className="text-[10px] font-mono tabular-nums opacity-80">{p.size}</div>
                    </button>
                  );
                })}
              </div>

              {/* Width & Height Sliders */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className={`p-2 rounded-xl border ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                  <SliderRow
                    label="目標幅 (Width)"
                    value={targetWidth}
                    min={minBoxSize}
                    max={maxBoxSize}
                    step={sizeStep}
                    unit="px"
                    showNumberInput
                    onChange={(v) => {
                      setTargetWidth(v);
                      setSizePreset('custom');
                    }}
                    themeClasses={themeClasses}
                  />
                </div>

                <div className={`p-2 rounded-xl border ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                  <SliderRow
                    label="目標高さ (Height)"
                    value={targetHeight}
                    min={minBoxSize}
                    max={maxBoxSize}
                    step={sizeStep}
                    unit="px"
                    showNumberInput
                    onChange={(v) => {
                      setTargetHeight(v);
                      setSizePreset('custom');
                    }}
                    themeClasses={themeClasses}
                  />
                </div>
              </div>

              {setProtectSmallKanaOrNarrow && (
                <label className={`p-2 rounded-xl border flex items-center justify-between gap-2 text-xs cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                  <div className="min-w-0">
                    <span className="font-semibold block">小書き・細幅文字・約物の自動拡大を防止</span>
                    <span className={`text-[10px] block jp-wrap ${themeClasses.textMuted}`}>
                      「っ・ゃ・い・l・1・。・、」等の小さな文字・細幅文字が全角サイズへ拡大されるのを防ぎます
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={protectSmallKanaOrNarrow}
                    onChange={(e) => setProtectSmallKanaOrNarrow(e.target.checked)}
                    className="rounded accent-emerald-600 w-4 h-4 shrink-0"
                  />
                </label>
              )}

              {setProportionalProtect && (
                <label className={`p-2 rounded-xl border flex items-center justify-between gap-2 text-xs cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                  <div className="min-w-0">
                    <span className="font-semibold block">プロポーショナル保護モード（高さ基準維持）</span>
                    <span className={`text-[10px] block jp-wrap ${themeClasses.textMuted}`}>
                      縦高さを基準に自然な横幅比を保ち、極端に小さい文字・記号の拡大を抑えます
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={proportionalProtect}
                    onChange={(e) => setProportionalProtect(e.target.checked)}
                    className="rounded accent-emerald-600 w-4 h-4 shrink-0"
                  />
                </label>
              )}
            </>
          )}
        </div>
      </ModalSection>

      {/* 3. Stroke Weight Normalization Slider */}
      <ModalSection
        title="線の太さ（ウェイト）微調整"
        step={3}
        themeClasses={themeClasses}
      >
        <div className="space-y-1.5">
          <SliderRow
            label="線の太さ"
            value={weightDelta}
            min={-20}
            max={20}
            step={2}
            showNumberInput
            onChange={setWeightDelta}
            formatValue={(v) =>
              v > 0 ? `+${v}px (太く)` : v < 0 ? `${v}px (細く)` : '±0px (維持)'
            }
            hint={
              unitsPerEm !== 1000 && weightDelta !== 0
                ? `UPM ${unitsPerEm} 換算の実効変化量: 片側 ${weightDelta > 0 ? '+' : ''}${Math.round(weightDelta * (unitsPerEm / 1000))}u`
                : undefined
            }
            themeClasses={themeClasses}
          />
          <div className={`flex justify-between text-[10px] font-mono tabular-nums ${themeClasses.textMuted}`}>
            <span>-20px (スリム化)</span>
            <button
              type="button"
              onClick={() => setWeightDelta(0)}
              className={`hover:underline cursor-pointer ${weightDelta === 0 ? 'font-bold text-current' : ''}`}
            >
              ±0px (リセット)
            </button>
            <span>+20px (ボールド化)</span>
          </div>
          <p className={`text-[10.5px] leading-snug ${themeClasses.textMuted}`}>
            ※ 全文字へ一律に太さオフセットを加算／減算します（再適用すると累積します）。開いた線（未クローズ輪郭）は変更されません。
          </p>
        </div>
      </ModalSection>

      {/* 4. Alignment, Geometric Transforms & Advance Width */}
      <ModalSection
        title="位置揃え・一括移動/回転/斜体・送り幅"
        step={4}
        themeClasses={themeClasses}
      >
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {/* Horizontal Align */}
            <div className="space-y-1.5">
              <label className={`text-[11px] font-medium block ${themeClasses.textMuted}`}>
                水平揃え (X軸)
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setAlignH('center')}
                  className={`py-1.5 px-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    alignH === 'center'
                      ? themeClasses.activeTool
                      : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                  }`}
                >
                  中央揃え (推奨)
                </button>
                <button
                  type="button"
                  onClick={() => setAlignH('keep')}
                  className={`py-1.5 px-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    alignH === 'keep'
                      ? themeClasses.activeTool
                      : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                  }`}
                >
                  位置を維持
                </button>
              </div>
            </div>

            {/* Vertical Align */}
            <div className="space-y-1.5">
              <label className={`text-[11px] font-medium block ${themeClasses.textMuted}`}>
                垂直揃え (Y軸)
              </label>
              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  onClick={() => setAlignV('center')}
                  className={`py-1.5 px-1.5 rounded-lg border text-[11px] font-semibold text-center transition-colors cursor-pointer ${
                    alignV === 'center'
                      ? themeClasses.activeTool
                      : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                  }`}
                >
                  中央 (全角)
                </button>
                <button
                  type="button"
                  onClick={() => setAlignV('baseline')}
                  className={`py-1.5 px-1.5 rounded-lg border text-[11px] font-semibold text-center transition-colors cursor-pointer ${
                    alignV === 'baseline'
                      ? themeClasses.activeTool
                      : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                  }`}
                >
                  ベースライン
                </button>
                <button
                  type="button"
                  onClick={() => setAlignV('keep')}
                  className={`py-1.5 px-1.5 rounded-lg border text-[11px] font-semibold text-center transition-colors cursor-pointer ${
                    alignV === 'keep'
                      ? themeClasses.activeTool
                      : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                  }`}
                >
                  維持
                </button>
              </div>
            </div>
          </div>

          {/* Geometric Offset / Rotate / Slant */}
          {(setOffsetX || setOffsetY || setRotateDeg || setSlantDeg) && (
            <div className={`p-2.5 rounded-xl border space-y-2 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold">一括移動・回転・斜体 (幾何変形)</span>
                {(offsetX !== 0 || offsetY !== 0 || rotateDeg !== 0 || slantDeg !== 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      setOffsetX?.(0);
                      setOffsetY?.(0);
                      setRotateDeg?.(0);
                      setSlantDeg?.(0);
                    }}
                    className={`text-[10px] font-semibold hover:underline cursor-pointer ${themeClasses.accentText}`}
                  >
                    変形をリセット
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {setOffsetX && (
                  <SliderRow
                    label="水平移動 (X: -左/+右)"
                    value={offsetX}
                    min={-maxOffsetAbs}
                    max={maxOffsetAbs}
                    step={offsetStep}
                    unit="px"
                    showNumberInput
                    onChange={setOffsetX}
                    themeClasses={themeClasses}
                  />
                )}
                {setOffsetY && (
                  <SliderRow
                    label="垂直移動 (Y: -上/+下)"
                    value={offsetY}
                    min={-maxOffsetAbs}
                    max={maxOffsetAbs}
                    step={offsetStep}
                    unit="px"
                    showNumberInput
                    onChange={setOffsetY}
                    themeClasses={themeClasses}
                  />
                )}
                {setRotateDeg && (
                  <SliderRow
                    label="回転角度"
                    value={rotateDeg}
                    min={-180}
                    max={180}
                    step={1}
                    unit="°"
                    showNumberInput
                    onChange={setRotateDeg}
                    themeClasses={themeClasses}
                  />
                )}
                {setSlantDeg && (
                  <SliderRow
                    label="斜体傾斜 (Slant)"
                    value={slantDeg}
                    min={-30}
                    max={30}
                    step={1}
                    unit="°"
                    showNumberInput
                    onChange={setSlantDeg}
                    themeClasses={themeClasses}
                  />
                )}
              </div>
            </div>
          )}

          {/* Advance Width Checkbox & Input */}
          <div className={`p-2 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
            <label className="flex items-center gap-2 cursor-pointer select-none min-h-[36px] sm:min-h-0">
              <input
                type="checkbox"
                checked={unifyAdvance}
                onChange={(e) => setUnifyAdvance(e.target.checked)}
                className="rounded accent-emerald-600 w-4 h-4 shrink-0"
              />
              <span className="text-xs font-semibold">送り幅 (advanceWidth) を統一</span>
            </label>
            <div className="flex items-center gap-1 ml-auto">
              <input
                type="number"
                min={1}
                disabled={!unifyAdvance}
                value={advanceInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  setAdvanceInput(raw);
                  const parsed = Number(raw);
                  if (raw.trim() !== '' && Number.isFinite(parsed) && parsed >= 1) {
                    const next = Math.round(parsed);
                    if (next !== advanceWidth) {
                      setSizePreset('custom');
                    }
                    setAdvanceWidth(next);
                  }
                }}
                onBlur={() => {
                  const parsed = Number(advanceInput);
                  const next =
                    advanceInput.trim() !== '' && Number.isFinite(parsed) && parsed >= 1
                      ? Math.round(parsed)
                      : Math.max(1, Math.round(unitsPerEm));
                  if (next !== advanceWidth) {
                    setSizePreset('custom');
                  }
                  setAdvanceWidth(next);
                  setAdvanceInput(String(next));
                }}
                className={`w-20 border rounded-lg p-1 text-right font-mono tabular-nums text-xs font-bold ${
                  themeClasses.cardBg
                } ${themeClasses.border} ${!unifyAdvance && 'opacity-40 cursor-not-allowed'}`}
              />
              <span className={`text-[11px] font-mono ${themeClasses.textMuted}`}>px</span>
            </div>
          </div>
        </div>
      </ModalSection>

      {/* 5. Quality & File Size Optimization */}
      <ModalSection
        title="輪郭・データ最適化"
        step={5}
        themeClasses={themeClasses}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          {/* Point Optimization Toggle */}
          <label className={`p-2 rounded-xl border flex items-start gap-2 cursor-pointer transition-colors ${
            optimizePoints ? themeClasses.subtoolbarBg : `${themeClasses.cardBg} opacity-60`
          } ${themeClasses.border}`}>
            <input
              type="checkbox"
              checked={optimizePoints}
              onChange={(e) => setOptimizePoints(e.target.checked)}
              className="mt-0.5 rounded accent-emerald-600 w-4 h-4 shrink-0"
            />
            <div className="min-w-0">
              <span className="font-bold block text-xs">近接・重複アンカーの整理</span>
              <span className={`text-[10px] block leading-snug mt-0.5 ${themeClasses.textMuted}`}>
                微小な制御点の統合と整数座標への丸めを行います。
              </span>
            </div>
          </label>

          {/* Winding Normalization Toggle */}
          <label className={`p-2 rounded-xl border flex items-start gap-2 cursor-pointer transition-colors ${
            normalizeWinding ? themeClasses.subtoolbarBg : `${themeClasses.cardBg} opacity-60`
          } ${themeClasses.border}`}>
            <input
              type="checkbox"
              checked={normalizeWinding}
              onChange={(e) => setNormalizeWinding(e.target.checked)}
              className="mt-0.5 rounded accent-emerald-600 w-4 h-4 shrink-0"
            />
            <div className="min-w-0">
              <span className="font-bold block text-xs">輪郭の向き（ワインディング）の統一</span>
              <span className={`text-[10px] block leading-snug mt-0.5 ${themeClasses.textMuted}`}>
                外枠を時計回り、くり抜き穴を反時計回りに統一します。
              </span>
            </div>
          </label>
        </div>
      </ModalSection>

      {/* 6. Style Filter Effects */}
      {(setCornerRadius || setOutlineThickness || setRoughenAmount) && (
        <ModalSection
          title="スタイル変換フィルター（角丸・縁取り・ラフ化）"
          step={6}
          themeClasses={themeClasses}
          badge={
            cornerRadius > 0 || outlineThickness > 0 || roughenAmount > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setCornerRadius?.(0);
                  setOutlineThickness?.(0);
                  setRoughenAmount?.(0);
                }}
                className={`text-[10px] font-bold hover:underline cursor-pointer ${themeClasses.accentText}`}
              >
                フィルター解除
              </button>
            ) : undefined
          }
        >
          <div className="space-y-2">
            <p className={`text-[10.5px] leading-snug ${themeClasses.textMuted}`}>
              ※ フィルター値（u）は UPM 1000 基準で換算されます。再適用すると現在の輪郭へ重ねて適用されます。
            </p>
            {setCornerRadius && (
              <div className={`p-2 rounded-xl border ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                <SliderRow
                  label="角丸化 (Corner Radius)"
                  value={cornerRadius}
                  min={0}
                  max={60}
                  step={2}
                  unit="u"
                  showNumberInput
                  onChange={setCornerRadius}
                  hint="鋭い角ノードを滑らかな丸ゴシック風の曲線に丸めます"
                  themeClasses={themeClasses}
                />
              </div>
            )}
            {setOutlineThickness && (
              <div className={`p-2 rounded-xl border ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                <SliderRow
                  label="縁取り・袋文字 (Hollow Outline)"
                  value={outlineThickness}
                  min={0}
                  max={50}
                  step={2}
                  unit="u"
                  showNumberInput
                  onChange={setOutlineThickness}
                  hint="内側に反転輪郭を生成し、白抜きの袋文字・縁取り文字にします"
                  themeClasses={themeClasses}
                />
              </div>
            )}
            {setRoughenAmount && (
              <div className={`p-2 rounded-xl border space-y-1.5 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                <SliderRow
                  label="ラフ化・かすれ (Roughen)"
                  value={roughenAmount}
                  min={0}
                  max={25}
                  step={1}
                  unit="u"
                  showNumberInput
                  onChange={setRoughenAmount}
                  hint="輪郭法線方向にランダム揺らぎを加えて手書き・版画風の質感にします"
                  themeClasses={themeClasses}
                />
                {roughenAmount > 0 && setRoughenSeed && (
                  <div className="flex items-center justify-between text-[10.5px]">
                    <span className={themeClasses.textMuted}>揺らぎパターン（シード値）</span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={1}
                        max={999}
                        value={roughenSeed}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v)) setRoughenSeed(Math.max(1, Math.min(999, Math.round(v))));
                        }}
                        className={`w-16 px-1.5 py-0.5 rounded border font-mono text-right text-[11px] ${themeClasses.cardBg} ${themeClasses.border}`}
                      />
                      <button
                        type="button"
                        onClick={() => setRoughenSeed(((roughenSeed + 7) % 999) + 1)}
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                      >
                        別案
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </ModalSection>
      )}
    </div>
  );
});

BatchOptionsSection.displayName = 'BatchOptionsSection';
