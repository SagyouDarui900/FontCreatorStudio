import { useCallback, useMemo } from 'react';
import { KANA_PAIRS } from '../../../data/unicodeTables';
import { FontProject } from '../../../types';
import { batchGenerateSmallKana } from '../../../utils/kanaHelper';
import { computeLsbFromContours, isGlyphCompleted, resolveSourceContours } from '../../../utils/glyphCompletion';
import {
  SmallKanaOptions,
  contoursToSvgPath,
  createSmallKanaContours,
  getContoursBoundingBox,
  normalizeGlyphContoursWinding,
} from '../../../utils/path';
import { KanaScope, SmallKanaPreviewMeta, SmallKanaSourceItem } from '../types';
import {
  HistoryCommitHandlers,
  SynthesisNotify,
  commitSynthesisBatch,
  matchesKanaScope,
} from './synthesisUtils';

interface UseSmallKanaSynthesisParams extends HistoryCommitHandlers {
  project: FontProject;
  unitsPerEm: number;
  smallScope: KanaScope;
  smallScale: number;
  smallPlacement: SmallKanaOptions['placement'];
  smallOffsetX: number;
  smallOffsetY: number;
  smallWeightBoost: number;
  smallOverwrite: boolean;
  smallShrinkAdvanceWidth: boolean;
  smallPreviewChar: string;
  isExecuting: boolean;
  setIsExecuting: (val: boolean) => void;
  updateProject: (updater: (prev: FontProject) => FontProject) => void;
  onMetricsChanged?: (reason: string) => void;
  notify: SynthesisNotify;
  onClose: () => void;
}

export function useSmallKanaSynthesis({
  project,
  unitsPerEm,
  smallScope,
  smallScale,
  smallPlacement,
  smallOffsetX,
  smallOffsetY,
  smallWeightBoost,
  smallOverwrite,
  smallShrinkAdvanceWidth,
  smallPreviewChar,
  isExecuting,
  setIsExecuting,
  commitAtomicBatch,
  commitBatchHistory,
  commitHistory,
  updateProject,
  onMetricsChanged,
  notify,
  onClose,
}: UseSmallKanaSynthesisParams) {
  const availableSmallSources = useMemo<SmallKanaSourceItem[]>(() => {
    return Object.entries(KANA_PAIRS)
      .map(([char, pair]) => {
        const code = char.codePointAt(0) || 0;
        const glyph = project.glyphs[code];
        const hasContours = isGlyphCompleted(glyph);
        return {
          char,
          code,
          smallChar: pair.smallChar,
          smallUnicode: pair.smallUnicode,
          hasContours,
        };
      })
      .filter((item) => matchesKanaScope(item.code, smallScope));
  }, [project.glyphs, smallScope]);

  const { smallKanaPreviewPaths, smallKanaPreviewMeta } = useMemo<{
    smallKanaPreviewPaths: { basePath: string; smallPath: string };
    smallKanaPreviewMeta: SmallKanaPreviewMeta | null;
  }>(() => {
    const code = smallPreviewChar.codePointAt(0);
    if (!code) {
      return { smallKanaPreviewPaths: { basePath: '', smallPath: '' }, smallKanaPreviewMeta: null };
    }
    const glyph = project.glyphs[code];
    const baseContours = glyph
      ? resolveSourceContours(
          glyph,
          unitsPerEm,
          project.metadata?.ascender,
          project.metadata?.descender,
          project.pixelFontSettings
        )
      : [];
    if (baseContours.length === 0) {
      return { smallKanaPreviewPaths: { basePath: '', smallPath: '' }, smallKanaPreviewMeta: null };
    }

    const smallContours = createSmallKanaContours(baseContours, {
      scale: smallScale,
      placement: smallPlacement,
      offsetX: smallOffsetX,
      offsetY: smallOffsetY,
      weightDelta: smallWeightBoost,
      unitsPerEm,
      ascender: project.metadata?.ascender,
    });

    const normalizedSmall = normalizeGlyphContoursWinding(smallContours);
    const smallBbox = getContoursBoundingBox(normalizedSmall);
    const lsb = computeLsbFromContours(normalizedSmall, 0);
    const targetUnicode = KANA_PAIRS[smallPreviewChar]?.smallUnicode;
    const existingTarget = targetUnicode ? project.glyphs[targetUnicode] : undefined;
    const baseAdvance = glyph?.advanceWidth || existingTarget?.advanceWidth || unitsPerEm;
    let previewAdvance = baseAdvance;
    if (smallShrinkAdvanceWidth) {
      const safeScale = smallScale > 0 ? smallScale : 0.72;
      const minAdvFromBounds = Math.round(smallBbox.maxX + Math.max(0, lsb));
      const proportionalAdv = Math.round(baseAdvance * Math.min(1, Math.max(0.55, safeScale + 0.1)));
      previewAdvance = Math.max(
        Math.round(unitsPerEm * 0.25),
        minAdvFromBounds,
        Math.min(baseAdvance, proportionalAdv)
      );
    }

    const overflowsUpm =
      smallBbox.minX < 0 ||
      smallBbox.maxX > unitsPerEm ||
      smallBbox.minY < 0 ||
      smallBbox.maxY > unitsPerEm;

    return {
      smallKanaPreviewPaths: {
        basePath: contoursToSvgPath(normalizeGlyphContoursWinding(baseContours)),
        smallPath: contoursToSvgPath(normalizedSmall),
      },
      smallKanaPreviewMeta: {
        overflowsUpm,
        maxX: Math.round(smallBbox.maxX),
        maxY: Math.round(smallBbox.maxY),
        baseAdvance,
        previewAdvance,
        advanceShrunk: previewAdvance < baseAdvance,
      },
    };
  }, [
    smallPreviewChar,
    project.glyphs,
    project.metadata?.ascender,
    project.metadata?.descender,
    project.pixelFontSettings,
    unitsPerEm,
    smallScale,
    smallPlacement,
    smallOffsetX,
    smallOffsetY,
    smallWeightBoost,
    smallShrinkAdvanceWidth,
  ]);

  const { smallKanaTargetCount, smallKanaOverwriteCount, smallKanaLockedCount } = useMemo(() => {
    let count = 0;
    let overwriteCount = 0;
    let lockedCount = 0;
    for (const item of availableSmallSources) {
      if (!item.hasContours) continue;
      const existing = project.glyphs[item.smallUnicode];
      if (existing?.locked) {
        lockedCount++;
        continue;
      }
      const hasExisting = isGlyphCompleted(existing);
      if (!hasExisting || smallOverwrite) {
        count++;
        if (hasExisting && smallOverwrite) overwriteCount++;
      }
    }
    return {
      smallKanaTargetCount: count,
      smallKanaOverwriteCount: overwriteCount,
      smallKanaLockedCount: lockedCount,
    };
  }, [availableSmallSources, project.glyphs, smallOverwrite]);

  const handleExecuteSmallKanaBatch = useCallback(() => {
    if (isExecuting) return;
    setIsExecuting(true);
    let succeeded = false;
    try {
      const { updatedGlyphs, generatedCount } = batchGenerateSmallKana(project.glyphs, {
        scope: smallScope,
        overwriteExisting: smallOverwrite,
        scale: smallScale,
        placement: smallPlacement,
        offsetX: smallOffsetX,
        offsetY: smallOffsetY,
        weightDelta: smallWeightBoost,
        shrinkAdvanceWidth: smallShrinkAdvanceWidth,
        unitsPerEm,
        ascender: project.metadata?.ascender,
        descender: project.metadata?.descender,
        pixelFontSettings: project.pixelFontSettings,
      });

      if (generatedCount === 0) {
        let drawnParentCount = 0;
        let lockedCount = 0;
        let existingCount = 0;
        for (const item of availableSmallSources) {
          if (!item.hasContours) continue;
          drawnParentCount++;
          const target = project.glyphs[item.smallUnicode];
          if (target?.locked) {
            lockedCount++;
          } else if (isGlyphCompleted(target) && !smallOverwrite) {
            existingCount++;
          }
        }
        const reasons: string[] = [];
        if (drawnParentCount === 0) reasons.push('作図済みの親文字がありません');
        if (existingCount > 0) reasons.push(`生成先が作成済み: ${existingCount}字`);
        if (lockedCount > 0) reasons.push(`生成先がロック中: ${lockedCount}字`);
        notify(
          reasons.length > 0
            ? `生成できる文字がありません（${reasons.join('、')}）`
            : '生成対象の親文字（通常かな）が未作成、または生成先が既に作成済/ロック中です',
          'warning'
        );
        return;
      }

      const changedUnicodes = Object.entries(updatedGlyphs)
        .filter(([key, glyph]) => project.glyphs[Number(key)] !== glyph)
        .map(([key]) => Number(key));

      const hasUndo = commitSynthesisBatch({
        changedUnicodes,
        updatedGlyphs,
        label: 'glyph-synthesis-smallkana',
        warnMessage:
          'GlyphSynthesis: commitHistory が渡されていないため、小書き文字の一括生成の Undo 履歴が登録されません',
        commitAtomicBatch,
        commitBatchHistory,
        commitHistory,
        updateProject,
        onMetricsChanged,
      });

      notify(
        `小書き文字 ${generatedCount} 文字を一括自動スケール生成しました！${
          hasUndo ? '' : '（履歴が利用できないため Undo できません）'
        }`,
        'success'
      );
      succeeded = true;
    } catch (error) {
      notify(
        `小書き文字の一括生成に失敗しました: ${
          error instanceof Error ? error.message : String(error)
        }`,
        'error'
      );
    } finally {
      setIsExecuting(false);
    }
    if (succeeded) onClose();
  }, [
    availableSmallSources,
    commitAtomicBatch,
    commitBatchHistory,
    commitHistory,
    isExecuting,
    notify,
    onClose,
    onMetricsChanged,
    project.glyphs,
    project.metadata?.ascender,
    project.metadata?.descender,
    project.pixelFontSettings,
    setIsExecuting,
    smallOffsetX,
    smallOffsetY,
    smallOverwrite,
    smallPlacement,
    smallScale,
    smallScope,
    smallShrinkAdvanceWidth,
    smallWeightBoost,
    unitsPerEm,
    updateProject,
  ]);

  return {
    availableSmallSources,
    smallKanaPreviewPaths,
    smallKanaPreviewMeta,
    smallKanaTargetCount,
    smallKanaOverwriteCount,
    smallKanaLockedCount,
    handleExecuteSmallKanaBatch,
  };
}
