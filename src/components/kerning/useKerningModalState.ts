import React, { useState, useMemo, useRef } from 'react';
import { FontProject } from '../../types';
import {
  KERNING_PRESET_GROUPS,
  SidebearingBatchOptions,
  SidebearingChangeDetail,
} from '../../utils/metricsHelper';
import { DEFAULT_UPM, resolveCanvasMetrics } from '../../utils/font/constants';
import { useIsTopModal } from '../modals/ModalStackFrame';
import {
  applyKerningPresetGroupAction,
  runSidebearingBatchAction,
} from './kerningSidebearingAndPreset';
import { useKerningScan } from './useKerningScan';
import {
  addCustomKerningPairAction,
  applySelectedScanCandidatesAction,
  removeKerningPairAction,
  runAutoKernAllPairsAction,
  updateKerningPairValueAction,
} from './kerningPairActions';
import { useKerningModalDerived } from './useKerningModalDerived';
import { useKerningModalEffects } from './useKerningModalEffects';

export interface UseKerningModalStateParams {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  setProject?: React.Dispatch<React.SetStateAction<FontProject>>;
  onUpdateProject?: (updater: (prev: FontProject) => FontProject) => void;
  showToast?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  onShowToast?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  commitHistory?: (targetUnicode?: number) => void;
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  commitProjectHistory?: () => void;
  initialTab?: 'kerning' | 'groups' | 'scan' | 'sidebearing';
  onMetricsChanged?: (reason: string) => void;
}

export function useKerningModalState({
  isOpen,
  onClose,
  project,
  setProject,
  onUpdateProject,
  showToast,
  onShowToast,
  commitHistory,
  commitBatchHistory,
  commitAtomicBatch,
  commitProjectHistory,
  initialTab,
  onMetricsChanged,
}: UseKerningModalStateParams) {
  const upm =
    project.metadata?.unitsPerEm && project.metadata.unitsPerEm > 0
      ? project.metadata.unitsPerEm
      : DEFAULT_UPM;
  const emScale = upm / 1000;
  const resolvedMetrics = useMemo(
    () => resolveCanvasMetrics(project.metadata, upm),
    [project.metadata, upm]
  );
  const pixelOptions = useMemo(
    () => ({
      ascender: project.metadata?.ascender,
      descender: project.metadata?.descender,
      pixelFontSettings: project.pixelFontSettings,
    }),
    [project.metadata?.ascender, project.metadata?.descender, project.pixelFontSettings]
  );
  const [activeTab, setActiveTab] = useState<'kerning' | 'groups' | 'scan' | 'sidebearing'>(
    initialTab || 'kerning'
  );

  // Unified updater function supporting both prop styles
  const updateProject = useMemo(() => {
    if (onUpdateProject) return onUpdateProject;
    if (setProject) return setProject;
    return (_updater: (prev: FontProject) => FontProject) => {};
  }, [onUpdateProject, setProject]);

  // Kerning-only changes are project-level config: register them in the
  // project history before applying so Ctrl+Z can restore them.
  const commitKerningHistory = useMemo(
    () => () => commitProjectHistory?.(),
    [commitProjectHistory]
  );

  const notify = (msg: string, type: 'info' | 'success' | 'warning' | 'error' = 'info') => {
    if (showToast) {
      showToast(msg, type);
    } else if (onShowToast) {
      onShowToast(msg, type);
    }
  };
  const notifyRef = useRef(notify);
  notifyRef.current = notify;

  // -------------------------------------------------------------
  // Kerning Pairs State
  // -------------------------------------------------------------
  const [selectedPairKey, setSelectedPairKey] = useState<string>('「,「');
  const [customLeft, setCustomLeft] = useState<string>('');
  const [customRight, setCustomRight] = useState<string>('');
  const [customValue, setCustomValue] = useState<number>(() => Math.round(-100 * emScale));
  const [sampleText, setSampleText] = useState<string>('「こんにちは」AVANT-GARDE 110番');
  const [autoKernOverwrite, setAutoKernOverwrite] = useState<boolean>(false);
  const [autoKernTargetGap, setAutoKernTargetGap] = useState<number>(() => Math.round(40 * emScale));
  const [autoKernMinDelta, setAutoKernMinDelta] = useState<number>(() => Math.round(15 * emScale));
  const [pairSearchQuery, setPairSearchQuery] = useState<string>('');
  const [sbLastSummary, setSbLastSummary] = useState<SidebearingChangeDetail[]>([]);

  // Class Kerning State
  const [newGroupName, setNewGroupName] = useState<string>('');
  const [newGroupSide, setNewGroupSide] = useState<'left' | 'right'>('left');
  const [newGroupChars, setNewGroupChars] = useState<string>('');
  const [selectedLeftGroupId, setSelectedLeftGroupId] = useState<string>('');
  const [selectedRightGroupId, setSelectedRightGroupId] = useState<string>('');
  const [newClassPairAmount, setNewClassPairAmount] = useState<number>(() => Math.round(-40 * emScale));
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editingGroupChars, setEditingGroupChars] = useState<string>('');

  // Sidebearing State
  const [sbScope, setSbScope] = useState<SidebearingBatchOptions['scope']>('all');
  const [sbMode, setSbMode] = useState<SidebearingBatchOptions['mode']>('center');
  const [sbLsb, setSbLsb] = useState<number>(Math.round(60 * emScale));
  const [sbRsb, setSbRsb] = useState<number>(Math.round(60 * emScale));
  const [sbTargetAdvance, setSbTargetAdvance] = useState<number>(upm);
  const [sbOffsetDelta, setSbOffsetDelta] = useState<number>(0);
  const [sbPreviewChar, setSbPreviewChar] = useState<string>('あ');
  const [includeIvsInSidebearings, setIncludeIvsInSidebearings] = useState<boolean>(true);

  // Fullscreen & Clear confirmation state
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isConfirmingClearAll, setIsConfirmingClearAll] = useState<boolean>(false);

  // Drag-session ref so dragging the slider or glyph preview pushes ONE undo entry instead of every frame
  const hasCommittedSliderHistoryRef = useRef<boolean>(false);
  const pairCompareSvgRef = useRef<SVGSVGElement | null>(null);
  const dragKernSessionRef = useRef<{
    startClientX: number;
    startKern: number;
    vbWidth: number;
    svgPixelWidth: number;
  } | null>(null);

  const dragCleanupRef = useRef<(() => void) | null>(null);

  const isTopModal = useIsTopModal();

  const derived = useKerningModalDerived({
    project,
    upm,
    emScale,
    activeTab,
    selectedPairKey,
    pairSearchQuery,
    sbPreviewChar,
  });


  // Auto-Scan Suggestions (Web Worker with sync fallback)
  const scan = useKerningScan({
    isOpen,
    isScanTabActive: activeTab === 'scan',
    project,
    upm,
    emScale,
    effectiveKerningByCodePair: derived.effectiveKerningByCodePair,
    kerningPairs: derived.kerningPairs,
    notifyRef,
  });

  useKerningModalEffects({
    isOpen,
    isTopModal,
    isFullscreen,
    setIsFullscreen,
    onClose,
    initialTab,
    setActiveTab,
    project,
    upm,
    kerningPairs: derived.kerningPairs,
    effectiveKerningByCodePair: derived.effectiveKerningByCodePair,
    selectedPairKey,
    setSelectedPairKey,
    leftKerningGroups: derived.leftKerningGroups,
    rightKerningGroups: derived.rightKerningGroups,
    selectedLeftGroupId,
    setSelectedLeftGroupId,
    selectedRightGroupId,
    setSelectedRightGroupId,
    hasCommittedSliderHistoryRef,
    dragCleanupRef,
    setCustomValue,
    setAutoKernTargetGap,
    setAutoKernMinDelta,
    setNewClassPairAmount,
    setScanThresholdUnits: scan.setScanThresholdUnits,
    setSbLsb,
    setSbRsb,
    setSbTargetAdvance,
    setSbOffsetDelta,
  });

  const kernSliderMin = Math.round(-300 * emScale);
  const kernSliderMax = Math.round(150 * emScale);
  const kernSliderStep = Math.max(1, Math.round(5 * emScale));

  // A saved value can sit outside the slider range (the saved value has
  // no range limit). In that case the number input keeps the value
  // instead of clamping it to the range edge (L19).
  const isPairValueOutOfRange =
    derived.currentPairValue < kernSliderMin || derived.currentPairValue > kernSliderMax;

  const beginSliderHistorySession = () => {
    if (!hasCommittedSliderHistoryRef.current) {
      commitKerningHistory();
      hasCommittedSliderHistoryRef.current = true;
    }
  };

  // Add or update kerning pair (syncs customKerningPairs override if present)
  const handleUpdateKerningValue = (val: number) =>
    updateKerningPairValueAction({
      val,
      project,
      pairGlyphs: derived.pairGlyphs,
      matchedRegisteredKey: derived.matchedRegisteredKey,
      selectedPairKey,
      hasCommittedSliderHistory: hasCommittedSliderHistoryRef.current,
      commitKerningHistory,
      updateProject,
      setSelectedPairKey,
      onMetricsChanged,
      notify,
    });

  // Add custom kerning pair
  const handleAddCustomPair = () =>
    addCustomKerningPairAction({
      customLeft,
      customRight,
      customValue,
      project,
      kerningPairs: derived.kerningPairs,
      commitKerningHistory,
      updateProject,
      setSelectedPairKey,
      setCustomLeft,
      setCustomRight,
      onMetricsChanged,
      notify,
    });

  // Remove kerning pair (or disable custom-only OpenType pair)
  const handleRemovePair = (key: string, isCustomOnly?: boolean) =>
    removeKerningPairAction({
      key,
      isCustomOnly,
      classKerningByCodePair: derived.classKerningByCodePair,
      commitKerningHistory,
      updateProject,
      onMetricsChanged,
      notify,
    });

  // Apply preset group
  const handleApplyPresetGroup = (group: (typeof KERNING_PRESET_GROUPS)[0]) =>
    applyKerningPresetGroupAction({
      group,
      project,
      emScale,
      commitKerningHistory,
      updateProject,
      onMetricsChanged,
      notify,
    });

  // FontForge AutoKern algorithm execution across preset + existing registered pairs
  const handleAutoKernAllPairs = () =>
    runAutoKernAllPairsAction({
      project,
      autoKernTargetGap,
      autoKernMinDelta,
      autoKernOverwrite,
      upm,
      pixelOptions,
      customKerningAmountByCodePair: derived.customKerningAmountByCodePair,
      classKerningByCodePair: derived.classKerningByCodePair,
      commitKerningHistory,
      updateProject,
      onMetricsChanged,
      notify,
    });

  // Batch register checked scan suggestions
  const handleApplySelectedScanCandidates = () =>
    applySelectedScanCandidatesAction({
      filteredScanCandidates: scan.filteredScanCandidates,
      scanSelectedKeys: scan.scanSelectedKeys,
      commitKerningHistory,
      updateProject,
      onMetricsChanged,
      notify,
    });

  // Execute Batch Sidebearings
  const handleExecuteSidebearingBatch = () => {
    const batchOpts: SidebearingBatchOptions = {
      scope: sbScope,
      mode: sbMode,
      lsb: sbLsb,
      rsb: sbRsb,
      targetAdvance: sbTargetAdvance,
      offsetDelta: sbOffsetDelta,
      unitsPerEm: upm,
      pixelOptions,
    };

    runSidebearingBatchAction({
      project,
      batchOpts,
      includeIvsInSidebearings,
      ivsVariantCount: derived.ivsVariantCount,
      commitAtomicBatch,
      commitBatchHistory,
      commitHistory,
      updateProject,
      setSbLastSummary,
      onMetricsChanged,
      notify,
    });
  };

  const handleRightGlyphPointerDown = (e: React.PointerEvent<SVGGElement>) => {
    if (!derived.canAdjustSelectedPair) return;
    const svgEl = pairCompareSvgRef.current;
    if (!svgEl) return;
    e.preventDefault();
    const rect = svgEl.getBoundingClientRect();
    if (rect.width <= 0) return;

    beginSliderHistorySession();
    dragKernSessionRef.current = {
      startClientX: e.clientX,
      startKern: derived.currentPairValue,
      vbWidth: derived.pairComparisonLayout.vbWidth,
      svgPixelWidth: rect.width,
    };

    const handleMove = (moveEvt: PointerEvent) => {
      const sess = dragKernSessionRef.current;
      if (!sess) return;
      const dxPx = moveEvt.clientX - sess.startClientX;
      const dxUnits = (dxPx / sess.svgPixelWidth) * sess.vbWidth;
      const minBound = Math.round(kernSliderMin * 2);
      const maxBound = Math.round(kernSliderMax * 2);
      const nextKern = Math.max(minBound, Math.min(maxBound, Math.round(sess.startKern + dxUnits)));
      handleUpdateKerningValue(nextKern);
    };

    dragCleanupRef.current?.();
    const cleanup = () => {
      dragKernSessionRef.current = null;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      if (dragCleanupRef.current === cleanup) {
        dragCleanupRef.current = null;
      }
    };

    dragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  };

  return {
    upm,
    emScale,
    resolvedMetrics,
    pixelOptions,
    activeTab,
    setActiveTab,
    updateProject,
    commitKerningHistory,
    notify,
    selectedPairKey,
    setSelectedPairKey,
    customLeft,
    setCustomLeft,
    customRight,
    setCustomRight,
    customValue,
    setCustomValue,
    sampleText,
    setSampleText,
    autoKernOverwrite,
    setAutoKernOverwrite,
    autoKernTargetGap,
    setAutoKernTargetGap,
    autoKernMinDelta,
    setAutoKernMinDelta,
    pairSearchQuery,
    setPairSearchQuery,
    sbLastSummary,
    newGroupName,
    setNewGroupName,
    newGroupSide,
    setNewGroupSide,
    newGroupChars,
    setNewGroupChars,
    selectedLeftGroupId,
    setSelectedLeftGroupId,
    selectedRightGroupId,
    setSelectedRightGroupId,
    newClassPairAmount,
    setNewClassPairAmount,
    editingGroupId,
    setEditingGroupId,
    editingGroupChars,
    setEditingGroupChars,
    sbScope,
    setSbScope,
    sbMode,
    setSbMode,
    sbLsb,
    setSbLsb,
    sbRsb,
    setSbRsb,
    sbTargetAdvance,
    setSbTargetAdvance,
    sbOffsetDelta,
    setSbOffsetDelta,
    sbPreviewChar,
    setSbPreviewChar,
    includeIvsInSidebearings,
    setIncludeIvsInSidebearings,
    isFullscreen,
    setIsFullscreen,
    isConfirmingClearAll,
    setIsConfirmingClearAll,
    pairCompareSvgRef,
    scan,
    ...derived,
    kernSliderMin,
    kernSliderMax,
    kernSliderStep,
    isPairValueOutOfRange,
    beginSliderHistorySession,
    handleUpdateKerningValue,
    handleAddCustomPair,
    handleRemovePair,
    handleApplyPresetGroup,
    handleAutoKernAllPairs,
    handleApplySelectedScanCandidates,
    handleExecuteSidebearingBatch,
    handleRightGlyphPointerDown,
  };
}
