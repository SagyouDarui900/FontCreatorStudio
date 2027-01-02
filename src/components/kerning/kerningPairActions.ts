import type { FontProject } from '../../types';
import type { KerningScanCandidate } from '../../utils/autoKerningScanner';
import { isGlyphCompleted } from '../../utils/glyphCompletion';
import { parseKerningPairKey } from '../../utils/font/validation';
import {
  codePairKey,
  disableCustomKerningPairs,
  syncCustomKerningPairAmounts,
} from '../../utils/kerningPairs';
import { computeAutoKernAllPairs } from './kerningBatchActions';
import {
  findPairKeyInMap,
  formatKerningPairKey,
  formatPairKeyDisplay,
  stripMatchingKerningPairKeys,
} from './kerningModalHelpers';

type NotifyFn = (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void;

export interface UpdateKerningPairValueOptions {
  val: number;
  project: FontProject;
  pairGlyphs: {
    leftCode: number | null;
    rightCode: number | null;
    leftChar: string;
    rightChar: string;
    leftDrawable: boolean;
    rightDrawable: boolean;
  };
  matchedRegisteredKey: string | null;
  selectedPairKey: string;
  hasCommittedSliderHistory: boolean;
  commitKerningHistory: () => void;
  updateProject: (updater: (prev: FontProject) => FontProject) => void;
  setSelectedPairKey: (key: string) => void;
  onMetricsChanged?: (reason: string) => void;
  notify: NotifyFn;
}

export function updateKerningPairValueAction({
  val,
  project,
  pairGlyphs,
  matchedRegisteredKey,
  selectedPairKey,
  hasCommittedSliderHistory,
  commitKerningHistory,
  updateProject,
  setSelectedPairKey,
  onMetricsChanged,
  notify,
}: UpdateKerningPairValueOptions): void {
  const leftCode = pairGlyphs.leftCode;
  const rightCode = pairGlyphs.rightCode;
  if (
    !leftCode ||
    !rightCode ||
    !project.glyphs[leftCode] ||
    !project.glyphs[rightCode] ||
    !pairGlyphs.leftDrawable ||
    !pairGlyphs.rightDrawable
  ) {
    notify('対象の文字がまだ作図されていないため、カーニングを追加できません', 'warning');
    return;
  }
  const targetKey =
    matchedRegisteredKey || formatKerningPairKey(pairGlyphs.leftChar, pairGlyphs.rightChar);
  if (!hasCommittedSliderHistory) {
    commitKerningHistory();
  }
  updateProject((prev) => {
    const next = { ...(prev.kerning || {}) };
    stripMatchingKerningPairKeys(next, leftCode, rightCode);
    next[targetKey] = val;
    const nextCustomPairs = syncCustomKerningPairAmounts(
      prev.openTypeFeatures?.customKerningPairs,
      new Map([[codePairKey(leftCode, rightCode), val]])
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
  if (targetKey !== selectedPairKey) {
    setSelectedPairKey(targetKey);
  }
  onMetricsChanged?.('kerning');
}

export interface AddCustomKerningPairOptions {
  customLeft: string;
  customRight: string;
  customValue: number;
  project: FontProject;
  kerningPairs: Record<string, number>;
  commitKerningHistory: () => void;
  updateProject: (updater: (prev: FontProject) => FontProject) => void;
  setSelectedPairKey: (key: string) => void;
  setCustomLeft: (val: string) => void;
  setCustomRight: (val: string) => void;
  onMetricsChanged?: (reason: string) => void;
  notify: NotifyFn;
}

export function addCustomKerningPairAction({
  customLeft,
  customRight,
  customValue,
  project,
  kerningPairs,
  commitKerningHistory,
  updateProject,
  setSelectedPairKey,
  setCustomLeft,
  setCustomRight,
  onMetricsChanged,
  notify,
}: AddCustomKerningPairOptions): void {
  const leftChar = Array.from(customLeft.trim())[0];
  const rightChar = Array.from(customRight.trim())[0];
  if (!leftChar || !rightChar) {
    notify('左文字と右文字の両方を入力してください', 'warning');
    return;
  }
  const leftCode = leftChar.codePointAt(0);
  const rightCode = rightChar.codePointAt(0);
  if (
    !leftCode ||
    !rightCode ||
    !isGlyphCompleted(project.glyphs[leftCode]) ||
    !isGlyphCompleted(project.glyphs[rightCode])
  ) {
    notify('対象の文字がまだ作図されていないため、ペアを追加できません', 'warning');
    return;
  }
  const safeVal = Number.isFinite(customValue) ? Math.round(customValue) : 0;
  const existingKey = findPairKeyInMap(kerningPairs, leftCode, rightCode);
  const pairKey = existingKey || formatKerningPairKey(leftChar, rightChar);
  commitKerningHistory();
  updateProject((prev) => {
    const next = { ...(prev.kerning || {}) };
    stripMatchingKerningPairKeys(next, leftCode, rightCode);
    next[pairKey] = safeVal;
    const nextCustomPairs = syncCustomKerningPairAmounts(
      prev.openTypeFeatures?.customKerningPairs,
      new Map([[codePairKey(leftCode, rightCode), safeVal]])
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
  setSelectedPairKey(pairKey);
  setCustomLeft('');
  setCustomRight('');
  notify(`ペア「${leftChar} ${rightChar}」(${safeVal}) を追加しました`, 'success');
}

export interface RemoveKerningPairOptions {
  key: string;
  isCustomOnly?: boolean;
  classKerningByCodePair: Map<string, number>;
  commitKerningHistory: () => void;
  updateProject: (updater: (prev: FontProject) => FontProject) => void;
  onMetricsChanged?: (reason: string) => void;
  notify: NotifyFn;
}

export function removeKerningPairAction({
  key,
  isCustomOnly,
  classKerningByCodePair,
  commitKerningHistory,
  updateProject,
  onMetricsChanged,
  notify,
}: RemoveKerningPairOptions): void {
  const { left, right } = parseKerningPairKey(key);
  commitKerningHistory();
  updateProject((prev) => {
    const next = { ...(prev.kerning || {}) };
    if (!isCustomOnly) {
      if (left !== null && right !== null) {
        stripMatchingKerningPairKeys(next, left, right);
      }
      delete next[key];
    }
    const nextCustomPairs =
      left && right && prev.openTypeFeatures?.customKerningPairs
        ? disableCustomKerningPairs(
            prev.openTypeFeatures.customKerningPairs,
            new Set([codePairKey(left, right)])
          )
        : undefined;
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
  const fallbackClassVal =
    left && right ? classKerningByCodePair.get(codePairKey(left, right)) : undefined;
  const classFallbackNote =
    fallbackClassVal !== undefined
      ? `（クラスルール値 ${fallbackClassVal > 0 ? `+${fallbackClassVal}` : fallbackClassVal} が再び適用されます）`
      : '';
  notify(
    isCustomOnly
      ? `カスタムペア「${formatPairKeyDisplay(key)}」を無効化しました${classFallbackNote}`
      : `ペア「${formatPairKeyDisplay(key)}」のカーニング設定を解除しました${classFallbackNote}`,
    fallbackClassVal !== undefined ? 'warning' : 'info'
  );
}

export interface RunAutoKernAllPairsOptions {
  project: FontProject;
  autoKernTargetGap: number;
  autoKernMinDelta: number;
  autoKernOverwrite: boolean;
  upm: number;
  pixelOptions: {
    ascender?: number;
    descender?: number;
    pixelFontSettings?: FontProject['pixelFontSettings'];
  };
  customKerningAmountByCodePair: Map<string, number>;
  classKerningByCodePair: Map<string, number>;
  commitKerningHistory: () => void;
  updateProject: (updater: (prev: FontProject) => FontProject) => void;
  onMetricsChanged?: (reason: string) => void;
  notify: NotifyFn;
}

export function runAutoKernAllPairsAction({
  project,
  autoKernTargetGap,
  autoKernMinDelta,
  autoKernOverwrite,
  upm,
  pixelOptions,
  customKerningAmountByCodePair,
  classKerningByCodePair,
  commitKerningHistory,
  updateProject,
  onMetricsChanged,
  notify,
}: RunAutoKernAllPairsOptions): void {
  const result = computeAutoKernAllPairs({
    project,
    autoKernTargetGap,
    autoKernMinDelta,
    autoKernOverwrite,
    upm,
    pixelOptions,
    customKerningAmountByCodePair,
    classKerningByCodePair,
  });

  if (result.status === 'insufficient_glyphs') {
    notify('オートカーニングを実行するには最低2文字以上の作図が必要です', 'warning');
    return;
  }

  if (result.status === 'no_changes') {
    notify(
      result.skippedExistingCount > 0
        ? `未登録ペアに大きな光学的ズレは見つかりませんでした（調整済み ${result.skippedExistingCount}件は保持）`
        : '作図済み文字の中で大きな光学的ズレは検出されませんでした',
      'info'
    );
    return;
  }

  commitKerningHistory();
  updateProject((prev) => {
    const next = { ...(prev.kerning || {}) };
    for (const removedKey of result.removedAliasKeys || []) {
      delete next[removedKey];
    }
    Object.assign(next, result.kerningPatch);
    const nextCustomPairs = syncCustomKerningPairAmounts(
      prev.openTypeFeatures?.customKerningPairs,
      result.writtenValues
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
    result.skippedExistingCount > 0
      ? `自動カーニング: ${result.autoKernedCount} ペアを計算しました（調整済み ${result.skippedExistingCount}件は保持）`
      : `自動カーニング: ${result.autoKernedCount} ペアのカーニング値を光学計算しました！`,
    'success'
  );
}

export interface ApplySelectedScanCandidatesOptions {
  filteredScanCandidates: KerningScanCandidate[];
  scanSelectedKeys: Set<string>;
  commitKerningHistory: () => void;
  updateProject: (updater: (prev: FontProject) => FontProject) => void;
  onMetricsChanged?: (reason: string) => void;
  notify: NotifyFn;
}

export function applySelectedScanCandidatesAction({
  filteredScanCandidates,
  scanSelectedKeys,
  commitKerningHistory,
  updateProject,
  onMetricsChanged,
  notify,
}: ApplySelectedScanCandidatesOptions): void {
  const chosen = filteredScanCandidates.filter((c) => scanSelectedKeys.has(c.pairKey));
  if (chosen.length === 0) {
    notify('登録するペアにチェックを入れてください', 'warning');
    return;
  }
  commitKerningHistory();
  updateProject((prev) => {
    const next = { ...(prev.kerning || {}) };
    const writtenValues = new Map<string, number>();
    for (const cand of chosen) {
      stripMatchingKerningPairKeys(next, cand.leftCode, cand.rightCode);
      next[cand.pairKey] = cand.suggestedKern;
      writtenValues.set(codePairKey(cand.leftCode, cand.rightCode), cand.suggestedKern);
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
  notify(`スキャン候補 ${chosen.length} ペアをカーニング登録しました`, 'success');
}
