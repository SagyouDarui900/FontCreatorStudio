import React, { useMemo, useState } from 'react';
import { Contrast, RefreshCw, Wand2, Edit3, CheckCircle2, AlertTriangle } from 'lucide-react';
import { FontProject } from '../types';
import { ThemeMode, getThemeClasses, isLightTheme } from '../utils/theme';
import { ModalShell } from './modals/ModalShell';
import { ModalFooter } from './modals/ModalFooter';
import {
  buildInkDensityReportFromMeasurements,
  GlyphInkDensityItem,
  INK_CATEGORY_LABELS,
  InkScriptCategory,
  measureProjectInkDensities,
} from '../utils/quality/inkDensity';
import {
  adjustContoursWeight,
  contoursToSvgPath,
  getContoursBoundingBox,
  getSafeGlyphViewBox,
} from '../utils/path';
import { isPixelOnlyGlyph, resolveGlyphContoursForTools } from '../utils/glyphCompletion';
import { DEFAULT_UPM } from '../utils/font/constants';

interface InkDensityModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  theme: ThemeMode;
  onShowToast?: (text: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  onSelectGlyphForEdit?: (unicode: number) => void;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  commitHistory?: (targetUnicode?: number) => void;
  onMetricsChanged?: (reason: string) => void;
}

type FilterMode = 'all' | 'outliers' | InkScriptCategory;

export const InkDensityModal: React.FC<InkDensityModalProps> = ({
  isOpen,
  onClose,
  project,
  setProject,
  theme,
  onShowToast,
  onSelectGlyphForEdit,
  commitAtomicBatch,
  commitHistory,
  onMetricsChanged,
}) => {
  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);
  const upm =
    project.metadata?.unitsPerEm && project.metadata.unitsPerEm > 0
      ? project.metadata.unitsPerEm
      : DEFAULT_UPM;

  const [thresholdPercent, setThresholdPercent] = useState(28);
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [scanTick, setScanTick] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const rawMeasurement = useMemo(() => {
    void scanTick;
    return measureProjectInkDensities(project, { gridSize: 44 });
  }, [project, scanTick]);

  const report = useMemo(
    () => buildInkDensityReportFromMeasurements(rawMeasurement.measurements, rawMeasurement.upm, thresholdPercent),
    [rawMeasurement, thresholdPercent]
  );

  const filteredItems = useMemo(() => {
    if (filterMode === 'all') return report.items;
    if (filterMode === 'outliers') return report.items.filter((it) => it.status !== 'balanced');
    return report.items.filter((it) => it.category === filterMode);
  }, [report.items, filterMode]);

  const outlierItems = useMemo(
    () => report.items.filter((it) => it.status !== 'balanced' && it.suggestedWeightDelta !== 0),
    [report.items]
  );

  const maxObservedRatio = useMemo(() => {
    if (report.items.length === 0) return 0.35;
    return Math.max(0.1, ...report.items.map((it) => Math.max(it.emInkRatio, it.categoryMedian)));
  }, [report.items]);

  const applyAdjustments = (targets: GlyphInkDensityItem[], label: string) => {
    const valid = targets.filter((t) => {
      const g = project.glyphs?.[t.unicode];
      return t.suggestedWeightDelta !== 0 && g && !g.locked && !isPixelOnlyGlyph(g);
    });
    if (valid.length === 0) {
      onShowToast?.('補正できるグリフがありません（ロック中・ピクセル文字・または対象なし）', 'info');
      return;
    }
    const updates: Array<{ unicode: number; contours: ReturnType<typeof adjustContoursWeight>; lsb: number | undefined }> = [];
    for (const item of valid) {
      const g = project.glyphs?.[item.unicode];
      if (!g || g.locked || isPixelOnlyGlyph(g)) continue;
      const contours = resolveGlyphContoursForTools(g, project.metadata, project.pixelFontSettings);
      if (!contours.length) continue;
      const nextContours = adjustContoursWeight(contours, item.suggestedWeightDelta);
      if (!nextContours.length) continue;
      const nextBbox = getContoursBoundingBox(nextContours);
      updates.push({
        unicode: item.unicode,
        contours: nextContours,
        lsb: Number.isFinite(nextBbox.minX) ? Math.round(nextBbox.minX) : g.lsb,
      });
    }
    if (updates.length === 0) {
      onShowToast?.('補正できるグリフがありません（輪郭が細すぎるか対象なし）', 'info');
      return;
    }

    const unicodes = updates.map((u) => u.unicode);
    if (commitAtomicBatch) {
      commitAtomicBatch(unicodes, undefined, { label });
    } else if (updates.length === 1 && commitHistory) {
      commitHistory(updates[0].unicode);
    }

    setProject((prev) => {
      const nextGlyphs = { ...prev.glyphs };
      for (const upd of updates) {
        const g = nextGlyphs[upd.unicode];
        if (!g || g.locked || isPixelOnlyGlyph(g)) continue;
        nextGlyphs[upd.unicode] = {
          ...g,
          contours: upd.contours,
          lsb: upd.lsb ?? g.lsb,
          pixelData: undefined,
          vectorContoursBackup: undefined,
          modified: true,
          updatedAt: Date.now(),
        };
      }
      return { ...prev, glyphs: nextGlyphs, updatedAt: Date.now() };
    });

    onMetricsChanged?.('ink-density-balance');
    setScanTick((t) => t + 1);
    onShowToast?.(`${updates.length} 文字の線の太さを補正しました`, 'success');
  };

  if (!isOpen) return null;

  return (
    <ModalShell
      title="黒み（インク濃度）バランス診断"
      subtitle="文字種ごとに見た目の濃淡（EM枠内の黒面積率）を計測し、浮いている文字を検出・太さ補正します"
      icon={<Contrast className="w-4 h-4 sm:w-5 sm:h-5" />}
      theme={theme}
      themeClasses={themeClasses}
      maxWidth="6xl"
      isFullscreen={isFullscreen}
      onToggleFullscreen={() => setIsFullscreen((v) => !v)}
      onClose={onClose}
      footer={
        <ModalFooter
          primaryLabel="閉じる"
          onPrimary={onClose}
          theme={theme}
          themeClasses={themeClasses}
          leftInfo={
            <button
              type="button"
              disabled={outlierItems.length === 0}
              onClick={() => applyAdjustments(outlierItems, '黒み外れ値の一括補正')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap ${themeClasses.accentBtn}`}
            >
              <Wand2 className="w-3.5 h-3.5 shrink-0" />
              <span>外れ値を一括補正 ({outlierItems.length}字)</span>
            </button>
          }
        />
      }
    >
      <div className="space-y-4">
        {/* Controls & Summary Row */}
        <div className={`p-3.5 rounded-xl border flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 ${themeClasses.cardBg} ${themeClasses.border}`}>
          <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
            <div>
              <span className={themeClasses.textMuted}>検査済</span>
              <span className="ml-1.5 font-mono font-bold text-sm">{report.totalAnalyzed}字</span>
            </div>
            <span aria-hidden="true" className={themeClasses.textMuted}>·</span>
            <div>
              <span className={themeClasses.textMuted}>適正</span>
              <span className="ml-1.5 font-mono font-bold text-sm">{report.balancedCount}字</span>
            </div>
            <span aria-hidden="true" className={themeClasses.textMuted}>·</span>
            <div className="flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span className={themeClasses.textMuted}>濃い</span>
              <span className="font-mono font-bold text-sm">{report.darkCount}字</span>
            </div>
            <span aria-hidden="true" className={themeClasses.textMuted}>·</span>
            <div className="flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5 text-sky-500 shrink-0" />
              <span className={themeClasses.textMuted}>薄い</span>
              <span className="font-mono font-bold text-sm">{report.lightCount}字</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs">
              <span className={themeClasses.textMuted}>許容偏差</span>
              <input
                type="range"
                min={15}
                max={50}
                step={1}
                value={thresholdPercent}
                onChange={(e) => setThresholdPercent(Number(e.target.value))}
                className="w-24 accent-emerald-600 cursor-pointer"
              />
              <span className="font-mono tabular-nums font-bold w-10 text-right">±{thresholdPercent}%</span>
            </label>
            <button
              type="button"
              onClick={() => setScanTick((t) => t + 1)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
            >
              <RefreshCw className="w-3.5 h-3.5 shrink-0" />
              <span>再計測</span>
            </button>
          </div>
        </div>

        {/* Category Filter Segmented Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `すべて (${report.totalAnalyzed})` },
              { id: 'outliers', label: `外れ値のみ (${report.darkCount + report.lightCount})` },
              ...report.categories.map((c) => ({
                id: c.category,
                label: `${c.label} (${c.count})`,
              })),
            ] as Array<{ id: FilterMode; label: string }>
          ).map((tab) => {
            const active = filterMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? `${themeClasses.accentBadge} ${themeClasses.accentBorder}`
                    : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Per-Category Reference Summary */}
        {report.categories.length > 0 && (
          <div className={`grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs`}>
            {report.categories.map((cat) => (
              <div
                key={cat.category}
                className={`px-3 py-2 rounded-lg border ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
              >
                <div className={`text-[11px] font-bold ${themeClasses.textMuted}`}>{cat.label}</div>
                <div className="font-mono tabular-nums font-bold text-sm mt-0.5">
                  {(cat.medianEmRatio * 100).toFixed(1)}%
                </div>
                <div className={`text-[10.5px] font-mono tabular-nums ${themeClasses.textMuted}`}>
                  濃{cat.darkCount} / 薄{cat.lightCount}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Glyph Balance Table / List */}
        {filteredItems.length === 0 ? (
          <div className={`p-8 text-center rounded-xl border text-xs ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted}`}>
            {report.totalAnalyzed === 0
              ? '作字済みのグリフがありません。文字を描画してから計測してください。'
              : '該当するグリフはありません。'}
          </div>
        ) : (
          <div className={`rounded-xl border overflow-hidden ${themeClasses.cardBg} ${themeClasses.border}`}>
            <div className="overflow-x-auto max-h-[420px] custom-scrollbar">
              <table className="w-full text-xs border-collapse">
                <thead className={`sticky top-0 z-10 border-b ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                  <tr className={`text-left ${themeClasses.textMuted}`}>
                    <th className="py-2 px-3">文字</th>
                    <th className="py-2 px-3">種別</th>
                    <th className="py-2 px-3 min-w-[200px]">黒み比率 (縦線=種別中央値)</th>
                    <th className="py-2 px-3 text-right">偏差</th>
                    <th className="py-2 px-3">判定</th>
                    <th className="py-2 px-3 text-right">推定線幅</th>
                    <th className="py-2 px-3 text-right">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.slice(0, 200).map((item) => {
                    const g = project.glyphs?.[item.unicode];
                    const contours = g
                      ? resolveGlyphContoursForTools(g, project.metadata, project.pixelFontSettings)
                      : [];
                    const svgPath = contours.length > 0 ? contoursToSvgPath(contours) : '';
                    const vb = contours.length > 0 ? getSafeGlyphViewBox(contours, upm) : `0 0 ${upm} ${upm}`;
                    const barPct = Math.min(100, (item.emInkRatio / maxObservedRatio) * 100);
                    const medPct = Math.min(100, (item.categoryMedian / maxObservedRatio) * 100);

                    return (
                      <tr
                        key={item.unicode}
                        className={`border-b last:border-b-0 ${themeClasses.border} hover:bg-stone-500/5`}
                      >
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-2">
                            <svg
                              width={28}
                              height={28}
                              viewBox={vb}
                              className={`shrink-0 rounded border ${themeClasses.border} ${isLight ? 'bg-white' : 'bg-stone-950'}`}
                            >
                              {svgPath && (
                                <path
                                  d={svgPath}
                                  fill={isLight ? '#0f172a' : '#f8fafc'}
                                  fillRule="nonzero"
                                />
                              )}
                            </svg>
                            <div className="min-w-0">
                              <div className="font-bold text-sm leading-tight">{item.char}</div>
                              <div className={`font-mono text-[10px] ${themeClasses.textMuted}`}>
                                U+{item.unicode.toString(16).toUpperCase().padStart(4, '0')}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className={`py-2 px-3 whitespace-nowrap ${themeClasses.textMuted}`}>
                          {INK_CATEGORY_LABELS[item.category]}
                        </td>
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-2">
                            <div className={`relative h-2.5 flex-1 rounded-sm overflow-hidden ${isLight ? 'bg-stone-200' : 'bg-stone-800'}`}>
                              <div
                                className={`h-full transition-all ${
                                  item.status === 'tooDark'
                                    ? 'bg-amber-500'
                                    : item.status === 'tooLight'
                                      ? 'bg-sky-500'
                                      : 'bg-emerald-500'
                                }`}
                                style={{ width: `${barPct}%` }}
                              />
                              <div
                                className={`absolute top-0 bottom-0 w-0.5 ${isLight ? 'bg-stone-900' : 'bg-white'}`}
                                style={{ left: `${medPct}%` }}
                                title={`種別中央値: ${(item.categoryMedian * 100).toFixed(1)}%`}
                              />
                            </div>
                            <span className="font-mono tabular-nums text-[11px] w-11 text-right shrink-0">
                              {(item.emInkRatio * 100).toFixed(1)}%
                            </span>
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {item.deviationPercent > 0 ? `+${item.deviationPercent}%` : `${item.deviationPercent}%`}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          {item.status === 'tooDark' ? (
                            <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-bold">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              濃い
                            </span>
                          ) : item.status === 'tooLight' ? (
                            <span className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 font-bold">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              薄い
                            </span>
                          ) : (
                            <span className={`inline-flex items-center gap-1 ${themeClasses.textMuted}`}>
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                              適正
                            </span>
                          )}
                        </td>
                        <td className={`py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap ${themeClasses.textMuted}`}>
                          {item.estimatedStrokeWidth > 0 ? `${item.estimatedStrokeWidth.toFixed(0)}u` : '—'}
                        </td>
                        <td className="py-2 px-3">
                          <div className="flex items-center justify-end gap-1.5">
                            {item.status !== 'balanced' && item.suggestedWeightDelta !== 0 && (
                              <button
                                type="button"
                                disabled={Boolean(g?.locked || isPixelOnlyGlyph(g))}
                                onClick={() => applyAdjustments([item], `「${item.char}」の黒み補正`)}
                                className={`px-2 py-1 rounded-md border text-[11px] font-bold whitespace-nowrap cursor-pointer disabled:opacity-40 ${themeClasses.accentBadge}`}
                                title={
                                  isPixelOnlyGlyph(g)
                                    ? 'ピクセル文字は太さ自動補正の対象外です'
                                    : `線の太さを ${item.suggestedWeightDelta > 0 ? '+' : ''}${item.suggestedWeightDelta} 単位調整`
                                }
                              >
                                {item.suggestedWeightDelta > 0
                                  ? `太く (+${item.suggestedWeightDelta})`
                                  : `細く (${item.suggestedWeightDelta})`}
                              </button>
                            )}
                            {onSelectGlyphForEdit && (
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectGlyphForEdit(item.unicode);
                                  onClose();
                                }}
                                className={`px-2 py-1 rounded-md border text-[11px] font-bold flex items-center gap-1 whitespace-nowrap cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                              >
                                <Edit3 className="w-3 h-3 shrink-0" />
                                <span>編集</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {filteredItems.length > 200 && (
              <div className={`px-3 py-1.5 border-t text-[11px] ${themeClasses.border} ${themeClasses.textMuted}`}>
                偏差が大きい上位 200 文字を表示中（全 {filteredItems.length} 文字）
              </div>
            )}
          </div>
        )}
      </div>
    </ModalShell>
  );
};
