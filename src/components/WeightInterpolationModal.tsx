import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  Copy,
  CheckCircle2,
  FolderArchive,
  Sliders,
  X,
} from 'lucide-react';
import JSZip from 'jszip';
import { FontProject, GlyphData, IvsGlyphVariant, PathContour } from '../types';
import { ThemeMode, isLightTheme, getThemeClasses } from '../utils/theme';
import {
  adjustContoursWeight,
  getContoursBoundingBox,
  getSafeGlyphViewBox,
  interpolateContours,
  groupContoursForRendering,
  analyzeMasterCompatibility,
  alignContoursToReference,
} from '../utils/path';
import {
  compileFont,
  compileVariableFontPrototype,
  compileMultiAxisVariableFont,
  MultiAxisConfigItem,
  formatFontCompileError,
  sanitizeFontFilenamePart,
  DEFAULT_UPM,
  resolveBaselineY,
} from '../utils/font';
import { isEffectivePixelFontProject, isPixelOnlyGlyph, resolveGlyphContoursForTools } from '../utils/glyphCompletion';
import { cloneContours } from '../utils/customParts';
import { createLocalSnapshot } from '../utils/storageManager';
import { downloadBlob } from '../utils/download';
import { useIsTopModal } from './modals/ModalStackFrame';
import { ModalShell } from './modals/ModalShell';
import { ModalTabs } from './modals/ModalTabs';
import { ModalFooter } from './modals/ModalFooter';
import {
  WorkerCancelledError,
  isWebWorkerSupported,
  runFontWorkerTask,
} from '../workers/fontWorkerClient';
import {
  WEIGHT_PRESETS,
  WeightPreset,
  WeightPresetKey,
  WeightScope,
  estimateWeightClassFromDelta,
  isUnicodeInWeightScope,
} from './weightInterp/weightPresets';
import { FamilyWeightTab } from './weightInterp/FamilyWeightTab';
import { MasterMorphTab } from './weightInterp/MasterMorphTab';
import { MultiAxisVariableTab, ExternalMasterSlot } from './weightInterp/MultiAxisVariableTab';

export type { WeightPresetKey };

interface WeightInterpolationModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  selectedUnicode: number;
  theme: ThemeMode;
  onShowToast?: (text: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
  onCommitHistory?: (targetUnicode?: number) => void;
  onCommitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  onCommitProjectHistory?: () => void;
  onCommitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  onMetricsChanged?: (reason: string) => void;
  onSelectGlyphForEdit?: (unicode: number) => void;
  activeIvsKey?: string | null;
  initialTab?: 'family' | 'master' | 'varfont';
}



export const WeightInterpolationModal: React.FC<WeightInterpolationModalProps> = ({
  isOpen,
  onClose,
  project,
  setProject,
  selectedUnicode,
  theme,
  onShowToast,
  onCommitHistory,
  onCommitBatchHistory,
  onCommitProjectHistory,
  onCommitAtomicBatch,
  onMetricsChanged,
  onSelectGlyphForEdit,
  activeIvsKey,
  initialTab,
}) => {
  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);
  const upm =
    project.metadata?.unitsPerEm && project.metadata.unitsPerEm > 0
      ? project.metadata.unitsPerEm
      : DEFAULT_UPM;
  const emScale = upm / 1000;
  const baselineY = resolveBaselineY(project.metadata?.ascender, upm);

  // Mode: 'family', 'master', or 'varfont'
  const [activeTab, setActiveTab] = useState<'family' | 'master' | 'varfont'>(initialTab ?? 'family');
  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);
  const [varFontAxes, setVarFontAxes] = useState<MultiAxisConfigItem[]>([
    { tag: 'wght', enabled: true, minValue: 300, defaultValue: 400, maxValue: 700, weightDelta: 65 },
    { tag: 'wdth', enabled: true, minValue: 75, defaultValue: 100, maxValue: 125 },
    { tag: 'slnt', enabled: false, minValue: -12, defaultValue: 0, maxValue: 0 },
    { tag: 'opsz', enabled: false, minValue: 8, defaultValue: 14, maxValue: 36 },
  ]);
  const [varMasterProjects, setVarMasterProjects] = useState<
    Partial<Record<ExternalMasterSlot, FontProject>>
  >({});
  const [isExportingMultiVf, setIsExportingMultiVf] = useState(false);

  // Family settings
  const [, setSelectedPreset] = useState<WeightPresetKey>('bold');
  const [weightDelta, setWeightDelta] = useState<number>(70);
  const [scope, setScope] = useState<WeightScope>('all');
  const [showOriginalOverlay, setShowOriginalOverlay] = useState<boolean>(true);
  const [previewSampleText, setPreviewSampleText] = useState<string>('永青木あいうABC123');
  const [isExportingZip, setIsExportingZip] = useState<boolean>(false);
  const [zipProgress, setZipProgress] = useState<{
    current: number;
    total: number;
    label: string;
    percent: number;
    stage: string;
  } | null>(null);
  const isPixelProject = useMemo(() => isEffectivePixelFontProject(project), [project]);
  const [zipMergeOverlaps, setZipMergeOverlaps] = useState<boolean>(() => !isPixelProject);
  const [zipBalanceSideBearings, setZipBalanceSideBearings] = useState<boolean>(() => !isPixelProject);
  const [zipExportFormat, setZipExportFormat] = useState<'otf' | 'ttf'>('otf');
  const [adjustAdvanceWidth, setAdjustAdvanceWidth] = useState<boolean>(false);
  const [pendingNewProject, setPendingNewProject] = useState<{
    styleName: string;
    usWeightClass: number;
    projectName: string;
  } | null>(null);
  const [previewUnicode, setPreviewUnicode] = useState<number>(selectedUnicode);
  const [useProportionalSampleWidth, setUseProportionalSampleWidth] = useState<boolean>(false);
  const [masterSearchQuery, setMasterSearchQuery] = useState<string>('');
  const [showAllMasterThumbs, setShowAllMasterThumbs] = useState<boolean>(false);
  const [thumbAssignTarget, setThumbAssignTarget] = useState<'A' | 'B'>('B');
  const [includePixelGlyphs, setIncludePixelGlyphs] = useState<boolean>(true);
  const abortZipRef = useRef<boolean>(false);
  const zipAbortControllerRef = useRef<AbortController | null>(null);
  const vfAbortControllerRef = useRef<AbortController | null>(null);

  // Fullscreen mode state
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  const scaledWeightDelta = weightDelta * emScale;

  // Helper to resolve vector contours for any glyph (including pixelData-only glyphs)
  const resolveGlyphContours = useCallback(
    (g?: GlyphData | null): PathContour[] =>
      resolveGlyphContoursForTools(g, project.metadata, project.pixelFontSettings),
    [project.metadata, project.pixelFontSettings]
  );

  const allGlyphs = useMemo(
    () => Object.values(project.glyphs || {}) as GlyphData[],
    [project.glyphs]
  );

  const nonEmptyGlyphs = useMemo(
    () =>
      allGlyphs.filter((g) => g && resolveGlyphContours(g).length > 0),
    [allGlyphs, resolveGlyphContours]
  );

  const nonEmptyGlyphsRef = useRef<GlyphData[]>(nonEmptyGlyphs);
  nonEmptyGlyphsRef.current = nonEmptyGlyphs;

  // Master interpolation settings
  const [masterAUnicode, setMasterAUnicode] = useState<number>(selectedUnicode);
  const [masterBUnicode, setMasterBUnicode] = useState<number>(() => {
    const other = nonEmptyGlyphs.find((g) => g.unicode !== selectedUnicode);
    return other ? other.unicode : selectedUnicode;
  });
  const [interpFactor, setInterpFactor] = useState<number>(0.5); // 0.0 to 1.0

  const wasOpenRef = React.useRef<boolean>(false);
  const lastSelectedUnicodeRef = React.useRef<number>(selectedUnicode);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      abortZipRef.current = true;
      zipAbortControllerRef.current?.abort();
      zipAbortControllerRef.current = null;
      vfAbortControllerRef.current?.abort();
      vfAbortControllerRef.current = null;
      setPendingNewProject(null);
      return;
    }
    const justOpened = !wasOpenRef.current;
    if (justOpened) {
      setZipMergeOverlaps(!isPixelProject);
      setZipBalanceSideBearings(!isPixelProject);
    }
    if (justOpened || lastSelectedUnicodeRef.current !== selectedUnicode) {
      setPreviewUnicode(selectedUnicode);
      setMasterAUnicode(selectedUnicode);
      const other = nonEmptyGlyphsRef.current.find((g) => g.unicode !== selectedUnicode);
      setMasterBUnicode(other ? other.unicode : selectedUnicode);
      lastSelectedUnicodeRef.current = selectedUnicode;
      wasOpenRef.current = true;
    }
  }, [isOpen, selectedUnicode, isPixelProject]);

  useEffect(() => {
    return () => {
      abortZipRef.current = true;
      zipAbortControllerRef.current?.abort();
      zipAbortControllerRef.current = null;
      vfAbortControllerRef.current?.abort();
      vfAbortControllerRef.current = null;
    };
  }, []);

  const isTopModal = useIsTopModal();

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
      } else if ((e.key === 'f' || e.key === 'F') && !isInput && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setIsFullscreen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isTopModal, isFullscreen, onClose]);

  // Active apply-target glyph (follows selectedUnicode, not preview chip switcher)
  const selectedGlyph = useMemo(() => {
    return project.glyphs[selectedUnicode] || null;
  }, [project.glyphs, selectedUnicode]);

  const activeIvsVariant = useMemo(
    () => (activeIvsKey && project.ivsVariants?.[activeIvsKey]) || null,
    [activeIvsKey, project.ivsVariants]
  );

  // Current active preview glyph
  const currentGlyph = useMemo(() => {
    return project.glyphs[previewUnicode] || project.glyphs[selectedUnicode] || allGlyphs[0] || null;
  }, [project.glyphs, allGlyphs, previewUnicode, selectedUnicode]);

  // Target glyphs & IVS variants in scope + separation of editable vs locked glyphs
  const {
    targetGlyphs,
    targetIvsVariants,
    lockedTargetCount,
    openContourCount,
    pixelTargetCount,
  } = useMemo(() => {
    const list: GlyphData[] = [];
    const ivsList: Array<[string, IvsGlyphVariant]> = [];
    let lockedCount = 0;
    let openCount = 0;
    let pixelCount = 0;

    for (const g of allGlyphs) {
      if (!g) continue;
      const resolved = resolveGlyphContours(g);
      if (resolved.length === 0) continue;
      if (!isUnicodeInWeightScope(g.unicode, scope, selectedUnicode)) continue;

      const pixelOnly = isPixelOnlyGlyph(g);
      if (pixelOnly) {
        pixelCount++;
        if (!includePixelGlyphs) continue;
      }

      if (g.locked) {
        lockedCount++;
      } else {
        list.push(g);
        openCount += resolved.filter((c) => !c.closed).length;
      }
    }

    for (const [ivsKey, variant] of Object.entries(project.ivsVariants || {})) {
      if (!variant?.glyph) continue;
      const resolved = resolveGlyphContours(variant.glyph);
      if (resolved.length === 0) continue;
      if (!isUnicodeInWeightScope(variant.baseUnicode, scope, selectedUnicode)) continue;

      const pixelOnly = isPixelOnlyGlyph(variant.glyph);
      if (pixelOnly) {
        pixelCount++;
        if (!includePixelGlyphs) continue;
      }

      if (variant.glyph.locked) {
        lockedCount++;
      } else {
        ivsList.push([ivsKey, variant]);
        openCount += resolved.filter((c) => !c.closed).length;
      }
    }

    return {
      targetGlyphs: list,
      targetIvsVariants: ivsList,
      lockedTargetCount: lockedCount,
      openContourCount: openCount,
      pixelTargetCount: pixelCount,
    };
  }, [allGlyphs, project.ivsVariants, scope, selectedUnicode, resolveGlyphContours, includePixelGlyphs]);

  // Quick glyph switcher candidates
  const quickGlyphs = useMemo(() => {
    const result: GlyphData[] = [];
    const seen = new Set<string>();

    if (currentGlyph && resolveGlyphContours(currentGlyph).length > 0) {
      result.push(currentGlyph);
      seen.add(currentGlyph.char);
    }
    for (const g of nonEmptyGlyphs) {
      if (result.length >= 8) break;
      if (!seen.has(g.char)) {
        result.push(g);
        seen.add(g.char);
      }
    }
    return result;
  }, [nonEmptyGlyphs, currentGlyph, resolveGlyphContours]);

  // Handle Preset Change
  const handlePresetSelect = (preset: WeightPreset) => {
    setSelectedPreset(preset.key);
    setWeightDelta(preset.delta);
  };

  // Preview Contours for Single Glyph
  const previewOriginalContours = useMemo(() => {
    return resolveGlyphContours(currentGlyph);
  }, [currentGlyph, resolveGlyphContours]);

  const previewModifiedContours = useMemo(() => {
    if (!previewOriginalContours || previewOriginalContours.length === 0) return [];
    if (weightDelta === 0) return previewOriginalContours;
    return adjustContoursWeight(previewOriginalContours, scaledWeightDelta);
  }, [previewOriginalContours, weightDelta, scaledWeightDelta]);

  // Live Sample Text Render Paths (grouped with holes preserved)
  const sampleTextGlyphPaths = useMemo(() => {
    const chars = Array.from(previewSampleText);
    return chars.map((ch) => {
      const u = ch.codePointAt(0);
      if (!u) return { char: ch, unicode: undefined, groups: [], hasGlyph: false, advanceWidth: upm };
      const g = project.glyphs[u];
      const baseContours = resolveGlyphContours(g);
      if (!g || baseContours.length === 0) {
        return { char: ch, unicode: u, groups: [], hasGlyph: false, advanceWidth: upm };
      }
      const adjusted =
        weightDelta === 0 ? baseContours : adjustContoursWeight(baseContours, scaledWeightDelta);
      const baseAdv = g.advanceWidth && g.advanceWidth > 0 ? g.advanceWidth : upm;
      const effectiveAdv =
        adjustAdvanceWidth && weightDelta !== 0
          ? Math.max(1, Math.round(baseAdv + scaledWeightDelta * 2))
          : baseAdv;
      return {
        char: ch,
        unicode: u,
        groups: groupContoursForRendering(adjusted),
        viewBox: getSafeGlyphViewBox(adjusted, upm),
        hasGlyph: true,
        advanceWidth: effectiveAdv,
      };
    });
  }, [previewSampleText, project.glyphs, weightDelta, scaledWeightDelta, adjustAdvanceWidth, resolveGlyphContours, upm]);

  // Master interpolation contours
  const glyphA = project.glyphs[masterAUnicode];
  const glyphB = project.glyphs[masterBUnicode];
  const glyphAContours = useMemo(() => resolveGlyphContours(glyphA), [glyphA, resolveGlyphContours]);
  const glyphBContours = useMemo(() => resolveGlyphContours(glyphB), [glyphB, resolveGlyphContours]);

  const masterCompatReport = useMemo(() => {
    if (masterAUnicode === masterBUnicode && glyphAContours.length > 0 && glyphBContours.length > 0) {
      return null;
    }
    return analyzeMasterCompatibility(glyphAContours, glyphBContours);
  }, [glyphAContours, glyphBContours, masterAUnicode, masterBUnicode]);

  const masterCompatStatus = useMemo(() => {
    if (glyphAContours.length === 0 || glyphBContours.length === 0) {
      return { kind: 'empty' as const, label: '両方のマスターに輪郭のある文字を選択してください' };
    }
    if (masterAUnicode === masterBUnicode) {
      return {
        kind: 'same' as const,
        label: 'マスター A と B に同じ文字が選択されています（異なる2文字を選択してください）',
      };
    }
    if (!masterCompatReport) {
      return { kind: 'empty' as const, label: '両方のマスターに輪郭のある文字を選択してください' };
    }
    if (
      masterCompatReport.status === 'contour_count_mismatch' ||
      masterCompatReport.status === 'closed_mismatch'
    ) {
      return { kind: 'mismatch' as const, label: masterCompatReport.summary };
    }
    if (masterCompatReport.status === 'node_count_mismatch') {
      return { kind: 'resampled' as const, label: masterCompatReport.summary };
    }
    if (masterCompatReport.status === 'alignable') {
      return { kind: 'alignable' as const, label: masterCompatReport.summary };
    }
    return { kind: 'exact' as const, label: masterCompatReport.summary };
  }, [glyphAContours.length, glyphBContours.length, masterAUnicode, masterBUnicode, masterCompatReport]);

  const masterInterpContours = useMemo(() => {
    if (!glyphAContours.length || !glyphBContours.length) return [];
    return interpolateContours(glyphAContours, glyphBContours, interpFactor);
  }, [glyphAContours, glyphBContours, interpFactor]);

  const handleAutoAlignMasterB = () => {
    if (!glyphAContours.length || !glyphBContours.length || masterAUnicode === masterBUnicode) return;
    if (glyphB?.locked) {
      onShowToast?.('マスター B の文字はロック保護されているため整列できません', 'warning');
      return;
    }
    const { contours: aligned, changedCount } = alignContoursToReference(glyphAContours, glyphBContours);
    if (changedCount === 0) {
      onShowToast?.('開始点・パスの向きはすでに揃っています', 'info');
      return;
    }
    onCommitHistory?.(masterBUnicode);
    setProject((prev) => {
      const target = prev.glyphs[masterBUnicode];
      if (!target) return prev;
      return {
        ...prev,
        glyphs: {
          ...prev.glyphs,
          [masterBUnicode]: {
            ...target,
            contours: aligned,
            pixelData: undefined,
            vectorContoursBackup: undefined,
            modified: true,
          },
        },
        updatedAt: Date.now(),
      };
    });
    onShowToast?.(`マスター B の ${changedCount} 本の輪郭の開始点・向きを自動整列しました`, 'success');
  };

  // Apply Weight Delta to Current Project
  const handleApplyToProject = () => {
    if (weightDelta === 0) {
      onShowToast?.('太さオフセットが ±0px のため、適用する変更がありません', 'info');
      return;
    }
    if (targetGlyphs.length === 0 && targetIvsVariants.length === 0) {
      onShowToast?.(
        lockedTargetCount > 0
          ? `対象範囲の ${lockedTargetCount} 文字はロック保護されているため変更されませんでした`
          : '対象となる文字がありません',
        'warning'
      );
      return;
    }

    const shouldUpdateMetadata = scope === 'all';
    const presetObj = WEIGHT_PRESETS.find((p) => p.delta === weightDelta);
    const baseWeightClass = project.metadata.usWeightClass ?? 400;
    const rawTargetWeight = presetObj
      ? presetObj.usWeightClass
      : estimateWeightClassFromDelta(weightDelta);
    const newWeightClass =
      baseWeightClass === 400
        ? rawTargetWeight
        : Math.max(100, Math.min(900, Math.round(baseWeightClass + (rawTargetWeight - 400))));
    const matchedTargetPreset = WEIGHT_PRESETS.find((p) => p.usWeightClass === newWeightClass);
    const newStyleName =
      baseWeightClass === 400
        ? presetObj
          ? presetObj.styleName
          : project.metadata.styleName
        : matchedTargetPreset
          ? matchedTargetPreset.styleName
          : project.metadata.styleName;

    const changedUnicodes = targetGlyphs.map((g) => g.unicode);
    const changedIvsKeys = targetIvsVariants.map(([key]) => key);

    if (onCommitAtomicBatch) {
      onCommitAtomicBatch(changedUnicodes, changedIvsKeys, {
        includeProject: shouldUpdateMetadata,
        label: 'weight-batch',
      });
    } else {
      if (onCommitBatchHistory) {
        onCommitBatchHistory(changedUnicodes, changedIvsKeys);
      } else {
        for (const u of changedUnicodes) {
          onCommitHistory?.(u);
        }
      }
      if (shouldUpdateMetadata) {
        onCommitProjectHistory?.();
      }
    }

    const count = changedUnicodes.length + changedIvsKeys.length;

    setProject((prev) => {
      const updatedGlyphs = { ...prev.glyphs };
      for (const unicode of changedUnicodes) {
        const g = updatedGlyphs[unicode];
        if (!g || g.locked) continue;
        const sourceContours = resolveGlyphContours(g);
        if (sourceContours.length === 0) continue;
        const modified = adjustContoursWeight(sourceContours, scaledWeightDelta);
        const bbox = getContoursBoundingBox(modified);
        const shouldClearPixel = Boolean(g.pixelData);
        const computedLsb =
          Number.isFinite(bbox.minX) && (bbox.width > 0 || bbox.height > 0)
            ? Math.max(0, Math.round(bbox.minX))
            : g.lsb;
        const nextAdvance = adjustAdvanceWidth
          ? Math.max(1, Math.round((g.advanceWidth || upm) + scaledWeightDelta * 2))
          : g.advanceWidth;
        updatedGlyphs[g.unicode] = {
          ...g,
          contours: modified,
          ...(shouldClearPixel ? { pixelData: undefined, vectorContoursBackup: undefined } : {}),
          ...(g.componentRefs ? { componentRefs: undefined } : {}),
          advanceWidth: nextAdvance,
          lsb: computedLsb,
          modified: true,
        };
      }

      let nextIvsVariants = prev.ivsVariants;
      if (changedIvsKeys.length > 0 && prev.ivsVariants) {
        nextIvsVariants = { ...prev.ivsVariants };
        const now = Date.now();
        for (const ivsKey of changedIvsKeys) {
          const variant = nextIvsVariants[ivsKey];
          if (!variant?.glyph || variant.glyph.locked) continue;
          const g = variant.glyph;
          const sourceContours = resolveGlyphContours(g);
          if (sourceContours.length === 0) continue;
          const modified = adjustContoursWeight(sourceContours, scaledWeightDelta);
          const bbox = getContoursBoundingBox(modified);
          const shouldClearPixel = Boolean(g.pixelData);
          const computedLsb =
            Number.isFinite(bbox.minX) && (bbox.width > 0 || bbox.height > 0)
              ? Math.max(0, Math.round(bbox.minX))
              : g.lsb;
          const nextAdvance = adjustAdvanceWidth
            ? Math.max(1, Math.round((g.advanceWidth || upm) + scaledWeightDelta * 2))
            : g.advanceWidth;
          nextIvsVariants[ivsKey] = {
            ...variant,
            glyph: {
              ...g,
              contours: modified,
              ...(shouldClearPixel ? { pixelData: undefined, vectorContoursBackup: undefined } : {}),
              ...(g.componentRefs ? { componentRefs: undefined } : {}),
              advanceWidth: nextAdvance,
              lsb: computedLsb,
              modified: true,
            },
            updatedAt: now,
          };
        }
      }

      return {
        ...prev,
        metadata: shouldUpdateMetadata
          ? {
              ...prev.metadata,
              styleName: newStyleName,
              usWeightClass: newWeightClass,
            }
          : prev.metadata,
        glyphs: updatedGlyphs,
        ...(nextIvsVariants !== prev.ivsVariants ? { ivsVariants: nextIvsVariants } : {}),
        updatedAt: Date.now(),
      };
    });

    onMetricsChanged?.('palt');

    const sign = weightDelta > 0 ? `+${weightDelta}px` : `${weightDelta}px`;
    const lockedNote = lockedTargetCount > 0 ? `（ロック保護 ${lockedTargetCount}件除外）` : '';
    const metaNote = !shouldUpdateMetadata
      ? '（部分適用のためスタイル名・Weightは維持）'
      : presetObj
        ? `／スタイル名「${newStyleName}」・Weight ${newWeightClass} に更新しました`
        : `／Weight ${newWeightClass} に更新しました（スタイル名は変更なし）`;
    onShowToast?.(
      `${count}文字のウェイトを補正しました (${sign})${lockedNote}${metaNote}`,
      'success'
    );
    onClose();
  };

  // Duplicate as New Weight Project (Step 1: open inline confirmation)
  const handleRequestNewWeightProject = () => {
    const presetObj = WEIGHT_PRESETS.find((p) => p.delta === weightDelta);
    const baseWeightClass = project.metadata.usWeightClass ?? 400;
    const rawTargetWeight = presetObj
      ? presetObj.usWeightClass
      : estimateWeightClassFromDelta(weightDelta);
    const newWeightClass =
      baseWeightClass === 400
        ? rawTargetWeight
        : Math.max(100, Math.min(900, Math.round(baseWeightClass + (rawTargetWeight - 400))));
    const matchedTargetPreset = WEIGHT_PRESETS.find((p) => p.usWeightClass === newWeightClass);
    const newStyleName =
      baseWeightClass === 400
        ? presetObj
          ? presetObj.styleName
          : weightDelta === 0
            ? 'Regular'
            : weightDelta > 0
              ? `Bold+${weightDelta}`
              : `Light${weightDelta}`
        : matchedTargetPreset
          ? matchedTargetPreset.styleName
          : weightDelta === 0
            ? project.metadata.styleName || 'Regular'
            : weightDelta > 0
              ? `${project.metadata.styleName || 'Regular'}+${weightDelta}`
              : `${project.metadata.styleName || 'Regular'}${weightDelta}`;
    const newProjectName = `${project.metadata.familyName || 'Font'} ${newStyleName}`;
    setPendingNewProject({
      styleName: newStyleName,
      usWeightClass: newWeightClass,
      projectName: newProjectName,
    });
  };

  // Duplicate as New Weight Project (Step 2: confirmed via inline card)
  const handleConfirmNewWeightProject = () => {
    if (!pendingNewProject) return;
    const {
      styleName: newStyleName,
      usWeightClass: newWeightClass,
      projectName: newProjectName,
    } = pendingNewProject;

    const snapshotRes = createLocalSnapshot(
      project,
      'manual',
      `ウェイト作成前のバックアップ (${project.metadata.styleName || 'Regular'})`
    );
    if (!snapshotRes.success) {
      onShowToast?.(
        snapshotRes.error ||
          '元のプロジェクトのスナップショット作成に失敗したため、新規プロジェクト作成を中止しました',
        'error'
      );
      setPendingNewProject(null);
      return;
    }

    const updatedGlyphs: Record<number, GlyphData> = {};
    for (const [key, rawG] of Object.entries(project.glyphs || {})) {
      const g = rawG as GlyphData;
      if (!g) continue;
      if (g.locked || (!includePixelGlyphs && isPixelOnlyGlyph(g))) {
        updatedGlyphs[Number(key)] = { ...g };
        continue;
      }
      const sourceContours = resolveGlyphContours(g);
      if (sourceContours.length === 0) {
        updatedGlyphs[Number(key)] = { ...g };
        continue;
      }
      const adjusted =
        weightDelta === 0
          ? cloneContours(sourceContours)
          : adjustContoursWeight(sourceContours, scaledWeightDelta);
      const bbox = getContoursBoundingBox(adjusted);
      const shouldClearPixel =
        Boolean(g.pixelData) && (weightDelta !== 0 || !g.contours || g.contours.length === 0);
      const nextAdvance =
        adjustAdvanceWidth && weightDelta !== 0
          ? Math.max(1, Math.round((g.advanceWidth || upm) + scaledWeightDelta * 2))
          : g.advanceWidth;
      updatedGlyphs[Number(key)] = {
        ...g,
        contours: adjusted,
        ...(shouldClearPixel ? { pixelData: undefined, vectorContoursBackup: undefined } : {}),
        ...(weightDelta !== 0 && g.componentRefs ? { componentRefs: undefined } : {}),
        advanceWidth: nextAdvance,
        lsb:
          Number.isFinite(bbox.minX) && (bbox.width > 0 || bbox.height > 0)
            ? Math.max(0, Math.round(bbox.minX))
            : g.lsb,
        modified: true,
      };
    }

    let updatedIvsVariants = project.ivsVariants;
    if (project.ivsVariants) {
      updatedIvsVariants = {};
      for (const [ivsKey, variant] of Object.entries(project.ivsVariants)) {
        if (!variant?.glyph) continue;
        const g = variant.glyph;
        if (g.locked || (!includePixelGlyphs && isPixelOnlyGlyph(g))) {
          updatedIvsVariants[ivsKey] = { ...variant };
          continue;
        }
        const sourceContours = resolveGlyphContours(g);
        if (sourceContours.length === 0) {
          updatedIvsVariants[ivsKey] = { ...variant };
          continue;
        }
        const adjusted =
          weightDelta === 0
            ? cloneContours(sourceContours)
            : adjustContoursWeight(sourceContours, scaledWeightDelta);
        const bbox = getContoursBoundingBox(adjusted);
        const shouldClearPixel =
          Boolean(g.pixelData) && (weightDelta !== 0 || !g.contours || g.contours.length === 0);
        const nextAdvance =
          adjustAdvanceWidth && weightDelta !== 0
            ? Math.max(1, Math.round((g.advanceWidth || upm) + scaledWeightDelta * 2))
            : g.advanceWidth;
        updatedIvsVariants[ivsKey] = {
          ...variant,
          glyph: {
            ...g,
            contours: adjusted,
            ...(shouldClearPixel ? { pixelData: undefined, vectorContoursBackup: undefined } : {}),
            ...(weightDelta !== 0 && g.componentRefs ? { componentRefs: undefined } : {}),
            advanceWidth: nextAdvance,
            lsb:
              Number.isFinite(bbox.minX) && (bbox.width > 0 || bbox.height > 0)
                ? Math.max(0, Math.round(bbox.minX))
                : g.lsb,
            modified: true,
          },
          updatedAt: Date.now(),
        };
      }
    }

    const now = Date.now();
    const newProj: FontProject = {
      ...project,
      id: `proj-${now}-${Math.random().toString(36).slice(2, 6)}`,
      name: newProjectName,
      metadata: {
        ...project.metadata,
        styleName: newStyleName,
        usWeightClass: newWeightClass,
      },
      glyphs: updatedGlyphs,
      ...(updatedIvsVariants ? { ivsVariants: updatedIvsVariants } : {}),
      createdAt: now,
      updatedAt: now,
    };

    setPendingNewProject(null);
    setProject(newProj);
    onShowToast?.(
      `新しいウェイトプロジェクト「${newProjectName}」を作成しました！元のプロジェクトはスナップショットに保存しました（ストレージ管理から復元できます）。`,
      'success'
    );
    onClose();
  };

  // Batch Export Entire Weight Family as ZIP (Web Worker with main-thread fallback)
  const handleBatchExportWeightFamilyZip = async () => {
    abortZipRef.current = false;
    zipAbortControllerRef.current?.abort();
    const controller = new AbortController();
    zipAbortControllerRef.current = controller;
    setIsExportingZip(true);

    const exportPresets = [
      { name: 'Light', delta: -22, usWeightClass: 300 },
      { name: 'Regular', delta: 0, usWeightClass: 400 },
      { name: 'Medium', delta: 22, usWeightClass: 500 },
      { name: 'Bold', delta: 70, usWeightClass: 700 },
      { name: 'ExtraBold', delta: 100, usWeightClass: 800 },
    ];
    setZipProgress({
      current: 0,
      total: exportPresets.length,
      label: exportPresets[0].name,
      percent: 0,
      stage: '全ウェイトファミリーをコンパイル中...',
    });
    onShowToast?.('全ウェイトファミリーをコンパイル中...', 'info');

    try {
      if (isWebWorkerSupported()) {
        const res = await runFontWorkerTask(
          'weightFamilyZip',
          {
            project,
            presets: exportPresets,
            zipExportFormat,
            zipMergeOverlaps,
            zipBalanceSideBearings,
            adjustAdvanceWidth,
            includePixelGlyphs,
            emScale,
            upm,
          },
          {
            signal: controller.signal,
            onProgress: (p) => {
              setZipProgress({
                current: p.current ?? 0,
                total: p.total ?? exportPresets.length,
                label: p.label || exportPresets[0].name,
                percent: p.percent,
                stage: p.stage,
              });
            },
          }
        );

        const zipBlob = new Blob([res.zipBuffer], { type: 'application/zip' });
        downloadBlob(zipBlob, res.filename);
        onShowToast?.(
          res.warnings.length > 0
            ? `全5ウェイトのフォントファミリー（ZIP）を出力しました（警告 ${res.warnings.length}件）`
            : `全5ウェイトのフォントファミリー（ZIP）を出力しました！`,
          res.warnings.length > 0 ? 'warning' : 'success'
        );
        return;
      }

      const zip = new JSZip();
      const safeFamilyName = sanitizeFontFilenamePart(project.metadata.familyName, 'MyCustomFont');
      const collectedWarnings = new Set<string>();

      for (let i = 0; i < exportPresets.length; i++) {
        if (abortZipRef.current) {
          onShowToast?.('ウェイトファミリーのZIP出力を中断しました', 'warning');
          return;
        }
        const p = exportPresets[i];
        setZipProgress({
          current: i,
          total: exportPresets.length,
          label: p.name,
          percent: Math.round((i / exportPresets.length) * 90),
          stage: `ZIP コンパイル中: ${p.name}`,
        });
        // Yield to UI thread so progress updates & cancel button stay responsive
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (abortZipRef.current) {
          onShowToast?.('ウェイトファミリーのZIP出力を中断しました', 'warning');
          return;
        }

        const scaledPresetDelta = p.delta * emScale;
        const weightGlyphs: Record<number, GlyphData> = {};
        for (const [key, rawG] of Object.entries(project.glyphs || {})) {
          const g = rawG as GlyphData;
          if (!g) continue;
          if (!includePixelGlyphs && isPixelOnlyGlyph(g)) {
            weightGlyphs[Number(key)] = { ...g };
            continue;
          }
          const sourceContours = resolveGlyphContours(g);
          if (sourceContours.length === 0) {
            weightGlyphs[Number(key)] = { ...g };
            continue;
          }
          const adjusted =
            p.delta === 0
              ? cloneContours(sourceContours)
              : adjustContoursWeight(sourceContours, scaledPresetDelta);
          const bbox = getContoursBoundingBox(adjusted);
          const shouldClearPixel =
            Boolean(g.pixelData) && (p.delta !== 0 || !g.contours || g.contours.length === 0);
          const nextAdv = adjustAdvanceWidth && p.delta !== 0
            ? Math.max(1, Math.round((g.advanceWidth || upm) + scaledPresetDelta * 2))
            : g.advanceWidth;
          weightGlyphs[Number(key)] = {
            ...g,
            contours: adjusted,
            ...(shouldClearPixel ? { pixelData: undefined, vectorContoursBackup: undefined } : {}),
            ...(p.delta !== 0 && g.componentRefs ? { componentRefs: undefined } : {}),
            advanceWidth: nextAdv,
            lsb:
              Number.isFinite(bbox.minX) && (bbox.width > 0 || bbox.height > 0)
                ? Math.max(0, Math.round(bbox.minX))
                : g.lsb,
          };
        }

        let weightIvsVariants = project.ivsVariants;
        if (project.ivsVariants) {
          weightIvsVariants = {};
          for (const [ivsKey, variant] of Object.entries(project.ivsVariants)) {
            if (!variant?.glyph) continue;
            const g = variant.glyph;
            if (!includePixelGlyphs && isPixelOnlyGlyph(g)) {
              weightIvsVariants[ivsKey] = { ...variant };
              continue;
            }
            const sourceContours = resolveGlyphContours(g);
            if (sourceContours.length === 0) {
              weightIvsVariants[ivsKey] = { ...variant };
              continue;
            }
            const adjusted =
              p.delta === 0
                ? cloneContours(sourceContours)
                : adjustContoursWeight(sourceContours, scaledPresetDelta);
            const bbox = getContoursBoundingBox(adjusted);
            const shouldClearPixel =
              Boolean(g.pixelData) && (p.delta !== 0 || !g.contours || g.contours.length === 0);
            const nextAdv = adjustAdvanceWidth && p.delta !== 0
              ? Math.max(1, Math.round((g.advanceWidth || upm) + scaledPresetDelta * 2))
              : g.advanceWidth;
            weightIvsVariants[ivsKey] = {
              ...variant,
              glyph: {
                ...g,
                contours: adjusted,
                ...(shouldClearPixel ? { pixelData: undefined, vectorContoursBackup: undefined } : {}),
                ...(p.delta !== 0 && g.componentRefs ? { componentRefs: undefined } : {}),
                advanceWidth: nextAdv,
                lsb:
                  Number.isFinite(bbox.minX) && (bbox.width > 0 || bbox.height > 0)
                    ? Math.max(0, Math.round(bbox.minX))
                    : g.lsb,
              },
            };
          }
        }

        const weightProj: FontProject = {
          ...project,
          metadata: {
            ...project.metadata,
            styleName: p.name,
            usWeightClass: p.usWeightClass,
          },
          glyphs: weightGlyphs,
          ...(weightIvsVariants ? { ivsVariants: weightIvsVariants } : {}),
        };

        const result = compileFont(weightProj, {
          scaleFactor: 1.0,
          mergeOverlaps: zipMergeOverlaps,
          balanceSideBearings: zipBalanceSideBearings,
          normalizeWinding: true,
          skipBlobUrl: true,
          format: zipExportFormat,
        });

        for (const w of result?.warnings || []) {
          collectedWarnings.add(w);
        }

        if (result?.buffer) {
          const safeStyleName = sanitizeFontFilenamePart(p.name, 'Regular');
          zip.file(`${safeFamilyName}-${safeStyleName}.${zipExportFormat}`, result.buffer);
        }
        setZipProgress({
          current: i + 1,
          total: exportPresets.length,
          label: p.name,
          percent: Math.round(((i + 1) / exportPresets.length) * 95),
          stage: `${p.name} 完了`,
        });
      }

      if (abortZipRef.current) return;
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(zipBlob, `${safeFamilyName}-FontFamily-Weights.zip`);

      onShowToast?.(
        collectedWarnings.size > 0
          ? `全5ウェイトのフォントファミリー（ZIP）を出力しました（警告 ${collectedWarnings.size}件）`
          : `全5ウェイトのフォントファミリー（ZIP）を出力しました！`,
        collectedWarnings.size > 0 ? 'warning' : 'success'
      );
    } catch (error) {
      if (error instanceof WorkerCancelledError) {
        onShowToast?.('ウェイトファミリーのZIP出力を中断しました', 'warning');
        return;
      }
      console.error('Batch export error:', error);
      onShowToast?.(`ウェイト出力中にエラーが発生しました: ${formatFontCompileError(error)}`, 'error');
    } finally {
      if (zipAbortControllerRef.current === controller) {
        zipAbortControllerRef.current = null;
      }
      setIsExportingZip(false);
      setZipProgress(null);
    }
  };

  const [isExportingVariableFont, setIsExportingVariableFont] = useState(false);

  const handleExportVariableFontPrototype = async () => {
    if (isExportingVariableFont || isExportingMultiVf) return;
    vfAbortControllerRef.current?.abort();
    const controller = new AbortController();
    vfAbortControllerRef.current = controller;
    setIsExportingVariableFont(true);
    try {
      const isNegativeDelta = weightDelta < 0;
      const boldWeightDelta = weightDelta > 0 ? Math.max(20, weightDelta) : 65;
      const res = isWebWorkerSupported()
        ? await runFontWorkerTask(
            'compileVariableFontPrototype',
            { project, options: { boldWeightDelta } },
            { signal: controller.signal }
          )
        : compileVariableFontPrototype(project, { boldWeightDelta });
      const safeFamilyName = sanitizeFontFilenamePart(project.metadata.familyName, 'CustomFont');
      const blob = new Blob([res.buffer], { type: 'font/ttf' });
      downloadBlob(blob, `${safeFamilyName}-Variable.ttf`);
      const negNote = isNegativeDelta ? '（単軸試作は400→700の太字方向のみのため +65px で生成。細字方向は複数軸タブを使用してください）' : '';
      onShowToast?.(
        `バリアブル試作 (.ttf / wght ${res.minWeight}–${res.maxWeight}) を出力しました（対象 ${res.variableGlyphCount}字${res.skippedGlyphCount > 0 ? `・スキップ ${res.skippedGlyphCount}字` : ''}）${negNote}`,
        isNegativeDelta || res.skippedGlyphCount > 0 ? 'warning' : 'success'
      );
    } catch (error) {
      if (error instanceof WorkerCancelledError) {
        onShowToast?.('バリアブル試作の出力を中断しました', 'info');
        return;
      }
      onShowToast?.(
        `バリアブルフォントの試作生成に失敗しました: ${formatFontCompileError(error)}`,
        'error'
      );
    } finally {
      if (vfAbortControllerRef.current === controller) {
        vfAbortControllerRef.current = null;
      }
      setIsExportingVariableFont(false);
    }
  };

  const handleExportMultiAxisVariableFont = async () => {
    if (isExportingMultiVf || isExportingVariableFont) return;
    vfAbortControllerRef.current?.abort();
    const controller = new AbortController();
    vfAbortControllerRef.current = controller;
    setIsExportingMultiVf(true);
    try {
      const vfOptions = {
        axes: varFontAxes,
        masterProjects: varMasterProjects,
      };
      const res = isWebWorkerSupported()
        ? await runFontWorkerTask(
            'compileMultiAxisVariableFont',
            { project, options: vfOptions },
            { signal: controller.signal }
          )
        : compileMultiAxisVariableFont(project, vfOptions);
      const safeFamilyName = sanitizeFontFilenamePart(project.metadata.familyName, 'CustomFont');
      const blob = new Blob([res.buffer], { type: 'font/ttf' });
      downloadBlob(blob, `${safeFamilyName}-MultiAxis-VF.ttf`);
      const axisSummary = res.axes.map((a) => `${a.tag}:${a.minValue}–${a.maxValue}`).join(' / ');
      onShowToast?.(
        `複数軸バリアブルフォント (${axisSummary} / gvar+HVAR+STAT) を出力しました（対象 ${res.variableGlyphCount}字${res.skippedGlyphCount > 0 ? `・除外 ${res.skippedGlyphCount}字` : ''}）`,
        res.skippedGlyphCount > 0 ? 'warning' : 'success'
      );
    } catch (error) {
      if (error instanceof WorkerCancelledError) {
        onShowToast?.('複数軸バリアブルフォントの生成を中断しました', 'info');
        return;
      }
      onShowToast?.(
        `複数軸バリアブルフォントの生成に失敗しました: ${formatFontCompileError(error)}`,
        'error'
      );
    } finally {
      if (vfAbortControllerRef.current === controller) {
        vfAbortControllerRef.current = null;
      }
      setIsExportingMultiVf(false);
    }
  };

  // Apply Master Interpolation Result to Active Glyph (or active IVS variant)
  const handleApplyMasterInterp = () => {
    if (masterInterpContours.length === 0 || masterAUnicode === masterBUnicode) return;

    if (activeIvsKey && activeIvsVariant) {
      if (activeIvsVariant.glyph.locked) {
        onShowToast?.('選択中のIVS異体字はロック保護されているため上書きできません', 'warning');
        return;
      }
      if (onCommitAtomicBatch) {
        onCommitAtomicBatch([], [activeIvsKey], { label: 'master-interp-ivs' });
      } else {
        onCommitBatchHistory?.([], [activeIvsKey]);
      }

      const interpBbox = getContoursBoundingBox(masterInterpContours);
      const computedLsb =
        Number.isFinite(interpBbox.minX) && interpBbox.width > 0 ? Math.round(interpBbox.minX) : Math.round(upm * 0.05);
      const advA = glyphA?.advanceWidth && glyphA.advanceWidth > 0 ? glyphA.advanceWidth : upm;
      const advB = glyphB?.advanceWidth && glyphB.advanceWidth > 0 ? glyphB.advanceWidth : upm;
      const interpAdvance = Math.max(1, Math.round(advA * (1 - interpFactor) + advB * interpFactor));
      const now = Date.now();

      setProject((prev) => {
        const existing = prev.ivsVariants?.[activeIvsKey];
        if (!existing) return prev;
        return {
          ...prev,
          ivsVariants: {
            ...prev.ivsVariants,
            [activeIvsKey]: {
              ...existing,
              glyph: {
                ...existing.glyph,
                contours: masterInterpContours,
                advanceWidth: interpAdvance,
                lsb: computedLsb,
                pixelData: undefined,
                vectorContoursBackup: undefined,
                modified: true,
              },
              updatedAt: now,
            },
          },
          updatedAt: now,
        };
      });

      onMetricsChanged?.('palt');
      onShowToast?.(
        `補間結果（${Math.round(interpFactor * 100)}%）を「${activeIvsVariant.glyph.char || String.fromCodePoint(activeIvsVariant.baseUnicode)}(IVS)」に適用しました`,
        'success'
      );
      onClose();
      return;
    }

    if (project.glyphs[selectedUnicode]?.locked) {
      onShowToast?.('選択中の文字はロック保護されているため上書きできません', 'warning');
      return;
    }

    onCommitHistory?.(selectedUnicode);

    const interpBbox = getContoursBoundingBox(masterInterpContours);
    const computedLsb =
      Number.isFinite(interpBbox.minX) && interpBbox.width > 0 ? Math.round(interpBbox.minX) : Math.round(upm * 0.05);
    const advA = glyphA?.advanceWidth && glyphA.advanceWidth > 0 ? glyphA.advanceWidth : upm;
    const advB = glyphB?.advanceWidth && glyphB.advanceWidth > 0 ? glyphB.advanceWidth : upm;
    const interpAdvance = Math.max(1, Math.round(advA * (1 - interpFactor) + advB * interpFactor));

    setProject((prev) => ({
      ...prev,
      glyphs: {
        ...prev.glyphs,
        [selectedUnicode]: {
          ...(prev.glyphs[selectedUnicode] || {
            unicode: selectedUnicode,
            char: String.fromCodePoint(selectedUnicode),
            name: `uni${selectedUnicode.toString(16).toUpperCase()}`,
            advanceWidth: interpAdvance,
            lsb: computedLsb,
          }),
          contours: masterInterpContours,
          advanceWidth: interpAdvance,
          lsb: computedLsb,
          pixelData: undefined,
          vectorContoursBackup: undefined,
          modified: true,
        },
      },
      updatedAt: Date.now(),
    }));

    onMetricsChanged?.('palt');

    onShowToast?.(
      `補間結果（${Math.round(interpFactor * 100)}%）を「${selectedGlyph?.char || String.fromCodePoint(selectedUnicode)}」に適用しました`,
      'success'
    );
    onClose();
  };

  if (!isOpen) return null;

  // Family tab footer: ModalFooter holds the primary apply button and the
  // cancel button (M-10). The two extra actions (ZIP export, new weight
  // project) stay in leftInfo so no action is dropped.
  const familyFooter = (
    <div className="space-y-2.5 w-full">
      {pendingNewProject && (
        <div
          className={`p-3 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${themeClasses.subtoolbarBg} border-amber-500/40`}
          role="region"
          aria-label="新規ウェイトプロジェクト作成の確認"
        >
          <div className="space-y-0.5 min-w-0">
            <p className="font-bold">
              「{pendingNewProject.projectName}」を新規プロジェクトとして作成しますか？
            </p>
            <p className={`text-[11px] leading-snug ${themeClasses.textMuted}`}>
              現在のプロジェクトはスナップショットに保存され、画面上の Undo 履歴はリセットされます。
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 justify-end">
            <button
              type="button"
              onClick={() => setPendingNewProject(null)}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
            >
              作成しない
            </button>
            <button
              type="button"
              onClick={handleConfirmNewWeightProject}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${themeClasses.accentBtn}`}
            >
              確定して新規作成
            </button>
          </div>
        </div>
      )}

      {zipProgress && (
        <div className={`p-2.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-center justify-between font-mono text-[11px] gap-2">
              <span className="font-bold truncate">{zipProgress.stage || `ZIP コンパイル中: ${zipProgress.label}`}</span>
              <span className="shrink-0 tabular-nums">
                {zipProgress.current}/{zipProgress.total} ({zipProgress.percent}%)
              </span>
            </div>
            <div className="w-full h-1.5 rounded-sm bg-black/15 dark:bg-white/15 overflow-hidden">
              <div
                className="h-full bg-emerald-600 transition-[width] duration-150"
                style={{ width: `${Math.max(0, Math.min(100, zipProgress.percent))}%` }}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              abortZipRef.current = true;
              zipAbortControllerRef.current?.abort();
            }}
            className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} text-rose-500`}
          >
            <X className="w-3.5 h-3.5" />
            <span>中断</span>
          </button>
        </div>
      )}

      <ModalFooter
        primaryLabel="現在のプロジェクトに適用"
        primaryIcon={<CheckCircle2 className="w-4 h-4 shrink-0" />}
        onPrimary={handleApplyToProject}
        primaryDisabled={weightDelta === 0}
        primaryTitle={
          weightDelta === 0
            ? '太さオフセットが ±0px のため適用する変更がありません'
            : '適用すると各文字の左余白（lsb）も輪郭の左端に合わせて再計算します'
        }
        onCancel={onClose}
        theme={theme}
        themeClasses={themeClasses}
        leftInfo={
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={handleBatchExportWeightFamilyZip}
              disabled={isExportingZip}
              className={`min-h-[44px] sm:min-h-0 px-3.5 py-2.5 sm:py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors border cursor-pointer ${themeClasses.accentBadge} hover:opacity-90 disabled:opacity-50`}
            >
              <FolderArchive className="w-4 h-4 shrink-0" />
              <span>全5ウェイト一括ZIP出力</span>
            </button>
            <button
              type="button"
              onClick={handleExportVariableFontPrototype}
              disabled={isExportingVariableFont || isExportingZip}
              title="fvar / gvar / STAT テーブルを含む wght 軸バリアブルフォント試作 (.ttf) を出力します"
              className={`min-h-[44px] sm:min-h-0 px-3 py-2.5 sm:py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer disabled:opacity-50 ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
            >
              <Sliders className="w-3.5 h-3.5 shrink-0" />
              <span>バリアブル試作 (.ttf)</span>
            </button>
            <button
              type="button"
              onClick={handleRequestNewWeightProject}
              className={`min-h-[44px] sm:min-h-0 px-3 py-2.5 sm:px-3.5 sm:py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-colors cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`}
            >
              <Copy className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">新規ウェイトプロジェクト作成</span>
              <span className="sm:hidden">新規複製</span>
            </button>
          </div>
        }
      />
    </div>
  );

  const masterTargetLabel = activeIvsVariant
    ? `${activeIvsVariant.glyph.char || String.fromCodePoint(activeIvsVariant.baseUnicode)}(IVS)`
    : selectedGlyph?.char || String.fromCodePoint(selectedUnicode);

  const masterFooter = (
    <ModalFooter
      primaryLabel={`補間結果を「${masterTargetLabel}」に適用`}
      primaryIcon={<CheckCircle2 className="w-4 h-4 shrink-0" />}
      onPrimary={handleApplyMasterInterp}
      primaryDisabled={masterInterpContours.length === 0 || masterAUnicode === masterBUnicode}
      onCancel={onClose}
      theme={theme}
      themeClasses={themeClasses}
    />
  );

  const enabledVarAxisCount = varFontAxes.filter(
    (a) => a.enabled && a.minValue < a.maxValue && a.minValue <= a.defaultValue && a.defaultValue <= a.maxValue
  ).length;

  const varfontFooter = (
    <ModalFooter
      primaryLabel={isExportingMultiVf ? 'VF生成中...' : '複数軸バリアブルフォント (.ttf) を出力'}
      primaryIcon={<Sliders className="w-4 h-4 shrink-0" />}
      onPrimary={handleExportMultiAxisVariableFont}
      primaryDisabled={isExportingMultiVf || enabledVarAxisCount === 0}
      onCancel={onClose}
      theme={theme}
      themeClasses={themeClasses}
      leftInfo={
        <span className={`text-[11px] font-mono tabular-nums ${themeClasses.textMuted}`}>
          有効軸: {varFontAxes.filter((a) => a.enabled).map((a) => a.tag).join(', ') || 'なし'}
        </span>
      }
    />
  );

  return (
    <ModalShell
      title="ウェイト補間 & ファミリー生成"
      subtitle="線の太さの一括増減・ウェイトファミリー展開・2マスター間モーフィング補間"
      theme={theme}
      themeClasses={themeClasses}
      maxWidth="6xl"
      isFullscreen={isFullscreen}
      onToggleFullscreen={() => setIsFullscreen((v) => !v)}
      onClose={onClose}
      footer={activeTab === 'family' ? familyFooter : activeTab === 'master' ? masterFooter : varfontFooter}
    >
      {/* Tab bar: sticky so it stays visible while the body scrolls.
          The negative margins cancel the ModalShell body padding (p-3.5
          sm:p-4) so the bar spans the full modal width like before. */}
      <div className="sticky top-0 z-10 -mx-3.5 -mt-3.5 sm:-mx-4 sm:-mt-4 mb-3.5 sm:mb-4">
        <ModalTabs
          tabs={[
            {
              id: 'family',
              label: 'ウェイトファミリー展開 (自動太さ補正)',
              shortLabel: 'ファミリー展開',
              count: targetGlyphs.length + targetIvsVariants.length,
            },
            {
              id: 'master',
              label: '2マスター間 線形補間 (Morphing)',
              shortLabel: '2マスター補間',
              count: nonEmptyGlyphs.length,
            },
            {
              id: 'varfont',
              label: '複数軸バリアブル (wght/wdth/slnt/opsz)',
              shortLabel: '複数軸VF',
              count: enabledVarAxisCount,
            },
          ]}
          activeId={activeTab}
          onChange={(id) => {
            if (id === 'family' || id === 'master' || id === 'varfont') setActiveTab(id);
          }}
          theme={theme}
          themeClasses={themeClasses}
          ariaLabel="ウェイト補間のタブ"
        />
      </div>

      {activeTab === 'family' ? (
        <FamilyWeightTab
          theme={theme}
          isLight={isLight}
          themeClasses={themeClasses}
          upm={upm}
          emScale={emScale}
          baselineY={baselineY}
          isPixelProject={isPixelProject}
          currentGlyph={currentGlyph}
          selectedGlyph={selectedGlyph}
          quickGlyphs={quickGlyphs}
          setPreviewUnicode={setPreviewUnicode}
          previewOriginalContours={previewOriginalContours}
          previewModifiedContours={previewModifiedContours}
          showOriginalOverlay={showOriginalOverlay}
          setShowOriginalOverlay={setShowOriginalOverlay}
          weightDelta={weightDelta}
          setWeightDelta={setWeightDelta}
          setSelectedPreset={setSelectedPreset}
          onPresetSelect={handlePresetSelect}
          useProportionalSampleWidth={useProportionalSampleWidth}
          setUseProportionalSampleWidth={setUseProportionalSampleWidth}
          previewSampleText={previewSampleText}
          setPreviewSampleText={setPreviewSampleText}
          sampleTextGlyphPaths={sampleTextGlyphPaths}
          onSelectGlyphForEdit={onSelectGlyphForEdit}
          scope={scope}
          setScope={setScope}
          targetGlyphs={targetGlyphs}
          targetIvsVariants={targetIvsVariants}
          lockedTargetCount={lockedTargetCount}
          openContourCount={openContourCount}
          pixelTargetCount={pixelTargetCount}
          adjustAdvanceWidth={adjustAdvanceWidth}
          setAdjustAdvanceWidth={setAdjustAdvanceWidth}
          includePixelGlyphs={includePixelGlyphs}
          setIncludePixelGlyphs={setIncludePixelGlyphs}
          zipMergeOverlaps={zipMergeOverlaps}
          setZipMergeOverlaps={setZipMergeOverlaps}
          zipBalanceSideBearings={zipBalanceSideBearings}
          setZipBalanceSideBearings={setZipBalanceSideBearings}
          zipExportFormat={zipExportFormat}
          setZipExportFormat={setZipExportFormat}
        />
      ) : activeTab === 'master' ? (
        <MasterMorphTab
          theme={theme}
          isLight={isLight}
          themeClasses={themeClasses}
          upm={upm}
          emScale={emScale}
          nonEmptyGlyphs={nonEmptyGlyphs}
          allGlyphs={project.glyphs}
          resolveGlyphContours={resolveGlyphContours}
          masterSearchQuery={masterSearchQuery}
          setMasterSearchQuery={setMasterSearchQuery}
          masterAUnicode={masterAUnicode}
          setMasterAUnicode={setMasterAUnicode}
          masterBUnicode={masterBUnicode}
          setMasterBUnicode={setMasterBUnicode}
          showAllMasterThumbs={showAllMasterThumbs}
          setShowAllMasterThumbs={setShowAllMasterThumbs}
          thumbAssignTarget={thumbAssignTarget}
          setThumbAssignTarget={setThumbAssignTarget}
          glyphA={glyphA}
          glyphB={glyphB}
          glyphAContours={glyphAContours}
          glyphBContours={glyphBContours}
          masterCompatReport={masterCompatReport}
          masterCompatStatus={masterCompatStatus}
          onAutoAlignMasterB={handleAutoAlignMasterB}
          interpFactor={interpFactor}
          setInterpFactor={setInterpFactor}
          masterInterpContours={masterInterpContours}
        />
      ) : (
        <MultiAxisVariableTab
          theme={theme}
          isLight={isLight}
          themeClasses={themeClasses}
          project={project}
          upm={upm}
          emScale={emScale}
          baselineY={baselineY}
          nonEmptyGlyphs={nonEmptyGlyphs}
          resolveGlyphContours={resolveGlyphContours}
          axes={varFontAxes}
          onChangeAxes={setVarFontAxes}
          masterProjects={varMasterProjects}
          onChangeMasterProjects={setVarMasterProjects}
          setProject={setProject}
          onShowToast={onShowToast}
        />
      )}
    </ModalShell>
  );
};
