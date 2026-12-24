import React, { useState, useMemo, useEffect, useRef } from 'react';
import { ExternalLink } from 'lucide-react';
import { FontProject } from '../types';
import {
  KERNING_PRESET_GROUPS,
  batchAdjustSidebearings,
  batchAdjustIvsSidebearings,
  SidebearingBatchOptions,
  SidebearingChangeDetail,
  calculateAutoKernOffset,
} from '../utils/metricsHelper';
import {
  scanAutoKerningCandidates,
  KerningScanCandidate,
} from '../utils/autoKerningScanner';
import {
  FontWorkerProgress,
  WorkerCancelledError,
  isWebWorkerSupported,
  runFontWorkerTask,
} from '../workers/fontWorkerClient';
import { getContoursBoundingBox } from '../utils/path';
import { DEFAULT_UPM, resolveCanvasMetrics } from '../utils/font';
import { isGlyphCompleted, resolveGlyphContoursForTools } from '../utils/glyphCompletion';
import { parseKerningPairKey } from '../utils/font/validation';
import {
  buildEffectiveKerningByCodePair,
  codePairKey,
  countActiveClassKerningRules,
  countDistinctKerningPairs,
  disableCustomKerningPairs,
  expandClassKerningToCodePairMap,
  syncCustomKerningPairAmounts,
} from '../utils/kerningPairs';

import { ThemeMode, getThemeClasses, isLightTheme } from '../utils/theme';
import { useIsTopModal } from './modals/ModalStackFrame';
import { ModalShell } from './modals/ModalShell';
import { ModalFooter } from './modals/ModalFooter';
import { ModalTabs } from './modals/ModalTabs';
import {
  findPairKeyInMap,
  formatKerningPairKey,
  formatPairKeyDisplay,
  hasDrawableGlyph,
  safeCharFromCode,
} from './kerning/kerningModalHelpers';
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

  // -------------------------------------------------------------
  // Kerning Pairs State
  // -------------------------------------------------------------
  const kerningPairs = project.kerning || {};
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

  // Auto-Scan Suggestions State
  const [scanTargetGapPct, setScanTargetGapPct] = useState<number>(6);
  const [scanThresholdUnits, setScanThresholdUnits] = useState<number>(() => Math.max(10, Math.round(20 * emScale)));
  const [scanFilter, setScanFilter] = useState<'all' | 'tight' | 'wide' | 'unregistered'>('all');
  const [scanSelectedKeys, setScanSelectedKeys] = useState<Set<string>>(() => new Set());
  const [scanRefreshNonce, setScanRefreshNonce] = useState<number>(0);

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

  // Select first registered pair (if any) when opening modal so we don't land on phantom '「,「'
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      if (initialTab) {
        setActiveTab(initialTab);
      }
      const keys = Object.keys(kerningPairs);
      if (keys.length > 0 && !(selectedPairKey in kerningPairs)) {
        setSelectedPairKey(keys[0]);
      } else if (keys.length === 0) {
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
      setSbTargetAdvance(upm);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, upm, kerningPairs, selectedPairKey, project.glyphs, initialTab]);

  // Rescale local font-unit inputs when project UPM changes after mount
  useEffect(() => {
    const prevUpm = prevUpmRef.current;
    if (prevUpm > 0 && upm > 0 && prevUpm !== upm) {
      const ratio = upm / prevUpm;
      setCustomValue((v) => Math.round(v * ratio));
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

  // Number of distinct active pairs, the same count the OpenType
  // features modal shows (project.kerning + custom pairs, deduped by
  // code pair). Used by the tab badge and the footer.
  const effectiveKerningPairCount = useMemo(
    () =>
      countDistinctKerningPairs(
        kerningPairs,
        project.openTypeFeatures?.customKerningPairs,
        project.openTypeFeatures?.enabled !== false
      ),
    [kerningPairs, project.openTypeFeatures]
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

  const registeredPairEntries = useMemo(() => {
    const seenCodePairs = new Set<string>();
    const list: Array<{
      pairKey: string;
      baseVal?: number;
      effectiveVal: number;
      isCustomOnly: boolean;
      isOverriddenByCustom: boolean;
      classVal?: number;
    }> = [];

    for (const [pairKey, rawVal] of Object.entries(kerningPairs)) {
      const { left, right } = parseKerningPairKey(pairKey);
      if (left !== null && right !== null) {
        const cpKey = codePairKey(left, right);
        seenCodePairs.add(cpKey);
        const customVal = customKerningAmountByCodePair.get(cpKey);
        const classVal = classKerningByCodePair.get(cpKey);
        const isOverriddenByCustom = customVal !== undefined && customVal !== rawVal;
        list.push({
          pairKey,
          baseVal: rawVal,
          effectiveVal: customVal !== undefined ? customVal : rawVal,
          isCustomOnly: false,
          isOverriddenByCustom,
          ...(classVal !== undefined ? { classVal } : {}),
        });
      } else {
        list.push({
          pairKey,
          baseVal: rawVal,
          effectiveVal: rawVal,
          isCustomOnly: false,
          isOverriddenByCustom: false,
        });
      }
    }

    if (openTypeEnabled) {
      for (const cp of project.openTypeFeatures?.customKerningPairs || []) {
        if (!cp.enabled || !Number.isFinite(cp.amount)) continue;
        const cpKey = codePairKey(cp.firstUnicode, cp.secondUnicode);
        if (seenCodePairs.has(cpKey)) continue;
        seenCodePairs.add(cpKey);
        const lc = safeCharFromCode(cp.firstUnicode);
        const rc = safeCharFromCode(cp.secondUnicode);
        if (!lc || !rc) continue;
        const classVal = classKerningByCodePair.get(cpKey);
        list.push({
          pairKey: formatKerningPairKey(lc, rc),
          effectiveVal: cp.amount,
          isCustomOnly: true,
          isOverriddenByCustom: false,
          ...(classVal !== undefined ? { classVal } : {}),
        });
      }
    }
    return list;
  }, [
    kerningPairs,
    openTypeEnabled,
    project.openTypeFeatures?.customKerningPairs,
    customKerningAmountByCodePair,
    classKerningByCodePair,
  ]);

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

  const pairComparisonLayout = useMemo(() => {
    const leftAdvance =
      pairGlyphs.leftGlyph?.advanceWidth && pairGlyphs.leftGlyph.advanceWidth > 0
        ? pairGlyphs.leftGlyph.advanceWidth
        : upm;
    const rightAdvance =
      pairGlyphs.rightGlyph?.advanceWidth && pairGlyphs.rightGlyph.advanceWidth > 0
        ? pairGlyphs.rightGlyph.advanceWidth
        : upm;
    const rightBaseX = leftAdvance;
    const rightKernX = leftAdvance + currentPairValue;

    let minX = 0;
    let minY = 0;
    let maxX = Math.max(leftAdvance + rightAdvance, rightKernX + rightAdvance, upm * 2);
    let maxY = upm;

    if (pairGlyphs.leftContours.length > 0) {
      const lb = getContoursBoundingBox(pairGlyphs.leftContours);
      minX = Math.min(minX, lb.minX);
      minY = Math.min(minY, lb.minY);
      maxX = Math.max(maxX, lb.maxX);
      maxY = Math.max(maxY, lb.maxY);
    }
    if (pairGlyphs.rightContours.length > 0) {
      const rb = getContoursBoundingBox(pairGlyphs.rightContours);
      const minShift = Math.min(rightBaseX, rightKernX);
      const maxShift = Math.max(rightBaseX, rightKernX);
      minX = Math.min(minX, rb.minX + minShift);
      minY = Math.min(minY, rb.minY);
      maxX = Math.max(maxX, rb.maxX + maxShift);
      maxY = Math.max(maxY, rb.maxY);
    }

    const padX = Math.round(upm * 0.06);
    const padY = Math.round(upm * 0.06);
    const vbX = Math.floor(minX - padX);
    const vbY = Math.floor(minY - padY);
    const vbWidth = Math.max(upm, Math.ceil(maxX - minX + padX * 2));
    const vbHeight = Math.max(upm, Math.ceil(maxY - minY + padY * 2));

    return {
      leftAdvance,
      rightBaseX,
      rightKernX,
      vbX,
      vbY,
      vbWidth,
      vbHeight,
      viewBox: `${vbX} ${vbY} ${vbWidth} ${vbHeight}`,
    };
  }, [pairGlyphs, upm, currentPairValue]);

  const filteredRegisteredPairs = useMemo(() => {
    const q = pairSearchQuery.trim().toLowerCase();
    if (!q) return registeredPairEntries;
    const normalizedHex = q.replace(/^u\+/i, '');
    return registeredPairEntries.filter(({ pairKey }) => {
      const display = formatPairKeyDisplay(pairKey).toLowerCase();
      const { left, right } = parseKerningPairKey(pairKey);
      const leftHex = left ? left.toString(16).toLowerCase() : '';
      const rightHex = right ? right.toString(16).toLowerCase() : '';
      return (
        display.includes(q) ||
        pairKey.toLowerCase().includes(q) ||
        leftHex.includes(normalizedHex) ||
        rightHex.includes(normalizedHex)
      );
    });
  }, [registeredPairEntries, pairSearchQuery]);

  // Run priority optical scan when on the 'scan' tab (or when scan params change)
  const syncScanCandidates = useMemo<KerningScanCandidate[]>(() => {
    if (!isOpen || activeTab !== 'scan' || isWebWorkerSupported()) return [];
    void scanRefreshNonce;
    return scanAutoKerningCandidates(
      project.glyphs || {},
      upm,
      effectiveKerningByCodePair,
      kerningPairs,
      {
        targetMinGapRatio: Math.max(0.01, Math.min(0.2, scanTargetGapPct / 100)),
        minSuggestedAbsUnits: scanThresholdUnits,
        includeAlreadyRegistered: true,
        ascender: project.metadata?.ascender,
        descender: project.metadata?.descender,
        pixelFontSettings: project.pixelFontSettings,
      }
    );
  }, [
    isOpen,
    activeTab,
    scanRefreshNonce,
    project.glyphs,
    project.metadata?.ascender,
    project.metadata?.descender,
    project.pixelFontSettings,
    upm,
    effectiveKerningByCodePair,
    kerningPairs,
    scanTargetGapPct,
    scanThresholdUnits,
  ]);

  const [workerScanCandidates, setWorkerScanCandidates] = useState<KerningScanCandidate[]>([]);
  const [isAutoScanning, setIsAutoScanning] = useState<boolean>(false);
  const [autoScanProgress, setAutoScanProgress] = useState<FontWorkerProgress | null>(null);
  const autoScanAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isWebWorkerSupported()) return;
    if (!isOpen || activeTab !== 'scan') {
      autoScanAbortRef.current?.abort();
      autoScanAbortRef.current = null;
      setIsAutoScanning(false);
      setAutoScanProgress(null);
      return;
    }

    autoScanAbortRef.current?.abort();
    const controller = new AbortController();
    autoScanAbortRef.current = controller;
    setIsAutoScanning(true);
    setAutoScanProgress({ percent: 0, stage: '光学的カーニング候補をスキャン中...' });

    void runFontWorkerTask(
      'scanAutoKerning',
      {
        glyphs: project.glyphs || {},
        unitsPerEm: upm,
        effectiveKerningEntries: Array.from(effectiveKerningByCodePair.entries()),
        registeredPairKeys: kerningPairs,
        options: {
          targetMinGapRatio: Math.max(0.01, Math.min(0.2, scanTargetGapPct / 100)),
          minSuggestedAbsUnits: scanThresholdUnits,
          includeAlreadyRegistered: true,
          ascender: project.metadata?.ascender,
          descender: project.metadata?.descender,
          pixelFontSettings: project.pixelFontSettings,
        },
      },
      {
        signal: controller.signal,
        onProgress: (p) => setAutoScanProgress(p),
      }
    )
      .then((candidates) => {
        if (controller.signal.aborted) return;
        setWorkerScanCandidates(candidates);
      })
      .catch((err) => {
        if (err instanceof WorkerCancelledError) return;
        console.error('Auto kerning scan worker error:', err);
      })
      .finally(() => {
        if (autoScanAbortRef.current === controller) {
          autoScanAbortRef.current = null;
          setIsAutoScanning(false);
          setAutoScanProgress(null);
        }
      });

    return () => {
      controller.abort();
      if (autoScanAbortRef.current === controller) {
        autoScanAbortRef.current = null;
      }
    };
  }, [
    isOpen,
    activeTab,
    scanRefreshNonce,
    project.glyphs,
    project.metadata?.ascender,
    project.metadata?.descender,
    project.pixelFontSettings,
    upm,
    effectiveKerningByCodePair,
    kerningPairs,
    scanTargetGapPct,
    scanThresholdUnits,
  ]);

  const scanCandidates = isWebWorkerSupported() ? workerScanCandidates : syncScanCandidates;

  const filteredScanCandidates = useMemo(() => {
    return scanCandidates.filter((cand) => {
      if (scanFilter === 'tight') return cand.issue === 'collision' || cand.issue === 'too_tight';
      if (scanFilter === 'wide') return cand.issue === 'too_wide';
      if (scanFilter === 'unregistered') return !cand.isRegistered;
      return true;
    });
  }, [scanCandidates, scanFilter]);

  // Pre-select collision / unregistered candidates when scan results change
  useEffect(() => {
    if (activeTab !== 'scan') return;
    setScanSelectedKeys(
      new Set(
        scanCandidates
          .filter((c) => !c.isRegistered || c.issue === 'collision')
          .map((c) => c.pairKey)
      )
    );
  }, [activeTab, scanCandidates]);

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
  const handleUpdateKerningValue = (val: number) => {
    const leftCode = pairGlyphs.leftCode;
    const rightCode = pairGlyphs.rightCode;
    if (
      !leftCode ||
      !rightCode ||
      !project.glyphs[leftCode] ||
      !project.glyphs[rightCode] ||
      !pairGlyphs.leftDrawable ||
      !pairGlyphs.rightDrawable
    ) {
      notify('対象の文字がまだ作図されていないため、カーニングを追加できません', 'warning');
      return;
    }
    const targetKey =
      matchedRegisteredKey || formatKerningPairKey(pairGlyphs.leftChar, pairGlyphs.rightChar);
    if (!hasCommittedSliderHistoryRef.current) {
      commitKerningHistory();
    }
    updateProject((prev) => {
      // Sync the matching enabled custom pair, if one exists, so the
      // effective value follows the slider (M23).
      const nextCustomPairs = syncCustomKerningPairAmounts(
        prev.openTypeFeatures?.customKerningPairs,
        new Map([[codePairKey(leftCode, rightCode), val]])
      );
      return {
        ...prev,
        kerning: {
          ...(prev.kerning || {}),
          [targetKey]: val,
        },
        ...(nextCustomPairs && prev.openTypeFeatures
          ? {
              openTypeFeatures: {
                ...prev.openTypeFeatures,
                customKerningPairs: nextCustomPairs,
              },
            }
          : {}),
        updatedAt: Date.now(),
      };
    });
    if (targetKey !== selectedPairKey) {
      setSelectedPairKey(targetKey);
    }
    onMetricsChanged?.('kerning');
  };

  // Add custom kerning pair
  const handleAddCustomPair = () => {
    const leftChar = Array.from(customLeft.trim())[0];
    const rightChar = Array.from(customRight.trim())[0];
    if (!leftChar || !rightChar) {
      notify('左文字と右文字の両方を入力してください', 'warning');
      return;
    }
    const leftCode = leftChar.codePointAt(0);
    const rightCode = rightChar.codePointAt(0);
    if (
      !leftCode ||
      !rightCode ||
      !isGlyphCompleted(project.glyphs[leftCode]) ||
      !isGlyphCompleted(project.glyphs[rightCode])
    ) {
      notify('対象の文字がまだ作図されていないため、ペアを追加できません', 'warning');
      return;
    }
    const safeVal = Number.isFinite(customValue) ? Math.round(customValue) : 0;
    const existingKey = findPairKeyInMap(kerningPairs, leftCode, rightCode);
    const pairKey = existingKey || formatKerningPairKey(leftChar, rightChar);
    commitKerningHistory();
    updateProject((prev) => {
      // Sync the matching enabled custom pair, if one exists, so the
      // effective value follows the added pair (M23).
      const nextCustomPairs = syncCustomKerningPairAmounts(
        prev.openTypeFeatures?.customKerningPairs,
        new Map([[codePairKey(leftCode, rightCode), safeVal]])
      );
      return {
        ...prev,
        kerning: {
          ...(prev.kerning || {}),
          [pairKey]: safeVal,
        },
        ...(nextCustomPairs && prev.openTypeFeatures
          ? {
              openTypeFeatures: {
                ...prev.openTypeFeatures,
                customKerningPairs: nextCustomPairs,
              },
            }
          : {}),
        updatedAt: Date.now(),
      };
    });
    onMetricsChanged?.('kerning');
    setSelectedPairKey(pairKey);
    setCustomLeft('');
    setCustomRight('');
    notify(`ペア「${leftChar} ${rightChar}」(${safeVal}) を追加しました`, 'success');
  };

  // Remove kerning pair (or disable custom-only OpenType pair)
  const handleRemovePair = (key: string, isCustomOnly?: boolean) => {
    const { left, right } = parseKerningPairKey(key);
    commitKerningHistory();
    updateProject((prev) => {
      const next = { ...(prev.kerning || {}) };
      if (!isCustomOnly) {
        delete next[key];
      }
      // Disable the matching custom pair, if one exists, so the removed
      // pair stops affecting the effective value (M23).
      const nextCustomPairs =
        left && right && prev.openTypeFeatures?.customKerningPairs
          ? disableCustomKerningPairs(
              prev.openTypeFeatures.customKerningPairs,
              new Set([codePairKey(left, right)])
            )
          : undefined;
      return {
        ...prev,
        kerning: next,
        ...(nextCustomPairs && prev.openTypeFeatures
          ? {
              openTypeFeatures: {
                ...prev.openTypeFeatures,
                customKerningPairs: nextCustomPairs,
              },
            }
          : {}),
        updatedAt: Date.now(),
      };
    });
    onMetricsChanged?.('kerning');
    const fallbackClassVal =
      left && right ? classKerningByCodePair.get(codePairKey(left, right)) : undefined;
    const classFallbackNote =
      fallbackClassVal !== undefined
        ? `（クラスルール値 ${fallbackClassVal > 0 ? `+${fallbackClassVal}` : fallbackClassVal} が再び適用されます）`
        : '';
    notify(
      isCustomOnly
        ? `カスタムペア「${formatPairKeyDisplay(key)}」を無効化しました${classFallbackNote}`
        : `ペア「${formatPairKeyDisplay(key)}」のカーニング設定を解除しました${classFallbackNote}`,
      fallbackClassVal !== undefined ? 'warning' : 'info'
    );
  };

  // Apply preset group
  const handleApplyPresetGroup = (group: (typeof KERNING_PRESET_GROUPS)[0]) => {
    const existingPairs = group.pairs.filter((p) => {
      const leftCode = p.left.codePointAt(0);
      const rightCode = p.right.codePointAt(0);
      return Boolean(
        leftCode &&
          rightCode &&
          isGlyphCompleted(project.glyphs[leftCode]) &&
          isGlyphCompleted(project.glyphs[rightCode])
      );
    });
    const skippedCount = group.pairs.length - existingPairs.length;
    if (existingPairs.length === 0) {
      notify('プリセットの対象文字がまだ作図されていないため、登録できません', 'warning');
      return;
    }
    commitKerningHistory();
    updateProject((prev) => {
      const next = { ...(prev.kerning || {}) };
      // Only the pairs this preset writes are synced to the custom
      // pairs, so other custom values are left alone (M23).
      const writtenValues = new Map<string, number>();
      for (const p of existingPairs) {
        const key = formatKerningPairKey(p.left, p.right);
        const value = Math.round(p.defaultVal * emScale);
        next[key] = value;
        const leftCode = p.left.codePointAt(0);
        const rightCode = p.right.codePointAt(0);
        if (leftCode && rightCode) {
          writtenValues.set(codePairKey(leftCode, rightCode), value);
        }
      }
      const nextCustomPairs = syncCustomKerningPairAmounts(
        prev.openTypeFeatures?.customKerningPairs,
        writtenValues
      );
      return {
        ...prev,
        kerning: next,
        ...(nextCustomPairs && prev.openTypeFeatures
          ? {
              openTypeFeatures: {
                ...prev.openTypeFeatures,
                customKerningPairs: nextCustomPairs,
              },
            }
          : {}),
        updatedAt: Date.now(),
      };
    });
    onMetricsChanged?.('kerning');
    notify(
      skippedCount > 0
        ? `プリセット「${group.name}」(${existingPairs.length}ペア) を一括登録しました（作図されていない文字の${skippedCount}ペアを除外）`
        : `プリセット「${group.name}」(${group.pairs.length}ペア) を一括登録しました`,
      skippedCount > 0 ? 'warning' : 'success'
    );
  };

  // FontForge AutoKern algorithm execution across preset + existing registered pairs
  const handleAutoKernAllPairs = () => {
    const glyphEntries = Object.values(project.glyphs || {}).filter((g) => isGlyphCompleted(g));
    if (glyphEntries.length < 2) {
      notify('オートカーニングを実行するには最低2文字以上の作図が必要です', 'warning');
      return;
    }

    const nextKerning = { ...(project.kerning || {}) };
    const candidateMap = new Map<string, { leftCode: number; rightCode: number; preferredKey: string }>();

    for (const group of KERNING_PRESET_GROUPS) {
      for (const p of group.pairs) {
        const leftCode = p.left.codePointAt(0);
        const rightCode = p.right.codePointAt(0);
        if (!leftCode || !rightCode) continue;
        const existingKey = findPairKeyInMap(nextKerning, leftCode, rightCode);
        candidateMap.set(`${leftCode}:${rightCode}`, {
          leftCode,
          rightCode,
          preferredKey: existingKey || formatKerningPairKey(p.left, p.right),
        });
      }
    }

    for (const existingKey of Object.keys(nextKerning)) {
      const { left, right } = parseKerningPairKey(existingKey);
      if (left && right && !candidateMap.has(`${left}:${right}`)) {
        candidateMap.set(`${left}:${right}`, {
          leftCode: left,
          rightCode: right,
          preferredKey: existingKey,
        });
      }
    }

    let autoKernedCount = 0;
    let skippedExistingCount = 0;
    // Only the pairs auto-kerning writes are synced to the custom pairs,
    // so other custom values are left alone (M23).
    const writtenValues = new Map<string, number>();

    for (const cand of candidateMap.values()) {
      const cpKey = codePairKey(cand.leftCode, cand.rightCode);
      const hasBase = findPairKeyInMap(nextKerning, cand.leftCode, cand.rightCode) !== null;
      const hasCustom = customKerningAmountByCodePair.has(cpKey);
      const hasClass = classKerningByCodePair.has(cpKey);
      const alreadyRegistered = hasBase || hasCustom || hasClass;
      if (alreadyRegistered && !autoKernOverwrite) {
        skippedExistingCount++;
        continue;
      }

      const leftGlyph = project.glyphs[cand.leftCode];
      const rightGlyph = project.glyphs[cand.rightCode];
      if (!leftGlyph || !rightGlyph) continue;

      const rawOffset = calculateAutoKernOffset(
        leftGlyph,
        rightGlyph,
        autoKernTargetGap,
        upm,
        pixelOptions
      );
      const offset = Math.abs(rawOffset) < autoKernMinDelta ? 0 : rawOffset;
      const prevVal = hasCustom
        ? customKerningAmountByCodePair.get(cpKey)
        : hasBase
          ? nextKerning[cand.preferredKey]
          : hasClass
            ? classKerningByCodePair.get(cpKey)
            : undefined;
      if (offset !== 0 || (autoKernOverwrite && prevVal !== undefined && prevVal !== 0)) {
        nextKerning[cand.preferredKey] = offset;
        writtenValues.set(cpKey, offset);
        autoKernedCount++;
      }
    }

    if (autoKernedCount === 0) {
      notify(
        skippedExistingCount > 0
          ? `未登録ペアに大きな光学的ズレは見つかりませんでした（調整済み ${skippedExistingCount}件は保持）`
          : '作図済み文字の中で大きな光学的ズレは検出されませんでした',
        'info'
      );
      return;
    }

    const kerningPatch: Record<string, number> = {};
    for (const [key, value] of Object.entries(nextKerning)) {
      if (project.kerning?.[key] !== value) {
        kerningPatch[key] = value;
      }
    }

    commitKerningHistory();
    updateProject((prev) => {
      const nextCustomPairs = syncCustomKerningPairAmounts(
        prev.openTypeFeatures?.customKerningPairs,
        writtenValues
      );
      return {
        ...prev,
        kerning: {
          ...(prev.kerning || {}),
          ...kerningPatch,
        },
        ...(nextCustomPairs && prev.openTypeFeatures
          ? {
              openTypeFeatures: {
                ...prev.openTypeFeatures,
                customKerningPairs: nextCustomPairs,
              },
            }
          : {}),
        updatedAt: Date.now(),
      };
    });
    onMetricsChanged?.('kerning');

    notify(
      skippedExistingCount > 0
        ? `自動カーニング: ${autoKernedCount} ペアを計算しました（調整済み ${skippedExistingCount}件は保持）`
        : `自動カーニング: ${autoKernedCount} ペアのカーニング値を光学計算しました！`,
      'success'
    );
  };

  // Batch register checked scan suggestions
  const handleApplySelectedScanCandidates = () => {
    const chosen = filteredScanCandidates.filter((c) => scanSelectedKeys.has(c.pairKey));
    if (chosen.length === 0) {
      notify('登録するペアにチェックを入れてください', 'warning');
      return;
    }
    commitKerningHistory();
    updateProject((prev) => {
      const next = { ...(prev.kerning || {}) };
      const writtenValues = new Map<string, number>();
      for (const cand of chosen) {
        next[cand.pairKey] = cand.suggestedKern;
        writtenValues.set(codePairKey(cand.leftCode, cand.rightCode), cand.suggestedKern);
      }
      const nextCustomPairs = syncCustomKerningPairAmounts(
        prev.openTypeFeatures?.customKerningPairs,
        writtenValues
      );
      return {
        ...prev,
        kerning: next,
        ...(nextCustomPairs && prev.openTypeFeatures
          ? {
              openTypeFeatures: {
                ...prev.openTypeFeatures,
                customKerningPairs: nextCustomPairs,
              },
            }
          : {}),
        updatedAt: Date.now(),
      };
    });
    onMetricsChanged?.('kerning');
    notify(`スキャン候補 ${chosen.length} ペアをカーニング登録しました`, 'success');
  };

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

    const { updatedGlyphs, modifiedCount, lockedSkippedCount, pixelOnlyModifiedCount, changedDetails } =
      batchAdjustSidebearings(project.glyphs, batchOpts);

    const ivsRes =
      includeIvsInSidebearings && ivsVariantCount > 0
        ? batchAdjustIvsSidebearings(project.ivsVariants, batchOpts)
        : {
            updatedIvsVariants: project.ivsVariants || {},
            changedIvsKeys: [] as string[],
            modifiedCount: 0,
            lockedSkippedCount: 0,
            changedDetails: [] as SidebearingChangeDetail[],
          };

    const totalModified = modifiedCount + ivsRes.modifiedCount;
    const totalLockedSkipped = lockedSkippedCount + ivsRes.lockedSkippedCount;

    if (totalModified === 0) {
      if (totalLockedSkipped > 0) {
        notify(
          `対象範囲の ${totalLockedSkipped} 文字はロック保護されているため変更されませんでした`,
          'warning'
        );
      } else if ((sbMode === 'offset-lsb' || sbMode === 'offset-rsb') && sbOffsetDelta === 0) {
        notify('オフセットシフト値が 0 U のため、変更がありません', 'info');
      } else {
        notify('変更対象となる作図済み文字がありません（または既に同じ値です）', 'warning');
      }
      return;
    }

    const changedUnicodes: number[] = [];
    for (const [key, glyph] of Object.entries(updatedGlyphs)) {
      const unicode = Number(key);
      if (project.glyphs[unicode] !== glyph) {
        changedUnicodes.push(unicode);
      }
    }

    if (commitAtomicBatch) {
      commitAtomicBatch(
        changedUnicodes,
        ivsRes.changedIvsKeys.length > 0 ? ivsRes.changedIvsKeys : undefined,
        { label: 'sidebearing-batch' }
      );
    } else if (commitBatchHistory) {
      if (ivsRes.changedIvsKeys.length > 0) {
        commitBatchHistory(changedUnicodes, ivsRes.changedIvsKeys);
      } else {
        commitBatchHistory(changedUnicodes);
      }
    } else {
      for (const unicode of changedUnicodes) {
        commitHistory?.(unicode);
      }
    }

    const glyphPatch: Record<number, FontProject['glyphs'][number]> = {};
    for (const u of changedUnicodes) {
      if (updatedGlyphs[u]) glyphPatch[u] = updatedGlyphs[u];
    }
    const ivsPatch: NonNullable<FontProject['ivsVariants']> = {};
    for (const ivsKey of ivsRes.changedIvsKeys) {
      const v = ivsRes.updatedIvsVariants[ivsKey];
      if (v) ivsPatch[ivsKey] = v;
    }

    updateProject((prev) => ({
      ...prev,
      glyphs: { ...prev.glyphs, ...glyphPatch },
      ...(ivsRes.changedIvsKeys.length > 0
        ? { ivsVariants: { ...(prev.ivsVariants || {}), ...ivsPatch } }
        : {}),
      updatedAt: Date.now(),
    }));
    setSbLastSummary([...changedDetails, ...ivsRes.changedDetails]);
    onMetricsChanged?.('palt');

    const ivsNote = ivsRes.modifiedCount > 0 ? `（うちIVS異体字 ${ivsRes.modifiedCount}件）` : '';
    const lockedNote = totalLockedSkipped > 0 ? `（ロック保護 ${totalLockedSkipped}件除外）` : '';
    const pixelNote =
      pixelOnlyModifiedCount > 0
        ? `（ドット専用 ${pixelOnlyModifiedCount}件は送り幅/LSB値のみ更新）`
        : '';
    notify(
      `${totalModified} 文字の余白・送り幅を一括調整しました！${ivsNote}${lockedNote}${pixelNote}`,
      'success'
    );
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
  const sampleLayout = (() => {
    const chars = Array.from(sampleText);
    let cursorX = Math.round(50 * emScale);
    const items = chars.map((ch, idx) => {
      const code = ch.codePointAt(0);
      const glyph = code ? project.glyphs[code] : null;
      const contours = glyph
        ? resolveGlyphContoursForTools(glyph, project.metadata, project.pixelFontSettings)
        : [];
      const defaultAdv = code && code <= 255 ? Math.round(upm * 0.55) : upm;
      const currentAdvance =
        glyph?.advanceWidth && glyph.advanceWidth > 0 ? glyph.advanceWidth : defaultAdv;

      let kernOffset = 0;
      if (idx < chars.length - 1 && code) {
        const nextCode = chars[idx + 1].codePointAt(0);
        if (nextCode) {
          kernOffset = effectiveKerningByCodePair.get(`${code}:${nextCode}`) ?? 0;
        }
      }

      const x = cursorX;
      cursorX += currentAdvance + kernOffset;
      return { ch, idx, glyph, contours, currentAdvance, x };
    });
    const totalWidth = Math.max(upm * 2, cursorX + Math.round(80 * emScale));
    return { items, totalWidth };
  })();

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
          onAbortScan={() => autoScanAbortRef.current?.abort()}
          onRefreshScan={() => setScanRefreshNonce((n) => n + 1)}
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
          availablePreviewChars={Array.from(
            new Set([
              'あ',
              'い',
              'か',
              '漢',
              '字',
              'A',
              '1',
              ...Object.values(project.glyphs)
                .filter((g) => isGlyphCompleted(g))
                .slice(0, 12)
                .map((g) => g.char || safeCharFromCode(g.unicode))
                .filter(Boolean),
            ])
          )}
          sbLastSummary={sbLastSummary}
          handleExecuteSidebearingBatch={handleExecuteSidebearingBatch}
        />
      )}
    </ModalShell>
  );
};
