import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { FontProject, GlyphData, PathContour } from '../../types';
import {
  normalizeGlyph,
  getContoursBoundingBox,
  contoursToSvgPath,
  normalizeGlyphContoursWinding,
  isSmallKanaOrNarrowProtectedUnicode,
  applyStyleFilters,
  hasActiveStyleFilter,
} from '../../utils/path';
import { isPixelOnlyGlyph, resolveGlyphContoursForTools } from '../../utils/glyphCompletion';
import { resolveBaselineY } from '../../utils/font/constants';
import {
  AlignHorizontal,
  AlignVertical,
  AppliedNormalizeAmounts,
  BatchNormalizePersistedState,
  BatchScaleMode,
  SizePreset,
  TargetScope,
} from './types';
import {
  computeFilteredLsb,
  getPresetDimensions,
  isUnicodeInBatchScope,
  resolveValidApplied,
} from './batchNormalizeHelpers';

export interface UseBatchNormalizeStateParams {
  isOpen: boolean;
  onClose: () => void;
  project: FontProject;
  selectedUnicode: number;
  persistedState?: Partial<BatchNormalizePersistedState>;
  onPersistedStateChange?: (next: BatchNormalizePersistedState) => void;
  isTopModal: boolean;
}

export function useBatchNormalizeState({
  isOpen,
  onClose,
  project,
  selectedUnicode,
  persistedState,
  onPersistedStateChange,
  isTopModal,
}: UseBatchNormalizeStateParams) {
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

  const wasOpenRef = useRef<boolean>(false);
  const lastSyncedUpmRef = useRef<number>(
    persistedState?.persistedUpm && persistedState.persistedUpm > 0 ? persistedState.persistedUpm : upm
  );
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
      persistedUpm: upm,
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
    upm,
  ]);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }
    if (!wasOpenRef.current || lastSelectedUnicodeRef.current !== selectedUnicode) {
      setPreviewUnicode(selectedUnicode);
      setPreviewIvsKey(null);
      lastSelectedUnicodeRef.current = selectedUnicode;
    }
    if (lastSyncedUpmRef.current !== upm) {
      const prevUpm = lastSyncedUpmRef.current;
      const ratio = prevUpm > 0 ? upm / prevUpm : 1;
      if (sizePreset !== 'custom') {
        const dims = getPresetDimensions(sizePreset, upm);
        setTargetWidth(dims.width);
        setTargetHeight(dims.height);
        setAdvanceWidth(dims.advanceWidth);
        if (prevUpm > 0 && prevUpm !== upm) {
          setOffsetX((prev) => Math.round(prev * ratio));
          setOffsetY((prev) => Math.round(prev * ratio));
        }
      } else if (prevUpm > 0 && prevUpm !== upm) {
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

  const isUnicodeInScope = useCallback(
    (u: number): boolean => isUnicodeInBatchScope(u, scope, selectedUnicode),
    [scope, selectedUnicode]
  );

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

  // Clear previewIvsKey when it falls out of the active scope or pixel filter
  useEffect(() => {
    if (!previewIvsKey) return;
    const variant = project.ivsVariants?.[previewIvsKey];
    if (
      !variant?.glyph ||
      !isUnicodeInScope(variant.baseUnicode) ||
      (!includePixelGlyphs && isPixelOnlyGlyph(variant.glyph))
    ) {
      setPreviewIvsKey(null);
    }
  }, [previewIvsKey, project.ivsVariants, isUnicodeInScope, includePixelGlyphs]);

  // Preview sample glyph (supports IVS variant preview when selected and in scope)
  const previewIvsVariant = useMemo(() => {
    if (!previewIvsKey) return null;
    const variant = project.ivsVariants?.[previewIvsKey];
    if (
      !variant?.glyph ||
      !isUnicodeInScope(variant.baseUnicode) ||
      (!includePixelGlyphs && isPixelOnlyGlyph(variant.glyph))
    ) {
      return null;
    }
    return variant;
  }, [previewIvsKey, project.ivsVariants, isUnicodeInScope, includePixelGlyphs]);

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

  return {
    upm,
    halfUpm,
    baselineY,
    scope,
    setScope,
    scaleMode,
    setScaleMode,
    sizePreset,
    setSizePreset,
    handlePresetChange,
    targetWidth,
    setTargetWidth,
    targetHeight,
    setTargetHeight,
    scalePercentX,
    setScalePercentX,
    scalePercentY,
    setScalePercentY,
    lockScaleAspect,
    setLockScaleAspect,
    offsetX,
    setOffsetX,
    offsetY,
    setOffsetY,
    rotateDeg,
    setRotateDeg,
    slantDeg,
    setSlantDeg,
    alignH,
    setAlignH,
    alignV,
    setAlignV,
    unifyAdvance,
    setUnifyAdvance,
    advanceWidth,
    setAdvanceWidth,
    optimizePoints,
    setOptimizePoints,
    weightDelta,
    setWeightDelta,
    normalizeWinding,
    setNormalizeWinding,
    protectSmallKanaOrNarrow,
    setProtectSmallKanaOrNarrow,
    proportionalProtect,
    setProportionalProtect,
    includePixelGlyphs,
    setIncludePixelGlyphs,
    cornerRadius,
    setCornerRadius,
    outlineThickness,
    setOutlineThickness,
    roughenAmount,
    setRoughenAmount,
    roughenSeed,
    setRoughenSeed,
    appliedNormalizeByKey,
    setAppliedNormalizeByKey,
    previewUnicode,
    setPreviewUnicode,
    previewIvsKey,
    setPreviewIvsKey,
    isFullscreen,
    setIsFullscreen,
    targetGlyphs,
    targetIvsEntries,
    pixelGlyphCount,
    unlockedTargetGlyphs,
    unlockedTargetIvs,
    lockedTargetCount,
    totalUnlockedCount,
    previewGlyph,
    resolvedPreviewOrigContours,
    safeTargetWidth,
    safeTargetHeight,
    safeAdvanceWidth,
    safeScaleX,
    safeScaleY,
    safeOffsetX,
    safeOffsetY,
    safeRotateDeg,
    safeSlantDeg,
    scaledWeightDelta,
    styleFilterConfig,
    normalizedPreviewContours,
    normPreviewLsb,
    normPreviewAdv,
    origSvg,
    normSvg,
    origBbox,
    normBbox,
    isPixelPreview,
    isProtectedPreview,
  };
}
