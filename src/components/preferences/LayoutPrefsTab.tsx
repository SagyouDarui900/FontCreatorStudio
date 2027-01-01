import React from 'react';
import {
  PrimaryToolId,
  ToolbarPosition,
  UiComplexityMode,
  UiFontFamily,
  UserPreferences,
} from '../../types';
import { THEME_PRESETS, ThemeClasses, ThemeMode } from '../../utils/theme';
import { SliderRow } from '../modals/SliderRow';
import { LayoutPanelPlacementSection } from './LayoutPanelPlacementSection';
import { LayoutToolbarOrderSection } from './LayoutToolbarOrderSection';

export interface LayoutPrefsTabProps {
  preferences: UserPreferences;
  updatePreferences: (patch: Partial<UserPreferences> | ((prev: UserPreferences) => UserPreferences)) => void;
  theme: ThemeMode;
  themeClasses: ThemeClasses;
  sectionCardClass: string;
  labelMutedClass: string;
  onChangeTheme?: (mode: ThemeMode) => void;
  onShowToast?: (text: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  accentInputRef: React.RefObject<HTMLInputElement | null>;
  accentColorDraft: string;
  setAccentColorDraft: (val: string) => void;
  accentColorDraftRef: React.MutableRefObject<string>;
  commitAccentColor: (val: string) => void;
  fontSizeDraft: number;
  setFontSizeDraft: (val: number) => void;
  commitFontSize: (val: number) => void;
  toolbarPosition: ToolbarPosition;
  onChangeToolbarPosition?: (pos: ToolbarPosition) => void;
  showSubToolbar: boolean;
  onToggleSubToolbar?: () => void;
  sidebarWidthDraft: number;
  radicalsWidthDraft: number;
  onApplySidebarWidth: (raw: number) => void;
  onApplyRadicalsWidth: (raw: number) => void;
  onResetSidebarWidths: () => void;
  orderedTools: PrimaryToolId[];
  onMoveToolOrder: (index: number, delta: -1 | 1) => void;
  showShapeVisibilityPanel: boolean;
  setShowShapeVisibilityPanel: React.Dispatch<React.SetStateAction<boolean>>;
}

export const LayoutPrefsTab: React.FC<LayoutPrefsTabProps> = ({
  preferences,
  updatePreferences,
  theme,
  themeClasses,
  sectionCardClass,
  labelMutedClass,
  onChangeTheme,
  onShowToast,
  accentInputRef,
  accentColorDraft,
  setAccentColorDraft,
  accentColorDraftRef,
  commitAccentColor,
  fontSizeDraft,
  setFontSizeDraft,
  commitFontSize,
  toolbarPosition,
  onChangeToolbarPosition,
  showSubToolbar,
  onToggleSubToolbar,
  sidebarWidthDraft,
  radicalsWidthDraft,
  onApplySidebarWidth,
  onApplyRadicalsWidth,
  onResetSidebarWidths,
  orderedTools,
  onMoveToolOrder,
  showShapeVisibilityPanel,
  setShowShapeVisibilityPanel,
}) => (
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
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          {THEME_PRESETS.map((preset) => {
            const selected = theme === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={selected}
                title={preset.name}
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
                <span className="font-bold text-[11px] truncate">{preset.name}</span>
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

    <LayoutPanelPlacementSection
      preferences={preferences}
      updatePreferences={updatePreferences}
      themeClasses={themeClasses}
      sectionCardClass={sectionCardClass}
      labelMutedClass={labelMutedClass}
      toolbarPosition={toolbarPosition}
      onChangeToolbarPosition={onChangeToolbarPosition}
      showSubToolbar={showSubToolbar}
      onToggleSubToolbar={onToggleSubToolbar}
      sidebarWidthDraft={sidebarWidthDraft}
      radicalsWidthDraft={radicalsWidthDraft}
      onApplySidebarWidth={onApplySidebarWidth}
      onApplyRadicalsWidth={onApplyRadicalsWidth}
      onResetSidebarWidths={onResetSidebarWidths}
    />

    <LayoutToolbarOrderSection
      preferences={preferences}
      updatePreferences={updatePreferences}
      themeClasses={themeClasses}
      sectionCardClass={sectionCardClass}
      labelMutedClass={labelMutedClass}
      onShowToast={onShowToast}
      orderedTools={orderedTools}
      onMoveToolOrder={onMoveToolOrder}
      showShapeVisibilityPanel={showShapeVisibilityPanel}
      setShowShapeVisibilityPanel={setShowShapeVisibilityPanel}
    />
  </div>
);
