import type React from 'react';
import JSZip from 'jszip';
import type { FontProject, GlyphData, PathContour } from '../../types';
import { adjustContoursWeight, getContoursBoundingBox } from '../../utils/path';
import {
  compileFont,
  formatFontCompileError,
  sanitizeFontFilenamePart,
} from '../../utils/font';
import { isPixelOnlyGlyph } from '../../utils/glyphCompletion';
import { cloneContours } from '../../utils/customParts';
import { downloadBlob } from '../../utils/download';
import {
  WorkerCancelledError,
  isWebWorkerSupported,
  runFontWorkerTask,
} from '../../workers/fontWorkerClient';

export interface WeightZipProgress {
  current: number;
  total: number;
  label: string;
  percent: number;
  stage: string;
}

export interface RunWeightFamilyZipExportOptions {
  project: FontProject;
  zipExportFormat: 'otf' | 'ttf';
  zipMergeOverlaps: boolean;
  zipBalanceSideBearings: boolean;
  adjustAdvanceWidth: boolean;
  includePixelGlyphs: boolean;
  emScale: number;
  upm: number;
  abortZipRef: React.MutableRefObject<boolean>;
  zipAbortControllerRef: React.MutableRefObject<AbortController | null>;
  setIsExportingZip: (exporting: boolean) => void;
  setZipProgress: (progress: WeightZipProgress | null) => void;
  resolveGlyphContours: (glyph?: GlyphData | null) => PathContour[];
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

const EXPORT_WEIGHT_PRESETS = [
  { name: 'Light', delta: -22, usWeightClass: 300 },
  { name: 'Regular', delta: 0, usWeightClass: 400 },
  { name: 'Medium', delta: 22, usWeightClass: 500 },
  { name: 'Bold', delta: 70, usWeightClass: 700 },
  { name: 'ExtraBold', delta: 100, usWeightClass: 800 },
];

/**
 * Compile and download all 5 weight family variants as a ZIP archive,
 * preferring the font Web Worker with a main-thread fallback.
 */
export async function runWeightFamilyZipExport({
  project,
  zipExportFormat,
  zipMergeOverlaps,
  zipBalanceSideBearings,
  adjustAdvanceWidth,
  includePixelGlyphs,
  emScale,
  upm,
  abortZipRef,
  zipAbortControllerRef,
  setIsExportingZip,
  setZipProgress,
  resolveGlyphContours,
  onShowToast,
}: RunWeightFamilyZipExportOptions): Promise<void> {
  abortZipRef.current = false;
  zipAbortControllerRef.current?.abort();
  const controller = new AbortController();
  zipAbortControllerRef.current = controller;
  setIsExportingZip(true);

  setZipProgress({
    current: 0,
    total: EXPORT_WEIGHT_PRESETS.length,
    label: EXPORT_WEIGHT_PRESETS[0].name,
    percent: 0,
    stage: '全ウェイトファミリーをコンパイル中...',
  });
  onShowToast?.('全ウェイトファミリーをコンパイル中...', 'info');

  try {
    if (isWebWorkerSupported()) {
      const res = await runFontWorkerTask(
        'weightFamilyZip',
        {
          project,
          presets: EXPORT_WEIGHT_PRESETS,
          zipExportFormat,
          zipMergeOverlaps,
          zipBalanceSideBearings,
          adjustAdvanceWidth,
          includePixelGlyphs,
          emScale,
          upm,
        },
        {
          signal: controller.signal,
          onProgress: (p) => {
            setZipProgress({
              current: p.current ?? 0,
              total: p.total ?? EXPORT_WEIGHT_PRESETS.length,
              label: p.label || EXPORT_WEIGHT_PRESETS[0].name,
              percent: p.percent,
              stage: p.stage,
            });
          },
        }
      );

      const zipBlob = new Blob([res.zipBuffer], { type: 'application/zip' });
      downloadBlob(zipBlob, res.filename);
      onShowToast?.(
        res.warnings.length > 0
          ? `全5ウェイトのフォントファミリー（ZIP）を出力しました（警告 ${res.warnings.length}件）`
          : `全5ウェイトのフォントファミリー（ZIP）を出力しました！`,
        res.warnings.length > 0 ? 'warning' : 'success'
      );
      return;
    }

    const zip = new JSZip();
    const safeFamilyName = sanitizeFontFilenamePart(project.metadata.familyName, 'MyCustomFont');
    const collectedWarnings = new Set<string>();

    const buildWeightedGlyph = (g: GlyphData, delta: number, scaledDelta: number): GlyphData => {
      if (!includePixelGlyphs && isPixelOnlyGlyph(g)) return { ...g };
      const sourceContours = resolveGlyphContours(g);
      if (sourceContours.length === 0) return { ...g };
      const adjusted =
        delta === 0 ? cloneContours(sourceContours) : adjustContoursWeight(sourceContours, scaledDelta);
      const bbox = getContoursBoundingBox(adjusted);
      const shouldClearPixel =
        Boolean(g.pixelData) && (delta !== 0 || !g.contours || g.contours.length === 0);
      const nextAdv =
        adjustAdvanceWidth && delta !== 0
          ? Math.max(1, Math.round((g.advanceWidth || upm) + scaledDelta * 2))
          : g.advanceWidth;
      return {
        ...g,
        contours: adjusted,
        ...(shouldClearPixel ? { pixelData: undefined, vectorContoursBackup: undefined } : {}),
        ...(delta !== 0 && g.componentRefs ? { componentRefs: undefined } : {}),
        advanceWidth: nextAdv,
        lsb:
          Number.isFinite(bbox.minX) && (bbox.width > 0 || bbox.height > 0)
            ? Math.max(0, Math.round(bbox.minX))
            : g.lsb,
      };
    };

    for (let i = 0; i < EXPORT_WEIGHT_PRESETS.length; i++) {
      if (abortZipRef.current) {
        onShowToast?.('ウェイトファミリーのZIP出力を中断しました', 'warning');
        return;
      }
      const p = EXPORT_WEIGHT_PRESETS[i];
      setZipProgress({
        current: i,
        total: EXPORT_WEIGHT_PRESETS.length,
        label: p.name,
        percent: Math.round((i / EXPORT_WEIGHT_PRESETS.length) * 90),
        stage: `ZIP コンパイル中: ${p.name}`,
      });
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (abortZipRef.current) {
        onShowToast?.('ウェイトファミリーのZIP出力を中断しました', 'warning');
        return;
      }

      const scaledPresetDelta = p.delta * emScale;
      const weightGlyphs: Record<number, GlyphData> = {};
      for (const [key, rawG] of Object.entries(project.glyphs || {})) {
        const g = rawG as GlyphData;
        if (!g) continue;
        weightGlyphs[Number(key)] = buildWeightedGlyph(g, p.delta, scaledPresetDelta);
      }

      let weightIvsVariants = project.ivsVariants;
      if (project.ivsVariants) {
        weightIvsVariants = {};
        for (const [ivsKey, variant] of Object.entries(project.ivsVariants)) {
          if (!variant?.glyph) continue;
          weightIvsVariants[ivsKey] = {
            ...variant,
            glyph: buildWeightedGlyph(variant.glyph, p.delta, scaledPresetDelta),
          };
        }
      }

      const weightProj: FontProject = {
        ...project,
        metadata: {
          ...project.metadata,
          styleName: p.name,
          usWeightClass: p.usWeightClass,
        },
        glyphs: weightGlyphs,
        ...(weightIvsVariants ? { ivsVariants: weightIvsVariants } : {}),
      };

      const result = compileFont(weightProj, {
        scaleFactor: 1.0,
        mergeOverlaps: zipMergeOverlaps,
        balanceSideBearings: zipBalanceSideBearings,
        normalizeWinding: true,
        skipBlobUrl: true,
        format: zipExportFormat,
      });

      for (const w of result?.warnings || []) {
        collectedWarnings.add(w);
      }

      if (result?.buffer) {
        const safeStyleName = sanitizeFontFilenamePart(p.name, 'Regular');
        zip.file(`${safeFamilyName}-${safeStyleName}.${zipExportFormat}`, result.buffer);
      }
      setZipProgress({
        current: i + 1,
        total: EXPORT_WEIGHT_PRESETS.length,
        label: p.name,
        percent: Math.round(((i + 1) / EXPORT_WEIGHT_PRESETS.length) * 95),
        stage: `${p.name} 完了`,
      });
    }

    if (abortZipRef.current) return;
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    downloadBlob(zipBlob, `${safeFamilyName}-FontFamily-Weights.zip`);

    onShowToast?.(
      collectedWarnings.size > 0
        ? `全5ウェイトのフォントファミリー（ZIP）を出力しました（警告 ${collectedWarnings.size}件）`
        : `全5ウェイトのフォントファミリー（ZIP）を出力しました！`,
      collectedWarnings.size > 0 ? 'warning' : 'success'
    );
  } catch (error) {
    if (error instanceof WorkerCancelledError) {
      onShowToast?.('ウェイトファミリーのZIP出力を中断しました', 'warning');
      return;
    }
    console.error('Batch export error:', error);
    onShowToast?.(`ウェイト出力中にエラーが発生しました: ${formatFontCompileError(error)}`, 'error');
  } finally {
    if (zipAbortControllerRef.current === controller) {
      zipAbortControllerRef.current = null;
    }
    setIsExportingZip(false);
    setZipProgress(null);
  }
}
