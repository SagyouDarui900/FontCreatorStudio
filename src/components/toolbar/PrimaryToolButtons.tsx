import React from 'react';
import { DEFAULT_GRID_OPACITY, DEFAULT_GRID_SIZE } from '../../utils/gridDefaults';
import {
  MousePointer,
  PenTool,
  Eraser,
  Ruler,
  Hand,
  Grid,
} from 'lucide-react';
import { ToolMode, GridSettings, UserPenPreset } from '../../types';
import { ThemeClasses } from '../../utils/theme';
import { useUserPreferences } from '../../contexts/UserPreferencesContext';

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
    if (isSimple && !['brush', 'eraser', 'select', 'hand'].includes(id)) return false;
    return true;
  };

  return (
    <div
      className={`flex ${
        orientation === 'vertical' ? 'flex-col items-center justify-start' : 'flex-row items-center justify-center'
      } gap-1 shrink-0`}
    >
      {/* Select Tool (Object & Contour Transform) */}
      {isToolVisible('select') && (
        <button
          onClick={() => setToolMode('select')}
          className={`group w-9 h-9 sm:w-8 sm:h-8 min-w-[36px] sm:min-w-[32px] min-h-[36px] sm:min-h-[32px] rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
            toolMode === 'select'
              ? themeClasses.activeTool
              : themeClasses.activeToolHover
          }`}
          title="選択・全体移動・変形 (V)"
        >
          <MousePointer className="w-4 h-4 sm:w-4 sm:h-4 shrink-0" />
          <span className="hidden sm:block absolute bottom-0.5 right-0.5 text-[6.5px] font-mono font-bold opacity-60 leading-none pointer-events-none">
            V
          </span>
        </button>
      )}

      {/* Node / Direct Selection Tool (Path vertex & handle editor) */}
      {isToolVisible('node') && (
        <button
          onClick={() => setToolMode('node')}
          className={`group w-9 h-9 sm:w-8 sm:h-8 min-w-[36px] sm:min-w-[32px] min-h-[36px] sm:min-h-[32px] rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
            toolMode === 'node'
              ? themeClasses.activeTool
              : themeClasses.activeToolHover
          }`}
          title="パス・頂点編集ツール (A) - アンカーポイントとベジェ曲線の直接編集"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-4 h-4 sm:w-4 sm:h-4 shrink-0"
            aria-hidden="true"
          >
            <path d="M4 17c2.5-6 6.5-9 12-9" />
            <path d="M16 4v4h4V4h-4z" />
            <path d="M9 12l3 8 1.5-3.5L17 15z" fill="currentColor" stroke="none" />
            <circle cx="4" cy="17" r="1.8" fill="currentColor" />
          </svg>
          <span className="hidden sm:block absolute bottom-0.5 right-0.5 text-[6.5px] font-mono font-bold opacity-60 leading-none pointer-events-none">
            A
          </span>
        </button>
      )}

      {/* Pen Tool (Bezier) */}
      {isToolVisible('pen') && (
        <button
          onClick={() => setToolMode('pen')}
          className={`group w-9 h-9 sm:w-8 sm:h-8 min-w-[36px] sm:min-w-[32px] min-h-[36px] sm:min-h-[32px] rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
            toolMode === 'pen'
              ? themeClasses.activeTool
              : themeClasses.activeToolHover
          }`}
          title="ベジェ曲線ペン・パス作成 (P)"
        >
          <PenTool className="w-4 h-4 sm:w-4 sm:h-4 shrink-0" />
          <span className="hidden sm:block absolute bottom-0.5 right-0.5 text-[6.5px] font-mono font-bold opacity-60 leading-none pointer-events-none">
            P
          </span>
        </button>
      )}

      {/* Brush Multi-Tool with Full Pen Types Palette */}
      {isToolVisible('brush') && (
        <div className="relative shrink-0 flex items-center justify-center" ref={brushMenuRef}>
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
            className={`group w-9 h-9 sm:w-8 sm:h-8 min-w-[36px] sm:min-w-[32px] min-h-[36px] sm:min-h-[32px] rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
              toolMode === 'brush' || showBrushMenu
                ? themeClasses.activeTool
                : themeClasses.activeToolHover
            }`}
            title={`手書きペン (${currentPenPreset.name})${isCustomPen ? ' [カスタムペン]' : ''} (B) - クリックでペンの種類を変更 (右クリックでもブラシ設定を開閉可能)`}
          >
            <CurrentPenIcon className="w-4 h-4 sm:w-4 sm:h-4 shrink-0" />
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
      )}

      {/* Geometric Shapes Multi-Tool */}
      {isToolVisible('shape') && (
        <div className="relative shrink-0 flex items-center justify-center" ref={shapeMenuRef}>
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
            className={`group w-9 h-9 sm:w-8 sm:h-8 min-w-[36px] sm:min-w-[32px] min-h-[36px] sm:min-h-[32px] rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
              isCurrentToolShape || showShapeMenu
                ? themeClasses.activeTool
                : themeClasses.activeToolHover
            }`}
            title={`幾何学図形ツール (${currentShapeTool.label}) (R: 長方形 / O: 楕円) - クリックで全20種類の図形パレットを開閉 (右クリックでも開閉可能)`}
          >
            <CurrentShapeIcon className="w-4 h-4 sm:w-4 sm:h-4 shrink-0" />
            <span className="absolute bottom-0.5 right-0.5 text-[7px] font-mono opacity-70 leading-none pointer-events-none">
              ▾
            </span>
          </button>
        </div>
      )}

      {/* Eraser Tool */}
      {isToolVisible('eraser') && (
        <button
          onClick={() => setToolMode('eraser')}
          className={`group w-9 h-9 sm:w-8 sm:h-8 min-w-[36px] sm:min-w-[32px] min-h-[36px] sm:min-h-[32px] rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
            toolMode === 'eraser'
              ? themeClasses.activeTool
              : themeClasses.activeToolHover
          }`}
          title="消しゴム (E)"
        >
          <Eraser className="w-4 h-4 sm:w-4 sm:h-4 shrink-0" />
          <span className="hidden sm:block absolute bottom-0.5 right-0.5 text-[6.5px] font-mono font-bold opacity-60 leading-none pointer-events-none">
            E
          </span>
        </button>
      )}

      {/* Ruler / Dimension & Measure Tool */}
      {isToolVisible('ruler') && (
        <button
          id="btn-toolbar-ruler"
          onClick={() => setToolMode('ruler')}
          className={`group w-9 h-9 sm:w-8 sm:h-8 min-w-[36px] sm:min-w-[32px] min-h-[36px] sm:min-h-[32px] rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
            toolMode === 'ruler'
              ? themeClasses.activeTool
              : themeClasses.activeToolHover
          }`}
          title="定規・寸法計測ツール (M) - ドラッグして距離・字幅・角度を計測 (Shiftで水平/垂直固定)"
        >
          <Ruler className="w-4 h-4 sm:w-4 sm:h-4 shrink-0" />
          <span className="hidden sm:block absolute bottom-0.5 right-0.5 text-[6.5px] font-mono font-bold opacity-60 leading-none pointer-events-none">
            M
          </span>
        </button>
      )}

      {/* Hand Tool */}
      {isToolVisible('hand') && (
        <button
          onClick={() => setToolMode('hand')}
          className={`flex group w-9 h-9 sm:w-8 sm:h-8 min-w-[36px] sm:min-w-[32px] min-h-[36px] sm:min-h-[32px] rounded-lg items-center justify-center relative shrink-0 cursor-pointer ${
            toolMode === 'hand'
              ? themeClasses.activeTool
              : themeClasses.activeToolHover
          }`}
          title="手のひら・画面移動 (Space+ドラッグ / 中ボタンドラッグでも移動可能)"
        >
          <Hand className="w-4 h-4 sm:w-4 sm:h-4 shrink-0" />
        </button>
      )}

      {/* Mobile Unified Grid & Guides Bottom Sheet Trigger */}
      <div className="sm:hidden relative flex items-center shrink-0">
        <button
          onClick={() => {
            setShowBrushMenu(false);
            setShowShapeMenu(false);
            setShowGridMenu((prev) => !prev);
          }}
          className={`group w-9 h-9 min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center relative shrink-0 cursor-pointer ${
            gridSettings.showGrid || showGridMenu
              ? themeClasses.activeTool
              : themeClasses.activeToolHover
          }`}
          title="方眼・ガイド・下絵・保存メニュー"
        >
          <Grid className="w-4 h-4 shrink-0" />
          <span className="absolute bottom-0.5 right-0.5 text-[6.5px] font-mono font-bold text-emerald-600 dark:text-emerald-400 leading-none pointer-events-none">
            {gridSettings.gridSize || DEFAULT_GRID_SIZE}
          </span>
        </button>
      </div>
    </div>
  );
});

PrimaryToolButtons.displayName = 'PrimaryToolButtons';
