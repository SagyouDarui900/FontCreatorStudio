import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FontProject } from '../../types';
import { DakutenStyle, HandakutenStyle } from '../../utils/dakutenHelper';
import { isGlyphCompleted } from '../../utils/glyphCompletion';
import { SmallKanaOptions } from '../../utils/path';
import { KanaScope, SynthesisTab } from './types';
import { useIsTopModal } from '../modals/ModalStackFrame';
import {
  DEFAULT_SYNTHESIS_PERSISTED_STATE,
  UseGlyphSynthesisStateParams,
} from './hooks/synthesisUtils';
import { useDakutenSynthesis } from './hooks/useDakutenSynthesis';
import { useSmallKanaSynthesis } from './hooks/useSmallKanaSynthesis';
import { useMissingRelatedWizard } from './hooks/useMissingRelatedWizard';

export { DEFAULT_SYNTHESIS_PERSISTED_STATE };

const noopUpdateProject = (_updater: (prev: FontProject) => FontProject): void => {};

export function useGlyphSynthesisState({
  isOpen,
  onClose,
  project,
  setProject,
  onUpdateProject,
  commitHistory,
  commitBatchHistory,
  commitAtomicBatch,
  persistedState,
  onPersistedStateChange,
  onMetricsChanged,
  showToast,
  onShowToast,
}: UseGlyphSynthesisStateParams) {
  const hasPersistence = Boolean(persistedState || onPersistedStateChange);

  const [activeTab, setActiveTab] = useState<SynthesisTab>(
    persistedState?.activeTab ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.activeTab
  );
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isExecuting, setIsExecuting] = useState<boolean>(false);

  // Dakuten State
  const [dakuScope, setDakuScope] = useState<KanaScope>(
    persistedState?.dakuScope ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.dakuScope
  );
  const [dakuStyle, setDakuStyle] = useState<DakutenStyle>(
    persistedState?.dakuStyle ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.dakuStyle
  );
  const [handakuStyle, setHandakuStyle] = useState<HandakutenStyle>(
    persistedState?.handakuStyle ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.handakuStyle
  );
  const [dakuOffsetX, setDakuOffsetX] = useState<number>(
    persistedState?.dakuOffsetX ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.dakuOffsetX
  );
  const [dakuOffsetY, setDakuOffsetY] = useState<number>(
    persistedState?.dakuOffsetY ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.dakuOffsetY
  );
  const [dakuBaseOffsetX, setDakuBaseOffsetX] = useState<number>(
    persistedState?.dakuBaseOffsetX ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.dakuBaseOffsetX ?? 0
  );
  const [dakuScale, setDakuScale] = useState<number>(
    persistedState?.dakuScale ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.dakuScale
  );
  const [dakuOverwrite, setDakuOverwrite] = useState<boolean>(
    persistedState?.dakuOverwrite ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.dakuOverwrite
  );
  const [dakuLinkComponentRef, setDakuLinkComponentRef] = useState<boolean>(
    persistedState?.dakuLinkComponentRef ?? Boolean(DEFAULT_SYNTHESIS_PERSISTED_STATE.dakuLinkComponentRef)
  );
  const [dakuPreviewChar, setDakuPreviewChar] = useState<string>('か');
  const [dakuPreviewKind, setDakuPreviewKind] = useState<'daku' | 'handaku'>('daku');

  // Small Kana State
  const [smallScope, setSmallScope] = useState<KanaScope>(
    persistedState?.smallScope ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.smallScope
  );
  const [smallScale, setSmallScale] = useState<number>(
    persistedState?.smallScale ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.smallScale
  );
  const [smallPlacement, setSmallPlacement] = useState<SmallKanaOptions['placement']>(
    persistedState?.smallPlacement ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.smallPlacement
  );
  const [smallOffsetX, setSmallOffsetX] = useState<number>(
    persistedState?.smallOffsetX ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.smallOffsetX
  );
  const [smallOffsetY, setSmallOffsetY] = useState<number>(
    persistedState?.smallOffsetY ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.smallOffsetY
  );
  const [smallWeightBoost, setSmallWeightBoost] = useState<number>(
    persistedState?.smallWeightBoost ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.smallWeightBoost
  );
  const [smallOverwrite, setSmallOverwrite] = useState<boolean>(
    persistedState?.smallOverwrite ?? DEFAULT_SYNTHESIS_PERSISTED_STATE.smallOverwrite
  );
  const [smallShrinkAdvanceWidth, setSmallShrinkAdvanceWidth] = useState<boolean>(
    persistedState?.smallShrinkAdvanceWidth ??
      Boolean(DEFAULT_SYNTHESIS_PERSISTED_STATE.smallShrinkAdvanceWidth)
  );
  const [smallPreviewChar, setSmallPreviewChar] = useState<string>('つ');

  // Missing Related Glyph Wizard Filters
  const [missingKindFilter, setMissingKindFilter] = useState<'all' | 'dakuten' | 'smallKana'>('all');
  const [missingScopeFilter, setMissingScopeFilter] = useState<KanaScope>('all');

  useEffect(() => {
    onPersistedStateChange?.({
      activeTab,
      dakuScope,
      dakuStyle,
      handakuStyle,
      dakuOffsetX,
      dakuOffsetY,
      dakuBaseOffsetX,
      dakuScale,
      dakuOverwrite,
      dakuLinkComponentRef,
      smallScope,
      smallScale,
      smallPlacement: smallPlacement || 'bottom-left',
      smallOffsetX,
      smallOffsetY,
      smallWeightBoost,
      smallOverwrite,
      smallShrinkAdvanceWidth,
    });
  }, [
    onPersistedStateChange,
    activeTab,
    dakuScope,
    dakuStyle,
    handakuStyle,
    dakuOffsetX,
    dakuOffsetY,
    dakuBaseOffsetX,
    dakuScale,
    dakuOverwrite,
    dakuLinkComponentRef,
    smallScope,
    smallScale,
    smallPlacement,
    smallOffsetX,
    smallOffsetY,
    smallWeightBoost,
    smallOverwrite,
    smallShrinkAdvanceWidth,
  ]);

  const updateProject = useMemo<(updater: (prev: FontProject) => FontProject) => void>(() => {
    if (onUpdateProject) return onUpdateProject;
    if (setProject) return setProject;
    return noopUpdateProject;
  }, [onUpdateProject, setProject]);

  const notify = useCallback(
    (msg: string, type: 'info' | 'success' | 'warning' | 'error' = 'info') => {
      if (showToast) {
        showToast(msg, type);
      } else if (onShowToast) {
        onShowToast(msg, type);
      }
    },
    [onShowToast, showToast]
  );

  const isTopModal = useIsTopModal();

  // Keyboard shortcut listener: Escape and F
  useEffect(() => {
    if (!isOpen || !isTopModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || e.repeat) return;
      const activeTag = document.activeElement?.tagName.toLowerCase();
      const isInput = activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';
      if (e.key === 'Escape') {
        e.preventDefault();
        if (isFullscreen) {
          setIsFullscreen(false);
        } else {
          onClose();
        }
      } else if (
        (e.key === 'f' || e.key === 'F') &&
        !isInput &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        e.preventDefault();
        setIsFullscreen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isTopModal, isFullscreen, onClose]);

  const unitsPerEm =
    project.metadata?.unitsPerEm && project.metadata.unitsPerEm > 0
      ? project.metadata.unitsPerEm
      : 1000;

  const dakuten = useDakutenSynthesis({
    project,
    unitsPerEm,
    dakuScope,
    dakuStyle,
    setDakuStyle,
    handakuStyle,
    setHandakuStyle,
    dakuOffsetX,
    dakuOffsetY,
    dakuBaseOffsetX,
    dakuScale,
    dakuOverwrite,
    dakuLinkComponentRef,
    dakuPreviewChar,
    setDakuPreviewChar,
    dakuPreviewKind,
    setDakuPreviewKind,
    isExecuting,
    setIsExecuting,
    commitAtomicBatch,
    commitBatchHistory,
    commitHistory,
    updateProject,
    onMetricsChanged,
    notify,
    onClose,
  });

  const smallKana = useSmallKanaSynthesis({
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
  });

  const missingWizard = useMissingRelatedWizard({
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
  });

  const dakuPreviewManualRef = useRef(false);
  const smallPreviewManualRef = useRef(false);

  const handleSelectDakuPreviewChar = useCallback((char: string) => {
    dakuPreviewManualRef.current = true;
    setDakuPreviewChar(char);
  }, []);

  const handleSelectSmallPreviewChar = useCallback((char: string) => {
    smallPreviewManualRef.current = true;
    setSmallPreviewChar(char);
  }, []);

  // Only reset on isOpen toggle when standalone (no persistedState prop supplied)
  const prevOpenForResetRef = useRef(isOpen);
  useEffect(() => {
    if (prevOpenForResetRef.current === isOpen) return;
    prevOpenForResetRef.current = isOpen;
    if (hasPersistence) return;
    setActiveTab('dakuten');
    setDakuScope('all');
    setDakuStyle('none');
    setHandakuStyle('none');
    setDakuOffsetX(0);
    setDakuOffsetY(0);
    setDakuBaseOffsetX(-40);
    setDakuScale(1.0);
    setDakuOverwrite(false);
    setDakuPreviewChar('か');
    setDakuPreviewKind('daku');
    setSmallScope('all');
    setSmallScale(0.72);
    setSmallPlacement('bottom-left');
    setSmallOffsetX(0);
    setSmallOffsetY(0);
    setSmallWeightBoost(4);
    setSmallOverwrite(false);
    setSmallShrinkAdvanceWidth(false);
    setSmallPreviewChar('つ');
    setMissingKindFilter('all');
    setMissingScopeFilter('all');
    dakuPreviewManualRef.current = false;
    smallPreviewManualRef.current = false;
  }, [isOpen, hasPersistence]);

  const prevOpenRef = useRef(false);
  const { availableDakutenSources } = dakuten;
  const { availableSmallSources } = smallKana;

  useEffect(() => {
    const justOpened = isOpen && !prevOpenRef.current;
    prevOpenRef.current = isOpen;
    if (!isOpen) return;

    const currentDaku = availableDakutenSources.find((s) => s.char === dakuPreviewChar);
    if (justOpened || !dakuPreviewManualRef.current) {
      if (!currentDaku?.hasContours) {
        const firstDrawnDaku = availableDakutenSources.find((s) => s.hasContours);
        if (firstDrawnDaku) {
          dakuPreviewManualRef.current = false;
          setDakuPreviewChar(firstDrawnDaku.char);
        } else if (!currentDaku && availableDakutenSources[0]) {
          dakuPreviewManualRef.current = false;
          setDakuPreviewChar(availableDakutenSources[0].char);
        }
      }
    }

    const currentSmall = availableSmallSources.find((s) => s.char === smallPreviewChar);
    if (justOpened || !smallPreviewManualRef.current) {
      if (!currentSmall?.hasContours) {
        const firstDrawnSmall = availableSmallSources.find((s) => s.hasContours);
        if (firstDrawnSmall) {
          smallPreviewManualRef.current = false;
          setSmallPreviewChar(firstDrawnSmall.char);
        } else if (!currentSmall && availableSmallSources[0]) {
          smallPreviewManualRef.current = false;
          setSmallPreviewChar(availableSmallSources[0].char);
        }
      }
    }
  }, [
    isOpen,
    dakuScope,
    smallScope,
    availableDakutenSources,
    availableSmallSources,
    dakuPreviewChar,
    smallPreviewChar,
  ]);

  const resetDakutenOffsets = useCallback(() => {
    setDakuOffsetX(0);
    setDakuOffsetY(0);
    setDakuBaseOffsetX(-40);
    setDakuScale(1.0);
    setDakuStyle('none');
    setHandakuStyle('none');
  }, []);

  const resetSmallKanaOffsets = useCallback(() => {
    setSmallScale(0.72);
    setSmallWeightBoost(4);
    setSmallPlacement('bottom-left');
    setSmallOffsetX(0);
    setSmallOffsetY(0);
    setSmallShrinkAdvanceWidth(false);
  }, []);

  return {
    activeTab,
    setActiveTab,
    isFullscreen,
    setIsFullscreen,
    dakuScope,
    setDakuScope,
    dakuStyle,
    setDakuStyle: dakuten.handleSelectDakuStyle,
    handakuStyle,
    setHandakuStyle: dakuten.handleSelectHandakuStyle,
    dakuOffsetX,
    setDakuOffsetX,
    dakuOffsetY,
    setDakuOffsetY,
    dakuBaseOffsetX,
    setDakuBaseOffsetX,
    dakuScale,
    setDakuScale,
    dakuOverwrite,
    setDakuOverwrite,
    dakuLinkComponentRef,
    setDakuLinkComponentRef,
    dakuPreviewChar,
    setDakuPreviewChar: handleSelectDakuPreviewChar,
    dakuPreviewKind,
    setDakuPreviewKind,
    availableDakutenSources: dakuten.availableDakutenSources,
    standaloneAccentState: {
      hasDaku: isGlyphCompleted(project.glyphs[0x309b]),
      hasHandaku: isGlyphCompleted(project.glyphs[0x309c]),
    },
    dakutenPreviewSvgPath: dakuten.dakutenPreviewSvgPath,
    dakutenPreviewMeta: dakuten.dakutenPreviewMeta,
    dakutenTargetCount: dakuten.dakutenTargetCount,
    dakutenOverwriteCount: dakuten.dakutenOverwriteCount,
    dakutenLockedCount: dakuten.dakutenLockedCount,
    resetDakutenOffsets,
    handleExecuteDakutenBatch: dakuten.handleExecuteDakutenBatch,
    isExecuting,
    smallScope,
    setSmallScope,
    smallScale,
    setSmallScale,
    smallPlacement,
    setSmallPlacement,
    smallOffsetX,
    setSmallOffsetX,
    smallOffsetY,
    setSmallOffsetY,
    smallWeightBoost,
    setSmallWeightBoost,
    smallOverwrite,
    setSmallOverwrite,
    smallShrinkAdvanceWidth,
    setSmallShrinkAdvanceWidth,
    smallPreviewChar,
    setSmallPreviewChar: handleSelectSmallPreviewChar,
    availableSmallSources: smallKana.availableSmallSources,
    smallKanaPreviewPaths: smallKana.smallKanaPreviewPaths,
    smallKanaPreviewMeta: smallKana.smallKanaPreviewMeta,
    smallKanaTargetCount: smallKana.smallKanaTargetCount,
    smallKanaOverwriteCount: smallKana.smallKanaOverwriteCount,
    smallKanaLockedCount: smallKana.smallKanaLockedCount,
    resetSmallKanaOffsets,
    handleExecuteSmallKanaBatch: smallKana.handleExecuteSmallKanaBatch,
    missingCandidatesCount: missingWizard.missingCandidatesCount,
    missingLockedSkippedCount: missingWizard.missingLockedSkippedCount,
    filteredMissingCandidates: missingWizard.filteredMissingCandidates,
    selectedFilteredMissingCandidates: missingWizard.selectedFilteredMissingCandidates,
    selectedMissingIds: missingWizard.selectedMissingIds,
    missingKindFilter,
    setMissingKindFilter,
    missingScopeFilter,
    setMissingScopeFilter,
    handleToggleMissingCandidate: missingWizard.handleToggleMissingCandidate,
    handleSelectAllFilteredMissing: missingWizard.handleSelectAllFilteredMissing,
    handleClearAllFilteredMissing: missingWizard.handleClearAllFilteredMissing,
    missingWizardSynthesisOptions: missingWizard.missingWizardSynthesisOptions,
    handleExecuteMissingRelatedBatch: missingWizard.handleExecuteMissingRelatedBatch,
    unitsPerEm,
  };
}
