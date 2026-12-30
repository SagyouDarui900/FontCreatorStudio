import React from 'react';
import { DEFAULT_GRID_SIZE } from '../../utils/gridDefaults';
import {
  Grid,
  Magnet,
  Eye,
  Crosshair,
  Contrast,
  Save,
  Layers,
} from 'lucide-react';
import { GridSettings } from '../../types';
import { ThemeClasses } from '../../utils/theme';
import { useUserPreferences } from '../../contexts/UserPreferencesContext';
import {
  getToolbarButtonSizeClasses,
  getToolbarIconSizeClasses,
} from './toolbarConstants';

export interface ViewToolButtonsProps {
  gridSettings: GridSettings;
  setGridSettings: React.Dispatch<React.SetStateAction<GridSettings>>;
  gridMenuRef: React.RefObject<HTMLDivElement | null>;
  showGridMenu: boolean;
  setShowGridMenu: React.Dispatch<React.SetStateAction<boolean>>;
  setShowBrushMenu: React.Dispatch<React.SetStateAction<boolean>>;
  setShowShapeMenu: React.Dispatch<React.SetStateAction<boolean>>;
  setGridAnchorTop: (top: number) => void;
  onSetGridAnchor?: (rect: DOMRect) => void;
  orientation?: 'horizontal' | 'vertical';
  onQuickSaveGlyph?: () => void;
  onOpenTraceModal?: () => void;
  traceEnabled?: boolean;
  themeClasses: ThemeClasses;
}

export const ViewToolButtons: React.FC<ViewToolButtonsProps> = React.memo(({
  gridSettings,
  setGridSettings,
  gridMenuRef,
  showGridMenu,
  setShowGridMenu,
  setShowBrushMenu,
  setShowShapeMenu,
  setGridAnchorTop,
  onSetGridAnchor,
  orientation = 'horizontal',
  onQuickSaveGlyph,
  onOpenTraceModal,
  traceEnabled,
  themeClasses,
}) => {
  const { preferences } = useUserPreferences();
  const hiddenTools = preferences.hiddenTools || [];
  const showGridButton = !hiddenTools.includes('grid');
  const buttonSizeClass = getToolbarButtonSizeClasses(preferences.toolbarButtonSize);
  const iconSizeClass = getToolbarIconSizeClasses(preferences.toolbarButtonSize);

  return (
    <>
      {/* Desktop-only View / Guide Toggles */}
      <div
        className={`hidden sm:flex ${
          orientation === 'vertical' ? 'flex-col' : 'flex-row'
        } items-center gap-1 shrink-0`}
      >
        {/* Grid Toggle & Settings Menu */}
        {showGridButton && (
          <div className="relative shrink-0 flex items-center" ref={gridMenuRef}>
            <button
              aria-pressed={Boolean(gridSettings.showGrid)}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                if (onSetGridAnchor) {
                  onSetGridAnchor(rect);
                } else {
                  setGridAnchorTop(Math.max(40, rect.bottom + 4));
                }
                setGridSettings((s) => ({ ...s, showGrid: !s.showGrid }));
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                const rect = e.currentTarget.getBoundingClientRect();
                if (onSetGridAnchor) {
                  onSetGridAnchor(rect);
                } else {
                  setGridAnchorTop(Math.max(40, rect.bottom + 4));
                }
                setShowGridMenu((prev) => !prev);
              }}
              className={`group ${buttonSizeClass} rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
                gridSettings.showGrid || showGridMenu
                  ? themeClasses.activeTool
                  : themeClasses.activeToolHover
              }`}
              title={`方眼グリッド表示 (クリックで切替 / 右クリックまたは▼で設定開閉: 現在${gridSettings.gridSize || DEFAULT_GRID_SIZE} unit)`}
            >
              <Grid className={iconSizeClass} />
              <span
                onClick={(e) => {
                  e.stopPropagation();
                  const rect = e.currentTarget.getBoundingClientRect();
                  if (onSetGridAnchor) {
                    onSetGridAnchor(rect);
                  } else {
                    setGridAnchorTop(Math.max(50, Math.min(window.innerHeight - 380, rect.top - 80)));
                  }
                  setShowBrushMenu(false);
                  setShowShapeMenu(false);
                  setShowGridMenu((prev) => !prev);
                }}
                className="absolute bottom-0.5 right-0.5 text-[7px] font-mono opacity-70 leading-none cursor-pointer hover:opacity-100"
                title="グリッド設定を開く"
              >
                ▾
              </span>
            </button>
          </div>
        )}

        {/* Snap to Grid */}
        <button
          aria-pressed={Boolean(gridSettings.snapToGrid)}
          onClick={() => setGridSettings((s) => ({ ...s, snapToGrid: !s.snapToGrid }))}
          className={`${buttonSizeClass} rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
            gridSettings.snapToGrid
              ? themeClasses.activeTool
              : themeClasses.activeToolHover
          }`}
          title="グリッドにスナップ（幾何学・デザインフォント作図用）"
        >
          <Magnet className={iconSizeClass} />
        </button>

        {/* Metrics Lines Toggle */}
        <button
          aria-pressed={Boolean(gridSettings.showMetrics)}
          onClick={() => setGridSettings((s) => ({ ...s, showMetrics: !s.showMetrics }))}
          className={`${buttonSizeClass} rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
            gridSettings.showMetrics
              ? themeClasses.activeTool
              : themeClasses.activeToolHover
          }`}
          title="メトリクスガイド線（ベースライン等）"
        >
          <Eye className={iconSizeClass} />
        </button>

        {/* Ruler Bars Toggle (Top/Left Rulers) */}
        <button
          aria-pressed={gridSettings.showRulers !== false}
          onClick={() => setGridSettings((s) => ({ ...s, showRulers: !s.showRulers }))}
          className={`${buttonSizeClass} rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
            gridSettings.showRulers !== false
              ? themeClasses.activeTool
              : themeClasses.activeToolHover
          }`}
          title="外枠の目盛定規・ルーラー表示/非表示 (ルーラーからガイド線を引き出せます)"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={iconSizeClass}
            aria-hidden="true"
          >
            <path d="M4 20V4h16" />
            <path d="M9 4v3M14 4v2M19 4v3M4 9h3M4 14h2M4 19h3" />
          </svg>
        </button>

        {/* Cursor Crosshair Reticle Toggle */}
        <button
          aria-pressed={Boolean(gridSettings.showCursorCrosshair)}
          onClick={() =>
            setGridSettings((s) => {
              const next = !s.showCursorCrosshair;
              return { ...s, showCursorCrosshair: next };
            })
          }
          className={`${buttonSizeClass} rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
            gridSettings.showCursorCrosshair
              ? themeClasses.activeTool
              : themeClasses.activeToolHover
          }`}
          title="十字ポインター・照準ガイド線 (クリックで表示/非表示)"
        >
          <Crosshair className={iconSizeClass} />
        </button>

        {/* High Contrast Cursor Toggle (independent of the crosshair reticle) */}
        <button
          aria-pressed={gridSettings.highContrastCursor !== false}
          onClick={() =>
            setGridSettings((s) => ({
              ...s,
              highContrastCursor: s.highContrastCursor === false,
            }))
          }
          className={`${buttonSizeClass} rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
            gridSettings.highContrastCursor !== false
              ? themeClasses.activeTool
              : themeClasses.activeToolHover
          }`}
          title="高コントラストカーソル (照準ポインターとは独立して切り替え)"
        >
          <Contrast className={iconSizeClass} />
        </button>
      </div>

      {/* Quick Actions (Desktop only) */}
      <div
        className={`hidden sm:flex ${
          orientation === 'vertical'
            ? 'flex-col pt-1.5 mt-0.5 pb-1 border-t border-stone-300/80 dark:border-[var(--fcs-border)]'
            : 'flex-row pl-1.5 ml-0.5 border-l border-stone-300/80 dark:border-[var(--fcs-border)]'
        } items-center gap-1 shrink-0`}
      >
        {/* Quick Save Current Glyph */}
        {onQuickSaveGlyph && (
          <button
            onClick={onQuickSaveGlyph}
            className={`${buttonSizeClass} rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
              themeClasses.activeToolHover
            }`}
            title="現在の文字をJSONファイルとしてダウンロード（ブラウザへの保存はしない）"
          >
            <Save className={iconSizeClass} />
          </button>
        )}

        {/* Trace Overlay Toggle & Modal Trigger */}
        {onOpenTraceModal && (
          <button
            aria-pressed={Boolean(traceEnabled)}
            onClick={onOpenTraceModal}
            className={`${buttonSizeClass} rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
              traceEnabled
                ? themeClasses.activeTool
                : themeClasses.activeToolHover
            }`}
            title={`下絵・看板写真トレース設定 (現在${traceEnabled ? '表示中' : '非表示'})`}
          >
            <Layers className={iconSizeClass} />
          </button>
        )}
      </div>
    </>
  );
});

ViewToolButtons.displayName = 'ViewToolButtons';
