import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CustomInputProfileConfig,
  InputDeviceProfile,
  ShortcutActionId,
  ShortcutPresetId,
  ToolbarPosition,
} from '../../types';
import { useUserPreferences } from '../../contexts/UserPreferencesContext';
import {
  DEFAULT_TOOL_ORDER,
  INPUT_PROFILE_CONFIGS,
  SHORTCUT_ACTION_META,
} from '../../utils/userPreferences';
import { useIsTopModal } from '../modals/ModalStackFrame';
import {
  STORAGE_KEYS,
  getStorageItem,
  setBooleanStorageItem,
  setStorageItem,
} from '../../utils/storageKeys';
import type { PreferencesTabId } from '../PreferencesModal';
import {
  addCharSetAction,
  captureShortcutKeyDownAction,
  exportPreferencesJsonAction,
  importPreferencesFileAction,
  resetEverythingAction,
  resetPreferencesOnlyAction,
  saveEditCharSetAction,
  selectShortcutPresetAction,
} from './preferencesModalActions';

const DEFAULT_SIDEBAR_WIDTH = 264;
const DEFAULT_RADICALS_WIDTH = 320;

function readStoredWidth(
  keyDef: typeof STORAGE_KEYS.SIDEBAR_WIDTH | typeof STORAGE_KEYS.RADICALS_WIDTH,
  min: number,
  max: number,
  fallback: number
): number {
  const raw = getStorageItem(keyDef);
  const parsed = raw ? Number(raw) : NaN;
  if (Number.isFinite(parsed)) {
    return Math.max(min, Math.min(max, Math.round(parsed)));
  }
  return fallback;
}

interface UsePreferencesModalStateOptions {
  isOpen: boolean;
  onClose: () => void;
  initialTab: PreferencesTabId;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  onChangeToolbarPosition?: (pos: ToolbarPosition) => void;
  onApplyInputDeviceProfile?: (config: CustomInputProfileConfig) => void;
}

export function usePreferencesModalState({
  isOpen,
  onClose,
  initialTab,
  onShowToast,
  onChangeToolbarPosition,
  onApplyInputDeviceProfile,
}: UsePreferencesModalStateOptions) {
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
  const [fontSizeDraft, setFontSizeDraftState] = useState<number>(preferences.uiFontSizePx);
  const fontSizeDraftRef = useRef<number>(fontSizeDraft);
  const setFontSizeDraft: React.Dispatch<React.SetStateAction<number>> = useCallback((next) => {
    setFontSizeDraftState((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : next;
      fontSizeDraftRef.current = resolved;
      return resolved;
    });
  }, []);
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
      fontSizeDraftRef.current = value;
      setFontSizeDraftState(value);
      if (value !== preferences.uiFontSizePx) {
        updatePreferences({ uiFontSizePx: value });
      }
    },
    [preferences.uiFontSizePx, updatePreferences]
  );
  const commitFontSizeRef = useRef(commitFontSize);
  commitFontSizeRef.current = commitFontSize;

  // Keep the drafts in sync with the committed values when the modal
  // opens or the committed value changes elsewhere (e.g. reset). While
  // dragging, only the draft changes, so this never resets an
  // in-progress value.
  useEffect(() => {
    accentColorDraftRef.current = preferences.customAccentColor;
    setAccentColorDraft(preferences.customAccentColor);
    fontSizeDraftRef.current = preferences.uiFontSizePx;
    setFontSizeDraftState(preferences.uiFontSizePx);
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
    if (fontSizeDraftRef.current !== preferences.uiFontSizePx) {
      commitFontSizeRef.current(fontSizeDraftRef.current);
    }
    setCapturingActionId(null);
    setShortcutConflictMsg(null);
    onClose();
  }, [preferences.useCustomAccentColor, preferences.customAccentColor, preferences.uiFontSizePx, onClose]);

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

  const handleSelectShortcutPreset = (presetId: ShortcutPresetId) =>
    selectShortcutPresetAction({
      presetId,
      setShortcutConflictMsg,
      setCapturingActionId,
      updatePreferences,
      onShowToast,
    });

  const handleCaptureKeyDown = (e: React.KeyboardEvent, actionId: ShortcutActionId) =>
    captureShortcutKeyDownAction({
      e,
      actionId,
      preferences,
      setCapturingActionId,
      setShortcutConflictMsg,
      updatePreferences,
    });

  const handleAddCharSet = (e: React.FormEvent) =>
    addCharSetAction({
      e,
      newSetName,
      newSetChars,
      addCustomCharSet,
      setNewSetName,
      setNewSetChars,
      onShowToast,
    });

  const handleSaveEditCharSet = (id: string) =>
    saveEditCharSetAction({
      id,
      editSetName,
      editSetChars,
      updateCustomCharSet,
      setEditingSetId,
      onShowToast,
    });

  const handleExportPreferencesJson = () => exportPreferencesJsonAction(preferences, onShowToast);

  const handleImportPreferencesFile = (e: React.ChangeEvent<HTMLInputElement>) =>
    importPreferencesFileAction({
      e,
      updatePreferences,
      dispatchLocalPrefsChanged,
      onChangeToolbarPosition,
      onApplyInputDeviceProfile,
      onShowToast,
    });

  const handleResetPreferencesOnly = () =>
    resetPreferencesOnlyAction({
      resetPreferences,
      setCapturingActionId,
      setShortcutConflictMsg,
      onShowToast,
    });

  const handleResetEverything = () =>
    resetEverythingAction({
      resetAllSettings,
      onChangeToolbarPosition,
      setCapturingActionId,
      setShortcutConflictMsg,
      onShowToast,
    });

  const orderedTools = preferences.toolOrder?.length ? preferences.toolOrder : DEFAULT_TOOL_ORDER;
  const visibleShortcuts =
    shortcutCategory === 'all'
      ? SHORTCUT_ACTION_META
      : SHORTCUT_ACTION_META.filter((m) => m.category === shortcutCategory);

  return {
    preferences,
    updatePreferences,
    deleteBatchPreset,
    activeTab,
    setActiveTab,
    capturingActionId,
    setCapturingActionId,
    shortcutConflictMsg,
    setShortcutConflictMsg,
    shortcutCategory,
    setShortcutCategory,
    showShapeVisibilityPanel,
    setShowShapeVisibilityPanel,
    isFullscreen,
    setIsFullscreen,
    sidebarWidthDraft,
    radicalsWidthDraft,
    accentColorDraft,
    setAccentColorDraft,
    accentColorDraftRef,
    fontSizeDraft,
    setFontSizeDraft,
    accentInputRef,
    commitAccentColor,
    commitFontSize,
    newSetName,
    setNewSetName,
    newSetChars,
    setNewSetChars,
    editingSetId,
    setEditingSetId,
    editSetName,
    setEditSetName,
    editSetChars,
    setEditSetChars,
    importInputRef,
    handleClose,
    handleDeleteCustomCharSet,
    dispatchLocalPrefsChanged,
    handleApplySidebarWidth,
    handleApplyRadicalsWidth,
    handleResetSidebarWidths,
    handleMoveToolOrder,
    handleSelectInputProfile,
    handleUpdateCustomInputProfile,
    handleSelectShortcutPreset,
    handleCaptureKeyDown,
    handleAddCharSet,
    handleSaveEditCharSet,
    handleExportPreferencesJson,
    handleImportPreferencesFile,
    handleResetPreferencesOnly,
    handleResetEverything,
    orderedTools,
    visibleShortcuts,
  };
}
