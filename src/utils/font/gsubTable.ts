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

import {
  ChainSubtableSpec,
  CustomGsubLigatureSub,
  CustomGsubSingleSub,
  GSUB_MAX_TABLE_SIZE,
  buildChainingContextLookupBytes,
  buildLigatureSubstLookupBytes,
  buildSingleSubstLookupBytes,
  parseOrInitGsub,
  registerGsubFeature,
  serializeGsubTable,
} from './gsubBinary';

export { GSUB_MAX_TABLE_SIZE };
export type { CustomGsubSingleSub, CustomGsubLigatureSub };

export interface CompiledCaltRule {
  kind: 'consecutive_repeat' | 'after_glyphs' | 'before_glyphs';
  targetGlyphIndex: number;
  alternateGlyphIndex: number;
  secondAlternateGlyphIndex?: number;
  contextGlyphIndices?: number[];
}

export interface CustomGsubFeatureSpec {
  tag: string;
  singleSubs: CustomGsubSingleSub[];
  ligatures: CustomGsubLigatureSub[];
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

  const parsed = parseOrInitGsub(existingGsubBytes);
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
  registerGsubFeature(parsed, 'calt', [caltLookupIdx]);

  return serializeGsubTable(parsed, allLookups);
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

  const parsed = parseOrInitGsub(existingGsubBytes);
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

    registerGsubFeature(parsed, spec.tag, addedIndices);
  }

  return serializeGsubTable(parsed, allLookups);
}
