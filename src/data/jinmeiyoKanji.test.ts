import { describe, expect, it } from 'vitest';
import { JINMEIYO_KANJI_863, JINMEIYO_KANJI_864 } from './jinmeiyoKanji';
import { JOUYOU_KANJI_2136 } from './jisKanjiSets';
import { JIS_LEVEL_1_KANJI } from './jisLevel1';
import { JIS_LEVEL_2_KANJI } from './jisLevel2';
import { JIS_LEVEL_3_KANJI } from './jisLevel3';
import { JIS_LEVEL_4_KANJI } from './jisLevel4';

describe('JINMEIYO_KANJI_864', () => {
  it('contains exactly 864 unique single-codepoint kanji including 勒 (U+52D2)', () => {
    expect(JINMEIYO_KANJI_864).toHaveLength(864);
    expect(JINMEIYO_KANJI_864).toContain('勒');
    expect(JINMEIYO_KANJI_863).toHaveLength(863);
    const unique = new Set(JINMEIYO_KANJI_864);
    expect(unique.size).toBe(864);
    for (const ch of JINMEIYO_KANJI_864) {
      expect(Array.from(ch)).toHaveLength(1);
      const cp = ch.codePointAt(0);
      expect(cp).toBeDefined();
      expect(cp).toBeGreaterThan(0);
      expect(cp).not.toBe(0xfffd);
    }
  });

  it('includes representative Jinmeiyo kanji including compatibility forms and 2026 addition', () => {
    const reps = ['佑', '萌', '翔', '湊', '凜', '凛', '遙', '遥', '堯', '槙', '渾', '巫', '彗', '臭', '勒'];
    for (const ch of reps) {
      expect(JINMEIYO_KANJI_864).toContain(ch);
    }
  });

  it('has zero overlap with JOUYOU_KANJI_2136', () => {
    const joyoSet = new Set(JOUYOU_KANJI_2136);
    const overlap = JINMEIYO_KANJI_864.filter((ch) => joyoSet.has(ch));
    expect(overlap).toEqual([]);
  });

  it('is completely covered by JIS levels 1 to 4', () => {
    const jisCodes = new Set(
      [...JIS_LEVEL_1_KANJI, ...JIS_LEVEL_2_KANJI, ...JIS_LEVEL_3_KANJI, ...JIS_LEVEL_4_KANJI].map(
        (ch) => ch.codePointAt(0)
      )
    );
    const missing = JINMEIYO_KANJI_864.filter((ch) => !jisCodes.has(ch.codePointAt(0)));
    expect(missing).toEqual([]);
  });
});
