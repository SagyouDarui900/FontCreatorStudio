import React from 'react';
import { AlertTriangle, CheckCircle2, RotateCcw, Sparkles } from 'lucide-react';
import { FontProject, GlyphData } from '../../types';
import { autoAlignContoursForInterpolation } from '../../utils/font/interpolationAlign';
import { ThemeClasses, ThemeMode } from '../../utils/theme';
import { groupContoursForRendering } from '../../utils/path';
import {
  analyzeMultiAxisCompatibility,
  MultiAxisConfigItem,
  VariableAxisTag,
} from '../../utils/font';
import { ModalSection } from '../modals/ModalSection';
import { SliderRow } from '../modals/SliderRow';
import { AXIS_LABELS, ExternalMasterSlot } from './multiAxisVariableUtils';

export interface MultiAxisPreviewColumnProps {
  theme: ThemeMode;
  isLight: boolean;
  themeClasses: ThemeClasses;
  project: FontProject;
  upm: number;
  emScale: number;
  baselineY: number;
  nonEmptyGlyphs: GlyphData[];
  axes: MultiAxisConfigItem[];
  enabledAxes: MultiAxisConfigItem[];
  previewGlyph: GlyphData | null;
  setPreviewCharUnicode: (unicode: number) => void;
  previewData: {
    contours: GlyphData['contours'];
    advanceWidth: number;
    viewBox: string;
  };
  previewRenderGroups: ReturnType<typeof groupContoursForRendering>;
  previewCoords: Record<VariableAxisTag, number>;
  setPreviewCoords: React.Dispatch<React.SetStateAction<Record<VariableAxisTag, number>>>;
  compatReport: ReturnType<typeof analyzeMultiAxisCompatibility>;
  masterProjects: Partial<Record<ExternalMasterSlot, FontProject>>;
  onChangeMasterProjects: (next: Partial<Record<ExternalMasterSlot, FontProject>>) => void;
  allowResample: boolean;
  setAllowResample: (val: boolean) => void;
  onShowToast?: (text: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const MultiAxisPreviewColumn: React.FC<MultiAxisPreviewColumnProps> = ({
  theme,
  isLight,
  themeClasses,
  project,
  upm,
  emScale,
  baselineY,
  nonEmptyGlyphs,
  axes,
  enabledAxes,
  previewGlyph,
  setPreviewCharUnicode,
  previewData,
  previewRenderGroups,
  previewCoords,
  setPreviewCoords,
  compatReport,
  masterProjects,
  onChangeMasterProjects,
  allowResample,
  setAllowResample,
  onShowToast,
}) => (
  <div className="lg:col-span-5 lg:sticky lg:top-0 space-y-3">
    <ModalSection
      title="ライブ複数軸プレビュー"
      badge={
        <span className={`ml-auto px-2 py-0.5 rounded font-mono text-[11px] font-bold tabular-nums border ${themeClasses.accentBadge}`}>
          {enabledAxes.map((a) => a.tag).join(' · ') || '軸なし'}
        </span>
      }
      theme={theme}
      themeClasses={themeClasses}
    >
      <div className="space-y-2.5">
        {nonEmptyGlyphs.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {nonEmptyGlyphs.slice(0, 8).map((g) => (
              <button
                key={g.unicode}
                type="button"
                onClick={() => setPreviewCharUnicode(g.unicode)}
                className={`w-8 h-8 rounded-lg text-xs font-bold border shrink-0 cursor-pointer flex items-center justify-center ${
                  previewGlyph?.unicode === g.unicode
                    ? themeClasses.accentBtn
                    : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`
                }`}
              >
                {g.char}
              </button>
            ))}
          </div>
        )}

        <div className={`relative w-full aspect-square max-w-[230px] mx-auto rounded-xl border flex items-center justify-center overflow-hidden ${themeClasses.canvasOuterBg} ${themeClasses.border}`}>
          <svg viewBox={previewData.viewBox} className="w-full h-full p-2 pointer-events-none">
            <rect
              x={0}
              y={0}
              width={upm}
              height={upm}
              fill="none"
              stroke="#94a3b8"
              strokeDasharray={`${6 * emScale} ${6 * emScale}`}
              strokeWidth={4 * emScale}
              opacity={0.3}
            />
            <line
              x1={0}
              y1={baselineY}
              x2={upm}
              y2={baselineY}
              stroke="#f87171"
              strokeDasharray={`${8 * emScale} ${8 * emScale}`}
              strokeWidth={4 * emScale}
              opacity={0.45}
            />
            <line
              x1={previewData.advanceWidth}
              y1={0}
              x2={previewData.advanceWidth}
              y2={upm}
              stroke="#10b981"
              strokeDasharray={`${6 * emScale} ${6 * emScale}`}
              strokeWidth={3 * emScale}
              opacity={0.55}
            />
            {previewRenderGroups.map((group) => (
              <path
                key={group.id}
                d={group.d}
                fill={isLight ? '#0f172a' : '#ecfdf5'}
                fillRule={group.fillRule}
              />
            ))}
          </svg>
          <div className="absolute bottom-2 right-2 text-[10px] font-mono tabular-nums opacity-75">
            送り幅: {previewData.advanceWidth}
          </div>
        </div>

        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className={`font-semibold ${themeClasses.textMuted}`}>軸テストスライダー</span>
            <button
              type="button"
              onClick={() =>
                setPreviewCoords({
                  wght: axes.find((a) => a.tag === 'wght')?.defaultValue ?? 400,
                  wdth: axes.find((a) => a.tag === 'wdth')?.defaultValue ?? 100,
                  slnt: axes.find((a) => a.tag === 'slnt')?.defaultValue ?? 0,
                  opsz: axes.find((a) => a.tag === 'opsz')?.defaultValue ?? 14,
                })
              }
              className={`inline-flex items-center gap-1 text-[10px] font-bold hover:underline cursor-pointer ${themeClasses.accentText}`}
            >
              <RotateCcw className="w-3 h-3" />
              規定値に戻す
            </button>
          </div>
          {enabledAxes.map((ax) => {
            const meta = AXIS_LABELS[ax.tag];
            return (
              <SliderRow
                key={ax.tag}
                label={ax.tag.toUpperCase()}
                value={previewCoords[ax.tag]}
                min={ax.minValue}
                max={ax.maxValue}
                step={meta.step}
                unit={meta.unit}
                onChange={(v) => setPreviewCoords((prev) => ({ ...prev, [ax.tag]: v }))}
                theme={theme}
                themeClasses={themeClasses}
              />
            );
          })}
        </div>
      </div>
    </ModalSection>

    <ModalSection
      title="マスター互換性チェック"
      badge={
        <span
          className={`ml-auto px-2 py-0.5 rounded font-mono text-[11px] font-bold tabular-nums border ${
            compatReport.skippedGlyphs === 0
              ? themeClasses.accentBadge
              : 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/40'
          }`}
        >
          {compatReport.compatibleGlyphs} / {compatReport.totalGlyphs} 互換
        </span>
      }
      theme={theme}
      themeClasses={themeClasses}
    >
      <div className="space-y-1.5 text-[11px]">
        <div className="flex items-center gap-1.5 font-semibold">
          {compatReport.skippedGlyphs === 0 ? (
            <>
              <CheckCircle2 className={`w-3.5 h-3.5 ${themeClasses.accentText} shrink-0`} />
              <span>全グリフの頂点構造が互換です（gvar / HVAR / STAT 出力可能）</span>
            </>
          ) : (
            <>
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span>
                {compatReport.skippedGlyphs} 文字は外部マスターとの頂点数不一致により補間対象外になります
              </span>
            </>
          )}
        </div>
        {compatReport.issues.slice(0, 4).map((issue, idx) => (
          <p key={idx} className={`text-[10.5px] font-mono ${themeClasses.textMuted}`}>
            • {issue}
          </p>
        ))}
        {Object.keys(masterProjects).length > 0 && (
          <div className="pt-2 border-t border-stone-200 dark:border-stone-700/80 space-y-1.5">
            <label className={`flex items-center gap-1.5 text-[10.5px] cursor-pointer ${themeClasses.textMuted}`}>
              <input
                type="checkbox"
                checked={allowResample}
                onChange={(e) => setAllowResample(e.target.checked)}
                className="accent-[var(--fcs-selection-color)] rounded"
              />
              <span>頂点数不一致時に均等リサンプリングして揃える</span>
            </label>
            <button
              type="button"
              onClick={() => {
                const nextMasters: Partial<Record<ExternalMasterSlot, FontProject>> = {};
                let alignedGlyphs = 0;
                let flipped = 0;
                let rotated = 0;
                let resampled = 0;
                for (const [slotKey, mProj] of Object.entries(masterProjects)) {
                  if (!mProj) continue;
                  const slot = slotKey as ExternalMasterSlot;
                  const nextGlyphs = { ...(mProj.glyphs || {}) };
                  for (const [uk, g] of Object.entries(nextGlyphs)) {
                    const u = Number(uk);
                    const baseG = project.glyphs?.[u];
                    if (!baseG?.contours?.length || !g?.contours?.length) continue;
                    const res = autoAlignContoursForInterpolation(
                      baseG.contours,
                      g.contours,
                      { allowResample }
                    );
                    if (
                      res.reordered ||
                      res.windingFlippedCount > 0 ||
                      res.startRotatedCount > 0 ||
                      res.resampledCount > 0
                    ) {
                      nextGlyphs[u] = { ...g, contours: res.contours };
                      alignedGlyphs++;
                      flipped += res.windingFlippedCount;
                      rotated += res.startRotatedCount;
                      resampled += res.resampledCount;
                    }
                  }
                  nextMasters[slot] = { ...mProj, glyphs: nextGlyphs };
                }
                onChangeMasterProjects(nextMasters);
                if (alignedGlyphs > 0) {
                  onShowToast?.(
                    `${alignedGlyphs}字を整列しました（向き反転${flipped}・開始点調整${rotated}${resampled > 0 ? `・再分割${resampled}` : ''}）`,
                    'success'
                  );
                } else {
                  onShowToast?.('変更が必要な輪郭はありませんでした', 'info');
                }
              }}
              className={`w-full py-1.5 px-2.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer ${themeClasses.accentBtn}`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>読込済み外部マスターを自動整列</span>
            </button>
          </div>
        )}
      </div>
    </ModalSection>
  </div>
);
