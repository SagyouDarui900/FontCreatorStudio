/**
 * Binary builders for the OpenType tables opentype.js 2.0.0 cannot write:
 *
 * - GPOS (`palt` / `pkna`): SinglePos (lookup type 1, format 2) records
 *   that adjust each glyph's advance width. palt in this codebase is a
 *   per-glyph advance-width model (`proportionalAdvance`), so one
 *   SinglePos value per glyph is the matching implementation. A PairPos
 *   (kern-like) lookup would only adjust the advance in front of a
 *   specific following glyph and would miss every other context.
 *   Only `xAdvance` is written, not `xPlacement`: the stored xPlacement
 *   is derived from the unscaled project outline, while the compiled
 *   glyph is scaled (default 1.35x) and optically centered, so writing
 *   it would shift glyphs by a stale amount.
 * - vmtx / vhea: vertical advances and top side bearings for vertical
 *   writing. opentype.js has no vmtx/vhea support at all (neither parse
 *   nor write), so both tables are built here as raw bytes.
 *
 * All three tables are injected into the serialized font with
 * `injectSfntTables` (kernTable.ts), the same mechanism as the kern
 * table: opentype.js 2.0.0 cannot write GPOS either, because its
 * internal `makeGposTable` has an empty subtable-maker table, so
 * building the bytes here is the only route.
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

function clampInt16(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(-32768, Math.min(32767, Math.round(value)));
}

function clampUint16(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(0xffff, Math.round(value)));
}

/**
 * A uint16 value that must fit: offsets and counts inside GPOS cannot
 * be clamped, because a clamped offset would point at the wrong table
 * and silently corrupt the font. Throw instead so the export stops.
 */
function requireUint16(value: number, what: string): number {
  const rounded = Math.round(value);
  if (!Number.isFinite(rounded) || rounded < 0 || rounded > 0xffff) {
    throw new Error(`GPOS ${what} (${value}) does not fit in 16 bits`);
  }
  return rounded;
}

/** Minimal big-endian writer with patchable uint16 slots. */
class ByteWriter {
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

function writeClassDefFormat2(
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

interface PreparedClassKernTable {
  coveredLeftGlyphs: number[];
  classDef1: Map<number, number>;
  classDef2: Map<number, number>;
  class1Count: number;
  class2Count: number;
  matrix: number[][];
}

function prepareClassKernTable(rules: GposClassKernRule[]): PreparedClassKernTable | null {
  const validRules = rules
    .map((rule) => ({
      leftGlyphs: Array.from(
        new Set(rule.leftGlyphs.map((g) => Math.round(g)).filter((g) => g > 0 && g <= 0xffff))
      ),
      rightGlyphs: Array.from(
        new Set(rule.rightGlyphs.map((g) => Math.round(g)).filter((g) => g > 0 && g <= 0xffff))
      ),
      value: clampInt16(rule.value),
    }))
    .filter((r) => r.leftGlyphs.length > 0 && r.rightGlyphs.length > 0 && r.value !== 0);

  if (validRules.length === 0) return null;

  const leftRuleMembership = new Map<number, number[]>();
  const rightRuleMembership = new Map<number, number[]>();

  validRules.forEach((rule, idx) => {
    for (const lg of rule.leftGlyphs) {
      const list = leftRuleMembership.get(lg) ?? [];
      list.push(idx);
      leftRuleMembership.set(lg, list);
    }
    for (const rg of rule.rightGlyphs) {
      const list = rightRuleMembership.get(rg) ?? [];
      list.push(idx);
      rightRuleMembership.set(rg, list);
    }
  });

  // Partition glyphs by exact rule-membership signature so overlapping groups
  // split cleanly into distinct OpenType classes without losing any pair value.
  const leftSigToClass = new Map<string, number>();
  const leftClassRuleIndices: number[][] = [[]]; // class 0 = unused
  const classDef1 = new Map<number, number>();
  for (const [lg, ruleIndices] of leftRuleMembership.entries()) {
    const sig = ruleIndices.join(',');
    let cls = leftSigToClass.get(sig);
    if (cls === undefined) {
      cls = leftClassRuleIndices.length;
      leftSigToClass.set(sig, cls);
      leftClassRuleIndices.push(ruleIndices);
    }
    classDef1.set(lg, cls);
  }

  const rightSigToClass = new Map<string, number>();
  const rightClassRuleIndices: number[][] = [[]]; // class 0 = unused
  const classDef2 = new Map<number, number>();
  for (const [rg, ruleIndices] of rightRuleMembership.entries()) {
    const sig = ruleIndices.join(',');
    let cls = rightSigToClass.get(sig);
    if (cls === undefined) {
      cls = rightClassRuleIndices.length;
      rightSigToClass.set(sig, cls);
      rightClassRuleIndices.push(ruleIndices);
    }
    classDef2.set(rg, cls);
  }

  const class1Count = leftClassRuleIndices.length;
  const class2Count = rightClassRuleIndices.length;
  const matrix: number[][] = Array.from({ length: class1Count }, () =>
    new Array<number>(class2Count).fill(0)
  );

  let hasNonZero = false;
  for (let c1 = 1; c1 < class1Count; c1++) {
    const rSet1 = new Set(leftClassRuleIndices[c1]);
    for (let c2 = 1; c2 < class2Count; c2++) {
      let matchedValue = 0;
      for (const rIdx of rightClassRuleIndices[c2]) {
        if (rSet1.has(rIdx)) {
          // Higher index (later rule) wins if rules overlap
          matchedValue = validRules[rIdx].value;
        }
      }
      matrix[c1][c2] = matchedValue;
      if (matchedValue !== 0) hasNonZero = true;
    }
  }

  if (!hasNonZero) return null;

  const coveredLeftGlyphs = Array.from(classDef1.keys()).sort((a, b) => a - b);
  return {
    coveredLeftGlyphs,
    classDef1,
    classDef2,
    class1Count,
    class2Count,
    matrix,
  };
}

function buildPairPosFormat1Subtable(
  writer: ByteWriter,
  pairs: GposKernPair[],
  valueFormat1 = 0x0004
): void {
  const byLeft = new Map<number, GposKernPair[]>();
  for (const pair of pairs) {
    const list = byLeft.get(pair.leftGlyph) ?? [];
    list.push(pair);
    byLeft.set(pair.leftGlyph, list);
  }
  const leftGlyphs = Array.from(byLeft.keys()).sort((a, b) => a - b);
  for (const list of byLeft.values()) {
    list.sort((a, b) => a.rightGlyph - b.rightGlyph);
  }

  const subtableStart = writer.length;
  writer.u16(1); // posFormat = 1
  const coverageOffsetSlot = writer.length;
  writer.u16(0); // coverage offset (patched below)
  writer.u16(valueFormat1); // valueFormat1: 0x0004 = xAdvance, 0x0008 = yAdvance
  writer.u16(0x0000); // valueFormat2: none
  writer.u16(leftGlyphs.length); // pairSetCount
  const pairSetOffsetSlots: number[] = [];
  for (let i = 0; i < leftGlyphs.length; i++) {
    pairSetOffsetSlots.push(writer.length);
    writer.u16(0);
  }

  // Coverage format 1: left glyphs in ascending order.
  const coverageStart = writer.length;
  writer.patchU16(coverageOffsetSlot, coverageStart - subtableStart);
  writer.u16(1); // coverage format 1
  writer.u16(leftGlyphs.length);
  for (const left of leftGlyphs) {
    writer.u16(left);
  }

  // PairSets, one per left glyph.
  for (let i = 0; i < leftGlyphs.length; i++) {
    const pairSetStart = writer.length;
    writer.patchU16(pairSetOffsetSlots[i], pairSetStart - subtableStart);
    const list = byLeft.get(leftGlyphs[i])!;
    writer.u16(list.length); // pairValueCount
    for (const pair of list) {
      writer.u16(pair.rightGlyph);
      writer.i16(pair.value);
    }
  }
}

function buildPairPosFormat2Subtable(
  writer: ByteWriter,
  table: PreparedClassKernTable
): void {
  const subtableStart = writer.length;
  writer.u16(2); // posFormat = 2
  const coverageOffsetSlot = writer.length;
  writer.u16(0);
  writer.u16(0x0004); // valueFormat1: xAdvance only
  writer.u16(0x0000); // valueFormat2: none
  const classDef1OffsetSlot = writer.length;
  writer.u16(0);
  const classDef2OffsetSlot = writer.length;
  writer.u16(0);
  writer.u16(table.class1Count);
  writer.u16(table.class2Count);

  for (let c1 = 0; c1 < table.class1Count; c1++) {
    for (let c2 = 0; c2 < table.class2Count; c2++) {
      writer.i16(table.matrix[c1][c2]);
    }
  }

  // Coverage format 1: covered left glyphs in ascending order
  const coverageStart = writer.length;
  writer.patchU16(coverageOffsetSlot, coverageStart - subtableStart);
  writer.u16(1);
  writer.u16(table.coveredLeftGlyphs.length);
  for (const left of table.coveredLeftGlyphs) {
    writer.u16(left);
  }

  const classDef1Start = writer.length;
  writer.patchU16(classDef1OffsetSlot, classDef1Start - subtableStart);
  writeClassDefFormat2(writer, table.classDef1);

  const classDef2Start = writer.length;
  writer.patchU16(classDef2OffsetSlot, classDef2Start - subtableStart);
  writeClassDefFormat2(writer, table.classDef2);
}

function buildPairPosLookup(
  writer: ByteWriter,
  pairs: GposKernPair[],
  classTable: PreparedClassKernTable | null,
  valueFormat1 = 0x0004
): void {
  const hasExplicit = pairs.length > 0;
  const hasClasses = classTable !== null;
  const subtableCount = (hasExplicit ? 1 : 0) + (hasClasses ? 1 : 0);

  // Lookup table (offsets below are relative to this lookup's start).
  const lookupStart = writer.length;
  writer.u16(2); // lookupType: PairPos
  writer.u16(0); // lookupFlag
  writer.u16(subtableCount);
  const subtableOffsetSlots: number[] = [];
  for (let i = 0; i < subtableCount; i++) {
    subtableOffsetSlots.push(writer.length);
    writer.u16(0); // subtable offset (patched below)
  }

  let slotIdx = 0;
  if (hasExplicit) {
    const subStart = writer.length;
    writer.patchU16(subtableOffsetSlots[slotIdx++], subStart - lookupStart);
    buildPairPosFormat1Subtable(writer, pairs, valueFormat1);
  }
  if (hasClasses && classTable) {
    const subStart = writer.length;
    writer.patchU16(subtableOffsetSlots[slotIdx++], subStart - lookupStart);
    buildPairPosFormat2Subtable(writer, classTable);
  }
}

function buildSinglePosLookup(
  writer: ByteWriter,
  entries: GposSinglePosEntry[]
): void {
  const hasXPlacement = entries.some((e) => (e.xPlacement ?? 0) !== 0);
  // Lookup table (offsets below are relative to this lookup's start).
  const lookupStart = writer.length;
  writer.u16(1); // lookupType: SinglePos
  writer.u16(0); // lookupFlag
  writer.u16(1); // subtableCount
  const subtableOffsetSlot = writer.length;
  writer.u16(0); // subtable offset (patched below)

  // SinglePos format 2 subtable.
  const subtableStart = writer.length;
  writer.patchU16(subtableOffsetSlot, subtableStart - lookupStart);
  writer.u16(2); // posFormat
  const coverageOffsetSlot = writer.length;
  writer.u16(0); // coverage offset (patched below)
  writer.u16(hasXPlacement ? 0x0005 : 0x0004); // valueFormat: xPlacement|xAdvance or xAdvance only
  writer.u16(entries.length); // valueCount
  for (const entry of entries) {
    if (hasXPlacement) {
      writer.i16(entry.xPlacement ?? 0);
    }
    writer.i16(entry.xAdvance);
  }

  // Coverage format 1: glyph list in ascending glyph-index order.
  const coverageStart = writer.length;
  writer.patchU16(coverageOffsetSlot, coverageStart - subtableStart);
  writer.u16(1); // coverage format 1
  writer.u16(entries.length);
  for (const entry of entries) {
    writer.u16(entry.glyphIndex);
  }
}

function buildVpalSinglePosLookup(
  writer: ByteWriter,
  entries: GposVpalEntry[]
): void {
  const lookupStart = writer.length;
  writer.u16(1); // lookupType: SinglePos
  writer.u16(0); // lookupFlag
  writer.u16(1); // subtableCount
  const subtableOffsetSlot = writer.length;
  writer.u16(0);

  // SinglePos format 2 subtable with valueFormat = yPlacement (0x0002) | yAdvance (0x0008).
  const subtableStart = writer.length;
  writer.patchU16(subtableOffsetSlot, subtableStart - lookupStart);
  writer.u16(2); // posFormat
  const coverageOffsetSlot = writer.length;
  writer.u16(0);
  writer.u16(0x000a); // valueFormat: yPlacement + yAdvance
  writer.u16(entries.length);
  for (const entry of entries) {
    writer.i16(entry.yPlacement);
    writer.i16(entry.yAdvance);
  }

  const coverageStart = writer.length;
  writer.patchU16(coverageOffsetSlot, coverageStart - subtableStart);
  writer.u16(1);
  writer.u16(entries.length);
  for (const entry of entries) {
    writer.u16(entry.glyphIndex);
  }
}

function buildMarkAttachSubtable(
  writer: ByteWriter,
  pairs: GposMarkAttachmentPair[]
): void {
  // Deduplicate by glyph index within this anchor-class subtable so Coverage tables are strictly unique & sorted
  const markMap = new Map<number, { x: number; y: number }>();
  const baseMap = new Map<number, { x: number; y: number }>();
  for (const p of pairs) {
    const baseGid = Math.round(p.baseOrPrevMarkGlyph);
    const markGid = Math.round(p.markGlyph);
    if (baseGid <= 0 || baseGid > 0xffff || markGid <= 0 || markGid > 0xffff) continue;
    markMap.set(markGid, { x: clampInt16(p.markAnchor.x), y: clampInt16(p.markAnchor.y) });
    baseMap.set(baseGid, { x: clampInt16(p.baseAnchor.x), y: clampInt16(p.baseAnchor.y) });
  }
  const sortedMarks = Array.from(markMap.entries()).sort((a, b) => a[0] - b[0]);
  const sortedBases = Array.from(baseMap.entries()).sort((a, b) => a[0] - b[0]);
  if (sortedMarks.length === 0 || sortedBases.length === 0) return;

  const subtableStart = writer.length;
  writer.u16(1); // posFormat = 1
  const markCovSlot = writer.length;
  writer.u16(0);
  const baseCovSlot = writer.length;
  writer.u16(0);
  writer.u16(1); // markClassCount = 1 (one anchor class per subtable)
  const markArraySlot = writer.length;
  writer.u16(0);
  const baseArraySlot = writer.length;
  writer.u16(0);

  // MarkCoverage (Format 1)
  writer.patchU16(markCovSlot, writer.length - subtableStart);
  writer.u16(1);
  writer.u16(sortedMarks.length);
  for (const [gid] of sortedMarks) {
    writer.u16(gid);
  }

  // BaseCoverage / Mark2Coverage (Format 1)
  writer.patchU16(baseCovSlot, writer.length - subtableStart);
  writer.u16(1);
  writer.u16(sortedBases.length);
  for (const [gid] of sortedBases) {
    writer.u16(gid);
  }

  // MarkArray
  const markArrayStart = writer.length;
  writer.patchU16(markArraySlot, markArrayStart - subtableStart);
  writer.u16(sortedMarks.length);
  const markAnchorSlots: number[] = [];
  for (let i = 0; i < sortedMarks.length; i++) {
    writer.u16(0); // markClass = 0
    markAnchorSlots.push(writer.length);
    writer.u16(0);
  }
  for (let i = 0; i < sortedMarks.length; i++) {
    const [, anchor] = sortedMarks[i];
    writer.patchU16(markAnchorSlots[i], writer.length - markArrayStart);
    writer.u16(1); // AnchorFormat = 1
    writer.i16(anchor.x);
    writer.i16(anchor.y);
  }

  // BaseArray / Mark2Array
  const baseArrayStart = writer.length;
  writer.patchU16(baseArraySlot, baseArrayStart - subtableStart);
  writer.u16(sortedBases.length);
  const baseAnchorSlots: number[] = [];
  for (let i = 0; i < sortedBases.length; i++) {
    baseAnchorSlots.push(writer.length);
    writer.u16(0);
  }
  for (let i = 0; i < sortedBases.length; i++) {
    const [, anchor] = sortedBases[i];
    writer.patchU16(baseAnchorSlots[i], writer.length - baseArrayStart);
    writer.u16(1); // AnchorFormat = 1
    writer.i16(anchor.x);
    writer.i16(anchor.y);
  }
}

function buildMarkAttachmentLookup(
  writer: ByteWriter,
  lookupType: 4 | 6,
  pairsByClass: GposMarkAttachmentPair[][]
): void {
  const validGroups = pairsByClass.filter((grp) => grp.length > 0);
  const lookupStart = writer.length;
  writer.u16(lookupType); // 4 = MarkToBasePos, 6 = MarkToMarkPos
  writer.u16(0); // lookupFlag
  writer.u16(validGroups.length);
  const subtableSlots: number[] = [];
  for (let i = 0; i < validGroups.length; i++) {
    subtableSlots.push(writer.length);
    writer.u16(0);
  }
  for (let i = 0; i < validGroups.length; i++) {
    writer.patchU16(subtableSlots[i], writer.length - lookupStart);
    buildMarkAttachSubtable(writer, validGroups[i]);
  }
}

function groupMarkPairsByClass(pairs: GposMarkAttachmentPair[] | undefined): GposMarkAttachmentPair[][] {
  if (!pairs || pairs.length === 0) return [];
  const byClass = new Map<string, GposMarkAttachmentPair[]>();
  for (const p of pairs) {
    const b = Math.round(p.baseOrPrevMarkGlyph);
    const m = Math.round(p.markGlyph);
    if (b <= 0 || b > 0xffff || m <= 0 || m > 0xffff) continue;
    const cls = (p.anchorClass || 'default').trim() || 'default';
    const list = byClass.get(cls) ?? [];
    list.push({ ...p, baseOrPrevMarkGlyph: b, markGlyph: m, anchorClass: cls });
    byClass.set(cls, list);
  }
  return Array.from(byClass.entries())
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, list]) => list);
}

/**
 * Build a GPOS table (version 1.0) with `palt` and, when any kana glyph
 * has a non-zero adjustment, `pkna` features, plus a `kern` feature
 * carrying the given kerning pairs as a PairPos lookup, plus optional
 * `mark` (Lookup Type 4), `mkmk` (Lookup Type 6), and `.fea` GPOS features.
 */
export function buildGposTableBytes(
  entries: GposSinglePosEntry[],
  glyphUnicodes: Map<number, number>,
  kernPairs: GposKernPair[] = [],
  vpalEntries: GposVpalEntry[] = [],
  classKernRules: GposClassKernRule[] = [],
  options?: GposBuildOptions
): Uint8Array | null {
  const deduped = new Map<number, number>();
  for (const entry of entries) {
    const glyphIndex = Math.round(entry.glyphIndex);
    const xAdvance = clampInt16(entry.xAdvance);
    if (glyphIndex <= 0 || glyphIndex > 0xffff || xAdvance === 0) continue;
    deduped.set(glyphIndex, xAdvance);
  }
  const sorted = Array.from(deduped.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([glyphIndex, xAdvance]) => ({ glyphIndex, xAdvance }));

  const preparedClassKern = prepareClassKernTable(classKernRules);

  const dedupedKern = new Map<number, GposKernPair>();
  for (const pair of kernPairs) {
    const leftGlyph = Math.round(pair.leftGlyph);
    const rightGlyph = Math.round(pair.rightGlyph);
    const value = clampInt16(pair.value);
    if (leftGlyph <= 0 || leftGlyph > 0xffff || rightGlyph <= 0 || rightGlyph > 0xffff) {
      continue;
    }
    const key = leftGlyph * 65536 + rightGlyph;
    if (value === 0) {
      const c1 = preparedClassKern?.classDef1.get(leftGlyph) ?? 0;
      const c2 = preparedClassKern?.classDef2.get(rightGlyph) ?? 0;
      const classValue =
        c1 > 0 && c2 > 0 ? preparedClassKern!.matrix[c1]?.[c2] ?? 0 : 0;
      if (classValue !== 0) {
        dedupedKern.set(key, { leftGlyph, rightGlyph, value: 0 });
      } else {
        dedupedKern.delete(key);
      }
      continue;
    }
    dedupedKern.set(key, { leftGlyph, rightGlyph, value });
  }
  const sortedKern = Array.from(dedupedKern.values()).sort(
    (a, b) => a.leftGlyph - b.leftGlyph || a.rightGlyph - b.rightGlyph
  );

  const dedupedVpal = new Map<number, GposVpalEntry>();
  for (const entry of vpalEntries) {
    const glyphIndex = Math.round(entry.glyphIndex);
    const yPlacement = clampInt16(entry.yPlacement);
    const yAdvance = clampInt16(entry.yAdvance);
    if (glyphIndex <= 0 || glyphIndex > 0xffff || (yPlacement === 0 && yAdvance === 0)) continue;
    dedupedVpal.set(glyphIndex, { glyphIndex, yPlacement, yAdvance });
  }
  const sortedVpal = Array.from(dedupedVpal.values()).sort(
    (a, b) => a.glyphIndex - b.glyphIndex
  );

  const markClassGroups = groupMarkPairsByClass(options?.markPairs);
  const mkmkClassGroups = groupMarkPairsByClass(options?.mkmkPairs);
  const customSingleList = (options?.customSinglePos || [])
    .map((item) => {
      const m = new Map<number, GposSinglePosEntry>();
      for (const e of item.entries) {
        const gid = Math.round(e.glyphIndex);
        const adv = clampInt16(e.xAdvance);
        const plc = clampInt16(e.xPlacement ?? 0);
        if (gid > 0 && gid <= 0xffff && (adv !== 0 || plc !== 0)) {
          m.set(gid, { glyphIndex: gid, xAdvance: adv, ...(plc !== 0 ? { xPlacement: plc } : {}) });
        }
      }
      return {
        tag: item.tag.padEnd(4, ' ').slice(0, 4),
        entries: Array.from(m.values()).sort((a, b) => a.glyphIndex - b.glyphIndex),
      };
    })
    .filter((item) => item.entries.length > 0);
  const customPairList = (options?.customPairPos || [])
    .map((item) => {
      const m = new Map<number, GposKernPair>();
      for (const p of item.pairs) {
        const l = Math.round(p.leftGlyph);
        const r = Math.round(p.rightGlyph);
        const v = clampInt16(p.value);
        if (l > 0 && l <= 0xffff && r > 0 && r <= 0xffff && v !== 0) {
          m.set(l * 65536 + r, { leftGlyph: l, rightGlyph: r, value: v });
        }
      }
      return {
        tag: item.tag.padEnd(4, ' ').slice(0, 4),
        pairs: Array.from(m.values()).sort((a, b) => a.leftGlyph - b.leftGlyph || a.rightGlyph - b.rightGlyph),
      };
    })
    .filter((item) => item.pairs.length > 0);
  const customVpalList = (options?.customVpalPos || [])
    .map((item) => {
      const m = new Map<number, GposVpalEntry>();
      for (const e of item.entries) {
        const gid = Math.round(e.glyphIndex);
        const yP = clampInt16(e.yPlacement);
        const yA = clampInt16(e.yAdvance);
        if (gid > 0 && gid <= 0xffff && (yP !== 0 || yA !== 0)) {
          m.set(gid, { glyphIndex: gid, yPlacement: yP, yAdvance: yA });
        }
      }
      return {
        tag: item.tag.padEnd(4, ' ').slice(0, 4),
        entries: Array.from(m.values()).sort((a, b) => a.glyphIndex - b.glyphIndex),
      };
    })
    .filter((item) => item.entries.length > 0);
  const customVertPairList = (options?.customVertPairPos || [])
    .map((item) => {
      const m = new Map<number, GposKernPair>();
      for (const p of item.pairs) {
        const l = Math.round(p.leftGlyph);
        const r = Math.round(p.rightGlyph);
        const v = clampInt16(p.value);
        if (l > 0 && l <= 0xffff && r > 0 && r <= 0xffff && v !== 0) {
          m.set(l * 65536 + r, { leftGlyph: l, rightGlyph: r, value: v });
        }
      }
      return {
        tag: item.tag.padEnd(4, ' ').slice(0, 4),
        pairs: Array.from(m.values()).sort((a, b) => a.leftGlyph - b.leftGlyph || a.rightGlyph - b.rightGlyph),
      };
    })
    .filter((item) => item.pairs.length > 0);

  if (
    sorted.length === 0 &&
    sortedKern.length === 0 &&
    !preparedClassKern &&
    sortedVpal.length === 0 &&
    markClassGroups.length === 0 &&
    mkmkClassGroups.length === 0 &&
    customSingleList.length === 0 &&
    customPairList.length === 0 &&
    customVpalList.length === 0 &&
    customVertPairList.length === 0
  ) {
    return null;
  }

  const paltEntries = sorted.filter((e) => {
    const unicode = glyphUnicodes.get(e.glyphIndex);
    return !(typeof unicode === 'number' && isKanaUnicode(unicode));
  });
  const pknaEntries = sorted.filter((e) => {
    const unicode = glyphUnicodes.get(e.glyphIndex);
    return typeof unicode === 'number' && isKanaUnicode(unicode);
  });

  type GposLookupSpec = {
    tag: string;
    kind: 'single' | 'pair' | 'vertPair' | 'vpal' | 'mark' | 'mkmk';
    singleEntries?: GposSinglePosEntry[];
    kernPairs?: GposKernPair[];
    classKernTable?: PreparedClassKernTable | null;
    vpalEntries?: GposVpalEntry[];
    markGroups?: GposMarkAttachmentPair[][];
  };

  const lookups: GposLookupSpec[] = [];
  if (sortedKern.length > 0 || preparedClassKern) {
    lookups.push({
      tag: 'kern',
      kind: 'pair',
      kernPairs: sortedKern,
      classKernTable: preparedClassKern,
    });
  }
  if (markClassGroups.length > 0) {
    lookups.push({ tag: 'mark', kind: 'mark', markGroups: markClassGroups });
  }
  if (mkmkClassGroups.length > 0) {
    lookups.push({ tag: 'mkmk', kind: 'mkmk', markGroups: mkmkClassGroups });
  }
  if (paltEntries.length > 0) {
    lookups.push({ tag: 'palt', kind: 'single', singleEntries: paltEntries });
  }
  if (pknaEntries.length > 0) {
    lookups.push({ tag: 'pkna', kind: 'single', singleEntries: pknaEntries });
  }
  if (sortedVpal.length > 0) {
    lookups.push({ tag: 'vpal', kind: 'vpal', vpalEntries: sortedVpal });
  }
  for (const item of customSingleList) {
    lookups.push({ tag: item.tag, kind: 'single', singleEntries: item.entries });
  }
  for (const item of customPairList) {
    lookups.push({ tag: item.tag, kind: 'pair', kernPairs: item.pairs, classKernTable: null });
  }
  for (const item of customVpalList) {
    lookups.push({ tag: item.tag, kind: 'vpal', vpalEntries: item.entries });
  }
  for (const item of customVertPairList) {
    lookups.push({ tag: item.tag, kind: 'vertPair', kernPairs: item.pairs, classKernTable: null });
  }

  // Sort lookups by tag alphabetically so FeatureList strictly obeys OpenType alphabetical requirement,
  // and merge duplicate feature tags into one FeatureRecord referencing all their lookup indices.
  lookups.sort((a, b) => (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));
  const featureRecords: Array<{ tag: string; lookupIndices: number[] }> = [];
  for (let i = 0; i < lookups.length; i++) {
    const tag = lookups[i].tag;
    const last = featureRecords[featureRecords.length - 1];
    if (last && last.tag === tag) {
      last.lookupIndices.push(i);
    } else {
      featureRecords.push({ tag, lookupIndices: [i] });
    }
  }

  const writer = new ByteWriter();
  // GPOS header: version 1.0, offsets relative to the table start.
  writer.u32(0x00010000);
  const scriptListOffsetSlot = writer.length;
  writer.u16(0);
  const featureListOffsetSlot = writer.length;
  writer.u16(0);
  const lookupListOffsetSlot = writer.length;
  writer.u16(0);

  // ScriptList (offsets relative to the ScriptList start).
  const scriptListStart = writer.length;
  writer.patchU16(scriptListOffsetSlot, scriptListStart);
  const scriptTags = ['DFLT', 'hani', 'kana', 'latn'];
  writer.u16(scriptTags.length);
  const scriptRecordSlots: number[] = [];
  for (const tag of scriptTags) {
    writer.tag(tag);
    scriptRecordSlots.push(writer.length);
    writer.u16(0);
  }
  // Script tables + LangSys tables.
  for (let i = 0; i < scriptTags.length; i++) {
    const scriptStart = writer.length;
    writer.patchU16(scriptRecordSlots[i], scriptStart - scriptListStart);
    const defaultLangSysOffsetSlot = writer.length;
    writer.u16(0);
    writer.u16(0); // langSysCount
    const langSysStart = writer.length;
    writer.patchU16(defaultLangSysOffsetSlot, langSysStart - scriptStart);
    writer.u16(0); // lookupOrderOffset: none
    writer.u16(0xffff); // requiredFeatureIndex: none
    writer.u16(featureRecords.length); // featureIndexCount
    for (let f = 0; f < featureRecords.length; f++) {
      writer.u16(f);
    }
  }

  // FeatureList (offsets relative to the FeatureList start).
  const featureListStart = writer.length;
  writer.patchU16(featureListOffsetSlot, featureListStart);
  writer.u16(featureRecords.length);
  const featureRecordSlots: number[] = [];
  for (const feature of featureRecords) {
    writer.tag(feature.tag);
    featureRecordSlots.push(writer.length);
    writer.u16(0);
  }
  for (let i = 0; i < featureRecords.length; i++) {
    const featureStart = writer.length;
    writer.patchU16(featureRecordSlots[i], featureStart - featureListStart);
    writer.u16(0); // featureParamsOffset: none
    const idxs = featureRecords[i].lookupIndices;
    writer.u16(idxs.length); // lookupIndexCount
    for (const lIdx of idxs) {
      writer.u16(lIdx);
    }
  }

  // LookupList (offsets relative to the LookupList start).
  const lookupListStart = writer.length;
  writer.patchU16(lookupListOffsetSlot, lookupListStart);
  writer.u16(lookups.length);
  const lookupOffsetSlots: number[] = [];
  for (let i = 0; i < lookups.length; i++) {
    lookupOffsetSlots.push(writer.length);
    writer.u16(0);
  }
  for (let i = 0; i < lookups.length; i++) {
    const lookupStart = writer.length;
    writer.patchU16(lookupOffsetSlots[i], lookupStart - lookupListStart);
    if (lookups[i].kind === 'pair') {
      buildPairPosLookup(writer, lookups[i].kernPairs!, lookups[i].classKernTable ?? null);
    } else if (lookups[i].kind === 'vertPair') {
      buildPairPosLookup(writer, lookups[i].kernPairs!, null, 0x0008);
    } else if (lookups[i].kind === 'vpal') {
      buildVpalSinglePosLookup(writer, lookups[i].vpalEntries!);
    } else if (lookups[i].kind === 'mark') {
      buildMarkAttachmentLookup(writer, 4, lookups[i].markGroups!);
    } else if (lookups[i].kind === 'mkmk') {
      buildMarkAttachmentLookup(writer, 6, lookups[i].markGroups!);
    } else {
      buildSinglePosLookup(writer, lookups[i].singleEntries!);
    }
  }

  // Every offset inside GPOS is a uint16 measured from its own base,
  // so a table larger than 65535 bytes cannot be addressed correctly.
  // Refuse to write it instead of emitting clamped, wrong offsets.
  if (writer.length > GPOS_MAX_TABLE_SIZE) {
    throw new Error(
      `GPOS table would be ${writer.length} bytes, exceeding the 65535-byte limit ` +
        `for 16-bit offsets (${sortedKern.length} kerning pairs, ` +
        `${sorted.length} palt entries). Reduce the number of kerning pairs ` +
        `or palt entries and export again.`
    );
  }

  return writer.toBytes();
}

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
  view.setInt16(18, 1, false); // caretSlopeRise
  view.setInt16(20, 0, false); // caretSlopeRun
  view.setInt16(22, 0, false); // caretOffset
  // reserved1..4 (24..31) stay 0
  view.setInt16(32, 0, false); // metricDataFormat
  view.setUint16(34, clampUint16(metrics.numberOfHMetrics), false);
  return out;
}
