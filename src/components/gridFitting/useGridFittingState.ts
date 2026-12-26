import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { FontProject, GlyphData, IvsGlyphVariant } from '../../types';
import {
  GridFittingConfig,
  GridFittingPersistedState,
  GridFittingPresetType,
  GridFittingScriptFilter,
  GridFittingStatusFilter,
  GridFittingTab,
  MobilePreviewDisplay,
  RenderingMode,
} from './types';
import {
  applyGridFittingToGlyph,
  detectGlyphStems,
  renderRasterPreviewToCanvas,
} from './gridFittingEngine';
import { isPixelOnlyGlyph, resolveGlyphContoursForTools } from '../../utils/glyphCompletion';
import { HintSettingsConfig } from '../../types/mojikumi';
import { analyzeProjectHinting, resolveHintSettingsForProject } from '../../utils/font/hinting';
import { DEFAULT_UPM, resolveBaselineY } from '../../utils/font/constants';
import { buildDefaultOpenTypeFeaturesConfig } from '../openTypeFeatures/openTypePresets';

export const TARGET_PPEM_SIZES = [9, 10, 12, 14, 16, 18, 20, 24, 32, 48] as const;

interface UseGridFittingStateOptions {
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  isOpen: boolean;
  initialSelectedUnicode?: number;
  isLight: boolean;
  onShowToast: (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  commitHistory?: (targetUnicode?: number) => void;
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  commitProjectHistory?: () => void;
  persistedState?: GridFittingPersistedState;
  onPersistedStateChange?: (state: GridFittingPersistedState) => void;
  onMetricsChanged?: (reason: string) => void;
}

const DEFAULT_GRID_CONFIG: GridFittingConfig = {
  snapStrength: 1.0,
  snapTolerance: 1.0,
  minStemWidthPx: 1.0,
  snapVertical: true,
  snapHorizontal: true,
  snapMetrics: true,
  adjustHandles: true,
};

export const matchesScriptFilter = (unicode: number, filter: GridFittingScriptFilter): boolean => {
  if (filter === 'all') return true;
  if (filter === 'hiragana') return unicode >= 0x3041 && unicode <= 0x309f;
  if (filter === 'katakana') {
    return (
      (unicode >= 0x30a0 && unicode <= 0x30ff) ||
      (unicode >= 0xff66 && unicode <= 0xff9f)
    );
  }
  if (filter === 'kanji') {
    return (
      (unicode >= 0x4e00 && unicode <= 0x9fff) ||
      (unicode >= 0x3400 && unicode <= 0x4dbf) ||
      (unicode >= 0xf900 && unicode <= 0xfaff) ||
      (unicode >= 0x20000 && unicode <= 0x323af)
    );
  }
  if (filter === 'latin') return (unicode >= 0x0020 && unicode <= 0x007e) || (unicode >= 0x00a0 && unicode <= 0x024f);
  return true;
};

export function useGridFittingState({
  project,
  setProject,
  isOpen,
  initialSelectedUnicode,
  isLight,
  onShowToast,
  commitHistory,
  commitBatchHistory,
  commitAtomicBatch,
  commitProjectHistory,
  persistedState,
  onPersistedStateChange,
  onMetricsChanged,
}: UseGridFittingStateOptions) {
  const [selectedPpem, setSelectedPpem] = useState<number>(persistedState?.selectedPpem ?? 16);
  const [renderingMode, setRenderingMode] = useState<RenderingMode>(
    persistedState?.renderingMode ?? 'grayscale'
  );
  const [showStemOverlay, setShowStemOverlay] = useState(persistedState?.showStemOverlay ?? true);
  const [hoveredStemId, setHoveredStemId] = useState<string | null>(null);
  const [mobilePreviewDisplay, setMobilePreviewDisplay] = useState<MobilePreviewDisplay>(
    persistedState?.mobilePreviewDisplay ?? 'raster'
  );
  const [enablePreview, setEnablePreview] = useState(persistedState?.enablePreview ?? true);
  const [searchQuery, setSearchQuery] = useState(persistedState?.searchQuery ?? '');
  const [showAllGlyphs, setShowAllGlyphs] = useState(persistedState?.showAllGlyphs ?? false);
  const [statusFilter, setStatusFilter] = useState<GridFittingStatusFilter>(
    persistedState?.statusFilter ?? 'all'
  );
  const [scriptFilter, setScriptFilter] = useState<GridFittingScriptFilter>(
    persistedState?.scriptFilter ?? 'all'
  );
  const [activeTab, setActiveTab] = useState<GridFittingTab>('preview');

  const [config, setConfig] = useState<GridFittingConfig>(
    persistedState?.config ?? DEFAULT_GRID_CONFIG
  );

  // Sync persisted state to host
  useEffect(() => {
    if (!onPersistedStateChange) return;
    onPersistedStateChange({
      selectedPpem,
      renderingMode,
      showStemOverlay,
      mobilePreviewDisplay,
      enablePreview,
      searchQuery,
      showAllGlyphs,
      statusFilter,
      scriptFilter,
      config,
    });
  }, [
    onPersistedStateChange,
    selectedPpem,
    renderingMode,
    showStemOverlay,
    mobilePreviewDisplay,
    enablePreview,
    searchQuery,
    showAllGlyphs,
    statusFilter,
    scriptFilter,
    config,
  ]);

  const [selectedUnicode, setSelectedUnicode] = useState<number>(() => {
    if (initialSelectedUnicode !== undefined && project.glyphs[initialSelectedUnicode]) {
      return initialSelectedUnicode;
    }
    const unicodes = Object.keys(project.glyphs).map(Number);
    return unicodes.length > 0 ? unicodes[0] : (initialSelectedUnicode ?? 0x3042);
  });
  const [selectedIvsKey, setSelectedIvsKey] = useState<string | null>(null);
  const wasOpenRef = useRef(false);

  // Sync selectedUnicode / selectedIvsKey to active canvas glyph on open and existing items
  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      if (initialSelectedUnicode !== undefined && project.glyphs[initialSelectedUnicode]) {
        setSelectedUnicode(initialSelectedUnicode);
        setSelectedIvsKey(null);
        return;
      }
    }
    if (selectedIvsKey && !project.ivsVariants?.[selectedIvsKey]) {
      setSelectedIvsKey(null);
    }
    const unicodes = Object.keys(project.glyphs).map(Number);
    if (unicodes.length > 0 && !project.glyphs[selectedUnicode]) {
      setSelectedUnicode(unicodes[0]);
    }
  }, [isOpen, initialSelectedUnicode, project.glyphs, project.ivsVariants, selectedUnicode, selectedIvsKey]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const upm = project.metadata.unitsPerEm || 1000;

  const selectedIvsVariant: IvsGlyphVariant | null = useMemo(
    () => (selectedIvsKey && project.ivsVariants?.[selectedIvsKey]) || null,
    [selectedIvsKey, project.ivsVariants]
  );

  const currentGlyph: GlyphData = useMemo(() => {
    if (selectedIvsVariant?.glyph) {
      return selectedIvsVariant.glyph;
    }
    return (
      project.glyphs[selectedUnicode] || {
        unicode: selectedUnicode,
        char: String.fromCodePoint(selectedUnicode),
        name: `uni${selectedUnicode.toString(16).toUpperCase().padStart(4, '0')}`,
        advanceWidth: upm,
        lsb: 50,
        contours: [],
      }
    );
  }, [selectedIvsVariant, project.glyphs, selectedUnicode, upm]);

  // Resolve contours for vector + pixel-only glyphs so preview & stem detection never blank out
  const currentDisplayContours = useMemo(
    () =>
      resolveGlyphContoursForTools(
        currentGlyph,
        project.metadata,
        project.pixelFontSettings
      ),
    [currentGlyph, project.metadata, project.pixelFontSettings]
  );

  const fittedGlyph = useMemo(() => {
    const baseForFit =
      currentGlyph.contours && currentGlyph.contours.length > 0
        ? currentGlyph
        : { ...currentGlyph, contours: currentDisplayContours };
    if (!enablePreview) return baseForFit;
    return applyGridFittingToGlyph(baseForFit, selectedPpem, upm, config, project.metadata);
  }, [currentGlyph, currentDisplayContours, selectedPpem, upm, config, enablePreview, project.metadata]);

  const detectedStems = useMemo(() => {
    return detectGlyphStems(
      enablePreview ? fittedGlyph.contours : currentDisplayContours,
      selectedPpem,
      upm
    );
  }, [currentDisplayContours, fittedGlyph.contours, selectedPpem, upm, enablePreview]);

  const allGlyphs = useMemo(() => Object.values(project.glyphs), [project.glyphs]);
  const allIvsEntries = useMemo(
    () => Object.entries(project.ivsVariants || {}) as Array<[string, IvsGlyphVariant]>,
    [project.ivsVariants]
  );
  const totalGlyphCount = allGlyphs.length;

  const { lockedCount, pixelOnlyCount } = useMemo(() => {
    let locked = 0;
    let pixel = 0;
    for (const g of allGlyphs) {
      if (!g) continue;
      if (g.locked) locked++;
      if (isPixelOnlyGlyph(g)) pixel++;
    }
    for (const [, variant] of allIvsEntries) {
      if (!variant?.glyph) continue;
      if (variant.glyph.locked) locked++;
      if (isPixelOnlyGlyph(variant.glyph)) pixel++;
    }
    return { lockedCount: locked, pixelOnlyCount: pixel };
  }, [allGlyphs, allIvsEntries]);

  const statusFilteredGlyphs = useMemo(() => {
    return allGlyphs.filter((g) => {
      if (!g) return false;
      if (!matchesScriptFilter(g.unicode, scriptFilter)) return false;
      if (statusFilter === 'all') return true;
      if (statusFilter === 'modified') return Boolean(g.modified);
      if (statusFilter === 'pixelOnly') return isPixelOnlyGlyph(g);
      return !g.modified && Array.isArray(g.contours) && g.contours.length > 0;
    });
  }, [allGlyphs, statusFilter, scriptFilter]);

  const ivsList = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const qHex = q.replace(/^u\+/i, '');
    return allIvsEntries.filter(([key, variant]) => {
      if (!variant?.glyph) return false;
      if (!matchesScriptFilter(variant.baseUnicode, scriptFilter)) return false;
      if (statusFilter === 'modified' && !variant.glyph.modified) return false;
      if (statusFilter === 'pixelOnly' && !isPixelOnlyGlyph(variant.glyph)) return false;
      if (
        statusFilter === 'unmodified' &&
        (variant.glyph.modified || !variant.glyph.contours || variant.glyph.contours.length === 0)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        variant.glyph.char.toLowerCase().includes(q) ||
        key.toLowerCase().includes(q) ||
        `u+${variant.baseUnicode.toString(16)}`.includes(q) ||
        variant.baseUnicode.toString(16).toLowerCase().includes(qHex)
      );
    });
  }, [allIvsEntries, scriptFilter, statusFilter, searchQuery]);

  const glyphList = useMemo(() => {
    if (!searchQuery.trim()) {
      return showAllGlyphs ? statusFilteredGlyphs : statusFilteredGlyphs.slice(0, 80);
    }

    const q = searchQuery.toLowerCase().trim();
    const qHex = q.replace(/^u\+/i, '');
    return statusFilteredGlyphs.filter((g: GlyphData) => {
      return (
        g.char.toLowerCase().includes(q) ||
        g.name.toLowerCase().includes(q) ||
        `u+${g.unicode.toString(16)}`.includes(q) ||
        g.unicode.toString(16).toLowerCase().includes(qHex)
      );
    });
  }, [statusFilteredGlyphs, searchQuery, showAllGlyphs]);

  // Render raster pixel simulation canvas
  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const contoursToRender = enablePreview ? fittedGlyph.contours : currentDisplayContours;
    renderRasterPreviewToCanvas(
      canvas,
      contoursToRender,
      selectedPpem,
      upm,
      renderingMode,
      isLight
    );
  }, [
    isOpen,
    activeTab,
    mobilePreviewDisplay,
    fittedGlyph.contours,
    currentDisplayContours,
    selectedPpem,
    upm,
    renderingMode,
    enablePreview,
    isLight,
  ]);

  const handleApplyToCurrentGlyph = useCallback(() => {
    if (selectedIvsKey && selectedIvsVariant) {
      const ivsGlyph = selectedIvsVariant.glyph;
      if (ivsGlyph.locked) {
        onShowToast(
          `「${ivsGlyph.char}」(IVS) は編集ロックされているため整列できません。ロックを解除してから実行してください`,
          'warning'
        );
        return;
      }
      if (!ivsGlyph.contours || ivsGlyph.contours.length === 0) {
        const hasPixel = isPixelOnlyGlyph(ivsGlyph);
        onShowToast(
          hasPixel
            ? `「${ivsGlyph.char}」(IVS) はピクセルグリフのため、ベジェ輪郭のグリッド整列は不要です`
            : `「${ivsGlyph.char}」(IVS) には整列する輪郭パスがありません`,
          hasPixel ? 'info' : 'warning'
        );
        return;
      }
      const updated = applyGridFittingToGlyph(ivsGlyph, selectedPpem, upm, config, project.metadata);
      if (commitAtomicBatch) {
        commitAtomicBatch([], [selectedIvsKey], { label: 'grid-fitting-ivs' });
      } else {
        commitBatchHistory?.([], [selectedIvsKey]);
      }
      const now = Date.now();
      setProject((prev) => {
        const existing = prev.ivsVariants?.[selectedIvsKey];
        if (!existing) return prev;
        return {
          ...prev,
          ivsVariants: {
            ...prev.ivsVariants,
            [selectedIvsKey]: {
              ...existing,
              glyph: updated,
              updatedAt: now,
            },
          },
          updatedAt: now,
        };
      });
      onMetricsChanged?.('palt');
      onShowToast(
        `「${ivsGlyph.char}」(IVS) のステムを ${selectedPpem}px グリッドに最適化整列しました`,
        'success'
      );
      return;
    }

    if (currentGlyph.locked) {
      onShowToast(
        `「${currentGlyph.char}」は編集ロックされているため整列できません。ロックを解除してから実行してください`,
        'warning'
      );
      return;
    }
    if (!currentGlyph.contours || currentGlyph.contours.length === 0) {
      const hasPixel = isPixelOnlyGlyph(currentGlyph);
      onShowToast(
        hasPixel
          ? `「${currentGlyph.char}」はピクセルグリフのため、ベジェ輪郭のグリッド整列は不要です`
          : `「${currentGlyph.char}」には整列する輪郭パスがありません`,
        hasPixel ? 'info' : 'warning'
      );
      return;
    }
    const updated = applyGridFittingToGlyph(currentGlyph, selectedPpem, upm, config, project.metadata);
    commitHistory?.(selectedUnicode);
    setProject((prev) => ({
      ...prev,
      glyphs: {
        ...prev.glyphs,
        [selectedUnicode]: updated,
      },
      updatedAt: Date.now(),
    }));
    onMetricsChanged?.('palt');
    onShowToast(
      `「${currentGlyph.char}」のステムを ${selectedPpem}px グリッドに最適化整列しました`,
      'success'
    );
  }, [
    selectedIvsKey,
    selectedIvsVariant,
    currentGlyph,
    selectedPpem,
    upm,
    config,
    project.metadata,
    setProject,
    selectedUnicode,
    commitHistory,
    commitBatchHistory,
    commitAtomicBatch,
    onShowToast,
    onMetricsChanged,
  ]);

  const handleBatchApplyHinting = useCallback(() => {
    let updatedCount = 0;
    let skippedLockedCount = 0;
    let skippedPixelCount = 0;
    const glyphPatch: Record<number, GlyphData> = {};
    const updatedUnicodes: number[] = [];

    for (const uniStr of Object.keys(project.glyphs)) {
      const uni = Number(uniStr);
      if (!matchesScriptFilter(uni, scriptFilter)) continue;
      const original = project.glyphs[uni];
      if (!original) continue;
      if (original.locked) {
        skippedLockedCount++;
        continue;
      }
      if (original.contours && original.contours.length > 0) {
        glyphPatch[uni] = applyGridFittingToGlyph(original, selectedPpem, upm, config, project.metadata);
        updatedUnicodes.push(uni);
        updatedCount++;
      } else if (isPixelOnlyGlyph(original)) {
        skippedPixelCount++;
      }
    }

    const updatedIvsKeys: string[] = [];
    const ivsPatch: Record<string, IvsGlyphVariant> = {};
    if (project.ivsVariants) {
      const now = Date.now();
      for (const [ivsKey, variant] of Object.entries(project.ivsVariants)) {
        if (!variant?.glyph || !matchesScriptFilter(variant.baseUnicode, scriptFilter)) continue;
        if (variant.glyph.locked) {
          skippedLockedCount++;
          continue;
        }
        if (variant.glyph.contours && variant.glyph.contours.length > 0) {
          ivsPatch[ivsKey] = {
            ...variant,
            glyph: applyGridFittingToGlyph(variant.glyph, selectedPpem, upm, config, project.metadata),
            updatedAt: now,
          };
          updatedIvsKeys.push(ivsKey);
          updatedCount++;
        } else if (isPixelOnlyGlyph(variant.glyph)) {
          skippedPixelCount++;
        }
      }
    }

    if (updatedCount === 0) {
      onShowToast(
        skippedLockedCount > 0
          ? `対象となる未ロックの輪郭グリフがありません（ロック中 ${skippedLockedCount} 文字をスキップ）`
          : skippedPixelCount > 0
            ? `ピクセル専用文字 (${skippedPixelCount}文字) はグリッド整列の対象外です`
            : '整列可能な輪郭を持つ文字がありません',
        'warning'
      );
      return;
    }

    if (commitAtomicBatch) {
      commitAtomicBatch(
        updatedUnicodes,
        updatedIvsKeys.length > 0 ? updatedIvsKeys : undefined,
        { label: 'grid-fitting-batch' }
      );
    } else if (commitBatchHistory) {
      commitBatchHistory(updatedUnicodes, updatedIvsKeys.length > 0 ? updatedIvsKeys : undefined);
    } else {
      for (const uni of updatedUnicodes) {
        commitHistory?.(uni);
      }
    }

    setProject((prev) => ({
      ...prev,
      glyphs: { ...prev.glyphs, ...glyphPatch },
      ...(updatedIvsKeys.length > 0
        ? { ivsVariants: { ...(prev.ivsVariants || {}), ...ivsPatch } }
        : {}),
      updatedAt: Date.now(),
    }));
    onMetricsChanged?.('palt');

    const skippedNotes: string[] = [];
    if (skippedLockedCount > 0) {
      skippedNotes.push(`ロック中の ${skippedLockedCount} 文字は保護のため除外`);
    }
    if (skippedPixelCount > 0) {
      skippedNotes.push(`ドット ${skippedPixelCount} 文字は維持`);
    }
    const skippedNote = skippedNotes.length > 0 ? `（${skippedNotes.join(' / ')}）` : '';
    const ivsNote = updatedIvsKeys.length > 0 ? `（うちIVS ${updatedIvsKeys.length}件）` : '';
    onShowToast(
      `全 ${updatedCount} 文字${ivsNote}のステムを ${selectedPpem}px グリッドに最適化整列しました${skippedNote}`,
      'success'
    );
  }, [
    project.glyphs,
    project.ivsVariants,
    project.metadata,
    scriptFilter,
    selectedPpem,
    upm,
    config,
    setProject,
    commitAtomicBatch,
    commitBatchHistory,
    commitHistory,
    onShowToast,
    onMetricsChanged,
  ]);

  const applyPreset = useCallback(
    (presetType: GridFittingPresetType) => {
      if (presetType === 'retro') {
        setConfig({
          snapStrength: 1.0,
          snapTolerance: 1.0,
          minStemWidthPx: 1.0,
          snapVertical: true,
          snapHorizontal: true,
          snapMetrics: true,
          adjustHandles: true,
        });
        setRenderingMode('mono');
        onShowToast('「レトロゲーム・ドット風」プリセットを適用しました', 'info');
      } else if (presetType === 'web_ui') {
        setConfig({
          snapStrength: 0.85,
          snapTolerance: 0.9,
          minStemWidthPx: 1.0,
          snapVertical: true,
          snapHorizontal: true,
          snapMetrics: true,
          adjustHandles: true,
        });
        setRenderingMode('grayscale');
        onShowToast('「Webフォント・小画面最適化」プリセットを適用しました', 'info');
      } else {
        setConfig({
          snapStrength: 0.5,
          snapTolerance: 0.6,
          minStemWidthPx: 0,
          snapVertical: true,
          snapHorizontal: true,
          snapMetrics: false,
          adjustHandles: true,
        });
        setRenderingMode('grayscale');
        onShowToast('「高解像度・ソフト整列」プリセットを適用しました', 'info');
      }
    },
    [onShowToast]
  );

  const resolvedHintSettings = useMemo(
    () => resolveHintSettingsForProject(project),
    [project]
  );

  const updateHintSettings = useCallback(
    (patch: Partial<HintSettingsConfig>) => {
      commitProjectHistory?.();
      setProject((prev) => {
        const upm =
          prev.metadata.unitsPerEm && prev.metadata.unitsPerEm > 0
            ? prev.metadata.unitsPerEm
            : DEFAULT_UPM;
        const prevFeatures =
          prev.openTypeFeatures ||
          buildDefaultOpenTypeFeaturesConfig(
            upm,
            resolveBaselineY(prev.metadata.ascender, upm)
          );
        const prevHints = prevFeatures.hintSettings || {
          psAutoHint: false,
          ttHint: false,
        };
        return {
          ...prev,
          openTypeFeatures: {
            ...prevFeatures,
            hintSettings: {
              ...prevHints,
              ...patch,
            },
          },
          updatedAt: Date.now(),
        };
      });
    },
    [setProject, commitProjectHistory]
  );

  const handleAutoAnalyzeHints = useCallback(() => {
    const analyzed = analyzeProjectHinting(project);
    updateHintSettings({
      blueValues: analyzed.blueValues,
      otherBlues: analyzed.otherBlues,
      blueScale: analyzed.blueScale,
      blueShift: analyzed.blueShift,
      blueFuzz: analyzed.blueFuzz,
      stdHW: analyzed.stdHW,
      stdVW: analyzed.stdVW,
      stemSnapH: analyzed.stemSnapH,
      stemSnapV: analyzed.stemSnapV,
      cvtStems: analyzed.cvtStems,
      gaspTable: project.openTypeFeatures?.hintSettings?.gaspTable?.length
        ? project.openTypeFeatures.hintSettings.gaspTable
        : analyzed.gaspTable,
    });
    onShowToast(
      `${analyzed.glyphStemCount}文字からステム幅 (StdHW: ${analyzed.stdHW}, StdVW: ${analyzed.stdVW}) と BlueValues を自動解析しました`,
      'success'
    );
  }, [project, updateHintSettings, onShowToast]);

  return {
    targetSizes: TARGET_PPEM_SIZES,
    selectedPpem,
    setSelectedPpem,
    renderingMode,
    setRenderingMode,
    showStemOverlay,
    setShowStemOverlay,
    hoveredStemId,
    setHoveredStemId,
    mobilePreviewDisplay,
    setMobilePreviewDisplay,
    config,
    setConfig,
    enablePreview,
    setEnablePreview,
    selectedUnicode,
    setSelectedUnicode: (u: number) => {
      setSelectedIvsKey(null);
      setSelectedUnicode(u);
    },
    selectedIvsKey,
    setSelectedIvsKey,
    searchQuery,
    setSearchQuery,
    showAllGlyphs,
    setShowAllGlyphs,
    statusFilter,
    setStatusFilter,
    scriptFilter,
    setScriptFilter,
    totalGlyphCount,
    filteredTotalCount: statusFilteredGlyphs.length,
    lockedCount,
    pixelOnlyCount,
    activeTab,
    setActiveTab,
    canvasRef,
    upm,
    currentGlyph,
    fittedGlyph,
    detectedStems,
    glyphList,
    ivsList,
    handleApplyToCurrentGlyph,
    handleBatchApplyHinting,
    applyPreset,
    rawHintSettings: project.openTypeFeatures?.hintSettings,
    resolvedHintSettings,
    updateHintSettings,
    handleAutoAnalyzeHints,
  };
}
