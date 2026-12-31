import { useState, useEffect, useMemo } from 'react';
import { FontProject } from '../../types';
import {
  buildFontSubsetProject,
  validateFontProject,
  auditPreExportOutlines,
  stripInvalidPixelData,
  ExportOutputFormat,
  FontSubsetMode,
  FontValidationResult,
  CompileFontOptions,
} from '../../utils/font';
import { isEffectivePixelFontProject } from '../../utils/glyphCompletion';

export interface ControlledExportOptionsProps {
  project: FontProject;
  format?: ExportOutputFormat;
  onFormatChange?: (format: ExportOutputFormat) => void;
  subsetMode?: FontSubsetMode;
  onSubsetModeChange?: (mode: FontSubsetMode) => void;
  subsetCustomText?: string;
  onSubsetCustomTextChange?: (text: string) => void;
  sizePreset?: 'raw' | 'standard_jp' | 'custom';
  onSizePresetChange?: (preset: 'raw' | 'standard_jp' | 'custom') => void;
  customScale?: number;
  onCustomScaleChange?: (scale: number) => void;
  previewText?: string;
  onPreviewTextChange?: (text: string) => void;
  previewFontSize?: number;
  onPreviewFontSizeChange?: (size: number) => void;
  mergeOverlaps?: boolean;
  onMergeOverlapsChange?: (merge: boolean) => void;
  balanceSideBearings?: boolean;
  onBalanceSideBearingsChange?: (balance: boolean) => void;
  webKitFallbackFormat?: 'otf' | 'ttf';
  onWebKitFallbackFormatChange?: (format: 'otf' | 'ttf') => void;
  ttfTolerance?: number;
  onTtfToleranceChange?: (tolerance: number) => void;
  includeLegacyKern?: boolean;
  onIncludeLegacyKernChange?: (include: boolean) => void;
}

export function useExportOptionsState({
  project,
  format: controlledFormat,
  onFormatChange,
  subsetMode: controlledSubsetMode,
  onSubsetModeChange,
  subsetCustomText: controlledSubsetCustomText,
  onSubsetCustomTextChange,
  sizePreset: controlledSizePreset,
  onSizePresetChange,
  customScale: controlledCustomScale,
  onCustomScaleChange,
  previewText: controlledPreviewText,
  onPreviewTextChange,
  previewFontSize: controlledPreviewFontSize,
  onPreviewFontSizeChange,
  mergeOverlaps: controlledMergeOverlaps,
  onMergeOverlapsChange,
  balanceSideBearings: controlledBalanceSideBearings,
  onBalanceSideBearingsChange,
  webKitFallbackFormat: controlledWebKitFallbackFormat,
  onWebKitFallbackFormatChange,
  ttfTolerance: controlledTtfTolerance,
  onTtfToleranceChange,
  includeLegacyKern: controlledIncludeLegacyKern,
  onIncludeLegacyKernChange,
}: ControlledExportOptionsProps) {
  const [internalFormat, setInternalFormat] = useState<ExportOutputFormat>('otf');
  const format = controlledFormat ?? internalFormat;
  const setFormat = (next: ExportOutputFormat) => {
    if (onFormatChange) onFormatChange(next);
    else setInternalFormat(next);
  };

  const [internalSubsetMode, setInternalSubsetMode] = useState<FontSubsetMode>('all');
  const subsetMode = controlledSubsetMode ?? internalSubsetMode;
  const setSubsetMode = (next: FontSubsetMode) => {
    if (onSubsetModeChange) onSubsetModeChange(next);
    else setInternalSubsetMode(next);
  };

  const [internalSubsetCustomText, setInternalSubsetCustomText] = useState<string>('');
  const subsetCustomText = controlledSubsetCustomText ?? internalSubsetCustomText;
  const setSubsetCustomText = (next: string) => {
    if (onSubsetCustomTextChange) onSubsetCustomTextChange(next);
    else setInternalSubsetCustomText(next);
  };

  const [internalWebKitFallbackFormat, setInternalWebKitFallbackFormat] = useState<'otf' | 'ttf'>('ttf');
  const webKitFallbackFormat = controlledWebKitFallbackFormat ?? internalWebKitFallbackFormat;
  const setWebKitFallbackFormat = (next: 'otf' | 'ttf') => {
    if (onWebKitFallbackFormatChange) onWebKitFallbackFormatChange(next);
    else setInternalWebKitFallbackFormat(next);
  };

  // Size Optimization: 'raw' (1.0x キャンバス・下絵通り推奨), 'standard_jp' (1.35x), 'custom'
  const [internalSizePreset, setInternalSizePreset] = useState<'raw' | 'standard_jp' | 'custom'>('raw');
  const sizePreset = controlledSizePreset ?? internalSizePreset;
  const setSizePreset = (next: 'raw' | 'standard_jp' | 'custom') => {
    if (onSizePresetChange) onSizePresetChange(next);
    else setInternalSizePreset(next);
  };

  const [internalCustomScale, setInternalCustomScale] = useState<number>(1.0);
  const customScale = controlledCustomScale ?? internalCustomScale;
  const setCustomScale = (next: number) => {
    if (onCustomScaleChange) onCustomScaleChange(next);
    else setInternalCustomScale(next);
  };

  const isPixelProject = useMemo(() => isEffectivePixelFontProject(project), [project]);

  // Broken pixelData must not stop the whole export: strip it before
  // validating or compiling, and report the excluded glyphs below.
  const { project: exportProjectBase, excluded: excludedPixelGlyphs } = useMemo(
    () => stripInvalidPixelData(project),
    [project]
  );

  const exportProject = useMemo(
    () =>
      subsetMode === 'all'
        ? exportProjectBase
        : buildFontSubsetProject(exportProjectBase, subsetMode, subsetCustomText),
    [exportProjectBase, subsetMode, subsetCustomText]
  );

  // Overlap removal & self-intersection prevention for single-stroke loops.
  // Controlled by AppModalsHost when provided, so the values survive
  // closing and reopening the modal. The internal default is off for pixel
  // projects and on otherwise.
  const [internalMergeOverlaps, setInternalMergeOverlaps] = useState<boolean>(() => !isPixelProject);
  const mergeOverlaps = controlledMergeOverlaps ?? internalMergeOverlaps;
  const setMergeOverlaps = (next: boolean) => {
    if (onMergeOverlapsChange) onMergeOverlapsChange(next);
    else setInternalMergeOverlaps(next);
  };

  const [internalBalanceSideBearings, setInternalBalanceSideBearings] = useState<boolean>(() => !isPixelProject);
  const balanceSideBearings = controlledBalanceSideBearings ?? internalBalanceSideBearings;
  const setBalanceSideBearings = (next: boolean) => {
    if (onBalanceSideBearingsChange) onBalanceSideBearingsChange(next);
    else setInternalBalanceSideBearings(next);
  };

  useEffect(() => {
    if (controlledMergeOverlaps === undefined) {
      setInternalMergeOverlaps(!isPixelProject);
    }
    if (controlledBalanceSideBearings === undefined) {
      setInternalBalanceSideBearings(!isPixelProject);
    }
  }, [isPixelProject, controlledMergeOverlaps, controlledBalanceSideBearings]);

  const [internalTtfTolerance, setInternalTtfTolerance] = useState<number>(0.5);
  const ttfTolerance = controlledTtfTolerance ?? internalTtfTolerance;
  const setTtfTolerance = (next: number) => {
    if (onTtfToleranceChange) onTtfToleranceChange(next);
    else setInternalTtfTolerance(next);
  };

  const [internalIncludeLegacyKern, setInternalIncludeLegacyKern] = useState<boolean>(true);
  const includeLegacyKern = controlledIncludeLegacyKern ?? internalIncludeLegacyKern;
  const setIncludeLegacyKern = (next: boolean) => {
    if (onIncludeLegacyKernChange) onIncludeLegacyKernChange(next);
    else setInternalIncludeLegacyKern(next);
  };

  const [internalPreviewText, setInternalPreviewText] = useState<string>('あいう 色は匂へど 漢字 123 ABC');
  const previewText = controlledPreviewText ?? internalPreviewText;
  const setPreviewText = (next: string) => {
    if (onPreviewTextChange) onPreviewTextChange(next);
    else setInternalPreviewText(next);
  };

  const [internalPreviewFontSize, setInternalPreviewFontSize] = useState<number>(28);
  const previewFontSize = controlledPreviewFontSize ?? internalPreviewFontSize;
  const setPreviewFontSize = (next: number) => {
    if (onPreviewFontSizeChange) onPreviewFontSizeChange(next);
    else setInternalPreviewFontSize(next);
  };

  // Effective scale factor. Pixel projects always export at 1.0 with no
  // centering: the pixel studio already places dots at their final size,
  // so the standard_jp 1.35x scale and side-bearing balancing would move
  // and resize them.
  const effectiveScale = isPixelProject
    ? 1.0
    : sizePreset === 'standard_jp'
      ? 1.35
      : sizePreset === 'raw'
        ? 1.0
        : customScale;

  // Live preview compiles an SFNT binary for FontFace: WOFF2 and ZIP output
  // derive from TrueType outlines, so preview mirrors TrueType rendering.
  const sfntOutlineFormat: 'otf' | 'ttf' = format === 'otf' ? 'otf' : 'ttf';

  const compileOptions: CompileFontOptions = useMemo(
    () => ({
      scaleFactor: effectiveScale,
      mergeOverlaps: isPixelProject ? false : mergeOverlaps,
      balanceSideBearings: isPixelProject ? false : balanceSideBearings,
      format: sfntOutlineFormat,
      ttfTolerance,
      includeLegacyKern,
    }),
    [effectiveScale, mergeOverlaps, balanceSideBearings, isPixelProject, sfntOutlineFormat, ttfTolerance, includeLegacyKern]
  );

  // Validate once per project/subset change: typing preview text or moving the
  // size slider re-renders the modal, but must not re-run the full-glyph
  // validation on every render.
  const baseValidation: FontValidationResult = useMemo(
    () => validateFontProject(exportProject),
    [exportProject]
  );
  const outlineAudit = useMemo(
    () => auditPreExportOutlines(exportProject, sfntOutlineFormat, effectiveScale),
    [exportProject, sfntOutlineFormat, effectiveScale]
  );
  const validation: FontValidationResult = useMemo(() => {
    const mergedErrors = Array.from(
      new Set([...baseValidation.errors, ...outlineAudit.blockingErrors])
    );
    const mergedWarnings = [
      ...baseValidation.warnings,
      ...(excludedPixelGlyphs.length > 0
        ? [
            `破損したピクセルデータを除外しました（${excludedPixelGlyphs.join('、')}）。この文字は空グリフとして書き出されます。`,
          ]
        : []),
    ];
    return {
      ...baseValidation,
      valid: mergedErrors.length === 0,
      errors: mergedErrors,
      warnings: mergedWarnings,
    };
  }, [baseValidation, outlineAudit.blockingErrors, excludedPixelGlyphs]);

  return {
    format,
    setFormat,
    subsetMode,
    setSubsetMode,
    subsetCustomText,
    setSubsetCustomText,
    webKitFallbackFormat,
    setWebKitFallbackFormat,
    sizePreset,
    setSizePreset,
    customScale,
    setCustomScale,
    isPixelProject,
    exportProjectBase,
    exportProject,
    mergeOverlaps,
    setMergeOverlaps,
    balanceSideBearings,
    setBalanceSideBearings,
    ttfTolerance,
    setTtfTolerance,
    includeLegacyKern,
    setIncludeLegacyKern,
    previewText,
    setPreviewText,
    previewFontSize,
    setPreviewFontSize,
    effectiveScale,
    sfntOutlineFormat,
    compileOptions,
    outlineAudit,
    validation,
  };
}
