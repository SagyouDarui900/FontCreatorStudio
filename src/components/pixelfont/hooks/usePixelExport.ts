import React, { useState, useRef, useEffect } from 'react';
import { FontProject, GlyphData, PixelDotShape } from '../../../types';
import {
  ExportOutputFormat,
  shareOrDownloadFont,
  deliverCompiledFontBlob,
  formatFontCompileError,
} from '../../../utils/font';
import {
  FontWorkerProgress,
  WorkerCancelledError,
  isWebWorkerSupported,
  runFontWorkerTask,
} from '../../../workers/fontWorkerClient';
import {
  pixelGridToContours,
  normalizePixelGrid,
} from '../../../utils/pixelFontUtils';
import { charFromCodePoint } from '../pixelCodePoints';
import {
  exportSinglePixelPng,
  exportPixelSpritesheetZip,
  exportPixelCHeader,
} from './pixelExportFormats';

export interface UsePixelExportOptions {
  isOpen: boolean;
  project: FontProject;
  grid: Uint8Array;
  currentGridRef: React.MutableRefObject<Uint8Array>;
  gridWidth: number;
  gridHeight: number;
  currentUnicode: number;
  currentGlyph: GlyphData;
  dotShape: PixelDotShape;
  mergeContours: boolean;
  activeIvsKey: string | null;
  isEditingIvs: boolean;
  isCurrentGridDirty: () => boolean;
  commitCurrentGlyphEdits: () => void;
  onOpenExportModal?: () => void;
  onShowToast: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  pngScale: number;
  exportFormat: ExportOutputFormat;
}

export function usePixelExport({
  isOpen,
  project,
  grid,
  currentGridRef,
  gridWidth,
  gridHeight,
  currentUnicode,
  currentGlyph,
  dotShape,
  mergeContours,
  activeIvsKey,
  isEditingIvs,
  isCurrentGridDirty,
  commitCurrentGlyphEdits,
  onOpenExportModal,
  onShowToast,
  pngScale,
  exportFormat,
}: UsePixelExportOptions) {
  const [isExportingFont, setIsExportingFont] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<FontWorkerProgress | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isOpen) {
      exportAbortRef.current?.abort();
      exportAbortRef.current = null;
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      exportAbortRef.current?.abort();
      exportAbortRef.current = null;
    };
  }, []);

  // Build up-to-date glyph & IVS maps including live current grid edits
  const buildEffectiveGlyphs = (): {
    glyphs: Record<number, GlyphData>;
    ivsVariants: FontProject['ivsVariants'];
  } => {
    const activeGrid = currentGridRef.current || grid;
    const upm = project.metadata.unitsPerEm || 1000;
    const asc = project.metadata.ascender ?? 800;
    const desc = project.metadata.descender ?? -200;
    const updatedGlyphs: Record<number, GlyphData> = { ...project.glyphs };
    const updatedIvsVariants = project.ivsVariants ? { ...project.ivsVariants } : undefined;
    const isCurrentActive = activeGrid.some((p) => p === 1);

    const buildUpdatedGlyph = (base: GlyphData, includeContours: boolean): GlyphData => ({
      ...base,
      unicode: currentUnicode,
      char: base.char || (currentUnicode ? charFromCodePoint(currentUnicode) : ''),
      contours: includeContours
        ? pixelGridToContours(
            activeGrid,
            gridWidth,
            gridHeight,
            upm,
            asc,
            desc,
            base.advanceWidth || upm,
            dotShape,
            mergeContours
          )
        : [],
      pixelData: {
        width: gridWidth,
        height: gridHeight,
        data: Array.from(activeGrid),
        shape: dotShape,
      },
      modified: true,
    });

    const targetBase =
      isEditingIvs && activeIvsKey && updatedIvsVariants?.[activeIvsKey]
        ? updatedIvsVariants[activeIvsKey].glyph
        : updatedGlyphs[currentUnicode];
    const hasMismatchedResolution = Boolean(
      targetBase?.pixelData &&
        targetBase.pixelData.width &&
        targetBase.pixelData.height &&
        (targetBase.pixelData.width !== gridWidth || targetBase.pixelData.height !== gridHeight)
    );
    // Keep the stored glyph at its original resolution when viewing a display-only resample without edits.
    if (hasMismatchedResolution && !isCurrentGridDirty()) {
      return { glyphs: updatedGlyphs, ivsVariants: updatedIvsVariants };
    }

    if (isEditingIvs && activeIvsKey && updatedIvsVariants?.[activeIvsKey]) {
      const ivsEntry = updatedIvsVariants[activeIvsKey];
      if (isCurrentActive) {
        updatedIvsVariants[activeIvsKey] = {
          ...ivsEntry,
          glyph: buildUpdatedGlyph(ivsEntry.glyph, true),
          updatedAt: Date.now(),
        };
      } else {
        updatedIvsVariants[activeIvsKey] = {
          ...ivsEntry,
          glyph: buildUpdatedGlyph(ivsEntry.glyph, false),
          updatedAt: Date.now(),
        };
      }
      return { glyphs: updatedGlyphs, ivsVariants: updatedIvsVariants };
    }

    if (isCurrentActive) {
      updatedGlyphs[currentUnicode] = buildUpdatedGlyph(currentGlyph, true);
    } else if (updatedGlyphs[currentUnicode]) {
      updatedGlyphs[currentUnicode] = buildUpdatedGlyph(updatedGlyphs[currentUnicode], false);
    }

    return { glyphs: updatedGlyphs, ivsVariants: updatedIvsVariants };
  };

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
  };

  const handleOpenFullExportModal = () => {
    commitCurrentGlyphEdits();
    onOpenExportModal?.();
  };

  // Unified font export handler supporting OTF, TTF, WOFF2, and WebFont Kit ZIP
  // through the shared compileExport worker / io.ts pipeline.
  const handleExportFontFile = async (format: ExportOutputFormat = exportFormat) => {
    // Save only when the live grid actually differs from the saved snapshot so
    // exporting while viewing another glyph at a mismatched grid size does not
    // overwrite its original resolution pixelData.
    commitCurrentGlyphEdits();

    const upm = project.metadata.unitsPerEm || 1000;
    const asc = project.metadata.ascender ?? 800;
    const desc = project.metadata.descender ?? -200;
    const { glyphs: updatedGlyphs, ivsVariants: updatedIvsVariants } = buildEffectiveGlyphs();

    const hasAnyGlyphs = Object.values(updatedGlyphs).some(
      (g) => (g.pixelData && g.pixelData.data && g.pixelData.data.some((d) => d === 1)) || (g.contours && g.contours.length > 0)
    );
    const hasAnyIvs = Boolean(
      updatedIvsVariants &&
        Object.values(updatedIvsVariants).some(
          (v) =>
            (v.glyph.pixelData?.data && v.glyph.pixelData.data.some((d) => d === 1)) ||
            (v.glyph.contours && v.glyph.contours.length > 0)
        )
    );

    if (!hasAnyGlyphs && !hasAnyIvs) {
      onShowToast('作成済みのドット文字がありません。先に文字を描画してください。', 'warning');
      return;
    }

    for (const [uStr, g] of Object.entries(updatedGlyphs)) {
      const u = parseInt(uStr, 10);
      if (g.pixelData && g.pixelData.data && (!g.contours || g.contours.length === 0)) {
        const gGrid = normalizePixelGrid(g.pixelData.data);
        if (gGrid.some((d) => d === 1)) {
          const c = pixelGridToContours(
            gGrid,
            g.pixelData.width || gridWidth,
            g.pixelData.height || gridHeight,
            upm,
            asc,
            desc,
            g.advanceWidth || upm,
            g.pixelData.shape || dotShape,
            mergeContours
          );
          updatedGlyphs[u] = { ...g, contours: c };
        }
      }
    }

    const projectToExport: FontProject = {
      ...project,
      glyphs: updatedGlyphs,
      ...(updatedIvsVariants ? { ivsVariants: updatedIvsVariants } : {}),
      pixelFontSettings: {
        isPixelFontProject: true,
        defaultWidth: gridWidth,
        defaultHeight: gridHeight,
        dotShape,
        mergeContours,
      },
      updatedAt: Date.now(),
    };

    // Warn when glyphs use different grid sizes: dots end up with
    // different sizes in the same em box.
    const exportSizes = new Set<string>();
    for (const g of Object.values(updatedGlyphs)) {
      if (g.pixelData && g.pixelData.width && g.pixelData.height) {
        exportSizes.add(`${g.pixelData.width}x${g.pixelData.height}`);
      }
    }
    if (exportSizes.size > 1) {
      onShowToast(
        `グリッドサイズが混在しています（${[...exportSizes].join('、')}）。ドットの寸法が文字ごとに異なります。`,
        'warning'
      );
    }

    exportAbortRef.current?.abort();
    const controller = new AbortController();
    exportAbortRef.current = controller;
    setIsExportingFont(true);
    setExportProgress({ percent: 0, stage: '書き出し準備中...' });

    try {
      const exportOptions = {
        scaleFactor: 1.0,
        balanceSideBearings: false,
        mergeOverlaps: false,
        normalizeWinding: true,
        fallbackFormat: 'otf' as const,
      };
      let result: { method: 'share' | 'download' | 'cancelled'; filename: string; warnings: string[] };
      if (isWebWorkerSupported()) {
        const compiled = await runFontWorkerTask(
          'compileExport',
          {
            project: projectToExport,
            format,
            options: exportOptions,
          },
          {
            signal: controller.signal,
            onProgress: (p) => setExportProgress(p),
          }
        );
        const blob = new Blob([compiled.buffer], { type: compiled.mimeType });
        const delivery = await deliverCompiledFontBlob(
          blob,
          compiled.filename,
          compiled.mimeType,
          compiled.titleLabel,
          projectToExport.metadata.familyName,
          'share'
        );
        result = { ...delivery, warnings: compiled.warnings };
      } else {
        result = await shareOrDownloadFont(projectToExport, format, exportOptions);
      }

      if (result.method === 'cancelled') {
        onShowToast('フォントの共有・保存をキャンセルしました', 'info');
        return;
      }

      const formatLabel =
        format === 'web_kit_zip'
          ? 'Webフォントキット (.zip)'
          : `${format.toUpperCase()} 形式 (.${format})`;
      const warningNote =
        result.warnings.length > 0 ? `（警告: ${result.warnings[0]}）` : '';
      const familyLabel = project.metadata.familyName || 'PixelFont';
      const msg =
        result.method === 'share'
          ? `「${familyLabel}」の ${format === 'web_kit_zip' ? 'Webフォントキット' : format.toUpperCase()} 共有シートを開きました${warningNote}`
          : `「${familyLabel}」を ${formatLabel} で出力しました${warningNote}`;
      onShowToast(msg, result.warnings.length > 0 ? 'warning' : 'success');
    } catch (err: unknown) {
      if (err instanceof WorkerCancelledError) {
        onShowToast('フォントの書き出しを中断しました', 'info');
        return;
      }
      console.error('Failed to export pixel font:', err);
      onShowToast(formatFontCompileError(err), 'error');
    } finally {
      if (exportAbortRef.current === controller) {
        exportAbortRef.current = null;
      }
      setIsExportingFont(false);
      setExportProgress(null);
    }
  };

  const handleExportSinglePng = () => {
    exportSinglePixelPng({
      activeGrid: currentGridRef.current || grid,
      gridWidth,
      gridHeight,
      pngScale,
      dotShape,
      currentUnicode,
      currentGlyph,
      onShowToast,
    });
  };

  const handleExportSpritesheet = async () => {
    commitCurrentGlyphEdits();
    const { glyphs: effectiveGlyphs } = buildEffectiveGlyphs();
    await exportPixelSpritesheetZip({
      project,
      effectiveGlyphs,
      gridWidth,
      gridHeight,
      pngScale,
      dotShape,
      onShowToast,
    });
  };

  const handleExportCHeader = () => {
    commitCurrentGlyphEdits();
    const { glyphs: effectiveGlyphs } = buildEffectiveGlyphs();
    exportPixelCHeader({
      project,
      effectiveGlyphs,
      gridWidth,
      gridHeight,
      onShowToast,
    });
  };

  return {
    isExportingFont,
    exportProgress,
    handleCancelExport,
    handleOpenFullExportModal,
    handleExportFontFile,
    handleExportSinglePng,
    handleExportSpritesheet,
    handleExportCHeader,
  };
}
