import { KerningClassPair, KerningGroup } from '../types/font';
import { parseKerningPairKey } from './font/validation';

/**
 * Kerning pairs shared by the KerningModal, the OpenType features modal
 * and the compiler: project.kerning holds pairs keyed by characters,
 * openTypeFeatures.customKerningPairs holds pairs keyed by code points,
 * and class kerning rules (kerningGroups + kerningClassPairs) provide
 * group-level fallbacks underneath explicit pairs.
 */

export interface CustomKerningPairLike {
  firstUnicode: number;
  secondUnicode: number;
  amount: number;
  enabled: boolean;
}

export interface KerningGroupPreset {
  id: string;
  name: string;
  side: 'left' | 'right';
  chars: string[];
  description: string;
}

export const KERNING_GROUP_PRESETS: KerningGroupPreset[] = [
  {
    id: 'preset_left_round_upper',
    name: 'L: 欧文丸大文字 (O/Q/C/D/G)',
    side: 'left',
    chars: ['O', 'Q', 'C', 'D', 'G'],
    description: '右辺が丸い欧文大文字グループ',
  },
  {
    id: 'preset_right_round_upper',
    name: 'R: 欧文丸大文字 (O/Q/C/G)',
    side: 'right',
    chars: ['O', 'Q', 'C', 'G'],
    description: '左辺が丸い欧文大文字グループ',
  },
  {
    id: 'preset_left_diag_avw',
    name: 'L: 欧文斜線/広天 (V/W/Y/T)',
    side: 'left',
    chars: ['V', 'W', 'Y', 'T'],
    description: '下部がすぼまる欧文大文字グループ',
  },
  {
    id: 'preset_right_diag_avw',
    name: 'R: 欧文斜線/底広 (A/V/W/Y)',
    side: 'right',
    chars: ['A', 'V', 'W', 'Y'],
    description: '対向文字との詰めに使うグループ',
  },
  {
    id: 'preset_left_round_lower',
    name: 'L: 欧文丸小文字 (o/c/e/a)',
    side: 'left',
    chars: ['o', 'c', 'e', 'a'],
    description: '小文字の丸形状グループ',
  },
  {
    id: 'preset_right_round_lower',
    name: 'R: 欧文丸小文字 (o/c/e/d/g/q)',
    side: 'right',
    chars: ['o', 'c', 'e', 'd', 'g', 'q'],
    description: '左辺が丸い小文字グループ',
  },
  {
    id: 'preset_left_kana_a',
    name: 'L: ひらがな「あ」系 (あ/ぁ/お/ぉ)',
    side: 'left',
    chars: ['あ', 'ぁ', 'お', 'ぉ'],
    description: '右下余白が似通うかなグループ',
  },
  {
    id: 'preset_right_kana_a',
    name: 'R: ひらがな「あ」系 (あ/ぁ/お/ぉ)',
    side: 'right',
    chars: ['あ', 'ぁ', 'お', 'ぉ'],
    description: '左側余白が似通うかなグループ',
  },
  {
    id: 'preset_left_close_punct',
    name: 'L: 閉じ括弧・句読点 (」/』/）/、/。)',
    side: 'left',
    chars: ['」', '』', '）', '、', '。'],
    description: '右側が大きく空く和文約物グループ',
  },
  {
    id: 'preset_right_open_punct',
    name: 'R: 始め括弧 (「/『/（)',
    side: 'right',
    chars: ['「', '『', '（'],
    description: '左側が大きく空く和文約物グループ',
  },
];

export function codePairKey(left: number, right: number): string {
  return `${left}:${right}`;
}

/**
 * Expand enabled class kerning rules (leftGroup x rightGroup) into a
 * `leftUnicode:rightUnicode` -> amount map. Later enabled rules override
 * earlier ones when two class pairs overlap.
 */
export function expandClassKerningToCodePairMap(
  kerningGroups: readonly KerningGroup[] | undefined,
  kerningClassPairs: readonly KerningClassPair[] | undefined
): Map<string, number> {
  const map = new Map<string, number>();
  if (!kerningGroups || !kerningClassPairs || kerningClassPairs.length === 0) {
    return map;
  }
  const groupById = new Map<string, KerningGroup>();
  for (const g of kerningGroups) {
    if (g && g.id) groupById.set(g.id, g);
  }
  for (const rule of kerningClassPairs) {
    if (!rule.enabled || !Number.isFinite(rule.amount) || Math.round(rule.amount) === 0) {
      continue;
    }
    const leftGroup = groupById.get(rule.leftGroupId);
    const rightGroup = groupById.get(rule.rightGroupId);
    if (!leftGroup || !rightGroup) continue;
    if (leftGroup.side !== 'left' || rightGroup.side !== 'right') continue;
    const roundedAmount = Math.round(rule.amount);
    for (const leftU of leftGroup.glyphUnicodes) {
      if (!Number.isInteger(leftU) || leftU <= 0) continue;
      for (const rightU of rightGroup.glyphUnicodes) {
        if (!Number.isInteger(rightU) || rightU <= 0) continue;
        map.set(codePairKey(leftU, rightU), roundedAmount);
      }
    }
  }
  return map;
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
 * Effective kerning by code pair:
 * 1. Class kerning rules (lowest precedence fallback)
 * 2. project.kerning explicit pairs (override class kerning)
 * 3. Enabled OpenType customKerningPairs (highest precedence when enabled)
 */
export function buildEffectiveKerningByCodePair(
  kerning: Record<string, number> | undefined,
  customKerningPairs: readonly CustomKerningPairLike[] | undefined,
  openTypeEnabled: boolean,
  kerningGroups?: readonly KerningGroup[],
  kerningClassPairs?: readonly KerningClassPair[]
): Map<string, number> {
  const map = expandClassKerningToCodePairMap(kerningGroups, kerningClassPairs);
  const explicitMap = kerningRecordToCodePairMap(kerning);
  for (const [cpKey, val] of explicitMap.entries()) {
    map.set(cpKey, val);
  }
  if (openTypeEnabled) {
    for (const pair of customKerningPairs || []) {
      if (!pair.enabled || !Number.isFinite(pair.amount)) continue;
      map.set(codePairKey(pair.firstUnicode, pair.secondUnicode), pair.amount);
    }
  }
  return map;
}

/**
 * Number of distinct active explicit kerning pairs, counting project.kerning and
 * enabled customKerningPairs once per code pair. A project.kerning key
 * that does not parse to two code points is counted once under a raw:
 * key, so it is never silently merged with a real pair.
 */
export function countDistinctKerningPairs(
  kerning: Record<string, number> | undefined,
  customKerningPairs: readonly CustomKerningPairLike[] | undefined,
  openTypeEnabled: boolean,
  kerningGroups?: readonly KerningGroup[],
  kerningClassPairs?: readonly KerningClassPair[]
): number {
  const seenPairs = new Set<string>();
  if (kerningGroups && kerningClassPairs) {
    for (const cpKey of expandClassKerningToCodePairMap(kerningGroups, kerningClassPairs).keys()) {
      seenPairs.add(cpKey);
    }
  }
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
 * Count how many enabled class kerning rules exist and how many concrete glyph pairs
 * they expand to across existing glyphs.
 */
export function countActiveClassKerningRules(
  kerningGroups: readonly KerningGroup[] | undefined,
  kerningClassPairs: readonly KerningClassPair[] | undefined
): { activeRules: number; expandedPairs: number } {
  const expanded = expandClassKerningToCodePairMap(kerningGroups, kerningClassPairs);
  const groupIds = new Set((kerningGroups || []).map((g) => g.id));
  const activeRules = (kerningClassPairs || []).filter(
    (r) =>
      r.enabled &&
      Number.isFinite(r.amount) &&
      Math.round(r.amount) !== 0 &&
      groupIds.has(r.leftGroupId) &&
      groupIds.has(r.rightGroupId)
  ).length;
  return { activeRules, expandedPairs: expanded.size };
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
