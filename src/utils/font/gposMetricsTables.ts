/**
 * Raw binary builders for OpenType vertical and horizontal metrics tables
 * (`vmtx`, `vhea`, `VORG`, `hhea`).
 */

import {
  type HheaMetrics,
  type VheaMetrics,
  type VmtxEntry,
  type VorgEntry,
  clampInt16,
  clampUint16,
} from './gposBinary';

/**
 * Build a vmtx table: one (advanceHeight, topSideBearing) pair per
 * glyph, in glyph-index order. `entries` must cover every glyph index
 * from 0 to numGlyphs - 1; missing indices fall back to
 * `defaultAdvanceHeight` with a top side bearing of 0.
 */
export function buildVmtxTableBytes(
  entries: VmtxEntry[],
  numGlyphs: number,
  defaultAdvanceHeight: number
): Uint8Array {
  const byIndex = new Map<number, VmtxEntry>();
  for (const entry of entries) {
    const glyphIndex = Math.round(entry.glyphIndex);
    if (glyphIndex >= 0 && glyphIndex < numGlyphs) {
      byIndex.set(glyphIndex, entry);
    }
  }
  const out = new Uint8Array(numGlyphs * 4);
  const view = new DataView(out.buffer);
  for (let i = 0; i < numGlyphs; i++) {
    const entry = byIndex.get(i);
    const advanceHeight = clampUint16(
      entry ? Math.max(1, entry.advanceHeight) : defaultAdvanceHeight
    );
    const topSideBearing = clampInt16(entry ? entry.topSideBearing : 0);
    view.setUint16(i * 4, advanceHeight, false);
    view.setInt16(i * 4 + 2, topSideBearing, false);
  }
  return out;
}

/** Build a 36-byte vhea table (version 1.0) from the given metrics. */
export function buildVheaTableBytes(metrics: VheaMetrics): Uint8Array {
  const out = new Uint8Array(36);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x00010000, false); // version 1.0
  view.setInt16(4, clampInt16(metrics.ascender), false);
  view.setInt16(6, clampInt16(metrics.descender), false);
  view.setInt16(8, clampInt16(metrics.lineGap), false);
  view.setUint16(10, clampUint16(metrics.advanceHeightMax), false);
  view.setInt16(12, clampInt16(metrics.minTopSideBearing), false);
  view.setInt16(14, clampInt16(metrics.minBottomSideBearing), false);
  view.setInt16(16, clampInt16(metrics.xMaxExtent), false);
  view.setInt16(18, 1, false); // caretSlopeRise
  view.setInt16(20, 0, false); // caretSlopeRun
  view.setInt16(22, 0, false); // caretOffset
  // reserved1..4 (24..31) stay 0
  view.setInt16(32, 0, false); // metricDataFormat
  view.setUint16(34, clampUint16(metrics.numberOfVMetrics), false);
  return out;
}

/**
 * Build an OpenType `VORG` (Vertical Origin) table (version 1.0) for CFF fonts.
 * Stores `defaultVertOriginY` plus optional per-glyph overrides sorted by glyph index.
 */
export function buildVorgTableBytes(
  defaultVertOriginY: number,
  entries: VorgEntry[] = []
): Uint8Array {
  const sorted = [...entries]
    .filter(
      (e) =>
        Number.isInteger(e.glyphIndex) &&
        e.glyphIndex >= 0 &&
        e.glyphIndex <= 0xffff &&
        Number.isFinite(e.vertOriginY)
    )
    .sort((a, b) => a.glyphIndex - b.glyphIndex);
  const out = new Uint8Array(8 + sorted.length * 4);
  const view = new DataView(out.buffer);
  view.setUint16(0, 1, false); // majorVersion
  view.setUint16(2, 0, false); // minorVersion
  view.setInt16(4, clampInt16(defaultVertOriginY), false); // defaultVertOriginY
  view.setUint16(6, sorted.length, false); // numVertOriginYMetrics
  for (let i = 0; i < sorted.length; i++) {
    const offset = 8 + i * 4;
    view.setUint16(offset, clampUint16(sorted[i].glyphIndex), false);
    view.setInt16(offset + 2, clampInt16(sorted[i].vertOriginY), false);
  }
  return out;
}

/**
 * Build a 36-byte `hhea` table. opentype.js recomputes hhea from glyph
 * metrics when serializing and ignores `font.tables.hhea`, so a
 * corrected hhea has to be injected as raw bytes (like GPOS / vmtx /
 * vhea) to reach the written font.
 */
export function buildHheaTableBytes(metrics: HheaMetrics): Uint8Array {
  const out = new Uint8Array(36);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x00010000, false); // version 1.0
  view.setInt16(4, clampInt16(metrics.ascender), false);
  view.setInt16(6, clampInt16(metrics.descender), false);
  view.setInt16(8, clampInt16(metrics.lineGap), false);
  view.setUint16(10, clampUint16(metrics.advanceWidthMax), false);
  view.setInt16(12, clampInt16(metrics.minLeftSideBearing), false);
  view.setInt16(14, clampInt16(metrics.minRightSideBearing), false);
  view.setInt16(16, clampInt16(metrics.xMaxExtent), false);
  view.setInt16(18, clampInt16(metrics.caretSlopeRise ?? 1), false); // caretSlopeRise
  view.setInt16(20, clampInt16(metrics.caretSlopeRun ?? 0), false); // caretSlopeRun
  view.setInt16(22, 0, false); // caretOffset
  // reserved1..4 (24..31) stay 0
  view.setInt16(32, 0, false); // metricDataFormat
  view.setUint16(34, clampUint16(metrics.numberOfHMetrics), false);
  return out;
}
