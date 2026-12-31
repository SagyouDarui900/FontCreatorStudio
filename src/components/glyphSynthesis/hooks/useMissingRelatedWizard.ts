import { useCallback, useEffect, useMemo, useState } from 'react';
import { FontProject } from '../../../types';
import { DakutenStyle, HandakutenStyle } from '../../../utils/dakutenHelper';
import {
  GenerateSelectedRelatedOptions,
  generateSelectedRelatedGlyphs,
  scanMissingRelatedGlyphs,
} from '../../../utils/relatedGlyphGenerator';
import { SmallKanaOptions } from '../../../utils/path';
import { KanaScope } from '../types';
import {
  HistoryCommitHandlers,
  SynthesisNotify,
  commitSynthesisBatch,
} from './synthesisUtils';

interface UseMissingRelatedWizardParams extends HistoryCommitHandlers {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  unitsPerEm: number;
  dakuOffsetX: number;
  dakuOffsetY: number;
  dakuBaseOffsetX: number;
  dakuScale: number;
  dakuStyle: DakutenStyle;
  handakuStyle: HandakutenStyle;
  dakuLinkComponentRef: boolean;
  smallScale: number;
  smallPlacement: SmallKanaOptions['placement'];
  smallOffsetX: number;
  smallOffsetY: number;
  smallWeightBoost: number;
  smallShrinkAdvanceWidth: boolean;
  isExecuting: boolean;
  setIsExecuting: (val: boolean) => void;
  missingKindFilter: 'all' | 'dakuten' | 'smallKana';
  missingScopeFilter: KanaScope;
  updateProject: (updater: (prev: FontProject) => FontProject) => void;
  onMetricsChanged?: (reason: string) => void;
  notify: SynthesisNotify;
}

export function useMissingRelatedWizard({
  isOpen,
  onClose,
  project,
  unitsPerEm,
  dakuOffsetX,
  dakuOffsetY,
  dakuBaseOffsetX,
  dakuScale,
  dakuStyle,
  handakuStyle,
  dakuLinkComponentRef,
  smallScale,
  smallPlacement,
  smallOffsetX,
  smallOffsetY,
  smallWeightBoost,
  smallShrinkAdvanceWidth,
  isExecuting,
  setIsExecuting,
  missingKindFilter,
  missingScopeFilter,
  commitAtomicBatch,
  commitBatchHistory,
  commitHistory,
  updateProject,
  onMetricsChanged,
  notify,
}: UseMissingRelatedWizardParams) {
  const [selectedMissingIds, setSelectedMissingIds] = useState<Set<string>>(() => new Set());

  const missingScan = useMemo(
    () => scanMissingRelatedGlyphs(project.glyphs || {}),
    [project.glyphs]
  );

  // Sync default selection whenever the scanned candidate set changes while open
  const missingCandidateSignature = useMemo(
    () => missingScan.candidates.map((c) => c.id).join('|'),
    [missingScan.candidates]
  );
  useEffect(() => {
    if (!isOpen) return;
    setSelectedMissingIds(
      new Set(missingCandidateSignature ? missingCandidateSignature.split('|') : [])
    );
  }, [isOpen, missingCandidateSignature]);

  const filteredMissingCandidates = useMemo(() => {
    return missingScan.candidates.filter((cand) => {
      if (missingKindFilter === 'dakuten' && cand.kind !== 'dakuten' && cand.kind !== 'handakuten') {
        return false;
      }
      if (missingKindFilter === 'smallKana' && cand.kind !== 'smallKana') {
        return false;
      }
      if (missingScopeFilter !== 'all' && cand.script !== missingScopeFilter) {
        return false;
      }
      return true;
    });
  }, [missingScan.candidates, missingKindFilter, missingScopeFilter]);

  const selectedFilteredMissingCandidates = useMemo(
    () => filteredMissingCandidates.filter((c) => selectedMissingIds.has(c.id)),
    [filteredMissingCandidates, selectedMissingIds]
  );

  const handleToggleMissingCandidate = useCallback((id: string) => {
    setSelectedMissingIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleSelectAllFilteredMissing = useCallback(() => {
    setSelectedMissingIds((prev) => {
      const next = new Set(prev);
      for (const c of filteredMissingCandidates) next.add(c.id);
      return next;
    });
  }, [filteredMissingCandidates]);

  const handleClearAllFilteredMissing = useCallback(() => {
    setSelectedMissingIds((prev) => {
      const next = new Set(prev);
      for (const c of filteredMissingCandidates) next.delete(c.id);
      return next;
    });
  }, [filteredMissingCandidates]);

  const missingWizardSynthesisOptions = useMemo<GenerateSelectedRelatedOptions>(
    () => ({
      dakuten: {
        offsetX: dakuOffsetX,
        offsetY: dakuOffsetY,
        baseOffsetX: dakuBaseOffsetX,
        scale: dakuScale,
        dakuStyle,
        handakuStyle,
        linkComponentRef: dakuLinkComponentRef,
      },
      smallKana: {
        scale: smallScale,
        placement: smallPlacement,
        offsetX: smallOffsetX,
        offsetY: smallOffsetY,
        weightDelta: smallWeightBoost,
        shrinkAdvanceWidth: smallShrinkAdvanceWidth,
      },
      unitsPerEm,
      ascender: project.metadata?.ascender,
      descender: project.metadata?.descender,
      pixelFontSettings: project.pixelFontSettings,
    }),
    [
      dakuOffsetX,
      dakuOffsetY,
      dakuBaseOffsetX,
      dakuScale,
      dakuStyle,
      handakuStyle,
      dakuLinkComponentRef,
      smallScale,
      smallPlacement,
      smallOffsetX,
      smallOffsetY,
      smallWeightBoost,
      smallShrinkAdvanceWidth,
      unitsPerEm,
      project.metadata?.ascender,
      project.metadata?.descender,
      project.pixelFontSettings,
    ]
  );

  const handleExecuteMissingRelatedBatch = useCallback(() => {
    if (isExecuting) return;
    if (selectedFilteredMissingCandidates.length === 0) {
      notify('生成する未作字候補にチェックを入れてください', 'warning');
      return;
    }
    setIsExecuting(true);
    let succeeded = false;
    try {
      const { updatedGlyphs, changedUnicodes } = generateSelectedRelatedGlyphs(
        project.glyphs,
        selectedFilteredMissingCandidates,
        missingWizardSynthesisOptions
      );

      if (changedUnicodes.length === 0) {
        notify('選択された文字から生成できる未作字文字はありませんでした', 'warning');
        return;
      }

      const hasUndo = commitSynthesisBatch({
        changedUnicodes,
        updatedGlyphs,
        label: 'glyph-synthesis-missing-wizard',
        warnMessage:
          'GlyphSynthesis: commitHistory が渡されていないため、未作字関連文字の一括生成の Undo 履歴が登録されません',
        commitAtomicBatch,
        commitBatchHistory,
        commitHistory,
        updateProject,
        onMetricsChanged,
      });

      notify(
        `未作字の関連文字 ${changedUnicodes.length} 文字を一括生成しました！${
          hasUndo ? '' : '（履歴が利用できないため Undo できません）'
        }`,
        'success'
      );
      succeeded = true;
    } catch (error) {
      notify(
        `未作字の関連文字一括生成に失敗しました: ${
          error instanceof Error ? error.message : String(error)
        }`,
        'error'
      );
    } finally {
      setIsExecuting(false);
    }
    if (succeeded) onClose();
  }, [
    commitAtomicBatch,
    commitBatchHistory,
    commitHistory,
    isExecuting,
    missingWizardSynthesisOptions,
    notify,
    onClose,
    onMetricsChanged,
    project.glyphs,
    selectedFilteredMissingCandidates,
    setIsExecuting,
    updateProject,
  ]);

  return {
    missingCandidatesCount: missingScan.candidates.length,
    missingLockedSkippedCount: missingScan.lockedSkippedCount,
    filteredMissingCandidates,
    selectedFilteredMissingCandidates,
    selectedMissingIds,
    handleToggleMissingCandidate,
    handleSelectAllFilteredMissing,
    handleClearAllFilteredMissing,
    missingWizardSynthesisOptions,
    handleExecuteMissingRelatedBatch,
  };
}
