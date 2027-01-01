import type React from 'react';
import { UserPenPreset } from '../../types';
import {
  saveUserPenPresets,
  validateImportedPenPresets,
  makeUniquePresetName,
  clampBrushWidth,
} from '../../utils/presetData';
import { downloadBlob } from '../../utils/download';
import { parseJsonSafe } from '../../utils/jsonSafety';
import {
  MAX_PEN_PRESET_IMPORT_BYTES,
  clearPenCanvasLocalStorage,
  createCleanDefaultPreset,
  isBuiltInPreset,
} from './penPresetsHelpers';

export interface PenPresetActionContext {
  presets: UserPenPreset[];
  workingPreset: UserPenPreset;
  activePenPreset?: UserPenPreset | null;
  isExistingCustomPreset: boolean;
  isDefaultPreset: boolean;
  onUpdatePresets: (next: UserPenPreset[]) => void;
  onApplyPreset: (preset: UserPenPreset) => void;
  onChangePressureCurve?: (curve: NonNullable<UserPenPreset['pressureCurve']>) => void;
  onClearActivePenPreset?: () => void;
  onResetCanvasPrefs?: () => void;
  onClose: () => void;
  setWorkingPreset: React.Dispatch<React.SetStateAction<UserPenPreset>>;
  setRenameInput: React.Dispatch<React.SetStateAction<string>>;
  setIsRenaming: React.Dispatch<React.SetStateAction<boolean>>;
  showToast: (msg: string) => void;
}

export function overwritePresetAction(ctx: PenPresetActionContext): void {
  if (!ctx.isExistingCustomPreset) return;
  const clampedWidth = clampBrushWidth(ctx.workingPreset.brushWidth);
  const trimmedName = ctx.workingPreset.name.trim();
  const existing = ctx.presets.find((p) => p.id === ctx.workingPreset.id);
  if (!existing) return;
  const updatedPreset: UserPenPreset = {
    ...ctx.workingPreset,
    name: trimmedName || existing.name,
    brushWidth: clampedWidth,
    isCustom: true,
  };
  const next = ctx.presets.map((p) =>
    p.id === updatedPreset.id ? updatedPreset : p
  );
  if (!saveUserPenPresets(next)) {
    ctx.showToast('プリセットの保存に失敗しました');
    return;
  }
  ctx.onUpdatePresets(next);
  ctx.onApplyPreset(updatedPreset);
  ctx.setWorkingPreset(updatedPreset);
  ctx.setRenameInput(updatedPreset.name);
  if (updatedPreset.pressureCurve) {
    ctx.onChangePressureCurve?.(updatedPreset.pressureCurve);
  }
  ctx.showToast(`「${updatedPreset.name}」の設定を上書き保存しました`);
}

export function saveAsNewPresetAction(ctx: PenPresetActionContext): void {
  const uniqueName = makeUniquePresetName(
    ctx.workingPreset.name.trim() || `カスタムペン ${ctx.presets.length + 1}`,
    new Set(ctx.presets.map((p) => p.name))
  );
  const newP: UserPenPreset = {
    ...ctx.workingPreset,
    id: `preset-custom-${Date.now()}`,
    name: uniqueName,
    brushWidth: clampBrushWidth(ctx.workingPreset.brushWidth),
    isCustom: true,
    createdAt: Date.now(),
  };
  const next = [newP, ...ctx.presets];
  if (!saveUserPenPresets(next)) {
    ctx.showToast('プリセットの保存に失敗しました');
    return;
  }
  ctx.onUpdatePresets(next);
  ctx.onApplyPreset(newP);
  if (newP.pressureCurve) {
    ctx.onChangePressureCurve?.(newP.pressureCurve);
  }
  ctx.setWorkingPreset(newP);
  ctx.setRenameInput(uniqueName);
  ctx.showToast(`「${uniqueName}」を新規プリセットとして保存し、作図ペンとして適用しました`);
}

export function applyCurrentAndCloseAction(ctx: PenPresetActionContext): void {
  const applied: UserPenPreset = {
    ...ctx.workingPreset,
    brushWidth: clampBrushWidth(ctx.workingPreset.brushWidth),
  };
  ctx.onApplyPreset(applied);
  // The pressure curve is applied only here, not while editing in the
  // modal, so closing without applying leaves the app curve unchanged.
  if (applied.pressureCurve) {
    ctx.onChangePressureCurve?.(applied.pressureCurve);
  }
  ctx.showToast(`「${ctx.workingPreset.name}」を作字ペンとして適用しました`);
  ctx.onClose();
}

export function selectPresetAction(
  p: UserPenPreset,
  ctx: Pick<PenPresetActionContext, 'setWorkingPreset' | 'setRenameInput' | 'showToast'>
): void {
  const base = createCleanDefaultPreset();
  ctx.setWorkingPreset({
    ...base,
    ...p,
    name: p.name || base.name,
    isCustom: !isBuiltInPreset(p) && p.isCustom === true,
    brushWidth: clampBrushWidth(p.brushWidth),
    pressureCurve: p.pressureCurve || base.pressureCurve,
  });
  ctx.setRenameInput(p.name || base.name);
  ctx.showToast(`「${p.name}」をロードしました`);
}

export function confirmDeletePresetAction(
  target: UserPenPreset,
  ctx: Pick<
    PenPresetActionContext,
    | 'presets'
    | 'activePenPreset'
    | 'workingPreset'
    | 'onUpdatePresets'
    | 'onClearActivePenPreset'
    | 'setWorkingPreset'
    | 'setRenameInput'
    | 'showToast'
  >
): void {
  const next = ctx.presets.filter((p) => p.id !== target.id);
  if (!saveUserPenPresets(next)) {
    ctx.showToast('プリセットの削除を保存できませんでした');
    return;
  }
  ctx.onUpdatePresets(next);
  if (ctx.activePenPreset && ctx.activePenPreset.id === target.id) {
    ctx.onClearActivePenPreset?.();
  }
  if (ctx.workingPreset.id === target.id) {
    const base = createCleanDefaultPreset();
    const fallback = next[0] ? { ...base, ...next[0], brushWidth: clampBrushWidth(next[0].brushWidth) } : base;
    ctx.setWorkingPreset(fallback);
    ctx.setRenameInput(fallback.name);
  }
  ctx.showToast('プリセットを削除しました');
}

export function duplicatePresetAction(
  p: UserPenPreset,
  ctx: Pick<PenPresetActionContext, 'presets' | 'onUpdatePresets' | 'showToast'>
): void {
  const uniqueName = makeUniquePresetName(
    `${p.name} (コピー)`,
    new Set(ctx.presets.map((preset) => preset.name))
  );
  const dup: UserPenPreset = {
    ...p,
    id: `preset-copy-${Date.now()}`,
    name: uniqueName,
    isCustom: true,
    createdAt: Date.now(),
  };
  const next = [dup, ...ctx.presets];
  if (!saveUserPenPresets(next)) {
    ctx.showToast('プリセットの保存に失敗しました');
    return;
  }
  ctx.onUpdatePresets(next);
  ctx.showToast(`「${uniqueName}」を複製しました`);
}

export function exportPresetsAction(
  presets: UserPenPreset[],
  showToast: (msg: string) => void
): void {
  downloadBlob(
    new Blob([JSON.stringify(presets, null, 2)], { type: 'application/json' }),
    `font_pen_presets_${Date.now()}.json`
  );
  showToast('プリセットをJSONファイルとして保存しました');
}

export function importPresetsAction(
  e: React.ChangeEvent<HTMLInputElement>,
  ctx: Pick<PenPresetActionContext, 'presets' | 'onUpdatePresets' | 'showToast'>
): void {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  if (file.size > MAX_PEN_PRESET_IMPORT_BYTES) {
    ctx.showToast('ファイルサイズが大きすぎます（最大 10MB まで）');
    return;
  }
  const reader = new FileReader();
  reader.onerror = () => {
    ctx.showToast('JSONファイルの読み込みに失敗しました');
  };
  reader.onload = (event) => {
    try {
      const parsed = parseJsonSafe(event.target?.result as string);
      if (!Array.isArray(parsed)) {
        ctx.showToast('JSONファイルの形式が正しくありません。プリセットの配列が必要です');
        return;
      }
      const { valid, invalidCount, remappedCount } = validateImportedPenPresets(
        parsed,
        new Set(ctx.presets.map((p) => p.id))
      );
      if (valid.length === 0) {
        ctx.showToast('読み込めるプリセットがありませんでした');
        return;
      }
      const next = [...valid, ...ctx.presets];
      if (!saveUserPenPresets(next)) {
        ctx.showToast('プリセットの保存に失敗しました');
        return;
      }
      ctx.onUpdatePresets(next);
      const notes: string[] = [];
      if (invalidCount > 0) notes.push(`${invalidCount} 個の不正な要素を除外しました`);
      if (remappedCount > 0) notes.push(`${remappedCount} 個の重複する id を振り直しました`);
      ctx.showToast(
        `${valid.length} 個のプリセットを読み込みました${notes.length > 0 ? ` (${notes.join('、')})` : ''}`
      );
    } catch {
      ctx.showToast('JSONファイルの読み込みに失敗しました');
    }
  };
  reader.readAsText(file);
}

export function applyRenameAction(
  rawName: string,
  ctx: Pick<
    PenPresetActionContext,
    | 'isDefaultPreset'
    | 'workingPreset'
    | 'presets'
    | 'activePenPreset'
    | 'setWorkingPreset'
    | 'setIsRenaming'
    | 'onUpdatePresets'
    | 'onApplyPreset'
    | 'showToast'
  >
): void {
  if (ctx.isDefaultPreset) {
    ctx.showToast('既定プリセットの名前は変更できません');
    ctx.setIsRenaming(false);
    return;
  }
  const uniqueName = makeUniquePresetName(
    rawName.trim() || ctx.workingPreset.name,
    new Set(ctx.presets.map((p) => p.name)),
    ctx.workingPreset.id,
    ctx.presets
  );
  const renamed = { ...ctx.workingPreset, name: uniqueName };
  ctx.setWorkingPreset(renamed);
  ctx.setIsRenaming(false);

  let nextPresets = ctx.presets;
  const inPresets = ctx.presets.some((p) => p.id === ctx.workingPreset.id);
  if (inPresets) {
    nextPresets = ctx.presets.map((p) => (p.id === ctx.workingPreset.id ? { ...p, name: uniqueName } : p));
    if (!saveUserPenPresets(nextPresets)) {
      ctx.showToast('プリセット名の保存に失敗しました');
      return;
    }
    ctx.onUpdatePresets(nextPresets);
  }

  if (ctx.activePenPreset && ctx.activePenPreset.id === ctx.workingPreset.id) {
    const updated = inPresets ? nextPresets.find((p) => p.id === ctx.workingPreset.id) || renamed : renamed;
    ctx.onApplyPreset(updated);
  }
}

export function resetToDefaultsAction(
  ctx: Pick<
    PenPresetActionContext,
    'onResetCanvasPrefs' | 'setWorkingPreset' | 'setRenameInput' | 'onApplyPreset' | 'onChangePressureCurve' | 'showToast'
  >
): void {
  clearPenCanvasLocalStorage();
  ctx.onResetCanvasPrefs?.();
  const cleanDefault = createCleanDefaultPreset();
  ctx.setWorkingPreset(cleanDefault);
  ctx.setRenameInput(cleanDefault.name);
  ctx.onApplyPreset(cleanDefault);
  if (cleanDefault.pressureCurve) {
    ctx.onChangePressureCurve?.(cleanDefault.pressureCurve);
  }
  ctx.showToast('ペン設定を完全な初期状態（標準筆）にリセットしました');
}
