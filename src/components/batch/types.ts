export type AlignHorizontal = 'center' | 'keep';
export type AlignVertical = 'center' | 'baseline' | 'keep';
export type SizePreset = 'standard' | 'large' | 'kana' | 'compact' | 'custom';
export type TargetScope = 'all' | 'hiragana' | 'katakana' | 'kanji' | 'latin' | 'current';
export type BatchScaleMode = 'fitBox' | 'scalePercentage';

export interface BatchNormalizePersistedState {
  scope: TargetScope;
  scaleMode?: BatchScaleMode;
  sizePreset: SizePreset;
  targetWidth: number;
  targetHeight: number;
  scalePercentX?: number;
  scalePercentY?: number;
  lockScaleAspect?: boolean;
  offsetX?: number;
  offsetY?: number;
  rotateDeg?: number;
  slantDeg?: number;
  alignH: AlignHorizontal;
  alignV: AlignVertical;
  unifyAdvance: boolean;
  advanceWidth: number;
  optimizePoints: boolean;
  weightDelta: number;
  normalizeWinding: boolean;
  protectSmallKanaOrNarrow: boolean;
  proportionalProtect?: boolean;
  includePixelGlyphs: boolean;
  /**
   * Amounts of rotation / slant / percentage scaling already applied via
   * this modal, keyed by `u:<unicode>` for base glyphs and `ivs:<ivsKey>`
   * for IVS variants. normalizeGlyph treats the settings as absolute
   * targets against these amounts, so applying the same settings twice
   * does not accumulate.
   */
  appliedNormalizeByKey?: Record<string, AppliedNormalizeAmounts>;
}

/** Rotation / slant / percentage-scale amounts already applied to one glyph. */
export interface AppliedNormalizeAmounts {
  rotateDeg: number;
  slantDeg: number;
  scaleFactorX: number;
  scaleFactorY: number;
}

export const isAlignHorizontal = (value: string): value is AlignHorizontal =>
  value === 'center' || value === 'keep';

export const isAlignVertical = (value: string): value is AlignVertical =>
  value === 'center' || value === 'baseline' || value === 'keep';

export const isSizePreset = (value: string): value is SizePreset =>
  value === 'standard' ||
  value === 'large' ||
  value === 'kana' ||
  value === 'compact' ||
  value === 'custom';
