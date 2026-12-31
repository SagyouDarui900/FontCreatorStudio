import { useState, useEffect, useRef, useMemo } from 'react';
import { FontProject } from '../../types';
import { exportProjectToUfoZip } from '../../utils/font/ufoIO';
import { downloadBlob } from '../../utils/download';
import {
  compileFont,
  downloadFontArtifact,
  shareOrDownloadFont,
  deliverCompiledFontBlob,
  formatFontCompileError,
  buildTypeSpecimenHtml,
  printTypeSpecimenHtml,
  downloadTypeSpecimenHtml,
  resolveSpecimenSampleText,
  SpecimenTextPatternId,
  ExportOutputFormat,
  FontValidationResult,
  CompileFontOptions,
} from '../../utils/font';
import {
  FontWorkerProgress,
  WorkerCancelledError,
  isWebWorkerSupported,
  runFontWorkerTask,
} from '../../workers/fontWorkerClient';
import { copyTextToClipboard } from '../../utils/clipboard';

export interface UseExportActionsOptions {
  isOpen: boolean;
  exportProject: FontProject;
  format: ExportOutputFormat;
  webKitFallbackFormat: 'otf' | 'ttf';
  exportFilenamePattern: string;
  compileOptions: CompileFontOptions;
  sfntOutlineFormat: 'otf' | 'ttf';
  validation: FontValidationResult;
  previewText: string;
  cssSnippet: string;
  setCompileWarnings: (warnings: string[]) => void;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export function useExportActions({
  isOpen,
  exportProject,
  format,
  webKitFallbackFormat,
  exportFilenamePattern,
  compileOptions,
  sfntOutlineFormat,
  validation,
  previewText,
  cssSnippet,
  setCompileWarnings,
  onShowToast,
}: UseExportActionsOptions) {
  const [isExportingUfo, setIsExportingUfo] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isSpecimenBusy, setIsSpecimenBusy] = useState(false);
  const [exportProgress, setExportProgress] = useState<FontWorkerProgress | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const specimenAbortRef = useRef<AbortController | null>(null);
  const copiedCssTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [copiedCss, setCopiedCss] = useState(false);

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

  useEffect(() => {
    return () => {
      exportAbortRef.current?.abort();
      exportAbortRef.current = null;
      specimenAbortRef.current?.abort();
      specimenAbortRef.current = null;
      if (copiedCssTimerRef.current !== null) {
        clearTimeout(copiedCssTimerRef.current);
        copiedCssTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      exportAbortRef.current?.abort();
      exportAbortRef.current = null;
      setIsExporting(false);
      setExportProgress(null);
    }
  }, [isOpen]);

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
        filenamePattern: exportFilenamePattern,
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

  const handleExportUfo = async () => {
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
  };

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

  return {
    isExporting,
    exportProgress,
    handleExport,
    handleCancelExport,
    isExportingUfo,
    handleExportUfo,
    copiedCss,
    handleCopyCss,
    isSpecimenBusy,
    specimenPattern,
    setSpecimenPattern,
    effectiveSpecimenCustomText,
    resolvedSpecimenSampleText,
    onChangeSpecimenCustomText: (next: string) => {
      setHasEditedSpecimenCustomText(true);
      setSpecimenCustomText(next);
    },
    handlePrintSpecimen,
    handleDownloadSpecimenHtml,
  };
}
