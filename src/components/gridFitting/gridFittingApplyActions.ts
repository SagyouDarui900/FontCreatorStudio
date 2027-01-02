import React from 'react';
import { FontProject, GlyphData, IvsGlyphVariant } from '../../types';
import {
  GridFittingConfig,
  GridFittingPresetType,
  GridFittingScriptFilter,
  RenderingMode,
} from './types';
import { applyGridFittingToGlyph } from './gridFittingEngine';
import { isPixelOnlyGlyph } from '../../utils/glyphCompletion';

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

type ToastFn = (msg: string, type?: 'success' | 'info' | 'warning' | 'error') => void;

export interface ApplyToCurrentGlyphParams {
  selectedIvsKey: string | null;
  selectedIvsVariant: IvsGlyphVariant | null;
  currentGlyph: GlyphData;
  selectedUnicode: number;
  selectedPpem: number;
  upm: number;
  config: GridFittingConfig;
  metadata: FontProject['metadata'];
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  commitHistory?: (targetUnicode?: number) => void;
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  onShowToast: ToastFn;
  onMetricsChanged?: (reason: string) => void;
}

export function executeApplyToCurrentGlyph({
  selectedIvsKey,
  selectedIvsVariant,
  currentGlyph,
  selectedUnicode,
  selectedPpem,
  upm,
  config,
  metadata,
  setProject,
  commitHistory,
  commitBatchHistory,
  commitAtomicBatch,
  onShowToast,
  onMetricsChanged,
}: ApplyToCurrentGlyphParams): void {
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
    const updated = applyGridFittingToGlyph(ivsGlyph, selectedPpem, upm, config, metadata);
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
  const updated = applyGridFittingToGlyph(currentGlyph, selectedPpem, upm, config, metadata);
  if (commitAtomicBatch) {
    commitAtomicBatch([selectedUnicode], undefined, { label: 'grid-fitting-single' });
  } else {
    commitHistory?.(selectedUnicode);
  }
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
}

export interface BatchApplyHintingParams {
  glyphs: FontProject['glyphs'];
  ivsVariants: FontProject['ivsVariants'];
  metadata: FontProject['metadata'];
  scriptFilter: GridFittingScriptFilter;
  selectedPpem: number;
  upm: number;
  config: GridFittingConfig;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  commitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  commitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  commitHistory?: (targetUnicode?: number) => void;
  onShowToast: ToastFn;
  onMetricsChanged?: (reason: string) => void;
}

export function executeBatchApplyHinting({
  glyphs,
  ivsVariants,
  metadata,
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
}: BatchApplyHintingParams): void {
  let updatedCount = 0;
  let skippedLockedCount = 0;
  let skippedPixelCount = 0;
  const glyphPatch: Record<number, GlyphData> = {};
  const updatedUnicodes: number[] = [];

  for (const uniStr of Object.keys(glyphs)) {
    const uni = Number(uniStr);
    if (!matchesScriptFilter(uni, scriptFilter)) continue;
    const original = glyphs[uni];
    if (!original) continue;
    if (original.locked) {
      skippedLockedCount++;
      continue;
    }
    if (original.contours && original.contours.length > 0) {
      glyphPatch[uni] = applyGridFittingToGlyph(original, selectedPpem, upm, config, metadata);
      updatedUnicodes.push(uni);
      updatedCount++;
    } else if (isPixelOnlyGlyph(original)) {
      skippedPixelCount++;
    }
  }

  const updatedIvsKeys: string[] = [];
  const ivsPatch: Record<string, IvsGlyphVariant> = {};
  if (ivsVariants) {
    const now = Date.now();
    for (const [ivsKey, variant] of Object.entries(ivsVariants)) {
      if (!variant?.glyph || !matchesScriptFilter(variant.baseUnicode, scriptFilter)) continue;
      if (variant.glyph.locked) {
        skippedLockedCount++;
        continue;
      }
      if (variant.glyph.contours && variant.glyph.contours.length > 0) {
        ivsPatch[ivsKey] = {
          ...variant,
          glyph: applyGridFittingToGlyph(variant.glyph, selectedPpem, upm, config, metadata),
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
}

export function getGridFittingPresetConfig(presetType: GridFittingPresetType): {
  config: GridFittingConfig;
  renderingMode: RenderingMode;
  message: string;
} {
  if (presetType === 'retro') {
    return {
      config: {
        snapStrength: 1.0,
        snapTolerance: 1.0,
        minStemWidthPx: 1.0,
        snapVertical: true,
        snapHorizontal: true,
        snapMetrics: true,
        adjustHandles: true,
      },
      renderingMode: 'mono',
      message: '「レトロゲーム・ドット風」プリセットを適用しました',
    };
  }
  if (presetType === 'web_ui') {
    return {
      config: {
        snapStrength: 0.85,
        snapTolerance: 0.9,
        minStemWidthPx: 1.0,
        snapVertical: true,
        snapHorizontal: true,
        snapMetrics: true,
        adjustHandles: true,
      },
      renderingMode: 'grayscale',
      message: '「Webフォント・小画面最適化」プリセットを適用しました',
    };
  }
  return {
    config: {
      snapStrength: 0.5,
      snapTolerance: 0.6,
      minStemWidthPx: 0,
      snapVertical: true,
      snapHorizontal: true,
      snapMetrics: false,
      adjustHandles: true,
    },
    renderingMode: 'grayscale',
    message: '「高解像度・ソフト整列」プリセットを適用しました',
  };
}
