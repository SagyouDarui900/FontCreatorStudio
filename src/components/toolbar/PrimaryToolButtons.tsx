import React from 'react';
import { DEFAULT_GRID_SIZE } from '../../utils/gridDefaults';
import {
  MousePointer,
  PenTool,
  Eraser,
  PaintBucket,
  Ruler,
  Hand,
  Grid,
} from 'lucide-react';
import { ToolMode, GridSettings, UserPenPreset, PrimaryToolId } from '../../types';
import { ThemeClasses } from '../../utils/theme';
import { useUserPreferences } from '../../contexts/UserPreferencesContext';
import {
  DEFAULT_TOOL_ORDER,
  formatShortcutComboText,
  formatShortcutComboTokens,
  resolveShortcutCombo,
} from '../../utils/userPreferences';
import {
  SHAPE_TOOLS,
  getToolbarButtonSizeClasses,
  getToolbarIconSizeClasses,
} from './toolbarConstants';

export interface PrimaryToolButtonsProps {
  toolMode: ToolMode;
  setToolMode: (mode: ToolMode) => void;
  isCurrentToolShape: boolean;
  showBrushMenu: boolean;
  setShowBrushMenu: React.Dispatch<React.SetStateAction<boolean>>;
  showShapeMenu: boolean;
  setShowShapeMenu: React.Dispatch<React.SetStateAction<boolean>>;
  showGridMenu: boolean;
  setShowGridMenu: React.Dispatch<React.SetStateAction<boolean>>;
  brushMenuRef: React.RefObject<HTMLDivElement | null>;
  shapeMenuRef: React.RefObject<HTMLDivElement | null>;
  setBrushAnchorTop: (top: number) => void;
  setShapeAnchorTop: (top: number) => void;
  onSetBrushAnchor?: (rect: DOMRect) => void;
  onSetShapeAnchor?: (rect: DOMRect) => void;
  orientation?: 'horizontal' | 'vertical';
  currentPenPreset: UserPenPreset | { name: string; id: string };
  isCustomPen: boolean;
  CurrentPenIcon: React.FC<{ className?: string }>;
  currentShapeTool: { id: ToolMode; label: string; icon: React.FC<{ className?: string }> };
  CurrentShapeIcon: React.FC<{ className?: string }>;
  lastSelectedShape: ToolMode;
  gridSettings: GridSettings;
  themeClasses: ThemeClasses;
}

function getCompactShortcutBadge(combo: string): string {
  const tokens = formatShortcutComboTokens(combo);
  if (tokens.length === 0) return '';
  if (tokens.length === 1) return tokens[0];
  const last = tokens[tokens.length - 1];
  if (combo.startsWith('shift+') && tokens.length === 3) {
    return `⇧${last}`;
  }
  return last;
}

export const PrimaryToolButtons: React.FC<PrimaryToolButtonsProps> = React.memo(({
  toolMode,
  setToolMode,
  isCurrentToolShape,
  showBrushMenu,
  setShowBrushMenu,
  showShapeMenu,
  setShowShapeMenu,
  showGridMenu,
  setShowGridMenu,
  brushMenuRef,
  shapeMenuRef,
  setBrushAnchorTop,
  setShapeAnchorTop,
  onSetBrushAnchor,
  onSetShapeAnchor,
  orientation = 'horizontal',
  currentPenPreset,
  isCustomPen,
  CurrentPenIcon,
  currentShapeTool,
  CurrentShapeIcon,
  lastSelectedShape,
  gridSettings,
  themeClasses,
}) => {
  const { preferences } = useUserPreferences();
  const hiddenTools = preferences.hiddenTools || [];
  const isSimple = preferences.uiComplexity === 'simple';
  const isToolVisible = (id: string) => {
    if (hiddenTools.includes(id)) return false;
    if (isSimple && !['brush', 'eraser', 'select', 'hand', 'grid'].includes(id)) return false;
    return true;
  };

  const buttonSizeClass = getToolbarButtonSizeClasses(preferences.toolbarButtonSize);
  const iconSizeClass = getToolbarIconSizeClasses(preferences.toolbarButtonSize);

  const orderedTools: PrimaryToolId[] =
    preferences.toolOrder && preferences.toolOrder.length > 0
      ? preferences.toolOrder
      : DEFAULT_TOOL_ORDER;

  const hiddenShapeSet = new Set(preferences.hiddenShapes || []);
  const visibleShapeCount =
    SHAPE_TOOLS.filter((s) => !hiddenShapeSet.has(s.id)).length || SHAPE_TOOLS.length;

  const selectCombo = resolveShortcutCombo(preferences, 'tool_select');
  const nodeCombo = resolveShortcutCombo(preferences, 'tool_node');
  const penCombo = resolveShortcutCombo(preferences, 'tool_pen');
  const brushCombo = resolveShortcutCombo(preferences, 'tool_brush');
  const eraserCombo = resolveShortcutCombo(preferences, 'tool_eraser');
  const fillCombo = resolveShortcutCombo(preferences, 'tool_fill');
  const rectCombo = resolveShortcutCombo(preferences, 'tool_rect');
  const ellipseCombo = resolveShortcutCombo(preferences, 'tool_ellipse');
  const rulerCombo = resolveShortcutCombo(preferences, 'tool_ruler');
  const panCombo = resolveShortcutCombo(preferences, 'pan_hold');

  const renderPrimaryTool = (toolId: PrimaryToolId) => {
    if (!isToolVisible(toolId)) return null;

    switch (toolId) {
      case 'select':
        return (
          <button
            key="select"
            onClick={() => setToolMode('select')}
            className={`group ${buttonSizeClass} rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
              toolMode === 'select'
                ? themeClasses.activeTool
                : themeClasses.activeToolHover
            }`}
            title={`選択ツール（移動・変形） (${formatShortcutComboText(selectCombo)})`}
          >
            <MousePointer className={iconSizeClass} />
            <span className="hidden sm:block absolute bottom-0.5 right-0.5 text-[6.5px] font-mono font-bold opacity-60 leading-none pointer-events-none">
              {getCompactShortcutBadge(selectCombo)}
            </span>
          </button>
        );

      case 'node':
        return (
          <button
            key="node"
            onClick={() => setToolMode('node')}
            className={`group ${buttonSizeClass} rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
              toolMode === 'node'
                ? themeClasses.activeTool
                : themeClasses.activeToolHover
            }`}
            title={`ノード編集ツール (${formatShortcutComboText(nodeCombo)}) - アンカーポイントとベジェ曲線の直接編集`}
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
              <path d="M4 17c2.5-6 6.5-9 12-9" />
              <path d="M16 4v4h4V4h-4z" />
              <path d="M9 12l3 8 1.5-3.5L17 15z" fill="currentColor" stroke="none" />
              <circle cx="4" cy="17" r="1.8" fill="currentColor" />
            </svg>
            <span className="hidden sm:block absolute bottom-0.5 right-0.5 text-[6.5px] font-mono font-bold opacity-60 leading-none pointer-events-none">
              {getCompactShortcutBadge(nodeCombo)}
            </span>
          </button>
        );

      case 'pen':
        return (
          <button
            key="pen"
            onClick={() => setToolMode('pen')}
            className={`group ${buttonSizeClass} rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
              toolMode === 'pen'
                ? themeClasses.activeTool
                : themeClasses.activeToolHover
            }`}
            title={`ペンツール（ベジェ曲線） (${formatShortcutComboText(penCombo)})`}
          >
            <PenTool className={iconSizeClass} />
            <span className="hidden sm:block absolute bottom-0.5 right-0.5 text-[6.5px] font-mono font-bold opacity-60 leading-none pointer-events-none">
              {getCompactShortcutBadge(penCombo)}
            </span>
          </button>
        );

      case 'brush':
        return (
          <div key="brush" className="relative shrink-0 flex items-center justify-center" ref={brushMenuRef}>
            <button
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                if (onSetBrushAnchor) {
                  onSetBrushAnchor(rect);
                } else {
                  setBrushAnchorTop(Math.max(40, rect.bottom + 4));
                }
                setShowShapeMenu(false);
                setShowGridMenu(false);
                if (toolMode === 'brush') {
                  setShowBrushMenu(!showBrushMenu);
                } else {
                  setToolMode('brush');
                  setShowBrushMenu(true);
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                const rect = e.currentTarget.getBoundingClientRect();
                if (onSetBrushAnchor) {
                  onSetBrushAnchor(rect);
                } else {
                  setBrushAnchorTop(Math.max(40, rect.bottom + 4));
                }
                setShowShapeMenu(false);
                setShowGridMenu(false);
                if (toolMode === 'brush') {
                  setShowBrushMenu((prev) => !prev);
                } else {
                  setToolMode('brush');
                  setShowBrushMenu(true);
                }
              }}
              className={`group ${buttonSizeClass} rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
                toolMode === 'brush' || showBrushMenu
                  ? themeClasses.activeTool
                  : themeClasses.activeToolHover
              }`}
              title={`筆ブラシツール (${currentPenPreset.name})${isCustomPen ? ' [カスタムペン]' : ''} (${formatShortcutComboText(brushCombo)}) - クリックでペンの種類を変更 (右クリックでもブラシ設定を開閉可能)`}
            >
              <CurrentPenIcon className={iconSizeClass} />
              {isCustomPen && (
                <span className="absolute -top-1 -right-1 max-sm:right-0 max-sm:top-0 px-1 py-0.5 bg-emerald-500 text-stone-950 font-bold text-[8px] rounded-full shadow-xs leading-none">
                  自
                </span>
              )}
              <span className="absolute bottom-0.5 right-0.5 text-[7px] font-mono opacity-70 leading-none pointer-events-none">
                ▾
              </span>
            </button>
          </div>
        );

      case 'shape':
        return (
          <div key="shape" className="relative shrink-0 flex items-center justify-center" ref={shapeMenuRef}>
            <button
              id="shape-tool-main-button"
              type="button"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                if (onSetShapeAnchor) {
                  onSetShapeAnchor(rect);
                } else {
                  setShapeAnchorTop(Math.max(40, rect.bottom + 4));
                }
                setShowBrushMenu(false);
                setShowGridMenu(false);
                if (isCurrentToolShape) {
                  setShowShapeMenu((prev) => !prev);
                } else {
                  setToolMode(lastSelectedShape);
                  setShowShapeMenu(true);
                }
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                const rect = e.currentTarget.getBoundingClientRect();
                if (onSetShapeAnchor) {
                  onSetShapeAnchor(rect);
                } else {
                  setShapeAnchorTop(Math.max(40, rect.bottom + 4));
                }
                setShowBrushMenu(false);
                setShowGridMenu(false);
                setShowShapeMenu((prev) => !prev);
              }}
              className={`group ${buttonSizeClass} rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
                isCurrentToolShape || showShapeMenu
                  ? themeClasses.activeTool
                  : themeClasses.activeToolHover
              }`}
              title={`幾何学図形ツール (${currentShapeTool.label}) (${formatShortcutComboText(rectCombo)}: 長方形 / ${formatShortcutComboText(ellipseCombo)}: 楕円) - クリックで全${visibleShapeCount}種類の図形パレットを開閉 (右クリックでも開閉可能)`}
            >
              <CurrentShapeIcon className={iconSizeClass} />
              <span className="absolute bottom-0.5 right-0.5 text-[7px] font-mono opacity-70 leading-none pointer-events-none">
                ▾
              </span>
            </button>
          </div>
        );

      case 'eraser':
        return (
          <button
            key="eraser"
            onClick={() => setToolMode('eraser')}
            className={`group ${buttonSizeClass} rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
              toolMode === 'eraser'
                ? themeClasses.activeTool
                : themeClasses.activeToolHover
            }`}
            title={`消しゴムツール (${formatShortcutComboText(eraserCombo)})`}
          >
            <Eraser className={iconSizeClass} />
            <span className="hidden sm:block absolute bottom-0.5 right-0.5 text-[6.5px] font-mono font-bold opacity-60 leading-none pointer-events-none">
              {getCompactShortcutBadge(eraserCombo)}
            </span>
          </button>
        );

      case 'fill':
        return (
          <button
            key="fill"
            onClick={() => setToolMode('fill')}
            className={`group ${buttonSizeClass} rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
              toolMode === 'fill'
                ? themeClasses.activeTool
                : themeClasses.activeToolHover
            }`}
            title={`塗りつぶしツール（バケツ） (${formatShortcutComboText(fillCombo)}) - 厳密に閉じた領域や既存の穴をクリックで塗りつぶし`}
          >
            <PaintBucket className={iconSizeClass} />
            <span className="hidden sm:block absolute bottom-0.5 right-0.5 text-[6.5px] font-mono font-bold opacity-60 leading-none pointer-events-none">
              {getCompactShortcutBadge(fillCombo)}
            </span>
          </button>
        );

      case 'ruler':
        return (
          <button
            key="ruler"
            id="btn-toolbar-ruler"
            onClick={() => setToolMode('ruler')}
            className={`group ${buttonSizeClass} rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
              toolMode === 'ruler'
                ? themeClasses.activeTool
                : themeClasses.activeToolHover
            }`}
            title={`定規ツール（距離計測） (${formatShortcutComboText(rulerCombo)}) - ドラッグして距離・送り幅・角度を計測 (Shiftで水平/垂直固定)`}
          >
            <Ruler className={iconSizeClass} />
            <span className="hidden sm:block absolute bottom-0.5 right-0.5 text-[6.5px] font-mono font-bold opacity-60 leading-none pointer-events-none">
              {getCompactShortcutBadge(rulerCombo)}
            </span>
          </button>
        );

      case 'hand':
        return (
          <button
            key="hand"
            onClick={() => setToolMode('hand')}
            className={`flex group ${buttonSizeClass} rounded-lg items-center justify-center relative shrink-0 cursor-pointer ${
              toolMode === 'hand'
                ? themeClasses.activeTool
                : themeClasses.activeToolHover
            }`}
            title={`手のひら・画面移動 (${formatShortcutComboText(panCombo)}+ドラッグ / 中ボタンドラッグでも移動可能)`}
          >
            <Hand className={iconSizeClass} />
          </button>
        );

      default:
        return null;
    }
  };

  return (
    <div
      className={`flex ${
        orientation === 'vertical' ? 'flex-col items-center justify-start' : 'flex-row items-center justify-center'
      } gap-1 shrink-0`}
    >
      {orderedTools.map((toolId) => renderPrimaryTool(toolId))}

      {/* Mobile Unified Grid & Guides Bottom Sheet Trigger */}
      {isToolVisible('grid') && (
        <div className="sm:hidden relative flex items-center shrink-0">
          <button
            onClick={() => {
              setShowBrushMenu(false);
              setShowShapeMenu(false);
              setShowGridMenu((prev) => !prev);
            }}
            className={`group ${buttonSizeClass} rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
              gridSettings.showGrid || showGridMenu
                ? themeClasses.activeTool
                : themeClasses.activeToolHover
            }`}
            title="方眼・ガイド・下絵・保存メニュー"
          >
            <Grid className={iconSizeClass} />
            <span className="absolute bottom-0.5 right-0.5 text-[6.5px] font-mono font-bold text-emerald-600 dark:text-emerald-400 leading-none pointer-events-none">
              {gridSettings.gridSize || DEFAULT_GRID_SIZE}
            </span>
          </button>
        </div>
      )}
    </div>
  );
});

PrimaryToolButtons.displayName = 'PrimaryToolButtons';
