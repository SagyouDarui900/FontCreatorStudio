import { describe, expect, it } from 'vitest';
import {
  buildEffectiveKerningByCodePair,
  countDistinctKerningPairs,
  disableCustomKerningPairs,
  kerningRecordToCodePairMap,
  syncCustomKerningPairAmounts,
} from './kerningPairs';

const customPairs = [
  { id: 'c1', firstUnicode: 0x3042, secondUnicode: 0x3044, amount: -100, enabled: true },
  { id: 'c2', firstUnicode: 0x0041, secondUnicode: 0x0056, amount: 50, enabled: true },
  { id: 'c3', firstUnicode: 0x3042, secondUnicode: 0x0041, amount: 20, enabled: false },
];

describe('kerningRecordToCodePairMap', () => {
  it('parses char keys and U+ keys to code pairs and skips the rest', () => {
    const map = kerningRecordToCodePairMap({
      'あ,い': -50,
      'U+0041,U+0056': 30,
      bogus: 10,
      'あ,い2': Number.NaN,
    });
    expect([...map.entries()]).toEqual([
      ['12354:12356', -50],
      ['65:86', 30],
    ]);
  });
});

describe('buildEffectiveKerningByCodePair (M23)', () => {
  it('uses project.kerning when there is no custom pair', () => {
    const map = buildEffectiveKerningByCodePair({ 'あ,い': -50 }, [], true);
    expect(map.get('12354:12356')).toBe(-50);
  });

  it('lets an enabled custom pair overwrite project.kerning', () => {
    const map = buildEffectiveKerningByCodePair({ 'あ,い': -50 }, customPairs, true);
    expect(map.get('12354:12356')).toBe(-100);
    expect(map.get('65:86')).toBe(50);
  });

  it('ignores disabled custom pairs', () => {
    const map = buildEffectiveKerningByCodePair({ 'あ,A': 10 }, customPairs, true);
    expect(map.get('12354:65')).toBe(10);
  });

  it('ignores all custom pairs when the OpenType features are disabled', () => {
    const map = buildEffectiveKerningByCodePair({ 'あ,い': -50 }, customPairs, false);
    expect(map.get('12354:12356')).toBe(-50);
    expect(map.has('65:86')).toBe(false);
  });
});

describe('countDistinctKerningPairs (M23)', () => {
  it('counts a pair once even when it exists in both maps', () => {
    expect(countDistinctKerningPairs({ 'あ,い': -50 }, customPairs, true)).toBe(2);
  });

  it('counts a custom-only pair and skips disabled custom pairs', () => {
    expect(countDistinctKerningPairs({}, customPairs, true)).toBe(2);
  });

  it('counts an unparseable project.kerning key once under its raw key', () => {
    expect(countDistinctKerningPairs({ bogus: 10 }, [], true)).toBe(1);
    expect(countDistinctKerningPairs({ bogus: 10, 'あ,い': -50 }, customPairs, true)).toBe(3);
  });

  it('does not count custom pairs when the OpenType features are disabled', () => {
    expect(countDistinctKerningPairs({}, customPairs, false)).toBe(0);
  });
});

describe('syncCustomKerningPairAmounts (M23)', () => {
  it('updates only the enabled pairs in the written map', () => {
    const synced = syncCustomKerningPairAmounts(
      customPairs,
      new Map([['12354:12356', -70]])
    );
    expect(synced).toEqual([
      { id: 'c1', firstUnicode: 0x3042, secondUnicode: 0x3044, amount: -70, enabled: true },
      { id: 'c2', firstUnicode: 0x0041, secondUnicode: 0x0056, amount: 50, enabled: true },
      { id: 'c3', firstUnicode: 0x3042, secondUnicode: 0x0041, amount: 20, enabled: false },
    ]);
  });

  it('leaves pairs outside the written map untouched', () => {
    const synced = syncCustomKerningPairAmounts(customPairs, new Map([['65:86', 5]]));
    expect(synced?.[0].amount).toBe(-100);
    expect(synced?.[1].amount).toBe(5);
  });

  it('returns undefined when there are no custom pairs', () => {
    expect(syncCustomKerningPairAmounts(undefined, new Map())).toBeUndefined();
  });
});

describe('disableCustomKerningPairs (M23)', () => {
  it('disables only the enabled pairs in the given set', () => {
    const disabled = disableCustomKerningPairs(customPairs, new Set(['12354:12356']));
    expect(disabled?.[0].enabled).toBe(false);
    expect(disabled?.[1].enabled).toBe(true);
    expect(disabled?.[2].enabled).toBe(false);
  });

  it('returns undefined when there are no custom pairs', () => {
    expect(disableCustomKerningPairs(undefined, new Set())).toBeUndefined();
  });
});
