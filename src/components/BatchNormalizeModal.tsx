import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { Sparkles, X } from 'lucide-react';
import { FontProject, GlyphData, PathContour } from '../types';
import { ThemeMode, isLightTheme, getThemeClasses } from '../utils/theme';
import {
  normalizeGlyph,
  getContoursBoundingBox,
  contoursToSvgPath,
  normalizeGlyphContoursWinding,
  isSmallKanaOrNarrowProtectedUnicode,
  applyStyleFilters,
  hasActiveStyleFilter,
} from '../utils/path';
import { isPixelOnlyGlyph, resolveGlyphContoursForTools } from '../utils/glyphCompletion';
import { resolveBaselineY } from '../utils/font/constants';
import {
  AlignHorizontal,
  AlignVertical,
  AppliedNormalizeAmounts,
  BatchNormalizePersistedState,
  BatchScaleMode,
  SizePreset,
  TargetScope,
  BatchPreviewSection,
  BatchOptionsSection,
} from './batch';
import { useIsTopModal } from './modals/ModalStackFrame';
import { ModalShell } from './modals/ModalShell';
import { ModalFooter } from './modals/ModalFooter';
import {
  FontWorkerProgress,
  WorkerCancelledError,
  isWebWorkerSupported,
  runFontWorkerTask,
} from '../workers/fontWorkerClient';

export type { TargetScope, BatchNormalizePersistedState } from './batch';

interface BatchNormalizeModalProps {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  selectedUnicode: number;
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  persistedState?: Partial<BatchNormalizePersistedState>;
  onPersistedStateChange?: (next: BatchNormalizePersistedState) => void;
  onMetricsChanged?: (reason: string) => void;
  theme: ThemeMode;
  onShowToast?: (text: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

function getPresetDimensions(preset: Exclude<SizePreset, 'custom'>, unitsPerEm: number) {
  const ratio =
    preset === 'large'
      ? 0.89
      : preset === 'kana'
      ? 0.78
      : preset === 'compact'
      ? 0.74
      : 0.82;
  const size = Math.round(unitsPerEm * ratio);
  return {
    width: size,
    height: size,
    advanceWidth: unitsPerEm,
  };
}

function fingerprintContours(contours: PathContour[]): string {
  if (!contours || contours.length === 0) return '0';
  const parts: string[] = [String(contours.length)];
  for (let i = 0; i < contours.length; i++) {
    const c = contours[i];
    const nodes = c.nodes || [];
    const n = nodes.length;
    if (n === 0) {
      parts.push(`${c.closed ? 1 : 0}:0`);
      continue;
    }
    const first = nodes[0];
    const mid = nodes[Math.floor(n / 2)];
    const last = nodes[n - 1];
    parts.push(
      `${c.closed ? 1 : 0}:${n}:${Math.round(first.x)},${Math.round(first.y)}:${Math.round(mid.x)},${Math.round(mid.y)}:${Math.round(last.x)},${Math.round(last.y)}`
    );
  }
  const bbox = getContoursBoundingBox(contours);
  parts.push(
    `b:${Math.round(bbox.minX)},${Math.round(bbox.minY)},${Math.round(bbox.width)},${Math.round(bbox.height)}`
  );
  return parts.join('|');
}

function resolveValidApplied(
  applied: AppliedNormalizeAmounts | undefined,
  sourceContours: PathContour[]
): AppliedNormalizeAmounts | undefined {
  if (!applied) return undefined;
  if (applied.contoursSignature && applied.contoursSignature !== fingerprintContours(sourceContours)) {
    return undefined;
  }
  return applied;
}

function computeFilteredLsb(contours: PathContour[], fallbackLsb: number): number {
  const bbox = getContoursBoundingBox(contours);
  return bbox.width > 0 || bbox.height > 0 ? Math.max(0, Math.round(bbox.minX)) : fallbackLsb;
}

export const BatchNormalizeModal: React.FC<BatchNormalizeModalProps> = ({
  isOpen,
  onClose,
  project,
  setProject,
  selectedUnicode,
  commitBatchHistory,
  commitAtomicBatch,
  persistedState,
  onPersistedStateChange,
  onMetricsChanged,
  theme,
  onShowToast,
}) => {
  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);
  const upm = project.metadata?.unitsPerEm || 1000;
  const halfUpm = upm / 2;
  const baselineY = resolveBaselineY(project.metadata?.ascender, upm);

  const initialPreset = getPresetDimensions('standard', upm);
  const [scope, setScope] = useState<TargetScope>(persistedState?.scope ?? 'all');
  const [scaleMode, setScaleMode] = useState<BatchScaleMode>(persistedState?.scaleMode ?? 'fitBox');
  const [sizePreset, setSizePreset] = useState<SizePreset>(persistedState?.sizePreset ?? 'standard');
  const [targetWidth, setTargetWidth] = useState<number>(persistedState?.targetWidth ?? initialPreset.width);
  const [targetHeight, setTargetHeight] = useState<number>(persistedState?.targetHeight ?? initialPreset.height);
  const [scalePercentX, setScalePercentX] = useState<number>(persistedState?.scalePercentX ?? 100);
  const [scalePercentY, setScalePercentY] = useState<number>(persistedState?.scalePercentY ?? 100);
  const [lockScaleAspect, setLockScaleAspect] = useState<boolean>(persistedState?.lockScaleAspect ?? true);
  const [offsetX, setOffsetX] = useState<number>(persistedState?.offsetX ?? 0);
  const [offsetY, setOffsetY] = useState<number>(persistedState?.offsetY ?? 0);
  const [rotateDeg, setRotateDeg] = useState<number>(persistedState?.rotateDeg ?? 0);
  const [slantDeg, setSlantDeg] = useState<number>(persistedState?.slantDeg ?? 0);
  const [alignH, setAlignH] = useState<AlignHorizontal>(persistedState?.alignH ?? 'center');
  const [alignV, setAlignV] = useState<AlignVertical>(persistedState?.alignV ?? 'center');
  const [unifyAdvance, setUnifyAdvance] = useState<boolean>(persistedState?.unifyAdvance ?? true);
  const [advanceWidth, setAdvanceWidth] = useState<number>(persistedState?.advanceWidth ?? initialPreset.advanceWidth);
  const [optimizePoints, setOptimizePoints] = useState<boolean>(persistedState?.optimizePoints ?? true);
  const [weightDelta, setWeightDelta] = useState<number>(persistedState?.weightDelta ?? 0);
  const [normalizeWinding, setNormalizeWinding] = useState<boolean>(persistedState?.normalizeWinding ?? true);
  const [protectSmallKanaOrNarrow, setProtectSmallKanaOrNarrow] = useState<boolean>(
    persistedState?.protectSmallKanaOrNarrow ?? true
  );
  const [proportionalProtect, setProportionalProtect] = useState<boolean>(
    persistedState?.proportionalProtect ?? false
  );
  const [includePixelGlyphs, setIncludePixelGlyphs] = useState<boolean>(
    persistedState?.includePixelGlyphs ?? false
  );
  const [cornerRadius, setCornerRadius] = useState<number>(persistedState?.cornerRadius ?? 0);
  const [outlineThickness, setOutlineThickness] = useState<number>(persistedState?.outlineThickness ?? 0);
  const [roughenAmount, setRoughenAmount] = useState<number>(persistedState?.roughenAmount ?? 0);
  const [roughenSeed, setRoughenSeed] = useState<number>(persistedState?.roughenSeed ?? 1);
  // Amounts already applied via this modal, keyed by `u:<unicode>` /
  // `ivs:<ivsKey>`. Kept in the persisted state so a second apply with
  // the same settings stays a no-op after the modal is reopened.
  const [appliedNormalizeByKey, setAppliedNormalizeByKey] = useState<
    Record<string, AppliedNormalizeAmounts>
  >(persistedState?.appliedNormalizeByKey ?? {});

  // Allow previewing specific glyph or IVS variant
  const [previewUnicode, setPreviewUnicode] = useState<number>(selectedUnicode);
  const [previewIvsKey, setPreviewIvsKey] = useState<string | null>(null);

  // Fullscreen mode state
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [isApplyingBatch, setIsApplyingBatch] = useState<boolean>(false);
  const [batchProgress, setBatchProgress] = useState<FontWorkerProgress | null>(null);
  const batchAbortRef = useRef<AbortController | null>(null);

  const wasOpenRef = useRef<boolean>(false);
  const lastSyncedUpmRef = useRef<number>(upm);
  const lastSelectedUnicodeRef = useRef<number>(selectedUnicode);

  useEffect(() => {
    onPersistedStateChange?.({
      scope,
      scaleMode,
      sizePreset,
      targetWidth,
      targetHeight,
      scalePercentX,
      scalePercentY,
      lockScaleAspect,
      offsetX,
      offsetY,
      rotateDeg,
      slantDeg,
      alignH,
      alignV,
      unifyAdvance,
      advanceWidth,
      optimizePoints,
      weightDelta,
      normalizeWinding,
      protectSmallKanaOrNarrow,
      proportionalProtect,
      includePixelGlyphs,
      cornerRadius,
      outlineThickness,
      roughenAmount,
      roughenSeed,
      appliedNormalizeByKey,
    });
  }, [
    onPersistedStateChange,
    scope,
    scaleMode,
    sizePreset,
    targetWidth,
    targetHeight,
    scalePercentX,
    scalePercentY,
    lockScaleAspect,
    offsetX,
    offsetY,
    rotateDeg,
    slantDeg,
    alignH,
    alignV,
    unifyAdvance,
    advanceWidth,
    optimizePoints,
    weightDelta,
    normalizeWinding,
    protectSmallKanaOrNarrow,
    proportionalProtect,
    includePixelGlyphs,
    cornerRadius,
    outlineThickness,
    roughenAmount,
    roughenSeed,
    appliedNormalizeByKey,
  ]);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      batchAbortRef.current?.abort();
      batchAbortRef.current = null;
      setIsApplyingBatch(false);
      setBatchProgress(null);
      return;
    }
    if (!wasOpenRef.current || lastSelectedUnicodeRef.current !== selectedUnicode) {
      setPreviewUnicode(selectedUnicode);
      setPreviewIvsKey(null);
      lastSelectedUnicodeRef.current = selectedUnicode;
    }
    if (lastSyncedUpmRef.current !== upm) {
      const prevUpm = lastSyncedUpmRef.current;
      if (sizePreset !== 'custom') {
        const dims = getPresetDimensions(sizePreset, upm);
        setTargetWidth(dims.width);
        setTargetHeight(dims.height);
        setAdvanceWidth(dims.advanceWidth);
      } else if (prevUpm > 0 && prevUpm !== upm) {
        const ratio = upm / prevUpm;
        setTargetWidth((prev) => Math.max(10, Math.round(prev * ratio)));
        setTargetHeight((prev) => Math.max(10, Math.round(prev * ratio)));
        setAdvanceWidth((prev) => Math.max(1, Math.round(prev * ratio)));
        setOffsetX((prev) => Math.round(prev * ratio));
        setOffsetY((prev) => Math.round(prev * ratio));
      }
      lastSyncedUpmRef.current = upm;
    }
    wasOpenRef.current = true;
  }, [isOpen, selectedUnicode, upm, sizePreset]);

  useEffect(() => {
    return () => {
      batchAbortRef.current?.abort();
      batchAbortRef.current = null;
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

  const handlePresetChange = (preset: SizePreset) => {
    setSizePreset(preset);
    if (preset !== 'custom') {
      const dims = getPresetDimensions(preset, upm);
      setTargetWidth(dims.width);
      setTargetHeight(dims.height);
      setAlignH('center');
      setAlignV('center');
      setUnifyAdvance(true);
      setAdvanceWidth(dims.advanceWidth);
    }
  };

  const isUnicodeInScope = React.useCallback((u: number): boolean => {
    if (scope === 'all') return true;
    if (scope === 'current') return u === selectedUnicode;
    if (scope === 'hiragana') return u >= 0x3041 && u <= 0x309f;
    if (scope === 'katakana') return (u >= 0x30a0 && u <= 0x30ff) || (u >= 0xff66 && u <= 0xff9f);
    if (scope === 'kanji') {
      return (
        (u >= 0x4e00 && u <= 0x9fff) ||
        (u >= 0x3400 && u <= 0x4dbf) ||
        (u >= 0xf900 && u <= 0xfaff) ||
        (u >= 0x20000 && u <= 0x323af)
      );
    }
    if (scope === 'latin') return (u >= 0x0020 && u <= 0x007e) || (u >= 0x00a0 && u <= 0x024f);
    return false;
  }, [scope, selectedUnicode]);

  // Filter glyphs and IVS variants matching scope
  const { targetGlyphs, targetIvsEntries, pixelGlyphCount } = useMemo(() => {
    const list: GlyphData[] = [];
    const all = Object.values(project.glyphs) as GlyphData[];
    let pixelOnlyCount = 0;

    for (const g of all) {
      if (!g || !isUnicodeInScope(g.unicode)) continue;
      const resolved = resolveGlyphContoursForTools(g, project.metadata, project.pixelFontSettings);
      if (resolved.length === 0) continue;
      const pixelOnly = isPixelOnlyGlyph(g);
      if (pixelOnly) pixelOnlyCount++;
      if (!includePixelGlyphs && pixelOnly) continue;
      list.push(g);
    }

    const ivsList: Array<[string, NonNullable<FontProject['ivsVariants']>[string]]> = [];
    for (const [ivsKey, variant] of Object.entries(project.ivsVariants || {})) {
      if (!variant?.glyph || !isUnicodeInScope(variant.baseUnicode)) continue;
      const resolved = resolveGlyphContoursForTools(
        variant.glyph,
        project.metadata,
        project.pixelFontSettings
      );
      if (resolved.length === 0) continue;
      const pixelOnly = isPixelOnlyGlyph(variant.glyph);
      if (pixelOnly) pixelOnlyCount++;
      if (!includePixelGlyphs && pixelOnly) continue;
      ivsList.push([ivsKey, variant]);
    }

    return { targetGlyphs: list, targetIvsEntries: ivsList, pixelGlyphCount: pixelOnlyCount };
  }, [project, isUnicodeInScope, includePixelGlyphs]);

  const unlockedTargetGlyphs = useMemo(
    () => targetGlyphs.filter((g) => !g.locked),
    [targetGlyphs]
  );
  const unlockedTargetIvs = useMemo(
    () => targetIvsEntries.filter(([, variant]) => !variant.glyph.locked),
    [targetIvsEntries]
  );
  const lockedTargetCount =
    targetGlyphs.length - unlockedTargetGlyphs.length + (targetIvsEntries.length - unlockedTargetIvs.length);

  // Preview sample glyph (supports IVS variant preview when selected)
  const previewIvsVariant = useMemo(
    () => (previewIvsKey && project.ivsVariants?.[previewIvsKey]) || null,
    [previewIvsKey, project.ivsVariants]
  );

  const previewGlyph = useMemo(() => {
    if (
      previewIvsVariant?.glyph &&
      resolveGlyphContoursForTools(previewIvsVariant.glyph, project.metadata, project.pixelFontSettings).length > 0
    ) {
      return previewIvsVariant.glyph;
    }
    const explicit = project.glyphs[previewUnicode];
    if (
      explicit &&
      resolveGlyphContoursForTools(explicit, project.metadata, project.pixelFontSettings).length > 0
    ) {
      return explicit;
    }
    if (targetGlyphs.length === 0) {
      return project.glyphs[selectedUnicode] || (Object.values(project.glyphs) as GlyphData[])[0] || null;
    }
    const currentInTarget = targetGlyphs.find((g) => g.unicode === previewUnicode);
    return currentInTarget || targetGlyphs[0];
  }, [previewIvsVariant, targetGlyphs, project, previewUnicode, selectedUnicode]);

  const resolvedPreviewOrigContours = useMemo(() => {
    return resolveGlyphContoursForTools(previewGlyph, project.metadata, project.pixelFontSettings);
  }, [previewGlyph, project.metadata, project.pixelFontSettings]);

  const safeTargetWidth = Number.isFinite(targetWidth) && targetWidth > 0 ? targetWidth : Math.round(upm * 0.82);
  const safeTargetHeight = Number.isFinite(targetHeight) && targetHeight > 0 ? targetHeight : Math.round(upm * 0.82);
  const safeAdvanceWidth = Number.isFinite(advanceWidth) && advanceWidth > 0 ? Math.round(advanceWidth) : upm;
  const safeScaleX = Number.isFinite(scalePercentX) && scalePercentX > 0 ? scalePercentX / 100 : 1.0;
  const safeScaleY = Number.isFinite(scalePercentY) && scalePercentY > 0 ? scalePercentY / 100 : 1.0;
  const safeOffsetX = Number.isFinite(offsetX) ? offsetX : 0;
  const safeOffsetY = Number.isFinite(offsetY) ? offsetY : 0;
  const safeRotateDeg = Number.isFinite(rotateDeg) ? rotateDeg : 0;
  const safeSlantDeg = Number.isFinite(slantDeg) ? slantDeg : 0;
  const scaledWeightDelta = weightDelta * (upm / 1000);

  const styleFilterConfig = useMemo(
    () => ({ cornerRadius, outlineThickness, roughenAmount, roughenSeed }),
    [cornerRadius, outlineThickness, roughenAmount, roughenSeed]
  );

  // Normalized preview contours (from the preview glyph's current
  // contours, with the amounts already applied to it taken into account
  // so the preview shows what an apply would actually do now)
  const { contours: normalizedPreviewContours, lsb: normPreviewLsb, advanceWidth: normPreviewAdv } = useMemo(() => {
    if (resolvedPreviewOrigContours.length === 0) {
      return { contours: [] as PathContour[], lsb: 0, advanceWidth: previewGlyph?.advanceWidth };
    }
    const previewKey = previewIvsKey ? `ivs:${previewIvsKey}` : `u:${previewGlyph?.unicode ?? previewUnicode}`;
    const previewApplied = resolveValidApplied(appliedNormalizeByKey[previewKey], resolvedPreviewOrigContours);
    const baseNormalized = normalizeGlyph(resolvedPreviewOrigContours, {
      mode: scaleMode,
      targetWidth: safeTargetWidth,
      targetHeight: safeTargetHeight,
      scaleFactorX: safeScaleX,
      scaleFactorY: safeScaleY,
      offsetX: safeOffsetX,
      offsetY: safeOffsetY,
      rotateDeg: safeRotateDeg,
      slantDeg: safeSlantDeg,
      appliedRotateDeg: previewApplied?.rotateDeg,
      appliedSlantDeg: previewApplied?.slantDeg,
      appliedScaleFactorX: previewApplied?.scaleFactorX,
      appliedScaleFactorY: previewApplied?.scaleFactorY,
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
      unicode: previewIvsVariant?.baseUnicode ?? previewGlyph?.unicode,
    });
    if (!hasActiveStyleFilter(styleFilterConfig)) {
      return baseNormalized;
    }
    const filteredContours = applyStyleFilters(baseNormalized.contours, styleFilterConfig, upm);
    return {
      ...baseNormalized,
      contours: filteredContours,
      lsb: computeFilteredLsb(filteredContours, baseNormalized.lsb ?? 0),
    };
  }, [
    resolvedPreviewOrigContours,
    previewIvsVariant?.baseUnicode,
    previewGlyph?.unicode,
    previewGlyph?.advanceWidth,
    previewIvsKey,
    previewUnicode,
    appliedNormalizeByKey,
    halfUpm,
    baselineY,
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
    upm,
  ]);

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
        if (totalSkipped > 0) {
          onShowToast?.(
            `正規化できる対象がありませんでした（ロック等で${totalSkipped}文字をスキップ）`,
            'warning'
          );
        }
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

  const origSvg = resolvedPreviewOrigContours.length > 0
    ? contoursToSvgPath(normalizeGlyphContoursWinding(resolvedPreviewOrigContours))
    : '';
  const normSvg = contoursToSvgPath(normalizeGlyphContoursWinding(normalizedPreviewContours));
  const origBbox = resolvedPreviewOrigContours.length > 0
    ? getContoursBoundingBox(resolvedPreviewOrigContours)
    : { width: 0, height: 0 };
  const normBbox = getContoursBoundingBox(normalizedPreviewContours);
  const totalUnlockedCount = unlockedTargetGlyphs.length + unlockedTargetIvs.length;
  const isPixelPreview = isPixelOnlyGlyph(previewGlyph);
  const previewEffectiveUnicode = previewIvsVariant?.baseUnicode ?? previewGlyph?.unicode;
  const isPreviewNarrowAspect =
    origBbox.width > 0 &&
    origBbox.height > 0 &&
    origBbox.width < safeTargetWidth * 0.45 &&
    origBbox.width / Math.max(1, origBbox.height) < 0.62;
  const isPreviewTinyLabeled =
    proportionalProtect &&
    origBbox.width > 0 &&
    origBbox.height > 0 &&
    origBbox.width < safeTargetWidth * 0.32 &&
    origBbox.height < safeTargetHeight * 0.32;
  const isProtectedPreview = Boolean(
    scaleMode === 'fitBox' &&
      protectSmallKanaOrNarrow &&
      (isSmallKanaOrNarrowProtectedUnicode(previewEffectiveUnicode) ||
        (isPreviewNarrowAspect && !(proportionalProtect && origBbox.height >= safeTargetHeight * 0.5)) ||
        isPreviewTinyLabeled)
  );

  if (!isOpen) return null;

  return (
    <ModalShell
      title="サイズ・太さ統一"
      subtitle="全文字の字面枠・線の太さ・送り幅・ベジェノード数を均一に自動調整"
      theme={theme}
      themeClasses={themeClasses}
      maxWidth="5xl"
      isFullscreen={isFullscreen}
      onToggleFullscreen={() => setIsFullscreen((prev) => !prev)}
      onClose={onClose}
      ariaLabel="サイズ・太さ統一"
      bodyClassName="overscroll-contain"
      footer={
        <div className="space-y-2.5 w-full">
          {isApplyingBatch && batchProgress && (
            <div
              className={`p-2.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
              role="status"
              aria-live="polite"
            >
              <div className="flex-1 min-w-0 space-y-1">
                <div className="flex items-center justify-between font-mono text-[11px] gap-2">
                  <span className="font-bold truncate">{batchProgress.stage}</span>
                  <span className="shrink-0 tabular-nums">{batchProgress.percent}%</span>
                </div>
                <div className="w-full h-1.5 rounded-sm bg-black/15 dark:bg-white/15 overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 transition-[width] duration-150"
                    style={{ width: `${Math.max(0, Math.min(100, batchProgress.percent))}%` }}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => batchAbortRef.current?.abort()}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} text-rose-500`}
              >
                <X className="w-3.5 h-3.5" />
                <span>中断</span>
              </button>
            </div>
          )}
          <ModalFooter
            primaryLabel={
              isApplyingBatch
                ? `適用中 (${batchProgress?.percent ?? 0}%)...`
                : lockedTargetCount > 0
                  ? `ロック除く ${totalUnlockedCount} 文字に一括適用`
                  : `対象 ${totalUnlockedCount} 文字に一括適用`
            }
            primaryIcon={<Sparkles className="w-4 h-4 fill-current shrink-0" />}
            onPrimary={handleApplyBatch}
            primaryDisabled={isApplyingBatch || totalUnlockedCount === 0}
            onCancel={onClose}
            theme={theme}
            themeClasses={themeClasses}
            leftInfo={
              <span className={`text-[11px] font-mono hidden sm:inline ${themeClasses.textMuted}`}>
                {lockedTargetCount > 0
                  ? `選択中: ${totalUnlockedCount}文字（ロック中 ${lockedTargetCount}文字除外）`
                  : `選択中: ${totalUnlockedCount}文字`}
              </span>
            }
          />
        </div>
      }
    >
        <div>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left: Dedicated Visual Stage (5 cols) */}
            <div className="lg:col-span-5 lg:sticky lg:top-0 space-y-3">
              <BatchPreviewSection
                isLight={isLight}
                themeClasses={themeClasses}
                project={project}
                previewGlyph={previewGlyph}
                resolvedOrigContours={resolvedPreviewOrigContours}
                isPixelPreviewGlyph={isPixelPreview}
                isProtectedPreviewGlyph={isProtectedPreview}
                origSvg={origSvg}
                normSvg={normSvg}
                normalizedPreviewContours={normalizedPreviewContours}
                alignH={alignH}
                alignV={alignV}
                origBbox={origBbox}
                normBbox={normBbox}
                origAdvanceWidth={previewGlyph?.advanceWidth}
                normAdvanceWidth={normPreviewAdv ?? previewGlyph?.advanceWidth}
                origLsb={previewGlyph?.lsb}
                normLsb={normPreviewLsb}
                scaleMode={scaleMode}
                scalePercentX={scalePercentX}
                scalePercentY={scalePercentY}
                targetWidth={safeTargetWidth}
                targetHeight={safeTargetHeight}
                scope={scope}
                setScope={setScope}
                targetGlyphsCount={targetGlyphs.length + targetIvsEntries.length}
                targetGlyphs={targetGlyphs}
                targetIvsEntries={targetIvsEntries}
                previewIvsKey={previewIvsKey}
                onSelectPreviewGlyph={(g) => {
                  setPreviewIvsKey(null);
                  setPreviewUnicode(g.unicode);
                }}
                onSelectPreviewIvs={(ivsKey) => setPreviewIvsKey(ivsKey)}
              />
            </div>

            {/* Right: Normalization Controls & Sizing (7 cols) */}
            <div className="lg:col-span-7 space-y-3">
              <BatchOptionsSection
                isLight={isLight}
                themeClasses={themeClasses}
                unitsPerEm={upm}
                scope={scope}
                setScope={setScope}
                targetGlyphsCount={targetGlyphs.length + targetIvsEntries.length}
                previewChar={previewGlyph?.char || 'あ'}
                scaleMode={scaleMode}
                setScaleMode={setScaleMode}
                sizePreset={sizePreset}
                setSizePreset={setSizePreset}
                handlePresetChange={handlePresetChange}
                targetWidth={targetWidth}
                setTargetWidth={setTargetWidth}
                targetHeight={targetHeight}
                setTargetHeight={setTargetHeight}
                scalePercentX={scalePercentX}
                setScalePercentX={setScalePercentX}
                scalePercentY={scalePercentY}
                setScalePercentY={setScalePercentY}
                lockScaleAspect={lockScaleAspect}
                setLockScaleAspect={setLockScaleAspect}
                offsetX={offsetX}
                setOffsetX={setOffsetX}
                offsetY={offsetY}
                setOffsetY={setOffsetY}
                rotateDeg={rotateDeg}
                setRotateDeg={setRotateDeg}
                slantDeg={slantDeg}
                setSlantDeg={setSlantDeg}
                weightDelta={weightDelta}
                setWeightDelta={setWeightDelta}
                alignH={alignH}
                setAlignH={setAlignH}
                alignV={alignV}
                setAlignV={setAlignV}
                unifyAdvance={unifyAdvance}
                setUnifyAdvance={setUnifyAdvance}
                advanceWidth={advanceWidth}
                setAdvanceWidth={setAdvanceWidth}
                optimizePoints={optimizePoints}
                setOptimizePoints={setOptimizePoints}
                normalizeWinding={normalizeWinding}
                setNormalizeWinding={setNormalizeWinding}
                protectSmallKanaOrNarrow={protectSmallKanaOrNarrow}
                setProtectSmallKanaOrNarrow={setProtectSmallKanaOrNarrow}
                proportionalProtect={proportionalProtect}
                setProportionalProtect={setProportionalProtect}
                includePixelGlyphs={includePixelGlyphs}
                setIncludePixelGlyphs={setIncludePixelGlyphs}
                pixelGlyphCount={pixelGlyphCount}
                cornerRadius={cornerRadius}
                setCornerRadius={setCornerRadius}
                outlineThickness={outlineThickness}
                setOutlineThickness={setOutlineThickness}
                roughenAmount={roughenAmount}
                setRoughenAmount={setRoughenAmount}
                roughenSeed={roughenSeed}
                setRoughenSeed={setRoughenSeed}
              />
            </div>
          </div>
        </div>
    </ModalShell>
  );
};