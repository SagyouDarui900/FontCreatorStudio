import React from 'react';
import {
  AlignHorizontal,
  AlignVertical,
  SizePreset,
} from './types';
import { ThemeClasses } from '../../utils/theme';
import { ModalSection } from '../modals/ModalSection';
import { SliderRow } from '../modals/SliderRow';

interface BatchTransformAndAdvanceSectionProps {
  themeClasses: ThemeClasses;
  unitsPerEm: number;
  alignH: AlignHorizontal;
  setAlignH: (a: AlignHorizontal) => void;
  alignV: AlignVertical;
  setAlignV: (a: AlignVertical) => void;
  offsetX: number;
  setOffsetX?: (v: number) => void;
  offsetY: number;
  setOffsetY?: (v: number) => void;
  rotateDeg: number;
  setRotateDeg?: (v: number) => void;
  slantDeg: number;
  setSlantDeg?: (v: number) => void;
  unifyAdvance: boolean;
  setUnifyAdvance: (u: boolean) => void;
  advanceWidth: number;
  setAdvanceWidth: (w: number) => void;
  setSizePreset: (preset: SizePreset) => void;
}

export const BatchTransformAndAdvanceSection: React.FC<BatchTransformAndAdvanceSectionProps> = ({
  themeClasses,
  unitsPerEm,
  alignH,
  setAlignH,
  alignV,
  setAlignV,
  offsetX,
  setOffsetX,
  offsetY,
  setOffsetY,
  rotateDeg,
  setRotateDeg,
  slantDeg,
  setSlantDeg,
  unifyAdvance,
  setUnifyAdvance,
  advanceWidth,
  setAdvanceWidth,
  setSizePreset,
}) => {
  const maxOffsetAbs = Math.max(250, Math.round(unitsPerEm * 0.5));
  const offsetStep = Math.max(1, Math.round(unitsPerEm / 200));
  const [advanceInput, setAdvanceInput] = React.useState<string>(() => String(advanceWidth));

  React.useEffect(() => {
    setAdvanceInput(String(advanceWidth));
  }, [advanceWidth]);

  return (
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
              className="rounded accent-[var(--fcs-selection-color)] w-4 h-4 shrink-0"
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
  );
};

interface BatchOptimizationAndFilterSectionsProps {
  themeClasses: ThemeClasses;
  optimizePoints: boolean;
  setOptimizePoints: (o: boolean) => void;
  normalizeWinding: boolean;
  setNormalizeWinding: (w: boolean) => void;
  cornerRadius: number;
  setCornerRadius?: (r: number) => void;
  outlineThickness: number;
  setOutlineThickness?: (t: number) => void;
  roughenAmount: number;
  setRoughenAmount?: (a: number) => void;
  roughenSeed: number;
  setRoughenSeed?: (s: number) => void;
}

export const BatchOptimizationAndFilterSections: React.FC<BatchOptimizationAndFilterSectionsProps> = ({
  themeClasses,
  optimizePoints,
  setOptimizePoints,
  normalizeWinding,
  setNormalizeWinding,
  cornerRadius,
  setCornerRadius,
  outlineThickness,
  setOutlineThickness,
  roughenAmount,
  setRoughenAmount,
  roughenSeed,
  setRoughenSeed,
}) => (
  <>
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
            className="mt-0.5 rounded accent-[var(--fcs-selection-color)] w-4 h-4 shrink-0"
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
            className="mt-0.5 rounded accent-[var(--fcs-selection-color)] w-4 h-4 shrink-0"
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
  </>
);
