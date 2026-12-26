import { Point, PathContour } from './geometry';

export type PixelDotShape = 'square' | 'round' | 'squircle' | 'diamond';

export interface PixelGlyphData {
  width: number;
  height: number;
  data: number[]; // 0 or 1 binary array of length width * height
  shape?: PixelDotShape;
}

export interface GlyphComponentRef {
  id: string;
  sourceType: 'customPart' | 'glyph';
  sourceId: string;
  contourIds: string[];
  offset: { x: number; y: number };
  scale: { x: number; y: number };
  rotationDeg?: number;
  preserveStrokeWidth?: boolean;
}

export interface RadicalLinkSource {
  sourceType: 'customPart' | 'glyph';
  sourceId: string;
  sourceContours: PathContour[];
  name?: string;
  preserveStrokeWidth?: boolean;
  initialTransform?: {
    offset: { x: number; y: number };
    scale: { x: number; y: number };
  };
}

export type GlyphAnchorRole = 'base' | 'mark' | 'dakuten' | 'handakuten' | 'accent';

export interface GlyphAnchor {
  id: string;
  name: string;
  x: number;
  y: number;
  role?: GlyphAnchorRole;
}

export interface DraftLayer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  color?: string;
  contours: PathContour[];
}

export type GlyphStatus = 'todo' | 'draft' | 'review' | 'done';

export type GlyphColorLabel = 'red' | 'orange' | 'amber' | 'green' | 'blue' | 'purple' | 'gray';

export interface GlyphData {
  unicode: number;
  char: string;
  name: string;
  advanceWidth: number;
  lsb: number;
  contours: PathContour[];
  vectorContoursBackup?: PathContour[];
  pixelData?: PixelGlyphData;
  componentRefs?: GlyphComponentRef[];
  vertAdvanceHeight?: number;
  vertTopSideBearing?: number;
  vertOriginY?: number;
  anchors?: GlyphAnchor[];
  draftLayers?: DraftLayer[];
  modified?: boolean;
  notes?: string;
  tags?: string[];
  status?: GlyphStatus;
  colorLabel?: GlyphColorLabel;
  locked?: boolean;
  updatedAt?: number;
}

export interface CustomGuideline {
  id: string;
  type: 'h' | 'v' | 'diagonal';
  /**
   * L3: for 'h'/'v' this is the line's coordinate (y / x). For
   * 'diagonal' it is an unused dummy 0: drawing
   * (CustomGuidelinesLayer.getDiagonalLineEndpoints) and snapping
   * (snapOperations / useCustomGuidelines.finishDraggingGuideline)
   * read only p1/p2/angle. The field stays required so the type does
   * not change; do not read position for diagonal guides.
   */
  position: number;
  p1?: { x: number; y: number };
  p2?: { x: number; y: number };
  angle?: number;
  label?: string;
  color?: string;
}

export interface SnapMetrics {
  lsb: number;
  advanceWidth: number;
  baseline: number;
  ascender: number;
  capHeight: number;
  xHeight: number;
  descender: number;
  upm?: number;
}

export interface RulerMeasurement {
  start: Point;
  end: Point;
  active: boolean;
}

export interface SnapGuideLine {
  id: string;
  type: 'h' | 'v' | 'diagonal';
  position: number;
  targetName: string;
  targetType: 'baseline' | 'lsb' | 'rsb' | 'metric' | 'contour' | 'center' | 'custom' | 'grid' | 'node';
  color?: string;
  snapPoint?: Point;
  matchedSource?: string;
  p1?: Point;
  p2?: Point;
  angle?: number;
}
