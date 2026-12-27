import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileJson, Plus, RotateCcw, Sparkles, Trash2, Upload } from 'lucide-react';
import { FontProject, FontProjectMaster, GlyphData, PathContour } from '../../types';
import { autoAlignContoursForInterpolation } from '../../utils/font/interpolationAlign';
import { ThemeClasses, ThemeMode } from '../../utils/theme';
import {
  adjustContoursWeight,
  getSafeGlyphViewBox,
  groupContoursForRendering,
} from '../../utils/path';
import {
  analyzeMultiAxisCompatibility,
  buildDesignspaceXml,
  MultiAxisConfigItem,
  parseDesignspaceXml,
  VariableAxisTag,
} from '../../utils/font';
import { downloadBlob } from '../../utils/download';
import { validateStoredFontProjectWithReport } from '../../utils/font/validation';
import { normalizeValidatedProject } from '../../utils/storageManager';
import { MAX_PROJECT_JSON_FILE_BYTES, parseJsonSafe } from '../../utils/jsonSafety';
import { ModalSection } from '../modals/ModalSection';
import { SliderRow } from '../modals/SliderRow';

export type ExternalMasterSlot = 'wghtMax' | 'wdthMin' | 'wdthMax' | 'slntExtreme' | 'opszExtreme';

export interface MultiAxisVariableTabProps {
  theme: ThemeMode;
  isLight: boolean;
  themeClasses: ThemeClasses;
  project: FontProject;
  upm: number;
  emScale: number;
  baselineY: number;
  nonEmptyGlyphs: GlyphData[];
  resolveGlyphContours: (g?: GlyphData | null) => PathContour[];
  axes: MultiAxisConfigItem[];
  onChangeAxes: (next: MultiAxisConfigItem[]) => void;
  masterProjects: Partial<Record<ExternalMasterSlot, FontProject>>;
  onChangeMasterProjects: (next: Partial<Record<ExternalMasterSlot, FontProject>>) => void;
  setProject?: React.Dispatch<React.SetStateAction<FontProject>>;
  onShowToast?: (text: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

const AXIS_LABELS: Record<VariableAxisTag, { title: string; unit: string; hint: string; step: number; boundMin: number; boundMax: number }> = {
  wght: { title: '太さ (wght / Weight)', unit: '', hint: '標準 400 から Light〜Bold への太さ変化', step: 10, boundMin: 100, boundMax: 900 },
  wdth: { title: '字幅 (wdth / Width)', unit: '%', hint: '長体 (75%)〜平体 (125%) への横幅伸縮', step: 5, boundMin: 50, boundMax: 200 },
  slnt: { title: '傾き (slnt / Slant)', unit: '°', hint: 'ベースライン基準の斜体角度 (-20°〜0°)', step: 1, boundMin: -25, boundMax: 15 },
  opsz: { title: '光学サイズ (opsz / Optical Size)', unit: 'pt', hint: '小サイズ用の太め補正と大サイズ用シャープ化', step: 1, boundMin: 6, boundMax: 72 },
};

const MASTER_SLOT_META: Array<{ slot: ExternalMasterSlot; label: string }> = [
  { slot: 'wghtMax', label: 'wght 最大マスター (.json)' },
  { slot: 'wdthMin', label: 'wdth 最小マスター (.json)' },
  { slot: 'wdthMax', label: 'wdth 最大マスター (.json)' },
  { slot: 'slntExtreme', label: 'slnt 極値マスター (.json)' },
  { slot: 'opszExtreme', label: 'opsz 極値マスター (.json)' },
];

function transformContoursPreview(
  contours: PathContour[],
  scaleX: number,
  slantDeg: number,
  baselineY: number
): PathContour[] {
  // Canvas Y-down coords: negative OpenType `slnt` (e.g. -12°) must lean RIGHT at the top.
  const shear = Math.tan((-slantDeg * Math.PI) / 180);
  const transformPt = (x: number, y: number) => ({
    x: x * scaleX + (baselineY - y) * shear,
    y,
  });
  return contours.map((c) => ({
    ...c,
    nodes: c.nodes.map((n) => {
      const p = transformPt(n.x, n.y);
      const hi = n.handleIn ? transformPt(n.handleIn.x, n.handleIn.y) : null;
      const ho = n.handleOut ? transformPt(n.handleOut.x, n.handleOut.y) : null;
      return {
        ...n,
        x: Math.round(p.x),
        y: Math.round(p.y),
        handleIn: hi ? { x: Math.round(hi.x), y: Math.round(hi.y) } : null,
        handleOut: ho ? { x: Math.round(ho.x), y: Math.round(ho.y) } : null,
      };
    }),
  }));
}

export const MultiAxisVariableTab: React.FC<MultiAxisVariableTabProps> = ({
  theme,
  isLight,
  themeClasses,
  project,
  upm,
  emScale,
  baselineY,
  nonEmptyGlyphs,
  resolveGlyphContours,
  axes,
  onChangeAxes,
  masterProjects,
  onChangeMasterProjects,
  setProject,
  onShowToast,
}) => {
  const [allowResample, setAllowResample] = useState(false);
  const [newMasterName, setNewMasterName] = useState('');
  const [targetMasterSlot, setTargetMasterSlot] = useState<ExternalMasterSlot>('wghtMax');
  const [previewCharUnicode, setPreviewCharUnicode] = useState<number>(
    () => nonEmptyGlyphs[0]?.unicode ?? 0x3042
  );
  const [previewCoords, setPreviewCoords] = useState<Record<VariableAxisTag, number>>({
    wght: 400,
    wdth: 100,
    slnt: 0,
    opsz: 14,
  });
  const masterInputRef = useRef<HTMLInputElement>(null);
  const activeUploadSlotRef = useRef<ExternalMasterSlot>('wghtMax');

  useEffect(() => {
    if (!project.glyphs[previewCharUnicode] && nonEmptyGlyphs.length > 0) {
      setPreviewCharUnicode(nonEmptyGlyphs[0].unicode);
    }
  }, [nonEmptyGlyphs, previewCharUnicode, project.glyphs]);

  const compatReport = useMemo(
    () => analyzeMultiAxisCompatibility(project, masterProjects),
    [project, masterProjects]
  );

  const previewGlyph = project.glyphs[previewCharUnicode] ?? nonEmptyGlyphs[0] ?? null;

  const previewData = useMemo(() => {
    const baseContours = resolveGlyphContours(previewGlyph);
    if (baseContours.length === 0) {
      return { contours: [], advanceWidth: upm, viewBox: `0 0 ${upm} ${upm}` };
    }
    const wghtCfg = axes.find((a) => a.tag === 'wght');
    const wdthCfg = axes.find((a) => a.tag === 'wdth');
    const slntCfg = axes.find((a) => a.tag === 'slnt');
    const opszCfg = axes.find((a) => a.tag === 'opsz');

    let working = baseContours;
    let totalWeightDelta = 0;

    if (wghtCfg?.enabled) {
      const def = wghtCfg.defaultValue;
      const val = previewCoords.wght;
      const boldUnits = (wghtCfg.weightDelta ?? 65) * emScale;
      if (val > def && wghtCfg.maxValue > def) {
        totalWeightDelta += boldUnits * ((val - def) / (wghtCfg.maxValue - def));
      } else if (val < def && wghtCfg.minValue < def) {
        const ratio = (def - val) / (def - wghtCfg.minValue);
        totalWeightDelta -= boldUnits * 0.45 * ratio;
      }
    }

    if (opszCfg?.enabled) {
      const def = opszCfg.defaultValue;
      const val = previewCoords.opsz;
      if (val > def && opszCfg.maxValue > def) {
        totalWeightDelta += -12 * emScale * ((val - def) / (opszCfg.maxValue - def));
      } else if (val < def && opszCfg.minValue < def) {
        totalWeightDelta += 10 * emScale * ((def - val) / (def - opszCfg.minValue));
      }
    }

    if (Math.abs(totalWeightDelta) > 0.25) {
      working = adjustContoursWeight(working, totalWeightDelta);
    }

    const scaleX =
      wdthCfg?.enabled && wdthCfg.defaultValue > 0
        ? previewCoords.wdth / wdthCfg.defaultValue
        : 1.0;
    const slantDeg =
      slntCfg?.enabled ? previewCoords.slnt - slntCfg.defaultValue : 0;

    if (Math.abs(scaleX - 1) > 0.001 || Math.abs(slantDeg) > 0.05) {
      working = transformContoursPreview(working, scaleX, slantDeg, baselineY);
    }

    const baseAdv = previewGlyph?.advanceWidth && previewGlyph.advanceWidth > 0 ? previewGlyph.advanceWidth : upm;
    const effectiveAdv = Math.max(1, Math.round(baseAdv * scaleX));

    return {
      contours: working,
      advanceWidth: effectiveAdv,
      viewBox: getSafeGlyphViewBox([...baseContours, ...working], upm),
    };
  }, [previewGlyph, resolveGlyphContours, upm, axes, previewCoords, emScale, baselineY]);

  const previewRenderGroups = useMemo(
    () => (previewData.contours.length > 0 ? groupContoursForRendering(previewData.contours) : []),
    [previewData.contours]
  );

  const updateAxis = (tag: VariableAxisTag, patch: Partial<MultiAxisConfigItem>) => {
    const meta = AXIS_LABELS[tag];
    let nextPreviewVal: number | null = null;
    onChangeAxes(
      axes.map((a) => {
        if (a.tag !== tag) return a;
        const merged: MultiAxisConfigItem = { ...a, ...patch };
        const clampBound = (v: number, fallback: number) =>
          Number.isFinite(v) ? Math.max(meta.boundMin, Math.min(meta.boundMax, v)) : fallback;
        let minValue = clampBound(merged.minValue, a.minValue);
        let defaultValue = clampBound(merged.defaultValue, a.defaultValue);
        let maxValue = clampBound(merged.maxValue, a.maxValue);
        if (patch.minValue !== undefined) {
          minValue = Math.min(minValue, defaultValue);
        } else if (patch.maxValue !== undefined) {
          maxValue = Math.max(maxValue, defaultValue);
        } else if (patch.defaultValue !== undefined) {
          defaultValue = Math.max(minValue, Math.min(maxValue, defaultValue));
        } else {
          if (minValue > defaultValue) minValue = defaultValue;
          if (maxValue < defaultValue) maxValue = defaultValue;
        }
        nextPreviewVal = Math.max(minValue, Math.min(maxValue, previewCoords[tag]));
        return {
          ...merged,
          minValue,
          defaultValue,
          maxValue,
        };
      })
    );
    if (nextPreviewVal !== null && nextPreviewVal !== previewCoords[tag]) {
      setPreviewCoords((prev) => ({ ...prev, [tag]: nextPreviewVal as number }));
    }
  };

  const handleUploadMasterJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_PROJECT_JSON_FILE_BYTES) {
      onShowToast?.('マスターJSONファイルが大きすぎます', 'error');
      return;
    }
    const slot = activeUploadSlotRef.current;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = parseJsonSafe(ev.target?.result as string);
        const { project: validated } = normalizeValidatedProject(
          validateStoredFontProjectWithReport(parsed)
        );
        if (!validated) {
          onShowToast?.('無効なプロジェクトJSONです', 'error');
          return;
        }
        onChangeMasterProjects({ ...masterProjects, [slot]: validated });
        onShowToast?.(`${slot} マスター (${validated.metadata.familyName || file.name}) を読み込みました`, 'success');
      } catch {
        onShowToast?.('マスターJSONの読み込みに失敗しました', 'error');
      }
    };
    reader.readAsText(file);
  };

  const designspaceInputRef = useRef<HTMLInputElement | null>(null);

  const handleExportDesignspace = () => {
    try {
      const familyName = (project.metadata?.familyName || project.name || 'CustomFont').trim();
      const masterSlotLabels: Array<{ slot: string; name: string; axisTag: VariableAxisTag; value: number }> = [];
      for (const slotMeta of MASTER_SLOT_META) {
        const loaded = masterProjects[slotMeta.slot];
        if (!loaded) continue;
        const axisTag: VariableAxisTag =
          slotMeta.slot === 'wghtMax'
            ? 'wght'
            : slotMeta.slot === 'wdthMin' || slotMeta.slot === 'wdthMax'
              ? 'wdth'
              : slotMeta.slot === 'slntExtreme'
                ? 'slnt'
                : 'opsz';
        const ax = axes.find((a) => a.tag === axisTag);
        if (!ax) continue;
        const value =
          slotMeta.slot === 'wdthMin'
            ? ax.minValue
            : slotMeta.slot === 'slntExtreme'
              ? Math.abs(ax.minValue - ax.defaultValue) >= Math.abs(ax.maxValue - ax.defaultValue)
                ? ax.minValue
                : ax.maxValue
              : ax.maxValue;
        masterSlotLabels.push({
          slot: slotMeta.slot,
          name: loaded.metadata?.styleName || loaded.name || slotMeta.slot,
          axisTag,
          value,
        });
      }
      const xml = buildDesignspaceXml({
        familyName,
        axes,
        masterSlotLabels,
        includeNamedInstances: true,
      });
      const safeName = familyName.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'CustomFont';
      const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
      downloadBlob(blob, `${safeName}.designspace`);
      onShowToast?.(`${safeName}.designspace を書き出しました`, 'success');
    } catch (err) {
      onShowToast?.(
        err instanceof Error ? err.message : '.designspace の書き出しに失敗しました',
        'error'
      );
    }
  };

  const handleImportDesignspace = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      onShowToast?.('.designspace ファイルが大きすぎます（上限 2MB）。', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const text = String(ev.target?.result ?? '');
        const doc = parseDesignspaceXml(text);
        const enabledCount = doc.axes.filter((a) => a.enabled).length;
        if (enabledCount === 0) {
          onShowToast?.('有効な軸定義が含まれていませんでした', 'warning');
          return;
        }
        onChangeAxes(doc.axes);
        setPreviewCoords((prev) => {
          const next = { ...prev };
          for (const ax of doc.axes) {
            next[ax.tag] = ax.defaultValue;
          }
          return next;
        });
        const warnSuffix = doc.warnings.length > 0 ? `（警告 ${doc.warnings.length} 件）` : '';
        onShowToast?.(
          `.designspace から ${enabledCount} 軸・ソース ${doc.sources.length} 件・インスタンス ${doc.instances.length} 件を読み込みました${warnSuffix}`,
          doc.warnings.length > 0 ? 'warning' : 'success'
        );
      } catch (err) {
        onShowToast?.(
          err instanceof Error ? err.message : '.designspace の読み込みに失敗しました',
          'error'
        );
      }
    };
    reader.readAsText(file);
  };

  const enabledAxes = axes.filter((a) => a.enabled);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      <input
        ref={masterInputRef}
        type="file"
        accept=".json"
        className="hidden"
        onChange={handleUploadMasterJson}
      />
      <input
        ref={designspaceInputRef}
        type="file"
        accept=".designspace,.xml"
        className="hidden"
        onChange={handleImportDesignspace}
      />

      {/* Left: Live Multi-Axis Preview & Compatibility */}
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
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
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
                    className="accent-emerald-600 rounded"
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

      {/* Right: Axis Configuration & External Masters */}
      <div className="lg:col-span-7 space-y-3">
        <ModalSection
          title="デザイン軸の構成 (fvar / gvar / HVAR / VVAR / STAT)"
          step={1}
          theme={theme}
          themeClasses={themeClasses}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {axes.map((ax) => {
              const meta = AXIS_LABELS[ax.tag];
              return (
                <div
                  key={ax.tag}
                  className={`p-3 rounded-xl border space-y-2 ${
                    ax.enabled
                      ? `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                      : `${themeClasses.cardBg} ${themeClasses.border} opacity-65`
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 cursor-pointer select-none min-w-0">
                      <input
                        type="checkbox"
                        checked={ax.enabled}
                        onChange={(e) => updateAxis(ax.tag, { enabled: e.target.checked })}
                        className="rounded accent-emerald-600 w-4 h-4 shrink-0"
                      />
                      <span className="text-xs font-bold truncate">{meta.title}</span>
                    </label>
                    <span className="font-mono text-[10px] font-bold uppercase opacity-70 shrink-0">
                      {ax.tag}
                    </span>
                  </div>
                  <p className={`text-[10.5px] leading-snug ${themeClasses.textMuted}`}>{meta.hint}</p>
                  <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                    <label className="space-y-0.5">
                      <span className={`block text-[10px] ${themeClasses.textMuted}`}>最小</span>
                      <input
                        type="number"
                        value={ax.minValue}
                        disabled={!ax.enabled}
                        min={meta.boundMin}
                        max={ax.defaultValue}
                        step={meta.step}
                        onChange={(e) => updateAxis(ax.tag, { minValue: Number(e.target.value) })}
                        className={`w-full px-2 py-1 rounded border font-mono tabular-nums text-xs ${themeClasses.cardBg} ${themeClasses.border}`}
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className={`block text-[10px] ${themeClasses.textMuted}`}>標準</span>
                      <input
                        type="number"
                        value={ax.defaultValue}
                        disabled={!ax.enabled}
                        min={ax.minValue}
                        max={ax.maxValue}
                        step={meta.step}
                        onChange={(e) => updateAxis(ax.tag, { defaultValue: Number(e.target.value) })}
                        className={`w-full px-2 py-1 rounded border font-mono tabular-nums text-xs ${themeClasses.cardBg} ${themeClasses.border}`}
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className={`block text-[10px] ${themeClasses.textMuted}`}>最大</span>
                      <input
                        type="number"
                        value={ax.maxValue}
                        disabled={!ax.enabled}
                        min={ax.defaultValue}
                        max={meta.boundMax}
                        step={meta.step}
                        onChange={(e) => updateAxis(ax.tag, { maxValue: Number(e.target.value) })}
                        className={`w-full px-2 py-1 rounded border font-mono tabular-nums text-xs ${themeClasses.cardBg} ${themeClasses.border}`}
                      />
                    </label>
                  </div>
                  {ax.tag === 'wght' && ax.enabled && (
                    <label className="flex items-center justify-between gap-2 text-[11px] pt-1">
                      <span className={themeClasses.textMuted}>最大時の片側太さ補正 (px):</span>
                      <input
                        type="number"
                        value={ax.weightDelta ?? 65}
                        min={10}
                        max={160}
                        step={5}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw.trim() === '') return;
                          const parsed = Number(raw);
                          if (!Number.isFinite(parsed)) return;
                          updateAxis('wght', { weightDelta: Math.max(10, Math.min(160, Math.round(parsed))) });
                        }}
                        className={`w-20 px-2 py-0.5 rounded border font-mono tabular-nums text-xs ${themeClasses.cardBg} ${themeClasses.border}`}
                      />
                    </label>
                  )}
                </div>
              );
            })}
          </div>
        </ModalSection>

        <ModalSection
          title="外部マスター読込 (任意・未指定時は自動合成)"
          step={2}
          theme={theme}
          themeClasses={themeClasses}
        >
          <div className="space-y-2">
            <p className={`text-[11px] leading-relaxed ${themeClasses.textMuted}`}>
              別プロジェクト (.json) を各軸の極値マスターとして読み込むと、手作業で調整した輪郭差分をそのまま <code className="font-mono">gvar</code> / <code className="font-mono">HVAR</code> / <code className="font-mono">VVAR</code> に焼き込みます。共通パラメータサンプラーにより3次→2次曲線変換時の頂点不一致を抑止します。
            </p>
            <div className={`p-2.5 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${themeClasses.cardBg} ${themeClasses.border}`}>
              <div className="min-w-0">
                <div className="text-[11px] font-bold">DesignSpace (.designspace) 連携</div>
                <div className={`text-[10px] ${themeClasses.textMuted}`}>
                  軸定義・マスター構成・インスタンスを外部ツールと相互運用
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => designspaceInputRef.current?.click()}
                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                >
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                  <span>読込</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportDesignspace}
                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap ${themeClasses.accentBadge}`}
                >
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>書出</span>
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {MASTER_SLOT_META.map(({ slot, label }) => {
                const loaded = masterProjects[slot];
                return (
                  <div
                    key={slot}
                    className={`px-2.5 py-2 rounded-xl border flex items-center justify-between gap-2 text-xs ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-[11px] truncate">{label}</div>
                      <div className={`text-[10px] truncate ${themeClasses.textMuted}`}>
                        {loaded
                          ? `${loaded.metadata.familyName || loaded.name} (${Object.keys(loaded.glyphs || {}).length}字)`
                          : '自動パラメータ生成'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          activeUploadSlotRef.current = slot;
                          masterInputRef.current?.click();
                        }}
                        className={`px-2 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                      >
                        <FileJson className="w-3 h-3 shrink-0" />
                        <span>{loaded ? '変更' : '選択'}</span>
                      </button>
                      {loaded && (
                        <button
                          type="button"
                          onClick={() => {
                            const next = { ...masterProjects };
                            delete next[slot];
                            onChangeMasterProjects(next);
                          }}
                          title="外部マスターを解除"
                          className="p-1 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {setProject && (
              <div className="pt-2.5 mt-1 border-t border-stone-200 dark:border-stone-700/80 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold">
                    アプリ内マスター管理 ({project.masters?.length ?? 0}件)
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row gap-1.5">
                  <input
                    type="text"
                    value={newMasterName}
                    onChange={(e) => setNewMasterName(e.target.value)}
                    placeholder="マスター名 (例: Bold 700)"
                    className={`flex-1 px-2.5 py-1.5 rounded-lg border text-xs ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const label = newMasterName.trim() || `マスター ${(project.masters?.length ?? 0) + 1}`;
                      const snapshotGlyphs: Record<number, GlyphData> = {};
                      for (const [k, g] of Object.entries(project.glyphs || {})) {
                        const u = Number(k);
                        if (!g || !Number.isFinite(u) || !(g.contours?.length)) continue;
                        snapshotGlyphs[u] = structuredClone(g);
                      }
                      const entry: FontProjectMaster = {
                        id: `master_${Date.now()}`,
                        name: label,
                        axisTag: 'wght',
                        axisValue: previewCoords.wght,
                        glyphs: snapshotGlyphs,
                        updatedAt: Date.now(),
                      };
                      setProject((prev) => ({
                        ...prev,
                        masters: [...(prev.masters ?? []), entry],
                        updatedAt: Date.now(),
                      }));
                      setNewMasterName('');
                      onShowToast?.(`現在の作字データをマスター「${label}」として保存しました`, 'success');
                    }}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer ${themeClasses.accentBtn}`}
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>現在状態を保存</span>
                  </button>
                </div>

                {(project.masters?.length ?? 0) > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[10.5px]">
                      <span className={themeClasses.textMuted}>割当先スロット:</span>
                      <select
                        value={targetMasterSlot}
                        onChange={(e) => setTargetMasterSlot(e.target.value as ExternalMasterSlot)}
                        className={`px-2 py-0.5 rounded border text-[10.5px] ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                      >
                        {MASTER_SLOT_META.map((m) => (
                          <option key={m.slot} value={m.slot}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {(project.masters ?? []).map((m) => (
                        <div
                          key={m.id}
                          className={`px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 text-[11px] ${themeClasses.cardBg} ${themeClasses.border}`}
                        >
                          <div className="min-w-0">
                            <div className="font-bold truncate">{m.name}</div>
                            <div className={`text-[10px] font-mono tabular-nums ${themeClasses.textMuted}`}>
                              {Object.keys(m.glyphs || {}).length}字
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                const synthProject: FontProject = {
                                  ...project,
                                  name: m.name,
                                  glyphs: structuredClone(m.glyphs),
                                };
                                onChangeMasterProjects({
                                  ...masterProjects,
                                  [targetMasterSlot]: synthProject,
                                });
                                onShowToast?.(`「${m.name}」を ${targetMasterSlot} に割り当てました`, 'info');
                              }}
                              className={`px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.accentText}`}
                            >
                              適用
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setProject((prev) => ({
                                  ...prev,
                                  masters: (prev.masters ?? []).filter((item) => item.id !== m.id),
                                  updatedAt: Date.now(),
                                }));
                                onShowToast?.(`マスター「${m.name}」を削除しました`, 'info');
                              }}
                              className="p-1 rounded text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                              title="マスターを削除"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </ModalSection>
      </div>
    </div>
  );
};
