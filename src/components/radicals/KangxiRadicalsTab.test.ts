import { describe, expect, it } from 'vitest';
import { KANGXI_214_RADICALS } from '../../data/kangxi214Radicals';
import { matchesKangxiRadical } from './KangxiRadicalsTab';

// M28: the Kangxi tab search normalizes kana, so a hiragana reading
// query finds the katakana reading, like the character list tab does.
describe('matchesKangxiRadical (M28)', () => {
  const water = KANGXI_214_RADICALS.find((r) => r.number === 85)!;

  it("finds 水部 by the hiragana reading 'すい'", () => {
    expect(matchesKangxiRadical(water, 'すい')).toBe(true);
  });

  it("finds 水部 by the katakana reading 'スイ' too", () => {
    expect(matchesKangxiRadical(water, 'スイ')).toBe(true);
  });

  it("finds 水部 by the name 'さんずい', the variant '氵' and the kanji '海'", () => {
    expect(matchesKangxiRadical(water, 'さんずい')).toBe(true);
    expect(matchesKangxiRadical(water, '氵')).toBe(true);
    expect(matchesKangxiRadical(water, '海')).toBe(true);
  });

  it('returns false for an unmatched query and true for an empty query', () => {
    expect(matchesKangxiRadical(water, 'zzz')).toBe(false);
    expect(matchesKangxiRadical(water, '')).toBe(true);
  });
});
