import type { FontProject } from '../../../types';
import type { QualityIssue } from '../../../utils/quality';
import {
  WorkerCancelledError,
  isWebWorkerSupported,
  runFontWorkerTask,
} from '../../../workers/fontWorkerClient';
import {
  collectIssueTargetIds,
  type QualityActionsSharedContext,
} from './qualityActionHelpers';

export type QualityBatchWorkerTaskType =
  | 'qualityBatchOptimizeNodes'
  | 'qualityBatchEqualizeStrokes'
  | 'qualityBatchOptimizeExtrema';

export interface QualityBatchTaskSpec<TOptions, TResult> {
  isRunning: boolean;
  setRunning: (running: boolean) => void;
  preparingStage: string;
  cancelledMessage: string;
  errorLogLabel: string;
  errorMessage: string;
  workerTask: QualityBatchWorkerTaskType;
  options: TOptions;
  resolveTargets: (
    issues: QualityIssue[],
    filteredIssues: QualityIssue[]
  ) =>
    | { targetUnicodes: number[] | undefined; targetIvsKeys: string[] | undefined }
    | { emptyMessage: string };
  runSync: (
    currentProject: FontProject,
    targetUnicodes: number[] | undefined,
    options: TOptions,
    targetIvsKeys: string[] | undefined
  ) => TResult;
  onResult: (currentProject: FontProject, result: TResult) => void;
}

export function resolveScopedBatchTargets(
  scope: string,
  issueScopeValue: string,
  issueType: QualityIssue['type'],
  issueEmptyMessage: string,
  issues: QualityIssue[],
  filteredIssues: QualityIssue[]
):
  | { targetUnicodes: number[] | undefined; targetIvsKeys: string[] | undefined }
  | { emptyMessage: string } {
  if (scope === issueScopeValue) {
    const targets = collectIssueTargetIds(issues, issueType);
    if (targets.targetUnicodes.length === 0 && targets.targetIvsKeys.length === 0) {
      return { emptyMessage: issueEmptyMessage };
    }
    return targets;
  }
  if (scope === 'filtered') {
    const targets = collectIssueTargetIds(filteredIssues);
    if (targets.targetUnicodes.length === 0 && targets.targetIvsKeys.length === 0) {
      return { emptyMessage: '現在表示されている文字がありません' };
    }
    return targets;
  }
  return { targetUnicodes: undefined, targetIvsKeys: undefined };
}

export function executeQualityBatchTask<TOptions, TResult>(
  ctx: Pick<
    QualityActionsSharedContext,
    | 'mountedRef'
    | 'isOpenRef'
    | 'projectRef'
    | 'reportRef'
    | 'filteredIssuesRef'
    | 'batchTimerRef'
    | 'batchGenerationRef'
    | 'batchAbortRef'
    | 'notify'
  > & { setBatchProgress: QualityActionsSharedContext['state']['setBatchProgress'] },
  spec: QualityBatchTaskSpec<TOptions, TResult>
): void {
  const {
    mountedRef,
    isOpenRef,
    projectRef,
    reportRef,
    filteredIssuesRef,
    batchTimerRef,
    batchGenerationRef,
    batchAbortRef,
    notify,
    setBatchProgress,
  } = ctx;

  if (spec.isRunning) return;
  if (batchTimerRef.current) {
    clearTimeout(batchTimerRef.current);
    batchTimerRef.current = null;
  }
  batchAbortRef.current?.abort();
  batchAbortRef.current = null;
  const generation = ++batchGenerationRef.current;
  spec.setRunning(true);
  setBatchProgress(isWebWorkerSupported() ? { percent: 0, stage: spec.preparingStage } : null);

  batchTimerRef.current = setTimeout(() => {
    batchTimerRef.current = null;
    if (!mountedRef.current || !isOpenRef.current || generation !== batchGenerationRef.current) {
      return;
    }

    const currentProject = projectRef.current;
    const activeReport = reportRef.current;
    const activeFiltered = filteredIssuesRef.current;
    const resolved = spec.resolveTargets(activeReport?.issues || [], activeFiltered);
    if ('emptyMessage' in resolved) {
      notify(resolved.emptyMessage, 'info');
      spec.setRunning(false);
      setBatchProgress(null);
      return;
    }
    const { targetUnicodes, targetIvsKeys } = resolved;

    if (isWebWorkerSupported()) {
      const controller = new AbortController();
      batchAbortRef.current = controller;
      void (runFontWorkerTask as (
        task: QualityBatchWorkerTaskType,
        payload: {
          project: FontProject;
          targetUnicodes: number[] | undefined;
          options: TOptions;
          targetIvsKeys: string[] | undefined;
        },
        opts: { signal: AbortSignal; onProgress: (p: { percent: number; stage: string }) => void }
      ) => Promise<TResult>)(
        spec.workerTask,
        {
          project: currentProject,
          targetUnicodes,
          options: spec.options,
          targetIvsKeys,
        },
        {
          signal: controller.signal,
          onProgress: (p) => {
            if (mountedRef.current && generation === batchGenerationRef.current) {
              setBatchProgress(p);
            }
          },
        }
      )
        .then((res) => {
          if (!mountedRef.current || !isOpenRef.current || generation !== batchGenerationRef.current) return;
          spec.onResult(currentProject, res);
        })
        .catch((err) => {
          if (err instanceof WorkerCancelledError) {
            notify(spec.cancelledMessage, 'info');
            return;
          }
          console.error(spec.errorLogLabel, err);
          notify(spec.errorMessage, 'error');
        })
        .finally(() => {
          if (batchAbortRef.current === controller) {
            batchAbortRef.current = null;
          }
          if (mountedRef.current && generation === batchGenerationRef.current) {
            spec.setRunning(false);
            setBatchProgress(null);
          }
        });
      return;
    }

    try {
      const res = spec.runSync(currentProject, targetUnicodes, spec.options, targetIvsKeys);
      spec.onResult(currentProject, res);
    } catch (err) {
      console.error(spec.errorLogLabel, err);
      notify(spec.errorMessage, 'error');
    } finally {
      if (mountedRef.current && generation === batchGenerationRef.current) {
        spec.setRunning(false);
        setBatchProgress(null);
      }
    }
  }, 50);
}
