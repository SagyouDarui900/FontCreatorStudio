import React, { useState, useMemo, useEffect, useRef } from 'react';
import { ExternalLink } from 'lucide-react';
import { FontProject } from '../types';
import {
  KERNING_PRESET_GROUPS,
  SidebearingBatchOptions,
  SidebearingChangeDetail,
} from '../utils/metricsHelper';
import { DEFAULT_UPM, resolveCanvasMetrics } from '../utils/font/constants';
import { isGlyphCompleted, resolveGlyphContoursForTools } from '../utils/glyphCompletion';
import { parseKerningPairKey } from '../utils/font/validation';
import {
  buildEffectiveKerningByCodePair,
  codePairKey,
  countActiveClassKerningRules,
  countDistinctKerningPairs,
  expandClassKerningToCodePairMap,
} from '../utils/kerningPairs';

import { ThemeMode, getThemeClasses, isLightTheme } from '../utils/theme';
import { useIsTopModal } from './modals/ModalStackFrame';
import { ModalShell } from './modals/ModalShell';
import { ModalFooter } from './modals/ModalFooter';
import { ModalTabs } from './modals/ModalTabs';
import {
  findPairKeyInMap,
  formatKerningPairKey,
  hasDrawableGlyph,
  safeCharFromCode,
} from './kerning/kerningModalHelpers';
import {
  applyKerningPresetGroupAction,
  runSidebearingBatchAction,
} from './kerning/kerningSidebearingAndPreset';
import { useKerningScan } from './kerning/useKerningScan';
import {
  buildRegisteredPairEntries,
  computePairComparisonLayout,
  computeSampleTextLayout,
  filterRegisteredPairEntries,
} from './kerning/kerningPairLayout';
import {
  addCustomKerningPairAction,
  applySelectedScanCandidatesAction,
  removeKerningPairAction,
  runAutoKernAllPairsAction,
  updateKerningPairValueAction,
} from './kerning/kerningPairActions';
import { KerningPairsTab } from './kerning/KerningPairsTab';
import { KerningScanTab } from './kerning/KerningScanTab';
import { KerningGroupsTab } from './kerning/KerningGroupsTab';
import { KerningSidebearingTab } from './kerning/KerningSidebearingTab';

interface KerningModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  setProject?: React.Dispatch<React.SetStateAction<FontProject>>;
  onUpdateProject?: (updater: (prev: FontProject) => FontProject) => void;
  showToast?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  onShowToast?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  theme: ThemeMode;
  /** Commit history for one glyph (target unicode) before sidebearing batch changes. */
  commitHistory?: (targetUnicode?: number) => void;
  /** Batched history commit for sidebearing changes across multiple glyphs. */
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  /** Atomic batched history commit across multiple glyphs with shared batchId. */
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  /** Commit project-level config history before kerning changes. */
  commitProjectHistory?: () => void;
  /** Initial active tab when modal opens. */
  initialTab?: 'kerning' | 'groups' | 'scan' | 'sidebearing';
  /** Notify parent that metrics/palt derived data may be stale. */
  onMetricsChanged?: (reason: string) => void;
  /** Whether metrics changed elsewhere and palt recalculation is recommended. */
  metricsStaleNotice?: boolean;
  /** Open OpenType features modal (e.g. GPOS / palt). */
  onOpenOpenTypeFeatures?: () => void;
  /** Open Mojikumi studio modal to verify typesetting. */
  onOpenMojikumiStudio?: () => void;
  /** Open Live Metrics Window modal. */
  onOpenMetricsWindow?: () => void;
}



export const KerningModal: React.FC<KerningModalProps> = ({
  isOpen,
  onClose,
  project,
  setProject,
  onUpdateProject,
  showToast,
  onShowToast,
  theme,
  commitHistory,
  commitBatchHistory,
  commitAtomicBatch,
  commitProjectHistory,
  initialTab,
  onMetricsChanged,
  metricsStaleNotice,
  onOpenOpenTypeFeatures,
  onOpenMojikumiStudio,
  onOpenMetricsWindow,
}) => {
  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);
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

  const availablePreviewChars = useMemo(() => {
    if (activeTab !== 'sidebearing') return [];
    const chars = ['あ', 'い', 'か', '漢', '字', 'A', '1'];
    const completedChars: string[] = [];
    for (const g of Object.values(project.glyphs)) {
      if (!isGlyphCompleted(g)) continue;
      const ch = g.char || safeCharFromCode(g.unicode);
      if (ch) completedChars.push(ch);
      if (completedChars.length >= 12) break;
    }
    return Array.from(new Set([...chars, ...completedChars]));
  }, [project.glyphs, activeTab]);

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
  const kerningPairs = useMemo(() => project.kerning || {}, [project.kerning]);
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
  const kerningGroups = useMemo(() => project.kerningGroups || [], [project.kerningGroups]);
  const kerningClassPairs = useMemo(() => project.kerningClassPairs || [], [project.kerningClassPairs]);
  const [newGroupName, setNewGroupName] = useState<string>('');
  const [newGroupSide, setNewGroupSide] = useState<'left' | 'right'>('left');
  const [newGroupChars, setNewGroupChars] = useState<string>('');
  const [selectedLeftGroupId, setSelectedLeftGroupId] = useState<string>('');
  const [selectedRightGroupId, setSelectedRightGroupId] = useState<string>('');
  const [newClassPairAmount, setNewClassPairAmount] = useState<number>(() => Math.round(-40 * emScale));
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editingGroupChars, setEditingGroupChars] = useState<string>('');

  // Fullscreen & Clear confirmation state
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isConfirmingClearAll, setIsConfirmingClearAll] = useState<boolean>(false);

  // Drag-session ref so dragging the slider or glyph preview pushes ONE undo entry instead of every frame
  const hasCommittedSliderHistoryRef = useRef<boolean>(false);
  const wasOpenRef = useRef<boolean>(false);
  const pairCompareSvgRef = useRef<SVGSVGElement | null>(null);
  const dragKernSessionRef = useRef<{
    startClientX: number;
    startKern: number;
    vbWidth: number;
    svgPixelWidth: number;
  } | null>(null);

  const dragCleanupRef = useRef<(() => void) | null>(null);
  const prevUpmRef = useRef<number>(upm);

  const isTopModal = useIsTopModal();

  // Reset drag-session commit flag on pointer release / blur / pair change,
  // and remove any active preview-drag window listeners on unmount.
  useEffect(() => {
    const endSession = () => {
      hasCommittedSliderHistoryRef.current = false;
    };
    window.addEventListener('pointerup', endSession);
    window.addEventListener('pointercancel', endSession);
    window.addEventListener('blur', endSession);
    return () => {
      window.removeEventListener('pointerup', endSession);
      window.removeEventListener('pointercancel', endSession);
      window.removeEventListener('blur', endSession);
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, []);

  useEffect(() => {
    hasCommittedSliderHistoryRef.current = false;
  }, [selectedPairKey]);

  // Effective kerning map combining project.kerning + enabled OpenType customKerningPairs (matches compilerCore).
  // The custom pairs win, so the slider, the pair comparison preview,
  // the sample text and the pair count all read this same map (M23).
  const effectiveKerningByCodePair = useMemo(
    () =>
      buildEffectiveKerningByCodePair(
        kerningPairs,
        project.openTypeFeatures?.customKerningPairs,
        project.openTypeFeatures?.enabled !== false,
        kerningGroups,
        kerningClassPairs
      ),
    [kerningPairs, project.openTypeFeatures, kerningGroups, kerningClassPairs]
  );

  // Auto-Scan Suggestions (Web Worker with sync fallback)
  const {
    scanTargetGapPct,
    setScanTargetGapPct,
    scanThresholdUnits,
    setScanThresholdUnits,
    scanFilter,
    setScanFilter,
    scanSelectedKeys,
    setScanSelectedKeys,
    scanCandidates,
    filteredScanCandidates,
    isAutoScanning,
    autoScanProgress,
    abortScan,
    refreshScan,
  } = useKerningScan({
    isOpen,
    isScanTabActive: activeTab === 'scan',
    project,
    upm,
    emScale,
    effectiveKerningByCodePair,
    kerningPairs,
    notifyRef,
  });

  // Select first registered pair (if any) when opening modal so we don't land on phantom '「,「'
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      if (initialTab) {
        setActiveTab(initialTab);
      }
      const keys = Object.keys(kerningPairs);
      const parsedSel = parseKerningPairKey(selectedPairKey);
      const selInEffective =
        parsedSel.left !== null &&
        parsedSel.right !== null &&
        effectiveKerningByCodePair.has(codePairKey(parsedSel.left, parsedSel.right));
      if (keys.length > 0 && !(selectedPairKey in kerningPairs) && !selInEffective) {
        setSelectedPairKey(keys[0]);
      } else if (keys.length === 0 && !selInEffective) {
        // Pick first preset whose characters both have drawable glyphs, else keep current
        for (const group of KERNING_PRESET_GROUPS) {
          const available = group.pairs.find((p) => {
            const lc = p.left.codePointAt(0);
            const rc = p.right.codePointAt(0);
            return Boolean(
              lc &&
                rc &&
                isGlyphCompleted(project.glyphs[lc]) &&
                isGlyphCompleted(project.glyphs[rc])
            );
          });
          if (available) {
            setSelectedPairKey(formatKerningPairKey(available.left, available.right));
            break;
          }
        }
      }
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, kerningPairs, effectiveKerningByCodePair, selectedPairKey, project.glyphs, initialTab]);

  // Rescale local font-unit inputs when project UPM changes after mount
  useEffect(() => {
    const prevUpm = prevUpmRef.current;
    if (prevUpm > 0 && upm > 0 && prevUpm !== upm) {
      const ratio = upm / prevUpm;
      setCustomValue((v) => Math.round(v * ratio));
      setAutoKernTargetGap((v) => Math.round(v * ratio));
      setAutoKernMinDelta((v) => Math.max(1, Math.round(v * ratio)));
      setNewClassPairAmount((v) => Math.round(v * ratio));
      setScanThresholdUnits((v) => Math.max(1, Math.round(v * ratio)));
      setSbLsb((v) => Math.round(v * ratio));
      setSbRsb((v) => Math.round(v * ratio));
      setSbTargetAdvance((v) => Math.round(v * ratio));
      setSbOffsetDelta((v) => Math.round(v * ratio));
      prevUpmRef.current = upm;
    }
  }, [upm]);

  // Keyboard shortcut listener: Escape and F
  useEffect(() => {
    if (!isOpen || !isTopModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      const activeTag = document.activeElement?.tagName.toLowerCase();
      const isInput = activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select';
      if (e.key === 'Escape') {
        if (e.repeat) return;
        e.preventDefault();
        if (isFullscreen) {
          setIsFullscreen(false);
        } else {
          onClose();
        }
      } else if (
        (e.key === 'f' || e.key === 'F') &&
        !isInput &&
        !e.repeat &&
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

  // Number of distinct active pairs, the same count the OpenType
  // features modal shows (project.kerning + custom pairs, deduped by
  // code pair). Used by the tab badge and the footer.
  const effectiveKerningPairCount = useMemo(
    () =>
      countDistinctKerningPairs(
        kerningPairs,
        project.openTypeFeatures?.customKerningPairs,
        project.openTypeFeatures?.enabled !== false,
        kerningGroups,
        kerningClassPairs
      ),
    [kerningPairs, project.openTypeFeatures, kerningGroups, kerningClassPairs]
  );

  const classKerningStats = useMemo(
    () => countActiveClassKerningRules(kerningGroups, kerningClassPairs),
    [kerningGroups, kerningClassPairs]
  );

  const classKerningByCodePair = useMemo(
    () => expandClassKerningToCodePairMap(kerningGroups, kerningClassPairs),
    [kerningGroups, kerningClassPairs]
  );

  const leftKerningGroups = useMemo(
    () => kerningGroups.filter((g) => g.side === 'left'),
    [kerningGroups]
  );
  const rightKerningGroups = useMemo(
    () => kerningGroups.filter((g) => g.side === 'right'),
    [kerningGroups]
  );

  useEffect(() => {
    if (leftKerningGroups.length > 0 && !leftKerningGroups.some((g) => g.id === selectedLeftGroupId)) {
      setSelectedLeftGroupId(leftKerningGroups[0].id);
    }
    if (rightKerningGroups.length > 0 && !rightKerningGroups.some((g) => g.id === selectedRightGroupId)) {
      setSelectedRightGroupId(rightKerningGroups[0].id);
    }
  }, [leftKerningGroups, rightKerningGroups, selectedLeftGroupId, selectedRightGroupId]);

  // Selected pair character glyphs (supports vector + pixel-only glyphs)
  const pairGlyphs = useMemo(() => {
    const { left, right } = parseKerningPairKey(selectedPairKey);
    const leftChar = safeCharFromCode(left);
    const rightChar = safeCharFromCode(right);
    const leftGlyph = left ? project.glyphs[left] : null;
    const rightGlyph = right ? project.glyphs[right] : null;
    const leftContours = leftGlyph
      ? resolveGlyphContoursForTools(leftGlyph, project.metadata, project.pixelFontSettings)
      : [];
    const rightContours = rightGlyph
      ? resolveGlyphContoursForTools(rightGlyph, project.metadata, project.pixelFontSettings)
      : [];

    return {
      leftCode: left,
      rightCode: right,
      leftChar,
      rightChar,
      leftGlyph,
      rightGlyph,
      leftContours,
      rightContours,
      leftDrawable: hasDrawableGlyph(leftGlyph),
      rightDrawable: hasDrawableGlyph(rightGlyph),
    };
  }, [selectedPairKey, project.glyphs, project.metadata, project.pixelFontSettings]);

  const matchedRegisteredKey = useMemo(() => {
    if (!pairGlyphs.leftCode || !pairGlyphs.rightCode) return null;
    return findPairKeyInMap(kerningPairs, pairGlyphs.leftCode, pairGlyphs.rightCode);
  }, [kerningPairs, pairGlyphs.leftCode, pairGlyphs.rightCode]);

  const isSelectedPairRegistered = Boolean(matchedRegisteredKey);

  // Recommended preset (if any) without pretending it is already registered
  const recommendedPresetValue = useMemo(() => {
    if (!pairGlyphs.leftChar || !pairGlyphs.rightChar) return null;
    for (const group of KERNING_PRESET_GROUPS) {
      const match = group.pairs.find(
        (p) => p.left === pairGlyphs.leftChar && p.right === pairGlyphs.rightChar
      );
      if (match) return Math.round(match.defaultVal * emScale);
    }
    return null;
  }, [pairGlyphs.leftChar, pairGlyphs.rightChar, emScale]);

  // The value the slider and the pair comparison preview show: the
  // effective value (custom pair wins), the same value the sample text
  // preview and the export use. A pair that only exists as a custom
  // pair shows its custom value instead of 0.
  const currentPairValue = useMemo(() => {
    if (pairGlyphs.leftCode && pairGlyphs.rightCode) {
      const effective = effectiveKerningByCodePair.get(
        codePairKey(pairGlyphs.leftCode, pairGlyphs.rightCode)
      );
      if (effective !== undefined) return effective;
    }
    return 0;
  }, [pairGlyphs.leftCode, pairGlyphs.rightCode, effectiveKerningByCodePair]);

  // True when the selected pair has an effective value at all, even if
  // it only exists as an OpenType custom pair.
  const hasEffectivePairValue = Boolean(
    pairGlyphs.leftCode &&
      pairGlyphs.rightCode &&
      effectiveKerningByCodePair.has(codePairKey(pairGlyphs.leftCode, pairGlyphs.rightCode))
  );

  const openTypeEnabled = project.openTypeFeatures?.enabled !== false;

  const customKerningAmountByCodePair = useMemo(() => {
    const map = new Map<string, number>();
    if (!openTypeEnabled) return map;
    for (const cp of project.openTypeFeatures?.customKerningPairs || []) {
      if (cp.enabled && Number.isFinite(cp.amount)) {
        map.set(codePairKey(cp.firstUnicode, cp.secondUnicode), cp.amount);
      }
    }
    return map;
  }, [openTypeEnabled, project.openTypeFeatures?.customKerningPairs]);

  const registeredPairEntries = useMemo(
    () =>
      buildRegisteredPairEntries({
        kerningPairs,
        openTypeEnabled,
        customKerningPairs: project.openTypeFeatures?.customKerningPairs,
        customKerningAmountByCodePair,
        classKerningByCodePair,
      }),
    [
      kerningPairs,
      openTypeEnabled,
      project.openTypeFeatures?.customKerningPairs,
      customKerningAmountByCodePair,
      classKerningByCodePair,
    ]
  );

  const selectedPairEntry = useMemo(() => {
    if (!pairGlyphs.leftCode || !pairGlyphs.rightCode) return undefined;
    const targetCp = codePairKey(pairGlyphs.leftCode, pairGlyphs.rightCode);
    return registeredPairEntries.find((entry) => {
      const { left, right } = parseKerningPairKey(entry.pairKey);
      return left !== null && right !== null && codePairKey(left, right) === targetCp;
    });
  }, [pairGlyphs.leftCode, pairGlyphs.rightCode, registeredPairEntries]);

  const canAdjustSelectedPair = Boolean(
    pairGlyphs.leftCode &&
      pairGlyphs.rightCode &&
      pairGlyphs.leftGlyph &&
      pairGlyphs.rightGlyph &&
      pairGlyphs.leftDrawable &&
      pairGlyphs.rightDrawable
  );

  // -------------------------------------------------------------
  // Sidebearing State
  // -------------------------------------------------------------
  const [sbScope, setSbScope] = useState<SidebearingBatchOptions['scope']>('all');
  const [sbMode, setSbMode] = useState<SidebearingBatchOptions['mode']>('center');
  const [sbLsb, setSbLsb] = useState<number>(Math.round(60 * emScale));
  const [sbRsb, setSbRsb] = useState<number>(Math.round(60 * emScale));
  const [sbTargetAdvance, setSbTargetAdvance] = useState<number>(upm);
  const [sbOffsetDelta, setSbOffsetDelta] = useState<number>(0);
  const [sbPreviewChar, setSbPreviewChar] = useState<string>('あ');
  const [includeIvsInSidebearings, setIncludeIvsInSidebearings] = useState<boolean>(true);
  const ivsVariantCount = useMemo(
    () => Object.keys(project.ivsVariants || {}).length,
    [project.ivsVariants]
  );

  // Preview Glyph for Sidebearings (supports vector + pixel-only glyphs)
  const sbPreviewGlyph = useMemo(() => {
    const code = sbPreviewChar.codePointAt(0);
    if (!code) return null;
    return project.glyphs[code] || null;
  }, [sbPreviewChar, project.glyphs]);

  const sbPreviewContours = useMemo(() => {
    if (!sbPreviewGlyph) return [];
    return resolveGlyphContoursForTools(
      sbPreviewGlyph,
      project.metadata,
      project.pixelFontSettings
    );
  }, [sbPreviewGlyph, project.metadata, project.pixelFontSettings]);

  const pairComparisonLayout = useMemo(
    () => computePairComparisonLayout(pairGlyphs, upm, currentPairValue),
    [pairGlyphs, upm, currentPairValue]
  );

  const filteredRegisteredPairs = useMemo(
    () => filterRegisteredPairEntries(registeredPairEntries, pairSearchQuery),
    [registeredPairEntries, pairSearchQuery]
  );

  if (!isOpen) return null;

  const kernSliderMin = Math.round(-300 * emScale);
  const kernSliderMax = Math.round(150 * emScale);
  const kernSliderStep = Math.max(1, Math.round(5 * emScale));

  // A saved value can sit outside the slider range (the saved value has
  // no range limit). In that case the number input keeps the value
  // instead of clamping it to the range edge (L19).
  const isPairValueOutOfRange =
    currentPairValue < kernSliderMin || currentPairValue > kernSliderMax;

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
      pairGlyphs,
      matchedRegisteredKey,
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
      kerningPairs,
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
      classKerningByCodePair,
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
      customKerningAmountByCodePair,
      classKerningByCodePair,
      commitKerningHistory,
      updateProject,
      onMetricsChanged,
      notify,
    });

  // Batch register checked scan suggestions
  const handleApplySelectedScanCandidates = () =>
    applySelectedScanCandidatesAction({
      filteredScanCandidates,
      scanSelectedKeys,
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
      ivsVariantCount,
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
    if (!canAdjustSelectedPair) return;
    const svgEl = pairCompareSvgRef.current;
    if (!svgEl) return;
    e.preventDefault();
    const rect = svgEl.getBoundingClientRect();
    if (rect.width <= 0) return;

    beginSliderHistorySession();
    dragKernSessionRef.current = {
      startClientX: e.clientX,
      startKern: currentPairValue,
      vbWidth: pairComparisonLayout.vbWidth,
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

  // Precompute sample sentence SVG layout cleanly
  const sampleLayout = computeSampleTextLayout({
    sampleText,
    project,
    upm,
    emScale,
    effectiveKerningByCodePair,
  });

  const footer = (
    <ModalFooter
      primaryLabel="閉じる"
      onPrimary={onClose}
      theme={theme}
      themeClasses={themeClasses}
      leftInfo={
        <span className={`text-[11px] font-mono hidden sm:inline ${themeClasses.textMuted}`}>
          登録ペア: {effectiveKerningPairCount}件
          {classKerningStats.expandedPairs > 0 ? ` / クラス展開: ${classKerningStats.expandedPairs}件` : ''}
          {' / '}UPM: {upm}
        </span>
      }
    />
  );

  return (
    <ModalShell
      title="カーニング & 余白調整"
      subtitle="文字間のすきま（ペアカーニング）と左右余白（サイドベアリング）を一括調整します"
      maxWidth="4xl"
      isFullscreen={isFullscreen}
      onToggleFullscreen={() => setIsFullscreen((v) => !v)}
      onClose={onClose}
      theme={theme}
      themeClasses={themeClasses}
      footer={footer}
    >
      {/* Tabs & Cross-tool Quick Bar */}
      <div className="sticky top-0 z-10 -mx-3.5 -mt-3.5 sm:-mx-4 sm:-mt-4 mb-3.5 sm:mb-4">
        <ModalTabs
          tabs={[
            {
              id: 'kerning',
              label: 'ペアカーニング調整（約物・欧文・かな）',
              shortLabel: 'ペアカーニング調整',
              count: effectiveKerningPairCount,
            },
            {
              id: 'groups',
              label: 'クラスカーニング（グループ一括調整）',
              shortLabel: 'クラスカーニング',
              count: classKerningStats.activeRules,
            },
            {
              id: 'scan',
              label: '自動スキャン提案（衝突・隙間検出）',
              shortLabel: '自動スキャン提案',
            },
            {
              id: 'sidebearing',
              label: 'サイドベアリング（左右余白・送り幅）一括調整',
              shortLabel: 'サイドベアリング一括調整',
            },
          ]}
          activeId={activeTab}
          onChange={(id) => setActiveTab(id as typeof activeTab)}
          theme={theme}
          themeClasses={themeClasses}
          ariaLabel="カーニング調整のタブ"
        />
        {(metricsStaleNotice || onOpenOpenTypeFeatures || onOpenMojikumiStudio || onOpenMetricsWindow) && (
          <div
            className={`px-3.5 sm:px-4 py-1.5 border-b flex flex-wrap items-center justify-between gap-2 text-[11px] ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
          >
            <span className={metricsStaleNotice ? 'font-bold text-amber-600 dark:text-amber-400' : themeClasses.textMuted}>
              {metricsStaleNotice
                ? 'メトリクスが更新されています。OpenType の palt / vpal 再計算をおすすめします。'
                : 'ライブ組版メトリクスウィンドウや OpenType 設定へ直接移動できます。'}
            </span>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {onOpenMetricsWindow && (
                <button
                  type="button"
                  onClick={onOpenMetricsWindow}
                  className={`px-2 py-1 rounded-md border text-[10px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>メトリクスウィンドウで調整</span>
                </button>
              )}
              {onOpenOpenTypeFeatures && (
                <button
                  type="button"
                  onClick={onOpenOpenTypeFeatures}
                  className={`px-2 py-1 rounded-md border text-[10px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                    metricsStaleNotice ? themeClasses.accentBtn : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                  }`}
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>OpenType設定 (GPOS/palt)</span>
                </button>
              )}
              {onOpenMojikumiStudio && (
                <button
                  type="button"
                  onClick={onOpenMojikumiStudio}
                  className={`px-2 py-1 rounded-md border text-[10px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>文字組みで確認</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {activeTab === 'kerning' ? (
        <KerningPairsTab
          theme={theme}
          themeClasses={themeClasses}
          isLight={isLight}
          upm={upm}
          emScale={emScale}
          baselineY={resolvedMetrics.baselineY}
          kerningPairs={kerningPairs}
          autoKernOverwrite={autoKernOverwrite}
          setAutoKernOverwrite={setAutoKernOverwrite}
          autoKernTargetGap={autoKernTargetGap}
          setAutoKernTargetGap={setAutoKernTargetGap}
          autoKernMinDelta={autoKernMinDelta}
          setAutoKernMinDelta={setAutoKernMinDelta}
          customLeft={customLeft}
          setCustomLeft={setCustomLeft}
          customRight={customRight}
          setCustomRight={setCustomRight}
          customValue={customValue}
          setCustomValue={setCustomValue}
          isConfirmingClearAll={isConfirmingClearAll}
          setIsConfirmingClearAll={setIsConfirmingClearAll}
          pairSearchQuery={pairSearchQuery}
          setPairSearchQuery={setPairSearchQuery}
          selectedPairKey={selectedPairKey}
          setSelectedPairKey={setSelectedPairKey}
          matchedRegisteredKey={matchedRegisteredKey}
          registeredPairEntries={registeredPairEntries}
          filteredRegisteredPairs={filteredRegisteredPairs}
          selectedPairEntry={selectedPairEntry}
          isSelectedPairRegistered={isSelectedPairRegistered}
          hasEffectivePairValue={hasEffectivePairValue}
          canAdjustSelectedPair={canAdjustSelectedPair}
          recommendedPresetValue={recommendedPresetValue}
          pairGlyphs={pairGlyphs}
          currentPairValue={currentPairValue}
          kernSliderMin={kernSliderMin}
          kernSliderMax={kernSliderMax}
          kernSliderStep={kernSliderStep}
          isPairValueOutOfRange={isPairValueOutOfRange}
          pairComparisonLayout={pairComparisonLayout}
          pairCompareSvgRef={pairCompareSvgRef}
          sampleText={sampleText}
          setSampleText={setSampleText}
          sampleLayout={sampleLayout}
          commitKerningHistory={commitKerningHistory}
          updateProject={updateProject}
          onMetricsChanged={onMetricsChanged}
          notify={notify}
          handleAutoKernAllPairs={handleAutoKernAllPairs}
          handleApplyPresetGroup={handleApplyPresetGroup}
          handleAddCustomPair={handleAddCustomPair}
          handleRemovePair={handleRemovePair}
          beginSliderHistorySession={beginSliderHistorySession}
          handleUpdateKerningValue={handleUpdateKerningValue}
          handleRightGlyphPointerDown={handleRightGlyphPointerDown}
        />
      ) : activeTab === 'scan' ? (
        <KerningScanTab
          theme={theme}
          themeClasses={themeClasses}
          isLight={isLight}
          upm={upm}
          emScale={emScale}
          project={project}
          scanTargetGapPct={scanTargetGapPct}
          setScanTargetGapPct={setScanTargetGapPct}
          scanThresholdUnits={scanThresholdUnits}
          setScanThresholdUnits={setScanThresholdUnits}
          scanFilter={scanFilter}
          setScanFilter={setScanFilter}
          scanCandidates={scanCandidates}
          filteredScanCandidates={filteredScanCandidates}
          scanSelectedKeys={scanSelectedKeys}
          setScanSelectedKeys={setScanSelectedKeys}
          isAutoScanning={isAutoScanning}
          autoScanProgress={autoScanProgress}
          onAbortScan={abortScan}
          onRefreshScan={refreshScan}
          handleApplySelectedScanCandidates={handleApplySelectedScanCandidates}
          onSelectPairForFineTune={(pairKey) => {
            setSelectedPairKey(pairKey);
            setActiveTab('kerning');
          }}
        />
      ) : activeTab === 'groups' ? (
        <KerningGroupsTab
          theme={theme}
          themeClasses={themeClasses}
          project={project}
          kerningGroups={kerningGroups}
          leftKerningGroups={leftKerningGroups}
          rightKerningGroups={rightKerningGroups}
          kerningClassPairs={kerningClassPairs}
          classKerningStats={classKerningStats}
          newGroupName={newGroupName}
          setNewGroupName={setNewGroupName}
          newGroupSide={newGroupSide}
          setNewGroupSide={setNewGroupSide}
          newGroupChars={newGroupChars}
          setNewGroupChars={setNewGroupChars}
          selectedLeftGroupId={selectedLeftGroupId}
          setSelectedLeftGroupId={setSelectedLeftGroupId}
          selectedRightGroupId={selectedRightGroupId}
          setSelectedRightGroupId={setSelectedRightGroupId}
          newClassPairAmount={newClassPairAmount}
          setNewClassPairAmount={setNewClassPairAmount}
          editingGroupId={editingGroupId}
          setEditingGroupId={setEditingGroupId}
          editingGroupChars={editingGroupChars}
          setEditingGroupChars={setEditingGroupChars}
          commitKerningHistory={commitKerningHistory}
          updateProject={updateProject}
          onMetricsChanged={onMetricsChanged}
          notify={notify}
        />
      ) : (
        <KerningSidebearingTab
          theme={theme}
          themeClasses={themeClasses}
          isLight={isLight}
          upm={upm}
          emScale={emScale}
          baselineY={resolvedMetrics.baselineY}
          sbScope={sbScope}
          setSbScope={setSbScope}
          ivsVariantCount={ivsVariantCount}
          includeIvsInSidebearings={includeIvsInSidebearings}
          setIncludeIvsInSidebearings={setIncludeIvsInSidebearings}
          sbMode={sbMode}
          setSbMode={setSbMode}
          sbLsb={sbLsb}
          setSbLsb={setSbLsb}
          sbRsb={sbRsb}
          setSbRsb={setSbRsb}
          sbTargetAdvance={sbTargetAdvance}
          setSbTargetAdvance={setSbTargetAdvance}
          sbOffsetDelta={sbOffsetDelta}
          setSbOffsetDelta={setSbOffsetDelta}
          sbPreviewChar={sbPreviewChar}
          setSbPreviewChar={setSbPreviewChar}
          sbPreviewGlyph={sbPreviewGlyph}
          sbPreviewContours={sbPreviewContours}
          sbPreviewOptions={{
            scope: sbScope,
            mode: sbMode,
            lsb: sbLsb,
            rsb: sbRsb,
            targetAdvance: sbTargetAdvance,
            offsetDelta: sbOffsetDelta,
            unitsPerEm: upm,
            pixelOptions,
          }}
          availablePreviewChars={availablePreviewChars}
          sbLastSummary={sbLastSummary}
          handleExecuteSidebearingBatch={handleExecuteSidebearingBatch}
        />
      )}
    </ModalShell>
  );
};
