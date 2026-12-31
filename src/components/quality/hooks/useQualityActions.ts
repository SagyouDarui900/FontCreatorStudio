import { useCallback, useEffect, useRef } from 'react';
import { FontProject } from '../../../types';
import { commitChangedGlyphHistory } from '../../../utils/historyHelper';
import { QualityState } from './useQualityState';
import { useQualityScanDiagnostics } from './useQualityScanDiagnostics';
import { useQualityIssueFixActions } from './useQualityIssueFixActions';
import { useQualityBatchOptimizers } from './useQualityBatchOptimizers';
import type { QualityActionsSharedContext } from './qualityActionHelpers';

interface UseQualityActionsProps {
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  onSelectGlyph?: (unicode: number) => void;
  onSelectIvsVariant?: (ivsKey: string | null) => void;
  onClose: () => void;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  commitHistory?: (targetUnicode?: number) => void;
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  onMetricsChanged?: (reason?: 'palt' | 'kerning' | 'advanceWidth') => void;
  state: QualityState;
  /** FontQualityModal の表示状態。未指定の場合は開いているものとして扱う。 */
  isOpen?: boolean;
}

export function useQualityActions({
  project,
  setProject,
  onSelectGlyph,
  onSelectIvsVariant,
  onClose,
  onShowToast,
  commitHistory,
  commitBatchHistory,
  commitAtomicBatch,
  onMetricsChanged,
  state,
  isOpen = true,
}: UseQualityActionsProps) {
  const {
    setBatchProgress,
    report,
    filteredIssues,
    setIsOptimizing,
    setIsEqualizing,
    setIsOptimizingExtrema,
    setIsBatchFixing,
  } = state;

  const notify = useCallback(
    (text: string, type: 'success' | 'info' | 'warning' | 'error' = 'info') => {
      if (onShowToast) {
        onShowToast(text, type);
      }
    },
    [onShowToast]
  );

  // 最新 props / state 参照とタイマー世代管理
  const mountedRef = useRef(true);
  const isOpenRef = useRef(isOpen);
  const projectRef = useRef(project);
  projectRef.current = project;
  const reportRef = useRef(report);
  reportRef.current = report;
  const filteredIssuesRef = useRef(filteredIssues);
  filteredIssuesRef.current = filteredIssues;

  const batchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const batchGenerationRef = useRef(0);
  const batchAbortRef = useRef<AbortController | null>(null);

  const clearPendingBatch = useCallback(() => {
    batchGenerationRef.current++;
    if (batchTimerRef.current) {
      clearTimeout(batchTimerRef.current);
      batchTimerRef.current = null;
    }
    batchAbortRef.current?.abort();
    batchAbortRef.current = null;
    setIsOptimizing(false);
    setIsEqualizing(false);
    setIsOptimizingExtrema(false);
    setIsBatchFixing(false);
    setBatchProgress(null);
  }, [setIsOptimizing, setIsEqualizing, setIsOptimizingExtrema, setIsBatchFixing, setBatchProgress]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (batchTimerRef.current) {
        clearTimeout(batchTimerRef.current);
        batchTimerRef.current = null;
      }
      batchAbortRef.current?.abort();
      batchAbortRef.current = null;
    };
  }, []);

  useEffect(() => {
    isOpenRef.current = isOpen;
    if (!isOpen) {
      batchGenerationRef.current++;
      if (batchTimerRef.current) {
        clearTimeout(batchTimerRef.current);
        batchTimerRef.current = null;
      }
      batchAbortRef.current?.abort();
      batchAbortRef.current = null;
      setIsOptimizing(false);
      setIsEqualizing(false);
      setIsOptimizingExtrema(false);
      setIsBatchFixing(false);
      setBatchProgress(null);
    }
  }, [
    isOpen,
    setIsOptimizing,
    setIsEqualizing,
    setIsOptimizingExtrema,
    setIsBatchFixing,
    setBatchProgress,
  ]);

  const applyChangedGlyphPatch = useCallback(
    (beforeProject: FontProject, afterProject: FontProject) => {
      const beforeGlyphs = beforeProject.glyphs || {};
      const afterGlyphs = afterProject.glyphs || {};
      const glyphPatch: FontProject['glyphs'] = {};
      let hasGlyphChange = false;
      for (const [key, glyph] of Object.entries(afterGlyphs)) {
        const u = Number(key);
        if (Number.isFinite(u) && glyph !== beforeGlyphs[u]) {
          glyphPatch[u] = glyph;
          hasGlyphChange = true;
        }
      }
      const beforeIvs = beforeProject.ivsVariants || {};
      const afterIvs = afterProject.ivsVariants || {};
      const ivsPatch: NonNullable<FontProject['ivsVariants']> = {};
      let hasIvsChange = false;
      for (const [key, variant] of Object.entries(afterIvs)) {
        if (variant !== beforeIvs[key]) {
          ivsPatch[key] = variant;
          hasIvsChange = true;
        }
      }
      if (!hasGlyphChange && !hasIvsChange) return;
      setProject((prev) => ({
        ...prev,
        ...(hasGlyphChange ? { glyphs: { ...prev.glyphs, ...glyphPatch } } : {}),
        ...(hasIvsChange ? { ivsVariants: { ...(prev.ivsVariants || {}), ...ivsPatch } } : {}),
        updatedAt: Date.now(),
      }));
    },
    [setProject]
  );

  const commitBatchGlyphChanges = useCallback(
    (beforeProject: FontProject, afterProject: FontProject, label: string) => {
      const beforeGlyphs = beforeProject.glyphs || {};
      const afterGlyphs = afterProject.glyphs || {};
      const changedUnicodes = Object.keys(afterGlyphs)
        .map(Number)
        .filter((u) => Number.isFinite(u) && afterGlyphs[u] !== beforeGlyphs[u]);
      const beforeIvs = beforeProject.ivsVariants || {};
      const afterIvs = afterProject.ivsVariants || {};
      const changedIvsKeys = Object.keys(afterIvs).filter((k) => afterIvs[k] !== beforeIvs[k]);
      if (changedUnicodes.length === 0 && changedIvsKeys.length === 0) return;
      const ivsArg = changedIvsKeys.length > 0 ? changedIvsKeys : undefined;
      if (commitAtomicBatch) {
        commitAtomicBatch(changedUnicodes, ivsArg, { label });
      } else if (commitBatchHistory) {
        if (ivsArg) {
          commitBatchHistory(changedUnicodes, ivsArg);
        } else {
          commitBatchHistory(changedUnicodes);
        }
      } else {
        commitChangedGlyphHistory(beforeProject, afterProject, (unicode) =>
          commitHistory?.(unicode)
        );
      }
    },
    [commitAtomicBatch, commitBatchHistory, commitHistory]
  );

  const { runScan, cancelPendingScan, runDiagnostics } = useQualityScanDiagnostics({
    isOpen,
    mountedRef,
    isOpenRef,
    projectRef,
    notify,
    state,
  });

  const sharedContext: QualityActionsSharedContext = {
    mountedRef,
    isOpenRef,
    projectRef,
    reportRef,
    filteredIssuesRef,
    batchTimerRef,
    batchGenerationRef,
    batchAbortRef,
    notify,
    applyChangedGlyphPatch,
    commitBatchGlyphChanges,
    runScan,
    commitHistory,
    commitBatchHistory,
    commitAtomicBatch,
    onMetricsChanged,
    state,
  };

  const { handleFixIssue, handleBatchFix } = useQualityIssueFixActions(sharedContext);

  const {
    handleRunNodeOptimization,
    handleOptimizeSingleGlyph,
    handleRunStrokeEqualization,
    handleEqualizeSingleGlyph,
    handleRunExtremaOptimization,
    handleOptimizeSingleGlyphExtrema,
  } = useQualityBatchOptimizers(sharedContext);

  // Jump to character in Canvas
  const handleGoToGlyph = useCallback(
    (unicode: number, ivsKey?: string) => {
      if (ivsKey && onSelectIvsVariant) {
        onSelectIvsVariant(ivsKey);
        onClose();
        return;
      }
      if (onSelectGlyph) {
        onSelectGlyph(unicode);
        onClose();
      }
    },
    [onSelectGlyph, onSelectIvsVariant, onClose]
  );

  return {
    notify,
    runScan,
    cancelPendingScan,
    runDiagnostics,
    handleCancelBatchAction: clearPendingBatch,
    handleFixIssue,
    handleBatchFix,
    handleRunNodeOptimization,
    handleOptimizeSingleGlyph,
    handleRunStrokeEqualization,
    handleEqualizeSingleGlyph,
    handleRunExtremaOptimization,
    handleOptimizeSingleGlyphExtrema,
    handleGoToGlyph,
  };
}
