import { describe, expect, it } from 'vitest';
import {
  formatKanjiReadingSummary,
  getKanjiDictionaryEntry,
  isKanjiDictionaryLoaded,
  loadKanjiDictionary,
  matchesKanjiDictionaryQuery,
  parseStrokeCountQuery,
} from './kanjiDictionary';
import {
  extractIdsComponents,
  findKanjiByIdsComponent,
  getKanjiIds,
  inferDominantPlacementForKanjiList,
  inferKanjiComponentPlacement,
  isKanjiIdsLoaded,
  loadKanjiIdsDatabase,
  parseIdsTree,
} from './kanjiIds';
import { getKanjiVariantRelations, getRelatedVariantChars } from './kanjiVariants';
import { loadExtendedIvsEntries } from './ivsPresets';
import {
  getKangxi214Radicals,
  isKangxi214RadicalsLoaded,
  loadKangxi214Radicals,
} from './kangxi214Radicals';
import {
  getKangxiRadicalForKanji,
  isKanjiKangxiRadicalsLoaded,
  loadKanjiKangxiRadicals,
} from './kanjiKangxiRadicals';
import {
  ALL_SMALL_KANA_REVERSE,
  EXTENDED_SMALL_KANA_PAIRS,
  getSmallKanaReverseEntry,
  SMALL_KANA_REVERSE,
} from './kanaPairs';
import {
  JIS0213_HANDAKUTEN_KANA_SEQUENCES,
  KANA_NFD_DECOMPOSITIONS,
} from '../utils/font/japaneseLayoutRules';
import { JIS_LEVEL_1_KANJI } from './jisLevel1';
import { JIS_LEVEL_2_KANJI } from './jisLevel2';
import { JIS_LEVEL_3_KANJI } from './jisLevel3';
import { JIS_LEVEL_4_KANJI } from './jisLevel4';

describe('Japanese font production databases', () => {
  it('loads Kanji Dictionary for all 10,050 JIS kanji and matches readings & strokes', async () => {
    await loadKanjiDictionary();
    expect(isKanjiDictionaryLoaded()).toBe(true);

    const ai = getKanjiDictionaryEntry('愛');
    expect(ai).toBeDefined();
    expect(ai?.strokes).toBe(13);
    expect(ai?.on.join(' ') + ' ' + ai?.kun.join(' ')).toContain('アイ');

    const utsu = getKanjiDictionaryEntry('鬱');
    expect(utsu?.strokes).toBe(29);

    expect(parseStrokeCountQuery('13画')).toBe(13);
    expect(parseStrokeCountQuery('13かく')).toBe(13);
    expect(matchesKanjiDictionaryQuery('愛', 'あい')).toBe(true);
    expect(matchesKanjiDictionaryQuery('愛', '13画')).toBe(true);
    expect(matchesKanjiDictionaryQuery('亜', '13画')).toBe(false);
    expect(formatKanjiReadingSummary('愛')).toContain('13画');

    const allJis = [
      ...JIS_LEVEL_1_KANJI,
      ...JIS_LEVEL_2_KANJI,
      ...JIS_LEVEL_3_KANJI,
      ...JIS_LEVEL_4_KANJI,
    ];
    expect(allJis).toHaveLength(10050);
    for (const ch of allJis) {
      const entry = getKanjiDictionaryEntry(ch);
      expect(entry).toBeDefined();
      expect(entry?.strokes).toBeGreaterThan(0);
    }
  });

  it('loads CJKVI IDS database for all 10,050 JIS kanji and infers radical placements', async () => {
    await loadKanjiIdsDatabase();
    expect(isKanjiIdsLoaded()).toBe(true);

    const tree = parseIdsTree('⿰亻木');
    expect(tree).toEqual({
      kind: 'op',
      op: '⿰',
      children: [
        { kind: 'leaf', char: '亻' },
        { kind: 'leaf', char: '木' },
      ],
    });
    expect(extractIdsComponents('⿰亻木')).toEqual([
      { component: '亻', placement: 'hen' },
      { component: '木', placement: 'tsukuri' },
    ]);

    const umiHits = findKanjiByIdsComponent('水');
    const umiMatch = umiHits.find((hit) => hit.char === '海');
    expect(umiMatch).toBeDefined();
    expect(umiMatch?.placement).toBe('hen');

    expect(inferKanjiComponentPlacement('休', '人')).toBe('hen');
    expect(inferKanjiComponentPlacement('花', '艸')).toBe('kanmuri');
    expect(inferDominantPlacementForKanjiList(['海', '泳', '池', '河', '湯'], '水')).toBe('hen');

    const allJis = [
      ...JIS_LEVEL_1_KANJI,
      ...JIS_LEVEL_2_KANJI,
      ...JIS_LEVEL_3_KANJI,
      ...JIS_LEVEL_4_KANJI,
    ];
    for (const ch of allJis) {
      expect(getKanjiIds(ch)).toBeTruthy();
    }
  });

  it('resolves Shinjitai/Kyujitai, NFC unified forms, and 3,300+ Unicode IVD entries', async () => {
    const kenRel = getKanjiVariantRelations('剣');
    expect(kenRel.kyujitai).toContain('劍');
    expect(getRelatedVariantChars('劍')).toContain('剣');

    const nioiRel = getKanjiVariantRelations('臭');
    expect(nioiRel.unifiedChar).toBe('臭');

    const extended = await loadExtendedIvsEntries();
    expect(extended.length).toBeGreaterThan(3000);
    const byChar = new Map(extended.map((e) => [e.baseChar, e]));
    expect(byChar.get('辻')?.variants.length).toBeGreaterThanOrEqual(2);
    expect(byChar.get('葛')?.variants.length).toBeGreaterThanOrEqual(2);
    expect(extended.some((e) => e.category === 'JIS90/2004例示')).toBe(true);
  });

  it('includes small ka/ke reverse mappings, Ainu/historic kana pairs, NFD kana, and JIS0213 half-voiced kana', () => {
    expect(SMALL_KANA_REVERSE['ゕ']).toEqual({ baseChar: 'か', baseUnicode: 0x304b });
    expect(SMALL_KANA_REVERSE['ゖ']).toEqual({ baseChar: 'け', baseUnicode: 0x3051 });
    expect(EXTENDED_SMALL_KANA_PAIRS['ク']).toMatchObject({ smallChar: 'ㇰ', smallUnicode: 0x31f0 });
    expect(getSmallKanaReverseEntry('ㇰ')).toEqual({ baseChar: 'ク', baseUnicode: 0x30af });
    expect(getSmallKanaReverseEntry('𛅧')).toEqual({ baseChar: 'ン', baseUnicode: 0x30f3 });
    expect(Object.keys(ALL_SMALL_KANA_REVERSE).length).toBe(
      Object.keys(SMALL_KANA_REVERSE).length + Object.keys(EXTENDED_SMALL_KANA_PAIRS).length
    );

    const nfdCodes = new Set(KANA_NFD_DECOMPOSITIONS.map((entry) => entry.composedUnicode));
    for (const cp of [0x30f7, 0x30f8, 0x30f9, 0x30fa, 0x309e, 0x30fe]) {
      expect(nfdCodes.has(cp)).toBe(true);
    }

    expect(JIS0213_HANDAKUTEN_KANA_SEQUENCES).toHaveLength(13);
    expect(JIS0213_HANDAKUTEN_KANA_SEQUENCES.some((s) => s.sequence === 'か\u309A')).toBe(true);
    expect(JIS0213_HANDAKUTEN_KANA_SEQUENCES.some((s) => s.sequence === 'ト\u309A')).toBe(true);
  });

  it('lazily loads Kangxi 214 radicals and 10,050-kanji radical mappings from JSON', async () => {
    const [radicals, kanjiMap] = await Promise.all([
      loadKangxi214Radicals(),
      loadKanjiKangxiRadicals(),
    ]);
    expect(isKangxi214RadicalsLoaded()).toBe(true);
    expect(isKanjiKangxiRadicalsLoaded()).toBe(true);
    expect(radicals).toHaveLength(214);
    expect(getKangxi214Radicals()).toHaveLength(214);
    expect(Object.keys(kanjiMap)).toHaveLength(10050);
    expect(getKangxiRadicalForKanji('海')).toBe(85);
    expect(getKangxiRadicalForKanji('休')).toBe(9);
  });
});
