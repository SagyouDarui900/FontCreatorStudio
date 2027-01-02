import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { GlyphData, IvsGlyphVariant, PathContour } from '../../types';
import { ThemeClasses, ThemeMode } from '../../utils/theme';
import { groupContoursForRendering } from '../../utils/path';
import { ModalSection } from '../modals/ModalSection';
import { SliderRow } from '../modals/SliderRow';
import { FamilyWeightPreviewColumn } from './FamilyWeightPreviewColumn';
import {
  WEIGHT_PRESETS,
  WeightPreset,
  WeightPresetKey,
  WeightScope,
  isWeightScope,
} from './weightPresets';

export interface SampleTextGlyphPathItem {
  char: string;
  unicode: number | undefined;
  groups: ReturnType<typeof groupContoursForRendering>;
  viewBox?: string;
  hasGlyph: boolean;
  advanceWidth: number;
}

export interface FamilyWeightTabProps {
  theme: ThemeMode;
  isLight: boolean;
  themeClasses: ThemeClasses;
  upm: number;
  emScale: number;
  baselineY: number;
  isPixelProject: boolean;
  currentGlyph: GlyphData | null;
  selectedGlyph: GlyphData | null;
  quickGlyphs: GlyphData[];
  setPreviewUnicode: (u: number) => void;
  previewOriginalContours: PathContour[];
  previewModifiedContours: PathContour[];
  showOriginalOverlay: boolean;
  setShowOriginalOverlay: (v: boolean) => void;
  weightDelta: number;
  setWeightDelta: (v: number) => void;
  setSelectedPreset: (k: WeightPresetKey) => void;
  onPresetSelect: (preset: WeightPreset) => void;
  useProportionalSampleWidth: boolean;
  setUseProportionalSampleWidth: React.Dispatch<React.SetStateAction<boolean>>;
  previewSampleText: string;
  setPreviewSampleText: (v: string) => void;
  sampleTextGlyphPaths: SampleTextGlyphPathItem[];
  onSelectGlyphForEdit?: (unicode: number) => void;
  scope: WeightScope;
  setScope: (s: WeightScope) => void;
  targetGlyphs: GlyphData[];
  targetIvsVariants: Array<[string, IvsGlyphVariant]>;
  lockedTargetCount: number;
  openContourCount: number;
  pixelTargetCount: number;
  adjustAdvanceWidth: boolean;
  setAdjustAdvanceWidth: (v: boolean) => void;
  includePixelGlyphs: boolean;
  setIncludePixelGlyphs: (v: boolean) => void;
  zipMergeOverlaps: boolean;
  setZipMergeOverlaps: (v: boolean) => void;
  zipBalanceSideBearings: boolean;
  setZipBalanceSideBearings: (v: boolean) => void;
  zipExportFormat: 'otf' | 'ttf';
  setZipExportFormat: (fmt: 'otf' | 'ttf') => void;
}

export const FamilyWeightTab: React.FC<FamilyWeightTabProps> = ({
  theme,
  isLight,
  themeClasses,
  upm,
  emScale,
  baselineY,
  isPixelProject,
  currentGlyph,
  selectedGlyph,
  quickGlyphs,
  setPreviewUnicode,
  previewOriginalContours,
  previewModifiedContours,
  showOriginalOverlay,
  setShowOriginalOverlay,
  weightDelta,
  setWeightDelta,
  setSelectedPreset,
  onPresetSelect,
  useProportionalSampleWidth,
  setUseProportionalSampleWidth,
  previewSampleText,
  setPreviewSampleText,
  sampleTextGlyphPaths,
  onSelectGlyphForEdit,
  scope,
  setScope,
  targetGlyphs,
  targetIvsVariants,
  lockedTargetCount,
  openContourCount,
  pixelTargetCount,
  adjustAdvanceWidth,
  setAdjustAdvanceWidth,
  includePixelGlyphs,
  setIncludePixelGlyphs,
  zipMergeOverlaps,
  setZipMergeOverlaps,
  zipBalanceSideBearings,
  setZipBalanceSideBearings,
  zipExportFormat,
  setZipExportFormat,
}) => (
  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
    {/* Left Column: Dedicated Visual Stage & Live Text String Preview (5 cols) */}
    <FamilyWeightPreviewColumn
      theme={theme}
      isLight={isLight}
      themeClasses={themeClasses}
      upm={upm}
      emScale={emScale}
      baselineY={baselineY}
      currentGlyph={currentGlyph}
      quickGlyphs={quickGlyphs}
      setPreviewUnicode={setPreviewUnicode}
      previewOriginalContours={previewOriginalContours}
      previewModifiedContours={previewModifiedContours}
      showOriginalOverlay={showOriginalOverlay}
      setShowOriginalOverlay={setShowOriginalOverlay}
      weightDelta={weightDelta}
      useProportionalSampleWidth={useProportionalSampleWidth}
      setUseProportionalSampleWidth={setUseProportionalSampleWidth}
      previewSampleText={previewSampleText}
      setPreviewSampleText={setPreviewSampleText}
      sampleTextGlyphPaths={sampleTextGlyphPaths}
      onSelectGlyphForEdit={onSelectGlyphForEdit}
    />

    {/* Right Column: Weight Controls, Presets & Scope (7 cols) */}
    <div className="lg:col-span-7 space-y-3">
      <ModalSection
        title="ウェイトプリセットを選択"
        step={1}
        theme={theme}
        themeClasses={themeClasses}
      >
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {WEIGHT_PRESETS.map((p) => {
            const isSelected = weightDelta === p.delta;
            return (
              <button
                key={p.key}
                type="button"
                onClick={() => onPresetSelect(p)}
                className={`p-2 rounded-xl border text-left transition-colors cursor-pointer flex flex-col justify-between ${
                  isSelected
                    ? themeClasses.activeTool
                    : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                }`}
              >
                <div className="text-xs font-bold truncate w-full">{p.label}</div>
                <div className="flex items-center justify-between mt-1 pt-1 border-t border-current/10 w-full">
                  <span className="text-[10px] opacity-75 font-mono tabular-nums">{p.sub}</span>
                  <div
                    className="h-1.5 rounded-xs bg-current opacity-70"
                    style={{ width: `${Math.max(8, Math.min(32, 14 + p.delta * 0.15))}px` }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </ModalSection>

      <ModalSection
        title="太さオフセット（片側輪郭移動）"
        step={2}
        theme={theme}
        themeClasses={themeClasses}
      >
        <div className="space-y-2">
          <SliderRow
            label="オフセット量"
            value={weightDelta}
            min={-60}
            max={150}
            step={1}
            unit="px"
            formatValue={(v) => (v > 0 ? `+${v}` : `${v}`)}
            onChange={(v) => {
              setSelectedPreset('custom');
              setWeightDelta(v);
            }}
            theme={theme}
            themeClasses={themeClasses}
          />

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="オフセットを 5px 細くする"
              onClick={() => {
                setSelectedPreset('custom');
                setWeightDelta(Math.max(-60, weightDelta - 5));
              }}
              className={`w-11 h-11 sm:w-8 sm:h-8 rounded-lg border flex items-center justify-center cursor-pointer shrink-0 ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
            >
              <Minus className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedPreset('regular');
                setWeightDelta(0);
              }}
              className="flex-1 text-center text-[11px] hover:underline cursor-pointer min-h-[44px] sm:min-h-0 flex items-center justify-center"
            >
              標準 (0px リセット / 線幅変化 ≈ {Math.round(weightDelta * 2 * emScale) > 0 ? `+${Math.round(weightDelta * 2 * emScale)}` : Math.round(weightDelta * 2 * emScale)}px)
            </button>
            <button
              type="button"
              aria-label="オフセットを 5px 太くする"
              onClick={() => {
                setSelectedPreset('custom');
                setWeightDelta(Math.min(150, weightDelta + 5));
              }}
              className={`w-11 h-11 sm:w-8 sm:h-8 rounded-lg border flex items-center justify-center cursor-pointer shrink-0 ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
            >
              <Plus className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
            </button>
          </div>

          <div className={`flex justify-between text-[10px] font-mono ${themeClasses.textMuted}`}>
            <span>細字化 (-60px)</span>
            <span>極太化 (+150px)</span>
          </div>
        </div>
      </ModalSection>

      <ModalSection
        title="適用対象（スコープ）"
        step={3}
        badge={
          <span
            className={`ml-auto text-[11px] font-mono tabular-nums font-bold px-2 py-0.5 rounded-md border shrink-0 ${themeClasses.accentBadge}`}
          >
            対象: {targetGlyphs.length} 文字{targetIvsVariants.length > 0 ? ` + IVS ${targetIvsVariants.length}件` : ''}{lockedTargetCount > 0 ? ` (ロック除外 ${lockedTargetCount})` : ''}
          </span>
        }
        theme={theme}
        themeClasses={themeClasses}
      >
        <div className="space-y-2">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
            {[
              { id: 'all', label: '全文字一括' },
              { id: 'kanji', label: '漢字のみ' },
              { id: 'kana', label: 'かなのみ' },
              { id: 'latin', label: '英数のみ' },
              { id: 'current', label: `現在文字 (${selectedGlyph?.char || ''})` },
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  if (isWeightScope(s.id)) {
                    setScope(s.id);
                  }
                }}
                className={`min-h-[44px] sm:min-h-0 p-2 rounded-xl border text-center text-xs font-bold transition-colors cursor-pointer last:max-sm:col-span-2 flex items-center justify-center ${
                  scope === s.id
                    ? themeClasses.activeTool
                    : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className={`pt-2 border-t space-y-1.5 ${themeClasses.border}`}>
            <label className="flex items-center gap-2 text-xs cursor-pointer select-none">
              <input
                type="checkbox"
                checked={adjustAdvanceWidth}
                onChange={(e) => setAdjustAdvanceWidth(e.target.checked)}
                className="rounded accent-[var(--fcs-selection-color)] w-4 h-4"
              />
              <span className="font-semibold">送り幅 (advanceWidth) も太さ変化に合わせて自動補正する</span>
            </label>

            {pixelTargetCount > 0 && (
              <div className="space-y-1">
                <label className="flex items-center gap-2 text-xs cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includePixelGlyphs}
                    onChange={(e) => setIncludePixelGlyphs(e.target.checked)}
                    className="rounded accent-[var(--fcs-selection-color)] w-4 h-4"
                  />
                  <span className="font-semibold">
                    ピクセル文字もベクター変換して含める ({pixelTargetCount}字
                    {!includePixelGlyphs ? '・保護スキップ中' : ''})
                  </span>
                </label>
                {includePixelGlyphs && (
                  <p className={`text-[10px] pl-6 leading-snug ${themeClasses.textMuted}`}>
                    ※ 適用またはファミリー複製を行うとドット配列データは解除され、ベクター輪郭へ変換されます。
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 text-[11px]">
              <label className="flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={zipMergeOverlaps}
                  onChange={(e) => setZipMergeOverlaps(e.target.checked)}
                  className="rounded accent-[var(--fcs-selection-color)] w-3.5 h-3.5"
                />
                <span className={themeClasses.textMuted}>ZIP出力時に重なり輪郭を結合</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={zipBalanceSideBearings}
                  onChange={(e) => setZipBalanceSideBearings(e.target.checked)}
                  className="rounded accent-[var(--fcs-selection-color)] w-3.5 h-3.5"
                />
                <span className={themeClasses.textMuted}>ZIP出力時に左右余白をバランス調整</span>
              </label>
            </div>
            <div className="flex items-center gap-2 pt-1 text-[11px]">
              <span className={`font-semibold shrink-0 ${themeClasses.textMuted}`}>ZIP出力形式:</span>
              <div className="inline-flex rounded-lg border overflow-hidden">
                <button
                  type="button"
                  onClick={() => setZipExportFormat('otf')}
                  className={`px-2.5 py-0.5 font-mono font-bold cursor-pointer ${
                    zipExportFormat === 'otf'
                      ? themeClasses.accentBadge
                      : `${themeClasses.cardBg} ${themeClasses.textMuted}`
                  }`}
                >
                  .OTF
                </button>
                <button
                  type="button"
                  onClick={() => setZipExportFormat('ttf')}
                  className={`px-2.5 py-0.5 font-mono font-bold border-l cursor-pointer ${themeClasses.border} ${
                    zipExportFormat === 'ttf'
                      ? themeClasses.accentBadge
                      : `${themeClasses.cardBg} ${themeClasses.textMuted}`
                  }`}
                >
                  .TTF
                </button>
              </div>
            </div>
          </div>

          {isPixelProject && (
            <p className={`text-[10.5px] leading-relaxed ${themeClasses.textMuted}`}>
              ※ ピクセルフォントプロジェクトでは既定で「重なり輪郭結合」「左右余白バランス調整」をOFFにしています（ドットグリッドの座標・余白維持のため。必要に応じて手動でONにできます）。
            </p>
          )}

          <p className={`text-[11px] leading-relaxed ${themeClasses.textMuted}`}>
            ※ 適用すると各文字の左余白（lsb）を輪郭の左端に合わせて再計算します。手動で調整した余白は上書きされます。
          </p>
          {openContourCount > 0 && (
            <p className={`text-[11px] leading-relaxed ${themeClasses.textMuted}`}>
              ※ 開輪郭 {openContourCount} 本は太さ調整の対象外です（位置・形状は変わりません）。太くするには先にアウトライン化してください。
            </p>
          )}
        </div>
      </ModalSection>
    </div>
  </div>
);
