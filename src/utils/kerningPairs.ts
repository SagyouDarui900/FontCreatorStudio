import { parseKerningPairKey } from './font/validation';

/**
 * Kerning pairs shared by the KerningModal, the OpenType features modal
 * and the compiler: project.kerning holds pairs keyed by characters,
 * openTypeFeatures.customKerningPairs holds pairs keyed by code points,
 * and the compiler lets the custom pairs win. Every display in the
 * KerningModal (slider, pair comparison, sample text, pair count) must
 * use the same effective value, so the merge lives here in one place.
 */

export interface CustomKerningPairLike {
  firstUnicode: number;
  secondUnicode: number;
  amount: number;
  enabled: boolean;
}

export function codePairKey(left: number, right: number): string {
  return `${left}:${right}`;
}

/**
 * project.kerning as a code-pair map, skipping keys that do not parse
 * to two code points and values that are not finite numbers.
 */
export function kerningRecordToCodePairMap(
  kerning: Record<string, number> | undefined
): Map<string, number> {
  const map = new Map<string, number>();
  for (const [key, val] of Object.entries(kerning || {})) {
    if (typeof val !== 'number' || !Number.isFinite(val)) continue;
    const { left, right } = parseKerningPairKey(key);
    if (left === null || right === null) continue;
    map.set(codePairKey(left, right), val);
  }
  return map;
}

/**
 * Effective kerning by code pair: project.kerning first, then enabled
 * OpenType customKerningPairs overwrite it (the same order as
 * compilerCore). Custom pairs are ignored when the OpenType features
 * themselves are disabled.
 */
export function buildEffectiveKerningByCodePair(
  kerning: Record<string, number> | undefined,
  customKerningPairs: readonly CustomKerningPairLike[] | undefined,
  openTypeEnabled: boolean
): Map<string, number> {
  const map = kerningRecordToCodePairMap(kerning);
  if (openTypeEnabled) {
    for (const pair of customKerningPairs || []) {
      if (!pair.enabled || !Number.isFinite(pair.amount)) continue;
      map.set(codePairKey(pair.firstUnicode, pair.secondUnicode), pair.amount);
    }
  }
  return map;
}

/**
 * Number of distinct active kerning pairs, counting project.kerning and
 * enabled customKerningPairs once per code pair. A project.kerning key
 * that does not parse to two code points is counted once under a raw:
 * key, so it is never silently merged with a real pair. This is the
 * count the OpenType features modal and the KerningModal footer show.
 */
export function countDistinctKerningPairs(
  kerning: Record<string, number> | undefined,
  customKerningPairs: readonly CustomKerningPairLike[] | undefined,
  openTypeEnabled: boolean
): number {
  const seenPairs = new Set<string>();
  for (const pairKey of Object.keys(kerning || {})) {
    const { left, right } = parseKerningPairKey(pairKey);
    if (left !== null && right !== null) {
      seenPairs.add(codePairKey(left, right));
    } else {
      seenPairs.add(`raw:${pairKey}`);
    }
  }
  if (openTypeEnabled) {
    for (const pair of customKerningPairs || []) {
      if (pair.enabled && Number.isFinite(pair.amount)) {
        seenPairs.add(codePairKey(pair.firstUnicode, pair.secondUnicode));
      }
    }
  }
  return seenPairs.size;
}

/**
 * Return customKerningPairs with the amount of every enabled pair whose
 * code pair appears in valuesByCodePair replaced by that value. Only the
 * pairs in the map are touched, so writing one pair never overwrites
 * the custom value of another pair. Returns undefined when the input is
 * undefined, so callers can leave the field untouched.
 */
export function syncCustomKerningPairAmounts<T extends CustomKerningPairLike>(
  customKerningPairs: readonly T[] | undefined,
  valuesByCodePair: Map<string, number>
): T[] | undefined {
  if (!customKerningPairs) return undefined;
  return customKerningPairs.map((pair) => {
    if (!pair.enabled) return pair;
    const next = valuesByCodePair.get(
      codePairKey(pair.firstUnicode, pair.secondUnicode)
    );
    return next === undefined ? pair : { ...pair, amount: next };
  });
}

/**
 * Return customKerningPairs with every enabled pair whose code pair is
 * in codePairs disabled. Used when the matching project.kerning pairs
 * are removed, so a removed pair stops affecting the effective value.
 * Returns undefined when the input is undefined.
 */
export function disableCustomKerningPairs<T extends CustomKerningPairLike>(
  customKerningPairs: readonly T[] | undefined,
  codePairs: ReadonlySet<string>
): T[] | undefined {
  if (!customKerningPairs) return undefined;
  return customKerningPairs.map((pair) =>
    pair.enabled && codePairs.has(codePairKey(pair.firstUnicode, pair.secondUnicode))
      ? { ...pair, enabled: false }
      : pair
  );
}
