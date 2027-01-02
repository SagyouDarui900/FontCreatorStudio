import React, { useState, useEffect, useRef, useCallback } from 'react';
import { FontProject, GlyphData, PathContour } from '../../types';
import {
  normalizeGlyph,
  applyStyleFilters,
  hasActiveStyleFilter,
  type StyleFilterConfig,
} from '../../utils/path';
import { resolveGlyphContoursForTools } from '../../utils/glyphCompletion';
import {
  FontWorkerProgress,
  WorkerCancelledError,
  isWebWorkerSupported,
  runFontWorkerTask,
} from '../../workers/fontWorkerClient';
import {
  AlignHorizontal,
  AlignVertical,
  AppliedNormalizeAmounts,
  BatchScaleMode,
} from './types';
import {
  computeFilteredLsb,
  fingerprintContours,
  resolveValidApplied,
} from './batchNormalizeHelpers';

export interface UseBatchNormalizeExecutionParams {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  onMetricsChanged?: (reason: string) => void;
  onShowToast?: (text: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  upm: number;
  halfUpm: number;
  baselineY: number;
  targetGlyphs: GlyphData[];
  targetIvsEntries: Array<[string, NonNullable<FontProject['ivsVariants']>[string]]>;
  unlockedTargetGlyphs: GlyphData[];
  unlockedTargetIvs: Array<[string, NonNullable<FontProject['ivsVariants']>[string]]>;
  lockedTargetCount: number;
  scaleMode: BatchScaleMode;
  safeTargetWidth: number;
  safeTargetHeight: number;
  safeScaleX: number;
  safeScaleY: number;
  safeOffsetX: number;
  safeOffsetY: number;
  safeRotateDeg: number;
  safeSlantDeg: number;
  alignH: AlignHorizontal;
  alignV: AlignVertical;
  unifyAdvance: boolean;
  safeAdvanceWidth: number;
  optimizePoints: boolean;
  scaledWeightDelta: number;
  normalizeWinding: boolean;
  protectSmallKanaOrNarrow: boolean;
  proportionalProtect: boolean;
  styleFilterConfig: StyleFilterConfig;
  appliedNormalizeByKey: Record<string, AppliedNormalizeAmounts>;
  setAppliedNormalizeByKey: React.Dispatch<React.SetStateAction<Record<string, AppliedNormalizeAmounts>>>;
}

export function useBatchNormalizeExecution({
  isOpen,
  onClose,
  project,
  setProject,
  commitBatchHistory,
  commitAtomicBatch,
  onMetricsChanged,
  onShowToast,
  upm,
  halfUpm,
  baselineY,
  targetGlyphs,
  targetIvsEntries,
  unlockedTargetGlyphs,
  unlockedTargetIvs,
  lockedTargetCount,
  scaleMode,
  safeTargetWidth,
  safeTargetHeight,
  safeScaleX,
  safeScaleY,
  safeOffsetX,
  safeOffsetY,
  safeRotateDeg,
  safeSlantDeg,
  alignH,
  alignV,
  unifyAdvance,
  safeAdvanceWidth,
  optimizePoints,
  scaledWeightDelta,
  normalizeWinding,
  protectSmallKanaOrNarrow,
  proportionalProtect,
  styleFilterConfig,
  appliedNormalizeByKey,
  setAppliedNormalizeByKey,
}: UseBatchNormalizeExecutionParams) {
  const [isApplyingBatch, setIsApplyingBatch] = useState<boolean>(false);
  const [batchProgress, setBatchProgress] = useState<FontWorkerProgress | null>(null);
  const batchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isOpen) {
      batchAbortRef.current?.abort();
      batchAbortRef.current = null;
      setIsApplyingBatch(false);
      setBatchProgress(null);
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      batchAbortRef.current?.abort();
      batchAbortRef.current = null;
    };
  }, []);

  const commitNormalizedBatch = useCallback(
    (
      normalizedByUnicode: Map<number, { contours: PathContour[]; advanceWidth?: number; lsb?: number }>,
      normalizedByIvsKey: Map<string, { contours: PathContour[]; advanceWidth?: number; lsb?: number }>
    ) => {
      const appliedUnicodes: Array<[number, PathContour[]]> = [];
      const appliedIvs: Array<[string, PathContour[]]> = [];
      let skippedInCommit = 0;

      for (const [unicode, normResult] of normalizedByUnicode) {
        const current = project.glyphs[unicode];
        if (!current || current.locked) {
          skippedInCommit++;
          continue;
        }
        appliedUnicodes.push([unicode, normResult.contours]);
      }

      for (const [ivsKey, normResult] of normalizedByIvsKey) {
        const variant = project.ivsVariants?.[ivsKey];
        if (!variant || variant.glyph.locked) {
          skippedInCommit++;
          continue;
        }
        appliedIvs.push([ivsKey, normResult.contours]);
      }

      const targetUnicodes = appliedUnicodes.map(([u]) => u);
      const targetIvsKeys = appliedIvs.map(([k]) => k);
      if (targetUnicodes.length === 0 && targetIvsKeys.length === 0) {
        const totalSkipped = lockedTargetCount + skippedInCommit;
        onShowToast?.(
          totalSkipped > 0
            ? `正規化できる対象がありませんでした（ロック等で${totalSkipped}文字をスキップ）`
            : '正規化できる輪郭データを持つ文字がありませんでした',
          'warning'
        );
        return;
      }

      if (commitAtomicBatch) {
        commitAtomicBatch(targetUnicodes, targetIvsKeys.length > 0 ? targetIvsKeys : undefined, {
          label: 'batch-normalize',
        });
      } else if (targetIvsKeys.length > 0) {
        commitBatchHistory?.(targetUnicodes, targetIvsKeys);
      } else {
        commitBatchHistory?.(targetUnicodes);
      }

      setProject((prev) => {
        const updatedGlyphs = { ...prev.glyphs };
        let changedAnyGlyph = false;
        for (const [unicode] of appliedUnicodes) {
          const normResult = normalizedByUnicode.get(unicode);
          const current = updatedGlyphs[unicode];
          if (!normResult || !current || current.locked) continue;
          updatedGlyphs[unicode] = {
            ...current,
            contours: normResult.contours,
            advanceWidth: normResult.advanceWidth ?? current.advanceWidth,
            lsb: normResult.lsb ?? current.lsb,
            ...(current.pixelData ? { pixelData: undefined, vectorContoursBackup: undefined } : {}),
            ...(current.componentRefs ? { componentRefs: undefined } : {}),
            modified: true,
          };
          changedAnyGlyph = true;
        }

        let nextIvsVariants = prev.ivsVariants;
        let changedAnyIvs = false;
        if (targetIvsKeys.length > 0 && prev.ivsVariants) {
          nextIvsVariants = { ...prev.ivsVariants };
          const now = Date.now();
          for (const [ivsKey] of appliedIvs) {
            const normResult = normalizedByIvsKey.get(ivsKey);
            const variant = nextIvsVariants[ivsKey];
            if (!normResult || !variant || variant.glyph.locked) continue;
            nextIvsVariants[ivsKey] = {
              ...variant,
              glyph: {
                ...variant.glyph,
                contours: normResult.contours,
                advanceWidth: normResult.advanceWidth ?? variant.glyph.advanceWidth,
                lsb: normResult.lsb ?? variant.glyph.lsb,
                ...(variant.glyph.pixelData ? { pixelData: undefined, vectorContoursBackup: undefined } : {}),
                ...(variant.glyph.componentRefs ? { componentRefs: undefined } : {}),
                modified: true,
              },
              updatedAt: now,
            };
            changedAnyIvs = true;
          }
        }

        if (!changedAnyGlyph && !changedAnyIvs) {
          return prev;
        }

        return {
          ...prev,
          glyphs: updatedGlyphs,
          ...(changedAnyIvs ? { ivsVariants: nextIvsVariants } : {}),
          updatedAt: Date.now(),
        };
      });

      // Record what was just applied per glyph (only for non-skipped targets),
      // so a second apply with the same settings is a no-op for rotation / slant / percentage scaling.
      setAppliedNormalizeByKey((prev) => {
        const next = { ...prev };
        const recordAmounts = (key: string, resultContours: PathContour[]) => {
          const prevApplied = prev[key];
          next[key] = {
            rotateDeg: safeRotateDeg,
            slantDeg: safeSlantDeg,
            scaleFactorX: scaleMode === 'scalePercentage' ? safeScaleX : (prevApplied?.scaleFactorX ?? 1),
            scaleFactorY: scaleMode === 'scalePercentage' ? safeScaleY : (prevApplied?.scaleFactorY ?? 1),
            contoursSignature: fingerprintContours(resultContours),
          };
        };
        for (const [unicode, contours] of appliedUnicodes) {
          recordAmounts(`u:${unicode}`, contours);
        }
        for (const [ivsKey, contours] of appliedIvs) {
          recordAmounts(`ivs:${ivsKey}`, contours);
        }
        return next;
      });

      onMetricsChanged?.('palt');

      const totalChanged = appliedUnicodes.length + appliedIvs.length;
      const totalSkipped = lockedTargetCount + skippedInCommit;
      const ivsNote = appliedIvs.length > 0 ? `（うちIVS ${appliedIvs.length}件）` : '';
      if (totalSkipped > 0) {
        onShowToast?.(
          `${totalChanged}文字${ivsNote}のサイズ・太さ・品質を一括正規化しました（ロック等で${totalSkipped}文字をスキップ）`,
          'info'
        );
      } else {
        onShowToast?.(`${totalChanged}文字${ivsNote}のサイズ・太さ・品質を一括正規化しました`, 'success');
      }
      onClose();
    },
    [
      project.glyphs,
      project.ivsVariants,
      commitAtomicBatch,
      commitBatchHistory,
      setProject,
      setAppliedNormalizeByKey,
      scaleMode,
      safeRotateDeg,
      safeSlantDeg,
      safeScaleX,
      safeScaleY,
      onMetricsChanged,
      lockedTargetCount,
      onShowToast,
      onClose,
    ]
  );

  const handleApplyBatch = () => {
    if (isApplyingBatch) return;
    if (targetGlyphs.length === 0 && targetIvsEntries.length === 0) {
      onShowToast?.('処理対象の文字がありません。先に文字を作成してください。', 'warning');
      return;
    }
    if (unlockedTargetGlyphs.length === 0 && unlockedTargetIvs.length === 0) {
      onShowToast?.('選択中の対象文字はすべて編集ロックされています', 'warning');
      return;
    }

    const baseConfig = {
      mode: scaleMode,
      targetWidth: safeTargetWidth,
      targetHeight: safeTargetHeight,
      scaleFactorX: safeScaleX,
      scaleFactorY: safeScaleY,
      offsetX: safeOffsetX,
      offsetY: safeOffsetY,
      rotateDeg: safeRotateDeg,
      slantDeg: safeSlantDeg,
      alignHorizontal: alignH,
      alignVertical: alignV,
      targetCenterX: halfUpm,
      targetCenterY: halfUpm,
      targetBaselineY: baselineY,
      unifyAdvanceWidth: unifyAdvance,
      targetAdvanceWidth: safeAdvanceWidth,
      optimizePoints,
      weightDelta: scaledWeightDelta,
      normalizeWinding,
      protectSmallKanaOrNarrow,
      proportionalProtect,
    };

    if (isWebWorkerSupported()) {
      batchAbortRef.current?.abort();
      const controller = new AbortController();
      batchAbortRef.current = controller;
      setIsApplyingBatch(true);
      setBatchProgress({ percent: 0, stage: '一括正規化を準備中...' });

      const targetUnicodes = unlockedTargetGlyphs.map((g) => g.unicode);
      const targetIvsKeys = unlockedTargetIvs.map(([key]) => key);
      const appliedByKey: Record<string, AppliedNormalizeAmounts> = {};
      for (const g of unlockedTargetGlyphs) {
        const sourceContours = resolveGlyphContoursForTools(g, project.metadata, project.pixelFontSettings);
        const valid = resolveValidApplied(appliedNormalizeByKey[`u:${g.unicode}`], sourceContours);
        if (valid) appliedByKey[`u:${g.unicode}`] = valid;
      }
      for (const [k, variant] of unlockedTargetIvs) {
        const sourceContours = resolveGlyphContoursForTools(variant.glyph, project.metadata, project.pixelFontSettings);
        const valid = resolveValidApplied(appliedNormalizeByKey[`ivs:${k}`], sourceContours);
        if (valid) appliedByKey[`ivs:${k}`] = valid;
      }

      void runFontWorkerTask(
        'batchNormalize',
        {
          project,
          targetUnicodes,
          targetIvsKeys,
          baseConfig,
          appliedByKey,
          styleFilterConfig,
        },
        {
          signal: controller.signal,
          onProgress: (p) => setBatchProgress(p),
        }
      )
        .then((res) => {
          const normalizedByUnicode = new Map<
            number,
            { contours: PathContour[]; advanceWidth?: number; lsb?: number }
          >();
          for (const item of res.normalizedGlyphs) {
            normalizedByUnicode.set(item.unicode, {
              contours: item.contours,
              advanceWidth: item.advanceWidth,
              lsb: item.lsb,
            });
          }
          const normalizedByIvsKey = new Map<
            string,
            { contours: PathContour[]; advanceWidth?: number; lsb?: number }
          >();
          for (const item of res.normalizedIvs) {
            normalizedByIvsKey.set(item.ivsKey, {
              contours: item.contours,
              advanceWidth: item.advanceWidth,
              lsb: item.lsb,
            });
          }
          commitNormalizedBatch(normalizedByUnicode, normalizedByIvsKey);
        })
        .catch((err) => {
          if (err instanceof WorkerCancelledError) {
            onShowToast?.('一括正規化を中断しました', 'info');
            return;
          }
          console.error('Batch normalize worker error:', err);
          onShowToast?.('一括正規化中にエラーが発生しました', 'error');
        })
        .finally(() => {
          if (batchAbortRef.current === controller) {
            batchAbortRef.current = null;
          }
          setIsApplyingBatch(false);
          setBatchProgress(null);
        });
      return;
    }

    const buildConfig = (sourceContours: PathContour[], unicode?: number, key?: string) => {
      const applied = key ? resolveValidApplied(appliedNormalizeByKey[key], sourceContours) : undefined;
      return {
        ...baseConfig,
        appliedRotateDeg: applied?.rotateDeg,
        appliedSlantDeg: applied?.slantDeg,
        appliedScaleFactorX: applied?.scaleFactorX,
        appliedScaleFactorY: applied?.scaleFactorY,
        unicode,
      };
    };

    const normalizedByUnicode = new Map<
      number,
      { contours: PathContour[]; advanceWidth?: number; lsb?: number }
    >();

    const filtersActive = hasActiveStyleFilter(styleFilterConfig);
    for (const g of unlockedTargetGlyphs) {
      const sourceContours = resolveGlyphContoursForTools(
        g,
        project.metadata,
        project.pixelFontSettings
      );
      if (sourceContours.length === 0) continue;
      const normResult = normalizeGlyph(sourceContours, buildConfig(sourceContours, g.unicode, `u:${g.unicode}`));
      const finalContours = filtersActive
        ? applyStyleFilters(normResult.contours, styleFilterConfig, upm)
        : normResult.contours;
      normalizedByUnicode.set(g.unicode, {
        contours: finalContours,
        advanceWidth: normResult.advanceWidth,
        lsb: filtersActive ? computeFilteredLsb(finalContours, normResult.lsb ?? 0) : normResult.lsb,
      });
    }

    const normalizedByIvsKey = new Map<
      string,
      { contours: PathContour[]; advanceWidth?: number; lsb?: number }
    >();

    for (const [ivsKey, variant] of unlockedTargetIvs) {
      const g = variant.glyph;
      const sourceContours = resolveGlyphContoursForTools(
        g,
        project.metadata,
        project.pixelFontSettings
      );
      if (sourceContours.length === 0) continue;
      const normResult = normalizeGlyph(
        sourceContours,
        buildConfig(sourceContours, variant.baseUnicode, `ivs:${ivsKey}`)
      );
      const finalContours = filtersActive
        ? applyStyleFilters(normResult.contours, styleFilterConfig, upm)
        : normResult.contours;
      normalizedByIvsKey.set(ivsKey, {
        contours: finalContours,
        advanceWidth: normResult.advanceWidth,
        lsb: filtersActive ? computeFilteredLsb(finalContours, normResult.lsb ?? 0) : normResult.lsb,
      });
    }

    commitNormalizedBatch(normalizedByUnicode, normalizedByIvsKey);
  };

  return {
    isApplyingBatch,
    batchProgress,
    batchAbortRef,
    handleApplyBatch,
  };
}
