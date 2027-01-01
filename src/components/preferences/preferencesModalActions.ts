import React from 'react';
import {
  CustomInputProfileConfig,
  ShortcutActionId,
  ShortcutPresetId,
  ToolbarPosition,
  UserPreferences,
} from '../../types';
import { downloadBlob } from '../../utils/download';
import { MAX_SETTINGS_JSON_FILE_BYTES } from '../../utils/jsonSafety';
import {
  INPUT_PROFILE_CONFIGS,
  SHORTCUT_PRESET_MAPS,
  applyPortableLocalSettings,
  buildPreferencesExportBundle,
  findShortcutConflict,
  formatShortcutComboText,
  keyboardEventToCombo,
  parsePreferencesImportBundle,
} from '../../utils/userPreferences';
import { STORAGE_KEYS } from '../../utils/storageKeys';
import { requestConfirm } from '../modals/ConfirmDialog';

type ToastFn = (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
type UpdatePreferencesFn = (
  patch: Partial<UserPreferences> | ((prev: UserPreferences) => UserPreferences)
) => void;

export function selectShortcutPresetAction(params: {
  presetId: ShortcutPresetId;
  setShortcutConflictMsg: (msg: string | null) => void;
  setCapturingActionId: (id: ShortcutActionId | null) => void;
  updatePreferences: UpdatePreferencesFn;
  onShowToast?: ToastFn;
}) {
  const { presetId, setShortcutConflictMsg, setCapturingActionId, updatePreferences, onShowToast } = params;
  setShortcutConflictMsg(null);
  setCapturingActionId(null);
  if (presetId === 'custom') {
    updatePreferences({ shortcutPreset: 'custom' });
    return;
  }
  updatePreferences({
    shortcutPreset: presetId,
    customShortcuts: { ...SHORTCUT_PRESET_MAPS[presetId] },
  });
  const label =
    presetId === 'illustrator'
      ? 'Illustrator風'
      : presetId === 'clipstudio'
      ? 'CLIP STUDIO風'
      : 'FontCreator標準';
  onShowToast?.(`ショートカットを「${label}」に設定しました`, 'success');
}

export function captureShortcutKeyDownAction(params: {
  e: React.KeyboardEvent;
  actionId: ShortcutActionId;
  preferences: UserPreferences;
  setCapturingActionId: (id: ShortcutActionId | null) => void;
  setShortcutConflictMsg: (msg: string | null) => void;
  updatePreferences: UpdatePreferencesFn;
}) {
  const { e, actionId, preferences, setCapturingActionId, setShortcutConflictMsg, updatePreferences } = params;
  if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
  if (e.key === 'Tab') {
    // Preserve keyboard navigation instead of capturing Tab as a shortcut.
    setCapturingActionId(null);
    setShortcutConflictMsg(null);
    return;
  }
  e.preventDefault();
  e.stopPropagation();
  if (e.key === 'Escape') {
    setCapturingActionId(null);
    setShortcutConflictMsg(null);
    return;
  }
  if (/^F([1-9]|1[0-2])$/.test(e.key) || e.key === 'CapsLock' || e.key === 'NumLock' || e.key === 'ScrollLock') {
    setShortcutConflictMsg('ファンクションキーやロックキーは割り当てられません');
    return;
  }
  const combo = keyboardEventToCombo(e.nativeEvent);
  if (!combo) return;

  if (['ctrl+r', 'ctrl+w', 'ctrl+t', 'ctrl+n', 'ctrl+q', 'ctrl+shift+r'].includes(combo)) {
    setShortcutConflictMsg(
      `「${formatShortcutComboText(combo)}」はブラウザ操作用のため割り当てられません`
    );
    return;
  }

  const conflict = findShortcutConflict(preferences, combo, actionId);
  if (conflict) {
    setShortcutConflictMsg(
      `「${formatShortcutComboText(combo)}」はすでに「${conflict.label}」に割り当てられています`
    );
    return;
  }

  setShortcutConflictMsg(null);
  setCapturingActionId(null);
  updatePreferences((prev) => ({
    ...prev,
    shortcutPreset: 'custom',
    customShortcuts: {
      ...prev.customShortcuts,
      [actionId]: combo,
    },
  }));
}

export function addCharSetAction(params: {
  e: React.FormEvent;
  newSetName: string;
  newSetChars: string;
  addCustomCharSet: (name: string, chars: string) => void;
  setNewSetName: (name: string) => void;
  setNewSetChars: (chars: string) => void;
  onShowToast?: ToastFn;
}) {
  const { e, newSetName, newSetChars, addCustomCharSet, setNewSetName, setNewSetChars, onShowToast } = params;
  e.preventDefault();
  const trimmedName = newSetName.trim();
  const cleanedChars = Array.from(new Set([...newSetChars.replace(/\s+/g, '')])).join('');
  if (!trimmedName || !cleanedChars) {
    onShowToast?.('セット名と収録文字を入力してください', 'warning');
    return;
  }
  addCustomCharSet(trimmedName, cleanedChars);
  setNewSetName('');
  setNewSetChars('');
  onShowToast?.(`マイ文字セット「${trimmedName}」(${[...cleanedChars].length}字) を追加しました`, 'success');
}

export function saveEditCharSetAction(params: {
  id: string;
  editSetName: string;
  editSetChars: string;
  updateCustomCharSet: (id: string, name: string, chars: string) => void;
  setEditingSetId: (id: string | null) => void;
  onShowToast?: ToastFn;
}) {
  const { id, editSetName, editSetChars, updateCustomCharSet, setEditingSetId, onShowToast } = params;
  const trimmedName = editSetName.trim();
  const cleanedChars = Array.from(new Set([...editSetChars.replace(/\s+/g, '')])).join('');
  if (!trimmedName || !cleanedChars) {
    onShowToast?.('セット名と収録文字を入力してください', 'warning');
    return;
  }
  updateCustomCharSet(id, trimmedName, cleanedChars);
  setEditingSetId(null);
  onShowToast?.(`マイ文字セット「${trimmedName}」を更新しました`, 'success');
}

export function exportPreferencesJsonAction(preferences: UserPreferences, onShowToast?: ToastFn) {
  const bundle = buildPreferencesExportBundle(preferences);
  const json = JSON.stringify(bundle, null, 2);
  // downloadBlob appends the anchor and revokes the URL after a
  // 60,000 ms delay (same pattern as src/utils/font/io.ts); revoking
  // synchronously here used to risk the download being dropped.
  downloadBlob(
    new Blob([json], { type: 'application/json' }),
    `fontcreator-preferences-${new Date().toISOString().slice(0, 10)}.json`
  );
  onShowToast?.('カスタマイズ設定をJSONファイルに書き出しました', 'success');
}

export async function importPreferencesFileAction(params: {
  e: React.ChangeEvent<HTMLInputElement>;
  updatePreferences: UpdatePreferencesFn;
  dispatchLocalPrefsChanged: (keys?: string[]) => void;
  onChangeToolbarPosition?: (pos: ToolbarPosition) => void;
  onApplyInputDeviceProfile?: (config: CustomInputProfileConfig) => void;
  onShowToast?: ToastFn;
}) {
  const {
    e,
    updatePreferences,
    dispatchLocalPrefsChanged,
    onChangeToolbarPosition,
    onApplyInputDeviceProfile,
    onShowToast,
  } = params;
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  if (file.size > MAX_SETTINGS_JSON_FILE_BYTES) {
    onShowToast?.('設定ファイルのサイズが大きすぎます（上限 5MB）。', 'error');
    return;
  }
  try {
    const text = await file.text();
    const { preferences: importedPrefs, localSettings } = parsePreferencesImportBundle(text);
    const ok = await requestConfirm(
      `設定ファイルを読み込み、現在のカスタマイズ設定（マイ文字セット ${importedPrefs.customCharSets.length}件・バッチ定型 ${importedPrefs.batchPresets.length}件・ローカルUI設定を含む）を上書きしますか？`
    );
    if (!ok) return;
    updatePreferences(importedPrefs);
    applyPortableLocalSettings(localSettings);
    dispatchLocalPrefsChanged();
    if (localSettings[STORAGE_KEYS.TOOLBAR_POSITION.primary]) {
      const pos = localSettings[STORAGE_KEYS.TOOLBAR_POSITION.primary];
      if (pos === 'top' || pos === 'bottom' || pos === 'left' || pos === 'right') {
        onChangeToolbarPosition?.(pos);
      }
    }
    if (onApplyInputDeviceProfile) {
      if (importedPrefs.inputProfile === 'custom') {
        onApplyInputDeviceProfile(importedPrefs.customInputProfile);
      } else {
        const matchedProfile = INPUT_PROFILE_CONFIGS.find(
          (c) => c.id === importedPrefs.inputProfile
        );
        if (matchedProfile) {
          onApplyInputDeviceProfile(matchedProfile);
        }
      }
    }
    onShowToast?.('設定ファイルを読み込み、テーマ・配置・表示設定を反映しました', 'success');
  } catch (err) {
    const msg = err instanceof Error ? err.message : '設定ファイルの読み込みに失敗しました';
    onShowToast?.(msg, 'error');
  }
}

export async function resetPreferencesOnlyAction(params: {
  resetPreferences: () => void;
  setCapturingActionId: (id: ShortcutActionId | null) => void;
  setShortcutConflictMsg: (msg: string | null) => void;
  onShowToast?: ToastFn;
}) {
  const { resetPreferences, setCapturingActionId, setShortcutConflictMsg, onShowToast } = params;
  const ok = await requestConfirm(
    '環境設定（UI表示量・操作・ショートカット・キャンバス表示・マイ文字セット等）を初期値に戻しますか？（テーマ・方眼設定・サイドバー幅・ブラシの直近値は保持されます）'
  );
  if (!ok) return;
  resetPreferences();
  setCapturingActionId(null);
  setShortcutConflictMsg(null);
  onShowToast?.('環境設定を初期値に戻しました', 'info');
}

export async function resetEverythingAction(params: {
  resetAllSettings: () => void;
  onChangeToolbarPosition?: (pos: ToolbarPosition) => void;
  setCapturingActionId: (id: ShortcutActionId | null) => void;
  setShortcutConflictMsg: (msg: string | null) => void;
  onShowToast?: ToastFn;
}) {
  const { resetAllSettings, onChangeToolbarPosition, setCapturingActionId, setShortcutConflictMsg, onShowToast } = params;
  const ok = await requestConfirm(
    '環境設定に加えて、テーマ・ツールバー配置・方眼グリッド・サイドバー幅・ペン/ブラシ/消しゴム・書き出し既定値・カスタムガイドラインをすべて初期状態に戻しますか？（作成したフォントプロジェクト自体は消えません）'
  );
  if (!ok) return;
  resetAllSettings();
  onChangeToolbarPosition?.('top');
  setCapturingActionId(null);
  setShortcutConflictMsg(null);
  onShowToast?.('すべてのローカル設定を初期状態に戻しました', 'info');
}
