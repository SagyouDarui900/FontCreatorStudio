import { useCallback } from 'react';
import {
  batchOptimizeProjectNodes,
  batchEqualizeProjectStrokes,
  batchOptimizeProjectExtrema,
} from '../../../utils/quality';
import {
  WorkerCancelledError,
  isWebWorkerSupported,
  runFontWorkerTask,
} from '../../../workers/fontWorkerClient';
import {
  buildSkipNote,
  collectIssueTargetIds,
  type QualityActionsSharedContext,
} from './qualityActionHelpers';

export function useQualityBatchOptimizers({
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
  onMetricsChanged,
  state,
}: QualityActionsSharedContext) {
  const {
    setBatchProgress,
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
  } = state;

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
        ({ targetUnicodes, targetIvsKeys } = collectIssueTargetIds(
          activeReport?.issues || [],
          'excessive_nodes'
        ));
        if (targetUnicodes.length === 0 && targetIvsKeys.length === 0) {
          notify('過剰ノードとして指摘された文字はありません', 'info');
          setIsOptimizing(false);
          setBatchProgress(null);
          return;
        }
      } else if (optScope === 'filtered') {
        ({ targetUnicodes, targetIvsKeys } = collectIssueTargetIds(activeFiltered));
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
    mountedRef,
    isOpenRef,
    projectRef,
    reportRef,
    filteredIssuesRef,
    batchTimerRef,
    batchGenerationRef,
    batchAbortRef,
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
    [applyChangedGlyphPatch, commitHistory, optLevel, onMetricsChanged, notify, projectRef, runScan]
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
        ({ targetUnicodes, targetIvsKeys } = collectIssueTargetIds(
          activeReport?.issues || [],
          'uneven_stroke'
        ));
        if (targetUnicodes.length === 0 && targetIvsKeys.length === 0) {
          notify('線幅の不均一として指摘された文字はありません', 'info');
          setIsEqualizing(false);
          setBatchProgress(null);
          return;
        }
      } else if (eqScope === 'filtered') {
        ({ targetUnicodes, targetIvsKeys } = collectIssueTargetIds(activeFiltered));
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
    mountedRef,
    isOpenRef,
    projectRef,
    reportRef,
    filteredIssuesRef,
    batchTimerRef,
    batchGenerationRef,
    batchAbortRef,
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
    [applyChangedGlyphPatch, commitHistory, eqMode, eqStrength, onMetricsChanged, notify, projectRef, runScan]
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
        ({ targetUnicodes, targetIvsKeys } = collectIssueTargetIds(
          activeReport?.issues || [],
          'missing_extrema'
        ));
        if (targetUnicodes.length === 0 && targetIvsKeys.length === 0) {
          notify('極点ノードの不足として指摘された文字はありません', 'info');
          setIsOptimizingExtrema(false);
          setBatchProgress(null);
          return;
        }
      } else if (extScope === 'filtered') {
        ({ targetUnicodes, targetIvsKeys } = collectIssueTargetIds(activeFiltered));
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
    mountedRef,
    isOpenRef,
    projectRef,
    reportRef,
    filteredIssuesRef,
    batchTimerRef,
    batchGenerationRef,
    batchAbortRef,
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
    [applyChangedGlyphPatch, commitHistory, extSensitivity, extAlignAxis, onMetricsChanged, notify, projectRef, runScan]
  );

  return {
    handleRunNodeOptimization,
    handleOptimizeSingleGlyph,
    handleRunStrokeEqualization,
    handleEqualizeSingleGlyph,
    handleRunExtremaOptimization,
    handleOptimizeSingleGlyphExtrema,
  };
}
