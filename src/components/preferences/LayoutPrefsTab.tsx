import React from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight } from 'lucide-react';
import {
  PrimaryToolId,
  StartupGridDrawerMode,
  StartupZoomMode,
  ToolbarButtonSize,
  ToolbarPosition,
  UiComplexityMode,
  UiFontFamily,
  UserPreferences,
} from '../../types';
import { THEME_PRESETS, ThemeClasses, ThemeMode } from '../../utils/theme';
import { DEFAULT_TOOL_ORDER } from '../../utils/userPreferences';
import { SHAPE_TOOLS } from '../toolbar/toolbarConstants';
import { SliderRow } from '../modals/SliderRow';

const PRIMARY_TOOL_LABELS: Record<PrimaryToolId, string> = {
  select: '選択ツール',
  node: 'ノード編集',
  pen: 'ペンツール',
  brush: '筆ブラシ',
  eraser: '消しゴム',
  fill: '塗りつぶし（バケツ）',
  shape: '図形（シェイプ）',
  ruler: '定規ツール',
  hand: '手のひら',
};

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
          onClick={onResetSidebarWidths}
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
          onChange={onApplySidebarWidth}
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
          onChange={onApplyRadicalsWidth}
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
                    if (!show) {
                      const visiblePrimaryCount = orderedTools.filter(
                        (id) => !preferences.hiddenTools.includes(id)
                      ).length;
                      if (visiblePrimaryCount <= 1) {
                        onShowToast?.('少なくとも1つの主要ツールを表示したままにする必要があります', 'warning');
                        return;
                      }
                    }
                    updatePreferences((prev) => ({
                      ...prev,
                      hiddenTools: show
                        ? prev.hiddenTools.filter((t) => t !== toolId)
                        : prev.hiddenTools.includes(toolId)
                        ? prev.hiddenTools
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
                  onClick={() => onMoveToolOrder(idx, -1)}
                  aria-label={`${PRIMARY_TOOL_LABELS[toolId]}を前へ`}
                  className={`p-1 rounded border disabled:opacity-30 cursor-pointer ${themeClasses.cardBg} ${themeClasses.border}`}
                >
                  <ArrowUp className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  disabled={idx === orderedTools.length - 1}
                  onClick={() => onMoveToolOrder(idx, 1)}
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
                : prev.hiddenTools.includes('grid')
                  ? prev.hiddenTools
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
);
