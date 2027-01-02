import React from 'react';
import {
  BatchScaleMode,
  SizePreset,
  isSizePreset,
} from './types';
import { ThemeClasses } from '../../utils/theme';
import { ModalSection } from '../modals/ModalSection';
import { SliderRow } from '../modals/SliderRow';

interface BatchSizeAndScaleSectionProps {
  themeClasses: ThemeClasses;
  unitsPerEm: number;
  scaleMode: BatchScaleMode;
  setScaleMode?: (mode: BatchScaleMode) => void;
  sizePreset: SizePreset;
  setSizePreset: (preset: SizePreset) => void;
  handlePresetChange: (preset: SizePreset) => void;
  targetWidth: number;
  setTargetWidth: (w: number) => void;
  targetHeight: number;
  setTargetHeight: (h: number) => void;
  scalePercentX: number;
  setScalePercentX?: (v: number) => void;
  scalePercentY: number;
  setScalePercentY?: (v: number) => void;
  lockScaleAspect: boolean;
  setLockScaleAspect?: (v: boolean) => void;
  protectSmallKanaOrNarrow: boolean;
  setProtectSmallKanaOrNarrow?: (p: boolean) => void;
  proportionalProtect: boolean;
  setProportionalProtect?: (p: boolean) => void;
}

export const BatchSizeAndScaleSection: React.FC<BatchSizeAndScaleSectionProps> = ({
  themeClasses,
  unitsPerEm,
  scaleMode,
  setScaleMode,
  sizePreset,
  setSizePreset,
  handlePresetChange,
  targetWidth,
  setTargetWidth,
  targetHeight,
  setTargetHeight,
  scalePercentX,
  setScalePercentX,
  scalePercentY,
  setScalePercentY,
  lockScaleAspect,
  setLockScaleAspect,
  protectSmallKanaOrNarrow,
  setProtectSmallKanaOrNarrow,
  proportionalProtect,
  setProportionalProtect,
}) => {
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
                    className="rounded accent-[var(--fcs-selection-color)] w-4 h-4"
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
                  className="rounded accent-[var(--fcs-selection-color)] w-4 h-4 shrink-0"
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
                  className="rounded accent-[var(--fcs-selection-color)] w-4 h-4 shrink-0"
                />
              </label>
            )}
          </>
        )}
      </div>
    </ModalSection>
  );
};

interface BatchWeightSectionProps {
  themeClasses: ThemeClasses;
  unitsPerEm: number;
  weightDelta: number;
  setWeightDelta: (d: number) => void;
}

export const BatchWeightSection: React.FC<BatchWeightSectionProps> = ({
  themeClasses,
  unitsPerEm,
  weightDelta,
  setWeightDelta,
}) => (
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
);
