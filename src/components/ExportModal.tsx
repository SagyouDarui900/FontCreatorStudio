import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Download,
  Share2,
  ShieldCheck,
  RotateCcw,
  Printer,
  FileText,
  X,
  FolderArchive,
  Sliders,
} from 'lucide-react';
import { FontProject } from '../types';
import { ThemeMode, isLightTheme, getThemeClasses } from '../utils/theme';
import {
  FontPreviewSection,
  ExportFormatSection,
  ExportCssSection,
  TtcExportCard,
  ReleaseKitSection,
} from './export';
import { ReleaseAuditSection } from './export/ReleaseAuditSection';
import { exportProjectToUfoZip } from '../utils/font/ufoIO';
import { downloadBlob } from '../utils/download';
import {
  compileFont,
  downloadFontArtifact,
  shareOrDownloadFont,
  deliverCompiledFontBlob,
  buildFontSubsetProject,
  buildWebFontFaceCss,
  validateFontProject,
  auditPreExportOutlines,
  stripInvalidPixelData,
  formatFontCompileError,
  prewarmWebFontExport,
  buildTypeSpecimenHtml,
  printTypeSpecimenHtml,
  downloadTypeSpecimenHtml,
  SPECIMEN_TEXT_PATTERNS,
  resolveSpecimenSampleText,
  SpecimenTextPatternId,
  ExportOutputFormat,
  FontSubsetMode,
  FontValidationResult,
  CompileFontOptions,
} from '../utils/font';
import {
  FontWorkerProgress,
  WorkerCancelledError,
  isWebWorkerSupported,
  runFontWorkerTask,
} from '../workers/fontWorkerClient';
import { copyTextToClipboard } from '../utils/clipboard';
import { createPreviewFontHandle } from '../utils/font/previewFontLoader';
import { isIOSDevice, isIPadOS } from '../utils/platform';
import { useIsTopModal } from './modals/ModalStackFrame';
import { ModalShell } from './modals/ModalShell';
import { ModalFooter } from './modals/ModalFooter';
import { ModalAlert } from './modals/ModalAlert';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import { isEffectivePixelFontProject } from '../utils/glyphCompletion';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  theme: ThemeMode;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  onRequestNewProject?: () => void;
  onOpenQualityModal?: () => void;
  onOpenVariableFontModal?: () => void;
  onSelectGlyph?: (unicode: number) => void;
  onOpenAuditModal?: (modalId: 'fontInfo' | 'kerning' | 'quality') => void;
  // Export settings controlled by the caller (AppModalsHost) so the values
  // survive closing and reopening the modal. When omitted, the modal keeps
  // its own internal state as before.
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

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  project,
  theme,
  onShowToast,
  onRequestNewProject,
  onOpenQualityModal,
  onOpenVariableFontModal,
  onSelectGlyph,
  onOpenAuditModal,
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
}) => {
  const { preferences } = useUserPreferences();
  const [isExportingUfo, setIsExportingUfo] = useState(false);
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
  const [isExporting, setIsExporting] = useState(false);
  const [isSpecimenBusy, setIsSpecimenBusy] = useState(false);
  const [exportProgress, setExportProgress] = useState<FontWorkerProgress | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const previewAbortRef = useRef<AbortController | null>(null);
  const specimenAbortRef = useRef<AbortController | null>(null);
  const copiedCssTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [copiedCss, setCopiedCss] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    return () => {
      specimenAbortRef.current?.abort();
      specimenAbortRef.current = null;
      if (copiedCssTimerRef.current !== null) {
        clearTimeout(copiedCssTimerRef.current);
        copiedCssTimerRef.current = null;
      }
    };
  }, []);
  // Non-fatal compile warnings (dropped kern pairs, excluded empty
  // IVS variants) from the preview compile below, shown next to the
  // validation warnings so they reach the user instead of being
  // discarded. The export itself returns the same warnings; they are
  // stored here too in case the user exports before the preview runs.
  const [compileWarnings, setCompileWarnings] = useState<string[]>([]);

  // Dynamic preview font cleanup ref & live preview state
  const previewFontHandleRef = useRef(
    createPreviewFontHandle('dynamic-export-preview-font-face')
  );
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewVersionRef = useRef(0);
  const [previewFontFamily, setPreviewFontFamily] = useState<string>('ExportPreviewFont');
  const [previewError, setPreviewError] = useState<string | null>(null);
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
  const [specimenPattern, setSpecimenPattern] = useState<SpecimenTextPatternId>('iroha');
  const [specimenCustomText, setSpecimenCustomText] = useState<string>('');
  const [hasEditedSpecimenCustomText, setHasEditedSpecimenCustomText] = useState<boolean>(false);
  const effectiveSpecimenCustomText = hasEditedSpecimenCustomText
    ? specimenCustomText
    : specimenCustomText || previewText;
  const resolvedSpecimenSampleText = useMemo(
    () =>
      resolveSpecimenSampleText(
        specimenPattern,
        effectiveSpecimenCustomText,
        previewText
      ),
    [specimenPattern, effectiveSpecimenCustomText, previewText]
  );

  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);
  const isTopModal = useIsTopModal();

  // Keyboard shortcut listener: Escape and F
  useEffect(() => {
    if (!isOpen || !isTopModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || e.repeat) return;
      const activeEl = document.activeElement;
      const activeTag = activeEl?.tagName.toLowerCase();
      const ce = activeEl?.getAttribute('contenteditable');
      const isInput =
        activeTag === 'input' ||
        activeTag === 'textarea' ||
        activeTag === 'select' ||
        Boolean((activeEl as HTMLElement | null)?.isContentEditable) ||
        ce === '' ||
        ce === 'true' ||
        ce === 'plaintext-only';
      if (e.key === 'Escape') {
        e.preventDefault();
        if (isFullscreen) {
          setIsFullscreen(false);
        } else {
          onClose();
        }
      } else if ((e.key === 'f' || e.key === 'F') && !isInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsFullscreen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isTopModal, isFullscreen, onClose]);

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

  const cleanupPreviewFont = useCallback(() => {
    previewFontHandleRef.current.release();
  }, []);

  useEffect(() => {
    return () => {
      exportAbortRef.current?.abort();
      exportAbortRef.current = null;
      previewAbortRef.current?.abort();
      previewAbortRef.current = null;
      cleanupPreviewFont();
    };
  }, [cleanupPreviewFont]);

  useEffect(() => {
    if (!isOpen) {
      exportAbortRef.current?.abort();
      exportAbortRef.current = null;
      setIsExporting(false);
      setExportProgress(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      prewarmWebFontExport(format);
    }
  }, [isOpen, format]);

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

  // Compile in-memory preview font for the interactive canvas simulator.
  // Debounced by 250ms (same as useTestPreviewState) so continuous edits
  // do not trigger a compile on every change. On failure the old preview
  // font is removed and the error is shown instead of keeping stale glyphs.
  useEffect(() => {
    if (!isOpen) {
      if (previewTimerRef.current) {
        clearTimeout(previewTimerRef.current);
        previewTimerRef.current = null;
      }
      previewAbortRef.current?.abort();
      previewAbortRef.current = null;
      cleanupPreviewFont();
      setPreviewError(null);
      return;
    }

    if (previewTimerRef.current) {
      clearTimeout(previewTimerRef.current);
    }

    let isMounted = true;
    const version = ++previewVersionRef.current;
    previewTimerRef.current = setTimeout(() => {
      previewTimerRef.current = null;
      previewAbortRef.current?.abort();
      const previewController = new AbortController();
      previewAbortRef.current = previewController;

      const generatePreviewFont = async () => {
        let createdUrl: string | null = null;
        try {
          if (!validation.valid) {
            throw new Error(
              `フォントの検証に失敗しました: ${validation.errors.join(' / ')}`
            );
          }

          let blobUrl: string;
          let previewWarnings: string[];
          if (isWebWorkerSupported()) {
            const compiled = await runFontWorkerTask(
              'compilePreview',
              {
                project: exportProject,
                options: {
                  scaleFactor: compileOptions.scaleFactor,
                  mergeOverlaps: compileOptions.mergeOverlaps,
                  balanceSideBearings: compileOptions.balanceSideBearings,
                  normalizeWinding: compileOptions.normalizeWinding,
                  format: compileOptions.format,
                  ttfTolerance: compileOptions.ttfTolerance,
                  includeLegacyKern: compileOptions.includeLegacyKern,
                  skipBlobUrl: true,
                },
              },
              { signal: previewController.signal }
            );
            const mimeType = sfntOutlineFormat === 'ttf' ? 'font/ttf' : 'font/otf';
            blobUrl = URL.createObjectURL(new Blob([compiled.buffer], { type: mimeType }));
            previewWarnings = compiled.warnings;
          } else {
            const compiled = compileFont(exportProject, compileOptions);
            blobUrl = compiled.blobUrl;
            previewWarnings = compiled.warnings;
          }

          createdUrl = blobUrl;
          const isCancelled = () => !isMounted || version !== previewVersionRef.current;
          if (isCancelled()) {
            URL.revokeObjectURL(blobUrl);
            createdUrl = null;
            return;
          }
          setCompileWarnings(previewWarnings);

          const uniqueFamilyName = `PreviewFont_${Date.now()}_${version}`;
          const loadedBlobUrl = blobUrl;
          createdUrl = null;
          await previewFontHandleRef.current.loadFromBlobUrl(
            loadedBlobUrl,
            uniqueFamilyName,
            isCancelled,
            {
              format: sfntOutlineFormat === 'ttf' ? 'truetype' : 'opentype',
              onApplied: () => {
                setPreviewFontFamily(uniqueFamilyName);
                setPreviewError(null);
              },
            }
          );
        } catch (err) {
          if (err instanceof WorkerCancelledError) {
            return;
          }
          if (createdUrl) {
            try {
              URL.revokeObjectURL(createdUrl);
            } catch {
              // ignore revocation errors
            }
          }
          if (!isMounted || version !== previewVersionRef.current) {
            return;
          }
          // Remove the previous preview so a failed compile never leaves
          // stale glyphs on screen.
          cleanupPreviewFont();
          setPreviewFontFamily('ExportPreviewFont');
          setCompileWarnings([]);
          setPreviewError(formatFontCompileError(err));
        }
      };

      generatePreviewFont();
    }, 250);

    return () => {
      isMounted = false;
      if (previewTimerRef.current) {
        clearTimeout(previewTimerRef.current);
        previewTimerRef.current = null;
      }
      previewAbortRef.current?.abort();
      previewAbortRef.current = null;
    };
  }, [isOpen, exportProject, compileOptions, sfntOutlineFormat, cleanupPreviewFont, validation]);

  // Validation warnings, pre-export outline audit warnings, and compile warnings are shown together.
  const allWarnings: string[] = useMemo(
    () => Array.from(new Set([...validation.warnings, ...outlineAudit.warnings, ...compileWarnings])),
    [validation.warnings, outlineAudit.warnings, compileWarnings]
  );

  if (!isOpen) return null;

  const totalGlyphCount = Object.keys(exportProjectBase.glyphs || {}).length;
  const glyphCount = Object.keys(exportProject.glyphs || {}).length;

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
  };

  const handleExport = async (action: 'download' | 'share') => {
    if (!validation.valid) {
      const firstError = validation.errors[0] || 'フォントデータにエラーがあるため書き出しできません';
      const remaining = validation.errors.length - 1;
      onShowToast?.(
        remaining > 0 ? `${firstError}（他 ${remaining}件のエラーがあります）` : firstError,
        'error'
      );
      return;
    }

    exportAbortRef.current?.abort();
    const controller = new AbortController();
    exportAbortRef.current = controller;

    setIsExporting(true);
    setExportProgress({ percent: 0, stage: '書き出し準備中...' });
    try {
      const exportArgs = {
        scaleFactor: compileOptions.scaleFactor,
        mergeOverlaps: compileOptions.mergeOverlaps,
        balanceSideBearings: compileOptions.balanceSideBearings,
        normalizeWinding: compileOptions.normalizeWinding,
        format: compileOptions.format,
        ttfTolerance: compileOptions.ttfTolerance,
        includeLegacyKern: compileOptions.includeLegacyKern,
        filenamePattern: preferences.exportFilenamePattern,
        fallbackFormat: webKitFallbackFormat,
      };

      if (isWebWorkerSupported()) {
        const compiled = await runFontWorkerTask(
          'compileExport',
          {
            project: exportProject,
            format,
            options: exportArgs,
          },
          {
            signal: controller.signal,
            onProgress: (p) => setExportProgress(p),
          }
        );
        if (controller.signal.aborted) {
          onShowToast?.('フォントの書き出しを中断しました', 'info');
          return;
        }
        const blob = new Blob([compiled.buffer], { type: compiled.mimeType });
        const delivery = await deliverCompiledFontBlob(
          blob,
          compiled.filename,
          compiled.mimeType,
          compiled.titleLabel,
          exportProject.metadata.familyName,
          action
        );
        setCompileWarnings(compiled.warnings);
        if (onShowToast) {
          if (action === 'share') {
            if (delivery.method === 'cancelled') {
              onShowToast('フォントの共有・保存をキャンセルしました', 'info');
            } else {
              onShowToast('フォントの共有・保存ダイアログを開きました', 'success');
            }
          } else {
            const toastMsg =
              format === 'web_kit_zip'
                ? 'Webフォント一式（WOFF2・CSS・デモHTML入りZIP）をダウンロードしました！'
                : `.${format.toUpperCase()} フォントファイルをダウンロードしました！`;
            onShowToast(toastMsg, 'success');
          }
        }
      } else if (action === 'share') {
        const res = await shareOrDownloadFont(exportProject, format, exportArgs);
        if (controller.signal.aborted) {
          onShowToast?.('フォントの書き出しを中断しました', 'info');
          return;
        }
        setCompileWarnings(res.warnings);
        if (onShowToast) {
          if (res.method === 'cancelled') {
            onShowToast('フォントの共有・保存をキャンセルしました', 'info');
          } else {
            onShowToast('フォントの共有・保存ダイアログを開きました', 'success');
          }
        }
      } else {
        const { warnings: exportWarnings } = await downloadFontArtifact(
          exportProject,
          format,
          exportArgs
        );
        if (controller.signal.aborted) {
          onShowToast?.('フォントの書き出しを中断しました', 'info');
          return;
        }
        setCompileWarnings(exportWarnings);
        if (onShowToast) {
          const toastMsg =
            format === 'web_kit_zip'
              ? 'Webフォント一式（WOFF2・CSS・デモHTML入りZIP）をダウンロードしました！'
              : `.${format.toUpperCase()} フォントファイルをダウンロードしました！`;
          onShowToast(toastMsg, 'success');
        }
      }
    } catch (err) {
      if (err instanceof WorkerCancelledError) {
        onShowToast?.('フォントの書き出しを中断しました', 'info');
        return;
      }
      if (onShowToast) {
        onShowToast(
          `フォントの書き出しに失敗しました: ${formatFontCompileError(err)}`,
          'error'
        );
      }
    } finally {
      if (exportAbortRef.current === controller) {
        exportAbortRef.current = null;
      }
      setIsExporting(false);
      setExportProgress(null);
    }
  };

  const cssSnippet = useMemo(
    () =>
      buildWebFontFaceCss(exportProject, {
        format,
        fallbackFormat: webKitFallbackFormat,
        filenamePattern: preferences.exportFilenamePattern,
      }),
    [exportProject, format, webKitFallbackFormat, preferences.exportFilenamePattern]
  );

  const handleCopyCss = async () => {
    try {
      const ok = await copyTextToClipboard(cssSnippet);
      if (ok) {
        setCopiedCss(true);
        if (onShowToast) {
          onShowToast('CSSコードをクリップボードにコピーしました', 'info');
        }
        if (copiedCssTimerRef.current !== null) {
          clearTimeout(copiedCssTimerRef.current);
        }
        copiedCssTimerRef.current = setTimeout(() => {
          copiedCssTimerRef.current = null;
          setCopiedCss(false);
        }, 2000);
      } else {
        throw new Error('Copy returned false');
      }
    } catch {
      if (onShowToast) {
        onShowToast('クリップボードへのコピーに失敗しました', 'error');
      }
    }
  };

  const buildSpecimenBuffer = async (): Promise<ArrayBuffer | undefined> => {
    if (!validation.valid) return undefined;
    specimenAbortRef.current?.abort();
    const controller = new AbortController();
    specimenAbortRef.current = controller;
    try {
      const specimenFormat: 'otf' | 'ttf' = sfntOutlineFormat;
      if (isWebWorkerSupported()) {
        const compiled = await runFontWorkerTask(
          'compilePreview',
          {
            project: exportProject,
            options: {
              scaleFactor: compileOptions.scaleFactor,
              mergeOverlaps: compileOptions.mergeOverlaps,
              balanceSideBearings: compileOptions.balanceSideBearings,
              normalizeWinding: compileOptions.normalizeWinding,
              format: specimenFormat,
              ttfTolerance: compileOptions.ttfTolerance,
              includeLegacyKern: compileOptions.includeLegacyKern,
              skipBlobUrl: true,
            },
          },
          { signal: controller.signal }
        );
        if (controller.signal.aborted) return undefined;
        return compiled.buffer;
      }
      const compiled = compileFont(exportProject, {
        ...compileOptions,
        format: specimenFormat,
        skipBlobUrl: true,
      });
      if (controller.signal.aborted) return undefined;
      return compiled.buffer;
    } catch (err) {
      if (err instanceof WorkerCancelledError || controller.signal.aborted) {
        return undefined;
      }
      onShowToast?.(
        `見本帳用のフォント埋め込みに失敗したため、代替フォントで出力します: ${formatFontCompileError(err)}`,
        'warning'
      );
      return undefined;
    } finally {
      if (specimenAbortRef.current === controller) {
        specimenAbortRef.current = null;
      }
    }
  };

  const handlePrintSpecimen = async () => {
    setIsSpecimenBusy(true);
    try {
      const fontBuffer = await buildSpecimenBuffer();
      const html = buildTypeSpecimenHtml(exportProject, {
        fontBuffer,
        fontFormat: sfntOutlineFormat,
        sampleText: resolvedSpecimenSampleText || undefined,
        pattern: specimenPattern,
      });
      const ok = await printTypeSpecimenHtml(html);
      if (ok) {
        onShowToast?.('見本帳の印刷プレビュー（PDF出力可）を開きました', 'info');
      } else {
        onShowToast?.('印刷ダイアログの起動に失敗しました。HTMLダウンロードをお試しください', 'warning');
      }
    } catch (err) {
      onShowToast?.(`見本帳の作成に失敗しました: ${formatFontCompileError(err)}`, 'error');
    } finally {
      setIsSpecimenBusy(false);
    }
  };

  const handleDownloadSpecimenHtml = async () => {
    setIsSpecimenBusy(true);
    try {
      const fontBuffer = await buildSpecimenBuffer();
      const filename = downloadTypeSpecimenHtml(exportProject, {
        fontBuffer,
        fontFormat: sfntOutlineFormat,
        sampleText: resolvedSpecimenSampleText || undefined,
        pattern: specimenPattern,
      });
      onShowToast?.(`見本帳HTML (${filename}) をダウンロードしました`, 'success');
    } catch (err) {
      onShowToast?.(`見本帳HTMLの出力に失敗しました: ${formatFontCompileError(err)}`, 'error');
    } finally {
      setIsSpecimenBusy(false);
    }
  };

  // Detect iOS / iPadOS for specialized touch share workflow
  // (isIPadOS covers iPadOS 13+ Safari with a Macintosh user agent;
  // see src/utils/platform.ts)
  const isIPad = isIPadOS();
  const isAppleTouch = isIOSDevice();

  const formatShortLabel =
    format === 'web_kit_zip' ? 'Webフォント一式 (.ZIP)' : `.${format.toUpperCase()}`;

  const primaryActionLabel = isAppleTouch
    ? isIPad
      ? 'iPadの「ファイル」に保存・共有'
      : '「ファイル」に保存・共有'
    : `${formatShortLabel} をダウンロード`;

  const desktopSubtitle =
    format === 'ttf'
      ? 'TrueType (glyf/ttf) 規格準拠のフォントファイルを生成します'
      : format === 'woff2'
        ? 'ブラウザ配信向けにWOFF2形式で高圧縮したWebフォントを生成します'
        : format === 'web_kit_zip'
          ? 'WOFF2・フォールバック・@font-face CSS・確認用HTMLをZIPで書き出します'
          : 'OpenType (CFF) 規格準拠のフォントファイルを生成します';

  return (
    <ModalShell
      title="フォント出力"
      subtitle={
        <>
          <span className="sm:hidden">
            収録文字: {glyphCount}文字 / 倍率: {Math.round(effectiveScale * 100)}%・
            {format === 'web_kit_zip' ? 'ZIP' : format.toUpperCase()}
          </span>
          <span className="hidden sm:inline">{desktopSubtitle}</span>
        </>
      }
      theme={theme}
      themeClasses={themeClasses}
      maxWidth="3xl"
      isFullscreen={isFullscreen}
      onToggleFullscreen={() => setIsFullscreen((prev) => !prev)}
      onClose={onClose}
      ariaLabel="フォント出力・ダウンロード"
      bodyClassName="space-y-3 overscroll-contain"
      footer={
        <div className="space-y-2.5 w-full">
          {isExporting && exportProgress && (
            <div
              className={`p-2.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
              role="status"
              aria-live="polite"
            >
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center justify-between font-mono text-[11px] gap-2">
                  <span className="font-bold truncate">{exportProgress.stage}</span>
                  <span className="shrink-0 tabular-nums">{exportProgress.percent}%</span>
                </div>
                <div className="w-full h-1.5 rounded-sm bg-black/15 dark:bg-white/15 overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 transition-[width] duration-150"
                    style={{ width: `${Math.max(0, Math.min(100, exportProgress.percent))}%` }}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={handleCancelExport}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} text-rose-500`}
              >
                <X className="w-3.5 h-3.5" />
                <span>中断</span>
              </button>
            </div>
          )}
          <ModalFooter
            primaryLabel={
              isExporting
                ? `書き出し中 (${exportProgress?.percent ?? 0}%)...`
                : primaryActionLabel
            }
            primaryIcon={
              isAppleTouch ? (
                <Share2 className="w-4 h-4 shrink-0" />
              ) : (
                <Download className="w-4 h-4 shrink-0" />
              )
            }
            onPrimary={() => handleExport(isAppleTouch ? 'share' : 'download')}
            primaryDisabled={isExporting || !validation.valid}
            onCancel={onClose}
            cancelLabel="閉じる"
            theme={theme}
            themeClasses={themeClasses}
            leftInfo={
              <>
                {onRequestNewProject && (
                  <button
                    type="button"
                    onClick={onRequestNewProject}
                    className={`min-h-[44px] sm:min-h-0 px-3 py-2 rounded-xl text-xs font-bold border flex items-center justify-center space-x-1.5 whitespace-nowrap shrink-0 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                    title="現在のフォント作成を終了し、リセットして新プロジェクトを開きます"
                  >
                    <RotateCcw className={`w-3.5 h-3.5 shrink-0 ${themeClasses.accentText}`} />
                    <span className="whitespace-nowrap">新規作成</span>
                  </button>
                )}
                <span className="hidden sm:block text-[11px] opacity-85 tabular-nums whitespace-nowrap">
                  収録文字:{' '}
                  <strong className={`font-mono tabular-nums font-bold ${themeClasses.accentText}`}>{glyphCount}</strong>
                  {' '}文字 / 倍率:{' '}
                  <strong className={`font-mono tabular-nums font-bold ${themeClasses.accentText}`}>
                    {Math.round(effectiveScale * 100)}%
                  </strong>
                </span>
              </>
            }
          />
        </div>
      }
    >
        {/* Content */}
        <div className="space-y-3">
          {!validation.valid && (
            <ModalAlert
              tone="error"
              title={`書き出し前の検証でエラーが検出されました（${validation.errors.length}件）`}
              items={validation.errors}
              theme={theme}
              collapsible
            />
          )}

          {allWarnings.length > 0 && (
            <ModalAlert
              tone="warning"
              title={`書き出し前の検証で警告が検出されました（${allWarnings.length}件）`}
              items={allWarnings}
              theme={theme}
              collapsible
            />
          )}

          <ReleaseAuditSection
            project={project}
            themeClasses={themeClasses}
            onJumpToGlyph={onSelectGlyph}
            onOpenModal={onOpenAuditModal}
            onCloseExportModal={onClose}
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left Column: Format, Subsetting, Scale & Export Options */}
            <div className="lg:col-span-5 space-y-3">
              <ExportFormatSection
                isLight={isLight}
                themeClasses={themeClasses}
                format={format}
                setFormat={setFormat}
                subsetMode={subsetMode}
                setSubsetMode={setSubsetMode}
                subsetCustomText={subsetCustomText}
                setSubsetCustomText={setSubsetCustomText}
                totalGlyphCount={totalGlyphCount}
                subsetGlyphCount={glyphCount}
                webKitFallbackFormat={webKitFallbackFormat}
                setWebKitFallbackFormat={setWebKitFallbackFormat}
                sizePreset={sizePreset}
                setSizePreset={setSizePreset}
                customScale={customScale}
                setCustomScale={setCustomScale}
                effectiveScale={effectiveScale}
                balanceSideBearings={balanceSideBearings}
                setBalanceSideBearings={setBalanceSideBearings}
                mergeOverlaps={mergeOverlaps}
                setMergeOverlaps={setMergeOverlaps}
                ttfTolerance={ttfTolerance}
                setTtfTolerance={setTtfTolerance}
                includeLegacyKern={includeLegacyKern}
                setIncludeLegacyKern={setIncludeLegacyKern}
              />

              {isPixelProject && (
                <ModalAlert
                  tone="info"
                  title="ピクセルプロジェクトのため、倍率は 1.0 倍、センタリングと重なり結合は無効で書き出します。"
                  theme={theme}
                />
              )}
            </div>

            {/* Right Column: Live Preview, Quality Check & CSS Snippet */}
            <div className="lg:col-span-7 space-y-3">
              {/* Live Render & Size Preview in Modal with Custom Text Input & Presets */}
              {previewError && (
                <ModalAlert tone="error" title="プレビューの生成に失敗しました" theme={theme}>
                  {previewError}
                </ModalAlert>
              )}

              <FontPreviewSection
                isLight={isLight}
                themeClasses={themeClasses}
                previewText={previewText}
                setPreviewText={setPreviewText}
                previewFontSize={previewFontSize}
                setPreviewFontSize={setPreviewFontSize}
                previewFontFamily={previewFontFamily}
                project={exportProject}
              />

              {/* Quality Check Recommendation Banner */}
              {onOpenQualityModal && (
                <div
                  className={`p-3 rounded-xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 sm:gap-3 ${themeClasses.accentBadge}`}
                >
                  <div className="flex items-start space-x-2.5 min-w-0">
                    <ShieldCheck className={`w-4 h-4 sm:w-5 sm:h-5 shrink-0 mt-0.5 ${themeClasses.accentText}`} />
                    <div className="min-w-0">
                      <div className="text-xs font-bold">フォント品質チェック</div>
                      <div className={`text-[11px] leading-relaxed break-words mt-0.5 jp-wrap ${themeClasses.textMuted}`}>
                        出力前に字形の重複・交差やベースライン逸脱を自動検査できます
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenQualityModal();
                    }}
                    className={`w-full sm:w-auto min-h-[40px] sm:min-h-0 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-bold border shrink-0 text-center cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                  >
                    品質を検査
                  </button>
                </div>
              )}

              {/* Simplified UFO v3 (.ufo.zip) Export */}
              <div
                className={`p-3 rounded-xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
              >
                <div className="flex items-start space-x-2.5 min-w-0">
                  <FolderArchive className={`w-4 h-4 sm:w-5 sm:h-5 shrink-0 mt-0.5 ${themeClasses.accentText}`} />
                  <div className="min-w-0">
                    <div className="text-xs font-bold">UFO v3 ソース書き出し (.ufo.zip)</div>
                    <div className={`text-[11px] leading-relaxed mt-0.5 ${themeClasses.textMuted}`}>
                      他ソフト連携・Git差分管理向けの標準ソース形式（再読込も対応）
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isExportingUfo}
                  onClick={async () => {
                    setIsExportingUfo(true);
                    try {
                      const res = await exportProjectToUfoZip(exportProject);
                      downloadBlob(res.blob, res.filename);
                      onShowToast?.(`${res.filename}（${res.glyphCount}字）を書き出しました`, 'success');
                    } catch (err) {
                      const detail = err instanceof Error && err.message ? `: ${err.message}` : '';
                      onShowToast?.(`UFO v3 の書き出しに失敗しました${detail}`, 'error');
                    } finally {
                      setIsExportingUfo(false);
                    }
                  }}
                  className={`w-full sm:w-auto min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-bold border shrink-0 text-center cursor-pointer disabled:opacity-50 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                >
                  {isExportingUfo ? '生成中...' : '.ufo.zip 保存'}
                </button>
              </div>

              {/* Specimen Sheet (PDF Print / HTML) */}
              <div
                className={`p-3 rounded-xl border space-y-2.5 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
              >
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 sm:gap-3">
                  <div className="flex items-start space-x-2.5 min-w-0">
                    <Printer className={`w-4 h-4 sm:w-5 sm:h-5 shrink-0 mt-0.5 ${themeClasses.accentText}`} />
                    <div className="min-w-0">
                      <div className="text-xs font-bold">フォント見本帳（Specimen PDF / HTML）</div>
                      <div className={`text-[11px] leading-relaxed break-words mt-0.5 jp-wrap ${themeClasses.textMuted}`}>
                        収録グリフ一覧とサイズ別組版サンプルをA4印刷用レイアウトで出力します
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 w-full sm:w-auto shrink-0">
                    <button
                      type="button"
                      disabled={isSpecimenBusy}
                      onClick={handlePrintSpecimen}
                      className={`flex-1 sm:flex-initial min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 ${themeClasses.accentBtn}`}
                    >
                      <Printer className="w-3.5 h-3.5 shrink-0" />
                      <span>見本帳 PDF印刷</span>
                    </button>
                    <button
                      type="button"
                      disabled={isSpecimenBusy}
                      onClick={handleDownloadSpecimenHtml}
                      className={`flex-1 sm:flex-initial min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                    >
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                      <span>見本帳 HTML</span>
                    </button>
                  </div>
                </div>

                {/* Specimen Sample Text Pattern Selector */}
                <div className={`pt-2 border-t space-y-2 ${themeClasses.border}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-[11px] font-semibold ${themeClasses.textPrimary}`}>
                      見本帳テキスト
                    </span>
                    <span className={`text-[10px] ${themeClasses.textMuted}`}>
                      {specimenPattern === 'custom'
                        ? '自由入力の文章で見本帳を作成'
                        : SPECIMEN_TEXT_PATTERNS.find((p) => p.id === specimenPattern)?.description}
                    </span>
                  </div>
                  <div
                    className="grid grid-cols-2 sm:grid-cols-4 gap-1.5"
                    role="radiogroup"
                    aria-label="見本帳サンプル文章パターン"
                  >
                    {SPECIMEN_TEXT_PATTERNS.map((preset) => {
                      const active = specimenPattern === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => setSpecimenPattern(preset.id)}
                          className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold transition-colors truncate cursor-pointer ${
                            active
                              ? themeClasses.activeTool
                              : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`
                          }`}
                          title={`${preset.label}: ${preset.text}`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      role="radio"
                      aria-checked={specimenPattern === 'custom'}
                      onClick={() => setSpecimenPattern('custom')}
                      className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold transition-colors truncate cursor-pointer ${
                        specimenPattern === 'custom'
                          ? themeClasses.activeTool
                          : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`
                      }`}
                      title="任意の文章を自由に入力して見本帳に出力します"
                    >
                      任意の文章
                    </button>
                  </div>

                  {specimenPattern === 'custom' ? (
                    <textarea
                      rows={2}
                      value={effectiveSpecimenCustomText}
                      onChange={(e) => {
                        setHasEditedSpecimenCustomText(true);
                        setSpecimenCustomText(e.target.value);
                      }}
                      placeholder="見本帳に表示したい任意の文章を入力..."
                      aria-label="見本帳の任意の文章"
                      className={`w-full px-2.5 py-1.5 rounded-lg border text-xs focus:outline-none leading-relaxed ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                    />
                  ) : (
                    <div
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] leading-relaxed line-clamp-2 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted}`}
                    >
                      {resolvedSpecimenSampleText}
                    </div>
                  )}
                </div>
              </div>

              <TtcExportCard
                project={exportProject}
                themeClasses={themeClasses}
                disabled={isExporting || !validation.valid}
                scaleFactor={effectiveScale}
                mergeOverlaps={isPixelProject ? false : mergeOverlaps}
                balanceSideBearings={isPixelProject ? false : balanceSideBearings}
                ttfTolerance={ttfTolerance}
                includeLegacyKern={includeLegacyKern}
                onShowToast={onShowToast}
              />

              {/* Release Distribution Kit Wizard */}
              <ReleaseKitSection
                project={exportProject}
                themeClasses={themeClasses}
                disabled={isExporting || !validation.valid}
                effectiveScale={effectiveScale}
                mergeOverlaps={isPixelProject ? false : mergeOverlaps}
                balanceSideBearings={isPixelProject ? false : balanceSideBearings}
                ttfTolerance={ttfTolerance}
                includeLegacyKern={includeLegacyKern}
                onShowToast={onShowToast}
              />

              {/* Variable Font & Multi-Axis Master Launcher */}
              {onOpenVariableFontModal && (
                <div
                  className={`p-3 rounded-xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                >
                  <div className="flex items-start space-x-2.5 min-w-0">
                    <Sliders className={`w-4 h-4 sm:w-5 sm:h-5 shrink-0 mt-0.5 ${themeClasses.accentText}`} />
                    <div className="min-w-0">
                      <div className="text-xs font-bold flex items-center gap-1.5 flex-wrap">
                        <span>Variable Font (.ttf) / 複数軸マスター管理</span>
                        {(project.masters?.length ?? 0) > 0 && (
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${themeClasses.accentBadge}`}>
                            {project.masters!.length} マスター
                          </span>
                        )}
                      </div>
                      <div className={`text-[11px] leading-relaxed mt-0.5 ${themeClasses.textMuted}`}>
                        wght / wdth / slnt / opsz 軸の設定・外部マスター登録・gvar/HVAR/STAT バリアブル書き出し
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenVariableFontModal}
                    className={`w-full sm:w-auto min-h-[38px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-bold border shrink-0 text-center cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                  >
                    VF / マスターを開く
                  </button>
                </div>
              )}

              {/* Apple Touch Device Specific Advice */}
              {isAppleTouch && (
                <ModalAlert tone="warning" title={`${isIPad ? 'iPad' : 'iPhone / iPad'}をご利用中`} theme={theme}>
                  下の「{primaryActionLabel}」を押すと、標準の共有メニューから「ファイル」アプリやiCloud Driveに直接保存できます。
                </ModalAlert>
              )}

              <ExportCssSection
                isLight={isLight}
                themeClasses={themeClasses}
                cssSnippet={cssSnippet}
                copiedCss={copiedCss}
                handleCopyCss={handleCopyCss}
              />
            </div>
          </div>
        </div>
    </ModalShell>
  );
};

