import React from 'react';
import {
  StartupGridDrawerMode,
  StartupZoomMode,
  ToolbarButtonSize,
  ToolbarPosition,
  UserPreferences,
} from '../../types';
import { ThemeClasses } from '../../utils/theme';
import { SliderRow } from '../modals/SliderRow';

export interface LayoutPanelPlacementSectionProps {
  preferences: UserPreferences;
  updatePreferences: (patch: Partial<UserPreferences> | ((prev: UserPreferences) => UserPreferences)) => void;
  themeClasses: ThemeClasses;
  sectionCardClass: string;
  labelMutedClass: string;
  toolbarPosition: ToolbarPosition;
  onChangeToolbarPosition?: (pos: ToolbarPosition) => void;
  showSubToolbar: boolean;
  onToggleSubToolbar?: () => void;
  sidebarWidthDraft: number;
  radicalsWidthDraft: number;
  onApplySidebarWidth: (raw: number) => void;
  onApplyRadicalsWidth: (raw: number) => void;
  onResetSidebarWidths: () => void;
}

export const LayoutPanelPlacementSection: React.FC<LayoutPanelPlacementSectionProps> = ({
  preferences,
  updatePreferences,
  themeClasses,
  sectionCardClass,
  labelMutedClass,
  toolbarPosition,
  onChangeToolbarPosition,
  showSubToolbar,
  onToggleSubToolbar,
  sidebarWidthDraft,
  radicalsWidthDraft,
  onApplySidebarWidth,
  onApplyRadicalsWidth,
  onResetSidebarWidths,
}) => (
  <>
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
  </>
);
