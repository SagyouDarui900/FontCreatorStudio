import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FontProject } from '../../types';
import { compileFont, validateFontProject, stripInvalidPixelData } from '../../utils/font';
import { createPreviewFontHandle } from '../../utils/font/previewFontLoader';
import { isEffectivePixelFontProject } from '../../utils/glyphCompletion';
import {
  WorkerCancelledError,
  isWebWorkerSupported,
  runFontWorkerTask,
} from '../../workers/fontWorkerClient';
import {
  buildPreviewProject,
  isEquivalentPreviewProject,
} from '../testpreview/hooks/useTestPreviewState';
import { AozoraWork } from './aozoraTexts';

interface UseMojikumiPreviewFontParams {
  isOpen: boolean;
  project: FontProject;
  fontSource: 'custom' | 'mincho' | 'gothic';
  deferredCustomText: string;
  displayWork: AozoraWork;
  exportScaleFactor?: number;
}

export function useMojikumiPreviewFont({
  isOpen,
  project,
  fontSource,
  deferredCustomText,
  displayWork,
  exportScaleFactor,
}: UseMojikumiPreviewFontParams) {
  const [compiledFontName, setCompiledFontName] = useState<string>('CustomMojikumiFont');
  const [compileError, setCompileError] = useState<string | null>(null);

  const previewFontHandleRef = useRef(createPreviewFontHandle('dynamic-mojikumi-font-face'));
  const compileTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const compileAbortRef = useRef<AbortController | null>(null);
  const compileVersionRef = useRef<number>(0);

  const releaseCompiledFont = useCallback(() => {
    compileAbortRef.current?.abort();
    compileAbortRef.current = null;
    previewFontHandleRef.current.release();
  }, []);

  // Compile only the glyphs the preview text can show (M31), mirroring
  // the test preview's buildPreviewProject / isEquivalentPreviewProject.
  // Keep the previous FontProject reference when the subset is equivalent
  // so edits to glyphs outside the preview text never re-trigger compilation,
  // without calling setState synchronously during render.
  const previewSubsetText = useMemo(
    () =>
      `${deferredCustomText}\n${displayWork.title}\n${displayWork.author}\n${displayWork.headline}\n${displayWork.lead}`,
    [deferredCustomText, displayWork.title, displayWork.author, displayWork.headline, displayWork.lead]
  );
  const stablePreviewRef = useRef<{ text: string; preview: FontProject } | null>(null);
  const previewProject = useMemo(() => {
    const candidate = buildPreviewProject(project, previewSubsetText);
    const prev = stablePreviewRef.current;
    if (
      prev &&
      prev.text === previewSubsetText &&
      isEquivalentPreviewProject(prev.preview, candidate)
    ) {
      return prev.preview;
    }
    stablePreviewRef.current = { text: previewSubsetText, preview: candidate };
    return candidate;
  }, [project, previewSubsetText]);

  const isPixelProject = useMemo(() => isEffectivePixelFontProject(project), [project]);

  // Compile project font for live editorial preview with leak-free FontFace/URL lifecycle.
  // Uses Web Worker when available (with sync fallback) and debounces by 250ms.
  // When the font source is a system font (mincho or gothic), the project font is not
  // used for the preview, so no compile runs and no compile error is shown.
  useEffect(() => {
    if (compileTimerRef.current) {
      clearTimeout(compileTimerRef.current);
      compileTimerRef.current = null;
    }
    if (!isOpen || fontSource !== 'custom') {
      releaseCompiledFont();
      setCompileError(null);
      return;
    }

    let cancelled = false;
    const compileVersion = ++compileVersionRef.current;

    compileTimerRef.current = setTimeout(() => {
      compileTimerRef.current = null;
      compileAbortRef.current?.abort();
      const controller = new AbortController();
      compileAbortRef.current = controller;

      const isCancelled = () =>
        cancelled || controller.signal.aborted || compileVersion !== compileVersionRef.current;

      const handleCompileFailure = (err: unknown, pendingBlobUrl: string | null) => {
        if (pendingBlobUrl) {
          try {
            URL.revokeObjectURL(pendingBlobUrl);
          } catch {}
        }
        if (err instanceof WorkerCancelledError || isCancelled()) {
          return;
        }
        // Remove the previous preview font so a failed compile never leaves
        // stale glyphs on screen, and show the failure instead.
        releaseCompiledFont();
        setCompileError(
          err instanceof Error && err.message
            ? err.message
            : 'フォントの生成中にエラーが発生しました。パスの構造を確認してください。'
        );
      };

      const applyCompiledBlob = (blobUrl: string) => {
        if (isCancelled()) {
          try {
            URL.revokeObjectURL(blobUrl);
          } catch {}
          return;
        }
        setCompileError(null);
        const newFontName = `CustomMojikumiFont_v${compileVersion}_${Date.now()}`;
        void previewFontHandleRef.current
          .loadFromBlobUrl(blobUrl, newFontName, isCancelled, {
            format: 'opentype',
            onApplied: () => {
              setCompiledFontName(newFontName);
            },
          })
          .catch(() => {
            if (!isCancelled()) {
              releaseCompiledFont();
              setCompileError('プレビュー用フォントの読み込みに失敗しました。');
            }
          });
      };

      const resolvedScaleFactor =
        typeof exportScaleFactor === 'number' &&
        Number.isFinite(exportScaleFactor) &&
        exportScaleFactor > 0
          ? exportScaleFactor
          : isPixelProject
            ? 1.0
            : 1.35;
      const compileOptions = {
        scaleFactor: resolvedScaleFactor,
        balanceSideBearings: !isPixelProject,
        mergeOverlaps: !isPixelProject,
        normalizeWinding: true,
      };

      if (isWebWorkerSupported()) {
        void (async () => {
          let pendingBlobUrl: string | null = null;
          try {
            const previewProjectCleaned = stripInvalidPixelData(previewProject).project;
            const validation = validateFontProject(previewProjectCleaned);
            if (!validation.valid) {
              throw new Error(`フォントの検証に失敗しました: ${validation.errors.join(' / ')}`);
            }
            const compiled = await runFontWorkerTask(
              'compilePreview',
              {
                project: previewProjectCleaned,
                options: {
                  ...compileOptions,
                  format: 'otf',
                  skipBlobUrl: true,
                },
              },
              { signal: controller.signal }
            );
            if (isCancelled()) return;
            pendingBlobUrl = URL.createObjectURL(new Blob([compiled.buffer], { type: 'font/otf' }));
            applyCompiledBlob(pendingBlobUrl);
          } catch (err) {
            handleCompileFailure(err, pendingBlobUrl);
          } finally {
            if (compileAbortRef.current === controller) {
              compileAbortRef.current = null;
            }
          }
        })();
      } else {
        let pendingBlobUrl: string | null = null;
        try {
          const previewProjectCleaned = stripInvalidPixelData(previewProject).project;
          const validation = validateFontProject(previewProjectCleaned);
          if (!validation.valid) {
            throw new Error(`フォントの検証に失敗しました: ${validation.errors.join(' / ')}`);
          }
          const { blobUrl } = compileFont(previewProjectCleaned, compileOptions);
          pendingBlobUrl = blobUrl;
          applyCompiledBlob(blobUrl);
        } catch (err) {
          handleCompileFailure(err, pendingBlobUrl);
        } finally {
          if (compileAbortRef.current === controller) {
            compileAbortRef.current = null;
          }
        }
      }
    }, 250);

    return () => {
      cancelled = true;
      if (compileTimerRef.current) {
        clearTimeout(compileTimerRef.current);
        compileTimerRef.current = null;
      }
      compileAbortRef.current?.abort();
      compileAbortRef.current = null;
    };
  }, [isOpen, previewProject, isPixelProject, fontSource, exportScaleFactor, releaseCompiledFont]);

  useEffect(() => {
    return () => {
      releaseCompiledFont();
    };
  }, [releaseCompiledFont]);

  return {
    previewProject,
    compiledFontName,
    compileError,
  };
}
