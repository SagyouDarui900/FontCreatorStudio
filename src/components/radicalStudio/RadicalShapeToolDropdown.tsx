import React from 'react';
import {
  Square,
  Circle,
  Triangle,
  CircleDot,
  Disc,
  Slash,
  Diamond,
  Hexagon,
  Star,
  Sparkles,
  Heart,
  Moon,
  ChevronDown,
  Minus,
  Plus,
  Droplet,
  ArrowRight,
  ChevronRight,
  Flower2,
} from 'lucide-react';
import { ToolMode, ShapeType } from '../../types';
import { ThemeClasses, getThemeClasses } from '../../utils/theme';
import { isShapeToolMode } from '../../utils/path';

export interface RadicalShapeOption {
  id: ShapeType;
  shortLabel: string;
  label: string;
  icon: React.ReactNode;
}

export const RADICAL_SHAPE_OPTIONS: RadicalShapeOption[] = [
  { id: 'rect', shortLabel: '四角', label: '四角形 (Rect)', icon: <Square className="w-3.5 h-3.5" /> },
  { id: 'square', shortLabel: '正方形', label: '正方形 (Square)', icon: <Square className="w-3.5 h-3.5" /> },
  { id: 'rounded_rect', shortLabel: '角丸', label: '角丸四角形 (Rounded Rect)', icon: <Square className="w-3.5 h-3.5 rounded-sm" /> },
  { id: 'chamfer_rect', shortLabel: '角切り', label: '角切り四角 (Chamfer)', icon: <Hexagon className="w-3.5 h-3.5" /> },
  { id: 'frame', shortLabel: '四角枠', label: '四角枠 (Frame)', icon: <Square className="w-3.5 h-3.5" /> },
  { id: 'pill', shortLabel: 'カプセル', label: 'カプセル (Pill)', icon: <CircleDot className="w-3.5 h-3.5" /> },
  { id: 'cross', shortLabel: '十字', label: '十字・プラス (Cross)', icon: <Plus className="w-3.5 h-3.5" /> },
  { id: 'l_bracket', shortLabel: 'L字', label: 'L字コーナー (L-Bracket)', icon: <ChevronRight className="w-3.5 h-3.5 rotate-45" /> },
  { id: 'ellipse', shortLabel: '楕円', label: '楕円 (Ellipse)', icon: <Circle className="w-3.5 h-3.5" /> },
  { id: 'circle', shortLabel: '正円', label: '正円 (Circle)', icon: <Circle className="w-3.5 h-3.5" /> },
  { id: 'triangle', shortLabel: '三角', label: '三角形 (Triangle)', icon: <Triangle className="w-3.5 h-3.5" /> },
  { id: 'triangle_down', shortLabel: '逆三角', label: '逆三角形 (Triangle Down)', icon: <Triangle className="w-3.5 h-3.5 rotate-180" /> },
  { id: 'right_triangle', shortLabel: '直角', label: '直角三角形', icon: <Triangle className="w-3.5 h-3.5" /> },
  { id: 'trapezoid', shortLabel: '台形', label: '台形 (Trapezoid)', icon: <Triangle className="w-3.5 h-3.5" /> },
  { id: 'semicircle', shortLabel: '半円', label: '半円 (Semicircle)', icon: <Circle className="w-3.5 h-3.5" /> },
  { id: 'quarter_arc', shortLabel: '扇形', label: '扇形・1/4円 (Quarter Arc)', icon: <Circle className="w-3.5 h-3.5" /> },
  { id: 'arch', shortLabel: 'アーチ', label: 'アーチ・門型 (Arch)', icon: <Circle className="w-3.5 h-3.5" /> },
  { id: 'ring', shortLabel: 'リング', label: 'ドーナツ (Ring)', icon: <Disc className="w-3.5 h-3.5" /> },
  { id: 'parallelogram', shortLabel: '平行', label: '平行四辺形', icon: <Slash className="w-3.5 h-3.5" /> },
  { id: 'diamond', shortLabel: 'ダイヤ', label: '菱形 (Diamond)', icon: <Diamond className="w-3.5 h-3.5" /> },
  { id: 'polygon', shortLabel: '六角', label: '六角形 (Hexagon)', icon: <Hexagon className="w-3.5 h-3.5" /> },
  { id: 'teardrop', shortLabel: '雫', label: '雫・ドロップ (Teardrop)', icon: <Droplet className="w-3.5 h-3.5" /> },
  { id: 'arrow', shortLabel: '矢印', label: '矢印 (Arrow)', icon: <ArrowRight className="w-3.5 h-3.5" /> },
  { id: 'chevron', shortLabel: '山型', label: 'シェブロン (Chevron)', icon: <ChevronRight className="w-3.5 h-3.5" /> },
  { id: 'star', shortLabel: '星', label: '星型 (Star)', icon: <Star className="w-3.5 h-3.5" /> },
  { id: 'sparkle', shortLabel: '4芒星', label: '4芒星 (Sparkle)', icon: <Sparkles className="w-3.5 h-3.5" /> },
  { id: 'starburst', shortLabel: '8芒星', label: '8芒星 (Starburst)', icon: <Sparkles className="w-3.5 h-3.5" /> },
  { id: 'flower', shortLabel: '花形', label: '花形 (Flower)', icon: <Flower2 className="w-3.5 h-3.5" /> },
  { id: 'heart', shortLabel: 'ハート', label: 'ハート (Heart)', icon: <Heart className="w-3.5 h-3.5" /> },
  { id: 'crescent', shortLabel: '三日月', label: '三日月 (Crescent)', icon: <Moon className="w-3.5 h-3.5" /> },
  { id: 'line', shortLabel: '直線', label: '直線バー (Line)', icon: <Minus className="w-3.5 h-3.5" /> },
];

interface RadicalShapeToolButtonProps {
  toolMode: ToolMode;
  setToolMode: (mode: ToolMode) => void;
  activeShapeType: ShapeType;
  setActiveShapeType: (type: ShapeType) => void;
  showShapeMenu: boolean;
  setShowShapeMenu: React.Dispatch<React.SetStateAction<boolean>>;
  isLight: boolean;
  themeClasses?: ThemeClasses;
}

export const RadicalShapeToolButton: React.FC<RadicalShapeToolButtonProps> = ({
  toolMode,
  setToolMode,
  activeShapeType,
  setActiveShapeType,
  showShapeMenu,
  setShowShapeMenu,
  isLight,
  themeClasses,
}) => {
  const tc = themeClasses ?? getThemeClasses(isLight ? 'light' : 'dark');
  const activeShapeOption =
    RADICAL_SHAPE_OPTIONS.find((opt) => opt.id === activeShapeType) ?? RADICAL_SHAPE_OPTIONS[0];

  return (
    <div className="relative shrink-0">
      <div
        className={`flex items-center rounded text-xs font-semibold border transition-colors ${
          isShapeToolMode(toolMode)
            ? `${tc.activeTool} ${tc.accentBorder}`
            : `bg-[var(--fcs-surface-card)] ${tc.border} ${tc.textPrimary} ${tc.activeToolHover}`
        }`}
      >
        <button
          onClick={() => setToolMode(activeShapeType)}
          className="p-1.5 pl-2 pr-1 flex items-center gap-1"
          title={`図形描画ツール (${activeShapeOption.label})`}
        >
          {activeShapeOption.icon}
          <span className="hidden xl:inline text-[11px]">
            {activeShapeOption.shortLabel}
          </span>
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            setShowShapeMenu((prev) => !prev);
          }}
          className="p-1.5 pr-1.5 pl-0.5 opacity-70 hover:opacity-100 transition-opacity"
          title="図形の種類を選択"
        >
          <ChevronDown className="w-3 h-3" />
        </button>
      </div>

      {/* Dropdown Menu for Shapes */}
      {showShapeMenu && (
        <div
          className={`absolute top-full left-0 mt-1.5 p-1 rounded-lg border z-50 grid grid-cols-4 sm:grid-cols-5 gap-1 max-sm:hidden ${tc.border} ${
            isLight ? 'bg-[var(--fcs-surface-card)]' : 'bg-[var(--fcs-surface)]'
          }`}
        >
          {RADICAL_SHAPE_OPTIONS.map((s) => (
            <button
              key={s.id}
              onClick={(e) => {
                e.stopPropagation();
                setActiveShapeType(s.id);
                setToolMode(s.id);
                setShowShapeMenu(false);
              }}
              className={`p-1.5 rounded flex items-center justify-center transition-colors ${
                toolMode === s.id
                  ? tc.activeTool
                  : `${tc.textPrimary} ${tc.activeToolHover}`
              }`}
              title={s.label}
            >
              {s.icon}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

interface RadicalMobileShapeMenuProps {
  toolMode: ToolMode;
  setToolMode: (mode: ToolMode) => void;
  setActiveShapeType: (type: ShapeType) => void;
  setShowShapeMenu: React.Dispatch<React.SetStateAction<boolean>>;
  isLight: boolean;
  themeClasses?: ThemeClasses;
}

export const RadicalMobileShapeMenu: React.FC<RadicalMobileShapeMenuProps> = ({
  toolMode,
  setToolMode,
  setActiveShapeType,
  setShowShapeMenu,
  isLight,
  themeClasses,
}) => {
  const tc = themeClasses ?? getThemeClasses(isLight ? 'light' : 'dark');
  return (
    <div
      className={`absolute top-full left-2 mt-1.5 p-1 rounded-lg border z-50 grid grid-cols-5 gap-1 sm:hidden ${tc.border} ${
        isLight ? 'bg-[var(--fcs-surface-card)]' : 'bg-[var(--fcs-surface)]'
      }`}
    >
      {RADICAL_SHAPE_OPTIONS.map((s) => (
        <button
          type="button"
          key={s.id}
          onClick={(e) => {
            e.stopPropagation();
            setActiveShapeType(s.id);
            setToolMode(s.id);
            setShowShapeMenu(false);
          }}
          className={`p-1.5 rounded flex items-center justify-center transition-colors ${
            toolMode === s.id
              ? tc.activeTool
              : `${tc.textPrimary} ${tc.activeToolHover}`
          }`}
          title={s.label}
        >
          {s.icon}
        </button>
      ))}
    </div>
  );
};
