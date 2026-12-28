import type { RadicalPlacement } from '../types';

export type IdsOperator =
  | '⿰'
  | '⿱'
  | '⿲'
  | '⿳'
  | '⿴'
  | '⿵'
  | '⿶'
  | '⿷'
  | '⿸'
  | '⿹'
  | '⿺'
  | '⿻';

export type IdsNode =
  | { kind: 'leaf'; char: string }
  | { kind: 'op'; op: IdsOperator; children: IdsNode[] };

export interface IdsComponentOccurrence {
  component: string;
  placement: RadicalPlacement;
}

export interface IdsKanjiSearchHit {
  char: string;
  ids: string;
  placement: RadicalPlacement;
}

const BINARY_IDC = new Set<string>(['⿰', '⿱', '⿴', '⿵', '⿶', '⿷', '⿸', '⿹', '⿺', '⿻']);
const TERNARY_IDC = new Set<string>(['⿲', '⿳']);

/**
 * Common Kangxi <-> positional radical variant equivalences so searching
 * either `水` or `氵` (or `人`/`亻`, `手`/`扌`, `艸`/`艹`, `辵`/`辶`) finds
 * structurally decomposed JIS kanji accurately.
 */
const RADICAL_VARIANT_GROUPS: readonly (readonly string[])[] = [
  ['人', '亻'],
  ['刀', '刂', '⺈'],
  ['力', '力'],
  ['水', '氵', '氺'],
  ['火', '灬'],
  ['心', '忄', '⺗'],
  ['手', '扌', '龵'],
  ['犬', '犭'],
  ['牛', '牜', '⺧'],
  ['示', '礻'],
  ['衣', '衤'],
  ['糸', '糹'],
  ['言', '訁'],
  ['金', '釒'],
  ['食', '飠', '𩙿'],
  ['艸', '艹', '⺾', '⺿', '⻀'],
  ['辵', '辶', '⻌', '⻍'],
  ['邑', '阝', '阜', '⻏', '⻖'],
  ['玉', '王', '⺩'],
  ['竹', '⺮'],
  ['肉', '⺼', '月'],
  ['網', '网', '罒', '⺲'],
  ['老', '耂'],
  ['羊', '⺶', '⺷'],
  ['虎', '虍'],
  ['疋', '⺪'],
  ['足', '⻊'],
  ['風', '𠘨'],
  ['麥', '麦'],
  ['龜', '亀'],
  ['黑', '黒'],
  ['戶', '戸', '户'],
  ['母', '毋', '⺟'],
  ['民', '氏'],
  ['殳', '几'],
  ['爿', '丬'],
  ['牙', '𤘨'],
  ['瓜', '𤓰'],
  ['青', '靑'],
  ['長', '镸'],
  ['齊', '斉'],
  ['齒', '歯'],
  ['龍', '竜'],
];

const VARIANT_EXPANSION_MAP: Map<string, string[]> = (() => {
  const map = new Map<string, string[]>();
  for (const group of RADICAL_VARIANT_GROUPS) {
    const uniq = [...new Set(group)];
    for (const ch of uniq) {
      const prev = map.get(ch);
      if (prev) {
        map.set(ch, [...new Set([...prev, ...uniq])]);
      } else {
        map.set(ch, uniq);
      }
    }
  }
  return map;
})();

let idsData: Record<string, string> | null = null;
let idsLoadPromise: Promise<void> | null = null;
let componentReverseIndex: Map<string, IdsKanjiSearchHit[]> | null = null;

/**
 * Lazily loads the CJKVI IDS structural decomposition database for all 10,050 JIS kanji.
 */
export function loadKanjiIdsDatabase(): Promise<void> {
  if (idsData) return Promise.resolve();
  if (!idsLoadPromise) {
    idsLoadPromise = import('./kanjiIdsData.json')
      .then((mod) => {
        idsData = mod.default as unknown as Record<string, string>;
      })
      .catch((err) => {
        idsLoadPromise = null;
        throw err;
      });
  }
  return idsLoadPromise;
}

export function isKanjiIdsLoaded(): boolean {
  return idsData !== null;
}

export function getKanjiIds(char: string): string | undefined {
  if (!idsData || !char) return undefined;
  return idsData[char];
}

/**
 * Parse a prefix-notation IDS string (e.g. `⿰亻木` or `⿱艹⿰氵毎`) into a structural tree.
 */
export function parseIdsTree(ids: string): IdsNode | null {
  const glyphs = Array.from(ids.trim());
  if (glyphs.length === 0) return null;

  let cursor = 0;
  const parseNode = (): IdsNode | null => {
    if (cursor >= glyphs.length) return null;
    const ch = glyphs[cursor++];
    if (BINARY_IDC.has(ch) || TERNARY_IDC.has(ch)) {
      const arity = TERNARY_IDC.has(ch) ? 3 : 2;
      const children: IdsNode[] = [];
      for (let i = 0; i < arity; i++) {
        const child = parseNode();
        if (child) children.push(child);
      }
      return { kind: 'op', op: ch as IdsOperator, children };
    }
    return { kind: 'leaf', char: ch };
  };

  return parseNode();
}

function slotToPlacement(op: IdsOperator, childIndex: number, arity: number): RadicalPlacement {
  switch (op) {
    case '⿰':
      return childIndex === 0 ? 'hen' : 'tsukuri';
    case '⿲':
      if (childIndex === 0) return 'hen';
      if (childIndex === arity - 1) return 'tsukuri';
      return 'center_small';
    case '⿱':
      return childIndex === 0 ? 'kanmuri' : 'ashi';
    case '⿳':
      if (childIndex === 0) return 'kanmuri';
      if (childIndex === arity - 1) return 'ashi';
      return 'center_small';
    case '⿸':
    case '⿹':
      return childIndex === 0 ? 'tare' : 'center_small';
    case '⿺':
      return childIndex === 0 ? 'nyo' : 'center_small';
    case '⿴':
    case '⿵':
    case '⿶':
    case '⿷':
      return childIndex === 0 ? 'kamae' : 'center_small';
    case '⿻':
    default:
      return 'center_small';
  }
}

/**
 * Extract components and their inferred geometric placement within a kanji's IDS tree.
 */
export function extractIdsComponents(ids: string): IdsComponentOccurrence[] {
  const tree = parseIdsTree(ids);
  if (!tree) return [];

  const results: IdsComponentOccurrence[] = [];
  const walk = (node: IdsNode, inheritedPlacement: RadicalPlacement | null) => {
    if (node.kind === 'leaf') {
      results.push({
        component: node.char,
        placement: inheritedPlacement ?? 'original',
      });
      return;
    }
    const arity = node.children.length;
    node.children.forEach((child, idx) => {
      const slotPlacement = slotToPlacement(node.op, idx, arity);
      // Top-level IDC slot is the strongest signal for kanji macro structure;
      // nested parts keep the outer zone if inside a sub-assembly (except center_small).
      const effectivePlacement =
        inheritedPlacement && inheritedPlacement !== 'center_small'
          ? inheritedPlacement
          : slotPlacement;
      walk(child, effectivePlacement);
    });
  };

  walk(tree, null);
  return results;
}

function getReverseIndex(): Map<string, IdsKanjiSearchHit[]> {
  if (componentReverseIndex) return componentReverseIndex;
  const index = new Map<string, IdsKanjiSearchHit[]>();
  if (!idsData) return index;

  for (const [kanji, ids] of Object.entries(idsData)) {
    const components = extractIdsComponents(ids);
    const seenForKanji = new Set<string>();
    for (const occ of components) {
      if (seenForKanji.has(occ.component)) continue;
      seenForKanji.add(occ.component);
      let list = index.get(occ.component);
      if (!list) {
        list = [];
        index.set(occ.component, list);
      }
      list.push({ char: kanji, ids, placement: occ.placement });
    }
  }
  componentReverseIndex = index;
  return index;
}

/**
 * Expand a radical/component character to its common positional variants (e.g. `水` -> `['水','氵','氺']`).
 */
export function getComponentVariantChars(componentChar: string): string[] {
  const trimmed = componentChar.trim();
  if (!trimmed) return [];
  return VARIANT_EXPANSION_MAP.get(trimmed) ?? [trimmed];
}

/**
 * Find all JIS Level 1-4 kanji whose IDS decomposition contains `componentChar`
 * (or its positional radical variant), along with inferred placement (`hen`/`tsukuri`/`kanmuri`...).
 * Requires `loadKanjiIdsDatabase()` to have resolved first.
 */
export function findKanjiByIdsComponent(
  componentChar: string,
  options?: {
    placementFilter?: RadicalPlacement;
    includeVariants?: boolean;
    limit?: number;
  }
): IdsKanjiSearchHit[] {
  if (!idsData) return [];
  const trimmed = componentChar.trim();
  if (!trimmed) return [];

  const index = getReverseIndex();
  const keys =
    options?.includeVariants === false ? [trimmed] : getComponentVariantChars(trimmed);

  const seenKanji = new Set<string>();
  const hits: IdsKanjiSearchHit[] = [];
  const limit = options?.limit ?? Number.POSITIVE_INFINITY;

  for (const key of keys) {
    const bucket = index.get(key);
    if (!bucket) continue;
    for (const hit of bucket) {
      if (seenKanji.has(hit.char)) continue;
      if (options?.placementFilter && hit.placement !== options.placementFilter) continue;
      seenKanji.add(hit.char);
      hits.push(hit);
      if (hits.length >= limit) return hits;
    }
  }
  return hits;
}

/**
 * Infer placement (`hen`, `tsukuri`, `kanmuri`, `ashi`, `tare`, `nyo`, `kamae`) of `componentChar` inside `kanjiChar`.
 */
export function inferKanjiComponentPlacement(
  kanjiChar: string,
  componentChar: string
): RadicalPlacement | null {
  const ids = getKanjiIds(kanjiChar);
  if (!ids) return null;
  const variants = new Set(getComponentVariantChars(componentChar));
  const components = extractIdsComponents(ids);
  for (const occ of components) {
    if (variants.has(occ.component)) return occ.placement;
  }
  return null;
}

/**
 * Infer dominant placement across a list of kanji for a given component/radical.
 */
export function inferDominantPlacementForKanjiList(
  kanjiList: readonly string[],
  componentChar: string
): RadicalPlacement | null {
  if (!idsData || !componentChar || kanjiList.length === 0) return null;
  const counts = new Map<RadicalPlacement, number>();
  const sample = kanjiList.slice(0, 120);
  for (const k of sample) {
    const p = inferKanjiComponentPlacement(k, componentChar);
    if (p && p !== 'original') {
      counts.set(p, (counts.get(p) ?? 0) + 1);
    }
  }
  let best: RadicalPlacement | null = null;
  let bestCount = 0;
  for (const [p, count] of counts.entries()) {
    if (count > bestCount) {
      best = p;
      bestCount = count;
    }
  }
  return best;
}
