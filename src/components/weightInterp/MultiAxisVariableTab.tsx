import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FontProject, GlyphData, PathContour } from '../../types';
import { ThemeClasses, ThemeMode } from '../../utils/theme';
import { groupContoursForRendering } from '../../utils/path';
import {
  analyzeMultiAxisCompatibility,
  MultiAxisConfigItem,
  parseDesignspaceXml,
  VariableAxisTag,
} from '../../utils/font';
import { downloadBlob } from '../../utils/download';
import { validateStoredFontProjectWithReport } from '../../utils/font/validation';
import { normalizeValidatedProject } from '../../utils/storageManager';
import { MAX_PROJECT_JSON_FILE_BYTES, parseJsonSafe } from '../../utils/jsonSafety';
import { ModalSection } from '../modals/ModalSection';
import {
  AXIS_LABELS,
  buildDesignspaceExportPayload,
  computeMultiAxisPreviewData,
  ExternalMasterSlot,
} from './multiAxisVariableUtils';
import { MultiAxisPreviewColumn } from './MultiAxisPreviewColumn';
import { MultiAxisMastersSection } from './MultiAxisMastersSection';

export type { ExternalMasterSlot };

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
  onChangeMasterProjects: React.Dispatch<
    React.SetStateAction<Partial<Record<ExternalMasterSlot, FontProject>>>
  >;
  setProject?: React.Dispatch<React.SetStateAction<FontProject>>;
  onShowToast?: (text: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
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
  const designspaceInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const current = project.glyphs[previewCharUnicode];
    if (resolveGlyphContours(current).length === 0 && nonEmptyGlyphs.length > 0) {
      setPreviewCharUnicode(nonEmptyGlyphs[0].unicode);
    }
  }, [nonEmptyGlyphs, previewCharUnicode, project.glyphs, resolveGlyphContours]);

  const compatReport = useMemo(
    () => analyzeMultiAxisCompatibility(project, masterProjects),
    [project, masterProjects]
  );

  const previewGlyph =
    resolveGlyphContours(project.glyphs[previewCharUnicode]).length > 0
      ? project.glyphs[previewCharUnicode]
      : nonEmptyGlyphs[0] ?? null;

  const previewData = useMemo(
    () =>
      computeMultiAxisPreviewData({
        previewGlyph,
        resolveGlyphContours,
        upm,
        axes,
        previewCoords,
        emScale,
        baselineY,
      }),
    [previewGlyph, resolveGlyphContours, upm, axes, previewCoords, emScale, baselineY]
  );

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
        onChangeMasterProjects((prev) => ({ ...prev, [slot]: validated }));
        onShowToast?.(`${slot} マスター (${validated.metadata.familyName || file.name}) を読み込みました`, 'success');
      } catch {
        onShowToast?.('マスターJSONの読み込みに失敗しました', 'error');
      }
    };
    reader.readAsText(file);
  };

  const handleExportDesignspace = () => {
    try {
      const { xml, safeName } = buildDesignspaceExportPayload(project, axes, masterProjects);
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
      <MultiAxisPreviewColumn
        theme={theme}
        isLight={isLight}
        themeClasses={themeClasses}
        project={project}
        upm={upm}
        emScale={emScale}
        baselineY={baselineY}
        nonEmptyGlyphs={nonEmptyGlyphs}
        axes={axes}
        enabledAxes={enabledAxes}
        previewGlyph={previewGlyph}
        setPreviewCharUnicode={setPreviewCharUnicode}
        previewData={previewData}
        previewRenderGroups={previewRenderGroups}
        previewCoords={previewCoords}
        setPreviewCoords={setPreviewCoords}
        compatReport={compatReport}
        masterProjects={masterProjects}
        onChangeMasterProjects={onChangeMasterProjects}
        allowResample={allowResample}
        setAllowResample={setAllowResample}
        onShowToast={onShowToast}
      />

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
                        className="rounded accent-[var(--fcs-selection-color)] w-4 h-4 shrink-0"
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
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw.trim() === '') return;
                          const parsed = Number(raw);
                          if (Number.isFinite(parsed)) updateAxis(ax.tag, { minValue: parsed });
                        }}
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
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw.trim() === '') return;
                          const parsed = Number(raw);
                          if (Number.isFinite(parsed)) updateAxis(ax.tag, { defaultValue: parsed });
                        }}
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
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw.trim() === '') return;
                          const parsed = Number(raw);
                          if (Number.isFinite(parsed)) updateAxis(ax.tag, { maxValue: parsed });
                        }}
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

        <MultiAxisMastersSection
          theme={theme}
          themeClasses={themeClasses}
          project={project}
          setProject={setProject}
          masterProjects={masterProjects}
          onChangeMasterProjects={onChangeMasterProjects}
          previewCoords={previewCoords}
          newMasterName={newMasterName}
          setNewMasterName={setNewMasterName}
          targetMasterSlot={targetMasterSlot}
          setTargetMasterSlot={setTargetMasterSlot}
          activeUploadSlotRef={activeUploadSlotRef}
          masterInputRef={masterInputRef}
          designspaceInputRef={designspaceInputRef}
          onExportDesignspace={handleExportDesignspace}
          onShowToast={onShowToast}
        />
      </div>
    </div>
  );
};
