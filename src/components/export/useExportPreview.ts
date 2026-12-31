import { useState, useEffect, useRef, useCallback } from 'react';
import { FontProject } from '../../types';
import {
  compileFont,
  formatFontCompileError,
  prewarmWebFontExport,
  ExportOutputFormat,
  FontValidationResult,
  CompileFontOptions,
} from '../../utils/font';
import {
  WorkerCancelledError,
  isWebWorkerSupported,
  runFontWorkerTask,
} from '../../workers/fontWorkerClient';
import { createPreviewFontHandle } from '../../utils/font/previewFontLoader';

export interface UseExportPreviewOptions {
  isOpen: boolean;
  format: ExportOutputFormat;
  exportProject: FontProject;
  compileOptions: CompileFontOptions;
  sfntOutlineFormat: 'otf' | 'ttf';
  validation: FontValidationResult;
}

export function useExportPreview({
  isOpen,
  format,
  exportProject,
  compileOptions,
  sfntOutlineFormat,
  validation,
}: UseExportPreviewOptions) {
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
  const previewAbortRef = useRef<AbortController | null>(null);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewVersionRef = useRef(0);
  const [previewFontFamily, setPreviewFontFamily] = useState<string>('ExportPreviewFont');
  const [previewError, setPreviewError] = useState<string | null>(null);

  const cleanupPreviewFont = useCallback(() => {
    previewFontHandleRef.current.release();
  }, []);

  useEffect(() => {
    return () => {
      previewAbortRef.current?.abort();
      previewAbortRef.current = null;
      cleanupPreviewFont();
    };
  }, [cleanupPreviewFont]);

  useEffect(() => {
    if (isOpen) {
      prewarmWebFontExport(format);
    }
  }, [isOpen, format]);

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

  return {
    previewFontFamily,
    previewError,
    compileWarnings,
    setCompileWarnings,
  };
}
