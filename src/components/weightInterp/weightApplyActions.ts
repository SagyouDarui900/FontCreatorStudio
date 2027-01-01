import React from 'react';
import { FontProject, GlyphData, IvsGlyphVariant, PathContour } from '../../types';
import {
  adjustContoursWeight,
  getContoursBoundingBox,
} from '../../utils/path';
import { isPixelOnlyGlyph } from '../../utils/glyphCompletion';
import { cloneContours } from '../../utils/customParts';
import { createLocalSnapshot } from '../../utils/storageManager';
import {
  WEIGHT_PRESETS,
  WeightScope,
  estimateWeightClassFromDelta,
} from './weightPresets';

export {
  executeExportVariableFontPrototype,
  executeExportMultiAxisVariableFont,
} from './weightVariableExportActions';
export {
  executeAutoAlignMasterB,
  executeApplyMasterInterp,
} from './weightMasterInterpActions';

export type WeightToastFn = (
  text: string,
  type?: 'info' | 'success' | 'warning' | 'error'
) => void;

export interface PendingNewWeightProject {
  styleName: string;
  usWeightClass: number;
  projectName: string;
}

export function buildNewWeightProjectDraft(
  project: FontProject,
  weightDelta: number
): PendingNewWeightProject {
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
  return {
    styleName: newStyleName,
    usWeightClass: newWeightClass,
    projectName: newProjectName,
  };
}

export function executeApplyWeightToProject(params: {
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  weightDelta: number;
  scaledWeightDelta: number;
  scope: WeightScope;
  upm: number;
  adjustAdvanceWidth: boolean;
  targetGlyphs: GlyphData[];
  targetIvsVariants: Array<[string, IvsGlyphVariant]>;
  lockedTargetCount: number;
  resolveGlyphContours: (g?: GlyphData | null) => PathContour[];
  onCommitHistory?: (targetUnicode?: number) => void;
  onCommitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
  onCommitProjectHistory?: () => void;
  onCommitAtomicBatch?: (
    targetUnicodes: number[],
    targetIvsKeys?: string[],
    options?: { includeProject?: boolean; label?: string }
  ) => void;
  onMetricsChanged?: (reason: string) => void;
  onShowToast?: WeightToastFn;
  onClose: () => void;
}): void {
  const {
    project,
    setProject,
    weightDelta,
    scaledWeightDelta,
    scope,
    upm,
    adjustAdvanceWidth,
    targetGlyphs,
    targetIvsVariants,
    lockedTargetCount,
    resolveGlyphContours,
    onCommitHistory,
    onCommitBatchHistory,
    onCommitProjectHistory,
    onCommitAtomicBatch,
    onMetricsChanged,
    onShowToast,
    onClose,
  } = params;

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
}

export function executeConfirmNewWeightProject(params: {
  pendingNewProject: PendingNewWeightProject | null;
  setPendingNewProject: React.Dispatch<React.SetStateAction<PendingNewWeightProject | null>>;
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  weightDelta: number;
  scaledWeightDelta: number;
  upm: number;
  adjustAdvanceWidth: boolean;
  includePixelGlyphs: boolean;
  resolveGlyphContours: (g?: GlyphData | null) => PathContour[];
  onShowToast?: WeightToastFn;
  onClose: () => void;
}): void {
  const {
    pendingNewProject,
    setPendingNewProject,
    project,
    setProject,
    weightDelta,
    scaledWeightDelta,
    upm,
    adjustAdvanceWidth,
    includePixelGlyphs,
    resolveGlyphContours,
    onShowToast,
    onClose,
  } = params;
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
}
