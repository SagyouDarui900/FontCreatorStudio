import React from 'react';
import { FontProject, GlyphData, IvsGlyphVariant, PathContour } from '../../types';
import {
  adjustContoursWeight,
  getContoursBoundingBox,
  alignContoursToReference,
} from '../../utils/path';
import {
  compileVariableFontPrototype,
  compileMultiAxisVariableFont,
  MultiAxisConfigItem,
  formatFontCompileError,
  sanitizeFontFilenamePart,
} from '../../utils/font';
import { isPixelOnlyGlyph } from '../../utils/glyphCompletion';
import { cloneContours } from '../../utils/customParts';
import { createLocalSnapshot } from '../../utils/storageManager';
import { downloadBlob } from '../../utils/download';
import {
  WorkerCancelledError,
  isWebWorkerSupported,
  runFontWorkerTask,
} from '../../workers/fontWorkerClient';
import {
  WEIGHT_PRESETS,
  WeightScope,
  estimateWeightClassFromDelta,
} from './weightPresets';
import type { ExternalMasterSlot } from './MultiAxisVariableTab';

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

export function executeAutoAlignMasterB(params: {
  glyphAContours: PathContour[];
  glyphBContours: PathContour[];
  masterAUnicode: number;
  masterBUnicode: number;
  glyphB?: GlyphData;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  onCommitHistory?: (targetUnicode?: number) => void;
  onShowToast?: WeightToastFn;
}): void {
  const {
    glyphAContours,
    glyphBContours,
    masterAUnicode,
    masterBUnicode,
    glyphB,
    setProject,
    onCommitHistory,
    onShowToast,
  } = params;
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

export async function executeExportVariableFontPrototype(params: {
  project: FontProject;
  weightDelta: number;
  isExportingVariableFont: boolean;
  isExportingMultiVf: boolean;
  vfAbortControllerRef: React.MutableRefObject<AbortController | null>;
  setIsExportingVariableFont: React.Dispatch<React.SetStateAction<boolean>>;
  onShowToast?: WeightToastFn;
}): Promise<void> {
  const {
    project,
    weightDelta,
    isExportingVariableFont,
    isExportingMultiVf,
    vfAbortControllerRef,
    setIsExportingVariableFont,
    onShowToast,
  } = params;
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
}

export async function executeExportMultiAxisVariableFont(params: {
  project: FontProject;
  varFontAxes: MultiAxisConfigItem[];
  varMasterProjects: Partial<Record<ExternalMasterSlot, FontProject>>;
  isExportingMultiVf: boolean;
  isExportingVariableFont: boolean;
  vfAbortControllerRef: React.MutableRefObject<AbortController | null>;
  setIsExportingMultiVf: React.Dispatch<React.SetStateAction<boolean>>;
  onShowToast?: WeightToastFn;
}): Promise<void> {
  const {
    project,
    varFontAxes,
    varMasterProjects,
    isExportingMultiVf,
    isExportingVariableFont,
    vfAbortControllerRef,
    setIsExportingMultiVf,
    onShowToast,
  } = params;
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
}

export function executeApplyMasterInterp(params: {
  project: FontProject;
  setProject: React.Dispatch<React.SetStateAction<FontProject>>;
  selectedUnicode: number;
  selectedGlyph: GlyphData | null;
  activeIvsKey?: string | null;
  activeIvsVariant: IvsGlyphVariant | null;
  masterAUnicode: number;
  masterBUnicode: number;
  masterInterpContours: PathContour[];
  interpFactor: number;
  glyphA?: GlyphData;
  glyphB?: GlyphData;
  upm: number;
  onCommitHistory?: (targetUnicode?: number) => void;
  onCommitBatchHistory?: (targetUnicodes: number[], targetIvsKeys?: string[]) => void;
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
    selectedUnicode,
    selectedGlyph,
    activeIvsKey,
    activeIvsVariant,
    masterAUnicode,
    masterBUnicode,
    masterInterpContours,
    interpFactor,
    glyphA,
    glyphB,
    upm,
    onCommitHistory,
    onCommitBatchHistory,
    onCommitAtomicBatch,
    onMetricsChanged,
    onShowToast,
    onClose,
  } = params;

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
}
