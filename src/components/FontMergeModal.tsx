import React, { useMemo, useRef, useState } from 'react';
import { Layers, Upload, Download, CheckCircle2, AlertTriangle, Merge } from 'lucide-react';
import { FontProject } from '../types';
import { ThemeMode, getThemeClasses, isLightTheme } from '../utils/theme';
import { ModalShell } from './modals/ModalShell';
import { ModalFooter } from './modals/ModalFooter';
import { ModalSection } from './modals/ModalSection';
import {
  adaptSecondaryGlyphToBase,
  buildMergedFontProject,
  compileExportArtifactBuffer,
  computeFontMergePreview,
  DEFAULT_MERGE_RANGES,
  DEFAULT_UPM,
  ExportOutputFormat,
  loadFontFromFile,
  MERGE_RANGE_META,
  MergeConflictMode,
  MergeRangeKey,
} from '../utils/font';
import { importProjectFromUfoZip } from '../utils/font/ufoIO';
import { MAX_PROJECT_JSON_FILE_BYTES, parseJsonSafe } from '../utils/jsonSafety';
import { validateStoredFontProjectWithReport } from '../utils/font/validation';
import { normalizeValidatedProject } from '../utils/storageManager';
import { isEffectivePixelFontProject, resolveGlyphContoursForTools } from '../utils/glyphCompletion';
import { contoursToSvgPath } from '../utils/path';
import { downloadBlob } from '../utils/download';

interface FontMergeModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  theme: ThemeMode;
  onShowToast?: (text: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  commitProjectHistory?: () => void;
  onMetricsChanged?: (reason: string) => void;
}

export const FontMergeModal: React.FC<FontMergeModalProps> = ({
  isOpen,
  onClose,
  project,
  setProject,
  theme,
  onShowToast,
  commitAtomicBatch,
  commitProjectHistory,
  onMetricsChanged,
}) => {
  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [secondaryLabel, setSecondaryLabel] = useState<string | null>(null);
  const [secondaryProject, setSecondaryProject] = useState<FontProject | null>(null);

  const [conflictMode, setConflictMode] = useState<MergeConflictMode>('preferBase');
  const [selectedRanges, setSelectedRanges] = useState<Record<MergeRangeKey, boolean>>({
    ...DEFAULT_MERGE_RANGES,
  });
  const [secondaryScale, setSecondaryScale] = useState(1.0);
  const [secondaryOffsetY, setSecondaryOffsetY] = useState(0);
  const [scaleAdvanceWidth, setScaleAdvanceWidth] = useState(true);
  const [mergeKerning, setMergeKerning] = useState(true);
  const [exportFormat, setExportFormat] = useState<ExportOutputFormat>('ttf');
  const [outputFamilyName, setOutputFamilyName] = useState(
    () => `${(project.metadata?.familyName || project.name || 'CustomFont').trim()} Merged`
  );
  const [previewText, setPreviewText] = useState('あいう漢字永国ABC123。');

  const upm =
    project.metadata?.unitsPerEm && project.metadata.unitsPerEm > 0
      ? project.metadata.unitsPerEm
      : DEFAULT_UPM;

  const previewSummary = useMemo(
    () =>
      computeFontMergePreview(project, secondaryProject, {
        conflictMode,
        selectedRanges,
      }),
    [project, secondaryProject, conflictMode, selectedRanges]
  );

  const handleLoadSecondaryFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsLoading(true);
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.json')) {
        if (file.size > MAX_PROJECT_JSON_FILE_BYTES) {
          throw new Error('プロジェクトJSONが大きすぎます。');
        }
        const raw = await file.text();
        const parsed = parseJsonSafe(raw);
        const { project: validated } = normalizeValidatedProject(
          validateStoredFontProjectWithReport(parsed)
        );
        if (!validated) throw new Error('有効な .fontproj.json ではありません。');
        setSecondaryProject(validated);
        setSecondaryLabel(validated.metadata?.familyName || file.name);
        onShowToast?.(`合成元「${validated.metadata?.familyName || file.name}」を読み込みました`, 'success');
      } else if (lower.endsWith('.ufo.zip')) {
        const res = await importProjectFromUfoZip(file);
        setSecondaryProject(res.project);
        setSecondaryLabel(res.project.metadata?.familyName || file.name);
        onShowToast?.(`UFO「${res.project.metadata?.familyName || file.name}」を読み込みました`, 'success');
      } else {
        const loaded = await loadFontFromFile(file);
        const synthetic: FontProject = {
          ...project,
          id: `merge-src-${Date.now()}`,
          name: loaded.metadata.familyName || file.name,
          metadata: {
            ...project.metadata,
            ...loaded.metadata,
          },
          glyphs: loaded.glyphs,
          kerning: loaded.kerning || {},
          pixelFontSettings: undefined,
          updatedAt: Date.now(),
        };
        setSecondaryProject(synthetic);
        setSecondaryLabel(loaded.metadata.familyName || file.name);
        onShowToast?.(
          `外部フォント「${loaded.metadata.familyName || file.name}」（${Object.keys(loaded.glyphs).length}字）を読み込みました`,
          'success'
        );
      }
    } catch (err) {
      onShowToast?.(
        err instanceof Error ? err.message : 'フォントファイルの読み込みに失敗しました',
        'error'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const previewStripGlyphs = useMemo(() => {
    const chars = Array.from(previewText || 'あいう漢字');
    const items: Array<{
      char: string;
      unicode: number;
      source: 'base' | 'secondary' | 'missing';
      svgPath: string;
      advanceWidth: number;
      x: number;
    }> = [];
    let cursorX = 40;
    for (const ch of chars) {
      const u = ch.codePointAt(0) ?? 0;
      const src = previewSummary.sourceByUnicode.get(u) ?? 'missing';
      let svgPath = '';
      let adv = upm;
      if (src === 'base') {
        const g = project.glyphs?.[u];
        if (g) {
          const contours = resolveGlyphContoursForTools(g, project.metadata, project.pixelFontSettings);
          svgPath = contoursToSvgPath(contours);
          adv = g.advanceWidth && g.advanceWidth > 0 ? g.advanceWidth : upm;
        }
      } else if (src === 'secondary' && secondaryProject) {
        const g = secondaryProject.glyphs?.[u];
        if (g) {
          const adapted = adaptSecondaryGlyphToBase(g, secondaryProject, project, {
            secondaryScale,
            secondaryOffsetY,
            scaleAdvanceWidth,
          });
          svgPath = contoursToSvgPath(adapted.contours || []);
          adv = adapted.advanceWidth && adapted.advanceWidth > 0 ? adapted.advanceWidth : upm;
        }
      }
      items.push({ char: ch, unicode: u, source: src, svgPath, advanceWidth: adv, x: cursorX });
      cursorX += adv;
    }
    return { items, totalWidth: Math.max(upm, cursorX + 40) };
  }, [
    previewText,
    previewSummary.sourceByUnicode,
    project,
    secondaryProject,
    secondaryScale,
    secondaryOffsetY,
    scaleAdvanceWidth,
    upm,
  ]);

  const handleApplyToProject = () => {
    if (!secondaryProject) return;
    const { project: merged, mergedUnicodes, summary } = buildMergedFontProject(
      project,
      secondaryProject,
      {
        conflictMode,
        selectedRanges,
        secondaryScale,
        secondaryOffsetY,
        scaleAdvanceWidth,
        mergeKerning,
      }
    );
    if (mergedUnicodes.length === 0) {
      onShowToast?.('取り込み対象のグリフがありません（文字範囲や優先設定を確認してください）', 'info');
      return;
    }
    if (commitAtomicBatch) {
      commitAtomicBatch(mergedUnicodes, undefined, {
        includeProject: mergeKerning,
        label: '合成フォントの統合',
      });
    } else {
      commitProjectHistory?.();
    }
    setProject(merged);
    onMetricsChanged?.('font-merge');
    onShowToast?.(
      `新規 ${summary.addedFromSecondaryCount}字・上書き ${summary.replacedBySecondaryCount}字 を統合しました`,
      'success'
    );
    onClose();
  };

  const handleExportMerged = async () => {
    if (!secondaryProject) return;
    setIsExporting(true);
    try {
      const { project: merged } = buildMergedFontProject(project, secondaryProject, {
        conflictMode,
        selectedRanges,
        secondaryScale,
        secondaryOffsetY,
        scaleAdvanceWidth,
        mergeKerning,
        outputFamilyName,
      });
      const artifact = await compileExportArtifactBuffer(merged, exportFormat, {
        scaleFactor: 1.0,
        mergeOverlaps: !isEffectivePixelFontProject(project),
        balanceSideBearings: false,
      });
      downloadBlob(new Blob([artifact.buffer], { type: artifact.mimeType }), artifact.filename);
      onShowToast?.(`合成フォント「${artifact.filename}」を書き出しました`, 'success');
    } catch (err) {
      onShowToast?.(
        err instanceof Error ? err.message : '合成フォントの書き出しに失敗しました',
        'error'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const toggleAllRanges = (enabled: boolean) => {
    const next = { ...selectedRanges };
    for (const m of MERGE_RANGE_META) next[m.key] = enabled;
    setSelectedRanges(next);
  };

  if (!isOpen) return null;

  return (
    <ModalShell
      title="合成フォント作成（フォントマージ）"
      subtitle="自作フォントに外部フォント（TTF / OTF / WOFF2 / UFO / JSON）の不足文字範囲を補完・統合して出力できます"
      icon={<Merge className="w-4 h-4 sm:w-5 sm:h-5" />}
      theme={theme}
      themeClasses={themeClasses}
      maxWidth="6xl"
      isFullscreen={isFullscreen}
      onToggleFullscreen={() => setIsFullscreen((v) => !v)}
      onClose={onClose}
      footer={
        <ModalFooter
          primaryLabel={isExporting ? '書き出し中...' : `合成して出力 (.${exportFormat === 'web_kit_zip' ? 'zip' : exportFormat})`}
          onPrimary={() => {
            void handleExportMerged();
          }}
          primaryDisabled={!secondaryProject || isExporting}
          onCancel={onClose}
          theme={theme}
          themeClasses={themeClasses}
          leftInfo={
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <button
                type="button"
                disabled={
                  !secondaryProject ||
                  previewSummary.addedFromSecondaryCount + previewSummary.replacedBySecondaryCount === 0
                }
                onClick={handleApplyToProject}
                className={`min-h-[44px] sm:min-h-0 px-3 py-2 sm:py-1.5 rounded-xl text-xs font-bold border whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
              >
                プロジェクトへ統合
              </button>
              {secondaryProject ? (
                <span className={`text-xs font-mono tabular-nums truncate ${themeClasses.textMuted}`}>
                  合計 {previewSummary.totalOutputCount}字（自作 {previewSummary.keptBaseCount} / 追加 {previewSummary.addedFromSecondaryCount} / 上書き {previewSummary.replacedBySecondaryCount}）
                </span>
              ) : (
                <span className={`text-xs truncate ${themeClasses.textMuted}`}>
                  合成元の外部フォントを選択してください
                </span>
              )}
            </div>
          }
        />
      }
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".ttf,.otf,.woff,.woff2,.ttc,.ufo.zip,.json"
        className="hidden"
        onChange={(e) => {
          void handleLoadSecondaryFile(e);
        }}
      />

      <div className="space-y-4">
        {/* Step 1: Source Font */}
        <ModalSection title="合成元フォントの選択" step={1} theme={theme} themeClasses={themeClasses}>
          <div className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${themeClasses.cardBg} ${themeClasses.border}`}>
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs font-bold flex items-center gap-1.5">
                <Layers className="w-4 h-4 shrink-0" />
                <span>
                  {secondaryProject
                    ? `読込済: ${secondaryLabel}`
                    : 'まだ合成元フォントが選択されていません'}
                </span>
              </div>
              <p className={`text-[11px] ${themeClasses.textMuted}`}>
                {secondaryProject
                  ? `収録 ${Object.keys(secondaryProject.glyphs || {}).length}字 · UPM ${secondaryProject.metadata?.unitsPerEm || 1000}（自作 UPM ${upm} に自動変換）`
                  : '自作の仮名・英数字に既存のオープンソース漢字フォントを補う用途などに利用できます（再配布時は元フォントのライセンスに従ってください）。'}
              </p>
            </div>
            <button
              type="button"
              disabled={isLoading}
              onClick={() => fileInputRef.current?.click()}
              className={`px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap disabled:opacity-50 ${themeClasses.accentBtn}`}
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span>{isLoading ? '解析中...' : secondaryProject ? '別ファイルを選択' : 'フォントを選択'}</span>
            </button>
          </div>
        </ModalSection>

        {/* Live Merged Strip Preview */}
        <div className={`rounded-xl border overflow-hidden ${themeClasses.cardBg} ${themeClasses.border}`}>
          <div className={`px-3 py-2 border-b flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 ${themeClasses.border}`}>
            <input
              type="text"
              value={previewText}
              onChange={(e) => setPreviewText(e.target.value)}
              placeholder="プレビュー文字列を入力..."
              className={`px-2.5 py-1 rounded-lg border text-xs min-w-0 flex-1 sm:max-w-sm ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
            />
            <div className={`flex flex-wrap items-center gap-3 text-[11px] ${themeClasses.textMuted}`}>
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                自作グリフ
              </span>
              <span className="inline-flex items-center gap-1">
                <Download className="w-3 h-3 text-sky-500 shrink-0" />
                外部フォント（下線表示）
              </span>
              <span className="inline-flex items-center gap-1">
                <AlertTriangle className="w-3 h-3 text-amber-500 shrink-0" />
                未収録
              </span>
            </div>
          </div>
          <div className={`p-3 overflow-x-auto ${isLight ? 'bg-white' : 'bg-stone-950'}`}>
            <svg
              width={Math.min(1800, Math.max(480, Math.round(previewStripGlyphs.totalWidth * 0.085)))}
              height={96}
              viewBox={`0 -80 ${previewStripGlyphs.totalWidth} ${upm + 180}`}
              className="block"
            >
              {previewStripGlyphs.items.map((it, idx) => (
                <g key={`${idx}-${it.unicode}`} transform={`translate(${it.x}, 0)`}>
                  {it.source === 'missing' ? (
                    <g opacity={0.4}>
                      <rect
                        x={Math.round(it.advanceWidth * 0.12)}
                        y={Math.round(upm * 0.12)}
                        width={Math.round(it.advanceWidth * 0.76)}
                        height={Math.round(upm * 0.76)}
                        fill="none"
                        stroke="#f59e0b"
                        strokeWidth={14}
                        strokeDasharray="32 24"
                      />
                      <text
                        x={it.advanceWidth / 2}
                        y={upm * 0.62}
                        textAnchor="middle"
                        fontSize={upm * 0.45}
                        fill="#f59e0b"
                      >
                        {it.char}
                      </text>
                    </g>
                  ) : (
                    <>
                      <path
                        d={it.svgPath}
                        fill={
                          it.source === 'secondary'
                            ? isLight
                              ? '#0369a1'
                              : '#7dd3fc'
                            : isLight
                              ? '#0f172a'
                              : '#f8fafc'
                        }
                        fillRule="nonzero"
                      />
                      {it.source === 'secondary' && (
                        <line
                          x1={20}
                          y1={upm + 45}
                          x2={Math.max(40, it.advanceWidth - 20)}
                          y2={upm + 45}
                          stroke={isLight ? '#0284c7' : '#38bdf8'}
                          strokeWidth={22}
                        />
                      )}
                    </>
                  )}
                </g>
              ))}
            </svg>
          </div>
        </div>

        {/* Step 2 & 3 Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Range Selection */}
          <div className="lg:col-span-7">
            <ModalSection
              title="取り込む文字範囲"
              step={2}
              theme={theme}
              themeClasses={themeClasses}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-end gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => toggleAllRanges(true)}
                    className={`px-2 py-0.5 rounded border cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                  >
                    すべて選択
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleAllRanges(false)}
                    className={`px-2 py-0.5 rounded border cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                  >
                    すべて解除
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {MERGE_RANGE_META.map((m) => {
                    const stats = previewSummary.rangeCounts[m.key];
                    const checked = selectedRanges[m.key];
                    return (
                      <label
                        key={m.key}
                        className={`px-2.5 py-2 rounded-lg border flex items-center justify-between gap-2 cursor-pointer text-xs select-none ${
                          checked
                            ? `${themeClasses.subtoolbarBg} ${themeClasses.accentBorder}`
                            : `${themeClasses.cardBg} ${themeClasses.border} opacity-75`
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelectedRanges((prev) => ({ ...prev, [m.key]: e.target.checked }))
                            }
                            className="rounded accent-emerald-600 w-3.5 h-3.5 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="font-bold truncate">{m.label}</div>
                            <div className={`text-[10px] ${themeClasses.textMuted}`}>{m.description}</div>
                          </div>
                        </div>
                        <div className="text-right font-mono tabular-nums text-[10.5px] shrink-0">
                          <div>+{stats.willAdd}</div>
                          {stats.willReplace > 0 && (
                            <div className="text-amber-500">替{stats.willReplace}</div>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            </ModalSection>
          </div>

          {/* Rules & Alignment */}
          <div className="lg:col-span-5">
            <ModalSection title="優先ルール・位置合わせ・出力" step={3} theme={theme} themeClasses={themeClasses}>
              <div className="space-y-3 text-xs">
                <div className="space-y-1.5">
                  <div className={`text-[11px] font-bold ${themeClasses.textMuted}`}>重複グリフの扱い</div>
                  <div className={`grid grid-cols-2 rounded-lg border overflow-hidden ${themeClasses.border}`}>
                    <button
                      type="button"
                      onClick={() => setConflictMode('preferBase')}
                      className={`py-1.5 px-2 font-bold cursor-pointer transition-colors ${
                        conflictMode === 'preferBase'
                          ? themeClasses.accentBtn
                          : `${themeClasses.cardBg} ${themeClasses.textMuted}`
                      }`}
                    >
                      自作優先（補完）
                    </button>
                    <button
                      type="button"
                      onClick={() => setConflictMode('preferSecondary')}
                      className={`py-1.5 px-2 font-bold cursor-pointer transition-colors ${
                        conflictMode === 'preferSecondary'
                          ? themeClasses.accentBtn
                          : `${themeClasses.cardBg} ${themeClasses.textMuted}`
                      }`}
                    >
                      外部優先（上書）
                    </button>
                  </div>
                </div>

                <label className="block space-y-1">
                  <div className="flex justify-between">
                    <span className={themeClasses.textMuted}>外部フォント拡大率</span>
                    <span className="font-mono tabular-nums font-bold">{Math.round(secondaryScale * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={1.6}
                    step={0.01}
                    value={secondaryScale}
                    onChange={(e) => setSecondaryScale(Number(e.target.value))}
                    className="w-full accent-emerald-600 cursor-pointer"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between">
                    <span className={themeClasses.textMuted}>垂直位置オフセット (Y)</span>
                    <span className="font-mono tabular-nums font-bold">
                      {secondaryOffsetY > 0 ? `+${secondaryOffsetY}` : secondaryOffsetY}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-250}
                    max={250}
                    step={5}
                    value={secondaryOffsetY}
                    onChange={(e) => setSecondaryOffsetY(Number(e.target.value))}
                    className="w-full accent-emerald-600 cursor-pointer"
                  />
                </label>

                <div className="flex flex-col gap-1.5">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={scaleAdvanceWidth}
                      onChange={(e) => setScaleAdvanceWidth(e.target.checked)}
                      className="rounded accent-emerald-600 w-3.5 h-3.5"
                    />
                    <span>送り幅も拡大率に合わせて伸縮</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mergeKerning}
                      onChange={(e) => setMergeKerning(e.target.checked)}
                      className="rounded accent-emerald-600 w-3.5 h-3.5"
                    />
                    <span>カーニングペアも取り込む</span>
                  </label>
                </div>

                <div className={`pt-2.5 border-t space-y-2 ${themeClasses.border}`}>
                  <label className="block space-y-1">
                    <span className={`text-[11px] font-bold ${themeClasses.textMuted}`}>
                      直接出力時のファミリー名
                    </span>
                    <input
                      type="text"
                      value={outputFamilyName}
                      onChange={(e) => setOutputFamilyName(e.target.value)}
                      className={`w-full px-2.5 py-1.5 rounded-lg border text-xs ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                    />
                  </label>
                  <div className="flex items-center gap-1.5">
                    <span className={`text-[11px] ${themeClasses.textMuted}`}>出力形式:</span>
                    {(['ttf', 'otf', 'woff2'] as ExportOutputFormat[]).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setExportFormat(fmt)}
                        className={`px-2 py-1 rounded border text-[11px] font-mono uppercase font-bold cursor-pointer ${
                          exportFormat === fmt
                            ? `${themeClasses.accentBadge} ${themeClasses.accentBorder}`
                            : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted}`
                        }`}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </ModalSection>
          </div>
        </div>
      </div>
    </ModalShell>
  );
};
