import type { FontProject, GlyphData, PathContour } from '../../types';

export type WritingMode = 'horizontal' | 'vertical';

export interface CachedGlyphGeometry {
  metadata: FontProject['metadata'];
  pixelFontSettings: FontProject['pixelFontSettings'];
  contours: PathContour[];
  hasVector: boolean;
  svgPath: string;
  bbox: { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number };
}

export interface BaseStripGlyphVisual {
  index: number;
  char: string;
  unicode: number;
  glyph: GlyphData | undefined;
  contours: PathContour[];
  svgPath: string;
  bbox: { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number };
  baseEffectiveLsb: number;
  baseAdvanceWidth: number;
  baseVertAdvance: number;
  baseKernWithPrev: number;
  prevChar: string;
  hasVector: boolean;
}

export type MetricsDragPreview =
  | { kind: 'lsb'; unicode: number; value: number }
  | { kind: 'advance'; unicode: number; value: number }
  | { kind: 'vertAdvance'; unicode: number; value: number }
  | { kind: 'moveBody'; unicode: number; dx: number; dy: number }
  | { kind: 'kern'; pairKey: string; prevChar: string; currChar: string; value: number };

export interface MetricsDragSession {
  kind: 'lsb' | 'advance' | 'kern' | 'vertAdvance' | 'moveBody';
  unicode: number;
  pointerId?: number;
  prevChar?: string;
  currChar?: string;
  startClientX: number;
  startClientY: number;
  startValue: number;
  latestValue: number;
  latestDx?: number;
  latestDy?: number;
  hasChanged: boolean;
}
