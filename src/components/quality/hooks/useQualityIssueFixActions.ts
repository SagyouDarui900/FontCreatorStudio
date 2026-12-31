import { useCallback } from 'react';
import {
  fixQualityIssue,
  batchFixQualityIssues,
  QualityIssue,
  QualityIssueType,
} from '../../../utils/quality';
import { requestConfirm } from '../../modals/ConfirmDialog';
import {
  WorkerCancelledError,
  isWebWorkerSupported,
  runFontWorkerTask,
} from '../../../workers/fontWorkerClient';
import {
  buildIntersectionFixMessage,
  buildSkipNote,
  collectIntersectionFixTargets,
  type QualityActionsSharedContext,
} from './qualityActionHelpers';

export function useQualityIssueFixActions({
  mountedRef,
  isOpenRef,
  projectRef,
  reportRef,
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
}: QualityActionsSharedContext) {
  const { isBatchFixing, setIsBatchFixing, setBatchProgress } = state;

  // Single Fix
  const handleFixIssue = useCallback(
    async (issue: QualityIssue) => {
      const initialProject = projectRef.current;
      // Intersection fixes run a boolean union that may fall back to
      // rasterization (irreversible: coordinates rounded, nodes
      // regenerated). Show what will change and confirm first.
      if (issue.autoFixType === 'merge_intersection') {
        const summary = collectIntersectionFixTargets(initialProject, [issue]);
        if (summary.targets.length > 0) {
          const ok = await requestConfirm(buildIntersectionFixMessage(summary, 'single'), {
            confirmLabel: '修正する',
          });
          if (!ok) {
            notify('交差の修正をキャンセルしました', 'info');
            return;
          }
        }
      }
      const currentProject = projectRef.current;
      const res = fixQualityIssue(currentProject, issue);
      if (res.success) {
        if (res.updatedProject !== currentProject) {
          if (issue.ivsKey) {
            if (commitAtomicBatch) {
              commitAtomicBatch([], [issue.ivsKey], { label: 'quality-fix-ivs' });
            } else if (commitBatchHistory) {
              commitBatchHistory([], [issue.ivsKey]);
            }
          } else if (commitHistory) {
            commitHistory(issue.unicode);
          }
          applyChangedGlyphPatch(currentProject, res.updatedProject);
          onMetricsChanged?.('palt');
          runScan(res.updatedProject);
        }
        notify(res.message, 'success');
      } else {
        notify(res.message, res.lockedSkipped || res.pixelSkipped ? 'warning' : 'error');
      }
    },
    [
      applyChangedGlyphPatch,
      commitAtomicBatch,
      commitBatchHistory,
      commitHistory,
      onMetricsChanged,
      notify,
      projectRef,
      runScan,
    ]
  );

  // Batch Fix by Type
  const handleBatchFix = useCallback(
    async (type?: QualityIssueType) => {
      if (isBatchFixing) return;
      const activeReport = reportRef.current;
      if (!activeReport) return;
      const initialProject = projectRef.current;
      // A batch fix includes intersection fixes when it covers all
      // types or the path_intersection category. Confirm the
      // intersection part before applying anything.
      if (!type || type === 'path_intersection') {
        const summary = collectIntersectionFixTargets(initialProject, activeReport.issues);
        if (summary.targets.length > 0) {
          const ok = await requestConfirm(buildIntersectionFixMessage(summary, 'batch'), {
            confirmLabel: '一括修正する',
          });
          if (!ok) {
            notify('交差の一括修正をキャンセルしました', 'info');
            return;
          }
        }
      }
      const currentProject = projectRef.current;
      const latestIssues = reportRef.current?.issues ?? activeReport.issues;

      const applyBatchFixResult = (res: ReturnType<typeof batchFixQualityIssues>) => {
        const skipNote = buildSkipNote(res.lockedSkippedCount, res.pixelSkippedCount);
        if (res.fixedCount > 0) {
          commitBatchGlyphChanges(
            currentProject,
            res.updatedProject,
            `quality-batch-fix-${type || 'all'}`
          );
          applyChangedGlyphPatch(currentProject, res.updatedProject);
          onMetricsChanged?.('palt');
          notify(`${res.fixedCount} 件の問題を一括修正しました${skipNote}`, 'success');
          runScan(res.updatedProject);
        } else {
          notify(
            `自動修正可能な対象がありませんでした${skipNote}`,
            res.lockedSkippedCount > 0 || res.pixelSkippedCount > 0 ? 'warning' : 'info'
          );
        }
      };

      if (isWebWorkerSupported()) {
        if (batchTimerRef.current) {
          clearTimeout(batchTimerRef.current);
          batchTimerRef.current = null;
        }
        batchAbortRef.current?.abort();
        const controller = new AbortController();
        batchAbortRef.current = controller;
        const generation = ++batchGenerationRef.current;
        setIsBatchFixing(true);
        setBatchProgress({ percent: 0, stage: '品質問題を自動修正中...' });

        try {
          const res = await runFontWorkerTask(
            'qualityBatchFix',
            {
              project: currentProject,
              issues: latestIssues,
              type,
            },
            {
              signal: controller.signal,
              onProgress: (p) => {
                if (mountedRef.current && generation === batchGenerationRef.current) {
                  setBatchProgress(p);
                }
              },
            }
          );
          if (!mountedRef.current || !isOpenRef.current || generation !== batchGenerationRef.current) {
            return;
          }
          applyBatchFixResult(res);
        } catch (err) {
          if (err instanceof WorkerCancelledError) {
            notify('一括自動修正を中断しました', 'info');
            return;
          }
          console.error('Batch quality fix error:', err);
          notify('一括自動修正中にエラーが発生しました', 'error');
        } finally {
          if (batchAbortRef.current === controller) {
            batchAbortRef.current = null;
          }
          if (mountedRef.current && generation === batchGenerationRef.current) {
            setIsBatchFixing(false);
            setBatchProgress(null);
          }
        }
        return;
      }

      const res = batchFixQualityIssues(currentProject, latestIssues, type);
      applyBatchFixResult(res);
    },
    [
      applyChangedGlyphPatch,
      batchAbortRef,
      batchGenerationRef,
      batchTimerRef,
      commitBatchGlyphChanges,
      isBatchFixing,
      isOpenRef,
      mountedRef,
      notify,
      onMetricsChanged,
      projectRef,
      reportRef,
      runScan,
      setBatchProgress,
      setIsBatchFixing,
    ]
  );

  return {
    handleFixIssue,
    handleBatchFix,
  };
}
