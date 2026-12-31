import { ShapePreset, ToolMode } from "../../../types";

export interface ShapeParameters {
  cornerRadiusMode: 'ratio' | 'px';
  cornerRadiusRatio: number; // 0..0.5
  cornerRadiusPx: number;    // 0..400
  ringThicknessMode: 'ratio' | 'px';
  ringInnerRatio: number;    // 0.1..0.95
  ringThicknessPx: number;   // 4..400
  polygonSides: number;      // 3..24
  starPoints: number;        // 3..24
  starInnerRatio: number;    // 0.1..0.9
  sparkleInnerRatio: number; // 0.08..0.6
  starburstPoints: number;   // 4..24
  starburstInnerRatio: number; // 0.1..0.9
  parallelogramSlantDeg: number; // -45..45
  lineWidth: number;         // 2..300
  lineCap: 'butt' | 'round';
  semicircleDirection: 'top' | 'bottom' | 'left' | 'right';
  triangleDirection: 'up' | 'down' | 'left' | 'right';
  rightTriangleCorner: 'bl' | 'br' | 'tl' | 'tr';
}

export const DEFAULT_SHAPE_PARAMETERS: ShapeParameters = {
  cornerRadiusMode: 'ratio',
  cornerRadiusRatio: 0.2,
  cornerRadiusPx: 60,
  ringThicknessMode: 'ratio',
  ringInnerRatio: 0.55,
  ringThicknessPx: 60,
  polygonSides: 6,
  starPoints: 5,
  starInnerRatio: 0.42,
  sparkleInnerRatio: 0.22,
  starburstPoints: 8,
  starburstInnerRatio: 0.45,
  parallelogramSlantDeg: 18,
  lineWidth: 32,
  lineCap: 'butt',
  semicircleDirection: 'top',
  triangleDirection: 'up',
  rightTriangleCorner: 'bl',
};

export interface ShapeDragBuildOptions {
  shiftKey?: boolean;
  altKey?: boolean;
  ignoreCenterMode?: boolean;
  forceSquare?: boolean;
  fromCenter?: boolean;
  lineWidth?: number;
  params?: Partial<ShapeParameters>;
}

/**
 * Geometric Shape Presets Catalog for Font Design & Lettering
 */
export const SHAPE_PRESETS: ShapePreset[] = [
  { id: 'circle', name: '正円', category: 'basic', description: '正円（4ノード高精度ベジェ）' },
  { id: 'ellipse', name: '楕円', category: 'basic', description: '横長・平体楕円' },
  { id: 'square', name: '正方形', category: 'basic', description: '幾何学フォント基本正方形' },
  { id: 'rect', name: '長方形', category: 'basic', description: 'バー・横棒・縦棒' },
  { id: 'rounded_rect', name: '角丸四角', category: 'basic', description: 'ソフトな角丸四角形' },
  { id: 'triangle', name: '正三角形', category: 'polygon', description: '上向き正三角形' },
  { id: 'triangle_down', name: '逆三角形', category: 'polygon', description: '下向き三角形' },
  { id: 'right_triangle', name: '直角三角形', category: 'polygon', description: 'かな作字・止め用直角三角' },
  { id: 'diamond', name: '菱形 (ダイヤ)', category: 'polygon', description: '濁点・装飾用菱形' },
  { id: 'hexagon', name: '六角形', category: 'polygon', description: 'ハニカム六角形' },
  { id: 'star', name: '星型 (5芒星)', category: 'symbol', description: '五角星・スター' },
  { id: 'sparkle', name: '星芒形 (4芒星)', category: 'symbol', description: 'きらめき・十字星芒形・スパークル' },
  { id: 'starburst', name: '星芒形 (8芒星)', category: 'symbol', description: '8放射スターバースト' },
  { id: 'heart', name: 'ハート型', category: 'symbol', description: '滑らかなベジェ曲線ハート' },
  { id: 'semicircle', name: '半円', category: 'decorative', description: 'アーチ・半円' },
  { id: 'crescent', name: '三日月', category: 'decorative', description: '三日月・ムーン' },
  { id: 'ring', name: 'ドーナツ (リング)', category: 'decorative', description: '二重円・中空リング' },
  { id: 'pill', name: 'カプセル', category: 'decorative', description: '角丸長円・カプセル' },
  { id: 'parallelogram', name: '平行四辺形', category: 'decorative', description: '傾斜バー・スラッシュ' },
];

export const SHAPE_TOOL_MODES: readonly ToolMode[] = [
  'rect',
  'square',
  'rounded_rect',
  'pill',
  'ellipse',
  'circle',
  'triangle',
  'triangle_down',
  'right_triangle',
  'semicircle',
  'ring',
  'parallelogram',
  'crescent',
  'star',
  'heart',
  'sparkle',
  'starburst',
  'diamond',
  'polygon',
  'line',
  'hexagon',
];

export const isShapeToolMode = (mode: ToolMode): boolean => SHAPE_TOOL_MODES.includes(mode);
