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
  frameThicknessMode: 'ratio' | 'px';
  frameInnerRatio: number;   // 0.1..0.9
  frameThicknessPx: number;  // 4..300
  chamferRatio: number;      // 0.05..0.45
  trapezoidTopRatio: number; // 0.1..0.95
  trapezoidDirection: 'up' | 'down' | 'left' | 'right';
  crossThicknessRatio: number; // 0.1..0.7
  lBracketCorner: 'bl' | 'br' | 'tl' | 'tr';
  lBracketThicknessRatio: number; // 0.1..0.7
  quarterArcCorner: 'bl' | 'br' | 'tl' | 'tr';
  quarterArcHollow: boolean;
  quarterArcThicknessRatio: number; // 0.12..0.85
  archDirection: 'up' | 'down' | 'left' | 'right';
  archHollow: boolean;
  archThicknessRatio: number; // 0.12..0.46
  teardropDirection: 'up' | 'down' | 'left' | 'right';
  arrowDirection: 'right' | 'left' | 'up' | 'down';
  arrowShaftRatio: number;   // 0.14..0.75
  arrowHeadRatio: number;    // 0.18..0.78
  chevronDirection: 'right' | 'left' | 'up' | 'down';
  chevronThicknessRatio: number; // 0.15..0.6
  flowerPetals: number;      // 4..12
  flowerInnerRatio: number;  // 0.3..0.85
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
  frameThicknessMode: 'ratio',
  frameInnerRatio: 0.65,
  frameThicknessPx: 60,
  chamferRatio: 0.22,
  trapezoidTopRatio: 0.6,
  trapezoidDirection: 'up',
  crossThicknessRatio: 0.34,
  lBracketCorner: 'bl',
  lBracketThicknessRatio: 0.3,
  quarterArcCorner: 'bl',
  quarterArcHollow: false,
  quarterArcThicknessRatio: 0.35,
  archDirection: 'up',
  archHollow: false,
  archThicknessRatio: 0.32,
  teardropDirection: 'up',
  arrowDirection: 'right',
  arrowShaftRatio: 0.38,
  arrowHeadRatio: 0.42,
  chevronDirection: 'right',
  chevronThicknessRatio: 0.34,
  flowerPetals: 6,
  flowerInnerRatio: 0.56,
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
  { id: 'chamfer_rect', name: '角切り四角', category: 'basic', description: '斜め45°面取りの角ゴシック四角' },
  { id: 'frame', name: '四角枠', category: 'basic', description: '口・□・囲み用の中空四角枠' },
  { id: 'cross', name: '十字・プラス', category: 'basic', description: '十・＋用の均等十字図形' },
  { id: 'l_bracket', name: 'L字コーナー', category: 'basic', description: '厂・匚・鉤括弧用の直角L字パーツ' },
  { id: 'triangle', name: '正三角形', category: 'polygon', description: '上向き正三角形' },
  { id: 'triangle_down', name: '逆三角形', category: 'polygon', description: '下向き三角形' },
  { id: 'right_triangle', name: '直角三角形', category: 'polygon', description: 'かな作字・止め用直角三角' },
  { id: 'trapezoid', name: '台形', category: 'polygon', description: '口・日・ウロコ構造に使える台形' },
  { id: 'diamond', name: '菱形 (ダイヤ)', category: 'polygon', description: '濁点・装飾用菱形' },
  { id: 'hexagon', name: '六角形', category: 'polygon', description: 'ハニカム六角形' },
  { id: 'star', name: '星型 (5芒星)', category: 'symbol', description: '五角星・スター' },
  { id: 'sparkle', name: '星芒形 (4芒星)', category: 'symbol', description: 'きらめき・十字星芒形・スパークル' },
  { id: 'starburst', name: '星芒形 (8芒星)', category: 'symbol', description: '8放射スターバースト' },
  { id: 'heart', name: 'ハート型', category: 'symbol', description: '滑らかなベジェ曲線ハート' },
  { id: 'arrow', name: '矢印', category: 'symbol', description: '→←↑↓用の均一バランス矢印' },
  { id: 'chevron', name: 'シェブロン', category: 'symbol', description: '山型・矢羽根・折れ記号' },
  { id: 'flower', name: '花形', category: 'symbol', description: 'スカラップ花びら装飾記号' },
  { id: 'semicircle', name: '半円', category: 'decorative', description: 'アーチ・半円' },
  { id: 'quarter_arc', name: '扇形・1/4円', category: 'decorative', description: 'C/J/U等のカーブ用1/4円扇形' },
  { id: 'arch', name: 'アーチ・門型', category: 'decorative', description: 'n/u/∩/∪向けの滑らかアーチ' },
  { id: 'teardrop', name: '雫 (ドロップ)', category: 'decorative', description: '点・濁点・終筆装飾用ドロップ' },
  { id: 'crescent', name: '三日月', category: 'decorative', description: '三日月・ムーン' },
  { id: 'ring', name: 'ドーナツ (リング)', category: 'decorative', description: '二重円・中空リング' },
  { id: 'pill', name: 'カプセル', category: 'decorative', description: '角丸長円・カプセル' },
  { id: 'parallelogram', name: '平行四辺形', category: 'decorative', description: '傾斜バー・スラッシュ' },
];

export const SHAPE_TOOL_MODES: readonly ToolMode[] = [
  'rect',
  'square',
  'rounded_rect',
  'chamfer_rect',
  'frame',
  'pill',
  'ellipse',
  'circle',
  'triangle',
  'triangle_down',
  'right_triangle',
  'trapezoid',
  'semicircle',
  'quarter_arc',
  'arch',
  'ring',
  'parallelogram',
  'cross',
  'l_bracket',
  'teardrop',
  'crescent',
  'arrow',
  'chevron',
  'flower',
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
