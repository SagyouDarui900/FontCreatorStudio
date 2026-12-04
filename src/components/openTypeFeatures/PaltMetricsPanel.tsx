import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, SlidersHorizontal, Sparkles } from 'lucide-react';
import { FontProject, ProportionalMetricsConfig } from '../../types';
import { ThemeClasses } from '../../utils/theme';
import { SliderRow } from '../modals/SliderRow';
import { getContoursBoundingBox } from '../../utils/path';
import {
  clampUnitsPerEm,
  computeGlyphSafeScale,
  scaleStoredProportionalMetric,
} from '../../utils/font/metrics';

interface PaltMetricsPanelProps {
  /** Project, used to scale the displayed values with each glyph's own safeScale. */
  project?: FontProject;
  paltConfig?: ProportionalMetricsConfig;
  /**
   * The export scale factor (1.0 for raw, 1.35 for standard_jp, the
   * custom value otherwise). The displayed advances are scaled by it,
   * so they match the GPOS values of the written font.
   */
  exportScaleFactor?: number;
  opticalSideBearingPercent: number;
  themeClasses: ThemeClasses;
  onChangeOpticalSideBearingPercent: (value: number) => void;
  onAutoDerivePalt: () => void;
  onTogglePaltGlobal: () => void;
  onTogglePaltItem: (unicode: number) => void;
  onToggleVpalItem?: (unicode: number) => void;
  metricsStaleNotice?: boolean;
  onOpenKerning?: () => void;
}

export const PaltMetricsPanel: React.FC<PaltMetricsPanelProps> = ({
  project,
  paltConfig,
  exportScaleFactor,
  opticalSideBearingPercent,
  themeClasses,
  onChangeOpticalSideBearingPercent,
  onAutoDerivePalt,
  onTogglePaltGlobal,
  onTogglePaltItem,
  onToggleVpalItem,
  metricsStaleNotice = false,
  onOpenKerning,
}) => {
  const [metricsView, setMetricsView] = useState<'palt' | 'vpal'>('palt');
  const safePercent =
    typeof opticalSideBearingPercent === 'number' && Number.isFinite(opticalSideBearingPercent)
      ? opticalSideBearingPercent
      : 5;
  const displayScale =
    typeof exportScaleFactor === 'number' &&
    Number.isFinite(exportScaleFactor) &&
    exportScaleFactor > 0
      ? exportScaleFactor
      : 1;
  // The stored lists are derived from the unscaled outline. Display
  // them scaled the way compileFont scales them: each glyph with its
  // own safeScale (the scale actually applied to its outline), so the
  // shown advance and delta match the GPOS values of the written
  // font. A glyph no longer in the project falls back to the full
  // export scale.
  const scaleForDisplay = <T extends { unicode: number; proportionalAdvance: number; originalAdvance: number; deltaAdvance: number }>(
    metric: T
  ): T => {
    const glyph = project?.glyphs?.[metric.unicode];
    if (glyph?.contours && glyph.contours.length > 0) {
      const bbox = getContoursBoundingBox(glyph.contours);
      if (bbox.width > 0 && bbox.height > 0) {
        return scaleStoredProportionalMetric(
          metric,
          computeGlyphSafeScale(bbox, clampUnitsPerEm(project?.metadata?.unitsPerEm), displayScale)
        );
      }
    }
    return scaleStoredProportionalMetric(metric, displayScale);
  };
  const paltList = useMemo(
    () => (paltConfig?.paltList || []).map(scaleForDisplay),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [paltConfig?.paltList, project?.glyphs, project?.metadata?.unitsPerEm, displayScale]
  );
  const vpalList = useMemo(
    () => (paltConfig?.vpalList || []).map(scaleForDisplay),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [paltConfig?.vpalList, project?.glyphs, project?.metadata?.unitsPerEm, displayScale]
  );
  const activeList = metricsView === 'palt' ? paltList : vpalList;

  return (
    <div className="space-y-4">
      <div
        className={`p-3.5 sm:p-4 rounded-xl border transition-colors space-y-3 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center border shrink-0 ${
                paltConfig?.enabled
                  ? themeClasses.accentBadge
                  : `${themeClasses.cardBg} ${themeClasses.textMuted} ${themeClasses.border}`
              }`}
            >
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm sm:text-base">
                プロポーショナルメトリクス (`palt` / `vpal` GPOS Table)
              </h3>
              <p className={`text-xs mt-0.5 ${themeClasses.textMuted}`}>
                全角仮想ボディから字面外の余白を詰め、ツメ組み時のみGPOSの横 (`palt`)・縦 (`vpal`) で字送りを調整します
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={onAutoDerivePalt}
              className={`flex-1 sm:flex-none justify-center px-3 py-2 sm:py-1.5 rounded-xl border text-xs font-bold flex items-center space-x-1.5 transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.accentText} ${themeClasses.activeToolHover}`}
            >
              <Sparkles className={`w-3.5 h-3.5 ${themeClasses.accentText}`} />
              <span>全グリフの字面から一括自動算出</span>
            </button>

            <button
              type="button"
              onClick={onTogglePaltGlobal}
              className={`flex-1 sm:flex-none justify-center px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                paltConfig?.enabled
                  ? themeClasses.accentBtn
                  : `${themeClasses.cardBg} border ${themeClasses.border} ${themeClasses.textMuted}`
              }`}
            >
              {paltConfig?.enabled ? 'palt/vpal 機能 ON' : 'palt/vpal 機能 OFF'}
            </button>

            {onOpenKerning && (
              <button
                type="button"
                onClick={onOpenKerning}
                className={`px-3 py-2 sm:py-1.5 rounded-xl border text-xs font-bold flex items-center space-x-1.5 transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>カーニング調整へ</span>
              </button>
            )}
          </div>
        </div>

        {metricsStaleNotice && (
          <div className="p-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>輪郭・メトリクス変更後の再算出が推奨されます（現在の一覧は変更前の可能性があります）。</span>
            </div>
            <button
              type="button"
              onClick={onAutoDerivePalt}
              className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-bold hover:bg-amber-700 cursor-pointer shrink-0"
            >
              今すぐpalt再算出
            </button>
          </div>
        )}

        {/* Optical Padding slider */}
        <div className={`pt-3 border-t ${themeClasses.border}`}>
          <SliderRow
            label="光学サイドベアリング余白比率"
            value={safePercent}
            min={1}
            max={15}
            step={1}
            unit="%"
            onChange={onChangeOpticalSideBearingPercent}
            hint="字面の上下左右に確保する最小余白。字面輪郭（インク領域）の外側に付与する均等マージン率（横 `palt`・縦 `vpal` 共通）"
            themeClasses={themeClasses}
          />
        </div>
      </div>

      {/* Registered / Derived Palt & Vpal Glyph Metrics List */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <h4
              className={`text-xs font-bold uppercase tracking-wider flex items-center space-x-1.5 ${themeClasses.textMuted}`}
            >
              <span>登録済みツメ量一覧</span>
            </h4>
            <div className={`inline-flex rounded-lg border p-0.5 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
              <button
                onClick={() => setMetricsView('palt')}
                className={`px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                  metricsView === 'palt'
                    ? themeClasses.accentBtn
                    : themeClasses.textMuted
                }`}
              >
                横 (palt: {paltList.length})
              </button>
              <button
                onClick={() => setMetricsView('vpal')}
                className={`px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                  metricsView === 'vpal'
                    ? themeClasses.accentBtn
                    : themeClasses.textMuted
                }`}
              >
                縦 (vpal: {vpalList.length})
              </button>
            </div>
          </div>
          <span className={`text-[11px] font-mono ${themeClasses.textMuted}`}>
            有効: {activeList.filter((p) => p.enabled).length} / {activeList.length} 件
          </span>
        </div>
        <p className={`text-[11px] ${themeClasses.textMuted}`}>
          表示値は書き出し倍率 ×{displayScale.toFixed(2)} を適用した値です。書き出される GPOS のツメ量と一致します。
        </p>

        {activeList.length === 0 ? (
          <div
            className={`p-8 rounded-xl border text-center space-y-3 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
          >
            <Sparkles className={`w-8 h-8 mx-auto ${themeClasses.accentText}`} />
            <div className="space-y-1">
              <p className="font-bold text-sm">
                {metricsView === 'palt'
                  ? '横書きプロポーショナルメトリクス (palt) がまだ算出されていません'
                  : '縦書きプロポーショナルメトリクス (vpal) がまだ算出されていません'}
              </p>
              <p className={`text-xs ${themeClasses.textMuted}`}>
                「全グリフの字面から一括自動算出」をクリックすると、作成した文字のインク境界から横・縦のツメ幅を自動生成します。
              </p>
            </div>
            <button
              onClick={onAutoDerivePalt}
              className={`px-4 py-2 rounded-xl font-bold text-xs transition-colors cursor-pointer ${themeClasses.accentBtn}`}
            >
              今すぐ自動算出する
            </button>
          </div>
        ) : metricsView === 'palt' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
            {paltList.map((metric) => (
              <div
                key={metric.unicode}
                className={`p-2.5 rounded-xl border flex items-center justify-between text-xs transition-colors ${
                  metric.enabled
                    ? `${themeClasses.cardBg} ${themeClasses.accentBorder}`
                    : `${themeClasses.subtoolbarBg} ${themeClasses.border} opacity-60`
                }`}
              >
                <div className="flex items-center space-x-2.5 min-w-0">
                  <button
                    onClick={() => onTogglePaltItem(metric.unicode)}
                    className={`w-8 h-8 sm:w-5 sm:h-5 rounded border flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                      metric.enabled
                        ? `${themeClasses.accentBtn} border-transparent`
                        : themeClasses.border
                    }`}
                  >
                    {metric.enabled && <Check className="w-3.5 h-3.5" />}
                  </button>

                  <div
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center text-lg font-bold shrink-0 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                  >
                    {metric.char}
                  </div>

                  <div className="min-w-0 font-mono text-[11px]">
                    <div className="font-sans font-bold truncate">
                      U+{metric.unicode.toString(16).toUpperCase()}
                    </div>
                    <div className={`text-[10px] ${themeClasses.textMuted}`}>
                      {metric.originalAdvance} →{' '}
                      <strong className={themeClasses.accentText}>
                        {metric.proportionalAdvance}
                      </strong>{' '}
                      ({metric.deltaAdvance})
                    </div>
                  </div>
                </div>

                <div className={`text-right text-[10px] font-mono ${themeClasses.textMuted}`}>
                  <div>L:{metric.opticalMarginLeft}</div>
                  <div>R:{metric.opticalMarginRight}</div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
            {vpalList.map((metric) => (
              <div
                key={metric.unicode}
                className={`p-2.5 rounded-xl border flex items-center justify-between text-xs transition-colors ${
                  metric.enabled
                    ? `${themeClasses.cardBg} ${themeClasses.accentBorder}`
                    : `${themeClasses.subtoolbarBg} ${themeClasses.border} opacity-60`
                }`}
              >
                <div className="flex items-center space-x-2.5 min-w-0">
                  <button
                    onClick={() => onToggleVpalItem?.(metric.unicode)}
                    disabled={!onToggleVpalItem}
                    className={`w-8 h-8 sm:w-5 sm:h-5 rounded border flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                      metric.enabled
                        ? `${themeClasses.accentBtn} border-transparent`
                        : themeClasses.border
                    }`}
                  >
                    {metric.enabled && <Check className="w-3.5 h-3.5" />}
                  </button>

                  <div
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center text-lg font-bold shrink-0 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                  >
                    {metric.char}
                  </div>

                  <div className="min-w-0 font-mono text-[11px]">
                    <div className="font-sans font-bold truncate">
                      U+{metric.unicode.toString(16).toUpperCase()}
                    </div>
                    <div className={`text-[10px] ${themeClasses.textMuted}`}>
                      {metric.originalAdvance} →{' '}
                      <strong className={themeClasses.accentText}>
                        {metric.proportionalAdvance}
                      </strong>{' '}
                      ({metric.deltaAdvance})
                    </div>
                  </div>
                </div>

                <div className={`text-right text-[10px] font-mono ${themeClasses.textMuted}`}>
                  <div>T:{metric.opticalMarginTop}</div>
                  <div>B:{metric.opticalMarginBottom}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
