import { GlyphData, GlyphColorLabel, GlyphStatus } from '../../types';
import { UNICODE_CATEGORIES, getCategoryCharList } from '../../data/unicodeTables';
import { resolveGlyphStatusForFilter } from '../../utils/glyphStatus';
import { isKanjiDictionaryLoaded, matchesKanjiDictionaryQuery } from '../../data/kanjiDictionary';
import {
  JIS_AJ1_DUAL_VARIANTS,
  KYUJITAI_TO_SHINJITAI,
  SHINJITAI_TO_KYUJITAI,
  getRelatedVariantChars,
} from '../../data/kanjiVariants';

const CATEGORY_COUNT_MAP: Record<string, number> = (() => {
  const map: Record<string, number> = {};
  for (const cat of UNICODE_CATEGORIES) {
    map[cat.id] = getCategoryCharList(cat).length;
  }
  return map;
})();

export const EMPTY_CATEGORY_ITEMS: Array<{ char: string; code: number; name: string }> = [];
export const JA_COLLATOR = new Intl.Collator('ja');
export const HEX_QUERY_PATTERN = /^[0-9a-fx+]+$/i;

export const formatCategoryCount = (id: string): string =>
  `${(CATEGORY_COUNT_MAP[id] ?? 0).toLocaleString()}字`;

/**
 * Category groups for the creation grid sidebar, as pure data so the
 * ligature category (and every other category) can be tested without
 * rendering the hook.
 */
export function buildCategoryGroups(modifiedCount: number) {
  return [
    {
      groupName: '作成状況',
      items: [
        { id: 'modified', name: '作成済み文字', count: `${modifiedCount.toLocaleString()}字` },
      ],
    },
    {
      groupName: 'かな',
      items: [
        { id: 'hiragana', name: 'ひらがな', count: formatCategoryCount('hiragana') },
        { id: 'katakana', name: 'カタカナ', count: formatCategoryCount('katakana') },
        { id: 'hentaigana', name: '変体仮名', count: formatCategoryCount('hentaigana') },
      ],
    },
    {
      groupName: '英数・記号',
      items: [
        { id: 'basic_latin_alnum', name: '半角英数', count: formatCategoryCount('basic_latin_alnum') },
        { id: 'ascii_symbols', name: '半角記号', count: formatCategoryCount('ascii_symbols') },
        { id: 'fullwidth_alnum', name: '全角英数', count: formatCategoryCount('fullwidth_alnum') },
        { id: 'latin_extended', name: '拡張ラテン (欧文アクセント)', count: formatCategoryCount('latin_extended') },
        { id: 'symbols', name: '記号1：和文約物・全角記号', count: formatCategoryCount('symbols') },
        { id: 'symbols_2', name: '記号2：拡張約物・数学・矢印・単位', count: formatCategoryCount('symbols_2') },
        { id: 'symbols_3', name: '記号3：囲み・ローマ・ギリシャ・キリル', count: formatCategoryCount('symbols_3') },
        { id: 'symbols_4', name: '記号4：罫線・ブロック・分数・上下付き', count: formatCategoryCount('symbols_4') },
        { id: 'vertical_forms', name: '縦書き約物・記号', count: formatCategoryCount('vertical_forms') },
        { id: 'ligature_forms', name: '合字・リガチャー', count: formatCategoryCount('ligature_forms') },
      ],
    },
    {
      groupName: '小学校配当漢字 (教育漢字)',
      items: [
        { id: 'kyoiku', name: '教育漢字 (小1〜小6 全字)', count: formatCategoryCount('kyoiku') },
        { id: 'grade1', name: '小学1年漢字', count: formatCategoryCount('grade1') },
        { id: 'grade2', name: '小学2年漢字', count: formatCategoryCount('grade2') },
        { id: 'grade3', name: '小学3年漢字', count: formatCategoryCount('grade3') },
        { id: 'grade4', name: '小学4年漢字', count: formatCategoryCount('grade4') },
        { id: 'grade5', name: '小学5年漢字', count: formatCategoryCount('grade5') },
        { id: 'grade6', name: '小学6年漢字', count: formatCategoryCount('grade6') },
      ],
    },
    {
      groupName: '常用・JIS水準漢字',
      items: [
        { id: 'jouyou', name: '常用漢字', count: formatCategoryCount('jouyou') },
        { id: 'jinmeiyo', name: '人名用漢字', count: formatCategoryCount('jinmeiyo') },
        { id: 'jis_1', name: 'JIS第1水準漢字', count: formatCategoryCount('jis_1') },
        { id: 'jis_2', name: 'JIS第2水準漢字', count: formatCategoryCount('jis_2') },
        { id: 'jis_3', name: 'JIS第3水準漢字', count: formatCategoryCount('jis_3') },
        { id: 'jis_4', name: 'JIS第4水準漢字', count: formatCategoryCount('jis_4') },
        { id: 'compat_variants', name: '実務異体字・CJK互換漢字', count: formatCategoryCount('compat_variants') },
      ],
    },
    {
      groupName: 'その他',
      items: [
        { id: 'halfwidth', name: '半角カタカナ', count: formatCategoryCount('halfwidth') },
        { id: 'gaiji', name: '外字 (私用領域)', count: formatCategoryCount('gaiji') },
      ],
    },
  ];
}

/** Quick category tabs shown above the creation grid. */
export function buildQuickCategoryTabs(modifiedCount: number) {
  return [
    { id: 'modified', label: `作成済 (${modifiedCount})` },
    { id: 'hiragana', label: 'ひらがな' },
    { id: 'katakana', label: 'カタカナ' },
    { id: 'hentaigana', label: '変体仮名' },
    { id: 'basic_latin_alnum', label: '半角英数' },
    { id: 'latin_extended', label: '拡張ラテン' },
    { id: 'symbols', label: '記号1' },
    { id: 'symbols_2', label: '記号2' },
    { id: 'symbols_3', label: '記号3' },
    { id: 'symbols_4', label: '記号4' },
    { id: 'vertical_forms', label: '縦書記号' },
    { id: 'ligature_forms', label: '合字' },
    { id: 'kyoiku', label: '教育' },
    { id: 'grade1', label: '小1' },
    { id: 'grade2', label: '小2' },
    { id: 'grade3', label: '小3' },
    { id: 'grade4', label: '小4' },
    { id: 'grade5', label: '小5' },
    { id: 'grade6', label: '小6' },
    { id: 'jouyou', label: '常用' },
    { id: 'jinmeiyo', label: '人名用' },
    { id: 'jis_1', label: 'JIS第1' },
    { id: 'jis_2', label: 'JIS第2' },
    { id: 'jis_3', label: 'JIS第3' },
    { id: 'jis_4', label: 'JIS第4' },
    { id: 'compat_variants', label: '異体字' },
    { id: 'halfwidth', label: '半角カナ' },
    { id: 'gaiji', label: '外字' },
  ];
}

export function getActiveCategoryDisplayName(activeCategoryId: string, modifiedCount: number): string {
  if (activeCategoryId === 'modified') {
    return `作成済み (${modifiedCount.toLocaleString()}字)`;
  }
  const found = UNICODE_CATEGORIES.find((c) => c.id === activeCategoryId);
  if (!found) return `ひらがな (${formatCategoryCount('hiragana')})`;
  if (found.id === 'hiragana') return `ひらがな (${formatCategoryCount('hiragana')})`;
  if (found.id === 'katakana') return `カタカナ (${formatCategoryCount('katakana')})`;
  if (found.id === 'hentaigana') return `変体仮名 (${formatCategoryCount('hentaigana')})`;
  if (found.id === 'basic_latin_alnum') return `半角英数 (${formatCategoryCount('basic_latin_alnum')})`;
  if (found.id === 'ascii_symbols') return `半角記号 (${formatCategoryCount('ascii_symbols')})`;
  if (found.id === 'fullwidth_alnum') return `全角英数 (${formatCategoryCount('fullwidth_alnum')})`;
  if (found.id === 'latin_extended') return `拡張ラテン・欧文アクセント (${formatCategoryCount('latin_extended')})`;
  if (found.id === 'symbols') return `記号1：和文約物・記号 (${formatCategoryCount('symbols')})`;
  if (found.id === 'symbols_2') return `記号2：拡張記号 (${formatCategoryCount('symbols_2')})`;
  if (found.id === 'symbols_3') return `記号3：囲み・欧文拡張 (${formatCategoryCount('symbols_3')})`;
  if (found.id === 'symbols_4') return `記号4：罫線・分数等 (${formatCategoryCount('symbols_4')})`;
  if (found.id === 'vertical_forms') return `縦書き約物 (${formatCategoryCount('vertical_forms')})`;
  if (found.id === 'ligature_forms') return `合字・リガチャー (${formatCategoryCount('ligature_forms')})`;
  if (found.id === 'kyoiku') return `教育漢字 (${formatCategoryCount('kyoiku')})`;
  if (found.id === 'grade1') return `小学1年漢字 (${formatCategoryCount('grade1')})`;
  if (found.id === 'grade2') return `小学2年漢字 (${formatCategoryCount('grade2')})`;
  if (found.id === 'grade3') return `小学3年漢字 (${formatCategoryCount('grade3')})`;
  if (found.id === 'grade4') return `小学4年漢字 (${formatCategoryCount('grade4')})`;
  if (found.id === 'grade5') return `小学5年漢字 (${formatCategoryCount('grade5')})`;
  if (found.id === 'grade6') return `小学6年漢字 (${formatCategoryCount('grade6')})`;
  if (found.id === 'jouyou') return `常用漢字 (${formatCategoryCount('jouyou')})`;
  if (found.id === 'jinmeiyo') return `人名用漢字 (${formatCategoryCount('jinmeiyo')})`;
  if (found.id === 'jis_1') return `JIS第1水準 (${formatCategoryCount('jis_1')})`;
  if (found.id === 'jis_2') return `JIS第2水準 (${formatCategoryCount('jis_2')})`;
  if (found.id === 'jis_3') return `JIS第3水準 (${formatCategoryCount('jis_3')})`;
  if (found.id === 'jis_4') return `JIS第4水準 (${formatCategoryCount('jis_4')})`;
  if (found.id === 'compat_variants') return `実務異体字・CJK互換漢字 (${formatCategoryCount('compat_variants')})`;
  if (found.id === 'halfwidth') return `半角カタカナ (${formatCategoryCount('halfwidth')})`;
  if (found.id === 'gaiji') return `外字・私用領域 (${formatCategoryCount('gaiji')})`;
  return found.name;
}

export interface FilterGlyphCategoryItemsInput {
  rawCategoryList: Array<{ char: string; code: number; name?: string }>;
  glyphs: Record<number, GlyphData>;
  completedSet: ReadonlySet<number>;
  statusFilter: 'all' | 'completed' | 'pending';
  workflowStatusFilter: 'all' | GlyphStatus;
  colorLabelFilter: 'all' | GlyphColorLabel;
  tagFilter: string;
  searchQuery: string;
  kanjiDictLoaded: boolean;
}

export function filterGlyphCategoryItems({
  rawCategoryList,
  glyphs,
  completedSet,
  statusFilter,
  workflowStatusFilter,
  colorLabelFilter,
  tagFilter,
  searchQuery,
  kanjiDictLoaded,
}: FilterGlyphCategoryItemsInput): Array<{ char: string; code: number; name?: string }> {
  let list = rawCategoryList;

  if (statusFilter === 'completed') {
    list = list.filter((item) => completedSet.has(item.code));
  } else if (statusFilter === 'pending') {
    list = list.filter((item) => !completedSet.has(item.code));
  }

  if (workflowStatusFilter !== 'all') {
    list = list.filter(
      (item) => resolveGlyphStatusForFilter(glyphs[item.code]) === workflowStatusFilter
    );
  }

  if (colorLabelFilter !== 'all') {
    list = list.filter((item) => glyphs[item.code]?.colorLabel === colorLabelFilter);
  }

  if (tagFilter !== 'all') {
    list = list.filter((item) => glyphs[item.code]?.tags?.includes(tagFilter));
  }

  const trimmedQuery = searchQuery.trim();
  if (!trimmedQuery) {
    return list;
  }

  const query = trimmedQuery.toLowerCase();
  const tagQuery = query.startsWith('#') ? query.slice(1) : query;
  const mightMatchHex = HEX_QUERY_PATTERN.test(query);
  const isFullwidthQuery = query === '全角';
  const isSpaceQuery = query === '空白' || query === 'スペース';

  return list.filter((item) => {
    if (item.char.toLowerCase().includes(query)) return true;
    if (item.name && item.name.toLowerCase().includes(query)) return true;

    if (mightMatchHex) {
      const hex = item.code.toString(16);
      const hexPadded = hex.length < 4 ? hex.padStart(4, '0') : hex;
      if (
        hex.includes(query) ||
        hexPadded.includes(query) ||
        `u+${hex}`.includes(query) ||
        `u+${hexPadded}`.includes(query) ||
        `0x${hex}`.includes(query) ||
        `0x${hexPadded}`.includes(query)
      ) {
        return true;
      }
    }

    if (isFullwidthQuery && (item.code === 0x3000 || (item.code >= 0xff01 && item.code <= 0xff5e))) {
      return true;
    }
    if (
      isSpaceQuery &&
      (item.code === 0x3000 ||
        item.code === 0x0020 ||
        item.code === 0x00a0 ||
        item.code === 0x2002 ||
        item.code === 0x2003)
    ) {
      return true;
    }

    if (item.code >= 0x3400) {
      if ((kanjiDictLoaded || isKanjiDictionaryLoaded()) && matchesKanjiDictionaryQuery(item.char, query)) return true;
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

    const glyph = glyphs[item.code];
    if (!glyph) return false;
    if (glyph.notes && glyph.notes.toLowerCase().includes(query)) return true;
    if (
      tagQuery.length > 0 &&
      glyph.tags?.some((t) => t.toLowerCase().includes(tagQuery))
    ) {
      return true;
    }
    return false;
  });
}
