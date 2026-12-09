import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download,
  Upload,
  RotateCcw,
  Plus,
  Trash2,
  Edit3,
  Check,
  Sliders,
  Keyboard,
  Eye,
  FolderKanban,
  HardDrive,
  ArrowUp,
  ArrowDown,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import {
  AnchorColorTheme,
  CustomInputProfileConfig,
  InputDeviceProfile,
  PrimaryToolId,
  ShortcutActionId,
  ShortcutPresetId,
  StartupGridDrawerMode,
  StartupZoomMode,
  ToolbarButtonSize,
  ToolbarPosition,
  UiComplexityMode,
  UiFontFamily,
} from '../types';
import { downloadBlob } from '../utils/download';
import { THEME_PRESETS, ThemeClasses, ThemeMode, getThemeClasses, isLightTheme } from '../utils/theme';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import {
  DEFAULT_TOOL_ORDER,
  DEFAULT_USER_PREFERENCES,
  INPUT_PROFILE_CONFIGS,
  PORTABLE_LOCAL_KEY_LIST,
  SHORTCUT_ACTION_META,
  SHORTCUT_PRESET_MAPS,
  applyPortableLocalSettings,
  buildPreferencesExportBundle,
  findShortcutConflict,
  formatShortcutComboText,
  getAnchorColorPalette,
  keyboardEventToCombo,
  parsePreferencesImportBundle,
  resolveShortcutCombo,
} from '../utils/userPreferences';
import { SHAPE_TOOLS } from './toolbar/toolbarConstants';
import { ModalShell } from './modals/ModalShell';
import { ModalFooter } from './modals/ModalFooter';
import { SliderRow } from './modals/SliderRow';
import { requestConfirm } from './modals/ConfirmDialog';
import {
  STORAGE_KEYS,
  getStorageItem,
  setBooleanStorageItem,
  setStorageItem,
} from '../utils/storageKeys';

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

const PRIMARY_TOOL_LABELS: Record<PrimaryToolId, string> = {
  select: '選択ツール',
  node: 'ノード編集',
  pen: 'ペンツール',
  brush: '筆ブラシ',
  eraser: '消しゴム',
  shape: '図形（シェイプ）',
  ruler: '定規ツール',
  hand: '手のひら',
};

const SHORTCUT_CATEGORIES: { id: 'all' | 'tools' | 'edit' | 'drawing' | 'view' | 'nav'; label: string }[] = [
  { id: 'all', label: 'すべて' },
  { id: 'tools', label: 'ツール' },
  { id: 'edit', label: '編集・Undo・保存' },
  { id: 'drawing', label: '描画・サイズ' },
  { id: 'view', label: '表示・ズーム' },
  { id: 'nav', label: '移動・ヘルプ' },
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

function previewExportPattern(pattern: string): string {
  const trimmed = pattern.trim();
  if (!trimmed || trimmed === '{family}-{style}') {
    return 'CustomFont-Regular.otf';
  }
  const stem = trimmed
    .replace(/\{family\}/g, 'CustomFont')
    .replace(/\{style\}/g, 'Regular')
    .replace(/\{version\}/g, '1.000')
    .replace(/[^a-zA-Z0-9_\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff-]/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${stem || 'CustomFont-Regular'}.otf`;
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
  const [capturingActionId, setCapturingActionId] = useState<ShortcutActionId | null>(null);
  const [shortcutConflictMsg, setShortcutConflictMsg] = useState<string | null>(null);
  const [shortcutCategory, setShortcutCategory] = useState<'all' | 'tools' | 'edit' | 'drawing' | 'view' | 'nav'>('all');
  const [showShapeVisibilityPanel, setShowShapeVisibilityPanel] = useState(false);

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
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') {
      setCapturingActionId(null);
      setShortcutConflictMsg(null);
      return;
    }
    const combo = keyboardEventToCombo(e.nativeEvent);
    if (!combo) return;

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
      onClose={onClose}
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
          onPrimary={onClose}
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
          <div className="space-y-3.5">
            <div className={sectionCardClass}>
              <div>
                <div className="font-bold text-sm">UI 表示ボリューム</div>
                <p className={labelMutedClass}>
                  作業スタイルに合わせて機能メニューや補助パネルの情報量を調整します
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    {
                      id: 'simple',
                      title: 'シンプル',
                      desc: '作字・書き出し・基本補助に絞って迷いにくく表示',
                    },
                    {
                      id: 'standard',
                      title: '標準',
                      desc: 'バランス良くすべての主要機能を標準配置',
                    },
                    {
                      id: 'detailed',
                      title: '詳細（プロ向け）',
                      desc: '座標・送り幅/LSB・OpenType/組版バッジを積極表示',
                    },
                  ] as { id: UiComplexityMode; title: string; desc: string }[]
                ).map((opt) => {
                  const selected = preferences.uiComplexity === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => updatePreferences({ uiComplexity: opt.id })}
                      className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                        selected
                          ? themeClasses.activeTool
                          : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                      }`}
                    >
                      <div className="font-bold text-xs">{opt.title}</div>
                      <div className={`text-[11px] mt-0.5 leading-snug ${selected ? 'opacity-90' : themeClasses.textMuted}`}>
                        {opt.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* テーマ・アクセントカラー・UIフォント */}
            <div className={sectionCardClass}>
              <div>
                <div className="font-bold text-sm">テーマ配色・アクセント・UIフォント</div>
                <p className={labelMutedClass}>
                  OSのライト/ダーク設定への自動連動や、お好みのアクセント色・書体・文字サイズを設定できます
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="font-bold">カラーテーマ</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {THEME_PRESETS.map((preset) => {
                    const selected = theme === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          onChangeTheme?.(preset.id);
                          onShowToast?.(`テーマを「${preset.name}」に変更しました`, 'info');
                        }}
                        className={`p-2 rounded-lg border text-left flex items-center gap-2 cursor-pointer transition-colors ${
                          selected
                            ? themeClasses.activeTool
                            : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded border shrink-0"
                          style={{
                            backgroundColor: preset.previewBg,
                            borderColor: preset.previewAccent,
                          }}
                        />
                        <span className="font-bold text-[11px] truncate">{preset.name.split(' ')[0]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1.5">
                  <div className="font-bold">カスタムアクセント色</div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <label className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                      <input
                        type="checkbox"
                        checked={preferences.useCustomAccentColor}
                        onChange={(e) => updatePreferences({ useCustomAccentColor: e.target.checked })}
                        className="accent-emerald-600"
                      />
                      <span className="font-bold">自由な色を使う</span>
                    </label>
                    <input
                      type="color"
                      aria-label="カスタムアクセント色"
                      ref={accentInputRef}
                      value={accentColorDraft}
                      disabled={!preferences.useCustomAccentColor}
                      onChange={(e) => {
                        accentColorDraftRef.current = e.target.value;
                        setAccentColorDraft(e.target.value);
                      }}
                      onBlur={() => commitAccentColor(accentColorDraftRef.current)}
                      className="w-9 h-8 rounded border cursor-pointer disabled:opacity-40"
                    />
                    <span className={`font-mono text-[11px] ${themeClasses.textMuted}`}>
                      {accentColorDraft}
                    </span>
                    {preferences.useCustomAccentColor && accentColorDraft !== '#059669' && (
                      <button
                        type="button"
                        onClick={() => commitAccentColor('#059669')}
                        className={`px-2 py-1 rounded border text-[10px] font-bold cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                      >
                        標準色
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="font-bold">UI 書体（フォントファミリー）</div>
                  <select
                    aria-label="UI書体"
                    value={preferences.uiFontFamily}
                    onChange={(e) => updatePreferences({ uiFontFamily: e.target.value as UiFontFamily })}
                    className={`w-full px-2.5 py-2 rounded-lg border font-bold text-xs ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                  >
                    <option value="noto_sans">Noto Sans JP（標準ゴシック）</option>
                    <option value="noto_serif">Noto Serif JP（明朝体）</option>
                    <option value="zen_maru">Zen Maru Gothic（丸ゴシック）</option>
                    <option value="kaisei">Kaisei Tokumin（楷書調）</option>
                    <option value="system">システム標準フォント</option>
                    <option value="mono">等幅フォント（Monospace）</option>
                  </select>
                </div>
              </div>

              <SliderRow
                label="UI 基本文字サイズ"
                value={fontSizeDraft}
                unit="px"
                min={12}
                max={20}
                step={1}
                onChange={(val) => setFontSizeDraft(val)}
                onCommit={(val) => commitFontSize(val)}
                themeClasses={themeClasses}
                hint="標準は 16px です。小さめにすると情報量が増え、大きめにすると見やすくなります。"
              />
            </div>

            {/* パネル・ツールバー配置 */}
            <div className={sectionCardClass}>
              <div className="font-bold text-sm">パネル・ツールバー配置</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <div className="font-bold">左右サイドバー配置</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      aria-pressed={!preferences.swapSidebars}
                      onClick={() => updatePreferences({ swapSidebars: false })}
                      className={`py-2 px-2 rounded-lg border font-bold cursor-pointer whitespace-nowrap ${
                        !preferences.swapSidebars
                          ? themeClasses.activeTool
                          : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                      }`}
                    >
                      標準（左:文字 / 右:補助）
                    </button>
                    <button
                      type="button"
                      aria-pressed={preferences.swapSidebars}
                      onClick={() => updatePreferences({ swapSidebars: true })}
                      className={`py-2 px-2 rounded-lg border font-bold cursor-pointer whitespace-nowrap ${
                        preferences.swapSidebars
                          ? themeClasses.activeTool
                          : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                      }`}
                    >
                      左右反転（左利き対応）
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="font-bold">メインツールバー位置</div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        { id: 'top', label: '上' },
                        { id: 'bottom', label: '下' },
                        { id: 'left', label: '左' },
                        { id: 'right', label: '右' },
                      ] as { id: ToolbarPosition; label: string }[]
                    ).map((pos) => (
                      <button
                        key={pos.id}
                        type="button"
                        aria-pressed={toolbarPosition === pos.id}
                        onClick={() => onChangeToolbarPosition?.(pos.id)}
                        className={`py-2 px-2 rounded-lg border font-bold cursor-pointer whitespace-nowrap ${
                          toolbarPosition === pos.id
                            ? themeClasses.activeTool
                            : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                        }`}
                      >
                        {pos.label}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer font-semibold pt-0.5">
                    <input
                      type="checkbox"
                      checked={preferences.allowMobileToolbarDock}
                      onChange={(e) => updatePreferences({ allowMobileToolbarDock: e.target.checked })}
                      className="accent-emerald-600"
                    />
                    <span className="text-[11px]">狭い画面（スマホ幅）でも上以外のドック位置を維持</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div className="space-y-1.5">
                  <div className="font-bold">サブツールバー（ツール詳細）</div>
                  <button
                    type="button"
                    aria-pressed={showSubToolbar}
                    onClick={() => onToggleSubToolbar?.()}
                    className={`w-full py-2 px-3 rounded-lg border font-bold flex items-center justify-between cursor-pointer ${
                      showSubToolbar
                        ? themeClasses.activeTool
                        : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                    }`}
                  >
                    <span>詳細バーを表示</span>
                    <span className="font-mono text-[10px]">{showSubToolbar ? 'ON' : 'OFF'}</span>
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="font-bold">ツールボタンサイズ</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'compact', label: '小' },
                        { id: 'standard', label: '標準' },
                        { id: 'large', label: '大' },
                      ] as { id: ToolbarButtonSize; label: string }[]
                    ).map((sz) => (
                      <button
                        key={sz.id}
                        type="button"
                        aria-pressed={preferences.toolbarButtonSize === sz.id}
                        onClick={() => updatePreferences({ toolbarButtonSize: sz.id })}
                        className={`py-2 px-2 rounded-lg border font-bold cursor-pointer whitespace-nowrap ${
                          preferences.toolbarButtonSize === sz.id
                            ? themeClasses.activeTool
                            : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                        }`}
                      >
                        {sz.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="font-bold">文字グリッドの表示密度</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'large', label: '大' },
                        { id: 'medium', label: '中' },
                        { id: 'compact', label: '小' },
                      ] as const
                    ).map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        aria-pressed={preferences.defaultGridDensity === d.id}
                        onClick={() => updatePreferences({ defaultGridDensity: d.id })}
                        className={`py-2 px-2 rounded-lg border font-bold cursor-pointer whitespace-nowrap ${
                          preferences.defaultGridDensity === d.id
                            ? themeClasses.activeTool
                            : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* 起動時の開閉・ズーム・パネル幅 */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-black/5 dark:border-white/5">
                <div className="space-y-1.5">
                  <div className="font-bold">起動時の左文字一覧ドロワー</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'auto', label: '画面幅自動' },
                        { id: 'open', label: '開く' },
                        { id: 'closed', label: '閉じる' },
                      ] as { id: StartupGridDrawerMode; label: string }[]
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={preferences.startupGridDrawer === m.id}
                        onClick={() => updatePreferences({ startupGridDrawer: m.id })}
                        className={`py-1.5 px-2 rounded-lg border font-bold cursor-pointer whitespace-nowrap ${
                          preferences.startupGridDrawer === m.id
                            ? themeClasses.activeTool
                            : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="font-bold">起動時（再読込時）の初期ズーム</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'fit', label: 'フィット' },
                        { id: '100%', label: '100%' },
                        { id: 'width', label: '幅いっぱい' },
                      ] as { id: StartupZoomMode; label: string }[]
                    ).map((z) => (
                      <button
                        key={z.id}
                        type="button"
                        aria-pressed={preferences.startupZoomMode === z.id}
                        onClick={() => updatePreferences({ startupZoomMode: z.id })}
                        className={`py-1.5 px-2 rounded-lg border font-bold cursor-pointer whitespace-nowrap ${
                          preferences.startupZoomMode === z.id
                            ? themeClasses.activeTool
                            : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                        }`}
                      >
                        {z.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className={`flex items-center justify-between p-2 rounded-lg border cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                  <span className="font-bold">起動時にメトリクス調整パネルを開く</span>
                  <input
                    type="checkbox"
                    checked={preferences.startupMetricsDrawer}
                    onChange={(e) => updatePreferences({ startupMetricsDrawer: e.target.checked })}
                    className="accent-emerald-600"
                  />
                </label>
                <label className={`flex items-center justify-between p-2 rounded-lg border cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                  <span className="font-bold">起動時に部首パレットを開く</span>
                  <input
                    type="checkbox"
                    checked={preferences.startupRadicalsDrawer}
                    onChange={(e) => updatePreferences({ startupRadicalsDrawer: e.target.checked })}
                    className="accent-emerald-600"
                  />
                </label>
              </div>
            </div>

            {/* サイドバー・部首パレット幅（L3） */}
            <div className={sectionCardClass}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-sm">サイドバー・部首パレットの幅</div>
                  <p className={labelMutedClass}>ドラッグ変更に加えて数値で直接指定・標準幅への復元ができます</p>
                </div>
                <button
                  type="button"
                  onClick={handleResetSidebarWidths}
                  className={`px-2.5 py-1 rounded-lg border font-bold text-[11px] cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                >
                  既定幅に戻す (264 / 320)
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <SliderRow
                  label="文字一覧サイドバー幅"
                  value={sidebarWidthDraft}
                  unit="px"
                  min={220}
                  max={800}
                  step={4}
                  showNumberInput
                  onChange={handleApplySidebarWidth}
                  themeClasses={themeClasses}
                />
                <SliderRow
                  label="部首パレット幅"
                  value={radicalsWidthDraft}
                  unit="px"
                  min={260}
                  max={760}
                  step={4}
                  showNumberInput
                  onChange={handleApplyRadicalsWidth}
                  themeClasses={themeClasses}
                />
              </div>
            </div>

            {/* ツールバー項目の並び替え・表示/非表示（M3） */}
            <div className={sectionCardClass}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-sm">ツールバー項目の並び替え・表示 / 非表示</div>
                  <p className={labelMutedClass}>
                    よく使うツールの順番変更や、使わないツール・グリッドボタン・個別図形の非表示を設定できます
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updatePreferences({
                      toolOrder: [...DEFAULT_TOOL_ORDER],
                      hiddenTools: [],
                      hiddenShapes: [],
                    })
                  }
                  className={`px-2.5 py-1 rounded-lg border font-bold text-[11px] cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                >
                  順番と表示を初期化
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                {orderedTools.map((toolId, idx) => {
                  const isHidden = preferences.hiddenTools.includes(toolId);
                  return (
                    <div
                      key={toolId}
                      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border ${
                        isHidden ? 'opacity-60' : ''
                      } ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                    >
                      <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                        <input
                          type="checkbox"
                          checked={!isHidden}
                          onChange={(e) => {
                            const show = e.target.checked;
                            updatePreferences((prev) => ({
                              ...prev,
                              hiddenTools: show
                                ? prev.hiddenTools.filter((t) => t !== toolId)
                                : [...prev.hiddenTools, toolId],
                            }));
                          }}
                          className="accent-emerald-600"
                        />
                        <span className={`font-bold truncate ${isHidden ? 'line-through' : ''}`}>
                          {PRIMARY_TOOL_LABELS[toolId]}
                        </span>
                      </label>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveToolOrder(idx, -1)}
                          aria-label={`${PRIMARY_TOOL_LABELS[toolId]}を前へ`}
                          className={`p-1 rounded border disabled:opacity-30 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border}`}
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === orderedTools.length - 1}
                          onClick={() => handleMoveToolOrder(idx, 1)}
                          aria-label={`${PRIMARY_TOOL_LABELS[toolId]}を後ろへ`}
                          className={`p-1 rounded border disabled:opacity-30 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border}`}
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <label className={`flex items-center justify-between p-2 rounded-lg border cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                <span className="font-bold">方眼・ガイド・下絵・保存メニューボタンを表示</span>
                <input
                  type="checkbox"
                  checked={!preferences.hiddenTools.includes('grid')}
                  onChange={(e) => {
                    const show = e.target.checked;
                    updatePreferences((prev) => ({
                      ...prev,
                      hiddenTools: show
                        ? prev.hiddenTools.filter((t) => t !== 'grid')
                        : [...prev.hiddenTools, 'grid'],
                    }));
                  }}
                  className="accent-emerald-600"
                />
              </label>

              <div className={`rounded-lg border ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                <button
                  type="button"
                  onClick={() => setShowShapeVisibilityPanel((prev) => !prev)}
                  className="w-full px-3 py-2 flex items-center justify-between font-bold cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    {showShapeVisibilityPanel ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                    <span>個別図形ツールの表示設定（{SHAPE_TOOLS.length}種）</span>
                  </span>
                  <span className={`text-[10px] font-mono ${themeClasses.textMuted}`}>
                    非表示: {preferences.hiddenShapes.length}件
                  </span>
                </button>
                {showShapeVisibilityPanel && (
                  <div className="p-2.5 pt-0 space-y-2 border-t border-black/5 dark:border-white/5">
                    <div className="flex justify-end pt-2">
                      <button
                        type="button"
                        onClick={() => updatePreferences({ hiddenShapes: [] })}
                        className={`px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${themeClasses.cardBg} ${themeClasses.border}`}
                      >
                        すべて表示に戻す
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      {SHAPE_TOOLS.map((shape) => {
                        const isHidden = preferences.hiddenShapes.includes(shape.id);
                        return (
                          <label
                            key={shape.id}
                            className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded border cursor-pointer text-[11px] ${
                              isHidden ? 'opacity-50 line-through' : ''
                            } ${themeClasses.cardBg} ${themeClasses.border}`}
                          >
                            <span className="truncate font-medium">{shape.label.split(' ')[0]}</span>
                            <input
                              type="checkbox"
                              checked={!isHidden}
                              onChange={(e) => {
                                const show = e.target.checked;
                                updatePreferences((prev) => ({
                                  ...prev,
                                  hiddenShapes: show
                                    ? prev.hiddenShapes.filter((s) => s !== shape.id)
                                    : [...prev.hiddenShapes, shape.id],
                                }));
                              }}
                              className="accent-emerald-600"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: 操作・ショートカット */}
        {activeTab === 'input' && (
          <div className="space-y-3.5">
            <div className={sectionCardClass}>
              <div>
                <div className="font-bold text-sm">入力デバイスプロファイル</div>
                <p className={labelMutedClass}>
                  使用機材に合わせて筆圧・手ブレ補正・誤接触防止・ルーペを一括設定します。「カスタム」ではブラシ切替時も自分好みの設定を維持できます。
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {INPUT_PROFILE_CONFIGS.map((cfg) => {
                  const active = preferences.inputProfile === cfg.id;
                  return (
                    <button
                      key={cfg.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectInputProfile(cfg.id)}
                      className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                        active
                          ? themeClasses.activeTool
                          : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                      }`}
                    >
                      <div className="font-bold text-xs">{cfg.label}</div>
                      <div className={`text-[11px] mt-0.5 leading-snug ${active ? 'opacity-90' : themeClasses.textMuted}`}>
                        {cfg.description}
                      </div>
                    </button>
                  );
                })}
                <button
                  type="button"
                  aria-pressed={preferences.inputProfile === 'custom'}
                  onClick={() => handleSelectInputProfile('custom')}
                  className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                    preferences.inputProfile === 'custom'
                      ? themeClasses.activeTool
                      : `${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`
                  }`}
                >
                  <div className="font-bold text-xs">カスタム（自由設定）</div>
                  <div
                    className={`text-[11px] mt-0.5 leading-snug ${
                      preferences.inputProfile === 'custom' ? 'opacity-90' : themeClasses.textMuted
                    }`}
                  >
                    筆圧・手ブレ補正・誤接触防止・ルーペを自分で組み合わせ
                  </div>
                </button>
              </div>

              {preferences.inputProfile === 'custom' && (
                <div className={`p-3 rounded-lg border space-y-3 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                  <div className="font-bold text-xs">カスタムプロファイル詳細設定</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <div className="font-bold text-[11px]">筆圧感度</div>
                      <div className="grid grid-cols-4 gap-1">
                        {(
                          [
                            { id: 'high', label: '高' },
                            { id: 'normal', label: '標準' },
                            { id: 'low', label: '弱' },
                            { id: 'off', label: 'OFF' },
                          ] as const
                        ).map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            aria-pressed={preferences.customInputProfile.pressureSensitivity === p.id}
                            onClick={() => handleUpdateCustomInputProfile({ pressureSensitivity: p.id })}
                            className={`py-1.5 rounded border font-bold text-[11px] cursor-pointer ${
                              preferences.customInputProfile.pressureSensitivity === p.id
                                ? themeClasses.activeTool
                                : `${themeClasses.cardBg} ${themeClasses.border}`
                            }`}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <SliderRow
                      label="手ブレ補正強度"
                      value={preferences.customInputProfile.smoothingIntensity}
                      unit="%"
                      min={0}
                      max={100}
                      step={5}
                      onChange={(val) => handleUpdateCustomInputProfile({ smoothingIntensity: val })}
                      themeClasses={themeClasses}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <div className="font-bold text-[11px]">パームリジェクション</div>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: 'auto', label: '自動' },
                            { id: 'strict_pen_only', label: 'ペン専用' },
                            { id: 'off', label: 'OFF' },
                          ] as const
                        ).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            aria-pressed={preferences.customInputProfile.palmRejectionMode === m.id}
                            onClick={() => handleUpdateCustomInputProfile({ palmRejectionMode: m.id })}
                            className={`py-1.5 rounded border font-bold text-[11px] cursor-pointer ${
                              preferences.customInputProfile.palmRejectionMode === m.id
                                ? themeClasses.activeTool
                                : `${themeClasses.cardBg} ${themeClasses.border}`
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className={`flex items-center justify-between p-2 rounded-lg border cursor-pointer ${themeClasses.cardBg} ${themeClasses.border}`}>
                      <span className="font-bold">タッチ精細ルーペを表示</span>
                      <input
                        type="checkbox"
                        checked={preferences.customInputProfile.showTouchLoupe}
                        onChange={(e) => handleUpdateCustomInputProfile({ showTouchLoupe: e.target.checked })}
                        className="accent-emerald-600"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>

            <div className={sectionCardClass}>
              <div className="font-bold text-sm">ホイール・タッチジェスチャー・移動量</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <div className="font-bold">マウスホイールの通常動作</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      aria-pressed={preferences.wheelBehavior === 'pan'}
                      onClick={() =>
                        updatePreferences((prev) => ({
                          ...prev,
                          wheelBehavior: 'pan',
                          customInputProfile:
                            prev.inputProfile === 'custom'
                              ? { ...prev.customInputProfile, wheelBehavior: 'pan' }
                              : prev.customInputProfile,
                        }))
                      }
                      className={`py-2 px-2 rounded-lg border font-bold cursor-pointer ${
                        preferences.wheelBehavior === 'pan'
                          ? themeClasses.activeTool
                          : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                      }`}
                    >
                      スクロール（標準）
                    </button>
                    <button
                      type="button"
                      aria-pressed={preferences.wheelBehavior === 'zoom'}
                      onClick={() =>
                        updatePreferences((prev) => ({
                          ...prev,
                          wheelBehavior: 'zoom',
                          customInputProfile:
                            prev.inputProfile === 'custom'
                              ? { ...prev.customInputProfile, wheelBehavior: 'zoom' }
                              : prev.customInputProfile,
                        }))
                      }
                      className={`py-2 px-2 rounded-lg border font-bold cursor-pointer ${
                        preferences.wheelBehavior === 'zoom'
                          ? themeClasses.activeTool
                          : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                      }`}
                    >
                      拡大・縮小（CAD風）
                    </button>
                  </div>
                  <p className={labelMutedClass}>Ctrl / ⌘ + ホイール時は常に逆側の動作になります</p>
                </div>

                <div className="space-y-2">
                  <SliderRow
                    label="ホイールズーム感度"
                    value={preferences.zoomSensitivity}
                    formatValue={(v) => v.toFixed(2)}
                    unit="x"
                    min={0.5}
                    max={2.0}
                    step={0.05}
                    onChange={(val) => updatePreferences({ zoomSensitivity: val })}
                    themeClasses={themeClasses}
                  />
                  <label className="flex items-center gap-2 cursor-pointer font-semibold">
                    <input
                      type="checkbox"
                      checked={preferences.invertZoomDirection}
                      onChange={(e) => updatePreferences({ invertZoomDirection: e.target.checked })}
                      className="accent-emerald-600"
                    />
                    <span>ズーム方向を反転する</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <label className={`flex items-center justify-between p-2 rounded-lg border cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                  <span className="font-bold">2本指タップで「元に戻す」</span>
                  <input
                    type="checkbox"
                    checked={preferences.enableTwoFingerUndo}
                    onChange={(e) =>
                      updatePreferences((prev) => ({
                        ...prev,
                        enableTwoFingerUndo: e.target.checked,
                        customInputProfile:
                          prev.inputProfile === 'custom'
                            ? { ...prev.customInputProfile, enableTwoFingerUndo: e.target.checked }
                            : prev.customInputProfile,
                      }))
                    }
                    className="accent-emerald-600"
                  />
                </label>
                <label className={`flex items-center justify-between p-2 rounded-lg border cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                  <span className="font-bold">3本指タップで「やり直す」</span>
                  <input
                    type="checkbox"
                    checked={preferences.enableThreeFingerRedo}
                    onChange={(e) =>
                      updatePreferences((prev) => ({
                        ...prev,
                        enableThreeFingerRedo: e.target.checked,
                        customInputProfile:
                          prev.inputProfile === 'custom'
                            ? { ...prev.customInputProfile, enableThreeFingerRedo: e.target.checked }
                            : prev.customInputProfile,
                      }))
                    }
                    className="accent-emerald-600"
                  />
                </label>
              </div>

              <div className="pt-1">
                <SliderRow
                  label="長押しコンテキストメニュー判定時間 (ms)"
                  value={preferences.longPressDelayMs}
                  unit="ms"
                  min={200}
                  max={1500}
                  step={50}
                  onChange={(val) => updatePreferences({ longPressDelayMs: val })}
                  themeClasses={themeClasses}
                />
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1">
                <div>
                  <label className={`block font-bold mb-1 ${themeClasses.textMuted}`}>矢印キー移動 (unit)</label>
                  <input
                    type="number"
                    min={0.1}
                    max={100}
                    step={0.5}
                    value={preferences.nudgeStep}
                    onChange={(e) => updatePreferences({ nudgeStep: Number(e.target.value) })}
                    className={`w-full px-2 py-1.5 rounded-lg border font-mono tabular-nums text-xs ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                  />
                </div>
                <div>
                  <label className={`block font-bold mb-1 ${themeClasses.textMuted}`}>Shift + 矢印 (unit)</label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    step={1}
                    value={preferences.nudgeShiftStep}
                    onChange={(e) => updatePreferences({ nudgeShiftStep: Number(e.target.value) })}
                    className={`w-full px-2 py-1.5 rounded-lg border font-mono tabular-nums text-xs ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                  />
                </div>
                <div>
                  <label className={`block font-bold mb-1 ${themeClasses.textMuted}`}>Alt + 矢印 (unit)</label>
                  <input
                    type="number"
                    min={0.05}
                    max={10}
                    step={0.05}
                    value={preferences.nudgeAltStep}
                    onChange={(e) => updatePreferences({ nudgeAltStep: Number(e.target.value) })}
                    className={`w-full px-2 py-1.5 rounded-lg border font-mono tabular-nums text-xs ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                  />
                </div>
              </div>
            </div>

            <div className={sectionCardClass}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-sm">キーボードショートカット設定</div>
                  <p className={labelMutedClass}>
                    全 {SHORTCUT_ACTION_META.length} 項目のキー割り当てを変更できます。ボタンをクリックして新しいキーを押してください。
                  </p>
                </div>
                <div className="flex items-center gap-1 flex-wrap">
                  {(
                    [
                      { id: 'default', label: '標準' },
                      { id: 'illustrator', label: 'Illustrator風' },
                      { id: 'clipstudio', label: 'クリスタ風' },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={preferences.shortcutPreset === p.id}
                      onClick={() => handleSelectShortcutPreset(p.id)}
                      className={`px-2 py-1 rounded-md border font-bold whitespace-nowrap cursor-pointer ${
                        preferences.shortcutPreset === p.id
                          ? themeClasses.activeTool
                          : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => handleSelectShortcutPreset('default')}
                    className={`px-2 py-1 rounded-md border font-bold whitespace-nowrap cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                  >
                    すべて初期化
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-1 flex-wrap">
                {SHORTCUT_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={shortcutCategory === cat.id}
                    onClick={() => setShortcutCategory(cat.id)}
                    className={`px-2 py-1 rounded-md border text-[11px] font-bold cursor-pointer ${
                      shortcutCategory === cat.id
                        ? themeClasses.activeTool
                        : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              {shortcutConflictMsg && (
                <div className="px-2.5 py-1.5 rounded-lg border border-amber-400 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 font-semibold">
                  {shortcutConflictMsg}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-64 overflow-y-auto pr-1 custom-scrollbar">
                {visibleShortcuts.map((meta) => {
                  const combo = resolveShortcutCombo(preferences, meta.id);
                  const isCapturing = capturingActionId === meta.id;
                  return (
                    <div
                      key={meta.id}
                      className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                    >
                      <span className="font-medium truncate">{meta.label}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setShortcutConflictMsg(null);
                          setCapturingActionId(isCapturing ? null : meta.id);
                        }}
                        onKeyDown={(e) => {
                          if (isCapturing) handleCaptureKeyDown(e, meta.id);
                        }}
                        onBlur={() => {
                          if (isCapturing) setCapturingActionId(null);
                        }}
                        className={`px-2 py-1 rounded border font-mono font-bold text-[11px] whitespace-nowrap shrink-0 cursor-pointer ${
                          isCapturing
                            ? 'bg-amber-500 text-stone-950 border-amber-600'
                            : `${themeClasses.cardBg} ${themeClasses.border}`
                        }`}
                        title="クリックして変更（Escでキャンセル）"
                      >
                        {isCapturing ? 'キーを入力...' : formatShortcutComboText(combo)}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: キャンバス表示 */}
        {activeTab === 'canvas' && (
          <div className="space-y-3.5">
            <div className={sectionCardClass}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex-1 min-w-[220px] space-y-2.5">
                  <div>
                    <div className="font-bold text-sm">アンカー点・ベジェハンドルの見た目</div>
                    <p className={labelMutedClass}>
                      ズーム倍率に依存せず、ノードや制御点の表示サイズと配色を調整できます
                    </p>
                  </div>

                  <SliderRow
                    label="アンカー表示サイズ倍率"
                    value={preferences.anchorScale}
                    formatValue={(v) => v.toFixed(2)}
                    unit="x"
                    min={0.6}
                    max={1.6}
                    step={0.05}
                    onChange={(val) => updatePreferences({ anchorScale: val })}
                    themeClasses={themeClasses}
                  />

                  <div className="flex items-center gap-1.5 flex-wrap">
                    {[
                      { label: '極小 (0.65x)', val: 0.65 },
                      { label: '小さめ (0.8x)', val: 0.8 },
                      { label: '標準 (1.0x)', val: 1.0 },
                      { label: '大きめ (1.3x)', val: 1.3 },
                    ].map((preset) => (
                      <button
                        key={preset.val}
                        type="button"
                        aria-pressed={Math.abs(preferences.anchorScale - preset.val) < 0.02}
                        onClick={() => updatePreferences({ anchorScale: preset.val })}
                        className={`px-2 py-1 rounded border text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                          Math.abs(preferences.anchorScale - preset.val) < 0.02
                            ? themeClasses.activeTool
                            : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Live Anchor Preview */}
                <div
                  className={`w-full sm:w-44 h-24 rounded-lg border flex flex-col items-center justify-center shrink-0 ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                >
                  <svg width="130" height="62" viewBox="0 0 130 62" aria-label="アンカー表示プレビュー">
                    <path d="M 15 48 Q 65 10 115 48" fill="none" stroke={anchorPalette.handleLine} strokeWidth="1.5" />
                    <line x1="65" y1="29" x2="28" y2="16" stroke={anchorPalette.handleLineSelected} strokeWidth="1" strokeDasharray="3 2" />
                    <line x1="65" y1="29" x2="102" y2="16" stroke={anchorPalette.handleLineSelected} strokeWidth="1" strokeDasharray="3 2" />
                    <circle cx="28" cy="16" r={2.2 * preferences.anchorScale} fill={anchorPalette.handleFill} stroke="#ffffff" strokeWidth="1" />
                    <circle cx="102" cy="16" r={2.2 * preferences.anchorScale} fill={anchorPalette.handleFill} stroke="#ffffff" strokeWidth="1" />
                    <circle cx="65" cy="29" r={3.2 * preferences.anchorScale} fill={anchorPalette.cleanFill} stroke={anchorPalette.stroke} strokeWidth="1" />
                    <rect
                      x={15 - 2.6 * preferences.anchorScale}
                      y={48 - 2.6 * preferences.anchorScale}
                      width={5.2 * preferences.anchorScale}
                      height={5.2 * preferences.anchorScale}
                      rx={0.6}
                      fill={anchorPalette.cornerFill}
                      stroke={anchorPalette.stroke}
                      strokeWidth="1"
                    />
                    <circle
                      cx="115"
                      cy="48"
                      r={3.2 * preferences.anchorScale}
                      fill={anchorPalette.selectedFill}
                      stroke={anchorPalette.stroke}
                      strokeWidth="1"
                    />
                    <circle
                      cx="115"
                      cy="48"
                      r={5.2 * preferences.anchorScale}
                      fill="none"
                      stroke={anchorPalette.selectedRing}
                      strokeWidth="1.2"
                      strokeDasharray="2.5 1.8"
                    />
                  </svg>
                  <span className={`text-[10px] font-mono tabular-nums ${themeClasses.textMuted}`}>
                    プレビュー ({preferences.anchorScale.toFixed(2)}x)
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <div className="font-bold">アンカー配色テーマ</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(
                    [
                      { id: 'default', label: '標準ブルー' },
                      { id: 'high_contrast', label: '高コントラスト' },
                      { id: 'monochrome', label: 'モノクロ' },
                      { id: 'warm', label: 'ウォーム（目に優しい）' },
                    ] as { id: AnchorColorTheme; label: string }[]
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={preferences.anchorColorTheme === t.id}
                      onClick={() => updatePreferences({ anchorColorTheme: t.id })}
                      className={`py-2 px-2 rounded-lg border font-bold cursor-pointer whitespace-nowrap ${
                        preferences.anchorColorTheme === t.id
                          ? themeClasses.activeTool
                          : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* ペンモード・ノード表示の標準設定（M4） */}
            <div className={sectionCardClass}>
              <div>
                <div className="font-bold text-sm">ペン・ノード表示の初期設定</div>
                <p className={labelMutedClass}>
                  変更すると即時反映され、次回起動時もこの状態で開始します
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <div className="font-bold">標準ペンモード</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'bezier', label: '曲線 (ベジェ)' },
                        { id: 'corner', label: '直線 (角)' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={preferences.defaultPenMode === m.id}
                        onClick={() => {
                          updatePreferences({ defaultPenMode: m.id });
                          setStorageItem(STORAGE_KEYS.PEN_MODE, m.id);
                          dispatchLocalPrefsChanged([STORAGE_KEYS.PEN_MODE.primary]);
                        }}
                        className={`py-2 px-2 rounded-lg border font-bold cursor-pointer ${
                          preferences.defaultPenMode === m.id
                            ? themeClasses.activeTool
                            : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="font-bold">ノード表示の既定</div>
                  <label className={`flex items-center justify-between p-2 rounded-lg border cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                    <span className="font-bold">ノード点を表示</span>
                    <input
                      type="checkbox"
                      checked={preferences.defaultShowNodes}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        updatePreferences({ defaultShowNodes: checked });
                        setBooleanStorageItem(STORAGE_KEYS.SHOW_NODES, checked);
                        dispatchLocalPrefsChanged([STORAGE_KEYS.SHOW_NODES.primary]);
                      }}
                      className="accent-emerald-600"
                    />
                  </label>
                </div>

                <div className="space-y-1.5">
                  <div className="font-bold">ノード表示スタイル</div>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'clean', label: 'すっきり' },
                        { id: 'full', label: '全点' },
                        { id: 'selected_only', label: '選択中' },
                      ] as const
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        aria-pressed={preferences.defaultNodeStyle === st.id}
                        onClick={() => {
                          updatePreferences({ defaultNodeStyle: st.id });
                          setStorageItem(STORAGE_KEYS.NODE_STYLE, st.id);
                          dispatchLocalPrefsChanged([STORAGE_KEYS.NODE_STYLE.primary]);
                        }}
                        className={`py-2 px-1.5 rounded-lg border font-bold cursor-pointer ${
                          preferences.defaultNodeStyle === st.id
                            ? themeClasses.activeTool
                            : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className={sectionCardClass}>
              <div className="font-bold text-sm">スナップ・ガイド枠・輪郭線</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <SliderRow
                  label="スナップ吸着距離（画面ピクセル）"
                  value={preferences.snapThresholdPx}
                  unit="px"
                  min={4}
                  max={24}
                  step={1}
                  onChange={(val) => updatePreferences({ snapThresholdPx: val })}
                  themeClasses={themeClasses}
                />
                <SliderRow
                  label="輪郭表示モードの線幅"
                  value={preferences.outlineStrokeWidth}
                  formatValue={(v) => v.toFixed(1)}
                  unit="px"
                  min={1.0}
                  max={3.0}
                  step={0.1}
                  onChange={(val) => updatePreferences({ outlineStrokeWidth: val })}
                  themeClasses={themeClasses}
                />
                <SliderRow
                  label="漢字字面枠のサイズ比率"
                  value={Math.round(preferences.kanjiFrameRatio * 100)}
                  unit="%"
                  min={70}
                  max={95}
                  step={1}
                  onChange={(val) => updatePreferences({ kanjiFrameRatio: val / 100 })}
                  themeClasses={themeClasses}
                />
                <SliderRow
                  label="かな字面枠のサイズ比率"
                  value={Math.round(preferences.kanaFrameRatio * 100)}
                  unit="%"
                  min={65}
                  max={90}
                  step={1}
                  onChange={(val) => updatePreferences({ kanaFrameRatio: val / 100 })}
                  themeClasses={themeClasses}
                />
              </div>
            </div>

            {/* ブラシ幅・消しゴム・ルーペ・ズーム設定（L5, L6, L7） */}
            <div className={sectionCardClass}>
              <div className="font-bold text-sm">ブラシ初期幅・消しゴム・ルーペ・ズーム範囲</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold">初回ブラシ幅の指定</span>
                    <label className="flex items-center gap-1.5 cursor-pointer text-[11px] font-semibold">
                      <input
                        type="checkbox"
                        checked={preferences.defaultBrushWidth !== null}
                        onChange={(e) =>
                          updatePreferences({ defaultBrushWidth: e.target.checked ? 38 : null })
                        }
                        className="accent-emerald-600"
                      />
                      <span>固定幅を使う</span>
                    </label>
                  </div>
                  <SliderRow
                    label="固定時の初期ブラシ幅"
                    value={preferences.defaultBrushWidth ?? 38}
                    unit="u"
                    min={4}
                    max={150}
                    step={2}
                    disabled={preferences.defaultBrushWidth === null}
                    onChange={(val) => updatePreferences({ defaultBrushWidth: val })}
                    themeClasses={themeClasses}
                    hint={preferences.defaultBrushWidth === null ? '各ペン種ごとの標準幅を使用します' : '保存値が無いスタイル切替時に適用されます'}
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold">消しゴムサイズ設定</span>
                    <button
                      type="button"
                      onClick={() => {
                        setStorageItem(STORAGE_KEYS.ERASER_SIZE, String(preferences.defaultEraserSize));
                        dispatchLocalPrefsChanged([STORAGE_KEYS.ERASER_SIZE.primary]);
                        onShowToast?.(`現在の消しゴム幅を ${preferences.defaultEraserSize} に設定しました`, 'info');
                      }}
                      className={`px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                    >
                      今すぐ適用
                    </button>
                  </div>
                  <SliderRow
                    label="起動時の標準消しゴム幅"
                    value={preferences.defaultEraserSize}
                    unit="px"
                    min={8}
                    max={160}
                    step={2}
                    onChange={(val) => updatePreferences({ defaultEraserSize: val })}
                    themeClasses={themeClasses}
                  />
                  <SliderRow
                    label="消しゴムサイズ変更刻み (Shift+[ / ])"
                    value={preferences.eraserSizeStep}
                    unit="px"
                    min={1}
                    max={20}
                    step={1}
                    onChange={(val) => updatePreferences({ eraserSizeStep: val })}
                    themeClasses={themeClasses}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2 border-t border-black/5 dark:border-white/5">
                <SliderRow
                  label="タッチ精細ルーペの表示サイズ"
                  value={preferences.touchLoupeSize}
                  unit="px"
                  min={80}
                  max={200}
                  step={4}
                  onChange={(val) => updatePreferences({ touchLoupeSize: val })}
                  themeClasses={themeClasses}
                />
                <SliderRow
                  label="キーによるズーム倍率刻み (+ / -)"
                  value={preferences.zoomStepFactor}
                  formatValue={(v) => v.toFixed(2)}
                  unit="x"
                  min={1.05}
                  max={2.0}
                  step={0.05}
                  onChange={(val) => updatePreferences({ zoomStepFactor: val })}
                  themeClasses={themeClasses}
                />
                <SliderRow
                  label="最小ズーム下限"
                  value={preferences.minZoom}
                  formatValue={(v) => v.toFixed(2)}
                  unit="x"
                  min={0.05}
                  max={0.5}
                  step={0.05}
                  onChange={(val) => updatePreferences({ minZoom: val })}
                  themeClasses={themeClasses}
                />
                <SliderRow
                  label="最大ズーム上限"
                  value={preferences.maxZoom}
                  formatValue={(v) => v.toFixed(0)}
                  unit="x"
                  min={4}
                  max={64}
                  step={2}
                  onChange={(val) => updatePreferences({ maxZoom: val })}
                  themeClasses={themeClasses}
                />
                <SliderRow
                  label="フィット表示の余白（狭い画面）"
                  value={preferences.fitPaddingCompact}
                  unit="px"
                  min={4}
                  max={80}
                  step={2}
                  onChange={(val) => updatePreferences({ fitPaddingCompact: val })}
                  themeClasses={themeClasses}
                />
                <SliderRow
                  label="フィット表示の余白（広い画面）"
                  value={preferences.fitPaddingWide}
                  unit="px"
                  min={8}
                  max={120}
                  step={2}
                  onChange={(val) => updatePreferences({ fitPaddingWide: val })}
                  themeClasses={themeClasses}
                />
              </div>
            </div>

            {/* カスタムキャンバス配色（L4） */}
            <div className={sectionCardClass}>
              <div>
                <div className="font-bold text-sm">キャンバス配色の個別上書き</div>
                <p className={labelMutedClass}>
                  未指定時は選択中テーマの標準配色が使われます。「標準に戻す」でいつでも解除できます
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {(
                  [
                    { key: 'canvasGridColor', label: '方眼グリッド線色', fallback: isLight ? '#059669' : '#34d399' },
                    { key: 'canvasBgColor', label: '字枠（EMボックス）背景色', fallback: isLight ? '#ffffff' : '#161f19' },
                    { key: 'canvasGlyphFillColor', label: '文字の塗り色', fallback: isLight ? '#1c1917' : '#e7e5e4' },
                    { key: 'canvasGlyphStrokeColor', label: '輪郭線の色', fallback: isLight ? '#059669' : '#34d399' },
                  ] as const
                ).map((item) => {
                  const val = preferences[item.key];
                  return (
                    <div
                      key={item.key}
                      className={`flex items-center justify-between gap-2 p-2 rounded-lg border ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                    >
                      <span className="font-bold truncate">{item.label}</span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="color"
                          aria-label={item.label}
                          value={val || item.fallback}
                          onChange={(e) => updatePreferences({ [item.key]: e.target.value })}
                          className="w-8 h-7 rounded border cursor-pointer"
                        />
                        {val ? (
                          <button
                            type="button"
                            onClick={() => updatePreferences({ [item.key]: '' })}
                            className={`px-2 py-1 rounded border text-[10px] font-bold cursor-pointer ${themeClasses.cardBg} ${themeClasses.border}`}
                          >
                            標準に戻す
                          </button>
                        ) : (
                          <span className={`text-[10px] font-mono ${themeClasses.textMuted}`}>テーマ標準</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: マイセット・定型 */}
        {activeTab === 'workflow' && (
          <div className="space-y-3.5">
            {/* 書き出しファイル名テンプレート（M7） */}
            <div className={sectionCardClass}>
              <div>
                <div className="font-bold text-sm">フォント書き出しファイル名の命名規則</div>
                <p className={labelMutedClass}>
                  書き出しモーダルや共有時のファイル名パターンを指定できます。使用可能変数: <code className="font-mono">{'{family}'}</code> / <code className="font-mono">{'{style}'}</code> / <code className="font-mono">{'{version}'}</code>
                </p>
              </div>
              <div className="space-y-2">
                <input
                  type="text"
                  value={preferences.exportFilenamePattern}
                  maxLength={80}
                  onChange={(e) => updatePreferences({ exportFilenamePattern: e.target.value })}
                  placeholder="{family}-{style}"
                  className={`w-full px-2.5 py-1.5 rounded-lg border font-mono text-xs ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {['{family}-{style}', '{family}-{style}-v{version}', '{family}'].map((pat) => (
                      <button
                        key={pat}
                        type="button"
                        onClick={() => updatePreferences({ exportFilenamePattern: pat })}
                        className={`px-2 py-0.5 rounded border font-mono text-[10.5px] cursor-pointer ${
                          preferences.exportFilenamePattern === pat
                            ? themeClasses.activeTool
                            : `${themeClasses.subtoolbarBg} ${themeClasses.border}`
                        }`}
                      >
                        {pat}
                      </button>
                    ))}
                  </div>
                  <span className={`text-[11px] font-mono ${themeClasses.textMuted}`}>
                    出力例: {previewExportPattern(preferences.exportFilenamePattern)}
                  </span>
                </div>
              </div>
            </div>

            <div className={sectionCardClass}>
              <div>
                <div className="font-bold text-sm">マイ文字セット（作字グリッドのカスタム分類）</div>
                <p className={labelMutedClass}>
                  よく使う記号や制作対象だけの文字セットを作成すると、左パネルの分類からいつでも開けます
                </p>
              </div>

              <form onSubmit={handleAddCharSet} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={newSetName}
                  onChange={(e) => setNewSetName(e.target.value)}
                  placeholder="セット名 (例: SNSよく使う記号)"
                  maxLength={40}
                  className={`sm:col-span-4 px-2.5 py-1.5 rounded-lg border text-xs ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                />
                <input
                  type="text"
                  value={newSetChars}
                  onChange={(e) => setNewSetChars(e.target.value)}
                  placeholder="収録する文字を連続入力 (例: あいうえお!?♪★)"
                  className={`sm:col-span-6 px-2.5 py-1.5 rounded-lg border text-xs ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                />
                <button
                  type="submit"
                  className={`sm:col-span-2 py-1.5 px-3 rounded-lg font-bold flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap ${themeClasses.accentBtn}`}
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>追加</span>
                </button>
              </form>

              {preferences.customCharSets.length === 0 ? (
                <div className={`p-3 rounded-lg border text-center ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textMuted}`}>
                  まだマイ文字セットはありません。上のフォームから作成できます。
                </div>
              ) : (
                <div className="space-y-1.5">
                  {preferences.customCharSets.map((set) => {
                    const isEditing = editingSetId === set.id;
                    return (
                      <div
                        key={set.id}
                        className={`p-2.5 rounded-lg border ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                      >
                        {isEditing ? (
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                            <input
                              type="text"
                              value={editSetName}
                              onChange={(e) => setEditSetName(e.target.value)}
                              className={`sm:col-span-4 px-2 py-1 rounded border text-xs ${themeClasses.cardBg} ${themeClasses.border}`}
                            />
                            <input
                              type="text"
                              value={editSetChars}
                              onChange={(e) => setEditSetChars(e.target.value)}
                              className={`sm:col-span-6 px-2 py-1 rounded border text-xs ${themeClasses.cardBg} ${themeClasses.border}`}
                            />
                            <div className="sm:col-span-2 flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => handleSaveEditCharSet(set.id)}
                                className={`px-2 py-1 rounded font-bold cursor-pointer ${themeClasses.accentBtn}`}
                                title="保存"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="font-bold flex items-center gap-2">
                                <span className="truncate">{set.name}</span>
                                <span className={`font-mono tabular-nums text-[10px] ${themeClasses.textMuted}`}>
                                  ({[...set.chars].length}字)
                                </span>
                              </div>
                              <div className={`text-[11px] truncate mt-0.5 ${themeClasses.textMuted}`}>
                                {set.chars}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingSetId(set.id);
                                  setEditSetName(set.name);
                                  setEditSetChars(set.chars);
                                }}
                                className={`p-1.5 rounded border cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                                title="編集"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteCustomCharSet(set.id)}
                                className="p-1.5 rounded border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                                title="削除"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className={sectionCardClass}>
              <div>
                <div className="font-bold text-sm">保存済みの一括正規化プリセット</div>
                <p className={labelMutedClass}>
                  「サイズ・太さ統一」モーダル内で保存したカスタム定型設定を管理します
                </p>
              </div>
              {preferences.batchPresets.length === 0 ? (
                <div className={`p-3 rounded-lg border text-center ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.textMuted}`}>
                  保存済みの一括プリセットはまだありません。「サイズ・太さ統一」画面から現在の設定を保存できます。
                </div>
              ) : (
                <div className="space-y-1.5">
                  {preferences.batchPresets.map((preset) => (
                    <div
                      key={preset.id}
                      className={`flex items-center justify-between gap-2 p-2.5 rounded-lg border ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                    >
                      <div className="min-w-0">
                        <div className="font-bold truncate">{preset.name}</div>
                        <div className={`text-[10.5px] font-mono tabular-nums ${themeClasses.textMuted}`}>
                          {preset.config.scaleMode === 'scalePercentage'
                            ? `倍率 ${preset.config.scalePercentX}%×${preset.config.scalePercentY}%`
                            : `枠 ${preset.config.targetWidth}×${preset.config.targetHeight}`}
                          {' · '}
                          太さ {preset.config.weightDelta >= 0 ? `+${preset.config.weightDelta}` : preset.config.weightDelta}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteBatchPreset(preset.id)}
                        className="p-1.5 rounded border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        title="削除"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 5: 保存・復元 */}
        {activeTab === 'backup' && (
          <div className="space-y-3.5">
            {/* 自動保存・Undo履歴・通知トースト設定（L9, L10, L11） */}
            <div className={sectionCardClass}>
              <div>
                <div className="font-bold text-sm">自動保存・履歴上限・通知表示</div>
                <p className={labelMutedClass}>
                  作業データの自動保存タイミング、Undo/Redo 履歴の保持上限、通知メッセージの表示時間・件数を調整します
                </p>
              </div>

              <label className={`flex items-center justify-between p-2.5 rounded-lg border cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                <div>
                  <div className="font-bold">プロジェクトの自動保存を有効にする</div>
                  <div className={labelMutedClass}>OFFにした場合はヘッダーの保存ボタン等から手動で保存してください</div>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.autoSaveEnabled}
                  onChange={(e) => updatePreferences({ autoSaveEnabled: e.target.checked })}
                  className="accent-emerald-600"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <SliderRow
                  label="自動保存の待機時間"
                  value={preferences.autoSaveIntervalMs}
                  unit="ms"
                  min={500}
                  max={30000}
                  step={500}
                  disabled={!preferences.autoSaveEnabled}
                  onChange={(val) => updatePreferences({ autoSaveIntervalMs: val })}
                  themeClasses={themeClasses}
                />
                <SliderRow
                  label="通知トースト表示時間"
                  value={preferences.toastDurationMs}
                  unit="ms"
                  min={1000}
                  max={10000}
                  step={200}
                  onChange={(val) => updatePreferences({ toastDurationMs: val })}
                  themeClasses={themeClasses}
                />
                <SliderRow
                  label="通知の最大同時表示件数"
                  value={preferences.toastMaxCount}
                  unit="件"
                  min={1}
                  max={6}
                  step={1}
                  onChange={(val) => updatePreferences({ toastMaxCount: val })}
                  themeClasses={themeClasses}
                />
                <SliderRow
                  label="文字ごとの履歴保持上限 (文字数)"
                  value={preferences.maxHistoryGlyphs}
                  unit="字"
                  min={20}
                  max={500}
                  step={10}
                  onChange={(val) => updatePreferences({ maxHistoryGlyphs: val })}
                  themeClasses={themeClasses}
                />
                <SliderRow
                  label="履歴メモリの容量上限"
                  value={preferences.maxHistoryBytesMb}
                  unit="MB"
                  min={8}
                  max={128}
                  step={4}
                  onChange={(val) => updatePreferences({ maxHistoryBytesMb: val })}
                  themeClasses={themeClasses}
                />
                <SliderRow
                  label="一括処理/プロジェクト履歴上限"
                  value={preferences.maxProjectHistoryEntries}
                  unit="件"
                  min={10}
                  max={200}
                  step={5}
                  onChange={(val) => updatePreferences({ maxProjectHistoryEntries: val })}
                  themeClasses={themeClasses}
                />
              </div>
            </div>

            <div className={sectionCardClass}>
              <div>
                <div className="font-bold text-sm">設定のエクスポート / インポート</div>
                <p className={labelMutedClass}>
                  環境設定（レイアウト・操作・ショートカット・表示チューニング・マイセット・定型）に加えて、テーマ・ツールバー位置・方眼グリッド・ペン/ノード/消しゴム/書き出し設定・サイドバー幅などのローカル設定（{PORTABLE_LOCAL_KEY_LIST.length}項目）とプロジェクト別カスタムガイドラインを JSON で保存・移行できます。フォントの輪郭データ自体は「保存管理・バックアップ」から別途書き出せます。
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleExportPreferencesJson}
                  className={`py-2.5 px-3 rounded-lg border font-bold flex items-center justify-center gap-2 cursor-pointer ${themeClasses.accentBtn}`}
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>設定を書き出す (.json)</span>
                </button>
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className={`py-2.5 px-3 rounded-lg border font-bold flex items-center justify-center gap-2 cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                >
                  <Upload className="w-4 h-4 shrink-0" />
                  <span>設定を読み込む (.json)</span>
                </button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleImportPreferencesFile}
                  className="hidden"
                />
              </div>
            </div>

            <div className={sectionCardClass}>
              <div>
                <div className="font-bold text-sm text-rose-600 dark:text-rose-400">設定のリセット</div>
                <p className={labelMutedClass}>
                  フォントプロジェクト（作成した文字・メタデータ）は保持したまま、初期化範囲を選んで設定を戻せます
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className={`p-3 rounded-lg border space-y-2 flex flex-col justify-between ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                  <div>
                    <div className="font-bold">環境設定のみ初期化</div>
                    <p className={labelMutedClass}>
                      ショートカット・入力プロファイル・表示設定・マイ文字セット等を初期化します。テーマ・方眼グリッド・サイドバー幅・ブラシの直近値はそのまま残ります。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetPreferencesOnly}
                    className={`w-full py-2 px-3 rounded-lg border font-bold flex items-center justify-center gap-1.5 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.activeToolHover}`}
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>環境設定のみ初期値に戻す</span>
                  </button>
                </div>

                <div className={`p-3 rounded-lg border space-y-2 flex flex-col justify-between ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                  <div>
                    <div className="font-bold text-rose-600 dark:text-rose-400">すべてのローカル設定を初期化</div>
                    <p className={labelMutedClass}>
                      環境設定に加えて、テーマ・ツールバー位置・方眼グリッド・サイドバー幅・ペン/ブラシ/消しゴム・カスタムガイドライン等をすべて初期状態へ戻します。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetEverything}
                    className="w-full py-2 px-3 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>すべてのローカル設定を初期化</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
};

export const DEFAULT_PREFS_TAB_COUNT = PREF_TABS.length;
export const DEFAULT_PREFS_FONT_FALLBACK = DEFAULT_USER_PREFERENCES.uiFontFamily;
