import { FontProject, PaltGlyphMetric, VpalGlyphMetric } from '../../types';
import { getContoursBoundingBox } from '../path';
import { resolveGlyphContoursForTools } from '../glyphCompletion';
import { DEFAULT_UPM } from './constants';

/**
 * Clamp unitsPerEm to the range compileFont uses (16..16384, rounded),
 * so derivation and sanitization never compute with a UPM the compiler
 * would replace. Falls back to DEFAULT_UPM for a missing or invalid value.
 */
export function clampUnitsPerEm(rawUpm: unknown): number {
  return typeof rawUpm === 'number' && Number.isFinite(rawUpm) && rawUpm > 0
    ? Math.max(16, Math.min(16384, Math.round(rawUpm)))
    : DEFAULT_UPM;
}

/**
 * The per-glyph export scale actually applied to an outline.
 * compileFont scales each outline around the center of the Japanese
 * virtual body (anchorY = 0.45 em) and clamps the scale so the expanded
 * outline stays inside the 0.02..0.98 em band; a tall glyph therefore
 * gets a smaller scale than the requested export scale. palt/vpal
 * derivation and stored-list scaling must use this same value, or the
 * GPOS advance would describe a wider outline than the one written.
 * `bbox` is the unscaled outline bounding box in screen coordinates
 * (Y grows downward, same coordinates compileFont scales in).
 */
export function computeGlyphSafeScale(
  bbox: { minY: number; maxY: number },
  upm: number,
  scaleFactor: number
): number {
  let safeScale = scaleFactor;
  if (scaleFactor > 1.0) {
    const anchorY = Math.round(upm * 0.45);
    const clampTop = Math.round(upm * 0.02);
    const clampBottom = Math.round(upm * 0.98);
    const distTop = anchorY - bbox.minY;
    const distBottom = bbox.maxY - anchorY;
    if (distTop > 0) {
      safeScale = Math.min(safeScale, (anchorY - clampTop) / distTop);
    }
    if (distBottom > 0) {
      safeScale = Math.min(safeScale, (clampBottom - anchorY) / distBottom);
    }
    safeScale = Math.max(1.0, safeScale);
  }
  return safeScale;
}

/**
 * Scale a stored proportional metric (palt / vpal list entry, derived
 * from the unscaled outline) to the exported outline scale. Returns
 * the entry unchanged when scale is 1, so 1.0 exports are
 * byte-identical to before. Otherwise the proportional advance is
 * multiplied by the scale and clamped to the (unscaled) original
 * advance: the advance width itself is not scaled, so a proportional
 * metric can only tighten within it. Callers pass the glyph's own
 * safeScale (see computeGlyphSafeScale), not the raw export scale.
 */
export function scaleStoredProportionalMetric<
  T extends { proportionalAdvance: number; originalAdvance: number; deltaAdvance: number },
>(item: T, scale: number): T {
  if (scale === 1) return item;
  const upper =
    typeof item.originalAdvance === 'number' &&
    Number.isFinite(item.originalAdvance) &&
    item.originalAdvance > 0
      ? item.originalAdvance
      : item.proportionalAdvance;
  const scaled = Math.max(100, Math.min(upper, Math.round(item.proportionalAdvance * scale)));
  return { ...item, proportionalAdvance: scaled, deltaAdvance: scaled - item.originalAdvance };
}

/**
 * Calculate Proportional Metrics ('palt' table) for all drawn glyphs in project.
 * Derives optical sidebearing compression by analyzing contour bounding boxes against full em advance.
 *
 * `scaleFactor` is the export scale applied to the outlines at compile
 * time (default 1.35 in compileFont). The proportional advance is
 * derived from the scaled outline, using each glyph's own safeScale
 * (the scale compileFont actually applies to that outline after
 * clamping it inside the 0.02..0.98 em band), so the GPOS advance
 * matches the outline that is actually written. With scaleFactor 1 the
 * result is identical to the unscaled derivation. xPlacement and the
 * optical margins describe the stored (unscaled) outline and are not
 * written to GPOS (only xAdvance is), so they are left unscaled.
 */
export function deriveProjectPaltMetrics(
  project: FontProject,
  sideBearingPercent: number = 5,
  scaleFactor: number = 1
): PaltGlyphMetric[] {
  const upm = clampUnitsPerEm(project.metadata?.unitsPerEm);
  // 0 is a valid value (no optical padding); only clamp the upper bound.
  const padding = Math.round(upm * (Math.max(0, Math.min(25, sideBearingPercent)) / 100));
  const scale =
    typeof scaleFactor === 'number' && Number.isFinite(scaleFactor) && scaleFactor > 0
      ? scaleFactor
      : 1;
  const list: PaltGlyphMetric[] = [];

  for (const g of Object.values(project.glyphs || {})) {
    if (
      !g ||
      typeof g.unicode !== 'number' ||
      !Number.isInteger(g.unicode) ||
      g.unicode <= 32 ||
      g.unicode > 0x10ffff
    ) {
      // An out-of-range Unicode would make String.fromCodePoint throw
      // a RangeError below; such a glyph cannot be compiled anyway, so
      // skip it instead of aborting the whole derivation.
      continue;
    }
    const resolvedContours = resolveGlyphContoursForTools(
      g,
      project.metadata,
      project.pixelFontSettings
    );
    if (resolvedContours.length === 0) continue;

    const bbox = getContoursBoundingBox(resolvedContours);
    if (bbox.width <= 0) continue;

    const origAdv = g.advanceWidth || upm;
    // Scaled outline width plus scaled optical padding on both sides,
    // clamped to the (unscaled) advance width: palt only tightens.
    // The scale is this glyph's safeScale, not the full export scale.
    const glyphScale = computeGlyphSafeScale(bbox, upm, scale);
    const propAdv = Math.max(
      100,
      Math.min(origAdv, Math.round(bbox.width * glyphScale + padding * glyphScale * 2))
    );
    const xPlacement = Math.round(padding - bbox.minX);
    const deltaAdv = propAdv - origAdv;

    list.push({
      unicode: g.unicode,
      char: g.char || String.fromCodePoint(g.unicode),
      originalAdvance: origAdv,
      proportionalAdvance: propAdv,
      xPlacement,
      deltaAdvance: deltaAdv,
      opticalMarginLeft: Math.max(0, Math.round(bbox.minX)),
      opticalMarginRight: Math.max(0, Math.round(origAdv - bbox.maxX)),
      enabled: true,
    });
  }

  return list;
}

/**
 * Calculate Vertical Proportional Metrics ('vpal' table) for glyphs.
 * `scaleFactor` is the export scale applied to the outlines at compile
 * time; the proportional advance is derived from the scaled outline
 * height plus scaled optical padding, using each glyph's own safeScale
 * (see deriveProjectPaltMetrics). With scaleFactor 1 the result is
 * identical to the unscaled derivation.
 */
export function deriveProjectVpalMetrics(
  project: FontProject,
  sideBearingPercent: number = 5,
  scaleFactor: number = 1
): VpalGlyphMetric[] {
  const upm = clampUnitsPerEm(project.metadata?.unitsPerEm);
  // 0 is a valid value (no optical padding); only clamp the upper bound.
  const padding = Math.round(upm * (Math.max(0, Math.min(25, sideBearingPercent)) / 100));
  const scale =
    typeof scaleFactor === 'number' && Number.isFinite(scaleFactor) && scaleFactor > 0
      ? scaleFactor
      : 1;
  const list: VpalGlyphMetric[] = [];

  for (const g of Object.values(project.glyphs || {})) {
    if (
      !g ||
      typeof g.unicode !== 'number' ||
      !Number.isInteger(g.unicode) ||
      g.unicode <= 32 ||
      g.unicode > 0x10ffff
    ) {
      // See deriveProjectPaltMetrics: skip instead of throwing RangeError.
      continue;
    }
    const resolvedContours = resolveGlyphContoursForTools(
      g,
      project.metadata,
      project.pixelFontSettings
    );
    if (resolvedContours.length === 0) continue;

    const bbox = getContoursBoundingBox(resolvedContours);
    if (bbox.height <= 0) continue;

    const configuredAdvance = project.openTypeFeatures?.verticalWriting?.defaultVertAdvance;
    const defaultVertAdv =
      typeof configuredAdvance === 'number' && Number.isFinite(configuredAdvance) && configuredAdvance > 0
        ? configuredAdvance
        : upm;
    const origAdv =
      typeof g.vertAdvanceHeight === 'number' &&
      Number.isFinite(g.vertAdvanceHeight) &&
      g.vertAdvanceHeight > 0
        ? g.vertAdvanceHeight
        : defaultVertAdv;
    // Scaled outline height plus scaled optical padding on both sides,
    // clamped to the (unscaled) advance height: vpal only tightens.
    // The scale is this glyph's safeScale, not the full export scale.
    const glyphScale = computeGlyphSafeScale(bbox, upm, scale);
    const propAdv = Math.max(
      100,
      Math.min(origAdv, Math.round(bbox.height * glyphScale + padding * glyphScale * 2))
    );
    const yPlacement = Math.round(padding - bbox.minY);
    const deltaAdv = propAdv - origAdv;

    list.push({
      unicode: g.unicode,
      char: g.char || String.fromCodePoint(g.unicode),
      originalAdvance: origAdv,
      proportionalAdvance: propAdv,
      yPlacement,
      deltaAdvance: deltaAdv,
      opticalMarginTop: Math.max(0, Math.round(bbox.minY)),
      opticalMarginBottom: Math.max(0, Math.round(origAdv - bbox.maxY)),
      enabled: true,
    });
  }

  return list;
}
