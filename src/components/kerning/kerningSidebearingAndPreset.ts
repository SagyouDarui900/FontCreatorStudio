import type { FontProject } from '../../types';
import {
  KERNING_PRESET_GROUPS,
  batchAdjustIvsSidebearings,
  batchAdjustSidebearings,
  type SidebearingBatchOptions,
  type SidebearingChangeDetail,
} from '../../utils/metricsHelper';
import { isGlyphCompleted } from '../../utils/glyphCompletion';
import { codePairKey, syncCustomKerningPairAmounts } from '../../utils/kerningPairs';
import { formatKerningPairKey, stripMatchingKerningPairKeys } from './kerningModalHelpers';

type NotifyFn = (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;

export interface ApplyKerningPresetGroupOptions {
  group: (typeof KERNING_PRESET_GROUPS)[0];
  project: FontProject;
  emScale: number;
  commitKerningHistory: () => void;
  updateProject: (updater: (prev: FontProject) => FontProject) => void;
  onMetricsChanged?: (source: 'kerning' | 'palt') => void;
  notify: NotifyFn;
}

/**
 * Apply a kerning preset group for pairs whose glyphs are both completed.
 */
export function applyKerningPresetGroupAction({
  group,
  project,
  emScale,
  commitKerningHistory,
  updateProject,
  onMetricsChanged,
  notify,
}: ApplyKerningPresetGroupOptions): void {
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
      const defaultKey = formatKerningPairKey(p.left, p.right);
      const value = Math.round(p.defaultVal * emScale);
      const leftCode = p.left.codePointAt(0);
      const rightCode = p.right.codePointAt(0);
      const canonicalKey =
        leftCode && rightCode
          ? stripMatchingKerningPairKeys(next, leftCode, rightCode) || defaultKey
          : defaultKey;
      next[canonicalKey] = value;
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
}

export interface RunSidebearingBatchActionOptions {
  project: FontProject;
  batchOpts: SidebearingBatchOptions;
  includeIvsInSidebearings: boolean;
  ivsVariantCount: number;
  commitAtomicBatch?: (
    unicodes: number[],
    ivsKeys?: string[],
    meta?: { label?: string }
  ) => void;
  commitBatchHistory?: (unicodes: number[], ivsKeys?: string[]) => void;
  commitHistory?: (unicode: number) => void;
  updateProject: (updater: (prev: FontProject) => FontProject) => void;
  setSbLastSummary: (details: SidebearingChangeDetail[]) => void;
  onMetricsChanged?: (source: 'kerning' | 'palt') => void;
  notify: NotifyFn;
}

/**
 * Run batch sidebearing / advanceWidth adjustments across base glyphs and optional IVS variants.
 */
export function runSidebearingBatchAction({
  project,
  batchOpts,
  includeIvsInSidebearings,
  ivsVariantCount,
  commitAtomicBatch,
  commitBatchHistory,
  commitHistory,
  updateProject,
  setSbLastSummary,
  onMetricsChanged,
  notify,
}: RunSidebearingBatchActionOptions): void {
  const { updatedGlyphs, modifiedCount, lockedSkippedCount, pixelOnlyModifiedCount, changedDetails } =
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
    } else if (
      (batchOpts.mode === 'offset-lsb' || batchOpts.mode === 'offset-rsb') &&
      batchOpts.offsetDelta === 0
    ) {
      notify('オフセットシフト値が 0 U のため、変更がありません', 'info');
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

  const glyphPatch: Record<number, FontProject['glyphs'][number]> = {};
  for (const u of changedUnicodes) {
    if (updatedGlyphs[u]) glyphPatch[u] = updatedGlyphs[u];
  }
  const ivsPatch: NonNullable<FontProject['ivsVariants']> = {};
  for (const ivsKey of ivsRes.changedIvsKeys) {
    const v = ivsRes.updatedIvsVariants[ivsKey];
    if (v) ivsPatch[ivsKey] = v;
  }

  updateProject((prev) => ({
    ...prev,
    glyphs: { ...prev.glyphs, ...glyphPatch },
    ...(ivsRes.changedIvsKeys.length > 0
      ? { ivsVariants: { ...(prev.ivsVariants || {}), ...ivsPatch } }
      : {}),
    updatedAt: Date.now(),
  }));
  setSbLastSummary([...changedDetails, ...ivsRes.changedDetails]);
  onMetricsChanged?.('palt');

  const ivsNote = ivsRes.modifiedCount > 0 ? `（うちIVS異体字 ${ivsRes.modifiedCount}件）` : '';
  const lockedNote = totalLockedSkipped > 0 ? `（ロック保護 ${totalLockedSkipped}件除外）` : '';
  const pixelNote =
    pixelOnlyModifiedCount > 0
      ? `（ドット専用 ${pixelOnlyModifiedCount}件は送り幅/LSB値のみ更新）`
      : '';
  notify(
    `${totalModified} 文字の余白・送り幅を一括調整しました！${ivsNote}${lockedNote}${pixelNote}`,
    'success'
  );
}
