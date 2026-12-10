import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Trash2,
  Sparkles,
  CheckCircle2,
  Info,
  ExternalLink,
  Search,
  ScanSearch,
  AlertTriangle,
  X,
} from 'lucide-react';
import { FontProject, GlyphData } from '../types';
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
import {
  contoursToSvgPath,
  normalizeGlyphContoursWinding,
  getContoursBoundingBox,
} from '../utils/path';
import { DEFAULT_UPM, resolveCanvasMetrics } from '../utils/font';
import { isGlyphCompleted, resolveGlyphContoursForTools } from '../utils/glyphCompletion';
import { parseKerningPairKey } from '../utils/font/validation';
import {
  buildEffectiveKerningByCodePair,
  codePairKey,
  countDistinctKerningPairs,
  disableCustomKerningPairs,
  kerningRecordToCodePairMap,
  syncCustomKerningPairAmounts,
} from '../utils/kerningPairs';

import { ThemeMode, getThemeClasses, isLightTheme } from '../utils/theme';
import { useIsTopModal } from './modals/ModalStackFrame';
import { ModalShell } from './modals/ModalShell';
import { ModalSection } from './modals/ModalSection';
import { ModalAlert } from './modals/ModalAlert';
import { ModalFooter } from './modals/ModalFooter';
import { ModalTabs } from './modals/ModalTabs';
import { SliderRow } from './modals/SliderRow';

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
  initialTab?: 'kerning' | 'scan' | 'sidebearing';
  /** Notify parent that metrics/palt derived data may be stale. */
  onMetricsChanged?: (reason: string) => void;
  /** Whether metrics changed elsewhere and palt recalculation is recommended. */
  metricsStaleNotice?: boolean;
  /** Open OpenType features modal (e.g. GPOS / palt). */
  onOpenOpenTypeFeatures?: () => void;
  /** Open Mojikumi studio modal to verify typesetting. */
  onOpenMojikumiStudio?: () => void;
}

function safeCharFromCode(code: number | null): string {
  if (code === null || !Number.isInteger(code) || code <= 0 || code > 0x10ffff) {
    return '';
  }
  return String.fromCodePoint(code);
}

function formatKerningPairKey(leftChar: string, rightChar: string): string {
  if (leftChar === ',' || rightChar === ',') {
    const leftCode = leftChar.codePointAt(0);
    const rightCode = rightChar.codePointAt(0);
    if (leftCode && rightCode) {
      return `U+${leftCode.toString(16).toUpperCase().padStart(4, '0')},U+${rightCode.toString(16).toUpperCase().padStart(4, '0')}`;
    }
  }
  return `${leftChar},${rightChar}`;
}

function formatPairKeyDisplay(pairKey: string): string {
  const { left, right } = parseKerningPairKey(pairKey);
  if (left !== null && right !== null) {
    return `${safeCharFromCode(left)} ${safeCharFromCode(right)}`;
  }
  return pairKey.replace(',', ' ');
}

function findPairKeyInMap(
  map: Record<string, number>,
  leftCode: number,
  rightCode: number
): string | null {
  const leftChar = safeCharFromCode(leftCode);
  const rightChar = safeCharFromCode(rightCode);
  if (leftChar && rightChar) {
    const directKey = `${leftChar},${rightChar}`;
    if (Object.prototype.hasOwnProperty.call(map, directKey)) return directKey;
    const formattedKey = formatKerningPairKey(leftChar, rightChar);
    if (Object.prototype.hasOwnProperty.call(map, formattedKey)) return formattedKey;
  }
  for (const key of Object.keys(map)) {
    const parsed = parseKerningPairKey(key);
    if (parsed.left === leftCode && parsed.right === rightCode) {
      return key;
    }
  }
  return null;
}

function hasDrawableGlyph(glyph: GlyphData | null | undefined): boolean {
  return isGlyphCompleted(glyph);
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
  const [activeTab, setActiveTab] = useState<'kerning' | 'scan' | 'sidebearing'>(initialTab || 'kerning');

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
  const [customValue, setCustomValue] = useState<number>(-100);
  const [sampleText, setSampleText] = useState<string>('「こんにちは」AVANT-GARDE 110番');
  const [autoKernOverwrite, setAutoKernOverwrite] = useState<boolean>(false);
  const [pairSearchQuery, setPairSearchQuery] = useState<string>('');
  const [sbLastSummary, setSbLastSummary] = useState<SidebearingChangeDetail[]>([]);

  // Auto-Scan Suggestions State
  const [scanTargetGapPct, setScanTargetGapPct] = useState<number>(6);
  const [scanThresholdUnits, setScanThresholdUnits] = useState<number>(() => Math.max(10, Math.round(20 * emScale)));
  const [scanFilter, setScanFilter] = useState<'all' | 'tight' | 'wide' | 'unregistered'>('all');
  const [scanSelectedKeys, setScanSelectedKeys] = useState<Set<string>>(() => new Set());
  const [scanRefreshNonce, setScanRefreshNonce] = useState<number>(0);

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

  const isTopModal = useIsTopModal();

  // Reset drag-session commit flag on pointer release / blur / pair change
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
        project.openTypeFeatures?.enabled !== false
      ),
    [kerningPairs, project.openTypeFeatures]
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
    }> = [];

    for (const [pairKey, rawVal] of Object.entries(kerningPairs)) {
      const { left, right } = parseKerningPairKey(pairKey);
      if (left !== null && right !== null) {
        const cpKey = codePairKey(left, right);
        seenCodePairs.add(cpKey);
        const customVal = customKerningAmountByCodePair.get(cpKey);
        const isOverriddenByCustom = customVal !== undefined && customVal !== rawVal;
        list.push({
          pairKey,
          baseVal: rawVal,
          effectiveVal: customVal !== undefined ? customVal : rawVal,
          isCustomOnly: false,
          isOverriddenByCustom,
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
        list.push({
          pairKey: formatKerningPairKey(lc, rc),
          effectiveVal: cp.amount,
          isCustomOnly: true,
          isOverriddenByCustom: false,
        });
      }
    }
    return list;
  }, [kerningPairs, openTypeEnabled, project.openTypeFeatures?.customKerningPairs, customKerningAmountByCodePair]);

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
    notify(
      isCustomOnly
        ? `カスタムペア「${formatPairKeyDisplay(key)}」を無効化しました`
        : `ペア「${formatPairKeyDisplay(key)}」のカーニング設定を解除しました`,
      'info'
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
      const alreadyRegistered = Object.prototype.hasOwnProperty.call(nextKerning, cand.preferredKey);
      if (alreadyRegistered && !autoKernOverwrite) {
        skippedExistingCount++;
        continue;
      }

      const leftGlyph = project.glyphs[cand.leftCode];
      const rightGlyph = project.glyphs[cand.rightCode];
      if (!leftGlyph || !rightGlyph) continue;

      const offset = calculateAutoKernOffset(leftGlyph, rightGlyph, undefined, upm, pixelOptions);
      if (offset !== 0) {
        nextKerning[cand.preferredKey] = offset;
        writtenValues.set(codePairKey(cand.leftCode, cand.rightCode), offset);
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

    commitKerningHistory();
    updateProject((prev) => {
      const nextCustomPairs = syncCustomKerningPairAmounts(
        prev.openTypeFeatures?.customKerningPairs,
        writtenValues
      );
      return {
        ...prev,
        kerning: nextKerning,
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

    const { updatedGlyphs, modifiedCount, lockedSkippedCount, changedDetails } =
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
        notify('オフセットシフト値が 0px のため、変更がありません', 'info');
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

    updateProject((prev) => ({
      ...prev,
      glyphs: updatedGlyphs,
      ...(ivsRes.modifiedCount > 0 ? { ivsVariants: ivsRes.updatedIvsVariants } : {}),
      updatedAt: Date.now(),
    }));
    setSbLastSummary([...changedDetails, ...ivsRes.changedDetails]);
    onMetricsChanged?.('palt');

    const ivsNote = ivsRes.modifiedCount > 0 ? `（うちIVS異体字 ${ivsRes.modifiedCount}件）` : '';
    const lockedNote = totalLockedSkipped > 0 ? `（ロック保護 ${totalLockedSkipped}件除外）` : '';
    notify(`${totalModified} 文字の余白・送り幅を一括調整しました！${ivsNote}${lockedNote}`, 'success');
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

    const handleUp = () => {
      dragKernSessionRef.current = null;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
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
      const currentAdvance = glyph?.advanceWidth && glyph.advanceWidth > 0 ? glyph.advanceWidth : upm;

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
          登録ペア: {effectiveKerningPairCount}件 / UPM: {upm}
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
        {(metricsStaleNotice || onOpenOpenTypeFeatures || onOpenMojikumiStudio) && (
          <div
            className={`px-3.5 sm:px-4 py-1.5 border-b flex flex-wrap items-center justify-between gap-2 text-[11px] ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
          >
            <span className={metricsStaleNotice ? 'font-bold text-amber-600 dark:text-amber-400' : themeClasses.textMuted}>
              {metricsStaleNotice
                ? 'メトリクスが更新されています。OpenType の palt / vpal 再計算をおすすめします。'
                : 'GPOS カーニング書き出しや組版確認へ直接移動できます。'}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {onOpenOpenTypeFeatures && (
                <button
                  type="button"
                  onClick={onOpenOpenTypeFeatures}
                  className={`px-2 py-1 rounded-md border text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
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
                  className={`px-2 py-1 rounded-md border text-[10px] font-bold flex items-center gap-1 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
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
        /* ========================================================= */
        /* TAB 1: PAIR KERNING */
        /* ========================================================= */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column: Preset Groups & Pair List */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            {/* Preset Fast Loader */}
            <ModalSection
              title="標準カーニング一括プリセット"
              badge={
                <button
                  type="button"
                  onClick={handleAutoKernAllPairs}
                  className={`ml-auto px-2.5 py-1 sm:px-2 sm:py-0.5 text-[10px] font-bold rounded-lg flex items-center gap-1 cursor-pointer transition-colors shrink-0 ${themeClasses.accentBtn}`}
                  title="作図済みグリフの光学プロファイルからペアカーニングを自動計算"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>自動カーニング</span>
                </button>
              }
              theme={theme}
              themeClasses={themeClasses}
            >
              <div className="flex flex-col gap-2">
                <label className="flex items-center gap-1.5 text-[10.5px] cursor-pointer select-none opacity-85">
                  <input
                    type="checkbox"
                    checked={autoKernOverwrite}
                    onChange={(e) => setAutoKernOverwrite(e.target.checked)}
                    className="rounded accent-emerald-600 w-3.5 h-3.5"
                  />
                  <span>自動計算時に既存の調整済みペアも上書きする</span>
                </label>
                <div className="flex flex-col gap-1.5">
                  {KERNING_PRESET_GROUPS.map((group) => (
                    <div
                      key={group.id}
                      className={`p-2 rounded-lg border flex items-center justify-between gap-2 text-xs transition-colors ${themeClasses.cardBg} ${themeClasses.border}`}
                    >
                      <div className="flex flex-col min-w-0">
                        <span className="font-bold text-[11px]">{group.name}</span>
                        <span className={`text-[10px] ${themeClasses.textMuted}`}>
                          {group.description}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleApplyPresetGroup(group)}
                        className={`px-3 py-1.5 sm:px-2.5 sm:py-1 text-[10px] font-bold rounded-lg shrink-0 transition-colors cursor-pointer ${themeClasses.accentBtn}`}
                      >
                        一括登録
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </ModalSection>

            {/* Custom Pair Input */}
            <ModalSection
              title="自由なペアを追加"
              theme={theme}
              themeClasses={themeClasses}
            >
              <div className="grid grid-cols-[1fr_auto_1fr_1.3fr] sm:flex items-center gap-2 text-xs">
                <input
                  type="text"
                  maxLength={2}
                  placeholder="左 (A)"
                  value={customLeft ?? ''}
                  onChange={(e) => setCustomLeft(e.target.value)}
                  className={`w-full sm:w-16 p-2 sm:p-1.5 rounded-lg border text-center font-bold ${themeClasses.cardBg} ${themeClasses.border}`}
                />
                <span className={`font-bold ${themeClasses.textMuted}`}>+</span>
                <input
                  type="text"
                  maxLength={2}
                  placeholder="右 (V)"
                  value={customRight ?? ''}
                  onChange={(e) => setCustomRight(e.target.value)}
                  className={`w-full sm:w-16 p-2 sm:p-1.5 rounded-lg border text-center font-bold ${themeClasses.cardBg} ${themeClasses.border}`}
                />
                <input
                  type="number"
                  step={10}
                  placeholder="-100"
                  value={Number.isFinite(customValue) ? customValue : 0}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    setCustomValue(Number.isFinite(parsed) ? parsed : 0);
                  }}
                  className={`w-full sm:w-20 p-2 sm:p-1.5 rounded-lg border text-center font-mono font-bold ${themeClasses.cardBg} ${themeClasses.border}`}
                />
                <button
                  type="button"
                  onClick={handleAddCustomPair}
                  className={`col-span-4 sm:col-span-1 sm:flex-1 py-2 sm:py-1.5 px-3 rounded-lg font-bold text-xs transition-colors cursor-pointer ${themeClasses.accentBtn}`}
                >
                  追加
                </button>
              </div>
            </ModalSection>

            {/* Registered Pairs List */}
            <div
              className={`p-3 rounded-xl border flex-1 flex flex-col min-h-48 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
            >
              <div
                className={`flex items-center justify-between text-[11px] font-bold mb-2 ${themeClasses.textMuted}`}
              >
                <span>登録済みペア一覧 ({registeredPairEntries.length} 件):</span>
                {Object.keys(kerningPairs).length > 0 &&
                  (isConfirmingClearAll ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          commitKerningHistory();
                          updateProject((prev) => {
                            // Disable the custom pairs matching the deleted
                            // pairs, so they stop affecting the effective
                            // value (M23). Custom-only pairs are left alone.
                            const deletedCodePairs = new Set(
                              kerningRecordToCodePairMap(prev.kerning).keys()
                            );
                            const nextCustomPairs = disableCustomKerningPairs(
                              prev.openTypeFeatures?.customKerningPairs,
                              deletedCodePairs
                            );
                            return {
                              ...prev,
                              kerning: {},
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
                          setIsConfirmingClearAll(false);
                          notify('登録済みのカーニングをすべて削除しました', 'info');
                        }}
                        className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] hover:bg-rose-700 transition-colors cursor-pointer"
                      >
                        本当に全削除
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsConfirmingClearAll(false)}
                        className={`px-1.5 py-0.5 rounded border text-[10px] transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted}`}
                      >
                        キャンセル
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsConfirmingClearAll(true)}
                      className="text-[10px] text-red-500 hover:text-red-700 transition-colors cursor-pointer"
                    >
                      全削除
                    </button>
                  ))}
              </div>
              {registeredPairEntries.length > 0 && (
                <div className="relative mb-2">
                  <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${themeClasses.textMuted}`} />
                  <input
                    type="search"
                    value={pairSearchQuery}
                    onChange={(e) => setPairSearchQuery(e.target.value)}
                    placeholder="登録ペアを検索（文字 / U+）"
                    aria-label="登録済みカーニングペアを検索"
                    className={`w-full pl-8 pr-2.5 py-1 rounded-md border text-[11px] outline-hidden ${themeClasses.cardBg} ${themeClasses.border}`}
                  />
                </div>
              )}
              <div className="flex-1 overflow-y-auto max-h-56 flex flex-col gap-1 pr-1">
                {registeredPairEntries.length === 0 ? (
                  <div className={`text-center p-6 text-xs ${themeClasses.textMuted}`}>
                    上のプリセットから一括登録するか、自由な文字ペアを追加してください
                  </div>
                ) : filteredRegisteredPairs.length === 0 ? (
                  <div className={`text-center p-4 text-xs ${themeClasses.textMuted}`}>
                    検索条件に一致するペアがありません
                  </div>
                ) : (
                  filteredRegisteredPairs.map((entry) => {
                    const { pairKey, effectiveVal, isCustomOnly, isOverriddenByCustom } = entry;
                    const isActive =
                      selectedPairKey === pairKey || matchedRegisteredKey === pairKey;
                    return (
                      <div
                        key={pairKey}
                        className={`rounded border flex items-center justify-between text-xs transition-colors ${
                          isActive
                            ? `${themeClasses.activeTool} border-transparent`
                            : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedPairKey(pairKey)}
                          className="flex-1 min-w-0 p-2 flex items-center justify-between gap-2 text-left cursor-pointer"
                        >
                          <span className="font-mono text-sm tracking-widest truncate">
                            {formatPairKeyDisplay(pairKey)}
                          </span>
                          <span className="flex items-center gap-1.5 shrink-0">
                            {(isCustomOnly || isOverriddenByCustom) && (
                              <span
                                className={`px-1 py-0.5 rounded text-[9px] font-bold border ${
                                  isActive
                                    ? 'bg-white/20 border-white/30 text-white'
                                    : themeClasses.accentBadge
                                }`}
                                title={
                                  isCustomOnly
                                    ? 'OpenType GPOS カスタムペアのみに登録'
                                    : 'OpenType GPOS カスタム値が基本設定を上書きしています'
                                }
                              >
                                {isCustomOnly ? 'GPOS' : 'GPOS上書き'}
                              </span>
                            )}
                            <span className="font-mono font-bold text-xs tabular-nums">
                              {effectiveVal > 0 ? `+${effectiveVal}` : `${effectiveVal}`}
                            </span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemovePair(pairKey, isCustomOnly)}
                          className={`p-2 hover:text-red-600 transition-colors cursor-pointer shrink-0 ${
                            isActive ? 'opacity-80 hover:opacity-100' : themeClasses.textMuted
                          }`}
                          title={isCustomOnly ? 'GPOSカスタムペアを無効化' : 'ペアを削除'}
                          aria-label={`${formatPairKeyDisplay(pairKey)} を削除`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Live Pair Preview & Slider Controls */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            {/* Active Pair Control Box */}
            <ModalSection
              title="選択ペアの字間微調整"
              badge={
                <div className="ml-auto flex items-center gap-2 shrink-0">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                      isSelectedPairRegistered || hasEffectivePairValue
                        ? themeClasses.accentBadge
                        : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted}`
                    }`}
                  >
                    {selectedPairEntry?.isCustomOnly
                      ? 'GPOSカスタム登録'
                      : isSelectedPairRegistered || hasEffectivePairValue
                        ? '登録済み'
                        : '未登録 (±0)'}
                  </span>
                  <span className={`font-mono text-sm font-bold ${themeClasses.accentText}`}>
                    「{pairGlyphs.leftChar || '?'}」と「{pairGlyphs.rightChar || '?'}」
                  </span>
                </div>
              }
              theme={theme}
              themeClasses={themeClasses}
            >
              <div className="flex flex-col gap-4">
                {!canAdjustSelectedPair && (
                  <ModalAlert
                    tone="warning"
                    title="作図されていない文字が含まれています"
                    theme={theme}
                  >
                    「{pairGlyphs.leftChar || '?'}」「{pairGlyphs.rightChar || '?'}」の両方に輪郭またはピクセル作図がある場合のみ調整できます。
                  </ModalAlert>
                )}

                {selectedPairEntry &&
                  (selectedPairEntry.isOverriddenByCustom || selectedPairEntry.isCustomOnly) &&
                  canAdjustSelectedPair && (
                    <div
                      className={`px-3 py-2 rounded-lg border flex flex-wrap items-center justify-between gap-2 text-[11px] ${themeClasses.cardBg} ${themeClasses.border}`}
                    >
                      <span className={themeClasses.textMuted}>
                        {selectedPairEntry.isOverriddenByCustom ? (
                          <>
                            基本設定 (<span className="font-mono">{selectedPairEntry.baseVal}</span>) を OpenType カスタム値 (
                            <strong className="font-mono">{selectedPairEntry.effectiveVal}</strong>) が上書き中です。
                          </>
                        ) : (
                          <>
                            OpenType GPOS カスタムペア (<strong className="font-mono">{selectedPairEntry.effectiveVal}</strong>) として登録されています。
                          </>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleUpdateKerningValue(selectedPairEntry.effectiveVal)}
                        className={`px-2.5 py-1 rounded-md text-[10px] font-bold shrink-0 cursor-pointer ${themeClasses.accentBtn}`}
                      >
                        基本設定へ同期
                      </button>
                    </div>
                  )}

                {!isSelectedPairRegistered &&
                  !hasEffectivePairValue &&
                  recommendedPresetValue !== null &&
                  canAdjustSelectedPair && (
                    <div
                      className={`px-3 py-2 rounded-lg border flex items-center justify-between gap-2 text-[11px] ${themeClasses.cardBg} ${themeClasses.border}`}
                    >
                      <span className={themeClasses.textMuted}>
                        まだ登録されていません（プリセット推奨値:{' '}
                        <strong className="font-mono">
                          {recommendedPresetValue > 0
                            ? `+${recommendedPresetValue}`
                            : recommendedPresetValue}
                        </strong>
                        ）
                      </span>
                      <button
                        type="button"
                        onClick={() => handleUpdateKerningValue(recommendedPresetValue)}
                        className={`px-2.5 py-1 rounded-md text-[10px] font-bold shrink-0 cursor-pointer ${themeClasses.accentBtn}`}
                      >
                        推奨値を適用
                      </button>
                    </div>
                  )}

                {/* Value Slider */}
                <SliderRow
                  label="カーニング変位値 (フォント単位)"
                  value={Number.isFinite(currentPairValue) ? currentPairValue : 0}
                  min={kernSliderMin}
                  max={kernSliderMax}
                  step={kernSliderStep}
                  unit=" units"
                  disabled={!canAdjustSelectedPair}
                  formatValue={(v) => (v > 0 ? `+${v}` : `${v}`)}
                  onInteractionStart={beginSliderHistorySession}
                  onChange={(v) => handleUpdateKerningValue(v)}
                  showNumberInput
                  allowNumberInputOutOfRange
                  hint={
                    `${kernSliderMin} (詰める) ・ 0 (基準) ・ +${kernSliderMax} (広げる)` +
                    (isPairValueOutOfRange
                      ? `。現在の値 ${currentPairValue} はスライダー範囲外です。数値入力では範囲外の値もそのまま編集できます。`
                      : '')
                  }
                  theme={theme}
                  themeClasses={themeClasses}
                />

                {/* Visual Pair Comparison */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-[11px] font-bold ${themeClasses.textMuted}`}>
                      字間比較プレビュー（上: カーニングなし / 下: 適用後・右文字を左右ドラッグ可）:
                    </span>
                  </div>

                  {/* Compare Container */}
                  <div
                    className={`grid grid-rows-2 gap-2 p-3 rounded-lg border overflow-hidden ${themeClasses.cardBg} ${themeClasses.border}`}
                  >
                    {/* Row 1: Without Kerning */}
                    <div
                      className={`flex items-center gap-3 border-b pb-2 min-w-0 ${themeClasses.border}`}
                    >
                      <span className={`text-[10px] w-16 shrink-0 tabular-nums ${themeClasses.textMuted}`}>
                        通常(±0)
                      </span>
                      <div className="h-16 min-w-0 flex-1 flex items-center relative overflow-hidden">
                        <svg
                          viewBox={pairComparisonLayout.viewBox}
                          className="w-full h-16"
                          preserveAspectRatio="xMinYMid meet"
                        >
                          <line
                            x1={pairComparisonLayout.vbX}
                            y1={resolvedMetrics.baselineY}
                            x2={pairComparisonLayout.vbX + pairComparisonLayout.vbWidth}
                            y2={resolvedMetrics.baselineY}
                            stroke="#f87171"
                            strokeWidth={2 * emScale}
                            strokeDasharray={`${6 * emScale} ${6 * emScale}`}
                            opacity={0.55}
                          />
                          <line
                            x1={pairComparisonLayout.leftAdvance}
                            y1={pairComparisonLayout.vbY}
                            x2={pairComparisonLayout.leftAdvance}
                            y2={pairComparisonLayout.vbY + pairComparisonLayout.vbHeight}
                            stroke="#06b6d4"
                            strokeWidth={2 * emScale}
                            strokeDasharray={`${4 * emScale} ${4 * emScale}`}
                            opacity={0.65}
                          />
                          {/* Left Glyph */}
                          {pairGlyphs.leftContours.length > 0 && (
                            <path
                              d={contoursToSvgPath(
                                normalizeGlyphContoursWinding(pairGlyphs.leftContours)
                              )}
                              fill={isLight ? '#57534e' : '#6ee7b7'}
                              fillRule="nonzero"
                              opacity={0.7}
                            />
                          )}
                          {/* Right Glyph shifted by regular advance */}
                          {pairGlyphs.rightContours.length > 0 && (
                            <g transform={`translate(${pairComparisonLayout.rightBaseX}, 0)`}>
                              <path
                                d={contoursToSvgPath(
                                  normalizeGlyphContoursWinding(pairGlyphs.rightContours)
                                )}
                                fill={isLight ? '#57534e' : '#6ee7b7'}
                                fillRule="nonzero"
                                opacity={0.7}
                              />
                            </g>
                          )}
                        </svg>
                      </div>
                    </div>

                    {/* Row 2: With Kerning */}
                    <div className="flex items-center gap-3 pt-1 min-w-0">
                      <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 w-16 shrink-0 tabular-nums">
                        {currentPairValue > 0 ? `+${currentPairValue}` : currentPairValue} 適用
                      </span>
                      <div className="h-16 min-w-0 flex-1 flex items-center relative overflow-hidden">
                        <svg
                          ref={pairCompareSvgRef}
                          viewBox={pairComparisonLayout.viewBox}
                          className="w-full h-16 select-none"
                          preserveAspectRatio="xMinYMid meet"
                        >
                          <line
                            x1={pairComparisonLayout.vbX}
                            y1={resolvedMetrics.baselineY}
                            x2={pairComparisonLayout.vbX + pairComparisonLayout.vbWidth}
                            y2={resolvedMetrics.baselineY}
                            stroke="#f87171"
                            strokeWidth={2 * emScale}
                            strokeDasharray={`${6 * emScale} ${6 * emScale}`}
                            opacity={0.6}
                          />
                          <line
                            x1={pairComparisonLayout.leftAdvance}
                            y1={pairComparisonLayout.vbY}
                            x2={pairComparisonLayout.leftAdvance}
                            y2={pairComparisonLayout.vbY + pairComparisonLayout.vbHeight}
                            stroke="#06b6d4"
                            strokeWidth={2 * emScale}
                            strokeDasharray={`${4 * emScale} ${4 * emScale}`}
                            opacity={0.65}
                          />
                          {/* Left Glyph */}
                          {pairGlyphs.leftContours.length > 0 && (
                            <path
                              d={contoursToSvgPath(
                                normalizeGlyphContoursWinding(pairGlyphs.leftContours)
                              )}
                              fill={isLight ? '#1c1917' : '#34d399'}
                              fillRule="nonzero"
                            />
                          )}
                          {/* Right Glyph shifted by regular advance + kerning offset (draggable) */}
                          {pairGlyphs.rightContours.length > 0 && (
                            <g
                              transform={`translate(${pairComparisonLayout.rightKernX}, 0)`}
                              onPointerDown={handleRightGlyphPointerDown}
                              className={canAdjustSelectedPair ? 'cursor-ew-resize' : undefined}
                            >
                              <path
                                d={contoursToSvgPath(
                                  normalizeGlyphContoursWinding(pairGlyphs.rightContours)
                                )}
                                fill={isLight ? '#1c1917' : '#34d399'}
                                fillRule="nonzero"
                              />
                            </g>
                          )}
                        </svg>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </ModalSection>

            {/* Live Sample Sentence Testing */}
            <ModalSection
              title="リアルタイム組版テスト"
              badge={
                <span className={`ml-auto text-[10px] shrink-0 ${themeClasses.textMuted}`}>
                  文字を入力してテストできます
                </span>
              }
              theme={theme}
              themeClasses={themeClasses}
            >
              <div className="flex flex-col gap-2">
                <input
                  type="text"
                  value={sampleText ?? ''}
                  onChange={(e) => setSampleText(e.target.value)}
                  className={`w-full p-2 text-xs rounded border ${themeClasses.cardBg} ${themeClasses.border}`}
                  placeholder="テスト組版テキスト"
                />

                {/* Render Sample Canvas */}
                <div
                  className={`p-4 rounded border min-h-20 flex items-center overflow-x-auto ${themeClasses.cardBg} ${themeClasses.border}`}
                >
                  <div className="flex items-center h-20 shrink-0">
                    <svg
                      viewBox={`0 0 ${sampleLayout.totalWidth} ${upm}`}
                      className="h-20 overflow-visible"
                      style={{
                        width: `${Math.max(240, Math.round((sampleLayout.totalWidth / upm) * 72))}px`,
                      }}
                    >
                      <line
                        x1={0}
                        y1={resolvedMetrics.baselineY}
                        x2={sampleLayout.totalWidth}
                        y2={resolvedMetrics.baselineY}
                        stroke="#f87171"
                        strokeWidth={2 * emScale}
                        strokeDasharray={`${6 * emScale} ${6 * emScale}`}
                        opacity={0.45}
                      />
                      {sampleLayout.items.map(({ idx, contours, currentAdvance, x }) => {
                        if (!contours || contours.length === 0) {
                          return (
                            <g key={idx} transform={`translate(${x}, 0)`}>
                              <rect
                                x={Math.round(50 * emScale)}
                                y={Math.round(100 * emScale)}
                                width={Math.max(10, currentAdvance - Math.round(100 * emScale))}
                                height={Math.round(800 * emScale)}
                                fill="none"
                                stroke={isLight ? '#e5e7eb' : '#223126'}
                                strokeDasharray={`${20 * emScale} ${20 * emScale}`}
                              />
                            </g>
                          );
                        }

                        return (
                          <g key={idx} transform={`translate(${x}, 0)`}>
                            <path
                              d={contoursToSvgPath(normalizeGlyphContoursWinding(contours))}
                              fill={isLight ? '#1c1917' : '#34d399'}
                              fillRule="nonzero"
                            />
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                </div>
              </div>
            </ModalSection>
          </div>
        </div>
      ) : activeTab === 'scan' ? (
        /* ========================================================= */
        /* TAB 2: AUTO KERNING CANDIDATE SCANNER */
        /* ========================================================= */
        <div className="flex flex-col gap-4">
          <ModalSection
            title="光学ギャップ・衝突スキャン設定"
            badge={
              <button
                type="button"
                onClick={() => setScanRefreshNonce((n) => n + 1)}
                className={`ml-auto px-2.5 py-1 text-[11px] font-bold rounded-lg border flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
              >
                <ScanSearch className="w-3.5 h-3.5" />
                <span>再スキャン</span>
              </button>
            }
            theme={theme}
            themeClasses={themeClasses}
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <SliderRow
                label="目標最小ギャップ (対 UPM 比)"
                value={scanTargetGapPct}
                min={2}
                max={14}
                step={1}
                unit="%"
                formatValue={(v) => `${v}% (${Math.round((upm * v) / 100)}U)`}
                onChange={(v) => setScanTargetGapPct(v)}
                theme={theme}
                themeClasses={themeClasses}
              />
              <SliderRow
                label="検出閾値（推奨補正の絶対値）"
                value={scanThresholdUnits}
                min={Math.max(5, Math.round(10 * emScale))}
                max={Math.round(100 * emScale)}
                step={Math.max(1, Math.round(5 * emScale))}
                unit="U"
                formatValue={(v) => `${v}U 以上`}
                onChange={(v) => setScanThresholdUnits(v)}
                theme={theme}
                themeClasses={themeClasses}
              />
            </div>

            <div className={`mt-3 pt-3 border-t flex flex-wrap items-center justify-between gap-2 ${themeClasses.border}`}>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {(
                  [
                    { id: 'all', label: `すべて (${scanCandidates.length})` },
                    {
                      id: 'tight',
                      label: `衝突・詰まり (${scanCandidates.filter((c) => c.issue === 'collision' || c.issue === 'too_tight').length})`,
                    },
                    {
                      id: 'wide',
                      label: `空きすぎ (${scanCandidates.filter((c) => c.issue === 'too_wide').length})`,
                    },
                    {
                      id: 'unregistered',
                      label: `未登録のみ (${scanCandidates.filter((c) => !c.isRegistered).length})`,
                    },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setScanFilter(f.id)}
                    className={`px-2.5 py-1 rounded-lg font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums ${
                      scanFilter === f.id
                        ? `${themeClasses.activeTool} border-transparent`
                        : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setScanSelectedKeys(new Set(filteredScanCandidates.map((c) => c.pairKey)))
                  }
                  disabled={filteredScanCandidates.length === 0}
                  className={`px-2 py-1 text-[10.5px] rounded border font-semibold cursor-pointer disabled:opacity-40 whitespace-nowrap ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                >
                  表示中を全選択
                </button>
                <button
                  type="button"
                  onClick={() => setScanSelectedKeys(new Set())}
                  disabled={scanSelectedKeys.size === 0}
                  className={`px-2 py-1 text-[10.5px] rounded border font-semibold cursor-pointer disabled:opacity-40 whitespace-nowrap ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                >
                  解除
                </button>
                <button
                  type="button"
                  onClick={handleApplySelectedScanCandidates}
                  disabled={filteredScanCandidates.filter((c) => scanSelectedKeys.has(c.pairKey)).length === 0}
                  className={`px-3 py-1.5 text-[11px] font-bold rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap ${themeClasses.accentBtn}`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span className="tabular-nums">
                    選択ペアを一括登録 ({filteredScanCandidates.filter((c) => scanSelectedKeys.has(c.pairKey)).length}件)
                  </span>
                </button>
              </div>
            </div>
          </ModalSection>

          <ModalSection
            title="検出されたペア候補"
            badge={
              <span className={`ml-auto text-[10.5px] font-mono tabular-nums ${themeClasses.textMuted}`}>
                {isAutoScanning
                  ? `スキャン中 (${autoScanProgress?.percent ?? 0}%)`
                  : `${filteredScanCandidates.length} 件ヒット`}
              </span>
            }
            theme={theme}
            themeClasses={themeClasses}
          >
            {isAutoScanning && autoScanProgress && (
              <div
                className={`mb-3 p-2.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                role="status"
                aria-live="polite"
              >
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center justify-between font-mono text-[11px] gap-2">
                    <span className="font-bold truncate">{autoScanProgress.stage}</span>
                    <span className="shrink-0 tabular-nums">{autoScanProgress.percent}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-sm bg-black/15 dark:bg-white/15 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 transition-[width] duration-150"
                      style={{ width: `${Math.max(0, Math.min(100, autoScanProgress.percent))}%` }}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => autoScanAbortRef.current?.abort()}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} text-rose-500`}
                >
                  <X className="w-3.5 h-3.5" />
                  <span>中断</span>
                </button>
              </div>
            )}
            {filteredScanCandidates.length === 0 ? (
              <div className={`py-8 text-center text-xs ${themeClasses.textMuted}`}>
                {isAutoScanning
                  ? '光学的ペアギャップを解析しています...'
                  : `現在の作図済み文字の中で閾値 (${scanThresholdUnits}U) を超える衝突や過剰な隙間は検出されませんでした。`}
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[380px] overflow-y-auto pr-1 space-y-1.5">
                {filteredScanCandidates.map((cand) => {
                  const checked = scanSelectedKeys.has(cand.pairKey);
                  const leftGlyph = project.glyphs[cand.leftCode];
                  const rightGlyph = project.glyphs[cand.rightCode];
                  const leftContours = leftGlyph
                    ? resolveGlyphContoursForTools(leftGlyph, project.metadata, project.pixelFontSettings)
                    : [];
                  const rightContours = rightGlyph
                    ? resolveGlyphContoursForTools(rightGlyph, project.metadata, project.pixelFontSettings)
                    : [];
                  const leftAdv =
                    leftGlyph?.advanceWidth && leftGlyph.advanceWidth > 0 ? leftGlyph.advanceWidth : upm;
                  const rightAdv =
                    rightGlyph?.advanceWidth && rightGlyph.advanceWidth > 0 ? rightGlyph.advanceWidth : upm;
                  const totalVbW = Math.max(upm * 1.5, leftAdv + cand.suggestedKern + rightAdv + 40 * emScale);
                  const isCollision = cand.issue === 'collision';
                  const isTight = cand.issue === 'too_tight';

                  return (
                    <div
                      key={cand.pairKey}
                      className={`p-2 rounded-lg border flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 text-xs transition-colors ${themeClasses.cardBg} ${themeClasses.border}`}
                    >
                      <label className="flex items-center gap-2.5 cursor-pointer min-w-0 shrink-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setScanSelectedKeys((prev) => {
                              const next = new Set(prev);
                              if (e.target.checked) next.add(cand.pairKey);
                              else next.delete(cand.pairKey);
                              return next;
                            });
                          }}
                          className="rounded accent-emerald-600 w-4 h-4 shrink-0"
                        />
                        <div className="w-16 text-center font-mono text-sm font-bold tracking-widest shrink-0">
                          {cand.leftChar} {cand.rightChar}
                        </div>
                      </label>

                      {/* Mini Preview SVG (showing right glyph after suggestedKern vs faint unkerned) */}
                      <div className={`w-24 h-10 rounded border flex items-center justify-center shrink-0 overflow-hidden ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                        <svg viewBox={`0 0 ${totalVbW} ${upm}`} className="w-full h-full">
                          <path
                            d={contoursToSvgPath(normalizeGlyphContoursWinding(leftContours))}
                            fill={isLight ? '#1c1917' : '#34d399'}
                            fillRule="nonzero"
                          />
                          <g transform={`translate(${leftAdv}, 0)`} opacity={0.22}>
                            <path
                              d={contoursToSvgPath(normalizeGlyphContoursWinding(rightContours))}
                              fill={isLight ? '#78716c' : '#94a3b8'}
                              fillRule="nonzero"
                            />
                          </g>
                          <g transform={`translate(${leftAdv + cand.suggestedKern}, 0)`}>
                            <path
                              d={contoursToSvgPath(normalizeGlyphContoursWinding(rightContours))}
                              fill={isCollision ? '#f59e0b' : isLight ? '#1c1917' : '#34d399'}
                              fillRule="nonzero"
                            />
                          </g>
                        </svg>
                      </div>

                      {/* Gap & Suggested Metrics */}
                      <div className="flex-1 min-w-[160px] flex flex-col gap-0.5 text-[11px]">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                              isCollision
                                ? 'border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                                : isTight
                                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300'
                                  : `${themeClasses.accentBadge}`
                            }`}
                          >
                            {isCollision && <AlertTriangle className="w-3 h-3 shrink-0" />}
                            <span>
                              {isCollision ? '衝突警告' : isTight ? '詰まりすぎ' : '空きすぎ'}
                            </span>
                          </span>
                          <span className={`font-mono text-[10px] tabular-nums ${themeClasses.textMuted}`}>
                            {cand.isRegistered
                              ? `登録済 (${cand.existingKern > 0 ? `+${cand.existingKern}` : cand.existingKern})`
                              : '未登録'}
                          </span>
                        </div>
                        <div className={`font-mono tabular-nums text-[10.5px] ${themeClasses.textMuted}`}>
                          現在最小間隔: <strong className={themeClasses.textPrimary}>{cand.currentMinGap}U</strong>
                          {' / '}基準最小: {cand.rawMinGap}U
                        </div>
                      </div>

                      {/* Suggested Kern + Jump button */}
                      <div className="flex items-center gap-2 shrink-0 ml-auto">
                        <div className="text-right font-mono tabular-nums">
                          <div className={`text-[10px] ${themeClasses.textMuted}`}>推奨補正値</div>
                          <div className={`text-xs font-bold ${themeClasses.accentText}`}>
                            {cand.suggestedKern > 0 ? `+${cand.suggestedKern}` : cand.suggestedKern} U
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPairKey(cand.pairKey);
                            setActiveTab('kerning');
                          }}
                          className={`px-2 py-1 rounded border text-[10.5px] font-semibold cursor-pointer whitespace-nowrap ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                        >
                          微調整
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </ModalSection>
        </div>
      ) : (
        /* ========================================================= */
        /* TAB 3: SIDEBEARINGS BATCH ADJUSTMENT */
        /* ========================================================= */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Controls */}
          <div className="lg:col-span-7 flex flex-col gap-4">
            {/* Scope Selection */}
            <ModalSection
              title="調整対象の文字カテゴリ"
              step={1}
              theme={theme}
              themeClasses={themeClasses}
            >
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', name: '全グリフ一括' },
                    { id: 'hiragana', name: 'ひらがな' },
                    { id: 'katakana', name: 'カタカナ' },
                    { id: 'kanji', name: '漢字' },
                    { id: 'latin', name: '英数字' },
                    { id: 'symbols', name: '記号・約物' },
                  ] as const
                ).map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => setSbScope(sc.id)}
                    className={`px-3 py-1.5 text-xs rounded-lg font-bold border transition-colors cursor-pointer ${
                      sbScope === sc.id
                        ? `${themeClasses.activeTool} border-transparent`
                        : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                    }`}
                  >
                    {sc.name}
                  </button>
                ))}
              </div>
              {ivsVariantCount > 0 && (
                <label className="mt-2.5 pt-2 border-t flex items-center gap-2 text-[11px] cursor-pointer select-none border-stone-200/70 dark:border-[#243428]">
                  <input
                    type="checkbox"
                    checked={includeIvsInSidebearings}
                    onChange={(e) => setIncludeIvsInSidebearings(e.target.checked)}
                    className="rounded accent-emerald-600 w-3.5 h-3.5"
                  />
                  <span>IVS 異体字 ({ivsVariantCount}件) も対象カテゴリに合わせて一括調整する</span>
                </label>
              )}
            </ModalSection>

            {/* Adjustment Mode Card */}
            <ModalSection
              title="サイドベアリング調整モード"
              step={2}
              theme={theme}
              themeClasses={themeClasses}
            >
              <div className="flex flex-col gap-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {(
                    [
                      {
                        id: 'center',
                        title: '① 左右余白均等センタリング',
                        desc: '字面枠の中央に文字を配置（LSB = RSB）',
                      },
                      {
                        id: 'proportional',
                        title: '② プロポーショナル化',
                        desc: '指定の左右余白で文字幅に合わせて送り幅を再計算',
                      },
                      {
                        id: 'uniform-advance',
                        title: '③ 送り幅統一（全角/半角）',
                        desc: `全角${upm}pxや半角${Math.round(upm / 2)}px等に送り幅を固定`,
                      },
                      {
                        id: 'offset-lsb',
                        title: '④ 左余白(LSB)の加減算',
                        desc: '文字の左余白を一律に左右へシフト',
                      },
                      {
                        id: 'offset-rsb',
                        title: '⑤ 右余白(RSB)の加減算',
                        desc: '送り幅を増減して右側の余白を一律調整',
                      },
                      {
                        id: 'smart-auto',
                        title: '⑥ スマート自動スペーシング',
                        desc: '和文は全角中央揃え、欧文は光学余白を自動設定',
                      },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSbMode(m.id)}
                      className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                        sbMode === m.id
                          ? `${themeClasses.activeTool} border-transparent`
                          : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                      }`}
                    >
                      <div className="text-xs font-bold">{m.title}</div>
                      <div
                        className={`text-[10px] mt-0.5 ${
                          sbMode === m.id ? 'opacity-85' : themeClasses.textMuted
                        }`}
                      >
                        {m.desc}
                      </div>
                    </button>
                  ))}
                </div>

                {/* Mode Specific Inputs */}
                {sbMode === 'proportional' && (
                  <div className={`grid grid-cols-2 gap-3 pt-2 border-t text-xs ${themeClasses.border}`}>
                    <div>
                      <span className={`block mb-1 ${themeClasses.textMuted}`}>
                        目標 左余白 (LSB):
                      </span>
                      <input
                        type="number"
                        value={Number.isFinite(sbLsb) ? sbLsb : Math.round(60 * emScale)}
                        onChange={(e) => {
                          const parsed = Number(e.target.value);
                          setSbLsb(Number.isFinite(parsed) ? parsed : 0);
                        }}
                        className={`w-full p-1.5 font-mono font-bold rounded border ${themeClasses.cardBg} ${themeClasses.border}`}
                      />
                    </div>
                    <div>
                      <span className={`block mb-1 ${themeClasses.textMuted}`}>
                        目標 右余白 (RSB):
                      </span>
                      <input
                        type="number"
                        value={Number.isFinite(sbRsb) ? sbRsb : Math.round(60 * emScale)}
                        onChange={(e) => {
                          const parsed = Number(e.target.value);
                          setSbRsb(Number.isFinite(parsed) ? parsed : 0);
                        }}
                        className={`w-full p-1.5 font-mono font-bold rounded border ${themeClasses.cardBg} ${themeClasses.border}`}
                      />
                    </div>
                  </div>
                )}

                {sbMode === 'uniform-advance' && (
                  <div className={`pt-2 border-t text-xs ${themeClasses.border}`}>
                    <span className={`block mb-1 ${themeClasses.textMuted}`}>
                      送り幅 (Advance Width):
                    </span>
                    <div className="flex items-center gap-2 max-sm:flex-wrap">
                      <input
                        type="number"
                        step={50}
                        value={Number.isFinite(sbTargetAdvance) ? sbTargetAdvance : upm}
                        onChange={(e) => {
                          const parsed = Number(e.target.value);
                          setSbTargetAdvance(Number.isFinite(parsed) ? parsed : upm);
                        }}
                        className={`w-32 p-1.5 font-mono font-bold rounded border ${themeClasses.cardBg} ${themeClasses.border}`}
                      />
                      <button
                        type="button"
                        onClick={() => setSbTargetAdvance(upm)}
                        className={`px-2 py-1 text-[11px] rounded border transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                      >
                        全角 ({upm})
                      </button>
                      <button
                        type="button"
                        onClick={() => setSbTargetAdvance(Math.round(upm / 2))}
                        className={`px-2 py-1 text-[11px] rounded border transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                      >
                        半角 ({Math.round(upm / 2)})
                      </button>
                    </div>
                  </div>
                )}

                {(sbMode === 'offset-lsb' || sbMode === 'offset-rsb') && (
                  <div className={`pt-2 border-t text-xs ${themeClasses.border}`}>
                    <SliderRow
                      label="オフセットシフト値"
                      value={Number.isFinite(sbOffsetDelta) ? sbOffsetDelta : 0}
                      min={Math.round(-150 * emScale)}
                      max={Math.round(150 * emScale)}
                      step={Math.max(1, Math.round(5 * emScale))}
                      unit="px"
                      formatValue={(v) => (v > 0 ? `+${v}` : `${v}`)}
                      onChange={(v) => setSbOffsetDelta(v)}
                      showNumberInput
                      theme={theme}
                      themeClasses={themeClasses}
                    />
                  </div>
                )}
              </div>
            </ModalSection>

            {/* Preview Char Selector */}
            <div
              className={`p-3 rounded-xl border flex items-center justify-between text-xs max-sm:flex-wrap max-sm:gap-2 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
            >
              <span className={`font-bold ${themeClasses.textMuted}`}>
                プレビューする文字:
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {['あ', 'い', 'か', '漢', '字', 'A', '1'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setSbPreviewChar(c)}
                    className={`w-10 h-10 sm:w-7 sm:h-7 rounded border text-xs font-bold transition-colors cursor-pointer ${
                      sbPreviewChar === c
                        ? `${themeClasses.activeTool} border-transparent`
                        : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Sidebearing Preview */}
          <div className="lg:col-span-5 flex flex-col gap-3">
            <ModalSection
              title="余白・送り幅プレビュー"
              badge={
                <span className={`ml-auto font-mono text-xs ${themeClasses.textMuted}`}>
                  「{sbPreviewChar}」
                </span>
              }
              theme={theme}
              themeClasses={themeClasses}
            >
              <div className="flex flex-col items-center">
                <div
                  className={`w-full max-w-[320px] sm:max-w-[256px] aspect-square relative rounded-lg border flex items-center justify-center overflow-hidden ${themeClasses.cardBg} ${themeClasses.border}`}
                >
                  {/* Visual Sidebearing Margins */}
                  <div className="absolute inset-0 pointer-events-none opacity-20">
                    <div className="absolute left-1/2 top-0 bottom-0 w-px border-r border-dashed border-current" />
                    <div className="absolute top-1/2 left-0 right-0 h-px border-b border-dashed border-current" />
                  </div>

                  {sbPreviewGlyph && sbPreviewContours.length > 0 ? (
                    <svg viewBox={`0 0 ${upm} ${upm}`} className="w-full h-full">
                      {/* Baseline guideline */}
                      <line
                        x1={0}
                        y1={resolvedMetrics.baselineY}
                        x2={upm}
                        y2={resolvedMetrics.baselineY}
                        stroke="#f87171"
                        strokeWidth={2 * emScale}
                        strokeDasharray={`${4 * emScale} ${4 * emScale}`}
                        opacity={0.65}
                      />
                      {/* LSB guideline */}
                      <line
                        x1={sbPreviewGlyph.lsb ?? Math.round(upm * 0.05)}
                        y1={0}
                        x2={sbPreviewGlyph.lsb ?? Math.round(upm * 0.05)}
                        y2={upm}
                        stroke="#10b981"
                        strokeWidth={2 * emScale}
                        strokeDasharray={`${4 * emScale} ${4 * emScale}`}
                      />
                      {/* Advance width guideline */}
                      <line
                        x1={sbPreviewGlyph.advanceWidth || upm}
                        y1={0}
                        x2={sbPreviewGlyph.advanceWidth || upm}
                        y2={upm}
                        stroke="#ef4444"
                        strokeWidth={2 * emScale}
                        strokeDasharray={`${4 * emScale} ${4 * emScale}`}
                      />
                      {/* Glyph Contours */}
                      <path
                        d={contoursToSvgPath(normalizeGlyphContoursWinding(sbPreviewContours))}
                        fill={isLight ? '#1c1917' : '#34d399'}
                        fillRule="nonzero"
                      />
                    </svg>
                  ) : (
                    <div className={`text-center p-4 text-xs ${themeClasses.textMuted}`}>
                      文字「{sbPreviewChar}」がまだ作図されていません
                    </div>
                  )}
                </div>

                <div
                  className={`mt-2 text-[10px] text-center flex items-center gap-1 ${themeClasses.textMuted}`}
                >
                  <Info className={`w-3 h-3 shrink-0 ${themeClasses.accentText}`} />
                  <span>緑破線: LSB / 赤破線: 送り幅・ベースライン</span>
                </div>
              </div>
            </ModalSection>

            {/* Batch Execute Button */}
            <button
              type="button"
              onClick={handleExecuteSidebearingBatch}
              className={`w-full py-2.5 px-4 min-h-[44px] sm:min-h-0 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer ${themeClasses.accentBtn}`}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>選択カテゴリのサイドベアリングを一括調整</span>
            </button>

            {sbLastSummary.length > 0 && (
              <div
                className={`p-2.5 rounded-xl border text-[11px] space-y-1.5 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
              >
                <div className="flex items-center justify-between font-bold">
                  <span>直近の変更サマリー</span>
                  <span className="font-mono tabular-nums">{sbLastSummary.length}文字</span>
                </div>
                <div className="max-h-28 overflow-y-auto space-y-1 font-mono text-[10px] tabular-nums">
                  {sbLastSummary.slice(0, 8).map((item) => (
                    <div key={item.ivsKey ?? String(item.unicode)} className="flex items-center justify-between gap-2">
                      <span className="font-sans font-bold">{item.char}</span>
                      <span className={themeClasses.textMuted}>
                        LSB {item.prevLsb}→{item.newLsb} / 幅 {item.prevAdvance}→{item.newAdvance}
                      </span>
                    </div>
                  ))}
                  {sbLastSummary.length > 8 && (
                    <div className={`text-right ${themeClasses.textMuted}`}>
                      …他 {sbLastSummary.length - 8} 文字
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </ModalShell>
  );
};
