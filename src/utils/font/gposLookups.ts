/**
 * OpenType GPOS lookup and subtable builders (PairPos format 1 & 2,
 * SinglePos format 2, vpal SinglePos, MarkToBase / MarkToMark).
 */

import {
  type ByteWriter,
  type GposClassKernRule,
  type GposKernPair,
  type GposMarkAttachmentPair,
  type GposSinglePosEntry,
  type GposVpalEntry,
  clampInt16,
  writeClassDefFormat2,
} from './gposBinary';

export interface PreparedClassKernTable {
  coveredLeftGlyphs: number[];
  classDef1: Map<number, number>;
  classDef2: Map<number, number>;
  class1Count: number;
  class2Count: number;
  matrix: number[][];
}

export function prepareClassKernTable(rules: GposClassKernRule[]): PreparedClassKernTable | null {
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

export function buildPairPosLookup(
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
    writer.patchU16(subtableOffsetSlots[slotIdx], subStart - lookupStart);
    buildPairPosFormat2Subtable(writer, classTable);
  }
}

export function buildSinglePosLookup(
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

export function buildVpalSinglePosLookup(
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

export function buildMarkAttachmentLookup(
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

export function groupMarkPairsByClass(
  pairs: GposMarkAttachmentPair[] | undefined
): GposMarkAttachmentPair[][] {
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
