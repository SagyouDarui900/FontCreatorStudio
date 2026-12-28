/**
 * Kanji Radical Database (部首別漢字データベース v2.0)
 * The 214 Kangxi radicals, one entry per radical. Each entry's
 * kanjiList holds exactly the JIS level 1-4 kanji whose primary
 * (kRSUnicode) Kangxi radical is that radical — the same grouping the
 * character list tab uses — so the database, the character list tab
 * and the batch-insert targets agree. Data is loaded lazily from
 * kangxi214RadicalsData.json via loadKangxiRadicalDatabase().
 */

import {
  getKangxi214Radicals,
  isKangxi214RadicalsLoaded,
  loadKangxi214Radicals,
  KangxiRadicalFullEntry,
} from './kangxi214Radicals';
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

/** Live array populated once `loadKangxiRadicalDatabase()` (or `loadKangxi214Radicals()`) resolves. */
export const RADICAL_KANJI_DATABASE: RadicalEntry[] = [];

interface IndexedRadicalSearchItem {
  entry: RadicalEntry;
  normalizedMeta: string;
  kanjiSet: Set<string>;
  kanjiJoined: string;
}

let isDatabaseInitialized = false;
let loadDbPromise: Promise<RadicalEntry[]> | null = null;
let cachedSearchIndex: IndexedRadicalSearchItem[] | null = null;
let cachedKanjiToKangxiMap: Map<string, KangxiRadicalFullEntry[]> | null = null;
let cachedKangxiByCharMap: Map<string, KangxiRadicalFullEntry> | null = null;

function ensureDatabaseInitialized(): boolean {
  if (isDatabaseInitialized) return true;
  if (!isKangxi214RadicalsLoaded()) return false;
  const source = getKangxi214Radicals();
  RADICAL_KANJI_DATABASE.length = 0;
  for (const k of source) {
    RADICAL_KANJI_DATABASE.push({
      id: `kangxi_${k.number}`,
      char: k.displayChar || k.char,
      name: `${k.name} [#${k.number}]`,
      reading: k.reading,
      category: k.category,
      categoryName: k.categoryName,
      strokes: k.strokes,
      description: k.description,
      kanjiList: k.kanjiList || [],
    });
  }
  isDatabaseInitialized = true;
  return true;
}

export function isKangxiRadicalDatabaseLoaded(): boolean {
  return ensureDatabaseInitialized();
}

export function loadKangxiRadicalDatabase(): Promise<RadicalEntry[]> {
  if (ensureDatabaseInitialized()) {
    return Promise.resolve(RADICAL_KANJI_DATABASE);
  }
  if (!loadDbPromise) {
    loadDbPromise = loadKangxi214Radicals()
      .then(() => {
        ensureDatabaseInitialized();
        return RADICAL_KANJI_DATABASE;
      })
      .catch((err) => {
        loadDbPromise = null;
        throw err;
      });
  }
  return loadDbPromise;
}

export function getRadicalKanjiDatabase(): RadicalEntry[] {
  ensureDatabaseInitialized();
  return RADICAL_KANJI_DATABASE;
}

function getSearchIndex(): IndexedRadicalSearchItem[] {
  if (cachedSearchIndex) return cachedSearchIndex;
  if (!ensureDatabaseInitialized()) return [];
  cachedSearchIndex = RADICAL_KANJI_DATABASE.map((entry) => ({
    entry,
    normalizedMeta: toHiragana(
      `${entry.char}\n${entry.name}\n${entry.reading}\n${entry.description}`.toLowerCase()
    ),
    kanjiSet: new Set(entry.kanjiList),
    kanjiJoined: entry.kanjiList.join(''),
  }));
  return cachedSearchIndex;
}

function getKanjiToKangxiMap(): Map<string, KangxiRadicalFullEntry[]> | null {
  if (cachedKanjiToKangxiMap) return cachedKanjiToKangxiMap;
  if (!isKangxi214RadicalsLoaded()) return null;
  const map = new Map<string, KangxiRadicalFullEntry[]>();
  const add = (ch: string, item: KangxiRadicalFullEntry) => {
    if (!ch) return;
    let list = map.get(ch);
    if (!list) {
      list = [];
      map.set(ch, list);
    }
    if (!list.includes(item)) {
      list.push(item);
    }
  };
  for (const item of getKangxi214Radicals()) {
    add(item.char, item);
    if (item.altChars) {
      for (const alt of item.altChars) add(alt, item);
    }
    if (item.kanjiList) {
      for (const k of item.kanjiList) add(k, item);
    }
  }
  cachedKanjiToKangxiMap = map;
  return map;
}

/**
 * O(1) lookup for constituent Kangxi radicals suggested for a given character.
 */
export function getSuggestedKangxiRadicalsForChar(
  char: string | undefined | null,
  limit: number = 6
): KangxiRadicalFullEntry[] {
  if (!char) return [];
  const trimmed = char.trim();
  if (!trimmed) return [];
  const list = getKanjiToKangxiMap()?.get(trimmed);
  if (!list || list.length === 0) return [];
  return list.length > limit ? list.slice(0, limit) : list;
}

/**
 * O(1) lookup for a Kangxi radical entry matching a radical char or variant char.
 */
export function findKangxiRadicalByChar(char: string | undefined | null): KangxiRadicalFullEntry | undefined {
  if (!char || !isKangxi214RadicalsLoaded()) return undefined;
  if (!cachedKangxiByCharMap) {
    const map = new Map<string, KangxiRadicalFullEntry>();
    for (const item of getKangxi214Radicals()) {
      if (!map.has(item.char)) map.set(item.char, item);
      if (item.altChars) {
        for (const alt of item.altChars) {
          if (!map.has(alt)) map.set(alt, item);
        }
      }
    }
    cachedKangxiByCharMap = map;
  }
  return cachedKangxiByCharMap.get(char);
}

/**
 * Filter radical database by search query or category using a pre-normalized
 * search index so keystrokes avoid re-normalizing thousands of kanji strings.
 */
export function searchRadicalDatabase(query: string, category: string = 'all'): RadicalEntry[] {
  const index = getSearchIndex();
  if (index.length === 0) return [];
  const hasCategory = Boolean(category && category !== 'all');
  const trimmed = query ? query.trim() : '';

  if (!trimmed) {
    if (!hasCategory) return RADICAL_KANJI_DATABASE;
    if (category === 'kangxi') {
      return RADICAL_KANJI_DATABASE.filter((r) => r.id.startsWith('kangxi_'));
    }
    return RADICAL_KANJI_DATABASE.filter((r) => r.category === category);
  }

  const q = toHiragana(trimmed.toLowerCase());
  const isSingleChar = Array.from(trimmed).length === 1;
  const results: RadicalEntry[] = [];

  for (let i = 0; i < index.length; i++) {
    const item = index[i];
    const { entry } = item;
    if (hasCategory) {
      if (category === 'kangxi') {
        if (!entry.id.startsWith('kangxi_')) continue;
      } else if (entry.category !== category) {
        continue;
      }
    }
    if (
      item.normalizedMeta.includes(q) ||
      (isSingleChar ? item.kanjiSet.has(trimmed) : item.kanjiJoined.includes(trimmed))
    ) {
      results.push(entry);
    }
  }
  return results;
}
