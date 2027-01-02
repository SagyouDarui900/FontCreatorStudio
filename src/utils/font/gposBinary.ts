/**
 * Shared types, constants, and big-endian binary writer helpers for the
 * OpenType GPOS / vmtx / vhea / VORG / hhea table builders.
 */

/** One glyph's SinglePos advance/placement adjustment, in font units. */
export interface GposSinglePosEntry {
  glyphIndex: number;
  /** Added to the glyph's hmtx advance width (usually negative). */
  xAdvance: number;
  /** Optional horizontal placement shift (e.g. for `halt` opening brackets). */
  xPlacement?: number;
}

/** One glyph's vertical proportional adjustment (`vpal`), in font units. */
export interface GposVpalEntry {
  glyphIndex: number;
  /** Vertical origin shift (positive moves the glyph upward). */
  yPlacement: number;
  /** Vertical advance delta (positive shrinks downward advanceHeight). */
  yAdvance: number;
}

/** One glyph's explicit vertical origin Y entry for the `VORG` table. */
export interface VorgEntry {
  glyphIndex: number;
  vertOriginY: number;
}

/** One GPOS `kern` pair adjustment, in font units. */
export interface GposKernPair {
  leftGlyph: number;
  rightGlyph: number;
  value: number;
}

/** One GPOS `kern` class-pair adjustment (PairPos format 2), in font units. */
export interface GposClassKernRule {
  leftGlyphs: number[];
  rightGlyphs: number[];
  value: number;
}

/** One GPOS MarkToBase (`mark`, Lookup Type 4) or MarkToMark (`mkmk`, Lookup Type 6) attachment pair. */
export interface GposMarkAttachmentPair {
  baseOrPrevMarkGlyph: number;
  markGlyph: number;
  baseAnchor: { x: number; y: number };
  markAnchor: { x: number; y: number };
  anchorClass: string;
}

export interface GposBuildOptions {
  markPairs?: GposMarkAttachmentPair[];
  mkmkPairs?: GposMarkAttachmentPair[];
  customSinglePos?: Array<{ tag: string; entries: GposSinglePosEntry[] }>;
  customPairPos?: Array<{ tag: string; pairs: GposKernPair[] }>;
  customVpalPos?: Array<{ tag: string; entries: GposVpalEntry[] }>;
  customVertPairPos?: Array<{ tag: string; pairs: GposKernPair[] }>;
}

/** One glyph's vertical metrics, in font units. */
export interface VmtxEntry {
  glyphIndex: number;
  advanceHeight: number;
  topSideBearing: number;
}

export interface VheaMetrics {
  ascender: number;
  descender: number;
  lineGap: number;
  advanceHeightMax: number;
  minTopSideBearing: number;
  minBottomSideBearing: number;
  xMaxExtent: number;
  numberOfVMetrics: number;
}

/** Horizontal metrics for the `hhea` table, in font units. */
export interface HheaMetrics {
  ascender: number;
  descender: number;
  lineGap: number;
  advanceWidthMax: number;
  minLeftSideBearing: number;
  minRightSideBearing: number;
  xMaxExtent: number;
  numberOfHMetrics: number;
  caretSlopeRise?: number;
  caretSlopeRun?: number;
}

/** Hiragana, katakana and halfwidth katakana (the `pkna` glyph set). */
export function isKanaUnicode(unicode: number): boolean {
  return (
    (unicode >= 0x3041 && unicode <= 0x309f) ||
    (unicode >= 0x30a0 && unicode <= 0x30ff) ||
    (unicode >= 0xff66 && unicode <= 0xff9d)
  );
}

/** Maximum size of a GPOS table: every offset inside it is a uint16. */
export const GPOS_MAX_TABLE_SIZE = 0xffff;

export function clampInt16(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-32768, Math.min(32767, Math.round(value)));
}

export function clampUint16(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(0xffff, Math.round(value)));
}

/**
 * A uint16 value that must fit: offsets and counts inside GPOS cannot
 * be clamped, because a clamped offset would point at the wrong table
 * and silently corrupt the font. Throw instead so the export stops.
 */
export function requireUint16(value: number, what: string): number {
  const rounded = Math.round(value);
  if (!Number.isFinite(rounded) || rounded < 0 || rounded > 0xffff) {
    throw new Error(`GPOS ${what} (${value}) does not fit in 16 bits`);
  }
  return rounded;
}

/** Minimal big-endian writer with patchable uint16 slots. */
export class ByteWriter {
  private bytes: number[] = [];

  get length(): number {
    return this.bytes.length;
  }

  u16(value: number): void {
    const v = requireUint16(value, 'uint16 value');
    this.bytes.push((v >> 8) & 0xff, v & 0xff);
  }

  i16(value: number): void {
    this.u16(clampInt16(value) & 0xffff);
  }

  u32(value: number): void {
    const v = value >>> 0;
    this.bytes.push((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff);
  }

  tag(text: string): void {
    for (let i = 0; i < 4; i++) {
      this.bytes.push(text.charCodeAt(i) & 0xff);
    }
  }

  patchU16(at: number, value: number): void {
    const v = requireUint16(value, 'offset');
    this.bytes[at] = (v >> 8) & 0xff;
    this.bytes[at + 1] = v & 0xff;
  }

  toBytes(): Uint8Array {
    return new Uint8Array(this.bytes);
  }
}

export function writeClassDefFormat2(
  writer: ByteWriter,
  glyphClassMap: Map<number, number>
): void {
  const sorted = Array.from(glyphClassMap.entries())
    .filter(([gid, cls]) => gid >= 0 && gid <= 0xffff && cls > 0)
    .sort((a, b) => a[0] - b[0]);

  const ranges: { start: number; end: number; cls: number }[] = [];
  for (const [gid, cls] of sorted) {
    const last = ranges[ranges.length - 1];
    if (last && last.cls === cls && gid === last.end + 1) {
      last.end = gid;
    } else {
      ranges.push({ start: gid, end: gid, cls });
    }
  }

  writer.u16(2); // classFormat = 2
  writer.u16(ranges.length);
  for (const r of ranges) {
    writer.u16(r.start);
    writer.u16(r.end);
    writer.u16(r.cls);
  }
}
