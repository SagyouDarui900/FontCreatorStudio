import React, { useEffect, useState } from 'react';
import {
  CustomInputProfileConfig,
  InputDeviceProfile,
  ShortcutActionId,
  ShortcutPresetId,
  UserPreferences,
} from '../../types';
import { ThemeClasses } from '../../utils/theme';
import {
  INPUT_PROFILE_CONFIGS,
  SHORTCUT_ACTION_META,
  SHORTCUT_PRESET_MAPS,
  formatShortcutComboText,
  resolveShortcutCombo,
} from '../../utils/userPreferences';
import { SliderRow } from '../modals/SliderRow';

const SHORTCUT_CATEGORIES: { id: 'all' | 'tools' | 'edit' | 'drawing' | 'view' | 'nav'; label: string }[] = [
  { id: 'all', label: 'すべて' },
  { id: 'tools', label: 'ツール' },
  { id: 'edit', label: '編集・Undo・保存' },
  { id: 'drawing', label: '描画・サイズ' },
  { id: 'view', label: '表示・ズーム' },
  { id: 'nav', label: '移動・ヘルプ' },
];

interface NudgeStepInputProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onCommit: (val: number) => void;
  className: string;
  labelClassName: string;
}

const NudgeStepInput: React.FC<NudgeStepInputProps> = ({
  label,
  value,
  min,
  max,
  step,
  onCommit,
  className,
  labelClassName,
}) => {
  const [draft, setDraft] = useState<string>(String(value));
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setDraft(String(value));
    }
  }, [value, isFocused]);

  const commitDraft = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setDraft(String(value));
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.max(min, Math.min(max, parsed));
    setDraft(String(clamped));
    if (clamped !== value) {
      onCommit(clamped);
    }
  };

  return (
    <div>
      <label className={labelClassName}>{label}</label>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={draft}
        onFocus={() => setIsFocused(true)}
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          if (next.trim() === '') return;
          const parsed = Number(next);
          if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
            onCommit(parsed);
          }
        }}
        onBlur={() => {
          setIsFocused(false);
          commitDraft(draft);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commitDraft(draft);
            (e.target as HTMLInputElement).blur();
          }
        }}
        className={className}
      />
    </div>
  );
};

export interface InputPrefsTabProps {
  preferences: UserPreferences;
  updatePreferences: (patch: Partial<UserPreferences> | ((prev: UserPreferences) => UserPreferences)) => void;
  themeClasses: ThemeClasses;
  sectionCardClass: string;
  labelMutedClass: string;
  onSelectInputProfile: (profileId: InputDeviceProfile) => void;
  onUpdateCustomInputProfile: (patch: Partial<CustomInputProfileConfig>) => void;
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

export const InputPrefsTab: React.FC<InputPrefsTabProps> = ({
  preferences,
  updatePreferences,
  themeClasses,
  sectionCardClass,
  labelMutedClass,
  onSelectInputProfile,
  onUpdateCustomInputProfile,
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
              onClick={() => onSelectInputProfile(cfg.id)}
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
          onClick={() => onSelectInputProfile('custom')}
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
                    onClick={() => onUpdateCustomInputProfile({ pressureSensitivity: p.id })}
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
              onChange={(val) => onUpdateCustomInputProfile({ smoothingIntensity: val })}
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
                    onClick={() => onUpdateCustomInputProfile({ palmRejectionMode: m.id })}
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
                onChange={(e) => onUpdateCustomInputProfile({ showTouchLoupe: e.target.checked })}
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
        <NudgeStepInput
          label="矢印キー移動 (unit)"
          value={preferences.nudgeStep}
          min={0.1}
          max={100}
          step={0.5}
          onCommit={(val) => updatePreferences({ nudgeStep: val })}
          labelClassName={`block font-bold mb-1 ${themeClasses.textMuted}`}
          className={`w-full px-2 py-1.5 rounded-lg border font-mono tabular-nums text-xs ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
        />
        <NudgeStepInput
          label="Shift + 矢印 (unit)"
          value={preferences.nudgeShiftStep}
          min={1}
          max={200}
          step={1}
          onCommit={(val) => updatePreferences({ nudgeShiftStep: val })}
          labelClassName={`block font-bold mb-1 ${themeClasses.textMuted}`}
          className={`w-full px-2 py-1.5 rounded-lg border font-mono tabular-nums text-xs ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
        />
        <NudgeStepInput
          label="Alt + 矢印 (unit)"
          value={preferences.nudgeAltStep}
          min={0.05}
          max={10}
          step={0.05}
          onCommit={(val) => updatePreferences({ nudgeAltStep: val })}
          labelClassName={`block font-bold mb-1 ${themeClasses.textMuted}`}
          className={`w-full px-2 py-1.5 rounded-lg border font-mono tabular-nums text-xs ${themeClasses.subtoolbarBg} ${themeClasses.border}`}
        />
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
          const isCustomized = Boolean(preferences.customShortcuts?.[meta.id] && combo !== meta.defaultCombo);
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
                        const hasPresetMapping =
                          prev.shortcutPreset !== 'default' &&
                          prev.shortcutPreset !== 'custom' &&
                          Boolean(SHORTCUT_PRESET_MAPS[prev.shortcutPreset]?.[meta.id]);
                        if (hasPresetMapping && meta.defaultCombo) {
                          nextCustom[meta.id] = meta.defaultCombo;
                        } else {
                          delete nextCustom[meta.id];
                        }
                        return { ...prev, customShortcuts: nextCustom };
                      });
                    }}
                    className={`px-1.5 py-1 rounded border text-[10px] font-bold cursor-pointer ${themeClasses.cardBg} ${themeClasses.border} ${themeClasses.textMuted} ${themeClasses.activeToolHover}`}
                    title={`既定値 (${formatShortcutComboText(meta.defaultCombo)}) に戻す`}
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
  </div>
);
