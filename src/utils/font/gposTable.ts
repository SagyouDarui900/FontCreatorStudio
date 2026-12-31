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

import {
  ByteWriter,
  GPOS_MAX_TABLE_SIZE,
  type GposBuildOptions,
  type GposClassKernRule,
  type GposKernPair,
  type GposMarkAttachmentPair,
  type GposSinglePosEntry,
  type GposVpalEntry,
  clampInt16,
  isKanaUnicode,
} from './gposBinary';
import {
  type PreparedClassKernTable,
  buildMarkAttachmentLookup,
  buildPairPosLookup,
  buildSinglePosLookup,
  buildVpalSinglePosLookup,
  groupMarkPairsByClass,
  prepareClassKernTable,
} from './gposLookups';

export type {
  GposBuildOptions,
  GposClassKernRule,
  GposKernPair,
  GposMarkAttachmentPair,
  GposSinglePosEntry,
  GposVpalEntry,
  HheaMetrics,
  VheaMetrics,
  VmtxEntry,
  VorgEntry,
} from './gposBinary';
export { GPOS_MAX_TABLE_SIZE, isKanaUnicode } from './gposBinary';
export {
  buildHheaTableBytes,
  buildVheaTableBytes,
  buildVmtxTableBytes,
  buildVorgTableBytes,
} from './gposMetricsTables';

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
