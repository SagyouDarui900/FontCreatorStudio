import React from 'react';
import {
  Square,
  Circle,
  Triangle,
  Star,
  Heart,
  Sparkles,
  Diamond,
  Hexagon,
  Minus,
  Disc,
  Moon,
  Slash,
  Pen,
  Droplet,
  Smile,
  Paintbrush,
  Feather,
  PenTool,
  CircleDot,
  PenLine,
  Highlighter,
  Pencil,
  SquareDot,
  Spline,
  Plus,
  ArrowRight,
  ChevronRight,
  Flower2,
} from 'lucide-react';
import {
  ToolMode,
  BrushStyle,
  JapaneseGuidePattern,
  VerticalGuidePattern,
  UserPenPreset,
} from '../../types';

import { GridPurposePresetSettings } from '../../utils/gridGuideHelpers';

export function isCustomPenPreset(preset?: Pick<UserPenPreset, 'id' | 'isCustom'> | null): boolean {
  if (!preset) return false;
  return Boolean(
    preset.isCustom ||
      preset.id?.startsWith('preset-custom-') ||
      preset.id?.startsWith('custom-') ||
      preset.id?.startsWith('preset-copy-') ||
      preset.id?.startsWith('preset-imported-')
  );
}

export const PEN_ICONS: Record<BrushStyle, React.FC<{ className?: string }>> = {
  signpen: Pen,
  sumi: Droplet,
  marumoji: Smile,
  brush: Paintbrush,
  fountain: Feather,
  mincho_nib: Feather,
  reisho_chisel: PenTool,
  g_pen: PenTool,
  pixel_dot: Square,
  marker: CircleDot,
  ballpoint: PenLine,
  chalk: Sparkles,
  calligraphy: PenTool,
  highlighter: Highlighter,
  pencil: Pencil,
  sharp: Square,
  sharp_round: SquareDot,
  wobbly: Spline,
  polygon: Hexagon,
  double_line: Minus,
  dotted: CircleDot,
  bristle: Paintbrush,
  reed: Slash,
  round_nib: PenLine,
  fine_brush: Feather,
};

export const PillIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <rect x="3" y="7" width="18" height="10" rx="5" ry="5" />
  </svg>
);

export const FrameIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" className={className}>
    <rect x="3.5" y="3.5" width="17" height="17" />
    <rect x="8" y="8" width="8" height="8" />
  </svg>
);

export const ChamferRectIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" className={className}>
    <polygon points="8,3.5 16,3.5 20.5,8 20.5,16 16,20.5 8,20.5 3.5,16 3.5,8" />
  </svg>
);

export const TrapezoidIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" className={className}>
    <polygon points="7,5 17,5 20.5,19 3.5,19" />
  </svg>
);

export const LBracketIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" className={className}>
    <polygon points="5,4 10,4 10,14 20,14 20,19 5,19" />
  </svg>
);

export const QuarterArcIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" className={className}>
    <path d="M5 19 L5 5 A14 14 0 0 1 19 19 Z" />
  </svg>
);

export const ArchIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" className={className}>
    <path d="M5 20 L5 11 A7 7 0 0 1 19 11 L19 20 Z" />
  </svg>
);

export const SHAPE_TOOLS: { id: ToolMode; label: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'rect', label: '長方形 (Rectangle)', icon: Square },
  { id: 'square', label: '正方形 (Square)', icon: Square },
  { id: 'ellipse', label: '楕円 (Ellipse)', icon: Circle },
  { id: 'circle', label: '正円 (Circle)', icon: Circle },
  { id: 'rounded_rect', label: '角丸四角形 (Rounded)', icon: Square },
  { id: 'chamfer_rect', label: '角切り四角 (Chamfer)', icon: ChamferRectIcon },
  { id: 'frame', label: '四角枠 (Frame)', icon: FrameIcon },
  { id: 'pill', label: 'カプセル (Capsule/Pill)', icon: PillIcon },
  { id: 'cross', label: '十字・プラス (Cross)', icon: Plus },
  { id: 'l_bracket', label: 'L字コーナー (L-Bracket)', icon: LBracketIcon },
  { id: 'triangle', label: '正三角形 (Triangle)', icon: Triangle },
  { id: 'triangle_down', label: '逆三角形 (Inverted)', icon: Triangle },
  { id: 'right_triangle', label: '直角三角形 (Right Triangle)', icon: Triangle },
  { id: 'trapezoid', label: '台形 (Trapezoid)', icon: TrapezoidIcon },
  { id: 'semicircle', label: '半円 (Semicircle)', icon: Circle },
  { id: 'quarter_arc', label: '扇形・1/4円 (Quarter Arc)', icon: QuarterArcIcon },
  { id: 'arch', label: 'アーチ・門型 (Arch)', icon: ArchIcon },
  { id: 'ring', label: 'ドーナツ・二重円 (Ring)', icon: Disc },
  { id: 'parallelogram', label: '平行四辺形 (Parallelogram)', icon: Slash },
  { id: 'diamond', label: '菱形 (Diamond)', icon: Diamond },
  { id: 'polygon', label: '多角形 (Polygon)', icon: Hexagon },
  { id: 'line', label: '直線バー (Line)', icon: Minus },
  { id: 'teardrop', label: '雫・ドロップ (Teardrop)', icon: Droplet },
  { id: 'arrow', label: '矢印 (Arrow)', icon: ArrowRight },
  { id: 'chevron', label: 'シェブロン (Chevron)', icon: ChevronRight },
  { id: 'star', label: '星型 (5芒星)', icon: Star },
  { id: 'sparkle', label: '4芒星 (Sparkle)', icon: Sparkles },
  { id: 'starburst', label: '8芒星 (Starburst)', icon: Sparkles },
  { id: 'flower', label: '花形 (Flower)', icon: Flower2 },
  { id: 'heart', label: 'ハート (Heart)', icon: Heart },
  { id: 'crescent', label: '三日月 (Crescent)', icon: Moon },
];

export const SHAPE_TOOL_GROUPS: Array<{ title: string; ids: ToolMode[] }> = [
  {
    title: '基本・枠・構造パーツ',
    ids: ['rect', 'square', 'ellipse', 'circle', 'rounded_rect', 'chamfer_rect', 'frame', 'pill', 'cross', 'l_bracket'],
  },
  {
    title: '多角形・曲線・幾何学',
    ids: ['triangle', 'triangle_down', 'right_triangle', 'trapezoid', 'semicircle', 'quarter_arc', 'arch', 'ring', 'parallelogram', 'diamond', 'polygon', 'line'],
  },
  {
    title: '矢印・記号・星・装飾',
    ids: ['arrow', 'chevron', 'teardrop', 'star', 'sparkle', 'starburst', 'flower', 'heart', 'crescent'],
  },
];

export function getToolbarButtonSizeClasses(size: 'compact' | 'standard' | 'large'): string {
  if (size === 'compact') {
    return 'w-7 h-7 sm:w-7 sm:h-7 min-w-[28px] min-h-[28px]';
  }
  if (size === 'large') {
    return 'w-11 h-11 sm:w-10 sm:h-10 min-w-[44px] sm:min-w-[40px] min-h-[44px] sm:min-h-[40px]';
  }
  return 'w-9 h-9 sm:w-8 sm:h-8 min-w-[36px] sm:min-w-[32px] min-h-[36px] sm:min-h-[32px]';
}

export function getToolbarIconSizeClasses(size: 'compact' | 'standard' | 'large'): string {
  if (size === 'compact') return 'w-3.5 h-3.5 shrink-0';
  if (size === 'large') return 'w-5 h-5 shrink-0';
  return 'w-4 h-4 sm:w-4 sm:h-4 shrink-0';
}

export const PRESSURE_MODES: { id: 'high' | 'normal' | 'low' | 'off'; label: string; desc: string }[] = [
  { id: 'high', label: '高', desc: '軽快な強弱' },
  { id: 'normal', label: '標準', desc: '自然な筆圧' },
  { id: 'low', label: '低', desc: 'しっかりめ' },
  { id: 'off', label: 'OFF', desc: '太さ均一' },
];

export const VERTICAL_GUIDES: { id: VerticalGuidePattern; label: string }[] = [
  { id: 'none', label: 'なし' },
  { id: 'center', label: '中心' },
  { id: 'thirds', label: '3分割' },
  { id: 'quarters', label: '4分割' },
  { id: 'eighths', label: '8分割' },
];

export const JAPANESE_GUIDES: { id: JapaneseGuidePattern; label: string }[] = [
  { id: 'none', label: 'なし' },
  { id: 'cross', label: '十字格' },
  { id: 'tian', label: '田字格' },
  { id: 'jiugong', label: '九宮格 (3×3)' },
  { id: 'sixteen', label: '十六宮格 (4×4)' },
  { id: 'mi', label: '米字格' },
];

export interface GridPurposePreset {
  id: string;
  label: string;
  desc: string;
  settings: GridPurposePresetSettings;
}

export const GRID_PURPOSE_PRESETS: GridPurposePreset[] = [
  {
    id: 'kanji',
    label: '漢字作字',
    desc: '100 unit + 田字格 + 漢字枠',
    settings: {
      showGrid: true,
      gridSize: 100,
      gridOpacity: 35,
      japaneseGuide: 'tian',
      verticalGuide: 'none',
      showBodyFrame: true,
      showKanaFrame: false,
      showMetrics: true,
      showVerticalCenter: true,
    },
  },
  {
    id: 'kana',
    label: 'かな・バランス',
    desc: '100 unit + 十字 + かな枠',
    settings: {
      showGrid: true,
      gridSize: 100,
      gridOpacity: 35,
      japaneseGuide: 'cross',
      verticalGuide: 'none',
      showBodyFrame: false,
      showKanaFrame: true,
      showMetrics: true,
      showVerticalCenter: true,
    },
  },
  {
    id: 'latin',
    label: '欧文メトリクス',
    desc: '50 unit + 基準線 + 中心軸',
    settings: {
      showGrid: true,
      gridSize: 50,
      gridOpacity: 35,
      japaneseGuide: 'none',
      verticalGuide: 'center',
      showBodyFrame: false,
      showKanaFrame: false,
      showMetrics: true,
      showVerticalCenter: true,
    },
  },
  {
    id: 'precision',
    label: '精密方眼',
    desc: '25 unit方眼のみ',
    settings: {
      showGrid: true,
      gridSize: 25,
      gridOpacity: 30,
      japaneseGuide: 'none',
      verticalGuide: 'none',
      showBodyFrame: false,
      showKanaFrame: false,
      showMetrics: false,
      showVerticalCenter: false,
    },
  },
];
