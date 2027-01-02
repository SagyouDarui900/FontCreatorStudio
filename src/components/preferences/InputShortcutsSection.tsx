import React from 'react';
import {
  ShortcutActionId,
  ShortcutPresetId,
  UserPreferences,
} from '../../types';
import { ThemeClasses } from '../../utils/theme';
import {
  SHORTCUT_ACTION_META,
  SHORTCUT_PRESET_MAPS,
  formatShortcutComboText,
  resolveShortcutCombo,
} from '../../utils/userPreferences';

const SHORTCUT_CATEGORIES: { id: 'all' | 'tools' | 'edit' | 'drawing' | 'view' | 'nav'; label: string }[] = [
  { id: 'all', label: 'すべて' },
  { id: 'tools', label: 'ツール' },
  { id: 'edit', label: '編集・Undo・保存' },
  { id: 'drawing', label: '描画・サイズ' },
  { id: 'view', label: '表示・ズーム' },
  { id: 'nav', label: '移動・ヘルプ' },
];

export interface InputShortcutsSectionProps {
  preferences: UserPreferences;
  updatePreferences: (patch: Partial<UserPreferences> | ((prev: UserPreferences) => UserPreferences)) => void;
  themeClasses: ThemeClasses;
  sectionCardClass: string;
  labelMutedClass: string;
  onSelectShortcutPreset: (presetId: ShortcutPresetId) => void;
  shortcutCategory: 'all' | 'tools' | 'edit' | 'drawing' | 'view' | 'nav';
  setShortcutCategory: (cat: 'all' | 'tools' | 'edit' | 'drawing' | 'view' | 'nav') => void;
  shortcutConflictMsg: string | null;
  setShortcutConflictMsg: (msg: string | null) => void;
  capturingActionId: ShortcutActionId | null;
  setCapturingActionId: (id: ShortcutActionId | null) => void;
  onCaptureKeyDown: (e: React.KeyboardEvent, actionId: ShortcutActionId) => void;
  visibleShortcuts: typeof SHORTCUT_ACTION_META;
}

export const InputShortcutsSection: React.FC<InputShortcutsSectionProps> = ({
  preferences,
  updatePreferences,
  themeClasses,
  sectionCardClass,
  labelMutedClass,
  onSelectShortcutPreset,
  shortcutCategory,
  setShortcutCategory,
  shortcutConflictMsg,
  setShortcutConflictMsg,
  capturingActionId,
  setCapturingActionId,
  onCaptureKeyDown,
  visibleShortcuts,
}) => (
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
            onClick={() => onSelectShortcutPreset(p.id)}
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
          onClick={() => onSelectShortcutPreset('default')}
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
        const presetBaseline =
          preferences.shortcutPreset !== 'default' &&
          preferences.shortcutPreset !== 'custom'
            ? SHORTCUT_PRESET_MAPS[preferences.shortcutPreset]?.[meta.id] ?? meta.defaultCombo
            : meta.defaultCombo;
        const isCustomized = combo !== presetBaseline;
        return (
          <div
            key={meta.id}
            className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
          >
            <span className="font-medium truncate">{meta.label}</span>
            <div className="flex items-center gap-1 shrink-0">
              {isCustomized && (
                <button
                  type="button"
                  onClick={() => {
                    setShortcutConflictMsg(null);
                    updatePreferences((prev) => {
                      const nextCustom = { ...prev.customShortcuts };
                      const presetDefault =
                        prev.shortcutPreset !== 'default' && prev.shortcutPreset !== 'custom'
                          ? SHORTCUT_PRESET_MAPS[prev.shortcutPreset]?.[meta.id]
                          : undefined;
                      if (presetDefault) {
                        nextCustom[meta.id] = presetDefault;
                      } else {
                        delete nextCustom[meta.id];
                      }
                      return { ...prev, customShortcuts: nextCustom };
                    });
                  }}
                  className={`px-1.5 py-1 rounded border text-[10px] font-bold cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
                  title={`既定値 (${formatShortcutComboText(presetBaseline)}) に戻す`}
                  aria-label={`${meta.label}を既定値に戻す`}
                >
                  戻す
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setShortcutConflictMsg(null);
                  setCapturingActionId(isCapturing ? null : meta.id);
                }}
                onKeyDown={(e) => {
                  if (isCapturing) onCaptureKeyDown(e, meta.id);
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
          </div>
        );
      })}
    </div>
  </div>
);
