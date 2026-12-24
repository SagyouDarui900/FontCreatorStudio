import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Sliders,
  Keyboard,
  Eye,
  FolderKanban,
  HardDrive,
} from 'lucide-react';
import {
  CustomInputProfileConfig,
  InputDeviceProfile,
  ShortcutActionId,
  ShortcutPresetId,
  ToolbarPosition,
} from '../types';
import { downloadBlob } from '../utils/download';
import { MAX_SETTINGS_JSON_FILE_BYTES } from '../utils/jsonSafety';
import { ThemeClasses, ThemeMode, getThemeClasses, isLightTheme } from '../utils/theme';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import {
  DEFAULT_TOOL_ORDER,
  INPUT_PROFILE_CONFIGS,
  SHORTCUT_ACTION_META,
  SHORTCUT_PRESET_MAPS,
  applyPortableLocalSettings,
  buildPreferencesExportBundle,
  findShortcutConflict,
  formatShortcutComboText,
  getAnchorColorPalette,
  keyboardEventToCombo,
  parsePreferencesImportBundle,
} from '../utils/userPreferences';
import { ModalShell } from './modals/ModalShell';
import { ModalFooter } from './modals/ModalFooter';
import { useIsTopModal } from './modals/ModalStackFrame';
import { requestConfirm } from './modals/ConfirmDialog';
import {
  STORAGE_KEYS,
  getStorageItem,
  setBooleanStorageItem,
  setStorageItem,
} from '../utils/storageKeys';
import { LayoutPrefsTab } from './preferences/LayoutPrefsTab';
import { InputPrefsTab } from './preferences/InputPrefsTab';
import { CanvasPrefsTab } from './preferences/CanvasPrefsTab';
import { WorkflowPrefsTab } from './preferences/WorkflowPrefsTab';
import { BackupPrefsTab } from './preferences/BackupPrefsTab';

export type PreferencesTabId = 'layout' | 'input' | 'canvas' | 'workflow' | 'backup';

export interface PreferencesModalProps {
  isOpen: boolean;
  onClose: () => void;
  theme: ThemeMode;
  /**
   * Resolved values from useTheme, passed through AppModalsHost. When
   * provided, the modal does not resolve the raw theme itself, which
   * would run window.matchMedia on every render while the theme is
   * 'system'. The fallbacks keep direct callers working.
   */
  isLight?: boolean;
  themeClasses?: ThemeClasses;
  onChangeTheme?: (mode: ThemeMode) => void;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  initialTab?: PreferencesTabId;
  toolbarPosition?: ToolbarPosition;
  onChangeToolbarPosition?: (pos: ToolbarPosition) => void;
  showSubToolbar?: boolean;
  onToggleSubToolbar?: () => void;
  onApplyInputDeviceProfile?: (config: CustomInputProfileConfig) => void;
  onOpenShortcutsModal?: () => void;
}

const PREF_TABS: { id: PreferencesTabId; label: string; icon: React.ReactNode }[] = [
  { id: 'layout', label: '画面・配置', icon: <Sliders className="w-3.5 h-3.5 shrink-0" /> },
  { id: 'input', label: '操作・キー', icon: <Keyboard className="w-3.5 h-3.5 shrink-0" /> },
  { id: 'canvas', label: 'キャンバス表示', icon: <Eye className="w-3.5 h-3.5 shrink-0" /> },
  { id: 'workflow', label: 'マイセット・定型', icon: <FolderKanban className="w-3.5 h-3.5 shrink-0" /> },
  { id: 'backup', label: '保存・復元', icon: <HardDrive className="w-3.5 h-3.5 shrink-0" /> },
];

const DEFAULT_SIDEBAR_WIDTH = 264;
const DEFAULT_RADICALS_WIDTH = 320;

function readStoredWidth(keyDef: typeof STORAGE_KEYS.SIDEBAR_WIDTH | typeof STORAGE_KEYS.RADICALS_WIDTH, min: number, max: number, fallback: number): number {
  const raw = getStorageItem(keyDef);
  const parsed = raw ? Number(raw) : NaN;
  if (Number.isFinite(parsed)) {
    return Math.max(min, Math.min(max, Math.round(parsed)));
  }
  return fallback;
}

export const PreferencesModal: React.FC<PreferencesModalProps> = ({
  isOpen,
  onClose,
  theme,
  isLight: propIsLight,
  themeClasses: propThemeClasses,
  onChangeTheme,
  onShowToast,
  initialTab = 'layout',
  toolbarPosition = 'top',
  onChangeToolbarPosition,
  showSubToolbar = true,
  onToggleSubToolbar,
  onApplyInputDeviceProfile,
  onOpenShortcutsModal,
}) => {
  const {
    preferences,
    updatePreferences,
    resetPreferences,
    resetAllSettings,
    addCustomCharSet,
    updateCustomCharSet,
    deleteCustomCharSet,
    deleteBatchPreset,
  } = useUserPreferences();

  const [activeTab, setActiveTab] = useState<PreferencesTabId>(initialTab);
  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);
  const [capturingActionId, setCapturingActionId] = useState<ShortcutActionId | null>(null);
  const [shortcutConflictMsg, setShortcutConflictMsg] = useState<string | null>(null);
  const [shortcutCategory, setShortcutCategory] = useState<'all' | 'tools' | 'edit' | 'drawing' | 'view' | 'nav'>('all');
  const [showShapeVisibilityPanel, setShowShapeVisibilityPanel] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const isTopModal = useIsTopModal();

  useEffect(() => {
    if (!isOpen) setIsFullscreen(false);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !isTopModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented || e.repeat) return;
      if (capturingActionId !== null) return;
      const target = document.activeElement as HTMLElement | null;
      const tag = target?.tagName.toLowerCase();
      const isInput =
        tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(target?.isContentEditable);
      if (e.key === 'Escape' && isFullscreen) {
        e.preventDefault();
        e.stopPropagation();
        setIsFullscreen(false);
      } else if (
        (e.key === 'f' || e.key === 'F') &&
        !isInput &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        e.preventDefault();
        setIsFullscreen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', handleKeyDown, { capture: true });
  }, [isOpen, isTopModal, isFullscreen, capturingActionId]);

  const [sidebarWidthDraft, setSidebarWidthDraft] = useState<number>(() =>
    readStoredWidth(STORAGE_KEYS.SIDEBAR_WIDTH, 220, 800, DEFAULT_SIDEBAR_WIDTH)
  );
  const [radicalsWidthDraft, setRadicalsWidthDraft] = useState<number>(() =>
    readStoredWidth(STORAGE_KEYS.RADICALS_WIDTH, 260, 760, DEFAULT_RADICALS_WIDTH)
  );

  // Cause 8: the custom accent color picker and the UI font-size slider
  // fire input events continuously while dragged. Committing each event
  // through updatePreferences would sanitize (~50 fields), save to
  // localStorage, and re-render every useUserPreferences subscriber per
  // event — plus restyle documentElement per font-size event. Keep the
  // in-progress value in local draft state and commit once, when the
  // interaction ends (picker close / slider release).
  const [accentColorDraft, setAccentColorDraft] = useState<string>(preferences.customAccentColor);
  const accentColorDraftRef = useRef<string>(accentColorDraft);
  const [fontSizeDraft, setFontSizeDraft] = useState<number>(preferences.uiFontSizePx);
  const accentInputRef = useRef<HTMLInputElement | null>(null);

  const commitAccentColor = useCallback(
    (value: string) => {
      accentColorDraftRef.current = value;
      setAccentColorDraft(value);
      if (value !== preferences.customAccentColor) {
        updatePreferences({ customAccentColor: value });
      }
    },
    [preferences.customAccentColor, updatePreferences]
  );
  const commitAccentColorRef = useRef(commitAccentColor);
  commitAccentColorRef.current = commitAccentColor;

  const commitFontSize = useCallback(
    (value: number) => {
      setFontSizeDraft(value);
      if (value !== preferences.uiFontSizePx) {
        updatePreferences({ uiFontSizePx: value });
      }
    },
    [preferences.uiFontSizePx, updatePreferences]
  );

  // Keep the drafts in sync with the committed values when the modal
  // opens or the committed value changes elsewhere (e.g. reset). While
  // dragging, only the draft changes, so this never resets an
  // in-progress value.
  useEffect(() => {
    setAccentColorDraft(preferences.customAccentColor);
    setFontSizeDraft(preferences.uiFontSizePx);
  }, [isOpen, preferences.customAccentColor, preferences.uiFontSizePx]);

  // The native 'change' event of a color input fires when the picker
  // closes; React's onChange fires on every input event while picking,
  // so it only updates the draft. Listen for the native close event to
  // commit (onBlur covers dismissal paths that do not fire 'change').
  useEffect(() => {
    const el = accentInputRef.current;
    if (!el) return;
    const onNativeChange = (e: Event) => {
      commitAccentColorRef.current((e.target as HTMLInputElement).value);
    };
    el.addEventListener('change', onNativeChange);
    return () => el.removeEventListener('change', onNativeChange);
  }, [isOpen, activeTab]);

  // Workflow: Custom char set draft state
  const [newSetName, setNewSetName] = useState('');
  const [newSetChars, setNewSetChars] = useState('');
  const [editingSetId, setEditingSetId] = useState<string | null>(null);
  const [editSetName, setEditSetName] = useState('');
  const [editSetChars, setEditSetChars] = useState('');

  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSidebarWidthDraft(readStoredWidth(STORAGE_KEYS.SIDEBAR_WIDTH, 220, 800, DEFAULT_SIDEBAR_WIDTH));
    setRadicalsWidthDraft(readStoredWidth(STORAGE_KEYS.RADICALS_WIDTH, 260, 760, DEFAULT_RADICALS_WIDTH));
  }, [isOpen]);

  useEffect(() => {
    const syncWidths = (ev?: Event) => {
      const detail = (ev as CustomEvent<{ keys?: string[] }> | undefined)?.detail;
      if (
        detail?.keys &&
        !detail.keys.includes(STORAGE_KEYS.SIDEBAR_WIDTH.primary) &&
        !detail.keys.includes(STORAGE_KEYS.RADICALS_WIDTH.primary)
      ) {
        return;
      }
      setSidebarWidthDraft(readStoredWidth(STORAGE_KEYS.SIDEBAR_WIDTH, 220, 800, DEFAULT_SIDEBAR_WIDTH));
      setRadicalsWidthDraft(readStoredWidth(STORAGE_KEYS.RADICALS_WIDTH, 260, 760, DEFAULT_RADICALS_WIDTH));
    };
    window.addEventListener('fcs_local_prefs_changed', syncWidths);
    return () => window.removeEventListener('fcs_local_prefs_changed', syncWidths);
  }, []);

  const handleClose = useCallback(() => {
    if (
      preferences.useCustomAccentColor &&
      accentColorDraftRef.current &&
      accentColorDraftRef.current !== preferences.customAccentColor
    ) {
      commitAccentColorRef.current(accentColorDraftRef.current);
    }
    setCapturingActionId(null);
    setShortcutConflictMsg(null);
    onClose();
  }, [preferences.useCustomAccentColor, preferences.customAccentColor, onClose]);

  const handleDeleteCustomCharSet = useCallback(
    (id: string) => {
      if (editingSetId === id) {
        setEditingSetId(null);
        setEditSetName('');
        setEditSetChars('');
      }
      deleteCustomCharSet(id);
    },
    [editingSetId, deleteCustomCharSet]
  );

  if (!isOpen) return null;

  // ?? short-circuits: with the resolved props supplied, neither helper
  // runs, so no window.matchMedia call happens on re-renders.
  const isLight = propIsLight ?? isLightTheme(theme);
  const themeClasses = propThemeClasses ?? getThemeClasses(theme);
  const anchorPalette = getAnchorColorPalette(preferences.anchorColorTheme, true, isLight);

  const sectionCardClass = `rounded-xl border p-3.5 space-y-3 ${themeClasses.cardBg} ${themeClasses.border}`;
  const labelMutedClass = `text-[11px] ${themeClasses.textMuted}`;

  const dispatchLocalPrefsChanged = (keys?: string[]) => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('fcs_local_prefs_changed', keys ? { detail: { keys } } : undefined)
    );
  };

  const handleApplySidebarWidth = (raw: number) => {
    const clamped = Math.max(220, Math.min(800, Math.round(raw)));
    setSidebarWidthDraft(clamped);
    setStorageItem(STORAGE_KEYS.SIDEBAR_WIDTH, String(clamped));
    dispatchLocalPrefsChanged([STORAGE_KEYS.SIDEBAR_WIDTH.primary]);
  };

  const handleApplyRadicalsWidth = (raw: number) => {
    const clamped = Math.max(260, Math.min(760, Math.round(raw)));
    setRadicalsWidthDraft(clamped);
    setStorageItem(STORAGE_KEYS.RADICALS_WIDTH, String(clamped));
    dispatchLocalPrefsChanged([STORAGE_KEYS.RADICALS_WIDTH.primary]);
  };

  const handleResetSidebarWidths = () => {
    setSidebarWidthDraft(DEFAULT_SIDEBAR_WIDTH);
    setRadicalsWidthDraft(DEFAULT_RADICALS_WIDTH);
    setStorageItem(STORAGE_KEYS.SIDEBAR_WIDTH, String(DEFAULT_SIDEBAR_WIDTH));
    setStorageItem(STORAGE_KEYS.RADICALS_WIDTH, String(DEFAULT_RADICALS_WIDTH));
    dispatchLocalPrefsChanged([STORAGE_KEYS.SIDEBAR_WIDTH.primary, STORAGE_KEYS.RADICALS_WIDTH.primary]);
    onShowToast?.('サイドバーと部首パレットの幅を標準値に戻しました', 'info');
  };

  const handleMoveToolOrder = (index: number, delta: -1 | 1) => {
    const currentOrder = preferences.toolOrder?.length ? [...preferences.toolOrder] : [...DEFAULT_TOOL_ORDER];
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= currentOrder.length) return;
    const [moved] = currentOrder.splice(index, 1);
    currentOrder.splice(targetIndex, 0, moved);
    updatePreferences({ toolOrder: currentOrder });
  };

  const handleSelectInputProfile = (profileId: InputDeviceProfile) => {
    if (profileId === 'custom') {
      const cfg = preferences.customInputProfile;
      updatePreferences({
        inputProfile: 'custom',
        wheelBehavior: cfg.wheelBehavior,
        enableTwoFingerUndo: cfg.enableTwoFingerUndo,
        enableThreeFingerRedo: cfg.enableThreeFingerRedo,
      });
      setStorageItem(STORAGE_KEYS.PALM_REJECTION_MODE, cfg.palmRejectionMode);
      setBooleanStorageItem(STORAGE_KEYS.SHOW_TOUCH_LOUPE, cfg.showTouchLoupe);
      dispatchLocalPrefsChanged([STORAGE_KEYS.PALM_REJECTION_MODE.primary, STORAGE_KEYS.SHOW_TOUCH_LOUPE.primary]);
      onApplyInputDeviceProfile?.(cfg);
      onShowToast?.('操作プロファイルを「カスタム」に切り替えました', 'success');
      return;
    }

    const config = INPUT_PROFILE_CONFIGS.find((c) => c.id === profileId);
    if (!config) return;
    updatePreferences({
      inputProfile: config.id,
      wheelBehavior: config.wheelBehavior,
      enableTwoFingerUndo: config.enableTwoFingerUndo,
      enableThreeFingerRedo: config.enableThreeFingerRedo,
    });
    setStorageItem(STORAGE_KEYS.PALM_REJECTION_MODE, config.palmRejectionMode);
    setBooleanStorageItem(STORAGE_KEYS.SHOW_TOUCH_LOUPE, config.showTouchLoupe);
    dispatchLocalPrefsChanged([STORAGE_KEYS.PALM_REJECTION_MODE.primary, STORAGE_KEYS.SHOW_TOUCH_LOUPE.primary]);
    onApplyInputDeviceProfile?.(config);
    onShowToast?.(`操作プロファイルを「${config.label}」に切り替えました`, 'success');
  };

  const handleUpdateCustomInputProfile = (patch: Partial<CustomInputProfileConfig>) => {
    const nextCustom: CustomInputProfileConfig = {
      ...preferences.customInputProfile,
      ...patch,
    };
    updatePreferences({
      inputProfile: 'custom',
      customInputProfile: nextCustom,
      wheelBehavior: nextCustom.wheelBehavior,
      enableTwoFingerUndo: nextCustom.enableTwoFingerUndo,
      enableThreeFingerRedo: nextCustom.enableThreeFingerRedo,
    });
    setStorageItem(STORAGE_KEYS.PALM_REJECTION_MODE, nextCustom.palmRejectionMode);
    setBooleanStorageItem(STORAGE_KEYS.SHOW_TOUCH_LOUPE, nextCustom.showTouchLoupe);
    dispatchLocalPrefsChanged([STORAGE_KEYS.PALM_REJECTION_MODE.primary, STORAGE_KEYS.SHOW_TOUCH_LOUPE.primary]);
    onApplyInputDeviceProfile?.(nextCustom);
  };

  const handleSelectShortcutPreset = (presetId: ShortcutPresetId) => {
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
  };

  const handleCaptureKeyDown = (e: React.KeyboardEvent, actionId: ShortcutActionId) => {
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
  };

  const handleAddCharSet = (e: React.FormEvent) => {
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
  };

  const handleSaveEditCharSet = (id: string) => {
    const trimmedName = editSetName.trim();
    const cleanedChars = Array.from(new Set([...editSetChars.replace(/\s+/g, '')])).join('');
    if (!trimmedName || !cleanedChars) {
      onShowToast?.('セット名と収録文字を入力してください', 'warning');
      return;
    }
    updateCustomCharSet(id, trimmedName, cleanedChars);
    setEditingSetId(null);
    onShowToast?.(`マイ文字セット「${trimmedName}」を更新しました`, 'success');
  };

  const handleExportPreferencesJson = () => {
    const bundle = buildPreferencesExportBundle(preferences);
    const json = JSON.stringify(bundle, null, 2);
    // downloadBlob appends the anchor and revokes the URL after a
    // 60,000 ms delay (same pattern as src/utils/font/io.ts); revoking
    // synchronously here used to risk the download being dropped.
    downloadBlob(new Blob([json], { type: 'application/json' }), `fontcreator-preferences-${new Date().toISOString().slice(0, 10)}.json`);
    onShowToast?.('カスタマイズ設定をJSONファイルに書き出しました', 'success');
  };

  const handleImportPreferencesFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
  };

  const handleResetPreferencesOnly = async () => {
    const ok = await requestConfirm(
      '環境設定（UI表示量・操作・ショートカット・キャンバス表示・マイ文字セット等）を初期値に戻しますか？（テーマ・方眼設定・サイドバー幅・ブラシの直近値は保持されます）'
    );
    if (!ok) return;
    resetPreferences();
    setCapturingActionId(null);
    setShortcutConflictMsg(null);
    onShowToast?.('環境設定を初期値に戻しました', 'info');
  };

  const handleResetEverything = async () => {
    const ok = await requestConfirm(
      '環境設定に加えて、テーマ・ツールバー配置・方眼グリッド・サイドバー幅・ペン/ブラシ/消しゴム・書き出し既定値・カスタムガイドラインをすべて初期状態に戻しますか？（作成したフォントプロジェクト自体は消えません）'
    );
    if (!ok) return;
    resetAllSettings();
    onChangeToolbarPosition?.('top');
    setCapturingActionId(null);
    setShortcutConflictMsg(null);
    onShowToast?.('すべてのローカル設定を初期状態に戻しました', 'info');
  };

  const orderedTools = preferences.toolOrder?.length ? preferences.toolOrder : DEFAULT_TOOL_ORDER;
  const visibleShortcuts =
    shortcutCategory === 'all'
      ? SHORTCUT_ACTION_META
      : SHORTCUT_ACTION_META.filter((m) => m.category === shortcutCategory);

  return (
    <ModalShell
      title="環境設定・カスタマイズ"
      subtitle="画面レイアウト・操作感度・ショートカット・キャンバス表示・作業セットを自分好みに調整"
      theme={theme}
      themeClasses={themeClasses}
      maxWidth="4xl"
      isFullscreen={isFullscreen}
      onToggleFullscreen={() => setIsFullscreen((v) => !v)}
      onClose={handleClose}
      ariaLabel="環境設定・カスタマイズ"
      headerExtra={
        <div className="flex items-center gap-1 border-t border-black/5 dark:border-white/5 pt-2 mt-1 overflow-x-auto no-scrollbar">
          {PREF_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveTab(tab.id);
                  setCapturingActionId(null);
                  setShortcutConflictMsg(null);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? themeClasses.activeTool
                    : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      }
      footer={
        <ModalFooter
          primaryLabel="閉じる"
          onPrimary={handleClose}
          theme={theme}
          themeClasses={themeClasses}
          leftInfo={
            onOpenShortcutsModal ? (
              <button
                type="button"
                onClick={onOpenShortcutsModal}
                className={`text-xs font-semibold underline cursor-pointer whitespace-nowrap ${themeClasses.accentText}`}
              >
                操作ガイド・ショートカット一覧を開く
              </button>
            ) : undefined
          }
        />
      }
    >
      <div className="space-y-4 text-xs">
        {/* TAB 1: 画面・レイアウト */}
        {activeTab === 'layout' && (
          <LayoutPrefsTab
            preferences={preferences}
            updatePreferences={updatePreferences}
            theme={theme}
            themeClasses={themeClasses}
            sectionCardClass={sectionCardClass}
            labelMutedClass={labelMutedClass}
            onChangeTheme={onChangeTheme}
            onShowToast={onShowToast}
            accentInputRef={accentInputRef}
            accentColorDraft={accentColorDraft}
            setAccentColorDraft={setAccentColorDraft}
            accentColorDraftRef={accentColorDraftRef}
            commitAccentColor={commitAccentColor}
            fontSizeDraft={fontSizeDraft}
            setFontSizeDraft={setFontSizeDraft}
            commitFontSize={commitFontSize}
            toolbarPosition={toolbarPosition}
            onChangeToolbarPosition={onChangeToolbarPosition}
            showSubToolbar={showSubToolbar}
            onToggleSubToolbar={onToggleSubToolbar}
            sidebarWidthDraft={sidebarWidthDraft}
            radicalsWidthDraft={radicalsWidthDraft}
            onApplySidebarWidth={handleApplySidebarWidth}
            onApplyRadicalsWidth={handleApplyRadicalsWidth}
            onResetSidebarWidths={handleResetSidebarWidths}
            orderedTools={orderedTools}
            onMoveToolOrder={handleMoveToolOrder}
            showShapeVisibilityPanel={showShapeVisibilityPanel}
            setShowShapeVisibilityPanel={setShowShapeVisibilityPanel}
          />
        )}

        {/* TAB 2: 操作・ショートカット */}
        {activeTab === 'input' && (
          <InputPrefsTab
            preferences={preferences}
            updatePreferences={updatePreferences}
            themeClasses={themeClasses}
            sectionCardClass={sectionCardClass}
            labelMutedClass={labelMutedClass}
            onSelectInputProfile={handleSelectInputProfile}
            onUpdateCustomInputProfile={handleUpdateCustomInputProfile}
            onSelectShortcutPreset={handleSelectShortcutPreset}
            shortcutCategory={shortcutCategory}
            setShortcutCategory={setShortcutCategory}
            shortcutConflictMsg={shortcutConflictMsg}
            setShortcutConflictMsg={setShortcutConflictMsg}
            capturingActionId={capturingActionId}
            setCapturingActionId={setCapturingActionId}
            onCaptureKeyDown={handleCaptureKeyDown}
            visibleShortcuts={visibleShortcuts}
          />
        )}

        {/* TAB 3: キャンバス表示 */}
        {activeTab === 'canvas' && (
          <CanvasPrefsTab
            preferences={preferences}
            updatePreferences={updatePreferences}
            isLight={isLight}
            themeClasses={themeClasses}
            sectionCardClass={sectionCardClass}
            labelMutedClass={labelMutedClass}
            anchorPalette={anchorPalette}
            dispatchLocalPrefsChanged={dispatchLocalPrefsChanged}
            onShowToast={onShowToast}
          />
        )}

        {/* TAB 4: マイセット・定型 */}
        {activeTab === 'workflow' && (
          <WorkflowPrefsTab
            preferences={preferences}
            updatePreferences={updatePreferences}
            themeClasses={themeClasses}
            sectionCardClass={sectionCardClass}
            labelMutedClass={labelMutedClass}
            newSetName={newSetName}
            setNewSetName={setNewSetName}
            newSetChars={newSetChars}
            setNewSetChars={setNewSetChars}
            onAddCharSet={handleAddCharSet}
            editingSetId={editingSetId}
            setEditingSetId={setEditingSetId}
            editSetName={editSetName}
            setEditSetName={setEditSetName}
            editSetChars={editSetChars}
            setEditSetChars={setEditSetChars}
            onSaveEditCharSet={handleSaveEditCharSet}
            onDeleteCustomCharSet={handleDeleteCustomCharSet}
            onDeleteBatchPreset={deleteBatchPreset}
          />
        )}

        {/* TAB 5: 保存・復元 */}
        {activeTab === 'backup' && (
          <BackupPrefsTab
            preferences={preferences}
            updatePreferences={updatePreferences}
            themeClasses={themeClasses}
            sectionCardClass={sectionCardClass}
            labelMutedClass={labelMutedClass}
            importInputRef={importInputRef}
            onExportPreferencesJson={handleExportPreferencesJson}
            onImportPreferencesFile={handleImportPreferencesFile}
            onResetPreferencesOnly={handleResetPreferencesOnly}
            onResetEverything={handleResetEverything}
          />
        )}
      </div>
    </ModalShell>
  );
};
