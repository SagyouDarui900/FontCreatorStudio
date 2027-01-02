import { JOUYOU_KANJI_2136 } from '../../data/jisKanjiSets';
import { JINMEIYO_KANJI_864 } from '../../data/jinmeiyoKanji';
import { JIS_LEVEL_1_KANJI } from '../../data/jisLevel1';
import { JIS_LEVEL_2_KANJI } from '../../data/jisLevel2';
import {
  ELEMENTARY_GRADE_KANJI,
  KYOIKU_KANJI_1026,
  UNICODE_CATEGORIES,
  getCategoryCharList,
} from '../../data/unicodeTables';
import { matchesKanjiDictionaryQuery } from '../../data/kanjiDictionary';
import {
  JIS_AJ1_DUAL_VARIANTS,
  KYUJITAI_TO_SHINJITAI,
  SHINJITAI_TO_KYUJITAI,
  getRelatedVariantChars,
} from '../../data/kanjiVariants';
import { isGlyphCompleted } from '../../utils/glyphCompletion';
import { toHiragana } from '../../utils/kana';
import type { GlyphData } from '../../types/glyph';

/** Re-exported so existing importers keep working; defined in utils/kana.ts. */
export { toHiragana };

export interface CharacterListItem {
  char: string;
  code: number;
  name?: string;
  /** Reading cue (e.g. 'あ') for hentaigana cells that may render as tofu. */
  reading?: string;
  /** Source kanji (字母, e.g. '安') for hentaigana cells. */
  jibo?: string;
}

export type CharacterListSectionId = 'basic' | 'kanji' | 'extended';

export const CHARACTER_LIST_SECTIONS: {
  id: CharacterListSectionId;
  label: string;
}[] = [
  { id: 'basic', label: '基本' },
  { id: 'kanji', label: '漢字' },
  { id: 'extended', label: '拡張' },
];

export type CharacterListGroupId =
  | 'hiragana'
  | 'katakana'
  | 'alphabet'
  | 'fullwidth_alnum'
  | 'latin_extended'
  | 'ascii_symbols'
  | 'symbols'
  | 'symbols_2'
  | 'symbols_3'
  | 'symbols_4'
  | 'kyoiku'
  | 'grade1'
  | 'grade2'
  | 'grade3'
  | 'grade4'
  | 'grade5'
  | 'grade6'
  | 'joyo'
  | 'jinmeiyo'
  | 'jis_1'
  | 'jis_2'
  | 'jis_3'
  | 'jis_4'
  | 'radical'
  | 'halfwidth'
  | 'vertical_forms'
  | 'ligature_forms'
  | 'hentaigana'
  | 'compat_variants'
  | 'gaiji';

export const CHARACTER_LIST_GROUPS: {
  id: CharacterListGroupId;
  label: string;
  hint: string;
  section: CharacterListSectionId;
}[] = [
  // 基本
  { id: 'hiragana', label: 'ひらがな', hint: '86字', section: 'basic' },
  { id: 'katakana', label: 'カタカナ', hint: '90字', section: 'basic' },
  { id: 'alphabet', label: 'アルファベット', hint: 'A-Z a-z 0-9', section: 'basic' },
  { id: 'fullwidth_alnum', label: '全角英数字', hint: '62字', section: 'basic' },
  { id: 'latin_extended', label: '拡張ラテン', hint: '欧文アクセント 190字', section: 'basic' },
  { id: 'ascii_symbols', label: '半角記号', hint: '33字', section: 'basic' },
  { id: 'symbols', label: '記号1', hint: '和文約物・基本記号 85字', section: 'basic' },
  { id: 'symbols_2', label: '記号2', hint: '拡張約物・数学・矢印・単位・図形 506字', section: 'basic' },
  { id: 'symbols_3', label: '記号3', hint: '囲み文字・ローマ数字・ギリシャ・キリル 459字', section: 'basic' },
  { id: 'symbols_4', label: '記号4', hint: '罫線・ブロック・分数・上付き下付き 140字', section: 'basic' },
  // 漢字
  { id: 'kyoiku', label: '教育漢字', hint: '小1〜小6 1,026字', section: 'kanji' },
  { id: 'grade1', label: '小1', hint: '80字', section: 'kanji' },
  { id: 'grade2', label: '小2', hint: '160字', section: 'kanji' },
  { id: 'grade3', label: '小3', hint: '200字', section: 'kanji' },
  { id: 'grade4', label: '小4', hint: '202字', section: 'kanji' },
  { id: 'grade5', label: '小5', hint: '193字', section: 'kanji' },
  { id: 'grade6', label: '小6', hint: '191字', section: 'kanji' },
  { id: 'joyo', label: '漢字（常用）', hint: '2,136字', section: 'kanji' },
  { id: 'jinmeiyo', label: '人名用漢字', hint: '864字', section: 'kanji' },
  { id: 'jis_1', label: 'JIS第1水準', hint: '2,965字', section: 'kanji' },
  { id: 'jis_2', label: 'JIS第2水準', hint: '3,390字', section: 'kanji' },
  { id: 'jis_3', label: 'JIS第3水準', hint: '1,259字', section: 'kanji' },
  { id: 'jis_4', label: 'JIS第4水準', hint: '2,436字', section: 'kanji' },
  { id: 'radical', label: '漢字（部首別）', hint: 'JIS第1〜第4水準', section: 'kanji' },
  // 拡張
  { id: 'halfwidth', label: '半角カタカナ', hint: '63字', section: 'extended' },
  { id: 'vertical_forms', label: '縦書き用約物', hint: 'vert/vrt2 27字', section: 'extended' },
  { id: 'ligature_forms', label: '合字', hint: 'liga/dlig 6字', section: 'extended' },
  { id: 'hentaigana', label: '変体仮名', hint: '古典かな 290字', section: 'extended' },
  { id: 'compat_variants', label: '実務異体字', hint: '人名・互換漢字 141字', section: 'extended' },
  { id: 'gaiji', label: '外字', hint: '私用領域 64字', section: 'extended' },
];

function categoryChars(categoryId: string): CharacterListItem[] {
  const category = UNICODE_CATEGORIES.find((c) => c.id === categoryId);
  if (!category) return [];
  return getCategoryCharList(category).map(({ char, code, name }) => ({
    char,
    code,
    ...(name && !name.startsWith('U+') ? { name } : {}),
  }));
}

/**
 * Characters of one flat group, in display order. The radical group is
 * sectioned, so use getRadicalSections() for it instead; this returns its
 * flattened characters (with cross-section duplicates) for counting.
 */
export function getCharacterListChars(
  groupId: CharacterListGroupId
): CharacterListItem[] {
  switch (groupId) {
    case 'hiragana':
      return categoryChars('hiragana');
    case 'katakana':
      return categoryChars('katakana');
    case 'alphabet':
      return categoryChars('basic_latin_alnum');
    case 'fullwidth_alnum':
      return categoryChars('fullwidth_alnum');
    case 'latin_extended':
      return categoryChars('latin_extended');
    case 'ascii_symbols':
      return categoryChars('ascii_symbols');
    case 'symbols':
      return categoryChars('symbols');
    case 'symbols_2':
      return categoryChars('symbols_2');
    case 'symbols_3':
      return categoryChars('symbols_3');
    case 'symbols_4':
      return categoryChars('symbols_4');
    case 'kyoiku':
      return KYOIKU_KANJI_1026.map((char) => ({
        char,
        code: char.codePointAt(0) || 0,
      }));
    case 'grade1':
    case 'grade2':
    case 'grade3':
    case 'grade4':
    case 'grade5':
    case 'grade6':
      return ELEMENTARY_GRADE_KANJI[groupId].map((char) => ({
        char,
        code: char.codePointAt(0) || 0,
      }));
    case 'joyo':
      return JOUYOU_KANJI_2136.map((char) => ({
        char,
        code: char.codePointAt(0) || 0,
      }));
    case 'jinmeiyo':
      return JINMEIYO_KANJI_864.map((char) => ({
        char,
        code: char.codePointAt(0) || 0,
      }));
    case 'jis_1':
      return JIS_LEVEL_1_KANJI.map((char) => ({
        char,
        code: char.codePointAt(0) || 0,
      }));
    case 'jis_2':
      return JIS_LEVEL_2_KANJI.map((char) => ({
        char,
        code: char.codePointAt(0) || 0,
      }));
    case 'jis_3':
      return cachedJis3Items ?? [];
    case 'jis_4':
      return cachedJis4Items ?? [];
    case 'halfwidth':
      return categoryChars('halfwidth');
    case 'vertical_forms':
      return categoryChars('vertical_forms');
    case 'ligature_forms':
      return categoryChars('ligature_forms');
    case 'hentaigana':
      return cachedHentaiganaItems ?? [];
    case 'compat_variants':
      return categoryChars('compat_variants');
    case 'gaiji':
      return categoryChars('gaiji');
    case 'radical':
      return getRadicalSections().flatMap((section) => section.chars);
  }
}

export interface RadicalSection {
  id: string;
  char: string;
  /** Variant form shown in section headers, e.g. '氵' for the 水部. */
  displayChar: string;
  /** Other variant forms of the radical, e.g. ['氵', '氺']. */
  altChars?: string[];
  name: string;
  reading: string;
  strokes: number;
  chars: CharacterListItem[];
}

let cachedRadicalSections: RadicalSection[] | null = null;
let radicalSectionsPromise: Promise<RadicalSection[]> | null = null;
let cachedHentaiganaItems: CharacterListItem[] | null = null;
let hentaiganaPromise: Promise<CharacterListItem[]> | null = null;
let cachedJis3Items: CharacterListItem[] | null = null;
let jis3Promise: Promise<CharacterListItem[]> | null = null;
let cachedJis4Items: CharacterListItem[] | null = null;
let jis4Promise: Promise<CharacterListItem[]> | null = null;

export function loadJisLevel3Chars(): Promise<CharacterListItem[]> {
  if (cachedJis3Items) return Promise.resolve(cachedJis3Items);
  if (!jis3Promise) {
    jis3Promise = import('../../data/jisLevel3')
      .then(({ JIS_LEVEL_3_KANJI }) => {
        cachedJis3Items = JIS_LEVEL_3_KANJI.map((char) => ({
          char,
          code: char.codePointAt(0) || 0,
        }));
        return cachedJis3Items;
      })
      .catch((err) => {
        jis3Promise = null;
        throw err;
      });
  }
  return jis3Promise;
}

export function loadJisLevel4Chars(): Promise<CharacterListItem[]> {
  if (cachedJis4Items) return Promise.resolve(cachedJis4Items);
  if (!jis4Promise) {
    jis4Promise = import('../../data/jisLevel4')
      .then(({ JIS_LEVEL_4_KANJI }) => {
        cachedJis4Items = JIS_LEVEL_4_KANJI.map((char) => ({
          char,
          code: char.codePointAt(0) || 0,
        }));
        return cachedJis4Items;
      })
      .catch((err) => {
        jis4Promise = null;
        throw err;
      });
  }
  return jis4Promise;
}

/**
 * Lazily load and cache the hentaigana list so heavy BMP-out metadata stays
 * out of the initial character-list chunk until the tab is opened.
 */
export function loadHentaiganaChars(): Promise<CharacterListItem[]> {
  if (cachedHentaiganaItems) return Promise.resolve(cachedHentaiganaItems);
  if (!hentaiganaPromise) {
    hentaiganaPromise = import('../../data/hentaigana')
      .then(({ HENTAIGANA_LIST }) => {
        cachedHentaiganaItems = HENTAIGANA_LIST.map(({ char, code, name, reading, jibo }) => ({
          char,
          code,
          name,
          reading,
          jibo,
        }));
        return cachedHentaiganaItems;
      })
      .catch((err) => {
        hentaiganaPromise = null;
        throw err;
      });
  }
  return hentaiganaPromise;
}

/**
 * Lazily load, build, and module-cache the 214 Kangxi radical sections
 * (dynamically importing kanjiKangxiRadicals + JIS level 3/4).
 */
export function loadRadicalSections(): Promise<RadicalSection[]> {
  if (cachedRadicalSections) return Promise.resolve(cachedRadicalSections);
  if (!radicalSectionsPromise) {
    radicalSectionsPromise = Promise.all([
      import('../../data/kangxi214Radicals'),
      import('../../data/kanjiKangxiRadicals'),
      import('../../data/jisLevel3'),
      import('../../data/jisLevel4'),
    ])
      .then(async ([
        { loadKangxi214Radicals },
        { loadKanjiKangxiRadicals },
        { JIS_LEVEL_3_KANJI },
        { JIS_LEVEL_4_KANJI },
      ]) => {
        const [kangxi214, kanjiRadicalMap] = await Promise.all([
          loadKangxi214Radicals(),
          loadKanjiKangxiRadicals(),
        ]);
        const byRadical = new Map<number, CharacterListItem[]>();
        const seenCodes = new Set<number>();
        for (const char of [
          ...JIS_LEVEL_1_KANJI,
          ...JIS_LEVEL_2_KANJI,
          ...JIS_LEVEL_3_KANJI,
          ...JIS_LEVEL_4_KANJI,
        ]) {
          const code = char.codePointAt(0);
          const radical = kanjiRadicalMap[char];
          if (!code || radical === undefined) continue;
          if (seenCodes.has(code)) continue;
          seenCodes.add(code);
          const list = byRadical.get(radical);
          if (list) {
            list.push({ char, code });
          } else {
            byRadical.set(radical, [{ char, code }]);
          }
        }
        const sections: RadicalSection[] = [];
        for (const entry of kangxi214) {
          const chars = byRadical.get(entry.number);
          if (!chars || chars.length === 0) continue;
          sections.push({
            id: `kangxi_${entry.number}`,
            char: entry.char,
            displayChar: entry.displayChar,
            altChars: entry.altChars,
            name: entry.name,
            reading: entry.reading,
            strokes: entry.strokes,
            chars,
          });
        }
        cachedRadicalSections = sections;
        return sections;
      })
      .catch((err) => {
        radicalSectionsPromise = null;
        throw err;
      });
  }
  return radicalSectionsPromise;
}

/**
 * Returns the cached Kangxi radical sections (call loadRadicalSections() first
 * to populate the cache lazily). Returns an empty array while unloaded.
 */
export function getRadicalSections(): RadicalSection[] {
  return cachedRadicalSections ?? [];
}

/**
 * A glyph counts as written when it has at least one contour or at least
 * one filled pixel cell. This is the same definition as
 * isGlyphCompleted (see src/utils/glyphCompletion.ts), which the creation
 * grid and the JIS progress use, so a pixel-only glyph counts as written
 * in the character list tab too.
 */
export function isGlyphWritten(glyph: GlyphData | undefined | null): boolean {
  return isGlyphCompleted(glyph);
}

export function countWritten(
  chars: CharacterListItem[],
  glyphs: Record<number, GlyphData> | undefined
): number {
  if (!glyphs) return 0;
  let count = 0;
  for (const item of chars) {
    if (isGlyphWritten(glyphs[item.code])) count++;
  }
  return count;
}

/** Deduplicated characters, used for progress totals in the radical view. */
export function uniqueChars(chars: CharacterListItem[]): CharacterListItem[] {
  const seen = new Set<number>();
  const result: CharacterListItem[] = [];
  for (const item of chars) {
    if (seen.has(item.code)) continue;
    seen.add(item.code);
    result.push(item);
  }
  return result;
}

/**
 * Normalize a search query the same way the creation grid does:
 * trim and lowercase. An empty result means "no search".
 */
export function normalizeCharacterSearchQuery(query: string): string {
  return query.trim().toLowerCase();
}

/**
 * Character names from getCategoryCharList, keyed by code point. Built
 * lazily once, so name search does not rebuild the category lists on
 * every keystroke. A code point can have more than one name when it
 * appears in several categories.
 */
let characterNamesByCode: Map<number, string[]> | null = null;

function getCharacterNames(code: number): string[] {
  if (!characterNamesByCode) {
    characterNamesByCode = new Map<number, string[]>();
    for (const category of UNICODE_CATEGORIES) {
      for (const item of getCategoryCharList(category)) {
        if (!item.name) continue;
        const names = characterNamesByCode.get(item.code) ?? [];
        if (!names.includes(item.name)) names.push(item.name);
        characterNamesByCode.set(item.code, names);
      }
    }
  }
  return characterNamesByCode.get(code) ?? [];
}

/**
 * Does one list character match a normalized search query?
 * Matches character itself, hex Unicode, character name, kanji On/Kun readings
 * (when kanjiDictionary is loaded), stroke count (`13画`), variant keywords
 * (`旧字体`, `新字体`, `JIS2004`, `異体:X`), and whitespace aliases.
 */
export function matchesCharacterListItem(
  item: CharacterListItem,
  normalizedQuery: string
): boolean {
  if (!normalizedQuery) return true;
  const query = normalizedQuery;
  const hex = item.code.toString(16).toLowerCase();
  const hexPadded = hex.padStart(4, '0');
  const queryHira = toHiragana(query);
  if (
    item.char.toLowerCase().includes(query) ||
    hex.includes(query) ||
    hexPadded.includes(query) ||
    `u+${hex}`.includes(query) ||
    `u+${hexPadded}`.includes(query) ||
    `0x${hex}`.includes(query) ||
    `0x${hexPadded}`.includes(query) ||
    Boolean(item.reading && toHiragana(item.reading.toLowerCase()).includes(queryHira)) ||
    Boolean(item.jibo && item.jibo.toLowerCase().includes(query)) ||
    getCharacterNames(item.code).some((name) =>
      name.toLowerCase().includes(query)
    ) ||
    (query === '全角' &&
      (item.code === 0x3000 || (item.code >= 0xff01 && item.code <= 0xff5e))) ||
    (query === '空白' && (item.code === 0x3000 || item.code === 0x0020 || item.code === 0x00a0 || item.code === 0x2002 || item.code === 0x2003)) ||
    (query === 'スペース' && (item.code === 0x3000 || item.code === 0x0020 || item.code === 0x00a0 || item.code === 0x2002 || item.code === 0x2003))
  ) {
    return true;
  }

  if (item.code >= 0x3400) {
    if (matchesKanjiDictionaryQuery(item.char, query)) return true;
    if ((query === '旧字' || query === '旧字体') && Boolean(KYUJITAI_TO_SHINJITAI[item.char])) {
      return true;
    }
    if ((query === '新字' || query === '新字体') && Boolean(SHINJITAI_TO_KYUJITAI[item.char])) {
      return true;
    }
    if ((query === 'jis90' || query === 'jis2004' || query === 'ivs') && Boolean(JIS_AJ1_DUAL_VARIANTS[item.char])) {
      return true;
    }
    if (query.startsWith('異体:') || query.startsWith('異体：')) {
      const target = query.slice(3).trim();
      if (target && (item.char === target || getRelatedVariantChars(item.char).includes(target))) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Filter a flat character list by a raw (unnormalized) query.
 * An empty query returns the list unchanged.
 */
export function filterCharacterListChars(
  chars: CharacterListItem[],
  query: string
): CharacterListItem[] {
  const normalized = normalizeCharacterSearchQuery(query);
  if (!normalized) return chars;
  return chars.filter((item) => matchesCharacterListItem(item, normalized));
}

/**
 * Does a radical section match a normalized query by the radical itself:
 * the radical character, its variant form (displayChar / altChars), its
 * name, or its reading. Name and reading are compared hiragana-normalized,
 * so 'すい' finds the reading 'スイ' and 'さんずい' finds the name
 * 'みず・さんずい・したみず (水部)'.
 */
export function matchesRadicalSection(
  section: RadicalSection,
  normalizedQuery: string
): boolean {
  if (!normalizedQuery) return true;
  const query = toHiragana(normalizedQuery);
  const haystacks = [
    section.char,
    section.displayChar,
    ...(section.altChars ?? []),
    section.name,
    section.reading,
  ];
  return haystacks.some((text) =>
    toHiragana(text.toLowerCase()).includes(query)
  );
}

/**
 * Filter radical sections by a raw query. A section whose radical itself
 * matches keeps all its kanji; otherwise only the kanji matching the
 * query are kept, and sections with no matching kanji are dropped.
 */
export function filterRadicalSections(
  sections: RadicalSection[],
  query: string
): RadicalSection[] {
  const normalized = normalizeCharacterSearchQuery(query);
  if (!normalized) return sections;
  const result: RadicalSection[] = [];
  for (const section of sections) {
    if (matchesRadicalSection(section, normalized)) {
      result.push(section);
      continue;
    }
    const chars = section.chars.filter((item) =>
      matchesCharacterListItem(item, normalized)
    );
    if (chars.length > 0) {
      result.push({ ...section, chars });
    }
  }
  return result;
}
