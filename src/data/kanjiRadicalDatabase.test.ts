import { beforeAll, describe, expect, it } from 'vitest';
import {
  RADICAL_KANJI_DATABASE,
  findKangxiRadicalByChar,
  getSuggestedKangxiRadicalsForChar,
  loadKangxiRadicalDatabase,
  searchRadicalDatabase,
} from './kanjiRadicalDatabase';
import { getRadicalSections, loadRadicalSections } from '../components/glyphgrid/characterListData';
import { JIS_LEVEL_1_KANJI } from './jisLevel1';
import { JIS_LEVEL_2_KANJI } from './jisLevel2';
import { JIS_LEVEL_3_KANJI } from './jisLevel3';
import { JIS_LEVEL_4_KANJI } from './jisLevel4';

// M24: kanjiList means "JIS kanji whose primary Kangxi radical is this
// radical". The database holds one entry per radical (214), each kanji
// appears in exactly one list, and no kanji outside the JIS sets is listed.
describe('RADICAL_KANJI_DATABASE (M24)', () => {
  beforeAll(async () => {
    await Promise.all([loadKangxiRadicalDatabase(), loadRadicalSections()]);
  });
  it('has exactly one entry per Kangxi radical', () => {
    expect(RADICAL_KANJI_DATABASE).toHaveLength(214);
    const ids = RADICAL_KANJI_DATABASE.map((e) => e.id);
    expect(new Set(ids).size).toBe(214);
    for (let n = 1; n <= 214; n++) {
      expect(ids).toContain(`kangxi_${n}`);
    }
  });

  it('lists every JIS level 1-4 kanji exactly once and nothing else', () => {
    const jis = new Set([
      ...JIS_LEVEL_1_KANJI,
      ...JIS_LEVEL_2_KANJI,
      ...JIS_LEVEL_3_KANJI,
      ...JIS_LEVEL_4_KANJI,
    ]);
    const all = RADICAL_KANJI_DATABASE.flatMap((e) => e.kanjiList);
    expect(all).toHaveLength(10050);
    expect(new Set(all).size).toBe(10050);
    for (const ch of all) {
      expect(jis.has(ch)).toBe(true);
    }
    // The 8 kanji the old representative lists contained that are
    // outside the JIS level 1-4 sets are no longer listed.
    for (const ch of ['尴', '氪', '氧', '玆', '耍', '髛', '齇', '籲']) {
      expect(all).not.toContain(ch);
    }
  });

  it('matches the character list tab radical sections exactly', () => {
    const sections = new Map(getRadicalSections().map((s) => [s.id, s.chars.map((c) => c.char)]));
    expect(sections.size).toBe(RADICAL_KANJI_DATABASE.length);
    for (const entry of RADICAL_KANJI_DATABASE) {
      expect(entry.kanjiList).toEqual(sections.get(entry.id));
    }
  });

  it('gives the full primary-radical set for well-known radicals', () => {
    const water = RADICAL_KANJI_DATABASE.find((e) => e.id === 'kangxi_85')!;
    expect(water.kanjiList).toContain('海');
    expect(water.kanjiList.length).toBe(545);
    const person = RADICAL_KANJI_DATABASE.find((e) => e.id === 'kangxi_9')!;
    expect(person.kanjiList).toContain('休');
    expect(person.kanjiList.length).toBe(337);
  });
});

// M28: radical search normalizes kana, so a hiragana reading query
// finds the katakana reading, like the character list tab does.
describe('searchRadicalDatabase (M28)', () => {
  it("finds 水部 by the hiragana reading 'すい'", () => {
    const ids = searchRadicalDatabase('すい', 'all').map((r) => r.id);
    expect(ids).toContain('kangxi_85');
  });

  it("finds 水部 by the katakana reading 'スイ' too", () => {
    const ids = searchRadicalDatabase('スイ', 'all').map((r) => r.id);
    expect(ids).toContain('kangxi_85');
  });

  it("finds 水部 by the name 'さんずい' and by the kanji '海'", () => {
    expect(searchRadicalDatabase('さんずい', 'all').map((r) => r.id)).toContain('kangxi_85');
    expect(searchRadicalDatabase('海', 'all').map((r) => r.id)).toContain('kangxi_85');
  });

  it('returns no entry for an unmatched query', () => {
    expect(searchRadicalDatabase('zzz', 'all')).toEqual([]);
  });

  it('supports O(1) lookup by kanji and radical variant char', () => {
    expect(getSuggestedKangxiRadicalsForChar('海').map((r) => r.number)).toContain(85);
    expect(getSuggestedKangxiRadicalsForChar('氵').map((r) => r.number)).toContain(85);
    expect(getSuggestedKangxiRadicalsForChar('')).toEqual([]);
    expect(findKangxiRadicalByChar('氵')?.number).toBe(85);
    expect(findKangxiRadicalByChar('水')?.number).toBe(85);
  });
});
