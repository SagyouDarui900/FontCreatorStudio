import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Layers, Upload, Merge } from 'lucide-react';
import { FontProject } from '../types';
import { ThemeMode, getThemeClasses, isLightTheme } from '../utils/theme';
import { ModalShell } from './modals/ModalShell';
import { ModalFooter } from './modals/ModalFooter';
import { ModalSection } from './modals/ModalSection';
import { FontMergePreviewStrip } from './fontMerge/FontMergePreviewStrip';
import { FontMergeRulesPanel } from './fontMerge/FontMergeRulesPanel';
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
  const defaultOutputFamilyName = `${(project.metadata?.familyName || project.name || 'CustomFont').trim()} Merged`;
  const [outputFamilyName, setOutputFamilyName] = useState(defaultOutputFamilyName);
  const familyNameDirtyRef = useRef(false);
  const prevProjectIdRef = useRef(project.id);
  const [previewText, setPreviewText] = useState('あいう漢字永国ABC123。');

  useEffect(() => {
    if (prevProjectIdRef.current !== project.id) {
      prevProjectIdRef.current = project.id;
      familyNameDirtyRef.current = false;
      setOutputFamilyName(defaultOutputFamilyName);
    } else if (!familyNameDirtyRef.current) {
      setOutputFamilyName(defaultOutputFamilyName);
    }
  }, [project.id, defaultOutputFamilyName, isOpen]);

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
    if (!secondaryProject || isLoading || isExporting) return;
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
    if (!secondaryProject || isLoading || isExporting) return;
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
          primaryDisabled={!secondaryProject || isLoading || isExporting}
          onCancel={onClose}
          theme={theme}
          themeClasses={themeClasses}
          leftInfo={
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <button
                type="button"
                disabled={
                  !secondaryProject ||
                  isLoading ||
                  isExporting ||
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
        <FontMergePreviewStrip
          isLight={isLight}
          themeClasses={themeClasses}
          upm={upm}
          previewText={previewText}
          onChangePreviewText={setPreviewText}
          previewStripGlyphs={previewStripGlyphs}
        />

        {/* Step 2 & 3 Grid */}
        <FontMergeRulesPanel
          theme={theme}
          themeClasses={themeClasses}
          rangeCounts={previewSummary.rangeCounts}
          selectedRanges={selectedRanges}
          onToggleRange={(key, checked) =>
            setSelectedRanges((prev) => ({ ...prev, [key]: checked }))
          }
          onToggleAllRanges={toggleAllRanges}
          conflictMode={conflictMode}
          onChangeConflictMode={setConflictMode}
          secondaryScale={secondaryScale}
          onChangeSecondaryScale={setSecondaryScale}
          secondaryOffsetY={secondaryOffsetY}
          onChangeSecondaryOffsetY={setSecondaryOffsetY}
          scaleAdvanceWidth={scaleAdvanceWidth}
          onChangeScaleAdvanceWidth={setScaleAdvanceWidth}
          mergeKerning={mergeKerning}
          onChangeMergeKerning={setMergeKerning}
          outputFamilyName={outputFamilyName}
          onChangeOutputFamilyName={(name) => {
            familyNameDirtyRef.current = true;
            setOutputFamilyName(name);
          }}
          exportFormat={exportFormat}
          onChangeExportFormat={setExportFormat}
        />
      </div>
    </ModalShell>
  );
};
