import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Sparkles } from 'lucide-react';
import { FontProject, GlyphData, PathContour } from '../types';
import { ThemeMode, isLightTheme, getThemeClasses } from '../utils/theme';
import {
  normalizeGlyph,
  getContoursBoundingBox,
  contoursToSvgPath,
  normalizeGlyphContoursWinding,
  isSmallKanaOrNarrowProtectedUnicode,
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
    appliedNormalizeByKey,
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
    if (!wasOpenRef.current || lastSyncedUpmRef.current !== upm) {
      if (sizePreset !== 'custom') {
        const dims = getPresetDimensions(sizePreset, upm);
        setTargetWidth(dims.width);
        setTargetHeight(dims.height);
        setAdvanceWidth(dims.advanceWidth);
      }
      lastSyncedUpmRef.current = upm;
    }
    wasOpenRef.current = true;
  }, [isOpen, selectedUnicode, upm, sizePreset]);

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

  const isUnicodeInScope = (u: number): boolean => {
    if (scope === 'all') return true;
    if (scope === 'current') return u === selectedUnicode;
    if (scope === 'hiragana') return u >= 0x3041 && u <= 0x3096;
    if (scope === 'katakana') return u >= 0x30a1 && u <= 0x30fa;
    if (scope === 'kanji') return (u >= 0x4e00 && u <= 0x9fff) || (u >= 0x3400 && u <= 0x4dbf);
    if (scope === 'latin') return u >= 0x0020 && u <= 0x007e;
    return false;
  };

  // Filter glyphs and IVS variants matching scope
  const { targetGlyphs, targetIvsEntries, pixelGlyphCount } = useMemo(() => {
    const list: GlyphData[] = [];
    const all = Object.values(project.glyphs) as GlyphData[];
    let pixelOnlyCount = 0;

    for (const g of all) {
      if (!g || !isUnicodeInScope(g.unicode)) continue;
      const pixelOnly = isPixelOnlyGlyph(g);
      if (pixelOnly) pixelOnlyCount++;
      if (!includePixelGlyphs && pixelOnly) continue;
      const resolved = resolveGlyphContoursForTools(g, project.metadata, project.pixelFontSettings);
      if (resolved.length === 0) continue;
      list.push(g);
    }

    const ivsList: Array<[string, NonNullable<FontProject['ivsVariants']>[string]]> = [];
    for (const [ivsKey, variant] of Object.entries(project.ivsVariants || {})) {
      if (!variant?.glyph || !isUnicodeInScope(variant.baseUnicode)) continue;
      const pixelOnly = isPixelOnlyGlyph(variant.glyph);
      if (pixelOnly) pixelOnlyCount++;
      if (!includePixelGlyphs && pixelOnly) continue;
      const resolved = resolveGlyphContoursForTools(
        variant.glyph,
        project.metadata,
        project.pixelFontSettings
      );
      if (resolved.length === 0) continue;
      ivsList.push([ivsKey, variant]);
    }

    return { targetGlyphs: list, targetIvsEntries: ivsList, pixelGlyphCount: pixelOnlyCount };
  }, [project, scope, selectedUnicode, includePixelGlyphs]);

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

  // Normalized preview contours (from the preview glyph's current
  // contours, with the amounts already applied to it taken into account
  // so the preview shows what an apply would actually do now)
  const { contours: normalizedPreviewContours, lsb: normPreviewLsb, advanceWidth: normPreviewAdv } = useMemo(() => {
    if (resolvedPreviewOrigContours.length === 0) {
      return { contours: [] as PathContour[], lsb: 0, advanceWidth: previewGlyph?.advanceWidth };
    }
    const previewKey = previewIvsKey ? `ivs:${previewIvsKey}` : `u:${previewUnicode}`;
    const previewApplied = appliedNormalizeByKey[previewKey];
    return normalizeGlyph(resolvedPreviewOrigContours, {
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
  ]);

  if (!isOpen) return null;

  const handleApplyBatch = () => {
    if (targetGlyphs.length === 0 && targetIvsEntries.length === 0) {
      onShowToast?.('処理対象の文字がありません。先に文字を作成してください。', 'warning');
      return;
    }
    if (unlockedTargetGlyphs.length === 0 && unlockedTargetIvs.length === 0) {
      onShowToast?.('選択中の対象文字はすべて編集ロックされています', 'warning');
      return;
    }

    // key identifies the glyph the config applies to (`u:<unicode>` for
    // base glyphs, `ivs:<ivsKey>` for IVS variants) so the amounts
    // already applied to it are passed as absolute targets.
    const buildConfig = (unicode?: number, key?: string) => {
      const applied = key ? appliedNormalizeByKey[key] : undefined;
      return {
      mode: scaleMode,
      targetWidth: safeTargetWidth,
      targetHeight: safeTargetHeight,
      scaleFactorX: safeScaleX,
      scaleFactorY: safeScaleY,
      offsetX: safeOffsetX,
      offsetY: safeOffsetY,
      rotateDeg: safeRotateDeg,
      slantDeg: safeSlantDeg,
      appliedRotateDeg: applied?.rotateDeg,
      appliedSlantDeg: applied?.slantDeg,
      appliedScaleFactorX: applied?.scaleFactorX,
      appliedScaleFactorY: applied?.scaleFactorY,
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
      unicode,
    };
    };

    const normalizedByUnicode = new Map<
      number,
      { contours: PathContour[]; advanceWidth?: number; lsb?: number }
    >();

    for (const g of unlockedTargetGlyphs) {
      const sourceContours = resolveGlyphContoursForTools(
        g,
        project.metadata,
        project.pixelFontSettings
      );
      if (sourceContours.length === 0) continue;
      const normResult = normalizeGlyph(sourceContours, buildConfig(g.unicode, `u:${g.unicode}`));
      normalizedByUnicode.set(g.unicode, {
        contours: normResult.contours,
        advanceWidth: normResult.advanceWidth,
        lsb: normResult.lsb,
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
      const normResult = normalizeGlyph(sourceContours, buildConfig(variant.baseUnicode, `ivs:${ivsKey}`));
      normalizedByIvsKey.set(ivsKey, {
        contours: normResult.contours,
        advanceWidth: normResult.advanceWidth,
        lsb: normResult.lsb,
      });
    }

    const targetUnicodes = Array.from(normalizedByUnicode.keys());
    const targetIvsKeys = Array.from(normalizedByIvsKey.keys());
    if (targetUnicodes.length === 0 && targetIvsKeys.length === 0) return;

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
      for (const [unicode, normResult] of normalizedByUnicode) {
        const current = updatedGlyphs[unicode];
        if (!current || current.locked) continue;
        updatedGlyphs[unicode] = {
          ...current,
          contours: normResult.contours,
          advanceWidth: normResult.advanceWidth ?? current.advanceWidth,
          lsb: normResult.lsb ?? current.lsb,
          ...(current.pixelData ? { pixelData: undefined, vectorContoursBackup: undefined } : {}),
          modified: true,
        };
      }

      let nextIvsVariants = prev.ivsVariants;
      if (targetIvsKeys.length > 0 && prev.ivsVariants) {
        nextIvsVariants = { ...prev.ivsVariants };
        const now = Date.now();
        for (const [ivsKey, normResult] of normalizedByIvsKey) {
          const variant = nextIvsVariants[ivsKey];
          if (!variant || variant.glyph.locked) {
            continue;
          }
          nextIvsVariants[ivsKey] = {
            ...variant,
            glyph: {
              ...variant.glyph,
              contours: normResult.contours,
              advanceWidth: normResult.advanceWidth ?? variant.glyph.advanceWidth,
              lsb: normResult.lsb ?? variant.glyph.lsb,
              ...(variant.glyph.pixelData ? { pixelData: undefined, vectorContoursBackup: undefined } : {}),
              modified: true,
            },
            updatedAt: now,
          };
        }
      }

      return {
        ...prev,
        glyphs: updatedGlyphs,
        ...(nextIvsVariants !== prev.ivsVariants ? { ivsVariants: nextIvsVariants } : {}),
        updatedAt: Date.now(),
      };
    });

    // Record what was just applied per glyph, so a second apply with the
    // same settings is a no-op for rotation / slant / percentage scaling
    // (normalizeGlyph treats the settings as absolute targets against
    // these amounts). fitBox sizing and alignment are absolute already.
    setAppliedNormalizeByKey((prev) => {
      const next = { ...prev };
      const applied: AppliedNormalizeAmounts = {
        rotateDeg: safeRotateDeg,
        slantDeg: safeSlantDeg,
        scaleFactorX: safeScaleX,
        scaleFactorY: safeScaleY,
      };
      for (const unicode of targetUnicodes) next[`u:${unicode}`] = applied;
      for (const ivsKey of targetIvsKeys) next[`ivs:${ivsKey}`] = applied;
      return next;
    });

    onMetricsChanged?.('palt');

    const totalChanged = targetUnicodes.length + targetIvsKeys.length;
    const ivsNote = targetIvsKeys.length > 0 ? `（うちIVS ${targetIvsKeys.length}件）` : '';
    if (lockedTargetCount > 0) {
      onShowToast?.(
        `${totalChanged}文字${ivsNote}のサイズ・太さ・品質を一括正規化しました（ロック中の${lockedTargetCount}文字をスキップ）`,
        'info'
      );
    } else {
      onShowToast?.(`${totalChanged}文字${ivsNote}のサイズ・太さ・品質を一括正規化しました`, 'success');
    }
    onClose();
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
  const isProtectedPreview = Boolean(
    protectSmallKanaOrNarrow && isSmallKanaOrNarrowProtectedUnicode(previewGlyph?.unicode)
  );

  return (
    <ModalShell
      title="サイズ・太さ・品質の一括統一"
      subtitle="全文字の字面枠・線の太さ・送り幅・ベジェ頂点数を均一に自動調整"
      theme={theme}
      themeClasses={themeClasses}
      maxWidth="5xl"
      isFullscreen={isFullscreen}
      onToggleFullscreen={() => setIsFullscreen((prev) => !prev)}
      onClose={onClose}
      ariaLabel="フォントサイズ・太さ・品質一括調整"
      bodyClassName="overscroll-contain"
      footer={
        <ModalFooter
          primaryLabel={
            lockedTargetCount > 0
              ? `ロック除く ${totalUnlockedCount} 文字に一括適用`
              : `対象 ${totalUnlockedCount} 文字に一括適用`
          }
          primaryIcon={<Sparkles className="w-4 h-4 fill-current shrink-0" />}
          onPrimary={handleApplyBatch}
          primaryDisabled={totalUnlockedCount === 0}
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
              />
            </div>
          </div>
        </div>
    </ModalShell>
  );
};