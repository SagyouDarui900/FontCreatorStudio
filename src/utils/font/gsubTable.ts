/**
 * Binary GSUB builder / splicer for Chaining Contextual Substitution (`calt`, Lookup Type 6 Format 3).
 *
 * opentype.js 2.0.0 supports writing SingleSubst (Type 1) and LigatureSubst (Type 4)
 * via `font.substitution`, but has no writer for Lookup Type 6 (`calt`).
 * Since every GSUB Lookup block uses internal offsets relative to its own start,
 * existing Lookup blocks compiled by opentype.js can be preserved verbatim while
 * appending helper SingleSubst (Type 1) + ChainingContextSubst Format 3 (Type 6) lookups
 * and registering the `calt` feature in alphabetical order.
 */

export interface CompiledCaltRule {
  kind: 'consecutive_repeat' | 'after_glyphs' | 'before_glyphs';
  targetGlyphIndex: number;
  alternateGlyphIndex: number;
  secondAlternateGlyphIndex?: number;
  contextGlyphIndices?: number[];
}

export const GSUB_MAX_TABLE_SIZE = 0xffff;

function requireUint16(value: number, what: string): number {
  const rounded = Math.round(value);
  if (!Number.isFinite(rounded) || rounded < 0 || rounded > 0xffff) {
    throw new Error(`GSUB ${what} (${value}) が 16bit 上限を超えました`);
  }
  return rounded;
}

class ByteWriter {
  private bytes: number[] = [];

  get length(): number {
    return this.bytes.length;
  }

  u16(value: number): void {
    const v = requireUint16(value, 'uint16');
    this.bytes.push((v >> 8) & 0xff, v & 0xff);
  }

  u32(value: number): void {
    const v = value >>> 0;
    this.bytes.push((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff);
  }

  tag(text: string): void {
    for (let i = 0; i < 4; i++) {
      this.bytes.push((text.charCodeAt(i) || 0x20) & 0xff);
    }
  }

  raw(slice: Uint8Array): void {
    for (let i = 0; i < slice.length; i++) {
      this.bytes.push(slice[i]);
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

function readTag(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset],
    bytes[offset + 1],
    bytes[offset + 2],
    bytes[offset + 3]
  );
}

function writeCoverageFormat1(writer: ByteWriter, glyphIds: number[]): void {
  const sorted = Array.from(
    new Set(glyphIds.map((g) => Math.round(g)).filter((g) => g >= 0 && g <= 0xffff))
  ).sort((a, b) => a - b);
  writer.u16(1); // coverageFormat = 1
  writer.u16(sorted.length);
  for (const gid of sorted) {
    writer.u16(gid);
  }
}

function buildSingleSubstLookupBytes(pairs: Array<{ sub: number; by: number }>): Uint8Array {
  const deduped = new Map<number, number>();
  for (const p of pairs) {
    if (p.sub > 0 && p.by > 0 && p.sub !== p.by) {
      deduped.set(p.sub, p.by);
    }
  }
  const sorted = Array.from(deduped.entries()).sort((a, b) => a[0] - b[0]);

  const writer = new ByteWriter();
  const lookupStart = writer.length;
  writer.u16(1); // lookupType: SingleSubst
  writer.u16(0); // lookupFlag
  writer.u16(1); // subtableCount
  const subtableSlot = writer.length;
  writer.u16(0);

  const subtableStart = writer.length;
  writer.patchU16(subtableSlot, subtableStart - lookupStart);
  writer.u16(2); // substFormat = 2
  const covSlot = writer.length;
  writer.u16(0);
  writer.u16(sorted.length);
  for (const [, by] of sorted) {
    writer.u16(by);
  }

  const covStart = writer.length;
  writer.patchU16(covSlot, covStart - subtableStart);
  writeCoverageFormat1(
    writer,
    sorted.map(([sub]) => sub)
  );
  return writer.toBytes();
}

interface ChainSubtableSpec {
  backtrackCoverages: number[][];
  inputCoverages: number[][];
  lookaheadCoverages: number[][];
  substRecords: Array<{ sequenceIndex: number; lookupListIndex: number }>;
}

function buildChainingContextLookupBytes(subtables: ChainSubtableSpec[]): Uint8Array {
  const writer = new ByteWriter();
  const lookupStart = writer.length;
  writer.u16(6); // lookupType: ChainingContextualSubst
  writer.u16(0); // lookupFlag
  writer.u16(subtables.length);
  const subtableSlots: number[] = [];
  for (let i = 0; i < subtables.length; i++) {
    subtableSlots.push(writer.length);
    writer.u16(0);
  }

  for (let i = 0; i < subtables.length; i++) {
    const spec = subtables[i];
    const subtableStart = writer.length;
    writer.patchU16(subtableSlots[i], subtableStart - lookupStart);

    writer.u16(3); // substFormat = 3 (Coverage-based)
    writer.u16(spec.backtrackCoverages.length);
    const backtrackSlots: number[] = [];
    for (let b = 0; b < spec.backtrackCoverages.length; b++) {
      backtrackSlots.push(writer.length);
      writer.u16(0);
    }

    writer.u16(spec.inputCoverages.length);
    const inputSlots: number[] = [];
    for (let k = 0; k < spec.inputCoverages.length; k++) {
      inputSlots.push(writer.length);
      writer.u16(0);
    }

    writer.u16(spec.lookaheadCoverages.length);
    const lookaheadSlots: number[] = [];
    for (let l = 0; l < spec.lookaheadCoverages.length; l++) {
      lookaheadSlots.push(writer.length);
      writer.u16(0);
    }

    writer.u16(spec.substRecords.length);
    for (const rec of spec.substRecords) {
      writer.u16(rec.sequenceIndex);
      writer.u16(rec.lookupListIndex);
    }

    for (let b = 0; b < spec.backtrackCoverages.length; b++) {
      const covStart = writer.length;
      writer.patchU16(backtrackSlots[b], covStart - subtableStart);
      writeCoverageFormat1(writer, spec.backtrackCoverages[b]);
    }
    for (let k = 0; k < spec.inputCoverages.length; k++) {
      const covStart = writer.length;
      writer.patchU16(inputSlots[k], covStart - subtableStart);
      writeCoverageFormat1(writer, spec.inputCoverages[k]);
    }
    for (let l = 0; l < spec.lookaheadCoverages.length; l++) {
      const covStart = writer.length;
      writer.patchU16(lookaheadSlots[l], covStart - subtableStart);
      writeCoverageFormat1(writer, spec.lookaheadCoverages[l]);
    }
  }

  return writer.toBytes();
}

interface ParsedLangSys {
  lookupOrderOffset: number;
  requiredFeatureIndex: number;
  featureIndices: number[];
}

interface ParsedScript {
  tag: string;
  defaultLangSys: ParsedLangSys | null;
  langSysRecords: Array<{ tag: string; langSys: ParsedLangSys }>;
}

interface ParsedFeature {
  tag: string;
  featureParamsOffset: number;
  lookupListIndices: number[];
}

function parseLangSys(view: DataView, offset: number): ParsedLangSys {
  const lookupOrderOffset = view.getUint16(offset, false);
  const requiredFeatureIndex = view.getUint16(offset + 2, false);
  const featureIndexCount = view.getUint16(offset + 4, false);
  const featureIndices: number[] = [];
  for (let i = 0; i < featureIndexCount; i++) {
    featureIndices.push(view.getUint16(offset + 6 + i * 2, false));
  }
  return { lookupOrderOffset, requiredFeatureIndex, featureIndices };
}

function parseExistingGsub(bytes: Uint8Array): {
  scripts: ParsedScript[];
  features: ParsedFeature[];
  lookupSlices: Uint8Array[];
} {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const scriptListOffset = view.getUint16(4, false);
  const featureListOffset = view.getUint16(6, false);
  const lookupListOffset = view.getUint16(8, false);

  // Scripts
  const scripts: ParsedScript[] = [];
  const scriptCount = view.getUint16(scriptListOffset, false);
  for (let i = 0; i < scriptCount; i++) {
    const recOffset = scriptListOffset + 2 + i * 6;
    const tag = readTag(bytes, recOffset);
    const scriptOffset = scriptListOffset + view.getUint16(recOffset + 4, false);
    const defaultRel = view.getUint16(scriptOffset, false);
    const langSysCount = view.getUint16(scriptOffset + 2, false);
    const defaultLangSys = defaultRel > 0 ? parseLangSys(view, scriptOffset + defaultRel) : null;
    const langSysRecords: Array<{ tag: string; langSys: ParsedLangSys }> = [];
    for (let j = 0; j < langSysCount; j++) {
      const lRec = scriptOffset + 4 + j * 6;
      const lTag = readTag(bytes, lRec);
      const lOffset = scriptOffset + view.getUint16(lRec + 4, false);
      langSysRecords.push({ tag: lTag, langSys: parseLangSys(view, lOffset) });
    }
    scripts.push({ tag, defaultLangSys, langSysRecords });
  }

  // Features
  const features: ParsedFeature[] = [];
  const featureCount = view.getUint16(featureListOffset, false);
  for (let i = 0; i < featureCount; i++) {
    const recOffset = featureListOffset + 2 + i * 6;
    const tag = readTag(bytes, recOffset);
    const featureOffset = featureListOffset + view.getUint16(recOffset + 4, false);
    const featureParamsOffset = view.getUint16(featureOffset, false);
    const lookupIndexCount = view.getUint16(featureOffset + 2, false);
    const lookupListIndices: number[] = [];
    for (let j = 0; j < lookupIndexCount; j++) {
      lookupListIndices.push(view.getUint16(featureOffset + 4 + j * 2, false));
    }
    features.push({ tag, featureParamsOffset, lookupListIndices });
  }

  // Lookups: slice raw binary blocks by sorted absolute start offsets
  const lookupCount = view.getUint16(lookupListOffset, false);
  const absOffsets: number[] = [];
  for (let i = 0; i < lookupCount; i++) {
    absOffsets.push(lookupListOffset + view.getUint16(lookupListOffset + 2 + i * 2, false));
  }
  const sortedBoundaries = Array.from(new Set([...absOffsets, bytes.length])).sort((a, b) => a - b);
  const lookupSlices: Uint8Array[] = absOffsets.map((start) => {
    const pos = sortedBoundaries.indexOf(start);
    const end = pos >= 0 && pos + 1 < sortedBoundaries.length ? sortedBoundaries[pos + 1] : bytes.length;
    return bytes.slice(start, end);
  });

  return { scripts, features, lookupSlices };
}

function writeLangSys(writer: ByteWriter, langSys: ParsedLangSys): void {
  writer.u16(langSys.lookupOrderOffset);
  writer.u16(langSys.requiredFeatureIndex);
  writer.u16(langSys.featureIndices.length);
  for (const idx of langSys.featureIndices) {
    writer.u16(idx);
  }
}

/**
 * Inject `calt` Chaining Contextual Substitution (Lookup Type 6 Format 3) rules
 * into an existing GSUB table (or create a fresh GSUB table when none exists).
 */
export function injectCaltLookupIntoGsub(
  existingGsubBytes: Uint8Array | null,
  rules: CompiledCaltRule[]
): Uint8Array | null {
  const validRules = rules.filter(
    (r) =>
      r.targetGlyphIndex > 0 &&
      r.alternateGlyphIndex > 0 &&
      r.targetGlyphIndex !== r.alternateGlyphIndex
  );
  if (validRules.length === 0) return existingGsubBytes;

  const parsed = existingGsubBytes
    ? parseExistingGsub(existingGsubBytes)
    : {
        scripts: ['DFLT', 'hani', 'kana', 'latn'].map((tag) => ({
          tag,
          defaultLangSys: {
            lookupOrderOffset: 0,
            requiredFeatureIndex: 0xffff,
            featureIndices: [],
          },
          langSysRecords: [],
        })),
        features: [] as ParsedFeature[],
        lookupSlices: [] as Uint8Array[],
      };

  const baseLookupIndex = parsed.lookupSlices.length;
  const primaryPairs: Array<{ sub: number; by: number }> = [];
  const secondaryPairs: Array<{ sub: number; by: number }> = [];

  for (const rule of validRules) {
    primaryPairs.push({ sub: rule.targetGlyphIndex, by: rule.alternateGlyphIndex });
    if (
      rule.kind === 'consecutive_repeat' &&
      typeof rule.secondAlternateGlyphIndex === 'number' &&
      rule.secondAlternateGlyphIndex > 0 &&
      rule.secondAlternateGlyphIndex !== rule.targetGlyphIndex
    ) {
      secondaryPairs.push({ sub: rule.targetGlyphIndex, by: rule.secondAlternateGlyphIndex });
    }
  }

  if (primaryPairs.length === 0) return existingGsubBytes;

  const newLookups: Uint8Array[] = [];
  const primarySingleLookupIdx = baseLookupIndex + newLookups.length;
  newLookups.push(buildSingleSubstLookupBytes(primaryPairs));

  let secondarySingleLookupIdx: number | null = null;
  if (secondaryPairs.length > 0) {
    secondarySingleLookupIdx = baseLookupIndex + newLookups.length;
    newLookups.push(buildSingleSubstLookupBytes(secondaryPairs));
  }

  // Build Lookup Type 6 Format 3 subtables:
  // Order matters: 3-in-a-row cyclic rule (alt1 + target -> alt2) must precede
  // 2-in-a-row rule ([target, alt2] + target -> alt1) so alt1 triggers alt2 cleanly.
  const chainSubtables: ChainSubtableSpec[] = [];
  for (const rule of validRules) {
    if (
      rule.kind === 'consecutive_repeat' &&
      secondarySingleLookupIdx !== null &&
      typeof rule.secondAlternateGlyphIndex === 'number' &&
      rule.secondAlternateGlyphIndex > 0 &&
      rule.secondAlternateGlyphIndex !== rule.targetGlyphIndex
    ) {
      chainSubtables.push({
        backtrackCoverages: [[rule.alternateGlyphIndex]],
        inputCoverages: [[rule.targetGlyphIndex]],
        lookaheadCoverages: [],
        substRecords: [{ sequenceIndex: 0, lookupListIndex: secondarySingleLookupIdx }],
      });
    }
  }

  for (const rule of validRules) {
    if (rule.kind === 'consecutive_repeat') {
      const backtrackGlyphs = [rule.targetGlyphIndex];
      if (
        typeof rule.secondAlternateGlyphIndex === 'number' &&
        rule.secondAlternateGlyphIndex > 0
      ) {
        backtrackGlyphs.push(rule.secondAlternateGlyphIndex);
      }
      chainSubtables.push({
        backtrackCoverages: [backtrackGlyphs],
        inputCoverages: [[rule.targetGlyphIndex]],
        lookaheadCoverages: [],
        substRecords: [{ sequenceIndex: 0, lookupListIndex: primarySingleLookupIdx }],
      });
    } else if (rule.kind === 'after_glyphs') {
      const ctx = (rule.contextGlyphIndices || []).filter((g) => g > 0);
      if (ctx.length > 0) {
        chainSubtables.push({
          backtrackCoverages: [ctx],
          inputCoverages: [[rule.targetGlyphIndex]],
          lookaheadCoverages: [],
          substRecords: [{ sequenceIndex: 0, lookupListIndex: primarySingleLookupIdx }],
        });
      }
    } else if (rule.kind === 'before_glyphs') {
      const ctx = (rule.contextGlyphIndices || []).filter((g) => g > 0);
      if (ctx.length > 0) {
        chainSubtables.push({
          backtrackCoverages: [],
          inputCoverages: [[rule.targetGlyphIndex]],
          lookaheadCoverages: [ctx],
          substRecords: [{ sequenceIndex: 0, lookupListIndex: primarySingleLookupIdx }],
        });
      }
    }
  }

  if (chainSubtables.length === 0) return existingGsubBytes;

  const caltLookupIdx = baseLookupIndex + newLookups.length;
  newLookups.push(buildChainingContextLookupBytes(chainSubtables));

  const allLookups = [...parsed.lookupSlices, ...newLookups];

  // Insert or update 'calt' feature in alphabetical tag order
  const existingCaltIdx = parsed.features.findIndex((f) => f.tag === 'calt');
  let caltFeatureIdx: number;
  if (existingCaltIdx >= 0) {
    caltFeatureIdx = existingCaltIdx;
    parsed.features[existingCaltIdx].lookupListIndices.push(caltLookupIdx);
  } else {
    let insertAt = parsed.features.findIndex((f) => f.tag > 'calt');
    if (insertAt < 0) insertAt = parsed.features.length;
    caltFeatureIdx = insertAt;
    parsed.features.splice(insertAt, 0, {
      tag: 'calt',
      featureParamsOffset: 0,
      lookupListIndices: [caltLookupIdx],
    });
    // Shift existing feature indices >= insertAt in all scripts
    for (const s of parsed.scripts) {
      if (s.defaultLangSys) {
        s.defaultLangSys.featureIndices = s.defaultLangSys.featureIndices.map((idx) =>
          idx >= insertAt ? idx + 1 : idx
        );
      }
      for (const rec of s.langSysRecords) {
        rec.langSys.featureIndices = rec.langSys.featureIndices.map((idx) =>
          idx >= insertAt ? idx + 1 : idx
        );
      }
    }
  }

  for (const s of parsed.scripts) {
    if (s.defaultLangSys && !s.defaultLangSys.featureIndices.includes(caltFeatureIdx)) {
      s.defaultLangSys.featureIndices = [...s.defaultLangSys.featureIndices, caltFeatureIdx].sort(
        (a, b) => a - b
      );
    }
    for (const rec of s.langSysRecords) {
      if (!rec.langSys.featureIndices.includes(caltFeatureIdx)) {
        rec.langSys.featureIndices = [...rec.langSys.featureIndices, caltFeatureIdx].sort(
          (a, b) => a - b
        );
      }
    }
  }

  // Serialize complete GSUB v1.0 table
  const writer = new ByteWriter();
  writer.u32(0x00010000); // version 1.0
  const scriptListSlot = writer.length;
  writer.u16(0);
  const featureListSlot = writer.length;
  writer.u16(0);
  const lookupListSlot = writer.length;
  writer.u16(0);

  // ScriptList
  const scriptListStart = writer.length;
  writer.patchU16(scriptListSlot, scriptListStart);
  writer.u16(parsed.scripts.length);
  const scriptRecSlots: number[] = [];
  for (const s of parsed.scripts) {
    writer.tag(s.tag);
    scriptRecSlots.push(writer.length);
    writer.u16(0);
  }
  for (let i = 0; i < parsed.scripts.length; i++) {
    const s = parsed.scripts[i];
    const scriptStart = writer.length;
    writer.patchU16(scriptRecSlots[i], scriptStart - scriptListStart);
    const defSlot = writer.length;
    writer.u16(0);
    writer.u16(s.langSysRecords.length);
    const langSlots: number[] = [];
    for (const rec of s.langSysRecords) {
      writer.tag(rec.tag);
      langSlots.push(writer.length);
      writer.u16(0);
    }
    if (s.defaultLangSys) {
      const defStart = writer.length;
      writer.patchU16(defSlot, defStart - scriptStart);
      writeLangSys(writer, s.defaultLangSys);
    }
    for (let j = 0; j < s.langSysRecords.length; j++) {
      const lStart = writer.length;
      writer.patchU16(langSlots[j], lStart - scriptStart);
      writeLangSys(writer, s.langSysRecords[j].langSys);
    }
  }

  // FeatureList
  const featureListStart = writer.length;
  writer.patchU16(featureListSlot, featureListStart);
  writer.u16(parsed.features.length);
  const featRecSlots: number[] = [];
  for (const f of parsed.features) {
    writer.tag(f.tag);
    featRecSlots.push(writer.length);
    writer.u16(0);
  }
  for (let i = 0; i < parsed.features.length; i++) {
    const f = parsed.features[i];
    const featStart = writer.length;
    writer.patchU16(featRecSlots[i], featStart - featureListStart);
    writer.u16(f.featureParamsOffset);
    writer.u16(f.lookupListIndices.length);
    for (const lIdx of f.lookupListIndices) {
      writer.u16(lIdx);
    }
  }

  // LookupList
  const lookupListStart = writer.length;
  writer.patchU16(lookupListSlot, lookupListStart);
  writer.u16(allLookups.length);
  const lookupSlots: number[] = [];
  for (let i = 0; i < allLookups.length; i++) {
    lookupSlots.push(writer.length);
    writer.u16(0);
  }
  for (let i = 0; i < allLookups.length; i++) {
    const lStart = writer.length;
    writer.patchU16(lookupSlots[i], lStart - lookupListStart);
    writer.raw(allLookups[i]);
  }

  if (writer.length > GSUB_MAX_TABLE_SIZE) {
    throw new Error(
      `GSUB テーブルサイズが ${writer.length} バイトとなり、16bit オフセット上限 (65535 バイト) を超えました`
    );
  }

  return writer.toBytes();
}

export interface CustomGsubSingleSub {
  sub: number;
  by: number;
}

export interface CustomGsubLigatureSub {
  inputs: number[];
  by: number;
}

export interface CustomGsubFeatureSpec {
  tag: string;
  singleSubs: CustomGsubSingleSub[];
  ligatures: CustomGsubLigatureSub[];
}

function buildLigatureSubstLookupBytes(ligatures: CustomGsubLigatureSub[]): Uint8Array | null {
  const valid = ligatures.filter(
    (l) => l.inputs.length >= 2 && l.by > 0 && l.inputs.every((g) => g > 0 && g <= 0xffff)
  );
  if (valid.length === 0) return null;

  const byFirst = new Map<number, CustomGsubLigatureSub[]>();
  for (const l of valid) {
    const first = l.inputs[0];
    const list = byFirst.get(first) ?? [];
    list.push(l);
    byFirst.set(first, list);
  }
  const firstGlyphs = Array.from(byFirst.keys()).sort((a, b) => a - b);
  for (const list of byFirst.values()) {
    // Longer sequences take precedence in OpenType LigatureSet
    list.sort((a, b) => b.inputs.length - a.inputs.length);
  }

  const writer = new ByteWriter();
  const lookupStart = writer.length;
  writer.u16(4); // lookupType: LigatureSubst
  writer.u16(0); // lookupFlag
  writer.u16(1); // subtableCount
  const subtableSlot = writer.length;
  writer.u16(0);

  const subtableStart = writer.length;
  writer.patchU16(subtableSlot, subtableStart - lookupStart);
  writer.u16(1); // substFormat = 1
  const covSlot = writer.length;
  writer.u16(0);
  writer.u16(firstGlyphs.length);
  const ligSetSlots: number[] = [];
  for (let i = 0; i < firstGlyphs.length; i++) {
    ligSetSlots.push(writer.length);
    writer.u16(0);
  }

  const covStart = writer.length;
  writer.patchU16(covSlot, covStart - subtableStart);
  writeCoverageFormat1(writer, firstGlyphs);

  for (let i = 0; i < firstGlyphs.length; i++) {
    const ligSetStart = writer.length;
    writer.patchU16(ligSetSlots[i], ligSetStart - subtableStart);
    const list = byFirst.get(firstGlyphs[i])!;
    writer.u16(list.length);
    const ligOffsetSlots: number[] = [];
    for (let j = 0; j < list.length; j++) {
      ligOffsetSlots.push(writer.length);
      writer.u16(0);
    }
    for (let j = 0; j < list.length; j++) {
      const lig = list[j];
      writer.patchU16(ligOffsetSlots[j], writer.length - ligSetStart);
      writer.u16(lig.by);
      writer.u16(lig.inputs.length);
      for (let k = 1; k < lig.inputs.length; k++) {
        writer.u16(lig.inputs[k]);
      }
    }
  }

  return writer.toBytes();
}

/**
 * Inject custom GSUB features (SingleSubst Type 1 and/or LigatureSubst Type 4)
 * from parsed `.fea` rules into an existing GSUB table (or create a fresh one).
 */
export function injectCustomGsubFeatures(
  existingGsubBytes: Uint8Array | null,
  specs: CustomGsubFeatureSpec[]
): Uint8Array | null {
  const activeSpecs = specs
    .map((s) => ({
      tag: s.tag.padEnd(4, ' ').slice(0, 4),
      singleSubs: s.singleSubs.filter((p) => p.sub > 0 && p.by > 0 && p.sub !== p.by),
      ligatures: s.ligatures.filter((l) => l.inputs.length >= 2 && l.by > 0),
    }))
    .filter((s) => s.singleSubs.length > 0 || s.ligatures.length > 0);

  if (activeSpecs.length === 0) return existingGsubBytes;

  const parsed = existingGsubBytes
    ? parseExistingGsub(existingGsubBytes)
    : {
        scripts: ['DFLT', 'hani', 'kana', 'latn'].map((tag) => ({
          tag,
          defaultLangSys: {
            lookupOrderOffset: 0,
            requiredFeatureIndex: 0xffff,
            featureIndices: [],
          },
          langSysRecords: [],
        })),
        features: [] as ParsedFeature[],
        lookupSlices: [] as Uint8Array[],
      };

  const allLookups = [...parsed.lookupSlices];

  for (const spec of activeSpecs) {
    const addedIndices: number[] = [];
    if (spec.singleSubs.length > 0) {
      addedIndices.push(allLookups.length);
      allLookups.push(buildSingleSubstLookupBytes(spec.singleSubs));
    }
    if (spec.ligatures.length > 0) {
      const ligLookup = buildLigatureSubstLookupBytes(spec.ligatures);
      if (ligLookup) {
        addedIndices.push(allLookups.length);
        allLookups.push(ligLookup);
      }
    }
    if (addedIndices.length === 0) continue;

    const existingIdx = parsed.features.findIndex((f) => f.tag === spec.tag);
    let featIdx: number;
    if (existingIdx >= 0) {
      featIdx = existingIdx;
      parsed.features[existingIdx].lookupListIndices.push(...addedIndices);
    } else {
      let insertAt = parsed.features.findIndex((f) => f.tag > spec.tag);
      if (insertAt < 0) insertAt = parsed.features.length;
      featIdx = insertAt;
      parsed.features.splice(insertAt, 0, {
        tag: spec.tag,
        featureParamsOffset: 0,
        lookupListIndices: addedIndices,
      });
      for (const s of parsed.scripts) {
        if (s.defaultLangSys) {
          s.defaultLangSys.featureIndices = s.defaultLangSys.featureIndices.map((idx) =>
            idx >= insertAt ? idx + 1 : idx
          );
        }
        for (const rec of s.langSysRecords) {
          rec.langSys.featureIndices = rec.langSys.featureIndices.map((idx) =>
            idx >= insertAt ? idx + 1 : idx
          );
        }
      }
    }

    for (const s of parsed.scripts) {
      if (s.defaultLangSys && !s.defaultLangSys.featureIndices.includes(featIdx)) {
        s.defaultLangSys.featureIndices = [...s.defaultLangSys.featureIndices, featIdx].sort(
          (a, b) => a - b
        );
      }
      for (const rec of s.langSysRecords) {
        if (!rec.langSys.featureIndices.includes(featIdx)) {
          rec.langSys.featureIndices = [...rec.langSys.featureIndices, featIdx].sort(
            (a, b) => a - b
          );
        }
      }
    }
  }

  const writer = new ByteWriter();
  writer.u32(0x00010000);
  const scriptListSlot = writer.length;
  writer.u16(0);
  const featureListSlot = writer.length;
  writer.u16(0);
  const lookupListSlot = writer.length;
  writer.u16(0);

  const scriptListStart = writer.length;
  writer.patchU16(scriptListSlot, scriptListStart);
  writer.u16(parsed.scripts.length);
  const scriptRecSlots: number[] = [];
  for (const s of parsed.scripts) {
    writer.tag(s.tag);
    scriptRecSlots.push(writer.length);
    writer.u16(0);
  }
  for (let i = 0; i < parsed.scripts.length; i++) {
    const s = parsed.scripts[i];
    const scriptStart = writer.length;
    writer.patchU16(scriptRecSlots[i], scriptStart - scriptListStart);
    const defSlot = writer.length;
    writer.u16(0);
    writer.u16(s.langSysRecords.length);
    const langSlots: number[] = [];
    for (const rec of s.langSysRecords) {
      writer.tag(rec.tag);
      langSlots.push(writer.length);
      writer.u16(0);
    }
    if (s.defaultLangSys) {
      const defStart = writer.length;
      writer.patchU16(defSlot, defStart - scriptStart);
      writeLangSys(writer, s.defaultLangSys);
    }
    for (let j = 0; j < s.langSysRecords.length; j++) {
      const lStart = writer.length;
      writer.patchU16(langSlots[j], lStart - scriptStart);
      writeLangSys(writer, s.langSysRecords[j].langSys);
    }
  }

  const featureListStart = writer.length;
  writer.patchU16(featureListSlot, featureListStart);
  writer.u16(parsed.features.length);
  const featRecSlots: number[] = [];
  for (const f of parsed.features) {
    writer.tag(f.tag);
    featRecSlots.push(writer.length);
    writer.u16(0);
  }
  for (let i = 0; i < parsed.features.length; i++) {
    const f = parsed.features[i];
    const featStart = writer.length;
    writer.patchU16(featRecSlots[i], featStart - featureListStart);
    writer.u16(f.featureParamsOffset);
    writer.u16(f.lookupListIndices.length);
    for (const lIdx of f.lookupListIndices) {
      writer.u16(lIdx);
    }
  }

  const lookupListStart = writer.length;
  writer.patchU16(lookupListSlot, lookupListStart);
  writer.u16(allLookups.length);
  const lookupSlots: number[] = [];
  for (let i = 0; i < allLookups.length; i++) {
    lookupSlots.push(writer.length);
    writer.u16(0);
  }
  for (let i = 0; i < allLookups.length; i++) {
    const lStart = writer.length;
    writer.patchU16(lookupSlots[i], lStart - lookupListStart);
    writer.raw(allLookups[i]);
  }

  if (writer.length > GSUB_MAX_TABLE_SIZE) {
    throw new Error(
      `GSUB テーブルサイズが ${writer.length} バイトとなり、16bit オフセット上限 (65535 バイト) を超えました`
    );
  }

  return writer.toBytes();
}
