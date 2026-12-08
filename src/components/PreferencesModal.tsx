import React, { useRef, useState } from 'react';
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
} from 'lucide-react';
import {
  AnchorColorTheme,
  InputDeviceProfile,
  ShortcutActionId,
  ShortcutPresetId,
  ToolbarPosition,
  UiComplexityMode,
} from '../types';
import { ThemeMode, getThemeClasses, isLightTheme } from '../utils/theme';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import {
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
  resolveShortcutCombo,
} from '../utils/userPreferences';
import { ModalShell } from './modals/ModalShell';
import { ModalFooter } from './modals/ModalFooter';
import { SliderRow } from './modals/SliderRow';
import { requestConfirm } from './modals/ConfirmDialog';
import { STORAGE_KEYS, setBooleanStorageItem, setStorageItem } from '../utils/storageKeys';

export type PreferencesTabId = 'layout' | 'input' | 'canvas' | 'workflow' | 'backup';

export interface PreferencesModalProps {
  isOpen: boolean;
  onClose: () => void;
  theme: ThemeMode;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  initialTab?: PreferencesTabId;
  toolbarPosition?: ToolbarPosition;
  onChangeToolbarPosition?: (pos: ToolbarPosition) => void;
  showSubToolbar?: boolean;
  onToggleSubToolbar?: () => void;
  onApplyInputDeviceProfile?: (config: (typeof INPUT_PROFILE_CONFIGS)[number]) => void;
  onOpenShortcutsModal?: () => void;
}

const PREF_TABS: { id: PreferencesTabId; label: string; icon: React.ReactNode }[] = [
  { id: 'layout', label: '画面・配置', icon: <Sliders className="w-3.5 h-3.5 shrink-0" /> },
  { id: 'input', label: '操作・キー', icon: <Keyboard className="w-3.5 h-3.5 shrink-0" /> },
  { id: 'canvas', label: 'キャンバス表示', icon: <Eye className="w-3.5 h-3.5 shrink-0" /> },
  { id: 'workflow', label: 'マイセット・定型', icon: <FolderKanban className="w-3.5 h-3.5 shrink-0" /> },
  { id: 'backup', label: '保存・復元', icon: <HardDrive className="w-3.5 h-3.5 shrink-0" /> },
];

export const PreferencesModal: React.FC<PreferencesModalProps> = ({
  isOpen,
  onClose,
  theme,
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
    addCustomCharSet,
    updateCustomCharSet,
    deleteCustomCharSet,
    deleteBatchPreset,
  } = useUserPreferences();

  const [activeTab, setActiveTab] = useState<PreferencesTabId>(initialTab);
  const [capturingActionId, setCapturingActionId] = useState<ShortcutActionId | null>(null);
  const [shortcutConflictMsg, setShortcutConflictMsg] = useState<string | null>(null);

  // Workflow: Custom char set draft state
  const [newSetName, setNewSetName] = useState('');
  const [newSetChars, setNewSetChars] = useState('');
  const [editingSetId, setEditingSetId] = useState<string | null>(null);
  const [editSetName, setEditSetName] = useState('');
  const [editSetChars, setEditSetChars] = useState('');

  const importInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const isLight = isLightTheme(theme);
  const themeClasses = getThemeClasses(theme);
  const anchorPalette = getAnchorColorPalette(preferences.anchorColorTheme, true, isLight);

  const sectionCardClass = `rounded-xl border p-3.5 space-y-3 ${themeClasses.cardBg} ${themeClasses.border}`;
  const labelMutedClass = `text-[11px] ${themeClasses.textMuted}`;

  const handleSelectInputProfile = (profileId: Exclude<InputDeviceProfile, 'custom'>) => {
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
    // A 'storage' event does not fire in this document, so notify the
    // running canvas directly: useCanvasLocalPrefs re-reads both keys
    // on this event and applies them without a reload.
    window.dispatchEvent(new CustomEvent('fcs_local_prefs_changed'));
    onApplyInputDeviceProfile?.(config);
    onShowToast?.(`操作プロファイルを「${config.label}」に切り替えました`, 'success');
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
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `fontcreator-preferences-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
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
        `設定ファイルを読み込み、現在のカスタマイズ設定（マイ文字セット ${importedPrefs.customCharSets.length}件・バッチ定型 ${importedPrefs.batchPresets.length}件を含む）を上書きしますか？`
      );
      if (!ok) return;
      updatePreferences(importedPrefs);
      applyPortableLocalSettings(localSettings);
      if (localSettings[STORAGE_KEYS.TOOLBAR_POSITION.primary]) {
        const pos = localSettings[STORAGE_KEYS.TOOLBAR_POSITION.primary];
        if (pos === 'top' || pos === 'left' || pos === 'right') {
          onChangeToolbarPosition?.(pos);
        }
      }
      onShowToast?.('設定ファイルを読み込みました（一部UIは再読み込みで完全反映されます）', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '設定ファイルの読み込みに失敗しました';
      onShowToast?.(msg, 'error');
    }
  };

  const handleResetAllPreferences = async () => {
    const ok = await requestConfirm(
      'カスタマイズ設定（レイアウト・操作・ショートカット・キャンバス表示・マイ文字セット等）を初期状態に戻しますか？'
    );
    if (!ok) return;
    resetPreferences();
    setCapturingActionId(null);
    setShortcutConflictMsg(null);
    onShowToast?.('カスタマイズ設定を初期状態にリセットしました', 'info');
  };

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
                      desc: 'OpenType・文字組み・座標情報を積極表示',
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
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'top', label: '上' },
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
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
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
                    <span>キャンバス上部に詳細バーを表示</span>
                    <span className="font-mono text-[10px]">{showSubToolbar ? 'ON' : 'OFF'}</span>
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="font-bold">文字グリッドの初期表示密度</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'large', label: '大' },
                        { id: 'medium', label: '中（標準）' },
                        { id: 'compact', label: '小（高密度）' },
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
            </div>

            <div className={sectionCardClass}>
              <div className="font-bold text-sm">ツールバー項目の表示 / 非表示（ピン留め・整理）</div>
              <p className={labelMutedClass}>
                使わないツールやシェイプを非表示にしてツールバーをすっきり整頓できます
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                {[
                  { id: 'select', label: '選択ツール' },
                  { id: 'node', label: 'ノード編集' },
                  { id: 'pen', label: 'ペンツール' },
                  { id: 'brush', label: '筆ブラシ' },
                  { id: 'eraser', label: '消しゴム' },
                  { id: 'shape', label: '図形（シェイプ）' },
                  { id: 'ruler', label: '定規ツール' },
                  { id: 'hand', label: '手のひら' },
                ].map((tool) => {
                  const isHidden = preferences.hiddenTools.includes(tool.id);
                  return (
                    <label
                      key={tool.id}
                      className={`flex items-center justify-between p-2 rounded-lg border cursor-pointer ${
                        isHidden ? 'opacity-50 line-through' : ''
                      } ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
                    >
                      <span className="font-bold">{tool.label}</span>
                      <input
                        type="checkbox"
                        checked={!isHidden}
                        onChange={(e) => {
                          const show = e.target.checked;
                          updatePreferences((prev) => {
                            const nextHidden = show
                              ? prev.hiddenTools.filter((t) => t !== tool.id)
                              : [...prev.hiddenTools, tool.id];
                            return { ...prev, hiddenTools: nextHidden };
                          });
                        }}
                        className="accent-emerald-600"
                      />
                    </label>
                  );
                })}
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
                  使用機材に合わせて筆圧・手ブレ補正・誤接触防止・ルーペを一括設定します
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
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
              </div>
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
                      onClick={() => updatePreferences({ wheelBehavior: 'pan' })}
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
                      onClick={() => updatePreferences({ wheelBehavior: 'zoom' })}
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
                    onChange={(e) => updatePreferences({ enableTwoFingerUndo: e.target.checked })}
                    className="accent-emerald-600"
                  />
                </label>
                <label className={`flex items-center justify-between p-2 rounded-lg border cursor-pointer ${themeClasses.subtoolbarBg} ${themeClasses.border}`}>
                  <span className="font-bold">3本指タップで「やり直す」</span>
                  <input
                    type="checkbox"
                    checked={preferences.enableThreeFingerRedo}
                    onChange={(e) => updatePreferences({ enableThreeFingerRedo: e.target.checked })}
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
                    よく使うキー割り当てを変更できます。変更したい項目のボタンをクリックして新しいキーを押してください。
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
                </div>
              </div>

              {shortcutConflictMsg && (
                <div className="px-2.5 py-1.5 rounded-lg border border-amber-400 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 font-semibold">
                  {shortcutConflictMsg}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-60 overflow-y-auto pr-1 custom-scrollbar">
                {SHORTCUT_ACTION_META.map((meta) => {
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
          </div>
        )}

        {/* TAB 4: マイセット・定型 */}
        {activeTab === 'workflow' && (
          <div className="space-y-3.5">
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
            <div className={sectionCardClass}>
              <div>
                <div className="font-bold text-sm">設定のエクスポート / インポート</div>
                <p className={labelMutedClass}>
                  カスタマイズ設定（レイアウト・操作・ショートカット・キャンバス表示・マイ文字セット・一括定型・テーマ）をJSONで保存して、別ブラウザや別端末へ移行できます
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
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-sm text-rose-600 dark:text-rose-400">カスタマイズ設定のリセット</div>
                  <p className={labelMutedClass}>
                    フォントデータ（作成した文字）は保持したまま、環境設定・ショートカット・カスタムセットのみ初期値に戻します
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleResetAllPreferences}
                  className="py-2 px-3 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>初期設定に戻す</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
};
