import {
  CustomGuideline,
  FontMetadata,
  GlyphData,
  IvsGlyphVariant,
  KerningClassPair,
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
 * lists. Custom guidelines and the grid size are scaled separately
 * (scaleCustomGuidelinesForUpm / scaleGridSizeForUpm): both are
 * font-unit quantities, but guidelines live in per-project localStorage
 * and gridSize in the app-level grid settings, not in the project.
 * Not scaled, because they are not font-unit quantities: code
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

function scaleFiniteRounded(value: number, ratio: number, fallback: number = 0): number {
  if (!Number.isFinite(value) || !Number.isFinite(ratio)) return fallback;
  return Math.round(value * ratio);
}

function scaleContourList(contours: PathContour[] | undefined, ratio: number): PathContour[] {
  if (!Number.isFinite(ratio) || ratio <= 0) return contours || [];
  return (contours || []).map((c) => ({
    ...c,
    nodes: (c.nodes || []).map((n) => ({
      ...n,
      x: scaleFiniteRounded(n.x, ratio),
      y: scaleFiniteRounded(n.y, ratio),
      handleIn: n.handleIn
        ? { x: scaleFiniteRounded(n.handleIn.x, ratio), y: scaleFiniteRounded(n.handleIn.y, ratio) }
        : null,
      handleOut: n.handleOut
        ? { x: scaleFiniteRounded(n.handleOut.x, ratio), y: scaleFiniteRounded(n.handleOut.y, ratio) }
        : null,
    })),
  }));
}

/** Scale one glyph: advanceWidth, lsb, vertical metrics, contours, backups, anchors, component offsets and draft layers. */
export function scaleGlyphForUpm(glyph: GlyphData, ratio: number, oldUpm: number): GlyphData {
  if (!Number.isFinite(ratio) || ratio <= 0) return glyph;
  const baseAdvance =
    typeof glyph.advanceWidth === 'number' && Number.isFinite(glyph.advanceWidth) && glyph.advanceWidth > 0
      ? glyph.advanceWidth
      : oldUpm;
  const baseLsb = typeof glyph.lsb === 'number' && Number.isFinite(glyph.lsb) ? glyph.lsb : 0;
  const scaledVertAdvance =
    typeof glyph.vertAdvanceHeight === 'number' && Number.isFinite(glyph.vertAdvanceHeight)
      ? Math.max(1, Math.round(glyph.vertAdvanceHeight * ratio))
      : undefined;
  const scaledVertTsb = scaleFontUnitValue(glyph.vertTopSideBearing, ratio);
  const scaledVertOriginY = scaleFontUnitValue(glyph.vertOriginY, ratio);
  return {
    ...glyph,
    advanceWidth: Math.max(1, Math.round(baseAdvance * ratio)),
    lsb: Math.round(baseLsb * ratio),
    contours: scaleContourList(glyph.contours, ratio),
    ...(glyph.vectorContoursBackup
      ? { vectorContoursBackup: scaleContourList(glyph.vectorContoursBackup, ratio) }
      : {}),
    ...(scaledVertAdvance !== undefined ? { vertAdvanceHeight: scaledVertAdvance } : {}),
    ...(scaledVertTsb !== undefined ? { vertTopSideBearing: scaledVertTsb } : {}),
    ...(scaledVertOriginY !== undefined ? { vertOriginY: scaledVertOriginY } : {}),
    ...(glyph.anchors
      ? {
          anchors: glyph.anchors.map((a) => ({
            ...a,
            x: scaleFiniteRounded(a.x, ratio),
            y: scaleFiniteRounded(a.y, ratio),
          })),
        }
      : {}),
    ...(glyph.componentRefs
      ? {
          componentRefs: glyph.componentRefs.map((ref) => ({
            ...ref,
            offset: {
              x: scaleFiniteRounded(ref.offset.x, ratio),
              y: scaleFiniteRounded(ref.offset.y, ratio),
            },
          })),
        }
      : {}),
    ...(glyph.draftLayers
      ? {
          draftLayers: glyph.draftLayers.map((layer) => ({
            ...layer,
            contours: scaleContourList(layer.contours, ratio),
          })),
        }
      : {}),
  };
}

function scalePaltMetric(m: PaltGlyphMetric, ratio: number): PaltGlyphMetric {
  return {
    ...m,
    originalAdvance: scaleFiniteRounded(m.originalAdvance, ratio, m.originalAdvance),
    proportionalAdvance: scaleFiniteRounded(m.proportionalAdvance, ratio, m.proportionalAdvance),
    xPlacement: scaleFiniteRounded(m.xPlacement, ratio),
    deltaAdvance: scaleFiniteRounded(m.deltaAdvance, ratio),
    opticalMarginLeft: scaleFiniteRounded(m.opticalMarginLeft, ratio),
    opticalMarginRight: scaleFiniteRounded(m.opticalMarginRight, ratio),
  };
}

function scaleVpalMetric(m: VpalGlyphMetric, ratio: number): VpalGlyphMetric {
  return {
    ...m,
    originalAdvance: scaleFiniteRounded(m.originalAdvance, ratio, m.originalAdvance),
    proportionalAdvance: scaleFiniteRounded(m.proportionalAdvance, ratio, m.proportionalAdvance),
    yPlacement: scaleFiniteRounded(m.yPlacement, ratio),
    deltaAdvance: scaleFiniteRounded(m.deltaAdvance, ratio),
    opticalMarginTop: scaleFiniteRounded(m.opticalMarginTop, ratio),
    opticalMarginBottom: scaleFiniteRounded(m.opticalMarginBottom, ratio),
  };
}

/** Scale the font-unit values inside an OpenType features config. */
export function scaleOpenTypeFeaturesForUpm(
  config: OpenTypeFeaturesConfig | undefined,
  ratio: number
): OpenTypeFeaturesConfig | undefined {
  if (!config || !Number.isFinite(ratio) || ratio <= 0) return config;
  const next: OpenTypeFeaturesConfig = { ...config };
  if (config.verticalWriting) {
    next.verticalWriting = {
      ...config.verticalWriting,
      defaultVertAdvance: scaleFiniteRounded(
        config.verticalWriting.defaultVertAdvance,
        ratio,
        config.verticalWriting.defaultVertAdvance
      ),
      vertOriginY: scaleFiniteRounded(
        config.verticalWriting.vertOriginY,
        ratio,
        config.verticalWriting.vertOriginY
      ),
      substitutions: (config.verticalWriting.substitutions || []).map((sub) => {
        const xOffset = scaleFontUnitValue(sub.xOffset, ratio);
        const yOffset = scaleFontUnitValue(sub.yOffset, ratio);
        const vertAdvanceHeight = scaleFontUnitValue(sub.vertAdvanceHeight, ratio);
        return {
          ...sub,
          ...(xOffset !== undefined ? { xOffset } : {}),
          ...(yOffset !== undefined ? { yOffset } : {}),
          ...(vertAdvanceHeight !== undefined ? { vertAdvanceHeight } : {}),
        };
      }),
    };
  }
  if (config.customKerningPairs) {
    next.customKerningPairs = config.customKerningPairs.map((p) => ({
      ...p,
      amount: scaleFiniteRounded(p.amount, ratio),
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

/** Scale unencoded internal glyphs (vertical/ligature glyphs) with the same ratio as encoded glyphs. */
export function scaleInternalGlyphsForUpm(
  internalGlyphs: Record<string, GlyphData> | undefined,
  ratio: number,
  oldUpm: number
): Record<string, GlyphData> | undefined {
  if (!internalGlyphs || !Number.isFinite(ratio) || ratio <= 0) return internalGlyphs;
  const next: Record<string, GlyphData> = {};
  for (const [id, g] of Object.entries(internalGlyphs)) {
    if (!g) continue;
    next[id] = scaleGlyphForUpm(g, ratio, oldUpm);
  }
  return next;
}

/**
 * Scale custom guidelines for a UPM change (H1). Positions and diagonal
 * endpoints are font-unit quantities, so they scale with the same ratio
 * as the glyphs. The diagonal angle is unchanged by uniform scaling.
 * The `position` of a diagonal guide is a dummy 0 (see CustomGuideline)
 * and is left as-is.
 */
export function scaleCustomGuidelinesForUpm(
  guides: CustomGuideline[],
  ratio: number
): CustomGuideline[] {
  if (!Number.isFinite(ratio) || ratio <= 0) return guides;
  return guides.map((g) => {
    if (g.type === 'diagonal') {
      return {
        ...g,
        p1: g.p1 ? { x: scaleFiniteRounded(g.p1.x, ratio), y: scaleFiniteRounded(g.p1.y, ratio) } : g.p1,
        p2: g.p2 ? { x: scaleFiniteRounded(g.p2.x, ratio), y: scaleFiniteRounded(g.p2.y, ratio) } : g.p2,
      };
    }
    return { ...g, position: scaleFiniteRounded(g.position, ratio) };
  });
}

/**
 * Scale the grid size for a UPM change (M5). gridSize is an absolute
 * font-unit value, so without scaling the EM square would hold twice as
 * many cells after UPM 1000 -> 2048. Clamped to the same 5..250 range
 * the grid-size inputs accept.
 */
export function scaleGridSizeForUpm(gridSize: number, ratio: number): number {
  if (!Number.isFinite(gridSize) || !Number.isFinite(ratio) || ratio <= 0) return gridSize;
  return Math.max(5, Math.min(250, Math.round(gridSize * ratio)));
}

/** Scale a kerning map (values are font-unit offsets). */
export function scaleKerningForUpm(
  kerning: Record<string, number> | undefined,
  ratio: number
): Record<string, number> | undefined {
  if (!kerning || !Number.isFinite(ratio) || ratio <= 0) return kerning;
  const next: Record<string, number> = {};
  for (const [key, value] of Object.entries(kerning)) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      next[key] = Math.round(value * ratio);
    }
  }
  return next;
}

/** Scale class kerning pair amounts (font-unit offsets). */
export function scaleKerningClassPairsForUpm(
  pairs: KerningClassPair[] | undefined,
  ratio: number
): KerningClassPair[] | undefined {
  if (!pairs || !Number.isFinite(ratio) || ratio <= 0) return pairs;
  return pairs.map((pair) => ({
    ...pair,
    amount: scaleFiniteRounded(pair.amount, ratio, pair.amount),
  }));
}
