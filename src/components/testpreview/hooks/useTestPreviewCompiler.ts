import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { FontProject } from '../../../types';
import { compileFont, validateFontProject, stripInvalidPixelData } from '../../../utils/font';
import { createPreviewFontHandle } from '../../../utils/font/previewFontLoader';
import {
  WorkerCancelledError,
  isWebWorkerSupported,
  runFontWorkerTask,
} from '../../../workers/fontWorkerClient';
import { buildPreviewProject, isEquivalentPreviewProject } from './previewProjectUtils';

export interface UseTestPreviewCompilerOptions {
  isOpen: boolean;
  project: FontProject;
  testText: string;
  isPixelProject: boolean;
  autoBalanceMargins: boolean;
  fontScaleMultiplier: number;
}

export function useTestPreviewCompiler({
  isOpen,
  project,
  testText,
  isPixelProject,
  autoBalanceMargins,
  fontScaleMultiplier,
}: UseTestPreviewCompilerOptions) {
  const [fontFamilyName, setFontFamilyName] = useState<string>('CustomTestFont');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const previewFontHandleRef = useRef(createPreviewFontHandle('dynamic-preview-font-face'));
  const fontVersionRef = useRef<number>(0);
  const compileTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const compileAbortRef = useRef<AbortController | null>(null);

  const cleanupActivePreviewFont = useCallback(() => {
    if (compileTimerRef.current) {
      clearTimeout(compileTimerRef.current);
      compileTimerRef.current = null;
    }
    compileAbortRef.current?.abort();
    compileAbortRef.current = null;
    previewFontHandleRef.current.release();
  }, []);

  // Cleanup font resources when modal closes. The compile error and the
  // family name of the removed preview font are reset too (L2), so a
  // stale error from the previous session is not shown until the next
  // compile (250ms debounce) succeeds.
  useEffect(() => {
    if (!isOpen) {
      cleanupActivePreviewFont();
      setErrorMsg(null);
      setFontFamilyName('CustomTestFont');
    }
  }, [isOpen, cleanupActivePreviewFont]);

  // Cleanup font resources on unmount
  useEffect(() => {
    return () => {
      cleanupActivePreviewFont();
    };
  }, [cleanupActivePreviewFont]);

  // Compile only the glyphs the preview text can show. The candidate is
  // rebuilt only when the project or the text changes (L11): it used to
  // be rebuilt on every render, so every slider drag re-scanned the text
  // and the kerning table. The state below still only adopts it when it
  // is not equivalent to the previous one, so the compile effect does
  // not re-run for edits to glyphs outside the preview text.
  const [previewProjectState, setPreviewProjectState] = useState(() => ({
    testText,
    preview: buildPreviewProject(project, testText),
  }));
  const previewProjectCandidate = useMemo(
    () => buildPreviewProject(project, testText),
    [project, testText]
  );
  if (
    previewProjectState.testText !== testText ||
    !isEquivalentPreviewProject(previewProjectState.preview, previewProjectCandidate)
  ) {
    setPreviewProjectState({ testText, preview: previewProjectCandidate });
  }
  const previewProject = previewProjectState.preview;

  // Compile font dynamically in a Web Worker (with sync fallback) and register via FontFace API
  useEffect(() => {
    if (!isOpen) {
      cleanupActivePreviewFont();
      return;
    }

    if (compileTimerRef.current) {
      clearTimeout(compileTimerRef.current);
    }

    const compileVersion = ++fontVersionRef.current;
    // Set when the effect is cleaned up (modal closed or deps changed) so a
    // FontFace load or worker compile that resolves afterwards is discarded
    // instead of leaking its blob URL and style tag.
    let cancelled = false;
    compileTimerRef.current = setTimeout(() => {
      compileTimerRef.current = null;
      compileAbortRef.current?.abort();
      const controller = new AbortController();
      compileAbortRef.current = controller;

      const isCancelled = () =>
        cancelled || controller.signal.aborted || compileVersion !== fontVersionRef.current;

      const handleCompileFailure = (err: unknown, pendingBlobUrl: string | null) => {
        if (pendingBlobUrl) {
          try {
            URL.revokeObjectURL(pendingBlobUrl);
          } catch {}
        }
        if (err instanceof WorkerCancelledError || isCancelled()) {
          return;
        }
        console.error('Error compiling test font:', err);
        cleanupActivePreviewFont();
        setFontFamilyName('CustomTestFont');
        setErrorMsg(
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
        const newFontName = `CustomTestFont_v${compileVersion}_${Date.now()}`;
        void previewFontHandleRef.current
          .loadFromBlobUrl(blobUrl, newFontName, isCancelled, {
            format: 'opentype',
            onApplied: () => {
              setFontFamilyName(newFontName);
              setErrorMsg(null);
            },
          })
          .catch(() => {
            if (!isCancelled()) {
              cleanupActivePreviewFont();
              setFontFamilyName('CustomTestFont');
              setErrorMsg('プレビュー用フォントの読み込みに失敗しました。');
            }
          });
      };

      const compileOptions = {
        scaleFactor: isPixelProject ? 1.0 : fontScaleMultiplier,
        balanceSideBearings: isPixelProject ? false : autoBalanceMargins,
        mergeOverlaps: isPixelProject ? false : true,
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
  }, [isOpen, previewProject, isPixelProject, autoBalanceMargins, fontScaleMultiplier, cleanupActivePreviewFont]);

  return {
    fontFamilyName,
    errorMsg,
  };
}
