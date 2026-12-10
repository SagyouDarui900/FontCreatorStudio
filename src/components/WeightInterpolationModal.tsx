import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  Copy,
  CheckCircle2,
  FolderArchive,
  Minus,
  Plus,
  X,
} from 'lucide-react';
import JSZip from 'jszip';
import { FontProject, GlyphData, IvsGlyphVariant, PathContour } from '../types';
import { ThemeMode, isLightTheme, getThemeClasses } from '../utils/theme';
import {
  adjustContoursWeight,
  contoursToSvgPath,
  getContoursBoundingBox,
  getSafeGlyphViewBox,
  interpolateContours,
  groupContoursForRendering,
} from '../utils/path';
import {
  compileFont,
  formatFontCompileError,
  sanitizeFontFilenamePart,
  DEFAULT_UPM,
  resolveBaselineY,
} from '../utils/font';
import { isPixelOnlyGlyph, resolveGlyphContoursForTools } from '../utils/glyphCompletion';
import { createLocalSnapshot } from '../utils/storageManager';
import { downloadBlob } from '../utils/download';
import { useIsTopModal } from './modals/ModalStackFrame';
import { ModalShell } from './modals/ModalShell';
import { ModalSection } from './modals/ModalSection';
import { ModalAlert } from './modals/ModalAlert';
import { SliderRow } from './modals/SliderRow';
import { ModalTabs } from './modals/ModalTabs';
import { ModalFooter } from './modals/ModalFooter';
import {
  WorkerCancelledError,
  isWebWorkerSupported,
  runFontWorkerTask,
} from '../workers/fontWorkerClient';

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
}

export type WeightPresetKey =
  | 'thin'
  | 'extralight'
  | 'light'
  | 'regular'
  | 'medium'
  | 'semibold'
  | 'bold'
  | 'extrabold'
  | 'heavy'
  | 'custom';
type WeightScope = 'all' | 'kanji' | 'kana' | 'latin' | 'current';

const isWeightScope = (value: string): value is WeightScope =>
  value === 'all' || value === 'kanji' || value === 'kana' || value === 'latin' || value === 'current';

const isUnicodeInWeightScope = (
  u: number,
  scope: WeightScope,
  selectedUnicode: number
): boolean => {
  switch (scope) {
    case 'all':
      return true;
    case 'current':
      return u === selectedUnicode;
    case 'kana':
      return (
        (u >= 0x3041 && u <= 0x309f) ||
        (u >= 0x30a0 && u <= 0x30ff) ||
        (u >= 0xff66 && u <= 0xff9f)
      );
    case 'kanji':
      return (u >= 0x4e00 && u <= 0x9fff) || (u >= 0x3400 && u <= 0x4dbf);
    case 'latin':
      return (u >= 0x0020 && u <= 0x007e) || (u >= 0x00a0 && u <= 0x024f);
  }
};

interface WeightPreset {
  key: WeightPresetKey;
  label: string;
  sub: string;
  delta: number;
  styleName: string;
  usWeightClass: number;
}

const WEIGHT_PRESETS: WeightPreset[] = [
  { key: 'thin', label: 'Thin (極細)', sub: '-40px', delta: -40, styleName: 'Thin', usWeightClass: 100 },
  { key: 'extralight', label: 'ExtraLight (特細)', sub: '-30px', delta: -30, styleName: 'ExtraLight', usWeightClass: 200 },
  { key: 'light', label: 'Light (細字)', sub: '-22px', delta: -22, styleName: 'Light', usWeightClass: 300 },
  { key: 'regular', label: 'Regular (標準)', sub: '±0px', delta: 0, styleName: 'Regular', usWeightClass: 400 },
  { key: 'medium', label: 'Medium (中字)', sub: '+22px', delta: 22, styleName: 'Medium', usWeightClass: 500 },
  { key: 'semibold', label: 'SemiBold (中太)', sub: '+45px', delta: 45, styleName: 'SemiBold', usWeightClass: 600 },
  { key: 'bold', label: 'Bold (太字)', sub: '+70px', delta: 70, styleName: 'Bold', usWeightClass: 700 },
  { key: 'extrabold', label: 'ExtraBold (極太)', sub: '+100px', delta: 100, styleName: 'ExtraBold', usWeightClass: 800 },
  { key: 'heavy', label: 'Heavy (超極太)', sub: '+135px', delta: 135, styleName: 'Heavy', usWeightClass: 900 },
];

// Estimate usWeightClass for an arbitrary (non-preset) delta from the
// nearest preset. Used when applying or duplicating a custom delta so the
// exported font's weight metadata matches the visible thickening.
const estimateWeightClassFromDelta = (delta: number): number => {
  let best = WEIGHT_PRESETS[0];
  for (const p of WEIGHT_PRESETS) {
    if (Math.abs(p.delta - delta) < Math.abs(best.delta - delta)) best = p;
  }
  return best.usWeightClass;
};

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
}) => {
  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);
  const upm =
    project.metadata?.unitsPerEm && project.metadata.unitsPerEm > 0
      ? project.metadata.unitsPerEm
      : DEFAULT_UPM;
  const emScale = upm / 1000;
  const baselineY = resolveBaselineY(project.metadata?.ascender, upm);

  // Mode: 'family' or 'master'
  const [activeTab, setActiveTab] = useState<'family' | 'master'>('family');

  // Family settings
  const [selectedPreset, setSelectedPreset] = useState<WeightPresetKey>('bold');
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
  const [zipMergeOverlaps, setZipMergeOverlaps] = useState<boolean>(() => !project.pixelFontSettings?.isPixelFontProject);
  const [zipBalanceSideBearings, setZipBalanceSideBearings] = useState<boolean>(() => !project.pixelFontSettings?.isPixelFontProject);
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

  // Fullscreen mode state
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  const scaledWeightDelta = weightDelta * emScale;

  // Helper to resolve vector contours for any glyph (including pixelData-only glyphs)
  const resolveGlyphContours = useCallback(
    (g?: GlyphData | null): PathContour[] =>
      resolveGlyphContoursForTools(g, project.metadata, project.pixelFontSettings),
    [project.metadata, project.pixelFontSettings]
  );

  const nonEmptyGlyphs = useMemo(
    () =>
      (Object.values(project.glyphs || {}) as GlyphData[]).filter(
        (g) => g && resolveGlyphContours(g).length > 0
      ),
    [project.glyphs, resolveGlyphContours]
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
  const isPixelProject = Boolean(project.pixelFontSettings?.isPixelFontProject);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      abortZipRef.current = true;
      zipAbortControllerRef.current?.abort();
      zipAbortControllerRef.current = null;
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
    return project.glyphs[previewUnicode] || project.glyphs[selectedUnicode] || Object.values(project.glyphs)[0] || null;
  }, [project.glyphs, previewUnicode, selectedUnicode]);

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
    const all = Object.values(project.glyphs || {}) as GlyphData[];

    for (const g of all) {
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
  }, [project.glyphs, project.ivsVariants, scope, selectedUnicode, resolveGlyphContours, includePixelGlyphs]);

  // Quick glyph switcher candidates
  const quickGlyphs = useMemo(() => {
    const all = Object.values(project.glyphs || {}) as GlyphData[];
    const withContours = all.filter((g) => resolveGlyphContours(g).length > 0);
    const result: GlyphData[] = [];
    const seen = new Set<string>();

    if (currentGlyph && resolveGlyphContours(currentGlyph).length > 0) {
      result.push(currentGlyph);
      seen.add(currentGlyph.char);
    }
    for (const g of withContours) {
      if (result.length >= 8) break;
      if (!seen.has(g.char)) {
        result.push(g);
        seen.add(g.char);
      }
    }
    return result;
  }, [project.glyphs, currentGlyph, resolveGlyphContours]);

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
    if (glyphAContours.length !== glyphBContours.length) {
      return {
        kind: 'mismatch' as const,
        label: `注意: 輪郭数が異なります（A: ${glyphAContours.length} / B: ${glyphBContours.length}）— 50%で切り替わります`,
      };
    }
    const hasOpenClosedMismatch = glyphAContours.some(
      (c, i) => Boolean(c.closed) !== Boolean(glyphBContours[i]?.closed)
    );
    if (hasOpenClosedMismatch) {
      return {
        kind: 'mismatch' as const,
        label: '注意: 開輪郭と閉輪郭が混在しています（開輪郭として補間されます）',
      };
    }
    const allSameNodes = glyphAContours.every(
      (c, i) => (c.nodes?.length || 0) === (glyphBContours[i]?.nodes?.length || 0)
    );
    if (allSameNodes) {
      return { kind: 'exact' as const, label: 'トポロジー一致（1:1 頂点補間）' };
    }
    return { kind: 'resampled' as const, label: '輪郭数一致（自動リサンプリング補間）' };
  }, [glyphAContours, glyphBContours, masterAUnicode, masterBUnicode]);

  const masterInterpContours = useMemo(() => {
    if (!glyphAContours.length || !glyphBContours.length) return [];
    return interpolateContours(glyphAContours, glyphBContours, interpFactor);
  }, [glyphAContours, glyphBContours, interpFactor]);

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
    const newStyleName = presetObj ? presetObj.styleName : project.metadata.styleName;
    const newWeightClass = presetObj
      ? presetObj.usWeightClass
      : estimateWeightClassFromDelta(weightDelta);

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

    const updatedGlyphs = { ...project.glyphs };
    let count = 0;

    for (const g of targetGlyphs) {
      const sourceContours = resolveGlyphContours(g);
      if (sourceContours.length === 0 || g.locked) continue;
      const modified = adjustContoursWeight(sourceContours, scaledWeightDelta);
      const bbox = getContoursBoundingBox(modified);
      const shouldClearPixel = Boolean(g.pixelData);
      const computedLsb =
        Number.isFinite(bbox.minX) && bbox.width > 0 ? Math.round(bbox.minX) : g.lsb;
      const nextAdvance = adjustAdvanceWidth
        ? Math.max(1, Math.round((g.advanceWidth || upm) + scaledWeightDelta * 2))
        : g.advanceWidth;
      updatedGlyphs[g.unicode] = {
        ...g,
        contours: modified,
        ...(shouldClearPixel ? { pixelData: undefined, vectorContoursBackup: undefined } : {}),
        advanceWidth: nextAdvance,
        lsb: computedLsb,
        modified: true,
      };
      count++;
    }

    let nextIvsVariants = project.ivsVariants;
    if (targetIvsVariants.length > 0 && project.ivsVariants) {
      nextIvsVariants = { ...project.ivsVariants };
      const now = Date.now();
      for (const [ivsKey, variant] of targetIvsVariants) {
        const g = variant.glyph;
        const sourceContours = resolveGlyphContours(g);
        if (sourceContours.length === 0 || g.locked) continue;
        const modified = adjustContoursWeight(sourceContours, scaledWeightDelta);
        const bbox = getContoursBoundingBox(modified);
        const shouldClearPixel = Boolean(g.pixelData);
        const computedLsb =
          Number.isFinite(bbox.minX) && bbox.width > 0 ? Math.round(bbox.minX) : g.lsb;
        const nextAdvance = adjustAdvanceWidth
          ? Math.max(1, Math.round((g.advanceWidth || upm) + scaledWeightDelta * 2))
          : g.advanceWidth;
        nextIvsVariants[ivsKey] = {
          ...variant,
          glyph: {
            ...g,
            contours: modified,
            ...(shouldClearPixel ? { pixelData: undefined, vectorContoursBackup: undefined } : {}),
            advanceWidth: nextAdvance,
            lsb: computedLsb,
            modified: true,
          },
          updatedAt: now,
        };
        count++;
      }
    }

    setProject({
      ...project,
      metadata: shouldUpdateMetadata
        ? {
            ...project.metadata,
            styleName: newStyleName,
            usWeightClass: newWeightClass,
          }
        : project.metadata,
      glyphs: updatedGlyphs,
      ...(nextIvsVariants !== project.ivsVariants ? { ivsVariants: nextIvsVariants } : {}),
      updatedAt: Date.now(),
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
    const newStyleName = presetObj
      ? presetObj.styleName
      : weightDelta === 0
        ? 'Regular'
        : weightDelta > 0
          ? `Bold+${weightDelta}`
          : `Light${weightDelta}`;
    const newWeightClass = presetObj
      ? presetObj.usWeightClass
      : estimateWeightClassFromDelta(weightDelta);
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
      if (g.locked) {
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
          ? JSON.parse(JSON.stringify(sourceContours))
          : adjustContoursWeight(sourceContours, scaledWeightDelta);
      const bbox = getContoursBoundingBox(adjusted);
      const shouldClearPixel =
        Boolean(g.pixelData) && (weightDelta !== 0 || !g.contours || g.contours.length === 0);
      updatedGlyphs[Number(key)] = {
        ...g,
        contours: adjusted,
        ...(shouldClearPixel ? { pixelData: undefined, vectorContoursBackup: undefined } : {}),
        lsb: Number.isFinite(bbox.minX) && bbox.width > 0 ? Math.round(bbox.minX) : g.lsb,
        modified: true,
      };
    }

    let updatedIvsVariants = project.ivsVariants;
    if (project.ivsVariants) {
      updatedIvsVariants = {};
      for (const [ivsKey, variant] of Object.entries(project.ivsVariants)) {
        if (!variant?.glyph) continue;
        const g = variant.glyph;
        if (g.locked) {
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
            ? JSON.parse(JSON.stringify(sourceContours))
            : adjustContoursWeight(sourceContours, scaledWeightDelta);
        const bbox = getContoursBoundingBox(adjusted);
        const shouldClearPixel =
          Boolean(g.pixelData) && (weightDelta !== 0 || !g.contours || g.contours.length === 0);
        updatedIvsVariants[ivsKey] = {
          ...variant,
          glyph: {
            ...g,
            contours: adjusted,
            ...(shouldClearPixel ? { pixelData: undefined, vectorContoursBackup: undefined } : {}),
            lsb: Number.isFinite(bbox.minX) && bbox.width > 0 ? Math.round(bbox.minX) : g.lsb,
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
          const sourceContours = resolveGlyphContours(g);
          if (sourceContours.length === 0) {
            weightGlyphs[Number(key)] = { ...g };
            continue;
          }
          const adjusted =
            p.delta === 0
              ? JSON.parse(JSON.stringify(sourceContours))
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
            advanceWidth: nextAdv,
            lsb: Number.isFinite(bbox.minX) && bbox.width > 0 ? Math.round(bbox.minX) : g.lsb,
          };
        }

        let weightIvsVariants = project.ivsVariants;
        if (project.ivsVariants) {
          weightIvsVariants = {};
          for (const [ivsKey, variant] of Object.entries(project.ivsVariants)) {
            if (!variant?.glyph) continue;
            const g = variant.glyph;
            const sourceContours = resolveGlyphContours(g);
            if (sourceContours.length === 0) {
              weightIvsVariants[ivsKey] = { ...variant };
              continue;
            }
            const adjusted =
              p.delta === 0
                ? JSON.parse(JSON.stringify(sourceContours))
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
                advanceWidth: nextAdv,
                lsb: Number.isFinite(bbox.minX) && bbox.width > 0 ? Math.round(bbox.minX) : g.lsb,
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
      footer={activeTab === 'family' ? familyFooter : masterFooter}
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
          ]}
          activeId={activeTab}
          onChange={(id) => {
            if (id === 'family' || id === 'master') setActiveTab(id);
          }}
          theme={theme}
          themeClasses={themeClasses}
          ariaLabel="ウェイト補間のタブ"
        />
      </div>

      {activeTab === 'family' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Column: Dedicated Visual Stage & Live Text String Preview (5 cols) */}
          <div className="lg:col-span-5 lg:sticky lg:top-0 space-y-2.5">
            {/* Single Glyph Vector Preview Stage */}
            <ModalSection
              title="単文字ベクタープレビュー"
              badge={
                <span
                  className={`ml-auto px-2 py-0.5 rounded-md font-mono text-xs font-bold border shrink-0 ${themeClasses.accentBadge}`}
                >
                  「{currentGlyph?.char || 'あ'}」
                </span>
              }
              theme={theme}
              themeClasses={themeClasses}
            >
              <div className="space-y-2">
                {/* Quick Glyph Selection Chips */}
                {quickGlyphs.length > 1 && (
                  <div className="flex items-center justify-between text-[11px] gap-2">
                    <span className={`text-[10px] font-medium shrink-0 ${themeClasses.textMuted}`}>
                      確認文字:
                    </span>
                    <div className="flex items-center gap-1.5 sm:gap-1 overflow-x-auto custom-scrollbar pb-0.5">
                      {quickGlyphs.map((g) => (
                        <button
                          key={g.unicode}
                          type="button"
                          onClick={() => setPreviewUnicode(g.unicode)}
                          className={`w-10 h-10 sm:w-8 sm:h-8 rounded-lg sm:rounded-md text-xs font-bold shrink-0 border transition-colors cursor-pointer flex items-center justify-center ${
                            currentGlyph?.unicode === g.unicode
                              ? themeClasses.accentBtn
                              : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary} ${themeClasses.activeToolHover}`
                          }`}
                        >
                          {g.char}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* SVG Stage */}
                <div
                  className={`relative w-full aspect-square max-w-[230px] mx-auto rounded-xl border flex items-center justify-center overflow-hidden shadow-none ${themeClasses.canvasOuterBg} ${themeClasses.border}`}
                >
                  <svg
                    viewBox={getSafeGlyphViewBox(
                      [...previewOriginalContours, ...previewModifiedContours],
                      upm
                    )}
                    className="w-full h-full p-2 pointer-events-none"
                  >
                    {/* Guides */}
                    <rect
                      x={0}
                      y={0}
                      width={upm}
                      height={upm}
                      fill="none"
                      stroke="#94a3b8"
                      strokeDasharray={`${6 * emScale} ${6 * emScale}`}
                      strokeWidth={5 * emScale}
                      opacity={0.3}
                    />
                    <line
                      x1={0}
                      y1={upm / 2}
                      x2={upm}
                      y2={upm / 2}
                      stroke="#38bdf8"
                      strokeDasharray={`${6 * emScale} ${6 * emScale}`}
                      strokeWidth={3 * emScale}
                      opacity={0.35}
                    />
                    <line
                      x1={upm / 2}
                      y1={0}
                      x2={upm / 2}
                      y2={upm}
                      stroke="#38bdf8"
                      strokeDasharray={`${6 * emScale} ${6 * emScale}`}
                      strokeWidth={3 * emScale}
                      opacity={0.35}
                    />
                    <line
                      x1={0}
                      y1={baselineY}
                      x2={upm}
                      y2={baselineY}
                      stroke="#f87171"
                      strokeDasharray={`${8 * emScale} ${8 * emScale}`}
                      strokeWidth={4 * emScale}
                      opacity={0.45}
                    />

                    {/* Original Shape (Ghost Outline) */}
                    {showOriginalOverlay && previewOriginalContours.length > 0 && (
                      <path
                        d={contoursToSvgPath(previewOriginalContours)}
                        fill="none"
                        stroke={isLight ? '#94a3b8' : '#64748b'}
                        strokeWidth={2 * emScale}
                        strokeDasharray={`${5 * emScale} ${4 * emScale}`}
                        opacity={0.8}
                      />
                    )}

                    {/* New Weight Result */}
                    {previewModifiedContours.length > 0 &&
                      groupContoursForRendering(previewModifiedContours).map((group) => (
                        <path
                          key={group.id}
                          d={group.d}
                          fill={isLight ? '#0f172a' : '#ecfdf5'}
                          fillRule={group.fillRule}
                          stroke={isLight ? '#059669' : '#34d399'}
                          strokeWidth={1 * emScale}
                        />
                      ))}
                  </svg>

                  {/* Floating Legend */}
                  <div className="absolute top-2 left-2 flex items-center gap-1.5 text-[9px] font-mono pointer-events-none">
                    {showOriginalOverlay && (
                      <span
                        className={`px-1.5 py-0.5 rounded font-bold border ${themeClasses.cardBg} ${themeClasses.textMuted} ${themeClasses.border}`}
                      >
                        - - 元形状
                      </span>
                    )}
                    <span
                      className={`px-1.5 py-0.5 rounded font-bold border ${themeClasses.accentBadge}`}
                    >
                      ■ {weightDelta > 0 ? `+${weightDelta}px` : `${weightDelta}px`}
                    </span>
                  </div>

                  <div className="absolute bottom-2 right-2 text-[10px] font-mono opacity-70">
                    頂点: {previewModifiedContours.reduce((acc, c) => acc + (c.nodes?.length || 0), 0)}点
                  </div>

                  {/* H-4: empty preview state — previously only guides and
                      「頂点：0点」 were shown, so an empty preview looked
                      identical to a rendering failure. */}
                  {previewOriginalContours.length === 0 && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 p-4 text-center">
                      <p className="text-xs font-bold">プレビューできる輪郭がありません</p>
                      <p className={`text-[11px] leading-relaxed jp-wrap ${themeClasses.textMuted}`}>
                        {currentGlyph
                          ? `「${currentGlyph.char}」はまだ作成されていません。輪郭のある文字を選択してください。`
                          : 'プレビュー対象の文字がありません。文字を作成してから確認してください。'}
                      </p>
                    </div>
                  )}
                </div>

                {/* Ghost Overlay Toggle */}
                <div className="flex items-center justify-between text-xs pt-1">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={showOriginalOverlay}
                      onChange={(e) => setShowOriginalOverlay(e.target.checked)}
                      className="rounded accent-emerald-600 w-4 h-4"
                    />
                    <span className="text-[11px] font-medium opacity-85">元形状（点線）を重ねて比較</span>
                  </label>
                </div>
              </div>
            </ModalSection>

            {/* Live Sample Text Preview Bar */}
            <ModalSection
              title="文章プレビュー (ライブレンダリング)"
              badge={
                <div className="ml-auto flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setUseProportionalSampleWidth((v) => !v)}
                    className={`px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
                      useProportionalSampleWidth
                        ? themeClasses.accentBadge
                        : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textMuted}`
                    }`}
                  >
                    {useProportionalSampleWidth ? '実送り幅表示' : '36px固定幅'}
                  </button>
                  <span className={`text-[10px] font-mono ${themeClasses.textMuted}`}>
                    クリックで編集
                  </span>
                </div>
              }
              theme={theme}
              themeClasses={themeClasses}
            >
              <div className="space-y-2">
                <input
                  type="text"
                  value={previewSampleText}
                  onChange={(e) => setPreviewSampleText(e.target.value)}
                  placeholder="サンプル文字列を入力..."
                  className={`w-full px-2.5 py-1.5 rounded-lg border text-xs font-medium outline-hidden ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                />

                {/* Rendered Sample Strips */}
                <div
                  className={`p-2.5 rounded-xl border flex items-center gap-1 overflow-x-auto min-h-[58px] ${themeClasses.cardBg} ${themeClasses.border}`}
                >
                  {sampleTextGlyphPaths.map((item, idx) => {
                    const renderWidthPx = useProportionalSampleWidth
                      ? Math.max(12, Math.round((item.advanceWidth / upm) * 36))
                      : 36;
                    return (
                      <button
                        key={`${item.char}-${idx}`}
                        type="button"
                        disabled={!item.unicode}
                        onClick={() => {
                          if (!item.unicode) return;
                          if (onSelectGlyphForEdit) {
                            onSelectGlyphForEdit(item.unicode);
                          } else if (item.hasGlyph) {
                            setPreviewUnicode(item.unicode);
                          }
                        }}
                        title={
                          item.unicode
                            ? onSelectGlyphForEdit
                              ? `「${item.char}」をエディタで直接編集`
                              : `「${item.char}」をプレビュー`
                            : undefined
                        }
                        className={`shrink-0 flex flex-col items-center rounded-lg p-0.5 transition-colors cursor-pointer ${themeClasses.activeToolHover} disabled:cursor-default`}
                      >
                        {item.hasGlyph ? (
                          <svg
                            viewBox={item.viewBox}
                            width={renderWidthPx}
                            height={36}
                            className="pointer-events-none"
                          >
                            {item.groups.map((group) => (
                              <path
                                key={group.id}
                                d={group.d}
                                fill="currentColor"
                                fillRule={group.fillRule}
                              />
                            ))}
                          </svg>
                        ) : (
                          <div className={`w-9 h-9 flex items-center justify-center font-bold text-sm border border-dashed rounded ${themeClasses.border} opacity-40`}>
                            {item.char}
                          </div>
                        )}
                        <span className={`text-[8px] font-mono opacity-50`}>{item.char}</span>
                      </button>
                    );
                  })}
                </div>

                <p className={`text-[10.5px] leading-snug jp-wrap ${themeClasses.textMuted}`}>
                  {useProportionalSampleWidth
                    ? '※ 各文字の送り幅 (advanceWidth) に比例した幅で並べています。'
                    : '※ 各文字を幅 36px で並べているため、表示上の間隔は実際の送り幅と異なります。'}
                </p>
              </div>
            </ModalSection>
          </div>

          {/* Right Column: Weight Controls, Presets & Scope (7 cols) */}
          <div className="lg:col-span-7 space-y-3">
            {/* 1. Presets Bar */}
            <ModalSection
              title="ウェイトプリセットを選択"
              step={1}
              theme={theme}
              themeClasses={themeClasses}
            >
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                {WEIGHT_PRESETS.map((p) => {
                  const isSelected = weightDelta === p.delta;
                  return (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => handlePresetSelect(p)}
                      className={`p-2 rounded-xl border text-left transition-colors cursor-pointer flex flex-col justify-between ${
                        isSelected
                          ? themeClasses.activeTool
                          : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                      }`}
                    >
                      <div className="text-xs font-bold truncate w-full">{p.label}</div>
                      <div className="flex items-center justify-between mt-1 pt-1 border-t border-current/10 w-full">
                        <span className="text-[10px] opacity-75 font-mono tabular-nums">{p.sub}</span>
                        <div
                          className="h-1.5 rounded-xs bg-current opacity-70"
                          style={{ width: `${Math.max(8, Math.min(32, 14 + p.delta * 0.15))}px` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </ModalSection>

            {/* 2. Weight Delta Slider */}
            <ModalSection
              title="太さオフセット（片側輪郭移動）"
              step={2}
              theme={theme}
              themeClasses={themeClasses}
            >
              <div className="space-y-2">
                <SliderRow
                  label="オフセット量"
                  value={weightDelta}
                  min={-60}
                  max={150}
                  step={1}
                  unit="px"
                  formatValue={(v) => (v > 0 ? `+${v}` : `${v}`)}
                  onChange={(v) => {
                    setSelectedPreset('custom');
                    setWeightDelta(v);
                  }}
                  theme={theme}
                  themeClasses={themeClasses}
                />

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="オフセットを 5px 細くする"
                    onClick={() => {
                      setSelectedPreset('custom');
                      setWeightDelta(Math.max(-60, weightDelta - 5));
                    }}
                    className={`w-11 h-11 sm:w-8 sm:h-8 rounded-lg border flex items-center justify-center cursor-pointer shrink-0 ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                  >
                    <Minus className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPreset('regular');
                      setWeightDelta(0);
                    }}
                    className="flex-1 text-center text-[11px] hover:underline cursor-pointer min-h-[44px] sm:min-h-0 flex items-center justify-center"
                  >
                    標準 (0px リセット / 線幅変化 ≈ {weightDelta * 2 > 0 ? `+${weightDelta * 2}` : weightDelta * 2}px)
                  </button>
                  <button
                    type="button"
                    aria-label="オフセットを 5px 太くする"
                    onClick={() => {
                      setSelectedPreset('custom');
                      setWeightDelta(Math.min(150, weightDelta + 5));
                    }}
                    className={`w-11 h-11 sm:w-8 sm:h-8 rounded-lg border flex items-center justify-center cursor-pointer shrink-0 ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                  >
                    <Plus className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                  </button>
                </div>

                <div className={`flex justify-between text-[10px] font-mono ${themeClasses.textMuted}`}>
                  <span>細字化 (-60px)</span>
                  <span>極太化 (+150px)</span>
                </div>
              </div>
            </ModalSection>

            {/* 3. Scope Selection */}
            <ModalSection
              title="適用対象（スコープ）"
              step={3}
              badge={
                <span
                  className={`ml-auto text-[11px] font-mono tabular-nums font-bold px-2 py-0.5 rounded-md border shrink-0 ${themeClasses.accentBadge}`}
                >
                  対象: {targetGlyphs.length} 文字{targetIvsVariants.length > 0 ? ` + IVS ${targetIvsVariants.length}件` : ''}{lockedTargetCount > 0 ? ` (ロック除外 ${lockedTargetCount})` : ''}
                </span>
              }
              theme={theme}
              themeClasses={themeClasses}
            >
              <div className="space-y-2">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                  {[
                    { id: 'all', label: '全文字一括' },
                    { id: 'kanji', label: '漢字のみ' },
                    { id: 'kana', label: 'かなのみ' },
                    { id: 'latin', label: '英数のみ' },
                    { id: 'current', label: `現在文字 (${selectedGlyph?.char || ''})` },
                  ].map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        if (isWeightScope(s.id)) {
                          setScope(s.id);
                        }
                      }}
                      className={`min-h-[44px] sm:min-h-0 p-2 rounded-xl border text-center text-xs font-bold transition-colors cursor-pointer last:max-sm:col-span-2 flex items-center justify-center ${
                        scope === s.id
                          ? themeClasses.activeTool
                          : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>

                <div className={`pt-2 border-t space-y-1.5 ${themeClasses.border}`}>
                  <label className="flex items-center gap-2 text-xs cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={adjustAdvanceWidth}
                      onChange={(e) => setAdjustAdvanceWidth(e.target.checked)}
                      className="rounded accent-emerald-600 w-4 h-4"
                    />
                    <span className="font-semibold">送り幅 (advanceWidth) も太さ変化に合わせて自動補正する</span>
                  </label>

                  {pixelTargetCount > 0 && (
                    <div className="space-y-1">
                      <label className="flex items-center gap-2 text-xs cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={includePixelGlyphs}
                          onChange={(e) => setIncludePixelGlyphs(e.target.checked)}
                          className="rounded accent-emerald-600 w-4 h-4"
                        />
                        <span className="font-semibold">
                          ピクセル文字もベクター変換して含める ({pixelTargetCount}字
                          {!includePixelGlyphs ? '・保護スキップ中' : ''})
                        </span>
                      </label>
                      {includePixelGlyphs && (
                        <p className={`text-[10px] pl-6 leading-snug ${themeClasses.textMuted}`}>
                          ※ 適用またはファミリー複製を行うとドット配列データは解除され、ベクター輪郭へ変換されます。
                        </p>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 text-[11px]">
                    <label className="flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={zipMergeOverlaps}
                        onChange={(e) => setZipMergeOverlaps(e.target.checked)}
                        className="rounded accent-emerald-600 w-3.5 h-3.5"
                      />
                      <span className={themeClasses.textMuted}>ZIP出力時に重なり輪郭を結合</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={zipBalanceSideBearings}
                        onChange={(e) => setZipBalanceSideBearings(e.target.checked)}
                        className="rounded accent-emerald-600 w-3.5 h-3.5"
                      />
                      <span className={themeClasses.textMuted}>ZIP出力時に左右余白をバランス調整</span>
                    </label>
                  </div>
                  <div className="flex items-center gap-2 pt-1 text-[11px]">
                    <span className={`font-semibold shrink-0 ${themeClasses.textMuted}`}>ZIP出力形式:</span>
                    <div className="inline-flex rounded-lg border overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setZipExportFormat('otf')}
                        className={`px-2.5 py-0.5 font-mono font-bold cursor-pointer ${
                          zipExportFormat === 'otf'
                            ? themeClasses.accentBadge
                            : `${themeClasses.cardBg} ${themeClasses.textMuted}`
                        }`}
                      >
                        .OTF
                      </button>
                      <button
                        type="button"
                        onClick={() => setZipExportFormat('ttf')}
                        className={`px-2.5 py-0.5 font-mono font-bold border-l cursor-pointer ${themeClasses.border} ${
                          zipExportFormat === 'ttf'
                            ? themeClasses.accentBadge
                            : `${themeClasses.cardBg} ${themeClasses.textMuted}`
                        }`}
                      >
                        .TTF
                      </button>
                    </div>
                  </div>
                </div>

                {project.pixelFontSettings?.isPixelFontProject && (
                  <p className={`text-[10.5px] leading-relaxed ${themeClasses.textMuted}`}>
                    ※ ピクセルフォントプロジェクトでは既定で「重なり輪郭結合」「左右余白バランス調整」をOFFにしています（ドットグリッドの座標・余白維持のため。必要に応じて手動でONにできます）。
                  </p>
                )}

                <p className={`text-[11px] leading-relaxed ${themeClasses.textMuted}`}>
                  ※ 適用すると各文字の左余白（lsb）を輪郭の左端に合わせて再計算します。手動で調整した余白は上書きされます。
                </p>
                {openContourCount > 0 && (
                  <p className={`text-[11px] leading-relaxed ${themeClasses.textMuted}`}>
                    ※ 開輪郭 {openContourCount} 本は太さ調整の対象外です（位置・形状は変わりません）。太くするには先にアウトライン化してください。
                  </p>
                )}
              </div>
            </ModalSection>
          </div>
        </div>
      ) : (
        /* Master Interpolation Tab */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left Column: 2 Master Glyphs Selector + Interpolation Factor Slider */}
          <div className="lg:col-span-6 space-y-3">
            <ModalSection
              title="補間マスターグリフの選択"
              theme={theme}
              themeClasses={themeClasses}
            >
              <div className="space-y-3">
                <input
                  type="text"
                  value={masterSearchQuery}
                  onChange={(e) => setMasterSearchQuery(e.target.value)}
                  placeholder="マスター候補を文字・コードで絞り込み..."
                  className={`w-full px-2.5 py-1.5 rounded-lg border text-xs outline-hidden ${themeClasses.cardBg} ${themeClasses.border}`}
                />
                {(() => {
                  const baseList =
                    nonEmptyGlyphs.length > 0
                      ? nonEmptyGlyphs
                      : (Object.values(project.glyphs || {}) as GlyphData[]);
                  const q = masterSearchQuery.trim().toLowerCase();
                  const filteredList = q
                    ? baseList.filter(
                        (g) =>
                          g.char.toLowerCase().includes(q) ||
                          g.unicode.toString(16).toLowerCase().includes(q)
                      )
                    : baseList;
                  const ensureIncluded = (selectedU: number) => {
                    if (filteredList.some((g) => g.unicode === selectedU)) return filteredList;
                    const found = baseList.find((g) => g.unicode === selectedU);
                    return found ? [found, ...filteredList] : filteredList;
                  };
                  const listA = ensureIncluded(masterAUnicode);
                  const listB = ensureIncluded(masterBUnicode);
                  const mismatchedWithACount =
                    glyphAContours.length > 0
                      ? nonEmptyGlyphs.filter(
                          (g) => resolveGlyphContours(g).length !== glyphAContours.length
                        ).length
                      : 0;
                  return (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                        {/* Master A */}
                        <div className={`p-2.5 rounded-xl border space-y-1.5 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                          <div className="flex items-center gap-2">
                            <div className={`w-7 h-7 rounded border flex items-center justify-center shrink-0 ${themeClasses.cardBg} ${themeClasses.border}`}>
                              {glyphAContours.length > 0 && (
                                <svg viewBox={getSafeGlyphViewBox(glyphAContours, upm)} className="w-5 h-5">
                                  {groupContoursForRendering(glyphAContours).map((grp) => (
                                    <path key={grp.id} d={grp.d} fill="#0284c7" fillRule={grp.fillRule} />
                                  ))}
                                </svg>
                              )}
                            </div>
                            <label className="text-xs font-bold block text-sky-600 dark:text-sky-400">
                              マスター A (始点 0%)
                            </label>
                          </div>
                          <select
                            value={masterAUnicode}
                            onChange={(e) => setMasterAUnicode(Number(e.target.value))}
                            className={`w-full p-2 rounded-lg border text-xs font-bold outline-hidden ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                          >
                            {listA.map((g) => (
                              <option key={g.unicode} value={g.unicode}>
                                {g.char || `U+${g.unicode.toString(16).toUpperCase()}`} ({resolveGlyphContours(g).length}輪郭)
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* Master B */}
                        <div className={`p-2.5 rounded-xl border space-y-1.5 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                          <div className="flex items-center gap-2">
                            <div className={`w-7 h-7 rounded border flex items-center justify-center shrink-0 ${themeClasses.cardBg} ${themeClasses.border}`}>
                              {glyphBContours.length > 0 && (
                                <svg viewBox={getSafeGlyphViewBox(glyphBContours, upm)} className="w-5 h-5">
                                  {groupContoursForRendering(glyphBContours).map((grp) => (
                                    <path key={grp.id} d={grp.d} fill="#e11d48" fillRule={grp.fillRule} />
                                  ))}
                                </svg>
                              )}
                            </div>
                            <label className="text-xs font-bold block text-rose-600 dark:text-rose-400">
                              マスター B (終点 100%)
                            </label>
                          </div>
                          <select
                            value={masterBUnicode}
                            onChange={(e) => setMasterBUnicode(Number(e.target.value))}
                            className={`w-full p-2 rounded-lg border text-xs font-bold outline-hidden ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textPrimary}`}
                          >
                            {listB.map((g) => (
                              <option key={g.unicode} value={g.unicode}>
                                {g.char || `U+${g.unicode.toString(16).toUpperCase()}`} ({resolveGlyphContours(g).length}輪郭)
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      {filteredList.length > 0 && (() => {
                        const visibleThumbs = showAllMasterThumbs ? filteredList : filteredList.slice(0, 12);
                        return (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[10px]">
                              <div className="flex items-center gap-1">
                                <span className={themeClasses.textMuted}>サムネ設定先:</span>
                                <button
                                  type="button"
                                  onClick={() => setThumbAssignTarget('A')}
                                  className={`px-1.5 py-0.5 rounded border font-bold cursor-pointer ${
                                    thumbAssignTarget === 'A'
                                      ? 'border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-300'
                                      : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted}`
                                  }`}
                                >
                                  マスター A
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setThumbAssignTarget('B')}
                                  className={`px-1.5 py-0.5 rounded border font-bold cursor-pointer ${
                                    thumbAssignTarget === 'B'
                                      ? 'border-rose-500 bg-rose-500/15 text-rose-600 dark:text-rose-300'
                                      : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted}`
                                  }`}
                                >
                                  マスター B
                                </button>
                              </div>
                              {filteredList.length > 12 && (
                                <button
                                  type="button"
                                  onClick={() => setShowAllMasterThumbs((v) => !v)}
                                  className={`font-bold underline cursor-pointer ${themeClasses.accentText}`}
                                >
                                  {showAllMasterThumbs ? '12件に絞る' : `すべて表示 (${filteredList.length})`}
                                </button>
                              )}
                            </div>
                            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                              {visibleThumbs.map((g) => {
                                const contours = resolveGlyphContours(g);
                                const isA = g.unicode === masterAUnicode;
                                const isB = g.unicode === masterBUnicode;
                                return (
                                  <button
                                    key={`thumb-${g.unicode}`}
                                    type="button"
                                    onClick={() => {
                                      if (thumbAssignTarget === 'A') {
                                        if (isB) return;
                                        setMasterAUnicode(g.unicode);
                                      } else {
                                        if (isA) return;
                                        setMasterBUnicode(g.unicode);
                                      }
                                    }}
                                    title={`${g.char || `U+${g.unicode.toString(16).toUpperCase()}`} (${contours.length}輪郭) をマスター ${thumbAssignTarget} に設定`}
                                    className={`w-8 h-8 rounded-lg border shrink-0 flex items-center justify-center cursor-pointer ${
                                      isA
                                        ? 'border-sky-500 bg-sky-500/15'
                                        : isB
                                          ? 'border-rose-500 bg-rose-500/15'
                                          : `${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                                    }`}
                                  >
                                    <svg viewBox={getSafeGlyphViewBox(contours, upm)} className="w-6 h-6 pointer-events-none">
                                      {groupContoursForRendering(contours).map((grp) => (
                                        <path
                                          key={grp.id}
                                          d={grp.d}
                                          fill="currentColor"
                                          fillRule={grp.fillRule}
                                        />
                                      ))}
                                    </svg>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}
                      {mismatchedWithACount > 0 && (
                        <p className={`text-[10.5px] font-mono tabular-nums ${themeClasses.textMuted}`}>
                          ※ マスター A ({glyphAContours.length}輪郭) と輪郭数が異なる候補が全{nonEmptyGlyphs.length}字中 {mismatchedWithACount}字あります（不一致同士ではフォールバック切替になります）。
                        </p>
                      )}
                    </div>
                  );
                })()}

                <ModalAlert
                  tone={
                    masterCompatStatus.kind === 'mismatch' || masterCompatStatus.kind === 'same'
                      ? 'warning'
                      : masterCompatStatus.kind === 'empty'
                        ? 'info'
                        : 'success'
                  }
                  title={masterCompatStatus.label}
                  theme={theme}
                />
              </div>
            </ModalSection>

            {/* Interpolation Factor Slider */}
            <ModalSection
              title="補間ブレンド比率 (t)"
              theme={theme}
              themeClasses={themeClasses}
            >
              <div className="space-y-2.5">
                <SliderRow
                  label="ブレンド比率"
                  value={Math.round(interpFactor * 100)}
                  min={0}
                  max={100}
                  step={1}
                  unit="%"
                  onChange={(v) => setInterpFactor(v / 100)}
                  theme={theme}
                  themeClasses={themeClasses}
                />

                {/* Quick Step Buttons */}
                <div className="flex justify-between gap-1.5 pt-0.5">
                  {[0, 0.25, 0.5, 0.75, 1.0].map((step) => (
                    <button
                      key={step}
                      type="button"
                      onClick={() => setInterpFactor(step)}
                      className={`flex-1 min-h-[44px] sm:min-h-0 py-1.5 text-xs rounded-xl border font-mono tabular-nums transition-colors cursor-pointer ${
                        Math.abs(interpFactor - step) < 0.02
                          ? `${themeClasses.activeTool} font-bold`
                          : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                      }`}
                    >
                      {Math.round(step * 100)}%
                    </button>
                  ))}
                </div>
              </div>
            </ModalSection>
          </div>

          {/* Right Column: Master Morphing Preview Stage */}
          <div className="lg:col-span-6">
            <ModalSection
              title="モーフィング補間プレビュー"
              badge={
                <span className="ml-auto flex flex-wrap gap-2 text-[10px] font-mono">
                  <span className="text-sky-600 font-bold">■ Master A ({glyphA?.char || 'A'})</span>
                  <span className="text-rose-600 font-bold">■ Master B ({glyphB?.char || 'B'})</span>
                  <span className={`${themeClasses.accentText} font-bold`}>■ 補間結果</span>
                </span>
              }
              theme={theme}
              themeClasses={themeClasses}
            >
              <div
                className={`w-full aspect-square max-w-[290px] mx-auto rounded-xl border flex items-center justify-center relative overflow-hidden shadow-none ${themeClasses.canvasOuterBg} ${themeClasses.border}`}
              >
                <svg
                  viewBox={getSafeGlyphViewBox(
                    [
                      ...glyphAContours,
                      ...glyphBContours,
                      ...masterInterpContours,
                    ],
                    upm
                  )}
                  className="w-full h-full p-3 pointer-events-none"
                >
                  {/* Master A Ghost */}
                  {glyphAContours.length > 0 && (
                    <path
                      d={contoursToSvgPath(glyphAContours)}
                      fill="none"
                      stroke="#0284c7"
                      strokeWidth={1.5 * emScale}
                      strokeDasharray={`${4 * emScale} ${4 * emScale}`}
                      opacity={0.45}
                    />
                  )}
                  {/* Master B Ghost */}
                  {glyphBContours.length > 0 && (
                    <path
                      d={contoursToSvgPath(glyphBContours)}
                      fill="none"
                      stroke="#f43f5e"
                      strokeWidth={1.5 * emScale}
                      strokeDasharray={`${4 * emScale} ${4 * emScale}`}
                      opacity={0.45}
                    />
                  )}
                  {/* Interpolated Result */}
                  {masterInterpContours.length > 0 &&
                    groupContoursForRendering(masterInterpContours).map((group) => (
                      <path
                        key={group.id}
                        d={group.d}
                        fill={isLight ? '#0f172a' : '#ecfdf5'}
                        fillRule={group.fillRule}
                        stroke={isLight ? '#059669' : '#34d399'}
                        strokeWidth={1 * emScale}
                      />
                    ))}
                </svg>
                {masterCompatStatus.kind === 'mismatch' && (
                  <div className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded border border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold pointer-events-none">
                    フォールバック切替 ({Math.round(interpFactor * 100)}%)
                  </div>
                )}
              </div>
            </ModalSection>
          </div>
        </div>
      )}
    </ModalShell>
  );
};
