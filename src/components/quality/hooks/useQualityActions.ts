import { useCallback, useEffect, useRef } from 'react';
import { FontProject } from '../../../types';
import { commitChangedGlyphHistory } from '../../../utils/historyHelper';
import {
  checkFontQuality,
  fixQualityIssue,
  batchFixQualityIssues,
  batchOptimizeProjectNodes,
  batchEqualizeProjectStrokes,
  batchOptimizeProjectExtrema,
  findContourIntersections,
  QualityIssue,
  QualityIssueType,
} from '../../../utils/quality';
import { requestConfirm } from '../../modals/ConfirmDialog';
import { runProjectDiagnostics, DiagnosticScope } from '../../../utils/projectDiagnostics';
import { QualityState } from './useQualityState';
import {
  WorkerCancelledError,
  isWebWorkerSupported,
  runFontWorkerTask,
} from '../../../workers/fontWorkerClient';

interface IntersectionFixTarget {
  char: string;
  unicode: number;
  ivsKey?: string;
  intersectionCount: number;
  contourCount: number;
  nodeCount: number;
}

interface IntersectionFixSummary {
  targets: IntersectionFixTarget[];
  totalIntersections: number;
  totalContours: number;
  totalNodes: number;
}

/**
 * Pre-apply quantities for merge_intersection fixes, computed from the
 * current project without changing any shape: how many intersections,
 * contours and nodes the fix will touch. Locked glyphs and glyphs
 * without contours are left out because fixQualityIssue skips them.
 * Duplicated (target, fix type) pairs are counted once, matching
 * batchFixQualityIssues.
 */
function collectIntersectionFixTargets(
  project: FontProject,
  issues: QualityIssue[]
): IntersectionFixSummary {
  const targets: IntersectionFixTarget[] = [];
  const seen = new Set<string>();
  for (const issue of issues) {
    if (!issue.canAutoFix || issue.autoFixType !== 'merge_intersection') continue;
    const targetId = issue.ivsKey ? `ivs:${issue.ivsKey}` : String(issue.unicode);
    const fixKey = `${targetId}:${issue.autoFixType}`;
    if (seen.has(fixKey)) continue;
    seen.add(fixKey);
    const glyph = issue.ivsKey
      ? project.ivsVariants?.[issue.ivsKey]?.glyph
      : project.glyphs?.[issue.unicode];
    if (!glyph || glyph.locked || !glyph.contours || glyph.contours.length === 0) continue;
    const intersectionCount =
      issue.details?.intersectionCount ?? findContourIntersections(glyph.contours).length;
    if (intersectionCount <= 0) continue;
    targets.push({
      char: issue.char,
      unicode: issue.unicode,
      ...(issue.ivsKey ? { ivsKey: issue.ivsKey } : {}),
      intersectionCount,
      contourCount: glyph.contours.length,
      nodeCount: glyph.contours.reduce((sum, c) => sum + (c.nodes?.length ?? 0), 0),
    });
  }
  return {
    targets,
    totalIntersections: targets.reduce((sum, t) => sum + t.intersectionCount, 0),
    totalContours: targets.reduce((sum, t) => sum + t.contourCount, 0),
    totalNodes: targets.reduce((sum, t) => sum + t.nodeCount, 0),
  };
}

/**
 * Confirmation text for an intersection fix. It states how many
 * intersections will be fixed and that the boolean union may fall back
 * to rasterization, which rounds coordinates to 0.1 units and
 * regenerates nodes (losing the original Bézier handles and node ids).
 * No post-apply shape diff is computed; only pre-apply counts are shown.
 */
function buildIntersectionFixMessage(
  summary: IntersectionFixSummary,
  scope: 'single' | 'batch'
): string {
  const target =
    scope === 'single'
      ? `文字「${summary.targets[0].char}」の交差 ${summary.totalIntersections} 箇所（対象輪郭 ${summary.totalContours} 個、ノード ${summary.totalNodes} 個）`
      : `交差のある ${summary.targets.length} 文字、交差合計 ${summary.totalIntersections} 箇所（対象輪郭合計 ${summary.totalContours} 個、ノード合計 ${summary.totalNodes} 個）`;
  return (
    `${target}を${scope === 'single' ? '修正' : '一括修正'}します。` +
    '修正はブーリアン結合です。結合にはラスター化が使われる場合があり、その場合は座標が 0.1 単位に丸められ、ノードが再生成されるため、元のベジェハンドルとノード ID は失われます。' +
    '元に戻す場合は Undo を使ってください。実行しますか？'
  );
}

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
    setIsScanning,
    setScanProgress,
    setBatchProgress,
    setReport,
    setIsDiagScanning,
    setDiagReport,
    diagScope,
    report,
    filteredIssues,
    optScope,
    optLevel,
    isOptimizing,
    setIsOptimizing,
    setLastOptimizationResult,
    eqScope,
    eqMode,
    eqStrength,
    isEqualizing,
    setIsEqualizing,
    setLastEqualizationResult,
    extScope,
    extSensitivity,
    extAlignAxis,
    isOptimizingExtrema,
    setIsOptimizingExtrema,
    setLastExtremaResult,
    isBatchFixing,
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

  const scanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scanGenerationRef = useRef(0);
  const scanAbortRef = useRef<AbortController | null>(null);
  const diagTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const diagGenerationRef = useRef(0);
  const diagAbortRef = useRef<AbortController | null>(null);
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

  const cancelPendingScan = useCallback(() => {
    scanGenerationRef.current++;
    if (scanTimerRef.current) {
      clearTimeout(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    scanAbortRef.current?.abort();
    scanAbortRef.current = null;
    setIsScanning(false);
    setScanProgress(null);
  }, [setIsScanning, setScanProgress]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (scanTimerRef.current) {
        clearTimeout(scanTimerRef.current);
        scanTimerRef.current = null;
      }
      if (diagTimerRef.current) {
        clearTimeout(diagTimerRef.current);
        diagTimerRef.current = null;
      }
      if (batchTimerRef.current) {
        clearTimeout(batchTimerRef.current);
        batchTimerRef.current = null;
      }
      scanAbortRef.current?.abort();
      scanAbortRef.current = null;
      diagAbortRef.current?.abort();
      diagAbortRef.current = null;
      batchAbortRef.current?.abort();
      batchAbortRef.current = null;
    };
  }, []);

  useEffect(() => {
    isOpenRef.current = isOpen;
    if (!isOpen) {
      scanGenerationRef.current++;
      diagGenerationRef.current++;
      batchGenerationRef.current++;
      if (scanTimerRef.current) {
        clearTimeout(scanTimerRef.current);
        scanTimerRef.current = null;
      }
      if (diagTimerRef.current) {
        clearTimeout(diagTimerRef.current);
        diagTimerRef.current = null;
      }
      if (batchTimerRef.current) {
        clearTimeout(batchTimerRef.current);
        batchTimerRef.current = null;
      }
      scanAbortRef.current?.abort();
      scanAbortRef.current = null;
      diagAbortRef.current?.abort();
      diagAbortRef.current = null;
      batchAbortRef.current?.abort();
      batchAbortRef.current = null;
      setIsScanning(false);
      setScanProgress(null);
      setIsDiagScanning(false);
      setIsOptimizing(false);
      setIsEqualizing(false);
      setIsOptimizingExtrema(false);
      setIsBatchFixing(false);
      setBatchProgress(null);
    }
  }, [
    isOpen,
    setIsScanning,
    setScanProgress,
    setIsDiagScanning,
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

  // Run or refresh quality scan
  const runScan = useCallback(
    (targetProject?: FontProject) => {
      if (!isOpenRef.current) return;
      if (scanTimerRef.current) {
        clearTimeout(scanTimerRef.current);
        scanTimerRef.current = null;
      }
      scanAbortRef.current?.abort();
      scanAbortRef.current = null;
      const generation = ++scanGenerationRef.current;
      setIsScanning(true);
      setScanProgress(isWebWorkerSupported() ? { percent: 0, stage: '品質チェックを準備中...' } : null);
      const proj = targetProject || projectRef.current;
      scanTimerRef.current = setTimeout(() => {
        scanTimerRef.current = null;
        if (!mountedRef.current || !isOpenRef.current) return;
        if (generation !== scanGenerationRef.current) return;

        if (isWebWorkerSupported()) {
          const controller = new AbortController();
          scanAbortRef.current = controller;
          void runFontWorkerTask(
            'qualityCheck',
            { project: proj },
            {
              signal: controller.signal,
              onProgress: (p) => {
                if (mountedRef.current && isOpenRef.current && generation === scanGenerationRef.current) {
                  setScanProgress(p);
                }
              },
            }
          )
            .then((rep) => {
              if (!mountedRef.current || !isOpenRef.current || generation !== scanGenerationRef.current) {
                return;
              }
              setReport(rep);
            })
            .catch((err) => {
              if (err instanceof WorkerCancelledError) return;
              console.error('Quality scan worker error:', err);
              if (mountedRef.current && isOpenRef.current && generation === scanGenerationRef.current) {
                try {
                  setReport(checkFontQuality(proj));
                } catch {
                  notify('品質チェックの実行中にエラーが発生しました', 'error');
                }
              }
            })
            .finally(() => {
              if (scanAbortRef.current === controller) {
                scanAbortRef.current = null;
              }
              if (mountedRef.current && generation === scanGenerationRef.current) {
                setIsScanning(false);
                setScanProgress(null);
              }
            });
          return;
        }

        const rep = checkFontQuality(proj);
        setReport(rep);
        setIsScanning(false);
      }, 50);
    },
    [notify, setIsScanning, setScanProgress, setReport]
  );

  // Run project diagnostics
  const runDiagnostics = useCallback(
    (scope?: DiagnosticScope, targetProject?: FontProject) => {
      if (!isOpenRef.current) return;
      if (diagTimerRef.current) {
        clearTimeout(diagTimerRef.current);
        diagTimerRef.current = null;
      }
      diagAbortRef.current?.abort();
      diagAbortRef.current = null;
      const generation = ++diagGenerationRef.current;
      setIsDiagScanning(true);
      const targetScope = scope || diagScope;
      const proj = targetProject || projectRef.current;
      diagTimerRef.current = setTimeout(() => {
        diagTimerRef.current = null;
        if (!mountedRef.current || !isOpenRef.current) return;
        if (generation !== diagGenerationRef.current) return;

        if (isWebWorkerSupported()) {
          const controller = new AbortController();
          diagAbortRef.current = controller;
          void runFontWorkerTask(
            'projectDiagnostics',
            {
              project: proj,
              scope: targetScope,
              includeCompletedInItems: true,
            },
            { signal: controller.signal }
          )
            .then((rep) => {
              if (!mountedRef.current || !isOpenRef.current || generation !== diagGenerationRef.current) {
                return;
              }
              setDiagReport(rep);
            })
            .catch((err) => {
              if (err instanceof WorkerCancelledError) return;
              console.error('Project diagnostics worker error:', err);
              if (mountedRef.current && isOpenRef.current && generation === diagGenerationRef.current) {
                try {
                  setDiagReport(
                    runProjectDiagnostics(proj, {
                      scope: targetScope,
                      includeCompletedInItems: true,
                    })
                  );
                } catch {
                  notify('診断の実行中にエラーが発生しました', 'error');
                }
              }
            })
            .finally(() => {
              if (diagAbortRef.current === controller) {
                diagAbortRef.current = null;
              }
              if (mountedRef.current && generation === diagGenerationRef.current) {
                setIsDiagScanning(false);
              }
            });
          return;
        }

        const rep = runProjectDiagnostics(proj, {
          scope: targetScope,
          includeCompletedInItems: true,
        });
        setDiagReport(rep);
        setIsDiagScanning(false);
      }, 40);
    },
    [diagScope, notify, setIsDiagScanning, setDiagReport]
  );

  const buildSkipNote = (lockedCount?: number, pixelCount?: number): string => {
    const parts: string[] = [];
    if (lockedCount && lockedCount > 0) parts.push(`ロック保護 ${lockedCount}件除外`);
    if (pixelCount && pixelCount > 0) parts.push(`ドット専用 ${pixelCount}件対象外`);
    return parts.length > 0 ? `（${parts.join('・')}）` : '';
  };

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
    [applyChangedGlyphPatch, commitAtomicBatch, commitBatchHistory, commitHistory, onMetricsChanged, notify, runScan]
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
      isBatchFixing,
      setIsBatchFixing,
      setBatchProgress,
      commitBatchGlyphChanges,
      onMetricsChanged,
      notify,
      runScan,
    ]
  );

  // Node Optimization
  const handleRunNodeOptimization = useCallback(() => {
    if (isOptimizing) return;
    if (batchTimerRef.current) {
      clearTimeout(batchTimerRef.current);
      batchTimerRef.current = null;
    }
    batchAbortRef.current?.abort();
    batchAbortRef.current = null;
    const generation = ++batchGenerationRef.current;
    setIsOptimizing(true);
    setBatchProgress(isWebWorkerSupported() ? { percent: 0, stage: 'ノード最適化を準備中...' } : null);

    batchTimerRef.current = setTimeout(() => {
      batchTimerRef.current = null;
      if (!mountedRef.current || !isOpenRef.current || generation !== batchGenerationRef.current) {
        return;
      }

      const currentProject = projectRef.current;
      const activeReport = reportRef.current;
      const activeFiltered = filteredIssuesRef.current;
      let targetUnicodes: number[] | undefined = undefined;
      let targetIvsKeys: string[] | undefined = undefined;
      if (optScope === 'excessive') {
        const excIssues = (activeReport?.issues || []).filter((i) => i.type === 'excessive_nodes');
        targetUnicodes = Array.from(new Set(excIssues.filter((i) => !i.ivsKey).map((i) => i.unicode)));
        targetIvsKeys = Array.from(new Set(excIssues.filter((i) => i.ivsKey).map((i) => i.ivsKey!)));
        if (targetUnicodes.length === 0 && targetIvsKeys.length === 0) {
          notify('過剰ノードとして指摘された文字はありません', 'info');
          setIsOptimizing(false);
          setBatchProgress(null);
          return;
        }
      } else if (optScope === 'filtered') {
        targetUnicodes = Array.from(new Set(activeFiltered.filter((i) => !i.ivsKey).map((i) => i.unicode)));
        targetIvsKeys = Array.from(new Set(activeFiltered.filter((i) => i.ivsKey).map((i) => i.ivsKey!)));
        if (targetUnicodes.length === 0 && targetIvsKeys.length === 0) {
          notify('現在表示されている文字がありません', 'info');
          setIsOptimizing(false);
          setBatchProgress(null);
          return;
        }
      }

      const applyNodeOptResult = (res: ReturnType<typeof batchOptimizeProjectNodes>) => {
        setLastOptimizationResult(res);
        const skipNote = buildSkipNote(res.lockedSkippedCount, res.pixelSkippedCount);

        if (res.totalReducedNodes > 0) {
          commitBatchGlyphChanges(currentProject, res.updatedProject, 'quality-node-optimize');
          applyChangedGlyphPatch(currentProject, res.updatedProject);
          onMetricsChanged?.('palt');
          notify(
            `${res.optimizedGlyphsCount} 文字の直線冗長ノード ${res.totalReducedNodes} 個を間引き、パスを滑らかに最適化しました（削減率: ${res.reductionPercentage}%）${skipNote}`,
            'success'
          );
          runScan(res.updatedProject);
        } else {
          notify(
            `直線上の冗長ノードは見つかりませんでした（すでに最適化されています）${skipNote}`,
            'info'
          );
        }
      };

      const optOptions = {
        level: optLevel,
        preserveSharpCorners: true,
        maxBboxDeviation: 1.5,
      };

      if (isWebWorkerSupported()) {
        const controller = new AbortController();
        batchAbortRef.current = controller;
        void runFontWorkerTask(
          'qualityBatchOptimizeNodes',
          {
            project: currentProject,
            targetUnicodes,
            options: optOptions,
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
            applyNodeOptResult(res);
          })
          .catch((err) => {
            if (err instanceof WorkerCancelledError) {
              notify('ノード最適化処理を中断しました', 'info');
              return;
            }
            console.error('Node optimization error:', err);
            notify('ノード最適化処理中にエラーが発生しました', 'error');
          })
          .finally(() => {
            if (batchAbortRef.current === controller) {
              batchAbortRef.current = null;
            }
            if (mountedRef.current && generation === batchGenerationRef.current) {
              setIsOptimizing(false);
              setBatchProgress(null);
            }
          });
        return;
      }

      try {
        const res = batchOptimizeProjectNodes(
          currentProject,
          targetUnicodes,
          optOptions,
          targetIvsKeys
        );
        applyNodeOptResult(res);
      } catch (err) {
        console.error('Node optimization error:', err);
        notify('ノード最適化処理中にエラーが発生しました', 'error');
      } finally {
        if (mountedRef.current && generation === batchGenerationRef.current) {
          setIsOptimizing(false);
          setBatchProgress(null);
        }
      }
    }, 50);
  }, [
    isOptimizing,
    setIsOptimizing,
    setBatchProgress,
    optScope,
    optLevel,
    setLastOptimizationResult,
    applyChangedGlyphPatch,
    commitBatchGlyphChanges,
    onMetricsChanged,
    notify,
    runScan,
  ]);

  // Single glyph node optimization
  const handleOptimizeSingleGlyph = useCallback(
    (unicode: number, char: string) => {
      const currentProject = projectRef.current;
      const res = batchOptimizeProjectNodes(currentProject, [unicode], {
        level: optLevel,
        preserveSharpCorners: true,
        maxBboxDeviation: 1.5,
      });

      if (res.lockedSkippedCount && res.lockedSkippedCount > 0) {
        notify(`文字「${char}」はロック保護されているため変更できません`, 'warning');
        return;
      }
      if (res.pixelSkippedCount && res.pixelSkippedCount > 0) {
        notify(`文字「${char}」はドット専用グリフのため対象外です`, 'warning');
        return;
      }

      if (res.totalReducedNodes > 0) {
        if (commitHistory) commitHistory(unicode);
        applyChangedGlyphPatch(currentProject, res.updatedProject);
        onMetricsChanged?.('palt');
        notify(
          `文字「${char}」の直線冗長ノード ${res.totalReducedNodes} 個を間引き、パスを滑らかに最適化しました`,
          'success'
        );
        runScan(res.updatedProject);
      } else {
        notify(`文字「${char}」には直線上の冗長ノードは見つかりませんでした`, 'info');
      }
    },
    [applyChangedGlyphPatch, commitHistory, optLevel, onMetricsChanged, notify, runScan]
  );

  // Stroke Equalization
  const handleRunStrokeEqualization = useCallback(() => {
    if (isEqualizing) return;
    if (batchTimerRef.current) {
      clearTimeout(batchTimerRef.current);
      batchTimerRef.current = null;
    }
    batchAbortRef.current?.abort();
    batchAbortRef.current = null;
    const generation = ++batchGenerationRef.current;
    setIsEqualizing(true);
    setBatchProgress(isWebWorkerSupported() ? { percent: 0, stage: 'ストローク均一化を準備中...' } : null);

    batchTimerRef.current = setTimeout(() => {
      batchTimerRef.current = null;
      if (!mountedRef.current || !isOpenRef.current || generation !== batchGenerationRef.current) {
        return;
      }

      const currentProject = projectRef.current;
      const activeReport = reportRef.current;
      const activeFiltered = filteredIssuesRef.current;
      let targetUnicodes: number[] | undefined = undefined;
      let targetIvsKeys: string[] | undefined = undefined;
      if (eqScope === 'uneven') {
        const unevenIssues = (activeReport?.issues || []).filter((i) => i.type === 'uneven_stroke');
        targetUnicodes = Array.from(new Set(unevenIssues.filter((i) => !i.ivsKey).map((i) => i.unicode)));
        targetIvsKeys = Array.from(new Set(unevenIssues.filter((i) => i.ivsKey).map((i) => i.ivsKey!)));
        if (targetUnicodes.length === 0 && targetIvsKeys.length === 0) {
          notify('線幅の不均一として指摘された文字はありません', 'info');
          setIsEqualizing(false);
          setBatchProgress(null);
          return;
        }
      } else if (eqScope === 'filtered') {
        targetUnicodes = Array.from(new Set(activeFiltered.filter((i) => !i.ivsKey).map((i) => i.unicode)));
        targetIvsKeys = Array.from(new Set(activeFiltered.filter((i) => i.ivsKey).map((i) => i.ivsKey!)));
        if (targetUnicodes.length === 0 && targetIvsKeys.length === 0) {
          notify('現在表示されている文字がありません', 'info');
          setIsEqualizing(false);
          setBatchProgress(null);
          return;
        }
      }

      const applyEqResult = (res: ReturnType<typeof batchEqualizeProjectStrokes>) => {
        setLastEqualizationResult(res);
        const skipNote = buildSkipNote(res.lockedSkippedCount, res.pixelSkippedCount);

        if (res.equalizedGlyphsCount > 0) {
          commitBatchGlyphChanges(currentProject, res.updatedProject, 'quality-stroke-equalize');
          applyChangedGlyphPatch(currentProject, res.updatedProject);
          onMetricsChanged?.('palt');
          notify(
            `${res.equalizedGlyphsCount} 文字のストローク線幅を均一化しました (細線補強: ${res.totalThinFixed}箇所, 太線調整: ${res.totalThickFixed}箇所)${skipNote}`,
            'success'
          );
          runScan(res.updatedProject);
        } else {
          notify(`線幅の調整対象は見つかりませんでした（すでに均一です）${skipNote}`, 'info');
        }
      };

      const eqOptions = {
        mode: eqMode,
        strength: eqStrength,
        preserveSharpCorners: true,
      };

      if (isWebWorkerSupported()) {
        const controller = new AbortController();
        batchAbortRef.current = controller;
        void runFontWorkerTask(
          'qualityBatchEqualizeStrokes',
          {
            project: currentProject,
            targetUnicodes,
            options: eqOptions,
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
            applyEqResult(res);
          })
          .catch((err) => {
            if (err instanceof WorkerCancelledError) {
              notify('ストローク均一化処理を中断しました', 'info');
              return;
            }
            console.error('Stroke equalization error:', err);
            notify('ストローク均一化処理中にエラーが発生しました', 'error');
          })
          .finally(() => {
            if (batchAbortRef.current === controller) {
              batchAbortRef.current = null;
            }
            if (mountedRef.current && generation === batchGenerationRef.current) {
              setIsEqualizing(false);
              setBatchProgress(null);
            }
          });
        return;
      }

      try {
        const res = batchEqualizeProjectStrokes(
          currentProject,
          targetUnicodes,
          eqOptions,
          targetIvsKeys
        );
        applyEqResult(res);
      } catch (err) {
        console.error('Stroke equalization error:', err);
        notify('ストローク均一化処理中にエラーが発生しました', 'error');
      } finally {
        if (mountedRef.current && generation === batchGenerationRef.current) {
          setIsEqualizing(false);
          setBatchProgress(null);
        }
      }
    }, 50);
  }, [
    isEqualizing,
    setIsEqualizing,
    setBatchProgress,
    eqScope,
    eqMode,
    eqStrength,
    setLastEqualizationResult,
    applyChangedGlyphPatch,
    commitBatchGlyphChanges,
    onMetricsChanged,
    notify,
    runScan,
  ]);

  // Single glyph stroke equalization
  const handleEqualizeSingleGlyph = useCallback(
    (unicode: number, char: string) => {
      const currentProject = projectRef.current;
      const res = batchEqualizeProjectStrokes(currentProject, [unicode], {
        mode: eqMode,
        strength: eqStrength,
        preserveSharpCorners: true,
      });

      if (res.lockedSkippedCount && res.lockedSkippedCount > 0) {
        notify(`文字「${char}」はロック保護されているため変更できません`, 'warning');
        return;
      }
      if (res.pixelSkippedCount && res.pixelSkippedCount > 0) {
        notify(`文字「${char}」はドット専用グリフのため対象外です`, 'warning');
        return;
      }

      if (res.equalizedGlyphsCount > 0) {
        if (commitHistory) commitHistory(unicode);
        applyChangedGlyphPatch(currentProject, res.updatedProject);
        onMetricsChanged?.('palt');
        notify(
          `文字「${char}」のストローク線幅を均一化しました (補強: ${res.totalThinFixed}箇所, 調整: ${res.totalThickFixed}箇所)`,
          'success'
        );
        runScan(res.updatedProject);
      } else {
        notify(`文字「${char}」の線幅はすでにバランスが取れています`, 'info');
      }
    },
    [applyChangedGlyphPatch, commitHistory, eqMode, eqStrength, onMetricsChanged, notify, runScan]
  );

  // Extrema Optimization
  const handleRunExtremaOptimization = useCallback(() => {
    if (isOptimizingExtrema) return;
    if (batchTimerRef.current) {
      clearTimeout(batchTimerRef.current);
      batchTimerRef.current = null;
    }
    batchAbortRef.current?.abort();
    batchAbortRef.current = null;
    const generation = ++batchGenerationRef.current;
    setIsOptimizingExtrema(true);
    setBatchProgress(isWebWorkerSupported() ? { percent: 0, stage: '極点最適化を準備中...' } : null);

    batchTimerRef.current = setTimeout(() => {
      batchTimerRef.current = null;
      if (!mountedRef.current || !isOpenRef.current || generation !== batchGenerationRef.current) {
        return;
      }

      const currentProject = projectRef.current;
      const activeReport = reportRef.current;
      const activeFiltered = filteredIssuesRef.current;
      let targetUnicodes: number[] | undefined = undefined;
      let targetIvsKeys: string[] | undefined = undefined;
      if (extScope === 'missing') {
        const missingIssues = (activeReport?.issues || []).filter((i) => i.type === 'missing_extrema');
        targetUnicodes = Array.from(new Set(missingIssues.filter((i) => !i.ivsKey).map((i) => i.unicode)));
        targetIvsKeys = Array.from(new Set(missingIssues.filter((i) => i.ivsKey).map((i) => i.ivsKey!)));
        if (targetUnicodes.length === 0 && targetIvsKeys.length === 0) {
          notify('極点ノードの不足として指摘された文字はありません', 'info');
          setIsOptimizingExtrema(false);
          setBatchProgress(null);
          return;
        }
      } else if (extScope === 'filtered') {
        targetUnicodes = Array.from(new Set(activeFiltered.filter((i) => !i.ivsKey).map((i) => i.unicode)));
        targetIvsKeys = Array.from(new Set(activeFiltered.filter((i) => i.ivsKey).map((i) => i.ivsKey!)));
        if (targetUnicodes.length === 0 && targetIvsKeys.length === 0) {
          notify('現在表示されている文字がありません', 'info');
          setIsOptimizingExtrema(false);
          setBatchProgress(null);
          return;
        }
      }

      const applyExtResult = (res: ReturnType<typeof batchOptimizeProjectExtrema>) => {
        setLastExtremaResult(res);
        const skipNote = buildSkipNote(res.lockedSkippedCount, res.pixelSkippedCount);

        if (res.optimizedGlyphsCount > 0) {
          commitBatchGlyphChanges(currentProject, res.updatedProject, 'quality-extrema-optimize');
          applyChangedGlyphPatch(currentProject, res.updatedProject);
          onMetricsChanged?.('palt');
          notify(
            `${res.optimizedGlyphsCount} 文字のベジェ曲線極点に合計 ${res.totalNodesAdded} 個のノードを追加・最適化しました${skipNote}`,
            'success'
          );
          runScan(res.updatedProject);
        } else {
          notify(
            `極点ノードの追加対象は見つかりませんでした（すでに最適化されています）${skipNote}`,
            'info'
          );
        }
      };

      const minDist = extSensitivity === 'strict' ? 8 : extSensitivity === 'fine' ? 3 : 5;
      const extOptions = {
        alignHandlesToAxis: extAlignAxis,
        minDistanceThreshold: minDist,
        minParameterThreshold: 0.03,
      };

      if (isWebWorkerSupported()) {
        const controller = new AbortController();
        batchAbortRef.current = controller;
        void runFontWorkerTask(
          'qualityBatchOptimizeExtrema',
          {
            project: currentProject,
            targetUnicodes,
            options: extOptions,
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
            applyExtResult(res);
          })
          .catch((err) => {
            if (err instanceof WorkerCancelledError) {
              notify('極点最適化処理を中断しました', 'info');
              return;
            }
            console.error('Extrema optimization error:', err);
            notify('極点最適化処理中にエラーが発生しました', 'error');
          })
          .finally(() => {
            if (batchAbortRef.current === controller) {
              batchAbortRef.current = null;
            }
            if (mountedRef.current && generation === batchGenerationRef.current) {
              setIsOptimizingExtrema(false);
              setBatchProgress(null);
            }
          });
        return;
      }

      try {
        const res = batchOptimizeProjectExtrema(
          currentProject,
          targetUnicodes,
          extOptions,
          targetIvsKeys
        );
        applyExtResult(res);
      } catch (err) {
        console.error('Extrema optimization error:', err);
        notify('極点最適化処理中にエラーが発生しました', 'error');
      } finally {
        if (mountedRef.current && generation === batchGenerationRef.current) {
          setIsOptimizingExtrema(false);
          setBatchProgress(null);
        }
      }
    }, 50);
  }, [
    isOptimizingExtrema,
    setIsOptimizingExtrema,
    setBatchProgress,
    extScope,
    extSensitivity,
    extAlignAxis,
    setLastExtremaResult,
    applyChangedGlyphPatch,
    commitBatchGlyphChanges,
    onMetricsChanged,
    notify,
    runScan,
  ]);

  // Single glyph extrema optimization
  const handleOptimizeSingleGlyphExtrema = useCallback(
    (unicode: number, char: string) => {
      const currentProject = projectRef.current;
      const minDist = extSensitivity === 'strict' ? 8 : extSensitivity === 'fine' ? 3 : 5;
      const res = batchOptimizeProjectExtrema(currentProject, [unicode], {
        alignHandlesToAxis: extAlignAxis,
        minDistanceThreshold: minDist,
        minParameterThreshold: 0.03,
      });

      if (res.lockedSkippedCount && res.lockedSkippedCount > 0) {
        notify(`文字「${char}」はロック保護されているため変更できません`, 'warning');
        return;
      }
      if (res.pixelSkippedCount && res.pixelSkippedCount > 0) {
        notify(`文字「${char}」はドット専用グリフのため対象外です`, 'warning');
        return;
      }

      if (res.optimizedGlyphsCount > 0) {
        if (commitHistory) commitHistory(unicode);
        applyChangedGlyphPatch(currentProject, res.updatedProject);
        onMetricsChanged?.('palt');
        notify(
          `文字「${char}」のベジェ曲線極点にノードを ${res.totalNodesAdded} 箇所追加・最適化しました`,
          'success'
        );
        runScan(res.updatedProject);
      } else {
        notify(`文字「${char}」の極点ノードはすでに最適化されています`, 'info');
      }
    },
    [applyChangedGlyphPatch, commitHistory, extSensitivity, extAlignAxis, onMetricsChanged, notify, runScan]
  );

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
