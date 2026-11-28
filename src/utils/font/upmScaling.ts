import {
  FontMetadata,
  GlyphData,
  IvsGlyphVariant,
  OpenTypeFeaturesConfig,
  PathContour,
  PaltGlyphMetric,
  VpalGlyphMetric,
} from '../../types';

/**
 * UPM scaling (H4 / M3): one place that knows which project values are
 * font-unit quantities and therefore scale with unitsPerEm.
 *
 * Scaled: metadata metrics (ascender, descender, capHeight, xHeight,
 * lineGap, typo* and win*), glyph advanceWidth / lsb / contour coordinates
 * (including vectorContoursBackup), IVS variant glyphs, kerning amounts,
 * OpenType vertical metrics, custom kerning amounts and the palt/vpal
 * lists. Not scaled, because they are not font-unit quantities: code
 * points (ligature / substitution targets), mojikumi table values (em
 * ratios), pixel grid sizes, trace settings and weight/width classes.
 */

export function scaleFontUnitValue(value: number | undefined, ratio: number): number | undefined {
  if (value === undefined || !Number.isFinite(value)) return value;
  return Math.round(value * ratio);
}

type UPM_METRIC_FIELD =
  | 'ascender'
  | 'descender'
  | 'capHeight'
  | 'xHeight'
  | 'lineGap'
  | 'typoAscender'
  | 'typoDescender'
  | 'typoLineGap'
  | 'winAscent'
  | 'winDescent';

const METRIC_FIELDS: UPM_METRIC_FIELD[] = [
  'ascender',
  'descender',
  'capHeight',
  'xHeight',
  'lineGap',
  'typoAscender',
  'typoDescender',
  'typoLineGap',
  'winAscent',
  'winDescent',
];

/** Scale the UPM-proportional fields of a metadata object. Undefined fields stay undefined. */
export function scaleMetadataForUpm(metadata: FontMetadata, ratio: number): FontMetadata {
  const next: FontMetadata = { ...metadata };
  for (const field of METRIC_FIELDS) {
    const scaled = scaleFontUnitValue(metadata[field], ratio);
    if (scaled !== undefined) next[field] = scaled;
  }
  return next;
}

function scaleContourList(contours: PathContour[] | undefined, ratio: number): PathContour[] {
  return (contours || []).map((c) => ({
    ...c,
    nodes: (c.nodes || []).map((n) => ({
      ...n,
      x: Math.round(n.x * ratio),
      y: Math.round(n.y * ratio),
      handleIn: n.handleIn
        ? { x: Math.round(n.handleIn.x * ratio), y: Math.round(n.handleIn.y * ratio) }
        : null,
      handleOut: n.handleOut
        ? { x: Math.round(n.handleOut.x * ratio), y: Math.round(n.handleOut.y * ratio) }
        : null,
    })),
  }));
}

/** Scale one glyph: advanceWidth, lsb, contours and vectorContoursBackup. */
export function scaleGlyphForUpm(glyph: GlyphData, ratio: number, oldUpm: number): GlyphData {
  return {
    ...glyph,
    advanceWidth: Math.round((glyph.advanceWidth || oldUpm) * ratio),
    lsb: Math.round(glyph.lsb * ratio),
    contours: scaleContourList(glyph.contours, ratio),
    ...(glyph.vectorContoursBackup
      ? { vectorContoursBackup: scaleContourList(glyph.vectorContoursBackup, ratio) }
      : {}),
  };
}

function scalePaltMetric(m: PaltGlyphMetric, ratio: number): PaltGlyphMetric {
  return {
    ...m,
    originalAdvance: Math.round(m.originalAdvance * ratio),
    proportionalAdvance: Math.round(m.proportionalAdvance * ratio),
    xPlacement: Math.round(m.xPlacement * ratio),
    deltaAdvance: Math.round(m.deltaAdvance * ratio),
    opticalMarginLeft: Math.round(m.opticalMarginLeft * ratio),
    opticalMarginRight: Math.round(m.opticalMarginRight * ratio),
  };
}

function scaleVpalMetric(m: VpalGlyphMetric, ratio: number): VpalGlyphMetric {
  return {
    ...m,
    originalAdvance: Math.round(m.originalAdvance * ratio),
    proportionalAdvance: Math.round(m.proportionalAdvance * ratio),
    yPlacement: Math.round(m.yPlacement * ratio),
    deltaAdvance: Math.round(m.deltaAdvance * ratio),
    opticalMarginTop: Math.round(m.opticalMarginTop * ratio),
    opticalMarginBottom: Math.round(m.opticalMarginBottom * ratio),
  };
}

/** Scale the font-unit values inside an OpenType features config. */
export function scaleOpenTypeFeaturesForUpm(
  config: OpenTypeFeaturesConfig | undefined,
  ratio: number
): OpenTypeFeaturesConfig | undefined {
  if (!config) return config;
  const next: OpenTypeFeaturesConfig = { ...config };
  if (config.verticalWriting) {
    next.verticalWriting = {
      ...config.verticalWriting,
      defaultVertAdvance: Math.round(config.verticalWriting.defaultVertAdvance * ratio),
      vertOriginY: Math.round(config.verticalWriting.vertOriginY * ratio),
    };
  }
  if (config.customKerningPairs) {
    next.customKerningPairs = config.customKerningPairs.map((p) => ({
      ...p,
      amount: Math.round(p.amount * ratio),
    }));
  }
  if (config.palt) {
    next.palt = {
      ...config.palt,
      paltList: config.palt.paltList.map((m) => scalePaltMetric(m, ratio)),
      vpalList: config.palt.vpalList.map((m) => scaleVpalMetric(m, ratio)),
    };
  }
  return next;
}

/** Scale one IVS variant (its glyph only; id / code points are not metrics). */
export function scaleIvsVariantForUpm(variant: IvsGlyphVariant, ratio: number, oldUpm: number): IvsGlyphVariant {
  return {
    ...variant,
    glyph: scaleGlyphForUpm(variant.glyph, ratio, oldUpm),
    updatedAt: Date.now(),
  };
}

/** Scale a kerning map (values are font-unit offsets). */
export function scaleKerningForUpm(
  kerning: Record<string, number> | undefined,
  ratio: number
): Record<string, number> | undefined {
  if (!kerning) return kerning;
  const next: Record<string, number> = {};
  for (const [key, value] of Object.entries(kerning)) {
    next[key] = Math.round(value * ratio);
  }
  return next;
}
