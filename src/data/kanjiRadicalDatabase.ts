/**
 * Kanji Radical Database (部首別漢字データベース v2.0)
 * The 214 Kangxi radicals, one entry per radical. Each entry's
 * kanjiList holds exactly the JIS level 1-4 kanji whose primary
 * (kRSUnicode) Kangxi radical is that radical — the same grouping the
 * character list tab uses — so the database, the character list tab
 * and the batch-insert targets agree. The lists are generated from
 * src/data/kangxi214Radicals.ts; see
 * scripts/generate-kangxi-kanji-lists.ts for regeneration.
 */

import { KANGXI_214_RADICALS } from './kangxi214Radicals';
import { toHiragana } from '../utils/kana';

export interface RadicalEntry {
  id: string;
  char: string;
  name: string;
  reading: string;
  category: 'hen' | 'tsukuri' | 'kanmuri' | 'ashi' | 'tare' | 'nyo' | 'kamae' | 'basic';
  categoryName: string;
  strokes: number;
  description: string;
  /** JIS level 1-4 kanji whose primary Kangxi radical is this radical. */
  kanjiList: string[];
}

export const KANJI_RADICAL_CATEGORIES: { id: string; label: string; description: string }[] = [
  { id: 'all', label: 'すべて', description: '全部首・JIS第1〜第4水準 (康煕214部首完全対応)' },
  { id: 'kangxi', label: '康煕214部首', description: '康煕字典 全214部首 (1画〜17画)' },
  { id: 'hen', label: '偏 (へん)', description: '左側に位置する部首 (にんべん・さんずい・きへん 等)' },
  { id: 'tsukuri', label: '旁 (つくり)', description: '右側に位置する部首 (りっとう・のぶん・おおがい 等)' },
  { id: 'kanmuri', label: '冠 (かんむり)', description: '上部に位置する部首 (くさかんむり・うかんむり・たけかんむり 等)' },
  { id: 'ashi', label: '脚 (あし)', description: '下部に位置する部首 (れっか・ひとあし・したごころ 等)' },
  { id: 'tare', label: '垂 (たれ)', description: '上から左下を囲む部首 (まだれ・やまいだれ・がんだれ 等)' },
  { id: 'nyo', label: '繞 (にょう)', description: '左から下を囲む部首 (しんにょう・えんにょう・そうにょう 等)' },
  { id: 'kamae', label: '構 (かまえ)', description: '四方または三方を囲む部首 (くにがまえ・もんがまえ・行がまえ 等)' },
  { id: 'basic', label: '筆画・基本', description: '基本ストローク・点・払い・幾何学要素' },
];

const kangxi214Entries: RadicalEntry[] = KANGXI_214_RADICALS.map((k) => ({
  id: `kangxi_${k.number}`,
  char: k.displayChar || k.char,
  name: `${k.name} [#${k.number}]`,
  reading: k.reading,
  category: k.category,
  categoryName: k.categoryName,
  strokes: k.strokes,
  description: k.description,
  kanjiList: k.kanjiList || [],
}));

/** One entry per Kangxi radical (214 entries). */
export const RADICAL_KANJI_DATABASE: RadicalEntry[] = kangxi214Entries;

/**
 * Quick lookup helper to find radical entry by char or id
 */
export function getRadicalEntry(charOrId: string): RadicalEntry | undefined {
  if (!charOrId) return undefined;
  return RADICAL_KANJI_DATABASE.find(
    (r) => r.id === charOrId || r.char === charOrId || r.name.includes(charOrId)
  );
}

/**
 * Find all radical entries that contain a specific Kanji character
 */
export function getRadicalsForKanji(kanjiChar: string): RadicalEntry[] {
  if (!kanjiChar || kanjiChar.trim().length === 0) return [];
  const char = kanjiChar.trim()[0];
  return RADICAL_KANJI_DATABASE.filter((r) => r.kanjiList.includes(char) || r.char === char);
}

/**
 * Get all radical entries belonging to a category
 */
export function getRadicalsByCategory(category: string): RadicalEntry[] {
  if (!category || category === 'all') return RADICAL_KANJI_DATABASE;
  if (category === 'kangxi') {
    return RADICAL_KANJI_DATABASE.filter((r) => r.id.startsWith('kangxi_'));
  }
  return RADICAL_KANJI_DATABASE.filter((r) => r.category === category);
}

/**
 * Filter radical database by search query or category. The query and
 * the radical name, reading and description are compared after
 * hiragana normalization, the same comparison the character list tab
 * and the Kangxi tab use, so a hiragana query such as 'すい' finds the
 * katakana reading 'スイ' (M28).
 */
export function searchRadicalDatabase(query: string, category: string = 'all'): RadicalEntry[] {
  let list = RADICAL_KANJI_DATABASE;
  if (category && category !== 'all') {
    if (category === 'kangxi') {
      list = list.filter((r) => r.id.startsWith('kangxi_'));
    } else {
      list = list.filter((r) => r.category === category);
    }
  }
  if (!query || query.trim() === '') {
    return list;
  }
  const q = toHiragana(query.trim().toLowerCase());
  return list.filter(
    (r) =>
      toHiragana(r.char.toLowerCase()).includes(q) ||
      toHiragana(r.name.toLowerCase()).includes(q) ||
      toHiragana(r.reading.toLowerCase()).includes(q) ||
      toHiragana(r.description.toLowerCase()).includes(q) ||
      r.kanjiList.some((k) => toHiragana(k.toLowerCase()).includes(q))
  );
}

/**
 * Return an array of all unique Kanji characters present in the radical database
 */
export function getAllDatabaseKanji(): string[] {
  const set = new Set<string>();
  for (const entry of RADICAL_KANJI_DATABASE) {
    for (const k of entry.kanjiList) {
      set.add(k);
    }
  }
  return Array.from(set);
}
